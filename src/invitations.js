import {
  createHmac,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import {
  passwordHash,
  textValue,
  requireValue,
  Problem,
  now,
} from "./store.js";
import { CODE_TTL } from "./auth.js";

export function createInvitations(
  store,
  { deliver, secret, demo, clock = Date.now },
) {
  const digest = (id, code) =>
    createHmac("sha256", secret).update(`invite:${id}:${code}`).digest();
  const emailValue = (value) => {
    const email = textValue(value, "Email address", 254).toLowerCase();
    requireValue(
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
      400,
      "Provide a valid email address.",
    );
    return email;
  };
  async function issue(admin, data) {
    requireValue(
      admin.role === "admin" && !store.isSuspended(admin.id),
      403,
      "Only a clinic administrator can invite accounts.",
    );
    const email = emailValue(data.email),
      name = textValue(data.name, "Name", 120),
      role = data.role;
    requireValue(
      ["patient", "caregiver"].includes(role),
      400,
      "Choose a patient or caregiver role.",
    );
    requireValue(
      !demo || email.endsWith(".invalid"),
      400,
      "Use a synthetic .invalid email address in demo mode.",
    );
    const id = randomUUID(),
      created = clock();
    let code = randomInt(1_000_000).toString().padStart(6, "0");
    store.tx(() => {
      requireValue(
        !store.get("SELECT id FROM users WHERE email=?", email),
        409,
        "An account already exists for this email.",
      );
      const prior = store.get("SELECT * FROM invitations WHERE email=?", email);
      if (prior) {
        requireValue(
          prior.clinic === admin.clinic || prior.expires <= created,
          403,
          "Invitation unavailable.",
        );
        requireValue(
          created - prior.created >= 60000,
          429,
          "Wait one minute before issuing another invitation.",
        );
        while (
          timingSafeEqual(
            Buffer.from(prior.digest, "hex"),
            digest(prior.id, code),
          )
        )
          code = randomInt(1_000_000).toString().padStart(6, "0");
      }
      store.run("DELETE FROM invitations WHERE email=?", email);
      store.run(
        "INSERT INTO invitations(email,id,inviter,clinic,name,role,digest,created,expires,attempts,sent) VALUES(?,?,?,?,?,?,?,?,?,0,0)",
        email,
        id,
        admin.id,
        admin.clinic,
        name,
        role,
        digest(id, code).toString("hex"),
        created,
        created + CODE_TTL,
      );
      store.audit(admin.id, "invitation.issue", id);
    });
    try {
      await deliver({ recipient: email, code, id, purpose: "invitation" });
      requireValue(
        store.run(
          "UPDATE invitations SET sent=1 WHERE email=? AND id=?",
          email,
          id,
        ).changes === 1,
        409,
        "Invitation changed. Try again.",
      );
    } catch (error) {
      store.run("DELETE FROM invitations WHERE email=? AND id=?", email, id);
      if (error instanceof Problem) throw error;
      throw new Problem(503, "Invitation email could not be delivered.");
    }
  }
  async function accept(data, complete) {
    const email = emailValue(data.email),
      encoded = await passwordHash(data.password);
    const result = store.tx(() => {
      const invite = store.get(
        "SELECT * FROM invitations WHERE email=?",
        email,
      );
      if (
        !invite ||
        !invite.sent ||
        invite.expires <= clock() ||
        invite.attempts >= 5
      )
        return "This invitation is invalid or expired.";
      if (
        typeof data.code !== "string" ||
        !/^\d{6}$/.test(data.code) ||
        !timingSafeEqual(
          Buffer.from(invite.digest, "hex"),
          digest(invite.id, data.code),
        )
      ) {
        store.run(
          "UPDATE invitations SET attempts=attempts+1 WHERE id=?",
          invite.id,
        );
        return "The invitation code is incorrect.";
      }
      requireValue(
        !store.get("SELECT id FROM users WHERE email=?", email),
        409,
        "An account already exists.",
      );
      const id = randomUUID();
      store.run(
        "INSERT INTO users VALUES(?,?,?,?,?)",
        id,
        invite.name,
        invite.role,
        email,
        invite.clinic,
      );
      store.run("INSERT INTO credentials VALUES(?,?,?)", id, encoded, now());
      store.run("DELETE FROM invitations WHERE id=?", invite.id);
      store.audit(id, "invitation.accept", invite.id);
      complete(id);
      return null;
    });
    if (result) throw new Problem(400, result);
  }
  return { issue, accept };
}
