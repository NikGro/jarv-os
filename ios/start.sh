#!/bin/sh
# Startet die App im Simulator so, wie sie nach dem Installieren startet: einmal ohne Gerät, mit
# Bildern hell und dunkel in ios/build/start, und einmal gekoppelt mit einem echten Core, bis dessen
# Oberfläche steht. Danach wird die gekoppelte App auch berührt (Tests/StartTest.swift). Läuft nach
# ios/build.sh, das das Xcode-Projekt erzeugt. SIMULATOR_XCODE nennt das Xcode, dessen Simulator das
# neueste iOS mitbringt; gebaut wird mit dem der Veröffentlichung.
set -eu
cd "$(dirname "$0")"
JARVOS_DATA_DIR=$(mktemp -d)
export JARVOS_DATA_DIR JARVOS_HOST=127.0.0.1 JARVOS_PORT=8940
app=org.jarvos.app

xcodebuild -quiet -project JarvOS.xcodeproj -scheme JarvOS -configuration Release \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath build/simulator \
  ARCHS="$(uname -m)" build-for-testing

[ -z "${SIMULATOR_XCODE:-}" ] || export DEVELOPER_DIR="$SIMULATOR_XCODE"
phone=$(xcrun simctl list devices available -j | jq -r '
  [.devices | to_entries[] | select(.key | contains(".iOS-"))
    | { ios: (.key | split(".iOS-")[1] | split("-") | map(tonumber)), phone: .value[] }
    | select(.phone.name | startswith("iPhone") and (test("SE|Duo") | not))]
  | max_by(.ios) | "\(.phone.udid) \(.phone.name), iOS \(.ios | join("."))"')
echo "Simulator: ${phone#* }"
phone=${phone%% *}

# Sonst bliebe die Tastatur auf dem Bildschirm aus.
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
xcrun simctl bootstatus "$phone" -b
# Ohne Grafikkarte rechnet der Prozessor das Wesen; in Bewegung legt es die CI lahm.
xcrun simctl spawn "$phone" defaults write com.apple.Accessibility ReduceMotionEnabled -bool true
xcrun simctl install "$phone" build/simulator/Build/Products/Release-iphonesimulator/JarvOS.app
xcrun simctl privacy "$phone" grant camera "$app"

# Startet die App und merkt sich ihren Prozess; er ist auch auf dem Mac zu sehen.
launch() {
  pid=$(xcrun simctl launch "$phone" "$app" -AppleLanguages '(de)' -AppleLocale de_DE | awk '{ print $2 }')
}
alive() {
  kill -0 "$pid" 2>/dev/null || crashed
}
crashed() {
  echo "Die App ist abgestürzt."
  # Den Bericht schreibt macOS erst nach einer Weile.
  sleep 60
  for report in $(find "$HOME/Library/Logs/DiagnosticReports" -name 'JarvOS*.ips'); do
    tail -n +2 "$report" | jq -c '{exception, termination, asi}, (.lastExceptionBacktrace // [] | map(.symbol)),
      (.threads[] | select(.triggered) | .frames | map(.symbol))'
  done
  exit 1
}

launch
sleep 20
mkdir -p build/start
for mode in light dark; do
  xcrun simctl ui "$phone" appearance "$mode"
  sleep 3
  xcrun simctl io "$phone" screenshot "build/start/start-$mode.png"
done
alive
xcrun simctl terminate "$phone" "$app"

(cd ../core && node --import tsx scripts/app-device.ts setup)
(cd ../core && exec node --import tsx scripts/app-device.ts run) & core=$!
trap 'kill $core 2>/dev/null || true' EXIT
# So speichert die App das gekoppelte Gerät.
link=$(cd ../core && node --import tsx scripts/app-device.ts link)
saved=$(LINK="$link" swift - <<'SWIFT'
import Foundation
let link = NSURL(string: ProcessInfo.processInfo.environment["LINK"]!)!
let data = try! NSKeyedArchiver.archivedData(withRootObject: link, requiringSecureCoding: false)
print(data.map { String(format: "%02x", $0) }.joined())
SWIFT
)
xcrun simctl spawn "$phone" defaults write \
  "$(xcrun simctl get_app_container "$phone" "$app" data)/Library/Preferences/$app" pairing -data "$saved"
launch
for _ in $(seq 48); do
  sleep 5
  alive
  xcrun simctl spawn "$phone" log show --last 5m --style compact \
    --predicate 'process == "JarvOS" AND eventMessage == "Oberfläche steht"' | grep "JarvOS\[$pid" && ready=1 && break
done
[ "${ready:-}" ] || { echo "Die Oberfläche steht nach vier Minuten nicht."; exit 1; }
sleep 10
alive
xcrun simctl io "$phone" screenshot build/start/gekoppelt.png
xcrun simctl terminate "$phone" "$app"
xcodebuild -project JarvOS.xcodeproj -scheme JarvOS -configuration Release \
  -destination "id=$phone" -derivedDataPath build/simulator \
  -only-testing:JarvOSTests/StartTest test-without-building || crashed
