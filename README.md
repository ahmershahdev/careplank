# Careplank

**Healthcare appointments and care coordination**

Privacy-aware mobile coordination of appointments, shared records and communication using synthetic patient data. The platform supports workflows and does not make clinical decisions.

> Status: project foundation and planning. Implementation progress and measured verification results will be documented as milestones close.

## Product capabilities

- **Clinic, accounts and scheduling** — Clinic/provider directory, patient profile, consent and caregiver relationship, availability and appointment slots. Booking, reschedule/cancel, waitlists, provider schedule, reminders and race-safe appointment allocation.
- **Secure care communication** — Role-scoped patient/provider messaging, attachments, delivery states, notifications and message access history. Scheduled video consultation using local signaling/media demos, waiting room, consent and session lifecycle.
- **Records, follow-ups and sharing** — Authorized record uploads, document versioning, visit notes with clinician ownership, access grants/expiry. Patient-visible care-plan/task records and reminders entered by authorized staff, caregiver access and document export.
- **Clinic operations and privacy controls** — Clinic staff console, appointment metrics, resource scheduling, service requests, support and consent review. Data retention, revoked sharing, role separation, audit, access history and privacy-conscious reports with synthetic fixtures.
- **Mobile reliability and secure communications** — Device authentication, notifications without sensitive content, secure storage, session revocation and document quarantine. Test secure messaging/reconnect, conflict and double booking, media permission errors, network degradation and consent changes across users.

## Users and technology

Patient, invited caregiver, clinician, clinic scheduler, records administrator, administrator.

Planned stack: React Native/TypeScript, React Native Web where useful, native modules, secure storage, SQLite/TanStack Query, Node/TypeScript API, PostgreSQL, Redis, background queues, Android/iOS.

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

M1 sets up pinned toolchains, reproducible local services and deterministic seed fixtures. M2–M7 implement the platform and domain modules. M9/M10 publish measured test and performance results and verified clean-clone instructions, original logo, actual final architecture, ERD, screenshots and demo. Hosted deployment remains optional.

## Contributing and license


[Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Security policy](SECURITY.md) · [Apache-2.0](LICENSE)
