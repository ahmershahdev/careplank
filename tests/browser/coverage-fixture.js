import { test as base, expect } from "@playwright/test";
import coverage from "istanbul-lib-coverage";
const { createCoverageMap } = coverage;
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export async function installCoverage(context) {
  await context.addInitScript(() => {
    try {
      const previous = sessionStorage.getItem("__careplank_test_coverage");
      if (previous) window.__coverage__ = JSON.parse(previous);
    } catch {}
    window.addEventListener("DOMContentLoaded", () =>
      window.addEventListener(
        "pagehide",
        () => {
          try {
            if (window.__coverage__)
              sessionStorage.setItem(
                "__careplank_test_coverage",
                JSON.stringify(window.__coverage__),
              );
          } catch {}
        },
        { once: true },
      ),
    );
  });
}
export async function saveCoverage(
  context,
  testInfo,
  name = "browser.coverage.json",
) {
  const map = createCoverageMap({});
  for (const page of context.pages()) {
    if (page.isClosed()) continue;
    try {
      const coverage = await page.evaluate(() => window.__coverage__ ?? null);
      if (coverage) map.merge(coverage);
    } catch {}
  }
  if (map.files().length) {
    const file = testInfo.outputPath(name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(map.toJSON()));
  }
}
export const test = base.extend({
  coverage: [
    async ({ context }, use, testInfo) => {
      await installCoverage(context);
      await use();
      await saveCoverage(context, testInfo);
    },
    { auto: true },
  ],
});
export { expect };
