#!/bin/sh
# Baut eine Version von Jarv-OS nach os/build/. Braucht Docker mit buildx, jq und eine Registry,
# in die man schreiben darf (JARVOS_REGISTRY); aus ihr laden die Geräte Core und Arbeitsplatz.
#
# Das Grundsystem entsteht nur neu, wenn sich daran etwas geändert hat oder ein neuer Monat
# frische Debian-Pakete bringt. Sonst gehört das der letzten Version auch zu dieser.
set -eu
cd "$(dirname "$0")"
: "${JARVOS_REGISTRY:=ghcr.io/nikgro}"
: "${JARVOS_RELEASES:=https://github.com/NikGro/jarv-os/releases}"
version=$(cat mkosi.version)
month=${version%.*}
tag=${JARVOS_TAG:-$version}
rm -rf build
mkdir build

# --- Container -------------------------------------------------------------------------------
# entry <Name> <Adresse zum Laden> <Adresse zum Nachsehen>: Prüfsumme und Schichten eines Images
entry() {
  inspect() { docker buildx imagetools inspect --raw "$1"; }
  digest=$(inspect "$3" | jq -r '.manifests // [] | map(select(.platform.architecture == "amd64"
    and .platform.os == "linux"))[0].digest // empty')
  [ -n "$digest" ] ||
    digest=$(docker buildx imagetools inspect --format '{{.Manifest.Digest}}' "$3")
  inspect "${3%:*}@$digest" | jq --arg name "$1" --arg ref "$2@$digest" '{
    ($name): { ref: $ref, layers: (.layers | map({ (.digest): .size }) | add) } }'
}

# image <Name> <Stufe im Dockerfile>
image() {
  docker buildx build --push --provenance=false --build-arg "PACKAGES=$month" --target "$2" \
    --cache-from "type=registry,ref=$JARVOS_REGISTRY/$1:cache" \
    --cache-to "type=registry,ref=$JARVOS_REGISTRY/$1:cache,mode=max" \
    -t "$JARVOS_REGISTRY/$1:$tag" .. >&2
  entry "$1" "$JARVOS_REGISTRY/$1" "$JARVOS_REGISTRY/$1:$tag"
}

image jarv-os runtime > build/images
image jarv-os-workspace workspace >> build/images
# Dieselben Versionen wie in compose.yaml. Der Spiegel von Google liefert dieselben Images wie
# Docker Hub, ohne dessen Limit für geteilte Rechner.
for source in $(docker compose -f ../compose.yaml config --images | grep '^rhasspy/'); do
  name=${source%:*}
  entry "${name##*/}" "docker.io/$name" "mirror.gcr.io/$source" >> build/images
done

# --- Grundsystem -----------------------------------------------------------------------------
key=$month-$(git ls-files -s builder.Dockerfile mkosi.conf mkosi.extra mkosi.postinst.chroot \
  mkosi.repart | sha256sum | cut -c1-16)
last=$(curl -fsSL "$JARVOS_RELEASES/latest/download/version.json" || echo '{}')
base=$(echo "$last" | jq -r --arg key "$key" 'select(.base.key == $key).base.version // empty')
new=
if [ -z "$base" ]; then
  base=$version
  new=1
fi
jq -s --arg version "$version" --arg base "$base" --arg key "$key" \
  '{ version: $version, base: { version: $base, key: $key }, images: add }' \
  build/images > build/version.json
rm build/images

name=jarv-os_$base
if [ -n "$new" ]; then
  docker build -t jarv-os-builder -f builder.Dockerfile .
  docker run --rm --privileged -v "$PWD:/os" -w /os jarv-os-builder sh -euc '
    mkosi --extra-tree=build/version.json:/usr/lib/jarvos/version.json build
    cd build
    qemu-img convert -O qcow2 "$1.raw" "$1.qcow2"
    qemu-img resize "$1.qcow2" 64G
    rm -rf "$1" "$1.raw" "$1.esp.raw"
    xz -T0 "$1.root.raw" "$1.qcow2"
  ' build "$name"
else
  for file in "$name.qcow2.xz" "$name.root.raw.xz" "$name.efi"; do
    curl -fsSL --retry 3 -o "build/$file" "$JARVOS_RELEASES/latest/download/$file"
  done
fi

# --- Veröffentlichung ------------------------------------------------------------------------
cd build
cp ../NEUIGKEITEN.md .
files='{}'
for file in "$name.root.raw.xz" "$name.efi"; do
  files=$(echo "$files" | jq --arg name "$file" --argjson size "$(stat -c %s "$file")" \
    --arg sha256 "$(sha256sum "$file" | cut -d' ' -f1)" '.[$name] = { $size, $sha256 }')
done
jq --argjson files "$files" '.files = $files' version.json > new.json
mv new.json version.json
sha256sum "$name.qcow2.xz" "$name.root.raw.xz" "$name.efi" NEUIGKEITEN.md version.json > SHA256SUMS
ls -lh
