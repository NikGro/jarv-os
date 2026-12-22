# Projekt-Server

Der zentrale Server neben den Jarv-OS-Geräten. Geräte halten eine ausgehende Verbindung zu ihm, deshalb braucht zuhause niemand eine Portfreigabe oder einen Tunnel. Er speichert nichts.

- **Umzug** (`/moves/`): nimmt die Daten eines früheren Assistenten entgegen und reicht sie an das eigene Jarv-OS weiter, siehe [Kapitel 3](../docs/03-agent-und-wissen.md). Diese Daten kann der Server beim Durchreichen lesen.
- **Apps** (`/device`, `/connect/`): reicht Ende-zu-Ende-verschlüsselte Nachrichten zwischen App und Gerät weiter und sieht nur Bytes, siehe [Kapitel 5](../docs/05-oberflaeche-und-sync.md#verbindung-zwischen-jarv-os-und-dem-handy). Die Gegenstelle im Core kommt mit der App.

## Betreiben

```sh
cd relay
docker compose up -d --build     # lauscht auf 127.0.0.1:8041
```

Davor gehört ein Reverse-Proxy mit TLS und eigener Domain. Er reicht WebSockets durch, trägt die Adresse der Gegenstelle in `X-Forwarded-For` ein, lässt Anfragen bis 3 MiB zu und protokolliert keine Pfade, Zugangsdaten oder Inhalte. Ein Wartelimit von mindestens einer Minute genügt, der Server hält die Verbindungen mit Pings offen. Ohne eigenen Proxy übernimmt Caddy das samt Zertifikat:

```sh
JARVOS_RELAY_DOMAIN=jarv.example.org docker compose --profile caddy up -d --build
```

Danach dem Jarv-OS-Gerät die Adresse ohne Pfad geben und neu starten:

```sh
JARVOS_RELAY_URL=https://jarv.example.org docker compose up -d
```

Je Domain läuft genau ein Server. Er nimmt höchstens 512 Geräte an und je Adresse 60 neue Verbindungen in der Minute.

## Entwickeln

`pnpm dev:relay` startet ihn auf `127.0.0.1:8080`. Port und Adresse ändern `JARVOS_RELAY_PORT` und `JARVOS_RELAY_HOST`.
