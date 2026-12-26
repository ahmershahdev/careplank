import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync } from "node:fs";
import { isAbsolute } from "node:path";
import { createApp } from "../src/server.js";

const executable = process.env.K6_BIN;
if (!executable || !isAbsolute(executable)) {
  throw new Error("Set K6_BIN to the absolute path of the installed k6 executable.");
}

const host = "127.0.0.1";
const port = 4199;
const app = createApp({
  host,
  port,
  demo: true,
  database: ":memory:",
  origin: `http://${host}:${port}`,
});
app.store.run(
  "INSERT INTO users VALUES(?,?,?,?,?)",
  "patient3",
  "Synthetic Patient 3",
  "patient",
  "patient3@example.invalid",
  "northwood",
);
mkdirSync("runtime/reports", { recursive: true });
app.server.listen(port, host);
await once(app.server, "listening");
try {
  const child = spawn(
    executable,
    [
      "run",
      "--quiet",
      "--no-usage-report",
      "--summary-export=runtime/reports/k6.json",
      "scripts/k6-workspace.js",
    ],
    { stdio: "inherit" },
  );
  const [code] = await once(child, "exit");
  process.exitCode = code ?? 1;
} finally {
  app.server.close();
  await once(app.server, "close");
}
