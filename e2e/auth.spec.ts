import { expect, test } from "@playwright/test";
import { env } from "./helpers/env";
import { newUser, signInViaUi, signOutViaUi, signUpAndConfirm, type TestUser } from "./helpers/users";
import { messageIdsFor, waitForEmail } from "./helpers/mailpit";

// REAL local Supabase Auth + Mailpit. No mocks.
test.describe.configure({ mode: "serial" });

const u: TestUser = newUser("Auth");

test("sign-up shows 'check your email', Mailpit link confirms and signs in via /auth/callback -> onboarding", async ({ page }) => {
  await signUpAndConfirm(page, u);
  await expect(page.getByRole("heading", { name: "Set up your hotel" })).toBeVisible();
  // signed in: public-only pages bounce to the app
  await page.goto("/login");
  await expect(page).toHaveURL(/\/onboarding$/);
});

test("weak password is rejected by the client form (field error) and not submitted", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Display name").fill("Weak Pw");
  await page.getByLabel("Email").fill(newUser("weak").email);
  await page.getByLabel("Password").fill("short1A");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Use at least 10 characters.")).toBeVisible();
  await expect(page.getByTestId("check-email")).toHaveCount(0);
  await page.getByLabel("Password").fill("alllowercase12345");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Include an uppercase letter.")).toBeVisible();
});

test("weak password is ALSO rejected by the server (direct GoTrue call bypassing the UI)", async () => {
  const res = await fetch(`${env.supabaseUrl}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: env.publishableKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: newUser("srvweak").email, password: "alllowercase12345" }),
  });
  expect(res.status).toBe(422);
  const body = (await res.json()) as { error_code?: string };
  expect(body.error_code).toBe("weak_password");
});

test("wrong password shows an alert and does not sign in", async ({ page }) => {
  await signInViaUi(page, { ...u, password: "Wrong-Password-123" });
  await expect(page.getByRole("alert")).toContainText("Email or password is incorrect.");
  await expect(page).toHaveURL(/\/login$/);
});

test("unknown email gets the same message as a wrong password (no account enumeration)", async ({ page }) => {
  await signInViaUi(page, { ...newUser("ghost"), password: "Wrong-Password-123" });
  await expect(page.getByRole("alert")).toContainText("Email or password is incorrect.");
});

test("correct login works and sign out returns to /login", async ({ page }) => {
  await signInViaUi(page, u);
  await expect(page).toHaveURL(/\/onboarding$/); // confirmed user without hotel yet
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("protected routes redirect to /login when signed out", async ({ page }) => {
  for (const route of ["/dashboard", "/rooms", "/settings", "/admin", "/onboarding", "/update-password"]) {
    await page.goto(route);
    await expect(page, `route ${route}`).toHaveURL(/\/login$/);
  }
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("password reset request shows confirmation and a real email arrives in Mailpit", async ({ page }) => {
  const before = await messageIdsFor(u.email);
  await page.goto("/reset-password");
  await page.getByLabel("Email").fill(u.email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByTestId("reset-sent")).toBeVisible();
  const msg = await waitForEmail(u.email, { subject: /reset|recover/i, afterIds: before });
  expect(msg.HTML + msg.Text).toContain("/auth/v1/verify");
});

test("password reset for an UNKNOWN email shows the same confirmation (no enumeration)", async ({ page }) => {
  await page.goto("/reset-password");
  await page.getByLabel("Email").fill(newUser("nobody").email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByTestId("reset-sent")).toBeVisible();
});

// REDIRECT-ONLY: real Google login is NOT tested (dummy client id, no Google account/consent screen).
test("Continue with Google starts a PKCE OAuth request to local Supabase /auth/v1/authorize [request shape]", async ({ page }) => {
  await page.goto("/login");
  const authorize = page.waitForRequest((r) => r.url().includes("/auth/v1/authorize?"));
  await page.getByRole("button", { name: "Continue with Google" }).click();
  const url = new URL((await authorize).url());
  expect(url.origin).toBe(env.supabaseUrl);
  expect(url.searchParams.get("provider")).toBe("google");
  expect(url.searchParams.get("redirect_to")).toBe("http://127.0.0.1:4173/auth/callback");
  expect(url.searchParams.get("code_challenge")).toBeTruthy();
  expect(url.searchParams.get("code_challenge_method")).toMatch(/s256/i);
});

test("Continue with Google: Supabase redirects toward accounts.google.com with dummy client_id and callback redirect_uri [redirect-only]", async ({ page }) => {
  // Precondition probe: GoTrue fetches Google's OIDC discovery document when /authorize is called. If the
  // local auth container cannot reach Google (sandbox proxy/TLS), the redirect can never happen -> skip, loudly.
  const probe = await fetch(
    `${env.supabaseUrl}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent("http://127.0.0.1:4173/auth/callback")}&code_challenge=abc&code_challenge_method=s256`,
    { headers: { apikey: env.publishableKey }, redirect: "manual" },
  );
  const probeBody = probe.status >= 400 ? await probe.text() : "";
  test.skip(
    probe.status === 400 && /x509|openid-configuration|certificate/i.test(probeBody),
    "ENVIRONMENT: local GoTrue cannot fetch accounts.google.com/.well-known/openid-configuration (TLS x509 unknown authority behind the sandbox proxy); redirect not testable here",
  );
  expect([301, 302, 303, 307]).toContain(probe.status);

  let googleUrl: URL | null = null;
  await page.route("https://accounts.google.com/**", async (route) => {
    googleUrl = new URL(route.request().url());
    await route.fulfill({ status: 200, contentType: "text/html", body: "<html><body>intercepted google</body></html>" });
  });
  await page.goto("/login");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect.poll(() => googleUrl?.hostname ?? "", { timeout: 15_000 }).toBe("accounts.google.com");
  expect(googleUrl!.searchParams.get("client_id")).toBe("local-dummy-client-id.apps.googleusercontent.com");
  const redirectUri = googleUrl!.searchParams.get("redirect_uri") ?? "";
  expect(redirectUri).toContain("/auth/v1/callback");
  expect(redirectUri.startsWith(env.supabaseUrl)).toBe(true);
});
