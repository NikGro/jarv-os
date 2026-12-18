# 9 · Ideen und nächste Schritte

Die Sammelliste für alles, was gewünscht, aber noch nicht umgesetzt ist. **Jetzt** steht, was als Nächstes konkret umgesetzt wird; **Zukunft** sammelt, was später kommt, etwa rund um eine Veröffentlichung. Was umgesetzt ist, verschwindet von der Liste und steht im betroffenen Kapitel. Grundsatzfragen ohne Entscheidung stehen in [Kapitel 8](08-offene-fragen.md).

## Jetzt

### Wesen

- **Ladekreis statt Platzhalter:** Bis das 3D-Wesen geladen ist, zeigt die Oberfläche einen animierten Ladekreis statt des flachen SVG-Wesens. Auch die Seite zum Bearbeiten des Wesens zeigt beim Aufbauen einen Ladekreis.
- **Brille und Accessoire:** Das Wesen trägt höchstens eine Brille und ein Accessoire zugleich (heute bis zu vier Accessoires, je eins pro Stelle). „Keine“ bleibt jeweils eine eigene Kachel (bei beiden schon so). Für Brille und Accessoire gibt es je eine Farbwahl, damit sie zum Wesen passen.
- **Fell wieder ohne Rauschen:** Die zurückgenommene Leistungsoptimierung ist vollständig zurückgedreht; die Dateien des Wesens sind wieder auf dem Stand davor. Eine frühere Änderung für flüssigeres Scrollen begrenzt auf Handys und Tablets aber weiterhin das große Wesen auf 24 statt aller Fellschichten. Das dürfte das Rauschen sein: wieder alle Schichten zeichnen und prüfen, ob das Scrollen trotzdem flüssig bleibt.

### Oberfläche

- **Auslöser:** Lange Texte, etwa der Befehl eines Skript-Auslösers, laufen über den Rand ihres Containers hinaus. Sie sollen wieder umbrechen oder im Container seitwärts scrollen, statt die Seite seitwärts scrollen zu lassen.
- **Web-App auf dem iPhone:** Prüfen, warum die zum Home-Bildschirm hinzugefügte Seite bei jedem Wechsel der Ansicht neu lädt und neu aufbaut, und das beheben.
- **Skills & Tools mit eigenem Katalog:** Der Katalog ist kein eigener Reiter mehr neben „Skills“ und „Werkzeuge“. Beide Reiter zeigen zuerst, was installiert ist, und haben jeweils einen eigenen Katalog, aus dem man Neues hinzufügt. Die Kacheln sind möglichst alle gleich groß.
- **Systemwerkzeuge nicht unter „Werkzeuge“:** Die eingebauten Werkzeuge von Jarv-OS (Plan, Gedächtnis, Arbeitsplatz …) erscheinen dort nicht; die Liste zeigt nur, was hinzugekommen oder verbunden ist.

### Agent

- **Schneller antworten durch Aufteilen:** Jarv teilt längere Antworten auf. Auf ein „Hallo“, auf das er mit Gruß und Überblick antworten will, schickt er zuerst den Gruß und „ich schaue kurz, was ansteht“ und dann den Überblick, damit niemand lange auf die erste Zeile wartet.
- **Alle UI-Bausteine kennen:** Auf die Frage, welche UI-Elemente er zeigen kann, nannte Jarv weniger, als es gibt. Prüfen, ob der Systemprompt alle Bausteine klar genug beschreibt (einschließlich der Gruppen wie Karte, Reiter und Raster), und das nachschärfen, sodass er sie auf Nachfrage alle vorführen kann.

## Zukunft

### Zentraler Server und Website

- **Zentraler Server:** Ein Server des Projekts (geplant ist ein kleiner V-Server bei Hetzner) verbindet die Jarv-OS-Geräte der Nutzer mit ihren Handys und nimmt beim Umzug die Daten früherer KI-Assistenten entgegen, die er an das Jarv-OS der Person weiterreicht. Eine erste Umsetzung des Projekt-Servers liegt auf Halde in [`parked/relay/`](../parked/relay/).
- **Website** auf diesem Server: eine große Landingpage, Impressum und Datenschutzerklärung (vor jeder Veröffentlichung nötig, siehe [Kapitel 8](08-offene-fragen.md)).
- **Installieren aus dem Browser:** ohne etwas herunterzuladen entweder einen Installations-Stick flashen, der Jarv-OS auf dem Gerät installiert, in das man ihn steckt, oder Jarv-OS direkt auf eine SD-Karte für einen Raspberry Pi schreiben. Vorher prüfen, was Browser dafür erlauben: Direkt auf USB-Sticks und SD-Karten schreiben können sie heute nicht ohne Weiteres.
- **Fertige VM-Abbilder** zum Herunterladen, mit passenden Einstellungen für den Virtual Machine Manager von Synology und andere Hypervisoren.
- **Empfohlene Geräte** für Jarv-OS, gern mit Affiliate-Links, die das Projekt mitfinanzieren.
- **Spenden:** ein kleiner Bereich mit den laufenden Kosten und einem Spendenziel.

### Betriebssystem und Updates

- **Vom Docker-Container zum Betriebssystem:** Jarv-OS läuft heute als Container (etwa auf dem NAS). Das Ziel bleibt das eigene Betriebssystem für ein Gerät, wie in [Kapitel 7](07-technik-und-roadmap.md) beschrieben.
- **Updates in der Oberfläche:** wie bei Home Assistant. Jarv-OS merkt, wenn es ein neues Release gibt, und zeigt es in den Einstellungen in einem eigenen Bereich „Updates“ an, mit den Neuerungen und einem Knopf zum Aktualisieren.

### GitHub

- Mehr Screenshots und Bilder in README und Doku, dazu ein Logo.

### Apps

- **Native Apps für iOS und Android** mit React Native/Expo, sobald die Web-Oberfläche eine solide Basis ist: auf iOS mit Liquid-Glass-Elementen, auf Android mit den nativen Material-Elementen. Die erste iOS-App (Koppeln per QR-Code, Chat, Aufgaben, Mitteilungen über den Hintergrundabruf, Installation über SideStore) liegt in der Git-Geschichte und kann als Ausgangspunkt dienen.

### Verbindungen

- Gesundheitsdaten: Apple Health und Google Health Connect, ebenfalls per Knopf verbunden, soweit die Anbieter das zulassen.
