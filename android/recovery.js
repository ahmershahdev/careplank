import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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
const adb = (...args) => execFileSync(adbPath, args, { encoding: "utf8", timeout: 20000 });
const foreground = () => adb("shell", "am", "start", "-W", "-n", activity);

async function findControl(pattern, forbidden, previous) {
  let labels = [];
  for (let attempt = 0; attempt < 15; attempt++) {
    await delay(800);
    const file = "/sdcard/recovery.xml";
    if (!adb("shell", "uiautomator", "dump", file).includes("dumped to")) continue;
    const tree = adb("exec-out", "cat", file);
    labels = [...tree.matchAll(/(?:text|content-desc)="([^"]+)"/g)].map(match => match[1]);
    if (forbidden && forbidden.test(tree)) throw Error("Private overview remained visible");
    let retry;
    for (const [node] of tree.matchAll(/<node [^>]+>/g)) {
      if (!pattern.test(node) && !previous?.test(node)) continue;
      const [left, top, right, bottom] = node.match(/bounds="([^"]+)"/)[1].match(/\d+/g).map(Number);
      if (right > left && bottom > top) {
        const tap = () => adb("shell", "input", "tap", String((left + right) >> 1), String((top + bottom) >> 1));
        if (pattern.test(node)) return tap;
        retry = tap;
      }
    }
    if (attempt > 0 && retry) retry();
  }
  throw Error(`Missing Android control ${pattern}. Synthetic labels: ${labels.slice(0, 15).join(", ")}`);
}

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
server.listen(4310, "127.0.0.1");
await once(server, "listening");
try {
  adb("reverse", port, port);
  foreground();
  const explore = /Explore the workspace/i;
  const patient = /Alex Morgan|(?:text|content-desc)="Patient"/i;
  (await findControl(explore))();
  (await findControl(patient, null, explore))();
  await findControl(/Hello, Alex/i, null, patient);
  assert.equal(sessions(), 1);
  adb("shell", "input", "keyevent", "KEYCODE_HOME");
  adb("reverse", "--remove", port);
  server.closeAllConnections();
  await suspendPatient();
  assert.equal(sessions(), 0);
  foreground();
  await findControl(/Offline \| Careplank|Try again|text="Reconnect"/i, /Hello, Alex/i);
  adb("shell", "input", "keyevent", "KEYCODE_HOME");
  await delay(1000);
  adb("reverse", port, port);
  foreground();
  await findControl(/Welcome back|Sign in \| Careplank/i, /Hello, Alex/i);
  console.log("Android resumed offline without the private overview and required sign-in after reconnect.");
} finally {
  server.close();
  server.closeAllConnections();
}
