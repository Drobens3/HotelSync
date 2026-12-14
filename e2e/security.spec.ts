import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { passwordLogin, rest } from "./helpers/api";
import { psql, psqlFile } from "./helpers/db";
import { provisionUser, signInViaUi } from "./helpers/users";

// REAL stack. Two separate browser contexts = two tenants.
test.describe.configure({ mode: "serial" });

type Tenant = Awaited<ReturnType<typeof provisionUser>> & { ctx: BrowserContext; page: Page; token: string; id: string; orgId: string; propertyId: string };
let A: Tenant;
let B: Tenant;

async function makeTenant(browser: Browser, label: string): Promise<Tenant> {
  const ctx = await browser.newContext({ baseURL: "http://127.0.0.1:4173", serviceWorkers: "block", viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const t = await provisionUser(page, label);
  const { token, userId } = await passwordLogin(t.user.email, t.user.password);
  const props = await rest(token, "GET", "properties?select=id,organization_id");
  const p = (props.json as { id: string; organization_id: string }[])[0];
  return { ...t, ctx, page, token, id: userId, orgId: p.organization_id, propertyId: p.id };
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  A = await makeTenant(browser, "TenantA");
  B = await makeTenant(browser, "TenantB");
});
test.afterAll(async () => {
  await A?.ctx.close();
  await B?.ctx.close();
  // keep the "exactly one super_admin" rule rerunnable
  psql("update public.profiles set platform_role='user' where platform_role='super_admin'");
});

test.describe("tenant isolation over HTTP (PostgREST + RPC with B's JWT)", () => {
  test("positive control: A sees own property, 150 rooms, guests and reservations", async () => {
    const rooms = await rest(A.token, "GET", `rooms?property_id=eq.${A.propertyId}&select=id&limit=1000`);
    expect((rooms.json as unknown[]).length).toBe(150);
    expect(((await rest(A.token, "GET", "guests?select=id&limit=1000")).json as unknown[]).length).toBeGreaterThan(0);
    expect(((await rest(A.token, "GET", "reservations?select=id&limit=1000")).json as unknown[]).length).toBeGreaterThan(0);
  });

  test("B reads A's data through REST and gets 0 rows for every tenant table", async () => {
    const queries = [
      `properties?id=eq.${A.propertyId}`,
      `organizations?id=eq.${A.orgId}`,
      `organization_members?organization_id=eq.${A.orgId}`,
      `rooms?property_id=eq.${A.propertyId}`,
      `room_types?property_id=eq.${A.propertyId}`,
      `guests?property_id=eq.${A.propertyId}`,
      `reservations?property_id=eq.${A.propertyId}`,
      `audit_logs?organization_id=eq.${A.orgId}`,
      `profiles?id=eq.${A.id}`,
    ];
    for (const q of queries) {
      const r = await rest(B.token, "GET", `${q}&select=*&limit=1000`);
      expect(r.status, q).toBe(200);
      expect(r.json, q).toEqual([]);
    }
    // B's unfiltered view contains only B's own tenant
    const all = await rest(B.token, "GET", "rooms?select=property_id&limit=1000");
    const props = new Set((all.json as { property_id: string }[]).map((r) => r.property_id));
    expect([...props]).toEqual([B.propertyId]);
  });

  test("B cannot write into A's tenant (update affects 0 rows, insert rejected)", async () => {
    const upd = await rest(B.token, "PATCH", `rooms?property_id=eq.${A.propertyId}`, { status: "dirty" }, { Prefer: "return=representation" });
    // Phase 4 removed client UPDATE on rooms entirely (writes go through RPCs): 42501 is stronger than "0 rows".
    if (upd.status >= 400) expect((upd.json as { code: string }).code).toBe("42501");
    else expect(upd.json).toEqual([]);
    const ins = await rest(B.token, "POST", "guests", { property_id: A.propertyId, organization_id: A.orgId, first_name: "Mallory", last_name: "Intruder" });
    expect(ins.status).toBeGreaterThanOrEqual(400);
    const del = await rest(B.token, "DELETE", `rooms?property_id=eq.${A.propertyId}`, undefined, { Prefer: "return=representation" });
    expect(del.status === 200 ? del.json : []).toEqual([]);
    // A's data intact
    const rooms = await rest(A.token, "GET", `rooms?property_id=eq.${A.propertyId}&select=status&limit=1000`);
    expect((rooms.json as unknown[]).length).toBe(150);
  });

  test("B calling get_dashboard with A's property id gets an error (property not found), no data", async () => {
    const r = await rest(B.token, "POST", "rpc/get_dashboard", { p_property_id: A.propertyId, p_business_date: "2026-12-14" });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(r.text).toMatch(/property not found|P0002/);
    expect(r.text).not.toContain(A.property);
    const own = await rest(B.token, "POST", "rpc/get_dashboard", { p_property_id: B.propertyId, p_business_date: "2026-12-14" });
    expect(own.status).toBe(200);
  });

  test("anon (publishable key only, no user JWT) reads nothing and cannot call RPCs", async () => {
    const { env } = await import("./helpers/env");
    const r = await fetch(`${env.supabaseUrl}/rest/v1/rooms?select=id`, { headers: { apikey: env.publishableKey, Authorization: `Bearer ${env.publishableKey}` } });
    expect(r.status === 200 ? await r.json() : []).toEqual([]);
    const rpc = await fetch(`${env.supabaseUrl}/rest/v1/rpc/get_dashboard`, {
      method: "POST",
      headers: { apikey: env.publishableKey, "Content-Type": "application/json" },
      body: JSON.stringify({ p_property_id: A.propertyId }),
    });
    expect(rpc.status).toBeGreaterThanOrEqual(400);
  });

  test("B's UI never shows A's hotel, even with a tampered stored selection", async () => {
    await B.page.goto("/dashboard");
    await expect(B.page.getByText(B.property).first()).toBeVisible();
    await expect(B.page.getByText(A.property)).toHaveCount(0);
    await B.page.evaluate(([uid, org, prop]) => localStorage.setItem(`hs.selection.${uid}`, JSON.stringify({ orgId: org, propertyId: prop })), [B.id, A.orgId, A.propertyId]);
    await B.page.reload();
    await expect(B.page.getByText(B.property).first()).toBeVisible();
    await expect(B.page.getByText(A.property)).toHaveCount(0);
    await B.page.goto("/settings");
    await expect(B.page.getByTestId("memberships")).not.toContainText(A.org);
    await B.page.goto("/rooms");
    await expect(B.page.getByTestId("room-count")).toHaveText("Showing 150 of 150 rooms");
    await expect(B.page.getByText(A.property)).toHaveCount(0);
  });
});

test.describe("privilege escalation", () => {
  test("self-promotion via PATCH /rest/v1/profiles is rejected and the profile is unchanged", async () => {
    const r = await rest(B.token, "PATCH", `profiles?id=eq.${B.id}`, { platform_role: "super_admin" }, { Prefer: "return=representation" });
    expect(r.status).toBeGreaterThanOrEqual(400); // column-level grant: permission denied
    const prof = await rest(B.token, "GET", `profiles?id=eq.${B.id}&select=platform_role`);
    expect((prof.json as { platform_role: string }[])[0].platform_role).toBe("user");
    expect(psql(`select platform_role from public.profiles where id='${B.id}'`)).toBe("user");
    expect(psql("select count(*) from public.profiles where platform_role='super_admin'")).toBe("0");
  });

  test("B cannot promote self to owner of A's org, nor edit A's profile", async () => {
    const mem = await rest(B.token, "POST", "organization_members", { organization_id: A.orgId, user_id: B.id, role: "owner" });
    expect(mem.status).toBeGreaterThanOrEqual(400);
    const edit = await rest(B.token, "PATCH", `profiles?id=eq.${A.id}`, { display_name: "pwned" }, { Prefer: "return=representation" });
    expect(edit.json === null || Array.isArray(edit.json) ? (edit.json ?? []) : []).toEqual([]);
    expect(psql(`select count(*) from public.organization_members where user_id='${B.id}' and organization_id='${A.orgId}'`)).toBe("0");
  });

  test("/admin is not accessible to a normal user; after manual promotion it shows admin-role", async () => {
    await B.page.goto("/admin");
    await expect(B.page).toHaveURL(/\/dashboard$/);
    await expect(B.page.getByTestId("admin-role")).toHaveCount(0);
    await expect(B.page.getByRole("link", { name: "Admin" })).toHaveCount(0);

    // promote through the owner's manual script (temp copy with the email substituted; LOCAL db only)
    const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "hs-promote-")), "promote.sql");
    const sql = fs.readFileSync(path.resolve("supabase/manual/promote-super-admin.sql"), "utf8");
    expect(sql).toContain("CHANGE-ME@example.com");
    fs.writeFileSync(tmp, sql.replace("CHANGE-ME@example.com", B.user.email));
    const out = psqlFile(tmp);
    fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
    expect(out).toContain(B.user.email);
    expect(psql("select count(*) from public.profiles where platform_role='super_admin'")).toBe("1");

    // re-login to be sure the new role is read
    await B.page.getByRole("button", { name: "Sign out" }).filter({ visible: true }).first().click();
    await expect(B.page).toHaveURL(/\/login$/);
    await signInViaUi(B.page, B.user);
    await expect(B.page).toHaveURL(/\/dashboard$/);
    await B.page.goto("/admin");
    await expect(B.page.getByTestId("admin-role")).toContainText("super administrator");
    // super admin is a platform role: it must NOT grant access to A's tenant data
    const peek = await rest(B.token, "GET", `rooms?property_id=eq.${A.propertyId}&select=id`);
    expect(peek.json).toEqual([]);
  });

  test("a second super_admin promotion is refused (exactly one allowed)", async () => {
    const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "hs-promote-")), "promote.sql");
    const sql = fs.readFileSync(path.resolve("supabase/manual/promote-super-admin.sql"), "utf8");
    fs.writeFileSync(tmp, sql.replace("CHANGE-ME@example.com", A.user.email));
    expect(() => psqlFile(tmp)).toThrow();
    fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
    expect(psql(`select platform_role from public.profiles where id='${A.id}'`)).toBe("user");
  });
});
