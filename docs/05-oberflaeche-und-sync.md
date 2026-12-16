# 5 · Oberfläche, Widgets & Sync

## Das Kernproblem: Frontend und Backend synchron halten

Bei vielen Agenten entsteht UI als „Nebenprodukt“ des Chats: Der Agent schreibt Markdown, und das Frontend versucht, etwas Hübsches daraus zu machen. Ändert man danach etwas in einer anderen Ansicht, weiß der Chat nichts davon.

**JarvOS dreht das um:** Es gibt ein **zentrales Objektmodell**. Chat, GUI-Ansichten und Kanäle sind nur Darstellungen davon.

### Alles ist ein Objekt

Inspiriert vom Entitäten-/Zustands-Modell von Home Assistant:

```ts
type JObject = {
  id: string;              // "task:7f3a", "list:einkauf", "trigger:morgen", "run:2026-12-16-a1"
  type: ObjectType;        // task | list | list_item | trigger | watcher | run | skill | memory | file | widget | approval | …
  rev: number;             // monotone Revision, für Konflikte & Sync
  data: Record<string, unknown>;  // typisiert pro ObjectType (zod/JSON-Schema)
  meta: { createdBy: "user" | "agent" | "integration:ha" | …; createdAt; updatedAt; threadRef? };
};
```

- **Jede Änderung** ist ein **Event** im Event-Log (`object.created`, `object.patched`, `object.deleted`) mit Urheber (Nutzer, Agent, Subagent, Integration).
- Der **Agent ändert Objekte über dieselben Tools**, die auch die GUI nutzt. Es gibt keine Hintertür.
- **Clients abonnieren** Objekte und Abfragen (`subscribe({type:"task", filter:{done:false}})`) und bekommen **Patches** (JSON-Patch) in Echtzeit über WebSocket.
- **Konflikte:** optimistisch mit `rev`. Bei Listen und Text, die mehrere gleichzeitig bearbeiten (Nutzer und Agent), lohnt ein CRDT (z. B. Yjs/Automerge). Das sollte man später bewerten, für den Anfang reicht „letzter gewinnt + Merge auf Feldebene“.
- **Offline-Fähigkeit** der Apps: lokaler Cache + Event-Replay ab der letzten bekannten Revision

### Widgets referenzieren Objekte

Ein Widget im Chat ist **kein eingefrorenes Bild**, sondern eine Ansicht auf ein oder mehrere Objekte:

```json
{
  "kind": "widget",
  "component": "checklist",
  "bind": { "object": "list:einkauf" },
  "props": { "groupBy": "aisle", "showAdd": true }
}
```

Hakt der Nutzer „Milch“ in der Telegram-Inline-Tastatur ab, ist es sofort im Chat-Widget, in der Listen-Ansicht, im Handy-Homescreen-Widget **und für den Agenten** abgehakt.

Für reine Darstellungen ohne eigenes Objekt (z. B. ein einmaliger Vergleich) gibt es **Snapshot-Widgets** (`bind: null`, Daten inline). Auch sie werden gespeichert, damit sie beim Neuladen identisch aussehen.

## Generative UI: der Widget-Katalog

Der Agent erzeugt UI **nicht als freies HTML**, sondern aus einem **kuratierten Katalog** typisierter Komponenten. Das ist sicherer, sieht konsistent aus, läuft nativ auf iOS/Android und ist für Modelle zuverlässig erzeugbar.

| Gruppe | Komponenten |
|--------|-------------|
| **Text & Struktur** | Markdown, Callout (Info/Warnung/Erfolg), Zitat, Akkordeon, Tabs |
| **Sammlungen** | Liste, Checkliste, Tabelle (sortierbar), Kachel-Galerie, Karussell, Kanban |
| **Daten** | Kennzahl (Stat-Tile), Diagramm (Linie/Balken/Torte), Fortschritt, Zeitleiste, Kalender-Ausschnitt |
| **Medien** | Bild, Bildvergleich, Video, Audio, PDF-Vorschau, Datei-Karte |
| **Orte** | Karte mit Pins, Route |
| **Interaktion** | Knöpfe/Aktionen, Formular (Felder aus Schema), Auswahl (Single/Multi), Slider, Datum/Zeit, **Freigabe-Karte** (Ja/Nein mit Details) |
| **System-Objekte** | Aufgabe, Liste, Trigger, Beobachter, Skill, Lernvorschlag, Subagent-Lauf (live), Arbeitsplatz-Vorschau (Live-Browser), Code/Diff |
| **Integrationen** | HA-Entität (Schalter, Dimmer, Thermostat), HA-Raum, Kamera-Snapshot; erweiterbar über Widget-Packs |

**Regeln:**

- **Aktionen sind Tool-Aufrufe.** Ein Knopf „Als bezahlt markieren“ ist intern `task.update({id, done:true})`. Klickt der Nutzer ihn, wird der Aufruf ausgeführt (deterministisch, ohne LLM) und der Agent bekommt ein Event. Knöpfe, die *Denken* erfordern („Finde Alternativen“), schicken eine strukturierte Nachricht an den Agenten.
- **Progressive Rendering:** Widgets streamen. Eine Galerie erscheint mit Platzhaltern und füllt sich.
- **Fallbacks:** Jede Komponente definiert eine Text-Darstellung (für Telegram, E-Mail, Screenreader, Benachrichtigungen).
- **Proaktive Widgets:** Der Agent kann Widgets *ohne Chat* in den Feed oder die Heute-Ansicht legen und bestehende aktualisieren (z. B. ein „Paketverfolgung“-Widget, das sich selbst fortschreibt).

### Standards im Blick behalten

Im Bereich „Generative UI für Agenten“ entstehen gerade offene Spezifikationen. Dazu gehören die **MCP-Apps**-Erweiterung (interaktive UI-Ressourcen über MCP) und deklarative Ansätze wie **A2UI**. Empfehlung:

- **Intern** einen eigenen, schlanken, deklarativen Katalog verwenden (volle Kontrolle über Look & Feel und native Apps).
- **Nach außen** MCP-Apps-UI von Drittanbieter-MCP-Servern in einem sandboxed iframe (Web) bzw. WebView (Apps) unterstützen, damit externe Tools eigene Oberflächen mitbringen können.
- Das Katalog-Schema so gestalten, dass eine Übersetzung zu/von A2UI-ähnlichen Formaten möglich bleibt.

## Ansichten der Web-GUI (und Apps)

```
┌─────────────────────────────────────────────────────────────────────┐
│ [🫧 Nova · arbeitet…]                               🔔 3   ⚙️   👤  │
├───────────────┬─────────────────────────────────────────────────────┤
│ 🏠 Heute       │                                                     │
│ 💬 Chat        │   Hauptbereich                                      │
│ ⚡ Aktivität   │                                                     │
│ ✅ Aufgaben    │                                                     │
│ 📋 Listen      │                                                     │
│ ⏰ Automationen│                                                     │
│ 🛠️ Fähigkeiten │                                                     │
│ 🧠 Gedächtnis  │                                                     │
│ 🔌 Verbindungen│                                                     │
│ 🖥️ Arbeitsplatz│                                                     │
│ 📁 Dateien     │                                                     │
│ 📓 Journal     │                                                     │
└───────────────┴─────────────────────────────────────────────────────┘
```

| Ansicht | Zweck |
|---------|-------|
| **🏠 Heute** | Dashboard: Begrüßung durch das Wesen, Feed-Karten, Agenda, heutige Termine und Aufgaben, laufende Aktivitäten, angepinnte Widgets. Anpassbar wie ein HA-Dashboard, aber der Agent darf Vorschläge machen |
| **💬 Chat** | Threads, Widgets, Anhänge, Sprache. Rechts optional ein **Kontext-Panel**: welche Skills, Erinnerungen und Objekte in dieser Antwort benutzt wurden |
| **⚡ Aktivität** | Live-Baum aller laufenden und vergangenen Läufe (Hauptagent, Subagenten, Trigger-Läufe) mit Tool-Aufrufen, Kosten und Dauer |
| **✅ Aufgaben / 📋 Listen** | Vollwertige Todo- und Listen-Apps; Agent und Nutzer arbeiten gemeinsam darin. Aufgaben können dem Agenten zugewiesen werden („🧠 erledigt das“) |
| **⏰ Automationen** | Alle Trigger und Beobachter als Karten. Editor ist ein grafischer Baukasten „Wenn … und … dann …“ (ähnlich HA-Automationen) + „Per Chat beschreiben“ |
| **🛠️ Fähigkeiten** | Skill-Bibliothek, Lernvorschläge, Tools (nativ/MCP) mit Berechtigungen |
| **🧠 Gedächtnis** | Seele (Persönlichkeit bearbeiten), Über mich (Profil & Präferenzen), Wissen (durchsuchbar), Ortskunde |
| **🔌 Verbindungen** | Integrationen, MCP-Server, Kanäle (Telegram usw.), Discovery-Vorschläge, Katalog |
| **🖥️ Arbeitsplatz** | Live-Stream des Desktops/Browsers im Zuhause, Werkbänke als Kacheln, Snapshots, „Übernehmen“-Modus |
| **📁 Dateien** | `~/Dokumente` des Agenten mit Vorschau, Upload und Teilen |
| **📓 Journal** | Chronik: Was hat der Agent wann warum getan? Filterbar; Basis für Vertrauen und Undo |

## Clients

### Web-GUI

- Hauptoberfläche, erreichbar unter `http://jarvos.local` (lokal) und über Fernzugriff
- Als **PWA** installierbar (bis die nativen Apps fertig sind)

### iOS- und Android-Apps

Gemeinsame Codebasis empfohlen (React Native/Expo), damit **dieselben Widget-Renderer** wie im Web genutzt werden. Native Extras:

- **Push-Benachrichtigungen** mit Aktionen (Freigeben/Ablehnen direkt aus der Notification)
- **Homescreen-Widgets:** das Wesen, die Heute-Karte, eine angepinnte Liste
- **iOS Live Activities / Dynamic Island** und **Android-Laufzeit-Benachrichtigung**, solange der Agent an etwas arbeitet (Wesen + Fortschritt)
- **Teilen-Erweiterung:** „An Nova senden“ aus jeder App (Link, Foto, PDF)
- **Sprachmodus** (Push-to-Talk, später Gespräch)
- **Kontextquellen** (opt-in): Standort, Fokus-Modus, Gesundheitsdaten, Kalender des Telefons
- **Kopplung per QR-Code** im Onboarding

### Nachrichten-Kanäle (Telegram & Co.)

Kanäle sind **vollwertige, aber degradierte Projektionen**:

| Widget | Darstellung in Telegram |
|--------|------------------------|
| Text/Markdown | Telegram-Formatierung |
| Knöpfe, Auswahl, Freigabe | Inline-Keyboard (Callback → Tool-Aufruf) |
| Checkliste | Nachricht mit Inline-Knöpfen pro Eintrag; wird *editiert*, wenn sich das Objekt ändert |
| Galerie, Bild | Media-Group |
| Tabelle, Diagramm | serverseitig gerendertes Bild + „In App öffnen“-Link |
| Komplexes (Formular, Karte, Live-Browser) | **Telegram Mini App** (die Web-GUI-Komponente im Telegram-Webview) oder Deep-Link |

Kanal-Nachrichten gehören standardmäßig zum Thread „Alltag“. Für jeden Kanal ist einstellbar, welche Zustellstufen er erhält (z. B. Telegram nur Stufe 2+).

**Identität:** Jeder Kanal-Account wird einmalig mit dem Nutzer verknüpft (Code im Onboarding). Nachrichten von unbekannten Absendern werden ignoriert bzw. in eine Quarantäne-Ansicht gelegt.

### Fernzugriff & Push

- **Fernzugriff** ohne Portfreigabe: integriertes **Tailscale/WireGuard** (Ein-Klick-Einrichtung) oder ein optionaler **Relay-Dienst** des Projekts, ähnlich wie Nabu Casa bei Home Assistant. Das wäre zugleich ein Finanzierungsmodell.
- **Push an iOS/Android** braucht zwingend einen Push-Gateway-Dienst (APNs/FCM-Zertifikate liegen beim App-Herausgeber). Inhalte sollten Ende-zu-Ende-verschlüsselt sein, sodass das Gateway nur verschlüsselte Payloads sieht.

## Das Wesen (Avatar)

Ein kleines, personalisiertes Wesen, das auf Geschehnisse reagiert. Es ist **Statusanzeige mit Persönlichkeit**, kein Gimmick.

### Zustandsmaschine (deterministisch, nicht vom LLM gesteuert)

| Zustand | Auslöser (Events) | Darstellung (Beispiel) |
|---------|-------------------|------------------------|
| `schlaeft` | Ruhezeit, lange inaktiv | Augen zu, langsames Atmen, gedimmt |
| `wach` / `idle` | Standard | blinzelt, schaut sich gelegentlich um |
| `hoert_zu` | Nutzer tippt oder spricht | neigt den Kopf, Ohren/Antennen hoch |
| `denkt` | Modell-Aufruf läuft | Augen wandern, kleine Gedankenblasen |
| `arbeitet` | Tool-Aufrufe / Subagenten aktiv | Werkzeug-Accessoire je nach Tool (🔎 Browser, 🔧 Shell, 🏠 HA); Anzahl Subagenten als kleine „Helferlein“ |
| `wartet` | Freigabe oder Rückfrage offen | schaut den Nutzer an, tippt mit dem Fuß, sanftes Pulsieren |
| `freut_sich` | Aufgabe erfolgreich, Lob | Hüpfer, Funkeln |
| `besorgt` | Fehler, Budget knapp, Sicherheitswarnung | zerknirscht; Farbe nach Schwere |
| `lernt` | neuer Skill/Präferenz | Glühbirne, kurzer „Aha“-Moment |

- **Event-getrieben:** Das Wesen hört auf den Event-Bus. Das ist billig, schnell und überall gleich (Web, App-Widget, Live Activity, sogar als Sticker/Emoji-Präfix in Telegram).
- **Persönlichkeit:** Das LLM kann *Stimmungs-Hinweise* setzen (`mood: verspielt | ernst`), welche Varianten der Animationen auswählen. Die Grundzustände bleiben aber deterministisch.
- **Personalisierung im Onboarding:** Form/Spezies, Farbe, Name (= Name des Agenten). Kleine Entwicklung über Zeit (z. B. Accessoires für gelernte Kategorien wie einen Kochlöffel für Rezept-Skills). Das macht Lernen sichtbar.
- **Technik:** vektorbasierte State-Machine-Animationen (z. B. Rive) laufen in Web, iOS und Android aus einer Datei.
- **Barrierefreiheit:** Jeder Zustand hat ein Text-Label; reduzierte Bewegung wird respektiert.

## Onboarding (Ziel: unter 10 Minuten)

1. Image flashen / VM starten → `jarvos.local` öffnen
2. Sprache, Zeitzone, Admin-Konto (Passkey bevorzugt)
3. **Anbieter wählen:** Claude *oder* GPT → API-Key einfügen, mit Live-Test und Kostenhinweis
4. **Dein Agent wird geboren:** Name, Wesen gestalten, Persönlichkeit (3–4 Regler + Freitext: förmlich ↔ locker, knapp ↔ ausführlich, ernst ↔ verspielt)
5. **Über dich** (optional, kurz): Name, wie angesprochen werden, Wohnort (für Wetter/Pendeln), Arbeitszeiten
6. **Gefundene Dienste:** Discovery-Karten (Home Assistant, NAS …) → Verbinden
7. **Erreichbarkeit:** App koppeln (QR), Telegram verbinden (Bot-Link + Code), Fernzugriff aktivieren
8. **Erstes Gespräch:** Der Agent stellt sich vor und schlägt 3 Startideen als Kacheln vor (z. B. „Morgenbriefing einrichten“, „Einkaufsliste anlegen“, „Mein Smart Home kennenlernen“)
