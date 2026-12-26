import { roles, now } from "./store.js";
import { randomUUID } from "node:crypto";

export const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const e = escape;
const paths = {
  bell: "M18 8a6 6 0 0 0-12 0c0 6-3 8-3 8h18s-3-2-3-8 M10 20h4",
  home: "M3 10 12 3l9 7v10H3z M9 20v-7h6v7",
  calendar: "M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16",
  search: "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M15 15l6 6",
  message: "M4 4h16v13H9l-5 4z M8 9h8 M8 13h5",
  file: "M5 3h9l5 5v13H5z M14 3v6h5 M8 13h8 M8 17h6",
  task: "M6 6h15 M6 12h15 M6 18h15 M2 6l1 1 2-2 M2 12l1 1 2-2 M2 18l1 1 2-2",
  shield: "M12 3 3 7v5c0 5 4 8 9 10 5-2 9-5 9-10V7z M8 12l3 3 5-6",
  user: "M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M4 21v-2a8 8 0 0 1 16 0v2",
  help: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M9 8a3 3 0 0 1 6 0c0 2-3 3-3 5 M12 17h.01",
  arrow: "M4 12h15 M13 6l6 6-6 6",
  plus: "M12 5v14 M5 12h14",
  chevron: "m9 6 6 6-6 6",
  clock: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M12 6v6l4 2",
  video: "M3 6h13v12H3z M16 10l5-3v10l-5-3",
  logout: "M10 4H4v16h6 M9 12h12 M17 8l4 4-4 4",
  menu: "M3 6h18 M3 12h18 M3 18h18",
  check: "m4 12 5 5L20 6",
  sun: "M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2",
  activity: "M2 12h5l3-7 4 14 3-7h5",
  download: "M12 3v12 M7 10l5 5 5-5 M4 17v4h16v-4",
  eye: "M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
  eyeOff:
    "M3 3l18 18 M10 6a10 10 0 0 1 2 0c6 0 10 6 10 6a15 15 0 0 1-3 3 M6 7.5C3.5 9 2 12 2 12s4 6 10 6a10 10 0 0 0 4-.8",
};
export const icon = (name, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${Object.hasOwn(paths, name) ? paths[name] : paths.activity}"/></svg>`;
const logo = `<span class="brand"><img src="/favicon.svg?v=glacier-2" alt="" width="38" height="38"><span>careplank<span class="brand-dot">.</span></span></span>`;
const themeSwitch = `<button type="button" id="theme-toggle" aria-label="Change color theme">
  <span class="switch-track" aria-hidden="true">
    <span class="switch-sun">${icon("sun", 16)}</span>
    <svg class="switch-moon" width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M21 14A10 10 0 0 1 10 3a10 10 0 1 0 11 11Z"/></svg>
    <span class="switch-face"><img src="/images/doctor.webp" alt=""><img src="/images/nurse.webp" alt=""></span>
  </span>
  <span class="switch-cord" aria-hidden="true"></span>
</button>`;
const maintainer = `<a href="https://ahmershah.dev/">ahmershah.dev</a><a href="mailto:support@ahmershah.dev">support@ahmershah.dev</a>`;
const publicFooter = () =>
  `<footer class="public-footer site-footer"><div class="footer-grid"><div class="footer-brand"><a href="/" aria-label="Careplank home">${logo}</a><p>Appointments, care plans and your care team in one connected workspace.</p></div><nav aria-label="Footer navigation" class="footer-links"><h2>Careplank</h2><a href="/">Home</a><a href="/login">Open workspace</a><a href="/privacy">Privacy &amp; data</a></nav><div class="footer-links"><h2>Maintained by</h2><strong>Ahmer Shah</strong>${maintainer}</div></div><div class="footer-bottom"><span>© ${new Date().getUTCFullYear()} Careplank · Created by Ahmer Shah</span><span>Synthetic-data demonstration</span></div></footer>`;
const authFooter = `<footer class="auth-footer"><span>Maintained by Ahmer Shah</span><div>${maintainer}</div></footer>`;
const appFooter = `<footer class="app-footer"><div><span>Careplank · Synthetic demo</span><span>All appointment times in UTC</span></div><div class="app-footer-contact"><span>Maintained by Ahmer Shah</span>${maintainer}</div></footer>`;
const link = (url, label, kind = "button", glyph = "") =>
  `<a class="${kind}" href="${e(url)}">${glyph ? icon(glyph) : ""}${e(label)}</a>`;
const hidden = (name, value) =>
  `<input type="hidden" name="${e(name)}" value="${e(value)}">`;
const form = (csrf, action, body, cls = "") =>
  `<form method="post" action="/action/${encodeURIComponent(action)}" class="${cls}">${hidden("csrf", csrf)}${hidden("request_id", randomUUID())}${body}</form>`;
const btn = (label, cls = "button", glyph = "") =>
  `<button class="${cls}" type="submit">${glyph ? icon(glyph) : ""}${e(label)}</button>`;
const input = (
  name,
  label,
  placeholder = "",
  value = "",
  type = "text",
  max = 120,
  required = true,
) =>
  `<label>${e(label)}<input name="${name}" type="${type}" placeholder="${e(placeholder)}" value="${e(value)}" maxlength="${max}" ${required ? "required" : ""}></label>`;
const area = (name, label, placeholder = "", value = "", max = 2000) =>
  `<label>${e(label)}<textarea name="${name}" placeholder="${e(placeholder)}" maxlength="${max}" required rows="4">${e(value)}</textarea></label>`;
const select = (name, label, options, selected = "") =>
  `<label>${e(label)}<select name="${name}" required>${options.map(([value, label]) => `<option value="${e(value)}" ${value === selected ? "selected" : ""}>${e(label)}</option>`).join("")}</select></label>`;
const initials = (name) =>
  name
    .split(" ")
    .filter((s) => s !== "Dr.")
    .slice(0, 2)
    .map((s) => s[0])
    .join("");
const avatar = (name, color = "sage") =>
  `<span aria-hidden="true" class="avatar ${["sage", "sand", "lilac"].includes(color) ? color : "sage"}">${e(initials(name))}</span>`;
const date = (
  value,
  options = { month: "short", day: "numeric", year: "numeric" },
) =>
  new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(
    new Date(value),
  );
const time = (value) => date(value, { hour: "numeric", minute: "2-digit" });
const badge = (label, kind = "") =>
  `<span class="badge ${kind}"><span></span>${e(label)}</span>`;
const empty = (title, description, glyph = "calendar") =>
  `<div class="empty"><div class="empty-icon">${icon(glyph, 26)}</div><h3>${e(title)}</h3><p>${e(description)}</p></div>`;
const card = (title, body, action = "") =>
  `<section class="card"><div class="card-head"><h2>${e(title)}</h2>${action}</div>${body}</section>`;
const title = (heading, description, action = "") =>
  `<header class="page-heading"><div><h1>${e(heading)}</h1><p class="muted">${e(description)}</p></div>${action}</header>`;
const navEntries = [
  ["overview", "Overview", "home"],
  ["appointments", "Appointments", "calendar"],
  ["providers", "Find care", "search"],
  ["messages", "Messages", "message"],
  ["records", "Health records", "file"],
  ["tasks", "Care plan", "task"],
  ["sharing", "Care circle", "shield"],
  ["operations", "Clinic operations", "activity"],
  ["audit", "Audit history", "shield"],
  ["support", "Support", "help"],
  ["profile", "Settings", "user"],
];
const allowed = {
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
export const workspacePages = (role) => [...(allowed[role] ?? [])];
export const allowedPage = (role, page) =>
  !!allowed[role] && (page === "notifications" || allowed[role].includes(page));
export const pageName = (page) =>
  page === "notifications"
    ? "Notifications"
    : (navEntries.find((n) => n[0] === page)?.[1] ?? "Consultation");

export function layout({
  title: pageTitle,
  description = "Careplank brings appointments, care plans and your care team together.",
  nonce,
  body,
  publicUrl,
  path = "/",
  privatePage = false,
  assets,
  structured,
  captchaWidget,
}) {
  const canonical = new URL(path, publicUrl).href;
  const captchaScript =
    captchaWidget && captchaWidget.version !== "local"
      ? `<script nonce="${nonce}" src="https://www.google.com/recaptcha/api.js?render=explicit" defer></script>`
      : "";
  return `<!doctype html><html lang="en" data-theme="system"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#102b4b"><title>${e(pageTitle)} | Careplank</title><meta name="description" content="${e(description)}"><meta name="robots" content="${privatePage ? "noindex, nofollow" : "index, follow"}">${privatePage ? "" : `<link rel="canonical" href="${e(canonical)}"><meta property="og:title" content="${e(pageTitle)} | Careplank"><meta property="og:description" content="${e(description)}"><meta property="og:url" content="${e(canonical)}"><meta property="og:type" content="website"><meta property="og:site_name" content="Careplank"><meta property="og:image" content="${e(publicUrl + "/social-card.png?v=hospital-1")}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Careplank — Care that comes together"><meta name="twitter:card" content="summary_large_image">`}<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=glacier-2"><link rel="apple-touch-icon" href="/icon-192.png?v=glacier-2"><link rel="manifest" href="/manifest.webmanifest?v=glacier-2"><link rel="stylesheet" href="${assets.css}">${captchaScript}${body.includes('id="strength-label"') ? `<script nonce="${nonce}" src="${assets.meter}" defer></script>` : ""}<script nonce="${nonce}" src="${assets.js}" defer></script>${structured ? `<script type="application/ld+json" nonce="${nonce}">${JSON.stringify(structured).replace(/</g, "\\u003c")}</script>` : ""}</head><body><a class="skip" href="#main">Skip to content</a>${body}${backToTop}</body></html>`;
}
const backToTop = `<button type="button" class="back-top" aria-label="Back to top" title="Back to top" hidden>
  <svg viewBox="0 0 48 64" width="42" height="56" aria-hidden="true">
    <defs><linearGradient id="glass"><stop stop-color="#8ec4ff"/><stop offset=".36" stop-color="white"/><stop offset="1" stop-color="#b0dcff"/></linearGradient></defs>
    <path d="M24 13V1" stroke="#335d98" stroke-width="2" stroke-linecap="round"/>
    <rect x="20" y="11" width="8" height="9" rx="2" fill="#2760ef"/>
    <rect x="14" y="17" width="20" height="31" rx="4" fill="url(#glass)" stroke="#4275bb"/>
    <rect class="dose" x="16" y="19" width="16" height="25" rx="2" fill="#00b6ef"/>
    <path d="M15 23h8m-8 5h5m-5 5h8m-8 5h5" stroke="#173c75" stroke-width="1.6"/>
    <g class="plunger" fill="#2159dc"><path d="M20 45h8v15h-8z"/><rect x="14" y="57" width="20" height="6" rx="3"/><rect x="15" y="42" width="18" height="5" rx="2"/></g>
    <rect x="9" y="46" width="30" height="5" rx="2.5" fill="url(#glass)" stroke="#4275bb"/>
  </svg>
  <span aria-hidden="true" class="spray"><i></i><i></i><i></i><i></i><i></i></span>
</button>`;

const guides = {
  calendar: ["reception", "Receptionist"],
  messages: ["assistant", "Medical assistant"],
  records: ["clerk", "Records clerk"],
  heart: ["pharmacist", "Pharmacist"],
};
const tools = [
  [
    "calendar",
    "Appointments",
    "Find a provider and schedule a visit.",
    "Choose Find care, search by specialty and select an available time. Your next visit appears on Overview.",
  ],
  [
    "messages",
    "Messages",
    "Talk directly with your care team.",
    "Open Messages and select a clinician to ask a follow-up question or share a file.",
  ],
  [
    "records",
    "Health records",
    "Keep documents and visit notes together.",
    "Open Health records to read a visit note or save a document. Manage caregiver access in Care circle.",
  ],
  [
    "heart",
    "Care plans",
    "Track daily tasks and follow-ups.",
    "Open Care plan to review your tasks and mark them complete as you go.",
  ],
];
export function landing() {
  return `<div class="hospital">
    <header class="hospital-nav">
      <a href="/" aria-label="Careplank home">${logo}</a>
      <nav aria-label="Main navigation">
        <details class="tour-menu">
          <summary>Features ${icon("chevron", 15)}</summary>
          <div class="tour-links">
            <strong>Care tools</strong>
            ${tools.map(([id, name]) => `<a href="#guide-${id}"><img src="/images/${id}.webp" alt="" width="32" height="32">${name}</a>`).join("")}
          </div>
        </details>
        <a href="#guide">How it works</a>
        <a href="/privacy">Privacy &amp; data</a>
      </nav>
      <div class="nav-tools">
        ${themeSwitch}
        <a class="sign-in" href="/login">Sign in ${icon("arrow", 18)}</a>
      </div>
    </header>
    <main id="main">
      <section class="hospital-intro">
        <div>
          <h1>Care that<br>comes together.</h1>
          <p>Book appointments, stay in touch with your care team and keep your health records in one place.</p>
          <a class="explore" href="/demo">Explore the workspace ${icon("arrow", 22)}</a>
          <small>${icon("shield", 17)} Synthetic-data demonstration</small>
        </div>
        <figure class="diorama">
          <img src="/images/hospital.webp" srcset="/images/hospital-small.webp 720w, /images/hospital.webp 1402w" sizes="(max-width: 760px) 95vw, 49vw" width="1402" height="1122" alt="A miniature hospital with a waving doctor and a patient in a wheelchair beside an ambulance" fetchpriority="high">
        </figure>
      </section>
      <section class="care-tools" aria-label="Workspace features">
        ${tools
          .map(
            ([id, name, description]) => `<a href="#guide-${id}">
          <img src="/images/${id}.webp" width="84" height="84" alt="">
          <h2>${name}</h2><p>${description}</p>
        </a>`,
          )
          .join("")}
      </section>
      <section class="guide" id="guide" aria-labelledby="guide-title">
        <div class="guide-intro"><h2 id="guide-title">How it works</h2>
          <p>Explore a sample visit with the people who help coordinate your care.</p>
          <div class="guide-stage" aria-hidden="true">
            ${tools.map(([id], i) => `<img data-staff="${id}" class="${i === 0 ? "present" : ""}" src="/images/${guides[id][0]}.webp" loading="lazy" width="252" height="252" alt="">`).join("")}
          </div>
        </div>
        <div class="guide-list">${tools
          .map(
            ([id, name, , help], i) => `
          <details id="guide-${id}" data-guide="${id}" ${i === 0 ? "open" : ""}>
            <summary><img alt="" src="/images/${id}.webp" width="50" height="50">${name}</summary>
            <div class="guide-answer"><img src="/images/${guides[id][0]}.webp" width="88" height="88" loading="lazy" alt=""><strong>${guides[id][1]}</strong><p>${help}</p></div>
          </details>`,
          )
          .join("")}
          ${link("/demo", "Choose a demo role", "button secondary", "arrow")}
        </div>
      </section>
    </main>
    ${publicFooter()}
  </div>`;
}
export function privacy() {
  return `<div class="marketing"><header class="public-nav"><a href="/">${logo}</a><div class="nav-tools">${themeSwitch}${link("/login", "Open workspace", "button small", "arrow")}</div></header><main id="main" class="prose"><nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/">Home</a>${icon("chevron", 15)}<span>Privacy</span></nav><h1>Privacy & data</h1><p>Careplank is a care-coordination demonstration using synthetic patient information. Do not enter real health information or personal identifiers.</p><h2>Access and sharing</h2><p>The workspace applies role-based access checks to appointments, messages and records. Patients can grant time-limited caregiver access and revoke it.</p><h2>Session and storage</h2><p>Sessions use HTTP-only cookies and expire automatically. Private pages are excluded from shared caching and indexing. Audit events track changes without storing message bodies.</p><h2>Clinical scope</h2><p>Careplank supports coordination and communication. It does not provide medical guidance or emergency services. Video consultation supports a consent-based waiting room and local peer-to-peer media. A remote network may require a configured relay.</p>${link("/", "Return home", "button secondary")}</main>${publicFooter()}</div>`;
}
const passwordMeter = `<div class="password-strength" aria-live="polite">
  <div class="strength-bars" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
  <small><strong id="strength-label">Password strength</strong> <span id="strength-hint"></span></small>
</div>`;
const honeypot =
  '<div class="honeypot" aria-hidden="true"><label>Leave this field blank<input name="website" type="text" tabindex="-1" autocomplete="off"></label></div>';
const authAside = `<header class="auth-nav"><a href="/" aria-label="Careplank home">${logo}</a>${themeSwitch}</header>`;
const authError = (message) =>
  message ? `<div class="auth-error" role="alert">${e(message)}</div>` : "";
const captchaField = (widget, action = "login") =>
  widget?.version === "local"
    ? `<label class="local-check"><input type="checkbox" name="captcha_token" required value="${e(widget.site)}"><span>I'm human<small>Local test · No Google connection</small></span>${icon("shield", 26)}</label>`
    : widget
      ? `<div class="captcha-area" data-action="${e(action)}" data-captcha-version="${e(widget.version)}" data-captcha-site="${e(widget.site)}">${hidden("captcha_version", widget.version)}${hidden("captcha_token", "")}<div id="captcha-widget"></div><p id="captcha-status" class="muted" role="status">${widget.version === "v2" ? "Complete the verification below." : "Protected by Google reCAPTCHA."}</p>${widget.version === "v3" ? '<p class="captcha-policy">Google <a href="https://policies.google.com/privacy" rel="noopener noreferrer" target="_blank">Privacy Policy</a> and <a href="https://policies.google.com/terms" rel="noopener noreferrer" target="_blank">Terms of Service</a> apply.</p>' : ""}</div>`
      : "";
export function login(
  csrf,
  users,
  enabled,
  accountMode = !enabled,
  widget = null,
  error = "",
  reset = false,
) {
  const content = accountMode
    ? form(
        csrf,
        "password-login",
        `${honeypot}<label>Email address<input name="email" type="email" placeholder="name@example.com" autocomplete="username" maxlength="254" required></label><div class="password-field"><label for="account-password">Password</label><div class="password-wrap"><input id="account-password" name="password" type="password" placeholder="Enter your password" autocomplete="current-password" maxlength="128" required><button type="button" class="password-toggle" aria-label="Show password" aria-pressed="false"><span class="eye-open">${icon("eye")}</span><span class="eye-closed" hidden>${icon("eyeOff")}</span></button></div></div><a class="text-link forgot" href="/forgot-password">Forgot password?</a>${captchaField(widget)}${btn("Continue", "button primary", "arrow")}`,
        "form-grid login-form",
      )
    : `<div class="role-list">${users.map((u) => form(csrf, "login", `${honeypot}${hidden("id", u.id)}<button class="role-option" type="submit">${avatar(u.name)}<span><strong>${e(roles[u.role])}</strong><small>${e(u.name)}</small></span>${icon("chevron")}</button>`)).join("")}</div>`;
  return `<div class="login-page">${authAside}<main id="main" class="login-main"><a class="text-link auth-back" href="/">← Home</a><h1>${accountMode ? "Welcome back." : "Choose your workspace."}</h1><p class="muted">${accountMode ? "Sign in with your account. We’ll send a one-time verification code." : "Choose a synthetic role to explore Careplank."}</p>${reset ? '<p class="notice" role="status">Password updated. Sign in with your new password.</p>' : ""}${authError(error)}${content}${enabled ? `<p class="auth-switch">${accountMode ? "Exploring Careplank?" : "Have an account?"} <a href="${accountMode ? "/demo" : "/login"}">${accountMode ? "Open demo workspace" : "Sign in with email"}</a></p>` : ""}${accountMode ? `<p class="auth-switch">Have a clinic invitation? <a href="/signup">Sign up</a></p>` : ""}${authFooter}</main></div>`;
}
export function appealReceived() {
  return `<div class="login-page">${authAside}<main id="main" class="login-main verify-main">
    <div class="verification-icon">${icon("check", 30)}</div>
    <h1>Review requested</h1>
    <p class="muted">Your clinic administrator can now review your suspension. Your account remains signed out.</p>
    <a class="button primary" href="/login">Return to sign in</a>
    ${authFooter}</main></div>`;
}

export function verifyEmail(csrf, pending, resent = false, error = "") {
  const [name, domain] = pending.email.split("@");
  const masked = `${name.slice(0, 2)}${"•".repeat(Math.min(5, Math.max(1, name.length - 2)))}@${domain}`;
  const exhausted = pending.attempts >= 5;
  const remaining = Math.max(
    0,
    Math.ceil((pending.expires - Date.now()) / 1000),
  );
  return `<div class="login-page">${authAside}<main id="main" class="login-main verify-main"><a class="text-link auth-back" href="/login">← Return to sign in</a><div class="verification-icon">${icon("shield", 30)}</div><h1>${pending.suspended ? "Request a suspension review" : "Check your email."}</h1>${pending.suspended ? '<p class="notice">Your account is suspended. Verify your email to request a review by your clinic administrator. This will not sign you in.</p>' : ""}<p class="muted">Enter the six-digit code sent to <strong>${e(masked)}</strong>.</p>${resent ? '<div class="notice" role="status">A fresh code has been sent.</div>' : ""}${authError(error)}${exhausted ? '<p class="auth-error" role="alert">Too many incorrect attempts. Request a fresh code.</p>' : form(csrf, "verify-email", `${honeypot}<label>Verification code<input class="code-input" name="code" inputmode="numeric" autocomplete="one-time-code" placeholder="000000" pattern="[0-9]{6}" minlength="6" maxlength="6" required></label><p class="code-expiry" data-expiry-seconds="${remaining}">Code expires in <strong id="code-expiry">${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}</strong></p>${pending.suspended ? hidden("appeal", "review") + btn("Verify and request review", "button primary", "arrow") : btn("Verify and sign in", "button primary", "arrow")}`, "form-grid login-form")}<div class="resend-row"><span>Didn't receive the code?</span>${form(csrf, "resend-email", `${honeypot}<button type="submit" class="text-link resend-button" data-resend-seconds="${Math.max(0, Math.ceil((pending.created + 60000 - Date.now()) / 1000))}">Resend code</button>`)}</div>${authFooter}</main></div>`;
}
const newPasswordField = (meter = false) =>
  `<div class="password-field"><label for="account-password">${meter ? "Create password" : "New password"}</label><div class="password-wrap"><input id="account-password" ${meter ? 'aria-describedby="strength-label strength-hint"' : ""} name="password" type="password" placeholder="At least 14 characters" minlength="14" maxlength="128" autocomplete="new-password" required><button type="button" class="password-toggle" aria-label="Show password" aria-pressed="false"><span class="eye-open">${icon("eye")}</span><span class="eye-closed" hidden>${icon("eyeOff")}</span></button></div></div>`;
export function acceptInvite(csrf, widget = null, error = "", resent = false) {
  const fields = `${honeypot}<label>Invited email address<input name="email" type="email" placeholder="name@example.com" autocomplete="email" maxlength="254" required></label><label>Invitation code<input name="code" inputmode="numeric" autocomplete="one-time-code" placeholder="000000" pattern="[0-9]{6}" minlength="6" maxlength="6" required></label>${newPasswordField(true)}${passwordMeter}${captchaField(widget, "signup")}${btn("Sign up", "button primary", "arrow")}`;
  return `<div class="login-page">${authAside}<main id="main" class="login-main"><a class="text-link auth-back" href="/login">← Sign in</a><h1>Create your account.</h1><p class="muted">Accept your invitation with the code from your clinic. It expires in 10 minutes.</p>${resent ? '<p role="status" class="notice">If your invitation is active, check your email for the latest code.</p>' : ""}${authError(error)}${form(csrf, "accept-invite", fields, "form-grid login-form")}<p class="auth-switch">Missing your code? <a href="/resend-invitation">Resend invitation</a></p>${authFooter}</main></div>`;
}

export function shell(user, csrf, page, content, notice = "", unread = 0) {
  const entries = navEntries.filter(([key]) => allowedPage(user.role, key));
  return `<div class="app-shell"><aside class="sidebar" id="sidebar"><a href="/app/overview" class="sidebar-brand">${logo}</a><div class="workspace"><span class="workspace-icon">${icon("activity", 22)}</span><div><strong>Northwood Clinic</strong><small>${e(roles[user.role])} workspace</small></div></div><nav aria-label="Workspace navigation"><p class="nav-label">Workspace</p>${entries
    .filter((n) => !["profile", "support"].includes(n[0]))
    .map(
      ([key, label, glyph]) =>
        `<a class="nav-item ${page === key ? "active" : ""}" href="/app/${key}" ${page === key ? 'aria-current="page"' : ""}>${icon(glyph)}<span>${label}</span></a>`,
    )
    .join(
      "",
    )}${user.role === "admin" ? link("/app/operations#people", "People", "nav-item", "user") : ""}<p class="nav-label secondary-label">Account</p>${entries
    .filter((n) => ["profile", "support"].includes(n[0]))
    .map(
      ([key, label, glyph]) =>
        `<a class="nav-item ${page === key ? "active" : ""}" href="/app/${key}" ${page === key ? 'aria-current="page"' : ""}>${icon(glyph)}<span>${label}</span></a>`,
    )
    .join(
      "",
    )}</nav><div class="sidebar-bottom"><div class="user-row">${avatar(user.name)}<div><strong>${e(user.name)}</strong><small>${e(roles[user.role])}</small></div>${form(csrf, "logout", `<button class="icon-button" title="Sign out" aria-label="Sign out">${icon("logout")}</button>`)}</div></div></aside><div class="app-main"><header class="app-header"><button class="icon-button mobile-menu" id="menu-toggle" aria-controls="sidebar" aria-expanded="false" aria-label="Toggle navigation">${icon("menu")}</button><nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/app/overview">Workspace</a>${icon("chevron", 14)}<span>${e(pageName(page))}</span></nav><div class="header-tools"><span class="today">${date(now(), { weekday: "long", month: "long", day: "numeric" })}</span><a class="icon-button notification-link" href="/app/notifications" title="Notifications">${icon("bell")}<span class="sr-only">Notifications${unread ? ` (${unread} unread)` : ""}</span>${unread ? `<span class="notification-count" aria-hidden="true">${unread > 99 ? "99+" : unread}</span>` : ""}</a>${themeSwitch}</div></header><main id="main" class="content">${notice ? `<div class="notice" role="status">${icon("check")}${e(notice)}</div>` : ""}${content}</main>${appFooter}</div></div>`;
}

const appointmentRow = (a, actions = "") =>
  `<article class="visit-row">${avatar(a.provider, a.color)}<div class="visit-info"><strong>${e(a.provider)}</strong><small>${e(a.specialty)} · ${e(a.mode)}</small></div><div class="visit-date"><strong>${date(a.starts, { weekday: "short", month: "short", day: "numeric" })}</strong><small>${time(a.starts)} UTC</small></div>${badge(a.status, a.status === "Booked" ? "green" : "")}${actions}</article>`;
const statImages = {
  calendar: "calendar",
  file: "records",
  task: "heart",
  message: "messages",
  help: "doctor",
};
const stat = (label, value, glyph, detail = "") =>
  `<div class="stat"><span class="stat-icon">${statImages[glyph] ? `<img src="/images/${statImages[glyph]}.webp" alt="" width="38" height="38">` : icon(glyph)}</span><p>${e(label)}</p><strong>${e(value)}</strong><small>${e(detail)}</small></div>`;
export function overview(s, user, csrf) {
  const visits = s.appointments(user);
  const upcoming = visits.filter(
    (a) => a.status === "Booked" && a.starts >= now(),
  );
  const next = upcoming[0];
  const patients = s.patientIds(user);
  const tasks = patients
    .flatMap((id) =>
      s.all("SELECT * FROM tasks WHERE patient_id=? ORDER BY due", id),
    )
    .filter((t) => !t.done);
  const recordCount = patients
    .filter((id) => s.canRecord(user, id))
    .reduce(
      (n, id) =>
        n + s.get("SELECT COUNT(*) n FROM records WHERE patient_id=?", id).n,
      0,
    );
  const unread = s.get(
    "SELECT COUNT(*) n FROM messages WHERE recipient=? AND read_at IS NULL",
    user.id,
  ).n;
  const first = user.name.replace(/^Dr\. /, "").split(" ")[0];
  const action = allowedPage(user.role, "providers")
    ? link("/app/providers", "Book appointment", "button primary", "plus")
    : "";
  const ownRequests = s.get(
    "SELECT COUNT(*) n FROM requests WHERE user_id=? AND status='Open'",
    user.id,
  ).n;
  const careStats = [
    stat(
      "Upcoming visits",
      upcoming.length,
      "calendar",
      "Scheduled appointments",
    ),
    stat("Open care tasks", tasks.length, "task", "Awaiting completion"),
    stat("Health records", recordCount, "file", "Accessible documents"),
    allowedPage(user.role, "messages")
      ? stat("Unread messages", unread, "message", "Your conversations")
      : stat("Your requests", ownRequests, "help", "Open service requests"),
  ];
  const clinicStats = () => [
    stat(
      "Booked visits",
      s.get(
        "SELECT COUNT(*) n FROM appointments a JOIN users u ON u.id=a.patient_id WHERE u.clinic=? AND a.status='Booked'",
        user.clinic,
      ).n,
      "calendar",
      "Clinic appointments",
    ),
    stat(
      "Open requests",
      s.get(
        "SELECT COUNT(*) n FROM requests r JOIN users u ON u.id=r.user_id WHERE u.clinic=? AND r.status='Open'",
        user.clinic,
      ).n,
      "help",
      "Awaiting response",
    ),
    stat(
      "Clinic providers",
      s.get("SELECT COUNT(*) n FROM providers WHERE clinic=?", user.clinic).n,
      "user",
      "Active directory",
    ),
    stat(
      "Clinic patients",
      s.get(
        "SELECT COUNT(*) n FROM users WHERE clinic=? AND role='patient'",
        user.clinic,
      ).n,
      "activity",
      "Synthetic profiles",
    ),
  ];
  const recordsStats = () => [
    stat("Health records", recordCount, "file", "Accessible documents"),
    stat("Patient profiles", patients.length, "user", "Clinic patients"),
    stat(
      "Authored revisions",
      s.get(
        "SELECT COUNT(*) n FROM record_versions v JOIN records r ON r.id=v.record_id WHERE r.author=?",
        user.id,
      ).n,
      "task",
      "Document versions",
    ),
    stat("Your requests", ownRequests, "help", "Open service requests"),
  ];
  const stats = ["admin", "scheduler"].includes(user.role)
    ? clinicStats()
    : user.role === "records"
      ? recordsStats()
      : careStats;
  const description = ["admin", "scheduler"].includes(user.role)
    ? "Review clinic appointments and service requests."
    : user.role === "records"
      ? "Review authorized documents and patient records."
      : "Review upcoming visits and the tasks that need your attention.";
  return `${title(`Hello, ${first}.`, description, action)}<div class="dashboard-grid"><section class="next-card"><div class="next-top"><span>${icon("calendar")} ${next ? "Next appointment" : "Care overview"}</span></div>${next ? `<h2>${date(next.starts, { weekday: "long", month: "long", day: "numeric" })}</h2><p>${time(next.starts)} UTC · ${e(next.mode)}</p><div class="next-person">${avatar(next.provider, next.color)}<div><strong>${e(next.provider)}</strong><small>${e(next.specialty)}${user.role === "clinician" || user.role === "scheduler" ? ` · ${e(next.patient)}` : ""}</small></div></div><div class="next-bottom">${badge("Confirmed", "green")}${link("/app/appointments", "View appointment", "button on-dark", "arrow")}</div>` : `<h2>${allowedPage(user.role, "appointments") ? "Your schedule is clear." : "Your workspace at a glance."}</h2><p>${allowedPage(user.role, "appointments") ? "There are no upcoming appointments." : "Stay on top of the tasks in your workspace."}</p><div class="next-bottom">${allowedPage(user.role, "appointments") ? link("/app/appointments", "View schedule", "button on-dark", "arrow") : link("/app/" + (allowedPage(user.role, "records") ? "records" : "operations"), "Open workspace", "button on-dark", "arrow")}</div>`}</section><div class="stats-grid">${stats.join("")}</div></div><div class="dashboard-lower">${
    allowedPage(user.role, "appointments")
      ? card(
          "Upcoming appointments",
          upcoming.length
            ? upcoming
                .slice(0, 3)
                .map((a) => appointmentRow(a))
                .join("")
            : empty(
                "Your schedule is clear",
                "Upcoming visits will appear here.",
              ),
          link("/app/appointments", "View all", "text-link", "arrow"),
        )
      : card(
          "Workspace activity",
          `<p class="muted">${user.role === "admin" ? "Review operations and security events." : "Access authorized patient records."}</p>`,
          link(
            "/app/" + (user.role === "admin" ? "operations" : "records"),
            "Open",
            "text-link",
            "arrow",
          ),
        )
  }${
    allowedPage(user.role, "tasks")
      ? card(
          "Care plan",
          tasks.length
            ? tasks
                .slice(0, 4)
                .map(
                  (t) =>
                    `<div class="task-mini"><span class="mini-check">${icon("task", 18)}</span><div><strong>${e(t.title)}</strong><small>Due ${date(t.due)}</small></div></div>`,
                )
                .join("")
            : empty(
                "All caught up",
                "New care tasks will appear here.",
                "task",
              ),
          link("/app/tasks", "View plan", "text-link", "arrow"),
        )
      : card(
          "Need a hand?",
          `<p class="muted">Submit a service request to the clinic team.</p>${link("/app/support", "Contact support", "button secondary", "help")}`,
        )
  }</div>`;
}
export function providers(s, user, csrf, url) {
  const query = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  const all = s.all(
    "SELECT * FROM providers WHERE clinic=? ORDER BY name",
    user.clinic,
  );
  const list = all.filter((p) =>
    `${p.name} ${p.specialty}`.toLowerCase().includes(query.toLowerCase()),
  );
  const selected = list.find((p) => p.id === url.searchParams.get("provider"));
  const slots = selected
    ? s.all(
        "SELECT * FROM slots WHERE provider_id=? AND starts>? AND id NOT IN (SELECT slot_id FROM appointments WHERE status='Booked') ORDER BY starts LIMIT 28",
        selected.id,
        now(),
      )
    : [];
  const patients = s
    .patientIds(user)
    .map((id) => [id, s.get("SELECT name FROM users WHERE id=?", id).name]);
  return `${title("Find your next appointment", "Choose a provider and a time that works for you.")}<form class="search-form" method="get" action="/app/providers"><label class="sr-only" for="provider-search">Search providers</label>${icon("search")}<input id="provider-search" name="q" value="${e(query)}" placeholder="Search by name or specialty" maxlength="100"><button class="button secondary">Search</button></form><div class="provider-grid">${list.map((p) => `<article class="provider-card">${avatar(p.name, p.color)}<div class="provider-body"><h2>${e(p.name)}</h2><p class="provider-specialty">${e(p.specialty)} <span aria-hidden="true">/</span> Northwood Clinic</p></div>${link("/app/providers?provider=" + encodeURIComponent(p.id), "View availability", "button secondary provider-availability", "arrow")}</article>`).join("") || empty("No providers found", "Try a different specialty or name.", "search")}</div>${
    selected
      ? card(
          `Book with ${selected.name}`,
          `<p class="muted">Choose from the next available times. All times are UTC.</p>${
            slots.length
              ? form(
                  csrf,
                  "book",
                  `${user.role === "scheduler" ? select("patient", "Patient", patients) : ""}${select(
                    "id",
                    "Appointment time",
                    slots.map((slot) => [
                      slot.id,
                      `${date(slot.starts, { weekday: "short", month: "short", day: "numeric" })} · ${time(slot.starts)} UTC`,
                    ]),
                  )}${select("mode", "Visit type", [
                    ["In person", "In person"],
                    ["Video", "Video consultation"],
                  ])}${input("reason", "Reason for visit", "e.g. Routine follow-up", "", "text", 300)}${btn("Confirm appointment", "button primary", "calendar")}`,
                  "form-grid",
                )
              : empty(
                  "No appointments available",
                  "You can join the waitlist where available.",
                )
          }${user.role === "patient" ? form(csrf, "waitlist", hidden("id", selected.id) + btn("Join waitlist", "button secondary"), "inline-form") : ""}`,
        )
      : ""
  }`;
}
export function appointments(s, user, csrf) {
  const rows = s.appointments(user);
  const canEdit = ["patient", "scheduler"].includes(user.role);
  return `${title("Appointments", "Manage scheduled visits and review appointment history.", canEdit ? link("/app/providers", "Book appointment", "button primary", "plus") : "")}${card(
    "Upcoming visits",
    rows
      .filter((r) => r.status === "Booked")
      .map(
        (a) =>
          `<div class="appointment-item">${appointmentRow(a)}<div class="appointment-details"><p><strong>${e(a.reason)}</strong>${user.role === "clinician" || user.role === "scheduler" ? ` · Patient: ${e(a.patient)}` : ""}</p><div class="inline-actions">${a.mode === "Video" && ["patient", "clinician"].includes(user.role) ? link("/app/consultation/" + encodeURIComponent(a.id), "Waiting room", "button secondary", "video") : ""}${canEdit ? form(csrf, "cancel", hidden("id", a.id) + hidden("version", a.version) + btn("Cancel visit", "button danger subtle"), "confirm-form") : ""}${user.role === "clinician" && a.starts <= now() ? form(csrf, "complete", hidden("id", a.id) + hidden("version", a.version) + btn("Mark completed", "button secondary", "check")) : ""}</div></div>${
            canEdit
              ? `<details><summary>Reschedule appointment</summary>${form(
                  csrf,
                  "reschedule",
                  hidden("id", a.id) +
                    hidden("version", a.version) +
                    select(
                      "slot",
                      "New appointment time",
                      s
                        .all(
                          "SELECT * FROM slots WHERE provider_id=? AND starts>? AND id NOT IN (SELECT slot_id FROM appointments WHERE status='Booked') ORDER BY starts LIMIT 28",
                          a.provider_id,
                          now(),
                        )
                        .map((x) => [
                          x.id,
                          `${date(x.starts)} · ${time(x.starts)} UTC`,
                        ]),
                    ) +
                    btn("Save new time", "button secondary"),
                  "form-grid",
                )}</details>`
              : ""
          }</div>`,
      )
      .join("") ||
      empty("No upcoming visits", "Your bookings will appear here."),
  )}${card(
    "Appointment history",
    rows
      .filter((r) => r.status !== "Booked")
      .map((a) => appointmentRow(a))
      .join("") ||
      empty("No past visits", "Completed and cancelled visits appear here."),
  )}${
    user.role === "patient"
      ? card(
          "Waitlist",
          s
            .all(
              "SELECT w.*,p.name FROM waitlist w JOIN providers p ON p.id=w.provider_id WHERE patient_id=?",
              user.id,
            )
            .map(
              (w) =>
                `<div class="list-row"><div><strong>${e(w.name)}</strong><small>Joined ${date(w.created)}</small></div>${form(csrf, "leave-waitlist", hidden("id", w.id) + btn("Leave waitlist", "button secondary"))}</div>`,
            )
            .join("") ||
            empty(
              "No waitlist entries",
              "Join a provider’s waitlist from Find care.",
            ),
        )
      : ""
  }`;
}
function attachmentPanel(s, user, csrf, kind, id, writable) {
  const rows = s.all(
    "SELECT id,name,size,status FROM attachments WHERE kind=? AND target_id=? AND (status='Clean' OR uploader=?) ORDER BY created",
    kind,
    id,
    user.id,
  );
  return `<div class="attachment-panel">${rows.map((row) => `<div class="attachment-item" data-scan="${e(row.status)}">${icon("file", 17)}${row.status === "Clean" ? `<a href="/app/attachment/${e(row.id)}">${e(row.name)}</a>` : `<span>${e(row.name)}</span>`}<small>${e(row.status)}</small>${row.status === "Rejected" ? "<p>Blocked by the scanner. The file was discarded. Choose a different file.</p>" : row.status !== "Clean" ? "<p>Quarantined. No one can download this file until it passes scanning.</p>" : ""}${writable && ["Pending", "Scanning"].includes(row.status) ? `<button class="text-link attachment-retry" type="button" data-csrf="${e(csrf)}" data-id="${e(row.id)}">Retry scan</button>` : ""}</div>`).join("")}${writable ? `<details class="attachment-details"><summary>Attach a file</summary><form class="attachment-upload" data-csrf="${e(csrf)}" data-kind="${e(kind)}" data-target="${e(id)}"><label>PDF, PNG, JPEG or text (2 MB max)<input type="file" accept=".pdf,.png,.jpg,.jpeg,.txt" required></label><button class="button secondary" type="submit">${icon("plus", 16)} Upload for scanning</button><p class="attachment-status" role="status"></p></form></details>` : ""}</div>`;
}
export function messages(s, user, csrf, url) {
  const contacts = s.contacts(user);
  const selected =
    contacts.find((c) => c.id === url.searchParams.get("with")) ?? contacts[0];
  const messages = selected
    ? s
        .all(
          "SELECT * FROM messages WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?) ORDER BY created DESC LIMIT 100",
          user.id,
          selected.id,
          selected.id,
          user.id,
        )
        .reverse()
    : [];
  const unread = selected
    ? messages.some((m) => m.sender === selected.id && !m.read_at)
    : false;
  return `${title("Messages", "Connect with your care team in your workspace.")}<div class="message-layout"><section class="card contact-list"><h2>Conversations</h2>${contacts.map((c) => `<a class="contact ${c.id === selected?.id ? "chosen" : ""}" href="/app/messages?with=${encodeURIComponent(c.id)}">${avatar(c.name)}<span><strong>${e(c.name)}</strong><small>${e(roles[c.role])}</small></span>${icon("chevron", 16)}</a>`).join("") || empty("No conversations", "A booking creates a care connection.", "message")}</section><section class="card conversation">${selected ? `<div class="conversation-head">${avatar(selected.name)}<div><h2>${e(selected.name)}</h2><small>${e(roles[selected.role])}</small></div>${unread ? form(csrf, "read", hidden("id", selected.id) + btn("Mark read", "button secondary")) : ""}</div><div class="message-stream">${messages.map((m) => `<div class="bubble ${m.sender === user.id ? "outgoing" : ""}"><p>${e(m.body)}</p><small>${date(m.created, { month: "short", day: "numeric" })} · ${time(m.created)}${m.sender === user.id ? " · " + (m.read_at ? "Read" : "Sent") : ""}</small>${attachmentPanel(s, user, csrf, "message", m.id, m.sender === user.id)}</div>`).join("") || empty("Start the conversation", "Send a message to your care team.", "message")}</div>${form(csrf, "message", hidden("id", selected.id) + area("body", "Your message", "Write a message…", "", 2000) + btn("Send message", "button primary", "arrow"), "message-compose")}` : empty("Choose a conversation", "Your authorized contacts will appear here.", "message")}</section></div>`;
}
const patientOptions = (s, user) =>
  s
    .patientIds(user)
    .map((id) => [id, s.get("SELECT name FROM users WHERE id=?", id).name]);
export function records(s, user, csrf) {
  const ids = s.patientIds(user).filter((id) => s.canRecord(user, id));
  const records = ids.flatMap((id) =>
    s.all(
      "SELECT r.*,u.name author_name FROM records r JOIN users u ON u.id=r.author WHERE patient_id=? ORDER BY created DESC",
      id,
    ),
  );
  const editable =
    ["patient", "clinician", "records"].includes(user.role) && ids.length;
  return `${title("Health records", "View authorized documents and visit notes.")} ${card("Your documents", records.map((r) => `<article class="record"><div class="list-row"><span class="file-icon">${icon("file", 24)}</span><div><strong>${e(r.title)}</strong><small>${e(r.category)} · ${date(r.created)} · Version ${r.version}</small></div>${link("/app/export/" + encodeURIComponent(r.id), "Export", "button secondary", "download")}</div><details><summary>Read record</summary><p class="record-content">${e(r.content)}</p><small>Author: ${e(r.author_name)}</small>${attachmentPanel(s, user, csrf, "record", r.id, r.author === user.id)}${r.author === user.id ? form(csrf, "record-edit", hidden("id", r.id) + hidden("version", r.version) + input("title", "Title", "Record title", r.title) + area("content", "Record text", "Enter synthetic record text", r.content, 12000) + btn("Save revision", "button primary"), "form-grid") : ""}</details></article>`).join("") || empty("No accessible records", "Shared documents and visit notes appear here.", "file"))}${editable ? card(user.role === "clinician" ? "Create visit note" : "Add a synthetic document", form(csrf, "record", `${user.role !== "patient" ? select("patient", "Patient", patientOptions(s, user)) : ""}${input("title", "Document title", "e.g. Visit summary")}<label>Import synthetic text (optional)<input type="file" id="record-import" accept=".txt,text/plain" aria-describedby="import-status"><small id="import-status" role="status">Up to 12,000 UTF-8 characters. Only text is copied. The original file stays on your device.</small></label>${area("content", "Document text", "Enter synthetic text only. Never enter real patient information.", "", 12000)}${btn("Save record", "button primary", "plus")}`, "form-grid")) : ""}`;
}
export function tasks(s, user, csrf) {
  const ids = s.patientIds(user);
  const tasks = ids.flatMap((id) =>
    s.all(
      "SELECT t.*,u.name patient FROM tasks t JOIN users u ON u.id=t.patient_id WHERE patient_id=? ORDER BY done,due",
      id,
    ),
  );
  return `${title("Care plan", "Keep track of clinician-authored next steps.")} ${card("Care tasks", tasks.map((t) => `<div class="list-row task-row"><span class="task-status ${t.done ? "done" : ""}">${icon(t.done ? "check" : "task", 22)}</span><div><strong>${e(t.title)}</strong><small>Due ${date(t.due)}${user.role === "clinician" ? ` · ${e(t.patient)}` : ""}</small></div>${badge(t.done ? "Completed" : "Open", t.done ? "green" : "")}${user.role === "patient" ? form(csrf, "task-toggle", hidden("id", t.id) + hidden("version", t.version) + btn(t.done ? "Reopen" : "Mark complete", "button secondary")) : ""}</div>`).join("") || empty("No care tasks", "Your care team can add follow-up tasks.", "task"))}${user.role === "clinician" && ids.length ? card("Add follow-up task", form(csrf, "task", select("patient", "Patient", patientOptions(s, user)) + input("title", "Task", "e.g. Prepare for follow-up", "", "text", 180) + input("due", "Due date", "", now().slice(0, 10), "date") + btn("Add task", "button primary", "plus"), "form-grid")) : ""}`;
}
export function sharing(s, user, csrf) {
  const patient = user.role === "patient";
  const grants = patient
    ? s.all(
        "SELECT g.*,u.name FROM grants g JOIN users u ON u.id=g.caregiver_id WHERE patient_id=?",
        user.id,
      )
    : s.all(
        "SELECT g.*,u.name FROM grants g JOIN users u ON u.id=g.patient_id WHERE caregiver_id=?",
        user.id,
      );
  return `${title("Care circle", "Manage time-limited access to care information.")} ${card(patient ? "Caregiver access" : "Shared access", grants.map((g) => `<div class="list-row">${avatar(g.name)}<div><strong>${e(g.name)}</strong><small>${g.revoked ? "Access revoked" : `Expires ${date(g.expires)}`}</small></div>${badge(!g.revoked && g.expires > now() ? "Active" : "Inactive", !g.revoked && g.expires > now() ? "green" : "")}${patient && !g.revoked ? form(csrf, "revoke", hidden("id", g.id) + btn("Revoke access", "button danger subtle"), "confirm-form") : ""}</div>`).join("") || empty("No shared access", "Caregiver grants appear here.", "shield"))}${
    patient
      ? card(
          "Grant caregiver access",
          form(
            csrf,
            "grant",
            select(
              "id",
              "Caregiver",
              s
                .all(
                  "SELECT id,name FROM users WHERE role=? AND clinic=?",
                  "caregiver",
                  user.clinic,
                )
                .map((u) => [u.id, u.name]),
            ) +
              select(
                "days",
                "Access duration",
                [
                  ["7", "7 days"],
                  ["30", "30 days"],
                  ["90", "90 days"],
                ],
                "30",
              ) +
              btn("Grant access", "button primary", "shield"),
            "form-grid",
          ),
        )
      : ""
  }`;
}
const notificationLabels = {
  "appointment.booked": "An appointment was booked.",
  "appointment.cancelled": "An appointment was cancelled.",
  "appointment.completed": "An appointment was completed.",
  "appointment.rescheduled": "An appointment time changed.",
  "appointment.reminder": "An appointment is coming up within 24 hours.",
  "waitlist.available": "A slot may be available with a waitlisted provider.",
  "message.new": "You have a new care message.",
  "record.new": "A health record was added.",
  "record.updated": "A health record was revised.",
  "task.new": "A follow-up task was added.",
  "task.reminder": "A care task is due soon.",
  "sharing.granted": "Caregiver access was granted.",
  "sharing.revoked": "Caregiver access was revoked.",
  "support.new": "A new service request needs review.",
  "support.resolved": "Your service request was resolved.",
};
export function notifications(s, user, csrf) {
  const rows = s.all(
    "SELECT event,created,read_at FROM notifications WHERE recipient=? ORDER BY created DESC LIMIT 100",
    user.id,
  );
  return `${title("Notifications", "Review your appointment, care and account activity.")}${card("Recent updates", rows.map((row) => `<div class="list-row"><span class="file-icon">${icon("bell", 19)}</span><div><strong>${e(notificationLabels[row.event] ?? "Workspace update.")}</strong><small>${date(row.created)} ${time(row.created)} UTC</small></div>${row.read_at ? "" : badge("Unread", "green")}</div>`).join("") || empty("All caught up", "New workspace notifications appear here.", "bell"), rows.some((row) => !row.read_at) ? form(csrf, "notifications-read", btn("Mark all read", "button secondary", "check")) : "")}`;
}
function roomSchedule(s, user, csrf) {
  const rooms = s.all(
    "SELECT id,name FROM rooms WHERE clinic=? ORDER BY name",
    user.clinic,
  );
  const visits = s
    .appointments(user)
    .filter(
      (a) =>
        a.status === "Booked" && a.mode === "In person" && a.starts > now(),
    );
  return card(
    "Clinic room schedule",
    visits
      .map((visit) => {
        const assignment = s.get(
          "SELECT room_id FROM room_assignments WHERE appointment_id=?",
          visit.id,
        );
        return `<div class="appointment-item">${appointmentRow(visit)}<details><summary>${assignment ? "Change assigned room" : "Assign a consultation room"}</summary>${form(
          csrf,
          "assign-room",
          hidden("id", visit.id) +
            hidden("version", visit.version) +
            select(
              "room",
              "Consultation room",
              rooms.map((room) => [room.id, room.name]),
              assignment?.room_id ?? "",
            ) +
            btn("Save room", "button primary"),
          "form-grid",
        )}${assignment ? form(csrf, "release-room", hidden("id", visit.id) + hidden("version", visit.version) + btn("Release room", "button secondary"), "inline-form") : ""}</details></div>`;
      })
      .join("") ||
      empty(
        "No in-person appointments",
        "Booked in-person visits will appear here.",
      ),
  );
}
function clinicConsent(s, user) {
  const grants = s.all(
    "SELECT g.*,p.name patient,c.name caregiver FROM grants g JOIN users p ON p.id=g.patient_id JOIN users c ON c.id=g.caregiver_id WHERE p.clinic=? AND c.clinic=? ORDER BY g.expires DESC",
    user.clinic,
    user.clinic,
  );
  return card(
    "Consent review",
    grants
      .map(
        (g) =>
          `<div class="list-row"><div><strong>${e(g.patient)} · ${e(g.caregiver)}</strong><small>Expires ${date(g.expires)}</small></div>${badge(!g.revoked && g.expires > now() ? "Active" : "Inactive", !g.revoked && g.expires > now() ? "green" : "")}</div>`,
      )
      .join("") ||
      empty(
        "No sharing grants",
        "Patient-managed caregiver access appears here.",
        "shield",
      ),
  );
}
function accountControls(s, user, csrf) {
  const accounts = s.all(
    `SELECT u.id,u.name,u.role,x.reason,x.expires,p.specialty,a.requested
       FROM users u
       LEFT JOIN suspensions x ON x.user_id=u.id
       LEFT JOIN suspension_appeals a ON a.user_id=u.id
       LEFT JOIN providers p ON p.user_id=u.id AND p.clinic=u.clinic
       WHERE u.clinic=? AND u.role<>'admin' ORDER BY u.name`,
    user.clinic,
  );
  return card(
    "Account access",
    `<div id="people" class="people">
      <label>Find a person<input type="search" placeholder="Name or specialty"></label>
      <div class="people-filters" role="group" aria-label="Filter accounts">
        ${[
          ["", "All"],
          ["clinician", "Doctors"],
          ["patient", "Patients"],
          ["suspended", "Suspended"],
        ]
          .map(
            ([value, label]) =>
              `<button class="button secondary small" type="button" data-filter="${value}" aria-pressed="${value === ""}">${label}</button>`,
          )
          .join("")}
      </div>
      <p aria-live="polite" class="muted">${accounts.length} accounts</p>
    </div>` +
      (accounts
        .map(
          (account) =>
            `<div class="appointment-item" data-role="${e(account.role)}" data-suspended="${Boolean(account.expires && account.expires > now())}"><div class="list-row">${avatar(account.name)}<div><strong>${e(account.name)}</strong><small>${e(roles[account.role])}${account.specialty ? ` ? ${e(account.specialty)}` : ""}</small></div>${badge(account.expires && account.expires > now() ? "Suspended" : "Active", account.expires && account.expires > now() ? "" : "green")}</div>${
              account.expires && account.expires > now()
                ? `${account.requested ? badge("Review requested", "") : ""}<p class="muted">${e(account.reason)} · Until ${date(account.expires)}</p>${form(csrf, "reinstate-account", hidden("id", account.id) + btn("Reinstate access", "button secondary"), "inline-form")}`
                : `<details><summary>Suspend access</summary>${form(
                    csrf,
                    "suspend-account",
                    hidden("id", account.id) +
                      select("days", "Duration", [
                        ["1", "1 day"],
                        ["7", "7 days"],
                        ["30", "30 days"],
                      ]) +
                      input(
                        "reason",
                        "Reason",
                        "Reason for temporary suspension",
                        "",
                        "text",
                        300,
                      ) +
                      btn("Suspend account", "button danger subtle"),
                    "form-grid confirm-form",
                  )}</details>`
            }</div>`,
        )
        .join("") ||
        empty("No managed accounts", "Clinic accounts appear here.")),
  );
}
export function operations(s, user, csrf) {
  const counts = s.all(
    "SELECT a.status,COUNT(*) n FROM appointments a JOIN users u ON u.id=a.patient_id WHERE u.clinic=? GROUP BY a.status",
    user.clinic,
  );
  const requests = s.all(
    "SELECT r.*,u.name FROM requests r JOIN users u ON u.id=r.user_id WHERE u.clinic=? ORDER BY r.created DESC LIMIT 100",
    user.clinic,
  );
  return `${title("Clinic operations", "Review appointment activity and service requests.")}<div class="stat-row">${["Booked", "Completed", "Cancelled"].map((status) => stat(status, counts.find((r) => r.status === status)?.n ?? 0, "calendar", "Clinic appointments")).join("")}</div>${card("Service requests", requests.map((r) => `<div class="list-row"><div><strong>${e(r.subject)}</strong><small>${e(r.name)} · ${date(r.created)}</small><p>${e(r.body)}</p></div>${badge(r.status, r.status === "Resolved" ? "green" : "")}${r.status === "Open" ? form(csrf, "resolve", hidden("id", r.id) + btn("Resolve", "button secondary", "check")) : ""}</div>`).join("") || empty("No service requests", "New requests appear here.", "help"))}${user.role === "scheduler" ? roomSchedule(s, user, csrf) : ""}${clinicConsent(s, user)}${
    user.role === "admin"
      ? card(
          "Invite an account",
          form(
            csrf,
            "invite",
            input("name", "Full name", "e.g. Synthetic Patient") +
              input(
                "email",
                "Invited email address",
                "e.g. patient3@example.invalid",
                "",
                "email",
                254,
              ) +
              select("role", "Role", [
                ["patient", "Patient"],
                ["caregiver", "Caregiver"],
              ]) +
              btn("Send invitation", "button primary", "arrow"),
            "form-grid",
          ),
        ) + accountControls(s, user, csrf)
      : ""
  }`;
}
export function audit(s, user) {
  return `${title("Audit history", "Review recorded workspace activity.")} ${card(
    "Recent events",
    `<div class="table-scroll"><table><thead><tr><th>Event</th><th>Actor</th><th>Subject</th><th>Time (UTC)</th></tr></thead><tbody>${s
      .all(
        "SELECT a.actor,a.action,a.subject,a.created FROM audit a LEFT JOIN users u ON u.id=a.actor LEFT JOIN users subject_user ON subject_user.id=a.subject WHERE u.clinic=? OR a.actor='system' AND (a.subject=? OR subject_user.clinic=?) ORDER BY a.seq DESC LIMIT 100",
        user.clinic,
        user.clinic,
        user.clinic,
      )
      .map(
        (a) =>
          `<tr><td>${e(a.action)}</td><td>${e(a.actor)}</td><td>${e(a.subject)}</td><td>${date(a.created)} ${time(a.created)}</td></tr>`,
      )
      .join("")}</tbody></table></div>`,
  )}`;
}
export function support(s, user, csrf) {
  return `${title("Support", "Send a service request to the clinic team.")} ${card("New request", form(csrf, "request", input("subject", "Subject", "e.g. Appointment question") + area("body", "Details", "Describe the issue without real health information.") + btn("Submit request", "button primary", "arrow"), "form-grid"))}${card(
    "Your requests",
    s
      .all(
        "SELECT * FROM requests WHERE user_id=? ORDER BY created DESC",
        user.id,
      )
      .map(
        (r) =>
          `<div class="list-row"><div><strong>${e(r.subject)}</strong><small>${date(r.created)}</small><p>${e(r.body)}</p></div>${badge(r.status, r.status === "Resolved" ? "green" : "")}</div>`,
      )
      .join("") ||
      empty("No requests yet", "Your requests will appear here.", "help"),
  )}`;
}
export function profile(s, user, csrf) {
  const p = s.get("SELECT * FROM profiles WHERE user_id=?", user.id);
  return `${title("Settings", "Manage your demo profile and preferences.")} ${card("Profile", `<div class="profile-identity">${avatar(user.name)}<div><h3>${e(user.name)}</h3><p class="muted">${e(user.email)} · ${e(roles[user.role])}</p></div></div>${form(csrf, "profile", (user.role === "clinician" ? input("display_name", "Professional name", "Name shown to patients", user.name, "text", 80) : "") + input("phone", "Demo contact number", "e.g. +1 555 0100", p?.phone ?? "", "tel", 40, false) + input("timezone", "Preferred timezone", "e.g. Asia/Karachi", p?.timezone ?? "UTC", "text", 80) + btn("Save profile", "button primary"), "form-grid")}`)}${card("Appearance", `<p class="muted">Pull the cord or press the switch to change themes.</p><button type="button" class="button secondary" id="device-theme">Use device theme</button>`)}${user.role === "patient" ? card("Data export", `<p class="muted">Download the account information you own in a JSON file.</p>${link("/app/export-account", "Export my data", "button secondary", "download")}`) : ""}${card("Session", `<p class="muted">Sign out to end this workspace session.</p>${form(csrf, "logout", btn("Sign out", "button secondary", "logout"))}`)}`;
}
export function consultation(s, user, csrf, a) {
  const room = s.get("SELECT * FROM consultation WHERE appointment_id=?", a.id);
  return `${title("Waiting room", `${a.provider} · ${date(a.starts)} · ${time(a.starts)} UTC`, link("/app/appointments", "Back to appointments", "button secondary"))}${card("Consultation status", `<div id="call-room" data-id="${e(a.id)}" data-role="${e(user.role)}" data-csrf="${e(csrf)}"><div class="video-grid"><div class="video-preview"><video id="local-video" autoplay muted playsinline hidden></video><div id="video-placeholder">${icon("video", 42)}<p>Your camera preview</p></div></div><div class="video-preview remote-preview"><video id="remote-video" autoplay playsinline hidden></video><div id="remote-placeholder">${icon("user", 42)}<p>Other participant</p></div></div></div><p id="media-status" role="status" class="muted">Confirm readiness before starting a local peer-to-peer call. Camera and microphone permission are requested when you connect.</p><div class="inline-actions">${room?.ended ? "" : `<button id="camera-toggle" class="button secondary" type="button">${icon("video")} Enable camera</button>${form(csrf, "join", hidden("id", a.id) + btn("Confirm readiness", "button primary", "check"))}<button id="connect-call" class="button primary" type="button">${icon("video")} ${user.role === "clinician" ? "Start call" : "Connect to call"}</button>`}${room && !room.ended ? form(csrf, "end", hidden("id", a.id) + btn("End consultation", "button danger subtle")) : ""}</div><div class="list-row"><div><strong>Patient</strong><small>Waiting room</small></div><span id="patient-ready">${badge(room?.patient_ready ? "Ready" : "Waiting", room?.patient_ready ? "green" : "")}</span></div><div class="list-row"><div><strong>Clinician</strong><small>Waiting room</small></div><span id="clinician-ready">${badge(room?.clinician_ready ? "Ready" : "Waiting", room?.clinician_ready ? "green" : "")}</span></div>${room?.ended ? '<p class="notice">This consultation has ended.</p>' : ""}<p class="muted">Local-network demonstration. Remote networks may require a secure TURN relay.</p></div>`)}`;
}
export function errorPage(status, message, back = "/") {
  if (status === 404)
    return `<div class="hospital missing">
    <header class="hospital-nav"><a href="/" aria-label="Careplank home">${logo}</a>${themeSwitch}</header>
    <main id="main">
      <div class="missing-sign" aria-hidden="true">4<img src="/images/reception.webp" alt="" width="220" height="220">4</div>
      <h1><span class="sr-only">404 </span>Page not found</h1>
      <p>${e(message)} Check the address or return to ${back.startsWith("/app/") ? "your workspace" : "the homepage"}.</p>
      ${link(back, back.startsWith("/app/") ? "Return to workspace" : "Back to home", "explore", "arrow")}
    </main></div>`;
  return `<main id="main" class="error-page"><a href="/">${logo}</a><p class="eyebrow">${status}</p><h1>${status === 403 ? "Access unavailable" : status === 409 ? "Something changed" : "We couldn’t complete that request."}</h1><p>${e(message)}</p>${link(back, "Go back", "button primary", "arrow")}</main>`;
}

export const recoveryTitles = {
  "forgot-password": "Forgot password?",
  "reset-password": "Reset your password",
  "resend-invitation": "Resend invitation",
};
export function recoveryPage(csrf, action, widget, error = "") {
  const reset = action === "reset-password";
  const invite = action === "resend-invitation";
  const hint = reset
    ? "If your account is eligible, enter the code sent to your email in this browser. It expires in 10 minutes."
    : invite
      ? "Enter the email your clinic invited. If the invitation has expired, ask your clinic for a new one."
      : "Enter your account email to request a one-time password reset code.";
  const fields = reset
    ? `<label>Reset code<input class="code-input" name="code" inputmode="numeric" autocomplete="one-time-code" placeholder="000000" pattern="[0-9]{6}" maxlength="6" required></label>${newPasswordField()}`
    : `<label>Email address<input name="email" type="email" placeholder="name@example.com" autocomplete="email" maxlength="254" required></label>`;
  const submit = reset
    ? "Update password"
    : invite
      ? "Resend invitation"
      : "Send reset code";
  return `<div class="login-page">${authAside}<main id="main" class="login-main"><a class="text-link auth-back" href="${invite ? "/signup" : "/login"}">← ${invite ? "Sign up" : "Sign in"}</a>
    <h1>${recoveryTitles[action]}</h1><p class="muted">${hint}</p>${authError(error)}
    ${form(csrf, action, honeypot + fields + captchaField(widget, action.replaceAll("-", "_")) + btn(submit, "button primary", "arrow"), "form-grid login-form")}
    ${reset ? '<p class="auth-switch">No email after a minute? <a href="/forgot-password">Request another code</a></p>' : ""}${authFooter}</main></div>`;
}
