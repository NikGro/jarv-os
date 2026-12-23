#!/bin/sh
# Ersetzt die App im Release „ios“, aus dem SideStore sie lädt, durch die geprüfte in ios/build,
# wenn version.json eine neue Version nennt. Läuft in der CI auf main.
set -eu
cd "$(dirname "$0")"

version=$(jq -r .version version.json)
gh release view ios >/dev/null 2>&1 ||
  gh release create ios --target "$GITHUB_SHA" --latest=false --title "iPhone-App" \
    --notes "Die iPhone-App für SideStore. Einrichten unter Einstellungen → App."
current=$(gh release download ios -p sidestore-source.json -O - 2>/dev/null |
  jq -r '.apps[0].versions[0].version' || true)
if [ "$current" = "$version" ]; then
  echo "Version $version ist schon veröffentlicht."
  exit 0
fi
python3 sidestore_source.py build/Jarv-OS.ipa "$GITHUB_REPOSITORY" >build/sidestore-source.json
gh release upload ios build/Jarv-OS.ipa build/start/start-*.png build/sidestore-source.json --clobber
