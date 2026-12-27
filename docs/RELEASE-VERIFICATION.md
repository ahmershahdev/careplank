# Local release verification

Creator and maintainer: [Ahmer Shah](https://ahmershah.dev/). Support: [support@ahmershah.dev](mailto:support@ahmershah.dev).

This report records Careplank's local synthetic-data implementation and the actual validation phases. Hosted deployment is excluded from the current scope. The application remains a demonstration and is unsuitable for real medical data without further production security, operational and regulatory assessment.

## v0.1.0 release scope

The owner approved a Swift coverage exception for issues #9 and #10 for this local, synthetic-data release only. Xcode measured **171 of 211 executable lines (81.04%)**. LLVM emitted no Swift branch counters. Swift and project-wide branch coverage remain unverified. The strict `--release` gate remains in place for future releases.

The [simulator suite](https://github.com/ahmershahdev/careplank/actions/runs/52175169148) passed eight hosted tests and two UI tests. The [Android emulator](https://github.com/ahmershahdev/careplank/actions/runs/52175169132) passed the recovery checks. Neither run used a physical phone. Successful biometric unlock on hardware remains untested. [Repository CI](https://github.com/ahmershahdev/careplank/actions/runs/52175169187) covered the server, browser and concurrent workflows. See the [v0.1.0](https://github.com/ahmershahdev/careplank/releases/tag/v0.1.0) assets for the final build results and dependency inventory.

## Companion candidate checks

On `ef341d7`, [repository CI](https://github.com/ahmershahdev/careplank/actions/runs/52174276873) passed 50 server tests and 39 browser tests. All 365 browser branches ran. Five and ten distinct clients completed the role checks. Ten patients competed for one slot and nine received HTTP 409.

The [iOS simulator](https://github.com/ahmershahdev/careplank/actions/runs/52174276816) passed eight hosted tests and two UI tests. The platform challenge covered the workspace before confirmation. The separate synthetic sign-in tests verified revocation, reconnect, message privacy, simulated camera denial and five and ten independent WebKit sessions. Xcode measured **171/211 Swift lines (81.04%)**. LLVM reported no branch counters. See the v0.1.0 scope above for the release decision.

The [Android 15 recovery job](https://github.com/ahmershahdev/careplank/actions/runs/52174276821/job/161336439094) passed all twelve steps on `ef341d7`. The permission dialog pauses the activity, so the app preserves the consultation while the dialog is open. Moving into the background still cancels pending media. On the emulator, denying access left the preview hidden and the retry button available. The system credential check used a temporary PIN on the isolated emulator. Cancelling returned to the launcher and entering the PIN opened the public workspace. Earlier Windows emulator attempts stalled in Android System UI.

A clean checkout of `926824f` passed all 50 server tests and 39 browser tests, the dependency audit and CycloneDX generation. Five and ten clients made 48 and 100 requests. One of ten patients booked the contested slot. Overload returned 70 HTTP 429 responses and the two-minute soak completed 192 requests. k6 passed 540 checks across 285 requests with zero HTTP failures, p95 of 118 ms and p99 of 232 ms. Docker Compose verified scanner rejection, outage quarantine, retry and attachment retrieval after restart.

### Earlier companion checks

The [repository checks](https://github.com/ahmershahdev/careplank/actions/runs/52168303847),
[Android API 35 emulator](https://github.com/ahmershahdev/careplank/actions/runs/52168303812)
and [iOS simulator](https://github.com/ahmershahdev/careplank/actions/runs/52168303845)
passed on `3b37ded`. Both companions revalidated an active session and required
sign-in after an administrator suspended the offline patient. The iOS run
passed eight hosted tests and one UI test with synthetic authentication.
Xcode measured 161 of 195 Swift lines (82.56%). LLVM provided no Swift branch
counters. The simulator used five and then ten independent WebKit stores on one phone. The server held requests until each group arrived and each client verified the account shown after navigation.

A clean clone of `ad03512` passed the local server, browser, dependency audit, SBOM, concurrency and soak checks. On that revision, CI flagged button contrast in WebKit and timed out reading the clinician's message. The follow-up waited for fonts and button transitions, then checked the message redirect and bubble text separately. Both CI jobs passed on `3b37ded`. The local results below include earlier container and scanner runs on synthetic data.

| Check | Observed result |
| --- | --- |
| Server and identity | `npm run test:coverage` passed 50 tests with 100% measured branches. `npm run test:release` passed a clean staged installation, syntax checks, the 50 tests, npm audit and CycloneDX generation. |
| Browser | The local media fix stops tracks when permission arrives after navigation. The first run passed 38/39 tests. Chromium returned the offline fallback during keyboard retry. After waiting for the service worker to reach the health endpoint, all 39 tests passed across Chromium, Firefox and WebKit. Coverage measured 361/361 application and 4/4 service worker branches. |
| Scanner evidence | Gitleaks reported zero findings on the staged source. After an initial database timeout, Trivy refreshed its database and repeated the candidate image scan on December 27, 2026 UTC. It reported zero findings for Alpine and Node packages. |
| Session recovery | Chromium checked keyboard retry, the offline accessibility tree and the sign-in destination after suspension across six roles. The active administrator returned to the overview. |
| Android | [Maven](https://github.com/ahmershahdev/careplank/actions/runs/52174276821) verified 13 Robolectric tests and 142/142 Java branches on `ef341d7`. In the extended API 30 emulator run, the patient resumed an active session. A clinician sent a message during an outage. After reconnecting, the notification omitted the text and the conversation displayed it. During a second outage the administrator suspended the patient. The offline page hid the message and reconnecting required sign-in. |
| iOS recovery | The simulator verified that the caregiver lost access to the record and export after revocation. It also tested a simulated camera refusal, a generic notification after connection loss, the authorized conversation and a second interruption during suspension. |
| Container recovery | The isolated Compose drill accepted a clean file, rejected the standard scanner fixture, quarantined a file during scanner downtime, retried after recovery and retrieved the files after an application restart. |
| Concurrent clients | Five and ten distinct clients completed 48 and 100 requests in the isolated application container. Ten patients requested one slot. One booked it and nine received HTTP 409. The overload scenario recorded 70 HTTP 429 responses and the two-minute soak completed 192 requests. |
| k6 | The separate local workspace run passed 524 checks across 277 requests with zero HTTP failures. The p95 was 221 ms and the p99 was 768 ms. |

On macOS, run `bash scripts/test-ios.sh` for the simulator suite. Run
`bash scripts/test-ios.sh --release` for the Swift release gate. Each application
source must appear in the LLVM report with a positive branch count and zero
missed branches. A missing counter fails this check. The default
simulator suite checks the privacy cover with the platform adapter and uses
synthetic authentication for repeatable workspace tests. The release run uses
the platform adapter throughout. Keep the Xcode
line report and LLVM branch report with the same test result bundle.

Android uses the WebView cookie store, rejects third-party cookies and disables app backups. iOS uses a nonpersistent WebKit store. The session cookie was inaccessible to page JavaScript on both platforms. These checks do not establish hardware-backed storage. The iOS challenge tests cover cancellation and success with injected responses. The Android 15 emulator exercised the system prompt. Successful biometric unlock on a physical iPhone was outside this run.

### Screen-reader recovery

On December 27, 2026 UTC, Orca 43.1 ran with Chromium 156 on Debian 12.15 in an isolated container using the web application from `ad03512`. The check used AT-SPI to activate each demo account, then keyboard navigation and Orca's speech log. The Firefox attempt stalled. No audio quality or mobile screen-reader assessment was made.

| Account | Overview heading | After retry |
| --- | --- | --- |
| Patient | Hello, Alex. | Welcome back. |
| Caregiver | Hello, Taylor. | Welcome back. |
| Clinician | Hello, Maya. | Welcome back. |
| Scheduler | Hello, Sam. | Welcome back. |
| Records administrator | Hello, Jordan. | Welcome back. |
| Administrator | Hello, Casey. | Hello, Casey. |

After a connection drop and reload, Orca announced **You're offline** as a level-one heading. Tab reached **Try again** as a visited link. The test suspended the five non-administrator accounts before retrying. After reconnection, pressing Enter returned each suspended account to **Sign in** with the heading **Welcome back**. The active administrator returned to the overview. The automated keyboard test also checks that back navigation keeps the revoked workspace hidden.

## Roadmap implementation and release gates

| Milestone | Local evidence and scope |
|---|---|
| M1 | Role journeys, original visual system, architecture, synthetic fixtures, pinned Node and container images, documented development and security boundaries. |
| M2 | Salted scrypt, signed single-use email verification, password recovery, invitation resends, CSRF and nonce CSP, authorization, account suspension and session revocation, audit chain, ClamAV quarantine. Live third-party email and CAPTCHA credentials remain unavailable. |
| M3 | Directory, scheduling, reschedule/cancel, waitlists, transactional slot conflicts, clinic-room scheduling, in-app reminders and consent grants. |
| M4 | Participant-scoped messaging, read state, scanned attachments, generic notifications, peer-to-peer local consultation and readiness lifecycle. |
| M5 | Record creation and durable revisions, scanned attachments, clinician follow-ups, time-limited caregiver access, authorized document and patient account export. |
| M6 | Clinic operations, room assignments, service requests, consent review, account suspension, verified appeals and reinstatement, clinic-scoped audit and notification retention. |
| M7 | Responsive PWA, offline fallback, native Android companion and iOS companion source, native device-lock/permission paths, generic in-app notifications. Android emulator installation and navigation passed. The iPhone simulator passed with synthetic enrollment settings. Physical devices and native push remain unverified. |
| M8 | Responsive hospital interface, accessibility checks, SEO, caching, file quarantine and recovery, input and abuse tests. Healthcare production certification remains outside the synthetic environment. |
| M9 | Automated unit/domain/integration, browser E2E, concurrent booking barriers, five/ten distinct clients, overload and recovery, two-minute controlled soak and verified ClamAV recovery. The full first-party 100% branch coverage gate and native device scenarios remain outstanding. |
| M10 | Local Docker, Android signed APK, refreshed documentation, measured reports and screenshots. Hosted deployment is excluded. A public release/tag requires a committed, reviewed source tree. |

## Companion and recovery review

The clean checkout at `47d2530` passed all 36 Playwright tests. Chromium, Firefox and WebKit
each ran the phone checks for nine accounts across six roles. The coverage
check measured 355 of 355 browser and service worker branches. An earlier
Firefox run timed out during the attachment download. The clean rerun used
the same timeout. Chromium also tested keyboard recovery after losing the
network. The administrator regained access with Tab and Enter. The other
five roles were suspended while offline and returned to sign-in on retry.
Run `npx playwright test session-recovery.spec.js` to repeat that scenario.

On the same checkout, `npm ci --ignore-scripts`, `npm run check`, `npm audit`
and `npm run test:coverage` passed. All 50 Node tests passed with 100% measured
server branch coverage. The local workload recorded 48 requests from five
clients and 100 from ten. Their p95 latencies were 115.73 ms and 89.82 ms.
Ten patients contested one slot. One succeeded and nine received HTTP 409.
The separate k6 workspace run passed 548 checks across 289 requests with no
HTTP failures. Latency was 22.67 ms at p95 and 44.57 ms at p99. These
measurements cover synthetic data and do not establish production capacity.

The [resume change](https://github.com/ahmershahdev/careplank/pull/29) asks the server for the private page again
whenever a companion returns from the background. It uses GET so it cannot
resubmit the last form. Public sign-in forms keep their input during a short
interruption. A private draft can be lost on refresh.

### Identity and mobile checks (#2 and #7)

On the Android 11 emulator, install the signed debug APK, forward port 4310
and open the synthetic patient overview. Send the app to the background.
Remove only the emulator's reverse mapping for port 4310 and resume the app.
The offline page replaced the overview. Restore the mapping and tap **Try again**.
The patient overview loaded again.

The [Android recovery run](https://github.com/ahmershahdev/careplank/actions/runs/52021250863)
passed on an API 35 emulator. Linux CI runs `bash scripts/test-android.sh` with the Android SDK and
KVM. It builds a disposable test APK, boots an isolated API 35 emulator and
uses an in-memory clinic. The recovery test backgrounds the app, removes
port forwarding, starts an independent administrator session and suspends
the patient. It checks the offline page and requires sign-in on the next
connected resume. The generated signing key belongs only to this test run.

The Android suite passed 12 tests and covered 136 of 136 Java branches.
The device credential tests simulate confirmation, cancellation and a missing
prompt. The [earlier iOS run](https://github.com/ahmershahdev/careplank/actions/runs/52018267634) passed five hosted tests
and one UI test. Xcode reported 124 of 204 Swift lines. LLVM exported no
Swift branch counters. The hosted test injected a navigation failure into
the patient controller. A second nonpersistent WebKit session suspended the
patient through the clinic form. The first controller kept its page hidden
while revalidating and returned to sign-in. The test exercises the failure
callback. The revised [simulator suite](https://github.com/ahmershahdev/careplank/actions/workflows/ios-simulator.yml)
uses an isolated server that drops the marked WebKit request at the socket.
It checks the HTTP-only session cookie, offline control and sign-in redirect
after suspension. This covers one interrupted request. Enrolled credentials,
physical network changes and locked-screen notification previews still need
direct verification.

In the browser, two isolated sessions reproduce a sharing change. A patient
revokes the caregiver grant while the caregiver is offline. On reconnect the
record disappears and an export returns HTTP 403. Run the test with
`npx playwright test workspace.spec.js -g "while offline"`.

### Accessibility and recovery (#8)

The phone test opens all nine seeded accounts across six roles. It checks the
390-pixel viewport, automated axe rules and keyboard opening and dismissal of
the menu. Run npx playwright test compatibility.spec.js. The [Orca run](#screen-reader-recovery) records the announced headings, retry link and destination after reconnecting.

The Docker check exercised a clean file, scanner rejection, quarantine during
an outage, retry and application restart. The SQLite integration test restores
a snapshot and reads the saved data. The two exercises use separate fixtures.

### Concurrent clients and release evidence (#9 and #10)

The [container run](evidence/companion-workload.json) ran the workload inside
the local preview image. It used a disposable database with loopback clients.
The five- and ten-client groups walked the pages allowed for their assigned roles.

| Scenario | Requests | p95 | Response counts |
| --- | ---: | ---: | --- |
| Five clients | 48 | 812.94 ms | 43 × HTTP 200, 5 × HTTP 303 |
| Ten clients | 100 | 351.07 ms | 90 × HTTP 200, 10 × HTTP 303 |
| Ten patients booking one slot | 40 | 776.88 ms | 20 × HTTP 200, 11 × HTTP 303, 9 × HTTP 409 |
| Overload and recovery | 311 | 1173.92 ms | 241 × HTTP 200, 70 × HTTP 429 |
| Two-minute soak | 198 | 139.77 ms | 192 × HTTP 200, 6 × HTTP 303 |

One of ten clients secured the disputed slot. The other nine received HTTP 409.
The overload scenario checked quota recovery after the waiting period.
A separate k6 run passed 540 of 540 checks over 285 requests with a 116.29 ms
p95. These measurements describe this machine and the synthetic fixtures.

The [open requirements](https://github.com/ahmershahdev/careplank/wiki/Roadmap)
include Swift branch evidence and the clean release run. The tagged preview
predates this review.

## Testing phase matrix

| Phase | Reproducible command or evidence |
|---|---|
| Syntax/build | `npm run check`; `scripts/build-android.ps1` and APK signature verification |
| Unit/domain | `npm test` — role/ownership, scheduling conflicts, validation, consent, notification and resource invariants |
| HTTP integration and security | `npm test` — session, CSRF/CSP, invitation and code expiry, replay, cross-clinic audit, attachment authorization, exports, scanner protocol and failure paths |
| Browser E2E | `npm run test:e2e` — desktop and mobile Chromium workflow suite; cross-browser compatibility, file upload and accessibility tests |
| Browser coverage | `npm run test:browser-coverage` — instrumented browser JavaScript statement/function/branch measurement |
| Server coverage | `npm run test:coverage` — Node source coverage excluding tests |
| Concurrency / stress / spike / soak | `npm run test:load` — five and ten distinct role clients, ten-patient booking barrier, spike and quota recovery, two-minute local soak |
| Docker integration / recovery | `docker compose up -d --build`; `npm run test:docker` — real ClamAV scanning including harmless EICAR, outage quarantine, scanner recovery, container restart and persisted file |
| Snapshot / data integrity | `npm test` — consistent SQLite snapshot and restart verification |
| Dependency, secret and container checks | `npm audit`; `npm run test:security` — locally scanned source and image; no secrets or source uploaded to a scanner service |
| Clean working-tree release | `npm run test:release` — clean staged copy, install, syntax, HTTP/domain suite, dependency audit and CycloneDX SBOM |
| Native runtime | Signed Android APK verified with `apksigner`; Android 11 (API 30) emulator smoke test passed. The iOS simulator passed four tests on macOS with Xcode. Physical device execution and Swift branch coverage remain open. |
| Android coverage | With JDK 21 and Maven, run `mvn -B -ntp -f android/pom.xml verify`. The per-class JaCoCo gate permits zero missed branches. |

See `docs/evidence/` for the shareable measured reports and SBOM and `runtime/reports/` for machine-local generated evidence. No code, patient data, credentials or artifacts are deployed externally by these commands.

## Measured local results

The preview passed all 31 Playwright tests. See the companion review above for the expanded suite. The suite includes cross-browser compatibility tests in Chromium, Firefox and WebKit, isolated component tests, service worker navigation tests and a Chromium test that exercised a simulated v3 low score, compact v2 fallback and required checkbox. They cover invitation signup, password recovery, email sign-in, the synthetic care journey, two simulated video clients, uploads and quarantine, offline navigation, accessibility, keyboard navigation and reduced motion. Browser JavaScript coverage measured **99.44% lines, 100% branches, 99.31% statements and 94.38% functions**.

A clean staged install on Node.js 22.24.0 passed syntax checks and 50 Node tests. The npm audit reported zero known vulnerabilities and the clean build generated a CycloneDX SBOM. The earlier Docker verification used the pre-recovery build. The rebuilt application ran in an isolated Compose project with its own SQLite volume. ClamAV accepted a clean upload and rejected the harmless EICAR test file. Stopping the scanner left the next upload in quarantine. After restart, the retry succeeded. Downloading both clean attachments after restarting the application verified persistence.

The preview server coverage run executed 50 tests with zero failures or skips. First-party server coverage was **99.90% lines, 100% branches and 96.72% functions**. The browser gate checks each module separately. The application covered all 351 branches, and the service worker covered all four in an isolated event harness. The previous preview covered 128 Android Java branches. The current report covers 136. The [per-class report](evidence/android-coverage.csv) covers MainActivity and its two WebView clients. Twelve Robolectric tests on SDK 35 exercise permission cancellation, navigation, lock prompts, resume, file selection and download validation. The tests simulate system services and both inset paths. The companion review above covers the newer build. Swift branch coverage remains open.

| Module | Line coverage | Branch coverage |
|---|---:|---:|
| Backup command | 100% | 100% |
| Attachments | 100% | 100% |
| Authentication | 100% | 100% |
| Signed codes | 100% | 100% |
| Invitations | 100% | 100% |
| Password recovery | 100% | 100% |
| HTTP server | 99.69% | 100% |
| SQLite domain store | 100% | 100% |
| Views | 100% | 100% |

The in-process HTTP harness used a separate SQLite database for each scenario. The local workload ran alongside other tests on the same machine. These latencies include resource contention. The overload response is an intentional rate-limit rejection, and the subsequent recovery request returned HTTP 200.

| Scenario | Requests | Result | p95 |
|---|---:|---|---:|
| Five independent role clients | 48 | 43 HTTP 200, 5 redirects | 218.53 ms |
| Ten independent role clients | 100 | 90 HTTP 200, 10 redirects | 135.30 ms |
| Ten-patient booking barrier | 40 | 20 HTTP 200, 11 redirects, 9 conflicts | 233.52 ms |
| Spike and recovery | 311 | 241 HTTP 200, 70 HTTP 429 | 1024.08 ms |
| Two-minute soak | 192 | 186 HTTP 200, 6 redirects | 334.27 ms |

The [iOS simulator run](https://github.com/ahmershahdev/careplank/actions/runs/51973950752) at `a2032a0` passed four tests on an iPhone 16 Pro running iOS 18.5. Three hosted tests covered local URL policy, export filenames and navigation from the live home page to the sign-in form. XCUITest checked the Sign in link before and after backgrounding. The simulator fixture models a device without an enrolled credential. It does not verify Face ID or the device passcode prompt. Xcode measured 89 of 163 application lines (54.60%). This is line coverage. Swift branch coverage remains unverified.

The Android debug APK was built locally and verified with APK Signature Scheme v3. The emulator ran Android 11 x86_64 with WebView 83 at 720 × 1440. After `adb reverse tcp:4310 tcp:4310`, the installed app opened the local home page. Accessibility bounds confirmed that the older WebView loaded the fallback stylesheet. Switching to dark mode, opening Sign in, pressing Back, and backgrounding and resuming worked. Removing port forwarding and restarting showed the offline fallback. Restoring forwarding and tapping Try again opened Sign in. These checks used the UI accessibility tree. They did not exercise device credentials, camera, microphone, or physical hardware. The workload was a custom Node HTTP harness exercising synthetic local users. Original roadmap k6, native E2E, native runtime coverage, accessibility on actual mobile devices, and provisioned third-party services remain unverified. The native companions use WebView/WKWebView and the server uses SQLite instead of the originally proposed React Native/PostgreSQL/Redis stack. The local implementation reflects that architecture decision.

### k6 workspace load

Set `K6_BIN` to the absolute path of your k6 2.4.0 executable and run `npm run test:k6`. This starts a separate loopback server on port 4199 with synthetic accounts in an in-memory database. Each virtual user signs in once, then checks the private overview and its cache headers every five seconds. The test ramps to five users, steps to ten and holds ten for two minutes. The limits require all checks to pass, no failed requests, p95 below 1.5 seconds and p99 below three seconds.

The [isolated run](evidence/k6-workspace.json) passed 538 checks across 284 requests. Median latency was 27.53 ms, p95 was 102.50 ms and p99 was 170.20 ms. A previous run during concurrent local builds failed the p99 budget at 3.29 seconds with no HTTP failures. The isolated rerun retained the same thresholds. This measures one read-heavy workflow. The booking contention and quota recovery tests use the separate Node harness.

### Container workload

The [container measurements](evidence/container-workload.json) come from the review image built at `07fa7ce`. The workload ran inside the image on loopback with synthetic in-memory data. It used the same Node harness as the local run. This test measures the server inside a container. The separate Compose test exercised real scanner and persistent storage integration.

Run these commands from the repository root in PowerShell after building the Compose image.

```powershell
docker compose build careplank
docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges --memory 512m -e HOST=127.0.0.1 --mount "type=bind,source=$PWD/scripts/workload.js,target=/app/scripts/workload.js,readonly" careplank:local node scripts/workload.js
```

The five-client run recorded a p95 of 2,087 ms during container startup. The ten-client run recorded 403 ms. These short, sequential runs include warm-up and concurrent scanner activity, so they do not establish a throughput limit or production latency target. The contested slot yielded a single successful allocation and nine conflicts.

### Historical container verification

The original Node 22.19.0 Debian image reported 10 critical and 127 high findings. Updating to Node 22.24.0, using the December 19 official image and removing unused runtime package managers reduced those counts to one critical and 11 high findings. The remaining critical report (CVE-2023-45853) refers to MiniZip. Debian's security tracker confirms that Bookworm does not build the vulnerable component, and package inspection verified that MiniZip was absent from the application container. All 11 high findings had no fixed package version in the scanner database. These findings led to adoption of a smaller Alpine-based runtime. The initial Alpine scan detected three high, six medium and three low package findings, all involving BusyBox packages. The Dockerfile now requires patched BusyBox, busybox-binsh and ssl_client versions of at least 1.38.0-r13. The final image scan completed with zero reported vulnerabilities across its scanned OS and Node packages. All 30 tests and the scanner interruption/restart workflow passed again on the final image. The scan covers the application image, and Trivy warned that Alpine 3.25 was not yet on its EOL list. The scanner database was cached for the final local scan.

### Frontend design refresh verification

The hospital landing page was checked at 320, 360, 390, 760, 768, 820, 980 and 1440 pixels. The illustration stayed above the feature panel at all eight widths. Desktop and mobile screenshots are in `docs/screenshots/`. A separate dark-mode homepage scan found no violations of the selected axe WCAG 2.0 and 2.1 A and AA rules. These checks do not establish conformance or replace screen-reader and physical-device testing.

### Security references

- [Node.js December 2026 security release](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)
- [Debian CVE-2023-45853 tracker](https://security-tracker.debian.org/tracker/CVE-2023-45853)
- [OWASP File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)
- [ClamAV INSTREAM protocol](https://docs.clamav.net/manual/Usage/ClamdProtocol.html)
- [Android WebView unsafe file inclusion guidance](https://developer.android.com/privacy-and-security/risks/webview-unsafe-file-inclusion)
