# 2 · Systemarchitektur

## Überblick: vier Schichten

Angelehnt an Home Assistant OS (OS → Supervisor → Core → Add-ons), aber mit einer zusätzlichen Schicht: den **Arbeitsplätzen** des Agenten.

```mermaid
flowchart TB
    subgraph Clients["Clients (Projektionen)"]
        WEB[Web-GUI]
        IOS[iOS-App]
        AND[Android-App]
        TG[Telegram / Signal / Matrix / E-Mail]
    end

    subgraph Host["Jarv-OS Host (unveränderliches Image)"]
        direction TB
        SUP["<b>Supervisor</b><br/>vertrauenswürdiger Kern<br/>Container · Secrets · Netz · Updates · Backups"]

        subgraph CoreBox["Core (Container)"]
            GW[Gateway & Sync-API]
            RT[Agent-Runtime<br/>Hauptagent + Subagenten]
            BUS[Event-Bus & Trigger-Engine]
            STORE[(Objekt-Store<br/>+ Event-Log)]
            KNOW[(Wissen<br/>Charakter · Über dich · Memory · Entscheidungen · Skills)]
        end

        subgraph WS["Arbeitsplätze (Incus)"]
            HOME["🏠 Zuhause<br/>System-Container · persistent<br/>Shell · Dateien · Chromium · Desktop"]
            BENCH["🧪 Werkbank(en)<br/>flüchtig · isoliert"]
        end

        subgraph EXT["Erweiterungen (Container)"]
            MCP[MCP-Server]
            CH[Kanal-Adapter]
            INT[Integrationen<br/>Home Assistant · E-Mail · Kalender]
        end
    end

    LLM[(Claude · Abo)]

    Clients <-->|WebSocket / Push| GW
    GW --- RT
    RT --- BUS
    RT --- STORE
    RT --- KNOW
    RT -->|Tool-Aufrufe über Supervisor-Proxy| WS
    RT --> MCP
    BUS <-- Events --- INT
    CH <--> GW
    RT -->|via Supervisor-Proxy, Token injiziert| LLM
    SUP -.verwaltet.-> CoreBox
    SUP -.verwaltet.-> WS
    SUP -.verwaltet.-> EXT
```

## Schicht 0 · Das Host-OS

**Ziel:** ein Gerät, das man nicht pflegen muss.

- **Unveränderliches Debian-Abbild**, gebaut mit `mkosi` in [`os/`](../os/mkosi.conf): ein schreibgeschütztes erofs mit zwei Systemplätzen (A/B). Der Kernel startet als einzelnes UKI über systemd-boot.
- **Minimaler Inhalt:** Kernel, systemd (Netzwerk, mDNS, Zeit) und Podman. Core, Arbeitsplatz, Whisper und Piper sind Container; beim ersten Start lädt das Gerät sie herunter und braucht dafür Internet. Mit dem Supervisor kommt Incus für die Arbeitsplätze dazu.
- **Datenpartition** mit Btrfs unter `/var`, angelegt beim ersten Start auf dem freien Platz. Die Daten von Jarv-OS liegen in `/var/lib/jarvos/{data,home,whisper,piper}`, eigene Einstellungen in `/var/lib/jarvos/jarvos.env`.
- **Im Heimnetz** meldet sich das Gerät als `http://jarv-os.local`.
- **Zielplattformen** (in dieser Reihenfolge):
  1. VM-Images (Proxmox, UTM, VirtualBox): ideal für Early Adopters und zum Entwickeln
  2. x86-Mini-PCs (Intel N100 o. ä.): das empfohlene Gerät
  3. Raspberry Pi 5 (8 GB) mit NVMe
  4. Später vielleicht eigene Hardware (wie bei „Home Assistant Green“)
- **Zusätzlich „Jarv-OS Supervised“:** eine Installationsvariante auf einem bestehenden Debian.

### Updates

Es gibt **eine Version für alles** (Kalenderversion in `os/mkosi.version`), und die Oberfläche zeigt ein einziges Update. Geladen und umgestellt wird aber nur, was sich geändert hat. Zu jeder Version gehört eine `version.json`; sie nennt das Grundsystem und die vier Container mit Prüfsummen und Größen. So laufen immer nur Teile zusammen, die zusammen geprüft sind.

1. **Bauen:** Die CI baut Core und Arbeitsplatz und legt sie in die GitHub-Registry (`ghcr.io`); Whisper und Piper kommen von Docker Hub. Das Grundsystem baut sie nur neu, wenn sich daran etwas geändert hat oder ein neuer Monat frische Debian-Pakete bringt; sonst gehört das vorige auch zur neuen Version. Sie startet ein neues Abbild in einer VM, aktualisiert ein Gerät mit dem letzten Release auf die neue Version und veröffentlicht sie, sobald `main` eine neue nennt. Was neu ist, steht in `os/NEUIGKEITEN.md`.
2. **Suchen:** Das Gerät sucht kurz nach dem Start und dann alle sechs Stunden nach einer neuen Version.
3. **Laden:** Eine gefundene Version lädt es gleich im Hintergrund, ohne etwas umzustellen: fehlende Schichten der Container und, falls neu, das Grundsystem auf den freien Systemplatz. Vorrätig ist immer nur eine; eine neuere überschreibt sie. Im erweiterten Modus lässt sich das Laden im Voraus abschalten.
4. **Umstellen:** Auf Knopfdruck starten nur die geänderten Container neu. Ist auch das Grundsystem neu, kommt sein Kernel an seinen Platz, und das Gerät startet einmal neu; vorher bleibt auch nach einem Stromausfall alles beim Alten.
5. **Zurück:** Danach prüft `jarvos-health.service`, ob Core und Arbeitsplatz antworten. Klappt es nicht, laufen wieder die vorigen Container; ein neues Grundsystem hat drei Versuche, dann startet wieder das bisherige samt seinen Containern. Welche Container zu welchem Grundsystem gehören, steht in `/var/lib/jarvos/system/active/`.

Der Core hat keine Rechte am System. Über einen gemeinsamen Ordner liest er den Zustand und legt genau drei Aufträge ab: suchen, laden und installieren. In der Oberfläche steht das unter **Einstellungen → Updates** (siehe [Kapitel 5](05-oberflaeche-und-sync.md)).

## Schicht 1 · Der Supervisor („der Kern“)

Der Supervisor ist der **einzige vertrauenswürdige Prozess** mit Root-ähnlichen Rechten. Er führt nie LLM-generierten Code aus und interpretiert nie LLM-Text als Befehl. Er bekommt nur **strukturierte, typisierte Anfragen**, die er gegen Richtlinien prüft.

Aufgaben:

| Bereich | Was der Supervisor macht |
|--------|----------------------------|
| **Container-Lebenszyklus** | Startet, stoppt und aktualisiert Core, Arbeitsplätze und Erweiterungen |
| **Arbeitsplatz-Verwaltung** | Erzeugt Werkbänke, klont das Zuhause, erstellt Snapshots und Rollbacks |
| **Tresor** | Speichert das Claude-Konto (Abo-Token) unerreichbar für den Agenten. Dazu kommen Passwörter und Zugangsdaten, die der Nutzer dort ablegen *möchte* (siehe [Kapitel 6](06-sicherheit-und-vertrauen.md)) |
| **Netzwerk-Richtlinien** | Egress-Proxy pro Container, Allowlists, Token-Injection für die Claude-Anbindung |
| **Updates** | OS (A/B), Core, Erweiterungen; mit Rückfall |
| **Backups** | Verschlüsselt, vollständig oder partiell, lokal, NAS oder Cloud |
| **Hardware & Discovery** | mDNS/SSDP-Scan im Heimnetz, USB-Geräte, Speicher |
| **Fernzugriff** | Ausgehende Verbindung zum Projekt-Server, der Ende-zu-Ende-verschlüsselte Nachrichten an die App weiterreicht; Kopplung per QR-Code (siehe [Kapitel 5](05-oberflaeche-und-sync.md#verbindung-zwischen-jarv-os-und-dem-handy)) |

**Sprache:** Rust oder Go. Der Supervisor ist klein, stabil und gut auditierbar.

## Schicht 2 · Der Core („das Gehirn“)

Ein Container, in dem der Agent „denkt“. Er enthält:

- **Gateway & Sync-API:** WebSocket-API für alle Clients, Authentifizierung der Clients, Verbindung zum Projekt-Server
- **Agent-Runtime:** auf Basis des Claude Agent SDK; Hauptagent und Subagenten, Kontextverwaltung, Tool-Routing, Modellrollen (Opus/Sonnet/Haiku 5.5)
- **Objekt-Store & Event-Log:** die eine Wahrheit (Aufgaben, Trigger, Läufe, Widgets …)
- **Wissen:** Charakter, Über dich, Memory, Entscheidungen, Skills und das durchsuchbare Archiv aller Gespräche (siehe [Kapitel 3](03-agent-und-wissen.md))
- **Event-Bus, Aufgaben-Wächter, Zeitpläne, Ereignis-Auslöser & offene Arbeit:** alles, was den Agenten proaktiv macht; Antworten entstehen im Chat
- **Wächter:** Lern-, Synchronitäts- und Aufgaben-Wächter sowie der Herzschlag als unabhängige Hintergrundprüfer (siehe [Kapitel 3](03-agent-und-wissen.md#wächter-unabhängige-prüfer-im-hintergrund))
- **Verbindungen:** Zugänge zu Konten bei Google, Microsoft und iCloud; der Core holt jede Minute Neues ab (siehe [Kapitel 4](04-proaktivitaet.md#verbindungen-und-herzschlag))
- **Sprachdienst:** lokale Spracherkennung und Sprachausgabe (siehe [Kapitel 5](05-oberflaeche-und-sync.md#sprache-zuhören-und-vorlesen)); kann als eigener Container laufen

Der Core hat **keinen** direkten Zugriff auf Incus/Podman, den Host oder das Claude-Token. Er spricht mit dem Supervisor über eine schmale, typisierte API, etwa `workspace.exec`, `workspace.snapshot`, `workspace.create_bench` oder `vault.get(name)`.

## Schicht 3 · Arbeitsplätze („die Werkstatt“)

Hier *handelt* der Agent: Shell, Dateien, Code, Browser, grafischer Desktop.

### Womit werden Arbeitsplätze umgesetzt?

**Empfehlung: Linux-Container, und zwar System-Container mit Incus (LXC), nicht Docker-artige App-Container und standardmäßig keine VMs.**

| Option | Isolation | Ressourcen / Start | Gefühl „eigener Rechner“ | Snapshots | Auf Pi 5 | Urteil |
|--------|-----------|--------------------|---------------------------|-----------|----------|--------|
| **App-Container** (Docker/Podman) | gut | sehr leicht, < 1 s | schwach: ein Prozess, flüchtig gedacht | über Volumes, umständlich | ✅ | gut für Core & Erweiterungen, schlecht für einen „Wohnort“ |
| **System-Container** (Incus/LXC) | gut (Namespaces, unprivilegiert, AppArmor/seccomp) | leicht, ~1–2 s | **stark:** eigenes init/systemd, Pakete installierbar, dauerhaft | **nativ**, auf Btrfs/ZFS sofort und platzsparend | ✅ | ✅ **Standard für Zuhause und Werkbänke** |
| **MicroVM / VM** (Incus-VM, Firecracker, Kata) | sehr stark (eigener Kernel) | schwerer, RAM fest reserviert, Start Sekunden | stark | ✅ | mit KVM möglich, aber knapp | **Option** für besonders riskante Werkbänke |

Warum Incus:

- **Ein Werkzeug für beides:** Incus verwaltet System-Container *und* VMs mit derselben API. Eine Werkbank kann also bei Bedarf als VM starten („Hochsicherheits-Werkbank“, z. B. für fremden Code), ohne dass sich für den Agenten etwas ändert.
- **Fühlt sich an wie ein echter Rechner:** Der Agent kann `apt install` nutzen, Dienste laufen lassen und Dinge dauerhaft einrichten. Das passt zu „das OS ist seine Umgebung“.
- **Snapshots und Klone** sind eingebaut. Werkbank = Copy-on-Write-Klon des Zuhauses in Sekunden.
- **Kein zweites OS nötig:** alles auf demselben Kernel, sparsam genug für einen Mini-PC oder Pi 5.

Die Grenze zum Kern ist trotzdem hart: unprivilegierte Container (User-Namespaces), kein Zugriff auf den Incus-Socket, eigenes Netzwerk mit Regeln. Wer mehr Isolation möchte, stellt in den Einstellungen „Werkbänke als VM“ ein.

### Der Arbeitsplatz heute: ein eigener Container

Bis es den Supervisor gibt, läuft das Zuhause als **eigener Container** neben dem Core, im Betriebssystem mit Podman, sonst mit `docker compose`. Darin arbeitet der **Arbeitsplatz-Dienst** (`workspace/`, Paket `@jarvos/workspace`):

- **Debian mit Shell und Werkzeugen** (bash, git, curl, Python, Node, jq, ripgrep, Tesseract für Texterkennung, poppler-utils für PDFs, OpenSSH, Chromium …). Der Dienst läuft als Nutzer `jarv`, das Zuhause liegt in einem eigenen Volume.
- **Root nur im Container:** Mit `sudo` ist der Agent darin Root und installiert, was er braucht. Unter Podman hat der Container einen eigenen Benutzer-Namensraum (`UserNS=auto`): Sein Root und sein `jarv` sind außen Nutzer ohne Rechte, und die eingebundenen Ordner behalten ihre Besitzer (`idmap`). `docker compose` kennt das je Container nicht; dort begrenzen nur Dockers übliche Rechte.
- **Programme überleben jedes Update:** Das System des Containers entsteht bei jedem Start neu. Der Dienst merkt sich deshalb, was mit apt dazukam (`~/.jarvos/programs.json`), hebt die geladenen Pakete im Zuhause auf und richtet sie nach dem Start im Hintergrund wieder ein, auch ohne Internet. pip und npm installieren gleich ins Zuhause. Der Bestand kommt immer aus dpkg, pip und npm selbst; der Agent trägt mit `install_program` nur den Zweck dazu ein.
- **Eine kleine HTTP-API** im internen Container-Netz: Befehle ausführen (mit Zeitlimit; bei Ablauf wird die ganze Prozessgruppe beendet), Dateien auflisten, lesen, schreiben, anlegen und löschen, den Browser steuern, außerdem Beobachter per WebSocket. Alle Pfade bleiben im Zuhause.
- **Ein gemeinsamer Schlüssel:** Der Core legt ihn beim Start in einem Volume an, das nur Core und Arbeitsplatz einbinden. Ohne ihn lehnt der Dienst jede Anfrage ab. Der Arbeitsplatz sieht weder die Daten noch die Zugangsdaten des Cores.
- **Ein Browser ohne Fenster:** Chromium, gesteuert mit `playwright-core`. Er startet bei der ersten Aktion, behält Anmeldungen und Cookies im Zuhause (`~/.jarvos/browser`) und schließt nach zehn Minuten Ruhe. Nach jeder Aktion meldet er Adresse, Titel, die Seite als Baum der Bedienelemente (ARIA-Snapshot, gekürzt) und ein Bildschirmfoto.
- **Der Core als einziger Weg hinein:** Der Agent bekommt die Werkzeuge `run_command`, `install_program`, `ssh`, `start_background_process`, `stop_background_process`, `list_files`, `read_file` und `write_file`, für den Browser `browser_open`, `browser_click`, `browser_type`, `browser_press`, `browser_back`, `browser_read` und `browser_close`, dazu die Werkzeug-Sammlung (siehe [Kapitel 3](03-agent-und-wissen.md#fähigkeiten-skills-und-werkzeuge)). Der Core merkt sich, was der Browser zuletzt gezeigt hat, für den Reiter „Desktop“. Der Core führt die letzten Befehle mit Ausgabe als Verlauf, den die Web-GUI live im Terminal zeigt. Dateien reicht er nach Prüfung der Sitzung durch.
- **Lange Ergebnisse:** Ein Werkzeug liefert dem Agenten höchstens 40.000 Zeichen. Dateien und Skills liest er in Abschnitten weiter, andere Ergebnisse enden mit einem Hinweis, wie viel fehlt. Darüber würde Claude Code den Text in eine Datei legen, an die der Agent nicht herankommt.

Mit dem Supervisor tritt ein Incus-System-Container an seine Stelle. Die API bleibt dieselbe, nur der Supervisor übernimmt das Starten, die Snapshots und die Werkbänke.

### Das Zuhause (Hauptumgebung)

Es gibt **immer genau ein Zuhause**. Es ist unverwechselbar, persistent und der Default-Ort für alle Arbeit.

- Ein vollwertiges Linux-Userland (Debian-basiert) mit üblichen Tools wie Python, Node, git, ffmpeg und ImageMagick
- `~/` des Agenten mit klarer Struktur:
  ```
  ~/Dokumente   ← dauerhafte Ergebnisse, für den Nutzer sichtbar (Dateien-Ansicht)
  ~/Projekte    ← Code, Repos
  ~/Downloads   ← Browser-Downloads
  ~/Tmp         ← wird regelmäßig geleert
  ```
- **Nativer Chromium**, angebunden per CDP (Chrome DevTools Protocol), mit persistentem Profil. Logins bleiben also erhalten, und der Nutzer kann sich einmalig selbst einloggen.
- **Desktop-Sitzung** (Xvfb/Wayland-Headless + Fenster-Manager), per WebRTC/noVNC streambar. Der Nutzer kann in der GUI **zuschauen und übernehmen**, etwa für ein Captcha, einen 2FA-Code oder ein schwieriges Formular.
- Freigaben: Ordner per SMB/WebDAV ins Heimnetz (optional) und Upload/Download in der GUI

### Werkbänke (zusätzliche Arbeitsplätze)

Flüchtige oder benannte Umgebungen für:

- **Riskantes:** unbekannte Skripte, fremde Repos, Software ausprobieren
- **Paralleles:** Subagenten, die sich nicht in die Quere kommen sollen
- **Spezielles:** andere Basis-Images (z. B. eine Werkbank mit CUDA oder einer bestimmten Python-Version)

Eine Werkbank entsteht als **Klon des Zuhauses** (Copy-on-Write-Snapshot) oder leer. Ergebnisse wandern **explizit** zurück („Übernehmen“: Dateien kopieren, Diff ansehen). In der GUI sieht man Werkbänke als Kacheln mit Status, Laufzeit und Besitzer (welcher Subagent).

> **Konzeptuelle Regel:** Der Agent hat *einen* Körper, aber mehrere Werkräume. Er „geht“ in eine Werkbank, so wie man in den Keller geht. Er ist dort derselbe, mit demselben Gedächtnis, und kommt mit Ergebnissen zurück.

## Schicht 4 · Erweiterungen

Alle Erweiterungen laufen als Container, beschrieben durch ein **Manifest** (ähnlich den HA-Add-ons):

```yaml
# jarvos-extension.yaml
id: home-assistant
name: Home Assistant
kind: integration          # integration | mcp | channel | widget-pack | skill-pack
version: 1.4.0
provides:
  tools: mcp               # stellt Tools per MCP bereit
  events: [state_changed]  # liefert Events an den Event-Bus
  widgets: [ha-entity, ha-area]
  skills: [home-assistant-basics]
needs:
  network: [ "homeassistant.local:8123" ]
  secrets: [ { name: ha_token, kind: long_lived_token, setup: oauth_or_paste } ]
discovery:
  mdns: _home-assistant._tcp
setup_flow: ./setup.json   # grafischer Einrichtungsassistent, kein YAML für Nutzer
```

### Arten von Erweiterungen

| Art | Beispiel | Was sie bringt |
|-----|----------|-------------|
| **Integration** | Home Assistant, IMAP/SMTP, CalDAV, Nextcloud, Paperless | Tools + Events + Widgets + mitgelieferte Skills |
| **MCP-Server** | beliebige MCP-Server aus Katalog oder per URL | Tools (und ggf. Ressourcen/Prompts) |
| **Kanal** | Telegram, Signal, Matrix, WhatsApp (sofern legal machbar), E-Mail | Ein- und Ausgabe von Nachrichten, Kanalprofil |
| **Widget-Pack** | Wetter-Karte, Aktien-Chart | Neue UI-Komponenten |
| **Skill-Pack** | „Steuererklärung DE“, „Reiseplanung“ | Skills (Anleitungen) |

**MCP ist das universelle Tool-Protokoll.** Native Fähigkeiten des OS (Browser, Dateien, Aufgaben, Trigger …) werden intern genauso als Tools beschrieben. Für den Agenten gibt es also *eine* Art von Werkzeug, nur mit unterschiedlicher Herkunft und Priorität.

### Auto-Discovery

Wie Home Assistant Geräte findet, findet Jarv-OS **Dienste im Heimnetz** (Home Assistant, NAS, Drucker, Nextcloud, Jellyfin …) und schlägt passende Integrationen als Karte vor: *„Ich habe Home Assistant gefunden. Verbinden?“* Ein Klick, OAuth, fertig.

## Jarv-OS-Werkzeuge zuerst

Einfache Regel: **Der Agent nutzt von sich aus die Werkzeuge von Jarv-OS**, also Auslöser statt crontab, den eingebauten Browser statt eines selbst installierten, Aufgaben statt `todo.md`, den Tresor für Passwörter. Das steht in seinen Anweisungen und Tool-Beschreibungen und wird mit Evals geprüft.

**Will der Nutzer es ausdrücklich anders, macht der Agent es so.** Es gibt keine Sperren, keine Umleitungen und keine Belehrungen.

Ein unabhängiger **Synchronitäts-Wächter** beobachtet im Hintergrund, ob Aufgaben auf dem vorgesehenen Weg gelöst werden, und weist den Hauptagenten auf Abweichungen hin. Der Hauptagent entscheidet, ob er korrigiert, den Nutzer informiert oder es verwirft, weil der Nutzer schon ein generelles Okay gegeben hat (siehe [Kapitel 3](03-agent-und-wissen.md#der-synchronitäts-wächter)).

**Kaputtmachen kann man dabei nichts Wichtiges:** Die Jarv-OS-Dienste (Core, Browser-Dienst, Tresor, Auslöser) laufen außerhalb des Arbeitsplatzes. Was im Zuhause passiert, betrifft nur das Zuhause, und dafür gibt es Snapshots.

## Datenflüsse in Kürze

1. **Nachricht kommt rein** (App, Web, Telegram) → Gateway → Kanal-Normalisierung → Event `message.received` → Runtime
2. **Runtime** baut Kontext (Charakter + Über dich + Memory + Entscheidungen + Lagebild (inkl. Kanalprofil und offener Arbeit) + passende Skills + Gesprächsverlauf dieses Kanals) → Modell-Aufruf
3. **Tool-Aufrufe** → Berechtigungsprüfung → nativ / MCP / Arbeitsplatz (über Supervisor)
4. **Ergebnisse** ändern Objekte im Store → Event-Log → **alle** Clients bekommen Patches
5. **Antwort** geht in den Kanal, aus dem die Frage kam: in Web/App mit Widgets und Inline-Elementen, in Telegram als Text, im Sprachmodus gesprochen
6. **Nachbereitung** durch das System: Lern-Wächter, Wortlaut ins Archiv
