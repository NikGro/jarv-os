# 9 · Ideen und nächste Schritte

Die Sammelliste für alles, was gewünscht, aber noch nicht umgesetzt ist. Neue Ideen kommen hierher, damit zwischendurch Releases möglich sind. Was umgesetzt ist, verschwindet von der Liste und steht im betroffenen Kapitel. Grundsatzfragen ohne Entscheidung stehen in [Kapitel 8](08-offene-fragen.md).

## Nächster Release

### Regeln

- **Regeln als eigener Gedächtnisbereich** (entschieden): Neben „Nutzer“ und „Charakter“ gibt es je Person einen dritten Bereich „Regeln“, ein Markdown-Text mit Zeichenlimit wie die anderen beiden, gespeichert und angezeigt auf demselben Weg. Darin stehen kurze Regeln in Alltagssprache, etwa „Mails von der Bank nicht melden“, „Den Outlook-Skill nicht mehr ins Outlook-Werkzeug überführen wollen“ oder „An Projekt X erst weiterarbeiten, wenn ich es sage“. Jarv pflegt den Bereich, wenn die Person so etwas im Chat sagt; im Gedächtnis ist er für alle einsehbar und im erweiterten Modus bearbeitbar. Alle Wächter lesen ihn bei jedem Lauf und richten sich danach, sodass Jarv für so etwas gar nicht erst geweckt wird: der Ereignis-Wächter beim Filtern, der Synchronitäts-Wächter bei seinen Hinweisen und der Herzschlag bei der offenen Arbeit. Freigaben gefährlicher Befehle bleiben in den Einstellungen.

### Wächter

- **Ereignis-Wächter im festen 15-Minuten-Abstand** (entschieden): Die Wahl „Gebündelt“ (07:30 und 18:00 Uhr) und damit die Einstellung „Meldungen“ fallen weg. Der Ereignis-Wächter weckt Jarv strikt höchstens einmal je 15 Minuten: Die erste Meldung kommt sofort, jede weitere frühestens 15 Minuten nach der letzten; was in dieser Zeit wichtig wird, kommt gesammelt mit der nächsten Meldung.
- **Ereignis-Wächter sieht alles Neue** (entschieden): Er bekommt Neues aus allen Verbindungen, auch neue Erinnerungen (Microsoft To Do, Google Tasks, Apple Erinnerungen). Abgeholt wird für alle Verbindungen auf demselben Weg alle 5 Minuten; auf Push der Anbieter wird bewusst verzichtet, weil es öffentliche HTTPS-Adressen, Google Pub/Sub und Abo-Verlängerungen bräuchte und bei iCloud gar nicht geht. Dienste, die ein Skill anbindet, überwacht Jarv mit einem Skript-Auslöser; dessen Ablauf bekommt neben `jarvos-prompt` einen zweiten Befehl, der Zeilen an den Ereignis-Wächter übergibt, damit auch dort die Regeln gelten. Der Wächter wandelt nichts von selbst in eigene Aufgaben um: Er prüft das Neue gegen die Regeln und gibt nur Relevantes an Jarv weiter, der dann entscheidet und gegebenenfalls Hilfe anbietet.

### Verbindungen

- **Erinnerungen nicht einfach übernehmen, sondern Hilfe anbieten:** Bei Erinnerungen aus den Konten überlegt Jarv, bei welchen Punkten er überhaupt helfen könnte, und fragt die Person, ob er dabei unterstützen soll, statt sie von selbst als eigene Arbeit zu übernehmen. Die Anweisung gehört in die Beschreibung von `list_reminders` und in den Abschnitt zu den verbundenen Konten im Systemprompt; dabei auch Microsoft To Do in der Beschreibung von `list_reminders` nennen.
- **Offizielle Logos der Anbieter** (entschieden): Unter „Skills & Tools → Werkzeuge“ tragen die Verbindungen und die Knöpfe zum Verbinden die offiziellen Logos von Google, Microsoft und Apple (iCloud), wie es in den Konnektorenlisten anderer KI-Anbieter üblich ist; die Werkzeuge der Konten zeigen das Logo ihres Anbieters. Bisher steht dort nur ein allgemeines Symbol.

## Später

- Gesundheitsdaten: Apple Health und Google Health Connect, ebenfalls per Knopf verbunden, soweit die Anbieter das zulassen.
