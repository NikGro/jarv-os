# 7 · Technik & Roadmap

## Stack-Empfehlung

| Komponente | Empfehlung | Begründung |
|-----------|------------|------------|
| **Host-OS** | Debian-Basis, gebaut mit `mkosi`; A/B-Updates via RAUC oder `systemd-sysupdate`; Btrfs-Datenpartition | Breite Hardware-Unterstützung, bewährte Update-Mechanik, Snapshots |
| **Arbeitsplätze** | **Incus** (System-Container, optional VMs) auf Btrfs | Fühlt sich wie ein eigener Rechner an, Snapshots/Klone eingebaut, eine API für Container und VMs |
| **Core & Erweiterungen** | Podman (rootless) + Quadlets (systemd) | Kein Daemon mit Root, sauber mit systemd integriert |
| **Supervisor** | **Rust** | Klein, sicher, langlebig; harte Sicherheitsgrenze |
| **Core** | **TypeScript** (Node.js) auf Basis des **Claude Agent SDK** | **Gemeinsame Typen mit dem Frontend**: Objekt- und Widget-Schemas (zod) werden einmal definiert und in Core, Web, Apps und Tool-Definitionen genutzt. Das ist der stärkste Hebel für „Frontend und Backend synchron“ |
| **Datenhaltung** | SQLite (WAL) + `sqlite-vec` für Embeddings + Volltextsuche (FTS5); Markdown-Dateien für Charakter, Nutzer, Notizbuch und Skills | Appliance-tauglich, ein File, einfaches Backup |
| **Sync-Protokoll** | WebSocket, JSON-Patch, Revisions; später optional CRDT (Yjs) für Listen/Text | Einfach anzufangen, erweiterbar |
| **Web-GUI** | React + Vite, Design-System mit eigenen Tokens; Widgets als Paket `@jarvos/widgets` | Wiederverwendbar in PWA, Telegram Mini App, React Native (über geteilte Logik + plattformspezifische Renderer) |
| **Apps** | Expo / React Native, mit nativen Modulen für Live Activities, Widgets, Share-Extension | Ein Team, zwei Plattformen, geteilte Widget-Logik |
| **Avatar** | Rive (State Machines) | Eine Animationsdatei für Web, iOS, Android |
| **Browser im Arbeitsplatz** | Chromium + CDP; Steuerung über eigene Tools (Snapshot/Accessibility-Tree + Screenshot); Stream via WebRTC (z. B. Neko/KasmVNC-artig) oder noVNC | Nativ, beobachtbar, übernehmbar |
| **Tools** | MCP als internes und externes Protokoll | Ein Werkzeugmodell für alles |
| **Sprache** | STT: `faster-whisper`/`whisper.cpp`; TTS: Piper; VAD: Silero; optional Wyoming-Protokoll | Lokal, ohne Konto, läuft auf Mini-PC und Pi 5 |
| **Modelle** | Claude Opus 5.5 / Sonnet 5.5 / Haiku 5.5 über das Abo des Nutzers | Vorgegeben, je nach Rolle (siehe [Kapitel 3](03-agent-und-wissen.md#modelle-nur-claude-fest-vorgegeben)) |
| **Kanäle** | Telegram zuerst (Bot API, Inline-Knöpfe, Sprachnachrichten), dann Matrix/Signal, E-Mail | Telegram hat die beste Bot-UX |
| **Fernzugriff** | Tailscale-Integration; später eigenes Relay | Schnell nutzbar |

### Warum TypeScript und das Claude Agent SDK?

- **Durchgehende Typen** zwischen Backend, Widgets und Apps. UI-Synchronität ist ein Kernversprechen.
- Das **Claude Agent SDK** gibt es für TypeScript. Es bringt Subagenten, MCP, Skills, Hooks und Kompaktierung mit, und es ist der naheliegende Weg für die Anbindung über ein Claude-Konto.
- Python bleibt in den Arbeitsplätzen voll verfügbar (für Skills, Beobachter, Datenanalyse), ebenso im Sprachdienst.

## Vorgeschlagene Repo-Struktur (Monorepo)

```
jarv-os/
├── os/                     # Image-Build (mkosi), RAUC-Konfiguration, Board-Support
├── supervisor/             # Rust: Container, Secrets, Netz, Updates, Backups, Discovery
├── core/                   # TS: Gateway, Runtime, Event-Bus, Store, Wissen
│   ├── runtime/
│   ├── triggers/
│   ├── knowledge/
│   ├── tools/              # native Tools (tasks, lists, browser, files, notify, …)
│   ├── proactivity/        # Lage (Signale), Auslöser, Vormerkungen, Zustellregeln
│   ├── channels/           # Kanalprofile, Telegram usw.
│   └── provider/           # Claude-Anbindung (Abo, später API-Key), Modellrollen
├── voice/                  # Sprachdienst (STT/TTS/VAD)
├── packages/
│   ├── schema/             # zod: Objekte, Widgets, Events, Tool-I/O  ← geteilte Wahrheit
│   ├── widgets/            # Widget-Renderer (Web) + Text-Fallbacks
│   ├── sdk/                # Client-SDK (Sync, Subscribe, Actions)
│   └── avatar/             # Zustandsmaschine + Rive-Assets
├── web/                    # Web-GUI / PWA / Telegram Mini App
├── apps/mobile/            # Expo (iOS + Android)
├── workspaces/
│   ├── home-image/         # Incus-Image für das Zuhause (schreibgeschützte Jarv-OS-Basis + persönliche Schicht)
│   └── bench-images/
├── extensions/             # offizielle Integrationen, Kanäle, MCP-Pakete
├── skills/builtin/         # mitgelieferte Skills
├── evals/                  # Eval-Suite pro Anbieter/Modellrolle
└── docs/
```

## Roadmap

Die Reihenfolge folgt einem Grundsatz: **erst das Erlebnis beweisen, dann das OS härten.** Ein eigenes OS-Image ist viel Arbeit. Es ergibt erst Sinn, wenn der Agent darin wirklich gut ist.

### Phase 0 · Fundament (Prototyp)
*Ziel: Der Kern-Loop mit Objekten und Widgets funktioniert.*

- Core mit Agent-Loop auf dem Claude Agent SDK, Anmeldung per Claude-Abo, Modellrollen Opus/Sonnet/Haiku 5.5
- Objektmodell + Event-Log + WebSocket-Sync
- Web-GUI: Chat mit 8–10 Widgets (Markdown, Liste, Checkliste, Tabelle, Kacheln, Knöpfe, Freigabe, Callout), Aufgaben- und Listen-Ansicht, live synchron
- Ein Arbeitsplatz (Incus-System-Container) mit Shell & Dateien
- Läuft per `docker compose up` auf jedem Linux
- Charakter, Nutzer, Journal, Notizbuch als Dateien
- Spracheingabe (Diktat) und Vorlesen im Web

### Phase 1 · Der Agent wird nützlich (MVP)
*Ziel: Early Adopters nutzen es täglich.*

- Eval-Suite v1 (Widgets, Wahl der nativen Wege, Respekt vor Nutzervorgaben, Zusagen, Lernen, Sicherheit)
- Chromium im Zuhause + Live-Ansicht + Übernahme
- Subagenten + Aktivitäts-Ansicht
- Proaktivität: Lage aus Kalender, Web-Aktivität und Ruhezeiten; Vormerkungen (inkl. Zusagen-Erkennung); Zustellregeln mit „Gesammelt“
- Bemerken: Zeitplan, Webhook; Kontingent-Steuerung
- Fähigkeiten-Bereich: Skills (Agent-Skills-Format) + Lernschleife, Werkzeuge (nativ + MCP)
- Telegram-Kanal (eigene Gespräche, gemeinsames Gedächtnis, Sprachnachrichten)
- Inline-Elemente (Chips) im Web-Chat
- Gesprächsmodus (Sprache) im Web
- PWA + Web-Push
- Das Wesen (Web) mit Grund-Zuständen
- Zuhause mit geschützter Basis; crontab/systemd-Timer in der GUI abbilden
- Tresor-Werkzeuge, Erkennung von Zugangsdaten im Chat, sicheres Eingabe-Widget
- Systemzustand-Ansicht
- Installation als **„Jarv-OS Supervised“** (Debian + Installer-Skript)

### Phase 2 · Das OS
*Ziel: Flashen, starten, fertig.*

- Supervisor in Rust (übernimmt Container, Secrets, Updates aus dem Prototyp)
- Image-Builds: VM (Proxmox/qcow2, OVA), x86-generic, Raspberry Pi 5
- A/B-Updates, Backups, Snapshots, Werkbänke
- Tresor (optional nutzbar) + Proxy für das Claude-Token; Taint-Tracking
- Discovery + Integrationen: **Home Assistant** (Tools, Events, Ortskunde, Widgets), E-Mail (IMAP/SMTP), CalDAV
- Onboarding-Assistent komplett

### Phase 3 · Überall dabei
*Ziel: Das Handy ist die Hauptfernbedienung.*

- iOS- und Android-Apps: Push mit Aktionen, Homescreen-Widgets, Live Activities, Share-Extension, Sprache
- Fernzugriff (Tailscale-Integration, Relay-Beta)
- Lage-Signale aus der App (Geofence, Bewegung, Fokus, Ladekabel) und Home Assistant
- Beobachter (Skript-Trigger), Web-Änderung, Datei-Trigger
- Erweiterungs-Katalog (Integrationen, MCP-Server, Skill-Packs, Widget-Packs)
- MCP-Apps-Unterstützung für Dritt-UI

### Phase 4 · Reife
- **API-Key-Anbindung** als Alternative zum Abo
- Weitere Kanäle (Matrix, Signal, E-Mail als Kanal)
- Mehrbenutzer-Haushalt (siehe offene Fragen)
- Sprach-Satelliten im Haus (Wyoming / HA-Voice-Hardware), Wake-Word
- CRDT-Kollaboration, erweiterte Dashboards
- Optional: Hardware-Edition

## Was man früh richtig machen muss

Diese Entscheidungen sind später teuer zu ändern:

1. **Objektmodell & Event-Log** von Tag 1 an. Kein Feature darf „nur im Chat“ existieren.
2. **Geteiltes Schema-Paket** (`packages/schema`) als einzige Definition für Objekte, Widgets und Tool-I/O
3. **Wissensschichten** getrennt anlegen, auch wenn anfangs nur zwei befüllt werden
4. **Claude-Token vom Agenten trennen** schon im Prototyp. Das später nachzurüsten ist extrem schwer.
5. **Kanalprofil im Kontext** von Anfang an, damit der Agent nie „Widget-Text“ nach Telegram schickt
6. **Evals** ab Phase 0: Ohne Messung kann man Modelle nicht „vorgeben und finetunen“

## Messbare Ziele (Vorschlag)

| Ziel | Messgröße |
|------|-----------|
| Zero-Tinkering | Onboarding bis erste nützliche Antwort < 10 min; 0 Dateien manuell editiert |
| Synchronität | Änderung → sichtbar auf allen Clients < 300 ms (lokal) |
| Freiheit ohne Bruch | < 1 % Umwege ohne Nutzerwunsch; 0 % Abweichungen von ausdrücklichen Vorgaben; 100 % der crontab/Timer-Einträge in der GUI sichtbar; 0 Klartext-Passwörter in Jarv-OS-Speichern (außer gewollt) |
| Proaktivität | 0 Zustellungen gegen die Zustellregeln; 100 % der Zusagen werden fristgerecht aufgegriffen; Gesprächsreserve des Kontingents nie unterschritten |
| Lernen | ≥ 60 % der Lernvorschläge angenommen; gelernte Skills ≥ 85 % Erfolgsquote |
| Vertrauen | 100 % der 🟠-Aktionen mit Freigabe; 0 Abflüsse von Zugangsdaten in Injection-Evals |
| Sprache | Ende des Sprechens → erster gesprochener Satz < 2 s (Mini-PC) |
