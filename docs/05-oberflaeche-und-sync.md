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
| Aufgaben, Listen, Automationen, offene Arbeit (Objekte) | | ✅ |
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
| **System-Objekte** | Aufgabe, Liste, Trigger, Beobachter, Skill, offene Arbeit, Subagent-Lauf (live), Live-Browser-Vorschau, Code/Diff |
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
│ ⚙️ Hintergrund │                                                     │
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
| **🏠 Heute** | Wesen, Nachrichten des Agenten, offene Arbeit, Termine und Aufgaben, angepinnte Widgets |
| **💬 Chat** | Gespräche in Web/App (Telegram-Verläufe sind lesbar, aber getrennt), Widgets, Anhänge, Sprache. Optionales Kontext-Panel: welche Skills, Werkzeuge und Notizen benutzt wurden |
| **⚙️ Hintergrund** | Eigenes Fenster für alles, was im Hintergrund läuft (siehe unten) |
| **✅ Aufgaben / 📋 Listen** | Vollwertige Todo- und Listen-Apps, gemeinsam mit dem Agenten. Aufgaben können ihm zugewiesen werden |
| **⏰ Automationen** | Herzschlag (🔒, nur Verlauf), Zeitpläne und Ereignis-Auslöser als Karten, grafischer Editor „Wenn … dann …“, Verbrauch pro Auslöser |
| **🧰 Fähigkeiten** | Zwei Reiter: **📘 Skills** (Bibliothek, Versionen, was der Lern-Wächter neu angelegt hat) und **🔧 Werkzeuge** (native Tools, Integrationen, MCP-Server, Berechtigungen) |
| **🧠 Gedächtnis** | Charakter bearbeiten, Nutzer (durchsuchbare Einträge), Journal (Chronik über alle Kanäle), Notizbuch (Datei-Browser) |
| **🔌 Verbindungen** | Integrationen, MCP-Katalog, Kanäle, Discovery-Vorschläge, Claude-Konto & Kontingent |
| **🖥️ Arbeitsplatz** | Live-Stream von Desktop/Browser im Zuhause, Werkbänke als Kacheln, Snapshots, Übernehmen-Modus |
| **📁 Dateien** | `~/Dokumente` mit Vorschau, Upload, Teilen |

## Hintergrundarbeit und Gedanken sichtbar machen

Alles, was der Agent im Hintergrund tut, soll man sehen können, ohne danach suchen zu müssen.

### Das Hintergrund-Fenster

Hintergrundarbeit hat ein **eigenes Menü bzw. Fenster** („⚙️ Hintergrund“). Man erreicht es über die Seitenleiste oder ein Symbol mit Zähler oben in der Kopfzeile (z. B. `⚙️ 3`), in den Apps als eigener Bildschirm.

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

- **Links die Liste**, gruppiert nach *Läuft jetzt* (Subagenten, offene Arbeit in Bearbeitung, Wächter, Auslöser-Läufe), *Wartet* (offene Arbeit, die auf etwas wartet) und *Verlauf*.
- **Rechts die Details** zum ausgewählten Eintrag: Auftrag, Fortschritt, Schritte und Tool-Aufrufe live mitlaufend, Gedanken (falls eingeschaltet), Screenshots, Verbrauch. Bei Browser-Arbeit führt **„Live zuschauen“** in die Live-Ansicht.
- **Eingreifen:** pausieren, abbrechen, bei offener Arbeit auch „Weitermachen“. Wird abgebrochen, erfährt der Hauptagent davon und erwähnt es nicht weiter als offen.
- Im Chat bleibt nur ein kleiner Hinweis, z. B. das Symbol mit Zähler. Das Gespräch selbst bleibt aufgeräumt.

In den Apps zeigt zusätzlich die **Live Activity** (iOS) bzw. die Laufzeit-Benachrichtigung (Android), dass gerade gearbeitet wird. Ein Tipp darauf öffnet das Hintergrund-Fenster.

### Gedanken auf Wunsch

Claude kann vor der Antwort „nachdenken“ (Extended Thinking). Jarv-OS zeigt diese Gedanken **auf Wunsch**:

- An jeder Antwort sitzt ein eingeklappter Bereich **„💭 Gedanken“**, der aufklappbar ist. Er erscheint auch in den Details im Hintergrund-Fenster.
- Einstellung: **aus · einklappbar (Standard) · immer offen**
- Die Gedanken kommen so, wie die Claude-API sie liefert. Je nach Modell können das Zusammenfassungen des Denkprozesses sein, nicht der vollständige Wortlaut.
- In Telegram & Co. werden keine Gedanken angezeigt.

### Auch das Wesen zeigt es

Arbeitet der Agent im Hintergrund, zeigt das Wesen den Zustand `arbeitet`, mit kleinen „Helferlein“ für laufende Subagenten.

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

### Verbindung zwischen Jarv-OS und dem Handy

**Zuhause im WLAN** finden sich App und Gerät direkt (mDNS, `jarv-os.local`). Dafür braucht es nichts.

**Unterwegs** muss das Handy das Gerät zuhause erreichen, das meist hinter einem Router ohne Portfreigabe sitzt, oft sogar hinter Carrier-NAT. **Für eine wirklich bastelfreie Lösung kommen wir um einen kleinen Server des Projekts nicht herum**, aus zwei Gründen:

1. **Push-Benachrichtigungen:** Für iOS und Android geht Push zwingend über Apple (APNs) und Google (FCM), und die Schlüssel dafür gehören dem App-Herausgeber, also uns. Ohne eigenen Push-Dienst gibt es keine Push-Nachrichten in unseren Apps.
2. **Vermittlung:** Zwei Geräte hinter NAT finden sich nur mit Hilfe eines erreichbaren Dritten, der sie bekannt macht und notfalls Daten weiterreicht.

Dieser Server kann aber **schlank und blind** sein:

```
 📱 App ──┐                                   ┌── 🏠 Jarv-OS
          │   1. direkt (LAN oder Hole Punching) │
          └──────────────────────────────────────┘
          │                                      │
          └──► ☁️ Jarv-OS Relay ◄────────────────┘   2. Fallback: Relay leitet nur
               (sieht nur verschlüsselte Bytes)        verschlüsselte Pakete weiter
```

- **Kopplung per QR-Code im Onboarding:** Der QR-Code enthält die Geräte-ID, den öffentlichen Schlüssel des Geräts und ein Einmal-Kopplungstoken. Die App scannt ihn, und beide tauschen Schlüssel aus. Ab dann ist jede Verbindung **Ende-zu-Ende-verschlüsselt** zwischen Handy und Gerät.
- **Das Gerät hält eine ausgehende Verbindung** zum Relay. Keine Portfreigabe, kein DynDNS, keine Domain, und es funktioniert auch hinter Carrier-NAT.
- **Erst direkt, dann Relay:** Die App versucht zuerst die direkte Verbindung (im LAN sowieso, unterwegs per Hole Punching). Nur wenn das nicht klappt, läuft der Verkehr über das Relay. Das Relay sieht dabei nur verschlüsselte Daten.
- **Push-Inhalte sind ebenfalls verschlüsselt:** Der Push enthält nur einen verschlüsselten Umschlag, den die App auf dem Handy entschlüsselt (iOS: Notification Service Extension).
- **Technische Basis:** nicht selbst erfinden. Kandidaten sind **iroh** (Verbindung per öffentlichem Schlüssel, Hole Punching, Relay-Fallback, Relays selbst betreibbar) oder ein **WireGuard/Tailscale-Ansatz mit eigenem Koordinationsserver** (Headscale). Ich würde iroh zuerst prüfen, weil es genau dieses Modell abbildet.

**Ohne unseren Server** geht es auch, dann aber mit etwas Einrichtung (Expertenmodus): eigenes Tailscale-Konto, eigene Domain mit Reverse-Proxy oder eigenes Relay. Telegram funktioniert immer ohne all das, weil der Bot die Verbindung zu Telegram selbst aufbaut.

**Betrieb:** Push und Kopplung sollten kostenlos sein, weil sie wenig kosten. Für den Relay-Verkehr (Bandbreite, z. B. Live-Ansicht des Browsers) bietet sich ein optionales Abo an, wie Nabu Casa bei Home Assistant. Die meisten Verbindungen laufen ohnehin direkt.

## Das Wesen (Avatar)

Ein **echtes, 3D-gerendertes Wesen**, das auf Geschehnisse reagiert. Es ist die sichtbare Gestalt des Agenten und wird im Onboarding gemeinsam mit Name und Charakter gestaltet.

### Gestaltung

| Was | Auswahl (Beispiele) |
|-----|---------------------|
| **Grundform** | einige Spezies/Körperformen (rundlich-knuffig, schlank, vierbeinig, schwebend …) |
| **Oberfläche / Textur** | **Fell** (kurz, lang, flauschig), Plüsch, Samt, Federn, Schuppen, glatt/gummiartig, Stein, leicht leuchtend |
| **Farben & Muster** | Grundfarbe, Zweitfarbe, Muster (Flecken, Streifen, Verlauf) |
| **Gesicht** | Augenform und -farbe, Ohren/Antennen/Hörner |
| **Accessoires** | Kleinigkeiten, die mit der Zeit dazukommen, z. B. für gelernte Skill-Kategorien |
| **Stimme** | passend zum Charakter, siehe Sprache |

### Zustände (deterministisch, vom Event-Bus gesteuert)

| Zustand | Auslöser | Darstellung (Beispiel) |
|---------|----------|------------------------|
| `schlaeft` | Ruhezeit, lange inaktiv | eingerollt, Augen zu, langsames Atmen |
| `wach` | Standard | blinzelt, schaut sich um, Fell bewegt sich leicht |
| `hoert_zu` | Nutzer tippt oder spricht | neigt den Kopf, Ohren hoch, reagiert auf Lautstärke |
| `denkt` | Modell-Aufruf läuft | Blick wandert, Pfote am Kinn |
| `spricht` | Sprachausgabe läuft | Mund synchron zur Sprache (Visemes) |
| `arbeitet` | Hintergrundarbeit läuft | Werkzeug in der Hand je nach Tätigkeit (🔎, 🔧, 🏠); Subagenten als kleine Helferlein |
| `wartet` | Freigabe/Rückfrage offen | schaut den Nutzer direkt an |
| `freut_sich` | Erfolg, Lob | Hüpfer, Fell plustert sich |
| `besorgt` | Fehler, Kontingent knapp | duckt sich, Ohren angelegt |
| `lernt` | Lern-Wächter hat etwas abgelegt | „Aha“-Geste |

Das LLM kann Stimmungs-Hinweise setzen (`verspielt | ernst`), die Animationsvarianten auswählen. Die Grundzustände bleiben deterministisch.

### Technik

- **Format:** ein glTF-2.0-Modell je Grundform mit Skelett-Animationen je Zustand und Blendshapes für Gesicht und Mund. Texturen und Materialien sind austauschbar (PBR-Materialien).
- **Fell:** Echtzeit-Fell mit **Shell-Texturing** (mehrere Schichten über dem Körper). Das sieht auf aktuellen Handys und im Browser gut aus und ist bezahlbar, und die Detailstufe passt sich der Leistung des Geräts an.
- **Rendering im Web:** three.js bzw. React Three Fiber (WebGL/WebGPU)
- **Rendering in den Apps:** dieselbe Szene im nativen 3D-Renderer (z. B. Filament auf Android, RealityKit/SceneKit auf iOS) oder als eingebettete Web-Ansicht. Das ist vor dem Bau der Apps zu entscheiden (siehe offene Fragen).
- **Wo kein Echtzeit-3D möglich ist** (Homescreen-Widgets, Live Activities, Benachrichtigungen, Telegram-Sticker): **vorgerenderte Bilder und kurze Clips** des persönlichen Wesens je Zustand. Sie werden nach jeder Änderung am Aussehen einmal auf dem Jarv-OS-Gerät neu gerendert.
- **Schwache Geräte:** automatischer Wechsel auf vorgerenderte Clips
- **Barrierefreiheit:** Text-Label je Zustand, reduzierte Bewegung wird respektiert
- **Aufwand ehrlich eingeschätzt:** Die Modelle, Animationen und Fell-Shader brauchen echte 3D-Artists. Das ist ein eigenes Arbeitspaket, kein Nebenbei-Feature.

## Onboarding (Ziel: unter 10 Minuten)

1. Image flashen / VM starten → `jarv-os.local` öffnen
2. Sprache, Zeitzone, Admin-Konto (Passkey bevorzugt)
3. **Mit Claude verbinden:** Login mit dem Claude-Konto, Live-Test, Hinweis zum Kontingent
4. **Dein Agent wird geboren:** Name, Wesen gestalten, Stimme wählen (Hörprobe), Charakter (Regler + Freitext)
5. **Über dich** (optional, kurz)
6. **Gefundene Dienste:** Discovery-Karten (Home Assistant, NAS …)
7. **Erreichbarkeit:** App per QR-Code koppeln (damit ist auch der Zugriff von unterwegs eingerichtet), Telegram verbinden
8. **Ruhezeiten** festlegen
9. **Erstes Gespräch**, gern per Sprache: Der Agent stellt sich vor und schlägt drei Startideen als Kacheln vor
