import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { join, isAbsolute } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { request } from "@playwright/test";
import { createApp } from "../src/server.js";

const origin = "http://127.0.0.1:4310";
const port = "tcp:4310";
const activity = "dev.ahmershah.careplank/.MainActivity";
const sdk = process.env.ANDROID_HOME;
assert.ok(sdk && isAbsolute(sdk), "Set ANDROID_HOME to the installed SDK");
const adbPath = join(sdk, "platform-tools", "adb");
const run = promisify(execFile);
const adb = (...args) => run(adbPath, args, { encoding: "utf8", timeout: 20000 });
const foreground = () => adb("shell", "am", "start", "-W", "-n", activity);

async function suspendPatient() {
  const admin = await request.newContext({ baseURL: origin, extraHTTPHeaders: { origin } });
  try {
    for (const [path, action, fields] of [
      ["/demo", "login", { id: "admin" }],
      ["/app/operations", "suspend-account", { id: "patient", days: "1", reason: "Synthetic recovery test" }],
    ]) {
      const page = await admin.get(path);
      const csrf = (await page.text()).match(/name="csrf" value="([^"]+)"/)[1];
      const result = await admin.post("/action/" + action, {
        form: { csrf, request_id: crypto.randomUUID(), ...fields },
        maxRedirects: 0,
      });
      assert.equal(result.status(), 303);
    }
  } finally {
    await admin.dispose();
  }
}

const { server, store } = createApp({ host: "127.0.0.1", port: 4310, origin, demo: true, database: ":memory:" });
const sessions = () => store.get("SELECT count(*) AS n FROM sessions WHERE user_id='patient'").n;
async function resume(phase) {
  await adb("shell", "input", "keyevent", "KEYCODE_HOME");
  await delay(2000);
  if (phase === "offline") {
    await adb("reverse", port, port);
  } else if (phase === "revalidated") {
    assert.equal(sessions(), 1);
    await adb("reverse", "--remove", port);
    server.closeAllConnections();
    await suspendPatient();
    assert.equal(sessions(), 0);
  }
  assert.equal(sessions(), phase === "signed-in" ? 1 : 0);
  await foreground();
}

server.listen(4310, "127.0.0.1");
await once(server, "listening");
try {
  await adb("reverse", port, port);
  const runner = spawn(adbPath, [
    "shell", "am", "instrument", "-w", "-r", "dev.ahmershah.careplank/.RecoveryTest",
  ], { timeout: 260000, stdio: ["ignore", "pipe", "inherit"] });
  const completed = once(runner, "close");
  const phases = [];
  for await (const line of createInterface({ input: runner.stdout })) {
    console.log(line);
    const phase = line.match(/^INSTRUMENTATION_STATUS: phase=(.+)$/)?.[1];
    if (!phase) continue;
    phases.push(phase);
    if (["signed-in", "revalidated", "offline"].includes(phase)) await resume(phase);
  }
  assert.equal((await completed)[0], 0);
  assert.deepEqual(phases, ["home", "demo", "signed-in", "revalidated", "offline", "signed-out"]);
} finally {
  server.close();
  server.closeAllConnections();
}
