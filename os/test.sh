#!/bin/sh
# Prüft die gebaute Version in QEMU von innen (test.service). Braucht QEMU, OVMF, Python und jq.
#
#   os/test.sh start  [Minuten]   das neue Abbild auf einer leeren Festplatte
#   os/test.sh update [Minuten]   ein Gerät mit dem letzten Release, das sich hierauf aktualisiert
set -eu
cd "$(dirname "$0")"
: "${JARVOS_RELEASES:=https://github.com/NikGro/jarv-os/releases}"
mode=$1
minutes=${2:-15}
version=$(cat mkosi.version)
test=build/test-$mode
log=$test/log
base() { jq -r .base.version "$1"; }
rm -rf "$test"
mkdir -p "$test"

case $mode in
  start)
    image=jarv-os_$(base build/version.json).qcow2.xz
    if [ "$image" != "jarv-os_$version.qcow2.xz" ]; then
      echo 'Das Grundsystem ist unverändert und schon geprüft.'
      exit 0
    fi
    xz -dkc "build/$image" > "$test/disk.qcow2"
    ;;
  update)
    if ! curl -fsSL -o "$test/last.json" "$JARVOS_RELEASES/latest/download/version.json"; then
      echo 'Es gibt noch kein Release, von dem aus man aktualisieren könnte.'
      exit 0
    fi
    curl -fsSL "$JARVOS_RELEASES/latest/download/jarv-os_$(base "$test/last.json").qcow2.xz" |
      xz -dc > "$test/disk.qcow2"
    ;;
esac

# Die Veröffentlichung, wie das Gerät sie auf GitHub fände; der Rechner ist für die VM 10.0.2.2.
mkdir -p "$test/web/latest" "$test/web/download"
ln -s "$PWD/build" "$test/web/latest/download"
ln -s "$PWD/build" "$test/web/download/v$version"
python3 -m http.server -d "$test/web" 8099 > /dev/null 2>&1 &
server=$!

credential() {
  printf 'type=11,value=io.systemd.credential.binary:%s=%s' "$1" "$(base64 -w0)"
}
unit=$(sed "s/@VERSION@/$version/g" test.service | credential systemd.extra-unit.jarvos-test.service)
source=$(printf '[Service]\nEnvironment=JARVOS_RELEASES=http://10.0.2.2:8099\n' |
  credential systemd.unit-dropin.jarvos-update@.service)

echo > "$log"
qemu-system-x86_64 -machine q35,accel=kvm:tcg -cpu max -smp 4 -m 4096 -display none \
  -drive if=pflash,format=raw,readonly=on,file=/usr/share/OVMF/OVMF_CODE_4M.fd \
  -drive if=pflash,format=raw,snapshot=on,file=/usr/share/OVMF/OVMF_VARS_4M.fd \
  -drive "if=virtio,file=$test/disk.qcow2" -nic user,model=virtio-net-pci -serial "file:$log" \
  -smbios "$unit" -smbios "$source" \
  -smbios 'type=11,value=io.systemd.stub.kernel-cmdline-extra=systemd.wants=jarvos-test.service' &
qemu=$!

for _ in $(seq $((minutes * 12))); do
  if grep -aq '^PRUEFUNG-ENDE' "$log" || ! kill -0 "$qemu" 2>/dev/null; then break; fi
  sleep 5
done
kill "$qemu" "$server" 2>/dev/null || true
rm -f "$test/disk.qcow2"
tail -n 200 "$log"
grep -aq '^PRUEFUNG-BESTANDEN' "$log"
