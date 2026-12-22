#!/bin/sh
# Startet das gebaute Abbild in QEMU und prüft es von innen (test.service). Das Abbild selbst
# bleibt unverändert. Braucht QEMU und OVMF. Aufruf: os/test.sh [Minuten]
set -eu
cd "$(dirname "$0")"
image="build/jarv-os_$(cat mkosi.version).qcow2"
log=build/test.log
minutes=${1:-15}
unit=$(base64 -w0 test.service)

echo > "$log"
qemu-system-x86_64 -machine q35,accel=kvm:tcg -cpu max -smp 4 -m 4096 -display none -no-reboot \
  -snapshot \
  -drive if=pflash,format=raw,readonly=on,file=/usr/share/OVMF/OVMF_CODE_4M.fd \
  -drive if=pflash,format=raw,file=/usr/share/OVMF/OVMF_VARS_4M.fd \
  -drive "if=virtio,file=$image" -nic user,model=virtio-net-pci -serial "file:$log" \
  -smbios "type=11,value=io.systemd.credential.binary:systemd.extra-unit.jarvos-test.service=$unit" \
  -smbios 'type=11,value=io.systemd.stub.kernel-cmdline-extra=systemd.wants=jarvos-test.service' &
qemu=$!

for _ in $(seq $((minutes * 12))); do
  if grep -aq '^PRUEFUNG-ENDE' "$log" || ! kill -0 "$qemu" 2>/dev/null; then break; fi
  sleep 5
done
kill "$qemu" 2>/dev/null || true
tail -n 150 "$log"
grep -aq '^PRUEFUNG-BESTANDEN' "$log"
