# 0 · Entscheidungen

Getroffene Grundsatzentscheidungen. Neue Einträge oben anfügen.

| Datum | Thema | Entscheidung | Details |
|-------|-------|--------------|---------|
| 2026-12-16 | **Mehrsprachigkeit** | Alle festen Texte (Web-GUI, Apps, Push, Telegram-Knöpfe, Gerätebildschirm, Supervisor) laufen über **Übersetzungsschlüssel**. Start mit **Deutsch und Englisch**, weitere Sprachen nur durch neue Übersetzungsdateien. | [Kap. 5](05-oberflaeche-und-sync.md#mehrsprachigkeit) |
| 2026-12-16 | **Gestaltung** | Dunkle Grundfläche, warmes Orange-Glühen, große runde Karten mit Glas-Effekt, Chips, untere Pill-Navigation mit Mikrofon-Knopf. Das 3D-Wesen lebt in der Oberfläche. | [Kap. 5](05-oberflaeche-und-sync.md#gestaltung-der-oberfläche) |
| 2026-12-16 | **Lizenz** | **Apache-2.0** für alles (OS, Core, Supervisor, Apps, SDK, Server). | [Kap. 7](07-technik-und-roadmap.md#lizenz) |
| 2026-12-16 | **Katalog** | Skills, Werkzeuge und Erweiterungen werden direkt über einen **Katalog** auf dem Projekt-Server geteilt. | [Kap. 3](03-agent-und-wissen.md#skills-teilen-der-katalog) |
| 2026-12-16 | **Autonomie** | **Proaktiv starten:** Der Agent handelt standardmäßig selbstständig und fragt nur bei Unumkehrbarem mit Außenwirkung. | [Kap. 6](06-sicherheit-und-vertrauen.md#berechtigungsmodell) |
| 2026-12-16 | **Mehrere Personen** | Vorerst per Prompting und **eine Nutzer-Datei pro Person**; die Kanal-Identität bestimmt, wer spricht. | [Kap. 3](03-agent-und-wissen.md#mehrere-personen) |
| 2026-12-16 | **Bildschirm am Gerät** | Kein Kiosk-Modus. Ein angeschlossener Bildschirm zeigt nur QR-Code und Adresse der Web-GUI. | [Kap. 5](05-oberflaeche-und-sync.md#bildschirm-am-gerät) |
| 2026-12-16 | **Name** | Das System heißt **Jarv-OS**. Den Agenten benennt jeder Nutzer selbst. | [README](../README.md) |
| 2026-12-16 | **Modell-Anbieter** | Zum Start **nur Claude**. | [Kap. 3](03-agent-und-wissen.md#modelle-nur-claude-fest-vorgegeben) |
| 2026-12-16 | **Anbindung** | Zum Start **nur über das Claude-Abo** des Nutzers, API-Keys später. Wie bei Hermes: **Claude Code läuft im Hintergrund** und wird angezapft; der Nutzer meldet sich selbst mit seinem Konto an. | [Kap. 3](03-agent-und-wissen.md#modelle-nur-claude-fest-vorgegeben) |
| 2026-12-16 | **Modelle** | Je nach Aufgabe **Opus 5.5** (Hauptagent), **Sonnet 5.5** (Subagenten), **Haiku 5.5** (Triage, Reflexion, Hilfsaufgaben). Keine Modellwahl für Nutzer. | [Kap. 3](03-agent-und-wissen.md#modelle-nur-claude-fest-vorgegeben) |
| 2026-12-16 | **Sprache** | Spracheingabe und Vorlesen sind **fester Teil des OS**. **Eine Sprach-Pipeline für alle Kanäle**, sie läuft auf dem Gerät. Bietet Anthropic eigene Sprach-Schnittstellen an, wechseln wir dorthin. | [Kap. 5](05-oberflaeche-und-sync.md#sprache-zuhören-und-vorlesen) |
| 2026-12-16 | **Arbeitsplätze** | **System-Container mit Incus**; Werkbänke optional als VM. | [Kap. 2](02-architektur.md#womit-werden-arbeitsplätze-umgesetzt) |
| 2026-12-16 | **Tresor** | Passwörter über maskiertes Feld (Web/Apps) bzw. Link (Messenger). Besteht der Nutzer auf dem Chat, übernimmt der Agent es und bittet, die Nachricht zu löschen. Das Claude-Token bleibt für den Agenten unerreichbar. | [Kap. 6](06-sicherheit-und-vertrauen.md#tresor) |
| 2026-12-16 | **Wächter** | Zwei unabhängige Hintergrundprüfer ohne Charakter: **Lern-Wächter** nach jeder Aufgabe, **Wege-Wächter** weist auf Abweichungen vom vorgesehenen Weg hin; der Hauptagent entscheidet. | [Kap. 3](03-agent-und-wissen.md#wächter-unabhängige-prüfer-im-hintergrund) |
| 2026-12-16 | **Zeichenlimits** | Charakter max. 2.000, Nutzer max. 3.000 Zeichen; bei Überlauf muss der Agent verdichten oder ins Notizbuch auslagern. | [Kap. 3](03-agent-und-wissen.md#wissen-drei-feste-säulen-darunter-freiheit) |
| 2026-12-16 | **Jarv-OS-Werkzeuge zuerst** | Der Agent nutzt von sich aus die Jarv-OS-Werkzeuge; will der Nutzer es anders, macht er es anders. Keine Sperren, keine Umleitungen. | [Kap. 2](02-architektur.md#jarv-os-werkzeuge-zuerst) |
| 2026-12-16 | **Kanäle** | Der Agent antwortet dort, wo er gefragt wird. Gespräche sind pro Kanal getrennt, Gedächtnis und Stand der Dinge sind gemeinsam. Web/Apps üppig mit Mini-UI, Telegram & Co. kanalgerecht. | [Kap. 5](05-oberflaeche-und-sync.md#kanäle-getrennte-gespräche-gemeinsames-gedächtnis) |
| 2026-12-16 | **Wissen** | Drei feste Säulen: **Charakter, Nutzer, Journal** (Nutzerprofil und Wissen sind eins). Alles darunter organisiert der Agent frei im **Notizbuch**. | [Kap. 3](03-agent-und-wissen.md#wissen-drei-feste-säulen-darunter-freiheit) |
| 2026-12-16 | **Fähigkeiten** | Ein gemeinsamer Bereich mit strikter Trennung: **Skills** (wie ich etwas selbst mache) vs. **Werkzeuge** (wen ich frage, z. B. MCP). | [Kap. 3](03-agent-und-wissen.md#fähigkeiten-skills-und-werkzeuge) |
| 2026-12-16 | **Proaktivität** | **Herzschlag** fest und erzwungen, **Zeitpläne**, **Ereignis-Auslöser** (Webhooks, Konnektoren, Filter, Skripte). Alle antworten im **Hauptgespräch** (zuletzt aktives Gespräch) mit aktuellem Kontext; große Arbeit läuft als Subagent im Hintergrund. | [Kap. 4](04-proaktivitaet.md) |
| 2026-12-16 | **Offene Arbeit** | Übernommene Aufgaben werden zu offener Arbeit, die nur ein unabhängiger Prüfer schließen kann. Leere Ankündigungen („ich mach mich dran“) fängt ein Hook am Antwortende ab. Schleifen entfallen. | [Kap. 4](04-proaktivitaet.md#offene-arbeit-dranbleiben-bis-es-erledigt-ist) |
| 2026-12-16 | **Sichtbarkeit** | Eigenes **Hintergrund-Fenster**: Liste aller Hintergrundarbeit, Details live ansehen, pausieren, abbrechen. Gedanken auf Wunsch (einklappbar). | [Kap. 5](05-oberflaeche-und-sync.md#das-hintergrund-fenster) |
| 2026-12-16 | **Wesen** | Echtes **3D-gerendertes Wesen** mit wählbarer Grundform, Textur (Fell, Plüsch, Schuppen …), Farben und Accessoires. | [Kap. 5](05-oberflaeche-und-sync.md#das-wesen-avatar) |
| 2026-12-16 | **Verbindung** | **Kein Tunnel.** Das Gerät hält eine ausgehende Verbindung zum Projekt-Server; der reicht Ende-zu-Ende-verschlüsselte Nachrichten und Pushes weiter. Kopplung per QR-Code. Zuhause direkt im WLAN. | [Kap. 5](05-oberflaeche-und-sync.md#verbindung-zwischen-jarv-os-und-dem-handy) |
| 2026-12-16 | **Ein Agent** | Genau ein Hauptagent; Subagenten sind Delegationen ohne eigene Identität. | [Kap. 3](03-agent-und-wissen.md) |
