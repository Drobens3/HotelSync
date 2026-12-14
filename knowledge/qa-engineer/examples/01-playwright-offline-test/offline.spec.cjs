// @playwright/test example (CommonJS so it resolves the runner from frontend/node_modules via NODE_PATH).
const { test, expect } = require("@playwright/test");
const html = `<!doctype html><html lang="en"><body>
<div role="status" id="net" hidden>You are offline. Changes cannot be saved.</div>
<form id="f"><label>Guest name <input name="guest" required></label><button id="save">Create reservation</button></form>
<script>
const net = document.getElementById('net'), save = document.getElementById('save');
const sync = () => { net.hidden = navigator.onLine; save.disabled = !navigator.onLine; };
addEventListener('online', sync); addEventListener('offline', sync); sync();
</script></body></html>`;

test("offline banner appears and mutating actions are disabled", async ({ page, context }) => {
  await page.setContent(html);
  await expect(page.getByRole("button", { name: "Create reservation" })).toBeEnabled();
  await context.setOffline(true);
  await expect(page.getByRole("status")).toHaveText(/offline/);
  await expect(page.getByRole("button", { name: "Create reservation" })).toBeDisabled();
  await context.setOffline(false);
  await expect(page.getByRole("status")).toBeHidden();
});

test("mocked API: reservation create shows server result, never a fake success", async ({ page }) => {
  // [MOCKED] page.route intercepts the request; no real backend involved.
  await page.route("**/api/reservations", (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: { code: "room_unavailable", message: "Room 101 is already booked for those dates" } }) }));
  await page.setContent(`<button id="b">Book</button><p id="out"></p><script>
    b.onclick = async () => { const r = await fetch('http://127.0.0.1:9/api/reservations', { method: 'POST' }).catch(() => null);
      document.getElementById('out').textContent = r && r.ok ? 'Booked' : 'Not booked: ' + (r ? (await r.json()).error.message : 'network'); };</script>`);
  await page.click("#b");
  await expect(page.locator("#out")).toHaveText("Not booked: Room 101 is already booked for those dates");
});
