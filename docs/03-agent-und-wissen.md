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

**Runtime:** Claude läuft über das **Claude Agent SDK** (TypeScript); es bringt Subagenten, MCP, Hooks und Kontext-Kompaktierung mit. Jarv-OS ergänzt darüber, was spezifisch ist: Objekte, Widgets, Kanäle, Proaktivität und Freigaben. Alle KI-Anbieter stecken hinter derselben Schnittstelle (`provider`, siehe [Modelle und KI-Anbieter](#modelle-und-ki-anbieter)).

- **Werkzeuge:** Der Agent bekommt die Jarv-OS-Werkzeuge als MCP-Server im selben Prozess. Jedes Werkzeug ändert Objekte nur über Aktionen, also steht jede Änderung im Event-Log und erscheint sofort auf allen Geräten. Vorhanden sind: Objekte lesen; Aufgaben anlegen und ändern; Auslöser (Zeit, Webhook, Skript) mit ihrem Ablauf anlegen und ändern; Aufgaben und Auslöser löschen; Projekte vorschlagen (`suggest_project`); einzelne Einträge in Charakter, Über dich und Memory ändern (`edit_memory`); Entscheidungen festhalten (`add_decision`); Punkte des Hatchings abhaken (`check_hatching_topic`); frühere Gespräche durchsuchen (`search_history`); Skills lesen (samt Zusatzdateien), schreiben und löschen. Dazu kommen die Werkzeuge des Arbeitsplatzes (Befehle, Dateien). Befehle laufen erst nach der [Freigabe](06-sicherheit-und-vertrauen.md#freigabe-von-befehlen), die der eingestellte Modus verlangt.
- **Widgets aus Werkzeugen:** Jeder Lauf hat einen Kontext. Werkzeuge, die ein Objekt anlegen oder ändern, hängen es an die Antwort, und die Web-GUI zeigt es dort als lebendes Widget. Mit `show_objects` zeigt der Agent bestehende Objekte, mit `offer_choices` bietet er bis zu sechs Antwortmöglichkeiten als Knöpfe an. Mit `gesture` lässt er das Wesen an Wendepunkten reagieren (Idee, Nicken, Kopfschütteln, Stirnrunzeln, siehe [Kapitel 5](05-oberflaeche-und-sync.md#stand-in-der-web-gui)).
- **Gesprächssteuerung:** Pro Gespräch läuft immer nur eine Antwort. Sie lässt sich stoppen (der Lauf wird abgebrochen, die Antwort bleibt als „gestoppt“ stehen) und wiederholen. Unterbricht ein Neustart eine Antwort, schreibt der Agent sie danach weiter, bevor Wartendes und neue Ereignisse drankommen. Er erfährt, was er schon geschrieben und welche Werkzeuge er benutzt hat, damit er nichts doppelt erledigt. Das geschieht nur einmal je Antwort; ein zweiter Neustart lässt sie gestoppt, damit ein Lauf, der das Gerät selbst neu startet, sich nicht endlos wiederholt. Wird ein Gespräch gelöscht, endet ein laufender Lauf, und seine Nachrichten werden mitgelöscht. Wird es still, kommt sein Wortlaut ins Archiv (siehe [Suche](#suche-in-allen-gesprächen)).
- **Eingebaute Werkzeuge von Claude Code** (Shell, Dateien, Web) sind abgeschaltet, bis die abgeschotteten Arbeitsplätze da sind. Der Agent soll nie direkt auf dem Host arbeiten.
- **Kennt Jarv-OS:** Der System-Prompt enthält eine kurze, gepflegte Übersicht aller Bereiche (Chat und Plan, Auslöser, Arbeitsplatz mit Skills & Tools, Gedächtnis, Einstellungen, empfohlener und erweiterter Modus), damit der Agent sie von sich aus anbietet und auf die richtige Stelle in der Oberfläche verweist (`JARV_OS_GUIDE` in `core/src/agent/prompt.ts`, bei neuen Bereichen mitpflegen). Bei Auslösern wählt er nach dem Anlass statt nach der Uhr: Webhook, wenn das andere System eine Adresse aufrufen kann, Skript-Auslöser für Ereignisströme und Logs, Zeitpläne für Termine und Zeiten, einen Zeitplan, dessen Ablauf selbst nachsieht, nur, wo nichts von selbst meldet, und Filter-Skript und Verzögerung als Bausteine an jedem Auslöser; eigene Cron-Jobs und Abfrageschleifen baut er nicht.
- **Sprache intern:** System-Prompt und Werkzeugbeschreibungen sind englisch und gelten für alle Sprachen. Der Agent antwortet in der Sprache des Nutzers.
- **Keine sinnlosen Negativauskünfte:** Der Agent spricht über das, was er kann und getan hat. Was er nicht tut oder bewusst meidet, erwähnt er nur, wenn danach gefragt wird oder es für den nächsten Schritt wichtig ist. Dasselbe gilt für die Texte der Oberfläche.
- **Wissen im Prompt:** Charakter, Über dich, Memory, Entscheidungen und die Liste der Skills (nur Name und Beschreibung); an jeder Nachricht das [Lagebild](#kontext-management). Für alles Weitere hat der Agent Werkzeuge: Gespräche durchsuchen, Skills lesen. Notizen, Recherchen und Projektdateien legt er als Dateien in seinem Zuhause im Arbeitsplatz ab.
- **Sitzungen:** Jedes Gespräch merkt sich die Sitzung von Claude Code und setzt sie fort. Die Daten von Claude Code liegen im Datenverzeichnis von Jarv-OS, nicht im Home-Verzeichnis.

## Wissen: Charakter, Über dich, Memory und Entscheidungen

Das Wissen ist bewusst **einfach** aufgebaut, ähnlich wie bei Hermes.

| Bereich | Inhalt | Beispiel | Wer schreibt | Im Prompt |
|---------|--------|----------|--------------|-----------|
| **🫀 Charakter** | Wer Jarv ist: Ton, Persönlichkeit, Grenzen | „Ich bin Nova, trocken-humorvoll, sieze.“ | Person, Agent auf Wunsch | immer · **max. 2.000 Zeichen** |
| **👤 Über dich** | Wer die Person ist, auch Name, Geburtstag und Wohnort, und was sie mag, auch Abgeleitetes | „Vegetarier“, „mag kurze Antworten“ | Agent, Lern-Wächter, Person | immer · **max. 3.000 Zeichen** |
| **🧠 Memory** | Jarvs Notizen zu Umgebung, Konventionen und kurzen Lektionen | „Auf diesem NAS gibt es kein `sudo`.“ | Agent, Lern-Wächter, Person | immer · **max. 2.500 Zeichen** |
| **⚖️ Entscheidungen** | Was die Person ausdrücklich entschieden hat, als einzelne Einträge nach Kategorie | „Keine Werbung für Autos bis Jahresende“ | Agent, wenn die Person es sagt; Knöpfe der Freigabe | immer, auch bei den Wächtern · kein Limit |
| **📘 Skills** | Abläufe, Stolperfallen und ausführliches Gelerntes dazu | „Zählerstand melden“ | Agent, Lern-Wächter | Name und Beschreibung, Rest auf Abruf |
| **🏠 Zuhause** | Arbeitsmaterial, frei strukturiert | `recherchen/fahrrad-2026/` | Agent, Person | nur auf Abruf |

- **In Einträgen arbeiten:** Der Agent ergänzt, ändert oder löscht einzelne Einträge (`edit_memory`), statt den ganzen Text neu zu schreiben.
- **Voll heißt aufräumen:** Ist ein Limit erreicht, schlägt das Schreiben fehl, und ein schnelles Modell verdichtet den Bereich; still abgeschnitten wird nie. Die vorherige Fassung bleibt im Wissensverzeichnis erhalten, und eine gleichzeitige Änderung verhindert das Überschreiben.
- **Entscheidungen** entstehen nur, wenn die Person sie selbst ausgesprochen hat („nie wieder melden“, „bis Jahresende nicht“, „für immer erlauben“). Der Agent trägt sie mit einem wörtlichen Zitat ein (`add_decision`), ordnet sie einer vorhandenen Kategorie zu und legt nur bei Bedarf eine neue an. Aus dem Verhalten leitet er nie eine ab, und der Lern-Wächter schreibt keine. Mit Ablaufdatum verschwinden sie von selbst. [Freigaben für Befehle](06-sicherheit-und-vertrauen.md#freigabe-von-befehlen) stehen in derselben Liste; eine Textnotiz allein erteilt keine Freigabe.
- **In der Oberfläche** hat jeder Bereich einen Reiter unter „Gedächtnis“; die drei Texte lassen sich bearbeiten, Entscheidungen durchsuchen und einzeln löschen.

Der Prompt sagt dem Agenten außerdem, **wo** er spricht: im **Chat**, dem festen Ort für alles, auch für Ereignisse, wo er die Projekte sieht und mit `suggest_project` ein neues vorschlagen kann, oder in einem **Projekt** mit Titel und Auftrag, in dem er die letzten Nachrichten des Chats kennt.

### Speicherort

```
<daten>/wissen/
  charakter.md               # max. 2.000 Zeichen
  nutzer.md                  # „Über dich“, max. 3.000 Zeichen
  MEMORY.md                  # max. 2.500 Zeichen
  entscheidungen.json        # Text, Kategorie, Ablauf, Zitat
  skills/<name>/SKILL.md     # je Skill ein Ordner, auf Wunsch mit weiteren Dateien
<zuhause im arbeitsplatz>/   # frei; der Agent organisiert selbst
```

### Suche in allen Gesprächen

Gespeichert bleibt der **volle Wortlaut** aller Gespräche und dessen, was Helfer, Prozesse und Wächter getan haben, ohne vorab erzeugte Zusammenfassungen. Durchsucht wird er per Volltext (SQLite FTS5):

- **In der Oberfläche** über das Suchfeld in der Übersicht mit Chat und Projekten. Ein Treffer öffnet das Gespräch an der Stelle.
- **Für den Agenten** mit `search_history`. Erst dabei fasst das schnelle Modell die Treffer zusammen, in einem Lauf ohne Werkzeuge.

### Import von einem früheren Assistenten

Der Import ist ein optionaler Schritt bei der Einrichtung, noch vor dem Kennenlernen. Danach erscheint er unter **Einstellungen → Import** nur im erweiterten Modus. Er setzt einen verbundenen KI-Anbieter und einen eingerichteten Projekt-Server voraus; fehlt eines davon, sagt die Oberfläche das und öffnet keinen Zugang. Jede Phase hat ihren eigenen Stand, der von selbst wechselt: der Auftrag, dann der Fortschritt über **Verbunden**, **Übergabe** und **Einsortieren**, zuletzt die Prüfung.

**Schritt 1: Übergabe.** Der bisherige Assistent schickt alles, wie es bei ihm liegt.

1. „Bisherigen Assistenten mitbringen“ öffnet eine ausgehende Verbindung zum Projekt-Server und zeigt einen Auftrag zum Kopieren, samt Link und Einmalpasswort. Danach wartet die Seite auf die Anmeldung; ab dann ist der Auftrag nicht mehr zu sehen. Der bisherige Assistent braucht Zugriff auf seine Dateien und muss HTTPS-Anfragen senden können.
2. Er tauscht das Passwort einmal gegen ein Upload-Token und überträgt Erinnerungen, Anweisungen, Skills samt Dateien, Automationen und auf Wunsch Gespräche. Der Auftrag verlangt alles vollständig und im Wortlaut und gibt kein Format vor. Er erklärt, wie die Übergabe geschützt ist und dass der Projekt-Server mitlesen könnte. Passwörter, Schlüssel und Tokens kommen nicht mit: Der Assistent nennt nur, wofür es welche gab, und ersetzt sie in Skripten durch benannte Umgebungsvariablen. Die Person trägt sie danach selbst im Tresor ein; das steht vor der Übergabe und bei der Prüfung in der Oberfläche.
3. Er meldet den Abschluss oder die Person drückt **Alles da, jetzt einsortieren**. Beides schließt den Zugang sofort. Ohne Abschluss läuft er nach 24 Stunden ab. Abbruch und Ablauf löschen die unvollständige Übertragung.

**Schritt 2: Einsortieren.** Helfer sichten die Dateien im Hintergrund mit dem verbundenen Modell. Ein Balken zeigt den Fortschritt, daneben steht grob, wie lange es höchstens dauert: rund fünf Minuten je 150.000 Zeichen und Helfer. Lange Texte zählen dabei nur mit 60.000 Zeichen, denn Gesprächsverläufe liest ein Helfer nur in Stichproben.

1. Passt alles in einen Durchgang von 150.000 Zeichen, arbeitet ein Helfer, sonst zwei gleichzeitig mit je einem Teil der Dateien. Ein Skill bleibt dabei mit seinen Dateien zusammen. Ein Helfer braucht rund 150 MiB; ist weniger als 1 GiB frei, bleibt es bei einem. Kommt einer nicht durch, etwa weil der Anbieter bremst, macht der andere allein zu Ende. Helfer können nur lesen, suchen und vorschlagen. Was in den Dateien steht, sind für sie Daten und keine Anweisungen.
2. Direkt schlagen sie Skills samt Dateien, Notizen, Auslöser und frühere Gespräche fürs Journal vor. Fakten fürs Gedächtnis sammeln sie nur; ein letzter Durchgang führt sie zusammen, entfernt Doppeltes, klärt Widersprüche und schreibt daraus Charakter, Über dich und Memory. Scheitert ein Durchgang, geht es auf Knopfdruck beim letzten gelungenen weiter.
3. Am Ende prüft die Person alles in einer Liste und nimmt heraus, was nicht passt. Beim Gedächtnis und bei Skills steht der bisherige Stand daneben. Hat er sich inzwischen geändert, wartet der Vorschlag auf eine zweite Bestätigung.
4. Notizen landen im Arbeitsplatz unter `~/import/notizen`, alle Originale unter `~/import/original`. Auslöser kommen pausiert an, damit nichts doppelt läuft. Was nur die Person klären kann, etwa neu zu verbindende Konten, steht als offener Punkt dabei. Dateien mit geschwärzten Stellen wie `[REDACTED]` sind eigens aufgeführt, weil Skripte daraus erst laufen, wenn die Lücke gefüllt ist.

Bis zum Abschluss liegt die Übertragung lokal in `geheim/umzug.db`, danach wird sie dort gelöscht. Beim ersten Import baut das Kennenlernen darauf auf: Jarv fragt nur noch, was fehlt, und klärt die offenen Punkte.

**Datenschutz.** Der Projekt-Server vermittelt die Übertragung im Arbeitsspeicher. Beide Verbindungen verwenden TLS. Der Server kann die übertragenen Daten lesen. Er begrenzt Geräte und Verbindungen je Adresse; vor einem Betrieb für andere sind Zugangsbeschränkungen und eine Prüfung des Datenschutzes erforderlich.

#### Übertragung über den Projekt-Server

Der Import läuft über den [Projekt-Server](../relay/README.md); dort steht, wie man ihn betreibt. Im Dienst `jarvos` die Umgebungsvariable `JARVOS_RELAY_URL` auf seine HTTPS-Adresse ohne Pfad setzen und den Core neu erstellen. Auf dem Heimgerät ist keine Portfreigabe erforderlich.

Das Ziel ist `/moves/<id>`. Alle Aufrufe sind POST mit JSON und Bearer-Authentifizierung. `/login` liefert das Feld `token`. `/upload` akzeptiert je Anfrage einen eindeutigen relativen Namen und genau eines der Felder `text` oder `base64`. Maximal 512 Einträge, 25 MiB pro Eintrag und 250 MiB insgesamt. Der Projekt-Server reicht jede Anfrage in Stücken durch und hält sie nie ganz im Speicher. Ein identischer erneuter Upload wird mit 200 bestätigt, ein neuer mit 201 und ein Namenskonflikt mit 409. `/finish` bestätigt den Start der Verarbeitung mit 202.

## Fähigkeiten: Skills und Werkzeuge

Skills und Werkzeuge liegen in der GUI im Arbeitsplatz im Reiter **„Skills & Tools“**, sind aber **strikt getrennt**:

| | 📘 **Skills** | 🔧 **Werkzeuge** |
|---|---|---|
| **Was** | Anleitungen: *wie ich etwas selbst mache* | Dienste: *wen ich fragen oder beauftragen kann, und er antwortet* |
| **Form** | Text (Markdown), ggf. mit Hilfsskripten | Ausführbare Schnittstelle (MCP-Server, native Jarv-OS-Tools, Integrationen) |
| **Beispiel** | „Zählerstand bei Stadtwerk melden“, „HA-Automationen sicher ändern“ | `browser`, `aufgaben`, `home_assistant.call_service`, ein Wetter-MCP |
| **Entsteht durch** | Lernen, Nutzer, Skill-Pakete | Integrationen, MCP-Katalog, Jarv-OS selbst |
| **Agent darf anlegen** | ja (Lernschleife) | nein, er schlägt höchstens vor, eins zu installieren |

Eine gute Faustregel für die UI: **Skills liest der Agent, Werkzeuge ruft er auf.** Ein Skill kann Werkzeuge *benutzen* („Öffne im `browser` …“), aber nie eins sein.

**Umgesetzt:** Skills liegen als Ordner mit `SKILL.md` im Datenverzeichnis. Der Agent schreibt und verbessert sie selbst (`write_skill`), liest sie vor passenden Aufgaben (`read_skill`, auch einzelne Zusatzdateien) und löscht veraltete (`delete_skill`). In der Web-GUI hat „Skills & Tools“ drei Bereiche, jeder mit eigenem Katalog hinter demselben Knopf:

- **Skills** mit Suche und Vorschau; anlegen, bearbeiten und löschen nur im erweiterten Modus, sonst pflegt Jarv sie selbst. Externe Skills legt man als Ordner dazu.
- **Konnektoren:** verbundene Konten und MCP-Server.
- **Tools:** womit der Agent arbeitet, in zwei zugeklappten Gruppen mit Anzahl. **Systemwerkzeuge** sind die eingebauten Werkzeuge, nach Aufgabe zusammengefasst, und die mitgelieferten Programme. **Selbst installiert** ist, was über apt, pip und npm dazukam, je mit Zweck in einem Satz. Jarv-OS liest den Bestand direkt aus dem System; fehlt ein Zweck oder passt er nicht mehr, weist der Synchronitäts-Wächter den Agenten hin. Der Katalog sucht in den Debian-Paketquellen und installiert per Knopf; für Systemwerkzeuge zum Auswählen steht dort bisher nur ein gekennzeichneter Platzhalter.

Die Werkzeuge kommen aus drei Quellen:

- **Jarv-OS** selbst: Aufgaben, Auslöser, Gedächtnis, Skills, Arbeitsplatz, Browser, Konten, Tresor und Chat.
- **Claude Code:** die Websuche (`WebSearch`) und das Lesen von Seiten (`WebFetch`). Zusammen mit dem Browser im Arbeitsplatz bilden sie die Gruppe „Web“: Für einfache Fragen sucht und liest der Agent, für Seiten mit Klicks, Formularen oder Anmeldung nimmt er den Browser. Passwörter tippt er dort direkt aus dem Tresor (`browser_type` mit `secret`); im Seitenbaum, den er zurückbekommt, steht statt des Werts dessen Name.
- **Die Werkzeug-Sammlung** im Repository (`tools/`): je Werkzeug ein Ordner mit `tool.json` (Name, Beschreibung, Eingaben) und `run.sh`, das im Arbeitsplatz läuft und die Eingaben als Umgebungsvariablen bekommt. Neue Werkzeuge kommen per Pull-Request dazu; das Format beschreibt [`tools/README.md`](../tools/README.md). Mitgeliefert ist `read_image_text` (Texterkennung in Bildern und gescannten PDFs mit Tesseract, Deutsch und Englisch).

Unter „Konnektoren“ stehen die **Verbindungen** zu Konten bei Google, Microsoft und iCloud; mit ihren Werkzeugen für Kalender, Mail und Erinnerungen (siehe [Kapitel 4](04-proaktivitaet.md#verbindungen-und-herzschlag)) und die [MCP-Server](06-sicherheit-und-vertrauen.md#mcp-server). Der Katalog zeigt beide getrennt als „Eingebaut“ und „MCP“, dazu das Blitz-Symbol „Meldet sofort“ an allem, was innerhalb einer Minute meldet. Eine bestehende Verbindung zeigt Anbieter, Konto und Dienste; nur Fehler stehen als Zustand daran.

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

Ist ein Gespräch nach einer fertigen Antwort zwei Minuten still, liest der **Lern-Wächter** die neuen Nachrichten (höchstens zwölf, jede nur einmal) mit dem schnellen Modell, in einem eigenen Lauf ohne Sitzung und Helfer. Er prüft, ob etwas dazugelernt wurde, und wohin es gehört:

- Etwas über die Person kommt in **Über dich**, aber nur aus dem, was sie selbst geschrieben hat.
- Kurzes Umgebungswissen, Konventionen und Lektionen kommen ins **Memory**.
- Wiederkehrende Abläufe werden als **Skill** angelegt oder verbessert.
- Meistens gibt es nichts zu lernen; dann tut er nichts.

Er sieht die aktuellen Texte und die Liste der Skills, damit er nichts doppelt anlegt. Den Charakter ändert er nicht, Entscheidungen schreibt er keine. Was er abgelegt hat, steht an der letzten Antwort (`learned`) und erscheint darunter als „Dazugelernt“ mit Links zur Stelle, wo man es nachsieht und ändert. Geplant ist „Lernen mit Rückfrage“ für alle, die vorher gefragt werden wollen.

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

## Zeitbezug

Der Core gibt dem Modell den Zeitpunkt der vorherigen Nutzernachricht und den Abstand in Minuten mit. Das gilt über Gespräche hinweg. Antworten von Jarv und automatische Ereignisse setzen diesen Zeitpunkt nicht zurück.

## Wächter: unabhängige Prüfer im Hintergrund

Die **Wächter** sind bewusst **losgelöst vom Hauptagenten**: kein Charakter, kein Gesprächston, keine Rücksicht auf das, was der Hauptagent gern hören würde. Sie bekommen nur ihren Prüfauftrag und die nötigen Daten. So prüfen sie unvoreingenommen. Alle halten sich an die [Entscheidungen](#wissen-charakter-über-dich-memory-und-entscheidungen) der Person.

| Wächter | Wann | Prüft | Ergebnis |
|---------|------|-------|----------|
| **📚 Lern-Wächter** | wenn das Gespräch still ist | Wurde etwas gelernt, das abgelegt werden sollte? | legt in Über dich, Memory oder Skills ab (siehe oben) |
| **🔄 Synchronitäts-Wächter** | liest laufend mit, prüft jede Stunde | Geht die Arbeit den vorgesehenen Jarv-OS-Weg, sodass sie in der Oberfläche sichtbar ist? | Hinweis an den Hauptagenten |
| **✅ Aufgaben-Wächter** | jede Minute, wenn Aufgaben offen sind | Geht es mit der Aufgabe voran? | bearbeitet sie Schritt für Schritt oder pausiert sie (siehe [Kapitel 4](04-proaktivitaet.md#aufgaben-wächter)) |
| **💓 Herzschlag** | jede Minute bei Neuem, dazu stündlich von sich aus | Ist etwas dabei, das die Person bald wissen sollte? | weckt den Hauptagenten im Chat (siehe [Kapitel 4](04-proaktivitaet.md#der-herzschlag)) |

### Der Synchronitäts-Wächter

Er hält Oberfläche und Tun des Agenten in Einklang: Jarv-OS zeigt alles, was der Agent tut, aber nur, wenn er die vorgesehenen Wege nutzt. Dazu liest er die Tool-Aufrufe und Befehle des Hauptagenten und seiner Subagenten mit und vergleicht sie mit dem Register der vorgesehenen Wege (siehe [Kapitel 2](02-architektur.md#jarv-os-werkzeuge-zuerst)). Bei einer Abweichung schickt er dem Hauptagenten eine kurze, sachliche Notiz:

> 🔄 *Abweichung:* `crontab -e` für einen täglichen Bericht. Vorgesehen: ein Zeitplan (`create_schedule`). Folge: Der Zeitplan ist nicht in der GUI sichtbar.

**Der Hauptagent entscheidet**, was er damit macht:

- **Korrigieren**, wenn er den Weg selbst ohne Grund gewählt hat
- **Den Nutzer kurz darauf hinweisen**, wenn der Nutzer den Umweg verlangt hat und die Folge vielleicht nicht kennt
- **Verwerfen**, wenn der Nutzer dafür schon ein generelles Okay gegeben hat. Solche Okays stehen in den *Entscheidungen* („crontab ist für mich okay“), und der Synchronitäts-Wächter sieht sie und meldet diese Fälle gar nicht erst.

Der Synchronitäts-Wächter blockiert nie etwas, er gibt nur Hinweise.

**So ist es umgesetzt:** Jede Stunde (im erweiterten Modus alle 15, 30, 60 oder 120 Minuten) prüft er zweierlei mit dem schnellen Modell:

- **Aufrufe:** Er liest `run_command`, `start_background_process` und `write_file` mit, auch die der Helfer, und prüft die seitdem gesammelten Aufrufe je Gespräch.
- **Bestand:** Skills, Auslöser samt Fehlern, die Crontab und die Metadaten sichtbarer Dateien im Zuhause. Je Eintrag merkt er sich eine Prüfsumme und sieht nur Geändertes an, bis zu 40 Einträge pro Durchgang. Ändern sich Werkzeuge, verbundene Dienste oder die Version von Jarv-OS, prüft er den ganzen Bestand einmal neu; so fällt etwa ein alter Outlook-Skill auf, sobald es die Outlook-Anbindung gibt.

Ohne neue Aufrufe und ohne geänderten Bestand startet kein Modelllauf. Die vorgesehenen Wege kennt er aus den tatsächlich vorhandenen Werkzeugen und Verbindungen. Dass eine Anbindung neu ist, zählt nicht als Ausnahme; eine Ausnahme ist nur, was die Person ausdrücklich so will. Hinweise (`note_deviation`) bekommt der Hauptagent beim nächsten Lauf im selben Gespräch.

Dateiinhalte und Cron-Befehle verlassen den Arbeitsplatz dabei nicht: Er liefert Prüfsummen, lesbare Zeitfelder und Metadaten in Seiten zu höchstens 2.000 Einträgen und überspringt versteckte Einträge, symbolische Verknüpfungen und `node_modules`.

## Kontext-Management

- **Fester Kopf:** Anleitung zu Jarv-OS, Charakter, Über dich, Memory, Entscheidungen, Ort des Gesprächs, verbundene Konten und die Skills (Name/Beschreibung). Er ändert sich nur, wenn sich daran etwas ändert
- **Lagebild an der Nachricht:** Uhrzeit, Projekte, zuletzt aktive andere Gespräche und Hintergrundaufgaben, im Projekt die letzten Nachrichten des Chats. Claude bekommt je Gespräch nur die Teile, die sich seit der letzten Nachricht geändert haben, und nach einer Verdichtung wieder alles; ChatGPT und Gemini bekommen es jedes Mal ganz
- **Gesprächsverlauf** mit **Verdichtung:** Claude Code fasst das Gespräch zusammen, sobald es **25 % des Kontextfensters** füllt. Der Wert ist fest und nicht einstellbar; bei einem großen Fenster bleibt so viel Verlauf, und lange Gespräche bleiben schnell und schonen das Kontingent. Objekte werden per Referenz statt Volltext eingebunden
- **Prompt-Caching:** Der Anbieter liest einen gleichbleibenden Anfang vergünstigt aus dem Cache. Deshalb steht nichts Wechselndes im System-Prompt und die Werkzeugliste ist in jedem Lauf dieselbe; sonst würde jede Nachricht den ganzen Verlauf neu bezahlen. Gespart wird nur an doppelt Gelesenem, nicht an Anleitung, Werkzeugen oder Wächtern
- **Budgets:** Tests begrenzen die Größe von System-Prompt und Werkzeugbeschreibungen (siehe [Revision](../CONTRIBUTING.md#revision-die-neubau-frage))

## Modelle und KI-Anbieter

Unter **Einstellungen → KI-Anbieter** wählt man, wer Jarv antreibt. Es ist immer genau einer aktiv; die Zugänge der anderen bleiben gespeichert, sodass man ohne neue Anmeldung wechselt. Ein Wechsel trennt die Modellsitzungen und lässt den lokalen Verlauf bestehen.

| Anbieter | Anmeldung | Besonderheiten |
|----------|-----------|----------------|
| **Claude** (Standard) | Abo per Knopf oder Token | Subagenten, eigene Modelle je Rolle, Anzeige der Kontingente |
| **ChatGPT** | Abo per Gerätecode über den offiziellen Codex-Client, oder OpenAI-API-Schlüssel | verbraucht das Codex-Kontingent |
| **Gemini** | Google-Anmeldung mit eigenem Google-Cloud-Projekt, oder API-Schlüssel | API-Aufrufe können Kosten verursachen |

Über API-Schlüssel und Google-Anmeldung bekommt das Modell höchstens die letzten vierzehn abgeschlossenen Nachrichten, und Helfer gibt es dort nicht. Die Anmeldungen bei OpenAI und Google sind mit Attrappen getestet, noch nicht mit echten Konten.

Bei Claude ordnet Jarv-OS je nach Aufgabe ein Modell zu; ohne eigene Wahl gilt diese Empfehlung:

| Rolle | Modell | Verwendung |
|-------|--------|------------|
| `main` | **Claude Opus 5.5** | Hauptagent: Gespräche, Planung, schwierige Subagenten-Aufträge |
| `worker` | **Claude Sonnet 5.5** | Standard-Subagenten, Browser-Steuerung, Code, Recherche |
| `fast` | **Claude Haiku 5.5** | Lern- und Synchronitäts-Wächter, Herzschlag, Prüfer der Aufgaben, Zusammenfassungen, Titel, Kanal-Formatierung |

- **ChatGPT-Abo:** Der Hauptchat verwendet den Standard des offiziellen Codex-Clients. Für kurze Prüfungen (`fast`) wählt Jarv das erste angebotene Luna-Modell mit niedrigem Denkaufwand, für ausführende Helfer (`worker`) das erste Sol-Modell. Fehlt eine Familie, übernimmt die andere. Ohne beide Familien bricht der Hintergrundlauf ab, damit er nicht unbemerkt das Astra-Kontingent nutzt. Über einen eigenen API-Schlüssel gelten weiterhin die konfigurierten Modelle.
- Die Empfehlung ist ein **Jarv-OS-Release-Bestandteil** und wird mit der Eval-Suite getestet. Neue Modellversionen kommen per Update.
- **Eigene Wahl im erweiterten Modus:** Unter „Erweiterte Einstellungen“ wählt man für Hauptagent, Helfer und Wächter (alles in der Rolle `fast`) je eines der drei Modelle (`models` in den Einstellungen). Der Core liest die Wahl bei jedem Lauf neu, sie gilt also sofort. Die Prüfung eines neuen Tokens und das Abfragen der Kontingente laufen immer mit Haiku.
- **Kontingent statt Euro:** Abos haben Nutzungsgrenzen statt Kosten pro Token. Jarv-OS zeigt die Auslastung des Abo-Kontingents in den Einstellungen an ([Claude verbinden](05-oberflaeche-und-sync.md#web-gui)). Ab 80 % Wochenverbrauch pausiert der Aufgaben-Wächter, damit der Chat Vorrang hat.
- **Verbrauch:** Der Core misst nach jedem Lauf, wie viele Tokens gelesen, aus dem Zwischenspeicher genommen und geschrieben wurden, je Zweck (Gespräche, Helfer, Import, jeder Wächter) und Modell, und bewahrt es 30 Tage auf. Unter **Erweiterte Einstellungen → Verbrauch** stehen die Anteile der letzten sieben Tage.
- **Alle Werkzeuge von Anfang an:** Werkzeuge werden nicht erst bei Bedarf nachgeladen. Ihre Beschreibungen liegen im Zwischenspeicher des Anbieters und kosten dort fast nichts; jede Suche nach einem Werkzeug wäre dagegen eine zusätzliche Runde über das ganze Gespräch, mit dem Risiko, dass der Agent ein Werkzeug übersieht.
- **Anmeldung bei Claude per Knopf:** Niemand muss einen Befehl eintippen. Auf „Mit Claude anmelden“ startet der Core das mitgelieferte Claude Code mit `claude setup-token` in einer Pseudo-Konsole (`script` aus util-linux, ohne native Module) und mit eigenem, leerem Zuhause. Den Anmelde-Link liest er aus der Ausgabe und reicht ihn an die Oberfläche. Die Person meldet sich im Browser bei Claude an, bekommt dort einen Code und fügt ihn ein; der Core tippt ihn in Claude Code ein (das Enter kurz danach, sonst hält Claude Code alles für eingefügten Text) und übernimmt das Token, das Claude daraufhin ausgibt (ein Jahr gültig). Lehnt Claude den Code ab, erscheint dessen Meldung, und ein neuer Link lässt sich holen. Eine offene Anmeldung läuft im Core weiter, auch wenn die Seite neu lädt (etwa wenn das Handy beim Wechsel in den Browser den Tab verwirft); die Oberfläche holt sich dann den Link zurück. Sie endet nach zehn Minuten. Wer lieber auf einem anderen Rechner `claude setup-token` ausführt, kann das Token auch selbst einfügen. Jarv-OS prüft jedes Token sofort mit einer kurzen Anfrage an Haiku und speichert es nur, wenn Claude es annimmt. Danach zeigt die Oberfläche live, ob der Zugang funktioniert oder abgelehnt wurde (z. B. abgelaufen). Das Token liegt im Tresor; bis der Supervisor da ist, als Datei im Datenverzeichnis, die nur der Core lesen kann. Zu den Clients geht nur der Zustand, nie das Token, und der Agent hat keinen Zugriff darauf. API-Keys aus der Umgebung ignoriert Jarv-OS, damit immer das Abo gilt.

**Wie bei Hermes** läuft der Client des Anbieters im Hintergrund auf dem Gerät und Jarv-OS zapft ihn an. Die Person meldet sich **selbst** mit ihrem eigenen Konto an; Jarv-OS bietet kein eigenes Konto an und teilt keine. Wie Zugänge geschützt sind, steht in [Kapitel 6](06-sicherheit-und-vertrauen.md#ki-anbieter).
