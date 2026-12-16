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
- **Konflikte:** optimistisch mit `rev`, Merge auf Feldebene. Für gemeinsam bearbeitete Listen und Texte später ggf. CRDT (Yjs).
- **Offline** in den Apps: lokaler Cache + Event-Replay ab der letzten bekannten Revision

### Widgets referenzieren Objekte

Ein Widget im Chat ist **kein eingefrorenes Bild**, sondern eine Ansicht auf Objekte:

```json
{ "kind": "widget", "component": "checklist", "bind": { "object": "list:einkauf" }, "props": { "groupBy": "aisle" } }
```

Hakt der Nutzer „Milch“ in der Listen-Ansicht ab, ist es sofort im Chat-Widget, auf dem Handy-Homescreen **und für den Agenten** abgehakt. Fragt der Nutzer in Telegram „Was steht noch auf der Einkaufsliste?“, liest der Agent dasselbe Objekt und antwortet als Text.

## Kanäle: getrennte Gespräche, gemeinsames Gedächtnis

**Grundsatz:** Der Agent verhält sich wie ein echter Assistent. Er **antwortet dort, wo er gefragt wird**, und versucht nicht, alle Kanäle gleich zu halten. Aber er hat überall **dasselbe Gedächtnis und denselben Stand der Dinge**.

| Was | Pro Kanal getrennt | Überall gemeinsam |
|-----|:------------------:|:-----------------:|
| Gesprächsverlauf | ✅ | |
| Art der Darstellung (Widgets vs. Text) | ✅ | |
| Charakter, Nutzer, Journal, Notizbuch | | ✅ |
| Aufgaben, Listen, Automationen, Anliegen (Objekte) | | ✅ |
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

## Generative UI in Web und Apps

In der eigenen Web-GUI und den Apps arbeitet der Chat **reichhaltig**, ähnlich wie ChatGPT. Dröger Text wird durch kleine UI-Elemente lebendig. Es gibt zwei Ebenen:

### 1. Inline-Elemente (im Fließtext)

Kleine, antippbare Elemente mitten im Satz:

> Dein Termin mit **[📅 Frau Kaya · Do 14:00]** ist bestätigt. Die Bahn **[🚆 RE 5 · +12 min]** fährt ab **[📍 Hbf, Gl. 4]**. Ich habe **[✅ Unterlagen mitnehmen]** auf deine Liste gesetzt und **[💡 Wohnzimmer]** gedimmt.

| Element | Darstellung | Antippen öffnet |
|---------|-------------|-----------------|
| Termin, Person, Ort | Chip mit Icon | Detail-Popover, Kalender, Karte |
| Aufgabe, Listeneintrag | Chip mit Häkchen | direkt abhakbar |
| Gerät (HA-Entität) | Chip mit Zustand | Mini-Steuerung (Schalter, Dimmer) |
| Datei, Link | Chip mit Vorschau | Vorschau |
| Preis, Zahl, Status | farbige Plakette | – |
| Skill, Werkzeug, Erinnerung | dezenter Chip „📘 benutzt: Zählerstand melden“ | Detail |

### 2. Block-Widgets (zwischen Absätzen)

| Gruppe | Komponenten |
|--------|-------------|
| **Struktur** | Callout, Zitat, Akkordeon, Tabs, Schritt-für-Schritt |
| **Sammlungen** | Liste, Checkliste, Tabelle, Kachel-Galerie, Karussell, Kanban |
| **Daten** | Kennzahl, Diagramm, Fortschritt, Zeitleiste, Kalender-Ausschnitt, Wetter |
| **Medien** | Bild, Bildvergleich, Video, Audio, PDF-Vorschau, Datei-Karte |
| **Orte** | Karte mit Pins, Route |
| **Interaktion** | Knöpfe, Vorschlags-Chips („Weitere Ideen?“), Formular, Auswahl, Slider, Datum/Zeit, Freigabe-Karte |
| **System-Objekte** | Aufgabe, Liste, Trigger, Beobachter, Skill, Lernvorschlag, Subagent-Lauf (live), Live-Browser-Vorschau, Code/Diff |
| **Integrationen** | HA-Entität, HA-Raum, Kamera-Snapshot; erweiterbar über Widget-Packs |

**Regeln:**

- **Aus einem Katalog, nicht frei erfunden.** Der Agent erzeugt typisierte Komponenten, kein freies HTML. Das ist sicher, sieht konsistent aus und läuft nativ in den Apps.
- **Aktionen sind Tool-Aufrufe.** „Als bezahlt markieren“ ist intern `task.update({id, done:true})` und wird ohne LLM ausgeführt. Knöpfe, die Denken erfordern („Finde Alternativen“), schicken eine strukturierte Nachricht an den Agenten.
- **Streaming:** Widgets erscheinen mit Platzhaltern und füllen sich.
- **Proaktive Widgets:** Der Agent kann Widgets ohne Chat in den Feed oder die Heute-Ansicht legen und fortschreiben (z. B. „Paketverfolgung“).
- **Sprachfassung:** Jede Komponente hat eine Text- bzw. Vorlesefassung (für Sprache, Benachrichtigungen, Screenreader).
- **Eval-Ziel:** Der Agent soll Widgets *großzügig* einsetzen, aber nicht als Selbstzweck. Eine Ja/Nein-Antwort braucht keine Karte.

**Standards:** Intern ein eigener, schlanker Katalog. Nach außen Unterstützung für **MCP-Apps** (UI-Ressourcen von Drittanbieter-MCP-Servern, sandboxed), damit externe Werkzeuge eigene Oberflächen mitbringen können.

## Sprache: zuhören und vorlesen

Spracheingabe und Vorlesen sind **fester Teil des OS**, kein Add-on.

### Bausteine

| Baustein | Standard | Alternative |
|----------|----------|-------------|
| **Spracherkennung (STT)** | **lokal auf dem Gerät** mit Whisper (`faster-whisper` bzw. `whisper.cpp`), Modellgröße je nach Hardware | in den Apps optional die Spracherkennung des Telefons (schneller, Streaming) |
| **Sprachausgabe (TTS)** | **lokal** mit Piper (gute deutsche Stimmen, läuft flott auch auf dem Pi 5) | später hochwertigere neuronale Stimmen, lokal oder als Cloud-Option |
| **Sprachaktivität** | VAD (z. B. Silero) für automatisches Satzende | Push-to-Talk |

Lokal als Standard bedeutet: kein zusätzliches Konto, keine Kosten, keine Bastelei, und Audio verlässt das Haus nicht. Die Stimme gehört zum **Charakter** und wird im Onboarding mit ausgewählt.

### Wo Sprache auftaucht

- **Web & Apps:** Mikrofon-Knopf im Chat (Diktat) und ein **Gesprächsmodus** (freihändig, Wesen im Vollbild, Antwort wird gestreamt vorgelesen, sobald der erste Satz steht)
- **Vorlesen-Knopf** an jeder Antwort; optional „Antworten immer vorlesen“
- **Telegram:** Sprachnachrichten werden transkribiert. Wer per Sprachnachricht fragt, bekommt optional eine Sprachnachricht zurück (einstellbar).
- **Später:** Sprach-Satelliten im Haus, z. B. kompatibel zum **Wyoming-Protokoll** von Home Assistant, damit vorhandene HA-Voice-Hardware mit Jarv-OS sprechen kann

### Gesprochene Antworten

Im Sprachmodus bekommt der Agent das Kanalprofil „Sprache“: kurze Sätze, keine Listen mit 10 Punkten, Zahlen ausgeschrieben. Widgets erscheinen parallel auf dem Bildschirm, vorgelesen wird nur die Sprachfassung („Ich hab dir drei Fahrräder rausgesucht, das günstigste kostet 95 Euro.“).

## Ansichten der Web-GUI (und Apps)

```
┌─────────────────────────────────────────────────────────────────────┐
│ [🫧 Nova · arbeitet…]                          🎙️  🔔 3   ⚙️   👤  │
├───────────────┬─────────────────────────────────────────────────────┤
│ 🏠 Heute       │                                                     │
│ 💬 Chat        │   Hauptbereich                                      │
│ ⚡ Aktivität   │                                                     │
│ ✅ Aufgaben    │                                                     │
│ 📋 Listen      │                                                     │
│ ⏰ Automationen│                                                     │
│ 🧰 Fähigkeiten │   (Skills · Werkzeuge)                              │
│ 🧠 Gedächtnis  │   (Charakter · Nutzer · Journal · Notizbuch)        │
│ 🔌 Verbindungen│                                                     │
│ 🖥️ Arbeitsplatz│                                                     │
│ 📁 Dateien     │                                                     │
└───────────────┴─────────────────────────────────────────────────────┘
```

| Ansicht | Zweck |
|---------|-------|
| **🏠 Heute** | Begrüßung durch das Wesen, „Was Nova beschäftigt“ (Anliegen), Termine und Aufgaben, laufende Aktivitäten, angepinnte Widgets |
| **💬 Chat** | Gespräche in Web/App (Telegram-Verläufe sind lesbar, aber getrennt), Widgets, Anhänge, Sprache. Optionales Kontext-Panel: welche Skills, Werkzeuge und Notizen benutzt wurden |
| **⚡ Aktivität** | Live-Baum aller Läufe (Hauptagent, Subagenten, Trigger) mit Tool-Aufrufen, Verbrauch, Dauer |
| **✅ Aufgaben / 📋 Listen** | Vollwertige Todo- und Listen-Apps, gemeinsam mit dem Agenten. Aufgaben können ihm zugewiesen werden |
| **⏰ Automationen** | Für Technik-Interessierte: Sinne (Auslöser, Beobachter), gemeinsame Gewohnheiten, grafischer Editor „Wenn … dann …“, Verbrauch pro Auslöser; auch per crontab angelegte Einträge erscheinen hier |
| **🩹 Reparaturen** | Gesundheitscheck der Jarv-OS-Wege mit „Reparieren“-Knopf (siehe [Kapitel 2](02-architektur.md#4-reparieren-statt-verhindern)); nur sichtbar, wenn es etwas gibt |
| **🧰 Fähigkeiten** | Zwei Reiter: **📘 Skills** (Bibliothek, Versionen, Lernvorschläge) und **🔧 Werkzeuge** (native Tools, Integrationen, MCP-Server, Berechtigungen) |
| **🧠 Gedächtnis** | Charakter bearbeiten, Nutzer (durchsuchbare Einträge), Journal (Chronik über alle Kanäle), Notizbuch (Datei-Browser) |
| **🔌 Verbindungen** | Integrationen, MCP-Katalog, Kanäle, Discovery-Vorschläge, Claude-Konto & Kontingent |
| **🖥️ Arbeitsplatz** | Live-Stream von Desktop/Browser im Zuhause, Werkbänke als Kacheln, Snapshots, Übernehmen-Modus |
| **📁 Dateien** | `~/Dokumente` mit Vorschau, Upload, Teilen |

## Clients

### Web-GUI
Hauptoberfläche unter `http://jarv-os.local` und über Fernzugriff; als **PWA** installierbar.

### iOS- und Android-Apps
Gemeinsame Codebasis (React Native/Expo) mit **denselben Widget-Komponenten** wie im Web. Native Extras:

- **Push** mit Aktionen (Freigeben/Ablehnen direkt aus der Benachrichtigung)
- **Homescreen-Widgets:** das Wesen, die Heute-Karte, eine angepinnte Liste
- **Live Activities / Dynamic Island** (iOS) bzw. Laufzeit-Benachrichtigung (Android), solange der Agent arbeitet
- **Teilen-Erweiterung:** „An Nova senden“ aus jeder App
- **Sprache:** Diktat, Gesprächsmodus, Kurzbefehl/Assistent-Taste
- **Kontextquellen** (opt-in): Standort, Fokus-Modus, Kalender des Telefons
- **Kopplung per QR-Code**

### Telegram & weitere Kanäle
Siehe [Kanäle](#kanäle-getrennte-gespräche-gemeinsames-gedächtnis). Jeder Kanal-Account wird einmalig mit dem Nutzer verknüpft (Code im Onboarding). Nachrichten von Unbekannten landen in einer Quarantäne-Ansicht.

### Fernzugriff & Push
- **Fernzugriff** ohne Portfreigabe: integriertes **Tailscale/WireGuard** oder ein optionaler **Relay-Dienst** des Projekts (wie Nabu Casa bei Home Assistant)
- **Push** an iOS/Android braucht einen Push-Gateway-Dienst; Inhalte Ende-zu-Ende-verschlüsselt

## Das Wesen (Avatar)

Ein kleines, personalisiertes Wesen, das auf Geschehnisse reagiert: **Statusanzeige mit Persönlichkeit**.

### Zustandsmaschine (deterministisch, vom Event-Bus gesteuert)

| Zustand | Auslöser | Darstellung (Beispiel) |
|---------|----------|------------------------|
| `schlaeft` | Ruhezeit, lange inaktiv | Augen zu, langsames Atmen |
| `wach` | Standard | blinzelt, schaut sich um |
| `hoert_zu` | Nutzer tippt oder spricht | neigt den Kopf, reagiert auf Lautstärke |
| `denkt` | Modell-Aufruf läuft | Augen wandern, Gedankenblasen |
| `spricht` | Sprachausgabe läuft | Mund/Leuchten synchron zur Audio-Amplitude |
| `arbeitet` | Tools/Subagenten aktiv | Accessoire je nach Werkzeug (🔎 Browser, 🔧 Shell, 🏠 HA); Subagenten als kleine „Helferlein“ |
| `wartet` | Freigabe/Rückfrage offen | schaut den Nutzer an, sanftes Pulsieren |
| `hat_etwas_auf_dem_herzen` | spürbares Anliegen (siehe [Kapitel 4](04-proaktivitaet.md)) | kleine Sprechblase; je drängender, desto deutlicher. Antippen → er erzählt |
| `musse` | ruhige Zeit, Agent räumt auf oder liest sich ein | liest ein Buch, bastelt, döst |
| `freut_sich` | Erfolg, Lob | Hüpfer, Funkeln |
| `besorgt` | Fehler, Reparatur nötig, Kontingent knapp, Warnung | zerknirscht, Farbe nach Schwere |
| `lernt` | neuer Skill / Nutzer-Eintrag | Glühbirne, „Aha“-Moment |

- Das LLM kann **Stimmungs-Hinweise** setzen (`verspielt | ernst`), die Animationsvarianten wählen. Die Grundzustände bleiben deterministisch.
- **Personalisierung** im Onboarding (Form, Farbe, Stimme). Kleine Entwicklung über Zeit, z. B. Accessoires für gelernte Skill-Kategorien.
- **Technik:** Rive-State-Machines, eine Datei für Web, iOS und Android
- **Barrierefreiheit:** Text-Label je Zustand, reduzierte Bewegung wird respektiert

## Onboarding (Ziel: unter 10 Minuten)

1. Image flashen / VM starten → `jarv-os.local` öffnen
2. Sprache, Zeitzone, Admin-Konto (Passkey bevorzugt)
3. **Mit Claude verbinden:** Login mit dem Claude-Konto, Live-Test, Hinweis zum Kontingent
4. **Dein Agent wird geboren:** Name, Wesen gestalten, Stimme wählen (Hörprobe), Charakter (Regler + Freitext)
5. **Über dich** (optional, kurz)
6. **Gefundene Dienste:** Discovery-Karten (Home Assistant, NAS …)
7. **Erreichbarkeit:** App koppeln (QR), Telegram verbinden, bevorzugten Kanal wählen, Fernzugriff
8. **Wie gesprächig?** Ein Regler („Wie sehr soll sich Nova von sich aus melden?“) und Ruhezeiten. Alles Weitere lernt der Agent in der Kennenlernphase.
9. **Erstes Gespräch**, gern per Sprache: Der Agent stellt sich vor und schlägt drei Startideen als Kacheln vor
