# 5 · Oberfläche, Widgets, Sprache & Sync

## Das Kernproblem: Frontend und Backend synchron halten

Bei vielen Agenten entsteht UI als „Nebenprodukt“ des Chats: Der Agent schreibt Markdown, und das Frontend versucht, etwas Hübsches daraus zu machen. Ändert man danach etwas in einer anderen Ansicht, weiß der Chat nichts davon.

**Jarv-OS dreht das um:** Es gibt ein **zentrales Objektmodell**. Chat-Widgets und GUI-Ansichten sind Darstellungen davon.

### Alles ist ein Objekt

Inspiriert vom Entitäten-/Zustands-Modell von Home Assistant:

```ts
type JObject = {
  id: string;              // "task:7f3a", "list:einkauf", "trigger:morgen", "run:2026-12-16-a1"
  type: ObjectType;        // task | list | list_item | trigger | watcher | run | skill | file | widget | approval | …
  rev: number;             // monotone Revision, für Konflikte & Sync
  data: Record<string, unknown>;  // typisiert pro ObjectType (zod/JSON-Schema)
  meta: { createdBy: "user" | "agent" | "system" | "integration:ha" | …; createdAt; updatedAt; channel? };
};
```

- **Jede Änderung** ist ein **Event** im Event-Log (`object.created`, `object.patched`, `object.deleted`) mit Urheber. Einträge bleiben dort 90 Tage; Objekte und Gespräche selbst bleiben.
- Der **Agent ändert Objekte über dieselben Tools**, die auch die GUI nutzt. Es gibt keine Hintertür.
- **Clients abonnieren** Objekte und Abfragen und bekommen **Patches** (JSON-Patch) in Echtzeit über WebSocket.
- **Verläufe kommen in Stücken:** Beim Verbinden schickt der Core je Gespräch die jüngsten 100 Nachrichten. Ältere lädt die Oberfläche beim Hochscrollen nach, bei einem Suchtreffer gleich bis zur gefundenen Nachricht. So bleibt das Öffnen schnell, egal wie lang die Gespräche werden. Große Nachrichten und die Dateien der Web-GUI gehen komprimiert über die Leitung.
- **Anfragen neben den Aktionen:** Was keine Objekte sind (Charakter, Über dich, Memory, Entscheidungen, Suche, Skills) und Steuerbefehle wie „Antwort stoppen“ laufen als Anfrage mit Antwort über dieselbe Verbindung (`request`/`response`, Methoden und Parameter als zod-Schemas in `@jarvos/schema`). Ändert sich etwas davon, schickt der Core eine kurze Benachrichtigung (`notify` mit Thema wie `memory` oder `skills`), und offene Ansichten laden neu.
- **Konflikte:** optimistisch mit `rev`, Merge auf Feldebene. Für gemeinsam bearbeitete Texte später ggf. CRDT (Yjs).
- **Offline** in den Apps: lokaler Cache + Event-Replay ab der letzten bekannten Revision

### Widgets referenzieren Objekte

Ein Widget im Chat ist **kein eingefrorenes Bild**, sondern eine Ansicht auf Objekte:

```json
{ "kind": "widget", "component": "checklist", "bind": { "object": "list:einkauf" }, "props": { "groupBy": "aisle" } }
```

Hakt der Nutzer eine Aufgabe im Plan ab, ist sie sofort im Chat-Widget, auf dem Handy **und für den Agenten** erledigt. Fragt der Nutzer in Telegram „Was ist noch offen?“, liest der Agent dieselben Objekte und antwortet als Text.

## Kanäle: getrennte Gespräche, gemeinsames Gedächtnis

**Grundsatz:** Der Agent verhält sich wie ein echter Assistent. Er **antwortet dort, wo er gefragt wird**, und versucht nicht, alle Kanäle gleich zu halten. Aber er hat überall **dasselbe Gedächtnis und denselben Stand der Dinge**.

| Was | Pro Kanal getrennt | Überall gemeinsam |
|-----|:------------------:|:-----------------:|
| Gesprächsverlauf | ✅ | |
| Art der Darstellung (Widgets vs. Text) | ✅ | |
| Charakter, Über dich, Memory, Entscheidungen, Skills | | ✅ |
| Aufgaben, Auslöser, offene Arbeit (Objekte) | | ✅ |
| Laufende Arbeit (Subagenten, Werkbänke) | | ✅ |

**Wie kennt der Agent den Stand aus anderen Kanälen?** Das **Lagebild** im Kontext nennt die zuletzt aktiven Gespräche und Hintergrundaufgaben aller Kanäle, den Wortlaut findet er über die Suche. Sagt der Nutzer in Telegram „Wie weit bist du mit dem Fahrrad?“, weiß der Agent, dass die Recherche in der Web-GUI gestartet wurde und gerade läuft.

**Kanalprofil:** Der Agent bekommt im Lagebild das **Profil des aktuellen Kanals** und schreibt seine Antwort dafür, statt ein Widget nachträglich herunterzurechnen:

| Kanal | Möglichkeiten | Stil |
|-------|---------------|------|
| **Web-GUI / Apps** | volle Widgets, Inline-Elemente, Sprache | üppig, visuell (siehe unten) |
| **Telegram** | Text mit Formatierung, Bilder, Sprachnachrichten, Inline-Knöpfe | knapp, wie ein guter Messenger-Kontakt; Knöpfe nur, wo sie echt helfen (Ja/Nein, Auswahl) |
| **E-Mail** (später) | Text, Anhänge | Briefstil |
| **Sprache** | nur Audio | gesprochen, kurz, ohne Aufzählungszeichen |

Wenn etwas in einem schlichten Kanal schlecht darstellbar ist (eine Karte, eine große Tabelle), darf der Agent einen **Link in die App** mitschicken („Die Vergleichstabelle hab ich dir in die App gelegt“). Das ist aber ein Angebot, keine Pflicht.

## Chat und Projekte

Es gibt **genau einen Chat** (im Code `kind: 'main'`). Er bleibt immer (löschen lässt er sich nicht), steht oben in der Gesprächsliste und ist der Ort, an dem Aufgaben-Wächter, Zeitpläne und Webhooks ankommen (siehe [Kapitel 4](04-proaktivitaet.md)). Der Core legt ihn an; gab es vorher schon Gespräche, wird das zuletzt benutzte zum Chat.

Darunter stehen die **Projekte**, Gespräche zum Arbeiten an einem Thema (eine Reiseplanung, eine Recherche, eine Renovierung), damit der Chat übersichtlich bleibt. Die Person legt sie mit „+“ an, oder der Agent schlägt eins vor (`suggest_project`): Unter seiner Antwort erscheint eine Karte mit Titel und Auftrag und den Knöpfen „Projekt öffnen“ und „Nein danke“. Erst wenn die Person annimmt, steht es in der Liste. Der Auftrag steht oben im leeren Projekt und im Prompt des Agenten.

- **Projekte kennen den Chat:** In einem Projekt sieht der Agent im Prompt die letzten acht Nachrichten aus dem Chat (gekürzt), damit er weiß, was gerade los ist.
- **Der Chat kennt die Projekte:** Im Chat sieht er alle Projekte mit Auftrag, Zahl der Nachrichten und letzter Aktivität (`core/src/projects.ts`).
- Das Suchfeld in der Übersicht durchsucht den Wortlaut aller Gespräche und der Hintergrundarbeit.

### Antworten und Dateien

An eigenen Nachrichten und an Antworten von Jarv übernimmt der Antwortpfeil einen Ausschnitt von bis zu 600 Zeichen in den Entwurf. Das Zitat steht mit Absender im Eingabefeld. Lokale Rasterbilder erscheinen dort als Vorschau und im Verlauf als Bild mit Download. Nicht darstellbare Dateien bleiben als Download erreichbar. Das Plus und die Karte „Datei hinzufügen“ öffnen dieselbe Dateiauswahl. Bis zu fünf Dateien gelangen **schon beim Auswählen** in den Arbeitsplatz. Das Kreuz entfernt nur den Verweis aus dem Entwurf. Zitat und Dateiverweise bleiben bis zum Senden im geöffneten Chat und gehen auch mit wartenden Nachrichten mit. Beim Einreihen ersetzt der Core den Warteeintrag und legt die Nachricht in derselben Datenbanktransaktion an.

## Der Plan: Aufgaben im Chat

Aufgaben sind der **gemeinsame Plan**, keine eigene Ansicht in der Navigation. Man gibt sie im Chat („Kümmer dich um den Stromwechsel“), und der Agent legt Punkte an und hakt sie ab. Eine Aufgabe hat eine **Bezeichnung**, einen **Inhalt** und den Status **offen**, **pausiert** oder **geschlossen**; Fälligkeit und Zuständigkeit gibt es bewusst nicht, denn alles soll gleich abgearbeitet werden.

- **Im Verlauf:** Aufgaben, die der Agent in einer Antwort anlegt oder ändert, erscheinen darunter als Karten: abhaken, aufklappen, Bezeichnung und Inhalt in voller Länge lesen und bearbeiten, löschen.
- **Im Kopf des Chats:** Ein Listen-Symbol zählt die offenen Aufgaben. Es öffnet den Plan als **Vollbildseite**: oben „Offen“ in der Reihenfolge, in der die Punkte dazukamen, darunter „Zuletzt erledigt“. Jeder Punkt klappt auf wie im Verlauf.
- **Erledigtes räumt sich weg:** Eine abgehakte Aufgabe bleibt nach ihrer letzten Änderung noch etwa eine Stunde stehen, dann nimmt der Core sie aus dem Plan (`core/src/sweeper.ts`).
- Der Aufgaben-Wächter aktualisiert den Inhalt nach jedem Schritt und meldet Abschluss oder Pause im Chat.

## Generative UI in Web und Apps

In der eigenen Web-GUI und den Apps arbeitet der Chat **reichhaltig**, ähnlich wie ChatGPT. Dröger Text wird durch kleine UI-Elemente lebendig. Es gibt zwei Ebenen:

### 1. Inline-Elemente (im Fließtext)

Kleine, antippbare Elemente mitten im Satz:

> Dein Termin mit **[📅 Frau Kaya · Do 14:00]** ist bestätigt. Die Bahn **[🚆 RE 5 · +12 min]** fährt ab **[📍 Hbf, Gl. 4]**. Ich habe **[✅ Unterlagen mitnehmen]** als Aufgabe angelegt und **[💡 Wohnzimmer]** gedimmt.

| Element | Darstellung | Antippen öffnet |
|---------|-------------|-----------------|
| Termin, Person, Ort | Chip mit Icon | Detail-Popover, Kalender, Karte |
| Aufgabe | Chip mit Häkchen | direkt abhakbar |
| Gerät (HA-Entität) | Chip mit Zustand | Mini-Steuerung (Schalter, Dimmer) |
| Datei, Link | Chip mit Vorschau | Vorschau |
| Preis, Zahl, Status | farbige Plakette | – |
| Skill, Werkzeug, Notiz | dezenter Chip „📘 benutzt: Zählerstand melden“ | Detail |

### 2. Block-Widgets (zwischen Absätzen)

| Gruppe | Komponenten |
|--------|-------------|
| **Struktur** | Callout, Zitat, Akkordeon, Tabs, Schritt-für-Schritt |
| **Sammlungen** | Liste, Checkliste, Tabelle, Kachel-Galerie, Karussell, Kanban |
| **Daten** | Kennzahl, Diagramm, Fortschritt, Zeitleiste, Kalender-Ausschnitt, Wetter |
| **Medien** | Bild, Bildvergleich, Video, Audio, PDF-Vorschau, Datei-Karte |
| **Orte** | Karte mit Pins, Route |
| **Interaktion** | Knöpfe, Vorschlags-Chips („Weitere Ideen?“), Formular, Auswahl, Slider, Datum/Zeit, Freigabe-Karte |
| **System-Objekte** | Aufgabe, Zeitplan, Ereignis-Auslöser, Skill, offene Arbeit, Subagent-Lauf (live), Live-Browser-Vorschau, Code/Diff |
| **Integrationen** | HA-Entität, HA-Raum, Kamera-Snapshot; erweiterbar über Widget-Packs |

**Regeln:**

- **Aus einem Katalog, nicht frei erfunden.** Der Agent erzeugt typisierte Komponenten, kein freies HTML. Das ist sicher, sieht konsistent aus und läuft nativ in den Apps.
- **Aktionen sind Tool-Aufrufe.** „Als bezahlt markieren“ ist intern `task.update({id, done:true})` und wird ohne LLM ausgeführt. Knöpfe, die Denken erfordern („Finde Alternativen“), schicken eine strukturierte Nachricht an den Agenten.
- **Streaming:** Widgets erscheinen mit Platzhaltern und füllen sich.
- **Proaktive Widgets:** Der Agent kann Widgets ohne Chat in den Feed oder die Heute-Ansicht legen und fortschreiben (z. B. „Paketverfolgung“).
- **Sprachfassung:** Jede Komponente hat eine Text- bzw. Vorlesefassung (für Sprache, Mitteilungen, Screenreader).
- **Eval-Ziel:** Der Agent soll Widgets *großzügig* einsetzen, aber nicht als Selbstzweck. Eine Ja/Nein-Antwort braucht keine Karte.

Die installierte Web-App wechselt intern über die History-API und erhält den Zustand besuchter Ansichten. Lange Befehle in Auslösern brechen innerhalb der Zeile um.

**Umgesetzt (Block-Widgets):** Bei längeren Abfragen kann der Agent einen ersten Absatz vor dem Werkzeugaufruf senden und anschließend die Ergebnisse ergänzen. Auf Nachfrage führt er alle 21 Typen einschließlich Karte, Reitern und Raster vor. Der Agent schreibt Bausteine als Codeblock mit der Sprache `ui` und JSON darin (ein Baustein oder eine Liste) an die Stelle seiner Antwort, an die sie gehören. Das Schema (`packages/schema`, `blocks.ts`) prüft sie; Texte darin sind reiner Text, Links nur `http(s)`. Verfügbar sind Überschrift, Callout, Kennzahlen (mit Trend), Kacheln (mit Symbol aus einer festen Auswahl, Ton und Link), Fortschritt, Liste, Tabelle, Fakten (Bezeichnung und Wert), Schritte, Zeitstrahl, Plaketten, Link-Karten, Balken, Akkordeon, Zitat, Bild, QR-Code und Trenner, dazu Karte, Reiter und Raster (zwei oder drei Spalten), die andere Bausteine eine Ebene tief zusammenfassen. Die Bausteine richten sich nach der Breite ihres Platzes (Container-Abfragen), nicht des Bildschirms: Raster stehen unter etwa 450 px untereinander (drei Spalten erst ab etwa 670 px), Kacheln brechen um, Fakten stellen die Bezeichnung über den Wert, Tabellen scrollen seitlich. Die Systemanweisung beschreibt den Katalog und diesen Rahmen (Chatspalte bis etwa 720 px, Handy etwa 360 px, dieselbe Antwort auf beiden) mit Regeln wie höchstens drei Bausteine nebeneinander und kurze Tabellen, und ermuntert den Agenten, die Bausteine von sich aus für Übersicht zu nutzen. Während des Streamens steht an der Stelle ein Platzhalter; was sich nicht lesen lässt, bleibt als Code sichtbar. Die Textfassung jedes Bausteins nutzen Vorlesen, Kopieren, Mitteilungen, Journal und die iOS-App. Lebende System-Objekte (Aufgaben, Projekte, Freigaben) bleiben eigene Karten unter der Antwort.

**Standards:** Intern ein eigener, schlanker Katalog. Nach außen Unterstützung für **MCP-Apps** (UI-Ressourcen von Drittanbieter-MCP-Servern, sandboxed), damit externe Werkzeuge eigene Oberflächen mitbringen können.

## Sprache: zuhören und vorlesen

Spracheingabe und Vorlesen sind **fester Teil des OS**, kein Add-on.

### Bausteine

| Baustein | Standard | Alternative |
|----------|----------|-------------|
| **Spracherkennung (STT)** | Whisper (`faster-whisper` bzw. `whisper.cpp`) auf dem Jarv-OS-Gerät, Modellgröße je nach Hardware | Sprach-Schnittstelle von Anthropic, sobald es eine gibt |
| **Sprachausgabe (TTS)** | Piper auf dem Gerät (gute deutsche Stimmen) | Sprach-Schnittstelle von Anthropic, sobald es eine gibt |
| **Sprachaktivität** | VAD (z. B. Silero) für automatisches Satzende | Push-to-Talk |

**Eine Pipeline für alles:** Web, Apps, Telegram-Sprachnachrichten und später Satelliten schicken ihr Audio an **dieselbe** Pipeline auf dem Gerät. So klingt und versteht der Agent überall gleich, und es gibt nur eine Stelle zum Verbessern.

Beim Diktieren ersetzt eine laufende Wellenform das Textfeld. Beim Standarddienst zeigt sie den Mikrofonpegel. Schon während der Aufnahme gehen Audioabschnitte an die eigene Jarv-OS-Instanz zur Erkennung mit Whisper. Der Text erscheint schrittweise über der Wellenform. Nach einer Sprechpause kann der erkannte Abschnitt übernommen werden. Bei durchgehender Sprache ist die Vorschau vorläufig. Läuft eine Vorschau in einen Fehler, wird beim Stoppen die vollständige Aufnahme ausgewertet. Am Aufnahmelimit übernimmt Jarv-OS den Text als Entwurf. Der Agent erhält erst beim Senden eine Nachricht. Die Spracherkennung des Browsers liefert nur Textänderungen, dort zeigt die Anzeige die Erkennungsaktivität. Bei reduzierter Bewegung bleibt die Anzeige an Ort und Stelle. Das X verwirft die Aufnahme und behält den bisherigen Entwurf. Das Quadrat übernimmt den erkannten Text zur Korrektur. Der Pfeil sendet beides nach der Erkennung zusammen. Bei leerem Ergebnis wird nichts versendet. Bis zum Abschluss der Erkennung lässt sich der Vorgang noch abbrechen.

**Wählbar im erweiterten Modus:** Unter „Diktat und Vorlesen“ stellt man ein, wer zuhört und vorliest; im empfohlenen Modus ist es immer Jarv-OS. Standard ist **Jarv-OS** (Whisper und Piper auf dem Gerät). Die Alternative ist **dieses Gerät**: Browser oder Handy erkennen und sprechen selbst. Das braucht keine Sprachdienste, hängt aber vom Gerät ab und kann Audio an dessen Hersteller schicken. Die Wahl gilt für alle Geräte; die Einstellungen zeigen, ob die Dienste bereit sind.

**So ist es umgesetzt:** Whisper (`rhasspy/wyoming-whisper`) und Piper (`rhasspy/wyoming-piper`) laufen im Compose-Betrieb als eigene Container und sprechen das **Wyoming-Protokoll** von Home Assistant. Der Core spricht mit ihnen und bietet zwei Endpunkte an, die eine Sitzung verlangen: `POST /speech/transcribe` (PCM mit 16 kHz, 16 Bit, mono; höchstens fünf Minuten) und `POST /speech/synthesize` (Text, Sprache und Stimme, Antwort als WAV). Die Stimme gehört zum Wesen: **Warm** oder **Klar**, je Sprache eine natürlich klingende Piper-Stimme in hoher Qualität (Deutsch: Thorsten, Kerstin; Englisch: Ryan, Lessac). Piper lädt eine Stimme beim ersten Gebrauch. Browser geben das Mikrofon nur über **HTTPS oder auf localhost** frei; im Heimnetz über HTTP geht deshalb nur das Vorlesen, bis die Verbindung über den Projekt-Server oder die App läuft.

**Warum nicht die Pipeline des KI-Anbieters?** Das wäre die erste Wahl. Anthropic bietet aber nach aktuellem Stand keine öffentliche Schnittstelle für Spracherkennung oder Sprachausgabe an; der Sprachmodus gibt es nur in den Claude-Apps selbst. Die Pipeline ist deshalb austauschbar gebaut (`speech-provider`): Sobald Anthropic so etwas anbietet, wechseln wir dorthin, für alle Kanäle auf einmal.

Auf dem Gerät heißt außerdem: kein zusätzliches Konto, keine Kosten, und Audio verlässt das Haus nicht. Auf einem Raspberry Pi 5 läuft ein kleineres Whisper-Modell; ein Mini-PC ist für Sprache die bessere Wahl. Die Stimme gehört zum **Wesen** und wird in dessen Einstellungen gewählt, mit Hörprobe; sie gilt, wenn Jarv-OS vorliest.

### Wo Sprache auftaucht

- **Web & Apps:** Mikrofon-Knopf im Chat (Diktat; das Wesen hört dabei zu) und später ein **Gesprächsmodus** (freihändig, Wesen im Vollbild, Antwort wird gestreamt vorgelesen, sobald der erste Satz steht)
- **Vorlesen-Knopf** an jeder Antwort; optional „Antworten vorlesen“ für neue Antworten im offenen Gespräch. Vorgelesen wird eine Sprachfassung ohne Code, Tabellen und Auszeichnungen. Solange Jarv-OS die Stimme erzeugt, dreht sich ein Kreis (ein Tipp bricht ab); beim Abspielen gibt es Pause und Weiter, die Geschwindigkeit (0,75× bis 2×, gemerkt auf diesem Gerät; bei der Stimme des Browsers ab der nächsten Antwort) und Stopp
- **Telegram:** Sprachnachrichten werden transkribiert. Wer per Sprachnachricht fragt, bekommt optional eine Sprachnachricht zurück (einstellbar).
- **Später:** Sprach-Satelliten im Haus, z. B. kompatibel zum **Wyoming-Protokoll** von Home Assistant, damit vorhandene HA-Voice-Hardware mit Jarv-OS sprechen kann

### Gesprochene Antworten

Im Sprachmodus bekommt der Agent das Kanalprofil „Sprache“: kurze Sätze, keine Listen mit 10 Punkten, Zahlen ausgeschrieben. Widgets erscheinen parallel auf dem Bildschirm, vorgelesen wird nur die Sprachfassung („Ich hab dir drei Fahrräder rausgesucht, das günstigste kostet 95 Euro.“).

## Jarv meldet sich

Hat Jarv-OS von sich aus etwas zu sagen, schreibt es in den Chat. Der Chat ist der eine Ort, an dem alles steht; die Geräte melden nur, dass dort etwas Neues ist.

- **Was sich meldet:** jede Antwort auf Aufgaben-Wächter oder einen Auslöser, die etwas zu sagen hat (nicht „Nichts zu melden“). Der Core kennzeichnet sie (`announce` an der Nachricht).
- **Mitteilungen:** Gekennzeichnete Antworten zeigen die Geräte als Mitteilung mit dem Namen des Wesens und einem kurzen Text ohne Markdown; ein Tipp öffnet den Chat. Gemeldet wird nur, was frisch ist.
- **Stille Zeiten:** regelt das Gerät mit Fokus oder Schlafmodus; Jarv-OS hat keine eigenen Ruhezeiten.
- **Web:** Mitteilungen im Browser schaltet man pro Gerät in den Einstellungen ein. Sie kommen, solange Jarv-OS in einem Tab offen ist, der gerade nicht zu sehen ist. Wie das Mikrofon gibt der Browser sie nur über HTTPS oder auf `localhost` frei.
- **iPhone-App:** meldet jede fertige Antwort, auch eine auf deine Frage, solange die App nicht offen ist; ein Tipp öffnet die Stelle im Chat. Pushes von Apple gibt es ohne Entwicklerkonto nicht, deshalb fragt die App selbst nach (`/news` am Core, durch den Tunnel und mit der Sitzung der Oberfläche): nach dem Verlassen etwa eine halbe Minute lang alle paar Sekunden, danach nur, wenn iOS sie im Hintergrund weckt, also verzögert und ohne Zusage. Die App merkt sich beim Verlassen den Zeitpunkt, auch wenn der erste Abruf mangels Netz scheitert. Der Core liefert höchstens die fünf neuesten passenden Antworten. Die App übernimmt den neuen Stand erst, wenn iOS alle Meldungen angenommen hat, und merkt sich Teilerfolge für Wiederholungen. iOS fragt einmal um Erlaubnis; ändern lässt sie sich in den Einstellungen.

## Gestaltung der Oberfläche

Die Richtung (nach den Vorlagen des Nutzers): **warm, weich, mit einem lebendigen Wesen mittendrin**, im Dunkel- oder Hell-Modus.

| Element | Gestaltung |
|---------|------------|
| **Grundfläche** | Dunkel: fast schwarz; Hell: warmes Off-White. Jeweils mit einem dezenten Farbverlauf im Hintergrund, abgeleitet aus der Akzentfarbe. Leuchten wird sparsam eingesetzt |
| **Akzent** | **Folgt der Farbe des Wesens** (siehe unten). Wird für Hauptaktionen, aktive Zustände und das Glühen im Gesprächsmodus genutzt. Ohne gestaltetes Wesen ist der Standard ein leuchtendes Orange |
| **Karten** | große Radien, leicht durchscheinend mit Glas-Effekt (Hintergrund-Unschärfe), feine helle Kanten statt harter Rahmen |
| **Chat** | Vollbild ohne umgebende Karte: Verlauf in einer ruhigen Lesespalte, Eingabefeld unten angedockt; ein angefangener Text bleibt je Gespräch im Browser erhalten, auch über Tabwechsel und Neuladen. Nachrichten des Nutzers als Sprechblase, Antworten des Agenten frei mit kleinem Orb |
| **Chips** | Pill-förmige Vorschläge unter dem Eingabefeld („Ideen sammeln“, „Zusammenfassen“), wischbar |
| **Typografie** | große, ruhige Begrüßung („Woran arbeiten wir heute?“), sonst klare, gut lesbare Grotesk-Schrift |
| **Navigation (Handy)** | flache Reihe aus vier Symbolen ganz unten, ohne Beschriftung, Karte und Rahmen: Chat, Auslöser, Arbeitsplatz, Mehr. Das aktive Ziel trägt eine Pille in der Akzentfarbe und ein gefülltes Symbol. Die Pille gleitet zum nächsten Ziel; zieht man auf der Leiste, folgt sie dem Finger, zeigt darüber den Namen des Bereichs und rastet beim Loslassen ein. Das Symbol des Chats hat diese Farbe immer, weil er der Hauptort ist. Vorlesehilfen bekommen die Namen |
| **Bewegung** | Was man drückt, gibt sofort nach und federt zurück; Seiten, Menüs und Aufgeklapptes blenden kurz ein. Alles kommt aus den Bausteinen von shadcn/ui und einer zentralen Regel, ohne Animationsbibliothek. Bei „Bewegung reduzieren“ wechselt nur die Farbe |
| **Scrollleisten** | schmaler, runder Griff in der Akzentfarbe auf einer Spur aus feinen Punkten; waagerechte Reiterleisten scrollen ohne sichtbare Leiste |
| **Gesprächsmodus** | Vollbild: das Wesen (oder ein glühender Orb in der schlichten Variante) in der Mitte, gesprochener Text groß darunter, Mikrofon unten |
| **Das Wesen in der Oberfläche** | Es sitzt nicht nur in einem Kasten, sondern **lebt in der UI**: lugt über den Rand einer Karte, liegt neben der Aufgabenliste, winkt auf dem Startbildschirm, schläft in Ruhezeiten in der Ecke. Immer zurückhaltend, nie im Weg |

Die Gestaltung wird als Design-Tokens im Paket `@jarvos/theme` festgelegt und gilt gleich für Web, Apps und Widgets.

### Akzentfarbe aus dem Wesen

Die Grundfarbe, die man dem Wesen im Onboarding oder später gibt, wird zur **Akzentfarbe der ganzen Oberfläche**. Ändert man die Farbe des Wesens, färbt sich sofort alles mit: Web-GUI, Apps, Homescreen-Widgets und das App-Icon (wo das System alternative Icons erlaubt).

- **Eine Farbe rein, eine Palette raus:** Aus der Wesen-Farbe wird automatisch eine Palette erzeugt (z. B. im OKLCH-Farbraum): Akzent, gedämpfte Varianten für Flächen und Verläufe, Hover- und Gedrückt-Zustände, das Glühen.
- **Immer lesbar:** Helligkeit und Sättigung werden für den Dunkel- und den Hell-Modus getrennt angepasst, so dass Text auf Akzentflächen den Kontrast nach WCAG AA erfüllt. Ein sehr dunkles Fell ergibt im Dunkel-Modus also einen aufgehellten Akzent, ein sehr helles Fell im Hell-Modus einen kräftigeren.
- **Bedeutungsfarben bleiben fest:** Rot für Fehler, Grün für Erfolg, Gelb für Warnungen und die Farben der Berechtigungsstufen ändern sich nicht mit dem Wesen, damit sie immer eindeutig sind.
- **Mehrfarbige Wesen:** Maßgeblich ist die Grundfarbe; die Zweitfarbe darf für Verläufe im Hintergrund genutzt werden.

### Dunkel- und Hell-Modus

- **Umschaltbar:** ein Schalter in der Kopfzeile bzw. in den App-Einstellungen, dazu „Wie das System“ (folgt Handy bzw. Browser, auch automatisch am Abend). Standard ist „Wie das System“.
- Die Einstellung gilt pro Gerät, damit z. B. das Handy dunkel und der Laptop hell sein kann.
- Umschalten wirkt **sofort** und weich überblendet, ohne Neuladen.
- **Das Wesen passt sich an:** Licht und Umgebung der 3D-Szene wechseln mit (im Dunkel-Modus warmes Abendlicht mit Glühen, im Hell-Modus weiches Tageslicht). Das Wesen selbst behält seine Farben.

## Mehrsprachigkeit

**Kein fester Text im Code.** Jeder Text, den Jarv-OS selbst anzeigt, wird über einen **Übersetzungsschlüssel** referenziert (`hintergrund.abbrechen`, `freigabe.knopf.erlauben`). Zum Start gibt es **Deutsch und Englisch**. Eine weitere Sprache ist nur eine neue Übersetzungsdatei, ohne Codeänderung.

| Was | Wie |
|-----|-----|
| **Feste Texte** (Menüs, Knöpfe, Fehlermeldungen, Onboarding) | Schlüssel in gemeinsamen Übersetzungsdateien (`packages/i18n/de.json`, `en.json`) im **ICU-MessageFormat** (Plural, Geschlecht, Platzhalter: „{anzahl, plural, one {# Aufgabe} other {# Aufgaben}}“) |
| **Wo sie gelten** | überall dieselben Dateien: Web-GUI, Apps, Widgets, Push-Texte, Telegram-Knöpfe, Bildschirm am Gerät, Supervisor-Meldungen |
| **Datum, Uhrzeit, Zahlen, Währung** | nie selbst formatieren, sondern über die Sprach-/Regionseinstellung (`Intl`), z. B. „16.12.2026“ vs. „12/16/2026“ |
| **Widgets** | Inhalte schreibt der Agent in der Sprache des Nutzers; feste Teile (Knöpfe wie „Freigeben“, Statusnamen) kommen aus den Schlüsseln |
| **Antworten des Agenten** | in der eingestellten Sprache. Schreibt der Nutzer in einer anderen Sprache, antwortet der Agent in dieser |
| **Sprache (Stimme)** | Whisper erkennt viele Sprachen; Piper-Stimme passend zur Sprache, im Onboarding auswählbar |
| **Interne Prompts** | System-Prompts, Wächter und Prüfer sind einsprachig (Englisch) und werden nicht übersetzt. Sie weisen das Modell an, in der Sprache des Nutzers zu antworten |
| **Mitgelieferte Skills und Katalog** | Beschreibungen mit Übersetzungen; Skills selbst sind Anweisungen ans Modell und funktionieren sprachunabhängig |

- **Umstellen:** In den Einstellungen, sofort und ohne Neuladen. Standard ist die Sprache von Browser bzw. Handy. Jedes Gerät merkt sich seine eigene.
- **Fehlende Übersetzung:** Es wird der englische Text angezeigt, nie der rohe Schlüssel. Ein Prüfschritt im Build meldet fehlende oder überzählige Schlüssel.
- **Weitere Sprachen:** später gemeinsam mit der Community über eine Übersetzungsplattform (z. B. Weblate), wie bei Home Assistant.
- **Layout:** Texte dürfen länger werden (Deutsch ist oft 30 % länger als Englisch), und das Layout ist auf Rechts-nach-links-Sprachen vorbereitet (logische CSS-Eigenschaften statt links/rechts).

## Ansichten der Web-GUI (und Apps)

```
┌─────────────────────────────────────────────────────────────────────┐
│ [🫧 Nova · arbeitet…]                          🎙️  🔔 3   ⚙️   👤  │
├───────────────┬─────────────────────────────────────────────────────┤
│ 🏠 Heute       │                                                     │
│ 💬 Chat        │   Hauptbereich                                      │
│ ⚙️ Hintergrund │                                                     │
│ ⚡ Auslöser    │                                                     │
│ 🧠 Gedächtnis  │   (Charakter · Über dich · Memory · Entscheidungen) │
│ 🔌 Verbindungen│                                                     │
│ 🖥️ Arbeitsplatz│   (Dateien · Terminal · … · Skills & Tools)         │
│ 📁 Dateien     │                                                     │
└───────────────┴─────────────────────────────────────────────────────┘
```

| Ansicht | Zweck |
|---------|-------|
| **🏠 Heute** | Wesen, Nachrichten des Agenten, offene Arbeit, Termine und Aufgaben, angepinnte Widgets |
| **💬 Chat** | Chat und Projekte in Web/App (Telegram-Verläufe sind lesbar, aber getrennt), Widgets, Anhänge, Sprache, der [Plan](#der-plan-aufgaben-im-chat). Optionales Kontext-Panel: welche Skills, Werkzeuge und Notizen benutzt wurden |
| **⚙️ Hintergrund** | Eigenes Fenster für alles, was im Hintergrund läuft (siehe unten) |
| **⚡ Auslöser** | Auslöser nach Anlass (Zeit, Skript, Webhook) mit ihrem Ablauf, Verbrauch pro Auslöser |
| **🧠 Gedächtnis** | Charakter, Über dich und Memory bearbeiten, Entscheidungen durchsuchen und löschen |
| **🔌 Verbindungen** | Integrationen, MCP-Katalog, Kanäle, Discovery-Vorschläge, KI-Anbieter & Kontingent |
| **🖥️ Arbeitsplatz** | Zum Zuschauen: Dateien im Zuhause ansehen (Text, Markdown, Bilder und PDFs), im **Terminal** live mitverfolgen, welche Befehle der Agent ausführt (die letzten 50, mit Ausgabe und Exit-Code; lange Ausgaben klappen auf), unter **Desktop** sehen, was sein Browser gerade zeigt (Adresse, Titel und Bildschirmfoto nach jedem Schritt, auf Tippen groß), unter **Skills & Tools** nachlesen, was er kann, und unter **Wächter** alles, was nebenher läuft (die Wächter von Jarv-OS mit dem Aufgaben-Wächter, dazu Helfer und Prozesse, siehe unten). Im **erweiterten Modus** (siehe unten) Dateien selbst bearbeiten, anlegen und löschen. Eine eigene Shell gibt es bewusst nicht, auch nicht im erweiterten Modus: Damit ließe sich zu leicht etwas kaputt machen, und alles soll über den Agenten auf den Wegen von Jarv-OS laufen. Später ein Live-Stream des Desktops mit Übernehmen-Modus, Werkbänke als Kacheln, Snapshots, Übernehmen-Modus |
| **🧰 Skills & Tools** | Reiter im Arbeitsplatz mit drei Bereichen: **📘 Skills** (Bibliothek, Versionen, was der Lern-Wächter neu angelegt hat), **🔌 Konnektoren** (oben die **Verbindungen** zu Konten bei Google, Microsoft und iCloud und MCP-Server mit ihrem Zustand; der Katalog ist **eine** Liste mit den Kategorien „Eingebaut“ und „MCP“ und einer gemeinsamen Suche, im erweiterten Modus führt ein + daneben zur eigenen Ansicht „Eigener MCP-Server“; die Anbieter tragen ihre **offiziellen Logos**, Sofortmelder ein Blitz-Symbol) und **🔧 Tools** (Systemwerkzeuge und selbst installierte Programme mit ihrem Zweck; der Katalog sucht und installiert Linux-Pakete) |
| **📁 Dateien** | `~/Dokumente` mit Vorschau, Upload, Teilen |

## Hintergrundarbeit und Gedanken sichtbar machen

Alles, was der Agent im Hintergrund tut, soll man sehen können, ohne danach suchen zu müssen.

### Hintergrundarbeit im Arbeitsplatz

Hintergrundarbeit hat einen **eigenen Ort**: den Reiter **Wächter** im Arbeitsplatz, in den Apps als eigener Bildschirm. Der Chat bleibt frei davon; was für die Person zählt (etwa „Outlook-Anmeldung abschließen“), steht als Aufgabe im [Plan](#der-plan-aufgaben-im-chat).

```
┌─ ⚙️ Hintergrund ────────────────────────────────────────────────────────┐
│ Läuft jetzt                     │  🔎 Recherche eBay  · Subagent        │
│ ▶ 🔎 Recherche eBay     01:10   │  Auftrag: 20-Zoll-Kinderfahrrad <150€ │
│   🔎 Recherche Kleinanz. 00:51  │  Schritt 7/~12 · Werkbank #4          │
│   📌 Steuerunterlagen   3/7     │  ─────────────────────────────────── │
│   📚 Lern-Wächter       läuft   │  14:02 browser.open  ebay.de/…        │
│                                  │  14:02 browser.read  Seite 3          │
│ Wartet                           │  14:03 💭 „Zwei Angebote zu weit…“   │
│   📌 Fahrrad kaufen  (Antwort)   │  [🖥️ Live zuschauen]                  │
│                                  │                                       │
│ Verlauf (heute)                  │  [⏸ Pausieren]   [✖ Abbrechen]        │
│   ✓ 💓 Aufgaben-Wächter 13:30 still    │                                       │
│   ✓ ⏰ Morgenbriefing 07:00      │                                       │
└──────────────────────────────────────────────────────────────────────────┘
```

- **Links die Liste**, gruppiert nach *Läuft jetzt* (Helfer, offene Arbeit in Bearbeitung, Wächter, Auslöser-Läufe), *Wartet* (offene Arbeit, die auf etwas wartet) und *Verlauf*.
- **Rechts die Details** zum ausgewählten Eintrag: Auftrag, Fortschritt, Schritte und Tool-Aufrufe live mitlaufend, Gedanken (falls eingeschaltet), Screenshots, Verbrauch. Bei Browser-Arbeit führt **„Live zuschauen“** in die Live-Ansicht.
- **Eingreifen:** pausieren, abbrechen, bei offener Arbeit auch „Weitermachen“. Wird abgebrochen, erfährt der Hauptagent davon und erwähnt es nicht weiter als offen.

**Umgesetzt (erste Stufe):** Der Reiter **Wächter** im Arbeitsplatz hat zwei Teile:

- **Wächter von Jarv-OS** stehen oben und immer da, auch wenn sie gerade nicht laufen: Lern-, Synchronitäts- und Aufgaben-Wächter sowie der Herzschlag (siehe [Kapitel 3](03-agent-und-wissen.md#wächter-unabhängige-prüfer-im-hintergrund)). Jeder zeigt Takt, Zustand als Farbe (grün läuft, gelb schläft, rot unerwartet gestoppt) und wann er zuletzt lief; aufgeklappt das Ergebnis des letzten Durchgangs, etwa was der Lern-Wächter abgelegt oder welche Abweichungen der Synchronitäts-Wächter bemerkt hat. Im erweiterten Modus stellt man dort ein, wie oft der Synchronitäts-Wächter läuft (15, 30, 60 oder 120 Minuten), und beim Herzschlag, wie oft er von sich aus nachschaut, und die Eigeninitiative (niedrig, mittel, hoch, siehe [Kapitel 4](04-proaktivitaet.md#verbindungen-und-herzschlag)).
- **Temporäre Wächter** sind die Helfer und Prozesse, die der Agent gestartet hat, über alle Gespräche und jeweils mit Link zum Gespräch: Laufendes steht oben. Jeder Eintrag zeigt Art, Startzeit und Zustand und lässt sich aufklappen: Auftrag oder Befehl, woran ein Helfer gerade ist, die letzten Zeilen eines Prozesses und am Ende das Ergebnis. Prozesse lassen sich dort stoppen; Helfer enden mit der Antwort, die man im Chat stoppt. Was fertig ist, verschwindet aus der Liste; Gestopptes und Fehlgeschlagenes bleibt einen Tag stehen.

Im Chat erscheinen die Wächter nicht, damit das Gespräch ruhig bleibt.

In den Apps zeigt zusätzlich die **Live Activity** (iOS) bzw. die Laufzeit-Benachrichtigung (Android), dass gerade gearbeitet wird. Ein Tipp darauf öffnet die Wächter im Arbeitsplatz.

### Gedanken auf Wunsch

Claude kann vor der Antwort „nachdenken“ (Extended Thinking). Jarv-OS zeigt diese Gedanken **auf Wunsch**:

- An jeder Antwort sitzt ein eingeklappter Bereich **„💭 Gedanken“**, der aufklappbar ist. Er erscheint auch in den Details unter „Wächter“.
- Einstellung: **aus · einklappbar (Standard) · immer offen**
- Die Gedanken kommen so, wie die Claude-API sie liefert. Je nach Modell können das Zusammenfassungen des Denkprozesses sein, nicht der vollständige Wortlaut.
- In Telegram & Co. werden keine Gedanken angezeigt.

### Auch das Wesen zeigt es

Arbeitet der Agent im Hintergrund, zeigt das Wesen den Zustand `arbeitet`, mit kleinen „Helferlein“ für laufende Subagenten.

## Clients

### Web-GUI
Hauptoberfläche unter `http://jarv-os.local` und über Fernzugriff; als **PWA** installierbar.

**Umgesetzt** (Phase 0):

- **Aufbau:** Seitenleiste mit Navigation und Gesprächsliste am Desktop; oben das Wesen mit Namen und daneben einem Statuspunkt, der seinem Zustand folgt (grün wach, pulsierend im Akzent bei der Arbeit, gelb wartet auf dich, grau schläft, rot besorgt oder ohne Verbindung). Gefühle zeigt das Wesen nur durch seine Bewegung, nicht als Text; auf dem Handy untere Navigation und die Gespräche als Vollbildseite wie der Plan. Adressen per Hash (`#chat/<id>`, `#workspace/skills%2Flibrary%2F<name>`, `#settings/<bereich>`), damit Zurück und Lesezeichen funktionieren. Gebaut aus shadcn/ui-Bausteinen (Radix + Tailwind CSS); Farben und Akzent kommen aus `@jarvos/theme`.
- **Chat:** der Chat und die Projekte (Projekte anlegen, umbenennen, löschen; Titel automatisch aus der ersten Nachricht; Vorschläge des Agenten als Karte zum Annehmen). Antworten werden live gestreamt und als Markdown dargestellt (Tabellen, Code mit Kopieren-Knopf, Checklisten, Links). Während der Arbeit zeigt die Antwort den jüngsten Schritt; danach bleibt davon nur die Zahl der Schritte, die sich aufklappen lassen. Was der Agent vor und zwischen Werkzeugen schreibt, bleibt in der Antwort stehen, jeweils als eigener Absatz. Neuere Claude-Modelle liefern dort nur kurze Sätze aus, längere Texte kommen leer an; deshalb benutzt der Agent erst alle Werkzeuge, auch die Antwortknöpfe, und schreibt danach die Antwort. Die laufende Antwort sowie offene Formulare und Freigaben stehen immer am Ende des Verlaufs. Objekte, die er anlegt oder ändert, erscheinen als **lebende Widgets** (Aufgaben, Projekt-Vorschlag, Freigabe) direkt unter der Antwort und lassen sich dort bedienen. Bietet er Antwortmöglichkeiten an, erscheinen sie als Knöpfe. Stoppen, Wiederholen, Kopieren, Tagestrenner, Vorschläge im leeren Gespräch, „Nach unten“-Knopf. Enter sendet, Umschalt+Enter macht eine neue Zeile.
- **Schreiben während der Arbeit:** Eine Nachricht an einen beschäftigten Agenten wartet über dem Eingabefeld (`waiting_message`), auf allen Geräten gleich und auch über einen Neustart. Sie lässt sich bearbeiten und zurücknehmen; ist der Agent fertig, gehen alle zusammen auf den Weg. **Sofort einschieben** (`chat.insert`) gibt sie in den laufenden Lauf, der sie zwischen zwei Schritten liest: Die bisherige Antwort schließt, die Nachricht steht darunter, und der Agent schreibt eine neue. Kommt sie zu spät, geht sie den gewohnten Weg. Wartet der Agent gerade auf eine Freigabe, schiebt sie sich von selbst ein.
- **Kontingent aufgebraucht:** Meldet der Anbieter, dass das Kontingent erschöpft ist, zeigt der Chat über dem Eingabefeld ein Banner mit der Uhrzeit, zu der es weitergeht; eine abgebrochene Antwort sagt dasselbe. Der Core merkt sich das Limit aus den Meldungen von Claude Code (`limit` im Zustand des Kontos) und hebt es mit der Rücksetzzeit oder dem nächsten erfolgreichen Lauf auf. Wartet Claude Code selbst auf die Rücksetzung, läuft die Antwort danach von allein weiter.
- **Plan:** Listen-Symbol im Kopf des Chats mit der Zahl offener Aufgaben, Vollbildseite mit offenen und zuletzt erledigten Aufgaben; jede klappt auf zu Bezeichnung und Inhalt (siehe [Der Plan](#der-plan-aufgaben-im-chat)).
- **Gedächtnis:** vier Reiter: Charakter, „Über dich“ und Memory als Text mit Zeichenzähler (Speichern mit Strg+S), dazu die Entscheidungen als durchsuchbare Liste nach Kategorien, einzeln löschbar. Frühere Gespräche durchsucht man in der Gesprächsliste; ein Treffer öffnet das Gespräch an der Stelle.
- **KI-Anbieter:** Claude, ChatGPT und Gemini stehen als Liste mit Logo untereinander. Der aktive ist umrandet und trägt seinen Zustand; ein Tipp klappt einen Anbieter auf und zeigt beim aktiven Modell, letzte erfolgreiche Anfrage, Kontingente, Prüfen und Trennen, bei den anderen die Anmeldung. Verbindet sich ein anderer, übernimmt er. Alle verbundenen Anbieter bleiben angemeldet; bei einem, der gerade nicht aktiv ist, steht „Zu … wechseln“. Dieselbe Liste zeigt das leere Gespräch, solange nichts verbunden ist, und das Onboarding. Bei Claude holt „Mit Claude anmelden“ einen Link, danach führen zwei Schritte durch die Anmeldung; wahlweise fügt man ein Token von einem anderen Rechner ein. Die **Kontingente** (aktuelle Sitzung, Woche, einzelne Modelle) erscheinen als Balken mit der Zeit, zu der sie frei werden; ab 80 % gelb, voll rot. Nennt der Anbieter keine Zahlen, bleibt der Bereich weg.
- **Anmeldung:** Beim ersten Öffnen legt man das Konto an (Benutzername und Passwort), danach meldet sich jedes Gerät damit an (siehe [Zugang zur Oberfläche](06-sicherheit-und-vertrauen.md#zugang-zur-oberfläche)). Wird ein Gerät abgemeldet, wechselt es sofort zur Anmeldung.
- **Auslöser:** Drei Abschnitte nach dem Anlass: Zeit, Skript und Webhook. Zugeklappt zeigt jeder Auslöser nur Titel und Schalter, Zeitpläne und Webhooks dazu eine Zeile (wann er läuft oder zuletzt aufgerufen wurde) und Fehler. Alles andere steht aufgeklappt: Einzelheiten zum Anlass (etwa die Webhook-Adresse mit Schlüssel zum Kopieren oder Befehl, Zustand und Fehler eines Skripts), der Ablauf, „Jetzt ausführen“ und Löschen. Besteht der Ablauf nur aus einem einfachen `jarvos-prompt`-Aufruf, steht dort der Auftrag als Text; ein Skript klappt man auf. Anlegen geht im erweiterten Modus auch hier über das Plus: Name, Anlass (einmal, täglich an Wochentagen oder im Abstand; ein Befehl; beim Webhook nichts weiter) und der Ablauf, vorbelegt mit einem `jarvos-prompt`-Aufruf. Im empfohlenen Modus bittet man das Wesen im Chat darum. Der Aufgaben-Wächter steht nicht hier, sondern bei den Wächtern im Arbeitsplatz. Weckt ein Ereignis den Agenten, steht im Chat eine kleine, aufklappbare Ereigniskarte über seiner Antwort.
- **Einstellungen:** Jeder Bereich hat eine eigene Seite. Auf dem Handy führt die Liste direkt in den Bereich und ein Pfeil im Kopf wieder zurück. Am Desktop steht sie neben dem Inhalt. Unter „Zugang“ verwaltet man angemeldete Geräte und das Passwort.
- **Arbeitsplatz:** Dateien, Terminal und Desktop haben denselben Rahmen mit einer schmalen Kopfzeile; gibt es nichts zu zeigen, ruht dort das Wesen. Das Terminal folgt neuer Ausgabe, bis man nach oben scrollt; ein Knopf führt zurück ans Ende. „Leeren“ blendet Bisheriges nur auf diesem Gerät aus und lässt sich zurücknehmen, der Verlauf des Agenten bleibt. Befehl und Ausgabe lassen sich kopieren, eingeben kann man nichts.
- **Updates:** Läuft Jarv-OS als Betriebssystem, zeigt der Bereich „Updates“ die Version und, sobald es eine neue gibt, deren Neuerungen und einen einzigen Knopf für das ganze System. Einzelne Teile tauchen nie getrennt auf. Beim Laden zeigt er einen Fortschrittsbalken mit geschätzter Restzeit; ist die Version schon im Voraus geladen, steht das dabei. Der erweiterte Modus bietet den Schalter dafür. Steht ein Update an, führt ein kleiner Punkt dorthin: an „Mehr“, an den Einstellungen und am Bereich selbst. Nach dem Neustart lädt sich die Oberfläche von selbst neu. Unter `docker compose` fehlt der Bereich.
- **Flüssig auch in langen Gesprächen:** Während Jarv schreibt, zeichnet die Oberfläche nur diese eine Antwort neu. Bausteine beziehen deshalb gezielt ihren Ausschnitt des Zustands (`useJarvSelect`, `useSingle`), den ganzen nur Ansichten, die viele Objekte zeigen.
- **Fehler melden:** Eine kurze Beschreibung geht über den Projekt-Server als Issue ins Repository, ohne dass die Person ein GitHub-Konto braucht. Auf Wunsch gehen Debug-Daten mit: Versionen, Browser und das Protokoll der Oberfläche, in der App auch deren eigenes, das ein hartes Beenden übersteht. Weil Issues öffentlich sind, stehen darin weder Gespräche noch Adressen des Geräts, und alles lässt sich vorher ansehen. Eine Kontaktmöglichkeit ist freiwillig und bleibt auf dem [Projekt-Server](../relay/README.md#fehlerberichte).
- **Aufteilung auf dem Handy:** Der Chat bekommt fast die ganze Höhe. Oben steht eine einzige Zeile: links das Menü mit den Gesprächen, in der Mitte das Wesen mit seinem Namen darunter (im Projekt dessen Titel), rechts der Plan; beide Symbole liegen auf der Mitte des Wesens. Unten liegt das Eingabefeld direkt über der Navigation. Die übrigen Seiten beginnen ohne zusätzliche Kopfleiste mit ihrem Titel. Der Inhalt läuft überall hinter Kopf und Navigation durch und wird dort weichgezeichnet, in der installierten App auch hinter Uhrzeit und Dynamic Island. Da iOS die Uhrzeit dort immer weiß schreibt, liegt im hellen Modus ein Schatten dahinter. Fehlt die Verbindung zum Gerät, steht das mittig über dem Titel, im Chat neben dem Menü. **Mehr** öffnet Gedächtnis und Tresor und darunter die Einstellungen.

### Empfohlener und erweiterter Modus

Unter **Einstellungen → Erweiterte Einstellungen** verbirgt oder zeigt ein Schieber die technische Bedienung. Er blendet nur ein und aus. Modelle, Verbrauch, Befehlsfreigaben, Wächterintervalle, Sprachdienste, Import und die Werkseinstellungen erscheinen dann als eigene Punkte im erweiterten Bereich. Die hinterlegten Werte gelten in beiden Modi. Der runde Knopf mit dem Pfeil, der dann daneben steht (**Auf Empfehlungen zurücksetzen**) stellt die technischen Standardwerte wieder her und erhält bereits erteilte Freigaben sowie persönliche Vorlieben. Die Empfehlungen sind „Gefährliche“ für Befehle, lokale Sprachdienste, 60 Minuten für den Synchronitäts-Wächter, mittlere Eigeninitiative und die empfohlenen Modelle je Rolle.

Wesen, KI-Anbieter, Zugang, Mitteilungen, Darstellung, Sprache und automatisches Vorlesen sind unabhängig von der Bedienung erreichbar. Das Bearbeiten von Dateien und Skills bleibt in der erweiterten Bedienung verfügbar.

### Aufs Handy: Web-App und später eigene Apps

**Umgesetzt:** Aufs Handy kommt Jarv-OS als **Web-App**. Die Oberfläche ist für Handys gebaut und bringt ein Web-App-Manifest mit, sodass sie installiert wie eine App ohne Browserleiste läuft. Auf Android bietet Jarv-OS das selbst an, sobald Chrome die Installation erlaubt: Ein Hinweis über dem Chat hat einen Knopf „Installieren“, der die Abfrage des Browsers öffnet. Auf dem iPhone gibt es keine solche Abfrage; dort erklärt der Hinweis in Safari den Weg über „Teilen → Zum Home-Bildschirm“. Läuft Jarv-OS schon installiert oder schließt man den Hinweis, erscheint er nicht wieder. Installieren lässt sich die Web-App nur über HTTPS oder `localhost`.

**iPhone-App:** eine kleine native Hülle um die Web-GUI, siehe [Verbindung zwischen Jarv-OS und dem Handy](#verbindung-zwischen-jarv-os-und-dem-handy). Geplante native Teile stehen in den [Ideen](09-ideen.md#apps).

- **Android-App** aus derselben Codebasis
- **Widgets** im Chat wie in der Web-GUI, mehrere Gespräche, Gedächtnis
- **Aktionen in Mitteilungen** (Freigeben/Ablehnen direkt aus der Mitteilung)
- **Homescreen-Widgets:** das Wesen, die Heute-Karte
- **Live Activities / Dynamic Island** (iOS) bzw. Laufzeit-Benachrichtigung (Android), solange der Agent arbeitet
- **Teilen-Erweiterung:** „An Nova senden“ aus jeder App
- **Sprache:** Diktat, Gesprächsmodus, Kurzbefehl/Assistent-Taste
- **Kontextquellen** (opt-in): Standort, Fokus-Modus, Kalender des Telefons

### Telegram & weitere Kanäle
Siehe [Kanäle](#kanäle-getrennte-gespräche-gemeinsames-gedächtnis). Jeder Kanal-Account wird einmalig mit dem Nutzer verknüpft (Code im Onboarding). Nachrichten von Unbekannten landen in einer Quarantäne-Ansicht.

### Verbindung zwischen Jarv-OS und dem Handy

**Mit Jarv-OS teilen** ab App 1.1.8. Die iOS-Erweiterung nimmt Text, einen Weblink oder bis zu fünf Dateien mit insgesamt höchstens 10 MiB an. Danach Jarv-OS öffnen und im gewünschten Gespräch „Geteilten Inhalt übernehmen“ wählen. Erst dabei werden Anhänge hochgeladen. Der Text ergänzt den Entwurf. Senden bleibt ein eigener Schritt. „Verwerfen“ löscht die Freigabe. Die Erweiterung braucht bei der Installation über SideStore dieselbe App-Gruppe wie die App.

Nach einem erfolgreichen Versand kann iOS das Wesen mit Namen und Bild als Kontakt im Teilen-Menü vorschlagen. iOS entscheidet, ob und wo es angezeigt wird. Dafür wird kein Adressbucheintrag angelegt und kein Nachrichtentext an die Vorschlagsfunktion weitergegeben.

Die iPhone-App zeigt die **Web-GUI des Geräts**, bildschirmfüllend. Nativ sind Kopplung, Tunnel, Ladeansicht, Mitteilungen, Mikrofon, das leichte Klopfen beim Umschalten und das Teilen heruntergeladener Dateien. Im Browser erreicht man Jarv-OS nur im Heimnetz oder über einen eigenen Weg dorthin, etwa ein VPN.

**Beim Öffnen** steht vor der Oberfläche eine ruhige Ladeansicht mit dem eigenen Wesen (sein Bild gibt die Oberfläche der App bei jeder Änderung), bis die Seite wirklich da ist; sie kehrt zurück, wenn iOS die Seite im Hintergrund verworfen hat. Klappt die Verbindung nicht, nennt sie nach wenigen Sekunden den Grund mit dem nächsten Schritt: kein Internet, Projekt-Server nicht erreichbar, Gerät nicht verbunden oder Kopplung nicht mehr gültig. Im Hintergrund versucht sie es weiter. Beim Zurückkommen öffnet die App ihren internen Port neu und prüft die Verbindung; kommt das Laden der Seite 20 Sekunden lang nicht voran, beginnt es von vorn. Auch die Oberfläche selbst verbindet sich sofort neu, wenn jemand wieder hinsieht oder das Netz zurück ist.

**Beim Schreiben** bleibt die Seite stehen, und die Tastatur legt sich darüber. Die App meldet der Oberfläche, wie viel davon verdeckt ist (`--keyboard`): Der Kopf mit dem Wesen bleibt oben, der Verlauf wird kürzer, das Eingabefeld steht direkt über der Tastatur, und die Navigation verschwindet dahinter. Ein Tipp in den Verlauf schließt die Tastatur.

**Zuhause im WLAN** spricht die App direkt mit dem Gerät (`/tunnel` am Core). Das hat kurz Vorsprung; antwortet das Gerät dort nicht, nimmt sie den Weg über den Server.

**Unterwegs** muss das Handy das Gerät zuhause erreichen, das meist hinter einem Router ohne Portfreigabe sitzt, oft sogar hinter Carrier-NAT. Dafür gibt es **einen kleinen Server des Projekts** ([`relay/`](../relay/README.md)):

```
 📱 App ──── verschlüsselt ───► ☁️ Jarv-OS-Server ◄─── ausgehende Verbindung ─── 🏠 Jarv-OS
                                (reicht nur weiter,
                                 kann nichts lesen)
```

- **Das Gerät hält eine ausgehende Verbindung** (WebSocket) zum Projekt-Server. Keine Portfreigabe, kein DynDNS, keine Domain, funktioniert auch hinter Carrier-NAT. Beim Verbinden weist es sich mit seinem Schlüssel aus (Ed25519, unterschreibt eine Herausforderung); seine Kennung beim Server ist ein Hash dieses Schlüssels. Fällt die Verbindung, versucht es das Gerät mit wachsendem Abstand erneut.
- **Kopplung per QR-Code** in den Einstellungen unter „App“: Die App beginnt mit einem Scanner dafür; ersatzweise nimmt sie den kopierten Link aus einem Textfeld, und auch die Kamera des iPhones öffnet damit die App. Im Browser des iPhones steht statt des Codes nur der Link, auch am Ende der Einrichtung. Auf Zuruf zeigt der Agent den Code im Chat. Der Code enthält den öffentlichen Schlüssel des Geräts, seine Kennung und die Adressen, aber kein Geheimnis. Danach meldet man sich in der App einmal an wie im Browser. Öffnet ein Link von außen die App, fragt sie vor dem Koppeln nach, und die alte Anmeldung wird gelöscht.
- **Ende-zu-Ende-verschlüsselt:** Jede Verbindung der App beginnt mit einem Handschlag. Aus zwei X25519-Werten (flüchtiger Schlüssel der App gegen den Geräteschlüssel und gegen einen flüchtigen des Geräts) entsteht je Richtung ein ChaCha20-Poly1305-Schlüssel. Weil die App den Geräteschlüssel aus dem QR-Code kennt, kann sich niemand dazwischenschalten, auch nicht der Server; alte Mitschnitte bleiben unlesbar, selbst wenn der Geräteschlüssel später bekannt würde.
- **Im Tunnel** laufen beliebig viele Verbindungen nebeneinander. Die App öffnet auf dem iPhone einen Port nur für sich selbst und lädt die Oberfläche von dort; jede Verbindung dorthin landet am Webserver des Cores. Für ihn ist die App ein Browser wie jeder andere, mit denselben Sitzungen, aber ohne die Rechte des Geräts selbst. Damit ein langsames Netz nichts verstopft, bestätigt jede Seite, was sie verarbeitet hat.
- **Derselbe Server** soll später auch den [Katalog](03-agent-und-wissen.md#skills-teilen-der-eigene-katalog) beherbergen.

Der Projekt-Server ist das Paket `relay/` (ein Container); Schlüssel, Handschlag und Protokoll liegen in `packages/tunnel/` und werden von Core und Server gemeinsam genutzt. Die App hat ihre Seite in Swift (`ios/Sources/`); die CI prüft sie gegen den echten Core und Server und startet und berührt die App vor jeder Veröffentlichung im Simulator mit dem neuesten iOS, das dort läuft, ohne Gerät und gekoppelt.

**Warum ein Server statt einer direkten Verbindung?** Eine direkte Verbindung (Hole Punching, z. B. iroh) spart nur Bandbreite. Die ist bei Chat-Nachrichten, Objekt-Änderungen und Sprache gering, und ein einfacher Weiterleitungs-Server ist deutlich leichter zu bauen und zu betreiben.

**Was das kostet:** Nur einen kleinen Server (einige Euro im Monat, wächst langsam mit der Nutzerzahl). Das trägt das Projekt; ein Abo ist dafür nicht nötig. Ohne Apple-Pushes braucht es auch kein Apple-Entwicklerkonto.

**Ohne unseren Server:** Den Server-Teil kann man selbst betreiben (Open Source, ein Container). Telegram funktioniert immer, weil der Bot die Verbindung zu Telegram selbst aufbaut.

## Das Wesen (Avatar)

Ein **echtes, 3D-gerendertes Wesen**, das auf Geschehnisse reagiert. Es ist die sichtbare Gestalt des Agenten und wird im Onboarding gemeinsam mit Name und Charakter gestaltet.

### Gestaltung

Das Wesen ist ein **weiches, aufgeblasenes Plüschwesen ohne Mund**: eine runde Silhouette, zwei kleine glänzende Augen, sonst nichts, was menschlich wirkt. Gefühle zeigt es über Augen, Blick und Körper. So bleibt es freundlich und wirkt nie unheimlich.

Das Aussehen wird in den Einstellungen in einem **Baukasten** zusammengestellt und gehört zum Objekt `creature`. Oben steht groß das Wesen, darunter Reiter (Form, Augen, Brille, Extras, Oberfläche) mit **Bild-Kacheln** statt Textknöpfen; der Name jeder Möglichkeit steht als Tooltip und für Screenreader daran. Jede Änderung erscheint sofort an allen Stellen und auf allen Geräten. „Überrasch mich“ würfelt ein stimmiges Aussehen. Unbekannte Werte (etwa aus einer älteren Version) fallen beim Laden auf den Standard zurück.

| Was | Auswahl | im Schema |
|-----|---------|-----------|
| **Farbe** | 15 Farben in der Palette (auch Weiß, Grau, Schwarz) und ein freier Farbwähler, in einer Reihe, die erst am Rand umbricht; daraus entsteht die Akzentfarbe der Oberfläche. Brillenrahmen und Extra haben eigene Farbwähler. Ohne Farbwahl nehmen Iris und Stoffe die Gegenfarbe, auf sehr dunklem Fell werden die Augen hell | `color` |
| **Form** | Kugel, Kissen, Bohne, Tropfen, Dreieck, Herz, Wolke, Blüte, Stern, Bär, Katze, Hase | `shape` |
| **Augen** | Bohnen, Pünktchen, Kulleraugen, funkelnd mit farbiger Iris, Wackelaugen, mit Wimpern, verschlafen, weit auseinander, Sterne | `eyes` |
| **Brille** | keine, rund, eckig, Sonnenbrille, Herzbrille, Sternbrille, Pilotenbrille, Lesebrille, Monokel (mit kräftigem Rahmen) | `glasses` |
| **Oberfläche** | flauschig, zottelig, kurzer Plüsch, glänzend glatt, matt wie Knete | `texture` |
| **Extras** | höchstens eines insgesamt, am Kopf (Mütze, Baskenmütze, Krone, Partyhut, Kopfhörer, Spross, Heiligenschein), an der Seite (Schleife, Blume), am Hals (Schal, Fliege) oder im Gesicht (rosige Wangen, Sommersprossen) | `accessories` |
| **Stimme** | passend zum Charakter, siehe Sprache | – |

Später kommen weitere Bausteine dazu: Muster (Flecken, Streifen), Zweitfarbe, Antennen und Hörner, und Extras, die mit der Zeit dazukommen, etwa für gelernte Skill-Kategorien.

### Zustände (deterministisch, vom Event-Bus gesteuert)

| Zustand | Auslöser | Darstellung (Beispiel) |
|---------|----------|------------------------|
| `schlaeft` | lange inaktiv | eingerollt, Augen zu, langsames Atmen |
| `wach` | Standard | blinzelt, schaut sich um, Fell bewegt sich leicht |
| `hoert_zu` | Nutzer tippt oder spricht | neigt den Kopf, Augen groß, reagiert auf Lautstärke |
| `denkt` | Modell-Aufruf läuft | Blick wandert nach oben, Denkblasen steigen nacheinander auf |
| `spricht` | Sprachausgabe läuft | der Körper federt im Takt der Sprache |
| `arbeitet` | Hintergrundarbeit läuft | Werkzeug in der Hand je nach Tätigkeit (🔎, 🔧, 🏠); Subagenten als kleine Helferlein |
| `wartet` | Freigabe/Rückfrage offen | schaut den Nutzer direkt an |
| `freut_sich` | Erfolg, Lob | Hüpfer, Fell plustert sich |
| `besorgt` | Fehler, Kontingent knapp | duckt sich, Brauen hoch |
| `lernt` | Lern-Wächter hat etwas abgelegt | „Aha“-Geste |

Die Grundzustände bleiben deterministisch. Dazu kommen **Gesten**, die das Modell an Wendepunkten seiner Arbeit selbst setzt (siehe unten).

### Stand in der Web-GUI

In der Web-GUI lebt das Wesen als **Echtzeit-3D-Figur** in der gewählten Form, Farbe und Oberfläche, mit kleinen Augen, auf denen nur ein leiser Schimmer liegt, und ohne Mund. Es schwebt frei, ohne Schatten oder Boden unter sich. Im Chat **wacht es oben über das Gespräch**, groß und mittig, mit seinem Namen darunter; der Verlauf scrollt darunter und läuft oben in einem weichen Verlauf aus. Unter „Darstellung und Sprache“ lässt es sich für jedes Gerät auch **neben das Eingabefeld** setzen, klein und ohne Namen; der Verlauf hat dann mehr Platz. An den einzelnen Nachrichten hängt es nicht. Außerhalb des Chats sitzt es klein in der Seitenleiste, dazu als Vorschau in den Einstellungen. Neben der Eingabe sitzt es mittig und folgt beim Schreiben dem Cursor. In beiden Positionen reagiert es auf einfaches Antippen und schaut dem Mauszeiger nach, auch während es denkt, arbeitet oder eine Geste macht; nur im Schlaf nicht.

Die Stimmung folgt deterministisch dem Geschehen (im Code mit englischen Namen):

| Stimmung | Wann | Darstellung |
|----------|------|-------------|
| `awake` (wach) | Standard | atmet, blinzelt, Fell weht leicht |
| `listening` (hört zu) | im Eingabefeld steht Text | neigt den Kopf, Augen groß |
| `thinking` (denkt nach) | das Modell denkt nach | Augen wandern nach oben, Denkblasen steigen nacheinander auf |
| `working` (arbeitet) | ab dem ersten Werkzeug, bis Text kommt | vor den Augen schwebt ein breiter, gebogener, schwarz durchscheinender Bildschirm, über den Code läuft; sein Licht fällt sanft aufs Gesicht; bleibt, bis die Arbeit fertig ist |
| `speaking` (spricht) | die Antwort wird geschrieben | der Körper federt im Takt |
| `waiting` (wartet) | Antwortknöpfe offen oder kein KI-Anbieter verbunden | schaut her, wippt |
| `happy` (freut sich) | kurz nach einer fertigen Antwort | Hüpfer, lachende Augen, Funken |
| `loading` (lädt) | eine Ansicht oder das Gespräch lädt | Ladekreise als Augen |
| `worried` (besorgt) | kurz nach einem Fehler, keine Verbindung zum Core | kleine Augen, Brauen hoch, Schweißtropfen |
| `sleeping` (schläft) | fünf Minuten ohne Bedienung | Augen zu, tiefer Atem, Zz |

Woran der Agent gerade ist, steht als `phase` (`thinking`, `working`, `writing`) an der laufenden Antwort. Der Core setzt sie aus dem Strom des Modells: Ein Denkblock heißt nachdenken, ein Werkzeugaufruf heißt arbeiten, Text heißt schreiben. Zwischen zwei Werkzeugen bleibt es beim Arbeiten, sonst wäre es bei schnellen Werkzeugen kaum zu sehen.

**Gesten** legen sich für knapp zwei Sekunden über die Stimmung und stehen als `gestures` an der Antwort:

| Geste | Wann | Darstellung |
|-------|------|-------------|
| `idea` | eine gute Idee, die Lösung gefunden | Augen groß, kleiner Hüpfer, Glühbirne |
| `nod` | etwas hat geklappt, Zustimmung | nickt mit lachenden Augen |
| `headshake` | verrannt, etwas klappt nicht | schüttelt den Kopf, Augen zugekniffen, Brauen hoch |
| `puzzled` | etwas ist unklar oder überraschend | legt den Kopf schief, Fragezeichen |

Das Modell setzt Gesten mit dem Werkzeug `gesture`, an echten Wendepunkten und möglichst zusammen mit anderen Werkzeugaufrufen. Das Werkzeug erscheint nicht unter den benutzten Werkzeugen der Antwort. Schlägt ein Werkzeug fehl, schüttelt das Wesen von selbst den Kopf. Die Oberfläche spielt nur neue Gesten ab, nacheinander. Stauen sie sich, verfallen die älteren, damit das Wesen nicht hinterherhinkt.

**Weiche Übergänge:** Haltung und fortlaufende Bewegungen einer Stimmung (Wippen beim Warten, Federn beim Sprechen, tiefer Atem im Schlaf) folgen ihrem Ziel weich; beim Wechsel blenden sie ineinander über, statt abzubrechen. Gesten und Freudenhüpfer blenden ein und aus, und begonnene Hüpfer laufen zu Ende. Ein Test hält fest, dass das Wesen an keinem Wechsel springt.

Bei „reduzierter Bewegung“ steht das Wesen still in der Haltung seiner Stimmung, ohne Gesten. Während der 3D-Teil lädt, steht an seiner Stelle überall nur ein Ladekreis. Ohne WebGL zeigt die Oberfläche eine **gezeichnete 2D-Figur** (SVG) mit demselben Umriss, denselben Stimmungen und Gesten.

### Technik

- **Renderer: three.js (WebGL).** Das Wesen wird **prozedural** aufgebaut, ohne Modelldateien. Jede Form ist ein 2D-Umriss als Abstandsfeld (Kreise, Dreiecke, Herz, weich verschmolzen). Daraus wird ein Kissen aufgeblasen: Wie dick der Körper an einer Stelle ist, hängt vom (weichgezeichneten) Abstand zum Rand ab, so wölben sich auch Ohren rund und ohne Falten. Derselbe Umriss zeichnet die 2D-Figur und die Kacheln im Baukasten. Die Stimmungen sind Haltungen, zwischen denen weich überblendet wird, plus Augen, Lider, Brauen, Blickrichtung und kleine Effekte (Denkblasen, Funken, Zz).
- **Fell:** Echtzeit-Fell mit **Shell-Texturing**: eine deckende Haut und bis zu 36 durchscheinende Schichten darüber auch auf Touch-Geräten, als Instanzen in einem Aufruf gezeichnet. Ein Shader formt daraus einzelne Härchen, die sich mit Schwerkraft und Wind biegen. Kleine Figuren bekommen weniger Schichten.
- **Ein Renderer für alle Figuren, in einem eigenen Thread:** Ein Web Worker (`painter.ts`) zeichnet jedes sichtbare Wesen nacheinander mit einem gemeinsamen WebGL-Kontext und übergibt das fertige Bild an dessen Canvas. Der Browser wartet nach jedem Bild auf die Grafikkarte; in der Seite selbst hielte das Bedienung und Hover-Effekte auf. Das nächste Bild wird erst bestellt, wenn das letzte da ist, und das Zeichnen nimmt höchstens die halbe Zeit; so bleibt auch schwachen Geräten genug Grafikleistung für die Oberfläche.
- **Leistung:** höchstens 30 Bilder pro Sekunde; unsichtbare Figuren (außerhalb des Bildausschnitts, Tab im Hintergrund) werden nicht gezeichnet; ältere Antworten zeigen ein ruhendes Wesen. three.js wird erst nachgeladen, wenn ein Wesen erscheint, und liegt in einem eigenen Paket. Die Oberfläche verzichtet auf Hintergrund-Weichzeichner und Masken über scrollenden Flächen, weil Handys sie beim Scrollen über dem animierten Wesen bei jedem Bild neu berechnen müssten.
- **Wie eine App:** Die Seite selbst lässt sich nicht zoomen und nicht verschieben; scrollen können nur ihre Bereiche (Verlauf, Listen, Onboarding).
- **Apps:** Die Apps nutzen dieselbe Szene über `expo-gl`, auf dem three.js läuft. So sieht das Wesen überall gleich aus.
- **Wo kein Echtzeit-3D möglich ist** (Homescreen-Widgets, Live Activities, Mitteilungen, Telegram-Sticker): **vorgerenderte Bilder und kurze Clips** des persönlichen Wesens je Zustand. Sie werden nach jeder Änderung am Aussehen einmal auf dem Jarv-OS-Gerät neu gerendert.
- **Barrierefreiheit:** Text-Label je Zustand („Jarv · denkt“), reduzierte Bewegung wird respektiert.
- **Baukasten:** Form, Augen, Brille, Oberfläche und Extras sind prozedurale Bausteine; Extras sitzen auf dem Fell und richten sich nach dem Umriss (Scheitel, Seite, Hals). Ändert sich das Aussehen, baut der gemeinsame Renderer das Modell einmal neu und gibt das alte frei. Ein Aussehen, das er nicht darstellen kann, lässt das bisherige Wesen stehen. Fällt der 3D-Teil ganz aus, übernimmt die 2D-Figur. Sie zeigt Farbe, Form, Augen, Stimmungen und Gesten, aber keine Brille, Oberfläche und Extras.
- Die Wesen sind **eigene Figuren** von Jarv-OS, keine Nachbildungen bekannter Charaktere.

## Bildschirm am Gerät

Einen Kiosk-Modus gibt es nicht. Ein Bildschirm am Jarv-OS-Gerät zeigt im Browser des Geräts die Seite `#/geraet`, einen ruhigen Startbildschirm mit dem Wesen:

- **QR-Code und Adresse der Web-GUI.** Angeboten wird nur eine Adresse, unter der sich Jarv-OS selbst erreicht hat: Der Core fragt jede Kandidatin über `/health` an und nimmt sie nur, wenn die Antwort die zufällige Kennung dieses Laufs trägt. Kandidatinnen sind die Adressen aus `JARVOS_PUBLIC_URL` (zuerst) und die IPv4-Adressen der Netzwerkkarten; die Prüfung wird eine Minute lang wiederverwendet. Vor der Einrichtung führt der Code zur Einrichtung.
- **Nur am Gerät:** Den Inhalt (`GET /device`) beantwortet der Core nur für Anfragen von `127.0.0.1` bzw. `::1`, denn wer den Bildschirm sieht, steht vor dem Gerät. Von anderswo zeigt die Seite nur einen Hinweis. Im Docker-Betrieb mit veröffentlichtem Port kommen Anfragen nicht von dort; der Bildschirm ist für Geräte gedacht, auf denen Jarv-OS direkt läuft.

## Onboarding (Ziel: unter 10 Minuten)

Der allererste Aufruf am Rechner zeigt einen QR-Code: **Auf dem Handy fortsetzen** oder **Hier fortfahren**. Entsteht das Konto auf dem Handy, wechselt der Rechner von selbst zur Anmeldung. Auf dem Handy und unter `localhost` entfällt der Code.

Nach dem Anlegen des Kontos beginnt einmal das **Onboarding**. Jarv-OS merkt sich, ob es abgeschlossen ist; der aktuelle Schritt bleibt im Browser gespeichert, ein Neuladen fängt also nicht von vorn an. Das Wesen steht über jedem Schritt, bleibt an seinem Platz und **dreht Kopf und Blick zum Mauszeiger** (bei „Bewegung reduzieren“ still). Der Weg führt nach vorn: Zum Korrigieren gibt es bis zum Import oben nur einen kleinen Pfeil, danach keinen mehr.

1. **Begrüßung:** Das Wesen stellt sich mit seinem Namen vor.
2. **Aussehen der Oberfläche:** Dunkel/Hell, Sprache und die Bedienung (empfohlen oder erweitert).
3. **Erlaubnisse:** Mitteilungen (damit sich Jarv von selbst melden kann) und Mikrofon (fürs Diktat), je mit „Erlauben“; der Browser fragt dann selbst. Was er blockiert oder ohne HTTPS nicht erlaubt, steht mit Hinweis daneben. Die Kamera fragen die Apps, sobald es Funktionen dafür gibt.
4. **Wie soll ich aussehen?** Name und Aussehen des Wesens im Baukasten, mit „Überrasch mich“.
5. **KI-Anbieter verbinden:** Claude, ChatGPT oder Gemini. Das ist die Voraussetzung für Import und Kennenlernen; wer „Später“ wählt, überspringt beide und kann sie nachholen.
6. **Bringst du jemanden mit?** Den bisherigen Assistenten importieren oder neu anfangen (siehe [Kapitel 3](03-agent-und-wissen.md#import-von-einem-früheren-assistenten)). Beim Import erscheint das Ergebnis als kurze Liste nach Art, Einzelheiten klappen auf.
7. **Lass uns kennenlernen (Hatching):** das erste echte Gespräch mit dem Agenten, wie das „Hatching“ bei OpenClaw. Das Wesen eröffnet selbst und arbeitet für sich eine **Agenda** ab, die die Person nicht sieht: wie es die Person nennen soll, Geburtstag und Wohnort (einmal leicht gefragt; wer nicht möchte, muss nicht), was sie ausmacht, wobei es helfen soll, und wer es selbst sein soll (du/Sie, Ton, Ausführlichkeit, Emojis, Eigenheiten). Nach einem Import kennt es die Person schon und fragt nur, was fehlt. Schweift das Gespräch ab, lenkt es sanft zum nächsten offenen Punkt zurück. Was es lernt, schreibt es selbst in „Über dich“ und in den Charakter und hakt den Punkt dann ab (Werkzeug `check_hatching_topic`; die Punkte stehen am Hatching-Ereignis). Sind alle abgehakt, schließt es mit ein, zwei Sätzen ab, das Eingabefeld weicht einem Abschluss („Wir kennen uns jetzt“) und es bleibt nur „Weiter“; vorher lässt sich der Schritt mit „Später“ überspringen. Die Person antwortet durchgehend frei im Eingabefeld; Antwortknöpfe gibt es hier nicht. Das Gespräch ist der Anfang des Chats und läuft dort weiter. Ohne verbundenen Anbieter beginnt das Kennenlernen von selbst, sobald der Chat mit Verbindung zum ersten Mal leer geöffnet wird.
8. **Zeit:** Zeitzone.
9. **Alles bereit:** Vier Karten erklären die Zusammenarbeit (Chat, Projekte, Aufgaben als Plan, Gedächtnis), dann geht es in den Chat.

Im fertigen OS kommen davor das Flashen bzw. Starten der VM (danach `jarv-os.local` öffnen) und danach Schritte für gefundene Dienste (Discovery-Karten für Home Assistant, NAS …), das Koppeln der App per QR-Code, Telegram und die Wahl der Stimme mit Hörprobe.
