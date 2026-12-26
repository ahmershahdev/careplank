import { createApp } from "../../src/server.js";
import { captchaSettings } from "../../src/auth.js";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import instrument from "istanbul-lib-instrument";
const { createInstrumenter } = instrument;

const port = Number(process.env.PORT ?? 4173);
let scannerUnavailable = true;
const app = createApp({
  database: ":memory:",
  host: "127.0.0.1",
  port,
  origin: `http://127.0.0.1:${port}`,
  demo: true,
  browserScript: createInstrumenter({
    coverageVariable: "__coverage__",
    coverageGlobalScope: "window",
    coverageGlobalScopeFunc: false,
    compact: false,
  }).instrumentSync(readFileSync("public/app.js", "utf8"), "public/app.js"),
  captcha: captchaSettings({ RECAPTCHA_MODE: "local" }, true),
  attachmentScanner: async (bytes) => {
    const content = bytes.toString("utf8");
    if (
      content === "Synthetic quarantine retry scenario" &&
      scannerUnavailable
    ) {
      scannerUnavailable = false;
      throw new Error("Synthetic scanner outage");
    }
    if (content === "Synthetic scanner rejection scenario") return "Rejected";
    return "Clean";
  },
  emailDelivery: async (message) => {
    mkdirSync("test-results", { recursive: true });
    writeFileSync("test-results/email-fixture.json", JSON.stringify(message));
  },
});
await app.store.provision("patient2", "browser-synthetic-password-2026");
app.server.listen(app.port, app.host);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => app.server.close(() => process.exit(0)));
