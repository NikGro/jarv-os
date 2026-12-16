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

### 5. Momente erkennen ohne Überwachungsgefühl
Momente wie „kommt nach Hause“ oder „Sofa, TV an“ brauchen Signale (Standort, Home Assistant, Handy-Nutzung). Das kann sich schnell nach Überwachung anfühlen.
*Einschätzung:* Jede Signalquelle einzeln und verständlich freigeben („Darf Nova merken, wenn du nach Hause kommst?“), alles lokal auswerten. Ohne Signale funktioniert es trotzdem, dann sind die Momente gröber (App geöffnet, Tageszeit).

### 6. Skills teilen
Sollen gelernte Skills mit der Community geteilt werden können?
*Einschätzung:* Erst nur manueller Export/Import, später ein kuratierter Katalog mit Review.

### 7. Kiosk-Modus
Soll Jarv-OS auf einem Wand-Tablet/Display laufen (Wesen + Heute-Ansicht + Sprache)?
*Einschätzung:* Kiosk-Modus der Web-GUI ist günstig und passt gut zum Home-Assistant-Publikum, besonders zusammen mit Sprache.

### 8. Finanzierung & Betrieb
Push-Gateway und Relay kosten Geld; App-Store-Konten brauchen eine juristische Person.
*Einschätzung:* Modell wie Nabu Casa: OS und Apps Open Source, optionales Abo für Fernzugriff, Push-Relay und Cloud-Backups.

### 9. Lizenz
*Einschätzung:* Apache-2.0 für SDK, Schema und Widgets; für Core/Supervisor Apache-2.0 oder AGPL-3.0 abwägen.

### 10. Verhältnis zu bestehenden Projekten
*Einschätzung:* Kompatibel bleiben (Agent-Skills-Format, MCP), damit Skills und Werkzeuge zwischen den Ökosystemen wandern können. Lizenzen von OpenClaw/Hermes prüfen, bevor Teile (z. B. Kanal-Adapter) übernommen werden.
