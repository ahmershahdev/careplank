# Current implementation

Careplank runs as a responsive synthetic-data web application. The original roadmap in this repository describes a larger enterprise and native-mobile delivery program. This document describes the implementation in the working tree.

## Architecture

```mermaid
flowchart LR
  A[Public website / role workspace / installable web shell] --> B[Node HTTP server]
  B --> C[Session, CSRF, origin, quotas and routing]
  C --> D[Role and object authorization]
  D --> E[SQLite transactions and prepared statements]
  E --> F[Persistent local database]
  E --> G[Audit hash chain and mutation deduplication]
```

```mermaid
erDiagram
  USER ||--o{ SESSION : authenticates
  USER ||--o| CREDENTIAL : owns
  USER ||--o{ APPOINTMENT : books
  PROVIDER ||--o{ SLOT : offers
  SLOT ||--o{ APPOINTMENT : schedules
  USER ||--o{ MESSAGE : participates
  USER ||--o{ RECORD : owns
  RECORD ||--o{ RECORD_VERSION : retains
  USER ||--o{ TASK : follows
  USER ||--o{ GRANT : shares
  APPOINTMENT ||--o| CONSULTATION : uses
```

## Implemented workflow matrix

| Role | Available operations |
|---|---|
| Patient | Browse providers, book/reschedule/cancel, waitlist, messages, scanned attachments, record creation and export, task completion, caregiver grants and revocation, waiting room, support, profile, reminders and account export |
| Caregiver | View granted appointments, records and tasks, export granted records, see access expiry, support, profile |
| Clinician | Own schedule, connected-patient messages, clinician-authored notes and revisions, follow-up tasks, local peer-to-peer consultation, completion status, support |
| Scheduler | Clinic patient scheduling, provider availability, room assignments, appointment metrics, consent review and service request resolution |
| Records administrator | Clinic patient document management, revision of authored records and export |
| Administrator | Clinic-level metrics, consent review, email-code account invitations, temporary suspension/reinstatement, service request resolution and clinic-scoped audit history |

The glacier brand mark combines a faceted C-shaped pathway and an ice-blue healthcare cross. The favicon, installed-app icons, social preview and app brand use the same design. The glacier palette combines ice blue, deep navy, and sapphire accents, with a matching dark palette. Manrope is self-hosted under the included Open Font License. Original WebP illustrations depict a fictional hospital, staff and patient. The role workspace uses a navy navigation rail, an emphasized upcoming appointment and a grouped care summary. Select controls have themed, animated pickers where supported by the browser and native-select fallback elsewhere. The footer identifies Ahmer Shah as creator and maintainer and provides the maintainer website and support email.

Design references informing the direction include [Godly's curated gallery](https://godly.design/), the [Awwwards Mobile Excellence guidance](https://www.awwwards.com/mobile-excellence-guidelines.pdf), and [Awwwards progressive web application case studies](https://pwa-book.awwwards.com/chapter-9). The interface uses clear actions, familiar scheduling controls and restrained motion with reduced-motion support.

## Suspension review

An account holder with a password and verified email can request a review while suspended. The login form sends a one-use code. Entering it on the review screen records the request and ends the verification session without granting workspace access. The clinic administrator sees **Review requested** under Operations and can reinstate access or leave the existing suspension in effect. Duplicate requests do not create additional entries. New suspensions and reinstatement clear pending requests and challenges. Maintenance removes expired appeals. The additive `suspension_appeals` table is created automatically and contains only the user ID and request timestamp.

## Security and reliability

- Invitations and account provisioning trim and lowercase email addresses, bound field and label lengths and reject known disposable domains. The small local denylist is illustrative. It cannot detect every disposable address.

- Authenticated mutations require a session-bound random CSRF token and reject cross-site origins. Session cookies are HTTP-only and SameSite, with Secure and HSTS on an HTTPS configured origin. Sessions rotate at login and revoke at logout or password changes, including recovery.
- The HTTPS origin and canonical URL come from configuration. Local demo role selection at `/demo` requires no third-party API key. Password accounts use salted scrypt, generic credential failure messages and an email-code challenge. Random six-digit codes expire after ten minutes, use Ed25519 signatures over purpose-specific keyed digests, allow five incorrect attempts, and are consumed atomically. Resends have a one-minute cooldown and invalidate the earlier code. The Resend provider uses a server-side sending key and idempotency header. The localhost synthetic demo writes codes to an ignored local outbox for development.
- Google reCAPTCHA supports v2, v3 and adaptive fallback. The server checks hostname, challenge age, successful verification, and expected v3 action and score. Google verification is mandatory outside the local demo. Loopback demos use an explicit simulation with short-lived tokens bound to the session and form. The simulation cannot evaluate human behavior. Authentication forms also use a honeypot and retain CSRF and request throttling. Sign-in offers password visibility. Only invitation signup loads the local strength meter. Password resets require a new code in the requesting browser and revoke active sessions.
- The HTTP request boundary restricts methods, request targets, form formats, field count, field names, duplicate fields and request size. Values are validated in the domain, SQL parameters are bound, output is HTML-escaped and attachments are exported as text.
- Every HTML response has a fresh nonce-based CSP. Private pages and redirects use `no-store` and `noindex`. Static assets are fingerprinted and use immutable caching, ETags and gzip/Brotli. Private data is never persisted in the service worker.
- An immediate SQLite transaction and a partial unique index prevent two successful reservations of the same active slot. Optimistic versions prevent stale edits to appointments, tasks and records. Request deduplication preserves mutation results across retries for seven days.
- Rate limits apply per source, account, and mutation scope. HTTP timeouts, connection and header limits bound request resource use. The rate-limit store is process-local, so a multi-instance deployment needs a distributed limiter.
- Record revisions are durable. PDF, PNG, JPEG and UTF-8 text attachments are allowlisted, quarantined in the database, scanned with ClamAV and exposed only after a clean verdict and current object-level authorization. Scanner outages preserve quarantine and support retry. Rejected payloads are removed while review metadata is retained temporarily. Audit events form a hash chain and exclude document and message bodies. A hash chain alone is not independently protected from an attacker with unrestricted database write access.
- The PWA service worker serves an offline message without caching private workspace documents or replaying unsent mutations.
- Local WebRTC media uses a participant-authorized offer/answer exchange only after both parties confirm readiness. Signaling descriptions expire after 30 minutes and are removed upon consultation termination. Remote networks may require TURN infrastructure and additional network testing.

## Remaining roadmap scope

The current application is a local synthetic demonstration. A native Android WebView companion is built, signed and smoke-tested on an Android 11 emulator; the [iOS WKWebView simulator suite](https://github.com/ahmershahdev/careplank/actions/runs/51973950752) passed on iOS 18.5 with simulated device enrollment. The native wrappers reuse the tested responsive workspace while applying platform navigation, permission and device-lock controls. Physical device execution, Swift branch coverage, enrolled-device authentication, native push delivery, external mail and CAPTCHA verification with live credentials, stronger production identity methods, external telehealth relays, distributed PostgreSQL/Redis infrastructure and regulatory assessment remain open. Hosted deployment is excluded. The SQLite snapshot test validates restart and restore. Use `npm run backup -- runtime/snapshot.sqlite` to create a snapshot. Use a new .sqlite filename directly under runtime. The command refuses existing files and nested destinations.

See [local release verification](RELEASE-VERIFICATION.md) for the expanded testing phases, container scanner evidence, native artifacts and coverage boundaries.

Run `npm test` for HTTP validation and `npm run test:e2e` for desktop/mobile Chromium journeys. The tests use isolated in-memory data and exercise the role matrix, race conditions, authorization and request integrity.

## Measured local verification

See [local release verification](RELEASE-VERIFICATION.md) for actual test results, server and browser coverage, Docker/ClamAV recovery, load measurements, clean-install and security scans, and the remaining native-device release gates. Screenshots in `docs/screenshots` come from the Chromium runs. Provider adapters use simulated responses because live credentials were unavailable.
