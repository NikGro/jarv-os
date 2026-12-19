# 9 · Ideen und nächste Schritte

Die Sammelliste für alles, was gewünscht, aber noch nicht umgesetzt ist. **Jetzt** steht, was als Nächstes konkret umgesetzt wird; **Zukunft** sammelt, was später kommt, etwa rund um eine Veröffentlichung. Was umgesetzt ist, verschwindet von der Liste und steht im betroffenen Kapitel. Grundsatzfragen ohne Entscheidung stehen in [Kapitel 8](08-offene-fragen.md).

## Jetzt

### Wesen

- **Ladekreis statt Platzhalter:** Bis das 3D-Wesen geladen ist, zeigt die Oberfläche einen animierten Ladekreis statt des flachen SVG-Wesens. Auch die Seite zum Bearbeiten des Wesens zeigt beim Aufbauen einen Ladekreis; der dortige Ladekreis sitzt auf dem Handy heute nicht mittig.
- **Brille und Accessoire:** Das Wesen trägt höchstens eine Brille und ein Accessoire zugleich (heute bis zu vier Accessoires, je eins pro Stelle). „Keine“ bleibt jeweils eine eigene Kachel (bei beiden schon so). Für Brille und Accessoire gibt es je eine Farbwahl, damit sie zum Wesen passen.
- **Fell wieder ohne Rauschen:** Die zurückgenommene Leistungsoptimierung ist vollständig zurückgedreht; die Dateien des Wesens sind wieder auf dem Stand davor. Eine frühere Änderung für flüssigeres Scrollen begrenzt auf Handys und Tablets aber weiterhin das große Wesen auf 24 statt aller Fellschichten. Das dürfte das Rauschen sein: wieder alle Schichten zeichnen und prüfen, ob das Scrollen trotzdem flüssig bleibt.

- **Animationen:**
  - Das Zwinkern bekommt ein, zwei Bilder mehr, damit es flüssig wirkt.
  - **Schlafen:** Augen zu, „Zzz“ steigt auf; bleibt, solange Jarv nichts tut.
  - **Arbeiten:** bleibt, bis die Arbeit fertig ist. Idee: Vor den Augen erscheint ein leuchtender, halbtransparenter Bildschirm in der Luft, über den Codezeilen laufen; oder die Augen werden zu vorbeiscrollenden Codezeichen.
  - **Laden:** Ladekreise als Augen, solange etwas lädt.
  - Gefühle wie fröhlich, traurig oder „Idee“ sind kurz und enden von selbst; Nachdenken darf länger dauern. Heute bleibt das Wesen etwa auf „traurig“ stehen, wenn das Kontingent des Abos aufgebraucht ist.
- **Hochwertigere Extras:** Manche Extras haben keine Textur, die Krone wirkt billig. Die 3D-Modelle der Extras mit mehr Sorgfalt gestalten (Form, Material, Textur).
- **Stimmen:** Die Stimmen zum Vorlesen klingen gruselig. Bessere, freundlichere Stimmen suchen und passend zum Wesen einstellen.

### Oberfläche

- **Auslöser:** Lange Texte, etwa der Befehl eines Skript-Auslösers, laufen über den Rand ihres Containers hinaus. Sie sollen wieder umbrechen oder im Container seitwärts scrollen, statt die Seite seitwärts scrollen zu lassen.
- **Web-App auf dem iPhone:** Prüfen, warum die zum Home-Bildschirm hinzugefügte Seite bei jedem Wechsel der Ansicht neu lädt und neu aufbaut, und das beheben.
- **Skills & Tools mit eigenem Katalog:** Der Bereich hat nur noch die Reiter „Skills“ und „Werkzeuge“; der Katalog ist kein eigener Reiter mehr. Beide Reiter zeigen zuerst, was installiert ist, und haben jeweils einen eigenen Katalog, aus dem man Neues hinzufügt. Die Kacheln sind möglichst alle gleich groß. „Werkzeuge“ bekommt eine Suchleiste wie „Skills“, und die Zeile „Zuletzt abgeholt“ mit Datum und Uhrzeit fällt bei den Verbindungen weg.
- **Systemwerkzeuge nicht unter „Werkzeuge“:** Die eingebauten Werkzeuge von Jarv-OS (Plan, Gedächtnis, Arbeitsplatz …) erscheinen dort nicht; die Liste zeigt nur, was hinzugekommen oder verbunden ist.
- **Verlauf statt Balken oben und unten:** Im Chat und auf dem Handy in fast allen Ansichten liegt oben hinter der Leiste mit dem Wesen ein Balken in Hintergrundfarbe mit Verlauf, unten hinter dem Eingabefeld ebenso. Stattdessen gibt es dort keinen farbigen Balken mehr: Der Inhalt darunter wird mit einem Verlauf allmählich weichgezeichnet (Blur).
- **„Mehr“ statt „Optionen“:** Gedächtnis sowie Skills & Tools wandern aus der unteren Leiste in das Menü, das bisher „Optionen“ heißt und dann „Mehr“ heißt. Das Menü wird in Gruppen gegliedert, etwa „Einstellungen“ und eine allgemeinere Gruppe für Gedächtnis, Skills & Tools und den Tresor (der Tresor ist keine Einstellung).
- **Weniger Erklärtexte:** Überall stehen zu viele Erklärungen, etwa der lange Text unter „Auslöser“ („Jarv meldet sich auch von selbst. Jeder Auslöser hat einen Anlass …“). Auf ein Minimum kürzen.
- **Erweiterter Modus:** Was man im erweiterten Modus einstellt, bleibt gültig, wenn man zurück in den empfohlenen Modus schaltet; der empfohlene Modus blendet die Regler nur aus. Neben dem Schalter für empfohlen/erweitert gibt es einen Knopf „Zurücksetzen“, der alles wieder auf die Empfehlung stellt. Heute setzt der empfohlene Modus etwa die Freigaben still auf „Gefährliche“ zurück.
- **Freigabe trotz „Alles frei“:** Jarv fragte nach einer Erlaubnis für einen Befehl, obwohl im erweiterten Modus „Alles frei“ eingestellt war. Nachstellen und beheben. Wahrscheinlich steckte der empfohlene Modus dahinter (siehe oben): Ist er aktiv, gilt „Gefährliche“, egal was eingestellt ist.

### Agent

- **Schneller antworten durch Aufteilen:** Jarv teilt längere Antworten auf. Auf ein „Hallo“, auf das er mit Gruß und Überblick antworten will, schickt er zuerst den Gruß und „ich schaue kurz, was ansteht“ und dann den Überblick, damit niemand lange auf die erste Zeile wartet.
- **Alle UI-Bausteine kennen:** Auf die Frage, welche UI-Elemente er zeigen kann, nannte Jarv weniger, als es gibt. Prüfen, ob der Systemprompt alle Bausteine klar genug beschreibt (einschließlich der Gruppen wie Karte, Reiter und Raster), und das nachschärfen, sodass er sie auf Nachfrage alle vorführen kann.

### Gedächtnis und Entscheidungen

- **Entscheidungen statt Regeln:** Das Gedächtnis hat nur noch „Charakter“ (wer Jarv ist), „Über dich“ (wer die Person ist) und „Entscheidungen“. Entscheidungen ersetzen die Regeln: keine Freitextdatei mit Zeichenlimit mehr, sondern eine Liste einzelner Entscheidungen der Person, jede als kurzer Text. Man kann sie einzeln löschen. Abläufe und Organisatorisches gehören in Skills und den Arbeitsplatz, nicht ins Gedächtnis.
- **Kategorien:** Jarv ordnet die Entscheidungen in wenige, grobe Kategorien ein, die er selbst anlegt. Bei einer neuen Entscheidung prüft er zuerst, ob eine vorhandene Kategorie grob passt, und legt nur dann eine neue an. Im Prompt stehen dafür keine festen Zahlen.
- **Ablaufdatum:** Eine Entscheidung kann bis zu einem festen Zeitpunkt gelten („keine Werbung für Autos bis Jahresende“); sagt die Person „für einen Tag“, rechnet Jarv den Zeitpunkt aus. Zeiträume wie „nur im September“ gibt es vorerst nicht. Abgelaufene Entscheidungen verschwinden.
- **Freigaben als Entscheidungen:** Die Freigaben für Befehle („für heute“, „für immer“) werden Entscheidungen mit Ablaufdatum und stehen in derselben Liste.
- **Wer sie liest:** Der Synchronitäts-Wächter und der Ereignis-Wächter lesen die Entscheidungen, wie heute die Regeln.
- **Suche statt Journal, wie bei Hermes:** Der Reiter „Journal“ fällt weg, ebenso die Zusammenfassung jedes Gesprächs durch den Lern-Wächter, die bei jedem Gespräch Tokens kostet. Gespeichert bleibt der volle Wortlaut aller Gespräche und dessen, was Helfer, Prozesse und Wächter getan haben, mit Volltextsuche.
  - **Für die Person:** eine Suche in der Übersicht mit dem Chat und den Projekten; ein Treffer öffnet das Gespräch an der Stelle.
  - **Für Jarv:** wie die Sitzungssuche von Hermes. Sein Suchwerkzeug durchsucht alle Gespräche und die Hintergrundarbeit; erst bei einer Suche fasst ein günstiges Modell die Treffer zusammen, statt jedes Gespräch vorab.
  - **Lagebild:** Statt der zehn neuesten Journal-Einträge stehen im Prompt die zuletzt aktiven Gespräche und Hintergrundaufgaben mit Titel und Zeit.
- **Reiterleiste ohne Scrollleiste:** Wischt man auf dem Handy durch die Reiter des Gedächtnisses, erscheint eine Scrollleiste. Sie soll dort nicht erscheinen.

### Auslöser

- **Ohne feste Typen:** Auslöser haben keinen festen Typ mehr (Zeit, Webhook, Skript). Ein Auslöser ist eine Kombination aus Code-Bausteinen, und es werden Arten dazukommen, die es heute nicht gibt. Angelegt werden Auslöser nur noch im Gespräch mit Jarv, nicht mehr in der Oberfläche.
- **Kategorien:** Wie bei den Entscheidungen ordnet Jarv die Auslöser in wenige, grobe Kategorien ein, die er selbst anlegt und nur ergänzt, wenn keine vorhandene passt. Die Seite „Auslöser“ zeigt sie nach diesen Kategorien.

### Konten und KI-Anbieter

- **Ein Kontotyp:** Die Rolle „Administrator“ und die Verwaltung der Rollen fallen weg. Es gibt nur einen Kontotyp; jede Person kann weiterhin Konten anlegen und Einladungslinks verschicken. Damit verschwindet auch der Schalter Person/Administrator, der die Seite „Personen“ heute unruhig macht.
- **KI-Anbieter:** „Claude-Konto“ heißt künftig „KI-Anbieter“. Neben Claude kommen eine Verbindung zu ChatGPT und eine zu Google für Gemini dazu.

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

- **Home Assistant** als Werkzeug: Jarv sieht und steuert das Smart Home.
- Gesundheitsdaten: Apple Health und Google Health Connect, ebenfalls per Knopf verbunden, soweit die Anbieter das zulassen.
