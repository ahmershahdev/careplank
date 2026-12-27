import { withWorkspace } from "./isolated-workspace.js";
import { test, expect } from "./coverage-fixture.js";
import AxeBuilder from "@axe-core/playwright";

test("public site and authentication are accessible on phones", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Care that comes together." }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  const scene = page.locator(".diorama img");
  await expect(scene).toBeVisible();
  await expect
    .poll(() => scene.evaluate((img) => img.complete && img.naturalWidth > 0))
    .toBe(true);
  await expect
    .poll(() =>
      page.evaluate(async () => {
        await document.fonts.ready;
        return document.fonts.check('800 48px "Manrope"');
      }),
    )
    .toBe(true);
  const landing = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    landing.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  await page.goto("/login");
  await expect(page.getByLabel("Email address")).toBeVisible();
  await expect(page.locator(".auth-image,.password-strength")).toHaveCount(0);
  const auth = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    auth.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
});

test("mobile patient navigation and scanned record downloads work across browsers", async ({
  page,
  browserName,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo");
  await page
    .getByRole("button", { name: "Patient Alex Morgan", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Hello, Alex." }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.evaluate(async () => {
    await document.fonts.ready;
    const buttons = [...document.querySelectorAll(".button.primary")];
    await Promise.all(
      buttons.flatMap((button) =>
        button.getAnimations().map((animation) => animation.finished),
      ),
    );
  });
  const dash = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    dash.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map(({ target, failureSummary }) => ({
        target,
        failureSummary,
      })),
    })),
  ).toEqual([]);
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  const drawer = page.locator("#sidebar");
  await expect(drawer).toHaveClass(/\bopen\b/);
  await drawer.evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished)),
  );
  const recordsPage = page.waitForResponse(
    (response) =>
      response.request().isNavigationRequest() &&
      new URL(response.url()).pathname === "/app/records",
  );
  await page.getByRole("link", { name: "Health records", exact: true }).click();
  expect((await recordsPage).status()).toBe(200);
  await expect(page).toHaveURL(/\/app\/records$/);
  await page
    .getByLabel("Document title")
    .fill(`Compatibility document ${browserName}`);
  await page
    .getByLabel("Document text")
    .fill("Synthetic cross-browser record.");
  await page.getByRole("button", { name: "Save record" }).click();
  const record = page
    .locator(".record")
    .filter({ hasText: `Compatibility document ${browserName}` });
  await record.getByText("Read record", { exact: true }).click();
  await record.getByText("Attach a file", { exact: true }).click();
  await record.locator("input[type=file]").setInputFiles({
    name: "synthetic-note.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Synthetic browser upload"),
  });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "load" }),
    record.getByRole("button", { name: "Upload for scanning" }).click(),
  ]);
  await expect(
    record.getByText(`Compatibility document ${browserName}`),
  ).toBeVisible();
  await record.getByText("Read record", { exact: true }).click();
  const download = record.getByRole("link", { name: "synthetic-note.txt" });
  await expect(download).toBeVisible();
  const response = await page.request.get(await download.getAttribute("href"));
  expect(response.status()).toBe(200);
  expect(await response.text()).toBe("Synthetic browser upload");
});

test("hospital tour and back-to-top control work with keyboard and reduced motion", async ({
  page,
}) => {
  await page.goto("/");
  const menu = page.locator(".tour-menu");
  await menu.locator("summary").press("Enter");
  await expect(menu.getByRole("link", { name: "Messages" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu.locator("summary")).toBeFocused();
  await menu.locator("summary").click();
  await menu.getByRole("link", { name: "Messages" }).click();
  await expect(page.locator("#guide-messages p")).toBeVisible();
  const button = page.getByRole("button", { name: "Back to top" });
  await button.click();
  await expect(page.locator(".spray i").first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await expect(button).toBeHidden();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.locator(".care-tools a").first().click();
  await button.press("Enter");
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator(".skip")).toBeFocused();
  const scene = await page.locator(".diorama img").boundingBox();
  const tools = await page.locator(".care-tools").boundingBox();
  expect(scene.y + scene.height).toBeLessThanOrEqual(tools.y);
});

test("all seeded workspaces support phone navigation and accessible content", async ({ browser, browserName }) => {
  test.setTimeout(150_000);
  const port = { chromium: 4381, firefox: 4382, webkit: 4383 }[browserName];
  await withWorkspace(port, async (baseURL) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    try {
      const page = await context.newPage();
      await page.goto("/demo");
      const roles = page.locator("form[action='/action/login'] button");
      const names = await roles.allTextContents();
      expect(names).toHaveLength(9);
      for (const [index, name] of names.entries()) {
        await roles.nth(index).click();
        await expect(page).toHaveURL("/app/overview");
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        const scan = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        const violations = scan.violations.map(({ id, nodes }) => ({
          id,
          nodes: nodes.map(({ target, failureSummary }) => [target, failureSummary]),
        }));
        expect(violations, name).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(390);
        const menu = page.getByRole("button", { name: "Toggle navigation" });
        await menu.focus();
        await page.keyboard.press("Enter");
        await expect(page.locator("#sidebar")).toHaveClass(/\bopen\b/);
        await page.keyboard.press("Escape");
        await expect(page.locator("#sidebar")).not.toHaveClass(/\bopen\b/);
        await context.clearCookies();
        await page.goto("/demo");
      }
    } finally {
      await context.close();
    }
  });
});
