# Jarv-OS

![Logo von Jarv-OS: ein oranges, rundes Wesen mit Monokel](docs/logo.png)

**Ein Betriebssystem für genau einen persönlichen KI-Agenten.**
So einfach wie Home Assistant OS, so fähig wie Hermes oder OpenClaw, und so angenehm wie ChatGPT oder Gemini.

> Das System heißt Jarv-OS. Den eigenen Agenten benennt jeder Nutzer selbst.

## Die Idee in fünf Sätzen

1. Man spielt ein Image auf einen Mini-PC, einen Raspberry Pi 5 oder eine VM, öffnet `http://jarv-os.local` und hat nach zehn Minuten einen eigenen Agenten.
2. Das OS **ist** die Umgebung des Agenten: Er hat einen eigenen Arbeitsplatz mit Shell, Dateien, Browser und Desktop. Eine zweite VM braucht es nicht, aber der Agent bleibt vom Systemkern abgeschottet.
3. Alles, was der Agent hat oder tut, ist **sichtbar und bedienbar**: Wächter und Helfer, Skills, Werkzeuge (MCP), Auslöser, Aufgaben, Gedächtnis. Das gibt es als eigene Oberflächen, nicht nur als Chattext.
4. In Web und Apps ist der Chat **voller kleiner UI-Elemente**, die an echten, überall synchronen Objekten hängen. In Telegram & Co. antwortet der Agent kanalgerecht, mit demselben Gedächtnis. Sprechen und Vorlesen sind eingebaut.
5. Der Agent ist **proaktiv und bleibt dran**: Ein fester Aufgaben-Wächter, Zeitpläne und Ereignis-Auslöser (Webhooks, E-Mail, Smart Home) antworten im Chat, mit aktuellem Kontext. Übernommene Arbeit bleibt offen, bis ein unabhängiger Prüfer sie als erledigt bestätigt. Leere Versprechen fängt das System ab.

Als KI-Anbieter stehen Claude, ChatGPT über Codex und Google Gemini zur Wahl. Deutsch und Englisch von Anfang an, weitere Sprachen folgen.

## Dokumentation

| # | Dokument | Inhalt |
|---|----------|--------|
| 0 | [Entscheidungen](docs/00-entscheidungen.md) | Was bereits festgelegt ist |
| 1 | [Vision & Prinzipien](docs/01-vision-und-prinzipien.md) | Zielgruppe, Erlebnis, Leitprinzipien, Abgrenzung |
| 2 | [Systemarchitektur](docs/02-architektur.md) | Schichten, Supervisor, Core, Arbeitsplätze (Incus), Erweiterungen, Jarv-OS-Werkzeuge zuerst |
| 3 | [Agent, Wissen & Lernen](docs/03-agent-und-wissen.md) | Ein Agent und Subagenten, Charakter · Nutzer · Regeln · Journal, Zeichenlimits, mehrere Personen, Skills vs. Werkzeuge, Katalog, Lern- und Synchronitäts-Wächter, Modelle |
| 4 | [Proaktivität](docs/04-proaktivitaet.md) | Chat, Aufgaben-Wächter, Zeitpläne, Ereignis-Auslöser, offene Arbeit |
| 5 | [Oberfläche, Widgets, Sprache & Sync](docs/05-oberflaeche-und-sync.md) | Objektmodell, Kanäle, Mini-UI, Sprachein- und -ausgabe, Gestaltung (Akzent aus dem Wesen, Dunkel/Hell), Mehrsprachigkeit, Hintergrundarbeit & Gedanken, Verbindung zum Handy, 3D-Wesen, Bildschirm am Gerät |
| 6 | [Sicherheit & Vertrauen](docs/06-sicherheit-und-vertrauen.md) | Berechtigungen (proaktiv als Standard), Tresor, Prompt-Injection, Undo |
| 7 | [Technik & Roadmap](docs/07-technik-und-roadmap.md) | Stack-Empfehlung, Repo-Struktur, Lizenz, Meilensteine |
| 8 | [Offene Fragen](docs/08-offene-fragen.md) | Entscheidungen, die noch ausstehen |
| 9 | [Ideen und nächste Schritte](docs/09-ideen.md) | Gewünschtes, das noch nicht umgesetzt ist, für den nächsten Release und später |

## Repository

```
jarv-os/
├── core/                   # Core (TypeScript): Event-Log in SQLite, Live-Sync, Wissen, Agent
├── web/                    # Web-GUI (React + Vite): Chat mit Plan, Auslöser, Arbeitsplatz mit Skills & Tools, Gedächtnis, Einstellungen
├── workspace/              # Arbeitsplatz-Dienst: Befehle, Dateien, Programme, SSH, Browser und Abläufe der Auslöser im Zuhause des Agenten
├── relay/                  # Projekt-Server: Import früherer Assistenten, Verbindung zwischen App und Gerät, Fehlerberichte
├── tools/                  # Werkzeug-Sammlung: Werkzeuge für den Agenten, Beiträge per Pull-Request
├── packages/
│   ├── schema/             # gemeinsame Typen: Objekte, Aktionen, Events, Sync, JSON-Patch
│   ├── sdk/                # Client, der den Zustand des Cores live spiegelt, dazu Helfer für Gespräche und Mitteilungen
│   ├── i18n/               # Übersetzungen (Deutsch, Englisch)
│   ├── tunnel/             # Schlüssel, Verschlüsselung und Protokoll zwischen App, Projekt-Server und Gerät
│   └── theme/              # Design-Tokens: Akzent aus der Farbe des Wesens, Dunkel/Hell
├── docs/                   # Konzept (Kapitel 0–9)
├── Dockerfile, compose.yaml # Start per docker compose auf jedem Linux (Core mit Web-GUI, Arbeitsplatz, Sprache)
├── scripts/                # Doku-Prüfung (check_docs.py)
├── .github/workflows/      # CI: alle Prüfungen und die Images bei jedem Push
├── ios/                    # iPhone-App (Swift): zeigt die Web-GUI des Geräts, zuhause und unterwegs
├── os/                     # Betriebssystem-Abbild (mkosi), Updates und Boot-Test
├── CONTRIBUTING.md         # Arbeitsregeln, Best Practices, Glossar
├── CLAUDE.md               # Hinweise für Claude als Mitarbeiter
└── LICENSE                 # Apache-2.0
```

Die vollständige geplante Struktur steht in [Kapitel 7](docs/07-technik-und-roadmap.md#vorgeschlagene-repo-struktur-monorepo).

## Ausprobieren

**Als Betriebssystem in einer VM:** Das neueste [Release](https://github.com/NikGro/jarv-os/releases/latest) enthält ein fertiges VM-Abbild (`jarv-os_<version>.qcow2.xz`, entpacken mit `xz -d`). Die VM braucht UEFI, 4 GB Arbeitsspeicher und 64 GB Platz. Auf einer Synology importiert man es im Virtual Machine Manager als Festplatten-Image und wählt beim Anlegen der VM die Firmware UEFI. Beim ersten Start lädt sie ihre Container herunter, das dauert ein paar Minuten; danach erreicht man sie unter `http://jarv-os.local`. Updates kommen als eines für alles unter **Einstellungen → Updates**; startet eine neue Version nicht sauber, kehrt das Gerät zur bisherigen zurück.

**Auf jedem Linux mit Docker:**

```sh
docker compose up -d
```

Unter `http://<rechner>:8040` das Konto anlegen. Jede Installation gehört genau einer Person. Eine alte Installation mit mehreren Konten verlangt vor der Neueinrichtung einen Werksreset; benötigte Daten vorher mit der bisherigen Version sichern.

Beim Einrichten oder unter **Mehr → Einstellungen → KI-Anbieter** einen Anbieter auswählen.

- **Claude** über die geführte Anmeldung oder ein eigenes Setup-Token verbinden.
- **ChatGPT** verwendet den offiziellen Codex-Client. Die Geräteanmeldung muss für das Konto erlaubt sein. Nur den selbst angeforderten Code bei OpenAI eingeben, danach zu Jarv-OS zurückkehren. Die Verbindung wird nach Bestätigung automatisch aktiviert. Hintergrundarbeit zählt zum Codex-Kontingent.
- **Gemini** verwendet die Google-API. Ein eigenes Google-Cloud-Projekt mit aktivierter Gemini API und einen OAuth-Webclient einrichten. Die angezeigte Rückleitung `https://<host>/connect/gemini` registrieren. HTTP ist nur auf localhost oder 127.0.0.1 möglich. Projekt-ID, Client-ID und Client-Secret eintragen, bei Google anmelden und in Jarv-OS bestätigen.
- Alternativ unterstützen OpenAI und Google einen **API-Schlüssel**. API-Aufrufe können auch im Hintergrund Kosten verursachen. Chat-Abos decken diese Kosten nicht ab.

Beide Wege starten den Core mit der Web-GUI, den Arbeitsplatz (ein eigener Debian-Rechner für den Agenten mit Shell und Dateien, in der Web-GUI zu sehen) sowie Whisper und Piper für Diktat und Vorlesen; die beiden laden beim ersten Start ihre Modelle. Das Mikrofon geben Browser nur über HTTPS oder auf localhost frei. Die Daten des Cores liegen unter Compose im Volume `jarvos-data`, das Zuhause des Agenten in `jarvos-home`; im Betriebssystem in `/var/lib/jarvos`.

Aufs Handy kommt Jarv-OS als Web-App: Auf Android bietet Jarv-OS selbst an, es auf den Startbildschirm zu legen, auf dem iPhone erklärt es den Weg über „Teilen → Zum Home-Bildschirm“. Installieren lässt es sich nur über HTTPS oder `localhost`, so verlangen es die Browser. Die iPhone-App braucht kein HTTPS und erreicht Jarv-OS auch von unterwegs, wenn ein [Projekt-Server](relay/README.md) eingerichtet ist. Im Browser geht das nur über einen eigenen Weg ins Heimnetz, etwa ein VPN.

Hängt ein Bildschirm am Gerät, zeigt dessen Browser unter `http://localhost:8040/#/geraet` den Startbildschirm mit QR-Codes. Die Adresse im Heimnetz, die er anbietet, nennt man über `JARVOS_PUBLIC_URL`, z. B. `JARVOS_PUBLIC_URL=http://jarv-os.local:8040` (mehrere mit Komma getrennt); ohne nimmt Jarv-OS die Adressen seiner Netzwerkkarten. Angezeigt wird nur, was Jarv-OS unter der Adresse selbst erreicht.

**Verbindungen zu Google, Microsoft und iCloud:** Im Arbeitsplatz unter „Skills & Tools → Konnektoren“ öffnet das Katalog-Symbol rechts neben den Reitern die Bibliothek, ebenso bei Skills und Tools. Jede Kachel für Google, Microsoft Outlook und iCloud beschreibt die Funktionen und bietet einen eigenen Knopf zum Hinzufügen. Jedes verbundene Konto zeigt seine Dienste, etwa Kalender, Mail und Erinnerungen. Anbieter ohne App-Registrierung zeigen „Einrichtung erforderlich“. iCloud braucht nur ein app-spezifisches Passwort. Für Google und Microsoft trägt die Verwaltung einmal eine eigene App-Registrierung ein:

- **Google:** In der Google Cloud Console ein Projekt anlegen, Gmail API, Google Calendar API und Google Tasks API aktivieren und eine OAuth-Client-ID vom Typ „Webanwendung“ erstellen. Als Weiterleitungs-URI `<adresse>/connect/google/callback` eintragen, also die Adresse, unter der man Jarv-OS im Browser öffnet (Google erlaubt `http` nur für `localhost`, sonst braucht es HTTPS). Dann `JARVOS_GOOGLE_CLIENT_ID` und `JARVOS_GOOGLE_CLIENT_SECRET` setzen.
- **Microsoft:** Im Microsoft Entra Admin Center eine App registrieren („Konten in einem beliebigen Organisationsverzeichnis und persönliche Microsoft-Konten“), unter „Authentifizierung“ öffentliche Clientflows erlauben und die Berechtigungen `Mail.ReadWrite`, `Calendars.ReadWrite`, `Tasks.ReadWrite` und `User.Read` hinzufügen. Dann `JARVOS_MICROSOFT_CLIENT_ID` setzen.


## Entwickeln

Voraussetzungen: Node.js 22 (siehe `.nvmrc`), pnpm 10, Python 3 (für die Doku-Prüfung).

```sh
pnpm install
pnpm dev      # startet Core (Port 8040) und Web-GUI (http://localhost:5173)
pnpm check    # Format, Lint, Typen, ungenutzter Code, Tests, Doku-Links
pnpm build    # baut die Web-GUI; der Core liefert sie danach selbst auf Port 8040 aus
```

Der Core speichert seine Daten in `core/data/` (änderbar mit `JARVOS_DATA_DIR`): Datenbank mit Objekten, Event-Log und Gesprächsarchiv (`jarvos.db`), Wissen mit Charakter, Über dich, Memory, Entscheidungen und Skills (`wissen/`), Sitzungen von Claude Code (`claude/`) sowie Zugänge (`geheim/`, nur für den Core lesbar: Benutzername und Hash des Passworts, Hashes der Sitzungen, Zugang zum KI-Anbieter, verschlüsselt der Tresor und die Zugänge der Verbindungen).

**Arbeitsplatz in der Entwicklung:** `pnpm dev:workspace` startet den Arbeitsplatz-Dienst auf `127.0.0.1:7070` mit dem Zuhause `workspace/data/zuhause`; danach den Core mit `JARVOS_WORKSPACE_URL=http://127.0.0.1:7070 pnpm dev` starten. Achtung: Ohne Container laufen die Befehle des Agenten als dein eigener Nutzer. Für echtes Arbeiten ist `docker compose` gedacht. Den Browser findet der Dienst unter `/usr/bin/chromium`, ein anderes Chromium nennt man mit `JARVOS_CHROMIUM`.

**Zugang zu Claude:** in der Web-GUI verbinden (leeres Gespräch oder Einstellungen). Alternativ liest der Core das Token aus `CLAUDE_CODE_OAUTH_TOKEN`; ein in der Web-GUI eingegebenes Token hat Vorrang.

## Betriebssystem-Abbild

`JARVOS_REGISTRY=<registry> os/build.sh` baut eine Version nach `os/build/`: Core und Arbeitsplatz landen in dieser Registry, das Grundsystem entsteht nur neu, wenn es sich geändert hat. `os/test.sh start` startet das Abbild in QEMU und prüft es von innen, `os/test.sh update` aktualisiert ein Gerät mit dem letzten Release darauf. Eine neue Version entsteht, indem man `os/mkosi.version` erhöht und `os/NEUIGKEITEN.md` anpasst; den Rest erledigt die CI. Der Aufbau steht in [Kapitel 2](docs/02-architektur.md#schicht-0--das-host-os).

## iPhone-App

`ios/build.sh` baut die App auf einem Mac, `ios/test.sh` prüft ihren Tunnel gegen Core und Projekt-Server, `ios/start.sh` startet und berührt sie im Simulator, ohne Gerät und gekoppelt, und `ios/use.sh` bedient sie dort wie eine Person; alles macht auch die CI. Neu veröffentlicht wird sie nur, wenn sich `ios/version.json` ändert und Tunnel, Bau und Start bestehen; das Bedienen läuft danach und hält sie nicht auf. Bestand derselbe Commit schon auf seinem Zweig, veröffentlicht `main` genau diese App, ohne sie neu zu bauen. Die Oberfläche kommt vom Gerät, deshalb braucht die App selten ein Update.

## Tests und Betrieb

Für den vollständigen Testlauf sind jq und Chromium erforderlich. Setze JARVOS_CHROMIUM auf den absoluten Browserpfad. Nach pnpm check und pnpm build startet im Verzeichnis workspace der Befehl node --import tsx scripts/check-ui.js den UI-Test mit synthetischen Daten. Der Port 8080 auf Loopback muss frei sein.

Der Core übernimmt beim Start weiterhin ältere Einzelkonto-Zugänge, früheres Nutzerwissen, Regeln und Notizbuch, alte Auslöser sowie das frühere Archiv-Schema. Die vorherige produktive Revision `4d8dc89` ist ein getesteter Ausgangspunkt. Für weiter zurückliegende Stände gilt die Unterstützung für diese bekannten Datenformate.

## Mitarbeiten

Jede Änderung wird direkt sauber umgesetzt, nie gestapelt, und nach jedem Schritt geprüft. Details und Checkliste: [CONTRIBUTING.md](CONTRIBUTING.md).

## Status

Phase 0 (Fundament) läuft. Das geht heute:

- **Betriebssystem:** ein unveränderliches VM-Abbild mit einem Update für alles, das nur Geändertes lädt, oder `docker compose` auf jedem Linux.
- **Chat:** ein fester Chat und Projekte für größere Themen, mit Markdown, lebenden Karten, Antwortknöpfen und UI-Bausteinen mitten in der Antwort. Aufgaben sind der gemeinsame Plan. Alle Gespräche lassen sich im Wortlaut durchsuchen.
- **Wesen:** eine 3D-Figur mit Fell, die mitdenkt, arbeitet und schläft, gestaltet im Baukasten; die Akzentfarbe der Oberfläche folgt ihr.
- **Gedächtnis:** Charakter, Über dich, Memory und eine Liste der Entscheidungen, an die sich alle Wächter halten. Nach einer Gesprächspause legt der Lern-Wächter ab, was er gelernt hat.
- **Proaktivität:** Der Aufgaben-Wächter bringt offene Aufgaben Schritt für Schritt voran, der Herzschlag prüft jede Minute, was neu ist, und Auslöser (Zeit, Webhook, Skript) wecken Jarv über einen frei gestalteten Ablauf.
- **Skills & Tools:** Skills, die Jarv selbst schreibt oder die man aus Katalogen übernimmt, Verbindungen zu Google, Microsoft und iCloud, MCP-Server aus der Registry oder von Hand, installierte Programme mit ihrem Zweck und eine Suche nach Linux-Paketen, dazu die [Werkzeug-Sammlung](tools/README.md) für Beiträge.
- **Bedienen auf Zuruf:** Jarv ändert Einstellungen und sein Aussehen, sieht Ressourcen, Updates und Verbindungen und zeigt etwa den QR-Code der iPhone-App im Chat. Vor Folgenreichem fragt er.
- **Arbeitsplatz:** ein Debian-Container mit Shell, Dateien und Chromium, in dem Jarv auch Programme installiert und andere Rechner per SSH erreicht. Man sieht live, was Jarv dort tut, und kann Bilder, PDFs und Markdown ansehen; eine eigene Shell gibt es bewusst nicht. Gefährliche Befehle brauchen eine Freigabe, Passwörter kommen aus dem Tresor, ohne dass Jarv sie sieht.
- **KI-Anbieter:** Claude, ChatGPT oder Gemini.
- **Sprache:** Diktieren und Vorlesen, auf dem Gerät mit Whisper und Piper oder über den Browser. Oberfläche in Deutsch und Englisch.
- **Handy:** als installierbare Web-App oder als iPhone-App über SideStore, einzurichten unter **Einstellungen → App**.
- **Projekt-Server:** ein eigener kleiner Container für den Import früherer Assistenten, die iPhone-App unterwegs und Fehlerberichte, siehe [`relay/`](relay/README.md).

Den genauen Stand zeigt die [Roadmap](docs/07-technik-und-roadmap.md#phase-0--fundament-prototyp), die Grundsatzentscheidungen stehen in [Kapitel 0](docs/00-entscheidungen.md), offene Fragen in [Kapitel 8](docs/08-offene-fragen.md).

## Lizenz

Apache-2.0, siehe [LICENSE](LICENSE) und [Kapitel 7](docs/07-technik-und-roadmap.md#lizenz).
