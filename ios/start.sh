#!/bin/sh
# Startet die App im Simulator, prüft, dass sie weiterläuft, und nimmt den ersten Bildschirm hell
# und dunkel nach ios/build/start auf. Läuft nach ios/build.sh, das das Xcode-Projekt erzeugt.
set -eu
cd "$(dirname "$0")"
xcodebuild -quiet -project JarvOS.xcodeproj -scheme JarvOS -configuration Release \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath build/simulator \
  CODE_SIGNING_ALLOWED=NO ONLY_ACTIVE_ARCH=NO build

phone=$(xcrun simctl list devices available -j |
  jq -r '[.devices | to_entries[] | select(.key | contains("iOS")) | .value[] | select(.name | startswith("iPhone"))][-1].udid')
xcrun simctl bootstatus "$phone" -b
trap 'xcrun simctl shutdown "$phone"' EXIT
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
