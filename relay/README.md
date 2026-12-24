# Projekt-Server

Der zentrale Server neben den Jarv-OS-Geräten. Geräte halten eine ausgehende Verbindung zu ihm, deshalb braucht zuhause niemand eine Portfreigabe. Er speichert nur, wie man Meldende eines Fehlers erreicht.

- **Import** (`/moves/`): nimmt die Daten eines früheren Assistenten entgegen und reicht sie in Stücken an das eigene Jarv-OS weiter, siehe [Kapitel 3](../docs/03-agent-und-wissen.md). Diese Daten kann der Server beim Durchreichen lesen.
- **Apps** (`/device`, `/connect/`): reicht Ende-zu-Ende-verschlüsselte Nachrichten zwischen App und Gerät weiter und sieht nur Bytes, siehe [Kapitel 5](../docs/05-oberflaeche-und-sync.md#verbindung-zwischen-jarv-os-und-dem-handy).
- **Fehlerberichte** (`/reports`): trägt sie mit dem GitHub-Zugang des Projekts als Issue ein, höchstens fünf je Adresse in der Stunde und 50 am Tag. Issues sind öffentlich, deshalb bleibt eine angegebene Kontaktmöglichkeit auf dem Server.

## Betreiben

```sh
cd relay
docker compose up -d --build     # lauscht auf 127.0.0.1:8041
```

Davor gehört ein Reverse-Proxy mit TLS und eigener Domain. Er reicht WebSockets durch, trägt die Adresse der Gegenstelle in `X-Forwarded-For` ein, lässt Anfragen bis 40 MiB zu und protokolliert keine Pfade, Zugangsdaten oder Inhalte. Ein Wartelimit von mindestens einer Minute genügt, der Server hält die Verbindungen mit Pings offen. Ohne eigenen Proxy übernimmt Caddy das samt Zertifikat:

```sh
JARVOS_RELAY_DOMAIN=jarv.example.org docker compose --profile caddy up -d --build
```

Danach dem Jarv-OS-Gerät die Adresse ohne Pfad geben und neu starten:

```sh
JARVOS_RELAY_URL=https://jarv.example.org docker compose up -d
```

Je Domain läuft genau ein Server. Er nimmt höchstens 512 Geräte an und je Adresse 60 neue Verbindungen in der Minute.

### Fehlerberichte

Der Ordner `relay/berichte` (oder `JARVOS_RELAY_REPORTS`) gehört dem Benutzer 1000 und enthält:

- `github-token`: ein [Fine-grained Token](https://github.com/settings/personal-access-tokens/new) nur für dieses Repository mit dem Recht **Issues: Read and write**. Der Server liest die Datei bei jedem Bericht neu; ohne sie nimmt er keine an.
- `kontakte.txt`: legt er selbst an, je Zeile die Nummer des Issues und die Kontaktmöglichkeit.

## Entwickeln

`pnpm dev:relay` startet ihn auf `127.0.0.1:8080`. Port und Adresse ändern `JARVOS_RELAY_PORT` und `JARVOS_RELAY_HOST`.
