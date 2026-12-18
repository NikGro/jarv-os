# 4 · Proaktivität

## Grundsatz: Alles landet im Chat

Proaktive Nachrichten wirken oft „dumm“, wenn sie in einer frischen, leeren Sitzung entstehen: Der Agent weiß dann nicht, worüber man gerade gesprochen hat. Deshalb gilt in Jarv-OS:

> **Herzschlag, Zeitpläne und Ereignis-Auslöser lösen ihre Antwort im Chat aus**, mit dem aktuellen, frischen Kontext.

- **Chat:** Jede Person hat genau einen, fest und dauerhaft (siehe [Chat und Projekte](05-oberflaeche-und-sync.md#chat-und-projekte)). Zeitpläne, Webhooks, Beobachter und Aufgaben gehören einer Person; ihre Ereignisse kommen in deren Chat. Was aus der Zeit vor den Konten niemandem gehört, gehört der ersten Person.
- Ein Auslöser erscheint dort als kleine **Ereigniskarte** (z. B. `⏰ Zeitplan: Morgenbriefing` oder `✉️ Neue Mail von Stadtwerke`), und der Agent antwortet direkt darunter, so als hätte man ihm gerade etwas gesagt.
- **Läuft gerade ein Gespräch**, wartet das Ereignis, bis der Agent seine aktuelle Antwort fertig hat, und kommt dann dran. Dringendes (z. B. Wasseralarm) darf sofort dazwischen.
- **Größere Arbeit** (eine lange Recherche, ein Build, ein Bericht) gibt der Agent an **Helfer** ab, die parallel arbeiten, oder startet sie als **Hintergrundprozess**. Ist ein Prozess fertig, kommt sein Ergebnis als Ereignis zurück ins Gespräch, und der Agent formuliert die Nachricht mit dem aktuellen Kontext. Kurz gesagt: Die Arbeit läuft im Hintergrund, die Antwort kommt im Gespräch.
- Mit Ereignissen, die nichts Neues bringen, bleibt der Agent still: Er antwortet nur mit `NOTHING_TO_REPORT`, und Ereigniskarte und Antwort verschwinden wieder, damit das Gespräch nicht zugemüllt wird.

**Umgesetzt:** Der Core legt für jedes Ereignis eine Nachricht mit der Rolle `event` im Chat der Person an, der der Auslöser gehört (Herkunft, Titel, Auftrag, bei Webhooks der mitgeschickte Inhalt, bei Beobachtern die passenden Zeilen). Der Chat-Dienst beantwortet sie wie eine Nachricht des Nutzers, in derselben Warteschlange; im Prompt ist sie als „nicht vom Nutzer geschrieben“ markiert. In der Web-GUI erscheint sie als kleine, aufklappbare Karte über der Antwort. Eine Ausnahme ist ein beendeter **Hintergrundprozess**: Er weckt den Agenten in dem Gespräch, in dem er gestartet wurde, mit Exit-Code und letzten Zeilen als Daten.

## Die Auslöser

### Herzschlag: immer an

- Rhythmus: **alle 30 Minuten**, nicht abschaltbar. Im [erweiterten Modus](05-oberflaeche-und-sync.md#empfohlener-und-erweiterter-modus) wählt man im Arbeitsplatz unter „Wächter“ 15, 30, 60 oder 120 Minuten (`heartbeat.intervalMinutes` in den Einstellungen); im empfohlenen Modus gilt immer 30.
- **Erster Blick ohne Modell:** Der Core stellt die offene Arbeit **je Person** zusammen: ihre offenen Aufgaben und Projekte, in denen seit sieben Tagen niemand geschrieben hat. Gibt es welche und haben sie sich seit dem letzten Wecken geändert, weckt er den Agenten im Chat dieser Person mit ihrer Liste. Sonst kostet der Herzschlag nichts.
- **Im Hintergrund:** Der Herzschlag steht nicht im Chat. Er steht im Arbeitsplatz unter „Wächter“ bei den Wächtern von Jarv-OS, mit Takt und letztem Blick; jedes Wecken ist dort ein Durchgang; im Chat steht nur, was der Agent daraufhin der Person sagt.
- Der Agent macht weiter, was er selbst erledigen kann, erinnert an das, was heute zählt, und bleibt still, wenn nichts ansteht.
- Er arbeitet **auch nachts**. Ist Claude nicht verbunden, schweigt er; was dabei anstand, weckt ihn danach.
- Sobald es [offene Arbeit](#offene-arbeit-dranbleiben-bis-es-erledigt-ist) als eigenes Objekt gibt, kommt sie in diese Zusammenstellung, und ein erster Blick mit **Haiku 5.5** entscheidet, ob es etwas zu tun gibt.

### Zeitpläne

Einmalig oder wiederkehrend („Werktags 7:00 Morgenbriefing“, „In 2 Stunden“, „Alle 30 Minuten“). Der Agent legt sie selbst an (`create_schedule`), wenn er gebeten wird oder etwas für später zusagt; seine Anweisungen verbieten ihm, ein Wiederkommen zu versprechen, ohne einen Zeitplan oder eine eigene Aufgabe dafür anzulegen. Alle stehen unter „Auslöser“, wo man sie auch selbst anlegt, pausiert und löscht.

- **Arten:** einmal zu einem Zeitpunkt; täglich zu einer Uhrzeit an gewählten Wochentagen; in festem Abstand (ab 5 Minuten).
- **Zeitzone:** Uhrzeiten gelten in der Zeitzone von Jarv-OS. Die übernimmt die Web-GUI beim ersten Öffnen aus dem Browser; ändern lässt sie sich in den Einstellungen. Die Sommerzeit wird beachtet.
- **Nächster Lauf:** Den berechnet der Core und speichert ihn am Zeitplan, damit alle Geräte ihn zeigen. Ein einmaliger Zeitplan schaltet sich nach dem Lauf ab. Abstände zählen ab der Erstellung, damit ein Neustart sie nicht verschiebt.
- **Verpasst:** War der Core aus, wird ein Lauf nachgeholt, wenn er höchstens eine Stunde her ist. Ältere werden übersprungen, damit nach einem langen Ausfall nicht alles auf einmal kommt.
- **Bausteine:** Wie jeder Auslöser kann ein Zeitplan ein Filter-Skript und eine Verzögerung haben (siehe [Bausteine](#bausteine-filter-skript-und-verzögerung)). So prüft „alle 30 Minuten: ist das Paket da?“ billig selbst und weckt nur bei Neuigkeiten.

### Ereignis-Auslöser

- **Webhooks** mit eigener Adresse und Geheimschlüssel (**umgesetzt**), angelegt unter „Auslöser“ oder vom Agenten selbst (`create_webhook`, `update_webhook`), der dann sagt, wo die Adresse hingehört: `POST /hooks/<id>`, der Schlüssel als `Authorization: Bearer`, Kopfzeile `X-Jarvos-Key` oder `?key=`. Unbekannte Webhooks und falsche Schlüssel sehen gleich aus (404); pausierte antworten mit 409, Aufrufe im Abstand unter 10 Sekunden mit 429. Mitgeschickter Inhalt (bis 4000 Zeichen) kommt als nicht vertrauenswürdige Daten zum Auftrag, nie als Anweisung.
- **Verbindungen** zu Konten (Mail und Kalender, **umgesetzt**, siehe [unten](#verbindungen-und-ereignis-wächter)); später auch Home Assistant und RSS
- **Filter ohne Modell** vor dem Wecken (Absender, `grep` auf den Betreff, Grenzwerte)

### Beobachter: Befehl plus Filter

Ein **Beobachter** (**umgesetzt**) hält einen lang laufenden Befehl im Arbeitsplatz am Laufen, etwa `tail -F ~/app/log.txt` oder `journalctl -f`, und schickt jede Zeile seiner Ausgabe (stdout und stderr) durch einen Filter wie bei `grep -E`, auf Wunsch ohne Rücksicht auf Groß- und Kleinschreibung. Nur passende Zeilen wecken den Agenten, ohne Modell davor.

- **Anlegen:** in der Web-GUI unter „Auslöser“ oder durch den Agenten selbst (`create_watcher`, `update_watcher`), etwa wenn man ihn bittet, „ein Auge auf die Logs zu haben“. Er probiert den Befehl vorher mit `run_command` aus.
- **Sammeln statt Fluten:** Treffer sammelt der Core 5 Sekunden lang und weckt höchstens **einmal pro Minute** je Beobachter, mit bis zu 50 Zeilen; was darüber hinausgeht, wird nur gezählt. Die Zeilen kommen als nicht vertrauenswürdige Daten zum Auftrag, nie als Anweisung.
- **Neustart:** Endet der Befehl, zeigt der Beobachter den Exit-Code und die letzten Zeilen der Ausgabe als Grund und startet ihn neu, erst nach 30 Sekunden, dann mit wachsendem Abstand bis 15 Minuten. Ändert man Befehl oder Filter, startet er sofort neu.
- **Sicher filtern:** Gefiltert wird mit `grep` im Arbeitsplatz. Dessen Ausdrücke kommen ohne Rückverfolgung aus; ein ungünstiger Filter kann also weder den Core noch den Arbeitsplatz lahmlegen. Ein ungültiger Filter beendet den Beobachter mit der Meldung von `grep`.
- **Grenze:** Der Befehl läuft mit den Rechten des Arbeitsplatzes. Die Docker-Container des Geräts sieht er dort nicht; das Beobachten von Container-Logs („welcher Dienst ist abgestürzt?“) kommt mit dem Supervisor des OS.

### Bausteine: Filter-Skript und Verzögerung

Die Auslöser bleiben nach ihrem Anlass getrennt (Zeitplan, Webhook, Beobachter). Jeder lässt sich mit denselben Bausteinen erweitern, die ohne Modell und ohne Tokens laufen (**umgesetzt**):

1. **Filter-Skript:** Schlägt der Auslöser an, läuft zuerst ein Skript im Arbeitsplatz (höchstens zwei Minuten). Es bekommt den Inhalt des Ereignisses in `$JARVOS_PAYLOAD`: den Body des Webhooks oder die passenden Zeilen des Beobachters; bei Zeitplänen ist er leer. Gibt das Skript nichts aus, endet der Durchgang still. Sonst ersetzt seine Ausgabe den Inhalt und kommt als nicht vertrauenswürdige Daten zum Auftrag. Schlägt es fehl, steht der Grund am Auslöser, und der Agent schläft weiter.
2. **Verzögerung:** Danach wartet der Auslöser auf Wunsch bis zu einem Tag, bevor er den Agenten weckt. Die wartende Weckung steht am Auslöser (`pending`) und übersteht einen Neustart; schaltet man den Auslöser in der Zwischenzeit aus, verfällt sie.

Beispiel: Webhook „Nachtmodus endet“ → 20 Minuten warten → Morgenbriefing. Unter „Auslöser“ beschreibt jede Zeile ihre Kombination in einem Satz („Bei jedem Aufruf, wenn das Skript etwas ausgibt, meldet sich Jarv nach 20 Minuten.“), darunter steht der Zustand, bei einer wartenden Weckung ihre Uhrzeit. Der Agent setzt die Bausteine selbst (`script` und `delay_minutes` an allen `create_…`- und `update_…`-Werkzeugen der Auslöser); Skripte prüft vorher die [Freigabe](06-sicherheit-und-vertrauen.md#freigabe-von-befehlen), und er testet sie mit `run_command`.

```yaml
name: Rechnungen ablegen
quelle: email
filter: { from: "*@stadtwerke.de", subject_grep: "(?i)rechnung" }
auftrag: "PDF ablegen unter Dokumente/Rechnungen und Aufgabe 'Bezahlen' mit Frist anlegen."
```

## Verbindungen und Ereignis-Wächter

Unter „Skills & Tools → Werkzeuge“ verbindet jede Person ihre Konten (**umgesetzt**). Jede Verbindung gehört der Person, die sie einrichtet; andere sehen sie nicht.

| Anbieter | Dienste | Anmeldung |
|----------|---------|-----------|
| **Google** | Gmail, Google Kalender (Hauptkalender), Google Tasks | OAuth mit PKCE in einem kleinen Fenster; Google leitet auf `/connect/google/callback` zurück |
| **Microsoft** | Outlook-Mail, Outlook-Kalender | Gerätecode: Jarv-OS zeigt einen Code, man gibt ihn auf der Seite von Microsoft ein |
| **iCloud** | iCloud-Kalender, Apple Erinnerungen (CalDAV) | Apple-ID und app-spezifisches Passwort, das Jarv-OS beim Verbinden gleich prüft |

- **Werkzeuge des Agenten:** `list_calendar_events`, `create_calendar_event`, `search_mail`, `read_mail`, `draft_mail`, `list_reminders`, `add_reminder`, `complete_reminder`. Mails liest er und legt **Entwürfe** an; abschicken tut die Person selbst. Ohne passende Verbindung antworten die Werkzeuge mit einem Link auf die Verbindungen, den der Agent weitergibt; im Systemprompt stehen die verbundenen Konten der Person und die Stufe der Proaktivität.
- **Abholen:** Alle 5 Minuten fragt der Core jedes Konto, was seit dem letzten Mal neu ist: neue Mails im Posteingang und neue oder geänderte Termine. Beim ersten Mal merkt er sich nur den Stand. Schlägt das fehl, steht die Verbindung mit dem Grund auf „Fehler“; das nächste Abholen versucht es wieder. Abgelaufene Zugänge erneuert er selbst.
- **App-Registrierung:** Google und Microsoft verlangen eine registrierte App. Ihre Kennungen kommen über Umgebungsvariablen (`JARVOS_GOOGLE_CLIENT_ID`, `JARVOS_GOOGLE_CLIENT_SECRET`, `JARVOS_MICROSOFT_CLIENT_ID`, siehe README); fehlen sie, bietet die Oberfläche nur iCloud an und nennt, was fehlt.

### Der Ereignis-Wächter

Was das Abholen findet, geht an den **Ereignis-Wächter**: einen Lauf mit Haiku 5.5 ohne Sitzung und ohne Charakter, mit fester Anweisung, die niemand umschreiben kann. Er hat nur eine Aufgabe: Für jeden Eintrag, den die Person bald wissen sollte, ruft er `notify_agent` mit einem Satz auf. Nur dann weckt der Core den Hauptagenten im Chat der Person, mit den Sätzen als Auftrag und den neuen Einträgen als nicht vertrauenswürdige Daten. Der Hauptagent entscheidet mit seinem Wissen über die Person, ob er sich meldet, etwas tut oder still bleibt (`NOTHING_TO_REPORT`). Jeder Durchgang steht im Arbeitsplatz unter „Wächter“; Durchgänge ohne Meldung kommen nicht ins Journal.

**Stufen der Proaktivität** (erweiterter Modus, Standard „mittel“, `proactivity` in den Einstellungen):

| Stufe | Ereignis-Wächter | Agent |
|-------|------------------|-------|
| **Niedrig** | schweigt, Neues wird verworfen | nutzt die Konten nur, wenn man fragt |
| **Mittel** | meldet, was bald wichtig ist: Nachrichten echter Menschen, die etwas erwarten, geänderte Termine, Einladungen, Fristen, Zahlungen, Lieferungen, Sicherheitshinweise | darf sich bei Kalender und Mail selbst passende Zeitpläne anlegen und sagt es |
| **Hoch** | meldet alles, was die Person interessieren könnte; nur Werbung und Newsletter fallen weg | ergreift von sich aus die Initiative bei Terminen und Mails |

## Offene Arbeit: dranbleiben, bis es erledigt ist

Das wichtigste Versprechen: **Der Agent sagt nie „ich mache das“ und tut dann nichts.** Dafür gibt es drei Mechanismen, die ineinandergreifen.

### 1. Jede übernommene Aufgabe wird zu offener Arbeit

Sobald der Agent etwas übernimmt, das nicht in derselben Antwort fertig wird, entsteht ein Eintrag **„Offene Arbeit“** (intern: ein Ziel). Er hat einen Auftrag, einen Status und eine Liste von Schritten.

- Die offene Arbeit steht **immer im Kontext** des Hauptagenten („Du arbeitest gerade an: 1. Fahrrad finden – wartet auf Antwort des Verkäufers. 2. Steuerunterlagen sortieren – 3 von 7 Ordnern.“).
- Sie wird **nur geschlossen**, wenn ein **unabhängiger Prüfer** (Haiku 5.5, ohne Charakter) bestätigt, dass sie erledigt ist, oder wenn der Nutzer sie abbricht. Der Agent selbst kann sie nicht einfach als erledigt erklären.

### 2. Kein Gesprächsende mit leerem Versprechen

Bevor eine Antwort des Agenten abgeschlossen wird, prüft das System (Haiku 5.5):

> Kündigt die Antwort Arbeit an („ich schau mal nach“, „ich mach mich gleich dran“, „ich melde mich“), ohne dass etwas Echtes dahintersteht, also kein laufender Subagent, keine offene Arbeit, kein Zeitplan?

Wenn ja, **darf die Antwort nicht enden**. Der Agent bekommt sofort den Auftrag zurück: „Du hast angekündigt, X zu tun, aber nichts gestartet. Tu es jetzt, oder lege offene Arbeit bzw. einen Zeitplan dafür an.“ Technisch ist das ein Hook am Ende jeder Antwort (das Claude Agent SDK bietet dafür einen Stop-Hook).

### 3. Weiterarbeiten, bis der Prüfer zufrieden ist

- Nach jedem Arbeitsschritt fragt der Prüfer: „Ist es erledigt?“ Wenn nicht und nichts im Weg steht, arbeitet der Agent **automatisch weiter**.
- Muss er warten (Mail-Antwort, Lieferung, Rückfrage beim Nutzer), bleibt die Arbeit offen, und der **Herzschlag** stößt sie wieder an, sobald es weitergehen kann.
- Eine Höchstzahl an Schritten pro Durchgang verhindert Endlosschleifen. Danach meldet sich der Agent mit dem Stand und fragt, wie es weitergehen soll.

In der GUI ist offene Arbeit eine Liste mit Fortschritt. Man kann jeden Eintrag pausieren, abbrechen oder dem Agenten einen Schubs geben.

## Zustellung

- Antworten auf proaktive Ereignisse erscheinen im Chat, und jede Antwort, die etwas zu sagen hat, [meldet sich](05-oberflaeche-und-sync.md#jarv-meldet-sich) als Mitteilung auf den Geräten. Mit Telegram kommt die Nachricht dorthin, wenn das zuletzt der aktive Kanal war.
- Jarv-OS hat **keine eigenen Ruhezeiten**: Wann Mitteilungen still bleiben, regelt das Gerät mit Fokus oder Schlafmodus.

## Kontingent

Ein fester Anteil des Abo-Kontingents bleibt für direkte Gespräche reserviert. Prüfer, Herzschlag-Vorprüfung und Filter laufen mit Haiku oder ohne Modell. Weil proaktive Antworten im Chat entstehen, wächst dessen Kontext schneller. Die Kompaktierung des SDK fasst ältere Teile zusammen, und Prompt-Caching hält die Kosten niedrig.
