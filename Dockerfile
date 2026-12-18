# Jarv-OS ohne eigenes OS-Image. Drei Images aus einer Datei:
#   runtime    (Standard) Core und Web-GUI
#   workspace  der Arbeitsplatz des Agenten: Debian mit Shell, Werkzeugen und eigenem Zuhause
#   relay      der Projekt-Server für den Zugriff von unterwegs (läuft nicht zuhause, siehe relay/)
# Bauen und starten: docker compose up -d   →   http://localhost:8040

FROM node:22-bookworm-slim AS base
ENV CI=true \
    npm_config_store_dir=/pnpm-store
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
RUN --mount=type=cache,id=pnpm,target=/pnpm-store pnpm install --frozen-lockfile
COPY tsconfig.base.json ./
COPY packages packages
COPY web web
RUN pnpm --filter @jarvos/web build

# Arbeitsplatz: ein eigener Linux-Rechner für den Agenten. Er läuft als Nutzer jarv ohne
# Root-Rechte; Programme installiert der Agent mit pip oder npm in sein Zuhause.
FROM base AS workspace
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    bash ca-certificates chromium curl fonts-liberation fonts-noto-color-emoji git jq less nano \
    poppler-utils procps python3 python3-pip ripgrep tesseract-ocr tesseract-ocr-deu tesseract-ocr-eng unzip wget \
  && rm -rf /var/lib/apt/lists/* \
  && groupmod -n jarv node && usermod -l jarv -d /home/jarv -m node \
  && mkdir -p /run/jarvos && chown jarv:jarv /run/jarvos
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    pnpm install --frozen-lockfile --prod --filter "@jarvos/workspace..."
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

# Projekt-Server: reicht verschlüsselte Nachrichten zwischen Apps und Geräten weiter.
FROM base AS relay
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    pnpm install --frozen-lockfile --prod --filter "@jarvos/relay..."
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

# Laufzeit: nur der Core mit seinen Abhängigkeiten, dazu die gebaute Web-GUI
FROM base AS runtime
# Der Paket-Speicher bleibt im Build-Cache statt im Image. Claude Code bringt pro
# Plattform ein eigenes Programm mit; das Image läuft auf glibc, die musl-Varianten fallen weg.
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    pnpm install --frozen-lockfile --prod --filter "@jarvos/core..." \
  && rm -rf node_modules/.pnpm/@anthropic-ai+claude-agent-sdk-linux-*-musl@* \
  && mkdir /data /run/jarvos && chown node:node /data /run/jarvos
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
