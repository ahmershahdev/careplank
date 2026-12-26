import { randomBytes, randomUUID } from "node:crypto";
import { newCode, codeProof } from "./codes.js";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Problem, requireValue } from "./store.js";

export const CODE_TTL = 10 * 60_000;
const RESEND_DELAY = 60_000;
const MAX_ATTEMPTS = 5;

export function verificationSecret(
  database,
  configured = process.env.AUTH_CODE_SECRET,
) {
  if (configured) {
    requireValue(
      /^[A-Za-z0-9_-]+$/.test(configured),
      500,
      "AUTH_CODE_SECRET must be base64url.",
    );
    const key = Buffer.from(configured, "base64url");
    requireValue(
      key.length >= 32,
      500,
      "AUTH_CODE_SECRET must contain at least 32 random bytes.",
    );
    return key;
  }
  if (database === ":memory:") return randomBytes(32);
  const path = resolve(database + ".auth.key");
  try {
    writeFileSync(path, randomBytes(32), { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  const key = readFileSync(path);
  requireValue(key.length === 32, 500, "Verification key storage is invalid.");
  return key;
}

export function emailDelivery({
  demo,
  host,
  env = process.env,
  fetcher = fetch,
}) {
  const key = env.RESEND_API_KEY?.trim();
  const from = env.RESEND_FROM_EMAIL?.trim();
  const local = demo && ["127.0.0.1", "localhost", "::1"].includes(host);
  if (key && from)
    return async ({ recipient, code, id, purpose = "sign-in" }) => {
      const invitation = purpose === "invitation";
      const recovery = purpose === "reset";
      const label = recovery
        ? "password reset"
        : invitation
          ? "invitation"
          : "verification";
      const response = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `careplank-verification/${id}`,
        },
        body: JSON.stringify({
          from,
          to: [recipient],
          subject: `Your Careplank ${label} code`,
          text: `Your Careplank ${label} code is ${code}. It expires in 10 minutes and can only be used once. Open the Careplank ${recovery ? "password reset" : invitation ? "sign-up" : "sign-in"} page. If you did not request this code, you can ignore this email.`,
          html: `<div style="font-family:Arial,sans-serif;background:#eef5fd;padding:32px;color:#142d48"><div style="max-width:420px;margin:auto;background:white;padding:32px;border-radius:20px"><h2>Careplank</h2><p>${recovery ? "Reset your password" : invitation ? "Accept your clinic invitation" : "Verify your sign-in"} with the code below.</p><p style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#1758ac">${code}</p><p>This code expires in 10 minutes and can be used once.</p><p>If you did not request this code, ignore this email.</p></div></div>`,
        }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok)
        throw new Problem(
          503,
          "Verification email could not be delivered. Please try again shortly.",
        );
    };
  if (local && !key && !from)
    return async ({ recipient, code, id, purpose = "sign-in" }) => {
      requireValue(
        recipient.endsWith(".invalid"),
        503,
        "Live verification email requires Resend configuration.",
      );
      const directory = resolve(
        env.EMAIL_OUTBOX_PATH || "runtime/email-outbox",
      );
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      writeFileSync(
        resolve(directory, `${id}.json`),
        JSON.stringify({ recipient, code, purpose, expiresInMinutes: 10 }),
        { flag: "wx", mode: 0o600 },
      );
    };
  return async () => {
    throw new Problem(503, "Verification email is temporarily unavailable.");
  };
}

export function createEmailVerification(
  store,
  {
    deliver,
    clock = Date.now,
    secret = randomBytes(32),
    proof = codeProof(secret),
  },
) {
  const context = (row) => [
    "login",
    row.id,
    row.session_token,
    row.user_id,
    row.expires,
  ];
  const challenge = (session) =>
    store.get(
      "SELECT v.*,u.email,c.password_hash, EXISTS(SELECT 1 FROM suspensions WHERE user_id=v.user_id AND expires>?) AS suspended FROM email_challenges v JOIN users u ON u.id=v.user_id JOIN credentials c ON c.user_id=u.id WHERE v.session_token=?",
      new Date(clock()).toISOString(),
      session.token,
    );
  const current = (session, row) =>
    row &&
    row.expires > clock() &&
    row.credential === row.password_hash &&
    store.get(
      "SELECT token FROM sessions WHERE token=? AND user_id IS NULL AND expires>?",
      session.token,
      clock(),
    );
  const get = (session) => {
    const row = challenge(session);
    return current(session, row) ? row : null;
  };
  async function issue(session, account, resend = false) {
    let code = newCode();
    const id = randomUUID();
    const created = clock();
    const result = store.tx(() => {
      requireValue(
        store.get(
          "SELECT token FROM sessions WHERE token=? AND user_id IS NULL AND expires>?",
          session.token,
          created,
        ),
        401,
        "Your sign-in session expired.",
      );
      const old = get(session);
      if (resend)
        requireValue(
          old && old.sent,
          400,
          "Start sign-in again to request a code.",
        );
      if (old && created - old.created < RESEND_DELAY) {
        if (!resend && old.user_id === account.id) return false;
        throw new Problem(
          429,
          "Wait one minute before requesting another code.",
        );
      }
      const accountChallenge = store.get(
        "SELECT * FROM email_challenges WHERE user_id=? ORDER BY created DESC LIMIT 1",
        account.id,
      );
      if (
        accountChallenge &&
        accountChallenge.session_token !== session.token &&
        created - accountChallenge.created < RESEND_DELAY
      )
        throw new Problem(
          429,
          "Wait one minute before requesting another code.",
        );
      if (accountChallenge)
        while (
          proof.matches(
            context(accountChallenge),
            code,
            accountChallenge.digest,
          )
        )
          code = newCode();
      requireValue(
        store.get(
          "SELECT user_id FROM credentials WHERE user_id=? AND password_hash=?",
          account.id,
          account.password_hash,
        ),
        401,
        "Your sign-in session expired.",
      );
      store.run(
        "DELETE FROM email_challenges WHERE session_token=?",
        session.token,
      );
      store.run("DELETE FROM email_challenges WHERE user_id=?", account.id);
      store.run(
        "INSERT INTO email_challenges(session_token,id,user_id,credential,digest,created,expires,attempts,sent) VALUES(?,?,?,?,?,?,?,0,0)",
        session.token,
        id,
        account.id,
        account.password_hash,
        proof.seal(
          ["login", id, session.token, account.id, created + CODE_TTL],
          code,
        ),
        created,
        created + CODE_TTL,
      );
      // The pending anonymous session must remain valid for the entire code window.
      store.run(
        "UPDATE sessions SET expires=? WHERE token=?",
        created + CODE_TTL,
        session.token,
      );
      return true;
    });
    if (!result) return;
    try {
      await deliver({ recipient: account.email, code, id });
      requireValue(
        store.run(
          "UPDATE email_challenges SET sent=1 WHERE session_token=? AND id=?",
          session.token,
          id,
        ).changes === 1,
        409,
        "Your sign-in request changed. Start again.",
      );
    } catch (error) {
      store.run(
        "DELETE FROM email_challenges WHERE session_token=? AND id=?",
        session.token,
        id,
      );
      if (error instanceof Problem) throw error;
      throw new Problem(
        503,
        "Verification email could not be delivered. Please try again shortly.",
      );
    }
  }
  function verify(session, code, complete) {
    const result = store.tx(() => {
      const row = get(session);
      if (!row || !row.sent || row.attempts >= MAX_ATTEMPTS)
        return {
          status: 400,
          message:
            "This code has expired or is unavailable. Start sign-in again.",
        };
      const valid = proof.matches(context(row), code, row.digest);
      if (!valid) {
        store.run(
          "UPDATE email_challenges SET attempts=attempts+1 WHERE session_token=? AND id=?",
          session.token,
          row.id,
        );
        return { status: 400, message: "The verification code is incorrect." };
      }
      store.run(
        "DELETE FROM email_challenges WHERE session_token=? AND id=?",
        session.token,
        row.id,
      );
      complete(row.user_id);
      return null;
    });
    if (result) throw new Problem(result.status, result.message);
  }
  return { get, issue, verify, resendDelay: RESEND_DELAY };
}

export function captchaSettings(env = process.env, localDemo = false) {
  const mode = env.RECAPTCHA_MODE || (localDemo ? "local" : "adaptive");
  // Older local .env files used "off". Always require a challenge instead.
  if (localDemo && ["local", "off"].includes(mode)) {
    const challenges = new Map();
    return {
      mode: "local",
      issue(session, action) {
        const now = Date.now();
        for (const [id, item] of challenges)
          if (item.expires <= now) challenges.delete(id);
        requireValue(
          challenges.size < 5000,
          503,
          "Verification is busy. Try again shortly.",
        );
        const id = randomUUID();
        challenges.set(id, { session, action, expires: now + 120000 });
        return { version: "local", site: id };
      },
      consume(token, session, action) {
        const item = challenges.get(token);
        requireValue(
          item &&
            item.session === session &&
            item.action === action &&
            item.expires > Date.now(),
          403,
          "Complete the local verification again. Checks expire after two minutes.",
        );
        challenges.delete(token);
        return true;
      },
    };
  }
  requireValue(
    ["v2", "v3", "adaptive"].includes(mode),
    500,
    "Invalid reCAPTCHA mode.",
  );
  const v2 = {
    site: env.RECAPTCHA_V2_SITE_KEY?.trim(),
    secret: env.RECAPTCHA_V2_SECRET_KEY?.trim(),
  };
  const v3 = {
    site: env.RECAPTCHA_V3_SITE_KEY?.trim(),
    secret: env.RECAPTCHA_V3_SECRET_KEY?.trim(),
  };
  const threshold = Number(env.RECAPTCHA_V3_THRESHOLD || 0.5);
  const available = (version) => Boolean(version.site && version.secret);
  const enabled =
    (mode === "v2" && available(v2)) ||
    (mode === "v3" && available(v3)) ||
    (mode === "adaptive" && available(v2) && available(v3));
  requireValue(
    enabled && Number.isFinite(threshold) && threshold >= 0 && threshold <= 1,
    500,
    "Incomplete reCAPTCHA configuration.",
  );
  return { mode, v2, v3, threshold };
}

export function captchaView(
  settings,
  fallback = false,
  session,
  action = "login",
) {
  if (settings.mode === "local") return settings.issue(session, action);
  const version =
    settings.mode === "v2" || (settings.mode === "adaptive" && fallback)
      ? "v2"
      : "v3";
  return { version, site: settings[version].site };
}

export async function verifyCaptcha(
  settings,
  data,
  hostname,
  fetcher = fetch,
  action = "login",
  session,
) {
  if (settings.mode === "local")
    return settings.consume(data.captcha_token, session, action);
  const version = data.captcha_version;
  requireValue(
    version === "v2" || version === "v3",
    403,
    "Complete the verification challenge.",
  );
  requireValue(
    settings.mode === version || settings.mode === "adaptive",
    403,
    "Invalid verification challenge.",
  );
  requireValue(
    typeof data.captcha_token === "string" &&
      data.captcha_token.length > 0 &&
      data.captcha_token.length <= 8192,
    403,
    "Complete the verification challenge.",
  );
  let response;
  try {
    response = await fetcher(
      "https://www.google.com/recaptcha/api/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          secret: settings[version].secret,
          response: data.captcha_token,
        }),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!response.ok) throw new Error("Verification unavailable");
    response = await response.json();
  } catch {
    throw new Problem(
      503,
      "Human verification is temporarily unavailable. Try again shortly.",
    );
  }
  const age = Date.now() - Date.parse(response.challenge_ts);
  const valid =
    response.success === true &&
    response.hostname === hostname &&
    !response["error-codes"]?.length &&
    Number.isFinite(age) &&
    age >= -30_000 &&
    age <= 120_000;
  const score =
    version === "v2" ||
    (response.action === action &&
      typeof response.score === "number" &&
      response.score >= settings.threshold &&
      response.score <= 1);
  if (!valid || !score) {
    if (settings.mode === "adaptive" && version === "v3") return false;
    throw new Problem(403, "Human verification failed. Please try again.");
  }
  return true;
}
