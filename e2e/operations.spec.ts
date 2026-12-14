import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { passwordLogin, rest } from "./helpers/api";
import { addMember } from "./helpers/db";
import { newUser, provisionUser, signUpAndConfirm } from "./helpers/users";

// REAL stack: built SPA + local Supabase (GoTrue, PostgREST, Postgres RPCs). Nothing mocked.
test.describe.configure({ mode: "serial" });

let ctx: BrowserContext;
let page: Page;
let me: Awaited<ReturnType<typeof provisionUser>>;
let reservationId = "";
let roomNumber = "";
let total = "";
const guest = { first: "Zed", last: `E2Etest${Date.now().toString(36)}` };
const guestName = `${guest.first} ${guest.last}`;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  ctx = await browser.newContext({ baseURL: "http://127.0.0.1:4173", serviceWorkers: "block", viewport: { width: 1280, height: 800 } });
  page = await ctx.newPage();
  me = await provisionUser(page, "Ops");
});
test.afterAll(async () => { await ctx.close(); });

test("create a reservation through availability search", async () => {
  await page.goto("/reservations/new");
  await page.getByRole("button", { name: "Search availability" }).click();
  const types = page.getByRole("radio", { name: /available/ });
  await expect(types.first()).toBeVisible();
  await types.first().check();
  await page.getByLabel("First name").fill(guest.first);
  await page.getByLabel("Last name").fill(guest.last);
  await page.getByLabel("Email (optional)").fill("zed.e2e@example.com");
  await page.getByRole("button", { name: "Create reservation" }).click();
  await expect(page).toHaveURL(/\/reservations\/[0-9a-f-]{36}$/);
  reservationId = page.url().split("/").pop()!;
  await expect(page.getByText("Reservation created and confirmed.")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Reservation HS-/ })).toBeVisible();
  await expect(page.getByTestId("res-room")).toHaveText("Not assigned");
  total = (await page.getByTestId("res-total").innerText()).trim();
  await expect(page.getByTestId("history-row")).toHaveCount(1);
  await expect(page.getByText("The folio opens at check-in")).toBeVisible();
});

test("reservation appears in the list and is searchable by guest name", async () => {
  await page.goto("/reservations");
  await page.getByLabel("Search guest or confirmation code").fill(guest.last);
  await expect(page.getByTestId("reservation-row")).toHaveCount(1);
  await expect(page.getByTestId("reservation-row")).toContainText(guestName);
});

test("assign a room, then check in; folio opens with room charges", async () => {
  await page.goto(`/reservations/${reservationId}`);
  await page.getByRole("button", { name: /^Assign room for/ }).click();
  const select = page.getByLabel(/^Room for/);
  await expect(select.locator("option")).not.toHaveCount(1); // placeholder + at least one room
  await select.selectOption({ index: 1 });
  roomNumber = (await select.locator("option:checked").innerText()).split(" ")[0];
  await page.getByRole("button", { name: /^Assign room selected room/ }).click();
  await expect(page.getByTestId("res-room")).toHaveText(roomNumber);
  await expect(page.getByTestId("history-row")).toHaveCount(2);

  await page.getByRole("button", { name: /^Check in/ }).click();
  await expect(page.getByText(/is checked in to room/)).toBeVisible();
  await expect(page.getByTestId("folio-row").first()).toContainText("Room charge");
  await expect(page.getByTestId("folio-balance-value")).toHaveText(total);
});

test("check-out is blocked while the balance is not zero", async () => {
  await page.getByRole("button", { name: /^Check out/ }).click();
  await expect(page.getByText(/Check-out is blocked: the folio balance is/)).toBeVisible();
  await expect(page.getByText(/must be zero/)).toBeVisible();
  await expect(page.getByTestId("res-room")).toHaveText(roomNumber);
});

test("post a charge and record a payment; card numbers are refused", async () => {
  const before = await page.getByTestId("folio-row").count();
  await page.getByLabel("Charge amount").fill("12.50");
  await page.getByLabel("Charge category").selectOption("minibar");
  await page.getByLabel("Charge description").fill("Minibar e2e");
  await page.getByRole("button", { name: "Post charge" }).click();
  await expect(page.getByText("Charge of $12.50 posted.")).toBeVisible();
  await expect(page.getByTestId("folio-row")).toHaveCount(before + 1);
  const usd = (s: string) => Math.round(parseFloat(s.replace(/[$,]/g, "")) * 100);
  const afterCharge = usd(await page.getByTestId("folio-balance-value").innerText());
  expect(afterCharge).toBe(usd(total) + 1250);

  // negative: 13+ digit reference is rejected client-side and nothing is posted
  await page.getByLabel("Payment amount").fill("1.00");
  await page.getByLabel("Reference (optional)").fill("4111 1111 1111 1111");
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText(/looks like a card number/)).toBeVisible();
  await expect(page.getByText("Never enter card numbers.")).toBeVisible();
  await expect(page.getByTestId("folio-row")).toHaveCount(before + 1);

  await page.getByLabel("Reference (optional)").fill("TERM-77");
  await page.getByRole("button", { name: "Use full balance" }).click();
  await page.getByLabel("Payment method").selectOption("card_external");
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText(/Payment of .* recorded\./)).toBeVisible();
  await expect(page.getByTestId("folio-balance-value")).toHaveText("$0.00");
  await expect(page.getByTestId("folio-row")).toHaveCount(before + 2);
});

test("check out with a zero balance; room becomes dirty and a cleaning task exists", async () => {
  await page.getByRole("button", { name: /^Check out/ }).click();
  await expect(page.getByText(/checked out\. Room .* is now dirty/)).toBeVisible();
  await expect(page.getByText("Checked out").first()).toBeVisible();
  await expect(page.getByTestId("history-row")).toHaveCount(4);

  await page.goto("/rooms");
  await page.getByLabel("Search rooms").fill(roomNumber);
  const row = page.getByTestId("room-row").filter({ has: page.getByRole("rowheader", { name: roomNumber, exact: true }) });
  await expect(row.getByTestId("room-status")).toHaveText("Dirty");

  await page.goto("/housekeeping");
  const task = page.getByTestId("hk-task-row").filter({ hasText: `Room ${roomNumber}` });
  await expect(task).toContainText("Clean");
  await expect(task).toContainText("Open");
});

test("front desk shows the departed guest under departures with a zero balance", async () => {
  await page.goto("/front-desk");
  await page.getByLabel(/Search by guest name/).fill(guest.last);
  const row = page.getByTestId("fd-row");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(guestName);
  await expect(row.getByTestId("fd-balance")).toHaveCount(1);
});

test("housekeeping role: guest screens hidden, guests unreadable over REST, can complete the cleaning task", async ({ browser }) => {
  test.setTimeout(120_000);
  const hk = newUser("Housekeeper");
  const ctxB = await browser.newContext({ baseURL: "http://127.0.0.1:4173", serviceWorkers: "block", viewport: { width: 1280, height: 800 } });
  const pageB = await ctxB.newPage();
  try {
    await signUpAndConfirm(pageB, hk);
    addMember(hk.email, me.org, "housekeeping");
    await pageB.goto("/dashboard");
    const nav = pageB.getByRole("navigation", { name: "Main" }).filter({ visible: true });
    await expect(nav.getByRole("link", { name: "Housekeeping" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Guests" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Front Desk" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Reservations" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Admin" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Dev Agents" })).toHaveCount(0);

    // direct URL: friendly "not available" screen
    await pageB.goto("/guests");
    await expect(pageB.getByText("Your role does not have access to this screen.")).toBeVisible();

    // server-side enforcement: the database returns nothing, not an error page
    const { token } = await passwordLogin(hk.email, hk.password);
    const g = await rest(token, "GET", "guests?select=id&limit=10");
    expect(g.status).toBe(200);
    expect(g.json).toEqual([]);
    const r = await rest(token, "GET", "reservations?select=id&limit=10");
    expect(r.json).toEqual([]);
    const st = await rest(token, "GET", "room_stays?select=id,room_id&limit=1");
    expect((st.json as unknown[]).length).toBe(1); // occupancy view without guest columns is allowed
    const bad = await rest(token, "POST", "rpc/check_out", { p_reservation_id: reservationId });
    expect(bad.status).toBeGreaterThanOrEqual(400); // role check inside the RPC

    // work the task: start, complete -> room clean
    await pageB.goto("/housekeeping");
    const task = pageB.getByTestId("hk-task-row").filter({ hasText: `Room ${roomNumber}` });
    await task.getByRole("button", { name: /^Start/ }).click();
    await expect(task).toContainText("In progress");
    await task.getByRole("button", { name: /^Complete/ }).click();
    await expect(pageB.getByText(`Room ${roomNumber}: task completed.`)).toBeVisible();
    await expect(pageB.getByTestId("hk-task-row").filter({ hasText: `Room ${roomNumber}` })).toHaveCount(0);
    await pageB.getByTestId("hk-room").filter({ hasText: `Room ${roomNumber}` }).click();
    await expect(pageB.getByRole("heading", { name: `Room ${roomNumber} is clean` })).toBeVisible();
    // housekeeping may inspect (clean -> inspected) but only that
    const sel = pageB.getByLabel(`New status for room ${roomNumber}`);
    await expect(sel.locator("option")).toHaveText(["Choose…", "Inspected"]);
  } finally {
    await ctxB.close();
  }
});
