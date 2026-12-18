# 9 · Ideen und nächste Schritte

Die Sammelliste für alles, was gewünscht, aber noch nicht umgesetzt ist. Neue Ideen kommen hierher, damit zwischendurch Releases möglich sind. Was umgesetzt ist, verschwindet von der Liste und steht im betroffenen Kapitel. Grundsatzfragen ohne Entscheidung stehen in [Kapitel 8](08-offene-fragen.md).

## Nächster Release

### Melde-Regeln

- **Melde-Regeln für den Ereignis-Wächter** (entschieden, statt einer allgemeinen Entscheidungsliste): eine Liste kurzer Regeln in Alltagssprache wie „Mails von der Bank nicht melden“ oder „Lieferungen immer melden“. Der Ereignis-Wächter liest sie bei jedem Durchgang mit und richtet sich danach, sodass Jarv für so etwas gar nicht erst geweckt wird. Jarv trägt eine Regel ein, wenn die Person so etwas sagt. Die Liste steht im Gedächtnis neben „Nutzer“ und „Charakter“: einsehbar für alle, bearbeitbar im erweiterten Modus. Freigaben gefährlicher Befehle bleiben in den Einstellungen.

### Wächter

- **Meldungen des Ereignis-Wächters nur im festen 15-Minuten-Takt:** Die Wahl „Gebündelt“ (07:30 und 18:00 Uhr) und damit die Einstellung „Meldungen“ fallen weg. Der Ereignis-Wächter weckt Jarv strikt höchstens einmal je 15 Minuten: Die erste Meldung kommt sofort, jede weitere frühestens 15 Minuten nach der letzten; was in dieser Zeit wichtig wird, kommt gesammelt mit der nächsten Meldung (entschieden: Abstand statt fester Uhrzeiten).

### Verbindungen

- **Ereignis-Wächter sieht alles Neue aus allen Verbindungen** (entschieden): Er bekommt Neues aus allen Verbindungen und allen Skills, die an einen Dienst angebunden sind, auch neue Erinnerungen (Microsoft To Do, Google Tasks, Apple Erinnerungen). Wo ein Dienst sich von selbst meldet (Push), nutzt Jarv-OS das; sonst fragt der Wächter regelmäßig selbst nach. Push braucht bei Microsoft eine von außen erreichbare HTTPS-Adresse und bei Gmail Google Cloud Pub/Sub; iCloud kennt kein Push, dort bleibt es beim Nachfragen. Wie ein Skill Neues meldet, ist beim Umsetzen festzulegen. Der Wächter wandelt nichts von selbst in eigene Aufgaben um: Er prüft das Neue gegen die Melde-Regeln und gibt nur Relevantes an Jarv weiter, der dann entscheidet und gegebenenfalls Hilfe anbietet.
- **Erinnerungen nicht einfach übernehmen, sondern Hilfe anbieten:** Bei Erinnerungen aus den Konten (Microsoft To Do, Google Tasks, Apple Erinnerungen) überlegt der Agent, bei welchen Punkten er überhaupt helfen könnte, und fragt die Person, ob er dabei unterstützen soll, statt sie von selbst als eigene Arbeit zu übernehmen. Die Anweisung gehört in die Beschreibung von `list_reminders` und in den Abschnitt zu den verbundenen Konten im Systemprompt; dabei auch Microsoft To Do in der Beschreibung von `list_reminders` nennen.
- **Logos der Dienste zeigen:** Unter „Skills & Tools → Werkzeuge“ tragen die Verbindungen und die Knöpfe zum Verbinden das Logo ihres Anbieters (Google, Microsoft, iCloud), und die Werkzeuge der Konten zeigen das Logo des Dienstes, den sie nutzen (Kalender, Mail, Erinnerungen bzw. Gmail, Outlook, To Do, Apple Erinnerungen). Bisher steht dort überall nur ein allgemeines Symbol.

## Später

- Gesundheitsdaten: Apple Health und Google Health Connect, ebenfalls per Knopf verbunden, soweit die Anbieter das zulassen.
