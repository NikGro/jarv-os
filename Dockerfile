# Jarv-OS ohne eigenes OS-Image. Drei Images aus einer Datei:
#   runtime    (Standard) Core und Web-GUI
#   workspace  der Arbeitsplatz des Agenten: Debian mit Shell, Werkzeugen und eigenem Zuhause
#   relay      der Projekt-Server (läuft getrennt von Jarv-OS, siehe relay/README.md)
# Bauen und starten: docker compose up -d   →   http://localhost:8040
#
# Was sich selten ändert, liegt in eigenen Schichten unter dem Code: erst Systempakete, dann
# node_modules. Ein Update lädt nur geänderte Schichten, meist also nur den Code.

FROM node:22-trixie-slim AS base
ENV CI=true
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages/schema/package.json packages/schema/
COPY packages/sdk/package.json packages/sdk/
COPY packages/i18n/package.json packages/i18n/
COPY packages/theme/package.json packages/theme/
COPY packages/tunnel/package.json packages/tunnel/
COPY core/package.json core/
COPY web/package.json web/
COPY workspace/package.json workspace/
COPY relay/package.json relay/

# Web-GUI bauen (braucht alle Entwicklungsabhängigkeiten)
FROM base AS web
RUN --mount=type=cache,id=pnpm,target=/pnpm-store pnpm install --frozen-lockfile --store-dir /pnpm-store
COPY tsconfig.base.json ./
COPY packages packages
COPY web web
COPY ios/version.json ios/
RUN pnpm --filter @jarvos/web build

# Systempakete des Arbeitsplatzes, je Monat (PACKAGES=2026.12) auf neuem Stand.
FROM node:22-trixie-slim AS workspace-system
ARG PACKAGES
# dconf und Poppler benötigen einen Sitzungsbus und GPG. Im Container reichen
# dbus-x11 und gpg ohne systemd-Benutzersitzung und das volle GnuPG-Paket.
# npm 12.2.3 bündelt tar 7.5.22. Patch für CVE-2026-140242 bis zum npm-Update.
RUN echo "Pakete: $PACKAGES" \
  && apt-get update \
  && apt-get upgrade -y --no-install-recommends \
  && apt-get install -y --no-install-recommends \
    bash ca-certificates chromium curl dbus-x11 fonts-liberation fonts-noto-color-emoji git gpg jq less nano \
    openssh-client poppler-utils procps python3 python3-pip ripgrep sudo tesseract-ocr \
    tesseract-ocr-deu tesseract-ocr-eng unzip \
  && rm -rf /var/lib/apt/lists/* \
  && npm install --global npm@12.2.3 --ignore-scripts --no-audit --no-fund \
  && npm pack tar@7.5.24 --ignore-scripts --silent --pack-destination /tmp \
  && node -e "if (require('node:crypto').createHash('sha512').update(require('node:fs').readFileSync('/tmp/tar-7.5.24.tgz')).digest('base64') !== 'to/OxuCk5DeVONcjjODT7aeoRq5NIPPlfPc0tNML+wLlnf6u5BcJz97Uukv3pT3jzorkFhUevylkAiBr+ZmV2w==') process.exit(1)" \
  && tar -xzf /tmp/tar-7.5.24.tgz -C /usr/local/lib/node_modules/npm/node_modules/tar --strip-components=1 \
  && rm /tmp/tar-7.5.24.tgz \
  && rm -rf /root/.npm /root/.cache/node /opt/yarn-* /usr/local/lib/node_modules/corepack \
  && rm -f /usr/local/bin/corepack /usr/local/bin/pnpm /usr/local/bin/pnpx /usr/local/bin/yarn /usr/local/bin/yarnpkg \
  && groupmod -n jarv node && usermod -l jarv -d /home/jarv -m node \
  && mkdir -p /run/jarvos && chown jarv:jarv /run/jarvos \
  && mkdir -p /usr/local/share/jarvos \
  && apt-mark showmanual > /usr/local/share/jarvos/base-packages
COPY workspace/system /

FROM base AS workspace-modules
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    pnpm install --frozen-lockfile --store-dir /pnpm-store --prod --filter "@jarvos/workspace..."

# Arbeitsplatz: ein eigener Linux-Rechner für den Agenten. Er läuft als Nutzer jarv und wird mit
# sudo zu Root, aber nur in diesem Container. Was der Agent mit apt installiert, spielt
# workspace/src/programs.ts nach jedem Start wieder ein; pip und npm installieren ins Zuhause.
FROM workspace-system AS workspace
COPY --from=workspace-modules /app /app
WORKDIR /app
COPY tsconfig.base.json ./
COPY packages/schema packages/schema
COPY workspace workspace

ENV NODE_ENV=production \
    JARVOS_HOME=/home/jarv \
    JARVOS_WORKSPACE_KEY_FILE=/run/jarvos/arbeitsplatz-schluessel \
    NPM_CONFIG_PREFIX=/home/jarv/.local \
    PIP_USER=1 \
    PIP_BREAK_SYSTEM_PACKAGES=1 \
    PATH=/home/jarv/.local/bin:$PATH
VOLUME /home/jarv
EXPOSE 7070
USER jarv
WORKDIR /app/workspace
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:7070/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--import", "tsx", "src/main.ts"]

# Projekt-Server: verbindet Apps und Geräte und vermittelt den Umzug früherer Assistenten.
FROM base AS relay
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    pnpm install --frozen-lockfile --store-dir /pnpm-store --prod --filter "@jarvos/relay..." \
  && rm -rf /root/.npm /root/.cache/node /opt/yarn-* /usr/local/lib/node_modules \
  && rm -f /usr/local/bin/corepack /usr/local/bin/pnpm /usr/local/bin/pnpx /usr/local/bin/yarn /usr/local/bin/yarnpkg /usr/local/bin/npm /usr/local/bin/npx
COPY tsconfig.base.json ./
COPY packages/tunnel packages/tunnel
COPY relay relay
ENV NODE_ENV=production \
    JARVOS_RELAY_PORT=8080
EXPOSE 8080
USER node
WORKDIR /app/relay
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--import", "tsx", "src/main.ts"]

# Systempakete des Cores, je Monat (PACKAGES=2026.12) auf neuem Stand.
FROM node:22-trixie-slim AS runtime-system
ARG PACKAGES
# Codex nutzt den Zertifikatsspeicher des Systems für Anmeldung und Modellanfragen.
RUN echo "Pakete: $PACKAGES" \
  && apt-get update \
  && apt-get upgrade -y --no-install-recommends \
  && apt-get install -y --no-install-recommends ca-certificates \
  && test -s /etc/ssl/certs/ca-certificates.crt \
  && rm -rf /var/lib/apt/lists/* \
  && rm -rf /root/.npm /root/.cache/node /opt/yarn-* /usr/local/lib/node_modules \
  && rm -f /usr/local/bin/corepack /usr/local/bin/pnpm /usr/local/bin/pnpx /usr/local/bin/yarn /usr/local/bin/yarnpkg /usr/local/bin/npm /usr/local/bin/npx \
  && mkdir /data /run/jarvos && chown node:node /data /run/jarvos

# Claude Code bringt pro Plattform ein eigenes Programm mit; das Image läuft auf glibc, die
# musl-Varianten fallen weg.
FROM base AS runtime-modules
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    pnpm install --frozen-lockfile --store-dir /pnpm-store --prod --filter "@jarvos/core..." \
  && rm -rf node_modules/.pnpm/@anthropic-ai+claude-agent-sdk-linux-*-musl@*

# Laufzeit: nur der Core mit seinen Abhängigkeiten, dazu die gebaute Web-GUI
FROM runtime-system AS runtime
COPY --from=runtime-modules /app /app
WORKDIR /app
COPY tsconfig.base.json ./
COPY packages packages
COPY core core
COPY tools tools
COPY --from=web /app/web/dist web/dist

ENV NODE_ENV=production \
    JARVOS_DATA_DIR=/data \
    JARVOS_PORT=8040
VOLUME /data
EXPOSE 8040
USER node
WORKDIR /app/core
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8040/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--import", "tsx", "src/main.ts"]
