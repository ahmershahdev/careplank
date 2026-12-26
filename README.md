# Careplank

**Healthcare appointments and care coordination**

Privacy-aware mobile coordination of appointments, shared records and communication using synthetic patient data. The platform supports workflows and does not make clinical decisions.

![Careplank mark](public/favicon.svg)

> Status: running synthetic-data web demonstration. The current implementation includes the patient, caregiver, clinician, scheduler, records and administrator workspaces. The original enterprise roadmap remains available for future native and production integration work.

## Quick start

Requirements: Node.js 22.24.0 or newer in the supported Node.js 22 LTS line, and npm.

```sh
npm ci
npm start
```

Open **http://127.0.0.1:3000** and choose a synthetic workspace. The SQLite database is initialized automatically in `runtime/`; no external API or credentials are required for the local demo.

```sh
npm run check
npm test
npm run test:coverage
npx playwright install chromium firefox webkit
npm run test:e2e
npm run test:browser-coverage
npm run test:load
npm run test:release
```

The implementation uses Node's built-in SQLite driver, server-rendered HTML, responsive CSS, and browser JavaScript. The interface uses self-hosted Manrope, a miniature hospital illustration, themed dropdowns, and light, dark and system palettes. Pull or press the doctor and nurse switch to change themes. Settings can restore the device theme. Password strength is estimated locally with zxcvbn. The back-to-top syringe and pointer effects respect reduced motion.

### Account verification

Use `/login` for email sign-in, `/demo` for synthetic roles, and `/signup` to redeem a clinic invitation. In the demo, choose Administrator, open Clinic operations, and invite a synthetic patient or caregiver with a unique `.invalid` email address. Sign out before redeeming the invitation. Only active invitations can be resent. The password meter is loaded only on signup.

Start recovery at `/forgot-password` and finish at `/reset-password` in the same browser. A successful reset revokes existing sessions and pending login challenges. Sign in again with the new password and a fresh email code. Recovery and invitation resend requests return a generic response, even for unknown addresses.

Configuration is documented in `.env.example`. Local role-based demonstration access works without any external API key. A credential account can be provisioned by supplying `CAREPLANK_ACCOUNT_PASSWORD` and running `npm run provision -- patient`. Sign-in requires its randomly generated six-digit verification code. In the localhost synthetic demo, the email is written to the ignored `runtime/email-outbox/` directory. A live email recipient can be assigned using `CAREPLANK_ACCOUNT_EMAIL` during provisioning, and live email delivery then requires `RESEND_API_KEY` and `RESEND_FROM_EMAIL`.

Local demos use a required checkbox simulation with a two-minute, single-use form token. This tests the workflow without Google or API keys and offers no real bot detection. Legacy local `off` settings also use this simulation. Outside the loopback demo, Google reCAPTCHA is mandatory. Set `RECAPTCHA_MODE` to `v2`, `v3`, or `adaptive` and supply matching site and secret keys. Missing configuration prevents startup. Honeypot, server-side rate limits, CSRF protection, nonce-based CSP, password hashing and the email-code challenge remain active for credentials. Codes expire after ten minutes, are consumed once, and are replaced on resend. Each code permits five attempts. Code proofs use Ed25519 signatures over keyed digests bound to their purpose and expiry. Keep the database-adjacent `.codes.pem` and `.auth.key` files private. Existing challenges require the original keys. Credential and recovery counters persist in SQLite. IP traffic limits are process-local. Only synthetic data belongs in this application.

See [implementation and verification](docs/IMPLEMENTATION.md) for the actual architecture, features, security controls and remaining scope.

For a role-by-role list of checks and outstanding device work, see the [workflow test matrix](docs/QUALITY.md#workflow-test-matrix).

## Interface

| Public website | Patient workspace |
|---|---|
| ![Careplank public homepage on desktop](docs/screenshots/landing-desktop.png) | ![Careplank patient dashboard on desktop](docs/screenshots/dashboard-desktop.png) |
| ![Careplank responsive public homepage on mobile](docs/screenshots/landing-mobile.png) | ![Careplank caregiver dashboard on mobile](docs/screenshots/dashboard-mobile.png) |
| ![Hospital-themed account sign-in with password controls](docs/screenshots/glacier-login.png) | ![One-time email verification screen](docs/screenshots/glacier-verification.png) |

## Maintainer

Created and maintained by [Ahmer Shah](https://ahmershah.dev/). Support contact: [support@ahmershah.dev](mailto:support@ahmershah.dev).

## Local container, scanning and mobile companions

```sh
docker compose up -d --build
npm run test:docker
npm run test:security
```

The application container uses a pinned Node.js 22 Alpine base, minimum patched BusyBox package versions and a non-root runtime. Unused package-manager tooling is removed from the final image. The dedicated synthetic workspace is bound to `http://127.0.0.1:4311`. ClamAV runs on the separate Compose network and exposes its scanner only on loopback port 43310 for local development. Uploaded PDF, PNG, JPEG and UTF-8 text documents are quarantined before scanning. Structural checks reject malformed files before scanning, and a scanner rejection discards the file contents. The local text importer reads plain text into the editor without uploading the original file. Scanner outages leave files unavailable for download until a successful retry. Clinicians can edit their professional name, phone number and time zone in Settings. Administrators can search and filter accounts within their clinic under People. The browser workspace supports generic notifications, appointment reminders, clinic-room assignments, consent review, temporary account suspensions, patient data export and email-code invitations.

An installable Android companion uses the same role workspace through an origin-restricted native WebView. Use JDK 17, Android SDK platform 35 and build-tools 36. Set `ANDROID_HOME` or pass the SDK directory to `scripts/build-android.ps1 -SdkRoot <path>`. The signed local debug APK is written to `android/build/careplank-debug.apk`. For the companions, start the server with `PORT=4310` and `APP_ORIGIN=http://127.0.0.1:4310` in the process environment. An attached authorized Android emulator/device can use `adb reverse tcp:4310 tcp:4310` to reach the local desktop server. The iOS companion source and XcodeGen project specification live in `ios/`; building or simulating iOS requires macOS and Xcode. With XcodeGen and an available iPhone simulator, run `bash scripts/test-ios.sh` from the repository root after installing Node dependencies. Port 4310 must be free. The [simulator checks](https://github.com/ahmershahdev/careplank/actions/runs/51973950752) use synthetic data and simulate a device without enrolled credentials.

See [release verification](docs/RELEASE-VERIFICATION.md) for the measured testing phases and remaining gates. No hosted deployment is configured.

## Enterprise roadmap capabilities

- **Clinic, accounts and scheduling** — Clinic/provider directory, patient profile, consent and caregiver relationship, availability and appointment slots. Booking, reschedule/cancel, waitlists, provider schedule, reminders and race-safe appointment allocation.
- **Secure care communication** — Role-scoped patient/provider messaging, attachments, delivery states, notifications and message access history. Scheduled video consultation using local signaling/media demos, waiting room, consent and session lifecycle.
- **Records, follow-ups and sharing** — Authorized record uploads, document versioning, visit notes with clinician ownership, access grants/expiry. Patient-visible care-plan/task records and reminders entered by authorized staff, caregiver access and document export.
- **Clinic operations and privacy controls** — Clinic staff console, appointment metrics, resource scheduling, service requests, support and consent review. Data retention, revoked sharing, role separation, audit, access history and privacy-conscious reports with synthetic fixtures.
- **Mobile reliability and secure communications** — Device authentication, notifications without sensitive content, secure storage, session revocation and document quarantine. Test secure messaging/reconnect, conflict and double booking, media permission errors, network degradation and consent changes across users.

## Users and technology

Patient, invited caregiver, clinician, clinic scheduler, records administrator, administrator.

The current stack is Node.js, SQLite, HTML, CSS and browser JavaScript. The enterprise roadmap includes React Native/TypeScript, native modules, secure storage, TanStack Query, PostgreSQL, Redis, background queues, Android and iOS.

## Roadmap

| Milestone | Scope |
|---|---|
| [M1](https://github.com/ahmershahdev/careplank/milestones) | Product research, domain architecture and delivery foundation |
| [M2](https://github.com/ahmershahdev/careplank/milestones) | Secure platform, identity and test foundation |
| [M3](https://github.com/ahmershahdev/careplank/milestones) | Clinic, accounts and scheduling |
| [M4](https://github.com/ahmershahdev/careplank/milestones) | Secure care communication |
| [M5](https://github.com/ahmershahdev/careplank/milestones) | Records, follow-ups and sharing |
| [M6](https://github.com/ahmershahdev/careplank/milestones) | Clinic operations and privacy controls |
| [M7](https://github.com/ahmershahdev/careplank/milestones) | Mobile reliability and secure communications |
| [M8](https://github.com/ahmershahdev/careplank/milestones) | Design excellence, security and operational resilience |
| [M9](https://github.com/ahmershahdev/careplank/milestones) | Full branch coverage, E2E, concurrent users and stress repair |
| [M10](https://github.com/ahmershahdev/careplank/milestones) | Release validation, portfolio documentation and wiki |

- [Detailed roadmap](docs/ROADMAP.md)
- [GitHub milestones](https://github.com/ahmershahdev/careplank/milestones)
- [Implementation issues](https://github.com/ahmershahdev/careplank/issues)
- [Architecture and logical ERD](docs/ARCHITECTURE.md)
- [Security engineering](docs/SECURITY-ENGINEERING.md)
- [100% branch coverage, multi-user and stress verification](docs/QUALITY.md)
- [Product design, accessibility and discoverability](docs/DESIGN.md)
- [Wiki](https://github.com/ahmershahdev/careplank/wiki) · [Wiki publication source](docs/wiki/README.md)

## Local development

`npm run dev` watches the server source. `npm test` runs isolated HTTP integration tests with in-memory databases. `npm run test:e2e` starts an isolated browser-test server. A Dockerfile is included for a container build with separately configured HTTPS origin and provisioned synthetic accounts.

## Contributing and license


[Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Security policy](SECURITY.md) · [Apache-2.0](LICENSE)
