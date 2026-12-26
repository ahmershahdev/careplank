import { fork } from "node:child_process";
import { once } from "node:events";
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { createApp } from "../src/server.js";
import { codeProof, signingKey } from "../src/codes.js";
import { databaseLocation, openStore } from "../src/store.js";
import {
  captchaSettings,
  captchaView,
  verifyCaptcha,
  emailDelivery,
  verificationSecret,
} from "../src/auth.js";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let app, base, mail, clockOffset, scanVerdict;
const testCaptcha = captchaSettings({
  RECAPTCHA_MODE: "v2",
  RECAPTCHA_V2_SITE_KEY: "fixture-site",
  RECAPTCHA_V2_SECRET_KEY: randomUUID(),
});
const origin = "http://127.0.0.1:3000";
test("persistent database can be restarted and restored from a consistent snapshot", () => {
  const directory = mkdtempSync(join(tmpdir(), "careplank-"));
  try {
    const database = join(directory, "live.sqlite"),
      snapshot = join(directory, "snapshot.sqlite");
    const context = ["signup", randomUUID(), "synthetic@example.invalid"];
    const secret = verificationSecret(database);
    const proof = codeProof(secret, signingKey(database)).seal(
      context,
      "073619",
    );
    const restoredProof = codeProof(secret, signingKey(database));
    assert.equal(restoredProof.matches(context, "073619", proof), true);
    assert.equal(
      restoredProof.matches(["reset", ...context.slice(1)], "073619", proof),
      false,
    );
    assert.equal(restoredProof.matches(context, "073618", proof), false);
    let store = openStore(database);
    assert.deepEqual(
      verificationSecret(database),
      verificationSecret(database),
    );
    store.seed();
    const patient = store.get("SELECT * FROM users WHERE id=?", "patient");
    const id = store.mutate(patient, "book", {
      id: "nora-5-9",
      mode: "Video",
      reason: "Persistence check",
      request_id: randomUUID(),
    });
    store.db.prepare("VACUUM INTO ?").run(snapshot);
    store.db.close();
    store = openStore(database);
    assert.equal(store.appointment(id).status, "Booked");
    store.db.close();
    const restored = openStore(snapshot);
    assert.equal(restored.appointment(id).reason, "Persistence check");
    assert.equal(restored.get("PRAGMA integrity_check").integrity_check, "ok");
    restored.db.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
beforeEach(async () => {
  mail = [];
  clockOffset = 0;
  scanVerdict = "Clean";
  app = createApp({
    database: ":memory:",
    host: "127.0.0.1",
    origin,
    demo: true,
    emailDelivery: async (message) => {
      mail.push(message);
    },
    clock: () => Date.now() + clockOffset,
    captcha: testCaptcha,
    captchaFetch: async () =>
      Response.json({
        success: true,
        hostname: "127.0.0.1",
        challenge_ts: new Date().toISOString(),
      }),
    attachmentScanner: async () => {
      if (scanVerdict === "Offline")
        throw new Error("Local test scanner unavailable");
      return scanVerdict;
    },
  });
  await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${app.server.address().port}`;
});
test("older Android WebViews receive an unlayered stylesheet with its own URL", async () => {
  async function stylesheet(version) {
    const response = await fetch(base + "/", {
      headers: { "user-agent": "Android 11; wv Chrome/" + version + ".0" },
    });
    return (await response.text()).match(/rel="stylesheet" href="([^"]+)"/)[1];
  }
  const legacy = await stylesheet(83);
  const modern = await stylesheet(120);
  assert.notEqual(legacy, modern);
  const css = await (await fetch(base + legacy)).text();
  assert.doesNotMatch(css, /@layer/);
  assert.match(css, /@font-face/);
  assert.match(css, /\.local-check/);
  assert.match(await (await fetch(base + modern)).text(), /@layer/);
});

test("HTTP attachment upload, CSRF, quarantine retrieval, retry and revoked access", async () => {
  const clinician = await client("clinician"),
    patient = await client("patient"),
    caregiver = await client("caregiver"),
    other = await client("patient2");
  const headers = {
    origin,
    "content-type": "text/plain",
    "x-csrf-token": clinician.csrf,
    "x-attachment-kind": "record",
    "x-attachment-target": "record-1",
    "x-attachment-name": "note.txt",
    "x-request-id": randomUUID(),
  };
  const { "x-attachment-name": ignored, ...noName } = headers;
  const missingName = await clinician.request("/action/attachment-upload", {
    method: "POST",
    headers: noName,
    duplex: "half",
    body: new Blob(["Synthetic test"]).stream(),
  });
  assert.equal(missingName.status, 400);
  assert.equal((await clinician.post("signal")).status, 400);
  const upload = (c, changes = {}, body = "Synthetic file") =>
    c.request("/action/attachment-upload", {
      method: "POST",
      headers: { ...headers, ...changes },
      body,
    });
  assert.equal(
    (await upload(clinician, { "x-csrf-token": "bad" })).status,
    403,
  );
  assert.equal(
    (await upload(clinician, { origin: "https://untrusted.invalid" })).status,
    403,
  );
  assert.equal(
    (await upload(other, { "x-csrf-token": other.csrf })).status,
    403,
  );
  assert.equal(
    (await upload(clinician, { "x-attachment-name": "bad%xx" })).status,
    400,
  );
  assert.equal(
    (await upload(clinician, { "x-attachment-name": "..%2Fnote.txt" })).status,
    400,
  );
  assert.equal(
    (await upload(clinician, { "x-attachment-name": "note.pdf" })).status,
    415,
  );
  scanVerdict = "Offline";
  const pending = await upload(clinician);
  assert.equal(pending.status, 200);
  const id = JSON.parse(pending.body).id;
  assert.equal((await patient.request("/app/attachment/" + id)).status, 409);
  scanVerdict = "Clean";
  assert.equal(
    (
      await clinician.request("/action/attachment-retry", {
        method: "POST",
        headers: {
          origin,
          "x-csrf-token": clinician.csrf,
          "x-attachment-id": id,
        },
      })
    ).status,
    200,
  );
  const download = await patient.request("/app/attachment/" + id);
  assert.equal(download.body, "Synthetic file");
  assert.match(download.headers.get("content-disposition"), /attachment/);
  assert.match(download.headers.get("cache-control"), /no-store/);
  assert.equal((await caregiver.request("/app/attachment/" + id)).status, 200);
  await patient.post("revoke", { id: "grant-1" });
  assert.equal((await caregiver.request("/app/attachment/" + id)).status, 403);
  assert.equal((await other.request("/app/attachment/" + id)).status, 403);
});
afterEach(async () => {
  await new Promise((resolve) => app.server.close(resolve));
});
async function client(id) {
  let cookie = "",
    csrf = "";
  async function request(path, options = {}) {
    const response = await fetch(base + path, {
      redirect: "manual",
      ...options,
      headers: { ...(cookie ? { cookie } : {}), ...options.headers },
    });
    const set = response.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    const body = await response.text();
    const match = body.match(/name="csrf" value="([^"]+)"/);
    if (match) csrf = match[1];
    return { status: response.status, body, headers: response.headers };
  }
  await request("/login");
  async function post(action, data = {}, headers = {}) {
    return request("/action/" + action, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin,
        ...headers,
      },
      body: new URLSearchParams({
        csrf,
        request_id: randomUUID(),
        ...([
          "password-login",
          "accept-invite",
          "forgot-password",
          "reset-password",
          "resend-invitation",
        ].includes(action)
          ? { captcha_token: "fixture", captcha_version: "v2" }
          : {}),
        ...data,
      }),
    });
  }
  if (id) {
    const result = await post("login", { id });
    assert.equal(result.status, 303);
    await request("/app/overview");
  }
  return {
    request,
    post,
    get cookie() {
      return cookie;
    },
    get csrf() {
      return csrf;
    },
  };
}

test("notifications, account export, clinic audit scope and account suspension are authorized", async () => {
  const patient = await client("patient"),
    other = await client("patient2"),
    admin = await client("admin"),
    caregiver = await client("caregiver");
  const booking = await patient.post("book", {
    id: "maya-6-9",
    reason: "Synthetic account export test",
    mode: "In person",
  });
  assert.equal(booking.status, 303);
  const updates = await patient.request("/app/notifications");
  assert.match(updates.body, /An appointment was booked/);
  assert.doesNotMatch(updates.body, /Synthetic account export test/);
  assert.equal((await patient.post("notifications-read")).status, 303);
  assert.equal(
    app.store.get(
      "SELECT COUNT(*) n FROM notifications WHERE recipient=? AND read_at IS NULL",
      "patient",
    ).n,
    0,
  );
  const exportResult = await patient.request("/app/export-account");
  assert.equal(exportResult.status, 200);
  const data = JSON.parse(exportResult.body);
  assert.equal(data.account.email, "patient@example.invalid");
  assert.ok(
    data.appointments.some((a) => a.reason === "Synthetic account export test"),
  );
  assert.equal((await caregiver.request("/app/export-account")).status, 403);
  assert.ok(
    !JSON.parse(
      (await other.request("/app/export-account")).body,
    ).appointments.some((a) => a.reason === "Synthetic account export test"),
  );
  app.store.run(
    "INSERT INTO users VALUES(?,?,?,?,?)",
    "outpatient",
    "Other clinic",
    "patient",
    "other-clinic@example.invalid",
    "external",
  );
  app.store.tx(() =>
    app.store.audit("outpatient", "test.other-clinic", "secret-other-clinic"),
  );
  assert.doesNotMatch(
    (await admin.request("/app/audit")).body,
    /secret-other-clinic/,
  );
  assert.equal(
    (
      await admin.post("suspend-account", {
        id: "patient2",
        days: "1",
        reason: "Synthetic temporary suspension",
      })
    ).status,
    303,
  );
  assert.equal((await other.request("/app/overview")).status, 303);
  const blocked = await client();
  assert.equal((await blocked.post("login", { id: "patient2" })).status, 403);
  assert.equal(
    (await admin.post("reinstate-account", { id: "patient2" })).status,
    303,
  );
  assert.equal((await blocked.post("login", { id: "patient2" })).status, 303);
});
test("HTTP public route variants, redirect targets and validation errors", async () => {
  const c = await client();
  assert.equal((await c.request("/health")).status, 200);
  assert.equal((await c.request("/privacy")).status, 200);
  const sitemap = await c.request("/sitemap.xml");
  assert.equal(
    (
      await c.request("/sitemap.xml", {
        headers: { "if-none-match": sitemap.headers.get("etag") },
      })
    ).status,
    304,
  );
  assert.equal((await c.request("/", { method: "HEAD" })).body, "");
  assert.equal((await c.request("/", { method: "DELETE" })).status, 405);
  assert.equal(
    (await c.request("/verify-email")).headers.get("location"),
    "/login",
  );
  assert.equal((await c.request("/app")).headers.get("location"), "/login");
  const patient = await client("patient");
  assert.equal(
    (await patient.request("/login")).headers.get("location"),
    "/app/overview",
  );
  assert.equal(
    (await patient.request("/verify-email")).headers.get("location"),
    "/app/overview",
  );
  assert.equal(
    (await patient.request("/app")).headers.get("location"),
    "/app/overview",
  );
  assert.equal((await patient.request("/app/unknown")).status, 404);
  assert.equal((await patient.post("unknown")).status, 404);
});
test("clinic invitation proves account email ownership and cannot be replayed", async () => {
  const admin = await client("admin"),
    patient = await client("patient"),
    invited = await client();
  const data = {
    name: "New synthetic caregiver",
    email: "invited@example.invalid",
    role: "caregiver",
  };
  assert.equal((await patient.post("invite", data)).status, 403);
  assert.equal(
    (await admin.post("invite", { ...data, email: "real@example.com" })).status,
    400,
  );
  assert.equal(
    (await admin.post("invite", data)).headers.get("location"),
    "/app/operations?notice=invite",
  );
  assert.equal(mail.at(-1).purpose, "invitation");
  const code = mail.at(-1).code;
  assert.match(
    (await invited.request("/signup")).body,
    /Accept your invitation/,
  );
  assert.equal(
    (
      await invited.post("accept-invite", {
        email: data.email,
        password: "invited-synthetic-password-2026",
        code: "000000",
        website: "bot",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await invited.post("accept-invite", {
        email: data.email,
        password: "invited-synthetic-password-2026",
        code: "wrong",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await invited.post("accept-invite", {
        email: data.email,
        password: "invited-synthetic-password-2026",
        code,
      })
    ).headers.get("location"),
    "/app/overview",
  );
  assert.match((await invited.request("/app/overview")).body, /Hello, New/);
  const another = await client();
  assert.equal(
    (
      await another.post("accept-invite", {
        email: data.email,
        password: "invited-synthetic-password-2026",
        code,
      })
    ).status,
    400,
  );
  const account = app.store.get(
    "SELECT id,role FROM users WHERE email=?",
    data.email,
  );
  assert.equal(account.role, "caregiver");
  assert.equal(
    (await patient.post("grant", { id: account.id, days: "7" })).status,
    303,
  );
});
test("maintenance expires stale credentials, mutation receipts, signals and unread-safe reminders", async () => {
  const s = app.store;
  s.run(
    "INSERT INTO sessions VALUES(?,?,?,?)",
    "old-session",
    "patient",
    "csrf",
    Date.now() - 1,
  );
  s.run(
    "INSERT INTO mutations VALUES(?,?,?,?,?)",
    "patient",
    "old-request",
    "fingerprint",
    "subject",
    "2000-01-01T00:00:00.000Z",
  );
  s.run(
    "INSERT INTO signals VALUES(?,?,?,?,?)",
    "visit-1",
    "old",
    "offer",
    null,
    "2000-01-01T00:00:00.000Z",
  );
  app.maintenance(Date.now() + 86400000);
  assert.equal(
    s.get("SELECT token FROM sessions WHERE token=?", "old-session"),
    undefined,
  );
  assert.equal(
    s.get("SELECT request_id FROM mutations WHERE request_id=?", "old-request"),
    undefined,
  );
  assert.equal(
    s.get(
      "SELECT appointment_id FROM signals WHERE appointment_id=?",
      "visit-1",
    ),
    undefined,
  );
});
test("hosted credential mode rejects open demo access and HTTPS headers use secure cookies", async () => {
  assert.throws(() =>
    createApp({
      database: ":memory:",
      host: "0.0.0.0",
      origin: "http://example.invalid",
      demo: true,
    }),
  );
  for (const demo of [false, true]) {
    assert.throws(
      () =>
        createApp({
          database: ":memory:",
          host: "127.0.0.1",
          origin: "https://example.invalid",
          demo,
          captcha: captchaSettings({}, true),
        }),
      /required/,
    );
  }
  const secureApp = createApp({
    database: ":memory:",
    host: "127.0.0.1",
    origin: "https://example.invalid",
    demo: false,
    captcha: testCaptcha,
  });
  await new Promise((resolve) =>
    secureApp.server.listen(0, "127.0.0.1", resolve),
  );
  try {
    const url = `http://127.0.0.1:${secureApp.server.address().port}`;
    const login = await fetch(url + "/login");
    assert.equal(login.status, 200);
    assert.match(login.headers.get("strict-transport-security"), /max-age/);
    assert.match(login.headers.get("set-cookie"), /__Host-careplank=.*Secure/);
    assert.match(await login.text(), /Welcome back/);
  } finally {
    await new Promise((resolve) => secureApp.server.close(resolve));
  }
});
test("public metadata, JSON-LD, CSP, cache validation and real 404", async () => {
  const c = await client();
  const first = await c.request("/");
  const second = await c.request("/");
  assert.equal(first.status, 200);
  assert.match(first.body, /https:\/\/careplank\.ahmershah\.dev\//);
  assert.match(first.body, /application\/ld\+json/);
  assert.match(first.body, /favicon\.svg\?v=glacier-2/);
  assert.match(first.body, /mailto:support@ahmershah\.dev/);
  assert.match(first.body, /https:\/\/ahmershah\.dev\//);
  assert.match(first.body, /"creator":\{"@type":"Person","name":"Ahmer Shah"/);
  assert.equal(
    (await c.request("/favicon.svg?v=glacier-2")).headers.get("content-type"),
    "image/svg+xml",
  );
  assert.match(first.headers.get("content-security-policy"), /nonce-/);
  assert.notEqual(
    first.headers.get("content-security-policy"),
    second.headers.get("content-security-policy"),
  );
  assert.doesNotMatch(
    first.headers.get("content-security-policy"),
    /unsafe-inline|unsafe-eval/,
  );
  assert.equal(first.headers.get("x-frame-options"), "DENY");
  assert.equal((await c.request("/missing")).status, 404);
  const css = first.body.match(/href="(\/assets\/styles\.[a-f0-9]+\.css)"/)[1];
  const file = await c.request(css, { headers: { "accept-encoding": "gzip" } });
  assert.equal(file.status, 200);
  assert.equal(file.headers.get("content-encoding"), "gzip");
  assert.match(file.headers.get("cache-control"), /immutable/);
  assert.equal(
    (
      await c.request(css, {
        headers: { "if-none-match": file.headers.get("etag") },
      })
    ).status,
    304,
  );
  assert.match((await c.request("/robots.txt")).body, /Disallow: \/app\//);
  assert.match((await c.request("/sitemap.xml")).body, /\/privacy/);
  assert.equal((await c.request("/llms-full.txt")).status, 200);
});
test("anonymous access, session rotation, CSRF, cross-origin and logout", async () => {
  const c = await client();
  assert.equal(
    (await c.request("/app/overview")).headers.get("location"),
    "/login",
  );
  const before = c.cookie;
  assert.equal(
    (await c.post("login", { id: "patient", csrf: "bad" })).status,
    403,
  );
  assert.equal(
    (
      await c.post(
        "login",
        { id: "patient" },
        { origin: "https://evil.example" },
      )
    ).status,
    403,
  );
  assert.equal((await c.post("login", { id: "patient" })).status, 303);
  assert.notEqual(before, c.cookie);
  const page = await c.request("/app/overview");
  assert.match(page.body, /Hello, Alex/);
  assert.match(page.headers.get("cache-control"), /no-store/);
  assert.match(page.headers.get("x-robots-tag"), /noindex/);
  assert.equal((await c.post("logout")).status, 303);
  assert.equal(
    (await c.request("/app/overview")).headers.get("location"),
    "/login",
  );
});
test("ten concurrent clients cannot double-book the same slot; conflicts and retries preserve state", async () => {
  const people = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      client(i % 2 ? "patient2" : "patient"),
    ),
  );
  const slot = "elias-5-9";
  const results = await Promise.all(
    people.map((c) =>
      c.post("book", {
        id: slot,
        reason: "Synthetic checkup",
        mode: "In person",
      }),
    ),
  );
  assert.equal(results.filter((r) => r.status === 303).length, 1);
  assert.equal(results.filter((r) => r.status === 409).length, 9);
  const row = app.store.get("SELECT * FROM appointments WHERE slot_id=?", slot);
  const winner = people[results.findIndex((r) => r.status === 303)];
  assert.equal(
    (
      await winner.post("reschedule", {
        id: row.id,
        version: "1",
        slot: "elias-5-11",
      })
    ).status,
    303,
  );
  assert.equal(
    (await winner.post("cancel", { id: row.id, version: "1" })).status,
    409,
  );
  const request_id = randomUUID();
  const first = await winner.post("cancel", {
    id: row.id,
    version: "2",
    request_id,
  });
  const retry = await winner.post("cancel", {
    id: row.id,
    version: "2",
    request_id,
  });
  assert.equal(first.status, 303);
  assert.equal(retry.status, 303);
  assert.equal(
    app.store.get("SELECT version FROM appointments WHERE id=?", row.id)
      .version,
    3,
  );
  assert.equal(
    (await winner.post("cancel", { id: row.id, version: "3", request_id }))
      .status,
    409,
  );
});
test("role isolation, injection escaping, message idempotency and recipient checks", async () => {
  const patient = await client("patient"),
    other = await client("patient2"),
    clinician = await client("clinician"),
    admin = await client("admin");
  assert.equal((await patient.request("/app/audit")).status, 403);
  assert.equal((await admin.request("/app/records")).status, 403);
  assert.equal(
    (await other.post("cancel", { id: "visit-1", version: "1" })).status,
    403,
  );
  assert.equal(
    (await other.post("message", { id: "clinician", body: "Unauthorized" }))
      .status,
    403,
  );
  const request_id = randomUUID(),
    body = "<script>alert(1)</script> ' OR 1=1 --";
  assert.equal(
    (await patient.post("message", { id: "clinician", body, request_id }))
      .status,
    303,
  );
  assert.equal(
    (await patient.post("message", { id: "clinician", body, request_id }))
      .status,
    303,
  );
  assert.equal(
    app.store.get("SELECT COUNT(*) n FROM messages WHERE body=?", body).n,
    1,
  );
  const conversation = await clinician.request("/app/messages?with=patient");
  assert.match(conversation.body, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(conversation.body, /<script>alert/);
  assert.equal((await clinician.post("read", { id: "patient" })).status, 303);
  assert.ok(
    app.store.get("SELECT read_at FROM messages WHERE body=?", body).read_at,
  );
  assert.equal(
    (
      await patient.post("book", {
        id: "' OR 1=1 --",
        reason: "Invalid",
        mode: "Video",
      })
    ).status,
    400,
  );
});
test("record version history, export authorization and revocable care circle", async () => {
  const patient = await client("patient"),
    caregiver = await client("caregiver"),
    other = await client("patient2"),
    clinician = await client("clinician");
  assert.equal((await caregiver.request("/app/export/record-1")).status, 200);
  assert.equal((await other.request("/app/export/record-1")).status, 403);
  assert.equal(
    (
      await patient.post("record-edit", {
        id: "record-1",
        version: "1",
        title: "Forbidden",
        content: "Synthetic",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await clinician.post("record-edit", {
        id: "record-1",
        version: "1",
        title: "Revised note",
        content: "Synthetic revision",
      })
    ).status,
    303,
  );
  assert.equal(
    app.store.get(
      "SELECT COUNT(*) n FROM record_versions WHERE record_id=?",
      "record-1",
    ).n,
    2,
  );
  assert.equal(
    (
      await clinician.post("record-edit", {
        id: "record-1",
        version: "1",
        title: "Stale",
        content: "Stale",
      })
    ).status,
    409,
  );
  assert.equal((await patient.post("revoke", { id: "grant-1" })).status, 303);
  assert.equal((await caregiver.request("/app/export/record-1")).status, 403);
  assert.doesNotMatch(
    (await caregiver.request("/app/records")).body,
    /Revised note/,
  );
  assert.equal(
    (await patient.post("grant", { id: "caregiver", days: "7" })).status,
    303,
  );
  assert.equal((await caregiver.request("/app/export/record-1")).status, 200);
  assert.equal(
    (
      await caregiver.post("record", {
        patient: "patient",
        title: "No",
        content: "No",
      })
    ).status,
    403,
  );
});
test("care tasks, service requests, consultation status and return pages", async () => {
  const patient = await client("patient"),
    clinician = await client("clinician"),
    scheduler = await client("scheduler");
  assert.equal(
    (
      await clinician.post("task", {
        patient: "patient",
        title: "Prepare questions",
        due: "2027-01-01",
      })
    ).status,
    303,
  );
  const task = app.store.get(
    "SELECT id FROM tasks WHERE title=?",
    "Prepare questions",
  );
  assert.equal(
    (await patient.post("task-toggle", { id: task.id, version: "1" })).status,
    303,
  );
  assert.equal(
    (
      await patient.post("request", {
        subject: "Schedule help",
        body: "Synthetic request",
      })
    ).status,
    303,
  );
  const request = app.store.get(
    "SELECT id FROM requests WHERE subject=?",
    "Schedule help",
  );
  assert.equal(
    (await scheduler.post("resolve", { id: request.id })).status,
    303,
  );
  assert.match((await patient.request("/app/support")).body, /Resolved/);
  assert.equal((await patient.post("join", { id: "visit-1" })).status, 303);
  assert.equal((await clinician.post("join", { id: "visit-1" })).status, 303);
  assert.match(
    (await patient.request("/app/consultation/visit-1")).body,
    /Ready/,
  );
  assert.equal((await clinician.post("end", { id: "visit-1" })).status, 303);
  assert.equal((await patient.post("join", { id: "visit-1" })).status, 409);
  assert.equal(
    (await patient.post("profile", { phone: "", timezone: "Asia/Karachi" }))
      .status,
    303,
  );
  assert.match((await patient.request("/app/profile")).body, /Asia\/Karachi/);
});
test("all role navigation pages render; audit chain remains consistent", async () => {
  const matrix = {
    patient: [
      "overview",
      "appointments",
      "providers",
      "messages",
      "records",
      "tasks",
      "sharing",
      "support",
      "profile",
    ],
    caregiver: [
      "overview",
      "appointments",
      "records",
      "tasks",
      "sharing",
      "support",
      "profile",
    ],
    clinician: [
      "overview",
      "appointments",
      "messages",
      "records",
      "tasks",
      "support",
      "profile",
    ],
    scheduler: [
      "overview",
      "appointments",
      "providers",
      "operations",
      "support",
      "profile",
    ],
    records: ["overview", "records", "support", "profile"],
    admin: ["overview", "operations", "audit", "support", "profile"],
  };
  for (const [id, pages] of Object.entries(matrix)) {
    const c = await client(id);
    for (const page of pages) {
      const response = await c.request("/app/" + page);
      assert.equal(response.status, 200, `${id}: ${page}`);
      assert.match(response.body, /<main id="main"/);
    }
  }
  let previous = "";
  for (const row of app.store.all("SELECT * FROM audit ORDER BY seq")) {
    assert.equal(row.previous, previous);
    const digest = createHash("sha256")
      .update(
        JSON.stringify([
          row.actor,
          row.action,
          row.subject,
          row.created,
          row.previous,
        ]),
      )
      .digest("hex");
    assert.equal(row.digest, digest);
    previous = row.digest;
  }
});
test("provisioned credentials are hashed, verified and rotate existing sessions", async () => {
  const original = await client("patient");
  const password = randomUUID();
  await app.store.provision("patient", password);
  assert.equal(
    (await original.request("/app/overview")).headers.get("location"),
    "/login",
  );
  const stored = app.store.get(
    "SELECT password_hash FROM credentials WHERE user_id=?",
    "patient",
  ).password_hash;
  assert.notEqual(stored, password);
  assert.match(stored, /^[a-f0-9]{32}:[a-f0-9]{128}$/);
  const c = await client();
  assert.equal(
    (
      await c.post("password-login", {
        email: "patient@example.invalid",
        password: "incorrect-test-password",
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await c.post("password-login", {
        email: "PATIENT@example.invalid",
        password,
      })
    ).status,
    303,
  );
  assert.equal(
    (await c.request("/app/overview")).headers.get("location"),
    "/login",
  );
  assert.match((await c.request("/verify-email")).body, /Check your email/);
  assert.equal(mail.length, 1);
  assert.match(mail[0].code, /^\d{6}$/);
  assert.equal(
    (await c.post("verify-email", { code: mail[0].code })).status,
    303,
  );
  assert.match((await c.request("/app/overview")).body, /Hello, Alex/);
  await app.store.provision("patient", "another-synthetic-test-passphrase");
  assert.equal(
    (await c.request("/app/overview")).headers.get("location"),
    "/login",
  );
});
test("email challenge expires in ten minutes, is session-bound, and resends invalidate the previous code", async () => {
  const password = "synthetic-email-test-password";
  await app.store.provision("patient", password);
  const c = await client();
  const other = await client();
  assert.equal(
    (
      await c.post("password-login", {
        email: "patient@example.invalid",
        password,
        website: "spam",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await c.post("password-login", {
        email: "patient@example.invalid",
        password,
      })
    ).headers.get("location"),
    "/verify-email",
  );
  const first = mail[0];
  const row = app.store.get(
    "SELECT * FROM email_challenges WHERE user_id=?",
    "patient",
  );
  assert.equal(row.expires - row.created, 600000);
  assert.notEqual(row.digest, first.code);
  assert.equal(
    (await other.post("verify-email", { code: first.code })).status,
    400,
  );
  assert.equal((await c.post("resend-email")).status, 429);
  clockOffset = 61_000;
  assert.equal(
    (await c.post("resend-email")).headers.get("location"),
    "/verify-email?sent=1",
  );
  const second = mail[1];
  assert.notEqual(first.code, second.code);
  assert.equal(
    (await c.post("verify-email", { code: first.code })).status,
    400,
  );
  assert.equal(
    (await c.post("verify-email", { code: second.code, csrf: "invalid" }))
      .status,
    403,
  );
  const attempts = await Promise.all([
    c.post("verify-email", { code: second.code }),
    c.post("verify-email", { code: second.code }),
  ]);
  assert.equal(
    attempts.filter((response) => response.status === 303).length,
    1,
  );
  assert.equal(app.store.get("SELECT COUNT(*) n FROM email_challenges").n, 0);
  const fresh = await client();
  clockOffset = 120000;
  assert.equal(
    (
      await fresh.post("password-login", {
        email: "patient@example.invalid",
        password,
      })
    ).status,
    303,
  );
  const third = mail.at(-1);
  clockOffset += 600001;
  assert.equal(
    (await fresh.post("verify-email", { code: third.code })).status,
    400,
  );
});
test("reCAPTCHA adapters validate version, hostname, token age, action and score", async () => {
  const settings = captchaSettings({
    RECAPTCHA_MODE: "adaptive",
    RECAPTCHA_V2_SITE_KEY: "public-v2-test",
    RECAPTCHA_V2_SECRET_KEY: randomUUID(),
    RECAPTCHA_V3_SITE_KEY: "public-v3-test",
    RECAPTCHA_V3_SECRET_KEY: randomUUID(),
  });
  assert.equal(captchaView(settings).version, "v3");
  assert.equal(captchaView(settings, true).version, "v2");
  let result = {
    success: true,
    hostname: "careplank.ahmershah.dev",
    challenge_ts: new Date().toISOString(),
    action: "login",
    score: 0.9,
  };
  const fake = async (url, options) => {
    assert.equal(url, "https://www.google.com/recaptcha/api/siteverify");
    assert.ok(options.body.has("secret"));
    return new Response(JSON.stringify(result));
  };
  const data = { captcha_version: "v3", captcha_token: "fixture-token" };
  assert.equal(
    await verifyCaptcha(settings, data, "careplank.ahmershah.dev", fake),
    true,
  );
  result = { ...result, score: 0.1 };
  assert.equal(
    await verifyCaptcha(settings, data, "careplank.ahmershah.dev", fake),
    false,
  );
  result = { ...result, score: 0.9, action: "unexpected" };
  assert.equal(
    await verifyCaptcha(settings, data, "careplank.ahmershah.dev", fake),
    false,
  );
  result = { ...result, action: "login", hostname: "other.example" };
  await assert.rejects(
    verifyCaptcha(
      settings,
      { ...data, captcha_version: "v2" },
      "careplank.ahmershah.dev",
      fake,
    ),
  );
  result = {
    ...result,
    hostname: "careplank.ahmershah.dev",
    challenge_ts: new Date().toISOString(),
  };
  assert.equal(
    await verifyCaptcha(
      settings,
      { ...data, captcha_version: "v2" },
      "careplank.ahmershah.dev",
      fake,
    ),
    true,
  );
  result = {
    ...result,
    challenge_ts: new Date(Date.now() - 180000).toISOString(),
  };
  await assert.rejects(
    verifyCaptcha(
      settings,
      { ...data, captcha_version: "v2" },
      "careplank.ahmershah.dev",
      fake,
    ),
  );
  assert.throws(() => captchaSettings({ RECAPTCHA_MODE: "v2" }));
});
test("Resend adapter constructs an authenticated idempotent transactional email", async () => {
  let request;
  const fixtureKey = randomUUID();
  const deliver = emailDelivery({
    demo: false,
    host: "127.0.0.1",
    env: {
      RESEND_API_KEY: fixtureKey,
      RESEND_FROM_EMAIL: "Careplank <demo@example.invalid>",
    },
    fetcher: async (url, options) => {
      request = { url, options };
      return new Response(JSON.stringify({ id: "fixture" }), { status: 200 });
    },
  });
  await deliver({
    recipient: "patient@example.invalid",
    code: "042197",
    id: "fixture-id",
  });
  assert.equal(request.url, "https://api.resend.com/emails");
  assert.equal(request.options.headers.Authorization, `Bearer ${fixtureKey}`);
  assert.equal(
    request.options.headers["Idempotency-Key"],
    "careplank-verification/fixture-id",
  );
  const body = JSON.parse(request.options.body);
  assert.match(body.text, /042197/);
  assert.match(body.text, /10 minutes/);
  assert.deepEqual(body.to, ["patient@example.invalid"]);
  for (const [purpose, title] of [
    ["reset", "password reset"],
    ["invitation", "invitation"],
  ]) {
    await deliver({
      recipient: "patient@example.invalid",
      code: "042197",
      id: randomUUID(),
      purpose,
    });
    const envelope = JSON.parse(request.options.body);
    assert.ok(envelope.subject.includes(title));
    assert.match(envelope.html, /042197/);
    assert.match(envelope.text, /10 minutes/);
  }
});
test("adaptive reCAPTCHA renders only public configuration and challenges a low v3 score with v2", async () => {
  await new Promise((resolve) => app.server.close(resolve));
  const v2Secret = randomUUID(),
    v3Secret = randomUUID();
  const settings = captchaSettings({
    RECAPTCHA_MODE: "adaptive",
    RECAPTCHA_V2_SITE_KEY: "fixture-public-v2",
    RECAPTCHA_V2_SECRET_KEY: v2Secret,
    RECAPTCHA_V3_SITE_KEY: "fixture-public-v3",
    RECAPTCHA_V3_SECRET_KEY: v3Secret,
  });
  app = createApp({
    database: ":memory:",
    host: "127.0.0.1",
    origin,
    demo: true,
    captcha: settings,
    emailDelivery: async (message) => mail.push(message),
    captchaFetch: async (_url, options) =>
      new Response(
        JSON.stringify({
          success: true,
          hostname: "127.0.0.1",
          challenge_ts: new Date().toISOString(),
          score: options.body.get("secret") === v3Secret ? 0.1 : undefined,
          action: "login",
        }),
      ),
  });
  await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${app.server.address().port}`;
  const password = "captcha-fixture-password-2026";
  await app.store.provision("patient", password);
  const c = await client();
  const login = await c.request("/login");
  assert.match(login.body, /fixture-public-v3/);
  assert.ok(!login.body.includes(v2Secret) && !login.body.includes(v3Secret));
  assert.match(
    login.headers.get("content-security-policy"),
    /frame-src https:\/\/www\.google\.com\/recaptcha\//,
  );
  assert.doesNotMatch(
    login.headers.get("content-security-policy"),
    /unsafe-inline|unsafe-eval/,
  );
  for (const [action, path] of [
    ["accept-invite", "signup"],
    ["forgot-password", "forgot-password"],
    ["reset-password", "reset-password"],
    ["resend-invitation", "resend-invitation"],
  ]) {
    const response = await c.post(action, {
      captcha_version: "v3",
      captcha_token: "fixture-token",
    });
    assert.equal(
      response.headers.get("location"),
      "/" + path + "?challenge=v2",
    );
  }
  const low = await c.post("password-login", {
    email: "patient@example.invalid",
    password,
    captcha_version: "v3",
    captcha_token: "fixture-token",
  });
  assert.equal(low.headers.get("location"), "/login?challenge=v2");
  const fallback = await c.request("/login?challenge=v2");
  assert.match(fallback.body, /fixture-public-v2/);
  assert.ok(
    !fallback.body.includes(v2Secret) && !fallback.body.includes(v3Secret),
  );
  assert.equal(
    (
      await c.post("password-login", {
        email: "patient@example.invalid",
        password,
        captcha_version: "v2",
        captcha_token: "fixture-token",
      })
    ).headers.get("location"),
    "/verify-email",
  );
  assert.equal(mail.length, 1);
});
test("rate limits, duplicate fields, form type and payload size are enforced", async () => {
  const c = await client();
  const chunked = await c.request("/action/login", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin },
    duplex: "half",
    body: new Blob(["x".repeat(65537)]).stream(),
  });
  assert.equal(chunked.status, 413);
  const invalid = await c.request("/action/login", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin },
    body: `csrf=${c.csrf}&id=patient&id=admin`,
  });
  assert.equal(invalid.status, 400);
  assert.equal(
    (
      await c.request("/action/login", {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body: "{}",
      })
    ).status,
    415,
  );
  assert.equal((await c.post("login", { id: "x".repeat(70_000) })).status, 413);
  for (let i = 0; i < 20; i++)
    assert.equal((await c.post("login", { id: "absent" })).status, 400);
  const limited = await c.post("login", { id: "patient" });
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "60");
});
test("consultation signaling requires participant role and readiness and is removed on end", async () => {
  const patient = await client("patient"),
    clinician = await client("clinician"),
    outsider = await client("patient2");
  const generation = randomUUID(),
    sdp = "v=0\r\ns=synthetic\r\n";
  assert.equal(
    (
      await clinician.post("signal", {
        id: "visit-1",
        kind: "offer",
        generation,
        sdp,
      })
    ).status,
    409,
  );
  await patient.post("join", { id: "visit-1" });
  await clinician.post("join", { id: "visit-1" });
  assert.equal(
    (await outsider.request("/app/consultation/visit-1/state")).status,
    403,
  );
  assert.equal(
    (
      await patient.post("signal", {
        id: "visit-1",
        kind: "offer",
        generation,
        sdp,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await clinician.post("signal", {
        id: "visit-1",
        kind: "offer",
        generation,
        sdp,
      })
    ).status,
    200,
  );
  assert.equal(
    JSON.parse((await patient.request("/app/consultation/visit-1/state")).body)
      .signal.offer,
    sdp,
  );
  assert.equal(
    (
      await patient.post("signal", {
        id: "visit-1",
        kind: "answer",
        generation,
        sdp,
      })
    ).status,
    200,
  );
  assert.equal(
    JSON.parse(
      (await clinician.request("/app/consultation/visit-1/state")).body,
    ).signal.answer,
    sdp,
  );
  await clinician.post("end", { id: "visit-1" });
  assert.equal(
    JSON.parse((await patient.request("/app/consultation/visit-1/state")).body)
      .signal,
    null,
  );
});

test("signed password recovery is session-bound, single-use and revokes previous sessions", async () => {
  const email = "patient@example.invalid",
    password = "Synthetic replacement G7!93",
    account = { email };
  await app.store.provision("patient", "Old synthetic password 277!");
  const signedIn = await client("patient"),
    c = await client(),
    other = await client();
  for (const path of [
    "/login",
    "/signup",
    "/forgot-password",
    "/reset-password",
    "/resend-invitation",
  ]) {
    const page = await c.request(path);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("cache-control"), /no-store/);
    assert.equal(page.body.includes("strength-label"), path === "/signup");
    assert.equal(page.body.includes("/assets/password."), path === "/signup");
  }
  assert.equal(
    (await c.request("/accept-invite")).headers.get("location"),
    "/signup",
  );
  assert.equal(
    (await c.request("/login?mode=account")).headers.get("location"),
    "/login",
  );
  assert.equal(
    (await c.post("forgot-password", { ...account, website: "bot" })).status,
    403,
  );
  assert.equal(
    (await c.post("forgot-password", { ...account, csrf: "invalid" })).status,
    403,
  );
  assert.equal(
    (
      await c.post("forgot-password", { email: "unknown@example.invalid" })
    ).headers.get("location"),
    "/reset-password",
  );
  assert.equal(mail.length, 0);
  await c.post("forgot-password", account);
  assert.equal(mail[0].purpose, "reset");
  await c.post("forgot-password", account);
  assert.equal(mail.length, 1);
  clockOffset = 61000;
  await c.post("forgot-password", account);
  const code = mail[1].code;
  assert.notEqual(code, mail[0].code);
  assert.equal(
    (await other.post("reset-password", { code, password })).status,
    400,
  );
  assert.equal(
    (await c.post("reset-password", { code: mail[0].code, password })).status,
    400,
  );
  assert.equal((await c.post("verify-email", { code })).status, 400);
  const results = await Promise.all([
    c.post("reset-password", { code, password }),
    c.post("reset-password", { code, password }),
  ]);
  assert.equal(results.filter((r) => r.status === 303).length, 1);
  assert.equal(
    (await signedIn.request("/app/overview")).headers.get("location"),
    "/login",
  );
  assert.equal(
    (await other.post("password-login", { email, password })).headers.get(
      "location",
    ),
    "/verify-email",
  );
  assert.equal(app.store.get("SELECT count(*) n FROM password_resets").n, 0);
});
test("recovery expiry, attempt and address limits are enforced", async () => {
  const c = await client(),
    email = "patient@example.invalid",
    password = "Synthetic test password 29!";
  await app.store.provision("patient", password);
  await c.post("forgot-password", { email });
  const first = mail[0].code;
  for (let i = 0; i < 5; i++)
    assert.equal(
      (await c.post("reset-password", { code: "x", password })).status,
      400,
    );
  assert.equal(
    (await c.post("reset-password", { code: first, password })).status,
    400,
  );
  clockOffset = 61000;
  await c.post("forgot-password", { email });
  clockOffset += 600000;
  assert.equal(
    (await c.post("reset-password", { code: mail.at(-1).code, password }))
      .status,
    400,
  );
  for (let i = 0; i < 2; i++) await c.post("forgot-password", { email });
  assert.equal((await c.post("forgot-password", { email })).status, 429);
});
test("only active clinic invitations can be resent, replacing the previous signed code", async () => {
  const admin = await client("admin"),
    c = await client(),
    email = "invitecheck@example.invalid",
    password = "Synthetic test password 49!";
  await c.post("resend-invitation", { email });
  assert.equal(mail.length, 0);
  await admin.post("invite", { email, name: "Test Invite", role: "patient" });
  clockOffset = 61000;
  await c.post("resend-invitation", { email });
  assert.equal(mail.length, 2);
  assert.equal(
    (await c.post("accept-invite", { email, password, code: mail[0].code }))
      .status,
    400,
  );
  assert.equal(
    (await c.post("accept-invite", { email, password, code: mail[1].code }))
      .status,
    303,
  );
});

test("first visits, cached assets and authenticated page redirects", async () => {
  const c = await client();
  for (const path of ["/signup", "/forgot-password"]) {
    const response = await fetch(base + path);
    assert.match(response.headers.get("set-cookie"), /HttpOnly/);
    assert.match(await response.text(), /captcha-widget/);
  }
  assert.ok((await c.request("/demo")).body.includes("Choose your workspace"));
  assert.equal(
    (await c.request("/accept-invite?challenge=v2")).headers.get("location"),
    "/signup?challenge=v2",
  );
  assert.match(
    (await c.request("/sw.js")).headers.get("cache-control"),
    /no-cache/,
  );
  assert.equal(
    (await c.request("/images/doctor.webp")).headers.get("content-encoding"),
    null,
  );
  const css = (await c.request("/")).body.match(
    /\/assets\/styles\.[a-f0-9]+\.css/,
  )[0];
  for (const [accept, encoding] of [
    ["br, gzip;q=0.5", "br"],
    ["identity", null],
    ["gzip;q=1, br;q=0.1", "gzip"],
  ]) {
    const file = await c.request(css, {
      headers: { "accept-encoding": accept },
    });
    assert.equal(file.headers.get("content-encoding"), encoding);
    assert.match(file.headers.get("cache-control"), /immutable/);
  }
  assert.equal((await c.post("login")).status, 400);
  assert.equal((await c.post("password-login")).status, 401);
  const signed = await client("patient");
  for (const path of [
    "/app/",
    "/signup",
    "/forgot-password",
    "/verify-email",
  ]) {
    assert.equal(
      (await signed.request(path)).headers.get("location"),
      "/app/overview",
    );
  }
  assert.match(
    (await signed.request("/app/profile?notice=profile")).body,
    /Profile saved/,
  );
  await signed.request("/app/records");
  await signed.request("/app/records");
  assert.equal(
    app.store.get(
      "SELECT count(*) n FROM audit WHERE actor='patient' AND action='records.view'",
    ).n,
    1,
  );
  app.maintenance(Date.now() + 3600001);
});

test("local demo requires the form challenge before sending any email", async () => {
  await new Promise((resolve) => app.server.close(resolve));
  app = createApp({
    database: ":memory:",
    demo: true,
    origin,
    captcha: captchaSettings({}, true),
    emailDelivery: async (data) => mail.push(data),
  });
  await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  base = "http://127.0.0.1:" + app.server.address().port;
  const c = await client(),
    account = {
      email: "patient@example.invalid",
      password: "Synthetic test account 45!",
    };
  await app.store.provision("patient", account.password);
  for (const action of [
    "password-login",
    "accept-invite",
    "resend-invitation",
    "forgot-password",
    "reset-password",
  ]) {
    const response = await c.post(action, { ...account, captcha_token: "" });
    assert.equal(response.status, 403);
    assert.match(response.body, /local-check/);
  }
  const page = await c.request("/login");
  assert.doesNotMatch(page.body, /google.com\/recaptcha/);
  const token = page.body.match(
    /name="captcha_token" required value="([^"]+)"/,
  )[1];
  const payload = { ...account, captcha_token: token };
  assert.equal(mail.length, 0);
  assert.equal((await c.post("password-login", payload)).status, 303);
  assert.equal((await c.post("password-login", payload)).status, 403);
  assert.equal(mail.length, 1);
});

test("local container configuration, isolated outbox and required email verification", async () => {
  const dir = mkdtempSync(join(tmpdir(), "careplank-runtime-"));
  const cwd = process.cwd();
  const env = { ...process.env };
  let container;
  try {
    process.chdir(dir);
    for (const key of [
      "EMAIL_OUTBOX_PATH",
      "RESEND_API_KEY",
      "RESEND_FROM_EMAIL",
      "RECAPTCHA_MODE",
      "DEMO_MODE",
      "APP_ORIGIN",
    ])
      delete process.env[key];
    process.env.DATABASE_PATH = join(dir, "local.sqlite");
    process.env.LOCAL_CONTAINER_DEMO = "true";
    process.env.DEMO_MODE = "true";
    process.env.APP_ORIGIN = origin;
    container = createApp({ host: "0.0.0.0", port: 0 });
    await new Promise((resolve) =>
      container.server.listen(0, "127.0.0.1", resolve),
    );
    base = "http://127.0.0.1:" + container.server.address().port;
    await container.store.provision(
      "patient",
      "Synthetic testing fixture 2026",
    );
    const c = await client();
    const login = await c.request("/login");
    const captcha_token = login.body.match(
      /name="captcha_token" required value="([^"]+)"/,
    )[1];
    assert.equal(
      (
        await c.post("password-login", {
          email: "patient@example.invalid",
          password: "Synthetic testing fixture 2026",
          captcha_token,
        })
      ).status,
      303,
    );
    assert.equal(readdirSync("runtime/email-outbox").length, 1);
    assert.equal(
      (await c.request("/app/overview")).headers.get("location"),
      "/login",
    );
    delete process.env.DEMO_MODE;
    delete process.env.APP_ORIGIN;
    delete process.env.LOCAL_CONTAINER_DEMO;
    const loopback = createApp({
      host: "127.0.0.1",
      port: 4310,
      database: ":memory:",
    });
    assert.equal(loopback.origin, "http://127.0.0.1:4310");
    loopback.server.close();
  } finally {
    if (container)
      await new Promise((resolve) => container.server.close(resolve));
    process.chdir(cwd);
    for (const key of [
      "APP_ORIGIN",
      "DEMO_MODE",
      "DATABASE_PATH",
      "LOCAL_CONTAINER_DEMO",
      "EMAIL_OUTBOX_PATH",
      "RESEND_API_KEY",
      "RESEND_FROM_EMAIL",
      "RECAPTCHA_MODE",
    ]) {
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
    }
    rmSync(dir, { recursive: true, force: true });
  }
});
test("renderer failures show a private generic error and keep diagnostic details out of the page", async (t) => {
  const c = await client("patient");
  const logged = t.mock.method(console, "error", () => {});
  t.mock.method(app.store, "get", () => {
    throw new Error("Fixture database unavailable");
  });
  const result = await c.request("/app/overview");
  assert.equal(result.status, 500);
  assert.doesNotMatch(result.body, /Fixture database/);
  assert.match(result.headers.get("cache-control"), /no-store/);
  assert.equal(logged.mock.callCount(), 1);
});

test("a standalone local server starts and closes with its parent", async () => {
  assert.match(databaseLocation({}), /runtime[\\/]careplank\.sqlite$/);
  const child = fork(new URL("../src/server.js", import.meta.url), [], {
    silent: true,
    execArgv: [],
    env: {
      ...process.env,
      PORT: "0",
      HOST: "127.0.0.1",
      APP_ORIGIN: "http://127.0.0.1",
      DATABASE_PATH: ":memory:",
      DEMO_MODE: "true",
      RECAPTCHA_MODE: "local",
    },
  });
  const exited = once(child, "exit");
  try {
    const [line] = await Promise.race([once(child.stdout, "data"), exited]);
    assert.match(String(line), /Careplank is available/);
  } finally {
    if (child.connected) child.disconnect();
    const [code] = await exited;
    assert.equal(code, 0);
  }
});
test("static file negotiation handles missing headers and exhausted rate-limit storage safely", async () => {
  const isolated = createApp({
    demo: true,
    host: "127.0.0.1",
    database: ":memory:",
    limiterCapacity: 1,
  });
  try {
    const [handle] = isolated.server.listeners("request");
    const headers = new Map();
    const req = { method: "GET", url: "/favicon.svg", socket: {}, headers: {} };
    let payload;
    const res = {
      setHeader: (key, value) => headers.set(key, value),
      removeHeader: (key) => headers.delete(key),
      end: (body) => {
        payload = body;
      },
    };
    await handle(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(headers.has("Content-Encoding"), false);
    assert.match(payload.toString(), /<svg/);
    await handle({ ...req, url: "/health" }, res);
    assert.equal(res.statusCode, 503);
    assert.match(payload.toString(), /Server is busy/);
    // A transport failure after headers are flushed must end the response without a second body.
    let writes = 0;
    const disconnected = {
      ...res,
      end(body) {
        writes++;
        if (body) {
          this.headersSent = true;
          throw new Error("Transport closed");
        }
      },
    };
    await handle(req, disconnected);
    assert.equal(disconnected.headersSent, true);
    assert.equal(writes, 2);
  } finally {
    isolated.server.close();
  }
});

test("verified suspension appeals never create a workspace session", async () => {
  const admin = await client("admin");
  const password = randomUUID();
  await app.store.provision("patient", password);
  const credentials = { email: "patient@example.invalid", password };
  const active = await client();
  await active.post("password-login", credentials);
  assert.equal((await active.post("verify-email", { code: mail[0].code, appeal: "review" })).status, 409);
  assert.equal((await admin.post("suspend-account", { id: "patient", days: "1", reason: "Synthetic review" })).status, 303);

  for (let attempt = 0; attempt < 2; attempt++) {
    const visitor = await client();
    assert.equal((await visitor.post("password-login", credentials)).status, 303);
    const page = await visitor.request("/verify-email");
    assert.match(page.body, /Verify and request review/);
    const code = mail.at(-1).code;
    assert.equal((await visitor.post("verify-email", { code })).status, 403);
    const response = await visitor.post("verify-email", { code, appeal: "review" });
    assert.equal(response.status, 200);
    assert.match(response.body, /Review requested/);
    assert.equal((await visitor.request("/app/overview")).headers.get("location"), "/login");
    clockOffset += 61000;
  }
  assert.equal(app.store.get("SELECT COUNT(*) AS n FROM suspension_appeals").n, 1);
  assert.match((await admin.request("/app/operations")).body, /Review requested/);
  await admin.post("reinstate-account", { id: "patient" });
  assert.equal(app.store.get("SELECT COUNT(*) AS n FROM suspension_appeals").n, 0);
});
