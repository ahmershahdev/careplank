import { dockerExecutable } from "./docker-executable.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { scanWithClamAV } from "../src/attachments.js";

const base = "http://127.0.0.1:4311";
const compose = (...args) =>
  execFileSync(dockerExecutable(), ["compose", ...args], { stdio: "inherit" });
async function waitFor(predicate, label, timeoutMs = 300_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if (await predicate()) return;
    } catch {}
    await delay(1000);
  }
  throw new Error(`${label} failed to become ready`);
}
await waitFor(
  async () =>
    (await fetch(base + "/health", { signal: AbortSignal.timeout(1500) })).ok,
  "Application",
);
await waitFor(
  async () =>
    (await scanWithClamAV(Buffer.from("Synthetic scanner readiness"), {
      timeout: 1500,
    })) === "Clean",
  "Scanner",
);
let cookie = "",
  csrf = "";
async function request(path, options = {}) {
  const url = new URL(base);
  url.pathname = path;
  const response = await fetch(url, {
    redirect: "manual",
    ...options,
    // Use fresh connections across slow Compose restarts without replaying writes.
    headers: {
      connection: "close",
      ...(cookie ? { cookie } : {}),
      ...options.headers,
    },
  });
  if (response.headers.get("set-cookie"))
    cookie = response.headers.get("set-cookie").split(";")[0];
  const body = await response.text();
  const match = body.match(/name="csrf" value="([^"]+)"/);
  if (match) csrf = match[1];
  return { status: response.status, headers: response.headers, body };
}
function download(id) {
  assert.match(id, /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/);
  return request("/app/attachment/" + encodeURIComponent(id));
}
const post = (action, data) =>
  request("/action/" + action, {
    method: "POST",
    headers: {
      origin: base,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ csrf, request_id: randomUUID(), ...data }),
  });
await request("/login");
assert.equal((await post("login", { id: "patient" })).status, 303);
const page = await request("/app/records");
assert.equal(page.status, 200);
const title = "Container verification " + randomUUID();
assert.equal(
  (await post("record", { title, content: "Synthetic local container test" }))
    .status,
  303,
);
const records = await request("/app/records");
const recordId = records.body.match(
  new RegExp("<strong>" + title + '</strong>[\\s\\S]*?/app/export/([^"?]+)'),
)?.[1];
assert.ok(recordId);
async function upload(name, body) {
  const response = await request("/action/attachment-upload", {
    method: "POST",
    headers: {
      origin: base,
      "content-type": "text/plain",
      "x-csrf-token": csrf,
      "x-attachment-kind": "record",
      "x-attachment-target": decodeURIComponent(recordId),
      "x-attachment-name": encodeURIComponent(name),
      "x-request-id": randomUUID(),
    },
    body,
  });
  assert.equal(response.status, 200, response.body);
  return JSON.parse(response.body);
}
const clean = await upload(
  "synthetic-note.txt",
  Buffer.from("Synthetic file for scanner and recovery verification."),
);
assert.equal(clean.status, "Clean");
const downloaded = await download(clean.id);
assert.equal(downloaded.status, 200);
assert.match(downloaded.body, /Synthetic file/);
assert.match(downloaded.headers.get("cache-control"), /no-store/);
// Standard harmless EICAR antivirus test signature, constructed only in memory.
const eicar = Buffer.from(
  [
    "X5O!P%@AP[4\\PZX54(P^)7CC)7}",
    "$",
    "EICAR-STANDARD-ANTIVIRUS-TEST-FILE",
    "!$H+H*",
  ].join(""),
);
const rejected = await upload("scanner-test.txt", eicar);
assert.equal(rejected.status, "Rejected");
assert.equal((await download(rejected.id)).status, 409);
console.log(
  "ClamAV clean-file and harmless EICAR rejection verified through the container app.",
);
let pending;
try {
  compose("stop", "scanner");
  pending = await upload(
    "scanner-offline.txt",
    Buffer.from("Synthetic note during scanner outage."),
  );
  assert.equal(pending.status, "Pending");
  assert.equal((await download(pending.id)).status, 409);
} finally {
  compose("start", "scanner");
}
await waitFor(
  async () =>
    (await scanWithClamAV(Buffer.from("Synthetic scanner recovery"), {
      timeout: 1500,
    })) === "Clean",
  "Scanner recovery",
);
const retried = await request("/action/attachment-retry", {
  method: "POST",
  headers: {
    origin: base,
    "x-csrf-token": csrf,
    "x-attachment-id": pending.id,
  },
});
assert.equal(retried.status, 200);
assert.equal(JSON.parse(retried.body).status, "Clean");
console.log(
  "Scanner interruption, fail-closed quarantine and recovery verified.",
);
compose("restart", "careplank");
await waitFor(
  async () =>
    (await fetch(base + "/health", { signal: AbortSignal.timeout(1500) })).ok,
  "Application restart",
);
assert.equal((await download(clean.id)).status, 200);
assert.equal((await download(pending.id)).status, 200);
console.log(
  "Container restart and persistent SQLite attachment recovery verified.",
);
