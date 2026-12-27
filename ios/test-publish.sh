#!/bin/bash
# Testet den Versionsschutz mit einem lokalen gh-Ersatz, ohne Veröffentlichungen.
set -eu
cd "$(dirname "$0")/.."
d=$(mktemp -d)
trap 'rm -rf -- "$d"' EXIT
mkdir -p "$d/build/start"
cp ios/{publish.sh,version.json,sidestore_source.py} "$d/"
cd "$d"
echo '{"version":"1.1.6"}' > version.json
touch build/Jarv-OS.ipa build/start/start-hell.png
cat > gh <<'MOCK'
#!/bin/sh
echo "$1 $2" >>trace
case "$1 $2" in
  "api "*) [ "$MAIN" != outage ] || exit 1; printf '{"version":"%s"}' "$MAIN";;
  "release download") printf '{"apps":[{"versions":[{"version":"%s"}]}]}' "$LIVE";;
  "release view"|"release upload") exit 0;;
  *) exit 1;;
esac
MOCK
chmod +x gh
export PATH="$PWD:$PATH" GITHUB_REPOSITORY=NikGro/jarv-os GITHUB_SHA=test MAIN=1.1.6 LIVE=1.1.6
MAIN=1.1.7 LIVE=1.1.5 ./publish.sh
! grep -q release trace || exit 2
if MAIN=outage ./publish.sh; then exit 3; fi
LIVE=1.1.10 ./publish.sh
./publish.sh
! grep -q upload trace || exit 4
LIVE=1.1.5 ./publish.sh
test "$(grep -c upload trace)" = 1
echo '5 Release-Prüfungen bestanden'
