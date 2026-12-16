# Jarv-OS ohne eigenes OS-Image: Core und Web-GUI in einem Container.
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
COPY core/package.json core/
COPY web/package.json web/

# Web-GUI bauen (braucht alle Entwicklungsabhängigkeiten)
FROM base AS web
RUN --mount=type=cache,id=pnpm,target=/pnpm-store pnpm install --frozen-lockfile
COPY tsconfig.base.json ./
COPY packages packages
COPY web web
RUN pnpm --filter @jarvos/web build

# Laufzeit: nur der Core mit seinen Abhängigkeiten, dazu die gebaute Web-GUI
FROM base AS runtime
# Der Paket-Speicher bleibt im Build-Cache statt im Image. Claude Code bringt pro
# Plattform ein eigenes Programm mit; das Image läuft auf glibc, die musl-Varianten fallen weg.
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    pnpm install --frozen-lockfile --prod --filter "@jarvos/core..." \
  && rm -rf node_modules/.pnpm/@anthropic-ai+claude-agent-sdk-linux-*-musl@* \
  && mkdir /data && chown node:node /data
COPY tsconfig.base.json ./
COPY packages packages
COPY core core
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
