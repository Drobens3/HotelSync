import { randomBytes } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { extractVerifyLink, waitForEmail } from "./mailpit";

export interface TestUser { email: string; password: string; displayName: string }

/** Unique throw-away user. Password satisfies the local policy (>=10 chars, lower+upper+digit). */
export function newUser(label = "User"): TestUser {
  const id = randomBytes(5).toString("hex");
  return { email: `e2e+${id}@example.com`, password: `Aa1-${randomBytes(9).toString("hex")}`, displayName: `E2E ${label} ${id}` };
}

/** Sign up through the UI, confirm via the real Mailpit email, land signed in via /auth/callback. */
export async function signUpAndConfirm(page: Page, u: TestUser): Promise<void> {
  await page.goto("/signup");
  await page.getByLabel("Display name").fill(u.displayName);
  await page.getByLabel("Email").fill(u.email);
  await page.getByLabel("Password").fill(u.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByTestId("check-email")).toContainText(u.email);
  const msg = await waitForEmail(u.email, { subject: /confirm/i });
  // Same browser context: PKCE code verifier lives in this page's localStorage.
  await page.goto(extractVerifyLink(msg));
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 20_000 });
}

export async function signInViaUi(page: Page, u: TestUser): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(u.email);
  await page.getByLabel("Password").fill(u.password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function signOutViaUi(page: Page): Promise<void> {
  // Desktop sidebar and mobile header each render a Sign out button; only one is visible.
  await page.getByRole("button", { name: "Sign out" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/login$/);
}

/** Onboarding form -> real create_organization RPC. */
export async function createHotel(page: Page, opts: { org: string; property: string; demo?: boolean }): Promise<void> {
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.getByLabel("Organization name").fill(opts.org);
  await page.getByLabel("Property name").fill(opts.property);
  const demo = page.getByRole("checkbox");
  if ((opts.demo ?? true) !== (await demo.isChecked())) await demo.click();
  await page.getByRole("button", { name: "Create hotel" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
}

/** sign up + confirm + create hotel, all through the UI. */
export async function provisionUser(page: Page, label: string, hotel?: { org: string; property: string }) {
  const u = newUser(label);
  await signUpAndConfirm(page, u);
  const names = hotel ?? { org: `Org ${label} ${u.email.slice(4, 12)}`, property: `Hotel ${label} ${u.email.slice(4, 12)}` };
  await createHotel(page, names);
  return { user: u, ...names };
}
