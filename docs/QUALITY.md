# Verification, benchmarking and release plan

See [local release verification](RELEASE-VERIFICATION.md) for the complete list of executable test phases, measured results and open native/coverage gates. The current testing scope is local and synthetic, with hosted deployment excluded.

## Tests throughout development

- Maintain a role/task/endpoint-to-test traceability matrix covering every supported user workflow, permitted/forbidden operation, domain invariant, device permission, worker job, integration, schema and error state. Test with seeded synthetic fixtures and isolated local services.
- Require **100% project-wide first-party branch coverage** in M9 and M10. Gate each authored module/language and aggregate where meaningful, transparently exclude only generated/vendor fixtures, measure line/function metrics and exception paths too, and add behavioral assertions and mutation/property-based tests for critical invariants. Verify chosen coverage tooling and collect native/Dart VM branch data where needed rather than claiming line coverage is branch coverage. Record instrumented E2E coverage where supported and explicit tests for SQL stored logic/native paths.
- Planned tooling: Jest and React Native Testing Library, Detox or Maestro native E2E, backend TypeScript coverage, Playwright for companion web pages/console, k6, Docker Compose.
- Unit/component tests with Jest/RNTL and native E2E with Detox or Maestro on actual/simulated Android and iOS where compatible. Test permission denial, push, deep links, app resume, screen sizes, biometrics adapter, secure storage, offline queues, reconnect, camera/media/GPS capabilities as applicable, accessibility and native performance. Browser Playwright covers the website and operations UI.
- Test concurrency with barriers, retries, abort and timeouts, duplicate/out-of-order events, stale versions, idempotency, state reconciliation and race conditions. Verify no cross-tenant or unauthorized actions. Test corrupt and oversized files, XSS/injection, auth/session/CSRF/CSP, throttling, bans, secret handling and resource exhaustion. Use EICAR and harmless synthetic malicious-input fixtures, with scanner unavailable/quarantine path.
- Use accessibility (automated and manual keyboard/screen reader checks), visual regression, responsive design, loading/empty/error/offline states and controlled network failure. Native mobile flows run on supported devices/emulators and public/companion web surfaces use Playwright Chromium/Firefox/WebKit.
- Use Docker Compose and isolated test services for backend, API, data stores and workers. Test clean build, seed, readiness/health, container restart, service failure, resource ceilings, queue replay, recovery, migration compatibility and backup/restore. Native emulator/device runs can use the same local containerized APIs; do not misrepresent isolated API clients as emulators or iOS support.

## Multi-user and performance gates

- Run smoke, then five independent role-based clients and ten concurrent clients through the complete workflow matrix, with distinct users, role scopes, shared operations and deterministic seed. Run real UI device/browser scenarios as available and concurrent local API clients for backend contention. If emulator capacity is limited, record device batching and combined API assertions separately.
- Reproduce each break using request IDs, console logs, network traces, screenshots, seed, error and affected invariants. Fix defects and add regression tests. Rerun affected and full suite after repair.
- Run k6 or equivalent smoke/baseline/load 5/10 users, ramped stress/breakpoint, spike and soak workloads on the isolated stack. Record p50/p95/p99, throughput, memory/CPU, queue lag, DB query performance and failure rate, with explicit per-workload budgets and environmental limits. Test overload behavior and recovery rather than treating stress as a pass when errors occur.
- For native apps measure launch, scroll/frame, battery/CPU/storage, image/media memory and reconnect timing with representative fixtures. For data/ML workloads track training reproducibility, accuracy/quality baselines, drift, inference latency/resource and pipeline integrity separate from software coverage. For SQL Server validate actual dialect, execution plans, constraints and reconciliation.
- Publish actual logs, report artifacts, branch coverage numbers, security/adversarial findings, benchmark charts, and evidence of final rerun. Record unverified device or optional deployment limits honestly.

## Project-specific journey and abuse cases

Patient books visit, invites caregiver, uploads synthetic document, joins virtual consultation, clinician records follow-up, patient revokes caregiver access; clinic scheduler handles conflict and auditor verifies history.

Sensitive health data, revoked consent, wrong recipient, cross-clinic leakage, malicious attachments, account takeover; use synthetic health records, clinician-authored content, no autonomous diagnosis or treatment.

Include each M3–M7 subworkflow from ROADMAP.md in the test matrix. Roles: Patient, invited caregiver, clinician, clinic scheduler, records administrator, administrator.

## Workflow test matrix

Run `npm test` for Node tests and `npm run test:e2e` for browser tests. The paths below are relative to `tests/`. These checks use synthetic accounts.

| Issue and role | Workflow and expected result | Evidence |
|---|---|---|
| #1 All roles | Each role sees the appropriate navigation and populated or empty views | views.test.js, integration.test.js |
| #2 Administrator and invitee | Invitation requires email proof. Expired and reused codes fail. Suspension invalidates access. | integration.test.js, domain.test.js |
| #3 Patient and scheduler | Book, move or cancel a visit. Conflicting slots and room assignments fail. | domain.test.js, integration.test.js, browser/workspace.spec.js |
| #4 Patient and clinician | Participants exchange messages and join a scheduled consultation. Refused media permission has a recovery path. | browser/workspace.spec.js, browser/resilience.spec.js, integration.test.js |
| #4 and #5 Document recipients | Only authorized readers can download scanned files. Quarantine survives scanner failure. | attachments.test.js, integration.test.js, browser/compatibility.spec.js |
| #5 Clinician, records staff and caregiver | Revision history survives edits. Revoking consent removes access to shared records. | domain.test.js, integration.test.js |
| #6 Scheduler and administrator | Clinic requests, access decisions, room allocation and scoped audit history | domain.test.js, integration.test.js |
| #7 Mobile browser | Navigation, small screens, offline fallback, camera denial and reconnect | browser/workspace.spec.js, browser/resilience.spec.js |
| #2, #7 iOS patient, caregiver, clinician and administrator | Revoke record access and check export denial. Simulate denied camera permission and a lost connection. Check the generic notification, authorized message and sign-in after suspension. | ios/CareplankTests/WorkspaceTests.swift, tests/ios-server.js |
| #2, #7 Android patient, clinician and administrator | Check session revalidation and HTTP-only cookies. Send a message while disconnected, deny the native camera prompt, check the notification and conversation, then suspend the offline patient. Verify cancellation and unlock using a temporary PIN on the disposable emulator. | scripts/test-android.sh, android/recovery.js |
| #2, #8 All six roles | Check the page heading, offline message and keyboard retry. The administrator returns to the overview. The five suspended roles reach sign-in and lose access to workspace navigation. | browser/session-recovery.spec.js |
| #8 Public and signed-in visitors | Check keyboard focus, reduced motion, automated accessibility, caching and error pages | browser/compatibility.spec.js, integration.test.js |
| #8 Operator | Create a new snapshot, refuse replacement and reopen the database | backup.test.js, integration.test.js |
| #9 Multiple clients | Exercise five and ten clients, one contested slot, overload and recovery | npm run test:load |
| #9 Concurrent iOS sessions | Load notifications in five and then ten independent WebKit stores on one simulator. The test server holds each batch until all requests arrive. Each workspace must retain its own identity. | ios/CareplankTests/WorkspaceTests.swift, tests/ios-server.js |
| #9 iOS release | Require measured 100% branches in each application source. An empty LLVM branch report fails the release check. | bash scripts/test-ios.sh --release |
| #10 Maintainer | Install a staged copy, check syntax, run Node tests, audit dependencies and generate the SBOM | npm run test:release |

The table covers automated scenarios and does not demonstrate every action or failure path. Native push, platform authentication, device storage, lifecycle transitions and end-to-end Android and iOS execution still require device evidence. See the [verification report](RELEASE-VERIFICATION.md) for measured coverage and remaining release gates.

For v0.1.0 only, the owner accepted the [Swift exception](RELEASE-VERIFICATION.md#v010-release-scope) for M9 and M10. The simulator suite measured 81.04% line coverage. The strict branch check remains unchanged and Swift branch coverage is unknown.

## Final completion (M10)

Verify a clean clone, install/build/seed, all test gates, final 5/10-user scenarios, benchmark and security reports, restore drill, actual screenshots and architecture, public documentation, SBOM and version release. Hosted deployment is optional.

## References

- [Stack-specific official testing or operational documentation](https://wix.github.io/Detox/docs/introduction/getting-started/)
- [Playwright](https://playwright.dev/)
- [Grafana k6 scenarios](https://grafana.com/docs/k6/latest/using-k6/scenarios/)
- [OWASP ASVS](https://asvs.owasp.org/)
- [OWASP MASVS](https://mas.owasp.org/)
