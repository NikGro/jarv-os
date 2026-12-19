#!/bin/sh
set -eu
export PATH=/usr/local/bin:/usr/bin:/bin:/usr/syno/bin
cd "$(dirname "$0")/quelle"
exec 8>/var/run/jarv-os-main.lock
flock -n 8 || exit 0
git() { docker run --rm -v "$PWD":/git alpine/git:latest "$@"; }
repo=https://github.com/NikGro/jarv-os.git
rev=$(git ls-remote --exit-code "$repo" refs/heads/main | cut -f1)
[ "${#rev}" = 40 ] || exit 1
revision() { docker inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$1"; }
if [ "$(revision jarv-os-jarvos-1)" = "$rev" ] && [ "$(revision jarv-os-workspace-1)" = "$rev" ]; then
  echo "main $rev bereits aktiv"
  exit 0
fi
# Nur erfolgreiche Push-Prüfungen derselben Revision übernehmen.
runs=$(curl -fsS --max-time 20 "https://api.github.com/repos/NikGro/jarv-os/actions/workflows/checks.yml/runs?branch=main&event=push&head_sha=$rev&per_page=1")
ready=$(printf '%s' "$runs" | python3 -c '
import json,sys
runs=json.load(sys.stdin)["workflow_runs"]
if not runs or runs[0]["status"]!="completed":
 print("pending")
elif runs[0]["head_sha"]==sys.argv[1] and runs[0]["conclusion"]=="success":
 print("ready")
else:
 sys.exit("Prüfung nicht erfolgreich für "+sys.argv[1])
' "$rev")
[ "$ready" = ready ] || { echo "Warte auf Prüfung für $rev"; exit 0; }
[ "$(git branch --show-current)" = main ]
[ -z "$(git status --porcelain)" ] || { echo "Lokale Änderungen, Update abgebrochen"; exit 1; }
if [ -f .git/shallow ]; then
  git fetch --unshallow "$repo" refs/heads/main
else
  git fetch "$repo" refs/heads/main
fi
[ "$(git rev-parse FETCH_HEAD)" = "$rev" ]
git merge --ff-only "$rev"
[ "$(git rev-parse HEAD)" = "$rev" ]
# Änderungen an Host-Freigaben, Diensten und Volumes erst nach Prüfung zulassen.
echo 'e0c59b866a3af6acc4f5ac0a79edf77b5013932a3856a1f242837d82022fce63  compose.yaml' | sha256sum -c -
export DOCKER_BUILDKIT=1
build() { docker build --label "org.opencontainers.image.revision=$rev" --target "$2" -t "$1:candidate" .; }
build jarv-os runtime
build jarv-os-workspace workspace
docker tag "$(docker inspect -f '{{.Image}}' jarv-os-jarvos-1)" jarv-os:previous
docker tag "$(docker inspect -f '{{.Image}}' jarv-os-workspace-1)" jarv-os-workspace:previous
activate() {
  docker tag "jarv-os:$1" jarv-os:latest &&
  docker tag "jarv-os-workspace:$1" jarv-os-workspace:latest &&
  docker compose -p jarv-os -f compose.yaml up -d --wait --wait-timeout 120 --no-build --no-deps jarvos workspace &&
  curl -fsS --max-time 10 http://127.0.0.1:8040/health >/dev/null
}
if ! activate candidate; then
  echo "Gesundheitsprüfung fehlgeschlagen, stelle vorherige Images wieder her"
  activate previous
  exit 1
fi
echo "main $rev aktiv"
