import { createInvitations } from "../src/invitations.js";
import { createRecovery } from "../src/recovery.js";
import { codeProof, signingKey } from "../src/codes.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  emailValue,
  openStore,
  textValue,
  passwordHash,
  verifyPassword,
  Problem,
} from "../src/store.js";
import {
  createEmailVerification,
  captchaSettings,
  captchaView,
  verifyCaptcha,
  emailDelivery,
  verificationSecret,
} from "../src/auth.js";
import { writeFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function fixture(run) {
  const s = openStore(":memory:");
  s.seed();
  const user = (id) => s.get("SELECT * FROM users WHERE id=?", id);
  const mutate = (id, action, data = {}) =>
    s.mutate(user(id), action, { request_id: randomUUID(), ...data });
  try {
    return run(s, user, mutate);
  } finally {
    s.db.close();
  }
}
const denied = (fn, status) =>
  assert.throws(
    fn,
    (error) => error instanceof Problem && error.status === status,
  );
test("room allocation, reminders, notification privacy and temporary account suspension", () =>
  fixture((s, user, mutate) => {
    const a = mutate("patient", "book", {
      id: "maya-4-9",
      reason: "Synthetic",
      mode: "In person",
    });
    const b = mutate("patient2", "book", {
      id: "elias-4-9",
      reason: "Synthetic",
      mode: "In person",
    });
    denied(
      () =>
        mutate("patient", "assign-room", {
          id: a,
          version: "1",
          room: "northwood-a",
        }),
      403,
    );
    mutate("scheduler", "assign-room", {
      id: a,
      version: "1",
      room: "northwood-a",
    });
    denied(
      () =>
        mutate("scheduler", "assign-room", {
          id: b,
          version: "1",
          room: "northwood-a",
        }),
      409,
    );
    mutate("scheduler", "assign-room", {
      id: b,
      version: "1",
      room: "northwood-b",
    });
    mutate("scheduler", "release-room", { id: b, version: "1" });
    assert.equal(
      s.get("SELECT * FROM room_assignments WHERE appointment_id=?", b),
      undefined,
    );
    mutate("patient", "reschedule", { id: a, version: "1", slot: "maya-5-9" });
    assert.equal(
      s.get("SELECT starts FROM room_assignments WHERE appointment_id=?", a)
        .starts,
      s.appointment(a).starts,
    );
    mutate("patient", "cancel", { id: a, version: "2" });
    assert.equal(
      s.get("SELECT * FROM room_assignments WHERE appointment_id=?", a),
      undefined,
    );
    const before = s.get(
      "SELECT COUNT(*) n FROM notifications WHERE recipient=? AND read_at IS NULL",
      "patient2",
    ).n;
    assert.ok(before > 0);
    mutate("patient", "notifications-read");
    assert.equal(
      s.get(
        "SELECT COUNT(*) n FROM notifications WHERE recipient=? AND read_at IS NULL",
        "patient",
      ).n,
      0,
    );
    assert.equal(
      s.get(
        "SELECT COUNT(*) n FROM notifications WHERE recipient=? AND read_at IS NULL",
        "patient2",
      ).n,
      before,
    );
    const due = new Date().toISOString().slice(0, 10);
    s.run("UPDATE tasks SET due=? WHERE id=?", due, "task-1");
    s.runReminders();
    s.runReminders();
    assert.equal(
      s.get(
        "SELECT COUNT(*) n FROM notifications WHERE event='task.reminder' AND recipient=?",
        "patient",
      ).n,
      1,
    );
    assert.equal(s.canPatient(user("admin"), "patient"), false);
    assert.deepEqual(s.contacts(user("admin")), []);
    denied(
      () =>
        mutate("scheduler", "suspend-account", {
          id: "patient",
          days: 7,
          reason: "Test",
        }),
      403,
    );
    denied(
      () =>
        mutate("admin", "suspend-account", {
          id: "admin",
          days: 7,
          reason: "Test",
        }),
      403,
    );
    s.run(
      "INSERT INTO sessions VALUES(?,?,?,?)",
      "synthetic-session",
      "patient",
      "csrf",
      Date.now() + 60000,
    );
    mutate("admin", "suspend-account", {
      id: "patient",
      days: 7,
      reason: "Synthetic abuse review",
    });
    assert.equal(s.isSuspended("patient"), true);
    assert.equal(
      s.get("SELECT token FROM sessions WHERE user_id=?", "patient"),
      undefined,
    );
    mutate("admin", "reinstate-account", { id: "patient" });
    assert.equal(s.isSuspended("patient"), false);
  }));

test("domain scheduler checks every role, clinic and conflicting time", () =>
  fixture((s, user, mutate) => {
    const before = s.get("SELECT COUNT(*) n FROM users").n;
    s.seed();
    assert.equal(s.get("SELECT COUNT(*) n FROM users").n, before);
    s.run(
      "INSERT INTO users VALUES(?,?,?,?,?)",
      "outside",
      "Outside Patient",
      "patient",
      "outside@example.invalid",
      "other",
    );
    assert.equal(s.canPatient(user("scheduler"), "outside"), false);
    assert.equal(s.canPatient(user("caregiver"), "patient", true), false);
    denied(
      () =>
        mutate("scheduler", "book", {
          patient: "outside",
          id: "maya-3-9",
          reason: "Synthetic",
          mode: "Video",
        }),
      403,
    );
    denied(
      () =>
        mutate("patient", "book", {
          id: "missing",
          reason: "Synthetic",
          mode: "Video",
        }),
      400,
    );
    denied(
      () =>
        mutate("patient", "book", {
          id: "maya-3-9",
          reason: "Synthetic",
          mode: "invalid",
        }),
      400,
    );
    const booking = mutate("scheduler", "book", {
      patient: "patient2",
      id: "maya-3-9",
      reason: "Synthetic",
      mode: "In person",
    });
    denied(
      () =>
        mutate("patient2", "book", {
          id: "elias-3-9",
          reason: "Conflict",
          mode: "Video",
        }),
      409,
    );
    denied(
      () => mutate("patient", "cancel", { id: booking, version: "1" }),
      403,
    );
    denied(
      () =>
        mutate("caregiver", "reschedule", {
          id: "visit-1",
          version: "1",
          slot: "maya-5-11",
        }),
      403,
    );
    denied(
      () => mutate("clinician", "complete", { id: booking, version: "1" }),
      409,
    );
    denied(
      () =>
        mutate("patient2", "reschedule", {
          id: booking,
          version: "1",
          slot: "elias-5-11",
        }),
      400,
    );
    mutate("patient", "book", {
      id: "maya-5-11",
      reason: "Occupied",
      mode: "Video",
    });
    denied(
      () =>
        mutate("patient2", "reschedule", {
          id: booking,
          version: "1",
          slot: "maya-5-11",
        }),
      409,
    );
    mutate("patient2", "book", {
      id: "elias-6-11",
      reason: "Occupied patient",
      mode: "Video",
    });
    denied(
      () =>
        mutate("patient2", "reschedule", {
          id: booking,
          version: "1",
          slot: "maya-6-11",
        }),
      409,
    );
    mutate("scheduler", "reschedule", {
      id: booking,
      version: "1",
      slot: "maya-7-11",
    });
    s.run(
      "UPDATE slots SET starts=? WHERE id=?",
      "2000-01-01T11:00:00.000Z",
      "maya-7-11",
    );
    denied(
      () =>
        mutate("patient2", "reschedule", {
          id: booking,
          version: "2",
          slot: "maya-8-11",
        }),
      409,
    );
    mutate("clinician", "complete", { id: booking, version: "2" });
    assert.equal(s.appointment(booking).status, "Completed");
    denied(
      () => mutate("patient2", "cancel", { id: booking, version: "3" }),
      409,
    );
    mutate("patient", "waitlist", { id: "maya" });
    mutate("patient", "waitlist", { id: "maya" });
    const wait = s.get("SELECT id FROM waitlist WHERE patient_id=?", "patient");
    assert.ok(wait);
    mutate("patient", "leave-waitlist", { id: wait.id });
    assert.equal(
      s.get("SELECT id FROM waitlist WHERE patient_id=?", "patient"),
      undefined,
    );
    denied(() => mutate("patient", "waitlist", { id: "missing" }), 404);
  }));

test("validation, record ownership, task revisions, consent, audit and support denial paths", () =>
  fixture((s, user, mutate) => {
    denied(() => textValue(null, "Title"), 400);
    denied(() => textValue("x\u0000", "Title"), 400);
    denied(() => textValue("", "Title"), 400);
    denied(() => mutate("patient", "unknown"), 404);
    denied(
      () => s.mutate(user("patient"), "request", { request_id: "invalid" }),
      400,
    );
    denied(
      () =>
        mutate("clinician2", "record", {
          patient: "patient",
          title: "Denied",
          content: "Synthetic",
        }),
      403,
    );
    denied(
      () =>
        mutate("patient", "record-edit", {
          id: "missing",
          version: "1",
          title: "Denied",
          content: "Synthetic",
        }),
      403,
    );
    const record = mutate("patient", "record", {
      title: "Synthetic",
      content: "Version 1",
    });
    mutate("patient", "record-edit", {
      id: record,
      version: "1",
      title: "Synthetic",
      content: "Version 2",
    });
    denied(
      () =>
        mutate("patient", "record-edit", {
          id: record,
          version: "1",
          title: "Synthetic",
          content: "Stale",
        }),
      409,
    );
    denied(
      () =>
        mutate("clinician2", "task", {
          patient: "patient",
          title: "Denied",
          due: "2030-01-01",
        }),
      403,
    );
    for (const due of ["bad", "2030-02-31", "2030-13-01"])
      denied(
        () =>
          mutate("clinician", "task", {
            patient: "patient",
            title: "Bad date",
            due,
          }),
        400,
      );
    mutate("patient", "task-toggle", { id: "task-1", version: "1" });
    mutate("patient", "task-toggle", { id: "task-1", version: "2" });
    denied(
      () => mutate("patient2", "task-toggle", { id: "task-1", version: "3" }),
      403,
    );
    denied(
      () => mutate("patient", "task-toggle", { id: "task-1", version: "1" }),
      409,
    );
    denied(() => mutate("patient", "grant", { id: "patient2", days: 7 }), 400);
    denied(() => mutate("patient", "grant", { id: "caregiver", days: 8 }), 400);
    denied(() => mutate("patient2", "revoke", { id: "grant-1" }), 403);
    mutate("patient", "revoke", { id: "grant-1" });
    assert.equal(s.canRecord(user("caregiver"), "patient"), false);
    mutate("patient", "grant", { id: "caregiver", days: 7 });
    assert.equal(s.canRecord(user("caregiver"), "patient"), true);
    s.run(
      "UPDATE grants SET expires=? WHERE id=?",
      "2000-01-01T00:00:00.000Z",
      "grant-1",
    );
    assert.equal(s.canRecord(user("caregiver"), "patient"), false);
    denied(
      () => mutate("patient2", "message", { id: "clinician", body: "Denied" }),
      403,
    );
    denied(() => mutate("patient2", "read", { id: "clinician" }), 403);
    const request = mutate("patient", "request", {
      subject: "Synthetic",
      body: "Help",
    });
    denied(() => mutate("patient", "resolve", { id: request }), 403);
    denied(() => mutate("scheduler", "resolve", { id: "missing" }), 404);
    mutate("admin", "resolve", { id: request });
    denied(
      () => mutate("patient", "profile", { timezone: "Invalid/Zone" }),
      400,
    );
    mutate("patient", "profile", { timezone: "UTC" });
    denied(() => mutate("patient2", "join", { id: "visit-1" }), 403);
    mutate("patient", "join", { id: "visit-1" });
    mutate("clinician", "join", { id: "visit-1" });
    mutate("patient", "end", { id: "visit-1" });
    denied(() => mutate("clinician", "join", { id: "visit-1" }), 409);
  }));

test("credential validation and local mail fail closed", async () => {
  const s = openStore(":memory:");
  s.seed();
  const dir = mkdtempSync(join(tmpdir(), "careplank-mail-"));
  try {
    await assert.rejects(passwordHash("short"));
    const password = "synthetic-fixture-long-password";
    const encoded = await passwordHash(password);
    assert.equal(await verifyPassword("short", encoded), false);
    assert.equal(await verifyPassword(password, encoded), true);
    assert.equal(await verifyPassword(password, undefined), false);
    await assert.rejects(s.provision("missing", password));
    await assert.rejects(s.provision("patient", password, "invalid"));
    await assert.rejects(
      s.provision("patient", password, "patient2@example.invalid"),
    );
    await s.provision("patient", password, "NEW@example.invalid");
    assert.equal(
      s.get("SELECT email FROM users WHERE id=?", "patient").email,
      "new@example.invalid",
    );
    assert.throws(() => verificationSecret(":memory:", "invalid!"));
    assert.throws(() => verificationSecret(":memory:", "abcd"));
    assert.equal(
      verificationSecret(":memory:", Buffer.alloc(32, 1).toString("base64url"))
        .length,
      32,
    );
    const deliver = emailDelivery({
      demo: true,
      host: "127.0.0.1",
      env: { EMAIL_OUTBOX_PATH: dir },
    });
    await deliver({
      recipient: "new@example.invalid",
      code: "123456",
      id: "fixture",
    });
    assert.equal(
      JSON.parse(readFileSync(join(dir, "fixture.json"), "utf8")).code,
      "123456",
    );
    await assert.rejects(
      deliver({ recipient: "real@example.com", code: "123456", id: "outside" }),
    );
    await assert.rejects(
      emailDelivery({ demo: false, host: "localhost", env: {} })({
        recipient: "new@example.invalid",
      }),
    );
    await assert.rejects(
      emailDelivery({
        demo: false,
        host: "localhost",
        env: {
          RESEND_API_KEY: randomUUID(),
          RESEND_FROM_EMAIL: "fixture@example.invalid",
        },
        fetcher: async () => new Response(null, { status: 500 }),
      })({ recipient: "new@example.invalid", code: "123456", id: "fixture" }),
    );
    const account = s.get(
      "SELECT u.id,u.email,c.password_hash FROM users u JOIN credentials c ON c.user_id=u.id WHERE u.id=?",
      "patient",
    );
    const session = { token: "pending" };
    s.run(
      "INSERT INTO sessions VALUES(?,?,?,?)",
      session.token,
      null,
      "csrf",
      Date.now() + 600000,
    );
    const broken = createEmailVerification(s, {
      deliver: async () => {
        throw new Error("Synthetic mail failure");
      },
    });
    await assert.rejects(broken.issue(session, account));
    const unavailable = createEmailVerification(s, {
      deliver: async () => {
        throw new Problem(503, "Synthetic outage");
      },
    });
    await assert.rejects(
      unavailable.issue(session, account),
      /Synthetic outage/,
    );
    assert.throws(() =>
      verificationSecret(join(dir, "missing", "sample.sqlite"), ""),
    );
    assert.throws(() => signingKey(join(dir, "missing", "sample.sqlite")));
    assert.throws(() => captchaSettings({}), /Incomplete/);
    const invalidKey = join(dir, "invalid");
    writeFileSync(invalidKey + ".codes.pem", "This is a test fixture");
    assert.throws(() => signingKey(invalidKey));
    assert.equal(broken.get(session), null);
    let code;
    const verification = createEmailVerification(s, {
      deliver: async (value) => {
        code = value.code;
      },
    });
    await verification.issue(session, account);
    await verification.issue(session, account);
    for (let i = 0; i < 5; i++)
      denied(() => verification.verify(session, "bad", () => {}), 400);
    denied(() => verification.verify(session, code, () => {}), 400);
    const separate = { token: "different" };
    s.run(
      "INSERT INTO sessions VALUES(?,?,?,?)",
      separate.token,
      null,
      "csrf",
      Date.now() + 600000,
    );
    await assert.rejects(verification.issue(separate, account));
    assert.throws(() => captchaSettings({ RECAPTCHA_MODE: "wrong" }));
    assert.throws(() =>
      captchaSettings({ RECAPTCHA_MODE: "off", RECAPTCHA_V3_THRESHOLD: 2 }),
    );
    const v2 = captchaSettings({
      RECAPTCHA_MODE: "v2",
      RECAPTCHA_V2_SITE_KEY: "fixture",
      RECAPTCHA_V2_SECRET_KEY: randomUUID(),
    });
    assert.equal(captchaView(v2).version, "v2");
    await assert.rejects(
      verifyCaptcha(
        v2,
        { captcha_version: "v3", captcha_token: "x" },
        "localhost",
      ),
    );
    await assert.rejects(
      verifyCaptcha(v2, { captcha_version: "v2" }, "localhost"),
    );
    await assert.rejects(
      verifyCaptcha(
        v2,
        { captcha_version: "v2", captcha_token: "x" },
        "localhost",
        async () => new Response(null, { status: 500 }),
      ),
    );
  } finally {
    s.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("invitation and provisioning addresses use the same normalization policy", () => {
  assert.equal(
    emailValue(" Alex+1@Example.Invalid "),
    "alex+1@example.invalid",
  );
  for (const email of [
    "",
    "a@b",
    "a@b..c",
    "a@-b.c",
    "a@b.c@",
    "a b@b.c",
    "a..b@b.c",
    "@b.c",
    "a@MAILINATOR.COM",
    "a@sub.yopmail.com",
    "a".repeat(65) + "@b.c",
    "a@" + "x".repeat(64) + ".com",
  ]) {
    assert.throws(() => emailValue(email), Problem);
  }
});

test("a clinician can update only their own professional identity", () => {
  fixture((s, user, mutate) => {
    const profile = {
      display_name: "Dr. Leila Khan",
      phone: "555 0100",
      timezone: "UTC",
    };
    const other = user("clinician2");
    mutate("clinician", "profile", { ...profile, id: other.id });
    assert.equal(user("clinician").name, profile.display_name);
    const provider = s.get(
      "SELECT * FROM providers WHERE user_id=?",
      "clinician",
    );
    assert.equal(provider.name, profile.display_name);
    assert.equal(provider.initials, "LK");
    assert.equal(user(other.id).name, other.name);
    denied(() => mutate("patient", "profile", profile), 403);
    denied(
      () =>
        mutate("clinician", "profile", {
          ...profile,
          display_name: "Dr. Change",
          timezone: "Unknown/Place",
        }),
      400,
    );
    assert.equal(user("clinician").name, profile.display_name);
  });
});

test("local verification requires a fresh single-use challenge for this session and form", async () => {
  for (const mode of ["off", "local", "adaptive", "v2", "v3"])
    assert.throws(() => captchaSettings({ RECAPTCHA_MODE: mode }));
  const settings = captchaSettings({}, true);
  const widget = captchaView(settings, false, "browser", "signup");
  const verify = (token, session = "browser", action = "signup") =>
    verifyCaptcha(
      settings,
      { captcha_token: token },
      "localhost",
      undefined,
      action,
      session,
    );
  await assert.rejects(verify(undefined));
  await assert.rejects(verify(widget.site, "another"));
  await assert.rejects(verify(widget.site, "browser", "login"));
  assert.equal(await verify(widget.site), true);
  await assert.rejects(verify(widget.site));
  assert.equal(captchaSettings({ RECAPTCHA_MODE: "off" }, true).mode, "local");
});

test("appointment reminders reach both participants once per revision", () => {
  fixture((s) => {
    const starts = new Date(Date.now() + 3600000).toISOString();
    s.run(
      "UPDATE slots SET starts=? WHERE id=(SELECT slot_id FROM appointments WHERE id='visit-1')",
      starts,
    );
    s.runReminders();
    s.runReminders();
    const recipients = s.all(
      "SELECT recipient FROM notifications WHERE event='appointment.reminder' AND reference LIKE 'visit-1:%' ORDER BY recipient",
    );
    assert.deepEqual(
      recipients.map((row) => row.recipient),
      ["clinician", "patient"],
    );
  });
});

test("delivery failures invalidate pending codes and collisions are retried", async () => {
  const s = openStore(":memory:");
  try {
    s.seed();
    await s.provision("patient", "synthetic-password-for-resets");
    const session = { token: "recovery-session" };
    s.run(
      "INSERT INTO sessions VALUES(?,?,?,?)",
      session.token,
      null,
      "csrf",
      Date.now() + 1800000,
    );
    let tick = Date.now();
    const admin = s.get("SELECT * FROM users WHERE id='admin'");
    const invite = {
      role: "patient",
      name: "Invitation fixture",
      email: "fixture@example.invalid",
    };
    const proof = codeProof(Buffer.alloc(32, 1));
    let comparisons = 0,
      fail = false;
    const config = {
      clock: () => tick,
      proof: { seal: proof.seal, matches: () => comparisons++ % 2 === 0 },
      demo: true,
      deliver: async () => {
        if (fail) throw new Error("Offline");
      },
    };
    const recovery = createRecovery(s, config);
    const invitations = createInvitations(s, config);
    const email = "patient@example.invalid";
    await recovery.request({ token: "expired" }, email);
    assert.equal(s.get("SELECT COUNT(*) n FROM password_resets").n, 0);
    await recovery.request(session, email);
    await invitations.issue(admin, invite);
    tick += 61000;
    await assert.rejects(
      invitations.issue({ ...admin, clinic: "other" }, invite),
      { status: 403 },
    );
    fail = true;
    await assert.rejects(recovery.request(session, email), /Offline/);
    await assert.rejects(invitations.issue(admin, invite), { status: 503 });
    assert.equal(comparisons, 4);
    const unavailable = createInvitations(s, {
      ...config,
      deliver: async () => {
        throw new Problem(503, "Delivery unavailable");
      },
    });
    await assert.rejects(
      unavailable.issue(admin, invite),
      /Delivery unavailable/,
    );
    assert.equal(s.get("SELECT COUNT(*) n FROM password_resets").n, 0);
    assert.equal(s.get("SELECT COUNT(*) n FROM invitations").n, 0);
  } finally {
    s.db.close();
  }
});
