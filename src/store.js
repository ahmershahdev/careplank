import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  randomUUID,
  createHash,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";

export const databaseLocation = (env = process.env) =>
  env.DATABASE_PATH ??
  fileURLToPath(new URL("../runtime/careplank.sqlite", import.meta.url));

export const roles = {
  patient: "Patient",
  caregiver: "Caregiver",
  clinician: "Clinician",
  scheduler: "Clinic scheduler",
  records: "Records administrator",
  admin: "Administrator",
};
export const hash = (value) => createHash("sha256").update(value).digest("hex");
export const now = () => new Date().toISOString();
const derive = promisify(scrypt);
export async function passwordHash(
  password,
  salt = randomBytes(16).toString("hex"),
) {
  requireValue(
    typeof password === "string" &&
      password.length >= 14 &&
      password.length <= 128,
    400,
    "Password must contain 14–128 characters.",
  );
  const key = await derive(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  return `${salt}:${key.toString("hex")}`;
}
export async function verifyPassword(password, encoded) {
  if (
    typeof password !== "string" ||
    password.length < 14 ||
    password.length > 128
  )
    return false;
  const salt = encoded?.split(":")[0] ?? "careplank-invalid-account";
  const computed = await passwordHash(password, salt);
  return (
    typeof encoded === "string" &&
    computed.length === encoded.length &&
    timingSafeEqual(Buffer.from(computed), Buffer.from(encoded))
  );
}
export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function requireValue(condition, status, message) {
  if (!condition) throw new Problem(status, message);
}
export function textValue(value, name, max = 500, min = 1) {
  requireValue(typeof value === "string", 400, `${name} is required.`);
  const clean = value.trim();
  requireValue(
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(clean),
    400,
    `${name} contains unsupported characters.`,
  );
  requireValue(
    clean.length >= min && clean.length <= max,
    400,
    `${name} must contain ${min}–${max} characters.`,
  );
  return clean;
}

const disposableDomains = new Set([
  "mailinator.com",
  "guerrillamail.com",
  "10minutemail.com",
  "yopmail.com",
]);

export function emailValue(value) {
  const email = textValue(value, "Email address", 254).toLowerCase();
  const [local, domain, extra] = email.split("@");
  const labels = domain?.split(".") ?? [];
  requireValue(
    local &&
      local.length <= 64 &&
      extra === undefined &&
      !/\s/.test(email) &&
      !local.startsWith(".") &&
      !local.endsWith(".") &&
      !local.includes("..") &&
      labels.length > 1 &&
      labels.every(
        (part) =>
          part.length <= 63 &&
          /^[a-z0-9-]+$/.test(part) &&
          !part.startsWith("-") &&
          !part.endsWith("-"),
      ),
    400,
    "Provide a valid email address.",
  );
  requireValue(
    !disposableDomains.has(labels.slice(-2).join(".")),
    400,
    "Use a permanent email address.",
  );
  return email;
}

export function openStore(path) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, email TEXT UNIQUE NOT NULL, clinic TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), csrf TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS providers (id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), name TEXT NOT NULL, specialty TEXT NOT NULL, initials TEXT NOT NULL, color TEXT NOT NULL, clinic TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS slots (id TEXT PRIMARY KEY, provider_id TEXT REFERENCES providers(id), starts TEXT NOT NULL, UNIQUE(provider_id,starts));
    CREATE TABLE IF NOT EXISTS appointments (id TEXT PRIMARY KEY, patient_id TEXT REFERENCES users(id), slot_id TEXT REFERENCES slots(id), reason TEXT NOT NULL, mode TEXT CHECK(mode IN ('In person','Video')) NOT NULL, status TEXT CHECK(status IN ('Booked','Cancelled','Completed')) NOT NULL, version INTEGER NOT NULL DEFAULT 1, created TEXT NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS booked_slot ON appointments(slot_id) WHERE status='Booked';
    CREATE TABLE IF NOT EXISTS waitlist (id TEXT PRIMARY KEY, patient_id TEXT REFERENCES users(id), provider_id TEXT REFERENCES providers(id), created TEXT NOT NULL, UNIQUE(patient_id,provider_id));
    CREATE TABLE IF NOT EXISTS grants (id TEXT PRIMARY KEY, patient_id TEXT REFERENCES users(id), caregiver_id TEXT REFERENCES users(id), expires TEXT NOT NULL, revoked INTEGER NOT NULL DEFAULT 0, UNIQUE(patient_id,caregiver_id));
    CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, sender TEXT REFERENCES users(id), recipient TEXT REFERENCES users(id), body TEXT NOT NULL, created TEXT NOT NULL, read_at TEXT);
    CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, patient_id TEXT REFERENCES users(id), author TEXT REFERENCES users(id), title TEXT NOT NULL, content TEXT NOT NULL, category TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, patient_id TEXT REFERENCES users(id), author TEXT REFERENCES users(id), title TEXT NOT NULL, due TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), subject TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Open', created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audit (seq INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL, action TEXT NOT NULL, subject TEXT NOT NULL, created TEXT NOT NULL, previous TEXT NOT NULL, digest TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS consultation (appointment_id TEXT PRIMARY KEY REFERENCES appointments(id), patient_ready INTEGER NOT NULL DEFAULT 0, clinician_ready INTEGER NOT NULL DEFAULT 0, ended INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS profiles (user_id TEXT PRIMARY KEY REFERENCES users(id), phone TEXT NOT NULL DEFAULT '', timezone TEXT NOT NULL DEFAULT 'UTC');
    CREATE TABLE IF NOT EXISTS record_versions (record_id TEXT REFERENCES records(id), version INTEGER NOT NULL, title TEXT NOT NULL, content TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY(record_id,version));
    CREATE TABLE IF NOT EXISTS mutations (actor TEXT REFERENCES users(id), request_id TEXT NOT NULL, fingerprint TEXT NOT NULL, subject TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY(actor,request_id));
    CREATE TABLE IF NOT EXISTS credentials (user_id TEXT PRIMARY KEY REFERENCES users(id), password_hash TEXT NOT NULL, changed TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS email_challenges (session_token TEXT PRIMARY KEY REFERENCES sessions(token) ON DELETE CASCADE, id TEXT UNIQUE NOT NULL, user_id TEXT NOT NULL REFERENCES users(id), credential TEXT NOT NULL, digest TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS signals (appointment_id TEXT PRIMARY KEY REFERENCES appointments(id), generation TEXT NOT NULL, offer TEXT NOT NULL, answer TEXT, updated TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS attachments (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('record','message')), target_id TEXT NOT NULL, uploader TEXT REFERENCES users(id), name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL CHECK(size>0), digest TEXT NOT NULL, content BLOB, status TEXT NOT NULL CHECK(status IN ('Pending','Scanning','Clean','Rejected')), created TEXT NOT NULL, scanned TEXT, scan_started INTEGER, request_id TEXT NOT NULL, UNIQUE(uploader,request_id));
    CREATE INDEX IF NOT EXISTS attachments_target ON attachments(kind,target_id,status);
    CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, recipient TEXT NOT NULL REFERENCES users(id), event TEXT NOT NULL, reference TEXT NOT NULL, created TEXT NOT NULL, read_at TEXT, UNIQUE(recipient,event,reference));
    CREATE INDEX IF NOT EXISTS notifications_inbox ON notifications(recipient,read_at,created);
    CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, clinic TEXT NOT NULL, name TEXT NOT NULL, UNIQUE(clinic,name));
    CREATE TABLE IF NOT EXISTS room_assignments (appointment_id TEXT PRIMARY KEY REFERENCES appointments(id), room_id TEXT NOT NULL REFERENCES rooms(id), starts TEXT NOT NULL, UNIQUE(room_id,starts));
    CREATE TABLE IF NOT EXISTS suspension_appeals (
      user_id TEXT PRIMARY KEY REFERENCES users(id),
      requested TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS suspensions (user_id TEXT PRIMARY KEY REFERENCES users(id), actor TEXT NOT NULL REFERENCES users(id), reason TEXT NOT NULL, expires TEXT NOT NULL, created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS auth_limits (bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS password_resets (user_id TEXT PRIMARY KEY REFERENCES credentials(user_id) ON DELETE CASCADE, session_token TEXT UNIQUE NOT NULL REFERENCES sessions(token) ON DELETE CASCADE, id TEXT UNIQUE NOT NULL, digest TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS invitations (email TEXT PRIMARY KEY, id TEXT UNIQUE NOT NULL, inviter TEXT NOT NULL REFERENCES users(id), clinic TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('patient','caregiver')), digest TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS appointments_patient ON appointments(patient_id,status);
    CREATE INDEX IF NOT EXISTS messages_inbox ON messages(recipient,sender,created);
    CREATE INDEX IF NOT EXISTS records_patient ON records(patient_id,created);
    CREATE INDEX IF NOT EXISTS tasks_patient ON tasks(patient_id,due);
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
    INSERT OR IGNORE INTO record_versions SELECT id,version,title,content,created FROM records;
  `);
  const get = (sql, ...params) => db.prepare(sql).get(...params);
  const all = (sql, ...params) => db.prepare(sql).all(...params);
  const run = (sql, ...params) => db.prepare(sql).run(...params);
  const tx = (action) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const value = action();
      db.exec("COMMIT");
      return value;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  };
  const audit = (actor, action, subject) => {
    const previous =
      get("SELECT digest FROM audit ORDER BY seq DESC LIMIT 1")?.digest ?? "";
    const created = now();
    const digest = hash(
      JSON.stringify([actor, action, subject, created, previous]),
    );
    run(
      "INSERT INTO audit(actor,action,subject,created,previous,digest) VALUES(?,?,?,?,?,?)",
      actor,
      action,
      subject,
      created,
      previous,
      digest,
    );
  };
  const notify = (recipient, event, reference) =>
    run(
      "INSERT OR IGNORE INTO notifications VALUES(?,?,?,?,?,NULL)",
      randomUUID(),
      recipient,
      event,
      reference,
      now(),
    );
  const isSuspended = (id) =>
    !!get(
      "SELECT user_id FROM suspensions WHERE user_id=? AND expires>?",
      id,
      now(),
    );
  function runReminders() {
    tx(() => {
      const current = now(),
        next = new Date(Date.now() + 86400000).toISOString();
      for (const visit of all(
        "SELECT a.id,a.patient_id,a.version,p.user_id clinician_id FROM appointments a JOIN slots s ON s.id=a.slot_id JOIN providers p ON p.id=s.provider_id WHERE a.status='Booked' AND s.starts>? AND s.starts<=?",
        current,
        next,
      )) {
        notify(
          visit.patient_id,
          "appointment.reminder",
          `${visit.id}:${visit.version}`,
        );
        notify(
          visit.clinician_id,
          "appointment.reminder",
          `${visit.id}:${visit.version}`,
        );
      }
      for (const task of all(
        "SELECT id,patient_id,due FROM tasks WHERE done=0 AND due<=? AND due>=?",
        next.slice(0, 10),
        current.slice(0, 10),
      ))
        notify(task.patient_id, "task.reminder", `${task.id}:${task.due}`);
      run(
        "DELETE FROM notifications WHERE read_at IS NOT NULL AND created<?",
        new Date(Date.now() - 90 * 86400000).toISOString(),
      );
    });
  }
  function seed() {
    tx(() => {
      if (get("SELECT id FROM users LIMIT 1")) return;
      const people = [
        ["patient", "Alex Morgan", "patient"],
        ["patient2", "Jamie Lee", "patient"],
        ["caregiver", "Taylor Morgan", "caregiver"],
        ["clinician", "Dr. Maya Chen", "clinician"],
        ["clinician2", "Dr. Elias Brooks", "clinician"],
        ["clinician3", "Dr. Nora Patel", "clinician"],
        ["scheduler", "Sam Rivera", "scheduler"],
        ["records", "Jordan Quinn", "records"],
        ["admin", "Casey Wilson", "admin"],
      ];
      for (const [id, name, role] of people)
        run(
          "INSERT INTO users VALUES(?,?,?,?,?)",
          id,
          name,
          role,
          `${id}@example.invalid`,
          "northwood",
        );
      const providers = [
        ["maya", "clinician", "Dr. Maya Chen", "Family medicine", "MC", "sage"],
        ["elias", "clinician2", "Dr. Elias Brooks", "Cardiology", "EB", "sand"],
        ["nora", "clinician3", "Dr. Nora Patel", "Dermatology", "NP", "lilac"],
      ];
      for (const p of providers)
        run("INSERT INTO providers VALUES(?,?,?,?,?,?,?)", ...p, "northwood");
      for (let day = 1; day <= 21; day++) {
        for (const [id] of providers)
          for (const hour of [9, 11, 14, 16]) {
            const date = new Date();
            date.setUTCDate(date.getUTCDate() + day);
            date.setUTCHours(hour, 0, 0, 0);
            run(
              "INSERT INTO slots VALUES(?,?,?)",
              `${id}-${day}-${hour}`,
              id,
              date.toISOString(),
            );
          }
      }
      const created = now();
      run(
        "INSERT INTO appointments(id,patient_id,slot_id,reason,mode,status,created) VALUES(?,?,?,?,?,?,?)",
        "visit-1",
        "patient",
        "maya-2-11",
        "Routine follow-up",
        "Video",
        "Booked",
        created,
      );
      run(
        "INSERT INTO messages VALUES(?,?,?,?,?,NULL)",
        "msg-1",
        "clinician",
        "patient",
        "Hi Alex! Your follow-up is scheduled. Feel free to send any questions before our visit.",
        created,
      );
      run(
        "INSERT INTO records VALUES(?,?,?,?,?,?,?,?)",
        "record-1",
        "patient",
        "clinician",
        "Annual wellness visit",
        "Synthetic visit summary. Follow-up appointment requested.",
        "Visit note",
        1,
        created,
      );
      run(
        "INSERT INTO record_versions VALUES(?,?,?,?,?)",
        "record-1",
        1,
        "Annual wellness visit",
        "Synthetic visit summary. Follow-up appointment requested.",
        created,
      );
      const due = new Date(Date.now() + 3 * 86400000)
        .toISOString()
        .slice(0, 10);
      run(
        "INSERT INTO tasks VALUES(?,?,?,?,?,0,1)",
        "task-1",
        "patient",
        "clinician",
        "Prepare questions for your next visit",
        due,
      );
      run(
        "INSERT INTO grants VALUES(?,?,?,?,0)",
        "grant-1",
        "patient",
        "caregiver",
        new Date(Date.now() + 30 * 86400000).toISOString(),
      );
      audit("system", "demo.seed", "northwood");
    });
    refreshSlots();
    tx(() => {
      run(
        "INSERT OR IGNORE INTO rooms VALUES(?,?,?)",
        "northwood-a",
        "northwood",
        "Consultation room A",
      );
      run(
        "INSERT OR IGNORE INTO rooms VALUES(?,?,?)",
        "northwood-b",
        "northwood",
        "Consultation room B",
      );
    });
  }
  function refreshSlots() {
    tx(() => {
      for (const provider of all("SELECT id FROM providers"))
        for (let day = 1; day <= 21; day++)
          for (const hour of [9, 11, 14, 16]) {
            const date = new Date();
            date.setUTCDate(date.getUTCDate() + day);
            date.setUTCHours(hour, 0, 0, 0);
            const starts = date.toISOString();
            run(
              "INSERT OR IGNORE INTO slots VALUES(?,?,?)",
              `${provider.id}-${starts}`,
              provider.id,
              starts,
            );
          }
    });
  }
  const canPatient = (user, patient, write = false) => {
    if (user.role === "patient") return user.id === patient;
    if (user.role === "caregiver")
      return (
        !write &&
        !!get(
          "SELECT id FROM grants WHERE caregiver_id=? AND patient_id=? AND revoked=0 AND expires>?",
          user.id,
          patient,
          now(),
        )
      );
    if (["clinician", "scheduler", "records"].includes(user.role))
      return !!get(
        "SELECT id FROM users WHERE id=? AND role=? AND clinic=?",
        patient,
        "patient",
        user.clinic,
      );
    return false;
  };
  const canClinicalPatient = (user, patient) =>
    user.role === "clinician" &&
    !!get(
      `SELECT a.id FROM appointments a JOIN slots s ON s.id=a.slot_id JOIN providers p ON p.id=s.provider_id WHERE a.patient_id=? AND p.user_id=? AND a.status IN ('Booked','Completed')`,
      patient,
      user.id,
    );
  const canRecord = (user, patient) =>
    user.role === "clinician"
      ? canClinicalPatient(user, patient)
      : ["patient", "caregiver", "records"].includes(user.role) &&
        canPatient(user, patient);
  const patientIds = (user) => {
    if (user.role === "patient") return [user.id];
    if (user.role === "caregiver")
      return all(
        "SELECT patient_id FROM grants WHERE caregiver_id=? AND revoked=0 AND expires>?",
        user.id,
        now(),
      ).map((r) => r.patient_id);
    if (user.role === "clinician")
      return all(
        `SELECT DISTINCT a.patient_id FROM appointments a JOIN slots s ON s.id=a.slot_id JOIN providers p ON p.id=s.provider_id WHERE p.user_id=? AND a.status IN ('Booked','Completed')`,
        user.id,
      ).map((r) => r.patient_id);
    if (["scheduler", "records"].includes(user.role))
      return all(
        "SELECT id FROM users WHERE role=? AND clinic=?",
        "patient",
        user.clinic,
      ).map((r) => r.id);
    return [];
  };
  const appointmentRows = `SELECT a.*,s.starts,p.name provider,p.specialty,p.initials,p.color,p.user_id clinician_id,p.id provider_id,u.name patient FROM appointments a JOIN slots s ON s.id=a.slot_id JOIN providers p ON p.id=s.provider_id JOIN users u ON u.id=a.patient_id`;
  const appointment = (id) => get(`${appointmentRows} WHERE a.id=?`, id);
  const appointments = (user) => {
    if (user.role === "clinician")
      return all(
        `${appointmentRows} WHERE p.user_id=? ORDER BY s.starts`,
        user.id,
      );
    if (!["patient", "caregiver", "scheduler"].includes(user.role)) return [];
    return patientIds(user)
      .flatMap((id) =>
        all(`${appointmentRows} WHERE a.patient_id=? ORDER BY s.starts`, id),
      )
      .sort((a, b) => a.starts.localeCompare(b.starts));
  };
  const canAppointment = (user, a) =>
    a &&
    (user.role === "clinician"
      ? a.clinician_id === user.id
      : ["patient", "caregiver", "scheduler"].includes(user.role) &&
        canPatient(user, a.patient_id));
  const contacts = (user) => {
    if (user.role === "patient")
      return all(
        `SELECT DISTINCT u.id,u.name,u.role FROM users u JOIN providers p ON p.user_id=u.id JOIN slots s ON s.provider_id=p.id JOIN appointments a ON a.slot_id=s.id WHERE a.patient_id=? AND a.status IN ('Booked','Completed')`,
        user.id,
      );
    if (user.role === "clinician")
      return patientIds(user).map((id) =>
        get("SELECT id,name,role FROM users WHERE id=?", id),
      );
    return [];
  };
  const messageAccess = (user, id) => contacts(user).some((c) => c.id === id);
  async function provision(userId, password, email) {
    requireValue(
      get("SELECT id FROM users WHERE id=?", userId),
      404,
      "Account not found.",
    );
    const encoded = await passwordHash(password);
    tx(() => {
      if (email !== undefined) {
        const normalized = emailValue(email);
        requireValue(
          !get(
            "SELECT id FROM users WHERE email=? AND id<>?",
            normalized,
            userId,
          ),
          409,
          "That email address is already assigned.",
        );
        run("UPDATE users SET email=? WHERE id=?", normalized, userId);
      }
      run(
        "INSERT INTO credentials VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET password_hash=excluded.password_hash,changed=excluded.changed",
        userId,
        encoded,
        now(),
      );
      run("DELETE FROM sessions WHERE user_id=?", userId);
      run("DELETE FROM password_resets WHERE user_id=?", userId);
      run("DELETE FROM email_challenges WHERE user_id=?", userId);
      audit("system", "credential.provision", userId);
    });
  }
  function mutate(user, action, data) {
    return tx(() => {
      const requestId = textValue(data.request_id, "Request token", 80);
      requireValue(
        /^[a-f0-9-]{36}$/.test(requestId),
        400,
        "Invalid request token.",
      );
      const fingerprint = hash(
        JSON.stringify([
          action,
          Object.entries(data)
            .filter(([key]) => !["csrf", "request_id"].includes(key))
            .sort(([a], [b]) => a.localeCompare(b)),
        ]),
      );
      const previous = get(
        "SELECT * FROM mutations WHERE actor=? AND request_id=?",
        user.id,
        requestId,
      );
      if (previous) {
        requireValue(
          previous.fingerprint === fingerprint,
          409,
          "This request token has already been used.",
        );
        return previous.subject;
      }
      const id = textValue(data.id ?? "new", "Identifier", 100);
      const patient = data.patient || user.id;
      const version = Number(data.version);
      const assertRole = (...allowed) =>
        requireValue(
          allowed.includes(user.role),
          403,
          "Your role cannot perform this action.",
        );
      const checkVersion = (result) =>
        requireValue(
          result.changes === 1,
          409,
          "This item has changed. Refresh and try again.",
        );
      let subject = id;
      switch (action) {
        case "book": {
          assertRole("patient", "scheduler");
          requireValue(
            canPatient(user, patient, true),
            403,
            "Patient access denied.",
          );
          const slot = get(
            "SELECT s.*,p.clinic FROM slots s JOIN providers p ON p.id=s.provider_id WHERE s.id=?",
            id,
          );
          requireValue(
            slot && slot.clinic === user.clinic && slot.starts > now(),
            400,
            "Choose an available future slot.",
          );
          requireValue(
            !get(
              "SELECT id FROM appointments WHERE slot_id=? AND status='Booked'",
              id,
            ),
            409,
            "That time was just booked. Choose another slot.",
          );
          requireValue(
            !get(
              "SELECT a.id FROM appointments a JOIN slots s ON s.id=a.slot_id WHERE a.patient_id=? AND s.starts=? AND a.status='Booked'",
              patient,
              slot.starts,
            ),
            409,
            "You already have an appointment at this time.",
          );
          requireValue(
            ["In person", "Video"].includes(data.mode),
            400,
            "Choose a visit type.",
          );
          subject = randomUUID();
          run(
            "INSERT INTO appointments(id,patient_id,slot_id,reason,mode,status,created) VALUES(?,?,?,?,?,?,?)",
            subject,
            patient,
            id,
            textValue(data.reason, "Reason", 300),
            data.mode,
            "Booked",
            now(),
          );
          notify(patient, "appointment.booked", subject);
          notify(
            get("SELECT user_id FROM providers WHERE id=?", slot.provider_id)
              .user_id,
            "appointment.booked",
            subject,
          );
          break;
        }
        case "cancel":
        case "complete":
        case "reschedule": {
          const a = appointment(id);
          requireValue(
            canAppointment(user, a),
            403,
            "Appointment access denied.",
          );
          assertRole(
            ...(action === "complete"
              ? ["clinician"]
              : ["patient", "scheduler"]),
          );
          requireValue(
            a.status === "Booked",
            409,
            "This appointment is no longer booked.",
          );
          if (action === "complete")
            requireValue(
              a.starts <= now(),
              409,
              "An appointment cannot be completed before its scheduled time.",
            );
          if (action === "reschedule") {
            requireValue(
              a.starts > now(),
              409,
              "Past appointments cannot be rescheduled.",
            );
            const slot = get("SELECT * FROM slots WHERE id=?", data.slot ?? "");
            requireValue(
              slot && slot.provider_id === a.provider_id && slot.starts > now(),
              400,
              "Choose a new time with this provider.",
            );
            requireValue(
              !get(
                "SELECT id FROM appointments WHERE slot_id=? AND status='Booked' AND id<>?",
                slot.id,
                id,
              ),
              409,
              "That time is no longer available.",
            );
            requireValue(
              !get(
                "SELECT a.id FROM appointments a JOIN slots s ON s.id=a.slot_id WHERE a.patient_id=? AND s.starts=? AND a.status='Booked' AND a.id<>?",
                a.patient_id,
                slot.starts,
                id,
              ),
              409,
              "Patient already has an appointment at this time.",
            );
            const room = get(
              "SELECT * FROM room_assignments WHERE appointment_id=?",
              id,
            );
            if (room) {
              requireValue(
                !get(
                  "SELECT appointment_id FROM room_assignments WHERE room_id=? AND starts=? AND appointment_id<>?",
                  room.room_id,
                  slot.starts,
                  id,
                ),
                409,
                "The assigned room is occupied at the new time.",
              );
              run(
                "UPDATE room_assignments SET starts=? WHERE appointment_id=?",
                slot.starts,
                id,
              );
            }
            checkVersion(
              run(
                "UPDATE appointments SET slot_id=?,version=version+1 WHERE id=? AND version=?",
                slot.id,
                id,
                version,
              ),
            );
            run("DELETE FROM consultation WHERE appointment_id=?", id);
            run("DELETE FROM signals WHERE appointment_id=?", id);
          } else {
            checkVersion(
              run(
                "UPDATE appointments SET status=?,version=version+1 WHERE id=? AND version=?",
                action === "cancel" ? "Cancelled" : "Completed",
                id,
                version,
              ),
            );
            run("UPDATE consultation SET ended=1 WHERE appointment_id=?", id);
            run("DELETE FROM signals WHERE appointment_id=?", id);
            if (action === "cancel")
              run("DELETE FROM room_assignments WHERE appointment_id=?", id);
          }
          const event =
            action === "cancel"
              ? "appointment.cancelled"
              : action === "complete"
                ? "appointment.completed"
                : "appointment.rescheduled";
          notify(a.patient_id, event, `${id}:${a.version + 1}`);
          notify(a.clinician_id, event, `${id}:${a.version + 1}`);
          if (action !== "complete")
            for (const waiting of all(
              "SELECT patient_id FROM waitlist WHERE provider_id=?",
              a.provider_id,
            ))
              notify(
                waiting.patient_id,
                "waitlist.available",
                `${id}:${a.version + 1}`,
              );
          break;
        }
        case "waitlist": {
          assertRole("patient");
          requireValue(
            get(
              "SELECT id FROM providers WHERE id=? AND clinic=?",
              id,
              user.clinic,
            ),
            404,
            "Provider not found.",
          );
          run(
            "INSERT OR IGNORE INTO waitlist VALUES(?,?,?,?)",
            randomUUID(),
            user.id,
            id,
            now(),
          );
          break;
        }
        case "leave-waitlist":
          assertRole("patient");
          run("DELETE FROM waitlist WHERE id=? AND patient_id=?", id, user.id);
          break;
        case "message": {
          requireValue(
            messageAccess(user, id),
            403,
            "This conversation is unavailable.",
          );
          subject = randomUUID();
          run(
            "INSERT INTO messages VALUES(?,?,?,?,?,NULL)",
            subject,
            user.id,
            id,
            textValue(data.body, "Message", 2000),
            now(),
          );
          notify(id, "message.new", subject);
          break;
        }
        case "read":
          requireValue(
            messageAccess(user, id),
            403,
            "Conversation access denied.",
          );
          run(
            "UPDATE messages SET read_at=? WHERE sender=? AND recipient=? AND read_at IS NULL",
            now(),
            id,
            user.id,
          );
          break;
        case "record": {
          assertRole("patient", "clinician", "records");
          requireValue(canRecord(user, patient), 403, "Record access denied.");
          const category =
            user.role === "clinician" ? "Visit note" : "Patient document";
          subject = randomUUID();
          const title = textValue(data.title, "Title", 120),
            content = textValue(data.content, "Record text", 12000),
            created = now();
          run(
            "INSERT INTO records VALUES(?,?,?,?,?,?,?,?)",
            subject,
            patient,
            user.id,
            title,
            content,
            category,
            1,
            created,
          );
          run(
            "INSERT INTO record_versions VALUES(?,?,?,?,?)",
            subject,
            1,
            title,
            content,
            created,
          );
          if (patient !== user.id) notify(patient, "record.new", subject);
          break;
        }
        case "record-edit": {
          const record = get("SELECT * FROM records WHERE id=?", id);
          requireValue(
            record &&
              record.author === user.id &&
              canRecord(user, record.patient_id),
            403,
            "Only the author can revise this record.",
          );
          const title = textValue(data.title, "Title", 120),
            content = textValue(data.content, "Record text", 12000);
          checkVersion(
            run(
              "UPDATE records SET title=?,content=?,version=version+1 WHERE id=? AND version=?",
              title,
              content,
              id,
              version,
            ),
          );
          run(
            "INSERT INTO record_versions VALUES(?,?,?,?,?)",
            id,
            version + 1,
            title,
            content,
            now(),
          );
          if (record.patient_id !== user.id)
            notify(record.patient_id, "record.updated", `${id}:${version + 1}`);
          break;
        }
        case "task": {
          assertRole("clinician");
          requireValue(
            canClinicalPatient(user, patient),
            403,
            "Patient access denied.",
          );
          requireValue(
            /^\d{4}-\d{2}-\d{2}$/.test(data.due ?? "") &&
              !Number.isNaN(Date.parse(data.due)) &&
              new Date(data.due).toISOString().slice(0, 10) === data.due,
            400,
            "Choose a valid due date.",
          );
          subject = randomUUID();
          run(
            "INSERT INTO tasks VALUES(?,?,?,?,?,0,1)",
            subject,
            patient,
            user.id,
            textValue(data.title, "Task", 180),
            data.due,
          );
          notify(patient, "task.new", subject);
          break;
        }
        case "task-toggle": {
          assertRole("patient");
          const task = get(
            "SELECT * FROM tasks WHERE id=? AND patient_id=?",
            id,
            user.id,
          );
          requireValue(task, 403, "Task access denied.");
          checkVersion(
            run(
              "UPDATE tasks SET done=?,version=version+1 WHERE id=? AND version=?",
              task.done ? 0 : 1,
              id,
              version,
            ),
          );
          break;
        }
        case "grant": {
          assertRole("patient");
          requireValue(
            get(
              "SELECT id FROM users WHERE id=? AND role=? AND clinic=?",
              id,
              "caregiver",
              user.clinic,
            ),
            400,
            "Choose a caregiver.",
          );
          const days = Number(data.days);
          requireValue(
            [7, 30, 90].includes(days),
            400,
            "Choose a valid access period.",
          );
          run(
            "INSERT INTO grants VALUES(?,?,?,?,0) ON CONFLICT(patient_id,caregiver_id) DO UPDATE SET expires=excluded.expires,revoked=0",
            randomUUID(),
            user.id,
            id,
            new Date(Date.now() + days * 86400000).toISOString(),
          );
          notify(id, "sharing.granted", requestId);
          break;
        }
        case "revoke":
          assertRole("patient");
          {
            const grant = get(
              "SELECT caregiver_id FROM grants WHERE id=? AND patient_id=?",
              id,
              user.id,
            );
            requireValue(grant, 403, "Sharing access denied.");
            requireValue(
              run(
                "UPDATE grants SET revoked=1 WHERE id=? AND patient_id=?",
                id,
                user.id,
              ).changes === 1,
              403,
              "Sharing access denied.",
            );
            notify(grant.caregiver_id, "sharing.revoked", requestId);
          }
          break;
        case "request":
          subject = randomUUID();
          run(
            "INSERT INTO requests(id,user_id,subject,body,created) VALUES(?,?,?,?,?)",
            subject,
            user.id,
            textValue(data.subject, "Subject", 120),
            textValue(data.body, "Details", 2000),
            now(),
          );
          for (const staff of all(
            "SELECT id FROM users WHERE clinic=? AND role IN ('admin','scheduler')",
            user.clinic,
          ))
            notify(staff.id, "support.new", subject);
          break;
        case "resolve":
          assertRole("admin", "scheduler");
          requireValue(
            run(
              "UPDATE requests SET status='Resolved' WHERE id=? AND user_id IN (SELECT id FROM users WHERE clinic=?)",
              id,
              user.clinic,
            ).changes === 1,
            404,
            "Request not found.",
          );
          notify(
            get("SELECT user_id FROM requests WHERE id=?", id).user_id,
            "support.resolved",
            id,
          );
          break;
        case "notifications-read":
          run(
            "UPDATE notifications SET read_at=? WHERE recipient=? AND read_at IS NULL",
            now(),
            user.id,
          );
          subject = user.id;
          break;
        case "assign-room": {
          assertRole("scheduler");
          const visit = appointment(id);
          requireValue(
            canAppointment(user, visit) &&
              visit.mode === "In person" &&
              visit.status === "Booked" &&
              visit.starts > now(),
            403,
            "Room assignment unavailable.",
          );
          requireValue(
            visit.version === version,
            409,
            "Appointment changed. Refresh and try again.",
          );
          const room = get(
            "SELECT id FROM rooms WHERE id=? AND clinic=?",
            data.room ?? "",
            user.clinic,
          );
          requireValue(room, 400, "Choose a clinic room.");
          requireValue(
            !get(
              "SELECT appointment_id FROM room_assignments WHERE room_id=? AND starts=? AND appointment_id<>?",
              room.id,
              visit.starts,
              id,
            ),
            409,
            "The room is already booked.",
          );
          run(
            "INSERT INTO room_assignments VALUES(?,?,?) ON CONFLICT(appointment_id) DO UPDATE SET room_id=excluded.room_id,starts=excluded.starts",
            id,
            room.id,
            visit.starts,
          );
          break;
        }
        case "release-room": {
          assertRole("scheduler");
          const visit = appointment(id);
          requireValue(
            canAppointment(user, visit) && visit.status === "Booked",
            403,
            "Room assignment unavailable.",
          );
          requireValue(
            visit.version === version,
            409,
            "Appointment changed. Refresh and try again.",
          );
          run("DELETE FROM room_assignments WHERE appointment_id=?", id);
          break;
        }
        case "suspend-account":
        case "reinstate-account": {
          assertRole("admin");
          const target = get(
            "SELECT id FROM users WHERE id=? AND clinic=? AND role<>'admin'",
            id,
            user.clinic,
          );
          requireValue(target, 403, "Account administration unavailable.");
          run("DELETE FROM suspension_appeals WHERE user_id=?", id);
          run("DELETE FROM email_challenges WHERE user_id=?", id);
          if (action === "suspend-account") {
            const days = Number(data.days);
            requireValue(
              [1, 7, 30].includes(days),
              400,
              "Choose a suspension duration.",
            );
            run(
              "INSERT INTO suspensions VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET actor=excluded.actor,reason=excluded.reason,expires=excluded.expires,created=excluded.created",
              id,
              user.id,
              textValue(data.reason, "Reason", 300),
              new Date(Date.now() + days * 86400000).toISOString(),
              now(),
            );
            run("DELETE FROM sessions WHERE user_id=?", id);
            run("DELETE FROM password_resets WHERE user_id=?", id);
          } else run("DELETE FROM suspensions WHERE user_id=?", id);
          break;
        }
        case "profile": {
          if (data.display_name !== undefined) {
            assertRole("clinician");
            const name = textValue(
              data.display_name,
              "Professional name",
              80,
              2,
            ).replace(/\s+/gu, " ");
            requireValue(
              /^[\p{L}\p{M} .\u2019'-]+$/u.test(name) && /\p{L}/u.test(name),
              400,
              "Use letters and standard name punctuation.",
            );
            const initials = name
              .replace(/^Dr\.? /i, "")
              .split(" ")
              .slice(0, 2)
              .map((part) => Array.from(part)[0])
              .join("")
              .toUpperCase();
            run(
              "UPDATE users SET name=? WHERE id=? AND clinic=? AND role='clinician'",
              name,
              user.id,
              user.clinic,
            );
            run(
              "UPDATE providers SET name=?, initials=? WHERE user_id=? AND clinic=?",
              name,
              initials,
              user.id,
              user.clinic,
            );
          }
          const phone = textValue(data.phone ?? "", "Phone", 40, 0);
          const timezone = textValue(data.timezone, "Timezone", 80);
          try {
            new Intl.DateTimeFormat("en", { timeZone: timezone });
          } catch {
            throw new Problem(400, "Choose a valid timezone.");
          }
          run(
            "INSERT INTO profiles VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET phone=excluded.phone,timezone=excluded.timezone",
            user.id,
            phone,
            timezone,
          );
          subject = user.id;
          break;
        }
        case "join":
        case "end": {
          assertRole("patient", "clinician");
          const a = appointment(id);
          requireValue(
            canAppointment(user, a) &&
              a.mode === "Video" &&
              a.status === "Booked",
            403,
            "Consultation unavailable.",
          );
          run(
            "INSERT OR IGNORE INTO consultation(appointment_id) VALUES(?)",
            id,
          );
          const room = get(
            "SELECT * FROM consultation WHERE appointment_id=?",
            id,
          );
          requireValue(!room.ended, 409, "This consultation has ended.");
          if (action === "end") {
            run("UPDATE consultation SET ended=1 WHERE appointment_id=?", id);
            run("DELETE FROM signals WHERE appointment_id=?", id);
          } else if (user.role === "patient")
            run(
              "UPDATE consultation SET patient_ready=1 WHERE appointment_id=?",
              id,
            );
          else
            run(
              "UPDATE consultation SET clinician_ready=1 WHERE appointment_id=?",
              id,
            );
          break;
        }
        default:
          throw new Problem(404, "Action not found.");
      }
      audit(user.id, action, subject);
      run(
        "INSERT INTO mutations VALUES(?,?,?,?,?)",
        user.id,
        requestId,
        fingerprint,
        subject,
        now(),
      );
      return subject;
    });
  }
  return {
    db,
    get,
    all,
    run,
    tx,
    audit,
    seed,
    refreshSlots,
    canPatient,
    canRecord,
    patientIds,
    appointments,
    appointment,
    canAppointment,
    contacts,
    messageAccess,
    mutate,
    provision,
    notify,
    runReminders,
    isSuspended,
  };
}
