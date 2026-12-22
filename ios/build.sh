#!/bin/sh
# Baut die App unsigniert nach ios/build/Jarv-OS.ipa; SideStore signiert sie beim Installieren
# mit der Apple-ID der Person. Braucht macOS mit Xcode, XcodeGen und jq.
set -eu
cd "$(dirname "$0")"
JARVOS_APP_VERSION=$(jq -r .version version.json)
export JARVOS_APP_VERSION

rm -rf build
xcodegen generate
xcodebuild -quiet -project JarvOS.xcodeproj -scheme JarvOS -configuration Release \
  -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath build/derived \
  CODE_SIGNING_ALLOWED=NO build
mkdir build/Payload
cp -R build/derived/Build/Products/Release-iphoneos/JarvOS.app build/Payload/
(cd build && zip -qry Jarv-OS.ipa Payload)
ls -lh build/Jarv-OS.ipa
