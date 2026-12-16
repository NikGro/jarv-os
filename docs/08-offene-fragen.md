# 8 · Offene Fragen

Noch offene Entscheidungen, jeweils mit einer ersten Einschätzung. Bereits getroffene Entscheidungen stehen in [00 · Entscheidungen](00-entscheidungen.md).

### 1. Abo-Anbindung rechtlich absichern
Die Anbindung über das Claude-Abo ist entschieden. Offen ist, ob und wie Anthropic das für ein Drittprodukt wie Jarv-OS erlaubt (siehe Hinweis in [Kapitel 3](03-agent-und-wissen.md#modelle-nur-claude-fest-vorgegeben)).
*Einschätzung:* Vor dem ersten öffentlichen Release klären und ggf. eine Genehmigung anfragen. Die API-Key-Anbindung technisch von Anfang an mitbauen.

### 2. Lokale Hilfsmodelle
Sprache (Whisper, Piper) und Embeddings laufen lokal. Offen ist, wie gut das auf dem Raspberry Pi 5 klappt (Latenz der Spracherkennung).
*Einschätzung:* Auf dem Pi ein kleineres Whisper-Modell, in den Apps optional die Spracherkennung des Telefons. Früh messen.

### 3. Mehrere Menschen, ein Agent
Haushalte wollen einen gemeinsamen Agenten, aber getrennte Privatsphäre.
*Einschätzung:* Später. Modell: ein Agent, mehrere **Personen**, jede mit eigenem *Nutzer*-Bereich und privaten Objekten, dazu gemeinsame Bereiche (Einkaufsliste, Haus). Die Kanal-Identität bestimmt, wer spricht. Von Anfang an im Objektmodell ein `owner`/`visibility`-Feld vorsehen.

### 4. Wie viel Autonomie standardmäßig?
Zu viele Freigaben nerven, zu wenige sind gefährlich.
*Einschätzung:* Konservativ starten. Nach wiederholten Freigaben schlägt der Agent selbst eine „Immer erlauben“-Regel vor.

### 5. Skills teilen
Sollen gelernte Skills mit der Community geteilt werden können?
*Einschätzung:* Erst nur manueller Export/Import, später ein kuratierter Katalog mit Review.

### 6. Kiosk-Modus
Soll Jarv-OS auf einem Wand-Tablet/Display laufen (Wesen + Heute-Ansicht + Sprache)?
*Einschätzung:* Kiosk-Modus der Web-GUI ist günstig und passt gut zum Home-Assistant-Publikum, besonders zusammen mit Sprache.

### 7. Finanzierung & Betrieb
Push-Dienst und Relay (siehe [Kapitel 5](05-oberflaeche-und-sync.md#verbindung-zwischen-jarv-os-und-dem-handy)) kosten Geld; App-Store-Konten brauchen eine juristische Person.
*Einschätzung:* Modell wie Nabu Casa: OS und Apps Open Source, optionales Abo für Fernzugriff, Push-Relay und Cloud-Backups.

### 8. Lizenz
*Einschätzung:* Apache-2.0 für SDK, Schema und Widgets; für Core/Supervisor Apache-2.0 oder AGPL-3.0 abwägen.

### 9. Verhältnis zu bestehenden Projekten
*Einschätzung:* Kompatibel bleiben (Agent-Skills-Format, MCP), damit Skills und Werkzeuge zwischen den Ökosystemen wandern können. Lizenzen von OpenClaw/Hermes prüfen, bevor Teile (z. B. Kanal-Adapter) übernommen werden.

### 10. Technik für die Verbindung zum Handy
iroh oder WireGuard/Headscale als Basis für Kopplung, Hole Punching und Relay?
*Einschätzung:* iroh zuerst prüfen (Verbindung per Schlüssel, Relay-Fallback, Relays selbst betreibbar). Früh einen Prototyp bauen, denn das ist ein Kernstück der Bastelfreiheit.

### 11. Das 3D-Wesen in den Apps
Rendern die Apps das Wesen mit einem eigenen nativen Renderer (SceneKit/RealityKit, Filament) oder mit derselben three.js-Szene in einer Web-View? Und wer gestaltet Grundformen, Texturen und Animationen?
*Einschätzung:* Mit einer Web-View anfangen (ein Code für alle Oberflächen) und die Leistung auf älteren Handys messen. Für Widgets, Live Activities und Telegram vorgerenderte Clips nutzen. Für die Grundformen früh mit 3D-Künstlern zusammenarbeiten, denn das Wesen ist das Gesicht von Jarv-OS.
