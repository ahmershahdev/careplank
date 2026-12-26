import { defineConfig } from "@playwright/test";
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
      use: { browserName: "firefox" },
    },
    {
      name: "webkit",
      testMatch: "**/compatibility.spec.js",
      use: { browserName: "webkit" },
    },
  ],
  webServer: {
    command: "node tests/browser/server.js",
    url: "http://127.0.0.1:4173/health",
    env: {
      HOST: "127.0.0.1",
      PORT: "4173",
      APP_ORIGIN: "http://127.0.0.1:4173",
      DATABASE_PATH: ":memory:",
      DEMO_MODE: "true",
    },
    reuseExistingServer: false,
  },
  reporter: "list",
});
