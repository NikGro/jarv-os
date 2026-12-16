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

    subgraph Host["JarvOS Host (unveränderliches Image)"]
        direction TB
        SUP["<b>Supervisor</b><br/>vertrauenswürdiger Kern<br/>Container · Secrets · Netz · Updates · Backups"]

        subgraph CoreBox["Core (Container)"]
            GW[Gateway & Sync-API]
            RT[Agent-Runtime<br/>Hauptagent + Subagenten]
            BUS[Event-Bus & Trigger-Engine]
            STORE[(Objekt-Store<br/>+ Event-Log)]
            KNOW[(Wissen<br/>Seele · Nutzer · Gedächtnis · Skills)]
        end

        subgraph WS["Arbeitsplätze (Container)"]
            HOME["🏠 Zuhause<br/>persistent · Shell · Dateien<br/>Chromium · Desktop"]
            BENCH["🧪 Werkbank(en)<br/>flüchtig · isoliert"]
        end

        subgraph EXT["Erweiterungen (Container)"]
            MCP[MCP-Server]
            CH[Kanal-Adapter]
            INT[Integrationen<br/>Home Assistant · E-Mail · Kalender]
        end
    end

    LLM[(Claude / GPT API)]

    Clients <-->|WebSocket / Push| GW
    GW --- RT
    RT --- BUS
    RT --- STORE
    RT --- KNOW
    RT -->|Tool-Aufrufe über Supervisor-Proxy| WS
    RT --> MCP
    BUS <-- Events --- INT
    CH <--> GW
    RT -->|via Egress-Proxy mit Key-Injection| LLM
    SUP -.verwaltet.-> CoreBox
    SUP -.verwaltet.-> WS
    SUP -.verwaltet.-> EXT
```

## Schicht 0 · Das Host-OS

**Ziel:** ein Gerät, das man nicht pflegen muss.

- **Unveränderliches, image-basiertes Linux** mit A/B-Partitionen. Ein Update schreibt das inaktive Slot. Bootet das neue System nicht sauber, fällt es automatisch zurück. Werkzeuge: RAUC (wie HAOS) oder `systemd-sysupdate`.
- **Minimaler Inhalt:** Kernel, systemd, Container-Runtime (Podman), Netzwerk (NetworkManager), Avahi/mDNS, Firewall, Zeitsync. Mehr nicht.
- **Daten-Partition** mit Btrfs oder ZFS für Snapshots von Arbeitsplätzen und Backups.
- **Zielplattformen** (in dieser Reihenfolge):
  1. VM-Images (Proxmox, UTM, VirtualBox): ideal für Early Adopters und zum Entwickeln
  2. x86-Mini-PCs (Intel N100 o. ä.): das empfohlene Gerät
  3. Raspberry Pi 5 (8 GB) mit NVMe
  4. Später vielleicht eigene Hardware (wie bei „Home Assistant Green“)
- **Zusätzlich „JarvOS Supervised“:** eine Installationsvariante auf einem bestehenden Debian. Das ist vor allem für die frühe Entwicklung gedacht, weil man damit Monate gewinnt, bevor das eigene Image stabil ist.

## Schicht 1 · Der Supervisor („der Kern“)

Der Supervisor ist der **einzige vertrauenswürdige Prozess** mit Root-ähnlichen Rechten. Er führt nie LLM-generierten Code aus und interpretiert nie LLM-Text als Befehl. Er bekommt nur **strukturierte, typisierte Anfragen**, die er gegen Richtlinien prüft.

Aufgaben:

| Bereich | Was der Supervisor macht |
|--------|----------------------------|
| **Container-Lebenszyklus** | Startet, stoppt und aktualisiert Core, Arbeitsplätze und Erweiterungen |
| **Arbeitsplatz-Verwaltung** | Erzeugt Werkbänke, klont das Zuhause, erstellt Snapshots und Rollbacks |
| **Secrets-Tresor** | Speichert API-Keys, OAuth-Tokens und Passwörter verschlüsselt. Der Agent sieht sie nie im Klartext (siehe [Kapitel 6](06-sicherheit-und-vertrauen.md)) |
| **Netzwerk-Richtlinien** | Egress-Proxy pro Container, Allowlists, Key-Injection |
| **Updates** | OS (A/B), Core, Erweiterungen; mit Rückfall |
| **Backups** | Verschlüsselt, vollständig oder partiell, lokal, NAS oder Cloud |
| **Hardware & Discovery** | mDNS/SSDP-Scan im Heimnetz, USB-Geräte, Speicher |
| **Fernzugriff** | Tailscale/WireGuard oder optionales Relay |

**Sprache:** Rust oder Go. Der Supervisor ist klein, stabil und gut auditierbar.

## Schicht 2 · Der Core („das Gehirn“)

Ein Container, in dem der Agent „denkt“. Er enthält:

- **Gateway & Sync-API:** WebSocket-API für alle Clients, Push-Versand, Authentifizierung der Clients
- **Agent-Runtime:** der Agenten-Loop für den Hauptagenten und Subagenten, Kontextverwaltung, Tool-Routing, Modell-Adapter (Claude/GPT)
- **Objekt-Store & Event-Log:** die eine Wahrheit (Aufgaben, Listen, Trigger, Läufe, Widgets …)
- **Wissensspeicher:** Seele, Nutzerprofil, Gedächtnis, Skills (siehe [Kapitel 3](03-agent-und-wissen.md))
- **Event-Bus & Trigger-Engine:** alles, was den Agenten weckt (siehe [Kapitel 4](04-proaktivitaet.md))

Der Core hat **keinen** direkten Zugriff auf Docker/Podman, den Host oder Secrets. Er spricht mit dem Supervisor über eine schmale, typisierte API, etwa `workspace.exec`, `workspace.snapshot`, `secret.use(handle)` oder `net.request(policy)`.

## Schicht 3 · Arbeitsplätze („die Werkstatt“)

Hier *handelt* der Agent: Shell, Dateien, Code, Browser, grafischer Desktop.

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
| **Kanal** | Telegram, Signal, Matrix, WhatsApp (sofern legal machbar), E-Mail | Ein- und Ausgabe von Nachrichten |
| **Widget-Pack** | Wetter-Karte, Aktien-Chart | Neue UI-Komponenten |
| **Skill-Pack** | „Steuererklärung DE“, „Reiseplanung“ | Prozedurales Wissen |

**MCP ist das universelle Tool-Protokoll.** Native Fähigkeiten des OS (Browser, Dateien, Aufgaben, Trigger …) werden intern genauso als Tools beschrieben. Für den Agenten gibt es also *eine* Art von Werkzeug, nur mit unterschiedlicher Herkunft und Priorität.

### Auto-Discovery

Wie Home Assistant Geräte findet, findet JarvOS **Dienste im Heimnetz** (Home Assistant, NAS, Drucker, Nextcloud, Jellyfin …) und schlägt passende Integrationen als Karte vor: *„Ich habe Home Assistant gefunden. Verbinden?“* Ein Klick, OAuth, fertig.

## Native-first durchsetzen

Prinzip P3 („nativ vor selbstgebaut“) wird an drei Stellen technisch verankert:

### 1. Fähigkeiten-Register mit Priorität

Jede Fähigkeit hat genau **einen kanonischen Anbieter**:

| Fähigkeit | Kanonischer Anbieter | Nicht erlaubt / umgeleitet |
|-----------|---------------------|---------------------------|
| Zeitplanung | `jarvos.triggers` | `crontab`, `at`, `systemd-timer`, Sleep-Schleifen |
| Web-Browsing | `jarvos.browser` (Chromium im Zuhause) | pip/npm install von playwright/puppeteer/selenium-Browsern |
| Aufgaben & Listen | `jarvos.tasks`, `jarvos.lists` | `todo.md` & Co. |
| Benachrichtigungen | `jarvos.notify` | eigene Telegram-Bots, SMTP-Skripte |
| Langzeit-Dateien | `~/Dokumente` + `jarvos.files` | verstreute Ablage |
| Erinnern & Wissen | `jarvos.memory` | eigene JSON-Dateien als Gedächtnis |
| Smart Home | Home-Assistant-Integration | direkte MQTT- oder REST-Bastellösungen |

### 2. Shims im Arbeitsplatz

Im Zuhause sind bekannte „Neuerfindungs-Pfade“ durch **Shims** ersetzt. Ruft der Agent `crontab -e` auf, bekommt er keinen Fehler, sondern eine hilfreiche Ausgabe:

```
crontab ist in JarvOS nicht verfügbar.
Nutze stattdessen das Tool `trigger.create` (kind: schedule).
Vorteil: Der Nutzer sieht und verwaltet den Zeitplan in der GUI.
```

Dasselbe gilt für `pip install playwright` (Hinweis auf `jarvos.browser`), `apt install chromium` und ähnliche Fälle. Das ist günstig, robust und funktioniert modellunabhängig.

### 3. Tool-Routing im Core

Die Runtime ordnet Tools nach Herkunft: **nativ > Integration > MCP > Skill-Skript > Ad-hoc-Code**. Bei überlappenden Tools sieht der Agent nur das kanonische (andere sind ausgeblendet oder als „Fallback“ markiert). Ein **Neuerfindungs-Detektor** schaut auf Muster in Shell-Befehlen und meldet sie im Journal, damit wir als Projekt lernen, wo Prompts oder Shims fehlen.

## Datenflüsse in Kürze

1. **Nachricht kommt rein** (App, Web, Telegram) → Gateway → Kanal-Normalisierung → Event `message.received` → Runtime
2. **Runtime** baut Kontext (Seele + Nutzer + relevantes Gedächtnis + aktive Skills + Gesprächsverlauf) → Modell-Aufruf
3. **Tool-Aufrufe** → Berechtigungsprüfung → nativ / MCP / Arbeitsplatz (über Supervisor)
4. **Ergebnisse** ändern Objekte im Store → Event-Log → **alle** Clients bekommen Patches
5. **Antwort** besteht aus Text + Widget-Blöcken, die auf Objekte verweisen → Clients rendern
