# 9 · Ideen und nächste Schritte

Die Sammelliste für alles, was gewünscht, aber noch nicht umgesetzt ist. Neue Ideen kommen hierher, damit zwischendurch Releases möglich sind. Was umgesetzt ist, verschwindet von der Liste und steht im betroffenen Kapitel. Grundsatzfragen ohne Entscheidung stehen in [Kapitel 8](08-offene-fragen.md).

## Nächster Release

### Entscheidungen

- **Entscheidungsliste im Gedächtnis** (unter „Journal“ ein Punkt „Entscheidungen“): getroffene Entscheidungen wie Freigaben gefährlicher Befehle, „bei solchen Mails nicht melden“ oder „den Outlook-Konnektor will ich hier nicht“. Durchsuchbar, nach Kategorie geordnet, einzeln zu ändern und zu löschen. Wächter lesen nur die Einträge ihrer Kategorie bei jedem Lauf, statt dafür den Hauptagenten zu wecken; der Hauptagent schlägt einen Eintrag vor, wenn man so etwas sagt. *Wartet auf Rückmeldung zur Einschätzung, bevor es umgesetzt wird.*

### Wächter

- **Meldungen des Ereignis-Wächters nur im festen 15-Minuten-Takt:** Die Wahl „Gebündelt“ (07:30 und 18:00 Uhr) und damit die Einstellung „Meldungen“ fallen weg. Der Ereignis-Wächter weckt Jarv strikt höchstens einmal je 15 Minuten; was in dieser Zeit wichtig wird, kommt gesammelt mit der nächsten Meldung.

### Verbindungen

- **Erinnerungen nicht einfach übernehmen, sondern Hilfe anbieten:** Bei Erinnerungen aus den Konten (Microsoft To Do, Google Tasks, Apple Erinnerungen) überlegt der Agent, bei welchen Punkten er überhaupt helfen könnte, und fragt die Person, ob er dabei unterstützen soll, statt sie von selbst als eigene Arbeit zu übernehmen. Die Anweisung gehört in die Beschreibung von `list_reminders` und in den Abschnitt zu den verbundenen Konten im Systemprompt; dabei auch Microsoft To Do in der Beschreibung von `list_reminders` nennen.
- **Logos der Dienste zeigen:** Unter „Skills & Tools → Werkzeuge“ tragen die Verbindungen und die Knöpfe zum Verbinden das Logo ihres Anbieters (Google, Microsoft, iCloud), und die Werkzeuge der Konten zeigen das Logo des Dienstes, den sie nutzen (Kalender, Mail, Erinnerungen bzw. Gmail, Outlook, To Do, Apple Erinnerungen). Bisher steht dort überall nur ein allgemeines Symbol.

## Später

- Gesundheitsdaten: Apple Health und Google Health Connect, ebenfalls per Knopf verbunden, soweit die Anbieter das zulassen.
