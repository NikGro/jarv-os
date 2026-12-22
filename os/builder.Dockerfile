# Werkzeuge zum Bauen des Abbilds; so braucht der Rechner selbst nur Docker.
FROM debian:trixie-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    btrfs-progs ca-certificates cpio debian-archive-keyring dosfstools erofs-utils kmod mkosi mtools \
    podman python3-pefile qemu-utils systemd-boot systemd-boot-tools systemd-container \
    systemd-repart systemd-ukify xz-utils zstd \
  && rm -rf /var/lib/apt/lists/*
