# 7 · Technik & Roadmap

## Stack-Empfehlung

| Komponente | Empfehlung | Begründung |
|-----------|------------|------------|
| **Host-OS** | Debian-Basis, gebaut mit `mkosi`; A/B-Updates via RAUC oder `systemd-sysupdate`; Btrfs-Datenpartition | Breite Hardware-Unterstützung, bewährte Update-Mechanik, Snapshots |
| **Arbeitsplätze** | **Incus** (System-Container, optional VMs) auf Btrfs | Fühlt sich wie ein eigener Rechner an, Snapshots/Klone eingebaut, eine API für Container und VMs |
| **Core & Erweiterungen** | Podman (rootless) + Quadlets (systemd) | Kein Daemon mit Root, sauber mit systemd integriert |
| **Supervisor** | **Rust** | Klein, sicher, langlebig; harte Sicherheitsgrenze |
| **Core** | **TypeScript** (Node.js) auf Basis des **Claude Agent SDK** | **Gemeinsame Typen mit dem Frontend**: Objekt- und Widget-Schemas (zod) werden einmal definiert und in Core, Web, Apps und Tool-Definitionen genutzt. Das ist der stärkste Hebel für „Frontend und Backend synchron“ |
| **Datenhaltung** | SQLite (WAL, eingebautes `node:sqlite`) + `sqlite-vec` für Embeddings + Volltextsuche (FTS5); Markdown-Dateien für Charakter, Nutzer, Regeln und Skills | Appliance-tauglich, ein File, einfaches Backup |
| **Sync-Protokoll** | WebSocket, JSON-Patch, Revisions; später optional CRDT (Yjs) für Text | Einfach anzufangen, erweiterbar |
| **Web-GUI** | React + Vite, Bausteine aus **shadcn/ui** (Radix + Tailwind CSS), Symbole von Lucide, Schrift Figtree, Karten mit Leaflet und OpenStreetMap; Farben aus `@jarvos/theme` als CSS-Variablen | Zugängliche, geprüfte Bausteine statt eigener; einheitliche Abstände und Höhen auf allen Seiten. Wiederverwendbar in PWA und Telegram Mini App |
| **Apps** | Expo / React Native, mit nativen Modulen für Live Activities, Widgets, Share-Extension | Ein Team, zwei Plattformen, geteilte Widget-Logik |
| **Avatar** | Prozedurales 3D-Wesen in **three.js** (WebGL), Fell per Shell-Texturing; in den Apps über `expo-gl`; 2D-Figur (SVG) ohne WebGL | Keine Modelldateien und keine 3D-Artists nötig, Farbe und Stimmungen direkt im Code; gleiches Aussehen überall; vorgerenderte Clips für Widgets & Co. |
| **Browser im Arbeitsplatz** | Chromium mit `playwright-core`; Steuerung über eigene Tools (ARIA-Snapshot + Bildschirmfoto); später Stream via WebRTC (z. B. Neko/KasmVNC-artig) oder noVNC | Nativ, beobachtbar, übernehmbar |
| **Mehrsprachigkeit** | Übersetzungsschlüssel im ICU-MessageFormat, gemeinsames Paket `packages/i18n`; Web/Apps mit i18next bzw. FormatJS, Supervisor (Rust) liest dieselben Dateien; Formatierung über `Intl` | Eine Quelle für alle Oberflächen; neue Sprache = neue Datei |
| **Tools** | MCP als internes und externes Protokoll | Ein Werkzeugmodell für alles |
| **Sprache** | Eine Pipeline auf dem Gerät für alle Kanäle: STT `faster-whisper`/`whisper.cpp`, TTS Piper, VAD Silero; austauschbar gegen Anthropic-Sprachdienste, sobald es sie gibt | Überall gleich, ohne Konto, Audio bleibt zuhause |
| **Modelle** | Claude Opus 5.5 / Sonnet 5.5 / Haiku 5.5 über das Abo des Nutzers; Claude Code läuft im Hintergrund, gesteuert vom Agent SDK | Je Rolle empfohlen, im erweiterten Modus wählbar (siehe [Kapitel 3](03-agent-und-wissen.md#modelle-nur-claude-je-rolle-empfohlen)) |
| **Kanäle** | Telegram zuerst (Bot API, Inline-Knöpfe, Sprachnachrichten), dann Matrix/Signal, E-Mail | Telegram hat die beste Bot-UX |
| **Fernzugriff & Katalog** | Kleiner Projekt-Server: Weiterleitung Ende-zu-Ende-verschlüsselter Nachrichten (WebSocket), später Katalog. Ein Container, selbst betreibbar | Kein Tunnel, keine Bastelei, geringe Kosten |

### Warum TypeScript und das Claude Agent SDK?

- **Durchgehende Typen** zwischen Backend, Widgets und Apps. UI-Synchronität ist ein Kernversprechen.
- Das **Claude Agent SDK** gibt es für TypeScript. Es bringt Subagenten, MCP, Skills, Hooks und Kompaktierung mit, und es ist der naheliegende Weg für die Anbindung über ein Claude-Konto.
- Python bleibt in den Arbeitsplätzen voll verfügbar (für Skills, Skript-Auslöser, Datenanalyse), ebenso im Sprachdienst.

## Vorgeschlagene Repo-Struktur (Monorepo)

```
jarv-os/
├── os/                     # Image-Build (mkosi), RAUC-Konfiguration, Board-Support
├── supervisor/             # Rust: Container, Secrets, Netz, Updates, Backups, Discovery
├── core/                   # TS: Gateway, Store (Event-Log), Wissen, Agent
│   ├── agent/              # Anbindung an Claude (Agent SDK), Modellrollen, Werkzeuge, Prompt, Chat
│   ├── proactivity/        # Herzschlag, Zeitpläne, Ereignis-Auslöser, offene Arbeit, Prüfer
│   └── channels/           # Kanalprofile, Telegram usw.
├── voice/                  # Sprachdienst (STT/TTS/VAD)
├── packages/
│   ├── schema/             # zod: Objekte, Aktionen, Events, Sync, JSON-Patch  ← geteilte Wahrheit
│   ├── i18n/               # Übersetzungsdateien (de, en, …), Tests prüfen Schlüssel und Platzhalter
│   ├── theme/              # Design-Tokens: Palette aus der Farbe des Wesens, Dunkel/Hell
│   ├── widgets/            # Widget-Renderer (Web) + Text-Fallbacks
│   ├── sdk/                # Client-SDK (Sync, Subscribe, Actions)
│   ├── tunnel/             # Geräteschlüssel, Ende-zu-Ende-Handschlag, Protokoll des Projekt-Servers (vorerst in parked/)
│   └── avatar/             # Zustandsmaschine, prozedurale 3D-Figur, Fell-Shader, Render-Pipeline für Clips
├── web/                    # Web-GUI / PWA / Telegram Mini App
├── apps/mobile/            # Expo (iOS + Android), vorerst in parked/
├── workspace/              # Arbeitsplatz-Dienst (Befehle, Dateien, Browser, laufende Befehle mit jarvos-prompt); später Images für Zuhause und Werkbänke
├── relay/                  # Projekt-Server: reicht verschlüsselte Nachrichten weiter, später Katalog (vorerst in parked/)
├── extensions/             # offizielle Integrationen, Kanäle, MCP-Pakete
├── skills/builtin/         # mitgelieferte Skills
├── evals/                  # Eval-Suite pro Anbieter/Modellrolle
├── scripts/                # Prüf- und Hilfsskripte (z. B. check_docs.py)
├── parked/                 # Code auf Halde für spätere Vorhaben, nicht gebaut und nicht geprüft
├── Dockerfile, compose.yaml # Jarv-OS ohne eigenes OS-Image auf jedem Linux
├── .github/workflows/      # CI: Format, Lint, Typen, Tests, Doku-Prüfung
└── docs/
```

## Roadmap

Die Reihenfolge folgt einem Grundsatz: **erst das Erlebnis beweisen, dann das OS härten.** Ein eigenes OS-Image ist viel Arbeit. Es ergibt erst Sinn, wenn der Agent darin wirklich gut ist.

### Phase 0 · Fundament (Prototyp)
*Ziel: Der Kern-Loop mit Objekten und Widgets funktioniert.*

Stand: ✅ erledigt · ⏸ auf Halde · ⬜ offen

- ✅ Monorepo mit Format-, Lint-, Typ- und Testprüfung in der CI
- ✅ Objektmodell + Event-Log (SQLite) + WebSocket-Sync mit JSON-Patches
- ✅ Web-GUI: Objekte live synchron zwischen allen Clients
- ✅ Gestaltung: Akzentfarbe aus der Farbe des Wesens, Dunkel-/Hell-Modus umschaltbar
- ✅ Das Wesen in der Web-GUI als 3D-Figur mit Fell: wacht oben über den Chat oder sitzt neben dem Eingabefeld, neun Stimmungen nach dem Geschehen (nachdenken, arbeiten, schreiben …) und Gesten des Modells an Wendepunkten (2D-Figur ohne WebGL)
- ✅ Aussehen des Wesens im Baukasten mit Bild-Kacheln: Farbe, zwölf Formen, Augen, Brille, Oberfläche, Extras; weiches Plüschwesen ohne Mund
- ✅ Mehrsprachigkeit: alle Texte über Übersetzungsschlüssel, Deutsch und Englisch
- ✅ Agent im Core: Claude Code im Hintergrund über das Claude Agent SDK, Modellrollen Opus/Sonnet/Haiku 5.5, Jarv-OS-Werkzeuge für Aufgaben und Gedächtnis
- ✅ Chat in der Web-GUI als Vollbild mit mehreren Gesprächen: Live-Streaming, Markdown, Stoppen und Wiederholen
- ✅ Widgets im Chat: angelegte und geänderte Objekte erscheinen als bedienbare Karten, Antwortmöglichkeiten als Knöpfe, benutzte Werkzeuge als Hinweise
- ✅ Seite „Gedächtnis“ in der Web-GUI: Charakter, Nutzer, Regeln, Journal
- ✅ Skills & Tools: Skills im offenen Agent-Skills-Format, die der Agent selbst schreibt, verbessert und vor passenden Aufgaben liest; Seite mit Suche, Vorschau und Editor (erweiterter Modus) sowie allen Werkzeugen nach Gruppen
- ✅ Claude-Konto in der Web-GUI verbinden: per Knopf (Core führt `claude setup-token` im Hintergrund aus, Person fügt nur den Code von Claude ein) oder mit eigenem Token; sofort prüfen, sicher speichern, Zustand live
- ✅ Proaktivität: Herzschlag alle 30 Minuten, im erweiterten Modus wählbar (Vorprüfung ohne Modell), Auslöser mit genau einem Anlass (Zeit: einmal, täglich, im Abstand; Webhook; Skript: lang laufender Befehl im Arbeitsplatz) und einem frei gestalteten Ablauf, der den Agenten mit `jarvos-prompt` weckt, auch vom Agenten angelegt, Antworten im Chat der Person mit Ereigniskarte, Herzschlag je Person und auch nachts, stilles „Nichts zu melden“, Zeitzone; Ansicht „Auslöser“, der Herzschlag bei den Wächtern im Arbeitsplatz
- ✅ Anmeldung mit Konten (Benutzername und Passwort) und Rollen (Administrator, Person): erstes Konto beim ersten Öffnen, weitere unter „Personen“ oder per Einladungslink; eigenes Konto löschen, Werkseinstellungen; Sitzungen pro Gerät (Cookie im Browser, Token für Apps), Geräte abmelden, Passwort ändern
- ✅ Bildschirm am Gerät (`#/geraet`): QR-Code mit selbst geprüfter Adresse, Einladung für ein Administratorkonto, nur vom Gerät selbst abrufbar
- ✅ Profil je Person (Name, Geburtstag, Wohnort mit OpenStreetMap-Karte); Gespräche, Aufgaben, Zeitpläne, Webhooks und Nutzerwissen je Person, Charakter und Journal für alle
- ✅ Onboarding in der Web-GUI für jede neue Person: Profil, Claude verbinden, Wesen gestalten, Charakter im Chat erfragen, Zeit; das Wesen folgt dabei dem Mauszeiger
- ✅ Fester Chat je Person und Projekte (kennen den Chat, liegengebliebene bringt der Herzschlag zurück) (selbst angelegt oder vom Agenten per Karte vorgeschlagen); Aufgaben (Bezeichnung und Inhalt) als gemeinsamer Plan: Karten im Chat und Vollbildseite aus dem Chatkopf statt eigener Ansicht
- ✅ Läuft per `docker compose up` auf jedem Linux: Core mit Web-GUI und Arbeitsplatz als zwei Container, Daten und Zuhause in Volumes
- ✅ Charakter, Nutzer und Regeln (beide je Person) als Dateien mit Zeichenlimits; die Regeln lesen auch alle Wächter
- ✅ Journal: gemeinsam, je Gespräch eine Zusammenfassung des Lern-Wächters, dazu Helfer, Prozesse und Wächter; Volltextsuche auch im Wortlaut, Werkzeug für den Agenten und Lagebild im Prompt
- ✅ Ein Arbeitsplatz mit Shell und Dateien: eigener Debian-Container ohne Root-Rechte, Werkzeuge `run_command`, `list_files`, `read_file`, `write_file`, dazu Hintergrundprozesse; Ansicht „Arbeitsplatz“ mit Dateibrowser und Terminal, das live zeigt, was der Agent ausführt; Editor im erweiterten Modus, bewusst ohne eigene Shell. Im OS-Image tritt Incus an die Stelle des Containers.
- ✅ Jarv meldet sich im Chat: proaktive Antworten mit Inhalt erscheinen als Mitteilung, die den Chat öffnet (Browser pro Gerät); stille Zeiten regelt das Gerät
- ⏸ Projekt-Server als Container mit Ende-zu-Ende-verschlüsselter Weiterleitung und Kopplung per QR-Code: gebaut, liegt aber mit der iOS-App auf Halde in `parked/`, bis die Web-Oberfläche eine solide Basis ist
- ✅ Diktat und Vorlesen im Web: Mikrofon im Chat, Vorlesen-Knopf an jeder Antwort, auf Wunsch automatisch; wählbar Whisper und Piper auf dem Gerät (Wyoming-Container im Compose-Betrieb) oder die Sprache des Browsers
- ✅ Hintergrundarbeit: Helfer (Subagenten mit Sonnet 5.5) und Hintergrundprozesse im Arbeitsplatz, sichtbar im Arbeitsplatz unter „Wächter“; Aufgaben zeigen, wer gerade daran arbeitet
- ✅ UI-Bausteine im Chat: Callout, Kennzahlen, Fortschritt, Liste, Schritte, Plaketten, Link-Karten, Balken, Akkordeon, Bild, Karte und Reiter als `ui`-Codeblock mitten in der Antwort, mit Textfassung für andere Kanäle
- ✅ Lern-Wächter, erste Stufe: nach einer Gesprächspause legt Haiku 5.5 Neues über die Person und wiederkehrende Abläufe als Skill ab; „Dazugelernt“ unter der Antwort
- ✅ Synchronitäts-Wächter, erste Stufe: prüft jede Stunde (im erweiterten Modus wählbar) die Befehle und Dateien im Arbeitsplatz gegen die Jarv-OS-Wege und gibt dem Agenten Hinweise für den nächsten Lauf
- ✅ Arbeitsplatz-Reiter „Wächter“: oben immer die Wächter von Jarv-OS mit Takt und Zustand, darunter laufende und nicht fertige Helfer und Prozesse über alle Gespräche
- ✅ Verbindungen zu Google, Microsoft und iCloud (Kalender, Mail mit Entwürfen, Erinnerungen; bei Google alle eingeblendeten Kalender, bei Microsoft auch To Do) per Knopf, mit den offiziellen Logos der Anbieter; Ereignis-Wächter prüft alle 5 Minuten das Neue (Mails, Termine, Erinnerungen, dazu was Auslöser mit `jarvos-event` weitergeben) gegen die Regeln der Person und weckt Jarv nur für Wichtiges, höchstens alle 15 Minuten, mit Stufen der Proaktivität im erweiterten Modus
- ✅ Tresor im Core: Passwörter je Person verschlüsselt, maskiertes Feld im Chat, Übergabe an Befehle und Hintergrundprozesse als Umgebungsvariablen mit geschwärzter Ausgabe, Eintippen im Browser, Ansicht in den Einstellungen
- ✅ Standard-Werkzeuge: Websuche und Seiten lesen (Claude Code), Chromium im Arbeitsplatz mit Werkzeugen zum Öffnen, Klicken und Tippen, Reiter „Desktop“ mit dem letzten Bildschirmfoto; Werkzeug-Sammlung `tools/` für Beiträge per Pull-Request, mitgeliefert Texterkennung (Tesseract)
- ⏸ iOS-App (React Native/Expo) über SideStore: gebaut, liegt auf Halde in `parked/`
- ✅ Web-App fürs Handy: installierbar, auf Android mit Knopf, auf dem iPhone mit Anleitung
- ✅ Skill-Katalog: Skills von Anthropic und OpenAI lesen und bewusst übernehmen (mit Quelle, aktualisierbar), Suche für den Agenten
- ✅ Umzug von einem früheren Assistenten: Text für den Export, Antwort einfügen oder als Datei wählen, ein Helfer sortiert sie in Gedächtnis, Charakter, Skills und auf Wunsch frühere Gespräche ins Journal
- ⬜ Weitere Widgets im Chat (Tabelle, Kacheln, Freigabe, Callout) als eigener Katalog in `@jarvos/widgets`

### Phase 1 · Der Agent wird nützlich (MVP)
*Ziel: Early Adopters nutzen es täglich.*

- Eval-Suite v1 (Widgets, Wahl der nativen Wege, Respekt vor Nutzervorgaben, Zusagen, Lernen, Sicherheit)
- Live-Ansicht des Browsers + Übernahme
- Wächter-Ansicht ausbauen: Baum der Helfer, Tool-Aufrufe live, Verbrauch, Pausieren; Auslöser-Läufe im Verlauf
- Proaktivität: Kontingent-Steuerung
- Offene Arbeit mit unabhängigem Prüfer; Hook gegen leere Ankündigungen
- Einklappbare Gedanken im Web-Chat
- Wächter: Lern-Wächter ausbauen (Dateien im Zuhause, Charakter-Vorschläge, Lernen mit Rückfrage), Synchronitäts-Wächter mit Werkzeugen außerhalb des Arbeitsplatzes (Browser, Tresor)
- Zeichenlimits für Charakter, Nutzer und Regeln
- Skills & Tools: Lernschleife, eigene MCP-Server verwalten
- Telegram-Kanal (eigene Gespräche, gemeinsames Gedächtnis, Sprachnachrichten, Link zum maskierten Feld des Tresors)
- Inline-Elemente (Chips) im Web-Chat
- Gesprächsmodus (Sprache) im Web, Vorlesen schon während des Streamens
- PWA + Web-Push
- Das Wesen: Muster, Zweitfarbe, weitere Bausteine
- Installation als **„Jarv-OS Supervised“** (Debian + Installer-Skript)

### Phase 2 · Das OS
*Ziel: Flashen, starten, fertig.*

- Supervisor in Rust (übernimmt Container, Secrets, Updates aus dem Prototyp)
- Image-Builds: VM (Proxmox/qcow2, OVA), x86-generic, Raspberry Pi 5
- A/B-Updates, Backups, Snapshots, Werkbänke
- Tresor (optional nutzbar) + Proxy für das Claude-Token; Taint-Tracking
- Discovery + Integrationen: **Home Assistant** (Tools, Events, Ortskunde, Widgets), E-Mail (IMAP/SMTP), CalDAV
- Onboarding-Assistent komplett (Discovery, App-Kopplung, Stimme)

### Phase 3 · Überall dabei
*Ziel: Das Handy ist die Hauptfernbedienung.*

- Android-App; in den Apps Widgets im Chat, Mitteilungen mit Aktionen, Homescreen-Widgets, Live Activities, Share-Extension, Sprache
- Weitere Ereignis-Auslöser: Konnektoren (Home Assistant, RSS), Webseiten- und Datei-Auslöser
- Katalog auf dem Projekt-Server (Skills teilen, Integrationen, MCP-Server, Widget-Packs)
- MCP-Apps-Unterstützung für Dritt-UI

### Phase 4 · Reife
- **API-Key-Anbindung** als Alternative zum Abo
- Weitere Kanäle (Matrix, Signal, E-Mail als Kanal)
- Mehrere Personen mit echter Rechtetrennung (bis dahin: eine Nutzer-Datei pro Person)
- Sprach-Satelliten im Haus (Wyoming / HA-Voice-Hardware), Wake-Word
- CRDT-Kollaboration, erweiterte Dashboards
- Optional: Hardware-Edition

## Lizenz

**Apache-2.0 für alles**: OS-Bausteine, Core, Supervisor, Apps, SDK, Widgets und den Projekt-Server.
- Einfach und bekannt; Home Assistant nutzt dieselbe Lizenz.
- Firmen und Entwickler können Erweiterungen bauen, ohne sich um Lizenzpflichten zu sorgen. Das hilft dem Katalog.
- Apache-2.0 enthält eine Patentklausel, die Nutzer und Beitragende schützt.
- Code aus MIT-lizenzierten Projekten (z. B. Kanal-Adapter von OpenClaw oder Hermes) kann mit Hinweis auf die Herkunft übernommen werden.
- Den Namen „Jarv-OS“ und das Aussehen der Wesen schützen wir separat über eine Marken- und Asset-Richtlinie, nicht über die Code-Lizenz.

## Was man früh richtig machen muss

Diese Entscheidungen sind später teuer zu ändern:

1. **Objektmodell & Event-Log** von Tag 1 an. Kein Feature darf „nur im Chat“ existieren.
2. **Geteiltes Schema-Paket** (`packages/schema`) als einzige Definition für Objekte, Widgets und Tool-I/O
3. **Wissensschichten** getrennt anlegen, auch wenn anfangs nur zwei befüllt werden
4. **Claude-Token vom Agenten trennen** schon im Prototyp. Das später nachzurüsten ist extrem schwer.
5. **Kanalprofil im Kontext** von Anfang an, damit der Agent nie „Widget-Text“ nach Telegram schickt
6. **Evals** ab Phase 0: Ohne Messung kann man Modelle nicht „vorgeben und finetunen“
7. **Übersetzungsschlüssel** ab der ersten Zeile UI-Code. Feste Texte nachträglich herauszulösen, ist mühsam und fehleranfällig.

## Messbare Ziele (Vorschlag)

| Ziel | Messgröße |
|------|-----------|
| Zero-Tinkering | Onboarding bis erste nützliche Antwort < 10 min; 0 Dateien manuell editiert |
| Synchronität | Änderung → sichtbar auf allen Clients < 300 ms (lokal) |
| Jarv-OS-Werkzeuge | < 1 % Umwege ohne Nutzerwunsch; ausdrückliche Nutzervorgaben werden immer befolgt |
| Proaktivität | Zusagen werden fristgerecht aufgegriffen; Gesprächsreserve des Kontingents nie unterschritten |
| Lernen | Lern-Wächter legt nichts doppelt an; gelernte Skills ≥ 85 % Erfolgsquote; wenige Rückgängig-Aktionen durch den Nutzer |
| Offene Arbeit | 0 leere Ankündigungen in den Evals; offene Arbeit wird spätestens beim nächsten Herzschlag wieder aufgegriffen |
| Vertrauen | 100 % der 🟠-Aktionen mit Freigabe; 0 Abflüsse von Zugangsdaten in Injection-Evals |
| Sprache | Ende des Sprechens → erster gesprochener Satz < 2 s (Mini-PC) |
