#!/usr/bin/env bash
set -euo pipefail
if [[ $# -gt 1 || ( $# -eq 1 && ${1:-} != "--release" ) ]]; then
  echo "Usage: bash scripts/test-ios.sh [--release]" >&2
  exit 2
fi
cd "$(dirname "$0")/.."
mkdir -p runtime
work="$(mktemp -d "$PWD/runtime/ios.XXXXXX")"
export PORT=4310 HOST=127.0.0.1 APP_ORIGIN=http://127.0.0.1:4310
export DEMO_MODE=true RECAPTCHA_MODE=local
unset RESEND_API_KEY RESEND_FROM_EMAIL
node tests/ios-server.js >"$work/server.log" 2>&1 &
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
conditions="CAREPLANK_SYNTHETIC_TESTS"
if [[ ${1:-} == "--release" ]]; then conditions=""; fi
xcodebuild test -project Careplank.xcodeproj -scheme Careplank \
  -destination "platform=iOS Simulator,id=$simulator" \
  SWIFT_ACTIVE_COMPILATION_CONDITIONS="$conditions" \
  -parallel-testing-enabled NO -enableCodeCoverage YES \
  -derivedDataPath "$work/DerivedData" -resultBundlePath "$work/Test.xcresult" || {
    tail -50 "$work/server.log"
    exit 1
  }
xcrun xccov view --report "$work/Test.xcresult"
xcrun xccov view --report --json "$work/Test.xcresult" > "$work/coverage.json"
profile="$(find "$work/DerivedData/Build/ProfileData" -name Coverage.profdata -print -quit)"
products="$work/DerivedData/Build/Products/Debug-iphonesimulator/Careplank.app"
binary="$products/Careplank"
if [[ -f "$products/Careplank.debug.dylib" ]]; then binary="$products/Careplank.debug.dylib"; fi
xcrun llvm-cov export -summary-only -instr-profile="$profile" "$binary" > "$work/llvm.json"
node - "$work/llvm.json" "${1:-}" <<'NODE'
const { readdirSync } = require("node:fs");
const { resolve } = require("node:path");
const files = require(process.argv[2]).data.flatMap(entry => entry.files);
const sources = readdirSync("Careplank", { recursive: true }).filter(name => name.endsWith(".swift"));
if (!sources.length) throw Error("Missing Swift application sources");
for (const source of sources) {
  const file = files.find(item => resolve(item.filename) === resolve("Careplank", source));
  if (!file) throw Error("Missing application coverage for " + source);
  const branches = file.summary.branches;
  const measured = Number.isSafeInteger(branches?.count) && branches.count > 0;
  console.log(source, measured
    ? "branches " + branches.covered + "/" + branches.count
    : "No branch counters reported. Swift branch coverage is unverified.");
  if (process.argv[3] === "--release" && (!measured || branches.covered !== branches.count)) {
    process.exitCode = 1;
  }
}
NODE
echo "Simulator test evidence in $work"
