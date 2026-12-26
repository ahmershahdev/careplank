import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { gzipSync, brotliCompressSync, constants } from "node:zlib";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import {
  openStore,
  databaseLocation,
  hash,
  Problem,
  requireValue,
  verifyPassword,
  emailValue,
} from "./store.js";
import * as views from "./views.js";
import { createAttachmentService, MAX_FILE_SIZE } from "./attachments.js";
import { createInvitations } from "./invitations.js";
import {
  emailDelivery,
  createEmailVerification,
  captchaSettings,
  captchaView,
  verifyCaptcha,
  verificationSecret,
} from "./auth.js";

import { codeProof, signingKey } from "./codes.js";
import { createRecovery } from "./recovery.js";
const recoveryPages = new Set([
  "forgot-password",
  "reset-password",
  "resend-invitation",
]);
const root = fileURLToPath(new URL("../", import.meta.url));
const token = () => randomBytes(32).toString("base64url");
const validToken = (value) =>
  typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
const equal = (a, b) =>
  validToken(a) &&
  validToken(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
const notices = {
  book: "Appointment booked.",
  cancel: "Appointment cancelled.",
  complete: "Appointment completed.",
  reschedule: "Appointment rescheduled.",
  waitlist: "You are on the waitlist.",
  "leave-waitlist": "Waitlist entry removed.",
  message: "Message sent.",
  read: "Messages marked as read.",
  record: "Record saved.",
  "record-edit": "Record revision saved.",
  task: "Care task added.",
  "task-toggle": "Care task updated.",
  grant: "Caregiver access granted.",
  revoke: "Caregiver access revoked.",
  request: "Request submitted.",
  resolve: "Request resolved.",
  profile: "Profile saved.",
  join: "Readiness confirmed.",
  end: "Consultation ended.",
  "notifications-read": "Notifications marked as read.",
  "assign-room": "Room assigned.",
  "release-room": "Room released.",
  "suspend-account": "Account suspended.",
  "reinstate-account": "Account reinstated.",
  invite: "Invitation code sent.",
};
const actionPages = {
  book: "appointments",
  cancel: "appointments",
  complete: "appointments",
  reschedule: "appointments",
  waitlist: "appointments",
  "leave-waitlist": "appointments",
  message: "messages",
  read: "messages",
  record: "records",
  "record-edit": "records",
  task: "tasks",
  "task-toggle": "tasks",
  grant: "sharing",
  revoke: "sharing",
  request: "support",
  resolve: "operations",
  profile: "profile",
  join: "consultation",
  end: "consultation",
  "notifications-read": "notifications",
  "assign-room": "operations",
  "release-room": "operations",
  "suspend-account": "operations",
  "reinstate-account": "operations",
};
const pageViews = {
  overview: views.overview,
  appointments: views.appointments,
  providers: views.providers,
  messages: views.messages,
  records: views.records,
  tasks: views.tasks,
  sharing: views.sharing,
  operations: views.operations,
  audit: views.audit,
  support: views.support,
  profile: views.profile,
  notifications: views.notifications,
};
// Older Android WebViews discard entire @layer blocks. Preserve the declared
// order and unlayered font faces using the stylesheet's top-level boundaries.
function webViewStyles(source) {
  const [order, ...blocks] = source.split(/(?=^@)/m);
  const layers = new Map(order.slice(7).trim().replace(";", "").split(",").map(name => [name, ""]));
  const fonts = [];
  for (const block of blocks) {
    if (block.startsWith("@font-face")) {
      fonts.push(block);
      continue;
    }
    const start = block.indexOf("{");
    const name = block.slice(7, start).trim();
    layers.set(name, (layers.get(name) ?? "") + block.slice(start + 1, block.lastIndexOf("}")));
  }
  return [...fonts, ...layers.values()].join("\n");
}

const asset = (name, type, override) => {
  const data =
    override === undefined
      ? readFileSync(resolve(root, "public", name))
      : Buffer.from(override);
  const digest = hash(data);
  return {
    data,
    type,
    digest,
    etag: `W/"${digest}"`,
    ...(/^(image\/(webp|png)|font\/woff2)/.test(type)
      ? {}
      : {
          gzip: gzipSync(data),
          br: brotliCompressSync(data, {
            params: { [constants.BROTLI_PARAM_QUALITY]: 5 },
          }),
        }),
  };
};
const meter = asset(
  "zxcvbn.js",
  "text/javascript; charset=utf-8",
  readFileSync(resolve(root, "node_modules/zxcvbn/dist/zxcvbn.js")),
);
const xmlEscape = (value) => views.escape(value);

export function createApp(options = {}) {
  const port = Number(options.port ?? process.env.PORT ?? 3000);
  const host = options.host ?? process.env.HOST ?? "127.0.0.1";
  const publicUrl = new URL(
    options.publicUrl ??
      process.env.PUBLIC_URL ??
      "https://careplank.ahmershah.dev",
  ).origin;
  const origin = new URL(
    options.origin ?? process.env.APP_ORIGIN ?? `http://${host}:${port}`,
  ).origin;
  const secure = origin.startsWith("https:");
  const localContainer =
    process.env.LOCAL_CONTAINER_DEMO === "true" &&
    ["127.0.0.1", "localhost"].includes(new URL(origin).hostname);
  const demo =
    options.demo ??
    (process.env.DEMO_MODE === "true" ||
      (process.env.DEMO_MODE !== "false" &&
        ["127.0.0.1", "localhost", "::1"].includes(host)));
  if (
    demo &&
    !secure &&
    !localContainer &&
    !["127.0.0.1", "localhost", "::1"].includes(host)
  )
    throw new Error("Remote demo access requires HTTPS APP_ORIGIN.");
  const loopback = ["127.0.0.1", "localhost", "[::1]"];
  const localDemo =
    demo &&
    loopback.includes(new URL(origin).hostname) &&
    (loopback.includes(host) || localContainer);
  const captcha = options.captcha ?? captchaSettings(process.env, localDemo);
  requireValue(
    localDemo || ["v2", "v3", "adaptive"].includes(captcha.mode),
    500,
    "Google reCAPTCHA is required outside the local demo.",
  );
  const databasePath = options.database ?? databaseLocation();
  const store = openStore(databasePath);
  if (demo) store.seed();
  else store.refreshSlots();
  const attachments = createAttachmentService(store, options.attachmentScanner);
  store.runReminders();

  const delivery =
    options.emailDelivery ??
    emailDelivery({ demo, host: localContainer ? "127.0.0.1" : host });
  const secret = verificationSecret(databasePath);
  const proof = codeProof(secret, signingKey(databasePath));
  const recovery = createRecovery(store, {
    deliver: delivery,
    proof,
    clock: options.clock ?? Date.now,
  });
  const verification = createEmailVerification(store, {
    deliver: delivery,
    proof,
    clock: options.clock ?? Date.now,
    secret,
  });
  const invitations = createInvitations(store, {
    deliver: delivery,
    proof,
    secret,
    demo,
    clock: options.clock ?? Date.now,
  });
  const css = asset("styles.css", "text/css; charset=utf-8");
  const legacy = asset("styles.css", css.type, webViewStyles(css.data.toString()));
  const legacyUrl = `/assets/styles.${legacy.digest.slice(0, 16)}.css`;
  const js = asset(
    "app.js",
    "text/javascript; charset=utf-8",
    options.browserScript,
  );
  const assets = {
    meter: `/assets/password.${meter.digest.slice(0, 16)}.js`,
    css: `/assets/styles.${css.digest.slice(0, 16)}.css`,
    js: `/assets/app.${js.digest.slice(0, 16)}.js`,
  };
  const staticFiles = new Map([
    [assets.css, css],
    [legacyUrl, legacy],
    [assets.meter, meter],
    ...[
      "reception",
      "assistant",
      "clerk",
      "pharmacist",
      "hospital",
      "hospital-small",
      "doctor",
      "nurse",
      "calendar",
      "records",
      "heart",
      "messages",
    ].map((name) => [
      `/images/${name}.webp`,
      asset(`images/${name}.webp`, "image/webp"),
    ]),
    [assets.js, js],
    [
      "/fonts/manrope-latin.woff2",
      asset("fonts/manrope-latin.woff2", "font/woff2"),
    ],
    [
      "/fonts/instrument-serif-latin.woff2",
      asset("fonts/instrument-serif-latin.woff2", "font/woff2"),
    ],
    [
      "/images/care-conversation.webp",
      asset("images/care-conversation.webp", "image/webp"),
    ],
    [
      "/images/care-conversation-small.webp",
      asset("images/care-conversation-small.webp", "image/webp"),
    ],
    [
      "/images/care-sculpture.webp",
      asset("images/care-sculpture.webp", "image/webp"),
    ],
    ["/favicon.svg", asset("favicon.svg", "image/svg+xml")],
    ["/icon-192.png", asset("icon-192.png", "image/png")],
    ["/icon-512.png", asset("icon-512.png", "image/png")],
    ["/social-card.png", asset("social-card.png", "image/png")],
    [
      "/manifest.webmanifest",
      asset("manifest.webmanifest", "application/manifest+json; charset=utf-8"),
    ],
    ["/sw.js", asset("sw.js", "text/javascript; charset=utf-8")],
  ]);
  const cookieName = secure ? "__Host-careplank" : "careplank";
  const limiters = new Map();
  const limiterCapacity = options.limiterCapacity ?? 20000;
  let slotDay = new Date().toISOString().slice(0, 10);
  function maintenance(current = Date.now()) {
    for (const [key, value] of limiters)
      if (value.reset <= current) limiters.delete(key);
    store.run("DELETE FROM sessions WHERE expires<=?", current);
    store.run("DELETE FROM email_challenges WHERE expires<=?", current);
    store.run("DELETE FROM suspension_appeals WHERE NOT EXISTS (SELECT 1 FROM suspensions s WHERE s.user_id=suspension_appeals.user_id AND s.expires>?)", new Date(current).toISOString());
    store.run("DELETE FROM auth_limits WHERE expires<=?", current);
    store.run("DELETE FROM password_resets WHERE expires<=?", current);
    store.run("DELETE FROM invitations WHERE expires<=?", current);
    store.runReminders();
    store.run(
      "DELETE FROM attachments WHERE (status IN ('Pending','Rejected') OR status='Scanning' AND scan_started<?) AND created<?",
      current - 60000,
      new Date(current - 7 * 86400000).toISOString(),
    );
    store.run(
      "DELETE FROM mutations WHERE created<?",
      new Date(current - 7 * 86400000).toISOString(),
    );
    store.run(
      "DELETE FROM signals WHERE updated<?",
      new Date(current - 30 * 60_000).toISOString(),
    );
    const today = new Date(current).toISOString().slice(0, 10);
    if (today !== slotDay) {
      store.refreshSlots();
      slotDay = today;
    }
  }
  const interval = setInterval(() => {
    try {
      maintenance();
    } catch (error) {
      console.error("Local maintenance failed:", error.message);
    }
  }, 60_000);
  interval.unref();
  function throttle(key, max, windowMs) {
    const current = Date.now();
    let entry = limiters.get(key);
    if (!entry || entry.reset <= current) {
      if (limiters.size >= limiterCapacity)
        throw new Problem(503, "Server is busy. Try again in a moment.");
      entry = { count: 0, reset: current + windowMs };
      limiters.set(key, entry);
    }
    entry.count++;
    if (entry.count > max)
      throw new Problem(429, "Too many requests. Please wait a moment.");
  }
  function authLimit(key, max, windowMs) {
    const time = Date.now();
    const counter = store.get(
      "INSERT INTO auth_limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN expires<=? THEN 1 ELSE hits+1 END,expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING hits,expires",
      hash(key),
      time + windowMs,
      time,
      time,
    );
    if (counter.hits > max) {
      const error = new Problem(
        429,
        "Too many attempts. Please try again later.",
      );
      error.retryAfter = Math.max(
        1,
        Math.ceil((counter.expires - time) / 1000),
      );
      throw error;
    }
  }
  function setCookie(res, value, age) {
    res.setHeader(
      "Set-Cookie",
      `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? "; Secure" : ""}`,
    );
  }
  function getSession(req) {
    const cookies = (req.headers.cookie ?? "").split(";").map((c) => c.trim());
    const values = cookies.filter((c) => c.startsWith(cookieName + "="));
    if (values.length !== 1) return null;
    const raw = values[0].slice(cookieName.length + 1);
    if (!validToken(raw)) return null;
    const session = store.get(
      "SELECT * FROM sessions WHERE token=? AND expires>?",
      hash(raw),
      Date.now(),
    );
    return session ? { ...session, raw } : null;
  }
  function createSession(res, userId = null) {
    if (userId)
      requireValue(
        !store.isSuspended(userId),
        403,
        "This account is temporarily suspended. Contact support for assistance.",
      );
    const raw = token(),
      csrf = token(),
      age = userId ? 8 * 60 * 60 : 20 * 60;
    store.run(
      "INSERT INTO sessions VALUES(?,?,?,?)",
      hash(raw),
      userId,
      csrf,
      Date.now() + age * 1000,
    );
    setCookie(res, raw, age);
    return { token: hash(raw), user_id: userId, csrf };
  }
  function roomAccess(user, id) {
    const a = store.appointment(id);
    requireValue(
      ["patient", "clinician"].includes(user.role) &&
        store.canAppointment(user, a) &&
        a.mode === "Video" &&
        a.status === "Booked",
      403,
      "Consultation unavailable.",
    );
    return store.get("SELECT * FROM consultation WHERE appointment_id=?", id);
  }
  function headers(res, nonce, captchaActive = false) {
    const captchaSources = captchaActive
      ? " https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/"
      : "";
    const frames = captchaActive
      ? " frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/;"
      : "";
    res.setHeader(
      "Content-Security-Policy",
      `default-src 'none'; script-src 'nonce-${nonce}' 'strict-dynamic'${captchaSources}; style-src 'self'; img-src 'self'${captchaSources}; font-src 'self'; connect-src 'self'${captchaSources};${frames} media-src 'self' blob:; worker-src 'self'; manifest-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`,
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader(
      "Permissions-Policy",
      "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()",
    );
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    if (secure) res.setHeader("Strict-Transport-Security", "max-age=31536000");
  }
  function send(req, res, status, content, type = "text/html; charset=utf-8") {
    const buffer = Buffer.isBuffer(content) ? content : Buffer.from(content);
    res.statusCode = status;
    res.setHeader("Content-Type", type);
    res.setHeader("Content-Length", buffer.length);
    res.end(req.method === "HEAD" ? undefined : buffer);
  }
  function staticSend(req, res, file, path) {
    res.removeHeader("X-Robots-Tag");
    res.setHeader(
      "Cache-Control",
      path.startsWith("/assets/")
        ? "public, max-age=31536000, immutable"
        : path === "/sw.js"
          ? "no-cache, must-revalidate"
          : "public, no-cache, must-revalidate",
    );
    res.setHeader("ETag", file.etag);
    res.setHeader("Vary", "Accept-Encoding");
    res.setHeader("Content-Type", file.type);
    if (req.headers["if-none-match"] === file.etag) {
      res.statusCode = 304;
      res.end();
      return;
    }
    const accepts = (req.headers["accept-encoding"] ?? "").split(",").map((v) =>
      v
        .trim()
        .split(";")
        .map((x) => x.trim()),
    );
    const quality = (encoding) => {
      const preference =
        accepts.find(([name]) => name === encoding) ??
        accepts.find(([name]) => name === "*");
      if (!preference) return 0;
      const q = preference[1];
      return q ? Number(q.replace(/^q\s*=\s*/, "")) : 1;
    };
    const br = quality("br"),
      gzip = quality("gzip");
    const encoding = !file.br
      ? null
      : br > 0 && br >= gzip
        ? "br"
        : gzip > 0
          ? "gzip"
          : null;
    if (encoding) res.setHeader("Content-Encoding", encoding);
    send(req, res, 200, encoding ? file[encoding] : file.data, file.type);
  }
  function render(
    req,
    res,
    nonce,
    status,
    title,
    body,
    {
      path = "/",
      privatePage = true,
      description,
      structured,
      captchaWidget,
    } = {},
  ) {
    if (captchaWidget && captchaWidget.version !== "local")
      headers(res, nonce, true);
    if (!privatePage) res.removeHeader("X-Robots-Tag");
    // Each HTML response owns a fresh nonce. Never cache the private or public HTML representation.
    send(
      req,
      res,
      status,
      views.layout({
        title,
        description,
        nonce,
        body,
        publicUrl,
        path,
        privatePage,
        assets: /Android.*Chrome\/\d{1,2}\./.test(req.headers["user-agent"])
          ? { ...assets, css: legacyUrl }
          : assets,
        structured,
        captchaWidget,
      }),
    );
  }
  function redirect(res, path) {
    res.statusCode = 303;
    res.setHeader("Location", path);
    res.end();
  }
  async function parseForm(req) {
    requireValue(
      req.headers["content-type"]?.split(";")[0] ===
        "application/x-www-form-urlencoded",
      415,
      "Unsupported form format.",
    );
    const max = 64 * 1024;
    requireValue(
      !req.headers["content-length"] ||
        Number(req.headers["content-length"]) <= max,
      413,
      "Form is too large.",
    );
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > max) throw new Problem(413, "Form is too large.");
      chunks.push(chunk);
    }
    const params = new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
    const data = Object.create(null);
    let count = 0;
    for (const [key, value] of params) {
      requireValue(
        /^[a-z][a-z0-9_-]{0,30}$/.test(key) &&
          !Object.hasOwn(data, key) &&
          ++count <= 24,
        400,
        "Invalid form fields.",
      );
      data[key] = value;
    }
    return data;
  }
  const server = createServer(async (req, res) => {
    const nonce = token();
    headers(res, nonce);
    let session,
      user,
      path = "/";
    try {
      requireValue(
        ["GET", "HEAD", "POST"].includes(req.method),
        405,
        "Method not allowed.",
      );
      requireValue(
        req.url?.startsWith("/") &&
          !req.url.startsWith("//") &&
          req.url.length <= 2048,
        400,
        "Invalid request target.",
      );
      const url = new URL(req.url, origin);
      path = url.pathname;
      const ip = req.socket.remoteAddress ?? "unknown";
      if (req.method !== "POST" && staticFiles.has(path)) {
        throttle(`assets:${ip}`, 1200, 60_000);
        staticSend(req, res, staticFiles.get(path), path);
        return;
      }
      throttle(`ip:${ip}`, 240, 60_000);
      if (req.method !== "POST" && path === "/health") {
        send(
          req,
          res,
          200,
          JSON.stringify({ status: "ok" }),
          "application/json; charset=utf-8",
        );
        return;
      }
      if (
        req.method !== "POST" &&
        ["/robots.txt", "/sitemap.xml", "/llms.txt", "/llms-full.txt"].includes(
          path,
        )
      ) {
        res.removeHeader("X-Robots-Tag");
        let content,
          type = "text/plain; charset=utf-8";
        if (path === "/robots.txt")
          content = `User-agent: *\nAllow: /\nDisallow: /app/\nDisallow: /action/\nDisallow: /login\nDisallow: /verify-email\nDisallow: /accept-invite\nDisallow: /health\nSitemap: ${publicUrl}/sitemap.xml\n`;
        else if (path === "/sitemap.xml") {
          type = "application/xml; charset=utf-8";
          content = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${xmlEscape(publicUrl)}/</loc></url><url><loc>${xmlEscape(publicUrl)}/privacy</loc></url></urlset>`;
        } else
          content = readFileSync(
            resolve(root, path.slice(1)),
            "utf8",
          ).replaceAll("https://careplank.ahmershah.dev", publicUrl);
        const etag = `"${hash(content)}"`;
        res.setHeader("ETag", etag);
        res.setHeader("Cache-Control", "public, max-age=300, must-revalidate");
        if (req.headers["if-none-match"] === etag) {
          res.statusCode = 304;
          res.end();
          return;
        }
        send(req, res, 200, content, type);
        return;
      }
      if (req.method !== "POST" && path === "/") {
        render(
          req,
          res,
          nonce,
          200,
          "Connected care, made simpler",
          views.landing(),
          {
            privatePage: false,
            path,
            structured: {
              "@context": "https://schema.org",
              "@type": "WebApplication",
              name: "Careplank",
              url: publicUrl,
              applicationCategory: "HealthApplication",
              operatingSystem: "Web",
              creator: {
                "@type": "Person",
                name: "Ahmer Shah",
                url: "https://ahmershah.dev/",
                email: "support@ahmershah.dev",
              },
              description:
                "A synthetic-data demonstration of appointment scheduling and care coordination.",
            },
          },
        );
        return;
      }
      if (req.method !== "POST" && path === "/privacy") {
        render(req, res, nonce, 200, "Privacy & data", views.privacy(), {
          privatePage: false,
          path,
          description:
            "Learn about Careplank’s synthetic demonstration, privacy controls and data handling.",
          structured: {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              {
                "@type": "ListItem",
                position: 1,
                name: "Home",
                item: publicUrl + "/",
              },
              {
                "@type": "ListItem",
                position: 2,
                name: "Privacy",
                item: publicUrl + "/privacy",
              },
            ],
          },
        });
        return;
      }
      session = getSession(req);
      user = session?.user_id
        ? store.get("SELECT * FROM users WHERE id=?", session.user_id)
        : null;
      if (req.method === "POST") {
        requireValue(path.startsWith("/action/"), 404, "Action not found.");
        const action = path.slice(8);
        requireValue(
          req.headers["sec-fetch-site"] !== "cross-site",
          403,
          "Cross-site request rejected.",
        );
        if (req.headers.origin)
          requireValue(
            req.headers.origin === origin,
            403,
            "Request origin rejected.",
          );
        requireValue(
          session,
          403,
          "Your session expired. Open the workspace again.",
        );
        if (action === "attachment-upload" || action === "attachment-retry") {
          requireValue(user, 401, "Open a workspace to continue.");
          requireValue(
            equal(req.headers["x-csrf-token"], session.csrf),
            403,
            "Request verification failed.",
          );
          throttle(`attachment:${user.id}`, 12, 60_000);
          let result;
          if (action === "attachment-upload") {
            const kind = req.headers["x-attachment-kind"],
              id = req.headers["x-attachment-target"];
            requireValue(
              attachments.target(user, kind, id, true),
              403,
              "Attachment target access denied.",
            );
            const contentLength = Number(req.headers["content-length"] ?? 0);
            requireValue(
              contentLength <= MAX_FILE_SIZE,
              413,
              "File exceeds the 2 MB limit.",
            );
            const chunks = [];
            let size = 0;
            for await (const chunk of req) {
              size += chunk.length;
              requireValue(
                size <= MAX_FILE_SIZE,
                413,
                "File exceeds the 2 MB limit.",
              );
              chunks.push(chunk);
            }
            requireValue(
              store.get(
                "SELECT token FROM sessions WHERE token=? AND expires>?",
                session.token,
                Date.now(),
              ),
              401,
              "Your session expired.",
            );
            let name;
            try {
              name = decodeURIComponent(req.headers["x-attachment-name"] ?? "");
            } catch {
              throw new Problem(400, "Invalid file name.");
            }
            result = await attachments.upload(user, {
              kind,
              id,
              name,
              type: req.headers["content-type"]?.split(";")[0],
              content: Buffer.concat(chunks),
              requestId: req.headers["x-request-id"],
            });
          } else
            result = await attachments.scan(
              user,
              req.headers["x-attachment-id"],
            );
          send(
            req,
            res,
            200,
            JSON.stringify(result),
            "application/json; charset=utf-8",
          );
          return;
        }
        const data = await parseForm(req);
        requireValue(
          equal(data.csrf, session.csrf),
          403,
          "Request verification failed. Refresh and try again.",
        );
        throttle(`write:${user?.id ?? ip}`, 60, 60_000);
        if (action === "invite") {
          requireValue(user, 401, "Sign in to invite an account.");
          throttle(`invite:${user.id}`, 10, 3600000);
          requireValue(
            store.get(
              "SELECT token FROM sessions WHERE token=? AND expires>?",
              session.token,
              Date.now(),
            ),
            401,
            "Your session expired.",
          );
          await invitations.issue(user, data);
          redirect(res, "/app/operations?notice=invite");
          return;
        }
        if (recoveryPages.has(action)) {
          requireValue(
            !user && !data.website,
            403,
            "Request verification failed.",
          );
          authLimit("recovery:" + ip, 15, 600000);
          const verified = await verifyCaptcha(
            captcha,
            data,
            new URL(origin).hostname,
            options.captchaFetch ?? fetch,
            action.replaceAll("-", "_"),
            session.token,
          );
          if (!verified) {
            redirect(res, action === "reset-password" ? "/reset-password?challenge=v2" : action === "forgot-password" ? "/forgot-password?challenge=v2" : "/resend-invitation?challenge=v2");
            return;
          }
          if (action === "reset-password") {
            authLimit("reset:" + session.token, 8, 600000);
            await recovery.reset(session, data);
            setCookie(res, "", 0);
            redirect(res, "/login?reset=1");
            return;
          }
          const email = emailValue(data.email);
          authLimit(action + ":" + email, 4, 3600000);
          // Return the same response before delivery for both registered and unknown addresses.
          const reset = action === "forgot-password";
          const task = reset
            ? recovery.request(session, email)
            : invitations.resend(email);
          task.catch(() =>
            console.error("Account email delivery failed", reset ? "recovery" : "invitation"),
          );
          if (reset) setCookie(res, session.raw, 1200);
          redirect(res, reset ? "/reset-password" : "/signup?resent=1");
          return;
        }
        if (action === "accept-invite") {
          requireValue(
            !user && !data.website,
            403,
            "Invitation verification failed.",
          );
          authLimit(`accept-invite:${ip}`, 12, 600000);
          const verified = await verifyCaptcha(
            captcha,
            data,
            new URL(origin).hostname,
            options.captchaFetch ?? fetch,
            "signup",
            session.token,
          );
          if (!verified) {
            redirect(res, "/signup?challenge=v2");
            return;
          }
          authLimit("signup:" + emailValue(data.email), 8, 600000);
          await invitations.accept(data, (id) => {
            requireValue(
              store.run(
                "DELETE FROM sessions WHERE token=? AND user_id IS NULL AND expires>?",
                session.token,
                Date.now(),
              ).changes === 1,
              401,
              "Your invitation session expired.",
            );
            createSession(res, id);
          });
          redirect(res, "/app/overview");
          return;
        }
        if (
          ["login", "password-login", "verify-email", "resend-email"].includes(
            action,
          )
        ) {
          requireValue(!user, 409, "You are already signed in.");
          requireValue(!data.website, 403, "Request verification failed.");
        }
        if (action === "verify-email") {
          throttle(`verify:${session.token}`, 12, 600_000);
          const appeal = data.appeal === "review";
          verification.verify(session, data.code, (id) => {
            requireValue(
              store.run("DELETE FROM sessions WHERE token=?", session.token)
                .changes === 1,
              409,
              "This sign-in session has already been used.",
            );
            if (appeal) {
              requireValue(store.isSuspended(id), 409, "This suspension is no longer active. Sign in again.");
              const created = store.run(
                "INSERT INTO suspension_appeals(user_id, requested) VALUES(?,?) ON CONFLICT(user_id) DO NOTHING",
                id, new Date().toISOString(),
              );
              if (created.changes) store.audit(id, "suspension.appeal", id);
              return;
            }
            createSession(res, id);
            store.audit(id, "session.email-verified", id);
          });
          if (appeal) {
            setCookie(res, "", 0);
            render(req, res, nonce, 200, "Review requested", views.appealReceived());
            return;
          }
          redirect(res, "/app/overview");
          return;
        }
        if (action === "resend-email") {
          const previous = verification.get(session);
          requireValue(
            previous && previous.sent,
            400,
            "Start sign-in again to request a verification code.",
          );
          authLimit(`email:${previous.user_id}`, 5, 3600_000);
          await verification.issue(
            session,
            {
              id: previous.user_id,
              email: previous.email,
              password_hash: previous.password_hash,
            },
            true,
          );
          setCookie(res, session.raw, 20 * 60);
          redirect(res, "/verify-email?sent=1");
          return;
        }
        if (action === "login" || action === "password-login") {
          throttle(`login:${ip}`, 20, 60_000);
          let chosen;
          if (action === "login") {
            requireValue(demo, 403, "Demo access is disabled.");
            chosen = store.get(
              "SELECT id FROM users WHERE id=? AND email=id||'@example.invalid'",
              data.id ?? "",
            );
            requireValue(chosen, 400, "Choose a demo workspace.");
          } else {
            const verifiedCaptcha = await verifyCaptcha(
              captcha,
              data,
              new URL(origin).hostname,
              options.captchaFetch ?? fetch,
              "login",
              session.token,
            );
            if (!verifiedCaptcha) {
              redirect(res, "/login?challenge=v2");
              return;
            }
            const email = (data.email ?? "").trim().toLowerCase().slice(0, 254);
            authLimit(`account:${email}`, 6, 600_000);
            chosen = store.get(
              "SELECT u.id,u.email,c.password_hash FROM users u JOIN credentials c ON c.user_id=u.id WHERE u.email=?",
              email,
            );
            const verified = await verifyPassword(
              data.password,
              chosen?.password_hash,
            );
            requireValue(
              verified && chosen,
              401,
              "Email or password is incorrect.",
            );
            // Credentials or sessions may have been revoked while the password was being verified.
            requireValue(
              store.get(
                "SELECT user_id FROM credentials WHERE user_id=? AND password_hash=?",
                chosen.id,
                chosen.password_hash,
              ) &&
                store.get(
                  "SELECT token FROM sessions WHERE token=? AND expires>?",
                  session.token,
                  Date.now(),
                ),
              401,
              "Your session has expired.",
            );
            authLimit(`email:${chosen.id}`, 5, 3600_000);
            await verification.issue(session, chosen);
            setCookie(res, session.raw, 20 * 60);
            redirect(res, "/verify-email");
            return;
          }
          store.tx(() => {
            requireValue(
              store.run("DELETE FROM sessions WHERE token=?", session.token)
                .changes === 1,
              409,
              "This sign-in session has already been used.",
            );
            createSession(res, chosen.id);
            store.audit(chosen.id, "session.login", chosen.id);
          });
          redirect(res, "/app/overview");
          return;
        }
        requireValue(user, 401, "Open a workspace to continue.");
        if (action === "logout") {
          store.tx(() => {
            store.run("DELETE FROM sessions WHERE token=?", session.token);
            store.audit(user.id, "session.logout", user.id);
          });
          setCookie(res, "", 0);
          redirect(res, "/login");
          return;
        }
        if (action === "signal") {
          requireValue(
            store.get(
              "SELECT token FROM sessions WHERE token=? AND expires>?",
              session.token,
              Date.now(),
            ),
            401,
            "Your session expired.",
          );
          const id = data.id ?? "",
            generation = data.generation ?? "",
            sdp = data.sdp ?? "";
          requireValue(
            /^[a-f0-9-]{36}$/.test(generation) &&
              sdp.length <= 40000 &&
              sdp.startsWith("v=0"),
            400,
            "Invalid call description.",
          );
          store.tx(() => {
            const room = roomAccess(user, id);
            requireValue(
              room && room.patient_ready && room.clinician_ready && !room.ended,
              409,
              "Both participants must confirm readiness.",
            );
            const timestamp = new Date().toISOString();
            if (data.kind === "offer" && user.role === "clinician") {
              store.run(
                "INSERT INTO signals VALUES(?,?,?,NULL,?) ON CONFLICT(appointment_id) DO UPDATE SET generation=excluded.generation,offer=excluded.offer,answer=NULL,updated=excluded.updated",
                id,
                generation,
                sdp,
                timestamp,
              );
            } else if (data.kind === "answer" && user.role === "patient") {
              requireValue(
                store.run(
                  "UPDATE signals SET answer=?,updated=? WHERE appointment_id=? AND generation=? AND answer IS NULL",
                  sdp,
                  timestamp,
                  id,
                  generation,
                ).changes === 1,
                409,
                "The call has changed. Reconnect.",
              );
            } else throw new Problem(403, "Invalid consultation role.");
            store.audit(user.id, "consultation.signal", id);
          });
          send(
            req,
            res,
            200,
            JSON.stringify({ ok: true }),
            "application/json; charset=utf-8",
          );
          return;
        }
        requireValue(
          Object.hasOwn(actionPages, action),
          404,
          "Action not found.",
        );
        // Recheck the session after awaiting request input, in case another request signed out.
        requireValue(
          store.get(
            "SELECT token FROM sessions WHERE token=? AND expires>?",
            session.token,
            Date.now(),
          ),
          401,
          "Your session expired.",
        );
        store.mutate(user, action, data);
        const page = actionPages[action];
        const target =
          page === "consultation"
            ? `/app/consultation/${encodeURIComponent(data.id)}?notice=${action}`
            : page === "messages"
              ? `/app/messages?with=${encodeURIComponent(data.id)}&notice=${action}`
              : `/app/${page}?notice=${action}`;
        redirect(res, target);
        return;
      }
      if (
        path === "/accept-invite" ||
        (path === "/login" && url.searchParams.has("mode")) ||
        (path === "/demo" && !demo)
      ) {
        redirect(
          res,
          (path === "/accept-invite" ? "/signup" : "/login") +
            (url.searchParams.get("challenge") === "v2" ? "?challenge=v2" : ""),
        );
        return;
      }
      if (recoveryPages.has(path.slice(1))) {
        if (user) {
          redirect(res, "/app/overview");
          return;
        }
        if (!session) {
          throttle("session:" + ip, 40, 60000);
          session = createSession(res);
        }
        const action = Object.keys(views.recoveryTitles).find((name) => "/" + name === path);
        const widget = captchaView(
          captcha,
          url.searchParams.get("challenge") === "v2",
          session.token,
          action.replaceAll("-", "_"),
        );
        render(
          req,
          res,
          nonce,
          200,
          views.recoveryTitles[action],
          views.recoveryPage(session.csrf, action, widget),
          { captchaWidget: widget },
        );
        return;
      }
      if (path === "/login" || path === "/demo") {
        if (user) {
          redirect(res, "/app/overview");
          return;
        }
        if (!session) {
          throttle(`session:${ip}`, 40, 60_000);
          session = createSession(res);
        }
        const accountMode = path === "/login";
        const widget = accountMode
          ? captchaView(
              captcha,
              url.searchParams.get("challenge") === "v2",
              session.token,
            )
          : null;
        const users = !accountMode
          ? store.all(
              "SELECT id,name,role FROM users WHERE email=id||'@example.invalid' ORDER BY CASE role WHEN 'patient' THEN 1 WHEN 'caregiver' THEN 2 WHEN 'clinician' THEN 3 WHEN 'scheduler' THEN 4 WHEN 'records' THEN 5 ELSE 6 END,id",
            )
          : [];
        render(
          req,
          res,
          nonce,
          200,
          accountMode ? "Sign in" : "Choose a workspace",
          views.login(
            session.csrf,
            users,
            demo,
            accountMode,
            widget,
            "",
            url.searchParams.get("reset") === "1",
          ),
          { captchaWidget: widget },
        );
        return;
      }
      if (path === "/signup") {
        if (user) {
          redirect(res, "/app/overview");
          return;
        }
        if (!session) {
          throttle(`session:${ip}`, 40, 60000);
          session = createSession(res);
        }
        const widget = captchaView(
          captcha,
          url.searchParams.get("challenge") === "v2",
          session.token,
          "signup",
        );
        render(
          req,
          res,
          nonce,
          200,
          "Sign up",
          views.acceptInvite(
            session.csrf,
            widget,
            "",
            url.searchParams.get("resent") === "1",
          ),
          { captchaWidget: widget },
        );
        return;
      }
      if (path === "/verify-email") {
        if (user) {
          redirect(res, "/app/overview");
          return;
        }
        const pending = session && verification.get(session);
        if (!pending) {
          redirect(res, "/login");
          return;
        }
        render(
          req,
          res,
          nonce,
          200,
          "Verify your email",
          views.verifyEmail(
            session.csrf,
            pending,
            url.searchParams.get("sent") === "1",
          ),
        );
        return;
      }
      if (path === "/app" || path.startsWith("/app/")) {
        if (path === "/app/") path = "/app";
        if (
          path.startsWith("/app/") &&
          !Object.hasOwn(pageViews, path.slice(5)) &&
          !/^\/app\/(?:export-account$|(?:attachment|export)\/[^/]+$|consultation\/[^/]+(?:\/state)?$)/.test(
            path,
          )
        )
          throw new Problem(404, "Workspace page not found.");
        if (!user) {
          redirect(res, "/login");
          return;
        }
        throttle(`read:${user.id}`, 180, 60_000);
        if (path.startsWith("/app/attachment/")) {
          const id = decodeURIComponent(path.slice("/app/attachment/".length));
          const file = attachments.download(user, id);
          res.setHeader(
            "Content-Disposition",
            `attachment; filename="careplank-document"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
          );
          send(req, res, 200, file.content, "application/octet-stream");
          return;
        }
        if (path === "/app") {
          redirect(res, "/app/overview");
          return;
        }
        if (path === "/app/export-account") {
          requireValue(
            user.role === "patient",
            403,
            "Account export is available to patients.",
          );
          const profile =
            store.get(
              "SELECT phone,timezone FROM profiles WHERE user_id=?",
              user.id,
            ) ?? null;
          const records = store.all(
            "SELECT id,title,content,category,version,created FROM records WHERE patient_id=?",
            user.id,
          );
          const versions = store.all(
            "SELECT v.record_id,v.version,v.title,v.content,v.created FROM record_versions v JOIN records r ON r.id=v.record_id WHERE r.patient_id=?",
            user.id,
          );
          const exportData = {
            account: { name: user.name, email: user.email, role: user.role },
            profile,
            appointments: store.appointments(user),
            records,
            versions,
            tasks: store.all(
              "SELECT title,due,done FROM tasks WHERE patient_id=?",
              user.id,
            ),
            sharing: store.all(
              "SELECT u.name,g.expires,g.revoked FROM grants g JOIN users u ON u.id=g.caregiver_id WHERE patient_id=?",
              user.id,
            ),
            messages: store.all(
              "SELECT sender,recipient,body,created,read_at FROM messages WHERE sender=? OR recipient=?",
              user.id,
              user.id,
            ),
            requests: store.all(
              "SELECT subject,body,status,created FROM requests WHERE user_id=?",
              user.id,
            ),
          };
          store.tx(() => store.audit(user.id, "account.export", user.id));
          res.setHeader(
            "Content-Disposition",
            'attachment; filename="careplank-account-export.json"',
          );
          send(
            req,
            res,
            200,
            JSON.stringify(exportData, null, 2),
            "application/json; charset=utf-8",
          );
          return;
        }
        const notice = Object.hasOwn(notices, url.searchParams.get("notice"))
          ? notices[url.searchParams.get("notice")]
          : "";
        const page = path.slice(5);
        if (page.startsWith("export/")) {
          const id = decodeURIComponent(page.slice(7));
          const record = store.get("SELECT * FROM records WHERE id=?", id);
          requireValue(
            record && store.canRecord(user, record.patient_id),
            403,
            "Record access denied.",
          );
          store.tx(() => store.audit(user.id, "record.export", record.id));
          res.setHeader(
            "Content-Disposition",
            'attachment; filename="careplank-record.txt"',
          );
          send(
            req,
            res,
            200,
            `${record.title}\n${record.category} · Version ${record.version}\n${record.created}\n\n${record.content}`,
            "text/plain; charset=utf-8",
          );
          return;
        }
        if (page.startsWith("consultation/")) {
          if (page.endsWith("/state")) {
            const id = decodeURIComponent(page.slice(13, -6));
            const room = roomAccess(user, id);
            const signal = store.get(
              "SELECT * FROM signals WHERE appointment_id=? AND updated>?",
              id,
              new Date(Date.now() - 30 * 60_000).toISOString(),
            );
            send(
              req,
              res,
              200,
              JSON.stringify({
                patientReady: !!room?.patient_ready,
                clinicianReady: !!room?.clinician_ready,
                ended: !!room?.ended,
                signal: signal
                  ? {
                      generation: signal.generation,
                      offer: user.role === "patient" ? signal.offer : undefined,
                      answer:
                        user.role === "clinician" ? signal.answer : undefined,
                    }
                  : null,
              }),
              "application/json; charset=utf-8",
            );
            return;
          }
          const id = decodeURIComponent(page.slice(13));
          roomAccess(user, id);
          const a = store.appointment(id);
          render(
            req,
            res,
            nonce,
            200,
            "Waiting room",
            views.shell(
              user,
              session.csrf,
              "consultation",
              views.consultation(store, user, session.csrf, a),
              notice,
              store.get(
                "SELECT COUNT(*) n FROM notifications WHERE recipient=? AND read_at IS NULL",
                user.id,
              ).n,
            ),
          );
          return;
        }
        requireValue(
          Object.hasOwn(pageViews, page),
          404,
          "Workspace page not found.",
        );
        requireValue(
          views.allowedPage(user.role, page),
          403,
          "This workspace page is unavailable to your role.",
        );
        if (
          req.method === "GET" &&
          ["records", "messages", "appointments"].includes(page)
        ) {
          const last = store.get(
            "SELECT created FROM audit WHERE actor=? AND action=? ORDER BY seq DESC LIMIT 1",
            user.id,
            `${page}.view`,
          );
          if (!last || Date.now() - Date.parse(last.created) >= 60000)
            store.tx(() => store.audit(user.id, `${page}.view`, user.id));
        }
        render(
          req,
          res,
          nonce,
          200,
          views.pageName(page),
          views.shell(
            user,
            session.csrf,
            page,
            pageViews[page](store, user, session.csrf, url),
            notice,
            store.get(
              "SELECT COUNT(*) n FROM notifications WHERE recipient=? AND read_at IS NULL",
              user.id,
            ).n,
          ),
        );
        return;
      }
      throw new Problem(404, "This page could not be found.");
    } catch (error) {
      if (res.headersSent) {
        res.end();
        return;
      }
      const status = error instanceof Problem ? error.status : 500;
      if (status === 500) console.error("Request failed:", error.message);
      if (status === 429)
        res.setHeader("Retry-After", String(error.retryAfter ?? 60));
      const failedAction = path.startsWith("/action/") ? path.slice(8) : "";
      if (
        session &&
        !user &&
        error instanceof Problem &&
        recoveryPages.has(failedAction)
      ) {
        const widget = captchaView(
          captcha,
          false,
          session.token,
          failedAction.replaceAll("-", "_"),
        );
        render(
          req,
          res,
          nonce,
          status,
          views.recoveryTitles[failedAction],
          views.recoveryPage(session.csrf, failedAction, widget, error.message),
          { captchaWidget: widget },
        );
        return;
      }
      if (
        session &&
        !user &&
        error instanceof Problem &&
        failedAction === "accept-invite"
      ) {
        const widget = captchaView(captcha, false, session.token, "signup");
        render(
          req,
          res,
          nonce,
          status,
          "Sign up",
          views.acceptInvite(session.csrf, widget, error.message),
          { captchaWidget: widget },
        );
        return;
      }
      if (
        session &&
        !user &&
        error instanceof Problem &&
        ["verify-email", "resend-email"].includes(failedAction)
      ) {
        const pending = verification.get(session);
        if (pending) {
          render(
            req,
            res,
            nonce,
            status,
            "Verify your email",
            views.verifyEmail(session.csrf, pending, false, error.message),
          );
          return;
        }
      }
      if (
        session &&
        !user &&
        error instanceof Problem &&
        failedAction === "password-login"
      ) {
        const widget = captchaView(captcha, false, session.token);
        render(
          req,
          res,
          nonce,
          status,
          "Sign in",
          views.login(session.csrf, [], demo, true, widget, error.message),
          { captchaWidget: widget },
        );
        return;
      }
      const back =
        user &&
        Object.hasOwn(actionPages, failedAction) &&
        actionPages[failedAction] !== "consultation"
          ? `/app/${actionPages[failedAction]}`
          : user
            ? "/app/overview"
            : path.startsWith("/action/")
              ? "/login"
              : "/";
      render(
        req,
        res,
        nonce,
        status,
        status === 404 ? "Page not found" : "Request unavailable",
        views.errorPage(
          status,
          error instanceof Problem
            ? error.message
            : "An unexpected error occurred. Please try again.",
          back,
        ),
      );
    }
  });
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;
  server.maxHeadersCount = 64;
  server.maxConnections = 250;
  server.on("close", () => {
    clearInterval(interval);
    store.db.close();
  });
  return { server, store, host, port, origin, maintenance };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const app = createApp();
  app.server.listen(app.port, app.host, () =>
    console.log(`Careplank is available at ${app.origin}`),
  );
  for (const signal of ["SIGINT", "SIGTERM", "disconnect"])
    process.once(signal, () => app.server.close(() => process.exit(0)));
}
