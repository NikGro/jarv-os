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

- **Jede Änderung** ist ein **Event** im Event-Log (`object.created`, `object.patched`, `object.deleted`) mit Urheber.
- Der **Agent ändert Objekte über dieselben Tools**, die auch die GUI nutzt. Es gibt keine Hintertür.
- **Clients abonnieren** Objekte und Abfragen und bekommen **Patches** (JSON-Patch) in Echtzeit über WebSocket.
- **Anfragen neben den Aktionen:** Was keine Objekte sind (Charakter, Nutzer, Journal, Skills) und Steuerbefehle wie „Antwort stoppen“ laufen als Anfrage mit Antwort über dieselbe Verbindung (`request`/`response`, Methoden und Parameter als zod-Schemas in `@jarvos/schema`). Ändert sich etwas davon, schickt der Core eine kurze Benachrichtigung (`notify` mit Thema wie `memory`, `journal` oder `skills`), und offene Ansichten laden neu.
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
| Charakter, Nutzer, Journal, Skills | | ✅ |
| Aufgaben, Auslöser, offene Arbeit (Objekte) | | ✅ |
| Laufende Arbeit (Subagenten, Werkbänke) | | ✅ |

**Wie kennt der Agent den Stand aus anderen Kanälen?** Jede Unterhaltung landet als Kurzfassung im **Journal**. Das **Lagebild** im Kontext enthält die jüngsten Journal-Einträge aller Kanäle. Sagt der Nutzer in Telegram „Wie weit bist du mit dem Fahrrad?“, weiß der Agent, dass die Recherche in der Web-GUI gestartet wurde und gerade läuft.

**Kanalprofil:** Der Agent bekommt im Lagebild das **Profil des aktuellen Kanals** und schreibt seine Antwort dafür, statt ein Widget nachträglich herunterzurechnen:

| Kanal | Möglichkeiten | Stil |
|-------|---------------|------|
| **Web-GUI / Apps** | volle Widgets, Inline-Elemente, Sprache | üppig, visuell (siehe unten) |
| **Telegram** | Text mit Formatierung, Bilder, Sprachnachrichten, Inline-Knöpfe | knapp, wie ein guter Messenger-Kontakt; Knöpfe nur, wo sie echt helfen (Ja/Nein, Auswahl) |
| **E-Mail** (später) | Text, Anhänge | Briefstil |
| **Sprache** | nur Audio | gesprochen, kurz, ohne Aufzählungszeichen |

Wenn etwas in einem schlichten Kanal schlecht darstellbar ist (eine Karte, eine große Tabelle), darf der Agent einen **Link in die App** mitschicken („Die Vergleichstabelle hab ich dir in die App gelegt“). Das ist aber ein Angebot, keine Pflicht.

## Chat und Projekte

Jede Person hat **genau einen Chat** (im Code `kind: 'main'`). Er bleibt immer (löschen lässt er sich nicht), steht oben in der Gesprächsliste und ist der Ort, an dem Herzschlag, Zeitpläne und Webhooks ankommen (siehe [Kapitel 4](04-proaktivitaet.md)). Der Core legt ihn für jedes Konto an; gab es vorher schon Gespräche, wird das zuletzt benutzte zum Chat.

Darunter stehen die **Projekte**, Gespräche zum Arbeiten an einem Thema (eine Reiseplanung, eine Recherche, eine Renovierung), damit der Chat übersichtlich bleibt. Die Person legt sie mit „+“ an, oder der Agent schlägt eins vor (`suggest_project`): Unter seiner Antwort erscheint eine Karte mit Titel und Auftrag und den Knöpfen „Projekt öffnen“ und „Nein danke“. Erst wenn die Person annimmt, steht es in der Liste. Der Auftrag steht oben im leeren Projekt und im Prompt des Agenten.

- **Projekte kennen den Chat:** In einem Projekt sieht der Agent im Prompt die letzten acht Nachrichten aus dem Chat der Person (gekürzt), damit er weiß, was gerade los ist.
- **Der Chat kennt die Projekte:** Im Chat sieht er alle Projekte der Person mit Auftrag, Zahl der Nachrichten und letzter Aktivität (`core/src/projects.ts`).
- **Liegengebliebene Projekte:** Hat in einem Projekt sieben Tage niemand geschrieben, kommt es auf die Liste der offenen Arbeit, die der [Herzschlag](04-proaktivitaet.md#herzschlag-immer-an) prüft. Der Agent schlägt dann im Chat vor, es wieder aufzunehmen, wenn es unfertig wirkt; danach weckt dasselbe Projekt erst wieder, wenn sich etwas ändert.

## Der Plan: Aufgaben im Chat

Aufgaben sind der **gemeinsame Plan**, keine eigene Ansicht in der Navigation. Man gibt sie im Chat („Kümmer dich um den Stromwechsel“), und der Agent legt Punkte an und hakt sie ab. Eine Aufgabe hat nur eine **Bezeichnung** und einen **Inhalt**; Fälligkeit und Zuständigkeit gibt es bewusst nicht, denn alles soll gleich abgearbeitet werden.

- **Im Verlauf:** Aufgaben, die der Agent in einer Antwort anlegt oder ändert, erscheinen darunter als Karten: abhaken, aufklappen, Bezeichnung und Inhalt in voller Länge lesen und bearbeiten, löschen.
- **Wer daran arbeitet:** Jede offene Aufgabe trägt ein kleines Symbol: gemeinsam im Gespräch (Sprechblasen), gerade im Hintergrund durch einen Helfer oder Prozess (Roboter) oder wartet auf die Person (Sanduhr). Der Agent hält es beim Anlegen und Ändern aktuell (`mode` an der Aufgabe).
- **Im Kopf des Chats:** Ein Listen-Symbol zählt die offenen Aufgaben. Es öffnet den Plan als **Vollbildseite**: oben „Offen“ in der Reihenfolge, in der die Punkte dazukamen, darunter „Zuletzt erledigt“. Jeder Punkt klappt auf wie im Verlauf.
- **Erledigtes räumt sich weg:** Eine abgehakte Aufgabe bleibt nach ihrer letzten Änderung noch etwa eine Stunde stehen, dann nimmt der Core sie aus dem Plan (`core/src/tasks.ts`). Das Event-Log behält ihre Geschichte.
- Der Herzschlag schaut auf dieselben offenen Aufgaben und weckt den Agenten, solange es welche gibt und sich etwas geändert hat.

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

**Umgesetzt (Block-Widgets):** Der Agent schreibt Bausteine als Codeblock mit der Sprache `ui` und JSON darin (ein Baustein oder eine Liste) an die Stelle seiner Antwort, an die sie gehören. Das Schema (`packages/schema`, `blocks.ts`) prüft sie; Texte darin sind reiner Text, Links nur `http(s)`. Verfügbar sind Überschrift, Callout, Kennzahlen (mit Trend), Kacheln (mit Symbol aus einer festen Auswahl, Ton und Link), Fortschritt, Liste, Tabelle, Fakten (Bezeichnung und Wert), Schritte, Zeitstrahl, Plaketten, Link-Karten, Balken, Akkordeon, Zitat, Bild und Trenner, dazu Karte, Reiter und Raster (zwei oder drei Spalten), die andere Bausteine eine Ebene tief zusammenfassen. Die Bausteine richten sich nach der Breite ihres Platzes (Container-Abfragen), nicht des Bildschirms: Raster stehen unter etwa 450 px untereinander (drei Spalten erst ab etwa 670 px), Kacheln brechen um, Fakten stellen die Bezeichnung über den Wert, Tabellen scrollen seitlich. Die Systemanweisung beschreibt den Katalog und diesen Rahmen (Chatspalte bis etwa 720 px, Handy etwa 360 px, dieselbe Antwort auf beiden) mit Regeln wie höchstens drei Bausteine nebeneinander und kurze Tabellen, und ermuntert den Agenten, die Bausteine von sich aus für Übersicht zu nutzen. Während des Streamens steht an der Stelle ein Platzhalter; was sich nicht lesen lässt, bleibt als Code sichtbar. Die Textfassung jedes Bausteins nutzen Vorlesen, Kopieren, Mitteilungen, Journal und die iOS-App. Lebende System-Objekte (Aufgaben, Projekte, Freigaben) bleiben eigene Karten unter der Antwort.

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

**Wählbar im erweiterten Modus:** Unter „Diktat und Vorlesen“ stellt man ein, wer zuhört und vorliest; im empfohlenen Modus ist es immer Jarv-OS. Standard ist **Jarv-OS** (Whisper und Piper auf dem Gerät). Die Alternative ist **dieses Gerät**: Browser oder Handy erkennen und sprechen selbst. Das braucht keine Sprachdienste, hängt aber vom Gerät ab und kann Audio an dessen Hersteller schicken. Die Wahl gilt für alle Geräte; die Einstellungen zeigen, ob die Dienste bereit sind.

**So ist es umgesetzt:** Whisper (`rhasspy/wyoming-whisper`) und Piper (`rhasspy/wyoming-piper`) laufen im Compose-Betrieb als eigene Container und sprechen das **Wyoming-Protokoll** von Home Assistant. Der Core spricht mit ihnen und bietet zwei Endpunkte an, die eine Sitzung verlangen: `POST /speech/transcribe` (PCM mit 16 kHz, 16 Bit, mono; höchstens fünf Minuten) und `POST /speech/synthesize` (Text, Sprache und Stimme, Antwort als WAV). Die Stimme gehört zum Wesen: **Warm**, **Klar**, **Hell** oder **Tief**, je Sprache eine passende Piper-Stimme (Deutsch: Thorsten, Kerstin, Ramona, Karlsson; Englisch: Ryan, Lessac, Amy, Alan). Piper lädt eine Stimme beim ersten Gebrauch. Browser geben das Mikrofon nur über **HTTPS oder auf localhost** frei; im Heimnetz über HTTP geht deshalb nur das Vorlesen, bis die Verbindung über den Projekt-Server oder die App läuft.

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

- **Was sich meldet:** jede Antwort auf Herzschlag oder einen Auslöser, die etwas zu sagen hat (nicht „Nichts zu melden“). Der Core kennzeichnet sie (`announce` an der Nachricht).
- **Mitteilungen:** Gekennzeichnete Antworten zeigen die Geräte als Mitteilung mit dem Namen des Wesens und einem kurzen Text ohne Markdown; ein Tipp öffnet den Chat. Gemeldet wird nur, was frisch ist.
- **Stille Zeiten:** regelt das Gerät mit Fokus oder Schlafmodus; Jarv-OS hat keine eigenen Ruhezeiten.
- **Web:** Mitteilungen im Browser schaltet man pro Gerät in den Einstellungen ein. Sie kommen, solange Jarv-OS in einem Tab offen ist, der gerade nicht zu sehen ist. Wie das Mikrofon gibt der Browser sie nur über HTTPS oder auf `localhost` frei.
- **iOS-App:** Mitteilungen des Handys beim Öffnen und im Hintergrundabruf (siehe [Apps](#ios--und-android-apps)).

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
| **Navigation (Handy)** | Leiste unten als abgerundete Karte; das aktive Ziel trägt eine Pille in der Akzentfarbe hinter dem Symbol. Das Symbol des Chats steht immer in der Akzentfarbe, damit der Hauptort auffällt |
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

- **Umstellen:** In den Einstellungen, sofort und ohne Neuladen. Standard ist die Sprache von Browser bzw. Handy. Bei mehreren Personen hat jede ihre eigene Sprache.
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
│ 🧰 Skills&Tools│   (Skills · Werkzeuge)                              │
│ 🧠 Gedächtnis  │   (Charakter · Nutzer · Journal)                    │
│ 🔌 Verbindungen│                                                     │
│ 🖥️ Arbeitsplatz│                                                     │
│ 📁 Dateien     │                                                     │
└───────────────┴─────────────────────────────────────────────────────┘
```

| Ansicht | Zweck |
|---------|-------|
| **🏠 Heute** | Wesen, Nachrichten des Agenten, offene Arbeit, Termine und Aufgaben, angepinnte Widgets |
| **💬 Chat** | Chat und Projekte in Web/App (Telegram-Verläufe sind lesbar, aber getrennt), Widgets, Anhänge, Sprache, der [Plan](#der-plan-aufgaben-im-chat). Optionales Kontext-Panel: welche Skills, Werkzeuge und Notizen benutzt wurden |
| **⚙️ Hintergrund** | Eigenes Fenster für alles, was im Hintergrund läuft (siehe unten) |
| **⚡ Auslöser** | Auslöser nach Anlass (Zeit, Skript, Webhook) mit ihrem Ablauf, Verbrauch pro Auslöser |
| **🧰 Skills & Tools** | Zwei Reiter: **📘 Skills** (Bibliothek, Versionen, was der Lern-Wächter neu angelegt hat) und **🔧 Werkzeuge** (oben die **Verbindungen** zu Konten bei Google, Microsoft und iCloud mit Zustand und letztem Abholen, darunter die Werkzeuge nach Gruppen; später MCP-Server und Berechtigungen) |
| **🧠 Gedächtnis** | Charakter bearbeiten, Nutzer (durchsuchbare Einträge), Journal (gemeinsame Chronik über alle Kanäle) |
| **🔌 Verbindungen** | Integrationen, MCP-Katalog, Kanäle, Discovery-Vorschläge, Claude-Konto & Kontingent |
| **🖥️ Arbeitsplatz** | Zum Zuschauen: Dateien im Zuhause ansehen, im **Terminal** live mitverfolgen, welche Befehle der Agent ausführt (die letzten 50, mit Ausgabe und Exit-Code), unter **Desktop** sehen, was sein Browser gerade zeigt (Adresse, Titel und Bildschirmfoto nach jedem Schritt), und unter **Wächter** alles, was nebenher läuft (die Wächter von Jarv-OS mit dem Herzschlag, dazu Helfer und Prozesse, siehe unten). Im **erweiterten Modus** (siehe unten) Dateien selbst bearbeiten, anlegen und löschen. Eine eigene Shell gibt es bewusst nicht, auch nicht im erweiterten Modus: Damit ließe sich zu leicht etwas kaputt machen, und alles soll über den Agenten auf den Wegen von Jarv-OS laufen. Später ein Live-Stream des Desktops mit Übernehmen-Modus, Werkbänke als Kacheln, Snapshots, Übernehmen-Modus |
| **📁 Dateien** | `~/Dokumente` mit Vorschau, Upload, Teilen |

## Hintergrundarbeit und Gedanken sichtbar machen

Alles, was der Agent im Hintergrund tut, soll man sehen können, ohne danach suchen zu müssen.

### Hintergrundarbeit im Arbeitsplatz

Hintergrundarbeit hat einen **eigenen Ort**: den Reiter **Wächter** im Arbeitsplatz, in den Apps als eigener Bildschirm. Der Chat bleibt frei davon; was für die Person zählt (etwa „Outlook-Anmeldung abschließen“), steht als Aufgabe im [Plan](#der-plan-aufgaben-im-chat), mit einem Symbol, wer gerade daran arbeitet.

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
│   ✓ 💓 Herzschlag 13:30 still    │                                       │
│   ✓ ⏰ Morgenbriefing 07:00      │                                       │
└──────────────────────────────────────────────────────────────────────────┘
```

- **Links die Liste**, gruppiert nach *Läuft jetzt* (Helfer, offene Arbeit in Bearbeitung, Wächter, Auslöser-Läufe), *Wartet* (offene Arbeit, die auf etwas wartet) und *Verlauf*.
- **Rechts die Details** zum ausgewählten Eintrag: Auftrag, Fortschritt, Schritte und Tool-Aufrufe live mitlaufend, Gedanken (falls eingeschaltet), Screenshots, Verbrauch. Bei Browser-Arbeit führt **„Live zuschauen“** in die Live-Ansicht.
- **Eingreifen:** pausieren, abbrechen, bei offener Arbeit auch „Weitermachen“. Wird abgebrochen, erfährt der Hauptagent davon und erwähnt es nicht weiter als offen.

**Umgesetzt (erste Stufe):** Der Reiter **Wächter** im Arbeitsplatz hat zwei Teile:

- **Wächter von Jarv-OS** stehen oben und immer da, auch wenn sie gerade nicht laufen: Lern-Wächter (nach jeder Antwort), Synchronitäts-Wächter (jede Stunde), Herzschlag (alle 30 Minuten) und Ereignis-Wächter (alle 5 Minuten, prüft das Neue der verbundenen Konten). Jeder zeigt Takt, Zustand (bereit, läuft, fehlgeschlagen) und wann er zuletzt lief; aufgeklappt das Ergebnis des letzten Durchgangs, etwa was der Lern-Wächter abgelegt oder welche Abweichungen der Synchronitäts-Wächter bemerkt hat. Im erweiterten Modus stellt man dort ein, wie oft Herzschlag und Synchronitäts-Wächter laufen (15, 30, 60 oder 120 Minuten), und beim Ereignis-Wächter die Eigeninitiative (niedrig, mittel, hoch, siehe [Kapitel 4](04-proaktivitaet.md#verbindungen-und-ereignis-wächter)).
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

- **Aufbau:** Seitenleiste mit Navigation und Gesprächsliste am Desktop; oben das Wesen mit Namen und daneben einem Statuspunkt, der seinem Zustand folgt (grün wach, pulsierend im Akzent bei der Arbeit, gelb wartet auf dich, grau schläft, rot besorgt oder ohne Verbindung). Gefühle zeigt das Wesen nur durch seine Bewegung, nicht als Text; auf dem Handy Kopfzeile, untere Navigation und die Gespräche in einer Schublade. Adressen per Hash (`#chat/<id>`, `#skills/library/<name>`, `#settings/<bereich>`), damit Zurück und Lesezeichen funktionieren. Gebaut aus shadcn/ui-Bausteinen (Radix + Tailwind CSS); Farben und Akzent kommen aus `@jarvos/theme`.
- **Chat:** der Chat und die Projekte je Person (Projekte anlegen, umbenennen, löschen; Titel automatisch aus der ersten Nachricht; Vorschläge des Agenten als Karte zum Annehmen). Antworten werden live gestreamt und als Markdown dargestellt (Tabellen, Code mit Kopieren-Knopf, Checklisten, Links). Während der Arbeit zeigt die Antwort, welche Werkzeuge der Agent benutzt. Objekte, die er anlegt oder ändert, erscheinen als **lebende Widgets** (Aufgaben, Projekt-Vorschlag, Freigabe) direkt unter der Antwort und lassen sich dort bedienen. Bietet er Antwortmöglichkeiten an, erscheinen sie als Knöpfe. Stoppen, Wiederholen, Kopieren, Tagestrenner, Vorschläge im leeren Gespräch, „Nach unten“-Knopf. Enter sendet, Umschalt+Enter macht eine neue Zeile.
- **Kontingent aufgebraucht:** Meldet Claude, dass das Kontingent des Abos erschöpft ist, zeigt der Chat über dem Eingabefeld ein Banner mit der Uhrzeit, zu der es weitergeht; eine abgebrochene Antwort sagt dasselbe. Der Core merkt sich das Limit aus den Meldungen von Claude Code (`limit` im Zustand des Kontos) und hebt es mit der Rücksetzzeit oder dem nächsten erfolgreichen Lauf auf. Wartet Claude Code selbst auf die Rücksetzung, läuft die Antwort danach von allein weiter.
- **Plan:** Listen-Symbol im Kopf des Chats mit der Zahl offener Aufgaben, Vollbildseite mit offenen und zuletzt erledigten Aufgaben; jede klappt auf zu Bezeichnung und Inhalt (siehe [Der Plan](#der-plan-aufgaben-im-chat)).
- **Gedächtnis:** Charakter (gemeinsam) und „Über dich“ (das Nutzerwissen der angemeldeten Person) bearbeiten (Zeichenzähler, Speichern mit Strg+S), das gemeinsame Journal (je Eintrag Bild, Titel, Zusammenfassung und Ausgang, wenn etwas nicht fertig wurde) mit Volltextsuche auch im Wortlaut (Ausschnitte um die Fundstelle, Link zurück ins Gespräch) und Nachladen älterer Einträge.
- **Claude verbinden:** Ohne funktionierenden Zugang zeigt das leere Gespräch statt der Vorschläge eine Karte zum Verbinden: „Mit Claude anmelden“ holt einen Anmelde-Link, danach führen zwei nummerierte Schritte durch die Anmeldung (Claude öffnen oder Link kopieren, Code einfügen); darunter der Weg, ein Token von einem anderen Rechner einzufügen. In den Einstellungen: Zustand (verbunden, nicht geprüft, abgelehnt), letzte erfolgreiche Anfrage, erneut prüfen, neu anmelden, trennen. Darunter die **Kontingente** des Abos als Balken: aktuelle Sitzung (5 Stunden), diese Woche und die Wochenfenster einzelner Modelle, jeweils mit der Zeit, zu der sie wieder frei werden; ab 80 % gelb, voll rot. Der Core fragt sie bei Claude Code ab (`account.usage`). Das SDK bietet dafür nur eine ausdrücklich experimentelle Abfrage; sie ist an einer Stelle gekapselt und hat ein Zeitlimit. Nennt Claude keine Zahlen, bleibt der Bereich weg.
- **Anmeldung:** Beim ersten Öffnen legt man das erste Konto an (Benutzername und Passwort), danach meldet sich jedes Gerät mit einem Konto an (siehe [Zugang zur Oberfläche](06-sicherheit-und-vertrauen.md#zugang-zur-oberfläche)). Wird ein Gerät abgemeldet, wechselt es sofort zur Anmeldung.
- **Auslöser:** Drei Abschnitte nach dem Anlass: Zeit, Skript und Webhook. Jeder Auslöser ist eine zugeklappte Zeile mit Titel, seinem Anlass („Mo, Di, Mi um 07:00“, der Befehl, „Bei jedem Aufruf“), einer Zeile Zustand, Schalter und Löschen; aufgeklappt zeigt er die Einzelheiten zum Anlass (etwa die Webhook-Adresse mit Schlüssel zum Kopieren) und seinen Ablauf als Code, ein Fehler bleibt immer sichtbar. Anlegen geht im erweiterten Modus auch hier: Name, Anlass (einmal, täglich an Wochentagen oder im Abstand; ein Befehl; beim Webhook nichts weiter) und der Ablauf, vorbelegt mit einem `jarvos-prompt`-Aufruf. Im empfohlenen Modus bittet man das Wesen im Chat darum. Der Herzschlag steht nicht hier, sondern bei den Wächtern im Arbeitsplatz. Weckt ein Ereignis den Agenten, steht im Chat eine kleine, aufklappbare Ereigniskarte über seiner Antwort.
- **Einstellungen** mit Untermenü, jeder Bereich hat eine eigene Seite: Über dich (Vorname, Nachname, Geburtstag mit Countdown, Wohnort per Adresssuche oder Tipp auf die Karte; Karte und Suche von OpenStreetMap laden erst nach Zustimmung, nachts mit abgedunkelten Kacheln), Wesen (Name, Farbe, Baukasten, Stimme), Darstellung und Sprache, Claude-Konto (mit Kontingenten und, im erweiterten Modus, den Modellen), Personen (alle Konten mit Rolle, eigenes Konto löschen; für Administratoren Person hinzufügen, Rolle ändern, Einladungslink, Werkseinstellungen), Zugang (angemeldete Geräte des eigenen Kontos, Passwort ändern), Tresor (eigene Passwörter mit letzter Nutzung durch den Agenten, zeigen, kopieren, ändern, löschen, siehe [Kapitel 6](06-sicherheit-und-vertrauen.md#tresor)), Apps koppeln (QR-Code, Zustand des Projekt-Servers), Mitteilungen auf diesem Gerät, Diktat und Vorlesen, Zeit (Zeitzone), Umzug (Text für den bisherigen Assistenten und seine Antwort, siehe [Kapitel 3](03-agent-und-wissen.md#umzug-von-einem-früheren-assistenten)), Freigaben (nur im erweiterten Modus: Modus für Befehle mit Warnung bei „Alles frei“, erteilte Freigaben zum Zurücknehmen, siehe [Kapitel 6](06-sicherheit-und-vertrauen.md#freigabe-von-befehlen)). Am Desktop steht das Menü links neben dem Bereich, auf dem Handy ist es eine eigene Liste mit Zurück-Knopf in jedem Bereich.

### Empfohlener und erweiterter Modus

Jarv-OS soll sich nicht verstellen lassen, wenn man nur damit leben will. Darum gibt es einen Schalter **Bedienung** für den ganzen Haushalt: Die erste Person wählt ihn im Onboarding beim Schritt „Darstellung“, später steht er unter „Darstellung und Sprache“. Wer auf „Erweitert“ umschaltet, bestätigt erst einen Hinweis: Jarv-OS ist „Tinker-free, yet powerful“, und eigene Einstellungen können vom gedachten Erlebnis abweichen.

| | Empfohlen (Standard) | Erweitert |
|---|---|---|
| **Freigaben** | fest auf „nur gefährliche“, Bereich ausgeblendet | frei wählbar |
| **Wer zuhört und vorliest** | Jarv-OS (Whisper und Piper) | Jarv-OS oder dieses Gerät |
| **Arbeitsplatz** | zuschauen: Dateien ansehen, Terminal mitlesen | Dateien bearbeiten, anlegen, löschen |
| **Skills** | lesen; Jarv pflegt sie selbst | anlegen, bearbeiten, löschen |
| **Herzschlag** | alle 30 Minuten | alle 15, 30, 60 oder 120 Minuten |
| **Synchronitäts-Wächter** | jede Stunde | alle 15, 30, 60 oder 120 Minuten |
| **Eigeninitiative** | mittel | niedrig, mittel oder hoch |
| **Meldungen des Ereignis-Wächters** | sofort (höchstens alle 15 Minuten, dazwischen gesammelt) | sofort oder gebündelt um 07:30 und 18:00 Uhr |
| **Modelle** | Opus für den Hauptagenten, Sonnet für Helfer, Haiku für Wächter | je Rolle Opus, Sonnet oder Haiku |

Vorlieben bleiben in beiden Modi sichtbar: Mitteilungen, Antworten vorlesen, Darstellung, Sprache, Wesen, Profil, Personen, Zugang und Apps. Die Werte des erweiterten Modus bleiben gespeichert; der Core wendet im empfohlenen Modus nur die Empfehlung an (`effectiveSettings` in `packages/schema`), und beim Zurückschalten gilt wieder, was eingestellt war.

### iOS- und Android-Apps
Gemeinsame Codebasis mit React Native/Expo in `apps/mobile`, komplett nativ. Sync-Client, Gesprächs- und Mitteilungshelfer (`@jarvos/sdk`), Übersetzungen (`@jarvos/i18n`), Farben (`@jarvos/theme`) und Tunnel (`@jarvos/tunnel`) sind dieselben Pakete wie in der Web-GUI.

**Umgesetzt** (iOS, Phase 0):

- **Koppeln:** QR-Code aus „Apps koppeln“ mit der Kamera scannen, den Link einfügen oder ihn auf dem Handy antippen (`jarvos://pair?…`). Die App holt sich dafür ein eigenes Sitzungs-Token und legt es mit dem Geräteschlüssel in der Schlüsselbund-Ablage des Handys ab. Entkoppeln löscht beides.
- **Weg zum Gerät:** Beim Start und jedes Mal, wenn die App nach vorne kommt, prüft sie, ob das Gerät im Heimnetz antwortet. Wenn ja, redet sie direkt mit ihm, sonst durch den verschlüsselten Tunnel über den Projekt-Server. Die Kopfzeile zeigt, welcher Weg gerade gilt.
- **Chat** mit dem zuletzt aktiven Gespräch, Antworten erscheinen live; **Aufgaben** anlegen und abhaken; **Einstellungen** mit Verbindung, Mitteilungen und Entkoppeln. Farben folgen dem Wesen, Hell und Dunkel folgen dem Handy, die Sprache der Systemsprache.
- **Mitteilungen ohne Apple-Pushes:** Die App fragt beim Öffnen und im Hintergrundabruf von iOS (frühestens alle 15 Minuten, wann genau, entscheidet iOS) nach Nachrichten, mit denen [Jarv sich gemeldet hat](#jarv-meldet-sich), und zeigt sie als Mitteilungen des Handys; ein Tipp öffnet den Chat.
- **Installation über SideStore:** Die CI baut die App unsigniert als `Jarv-OS.ipa` (Workflow `iOS-App`); SideStore signiert sie beim Installieren mit der eigenen Apple-ID. Gibt es zur Version in `apps/mobile/app.json` noch kein Release, legt die CI es an (Tag `v<Version>`) und hängt `.ipa` und SideStore-Quelle an (`sidestore-source.json`, erzeugt von `scripts/sidestore_source.py`). SideStore findet die Quelle immer unter `releases/latest/download/sidestore-source.json`; ein Update gibt es, sobald die Version steigt. Die Push-Berechtigung wird beim Bauen entfernt, weil SideStore sie nicht signieren kann.

**Geplant:**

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

**Zuhause im WLAN** finden sich App und Gerät direkt (mDNS, `jarv-os.local`). Dafür braucht es nichts.

**Unterwegs** muss das Handy das Gerät zuhause erreichen, das meist hinter einem Router ohne Portfreigabe sitzt, oft sogar hinter Carrier-NAT. Dafür gibt es **einen kleinen Server des Projekts**, und zwar **ohne Tunnel**:

```
 📱 App ──── verschlüsselt ───► ☁️ Jarv-OS-Server ◄─── ausgehende Verbindung ─── 🏠 Jarv-OS
                                (reicht nur weiter,
                                 kann nichts lesen)
```

- **Das Gerät hält eine ausgehende Verbindung** (WebSocket) zum Projekt-Server. Keine Portfreigabe, kein DynDNS, keine Domain, funktioniert auch hinter Carrier-NAT. Beim Verbinden weist es sich mit seinem Schlüssel aus (Ed25519, unterschreibt eine Herausforderung); seine Kennung beim Server ist ein Hash dieses Schlüssels. Fällt die Verbindung, versucht es das Gerät mit wachsendem Abstand erneut.
- **Die App spricht unterwegs mit dem Server**, der die Nachrichten an das Gerät weiterreicht. Zuhause im WLAN redet die App direkt mit dem Gerät.
- **Kopplung per QR-Code** in den Einstellungen unter „Apps koppeln“: Der QR-Code enthält den öffentlichen Schlüssel des Geräts, einen Einmal-Code (zehn Minuten gültig), die Adresse im Heimnetz und die des Projekt-Servers. Gegen den Code bekommt die App ein Sitzungs-Token, ohne Passwort; im Heimnetz über `/auth/pair`, unterwegs durch den Tunnel.
- **Ende-zu-Ende-verschlüsselt:** Jede Verbindung der App beginnt mit einem Handschlag. Aus zwei X25519-Werten (flüchtiger Schlüssel der App gegen den Geräteschlüssel und gegen einen flüchtigen des Geräts) entsteht je Richtung ein ChaCha20-Poly1305-Schlüssel. Weil die App den Geräteschlüssel aus dem QR-Code kennt, kann sich niemand dazwischenschalten, auch nicht der Server; alte Mitschnitte bleiben unlesbar, selbst wenn der Geräteschlüssel später bekannt würde. Im Tunnel meldet sich die App mit ihrem Token beim normalen Sync an, als säße sie im Heimnetz; der Tunnel verhält sich für den Sync-Client (`@jarvos/sdk`) wie ein WebSocket, Web-GUI und App teilen also denselben Client. Der Server sieht nur Bytes und speichert nichts.
- **Mitteilungen unterwegs:** Die iOS-App kommt über SideStore aufs Handy und kann deshalb keine Pushes von Apple empfangen. Sie holt [neue Meldungen](#jarv-meldet-sich) beim Öffnen und im Hintergrundabruf über denselben Weg und zeigt sie als Mitteilungen des Handys.
- **Derselbe Server** soll später auch den [Katalog](03-agent-und-wissen.md#skills-teilen-der-eigene-katalog) beherbergen.

Technisch ist der Projekt-Server das Paket `relay/` (ein Container, Betrieb siehe [relay/README.md](../relay/README.md)); Schlüssel, Handschlag und Protokoll liegen in `@jarvos/tunnel` und werden von Core, Server und App gemeinsam genutzt.

**Warum kein Tunnel?** Ein Tunnel (direkte Verbindung per Hole Punching, z. B. iroh) hätte nur Bandbreite gespart. Die ist bei Chat-Nachrichten, Objekt-Änderungen und Sprache aber gering. Ein einfacher Weiterleitungs-Server ist deutlich leichter zu bauen und zu betreiben. Nur große Datenströme (Live-Ansicht des Browsers, große Dateien) fallen dabei ins Gewicht; die Live-Ansicht wird unterwegs deshalb mit niedrigerer Bildrate übertragen.

**Was das kostet:** Nur einen kleinen Server (einige Euro im Monat, wächst langsam mit der Nutzerzahl). Das trägt das Projekt; ein Abo ist dafür nicht nötig. Ohne Apple-Pushes braucht es auch kein Apple-Entwicklerkonto.

**Ohne unseren Server:** Den Server-Teil kann man selbst betreiben (Open Source, ein Container). Telegram funktioniert immer, weil der Bot die Verbindung zu Telegram selbst aufbaut.

## Das Wesen (Avatar)

Ein **echtes, 3D-gerendertes Wesen**, das auf Geschehnisse reagiert. Es ist die sichtbare Gestalt des Agenten und wird im Onboarding gemeinsam mit Name und Charakter gestaltet.

### Gestaltung

Das Wesen ist ein **weiches, aufgeblasenes Plüschwesen ohne Mund**: eine runde Silhouette, zwei kleine glänzende Augen, sonst nichts, was menschlich wirkt. Gefühle zeigt es über Augen, Blick und Körper. So bleibt es freundlich und wirkt nie unheimlich.

Das Aussehen wird in den Einstellungen in einem **Baukasten** zusammengestellt und gehört zum Objekt `creature`. Oben steht groß das Wesen, darunter Reiter (Form, Augen, Brille, Extras, Oberfläche) mit **Bild-Kacheln** statt Textknöpfen; der Name jeder Möglichkeit steht als Tooltip und für Screenreader daran. Jede Änderung erscheint sofort an allen Stellen und auf allen Geräten. „Überrasch mich“ würfelt ein stimmiges Aussehen. Unbekannte Werte (etwa aus einer älteren Version) fallen beim Laden auf den Standard zurück.

| Was | Auswahl | im Schema |
|-----|---------|-----------|
| **Farbe** | 15 Farben in der Palette (auch Weiß, Grau, Schwarz) und ein freier Farbwähler, in einer Reihe, die erst am Rand umbricht; daraus entsteht die Akzentfarbe der Oberfläche. Iris und Stoffe (Mützen, Schal) nehmen die Gegenfarbe, auf sehr dunklem Fell werden die Augen hell | `color` |
| **Form** | Kugel, Kissen, Bohne, Tropfen, Dreieck, Herz, Wolke, Blüte, Stern, Bär, Katze, Hase | `shape` |
| **Augen** | Bohnen, Pünktchen, Kulleraugen, funkelnd mit farbiger Iris, Wackelaugen, mit Wimpern, verschlafen, weit auseinander, Sterne | `eyes` |
| **Brille** | keine, rund, eckig, Sonnenbrille, Herzbrille, Sternbrille, Pilotenbrille, Lesebrille, Monokel (mit kräftigem Rahmen) | `glasses` |
| **Oberfläche** | flauschig, zottelig, kurzer Plüsch, glänzend glatt, matt wie Knete | `texture` |
| **Extras** | je eines am Kopf (Mütze, Baskenmütze, Krone, Partyhut, Kopfhörer, Spross, Heiligenschein), an der Seite (Schleife, Blume), am Hals (Schal, Fliege) und im Gesicht (rosige Wangen, Sommersprossen) | `accessories` |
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

In der Web-GUI lebt das Wesen als **Echtzeit-3D-Figur** in der gewählten Form, Farbe und Oberfläche, mit kleinen Augen, auf denen nur ein leiser Schimmer liegt, und ohne Mund. Es schwebt frei, ohne Schatten oder Boden unter sich. Im Chat **wacht es oben über das Gespräch**, groß und mittig, mit seinem Namen darunter; der Verlauf scrollt darunter und läuft oben in einem weichen Verlauf aus. Unter „Darstellung und Sprache“ lässt es sich für jedes Gerät auch **neben das Eingabefeld** setzen, klein und ohne Namen; der Verlauf hat dann mehr Platz. An den einzelnen Nachrichten hängt es nicht. Außerhalb des Chats sitzt es klein in der Seitenleiste, dazu als Vorschau in den Einstellungen. Ab mittlerer Größe schaut es dem Mauszeiger nach, auch während es denkt, arbeitet oder eine Geste macht; nur im Schlaf nicht.

Die Stimmung folgt deterministisch dem Geschehen (im Code mit englischen Namen):

| Stimmung | Wann | Darstellung |
|----------|------|-------------|
| `awake` (wach) | Standard | atmet, blinzelt, Fell weht leicht |
| `listening` (hört zu) | im Eingabefeld steht Text | neigt den Kopf, Augen groß |
| `thinking` (denkt nach) | das Modell denkt nach | Augen wandern nach oben, Denkblasen steigen nacheinander auf |
| `working` (arbeitet) | ein Werkzeug läuft | schmale Augen, die hin und her wandern, gesenkte Brauen, emsiges Wippen |
| `speaking` (spricht) | die Antwort wird geschrieben | der Körper federt im Takt |
| `waiting` (wartet) | Antwortknöpfe offen oder Claude-Konto fehlt | schaut her, wippt |
| `happy` (freut sich) | kurz nach einer fertigen Antwort | Hüpfer, lachende Augen, Funken |
| `worried` (besorgt) | Fehler in der letzten Antwort, keine Verbindung zum Core | kleine Augen, Brauen hoch, Schweißtropfen |
| `sleeping` (schläft) | fünf Minuten ohne Bedienung | Augen zu, tiefer Atem, Zz |

Woran der Agent gerade ist, steht als `phase` (`thinking`, `working`, `writing`) an der laufenden Antwort. Der Core setzt sie aus dem Strom des Modells: Ein Denkblock heißt nachdenken, ein Werkzeugaufruf heißt arbeiten, Text heißt schreiben.

**Gesten** legen sich für knapp zwei Sekunden über die Stimmung und stehen als `gestures` an der Antwort:

| Geste | Wann | Darstellung |
|-------|------|-------------|
| `idea` | eine gute Idee, die Lösung gefunden | Augen groß, kleiner Hüpfer, Glühbirne |
| `nod` | etwas hat geklappt, Zustimmung | nickt mit lachenden Augen |
| `headshake` | verrannt, etwas klappt nicht | schüttelt den Kopf, Augen zugekniffen, Brauen hoch |
| `puzzled` | etwas ist unklar oder überraschend | legt den Kopf schief, Fragezeichen |

Das Modell setzt Gesten mit dem Werkzeug `gesture`, an echten Wendepunkten und möglichst zusammen mit anderen Werkzeugaufrufen. Das Werkzeug erscheint nicht unter den benutzten Werkzeugen der Antwort. Schlägt ein Werkzeug fehl, schüttelt das Wesen von selbst den Kopf. Die Oberfläche spielt nur neue Gesten ab, nacheinander. Stauen sie sich, verfallen die älteren, damit das Wesen nicht hinterherhinkt.

**Weiche Übergänge:** Haltung und fortlaufende Bewegungen einer Stimmung (Wippen beim Warten, Federn beim Sprechen, tiefer Atem im Schlaf) folgen ihrem Ziel weich; beim Wechsel blenden sie ineinander über, statt abzubrechen. Gesten und Freudenhüpfer blenden ein und aus, und begonnene Hüpfer laufen zu Ende. Ein Test hält fest, dass das Wesen an keinem Wechsel springt.

Bei „reduzierter Bewegung“ steht das Wesen still in der Haltung seiner Stimmung, ohne Gesten. Ohne WebGL (oder solange der 3D-Teil lädt) zeigt die Oberfläche eine **gezeichnete 2D-Figur** (SVG) mit demselben Umriss, denselben Stimmungen und Gesten.

### Technik

- **Renderer: three.js (WebGL).** Das Wesen wird **prozedural** aufgebaut, ohne Modelldateien. Jede Form ist ein 2D-Umriss als Abstandsfeld (Kreise, Dreiecke, Herz, weich verschmolzen). Daraus wird ein Kissen aufgeblasen: Wie dick der Körper an einer Stelle ist, hängt vom (weichgezeichneten) Abstand zum Rand ab, so wölben sich auch Ohren rund und ohne Falten. Derselbe Umriss zeichnet die 2D-Figur und die Kacheln im Baukasten. Die Stimmungen sind Haltungen, zwischen denen weich überblendet wird, plus Augen, Lider, Brauen, Blickrichtung und kleine Effekte (Denkblasen, Funken, Zz).
- **Fell:** Echtzeit-Fell mit **Shell-Texturing**: eine deckende Haut und bis zu 36 durchscheinende Schichten darüber (auf Touch-Geräten höchstens 24), als Instanzen in einem Aufruf gezeichnet. Ein Shader formt daraus einzelne Härchen, die sich mit Schwerkraft und Wind biegen. Kleine Figuren bekommen weniger Schichten.
- **Ein Renderer für alle Figuren auf der Seite:** Ein gemeinsamer WebGL-Kontext zeichnet jedes sichtbare Wesen nacheinander und kopiert das Bild in dessen eigenes Canvas. So reichen auch viele Wesen im Verlauf für einen einzigen Kontext. Ein Wesen, das neu erscheint (etwa beim Wechsel der Seite), zeichnet er sofort beim Einfügen, noch vor dem ersten Bild; so blinkt es nicht.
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
- **Ausgesperrt?** Nach der Einrichtung steht daneben ein zweiter QR-Code mit einer Einladung für ein Administratorkonto. Sie gilt 15 Minuten, liegt nur im Speicher und wird ab der Hälfte ihrer Zeit ersetzt; der Bildschirm holt sich jede Minute den neuesten Stand.
- **Nur am Gerät:** Den Inhalt (`GET /device`) beantwortet der Core nur für Anfragen von `127.0.0.1` bzw. `::1`, denn wer den Bildschirm sieht, steht vor dem Gerät. Von anderswo zeigt die Seite nur einen Hinweis. Im Docker-Betrieb mit veröffentlichtem Port kommen Anfragen nicht von dort; der Bildschirm ist für Geräte gedacht, auf denen Jarv-OS direkt läuft.

## Onboarding (Ziel: unter 10 Minuten)

Wer ein Konto anlegt (die erste Person beim ersten Öffnen, alle weiteren unter „Personen“ oder über einen Einladungslink), landet nach der Anmeldung einmal im **Onboarding**. Jarv-OS merkt sich pro Konto, ob es abgeschlossen ist; der aktuelle Schritt bleibt im Browser gespeichert, ein Neuladen fängt also nicht von vorn an. Das Wesen steht über jedem Schritt, bleibt an seinem Platz und **dreht Kopf und Blick zum Mauszeiger** (bei „Bewegung reduzieren“ still).

1. **Begrüßung:** Das Wesen stellt sich mit seinem Namen vor.
2. **Aussehen der Oberfläche:** Dunkel/Hell und Sprache; für die erste Person auch die Bedienung (empfohlen oder erweitert).
3. **Erlaubnisse:** Mitteilungen (damit sich Jarv von selbst melden kann) und Mikrofon (fürs Diktat), je mit „Erlauben“; der Browser fragt dann selbst. Was er blockiert oder ohne HTTPS nicht erlaubt, steht mit Hinweis daneben. Die Kamera fragen die Apps, sobald es Funktionen dafür gibt.
4. **Mit Claude verbinden:** nur, wenn noch kein Claude-Konto verbunden ist; per Knopf oder später.
5. **Wie soll ich aussehen?** Name und Aussehen des Wesens im Baukasten, mit „Überrasch mich“.
6. **Lass uns kennenlernen (Hatching):** das erste echte Gespräch mit dem Agenten, wie das „Hatching“ bei OpenClaw. Das Wesen eröffnet selbst und arbeitet für sich eine **Agenda** ab, die die Person nicht sieht: wie es die Person nennen soll, Geburtstag und Wohnort (einmal leicht gefragt; wer nicht möchte, muss nicht), was sie ausmacht, wobei es helfen soll, und mit der ersten Person auch wer es selbst sein soll (du/Sie, Ton, Ausführlichkeit, Emojis, Eigenheiten). Schweift das Gespräch ab, lenkt es sanft zum nächsten offenen Punkt zurück. Was es lernt, schreibt es selbst ins Nutzerwissen und in den Charakter und hakt den Punkt dann ab (Werkzeug `check_hatching_topic`; die Punkte stehen am Hatching-Ereignis). Vor- und Nachnamen, Geburtstag und Wohnort schreibt er mit `update_profile` ins Profil unter „Über dich“, eine gewünschte Anrede ins Nutzerwissen. Sind alle abgehakt, schließt es mit ein, zwei Sätzen ab, das Eingabefeld weicht einem Abschluss („Wir kennen uns jetzt“) und es bleibt nur „Weiter“; vorher lässt sich der Schritt mit „Später“ überspringen. Die Person antwortet durchgehend frei im Eingabefeld; Antwortknöpfe gibt es hier nicht. Das Gespräch ist der Anfang des Chats und läuft dort weiter. Ohne Claude-Verbindung beginnt das Kennenlernen von selbst, sobald der Chat mit Verbindung zum ersten Mal leer geöffnet wird.
7. **Zeit:** Zeitzone.
8. **Alles bereit:** Vier Karten erklären die Zusammenarbeit (Chat, Projekte, Aufgaben als Plan, Gedächtnis), dann geht es in den Chat.

Wesen und Zeit gelten für alle im Haushalt. Diese Schritte sieht deshalb nur die **erste Person**; wer später dazukommt, richtet die Oberfläche ein und lernt das Wesen kennen, dessen Charakter dann schon steht.

Im fertigen OS kommen davor das Flashen bzw. Starten der VM (danach `jarv-os.local` öffnen) und danach Schritte für gefundene Dienste (Discovery-Karten für Home Assistant, NAS …), das Koppeln der App per QR-Code, Telegram und die Wahl der Stimme mit Hörprobe.
