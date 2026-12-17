# Projekt-Server

Der Projekt-Server macht Jarv-OS von unterwegs erreichbar, ohne Portfreigabe und ohne Tunnel. Das Gerät zuhause hält eine ausgehende Verbindung zu ihm; die App verbindet sich mit ihm, und er reicht die Nachrichten weiter. Alles ist Ende-zu-Ende-verschlüsselt: Der Projekt-Server sieht nur Bytes, speichert nichts und kennt keine Passwörter. Wie das funktioniert, steht in [Kapitel 5](../docs/05-oberflaeche-und-sync.md#verbindung-zwischen-jarv-os-und-dem-handy).

## Betreiben

Auf einem Server mit öffentlicher Domain, deren DNS-Eintrag auf ihn zeigt:

```sh
cd relay
JARVOS_RELAY_DOMAIN=relay.example.org docker compose up -d
```

Caddy holt das TLS-Zertifikat selbst. Danach dem Jarv-OS-Gerät die Adresse geben, im `compose.yaml` zuhause oder per Umgebung:

```sh
JARVOS_RELAY_URL=wss://relay.example.org docker compose up -d
```

In den Einstellungen unter „Apps koppeln“ steht dann „Von unterwegs erreichbar“, und der QR-Code enthält die Adresse.

## Entwickeln

```sh
pnpm dev:relay          # Projekt-Server auf ws://127.0.0.1:8080
JARVOS_RELAY_URL=ws://127.0.0.1:8080 pnpm dev
```

Einstellungen über Umgebungsvariablen: `JARVOS_RELAY_PORT` (Standard 8080) und `JARVOS_RELAY_HOST` (Standard `0.0.0.0`).
