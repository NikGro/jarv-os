# 9 · Ideen und nächste Schritte

Die Sammelliste für alles, was gewünscht, aber noch nicht umgesetzt ist. **Jetzt** steht, was als Nächstes konkret umgesetzt wird; **Zukunft** sammelt, was später kommt, etwa rund um eine Veröffentlichung. Was umgesetzt ist, verschwindet von der Liste und steht im betroffenen Kapitel. Grundsatzfragen ohne Entscheidung stehen in [Kapitel 8](08-offene-fragen.md).

## Jetzt

### Regeln

- **Regeln als eigener Gedächtnisbereich** (entschieden): Neben „Nutzer“ und „Charakter“ gibt es je Person einen dritten Bereich „Regeln“, ein Markdown-Text mit Zeichenlimit wie die anderen beiden, gespeichert und angezeigt auf demselben Weg. Darin stehen kurze Regeln in Alltagssprache, etwa „Mails von der Bank nicht melden“, „Den Outlook-Skill nicht mehr ins Outlook-Werkzeug überführen wollen“ oder „An Projekt X erst weiterarbeiten, wenn ich es sage“. Jarv pflegt den Bereich, wenn die Person so etwas im Chat sagt; im Gedächtnis ist er für alle einsehbar und im erweiterten Modus bearbeitbar. Alle Wächter lesen ihn bei jedem Lauf und richten sich danach, sodass Jarv für so etwas gar nicht erst geweckt wird: der Ereignis-Wächter beim Filtern, der Synchronitäts-Wächter bei seinen Hinweisen und der Herzschlag bei der offenen Arbeit. Freigaben gefährlicher Befehle bleiben in den Einstellungen.

### Wächter

- **Ereignis-Wächter im festen 15-Minuten-Abstand** (entschieden): Die Wahl „Gebündelt“ (07:30 und 18:00 Uhr) und damit die Einstellung „Meldungen“ fallen weg. Der Ereignis-Wächter weckt Jarv strikt höchstens einmal je 15 Minuten: Die erste Meldung kommt sofort, jede weitere frühestens 15 Minuten nach der letzten; was in dieser Zeit wichtig wird, kommt gesammelt mit der nächsten Meldung.
- **Ereignis-Wächter sieht alles Neue** (entschieden): Er bekommt Neues aus allen Verbindungen, auch neue Erinnerungen (Microsoft To Do, Google Tasks, Apple Erinnerungen). Abgeholt wird für alle Verbindungen auf demselben Weg alle 5 Minuten; auf Push der Anbieter wird bewusst verzichtet, weil es öffentliche HTTPS-Adressen, Google Pub/Sub und Abo-Verlängerungen bräuchte und bei iCloud gar nicht geht. Dienste, die ein Skill anbindet, überwacht Jarv mit einem Skript-Auslöser; dessen Ablauf bekommt neben `jarvos-prompt` einen zweiten Befehl, der Zeilen an den Ereignis-Wächter übergibt, damit auch dort die Regeln gelten. Der Wächter wandelt nichts von selbst in eigene Aufgaben um: Er prüft das Neue gegen die Regeln und gibt nur Relevantes an Jarv weiter, der dann entscheidet und gegebenenfalls Hilfe anbietet.

### Verbindungen

- **Erinnerungen nicht einfach übernehmen, sondern Hilfe anbieten:** Bei Erinnerungen aus den Konten überlegt Jarv, bei welchen Punkten er überhaupt helfen könnte, und fragt die Person, ob er dabei unterstützen soll, statt sie von selbst als eigene Arbeit zu übernehmen. Die Anweisung gehört in die Beschreibung von `list_reminders` und in den Abschnitt zu den verbundenen Konten im Systemprompt; dabei auch Microsoft To Do in der Beschreibung von `list_reminders` nennen.
- **Offizielle Logos der Anbieter** (entschieden): Unter „Skills & Tools → Werkzeuge“ tragen die Verbindungen und die Knöpfe zum Verbinden die offiziellen Logos von Google, Microsoft und Apple (iCloud), wie es in den Konnektorenlisten anderer KI-Anbieter üblich ist; die Werkzeuge der Konten zeigen das Logo ihres Anbieters. Bisher steht dort nur ein allgemeines Symbol.

## Zukunft

### Zentraler Server und Website

- **Zentraler Server:** Ein Server des Projekts (geplant ist ein kleiner V-Server bei Hetzner) verbindet die Jarv-OS-Geräte der Nutzer mit ihren Handys und nimmt beim Umzug die Daten früherer KI-Assistenten entgegen, die er an das Jarv-OS der Person weiterreicht. Eine erste Umsetzung des Projekt-Servers liegt auf Halde in [`parked/relay/`](../parked/relay/).
- **Website** auf diesem Server: eine große Landingpage, Impressum und Datenschutzerklärung (vor jeder Veröffentlichung nötig, siehe [Kapitel 8](08-offene-fragen.md)).
- **Installieren aus dem Browser:** ohne etwas herunterzuladen entweder einen Installations-Stick flashen, der Jarv-OS auf dem Gerät installiert, in das man ihn steckt, oder Jarv-OS direkt auf eine SD-Karte für einen Raspberry Pi schreiben. Vorher prüfen, was Browser dafür erlauben: Direkt auf USB-Sticks und SD-Karten schreiben können sie heute nicht ohne Weiteres.
- **Fertige VM-Abbilder** zum Herunterladen, mit passenden Einstellungen für den Virtual Machine Manager von Synology und andere Hypervisoren.
- **Empfohlene Geräte** für Jarv-OS, gern mit Affiliate-Links, die das Projekt mitfinanzieren.
- **Spenden:** ein kleiner Bereich mit den laufenden Kosten und einem Spendenziel.

### GitHub

- Mehr Screenshots und Bilder in README und Doku, dazu ein Logo.

### Apps

- **Native Apps für iOS und Android** mit React Native/Expo, sobald die Web-Oberfläche eine solide Basis ist: auf iOS mit Liquid-Glass-Elementen, auf Android mit den nativen Material-Elementen. Die erste iOS-App (Koppeln per QR-Code, Chat, Aufgaben, Mitteilungen über den Hintergrundabruf, Installation über SideStore) liegt in der Git-Geschichte und kann als Ausgangspunkt dienen.

### Verbindungen

- Gesundheitsdaten: Apple Health und Google Health Connect, ebenfalls per Knopf verbunden, soweit die Anbieter das zulassen.
