import {
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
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
          subject: invitation
            ? "Your Careplank invitation code"
            : "Your Careplank verification code",
          text: `Your Careplank ${invitation ? "invitation" : "verification"} code is ${code}. It expires in 10 minutes and can only be used once. Open the Careplank ${invitation ? "invitation" : "sign-in"} page. If you did not request this code, you can ignore this email.`,
          html: `<div style="font-family:Arial,sans-serif;background:#eef5fd;padding:32px;color:#142d48"><div style="max-width:420px;margin:auto;background:white;padding:32px;border-radius:20px"><h2>Careplank</h2><p>${invitation ? "Accept your clinic invitation" : "Verify your sign-in"} with the code below.</p><p style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#1758ac">${code}</p><p>This code expires in 10 minutes and can be used once.</p><p>If you did not request this code, ignore this email.</p></div></div>`,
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
  { deliver, clock = Date.now, secret = randomBytes(32) },
) {
  const digest = (id, code) =>
    createHmac("sha256", secret).update(`${id}:${code}`).digest();
  const challenge = (session) =>
    store.get(
      "SELECT v.*,u.email,c.password_hash FROM email_challenges v JOIN users u ON u.id=v.user_id JOIN credentials c ON c.user_id=u.id WHERE v.session_token=?",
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
    let code = randomInt(1_000_000).toString().padStart(6, "0");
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
          timingSafeEqual(
            Buffer.from(accountChallenge.digest, "hex"),
            digest(accountChallenge.id, code),
          )
        )
          code = randomInt(1_000_000).toString().padStart(6, "0");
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
        digest(id, code).toString("hex"),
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
      const valid =
        typeof code === "string" &&
        /^\d{6}$/.test(code) &&
        timingSafeEqual(Buffer.from(row.digest, "hex"), digest(row.id, code));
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

export function captchaSettings(env = process.env) {
  const mode = env.RECAPTCHA_MODE || "off";
  requireValue(
    ["off", "v2", "v3", "adaptive"].includes(mode),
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
    mode === "off" ||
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

export function captchaView(settings, fallback = false) {
  if (settings.mode === "off") return null;
  const version =
    settings.mode === "v2" || (settings.mode === "adaptive" && fallback)
      ? "v2"
      : "v3";
  return { version, site: settings[version].site };
}

export async function verifyCaptcha(settings, data, hostname, fetcher = fetch) {
  if (settings.mode === "off") return true;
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
    (response.action === "login" &&
      typeof response.score === "number" &&
      response.score >= settings.threshold &&
      response.score <= 1);
  if (!valid || !score) {
    if (settings.mode === "adaptive" && version === "v3") return false;
    throw new Problem(403, "Human verification failed. Please try again.");
  }
  return true;
}
