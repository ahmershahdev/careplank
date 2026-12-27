#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/build-tools/35.0.0:$PATH"
image='system-images;android-35;google_apis;x86_64'
sdkmanager 'platforms;android-35' 'build-tools;35.0.0' emulator "$image"
work="$(mktemp -d)"
export ANDROID_AVD_HOME="$work/avd" ANDROID_SERIAL=emulator-5560
mkdir -p "$ANDROID_AVD_HOME" "$work"/{classes,dex,generated}
avd="recovery-$(openssl rand -hex 8)"
echo no | avdmanager create avd -n "$avd" -k "$image" -d pixel_5
emulator -avd "$avd" -port 5560 -no-window -no-audio -no-snapshot -camera-back emulated -gpu swiftshader_indirect -no-boot-anim >"$work/emulator.log" 2>&1 &
device=$!
trap 'kill "$device" 2>/dev/null || true' EXIT

src=android/src/main
platform="$ANDROID_HOME/platforms/android-35/android.jar"
aapt2 compile --dir "$src/res" -o "$work/resources.zip"
sed '/<\/manifest>/i\    <instrumentation android:name=".RecoveryTest" android:targetPackage="dev.ahmershah.careplank" />' \
  "$src/AndroidManifest.xml" > "$work/AndroidManifest.xml"
aapt2 link -o "$work/app.apk" --manifest "$work/AndroidManifest.xml" -I "$platform" \
  --java "$work/generated" --min-sdk-version 28 --target-sdk-version 35 "$work/resources.zip"
find "$src/java" android/src/androidTest "$work/generated" -name '*.java' -print0 | xargs -0 javac --release 8 -classpath "$platform" -d "$work/classes"
jar cf "$work/classes.jar" -C "$work/classes" .
d8 --lib "$platform" --min-api 28 --output "$work/dex" "$work/classes.jar"
jar uf "$work/app.apk" -C "$work/dex" classes.dex
zipalign 4 "$work/app.apk" "$work/aligned.apk"
export TEST_PASSWORD="$(openssl rand -hex 24)"
keytool -genkeypair -keystore "$work/test.keystore" -storepass:env TEST_PASSWORD -keypass:env TEST_PASSWORD \
  -alias recovery -keyalg RSA -validity 1 -dname 'CN=Careplank CI'
apksigner sign --ks "$work/test.keystore" --ks-pass env:TEST_PASSWORD --out "$work/test.apk" "$work/aligned.apk"
unset TEST_PASSWORD
apksigner verify "$work/test.apk"
timeout 300 bash -c 'until adb shell getprop sys.boot_completed 2>/dev/null | grep -q 1; do sleep 3; done' || {
  tail -40 "$work/emulator.log"
  exit 1
}
kill -0 "$device"
[[ "$(adb emu avd name | tr -d '\r' | head -1)" == "$avd" ]]
adb shell wm dismiss-keyguard
adb shell wm size 720x1440
adb shell wm density 320
for setting in window_animation_scale transition_animation_scale animator_duration_scale; do
  adb shell settings put global "$setting" 0
done
adb install "$work/test.apk"
CAREPLANK_TEST_AVD="$avd" node android/recovery.js
