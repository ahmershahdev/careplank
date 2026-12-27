# Careplank enterprise delivery roadmap

## Open milestones

| Open issue | Remaining work |
| --- | --- |
| [Identity and sessions #2](https://github.com/ahmershahdev/careplank/issues/2) | Verify protected session storage, revocation and offline behavior on Android and iOS. |
| [Mobile reliability #7](https://github.com/ahmershahdev/careplank/issues/7) | Test device unlock, private notifications, permission denial and recovery after network loss. |
| [Accessibility and resilience #8](https://github.com/ahmershahdev/careplank/issues/8) | Complete screen-reader and recovery checks across the six roles. |
| [Coverage and concurrency #9](https://github.com/ahmershahdev/careplank/issues/9) | Measure Swift branches and finish the native tests with multiple clients. |
| [Release validation #10](https://github.com/ahmershahdev/careplank/issues/10) | Repeat the full release checks on one clean checkout after the remaining gates pass. |

## Verified work in the local preview

These results apply to [version 0.1.0-preview.1](https://github.com/ahmershahdev/careplank/releases/tag/v0.1.0-preview.1) with synthetic data. The [CI run](https://github.com/ahmershahdev/careplank/actions/runs/52002975976) and [workflow matrix](https://github.com/ahmershahdev/careplank/blob/main/docs/QUALITY.md#workflow-test-matrix) identify the checks that ran.

| Closed issue | Evidence |
| --- | --- |
| [Product and architecture #1](https://github.com/ahmershahdev/careplank/issues/1) | Review the six roles, booking rules and synthetic fixtures in the [implementation guide](https://github.com/ahmershahdev/careplank/blob/main/docs/IMPLEMENTATION.md) and [architecture diagrams](https://github.com/ahmershahdev/careplank/wiki/Architecture). |
| [Scheduling #3](https://github.com/ahmershahdev/careplank/issues/3) | The booking tests cover conflicting times, waitlists and reminders. Ten clients contested one slot and exactly one received it. |
| [Communication #4](https://github.com/ahmershahdev/careplank/issues/4) | Two browser sessions negotiated a local call. Tests cover read receipts, file access and a late playback error after disconnect. |
| [Records and follow-up #5](https://github.com/ahmershahdev/careplank/issues/5) | Tests cover clinician revisions, task reminders and exports before and after a caregiver loses access. |
| [Clinic operations #6](https://github.com/ahmershahdev/careplank/issues/6) | Tests cover room conflicts, service requests, clinic boundaries, consent, retention and audit history. |

## Device and recovery results

The [API 35 recovery test](https://github.com/ahmershahdev/careplank/actions/runs/52021250863)
removed the emulator's connection, suspended the patient from another
session and verified the offline page and sign-in requirement on reconnect.
In a separate check with an active account, the Android 11 emulator reloaded the workspace on resume. With its local
connection removed, it showed the offline page. Restoring the connection and
choosing **Try again** returned to the overview. The [iOS simulator run](https://github.com/ahmershahdev/careplank/actions/runs/52018267634)
passed five hosted tests and one UI test, including a simulated network failure
and a suspension from a separate WebKit session. The [verification report](RELEASE-VERIFICATION.md)
lists the coverage limits, role checks and container measurements.

## How to verify the remaining work

- **Identity (#2).** Sign in on each companion with a synthetic account. Suspend it from a clinic administrator session while the app is offline. Check what appears on resume, then reconnect and verify the revoked session loses access. Record how each platform protects stored session data. The local demo uses a simulated mailbox and CAPTCHA.
- **Mobile (#7).** Repeat the device lock flow with a credential enrolled. Check the notification preview on a locked screen. Deny the camera, interrupt a consultation and revoke sharing from a second session. Record the result after reconnecting on each platform.
- **Interface and recovery (#8).** Run keyboard and screen-reader journeys across all roles. Document focus and error recovery after losing connectivity. Repeat the restore drill and verify that operators can detect scanner outages and confirm recovery.
- **Test coverage (#9).** [Xcode on ad5fc6a](https://github.com/ahmershahdev/careplank/actions/runs/52163521307) measured 161 of 195 Swift lines. LLVM emitted no Swift branch counters. Collect branch counts per Swift module, cover missed paths and rerun the native and concurrent workflows. The [candidate report](RELEASE-VERIFICATION.md#companion-candidate-checks) records the server, browser and Java results.
- **Final release (#10).** Start from a clean clone of the candidate commit. Record the seed, build, native tests, coverage, five- and ten-client workloads, restore drill and SBOM together. Check documentation links and image downloads against the same tag.

The checklists below describe the original scope. See the [verification report](RELEASE-VERIFICATION.md) for evidence from the local demo.

## M1 - Product research, domain architecture and delivery foundation

- [x] Define product scope, roles, journeys, original design and accessibility targets. Analyze at least three relevant design/product references and meaningful industry workflows. Document role/action matrix, logical ERD, architecture, domain invariants, security threats, data licensing and local sandbox boundaries. Roles: Patient, invited caregiver, clinician, clinic scheduler, records administrator, administrator.
- [x] Establish repository conventions, pinned toolchains, modular architecture, API contracts, fixtures, Compose plan, CI and test strategy. Planned stack: React Native/TypeScript, React Native Web where useful, native modules, secure storage, SQLite/TanStack Query, Node/TypeScript API, PostgreSQL, Redis, background queues, Android/iOS.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M2 - Secure platform, identity and test foundation

- [ ] Implement supported registration/invitation, verified normalized unique and non-disposable email policy, strong password authentication and MFA where accounts apply, scoped RBAC/tenancy, session/token lifecycle, admin bans/appeals and role/action tests.
- [ ] Implement typed validation, protected API, CSRF and nonce CSP for browser surfaces, rate limits, authorization and safe projections, audit, quarantine scanning, signature/replay defense, secure local configuration, CI gates and baseline integration/smoke tests. Add mobile secure storage, native permissions, device/session lifecycle and offline safety.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M3 - Clinic, accounts and scheduling

- [x] Clinic/provider directory, patient profile, consent and caregiver relationship, availability and appointment slots.
- [x] Booking, reschedule/cancel, waitlists, provider schedule, reminders and race-safe appointment allocation.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M4 - Secure care communication

- [x] Role-scoped patient/provider messaging, attachments, delivery states, notifications and message access history.
- [x] Scheduled video consultation using local signaling/media demos, waiting room, consent and session lifecycle.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M5 - Records, follow-ups and sharing

- [x] Authorized record uploads, document versioning, visit notes with clinician ownership, access grants/expiry.
- [x] Patient-visible care-plan/task records and reminders entered by authorized staff, caregiver access and document export.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M6 - Clinic operations and privacy controls

- [x] Clinic staff console, appointment metrics, resource scheduling, service requests, support and consent review.
- [x] Data retention, revoked sharing, role separation, audit, access history and privacy-conscious reports with synthetic fixtures.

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
