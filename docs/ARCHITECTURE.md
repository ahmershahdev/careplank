# How Careplank works

Careplank runs one Node.js application. All six roles share the same pages and
database. The authenticated user, clinic, and current permissions determine which
records appear and which changes the server accepts.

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

The browser and mobile companions load the same server-rendered HTML. The
service worker returns a generic offline page when navigation fails. It never
stores a private workspace for offline use. Android and iOS add device controls
around their system browsers.

The local demo writes synthetic mail to a private directory. A configured
installation can use Resend and Google reCAPTCHA. These external providers are
outside the default test setup. Docker Compose adds ClamAV to the application
network. Without a successful scan, uploads stay unavailable for download.

## Technology stack

| Responsibility | Implementation | Source |
| --- | --- | --- |
| Pages and routing | Node.js HTTP, HTML, CSS, browser JavaScript | `src/server.js`, `src/views.js`, `public/` |
| Account lifecycle | Node crypto, signed email codes, zxcvbn feedback | `src/auth.js`, `src/codes.js`, `src/invitations.js`, `src/recovery.js` |
| Data and permissions | SQLite via `node:sqlite`, transactions and constraints | `src/store.js` |
| Files | Format checks, quarantine, ClamAV | `src/attachments.js`, `compose.yaml` |
| Video | WebRTC media between peers, local HTTP signaling | `public/app.js`, `src/server.js` |
| Mobile | Java WebView and Swift WKWebView | `android/`, `ios/` |
| Tests | Node test runner, Playwright, axe, Istanbul, k6, Robolectric, JaCoCo, XCTest | `tests/`, `scripts/`, `.github/workflows/` |

## Scheduling and care ERD

These diagrams show how the application uses the SQLite tables. Some
foreign keys allow nulls even when a workflow requires a value. A user with the patient
role owns an appointment. A provider links a clinician account to available
slots. The slot can retain cancelled appointment rows over time.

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

| Table | Relationship or constraint |
| --- | --- |
| `users` | The role and clinic are columns on each account. Email is unique. |
| `slots` | A provider can offer a start time only once. |
| `appointments` | Each row points to a patient and a slot. The version changes when the booking changes. |
| `room_assignments` | A room can have only one assignment at a given start time. |
| `grants` | The patient and caregiver reference separate users. Their pair is unique. Access depends on expiry and revocation. |
| `records` | The patient owns the record and the author is a separate user reference. |
| `record_versions` | Record ID and version form a composite key. |
| `tasks` | The patient and author are separate references. A task tracks its due date, completion, and version. |

## Identity and access ERD

```mermaid
erDiagram
    users ||--o| profiles : configures
    users ||--o| credentials : authenticates
    users o|--o{ sessions : uses
    sessions ||--o| email_challenges : binds
    users ||--o{ email_challenges : verifies
    credentials ||--o| password_resets : recovers
    sessions ||--o| password_resets : binds
    users ||--o{ invitations : sends
    users ||--o| suspensions : receives
    users ||--o| suspension_appeals : requests
    users ||--o{ mutations : submits
```

An anonymous session can hold a challenge before sign-in. Account recovery
invalidates earlier sessions. A suspended account can verify its email to
request review without creating an authenticated session. Administrators see
requests from their own clinic.

## Communication and files

```mermaid
erDiagram
    users ||--o{ messages : sends
    users ||--o{ messages : receives
    users ||--o{ notifications : receives
    users ||--o{ requests : submits
    users ||--o{ attachments : uploads
    messages |o..o{ attachments : "message target"
    records |o..o{ attachments : "record target"
    appointments ||--o| signals : negotiates
```

The two dashed relationships represent alternatives. Each attachment has one
`kind` and one `target_id`. The application resolves this pair to a record or
message and checks permission at download time. These are application-level
references. SQLite enforces the separate uploader reference.

## What happens when two people book the same slot?

```mermaid
sequenceDiagram
    participant P as Patient
    participant S as Server
    participant D as SQLite
    P->>S: Submit slot, request ID and form token
    S->>S: Check session, role and clinic
    S->>D: Start transaction and check previous request
    alt Request already applied
        D-->>S: Return recorded result
    else Slot available
        S->>D: Save booking, audit event and request result
        D-->>S: Commit
    else Slot taken
        D-->>S: Reject conflicting booking
    end
    S-->>P: Show result or ask for another slot
```

The booking tests use concurrent clients. The separate k6 workload measures
authenticated overview reads. Neither measurement estimates production capacity.

## Scope boundaries

The current companion apps reuse the web workspace. React Native, a TypeScript
API, PostgreSQL, Redis, and separate queue workers remain roadmap proposals.
The demo contains synthetic data and makes no clinical decisions.
