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
            KNOW[(Wissen<br/>Charakter · Nutzer · Journal · Notizbuch · Skills)]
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

- **Unveränderliches, image-basiertes Linux** mit A/B-Partitionen. Ein Update schreibt das inaktive Slot. Bootet das neue System nicht sauber, fällt es automatisch zurück. Werkzeuge: RAUC (wie HAOS) oder `systemd-sysupdate`.
- **Minimaler Inhalt:** Kernel, systemd, Incus (Arbeitsplätze) und Podman (Core & Erweiterungen), Netzwerk (NetworkManager), Avahi/mDNS, Firewall, Zeitsync. Mehr nicht.
- **Daten-Partition** mit Btrfs oder ZFS für Snapshots von Arbeitsplätzen und Backups.
- **Zielplattformen** (in dieser Reihenfolge):
  1. VM-Images (Proxmox, UTM, VirtualBox): ideal für Early Adopters und zum Entwickeln
  2. x86-Mini-PCs (Intel N100 o. ä.): das empfohlene Gerät
  3. Raspberry Pi 5 (8 GB) mit NVMe
  4. Später vielleicht eigene Hardware (wie bei „Home Assistant Green“)
- **Zusätzlich „Jarv-OS Supervised“:** eine Installationsvariante auf einem bestehenden Debian. Das ist vor allem für die frühe Entwicklung gedacht, weil man damit Monate gewinnt, bevor das eigene Image stabil ist.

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
| **Fernzugriff** | Tailscale/WireGuard oder optionales Relay |

**Sprache:** Rust oder Go. Der Supervisor ist klein, stabil und gut auditierbar.

## Schicht 2 · Der Core („das Gehirn“)

Ein Container, in dem der Agent „denkt“. Er enthält:

- **Gateway & Sync-API:** WebSocket-API für alle Clients, Push-Versand, Authentifizierung der Clients
- **Agent-Runtime:** auf Basis des Claude Agent SDK; Hauptagent und Subagenten, Kontextverwaltung, Tool-Routing, Modellrollen (Opus/Sonnet/Haiku 5.5)
- **Objekt-Store & Event-Log:** die eine Wahrheit (Aufgaben, Listen, Trigger, Läufe, Widgets …)
- **Wissen:** Charakter, Nutzer, Journal, Notizbuch, Skills (siehe [Kapitel 3](03-agent-und-wissen.md))
- **Event-Bus, Auslöser, Anliegen & Momente:** alles, was den Agenten proaktiv macht (siehe [Kapitel 4](04-proaktivitaet.md))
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

## Saubere Wege, ohne Zwang

**Das Ziel:** Der Nutzer darf alles so machen, wie er will. Aber er soll sich die sauberen Wege von Jarv-OS **nicht aus Versehen** kaputt machen oder umgehen.

Die Beobachtung dahinter: Fast niemand *will* einen Umweg. Wer „mach mir einen Cronjob“ sagt, will, dass etwas jeden Morgen passiert. Wer ein Passwort in den Chat tippt, will, dass der Agent sich einloggen kann. Umwege entstehen, weil Menschen vertraute Begriffe benutzen, nicht weil sie das Ergebnis anders haben wollen.

Deshalb setzt Jarv-OS weder auf Sperren noch auf Hinweise, sondern darauf, dass **jeder Weg im sauberen Weg ankommt**. Vier Ebenen:

### 1. Absicht statt Wortlaut

Der Agent setzt um, **was gemeint ist**, mit den vorgesehenen Mitteln, ohne nachzufragen und ohne zu belehren:

> **Nutzer:** „Mach mir einen Cronjob, der jeden Morgen um 7 den Wetterbericht schickt.“
> **Agent:** „Erledigt, ab morgen um 7. Du findest es unter [⏰ Wetter am Morgen].“

Intern ist das eine native Automation, sichtbar in der GUI. Hat der Nutzer einen echten Grund für den technischen Weg („Nein, das muss wirklich in die crontab, weil ein anderes Programm sie liest“), macht der Agent es genau so. Diese Unterscheidung zu treffen ist Teil des Charakters und wird mit Evals geprüft.

### 2. Vertraute Wege münden in Jarv-OS

Im Zuhause des Agenten sind bekannte Linux-Werkzeuge **echte Eingänge** in die nativen Systeme. Sie funktionieren wie gewohnt, aber das Ergebnis ist sauber:

| Vertrauter Weg | Was tatsächlich passiert |
|----------------|--------------------------|
| `crontab -e` | Einträge werden zu **Automationen** (Art „Befehl ausführen“), sichtbar und pausierbar in der GUI. `crontab -l` zeigt sie wie gewohnt an. |
| `notify-send`, `mail` / `sendmail` an den Nutzer | landen als **Nachricht** beim Nutzer, im bevorzugten Kanal |
| `chromium`, `google-chrome`, Playwright/Puppeteer „launch“ | verbinden sich mit dem **gemeinsamen Browser** des Zuhauses (gleiches Profil, gleiche Logins, live anschaubar) |
| Passwort im Chat | landet im **Tresor** (siehe [Kapitel 6](06-sicherheit-und-vertrauen.md#passwörter-tippen-wie-man-will-sauber-gespeichert)) |
| Datei in `~/Dokumente` ablegen | erscheint in der Dateien-Ansicht der GUI |

Dafür muss das Native **mindestens so mächtig** sein wie der Umweg. Automationen können zum Beispiel beliebige Befehle ausführen. Sonst hätten Power-User einen echten Grund für Umwege, und dann ist es kein Versehen mehr.

### 3. Was Jarv-OS-Wege brechen würde, wird vorher erklärt

Es gibt zwei Arten von Abweichungen:

- **Umweg:** etwas läuft neben Jarv-OS her (z. B. ein eigenes Python-Skript als Dienst). Das ist harmlos. Es wird gemacht, und Jarv-OS zeigt es unter „Automationen“ an, damit nichts unsichtbar bleibt.
- **Bruch:** etwas würde einen Jarv-OS-Weg kaputt machen (Browser-Profil löschen, verwaltete Konfiguration überschreiben, den Benachrichtigungsweg abklemmen). Hier fragt der Agent **einmal**, und zwar mit der **Folge**, nicht mit einer Belehrung: *„Wenn ich das Browser-Profil lösche, sind alle gespeicherten Logins weg und ich muss dich bei jeder Seite neu fragen. Trotzdem machen?“*

Verwaltete Teile des Zuhauses (Browser-Profil, Jarv-OS-Werkzeuge, Konfiguration) sind dafür im Dateisystem gekennzeichnet. Nur beim Bruch gibt es eine Rückfrage, nie bei Umwegen.

### 4. Reparieren statt verhindern

Falls doch etwas kaputtgeht, gibt es wie bei Home Assistant eine Ansicht **„Reparaturen“**:

- Ein regelmäßiger **Gesundheitscheck** prüft die Jarv-OS-Wege (Browser erreichbar? Automationen laufen? Benachrichtigungen kommen an?).
- Gefundene Probleme erscheinen mit Erklärung und dem Knopf **„Reparieren“**, notfalls über einen Snapshot des Zuhauses.
- Das Wesen schaut besorgt, solange etwas Wichtiges kaputt ist.

### Fähigkeiten-Register

Hinter all dem steht ein Register, welcher Weg für welche Fähigkeit vorgesehen ist:

| Fähigkeit | Vorgesehener Weg |
|-----------|------------------|
| Zeitplanung | Automationen (`trigger.*`) |
| Web-Browsing | gemeinsamer Chromium im Zuhause |
| Aufgaben & Listen | `aufgaben.*`, `listen.*` |
| Nachrichten an den Nutzer | `notify` |
| Passwörter & Zugangsdaten | Tresor |
| Ablage | `~/Dokumente`, Notizbuch |
| Smart Home | Home-Assistant-Integration |

Der Agent nutzt diese Wege **von sich aus immer**. Die Runtime bietet Tools in der Reihenfolge **nativ > Integration > MCP > Skill-Skript > Ad-hoc-Code** an.

## Datenflüsse in Kürze

1. **Nachricht kommt rein** (App, Web, Telegram) → Gateway → Kanal-Normalisierung → Event `message.received` → Runtime
2. **Runtime** baut Kontext (Charakter + Nutzer + Lagebild (inkl. Kanalprofil und aktueller Anliegen) + passende Skills + Gesprächsverlauf dieses Kanals) → Modell-Aufruf
3. **Tool-Aufrufe** → Berechtigungsprüfung → nativ / MCP / Arbeitsplatz (über Supervisor)
4. **Ergebnisse** ändern Objekte im Store → Event-Log → **alle** Clients bekommen Patches
5. **Antwort** geht in den Kanal, aus dem die Frage kam: in Web/App mit Widgets und Inline-Elementen, in Telegram als Text, im Sprachmodus gesprochen
6. **Nachbereitung** durch das System: Journal-Eintrag, neue Anliegen (Zusagen, Erwähntes), Lern-Reflexion
