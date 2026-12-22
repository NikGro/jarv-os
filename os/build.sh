#!/bin/sh
# Baut das Betriebssystem-Abbild nach os/build/. Braucht Docker und die Images jarv-os:latest
# und jarv-os-workspace:latest (docker compose build im Wurzelordner).
set -eu
cd "$(dirname "$0")"

rm -rf build
mkdir -p build/images
# Dieselben Images wie in compose.yaml; sie liegen fest im Abbild, nichts wird nachgeladen.
images=$(docker compose -f ../compose.yaml config --images)
docker save -o build/layers.tar $images
docker build -t jarv-os-builder -f builder.Dockerfile .
builder() {
  docker run --rm --privileged -v "$PWD:/os" -w /os jarv-os-builder sh -euc "$@"
}

# Jedes Image auf eine Schicht bringen: Die Markierungen für Gelöschtes zwischen den Schichten
# sind Gerätedateien, und die lässt mkosi nicht zu.
builder '
  layers="podman --root /os/build/layers --runroot /tmp/layers --storage-driver overlay"
  $layers load -q -i build/layers.tar
  for image; do
    # Nur der Name zählt; die Version steht in compose.yaml.
    name=${image##*/}
    echo "FROM $image" | $layers build -q --pull=never --format docker --squash-all -t "$image" -
    $layers push -q "$image" "containers-storage:[overlay@/os/build/images+/tmp/images]localhost/${name%:*}"
  done
  tar -C build/images -cf build/images.tar --numeric-owner --xattrs --xattrs-include="*" .
' images $images

# Die Zwischenstände sind groß, darum gehen sie, sobald sie niemand mehr braucht.
builder '
  rm -rf build/layers build/layers.tar build/images
  mkosi build
  cd build
  rm -rf images.tar "$1" "$1.esp.raw"
  qemu-img convert -O qcow2 "$1.raw" "$1.qcow2"
  qemu-img resize "$1.qcow2" 64G
  rm "$1.raw"
  # GitHub nimmt je Datei höchstens 2 GB. test.sh braucht das ausgepackte Abbild.
  xz -T0 "$1.root.raw"
  xz -T0 -k "$1.qcow2"
  cp ../NEUIGKEITEN.md .
  sha256sum "$1.qcow2.xz" "$1.root.raw.xz" "$1.efi" NEUIGKEITEN.md > SHA256SUMS
' build "jarv-os_$(cat mkosi.version)"
ls -lh build
