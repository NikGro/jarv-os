# Jarv-OS

**Ein Betriebssystem für genau einen persönlichen KI-Agenten.**
So einfach wie Home Assistant OS, so fähig wie Hermes oder OpenClaw, und so angenehm wie ChatGPT oder Gemini.

> Das System heißt Jarv-OS. Den eigenen Agenten benennt jeder Nutzer selbst.

---

## Die Idee in fünf Sätzen

1. Man spielt ein Image auf einen Mini-PC, einen Raspberry Pi 5 oder eine VM, öffnet `http://jarv-os.local` und hat nach zehn Minuten einen eigenen Agenten.
2. Das OS **ist** die Umgebung des Agenten: Er hat einen eigenen Arbeitsplatz mit Shell, Dateien, Browser und Desktop. Eine zweite VM braucht es nicht, aber der Agent bleibt vom Systemkern abgeschottet.
3. Alles, was der Agent hat oder tut, ist **sichtbar und bedienbar**: Wächter und Helfer, Skills, Werkzeuge (MCP), Auslöser, Aufgaben, Gedächtnis. Das gibt es als eigene Oberflächen, nicht nur als Chattext.
4. In Web und Apps ist der Chat **voller kleiner UI-Elemente**, die an echten, überall synchronen Objekten hängen. In Telegram & Co. antwortet der Agent kanalgerecht, mit demselben Gedächtnis. Sprechen und Vorlesen sind eingebaut.
5. Der Agent ist **proaktiv und bleibt dran**: Ein fester Herzschlag, Zeitpläne und Ereignis-Auslöser (Webhooks, E-Mail, Smart Home) antworten im Chat der Person, mit aktuellem Kontext. Übernommene Arbeit bleibt offen, bis ein unabhängiger Prüfer sie als erledigt bestätigt. Leere Versprechen fängt das System ab.

Angetrieben von **Claude** (Opus, Sonnet und Haiku 5.5, je nach Aufgabe; im erweiterten Modus selbst wählbar) über das eigene Claude-Abo. Deutsch und Englisch von Anfang an, weitere Sprachen folgen.

## Dokumentation

| # | Dokument | Inhalt |
|---|----------|--------|
| 0 | [Entscheidungen](docs/00-entscheidungen.md) | Was bereits festgelegt ist |
| 1 | [Vision & Prinzipien](docs/01-vision-und-prinzipien.md) | Zielgruppe, Erlebnis, Leitprinzipien, Abgrenzung |
| 2 | [Systemarchitektur](docs/02-architektur.md) | Schichten, Supervisor, Core, Arbeitsplätze (Incus), Erweiterungen, Jarv-OS-Werkzeuge zuerst |
| 3 | [Agent, Wissen & Lernen](docs/03-agent-und-wissen.md) | Ein Agent und Subagenten, Charakter · Nutzer · Journal, Zeichenlimits, mehrere Personen, Skills vs. Werkzeuge, Katalog, Lern- und Synchronitäts-Wächter, Modelle |
| 4 | [Proaktivität](docs/04-proaktivitaet.md) | Chat, Herzschlag, Zeitpläne, Ereignis-Auslöser, offene Arbeit |
| 5 | [Oberfläche, Widgets, Sprache & Sync](docs/05-oberflaeche-und-sync.md) | Objektmodell, Kanäle, Mini-UI, Sprachein- und -ausgabe, Gestaltung (Akzent aus dem Wesen, Dunkel/Hell), Mehrsprachigkeit, Hintergrundarbeit & Gedanken, Verbindung zum Handy, 3D-Wesen, Bildschirm am Gerät |
| 6 | [Sicherheit & Vertrauen](docs/06-sicherheit-und-vertrauen.md) | Berechtigungen (proaktiv als Standard), Tresor, Prompt-Injection, Undo |
| 7 | [Technik & Roadmap](docs/07-technik-und-roadmap.md) | Stack-Empfehlung, Repo-Struktur, Lizenz, Meilensteine |
| 8 | [Offene Fragen](docs/08-offene-fragen.md) | Entscheidungen, die noch ausstehen |
| 9 | [Ideen und nächste Schritte](docs/09-ideen.md) | Gewünschtes, das noch nicht umgesetzt ist, für den nächsten Release und später |

## Repository

```
jarv-os/
├── core/                   # Core (TypeScript): Event-Log in SQLite, Live-Sync, Wissen, Agent
├── web/                    # Web-GUI (React + Vite): Chat mit Plan, Auslöser, Skills & Tools, Arbeitsplatz, Gedächtnis, Einstellungen
├── workspace/              # Arbeitsplatz-Dienst: Befehle, Dateien, Browser und Abläufe der Auslöser im Zuhause des Agenten
├── tools/                  # Werkzeug-Sammlung: Werkzeuge für den Agenten, Beiträge per Pull-Request
├── relay/                  # Projekt-Server für die App unterwegs: reicht nur verschlüsselte Nachrichten weiter
├── apps/mobile/            # iOS-App (React Native/Expo) für SideStore: Chat, Aufgaben, Mitteilungen
├── packages/
│   ├── schema/             # gemeinsame Typen: Objekte, Aktionen, Events, Sync, JSON-Patch
│   ├── sdk/                # Client, der den Zustand des Cores live spiegelt, dazu Helfer für Gespräche und Mitteilungen
│   ├── tunnel/             # Geräteschlüssel, Ende-zu-Ende-Verschlüsselung, Protokoll des Projekt-Servers
│   ├── i18n/               # Übersetzungen (Deutsch, Englisch)
│   └── theme/              # Design-Tokens: Akzent aus der Farbe des Wesens, Dunkel/Hell
├── docs/                   # Konzept (Kapitel 0–8)
├── Dockerfile, compose.yaml # Start per docker compose auf jedem Linux (Core mit Web-GUI, Arbeitsplatz, Sprache)
├── scripts/                # Doku-Prüfung (check_docs.py), SideStore-Quelle (sidestore_source.py)
├── .github/workflows/      # CI: alle Prüfungen bei jedem Push; iOS-App als .ipa, neue App-Version als Release
├── CONTRIBUTING.md         # Arbeitsregeln, Best Practices, Glossar
├── CLAUDE.md               # Hinweise für Claude als Mitarbeiter
└── LICENSE                 # Apache-2.0
```

Die vollständige geplante Struktur steht in [Kapitel 7](docs/07-technik-und-roadmap.md#vorgeschlagene-repo-struktur-monorepo).

## Ausprobieren

Auf jedem Linux mit Docker:

```sh
docker compose up -d
```

Danach `http://<rechner>:8040` öffnen und als Erstes ein Konto mit Benutzername und Passwort anlegen; weitere Personen bekommen in den Einstellungen unter „Personen“ ein eigenes Konto. Ein Zugang aus der Zeit vor den Konten wird beim Update zum Konto `nutzer` mit dem bisherigen Passwort. Im ersten Gespräch verbindet man das eigene Claude-Abo per Knopf: bei Claude anmelden und den angezeigten Code einfügen, ohne Befehl im Terminal. Compose startet den Core mit der Web-GUI, den Arbeitsplatz (ein eigener Debian-Rechner für den Agenten mit Shell und Dateien, in der Web-GUI zu sehen) sowie Whisper und Piper für Diktat und Vorlesen; die beiden laden beim ersten Start ihre Modelle. Das Mikrofon geben Browser nur über HTTPS oder auf localhost frei. Die Daten des Cores liegen im Volume `jarvos-data`, das Zuhause des Agenten in `jarvos-home`.

Für die App unterwegs braucht es einen Projekt-Server auf einem Rechner mit öffentlicher Domain (ein Container, siehe [relay/README.md](relay/README.md)). Seine Adresse bekommt Jarv-OS über `JARVOS_RELAY_URL`, z. B. `JARVOS_RELAY_URL=wss://relay.example.org docker compose up -d`. Gekoppelt wird in den Einstellungen unter „Apps koppeln“ per QR-Code.

Hängt ein Bildschirm am Gerät, zeigt dessen Browser unter `http://localhost:8040/#/geraet` den Startbildschirm mit QR-Codes. Die Adresse im Heimnetz, die er anbietet, nennt man über `JARVOS_PUBLIC_URL`, z. B. `JARVOS_PUBLIC_URL=http://jarv-os.local:8040` (mehrere mit Komma getrennt); ohne nimmt Jarv-OS die Adressen seiner Netzwerkkarten. Angezeigt wird nur, was Jarv-OS unter der Adresse selbst erreicht.

**Verbindungen zu Google, Microsoft und iCloud:** Unter „Skills & Tools → Werkzeuge“ verbindet jede Person ihre Konten (Kalender, Mail, Erinnerungen). iCloud braucht nur ein app-spezifisches Passwort. Für Google und Microsoft trägt die Verwaltung einmal eine eigene App-Registrierung ein:

- **Google:** In der Google Cloud Console ein Projekt anlegen, Gmail API, Google Calendar API und Google Tasks API aktivieren und eine OAuth-Client-ID vom Typ „Webanwendung“ erstellen. Als Weiterleitungs-URI `<adresse>/connect/google/callback` eintragen, also die Adresse, unter der man Jarv-OS im Browser öffnet (Google erlaubt `http` nur für `localhost`, sonst braucht es HTTPS). Dann `JARVOS_GOOGLE_CLIENT_ID` und `JARVOS_GOOGLE_CLIENT_SECRET` setzen.
- **Microsoft:** Im Microsoft Entra Admin Center eine App registrieren („Konten in einem beliebigen Organisationsverzeichnis und persönliche Microsoft-Konten“), unter „Authentifizierung“ öffentliche Clientflows erlauben und die Berechtigungen `Mail.ReadWrite`, `Calendars.ReadWrite`, `Tasks.ReadWrite` und `User.Read` hinzufügen. Dann `JARVOS_MICROSOFT_CLIENT_ID` setzen.

**iOS-App über SideStore:** In SideStore die Quelle `https://github.com/NikGro/jarv-os/releases/latest/download/sidestore-source.json` hinzufügen und Jarv-OS installieren, oder die `Jarv-OS.ipa` aus dem neuesten Release direkt in SideStore öffnen. Releases legt die CI selbst an, sobald die Version in `apps/mobile/app.json` steigt; SideStore bietet dann das Update an. Ein Apple-Entwicklerkonto braucht es nicht. Danach in der App den QR-Code aus „Apps koppeln“ scannen. Zuhause redet die App direkt mit dem Gerät, unterwegs über den Projekt-Server. Meldet sich Jarv-OS von selbst, zeigt sie das als Mitteilung; sie fragt dafür beim Öffnen und im Hintergrund nach, wann genau, entscheidet iOS.

## Entwickeln

Voraussetzungen: Node.js 22 (siehe `.nvmrc`), pnpm 10, Python 3 (für die Doku-Prüfung).

```sh
pnpm install
pnpm dev      # startet Core (Port 8040) und Web-GUI (http://localhost:5173)
pnpm check    # Format, Lint, Typen, Tests, Doku-Links
pnpm build    # baut die Web-GUI; der Core liefert sie danach selbst auf Port 8040 aus
```

Der Core speichert seine Daten in `core/data/` (änderbar mit `JARVOS_DATA_DIR`): Datenbank mit Objekten, Event-Log und Journal (`jarvos.db`), Wissen mit Charakter, Nutzerwissen je Person und Skills (`wissen/`), Sitzungen von Claude Code (`claude/`) sowie Zugang und Claude-Token (`geheim/`, nur für den Core lesbar: Konten mit Profil und Hash des Passworts, Hashes der Sitzungen, Token des Claude-Kontos, verschlüsselt der Tresor und die Zugänge der Verbindungen).

**Arbeitsplatz in der Entwicklung:** `pnpm dev:workspace` startet den Arbeitsplatz-Dienst auf `127.0.0.1:7070` mit dem Zuhause `workspace/data/zuhause`; danach den Core mit `JARVOS_WORKSPACE_URL=http://127.0.0.1:7070 pnpm dev` starten. Achtung: Ohne Container laufen die Befehle des Agenten als dein eigener Nutzer. Für echtes Arbeiten ist `docker compose` gedacht. Den Browser findet der Dienst unter `/usr/bin/chromium`, ein anderes Chromium nennt man mit `JARVOS_CHROMIUM`.

**Projekt-Server in der Entwicklung:** `pnpm dev:relay` startet ihn auf `127.0.0.1:8080`; danach den Core mit `JARVOS_RELAY_URL=ws://127.0.0.1:8080 pnpm dev` starten.

**iOS-App in der Entwicklung:** `pnpm dev:mobile` startet den Metro-Server von Expo; die App läuft dann in Expo Go oder einem eigenen Build (`pnpm --filter @jarvos/mobile ios` auf einem Mac mit Xcode). `pnpm --filter @jarvos/mobile bundle` prüft auch unter Linux, ob sich die App bündeln lässt. Die `.ipa` für SideStore baut der Workflow `iOS-App` auf GitHub.

**Zugang zu Claude:** in der Web-GUI verbinden (leeres Gespräch oder Einstellungen). Alternativ liest der Core das Token aus `CLAUDE_CODE_OAUTH_TOKEN`; ein in der Web-GUI eingegebenes Token hat Vorrang.

## Mitarbeiten

Jede Änderung wird direkt sauber umgesetzt, nie gestapelt, und nach jedem Schritt geprüft. Details und Checkliste: [CONTRIBUTING.md](CONTRIBUTING.md).

## Status

Phase 0 (Fundament) läuft. Fertig sind Objektmodell, Event-Log und Live-Sync, der Agent (Claude Code über das Agent SDK) mit Werkzeugen für Aufgaben, Zeitpläne und Gedächtnis, Journal und Skills im offenen Agent-Skills-Format, die er selbst schreibt und verbessert, sowie die Web-GUI: Vollbild-Chat mit einem festen Chat je Person und Projekten für größere Themen (selbst angelegt oder vom Agenten vorgeschlagen), Markdown, UI-Bausteinen, die der Agent mitten in seine Antworten setzt (Kacheln, Kennzahlen, Tabellen, Fakten, Zeitstrahl, Fortschritt, Schritte, Link-Karten, Balken, Raster, Karten, Reiter und mehr, responsiv nach dem verfügbaren Platz), lebenden Widgets und Antwortknöpfen. Aufgaben sind der gemeinsame Plan aus Bezeichnung und Inhalt: Man gibt sie im Chat, sie erscheinen dort als Karten, und der Plan öffnet sich als Vollbildseite aus dem Chatkopf. Dazu die Seiten „Gedächtnis“ (Charakter, Nutzer, Journal) und „Skills & Tools“ (Skills zum Lesen, im erweiterten Modus mit Editor, alle Werkzeuge des Agenten) und das Wesen als 3D-Figur mit Fell, die oben über den Chat wacht (oder je Gerät neben dem Eingabefeld sitzt), mitdenkt, arbeitet, bei Ideen aufleuchtet und den Kopf schüttelt, wenn etwas nicht klappt, gestaltet im Baukasten mit Bild-Kacheln (zwölf Formen, Augen, Brillen, Oberfläche, Extras), Dunkel-/Hell-Modus und Deutsch/Englisch. Jarv-OS meldet sich auch von selbst: per Herzschlag (auch nachts) und mit Auslösern, immer im Chat der Person. Jeder Auslöser hat genau einen Anlass, eine Zeit, einen Webhook oder ein Skript (ein lang laufender Befehl, dessen Ausgabezeilen Ereignisse sind), und einen Ablauf, den der Agent frei als Bash-Skript gestaltet: Er filtert, wartet oder holt Daten ohne Modell und weckt den Agenten erst mit `jarvos-prompt` („Nachtmodus endet → `sleep 1200` → Briefing“); unter „Auslöser“ sieht und steuert man alles. Mehrere Personen haben Konten mit Benutzername und Passwort, Rollen (Administrator, Person) und je ein eigenes Profil; Administratoren laden per Link ein, und wer das letzte Konto löscht, setzt Jarv-OS auf Werkseinstellungen zurück; wer neu ist, wird durch ein Onboarding geführt, in dem das Wesen dem Mauszeiger folgt und den Charakter im Chat erfragt. Jede Person hat eigene Gespräche, Aufgaben und eigenes Wissen. Das Claude-Konto verbindet man per Knopf direkt in der Web-GUI und sieht dort, wie viel vom Kontingent des Abos verbraucht ist, und alles läuft per `docker compose up`. Nach einer Gesprächspause legt der Lern-Wächter im Hintergrund ab, was er über die Person oder wiederkehrende Abläufe gelernt hat, zeigt es unter der Antwort und fasst das Gespräch für das gemeinsame Journal zusammen, in dem auch steht, was Wächter, Helfer und Prozesse getan haben. Der Agent hat einen eigenen Arbeitsplatz: einen Debian-Container mit Shell und Dateien, in dem man in der Web-GUI seine Dateien sieht und im Terminal live mitverfolgt, was er ausführt; unter „Wächter“ stehen immer die Wächter von Jarv-OS mit ihrem Zustand (der Lern-Wächter legt Gelerntes ab, der Synchronitäts-Wächter achtet stündlich darauf, dass der Agent die Wege von Jarv-OS nutzt und alles sichtbar bleibt, der Herzschlag bringt offene Arbeit zurück, der Ereignis-Wächter prüft das Neue der verbundenen Konten) und darunter die Helfer und Prozesse, die gerade für den Agenten laufen; im erweiterten Modus bearbeitet man Dateien selbst, eine eigene Shell gibt es bewusst nicht. Im Web sucht der Agent und liest Seiten; für Seiten mit Klicks, Formularen oder Anmeldung steuert er Chromium im Arbeitsplatz und tippt Passwörter direkt aus dem Tresor, und unter „Desktop“ sieht man, was sein Browser gerade zeigt. Unter „Skills & Tools → Katalog“ liest man fertige Skills von Anthropic und OpenAI und übernimmt sie bewusst. Wer vorher einen anderen Assistenten hatte, holt unter „Einstellungen → Umzug“ dessen Wissen, Persönlichkeit und Skills herüber: Jarv-OS erzeugt den Text für den Export, und ein Helfer sortiert die Antwort ein. Weitere Werkzeuge kommen aus der Werkzeug-Sammlung in [`tools/`](tools/README.md), zu der jeder per Pull-Request beitragen kann; mitgeliefert ist eine Texterkennung für Bilder und gescannte PDFs. Unter „Skills & Tools“ verbindet jede Person per Knopf ihre Konten bei Google, Microsoft und iCloud: Der Agent sieht Termine, Mails und Erinnerungen, legt Termine, Erinnerungen und Mail-Entwürfe an, und der Ereignis-Wächter prüft alle 5 Minuten, was neu ist, und weckt ihn nur für Wichtiges, sofort oder gebündelt morgens und abends; wie viel Eigeninitiative er dabei zeigt und wie er meldet, stellt man im erweiterten Modus ein. Passwörter liegen verschlüsselt im Tresor jeder Person: Braucht der Agent eines, fragt er über ein maskiertes Feld im Chat, und an Befehle gibt er es als Umgebungsvariable weiter und im Browser tippt er es ein, ohne es selbst zu sehen. Der empfohlene Modus (Standard) hält technische Einstellungen wie Freigaben, Sprachdienste und Modelle auf der Empfehlung, der erweiterte öffnet alles. Man kann diktieren und sich Antworten in der Stimme des Wesens vorlesen lassen (mit Pause und Geschwindigkeit), wahlweise mit Whisper und Piper auf dem Gerät oder mit der Sprache des Browsers. Was Jarv-OS von selbst meldet, steht im Chat und kommt auf Wunsch als Mitteilung im Browser. Von unterwegs ist Jarv-OS über einen Projekt-Server erreichbar, den jeder selbst als Container betreiben kann: Ende-zu-Ende-verschlüsselt, gekoppelt per QR-Code; eine erste iOS-App gibt es über SideStore. Den genauen Stand zeigt die [Roadmap](docs/07-technik-und-roadmap.md#phase-0--fundament-prototyp), die Grundsatzentscheidungen stehen in [Kapitel 0](docs/00-entscheidungen.md), offene Fragen in [Kapitel 8](docs/08-offene-fragen.md).

## Lizenz

Apache-2.0, siehe [LICENSE](LICENSE) und [Kapitel 7](docs/07-technik-und-roadmap.md#lizenz).
