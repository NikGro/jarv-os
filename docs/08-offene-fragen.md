# 8 · Offene Fragen

Bewusst offen gelassene Entscheidungen, jeweils mit einer ersten Einschätzung.

### 1. Name
„JarvOS“ ist eingängig, spielt aber auf eine Marvel-Figur an. Für ein Open-Source-Projekt mit eigener App in den App Stores sollte der Name markenrechtlich geprüft oder ersetzt werden.
*Einschätzung:* Als Arbeitstitel behalten, vor der ersten öffentlichen Veröffentlichung entscheiden.

### 2. Abo-Login vs. API-Key
Viele Nutzer haben ein Claude- oder ChatGPT-Abo und würden es gern nutzen. Drittanbieter-Nutzung von Consumer-Abos ist aber je nach Anbieter eingeschränkt oder untersagt und kann sich ändern.
*Einschätzung:* Start nur mit offiziellen API-Keys. Die Bedingungen der Anbieter regelmäßig prüfen und offiziell unterstützte Wege nutzen, sobald es sie gibt.

### 3. Anbieterwahl: wirklich frei zwischen Claude und GPT?
Die Vorgabe „keine Modellwahl“ spricht eigentlich für *einen* Anbieter, denn zwei Anbieter verdoppeln Prompt-Tuning und Evals.
*Einschätzung:* Architektur für beide auslegen, aber **einen** Anbieter als „empfohlen“ zuerst polieren. Der zweite folgt, sobald die Eval-Suite steht.

### 4. Lokale Modelle für Hilfsaufgaben?
Embeddings, Triage oder Spracherkennung (Whisper) könnten lokal laufen. Das spart Kosten und schont die Privatsphäre, kostet aber Hardware-Anforderungen.
*Einschätzung:* Embeddings lokal (klein, CPU-tauglich) ja. Triage über das Schnellmodell des Anbieters. Spracherkennung lokal optional.

### 5. Mehrere Menschen, ein Agent
Haushalte wollen einen gemeinsamen Agenten, aber getrennte Privatsphäre.
*Einschätzung:* Später. Modell: ein Agent, mehrere **Personen** mit eigenem Nutzerprofil, eigenen privaten Objekten und gemeinsamen Bereichen (Einkaufsliste, Haus). Die Kanal-Identität bestimmt, wer spricht. Von Anfang an im Objektmodell ein `owner`/`visibility`-Feld vorsehen.

### 6. Wie viel Autonomie standardmäßig?
Zu viele Freigaben nerven, zu wenige sind gefährlich.
*Einschätzung:* Konservativ starten. „Immer erlauben“-Regeln sammeln sich schnell, und der Agent schlägt nach wiederholten Freigaben selbst eine Regel vor.

### 7. Skills teilen
Sollen gelernte Skills (anonymisiert) mit der Community geteilt werden können?
*Einschätzung:* Spannend (Netzwerkeffekt), aber heikel (Privates in Skills, Sicherheit). Erst nur manueller Export/Import, später ein kuratierter Katalog mit Review.

### 8. Desktop für den Nutzer?
Soll JarvOS auch einen lokalen Bildschirm-Output haben (Kiosk-Modus mit dem Wesen auf einem Tablet/Display)?
*Einschätzung:* Kiosk-Modus der Web-GUI (z. B. auf einem Wand-Tablet) ist günstig und passt zum HA-Publikum. Ein echter Desktop eher nicht.

### 9. Finanzierung & Betrieb
Push-Gateway und Relay kosten Geld. App-Store-Konten brauchen eine juristische Person.
*Einschätzung:* Modell wie Nabu Casa: OS und Apps Open Source, optionales Abo für Fernzugriff, Push-Relay und Cloud-Backups.

### 10. Lizenz
*Einschätzung:* Apache-2.0 für SDK, Schema und Widgets (maximale Verbreitung); für Core/Supervisor Apache-2.0 oder AGPL-3.0 abwägen.

### 11. Verhältnis zu bestehenden Projekten
Teile von OpenClaw/Hermes (Kanal-Adapter, Skill-Ideen) könnten wiederverwendbar sein.
*Einschätzung:* Lizenzen prüfen. Wo möglich, kompatibel bleiben (Agent-Skills-Format, MCP), damit Skills und Tools zwischen den Ökosystemen wandern können. Den Agenten-Kern aber selbst bauen, weil Objektmodell und Widgets zentral sind.
