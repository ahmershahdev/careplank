# Careplank enterprise delivery roadmap

All ten milestones are planned and tracked. Incrementally implement, test and verify each workstream. Dates remain open until estimated. Each milestone has one tracking issue with two detailed workstreams and explicit acceptance checks.

Hosted deployment is excluded from the current delivery. See [local release verification](RELEASE-VERIFICATION.md) for the actual implementation and gate status across these milestones, including the native companion architecture and outstanding container verification.

## M1 - Product research, domain architecture and delivery foundation

- [ ] Define product scope, roles, journeys, original design and accessibility targets. Analyze at least three relevant design/product references and meaningful industry workflows. Document role/action matrix, logical ERD, architecture, domain invariants, security threats, data licensing and local sandbox boundaries. Roles: Patient, invited caregiver, clinician, clinic scheduler, records administrator, administrator.
- [ ] Establish repository conventions, pinned toolchains, modular architecture, API contracts, fixtures, Compose plan, CI and test strategy. Planned stack: React Native/TypeScript, React Native Web where useful, native modules, secure storage, SQLite/TanStack Query, Node/TypeScript API, PostgreSQL, Redis, background queues, Android/iOS.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M2 - Secure platform, identity and test foundation

- [ ] Implement supported registration/invitation, verified normalized unique and non-disposable email policy, strong password authentication and MFA where accounts apply, scoped RBAC/tenancy, session/token lifecycle, admin bans/appeals and role/action tests.
- [ ] Implement typed validation, protected API, CSRF and nonce CSP for browser surfaces, rate limits, authorization and safe projections, audit, quarantine scanning, signature/replay defense, secure local configuration, CI gates and baseline integration/smoke tests. Add mobile secure storage, native permissions, device/session lifecycle and offline safety.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M3 - Clinic, accounts and scheduling

- [ ] Clinic/provider directory, patient profile, consent and caregiver relationship, availability and appointment slots.
- [ ] Booking, reschedule/cancel, waitlists, provider schedule, reminders and race-safe appointment allocation.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M4 - Secure care communication

- [ ] Role-scoped patient/provider messaging, attachments, delivery states, notifications and message access history.
- [ ] Scheduled video consultation using local signaling/media demos, waiting room, consent and session lifecycle.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M5 - Records, follow-ups and sharing

- [ ] Authorized record uploads, document versioning, visit notes with clinician ownership, access grants/expiry.
- [ ] Patient-visible care-plan/task records and reminders entered by authorized staff, caregiver access and document export.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M6 - Clinic operations and privacy controls

- [ ] Clinic staff console, appointment metrics, resource scheduling, service requests, support and consent review.
- [ ] Data retention, revoked sharing, role separation, audit, access history and privacy-conscious reports with synthetic fixtures.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M7 - Mobile reliability and secure communications

- [ ] Device authentication, notifications without sensitive content, secure storage, session revocation and document quarantine.
- [ ] Test secure messaging/reconnect, conflict and double booking, media permission errors, network degradation and consent changes across users.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M8 - Design excellence, security and operational resilience

- [ ] Complete purposeful mobile/web interfaces and all loading, empty, errors, offline/reconnect, accessibility, dark/light/system themes and responsive workflows. Add public-page SEO, structured data, breadcrumbs, clean URLs, gzip/Brotli, safe caching/invalidation, 404, public-only llms.txt and performance/visual reviews where relevant.
- [ ] Verify threat model, injection, access/tenant checks, signatures and audit, replay/races, abuse controls, resource/PDoS, malicious/corrupt file quarantine and scanner failure, secret/dependency/container scans, data retention, backup/restore, observability and safe recovery. Sensitive health data, revoked consent, wrong recipient, cross-clinic leakage, malicious attachments, account takeover; use synthetic health records, clinician-authored content, no autonomous diagnosis or treatment.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M9 - Full branch coverage, E2E, concurrent users and stress repair

- [ ] Require 100% scoped first-party project-wide branch coverage with module gates and documented generated/vendor exclusions only. Build role/action-to-test matrix. Exercise every supported task, failure, retry and denied action with unit, integration, contract, E2E and specific regression tests. Unit/component tests with Jest/RNTL and native E2E with Detox or Maestro on actual/simulated Android and iOS where compatible. Test permission denial, push, deep links, app resume, screen sizes, biometrics adapter, secure storage, offline queues, reconnect, camera/media/GPS capabilities as applicable, accessibility and native performance. Browser Playwright covers the website and operations UI.
- [ ] Run local Docker-backed smoke and complete workflows with 5 then 10 independent concurrent users or clients across roles, including race barriers. Use native E2E for mobile and Playwright for browser surfaces; run k6 load/stress/spike/soak on local environment, container restarts, faults, backup/restore, security and usability. Record failures, repair bugs, add regressions and rerun.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M10 - Release validation, portfolio documentation and wiki

- [ ] Reproduce clean clone build and seed, run full CI/coverage, E2E and 5/10-user scenarios, load/stress, security, data integrity and stack-specific evaluation. Fix release blockers and retest. Publish measured reports, reproducible commands, limitations, SBOM, local Docker demo and release tag. Hosted deployment optional.
- [ ] Create original logo, actual architecture/ERD and stack diagrams (Mermaid), accurate setup, demo, API/user guides, model cards where appropriate, real screenshot grid (2x2 or 3x3) with alt text and aligned formatting. Update accurate public llms.txt/llms-full.txt and GitHub wiki/sidebar. Verify links and real evidence.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.
