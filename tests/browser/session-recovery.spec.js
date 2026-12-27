import { test, expect } from "./coverage-fixture.js";
import { withWorkspace } from "./isolated-workspace.js";

async function openWorkspace(context, id) {
  const page = await context.newPage();
  await page.goto("/demo");
  await page.locator(`form:has(input[value="${id}"]) button.role-option`).click();
  await expect(page).toHaveURL("/app/overview");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toHaveAccessibleName(/\S/);
  await expect(page.getByRole("link", { name: /^Notifications/ })).toBeVisible();
  return page;
}

async function disconnect(page) {
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "You're offline." })).toBeVisible();
  await expect(page.locator("#sidebar")).toHaveCount(0);
  await expect(page.getByRole("main")).toMatchAriaSnapshot(`
    - main:
      - heading "You're offline." [level=1]
      - paragraph: Reconnect to access your secure workspace. No changes have been submitted.
      - paragraph:
        - link "Try again"
  `);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Try again" })).toBeFocused();
}

async function reconnect(page) {
  const context = page.context();
  await context.setOffline(false);
  // Chromium can restore page networking before the worker handling navigation.
  const [worker] = context.serviceWorkers();
  await expect.poll(() => worker.evaluate(() =>
    fetch("/health", { cache: "no-store" }).then(response => response.ok, () => false)
  )).toBe(true);
  await page.keyboard.press("Enter");
}

test("keyboard reconnect respects clinic suspensions across all six roles", async ({ browser }) => {
  test.setTimeout(180_000);
  await withWorkspace(4385, async (baseURL) => {
    const admin = await browser.newContext({ baseURL });
    try {
      const operator = await openWorkspace(admin, "admin");
      await disconnect(operator);
      await reconnect(operator);
      await expect(operator).toHaveURL("/app/overview");
      await expect(operator.locator("#sidebar")).toBeAttached();
      await operator.goto("/app/operations");

      for (const id of ["patient", "caregiver", "clinician", "scheduler", "records"]) {
        await test.step(id, async () => {
          const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
          try {
            const page = await openWorkspace(context, id);
            await disconnect(page);
            const account = operator.locator(`details:has(input[name=id][value="${id}"])`);
            await account.locator("summary").click();
            await account.getByLabel("Reason").fill("Synthetic offline recovery test");
            operator.once("dialog", (dialog) => dialog.accept());
            await account.getByRole("button", { name: "Suspend account" }).click();
            await expect(operator.locator(`form[action="/action/reinstate-account"] input[value="${id}"]`)).toBeAttached();
            await reconnect(page);
            await expect(page).toHaveURL("/login");
            await expect(page.getByLabel("Email address")).toBeVisible();
            await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveAccessibleName(/\S/);
            await expect(page.getByRole("link", { name: /^Notifications/ })).toHaveCount(0);
            await page.goBack();
            await expect(page.locator("#sidebar")).toHaveCount(0);
            await page.goto("/app/overview");
            await expect(page).toHaveURL("/login");
          } finally {
            await context.close();
          }
        });
      }
    } finally {
      await admin.close();
    }
  });
});
