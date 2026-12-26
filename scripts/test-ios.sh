#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p runtime
work="$(mktemp -d "$PWD/runtime/ios.XXXXXX")"
export PORT=4310 HOST=127.0.0.1 APP_ORIGIN=http://127.0.0.1:4310
export DATABASE_PATH="$work/test.sqlite" DEMO_MODE=true RECAPTCHA_MODE=local
unset RESEND_API_KEY RESEND_FROM_EMAIL
node src/server.js >"$work/server.log" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
for attempt in {1..30}; do
  kill -0 "$server"
  if curl --fail --silent "$APP_ORIGIN/health" >/dev/null; then break; fi
  sleep 1
done
kill -0 "$server"
curl --fail --silent "$APP_ORIGIN/health"
simulator="$(xcrun simctl list devices available -j | node -e '
  const devices = JSON.parse(require("fs").readFileSync(0, "utf8")).devices;
  const phone = Object.entries(devices).filter(([key]) => key.includes("iOS"))
    .flatMap(([, list]) => list).find(device => device.name.startsWith("iPhone"));
  if (!phone) throw Error("No iPhone simulator installed");
  console.log(phone.udid);
')"
xcrun simctl bootstatus "$simulator" -b
cp -R ios "$work/ios"
cd "$work/ios"
xcodegen generate
xcodebuild test -project Careplank.xcodeproj -scheme Careplank \
  -destination "platform=iOS Simulator,id=$simulator" \
  SWIFT_ACTIVE_COMPILATION_CONDITIONS=CAREPLANK_SYNTHETIC_TESTS \
  -parallel-testing-enabled NO -enableCodeCoverage YES \
  -derivedDataPath "$work/DerivedData" -resultBundlePath "$work/Test.xcresult"
xcrun xccov view --report "$work/Test.xcresult"
xcrun xccov view --report --json "$work/Test.xcresult" > "$work/coverage.json"
profile="$(find "$work/DerivedData/Build/ProfileData" -name Coverage.profdata -print -quit)"
products="$work/DerivedData/Build/Products/Debug-iphonesimulator/Careplank.app"
binary="$products/Careplank"
if [[ -f "$products/Careplank.debug.dylib" ]]; then binary="$products/Careplank.debug.dylib"; fi
xcrun llvm-cov export -summary-only -instr-profile="$profile" "$binary" > "$work/llvm.json"
node - "$work/llvm.json" <<'NODE'
const files = require(process.argv[2]).data.flatMap(entry => entry.files)
  .filter(file => file.filename.includes('/Careplank/') && file.filename.endsWith('.swift'));
if (!files.length) throw Error("Missing Swift application coverage");
for (const {filename, summary} of files) {
  const branches = summary.branches;
  console.log(filename, branches?.count
    ? `branches ${branches.covered}/${branches.count}`
    : "No branch counters reported. Swift branch coverage is unverified.");
}
NODE
echo "Simulator test evidence in $work"
