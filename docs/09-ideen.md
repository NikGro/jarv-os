# 9 · Ideen und nächste Schritte

Die Sammelliste für alles, was gewünscht, aber noch nicht umgesetzt ist. Neue Ideen kommen hierher, damit zwischendurch Releases möglich sind. Was umgesetzt ist, verschwindet von der Liste und steht im betroffenen Kapitel. Grundsatzfragen ohne Entscheidung stehen in [Kapitel 8](08-offene-fragen.md).

## Nächster Release

### Entscheidungen

- **Entscheidungsliste im Gedächtnis** (unter „Journal“ ein Punkt „Entscheidungen“): getroffene Entscheidungen wie Freigaben gefährlicher Befehle, „bei solchen Mails nicht melden“ oder „den Outlook-Konnektor will ich hier nicht“. Durchsuchbar, nach Kategorie geordnet, einzeln zu ändern und zu löschen. Wächter lesen nur die Einträge ihrer Kategorie bei jedem Lauf, statt dafür den Hauptagenten zu wecken; der Hauptagent schlägt einen Eintrag vor, wenn man so etwas sagt. *Wartet auf Rückmeldung zur Einschätzung, bevor es umgesetzt wird.*

### Wächter und Proaktivität

- **Ereignis-Wächter ausbauen:** Auch Webhooks und der Herzschlag laufen über ihn, sodass er alles Hereinkommende sieht. Wird der Hauptagent zu oft geweckt, kommt eine Sammelmeldung dazu (sofort melden oder gebündelt, etwa morgens und abends). Weitere Verbindungen: Microsoft To Do, weitere Kalender als den Hauptkalender bei Google.

### Aus früheren Runden

- **Standard-Werkzeuge:** Chromium für den Agenten, Websuche, OCR; ein Bereich `tools/` im Repo, über den andere per Pull-Request Werkzeuge beitragen. Sobald der Browser da ist, ein Reiter „Desktop“ im Arbeitsplatz (Dateien, Terminal, Desktop, Wächter).
- **Skill-Katalog:** Skills im offenen Agent-Skills-Format (`SKILL.md`) aus einem gepflegten Katalog übernehmen, zuerst `anthropics/skills`. Vorher prüfen, welche anbieterübergreifenden Kataloge im selben Format verbreitet und gepflegt sind. Skills werden bewusst übernommen, nie automatisch installiert.
- **Alten Agenten umziehen:** eine Seite über den Projekt-Server, die einen fertigen Text für den alten Agenten erzeugt, damit er Wissen, Persönlichkeit, Skills und auf Wunsch Chatverläufe herüberschickt; ein Hintergrund-Worker sortiert alles in die Bereiche von Jarv-OS. Im empfohlenen Modus mit Persönlichkeit und Skills, ohne Chatverläufe.
- **Tresor:** Link zum maskierten Feld für Telegram; Passwörter auch für Browser und Hintergrundprozesse.

## Später

- Gesundheitsdaten: Apple Health und Google Health Connect, ebenfalls per Knopf verbunden, soweit die Anbieter das zulassen.
