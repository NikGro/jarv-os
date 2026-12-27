#!/bin/sh
# Ersetzt die App im Release „ios“, aus dem SideStore sie lädt, durch die geprüfte in ios/build,
# wenn version.json eine neue Version nennt. Läuft in der CI auf main.
set -eu
cd "$(dirname "$0")"

version=$(jq -er .version version.json)
# Ein alter Lauf kann nach einem neuen enden oder später manuell wiederholt werden.
# Bei fehlendem Zugriff auf main abbrechen, statt die Freigabe zu erraten.
main=$(gh api "repos/$GITHUB_REPOSITORY/contents/ios/version.json?ref=main" \
  -H 'Accept: application/vnd.github.raw+json' | jq -er .version)
if [ "$main" != "$version" ]; then
  echo "Version $version übersprungen. Auf main steht $main."
  exit 0
fi
gh release view ios >/dev/null 2>&1 ||
  gh release create ios --target "$GITHUB_SHA" --latest=false --title "iPhone-App" \
    --notes "Die iPhone-App für SideStore. Einrichten unter Einstellungen → App."
current=$(gh release download ios -p sidestore-source.json -O - 2>/dev/null |
  jq -r '.apps[0].versions[0].version' || true)
if [ -n "$current" ]; then
  newer=$(jq -nr --arg next "$version" --arg live "$current" '
    def parts: split(".") | map(tonumber);
    ($next | parts) > ($live | parts)')
  if [ "$newer" != true ]; then
    echo "Version $current ist bereits veröffentlicht. Kein Wechsel auf $version."
    exit 0
  fi
fi
python3 sidestore_source.py build/Jarv-OS.ipa "$GITHUB_REPOSITORY" >build/sidestore-source.json
gh release upload ios build/Jarv-OS.ipa build/start/start-*.png build/sidestore-source.json --clobber
