<p align="center"><img src="public/favicon.svg" width="64" alt=""></p>
<h1 align="center">Careplank</h1>
<p align="center">Appointments, shared records and follow-up care for patients and clinic teams.</p>
<p align="center"><a href="#quick-start">Quick start</a> · <a href="https://github.com/ahmershahdev/careplank/wiki">Wiki</a> · <a href="docs/ARCHITECTURE.md">Architecture</a> · <a href="docs/RELEASE-VERIFICATION.md">Test results</a> · <a href="https://github.com/ahmershahdev/careplank/releases">Releases</a></p>

Follow a visit from booking to follow-up. A patient can choose a clinician,
share a record with a caregiver and track the next task. Clinic staff can
reserve a room, review consent and respond to service requests.

> **Local demo** — Use synthetic data only. Careplank makes no clinical
> decisions. The demo runs locally without external accounts or API keys.

| Public site and scheduling | Patient and clinic workspaces |
| --- | --- |
| [![Hospital illustration and workspace entry](docs/screenshots/welcome.png)](docs/screenshots/welcome.png) | [![Patient overview with the next appointment and care plan](docs/screenshots/overview.png)](docs/screenshots/overview.png) |
| [![Provider directory with availability in dark mode](docs/screenshots/providers.png)](docs/screenshots/providers.png) | [![Clinic operations with appointment counts, requests and consent](docs/screenshots/operations.png)](docs/screenshots/operations.png) |

## Project walkthrough

[Project and screenshots](https://ahmershah.dev/projects/careplank) · [Video tour (6:20)](https://ahmershah.dev/projects/careplank/walkthrough-720.mp4) · [The Last Appointment Slot](https://ahmershah.dev/blogs/careplank-the-last-appointment-slot) · [Case study: One Visit, Six Roles](https://ahmershah.dev/blogs/careplank-case-study-a-clinic-visit)

The video shows v0.1.0-preview.1. For the final test results, see the [v0.1.0 release](https://github.com/ahmershahdev/careplank/releases/tag/v0.1.0).

[Follow a clinic visit](https://github.com/ahmershahdev/careplank/wiki/Clinic-walkthrough) from booking to follow-up. See the [architecture](docs/ARCHITECTURE.md) for the scheduling and authorization rules.

## Quick start

Use Node.js 22.24.0 or a later 22.x release with npm. From the repository root,
run the following commands.

```sh
npm ci
npm start
```

Open [the role picker](http://127.0.0.1:3000/demo) and choose **Patient**.
Open **Find care**, select a clinician and book an available slot. Check
**Appointments** to see the result. Sign out to try another role.

The server creates a SQLite database under `runtime/` on first start.
Use `npm run dev` to restart the server when you edit the source.

### Explore the six roles

| Role | Try this |
| --- | --- |
| Patient | Book a visit, send a message and check the care plan. |
| Caregiver | Review the records a patient has shared with you. |
| Clinician | Open a schedule, add a note and update your profile. |
| Scheduler | Coordinate bookings and available rooms. |
| Records administrator | Review document history and record access. |
| Administrator | Invite a patient, review consent and manage clinic accounts. |

[Local setup](docs/wiki/Local-setup.md) covers invitations, email codes,
recovery, scanner setup and native builds. See
[configuration examples](.env.example) for environment variables.

## Architecture

```mermaid
flowchart LR
    Browser["Browser / PWA"] --> App
    Android["Android WebView"] --> App
    iOS["iOS WKWebView"] --> App
    App["Node.js HTTP server"] --> Identity["Identity and sessions"]
    App --> Clinic["Scheduling, records and messages"]
    App --> Upload["Upload quarantine"]
    Identity --> DB[("SQLite")]
    Clinic --> DB
    Upload --> DB
    Upload --> Scanner["ClamAV"]
    Identity -.-> Outbox["Local email outbox"]
```

### Technology stack

| Responsibility | Implementation | Source |
| --- | --- | --- |
| Pages and routing | Node.js HTTP, HTML, CSS, browser JavaScript | `src/server.js`, `src/views.js`, `public/` |
| Account lifecycle | Node crypto, signed email codes, zxcvbn feedback | `src/auth.js`, `src/codes.js`, `src/invitations.js`, `src/recovery.js` |
| Data and permissions | SQLite via `node:sqlite`, transactions and constraints | `src/store.js` |
| Files | Format checks, quarantine, ClamAV | `src/attachments.js`, `compose.yaml` |
| Video | WebRTC media between peers, local HTTP signaling | `public/app.js`, `src/server.js` |
| Mobile | Java WebView and Swift WKWebView | `android/`, `ios/` |
| Tests | Node test runner, Playwright, axe, Istanbul, k6, Robolectric, JaCoCo, XCTest | `tests/`, `scripts/`, `.github/workflows/` |

## Scheduling and records ERD

```mermaid
erDiagram
    users ||--o{ appointments : books
    users o|--o{ providers : represents
    providers ||--o{ slots : offers
    slots ||--o{ appointments : schedules
    appointments ||--o| consultation : opens
    appointments ||--o| room_assignments : reserves
    rooms ||--o{ room_assignments : hosts
    users ||--o{ grants : authorizes
    users ||--o{ records : owns
    records ||--o{ record_versions : retains
    users ||--o{ tasks : receives
```

The [architecture guide](docs/ARCHITECTURE.md) explains concurrent bookings,
account recovery, messaging and attachment ownership.

## Verification

```sh
npm run check
npm run test:coverage
npx playwright install chromium firefox webkit
npm run test:e2e
npm run test:browser-coverage
npm run test:load
```

| Area | Recorded result | Scope |
| --- | --- | --- |
| Server | 100% branch coverage | First-party server code |
| Browser | 361/361 and 4/4 branches | Local application and service worker harness |
| Android | 142/142 branches | Java under Robolectric |
| iOS | 10 simulator tests passed, 171/211 lines (81.04%) | LLVM reported no Swift branch counters |

See the [verification report](docs/RELEASE-VERIFICATION.md) for run details,
limitations and the v0.1.0 coverage exception. The [workflow matrix](docs/QUALITY.md#workflow-test-matrix)
maps tests to user actions.

## Milestone status

All 39 browser tests passed in [CI for ef341d7](https://github.com/ahmershahdev/careplank/actions/runs/52174276873). The [candidate report](docs/RELEASE-VERIFICATION.md#companion-candidate-checks) distinguishes emulator and simulator results from five- and ten-client container tests.

| Issue | Evidence and remaining work |
| --- | --- |
| [Identity and sessions #2](https://github.com/ahmershahdev/careplank/issues/2) | Both companions required sign-in after suspension. See the [candidate report](docs/RELEASE-VERIFICATION.md#companion-candidate-checks). |
| [Mobile reliability #7](https://github.com/ahmershahdev/careplank/issues/7) | The Android 15 emulator passed enrolled PIN cancellation, unlock and camera denial. The local demo uses in-app notifications. |
| [Accessibility and resilience #8](https://github.com/ahmershahdev/careplank/issues/8) | Orca announced the offline heading, retry link and correct destination for all six roles. Scanner and restart checks passed. |
| [Coverage and concurrency #9](https://github.com/ahmershahdev/careplank/issues/9) | For v0.1.0 only, the owner accepted 171/211 Swift lines (81.04%). Swift branch coverage is unverified. |
| [Release validation #10](https://github.com/ahmershahdev/careplank/issues/10) | See the [v0.1.0](https://github.com/ahmershahdev/careplank/releases/tag/v0.1.0) release notes for the clean build, CI results, Docker demo and SBOM. |

See the [wiki review](https://github.com/ahmershahdev/careplank/wiki/Roadmap) for the evidence behind each decision.

## Project guide

- [Implementation](docs/IMPLEMENTATION.md) and [interface design](docs/DESIGN.md)
- [Security controls](docs/SECURITY-ENGINEERING.md) and [private reporting](SECURITY.md)
- [Roadmap](docs/ROADMAP.md), [milestones](https://github.com/ahmershahdev/careplank/milestones) and [open issues](https://github.com/ahmershahdev/careplank/issues)
- [Contributing](CONTRIBUTING.md), [code of conduct](CODE_OF_CONDUCT.md) and [Apache 2.0 license](LICENSE)

Created and maintained by [Ahmer Shah](https://ahmershah.dev/).
Contact [support@ahmershah.dev](mailto:support@ahmershah.dev) for support.
