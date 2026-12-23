#!/bin/sh
# Bedient die App im Simulator gegen einen echten Core (Tests/AppTest.swift); die Bilder davon
# liegen in ios/build/test. Läuft nach ios/start.sh, das den Simulator vorbereitet.
set -eu
[ -z "${SIMULATOR_XCODE:-}" ] || export DEVELOPER_DIR="$SIMULATOR_XCODE"
cd "$(dirname "$0")"
JARVOS_DATA_DIR=$(mktemp -d)
export JARVOS_DATA_DIR JARVOS_HOST=127.0.0.1 JARVOS_PORT=8940

phone=$(xcrun simctl list devices booted -j | jq -r '[.devices[][]][0].udid')
# Frisch installiert, damit sie nicht gekoppelt ist.
xcrun simctl uninstall "$phone" org.jarvos.app
xcrun simctl install "$phone" build/simulator/Build/Products/Release-iphonesimulator/JarvOS.app
xcrun simctl privacy "$phone" grant camera org.jarvos.app

# Ein eingerichtetes Gerät mit einem Gespräch, in das Jarv laufend schreibt.
(cd ../core && node --import tsx scripts/app-device.ts setup)
(cd ../core && exec node --import tsx scripts/app-device.ts run) & core=$!
trap 'kill $core 2>/dev/null || true' EXIT
mkdir -p build/test
TEST_RUNNER_JARVOS_LINK=$(cd ../core && node --import tsx scripts/app-device.ts link)
TEST_RUNNER_JARVOS_SHOTS=$PWD/build/test
export TEST_RUNNER_JARVOS_LINK TEST_RUNNER_JARVOS_SHOTS
xcodebuild -project JarvOS.xcodeproj -scheme JarvOS -configuration Release \
  -destination "id=$phone" -derivedDataPath build/simulator \
  -only-testing:JarvOSTests/AppTest test-without-building || {
  xcrun simctl spawn "$phone" log show --last 15m --style compact \
    --predicate 'process == "JarvOS" AND (sender == "Foundation" OR sender == "JarvOS" OR
      (subsystem == "com.apple.WebKit" AND category IN {"Loading", "Network", "Process"}))' | cut -c1-400 | tail -400
  exit 1
}
