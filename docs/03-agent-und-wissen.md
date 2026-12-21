# 3 · Agent, Wissen & Lernen

## Ein Agent, viele Hände

### Der Hauptagent

- Hat **Name, Charakter, Avatar, Gedächtnis**. Er wird beim Onboarding „geboren“: Der Nutzer gibt ihm seinen Namen, und im ersten Gespräch (Hatching) finden beide heraus, wie er sein soll.
- Ist der **einzige Gesprächspartner** des Nutzers, egal über welchen Kanal.
- **Antwortet immer dort, wo er gefragt wird.** Web, App, Telegram usw. sind getrennte Gespräche, aber mit **demselben Gedächtnis und demselben Stand der Dinge**, wie bei einem echten Assistenten (Details in [Kapitel 5](05-oberflaeche-und-sync.md#kanäle-getrennte-gespräche-gemeinsames-gedächtnis)).

### Subagenten

Subagenten sind **Delegationen**, keine Persönlichkeiten:

| Eigenschaft | Hauptagent | Subagent |
|-------------|-----------|----------|
| Charakter | ja | nein, nur ein Auftrag |
| Spricht mit dem Nutzer | ja | nein, nur über den Hauptagenten (Ausnahme: Rückfragen als Widget) |
| Gedächtnis | liest und schreibt | liest, schreibt nur Vorschläge |
| Arbeitsplatz | Zuhause | Zuhause oder eigene Werkbank |
| Lebensdauer | dauerhaft | bis der Auftrag erledigt ist |
| Modell | Opus 5.5 | je nach Auftrag Sonnet 5.5 oder Haiku 5.5 |

**Visualisierung:** Jeder Lauf erscheint im Arbeitsplatz unter **„Wächter“** bei den temporären Wächtern (siehe [Kapitel 5](05-oberflaeche-und-sync.md#hintergrundarbeit-im-arbeitsplatz)), auf Wunsch als Baum:

```
🧠 Hauptagent · „Kinderfahrrad finden“                  01:42
 ├─ 🔎 Recherche Kleinanzeigen · Werkbank #3  ✓ 12 Treffer  00:51
 ├─ 🔎 Recherche eBay           · Werkbank #4  ⟳ Seite 3/5    01:10
 └─ 📊 Auswerten & sortieren                   ⏸ wartet
```

Jeder Knoten lässt sich aufklappen (Tool-Aufrufe, Screenshots, Verbrauch), anhalten oder abbrechen. Für den Browser gibt es zusätzlich einen „Zuschauen“-Knopf.

**Umgesetzt:** Der Hauptagent hat einen **Helfer** (`helper`), den er über das eingebaute Werkzeug `Agent` von Claude Code beauftragt: Sonnet 5.5, dieselben Jarv-OS-Werkzeuge, aber keine eigenen Helfer. Mehrere Helfer laufen parallel. Sie gehören zur Antwort, die sie startet, und enden spätestens mit ihr; Hintergrundaufgaben von Claude Code selbst sind abgeschaltet. Für Befehle, die lange dauern, startet der Agent stattdessen einen **Hintergrundprozess** im Arbeitsplatz (`start_background_process`, `stop_background_process`). Der läuft über die Antwort hinaus, und wenn er endet, weckt er den Agenten im selben Gespräch mit Exit-Code und letzten Zeilen. Helfer und Prozesse sind Objekte der Art `job`, die ihrem Gespräch folgen; der Core pflegt Zustand und Ausgabe. Sichtbar sind sie im Arbeitsplatz unter „Wächter“ als temporäre Wächter (siehe [Kapitel 5](05-oberflaeche-und-sync.md#hintergrundarbeit-im-arbeitsplatz)); der Baum mit Werkbänken, Verbrauch und Anhalten folgt.

### Agenten-Loop (vereinfacht)

```
Ereignis → Kontext bauen → Modell → [Tool-Aufrufe → Berechtigung → Ausführen]* → Antwort (kanalgerecht)
                                                ↘ Subagent starten (eigener Loop, eigenes Kontingent)
→ Nachbereitung durch das System: Lern-Wächter und Volltextsuche
   parallel: Synchronitäts-Wächter beobachtet die Tool-Aufrufe
```

**Runtime-Empfehlung:** Weil Jarv-OS zum Start ausschließlich **Claude über ein Abo** nutzt (siehe [Modelle](#modelle-nur-claude-je-rolle-empfohlen)), bauen wir auf dem **Claude Agent SDK** (TypeScript) auf. Es bringt Subagenten, MCP, Skills, Hooks und Kontext-Kompaktierung bereits mit. Jarv-OS ergänzt darüber, was spezifisch ist: Objekte, Widgets, Kanäle, Proaktivität und Rechte. Die Anbindung kapseln wir hinter einer eigenen Schnittstelle (`provider`), damit später API-Keys oder weitere Anbieter möglich sind.

- **Werkzeuge:** Der Agent bekommt die Jarv-OS-Werkzeuge als MCP-Server im selben Prozess. Jedes Werkzeug ändert Objekte nur über Aktionen, also steht jede Änderung im Event-Log und erscheint sofort auf allen Geräten. Vorhanden sind: Objekte lesen; Aufgaben anlegen und ändern (mit Notizen und Zuständigkeit); Auslöser (Zeit, Webhook, Skript) mit ihrem Ablauf anlegen und ändern; Aufgaben und Auslöser löschen; Projekte vorschlagen (`suggest_project`); Nutzer-Datei und Charakter schreiben; Punkte des Hatchings abhaken (`check_hatching_topic`); Name, Geburtstag und Wohnort der Person im Profil speichern (`update_profile`; den Wohnort sucht der Core einmal über Nominatim von OpenStreetMap); Journal durchsuchen; Skills lesen (samt Zusatzdateien), schreiben und löschen. Dazu kommen die Werkzeuge des Arbeitsplatzes (Befehle, Dateien). Befehle laufen erst nach der [Freigabe](06-sicherheit-und-vertrauen.md#freigabe-von-befehlen), die der eingestellte Modus verlangt. Jedes Werkzeug sieht nur die Objekte der Person, mit der der Agent gerade spricht, und was es anlegt, gehört ihr.
- **Widgets aus Werkzeugen:** Jeder Lauf hat einen Kontext. Werkzeuge, die ein Objekt anlegen oder ändern, hängen es an die Antwort, und die Web-GUI zeigt es dort als lebendes Widget. Mit `show_objects` zeigt der Agent bestehende Objekte, mit `offer_choices` bietet er bis zu sechs Antwortmöglichkeiten als Knöpfe an. Mit `gesture` lässt er das Wesen an Wendepunkten reagieren (Idee, Nicken, Kopfschütteln, Stirnrunzeln, siehe [Kapitel 5](05-oberflaeche-und-sync.md#stand-in-der-web-gui)).
- **Gesprächssteuerung:** Pro Gespräch läuft immer nur eine Antwort. Sie lässt sich stoppen (der Lauf wird abgebrochen, die Antwort bleibt als „gestoppt“ stehen) und wiederholen. Wird ein Gespräch gelöscht, endet ein laufender Lauf, und seine Nachrichten werden mitgelöscht. Ins Journal kommt das Gespräch zusammengefasst, sobald es still wird (siehe [Journal](#wissen-vier-feste-säulen-darunter-freiheit)).
- **Eingebaute Werkzeuge von Claude Code** (Shell, Dateien, Web) sind abgeschaltet, bis die abgeschotteten Arbeitsplätze da sind. Der Agent soll nie direkt auf dem Host arbeiten.
- **Kennt Jarv-OS:** Der System-Prompt enthält eine kurze, gepflegte Übersicht aller Bereiche (Chat und Plan, Auslöser, Skills & Tools, Arbeitsplatz, Gedächtnis, Einstellungen, empfohlener und erweiterter Modus), damit der Agent sie von sich aus anbietet und auf die richtige Stelle in der Oberfläche verweist (`JARV_OS_GUIDE` in `core/src/agent/prompt.ts`, bei neuen Bereichen mitpflegen). Bei Auslösern wählt er nach dem Anlass statt nach der Uhr: Webhook, wenn das andere System eine Adresse aufrufen kann, Skript-Auslöser für Ereignisströme und Logs, Zeitpläne für Termine und Zeiten, einen Zeitplan, dessen Ablauf selbst nachsieht, nur, wo nichts von selbst meldet, und Filter-Skript und Verzögerung als Bausteine an jedem Auslöser; eigene Cron-Jobs und Abfrageschleifen baut er nicht.
- **Sprache intern:** System-Prompt und Werkzeugbeschreibungen sind englisch und gelten für alle Sprachen. Der Agent antwortet in der Sprache des Nutzers.
- **Keine sinnlosen Negativauskünfte:** Der Agent spricht über das, was er kann und getan hat. Was er nicht tut oder bewusst meidet, erwähnt er nur, wenn danach gefragt wird oder es für den nächsten Schritt wichtig ist. Dasselbe gilt für die Texte der Oberfläche.
- **Wissen im Prompt:** Charakter, Nutzer, Regeln, die letzten zehn Journal-Einträge als Lagebild und die Liste der Skills (nur Name und Beschreibung). Für alles Weitere hat der Agent Werkzeuge: Journal durchsuchen, Skills lesen. Notizen, Recherchen und Projektdateien legt er als Dateien in seinem Zuhause im Arbeitsplatz ab.
- **Sitzungen:** Jedes Gespräch merkt sich die Sitzung von Claude Code und setzt sie fort. Die Daten von Claude Code liegen im Datenverzeichnis von Jarv-OS, nicht im Home-Verzeichnis.

## Wissen: vier feste Säulen, darunter Freiheit

Das Wissen ist bewusst **einfach** strukturiert. Es gibt nur vier vom System vorgegebene, übergeordnete Bereiche. Alles darunter organisiert der Agent selbst.

```mermaid
flowchart TB
    subgraph Fest["Vom System vorgegeben"]
        SEELE["🫀 <b>Charakter</b><br/>Wer bin ich?"]
        NUTZER["👤 <b>Nutzer</b><br/>Für wen arbeite ich, und was weiß ich über seine Welt?"]
        REGELN["📏 <b>Regeln</b><br/>Was soll ich lassen oder zurückhalten?"]
        JOURNAL["📓 <b>Journal</b><br/>Was ist passiert?"]
    end
    subgraph Frei["Vom Agenten frei organisiert"]
        ZUHAUSE["🏠 <b>Zuhause</b><br/>Dateien im Arbeitsplatz<br/>z. B. Notizen, Projekte, Recherchen"]
    end
    subgraph Faeh["Skills & Tools (eigener Bereich)"]
        SKILLS["📘 <b>Skills</b><br/>Wie ich etwas selbst mache"]
        TOOLS["🔧 <b>Werkzeuge</b><br/>Wen ich fragen kann"]
    end
```

| Bereich | Inhalt | Beispiel | Wer schreibt | Im Prompt |
|---------|--------|----------|--------------|-----------|
| **🫀 Charakter** | Persönlichkeit, Ton, Werte, Grenzen; gilt für alle Personen | „Ich bin Nova, trocken-humorvoll, sieze, fasse mich kurz.“ | Nutzer, Agent auf Wunsch | immer · **max. 2.000 Zeichen** |
| **👤 Nutzer** | Je Person das Wichtigste über den Menschen **und seine Welt**: Fakten, Präferenzen, Routinen, Menschen, Orte | „Vegetarier“, „Rezepte für zwei Personen“, „Steuerberaterin: Frau Kaya“ | Agent (mit sichtbarem „Gelernt“-Hinweis), Nutzer | immer · **max. 3.000 Zeichen** |
| **📏 Regeln** | Je Person kurze, dauerhafte Regeln in Alltagssprache für den Agenten und die Wächter | „Mails von der Bank nicht melden“, „An Projekt X erst weiterarbeiten, wenn ich es sage“, „crontab ist für mich okay“ | Agent, wenn die Person es im Chat sagt; im erweiterten Modus auch die Person | immer, auch bei den Wächtern · **max. 2.000 Zeichen** |
| **📓 Journal** | Gemeinsame Chronik des Haushalts: was wann passiert ist, über alle Kanäle | „16.12., Telegram: Anna suchte ein Kinderfahrrad und nahm das zweite.“ | nur das System | jüngste Einträge als „Lagebild“, Rest per Suche |
| **🏠 Zuhause** | Alles andere, frei strukturiert, als Dateien im Arbeitsplatz | `notizen/home-assistant.md`, `recherchen/fahrrad-2026/`, `projekte/umzug/` | Agent (frei), Nutzer | nur auf Abruf, über die Werkzeuge des Arbeitsplatzes |

**Warum so?**

- Die Frage „Wo gehört das hin?“ hat fast immer eine offensichtliche Antwort: Geht es um mich (Charakter), um den Nutzer und sein Leben (Nutzer), um etwas, das ich dauerhaft lassen soll (Regeln), oder ist es Arbeitsmaterial (Zuhause)? Und wie man etwas Wiederkehrendes macht, ist ein Skill.
- Nutzerprofil und Weltwissen sind **eins**. Die Trennung von „Präferenz“ und „Fakt“ hätte mehr verwirrt als geholfen.
- Das Zuhause ist ein **echtes Linux-Zuhause** im Arbeitsplatz. Der Agent legt dort Ordner und Dateien an, räumt um und arbeitet mit allen Werkzeugen der Shell (`grep`, `find`, Skripte). Er nutzt also seine natürliche Stärke im Umgang mit Dateien, statt in ein starres Schema gezwungen zu werden, und man sieht alles unter „Arbeitsplatz“.
- **Regeln** sind ein eigener Bereich statt einer Liste in den Einstellungen: Die Person sagt sie einfach im Chat („melde mir so etwas nicht mehr“), und der Agent trägt sie mit `write_rules` ein. Weil auch die Wächter sie bei jedem Lauf lesen (der Ereignis-Wächter beim Filtern, der Synchronitäts-Wächter bei seinen Hinweisen, der Aufgaben-Wächter über den Agenten bei der offenen Arbeit), wirkt eine Regel überall, ohne dass es dafür eigene Schalter braucht. Unter „Gedächtnis → Regeln“ sieht jede Person ihre Regeln; bearbeiten lassen sie sich im erweiterten Modus. Freigaben gefährlicher Befehle bleiben in den Einstellungen.
- **Zeichenlimits** (wie bei Hermes) halten Charakter, Nutzer und Regeln kurz und scharf. Sie werden in jedem Gespräch komplett mitgeladen, also müssen sie klein bleiben. Ist das Limit erreicht, schlägt ein Schreibversuch fehl, und der Agent muss zusammenfassen, streichen oder Details in eine Datei im Zuhause auslagern. Es wird nie still etwas abgeschnitten. Die Anzeige im Prompt zeigt die Auslastung („Nutzer: 2.410 / 3.000 Zeichen“). Journal und Zuhause haben kein Limit, weil sie nur auf Abruf geladen werden.
- Ein paar **Leitplanken per Skill** (mitgeliefert, nicht erzwungen) helfen: „Halte für jeden Hauptordner eine `index.md` aktuell“, „Fakten über den Nutzer gehören nach *Nutzer*, nicht in eine Datei“.

### Mehrere Personen

Jede Person hat ein **eigenes Konto** (siehe [Zugang zur Oberfläche](06-sicherheit-und-vertrauen.md#zugang-zur-oberfläche)) und damit eine **eigene Nutzer-Datei** (`nutzer/<konto>.md`) und **eigene Regeln** (`regeln/<konto>.md`), jeweils mit eigenem Zeichenlimit. Jedes Gespräch gehört einer Person; wer spricht, ergibt sich daraus. In den Prompt kommen:

- **Profil** der Person: Name, Geburtstag und Wohnort, so weit angegeben (alles freiwillig, in den Einstellungen unter „Über dich“),
- **ihre Nutzer-Datei und ihre Regeln** und die jüngsten Einträge des gemeinsamen **Journals**,
- die Liste aller Personen mit Konto, damit der Agent weiß, wer zum Haushalt gehört.

Der **Charakter ist gemeinsam**: Sagt eine Person „sieze bitte“, gilt das für alle. Dafür hat der Agent ein eigenes Werkzeug (`write_character`), getrennt von `write_user_memory` und `write_rules`. Skills und das Zuhause sind gemeinsam.

Der Prompt sagt dem Agenten außerdem, **wo** er spricht: im **Chat** (dem festen Ort für alles, auch für Ereignisse; dort sieht er die Projekte der Person und schlägt für größere Themen mit `suggest_project` ein neues vor) oder in einem **Projekt** mit Titel und Auftrag, bei dessen Thema er bleibt und in dem er die letzten Nachrichten des Chats kennt. Aufgaben sind der **gemeinsame Plan** aus Bezeichnung und Inhalt: Vor Arbeit in mehreren Schritten legt er für jeden Schritt eine eigene Aufgabe an und hakt sie ab; offene Aufgaben kommen mit dem Aufgaben-Wächter zu ihm zurück.

### Speicherort

```
<daten>/wissen/
  charakter.md               # fest, max. 2.000 Zeichen, immer geladen
  nutzer/<konto>.md          # je Person, max. 3.000 Zeichen, immer geladen
  regeln/<konto>.md          # je Person, max. 2.000 Zeichen, immer geladen, auch bei den Wächtern
  skills/<name>/SKILL.md     # je Skill ein Ordner, auf Wunsch mit weiteren Dateien
<zuhause im arbeitsplatz>/   # frei; der Agent organisiert selbst
```

Die **Gesprächssuche** in der Chat- und Projektübersicht durchsucht die sichtbaren Nachrichten, Hintergrundjobs und zugeordneten Archiveinträge per Volltext. Treffer aus Nachrichten öffnen das Gespräch an der jeweiligen Stelle. Auf Wunsch fasst das schnelle Modell die angezeigten Treffer in einem Lauf ohne Werkzeuge zusammen. Der Agent nutzt `search_history`; sein Lagebild enthält die Titel und Zeiten der zuletzt aktiven Gespräche und Hintergrundjobs. Nicht zuordenbare Einträge bleiben über das gemeinsame Journalarchiv durchsuchbar. Neue Archiv-Einträge enthalten einen Auszug der ersten Anfrage und den Wortlaut, ohne dafür eine Modellzusammenfassung zu erzeugen. Archivierte Umzüge und beendete Hintergrundarbeit bleiben dort auffindbar.

Alles ist **menschenlesbar und versioniert**. In der GUI („🧠 Gedächtnis“) sind Charakter, Nutzer, Regeln und Journal eigene Seiten; die Skills stehen unter „Skills & Tools“, die Dateien des Zuhauses unter „Arbeitsplatz“. Ein früheres Notizbuch zieht beim Start einmalig nach `~/notizbuch/` im Zuhause.

### Umzug von einem früheren Assistenten

Der Umzug ist ein optionaler Schritt bei der Einrichtung jedes Kontos. Danach erscheint er unter **Einstellungen → Umzug** nur im erweiterten Modus. Ohne eingerichteten Projektserver zeigt die Oberfläche einen Hinweis. Sie öffnet keinen Zugang.

1. „Einmallink erstellen“ öffnet eine ausgehende Verbindung zum Projektserver. Den vollständigen Auftrag samt Link und Einmalpasswort darf nur der bisherige Assistent erhalten. Er braucht Zugriff auf seine Dateien und muss HTTPS-Anfragen senden können.
2. Er tauscht das Passwort einmal gegen ein Upload-Token, überträgt freigegebene Erinnerungen, Gespräche, Persönlichkeit, Projekte und Skills samt Dateien und bestätigt jeden Upload. Geheimnisse sollen vor dem Senden entfernt werden. Die Oberfläche zeigt Dateinamen und Gesamtgröße.
3. Der Assistent meldet den Abschluss oder die Person drückt **Fertig**. Beide schließen den Zugang sofort. Ohne Abschluss läuft er nach 24 Stunden ab. Abbruch und Ablauf löschen die unvollständige Übertragung.
4. Die Originale liegen lokal je Konto in `geheim/umzug.db`. Ein Helfer verarbeitet UTF-8-Text in Abschnitten über das verbundene Modell. Er ordnet Fakten dem Nutzer, Verhaltensweisen dem Charakter, Arbeitsabläufe den Skills und wichtige Gesprächsinhalte dem Journal zu. Binärdateien bleiben im Archiv. Fremde Skripte und Skill-Pakete werden nicht direkt installiert oder ausgeführt. Eine unterbrochene Verarbeitung kann beim letzten noch unbestätigten Abschnitt fortgesetzt werden. Löschen eines Kontos entfernt dessen Archiv.

**Datenschutz.** Der Projektserver vermittelt die Übertragung im Arbeitsspeicher. Beide Verbindungen verwenden TLS. Der Server kann die übertragenen Daten lesen. Charakter, Journal und Skills werden im Haushalt geteilt. Vor einem öffentlichen Betrieb sind Zugangsbeschränkungen, Ratenlimits und eine Prüfung des Datenschutzes erforderlich.

#### Projektserver bereitstellen

Auf dem künftigen App-Server aus dem Repository das Laufzeitimage bauen und den separaten Dienst starten.

```sh
docker build --target runtime -t jarvos-moves .
docker run -d --name jarvos-moves --no-healthcheck --restart unless-stopped --read-only --tmpfs /tmp -p 127.0.0.1:8080:8080 jarvos-moves node --import tsx src/move-server.ts
```

Der TLS-Reverse-Proxy derselben Domain leitet ausschließlich `/moves/` an diesen Dienst. WebSocket-Upgrades für `/moves/connect` zulassen, den Authorization-Header weiterreichen, Anfragen bis 3 MiB zulassen und das Protokollieren von Pfaden, Zugangsdaten und Inhalten sowie die Pufferung auf Festplatte ausschalten. Die übrigen Pfade bleiben für den App-Dienst frei. Pro Domain eine Instanz des Umzugsdienstes betreiben. Im Dienst `jarvos` der lokalen Compose-Konfiguration die Umgebungsvariable `JARVOS_RELAY_URL` auf die öffentliche HTTPS-Origin ohne Pfad setzen und den Core neu erstellen. Auf dem Heimgerät ist keine Portfreigabe erforderlich.

Das Ziel ist `/moves/<id>`. Alle Aufrufe sind POST mit JSON und Bearer-Authentifizierung. `/login` liefert das Feld `token`. `/upload` akzeptiert je Anfrage einen eindeutigen relativen Namen und genau eines der Felder `text` oder `base64`. Maximal 512 Einträge, 2 MiB pro Eintrag und 32 MiB insgesamt. Ein identischer erneuter Upload wird mit 200 bestätigt, ein neuer mit 201 und ein Namenskonflikt mit 409. `/finish` bestätigt den Start der Verarbeitung mit 202.

### Memory und Entscheidungen

**Memory** hält auf bis zu 2500 Zeichen knappe Fakten zur Umgebung, Konventionen und kurze Lektionen fest. Der Agent liest es in jedem Gespräch. Er kann dort und in „Über dich“ sowie im Charakter einzelne Einträge ergänzen, ersetzen oder löschen. Ausführliche Verfahren und Stolperfallen gehören in Skills.

Unter **Gedächtnis → Entscheidungen** stehen die ausdrücklich formulierten oder bestätigten Entscheidungen jeder Person, gruppiert nach Thema, mit optionalem Ablaufzeitpunkt. Die Wächter erhalten die aktiven Entscheidungen über denselben Kanal, der bisher die Regeln lieferte. Bestehende Regeln erscheinen als Einträge. Die ursprüngliche Regeldatei bleibt bei der Übernahme erhalten. Haushaltsweite Befehlsfreigaben werden in derselben Ansicht angezeigt und widerrufen.

## Fähigkeiten: Skills und Werkzeuge

Skills und Werkzeuge liegen in der GUI in **einem gemeinsamen Bereich „Skills & Tools“**, sind aber **strikt getrennt**:

| | 📘 **Skills** | 🔧 **Werkzeuge** |
|---|---|---|
| **Was** | Anleitungen: *wie ich etwas selbst mache* | Dienste: *wen ich fragen oder beauftragen kann, und er antwortet* |
| **Form** | Text (Markdown), ggf. mit Hilfsskripten | Ausführbare Schnittstelle (MCP-Server, native Jarv-OS-Tools, Integrationen) |
| **Beispiel** | „Zählerstand bei Stadtwerk melden“, „HA-Automationen sicher ändern“ | `browser`, `aufgaben`, `home_assistant.call_service`, ein Wetter-MCP |
| **Entsteht durch** | Lernen, Nutzer, Skill-Pakete | Integrationen, MCP-Katalog, Jarv-OS selbst |
| **Agent darf anlegen** | ja (Lernschleife) | nein, er schlägt höchstens vor, eins zu installieren |

Eine gute Faustregel für die UI: **Skills liest der Agent, Werkzeuge ruft er auf.** Ein Skill kann Werkzeuge *benutzen* („Öffne im `browser` …“), aber nie eins sein.

**Umgesetzt:** Skills liegen als Ordner mit `SKILL.md` im Datenverzeichnis. Der Agent schreibt und verbessert sie selbst (`write_skill`), liest sie vor passenden Aufgaben (`read_skill`, auch einzelne Zusatzdateien) und löscht veraltete (`delete_skill`). In der Web-GUI zeigt „Skills & Tools“ die Skills mit Suche und Vorschau (anlegen, bearbeiten und löschen nur im erweiterten Modus, sonst pflegt Jarv sie selbst) sowie verbundene Konten unter Werkzeuge. Beide Reiter öffnen ihren eigenen Katalog. Interne Werkzeuge bleiben ausgeblendet. Externe Skills legt man als Ordner dazu; eigene MCP-Server kommen später in denselben Bereich. Die Werkzeuge kommen aus drei Quellen:

- **Jarv-OS** selbst: Aufgaben, Auslöser, Gedächtnis, Skills, Arbeitsplatz, Browser, Konten, Tresor und Chat.
- **Claude Code:** die Websuche (`WebSearch`) und das Lesen von Seiten (`WebFetch`). Zusammen mit dem Browser im Arbeitsplatz bilden sie die Gruppe „Web“: Für einfache Fragen sucht und liest der Agent, für Seiten mit Klicks, Formularen oder Anmeldung nimmt er den Browser. Passwörter tippt er dort direkt aus dem Tresor (`browser_type` mit `secret`); im Seitenbaum, den er zurückbekommt, steht statt des Werts dessen Name.
- **Die Werkzeug-Sammlung** im Repository (`tools/`): je Werkzeug ein Ordner mit `tool.json` (Name, Beschreibung, Eingaben) und `run.sh`, das im Arbeitsplatz läuft und die Eingaben als Umgebungsvariablen bekommt. Neue Werkzeuge kommen per Pull-Request dazu; das Format beschreibt [`tools/README.md`](../tools/README.md). Mitgeliefert ist `read_image_text` (Texterkennung in Bildern und gescannten PDFs mit Tesseract, Deutsch und Englisch).

Über den Werkzeugen stehen dort die **Verbindungen** zu Konten bei Google, Microsoft und iCloud; ihre Werkzeuge (Kalender, Mail, Erinnerungen) bilden die Gruppe „Konten“ (siehe [Kapitel 4](04-proaktivitaet.md#verbindungen-und-ereignis-wächter)).

### Skill-Format

Kompatibel zum offenen **Agent-Skills-Format** (`SKILL.md` mit YAML-Frontmatter; Name aus Kleinbuchstaben, Ziffern und Bindestrichen, gleich dem Ordnernamen). Jarv-OS liest die Skills selbst, weil die eingebauten Werkzeuge des SDK aus sind; Felder außer `name` und `description` übergeht es bisher. Geplant sind zusätzliche Jarv-OS-Felder:

```markdown
---
name: zaehlerstand-stadtwerk
description: Meldet Strom- und Gaszählerstände im Kundenportal der Stadtwerke. Nutzen, wenn Zählerstände gemeldet werden sollen oder eine Ablesungs-Aufforderung kommt.
jarvos:
  kategorie: haushalt
  herkunft: gelernt              # mitgeliefert | installiert | gelernt | eigene
  status: aktiv                  # entwurf | vorgeschlagen | aktiv | archiviert
  version: 3
  benutzt_werkzeuge: [browser]
  gelernt_aus: [lauf_2026-11-03_8f2, lauf_2026-12-01_a71]
  erfolg: { laeufe: 4, erfolgreich: 4, zuletzt: 2026-12-01 }
---

# Zählerstand bei Stadtwerk melden
1. Öffne das Kundenportal im Browser (Profil „Zuhause“). Login ist gespeichert.
2. …
## Stolperfallen
- Das Datumsfeld akzeptiert nur TT.MM.JJJJ.
```

Im Prompt stehen nur **Name und Beschreibung**. Den Volltext lädt der Agent, wenn er den Skill braucht (progressive disclosure).

### Die Lernschleife: der Lern-Wächter

Nach **jeder abgeschlossenen Aufgabe** läuft im Hintergrund der **Lern-Wächter**. Er prüft, ob etwas dazugelernt wurde, das abgelegt werden sollte, und wohin:

```mermaid
flowchart LR
    A[Aufgabe abgeschlossen] --> W{Lern-Wächter}
    W -->|Wiederholbarer Ablauf| C[Skill anlegen / verbessern]
    W -->|Etwas über den Nutzer| P[Nutzer]
    W -->|Arbeitsmaterial, Fakten| N[Datei im Zuhause]
    W -->|Feedback zur Persönlichkeit| S[Charakter-Vorschlag an den Nutzer]
    W -->|nichts| X[nichts tun]
```

- Er sieht den Verlauf der Aufgabe, die aktuellen Inhalte von Nutzer sowie die Liste der Skills, damit er nichts doppelt anlegt.
- Er schreibt Nutzer-Einträge, Dateien im Zuhause und Skills selbst und meldet es kurz („📘 Skill *Zählerstand melden* angelegt“). Die Einträge sind in der GUI sichtbar und rückgängig zu machen. Wer vorher gefragt werden will, schaltet „Lernen mit Rückfrage“ ein.
- Änderungen am **Charakter** sind immer nur Vorschläge.

**Umgesetzt (erste Stufe):** Ist ein Gespräch nach einer fertigen Antwort zwei Minuten still, liest der Lern-Wächter die neuen Nachrichten (höchstens zwölf, jede nur einmal) mit Haiku 5.5 in einem eigenen Lauf ohne Sitzung und Helfer. Er sieht das Nutzer-Gedächtnis der Person und die Liste der Skills und hat genau drei Werkzeuge: `write_user_memory`, `read_skill` und `write_skill`. Was er abgelegt hat, steht an der letzten Antwort (`learned`) und erscheint darunter als „Dazugelernt“ mit Links zu „Über dich“ im Gedächtnis und zum Skill, wo man es nachsieht und ändert. Jeder Durchgang steht außerdem als Job im Arbeitsplatz unter „Wächter“. Dateien im Zuhause, Charakter-Vorschläge und „Lernen mit Rückfrage“ folgen.

**Regeln für Skills:**

1. **Verbessern statt duplizieren.** Vor dem Anlegen wird nach ähnlichen Skills gesucht.
2. **Messbar.** Erfolgsquote und letzte Nutzung. Lange ungenutzte gelernte Skills werden archiviert (nie gelöscht).
3. **Skills mit Skripten** laufen beim ersten Mal in einer Werkbank.

### Skills übernehmen: gepflegte Kataloge

Unter „Skills & Tools → Skills → Katalog“ stehen fertige Skills aus gepflegten Katalogen im offenen Agent-Skills-Format: die Beispiel-Skills von Anthropic (`anthropics/skills`) und die kuratierten Skills von OpenAI (`openai/skills`, Ordner `skills/.curated`). Beide nutzen dasselbe Format mit `SKILL.md` und Zusatzdateien; andere anbieterübergreifende Sammlungen sind meist Linklisten oder an ein Werkzeug gebunden und kommen deshalb nicht in die Auswahl.

- **Bewusst übernehmen:** Jeder Skill lässt sich lesen, bevor man ihn mit „Übernehmen“ samt allen Dateien in die eigenen Skills holt. Automatisch kommt nichts dazu. Ein übernommener Skill merkt sich seine Quelle; „Aktualisieren“ holt die neue Fassung. Einen eigenen Skill gleichen Namens überschreibt der Katalog nie.
- **Der Agent empfiehlt:** Mit `search_skill_catalog` sucht er passende Skills und verlinkt auf den Katalog; übernehmen kann nur die Person.
- **So ist es umgesetzt:** Der Core liest je Katalog den Dateibaum über die GitHub-API (eine Anfrage) und die `SKILL.md`-Dateien über `raw.githubusercontent.com` und merkt sich die Übersicht sechs Stunden. Ein Skill darf höchstens 200 Dateien und 10 MB haben; die Lizenzangabe aus der `SKILL.md` steht dabei.

### Skills teilen: der eigene Katalog

Weil es ohnehin einen Projekt-Server gibt (siehe [Kapitel 5](05-oberflaeche-und-sync.md#verbindung-zwischen-jarv-os-und-dem-handy)), gibt es dort von Anfang an einen **Katalog** für Skills, Werkzeuge (MCP-Server, Integrationen) und Widget-Pakete.
- **Teilen:** Unter „Skills & Tools“ hat jeder Skill einen Knopf „Im Katalog teilen“. Vor dem Hochladen entfernt Jarv-OS persönliche Daten (Namen, Adressen, Zugangsdaten). Der Nutzer sieht die bereinigte Fassung und bestätigt sie.
- **Prüfung:** Eingereichte Skills werden automatisch geprüft (Schadcode, Prompt-Injection, Datenabfluss) und erst dann sichtbar. Skripte in Skills laufen wie immer nur im Arbeitsplatz.
- **Finden:** Der Agent sucht dort wie in den gepflegten Katalogen nach passenden Skills und schlägt sie vor. Übernommen wird erst durch die Person.
- **Kompatibel:** Das Format ist das offene Agent-Skills-Format, also funktionieren Skills auch mit Claude Code, Hermes oder OpenClaw.

## Wächter: unabhängige Prüfer im Hintergrund

Jarv-OS hat drei **Wächter**. Alle sind bewusst **losgelöst vom Hauptagenten**: kein Charakter, kein Gesprächston, keine Rücksicht auf das, was der Hauptagent gern hören würde. Sie bekommen nur ihren Prüfauftrag und die nötigen Daten und laufen mit eigenem, nüchternem Prompt (Haiku 5.5 bzw. Sonnet 5.5). So prüfen sie unvoreingenommen.

| Wächter | Wann | Prüft | Ergebnis |
|---------|------|-------|----------|
| **📚 Lern-Wächter** | nach jeder abgeschlossenen Aufgabe, sobald das Gespräch still ist | Wurde etwas gelernt, das abgelegt werden sollte? | legt in Nutzer, Zuhause oder Skills ab (siehe oben) |
| **🔄 Synchronitäts-Wächter** | liest laufend mit, prüft jede Stunde | Wird die Aufgabe auf dem vorgesehenen Jarv-OS-Weg gelöst, sodass sie in der Oberfläche sichtbar ist? | Hinweis an den Hauptagenten |
| **🔌 Ereignis-Wächter** | jede Minute, wenn verbundene Konten Neues haben | Ist an den neuen Mails und Terminen etwas, das die Person bald wissen sollte? | weckt den Hauptagenten im Chat (siehe [Kapitel 4](04-proaktivitaet.md#verbindungen-und-ereignis-wächter)) |

### Der Synchronitäts-Wächter

Er hält Oberfläche und Tun des Agenten in Einklang: Jarv-OS zeigt alles, was der Agent tut, aber nur, wenn er die vorgesehenen Wege nutzt. Dazu liest er die Tool-Aufrufe und Befehle des Hauptagenten und seiner Subagenten mit und vergleicht sie mit dem Register der vorgesehenen Wege (siehe [Kapitel 2](02-architektur.md#jarv-os-werkzeuge-zuerst)). Bei einer Abweichung schickt er dem Hauptagenten eine kurze, sachliche Notiz:

> 🔄 *Abweichung:* `crontab -e` für einen täglichen Bericht. Vorgesehen: ein Zeitplan (`create_schedule`). Folge: Der Zeitplan ist nicht in der GUI sichtbar.

**Der Hauptagent entscheidet**, was er damit macht:

- **Korrigieren**, wenn er den Weg selbst ohne Grund gewählt hat
- **Den Nutzer kurz darauf hinweisen**, wenn der Nutzer den Umweg verlangt hat und die Folge vielleicht nicht kennt
- **Verwerfen**, wenn der Nutzer dafür schon ein generelles Okay gegeben hat. Solche Okays stehen in den *Regeln* der Person („crontab ist für mich okay“), und der Synchronitäts-Wächter sieht sie und meldet diese Fälle gar nicht erst.

Der Synchronitäts-Wächter blockiert nie etwas, er gibt nur Hinweise.

**Umgesetzt (erste Stufe):** Der Synchronitäts-Wächter liest die Aufrufe von `run_command`, `start_background_process` und `write_file` mit, auch die der Helfer. Jede Stunde (im erweiterten Modus alle 15, 30, 60 oder 120 Minuten, `sync.intervalMinutes` in den Einstellungen) prüft er die seitdem gesammelten Aufrufe je Gespräch mit Haiku 5.5; Gespräche ohne solche Aufrufe kosten nichts. Er prüft sie in einem eigenen Lauf ohne Sitzung gegen die vorgesehenen Wege: Zeitpläne statt crontab, Skript-Auslöser statt Abfrageschleifen, Hintergrundprozesse statt `nohup`, Aufgaben statt Notizdateien, Nutzer-Gedächtnis und Skills statt Lern-Dateien, Dateien für die Person im Zuhause statt in `/tmp`, keine Passwörter in Dateien, die Werkzeuge der verbundenen Konten statt eigener IMAP-, CalDAV- oder API-Skripte. Er sieht dazu die letzte Nachricht und die Regeln der Person, damit ausdrücklich Gewünschtes oder generell Erlaubtes keine Abweichung ist und ein Hinweis, den die Person nicht mehr hören will, nicht wiederkommt. Hinweise (`note_deviation`) bekommt der Hauptagent beim nächsten Lauf im selben Gespräch als gekennzeichneten Zusatz. „Zuletzt geprüft“ wird bei jedem fälligen Intervall dauerhaft gespeichert. Nur Prüfungen mit Arbeit erzeugen einen Job. Dessen Ergebnis trägt seinen eigenen Zeitstempel.

## Kontext-Management

- **Fester Kopf:** Charakter + Nutzer + Regeln (alle mit Zeichenlimit) + **Lagebild** (Datum, Uhrzeit, aktueller Kanal und dessen Möglichkeiten, Kalender, offene Arbeit, die letzten Ereignisse aus anderen Kanälen)
- **Dynamisch:** die Skills (Name/Beschreibung), Suchtreffer aus dem Journal
- **Gesprächsverlauf** mit **Verdichtung:** Claude Code fasst das Gespräch zusammen, sobald es **25 % des Kontextfensters** füllt. Der Wert ist fest und nicht einstellbar; bei einem großen Fenster bleibt so viel Verlauf, und lange Gespräche bleiben schnell und schonen das Kontingent. Objekte werden per Referenz statt Volltext eingebunden
- **Prompt-Caching:** stabile Teile vorne. Das schont auch das Abo-Kontingent.

## Modelle: nur Claude, je Rolle empfohlen

**Entscheidung:** Zum Start unterstützt Jarv-OS ausschließlich **Claude**, angebunden über das **Claude-Abo des Nutzers**. API-Keys folgen später. Jarv-OS ordnet je nach Aufgabe ein Modell zu; im empfohlenen Modus gilt immer diese Empfehlung:

| Rolle | Modell | Verwendung |
|-------|--------|------------|
| `main` | **Claude Opus 5.5** | Hauptagent: Gespräche, Planung, schwierige Subagenten-Aufträge |
| `worker` | **Claude Sonnet 5.5** | Standard-Subagenten, Browser-Steuerung, Code, Recherche |
| `fast` | **Claude Haiku 5.5** | erster Blick beim Aufgaben-Wächter, Lern-Wächter, Synchronitäts-Wächter, Ereignis-Wächter, Prüfer für offene Arbeit und Ankündigungen, Zusammenfassungen, Titel, Kanal-Formatierung |

- Die Empfehlung ist ein **Jarv-OS-Release-Bestandteil** und wird mit der Eval-Suite getestet. Neue Modellversionen kommen per Update.
- **Eigene Wahl im erweiterten Modus:** Unter „Claude-Konto“ wählt man für Hauptagent, Helfer und Wächter (alles in der Rolle `fast`) je eines der drei Modelle (`models` in den Einstellungen). Der Core liest die Wahl bei jedem Lauf neu, sie gilt also sofort. Die Prüfung eines neuen Tokens und das Abfragen der Kontingente laufen immer mit Haiku.
- **Kontingent statt Euro:** Abos haben Nutzungsgrenzen statt Kosten pro Token. Jarv-OS zeigt die Auslastung des Abo-Kontingents in den Einstellungen an ([Claude verbinden](05-oberflaeche-und-sync.md#web-gui)). Geplant ist, danach auch zu steuern: Proaktives läuft möglichst mit Haiku, und wenn das Kontingent knapp wird, stuft Jarv-OS automatisch herab (z. B. Hauptagent zeitweise auf Sonnet, weniger Herzschläge) und sagt das dem Nutzer.
- **Anmeldung per Knopf:** Niemand muss einen Befehl eintippen. Auf „Mit Claude anmelden“ startet der Core das mitgelieferte Claude Code mit `claude setup-token` in einer Pseudo-Konsole (`script` aus util-linux, ohne native Module) und mit eigenem, leerem Zuhause. Den Anmelde-Link liest er aus der Ausgabe und reicht ihn an die Oberfläche. Die Person meldet sich im Browser bei Claude an, bekommt dort einen Code und fügt ihn ein; der Core tippt ihn in Claude Code ein (das Enter kurz danach, sonst hält Claude Code alles für eingefügten Text) und übernimmt das Token, das Claude daraufhin ausgibt (ein Jahr gültig). Lehnt Claude den Code ab, erscheint dessen Meldung, und ein neuer Link lässt sich holen. Eine offene Anmeldung läuft im Core weiter, auch wenn die Seite neu lädt (etwa wenn das Handy beim Wechsel in den Browser den Tab verwirft); die Oberfläche holt sich dann den Link zurück. Sie endet nach zehn Minuten. Wer lieber auf einem anderen Rechner `claude setup-token` ausführt, kann das Token auch selbst einfügen. Jarv-OS prüft jedes Token sofort mit einer kurzen Anfrage an Haiku und speichert es nur, wenn Claude es annimmt. Danach zeigt die Oberfläche live, ob der Zugang funktioniert oder abgelehnt wurde (z. B. abgelaufen). Das Token liegt im Tresor; bis der Supervisor da ist, als Datei im Datenverzeichnis, die nur der Core lesen kann. Zu den Clients geht nur der Zustand, nie das Token, und der Agent hat keinen Zugriff darauf. Andere Zugänge (API-Keys aus der Umgebung) ignoriert Jarv-OS, damit immer das Abo gilt.

**Wie die Anbindung funktioniert (wie bei Hermes):** Auf dem Gerät läuft **Claude Code** im Hintergrund. Das Claude Agent SDK steuert es, und Jarv-OS zapft es an. Der Nutzer meldet sich im Onboarding **selbst** mit seinem eigenen Claude-Konto bei Claude Code an. Jarv-OS bietet also kein eigenes Claude-Konto an und teilt keine Konten. Die API-Key-Anbindung bauen wir trotzdem hinter derselben `provider`-Schnittstelle mit, damit ein späterer Wechsel nur eine Einstellung ist.
