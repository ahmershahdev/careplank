import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { randomInt } from "node:crypto";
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

async function waitForScreen(pattern, label) {
  const deadline = Date.now() + 45000;
  let owner;
  while (Date.now() < deadline) {
    const { stdout } = await adb("exec-out", "uiautomator", "dump", "/dev/tty");
    owner = stdout.match(/package="([\w.]+)"/)?.[1] ?? owner;
    if (pattern.test(stdout)) return;
    await delay(500);
  }
  throw new Error(`Timed out waiting for ${label}, active package: ${owner}`);
}

async function verifyDeviceChallenge(avd) {
  // Only the temporary emulator created by test-android.sh can enroll a credential.
  assert.match(avd, /^recovery-[0-9a-f]{16}$/);
  assert.equal(process.env.ANDROID_SERIAL, "emulator-5560");
  assert.equal((await adb("emu", "avd", "name")).stdout.split(/\r?\n/)[0].trim(), avd);
  const pin = String(randomInt(100000, 1000000));
  await adb("shell", "am", "force-stop", activity.split("/")[0]);
  await adb("shell", "input", "keyevent", "KEYCODE_HOME");
  try {
    const result = await adb("shell", "locksettings", "set-pin", pin);
    assert.ok(/pin set/i.test(result.stdout));
  } catch {
    throw new Error("Failed to enroll the temporary emulator credential");
  }
  const challenge = async () => {
    await adb("shell", "am", "start", "-n", activity);
    await waitForScreen(/Unlock Careplank/, "the device credential prompt");
  };
  await challenge();
  // The first Back can dismiss just the system keyboard on a PIN prompt.
  await adb("shell", "input", "keyevent", "KEYCODE_BACK");
  await delay(1200);
  const screen = await adb("exec-out", "uiautomator", "dump", "/dev/tty");
  if (screen.stdout.includes("Unlock Careplank")) {
    await adb("shell", "input", "keyevent", "KEYCODE_BACK");
  }
  await waitForScreen(/package="[^"]*launcher[^"]*"/i, "launcher after cancellation");
  console.log("Cancelled device authentication returned to the launcher.");
  await challenge();
  await delay(1000);
  try {
    await adb("shell", "input", "text", pin);
  } catch {
    throw new Error("Could not enter the temporary emulator credential");
  }
  await adb("shell", "input", "keyevent", "KEYCODE_ENTER");
  await waitForScreen(/Care that comes together|Sign in/, "the public workspace after unlock");
  console.log("Enrolled device authentication opened the public workspace.");
}

async function actAs(id, operation) {
  const client = await request.newContext({ baseURL: origin, extraHTTPHeaders: { origin } });
  try {
    for (const [path, action, fields] of [
      ["/demo", "login", { id }],
      operation,
    ]) {
      const page = await client.get(path);
      const csrf = (await page.text()).match(/name="csrf" value="([^"]+)"/)[1];
      const result = await client.post("/action/" + action, {
        form: { csrf, request_id: crypto.randomUUID(), ...fields },
        maxRedirects: 0,
      });
      assert.equal(result.status(), 303);
    }
  } finally {
    await client.dispose();
  }
}

const { server, store } = createApp({ host: "127.0.0.1", port: 4310, origin, demo: true, database: ":memory:" });
const sessions = () => store.get("SELECT count(*) AS n FROM sessions WHERE user_id='patient'").n;
async function resume(phase) {
  await adb("shell", "input", "keyevent", "KEYCODE_HOME");
  await delay(2000);
  if (phase === "offline" || phase === "revoked-offline") {
    await adb("reverse", port, port);
  } else if (phase === "revalidated" || phase === "received") {
    assert.equal(sessions(), 1);
    await adb("reverse", "--remove", port);
    server.closeAllConnections();
    if (phase === "revalidated") {
      await actAs("clinician", ["/app/messages?with=patient", "message", {
        id: "patient", body: "Synthetic reconnect message",
      }]);
    } else {
      await actAs("admin", ["/app/operations", "suspend-account", {
        id: "patient", days: "1", reason: "Synthetic recovery test",
      }]);
    }
  }
  assert.equal(sessions(), ["received", "revoked-offline"].includes(phase) ? 0 : 1);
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
    if (["signed-in", "revalidated", "offline", "received", "revoked-offline"].includes(phase)) await resume(phase);
  }
  assert.equal((await completed)[0], 0);
  if (process.env.CAREPLANK_TEST_AVD) await verifyDeviceChallenge(process.env.CAREPLANK_TEST_AVD);
  assert.deepEqual(phases, [
    "home", "demo", "signed-in", "revalidated", "offline", "restored",
    "camera-request", "camera-denied", "private-preview", "received", "revoked-offline", "signed-out",
  ]);
} finally {
  server.close();
  server.closeAllConnections();
}
