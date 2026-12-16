# 7 · Technik & Roadmap

## Stack-Empfehlung

| Komponente | Empfehlung | Begründung |
|-----------|------------|------------|
| **Host-OS** | Debian-Basis, gebaut mit `mkosi`; A/B-Updates via RAUC oder `systemd-sysupdate`; Btrfs-Datenpartition | Breite Hardware-Unterstützung, bewährte Update-Mechanik, Snapshots |
| **Container** | Podman (rootless) + Quadlets (systemd) | Kein Daemon mit Root, sauber mit systemd integriert |
| **Supervisor** | **Rust** | Klein, sicher, langlebig; harte Sicherheitsgrenze |
| **Core** | **TypeScript** (Node.js oder Bun) | **Gemeinsame Typen mit dem Frontend**: Objekt- und Widget-Schemas (zod) werden einmal definiert und in Core, Web, Apps und Tool-Definitionen genutzt. Das ist der stärkste Hebel für „Frontend und Backend synchron“ |
| **Datenhaltung** | SQLite (WAL) + `sqlite-vec` für Embeddings + Volltextsuche (FTS5); Markdown-Dateien für Seele/Skills | Appliance-tauglich, ein File, einfaches Backup |
| **Sync-Protokoll** | WebSocket, JSON-Patch, Revisions; später optional CRDT (Yjs) für Listen/Text | Einfach anzufangen, erweiterbar |
| **Web-GUI** | React + Vite, Design-System mit eigenen Tokens; Widgets als Paket `@jarvos/widgets` | Wiederverwendbar in PWA, Telegram Mini App, React Native (über geteilte Logik + plattformspezifische Renderer) |
| **Apps** | Expo / React Native, mit nativen Modulen für Live Activities, Widgets, Share-Extension | Ein Team, zwei Plattformen, geteilte Widget-Logik |
| **Avatar** | Rive (State Machines) | Eine Animationsdatei für Web, iOS, Android |
| **Browser im Arbeitsplatz** | Chromium + CDP; Steuerung über eigene Tools (Snapshot/Accessibility-Tree + Screenshot); Stream via WebRTC (z. B. Neko/KasmVNC-artig) oder noVNC | Nativ, beobachtbar, übernehmbar |
| **Tools** | MCP als internes und externes Protokoll | Ein Werkzeugmodell für alles |
| **Kanäle** | Telegram zuerst (Bot API, Inline-Keyboards, Mini Apps), dann Matrix/Signal, E-Mail | Telegram hat die beste Bot-UX |
| **Fernzugriff** | Tailscale-Integration; später eigenes Relay | Schnell nutzbar |

### Alternative zum Core in TypeScript

**Python** wäre näher am KI-Ökosystem (Hermes ist z. B. Python). Der Vorteil durchgehender Typen zwischen Backend, Widgets und Apps wiegt für JarvOS aber schwerer, weil UI-Synchronität ein Kernversprechen ist. Python bleibt in den Arbeitsplätzen voll verfügbar (für Skills, Beobachter, Datenanalyse).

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
│   └── providers/          # anthropic/, openai/ (Modellrollen, Prompt-Varianten)
├── packages/
│   ├── schema/             # zod: Objekte, Widgets, Events, Tool-I/O  ← geteilte Wahrheit
│   ├── widgets/            # Widget-Renderer (Web) + Text-Fallbacks
│   ├── sdk/                # Client-SDK (Sync, Subscribe, Actions)
│   └── avatar/             # Zustandsmaschine + Rive-Assets
├── web/                    # Web-GUI / PWA / Telegram Mini App
├── apps/mobile/            # Expo (iOS + Android)
├── workspaces/
│   ├── home-image/         # Basis-Image für das Zuhause (inkl. Shims)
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

- Core mit Agent-Loop für **einen** Anbieter (Claude oder GPT, der andere folgt in Phase 1)
- Objektmodell + Event-Log + WebSocket-Sync
- Web-GUI: Chat mit 8–10 Widgets (Markdown, Liste, Checkliste, Tabelle, Kacheln, Knöpfe, Freigabe, Callout), Aufgaben- und Listen-Ansicht, live synchron
- Ein Arbeitsplatz-Container mit Shell & Dateien
- Läuft per `docker compose up` auf jedem Linux
- Seele + Nutzerprofil als Dateien

### Phase 1 · Der Agent wird nützlich (MVP)
*Ziel: Early Adopters nutzen es täglich.*

- Beide Anbieter, Modellrollen, Eval-Suite v1
- Chromium im Zuhause + Live-Ansicht + Übernahme
- Subagenten + Aktivitäts-Ansicht
- Trigger: Zeitplan, Herzschlag (mit Agenda), Webhook; Zustellstufen; Budget
- Skills (Agent-Skills-Format) + Lernschleife mit Vorschlägen; Wissensschichten getrennt
- Telegram-Kanal mit Inline-Knöpfen
- PWA + Web-Push
- Das Wesen (Web) mit Grund-Zuständen
- Native-first: Fähigkeiten-Register + Shims
- Installation als **„JarvOS Supervised“** (Debian + Installer-Skript)

### Phase 2 · Das OS
*Ziel: Flashen, starten, fertig.*

- Supervisor in Rust (übernimmt Container, Secrets, Updates aus dem Prototyp)
- Image-Builds: VM (Proxmox/qcow2, OVA), x86-generic, Raspberry Pi 5
- A/B-Updates, Backups, Snapshots, Werkbänke
- Secrets-Tresor + Egress-Proxy mit Key-Injection; Taint-Tracking
- Discovery + Integrationen: **Home Assistant** (Tools, Events, Ortskunde, Widgets), E-Mail (IMAP/SMTP), CalDAV
- Onboarding-Assistent komplett

### Phase 3 · Überall dabei
*Ziel: Das Handy ist die Hauptfernbedienung.*

- iOS- und Android-Apps: Push mit Aktionen, Homescreen-Widgets, Live Activities, Share-Extension, Sprache
- Fernzugriff (Tailscale-Integration, Relay-Beta)
- Beobachter (Skript-Trigger), Web-Änderung, Datei-Trigger
- Erweiterungs-Katalog (Integrationen, MCP-Server, Skill-Packs, Widget-Packs)
- MCP-Apps-Unterstützung für Dritt-UI

### Phase 4 · Reife
- Weitere Kanäle (Matrix, Signal, E-Mail als Kanal)
- Mehrbenutzer-Haushalt (siehe offene Fragen)
- Sprachassistent (ggf. Anbindung an HA-Voice/Wyoming-Satelliten)
- CRDT-Kollaboration, erweiterte Dashboards
- Optional: Hardware-Edition

## Was man früh richtig machen muss

Diese Entscheidungen sind später teuer zu ändern:

1. **Objektmodell & Event-Log** von Tag 1 an. Kein Feature darf „nur im Chat“ existieren.
2. **Geteiltes Schema-Paket** (`packages/schema`) als einzige Definition für Objekte, Widgets und Tool-I/O
3. **Wissensschichten** getrennt anlegen, auch wenn anfangs nur zwei befüllt werden
4. **Kein Zugriff des Agenten auf Secrets** schon im Prototyp. Das später nachzurüsten ist extrem schwer.
5. **Evals** ab Phase 0: Ohne Messung kann man Modelle nicht „vorgeben und finetunen“

## Messbare Ziele (Vorschlag)

| Ziel | Messgröße |
|------|-----------|
| Zero-Tinkering | Onboarding bis erste nützliche Antwort < 10 min; 0 Dateien manuell editiert |
| Synchronität | Änderung → sichtbar auf allen Clients < 300 ms (lokal) |
| Native-first | < 1 % der Läufe mit Neuerfindungs-Treffer |
| Proaktivität | ≥ 70 % der proaktiven Karten ohne 👎; Kosten/Tag im Budget |
| Lernen | ≥ 60 % der Lernvorschläge angenommen; gelernte Skills ≥ 85 % Erfolgsquote |
| Vertrauen | 100 % der 🟠-Aktionen mit Freigabe; 0 Secret-Leaks in Evals |
