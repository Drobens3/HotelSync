import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { devices } from "@playwright/test";
import { passwordLogin, rest } from "./helpers/api";
import { psql } from "./helpers/db";
import { shot } from "./helpers/shots";
import { createHotel, newUser, signInViaUi, signUpAndConfirm } from "./helpers/users";

/*
 * DEMONSTRATION PATH, full stack (LOCAL): built SPA + real Netlify Functions code (scripts/dev-functions.mjs) + local Supabase.
 * Nothing is mocked. Live AI is OFF (no Claude call is possible: no key, AI_LIVE_ENABLED unset).
 * Weather = real Open-Meteo via /api/weather (needs outbound HTTPS; NODE_USE_ENV_PROXY=1 behind a proxy).
 * Run: npx playwright test -c playwright.demo.config.ts --trace off   (DEMO_SCREENSHOTS=1 also writes docs/evidence/local-demo/*.png)
 */
test.describe.configure({ mode: "serial" });

const BASE = "http://127.0.0.1:8888";
const stamp = Date.now().toString(36);
const guest = { first: "Demo", last: `Guest${stamp}` };

let ctx: BrowserContext;
let page: Page;
const owner = newUser("DemoOwner");
const org = `Demo Org ${stamp}`;
const property = "HotelSync Grand Hotel";
let reservationId = "";
let roomNumber = "";
let total = "";
let superAdminEmail = "";

test.beforeAll(async ({ browser }) => {
  ctx = await browser.newContext({ baseURL: BASE, serviceWorkers: "block", viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  page = await ctx.newPage();
});
test.afterAll(async () => {
  await ctx?.close();
  // test-only user: never leave a super_admin behind in the local DB
  if (superAdminEmail) {
    try {
      psql(`update public.profiles set platform_role = 'user' where id = (select id from auth.users where lower(email) = lower('${superAdminEmail}')) and platform_role = 'super_admin'`);
    } catch (e) {
      console.error("cleanup: could not demote the test super_admin:", e instanceof Error ? e.message.split("\n")[0] : e);
    }
  }
});

test("functions are really served (not the SPA fallback): /api/health is JSON, /api/me needs a token", async ({ request }) => {
  const h = await request.get("/api/health");
  expect(h.status()).toBe(200);
  expect(h.headers()["content-type"]).toContain("application/json");
  expect((await h.json()).ok).toBe(true);
  const me = await request.get("/api/me");
  expect(me.status()).toBe(401);
});

test("landing, How it works and Resources pages render", async () => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /property management system for modern hotels/ })).toBeVisible();
  await shot(page, "01-landing");
  await page.getByRole("link", { name: "How it works" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "How HotelSync works" })).toBeVisible();
  await expect(page.getByText("Weather data by Open-Meteo.com").first()).toBeVisible();
  await shot(page, "02-how-it-works");
  await page.goto("/");
  await page.getByRole("link", { name: "Resources" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Resources" })).toBeVisible();
  await shot(page, "03-resources");
});

test("landing -> sign up -> Mailpit confirmation -> create hotel with demo data", async () => {
  test.setTimeout(120_000);
  await page.goto("/");
  await page.getByRole("link", { name: "Create account" }).first().click();
  await expect(page).toHaveURL(/\/signup$/);
  // reuse the helper (it navigates to /signup itself, then confirms through the real Mailpit email)
  await signUpAndConfirm(page, owner);
  await createHotel(page, { org, property, demo: true });
});

test("dashboard: real KPIs and the Open-Meteo weather card with attribution", async () => {
  await page.goto("/dashboard");
  for (const id of ["kpi-occupancy", "kpi-in-house", "kpi-arrivals", "kpi-departures", "kpi-adr", "kpi-revpar", "kpi-revenue"]) {
    await expect(page.getByTestId(id)).toBeVisible();
  }
  await expect(page.getByTestId("kpi-occupancy-value")).toHaveText(/^\d+(\.\d)?%$/);
  await expect(page.getByText("150 rooms in total")).toBeVisible();
  const card = page.getByTestId("weather-card");
  await expect(card.getByTestId("weather-temp")).toBeVisible({ timeout: 30_000 });
  await expect(card.getByTestId("weather-daily").locator("li")).toHaveCount(5);
  await expect(card.getByText("Weather data by Open-Meteo.com")).toBeVisible();
  await expect(card.getByRole("link", { name: /Open-Meteo/ })).toHaveAttribute("href", "https://open-meteo.com/");
  await card.scrollIntoViewIfNeeded();
  await shot(page, "04-dashboard-weather", { fullPage: true });
});

test("create a reservation through availability search", async () => {
  await page.goto("/reservations/new");
  await page.getByRole("button", { name: "Search availability" }).click();
  const types = page.getByRole("radio", { name: /available/ });
  await expect(types.first()).toBeVisible();
  await types.first().check();
  await page.getByLabel("First name").fill(guest.first);
  await page.getByLabel("Last name").fill(guest.last);
  await page.getByLabel("Email (optional)").fill("demo.guest@example.com");
  await shot(page, "05-reservation-new");
  await page.getByRole("button", { name: "Create reservation" }).click();
  await expect(page).toHaveURL(/\/reservations\/[0-9a-f-]{36}$/);
  reservationId = page.url().split("/").pop()!;
  await expect(page.getByText("Reservation created and confirmed.")).toBeVisible();
  total = (await page.getByTestId("res-total").innerText()).trim();
  await shot(page, "06-reservation-created");
});

test("assign a room and check in; folio opens", async () => {
  await page.goto(`/reservations/${reservationId}`);
  await page.getByRole("button", { name: /^Assign room for/ }).click();
  const select = page.getByLabel(/^Room for/);
  await expect(select.locator("option")).not.toHaveCount(1);
  await select.selectOption({ index: 1 });
  roomNumber = (await select.locator("option:checked").innerText()).split(" ")[0];
  await page.getByRole("button", { name: /^Assign room selected room/ }).click();
  await expect(page.getByTestId("res-room")).toHaveText(roomNumber);
  await page.getByRole("button", { name: /^Check in/ }).click();
  await expect(page.getByText(/is checked in to room/)).toBeVisible();
  await expect(page.getByTestId("folio-row").first()).toContainText("Room charge");
  await expect(page.getByTestId("folio-balance-value")).toHaveText(total);
  await shot(page, "07-checked-in-folio");
});

test("folio: a 16-digit card number is refused; a normal payment is recorded", async () => {
  await page.getByLabel("Payment amount").fill("1.00");
  await page.getByLabel("Reference (optional)").fill("4111 1111 1111 1111");
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText(/looks like a card number/)).toBeVisible();
  await expect(page.getByText("Never enter card numbers.")).toBeVisible();
  await shot(page, "08-folio-card-number-refused");
  // nothing was posted: only the room charge row exists
  await expect(page.getByTestId("folio-row")).toHaveCount(1);

  await page.getByLabel("Reference (optional)").fill("TERM-DEMO");
  await page.getByRole("button", { name: "Use full balance" }).click();
  await page.getByLabel("Payment method").selectOption("card_external");
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText(/Payment of .* recorded\./)).toBeVisible();
  await expect(page.getByTestId("folio-balance-value")).toHaveText("$0.00");
});

test("check out; housekeeping task appears", async () => {
  await page.getByRole("button", { name: /^Check out/ }).click();
  await expect(page.getByText(/checked out\. Room .* is now dirty/)).toBeVisible();
  await page.goto("/housekeeping");
  const task = page.getByTestId("hk-task-row").filter({ hasText: `Room ${roomNumber}` });
  await expect(task).toContainText("Clean");
  await expect(task).toContainText("Open");
  await shot(page, "09-housekeeping-after-checkout");
});

test("hotel agents: agents listed, 'live AI is switched off' notice, chat disabled (no Claude call)", async () => {
  const claudeCalls: string[] = [];
  page.on("request", (r) => { if (/anthropic\.com/.test(r.url())) claudeCalls.push(r.url()); });
  await page.goto("/hotel-agents");
  await expect(page.getByRole("heading", { name: "Hotel Agents" })).toBeVisible();
  await expect(page.getByText(/Live AI is switched off/)).toBeVisible();
  const agentButtons = page.getByRole("heading", { name: /^Agents for your role/ }).locator("xpath=following-sibling::ul//button");
  expect(await agentButtons.count()).toBeGreaterThanOrEqual(3);
  await agentButtons.first().click();
  await expect(page.getByRole("button", { name: /^Send/ })).toBeDisabled();
  await shot(page, "10-hotel-agents-ai-off");
  expect(claudeCalls).toEqual([]);
});

test("non-admin is denied /agents (redirected, no nav entry, API answers 403)", async ({ browser }) => {
  test.setTimeout(120_000);
  const plain = newUser("Plain");
  const c = await browser.newContext({ baseURL: BASE, serviceWorkers: "block", viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const p = await c.newPage();
  try {
    await signUpAndConfirm(p, plain);
    await createHotel(p, { org: `Plain Org ${stamp}`, property: "Plain Hotel", demo: true });
    await p.goto("/agents");
    await expect(p).toHaveURL(/\/dashboard$/);
    await expect(p.getByRole("heading", { name: "Development Agent Console" })).toHaveCount(0);
    await expect(p.getByRole("navigation", { name: "Main" }).filter({ visible: true }).getByRole("link", { name: "Dev Agents" })).toHaveCount(0);
    await expect(p.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible(); // redirect finished, not the loading spinner
    await expect(p.getByTestId("kpi-occupancy")).toBeVisible();
    await shot(p, "11-non-admin-denied-agents");
    // server-side enforcement, independent of the UI guard
    const { token } = await passwordLogin(plain.email, plain.password);
    for (const url of ["/api/dev-agents", "/api/dev-agents/proposals"]) {
      const r = await fetch(`${BASE}${url}`, { headers: { authorization: `Bearer ${token}` } });
      expect(r.status, url).toBe(403);
    }
    const me = await fetch(`${BASE}/api/me`, { headers: { authorization: `Bearer ${token}` } });
    expect(me.status).toBe(200);
    expect((await me.json()).platform_role).toBe("user");
    // self-promotion over REST is refused (no UPDATE privilege on platform_role)
    const self = await rest(token, "PATCH", `profiles?id=eq.${(await passwordLogin(plain.email, plain.password)).userId}`, { platform_role: "super_admin" });
    expect(self.status).toBeGreaterThanOrEqual(400);
  } finally {
    await c.close();
  }
});

test("super_admin sees the Development Agent Console with 15 agents and the AI-off state", async ({ browser }) => {
  test.setTimeout(120_000);
  const su = newUser("SuperAdmin");
  const c = await browser.newContext({ baseURL: BASE, serviceWorkers: "block", viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const p = await c.newPage();
  try {
    await signUpAndConfirm(p, su);
    await createHotel(p, { org: `SA Org ${stamp}`, property: "SA Hotel", demo: false });
    // Same logic as supabase/manual/promote-super-admin.sql, for a throw-away LOCAL test user only (refuses if another super_admin exists).
    if (!/^[\w.+@-]+$/.test(su.email)) throw new Error("unexpected email");
    superAdminEmail = su.email;
    const others = psql(`select count(*) from public.profiles where platform_role = 'super_admin'`);
    expect(others, "another super_admin already exists in the local DB; the 'exactly one' rule forbids a second").toBe("0");
    psql(`do $$ declare v_id uuid; begin
      select id into v_id from auth.users where lower(email) = lower('${su.email}');
      if v_id is null then raise exception 'no such user'; end if;
      update public.profiles set platform_role = 'super_admin' where id = v_id;
      insert into public.audit_logs (organization_id, actor_id, action, entity, entity_id, details)
        values (null, null, 'platform.super_admin_promoted', 'profile', v_id, jsonb_build_object('method', 'e2e-test-sql'));
    end $$`);
    await p.goto("/agents");
    await expect(p.getByRole("heading", { name: "Development Agent Console" })).toBeVisible();
    await expect(p.getByTestId("agent-list").locator("li")).toHaveCount(15);
    const status = p.getByTestId("console-status");
    await expect(status).toContainText("AI provider");
    await expect(status).toContainText("Switched off");
    await expect(p.getByText(/Live AI is switched off to avoid any cost/)).toBeVisible();
    await expect(p.getByRole("button", { name: /^Send/ })).toBeDisabled();
    await shot(p, "12-console-agent-list");
    const { token } = await passwordLogin(su.email, su.password);
    const r = await fetch(`${BASE}/api/dev-agents`, { headers: { authorization: `Bearer ${token}` } });
    expect(r.status).toBe(200);
    const body = (await r.json()) as { agents: unknown[]; config: { ai_configured: boolean } };
    expect(body.agents).toHaveLength(15);
    expect(body.config.ai_configured).toBe(false);
  } finally {
    await c.close();
  }
});

test("mobile (Pixel 7 emulation, Chromium): signed-in dashboard", async ({ browser }) => {
  test.setTimeout(120_000);
  const c = await browser.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 2, baseURL: BASE, serviceWorkers: "block" });
  const p = await c.newPage();
  try {
    await signInViaUi(p, owner);
    await expect(p).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
    await expect(p.getByTestId("kpi-occupancy-value")).toBeVisible();
    await expect(p.getByTestId("weather-card").getByTestId("weather-temp")).toBeVisible({ timeout: 30_000 });
    await shot(p, "13-mobile-pixel7-dashboard");
  } finally {
    await c.close();
  }
});
