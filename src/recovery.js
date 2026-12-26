import { randomUUID } from "node:crypto";
import { CODE_TTL } from "./auth.js";
import { newCode } from "./codes.js";
import { now, passwordHash, requireValue } from "./store.js";

export function createRecovery(store, { deliver, proof, clock = Date.now }) {
  const context = (row) => [
    "reset",
    row.id,
    row.user_id,
    row.session_token,
    row.expires,
  ];
  const invalid =
    "This code is invalid or expired. Request another code and try again.";
  async function request(session, email) {
    const created = clock();
    const account = store.get(
      "SELECT u.id FROM users u JOIN credentials c ON u.id=c.user_id WHERE u.email=?",
      email,
    );
    if (!account || store.isSuspended(account.id)) return;
    const row = {
      user_id: account.id,
      session_token: session.token,
      id: randomUUID(),
      expires: created + CODE_TTL,
    };
    let code = newCode();
    const createdRequest = store.tx(() => {
      const prior = store.get(
        "SELECT * FROM password_resets WHERE user_id=?",
        account.id,
      );
      if (prior && created - prior.created < 60000) return false;
      if (prior) {
        while (proof.matches(context(prior), code, prior.digest)) code = newCode();
      }
      const active = store.run(
        "UPDATE sessions SET expires=? WHERE token=? AND user_id IS NULL AND expires>?",
        created + 20 * 60000,
        session.token,
        created,
      );
      if (!active.changes) return false;
      store.run(
        "DELETE FROM password_resets WHERE user_id=? OR session_token=?",
        account.id,
        session.token,
      );
      store.run(
        "INSERT INTO password_resets(user_id,session_token,id,digest,created,expires) VALUES(?,?,?,?,?,?)",
        account.id,
        session.token,
        row.id,
        proof.seal(context(row), code),
        created,
        row.expires,
      );
      return true;
    });
    if (!createdRequest) return;
    try {
      await deliver({ recipient: email, code, id: row.id, purpose: "reset" });
      store.run("UPDATE password_resets SET sent=1 WHERE id=?", row.id);
    } catch (error) {
      store.run("DELETE FROM password_resets WHERE id=?", row.id);
      throw error;
    }
  }
  async function reset(session, data) {
    const row = store.get(
      "SELECT * FROM password_resets WHERE session_token=? AND sent=1 AND expires>? AND attempts<5",
      session.token,
      clock(),
    );
    requireValue(row, 400, invalid);
    if (!proof.matches(context(row), data.code, row.digest)) {
      store.run(
        "UPDATE password_resets SET attempts=attempts+1 WHERE id=?",
        row.id,
      );
      requireValue(false, 400, invalid);
    }
    const encoded = await passwordHash(data.password);
    store.tx(() => {
      requireValue(
        !store.isSuspended(row.user_id) &&
          store.run(
            "DELETE FROM password_resets WHERE id=? AND expires>? AND attempts<5 AND session_token IN (SELECT token FROM sessions WHERE user_id IS NULL AND expires>?)",
            row.id,
            clock(),
            clock(),
          ).changes === 1,
        400,
        invalid,
      );
      store.run(
        "UPDATE credentials SET password_hash=?, changed=? WHERE user_id=?",
        encoded,
        now(),
        row.user_id,
      );
      store.run("DELETE FROM email_challenges WHERE user_id=?", row.user_id);
      store.run(
        "DELETE FROM sessions WHERE user_id=? OR token=?",
        row.user_id,
        session.token,
      );
      store.audit(row.user_id, "credential.reset", row.user_id);
    });
  }
  return { request, reset };
}
