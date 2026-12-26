import { once } from "node:events";
import { createApp } from "../../src/server.js";
import { captchaSettings } from "../../src/auth.js";

// Keep seeded grants and login quotas independent of unrelated journeys.
export async function withWorkspace(port, run) {
  const app = createApp({
    host: "127.0.0.1",
    database: ":memory:",
    port,
    origin: "http://127.0.0.1:" + port,
    demo: true,
    captcha: captchaSettings({ RECAPTCHA_MODE: "local" }, true),
  });
  const server = app.server;
  try {
    server.listen(port, app.host);
    await once(server, "listening");
    await run("http://127.0.0.1:" + server.address().port);
  } finally {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  }
}
