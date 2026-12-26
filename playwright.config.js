import { defineConfig } from "@playwright/test";
// Each engine needs independent synthetic data and request quotas.
const ports = { chromium: 4173, firefox: 4174, webkit: 4175 };
const origin = (port) => `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        browserName: "chromium",
        baseURL: origin(ports.chromium),
        launchOptions: {
          executablePath: process.env.PLAYWRIGHT_CHROME_PATH,
          args: [
            "--use-fake-ui-for-media-stream",
            "--use-fake-device-for-media-stream",
            "--disable-background-timer-throttling",
            "--disable-renderer-backgrounding",
          ],
        },
      },
    },
    {
      name: "firefox",
      testMatch: "**/compatibility.spec.js",
      use: { browserName: "firefox", baseURL: origin(ports.firefox) },
    },
    {
      name: "webkit",
      testMatch: "**/compatibility.spec.js",
      use: { browserName: "webkit", baseURL: origin(ports.webkit) },
    },
  ],
  webServer: Object.values(ports).map((port) => ({
    command: "node tests/browser/server.js",
    url: origin(port) + "/health",
    env: { PORT: String(port) },
    reuseExistingServer: false,
  })),
  reporter: "list",
});
