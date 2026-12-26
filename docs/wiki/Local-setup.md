# Run Careplank locally

Install Node.js 22.24.0 or a later 22.x release with npm. Clone the repository
and run these commands from its root.

```sh
npm ci
npm start
```

Visit [the demo](http://127.0.0.1:3000/demo) for immediate role access.
Use separate browser profiles to test two roles at once. The server stores
the local database under `runtime/`. Run `npm run backup -- runtime/snapshot.sqlite`
to create a snapshot at a new path.

## Accounts

1. Choose **Administrator** and open **Clinic operations**. Invite a patient
   or caregiver with an unused synthetic address such as `alex@example.invalid`.
2. Sign out and open [signup](http://127.0.0.1:3000/signup). Read the latest
   invitation in `runtime/email-outbox/` and choose a password.
3. Use [sign in](http://127.0.0.1:3000/login) and retrieve the fresh six-digit
   code from the same directory. Each code expires in ten minutes and allows
   five attempts. Using it or requesting a replacement invalidates it.
4. For recovery, start at [forgot password](http://127.0.0.1:3000/forgot-password)
   and finish at [reset password](http://127.0.0.1:3000/reset-password)
   in the same browser. A successful reset revokes existing sessions and
   pending sign-in challenges.

To provision the seeded patient instead, set `CAREPLANK_ACCOUNT_PASSWORD`
privately in the process environment and run `npm run provision -- patient`.
Keep the outbox, database, backups, `.auth.key` and `.codes.pem` private.
Pending challenges depend on the original keys.

## Configuration

The [environment example](https://github.com/ahmershahdev/careplank/blob/main/.env.example)
lists the available settings. Leave live service keys unset for the local demo.

- The local checkbox uses a single-use token valid for two minutes. It tests
  the form flow and provides no Google bot detection.
- Outside the loopback demo, configure `RECAPTCHA_MODE` as `v2`, `v3` or
  `adaptive` with the matching site and secret keys. Missing required
  configuration stops startup.
- Live email delivery requires `RESEND_API_KEY` and `RESEND_FROM_EMAIL`.
  Provisioning accepts `CAREPLANK_ACCOUNT_EMAIL` for a recipient override.
- The server signs code proofs with Ed25519. Credential and recovery counters
  persist in SQLite. IP traffic limits apply to a single process.

## Containers and uploads

```sh
docker compose up -d --build
npm run test:docker
npm run test:security
```

Open [the container demo](http://127.0.0.1:4311). Compose runs the app as
a non-root user and connects it to ClamAV. The host can reach the scanner
on loopback port 43310. Allow time for ClamAV to load its database.

PDF, PNG, JPEG and UTF-8 text attachments pass format checks before quarantine.
A scanner outage keeps files unavailable until a successful retry. Rejection
discards the content. The plain-text editor can also import text locally
without uploading the original file. Stop the services with `docker compose down`.

## Android

Use JDK 17, Android SDK platform 35 and build tools 36. Set `ANDROID_HOME`
and run the following commands in PowerShell with an emulator or device connected.

```powershell
.\scripts\build-android.ps1
adb install -r android/build/careplank-debug.apk
adb reverse tcp:4310 tcp:4310
$env:PORT = '4310'
$env:APP_ORIGIN = 'http://127.0.0.1:4310'
npm start
```

Launch the installed app. To run Java coverage separately, use JDK 21
and Maven with `mvn -f android/pom.xml verify`.

The [Android workflow](https://github.com/ahmershahdev/careplank/actions/workflows/android-coverage.yml)
builds a separate test APK with instrumentation. It disconnects an API 35
emulator, suspends the patient from another session and checks that reconnect
returns to sign-in. The regular debug APK excludes this test runner.

## iOS

On macOS, install Xcode and XcodeGen and make an iPhone simulator available.
After `npm ci`, free port 4310 and run `bash scripts/test-ios.sh`.
The [simulator workflow](https://github.com/ahmershahdev/careplank/actions/workflows/ios-simulator.yml)
uses an in-memory database and models a device without enrolled credentials.
It cannot verify the system passcode or Face ID prompt.

## Further checks

Run `npm test` for isolated tests and `npm run test:release` for release
evidence. For the separate k6 workload, set `K6_BIN` to the absolute path
of the k6 executable and run `npm run test:k6`.
See the [verification report](https://github.com/ahmershahdev/careplank/blob/main/docs/RELEASE-VERIFICATION.md)
for the measured scope and open device work.
