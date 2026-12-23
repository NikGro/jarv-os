#!/bin/sh
# Startet die App im Simulator, nimmt den ersten Bildschirm hell und dunkel nach ios/build/start
# auf und bedient sie dann gegen einen echten Core (Tests/AppTest.swift); die Bilder davon liegen
# in ios/build/test. Läuft nach ios/build.sh, das das Xcode-Projekt erzeugt.
set -eu
cd "$(dirname "$0")"
work=$(mktemp -d)
export JARVOS_DATA_DIR="$work" JARVOS_HOST=127.0.0.1 JARVOS_PORT=8940

phone=$(xcrun simctl list devices available -j |
  jq -r '[.devices | to_entries[] | select(.key | contains("iOS")) | .value[] | select(.name | startswith("iPhone") and (contains("SE") | not))][-1].udid')
xcodebuild -quiet -project JarvOS.xcodeproj -scheme JarvOS -configuration Release \
  -destination "id=$phone" -derivedDataPath build/simulator build-for-testing

# Sonst bliebe die Tastatur auf dem Bildschirm aus.
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
xcrun simctl bootstatus "$phone" -b
# Ohne Grafikkarte rechnet der Prozessor das Wesen; in Bewegung legt es die CI lahm.
xcrun simctl spawn "$phone" defaults write com.apple.Accessibility ReduceMotionEnabled -bool true
trap 'xcrun simctl shutdown "$phone"; kill $core 2>/dev/null || true' EXIT
core=''
xcrun simctl install "$phone" build/simulator/Build/Products/Release-iphonesimulator/JarvOS.app
xcrun simctl privacy "$phone" grant camera org.jarvos.app
mkdir -p build/start
xcrun simctl launch "$phone" org.jarvos.app -AppleLanguages '(de)' -AppleLocale de_DE
sleep 20
for mode in light dark; do
  xcrun simctl ui "$phone" appearance "$mode"
  sleep 3
  xcrun simctl io "$phone" screenshot "build/start/start-$mode.png"
done
xcrun simctl spawn "$phone" launchctl list | grep org.jarvos.app
xcrun simctl terminate "$phone" org.jarvos.app
xcrun simctl ui "$phone" appearance dark

# Ein eingerichtetes Gerät mit einem Gespräch, in das Jarv laufend schreibt.
(cd ../core && node --import tsx scripts/app-device.ts setup)
(cd ../core && exec node --import tsx scripts/app-device.ts run) & core=$!
mkdir -p build/test
TEST_RUNNER_JARVOS_LINK=$(cd ../core && node --import tsx scripts/app-device.ts link)
TEST_RUNNER_JARVOS_SHOTS=$PWD/build/test
export TEST_RUNNER_JARVOS_LINK TEST_RUNNER_JARVOS_SHOTS
xcodebuild -project JarvOS.xcodeproj -scheme JarvOS -configuration Release \
  -destination "id=$phone" -derivedDataPath build/simulator test-without-building || {
  xcrun simctl spawn "$phone" log show --last 15m --style compact \
    --predicate 'process == "JarvOS" AND (sender == "Foundation" OR sender == "JarvOS" OR
      (subsystem == "com.apple.WebKit" AND category IN {"Loading", "Network", "Process"}))' | cut -c1-400 | tail -400
  exit 1
}
