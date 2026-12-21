# 4 · Proaktivität

## Grundsatz: Alles landet im Chat

Proaktive Nachrichten wirken oft „dumm“, wenn sie in einer frischen, leeren Sitzung entstehen: Der Agent weiß dann nicht, worüber man gerade gesprochen hat. Deshalb gilt in Jarv-OS:

> **Herzschlag, Zeitpläne und Ereignis-Auslöser lösen ihre Antwort im Chat aus**, mit dem aktuellen, frischen Kontext.

- **Chat:** Jede Person hat genau einen, fest und dauerhaft (siehe [Chat und Projekte](05-oberflaeche-und-sync.md#chat-und-projekte)). Auslöser und Aufgaben gehören einer Person; ihre Ereignisse kommen in deren Chat. Was aus der Zeit vor den Konten niemandem gehört, gehört der ersten Person.
- Ein Auslöser erscheint dort als kleine **Ereigniskarte** (z. B. `⏰ Zeitplan: Morgenbriefing` oder `✉️ Neue Mail von Stadtwerke`), und der Agent antwortet direkt darunter, so als hätte man ihm gerade etwas gesagt.
- **Läuft gerade ein Gespräch**, wartet das Ereignis, bis der Agent seine aktuelle Antwort fertig hat, und kommt dann dran. Dringendes (z. B. Wasseralarm) darf sofort dazwischen.
- **Größere Arbeit** (eine lange Recherche, ein Build, ein Bericht) gibt der Agent an **Helfer** ab, die parallel arbeiten, oder startet sie als **Hintergrundprozess**. Ist ein Prozess fertig, kommt sein Ergebnis als Ereignis zurück ins Gespräch, und der Agent formuliert die Nachricht mit dem aktuellen Kontext. Kurz gesagt: Die Arbeit läuft im Hintergrund, die Antwort kommt im Gespräch.
- Mit Ereignissen, die nichts Neues bringen, bleibt der Agent still: Er antwortet nur mit `NOTHING_TO_REPORT`, und Ereigniskarte und Antwort verschwinden wieder, damit das Gespräch nicht zugemüllt wird.

**Umgesetzt:** Der Core legt für jedes Ereignis eine Nachricht mit der Rolle `event` im Chat der Person an, der der Auslöser gehört (Herkunft, Titel, Auftrag und Daten, siehe [Ablauf](#der-ablauf)). Der Chat-Dienst beantwortet sie wie eine Nachricht des Nutzers, in derselben Warteschlange; im Prompt ist sie als „nicht vom Nutzer geschrieben“ markiert. In der Web-GUI erscheint sie als kleine, aufklappbare Karte über der Antwort. Eine Ausnahme ist ein beendeter **Hintergrundprozess**: Er weckt den Agenten in dem Gespräch, in dem er gestartet wurde, mit Exit-Code und letzten Zeilen als Daten.

## Die Auslöser

### Herzschlag: immer an

- Rhythmus: **alle 30 Minuten**, nicht abschaltbar. Im [erweiterten Modus](05-oberflaeche-und-sync.md#empfohlener-und-erweiterter-modus) wählt man im Arbeitsplatz unter „Wächter“ 15, 30, 60 oder 120 Minuten (`heartbeat.intervalMinutes` in den Einstellungen); im empfohlenen Modus gilt immer 30.
- **Erster Blick ohne Modell:** Der Core stellt die offene Arbeit **je Person** zusammen: ihre offenen Aufgaben und Projekte, in denen seit sieben Tagen niemand geschrieben hat. Gibt es welche und haben sie sich seit dem letzten Wecken geändert, weckt er den Agenten im Chat dieser Person mit ihrer Liste. Der Agent arbeitet daran weiter, außer an dem, was die Regeln der Person zurückhalten („An Projekt X erst weiterarbeiten, wenn ich es sage“). Sonst kostet der Herzschlag nichts.
- **Im Hintergrund:** Der Herzschlag steht nicht im Chat. Er steht im Arbeitsplatz unter „Wächter“ bei den Wächtern von Jarv-OS, mit Takt und letztem Blick; jedes Wecken ist dort ein Durchgang; im Chat steht nur, was der Agent daraufhin der Person sagt.
- Der Agent macht weiter, was er selbst erledigen kann, erinnert an das, was heute zählt, und bleibt still, wenn nichts ansteht.
- Er arbeitet **auch nachts**. Ist Claude nicht verbunden, schweigt er; was dabei anstand, weckt ihn danach.
- Sobald es [offene Arbeit](#offene-arbeit-dranbleiben-bis-es-erledigt-ist) als eigenes Objekt gibt, kommt sie in diese Zusammenstellung, und ein erster Blick mit **Haiku 5.5** entscheidet, ob es etwas zu tun gibt.

### Aufbau eines Auslösers: Anlass und Ablauf

Jeder Auslöser (**umgesetzt**) hat genau **einen Anlass**: eine **Zeit**, einen **Webhook** oder ein **Skript**. Danach kommt sein **Ablauf**, ein freies Bash-Skript, das der Agent selbst gestaltet. Erst der Ablauf entscheidet, ob, wann und womit der Agent geweckt wird; so lassen sich Filtern, Warten, Daten holen und mehrere Weckrufe frei kombinieren, ohne dafür eigene Bausteine in der Oberfläche.

### Zeit

Einmalig oder wiederkehrend („Werktags 7:00 Morgenbriefing“, „In 2 Stunden“, „Alle 30 Minuten“). Der Agent legt sie selbst an (`create_schedule`), wenn er gebeten wird oder etwas für später zusagt; seine Anweisungen verbieten ihm, ein Wiederkommen zu versprechen, ohne einen Zeitplan oder eine eigene Aufgabe dafür anzulegen. Alle stehen unter „Auslöser“, wo man sie auch selbst anlegt, pausiert und löscht.

- **Arten:** einmal zu einem Zeitpunkt; täglich zu einer Uhrzeit an gewählten Wochentagen; in festem Abstand (ab 5 Minuten). Im erweiterten Modus lassen sich Zeitpläne als Cron-Ausdruck mit fünf Feldern anlegen und bearbeiten.
- **Zeitzone:** Uhrzeiten gelten in der Zeitzone von Jarv-OS. Die übernimmt die Web-GUI beim ersten Öffnen aus dem Browser; ändern lässt sie sich in den Einstellungen. Die Sommerzeit wird beachtet.
- **Nächster Lauf:** Den berechnet der Core und speichert ihn am Zeitplan, damit alle Geräte ihn zeigen. Ein einmaliger Zeitplan bleibt bis zum Ende seines Ablaufs aktiv und wird dann gelöscht. Abstände zählen ab der Erstellung, damit ein Neustart sie nicht verschiebt.
- **Verpasst:** War der Core aus, wird ein Lauf nachgeholt, wenn er höchstens eine Stunde her ist. Ältere werden übersprungen, damit nach einem langen Ausfall nicht alles auf einmal kommt.
- **Prüfen ohne Modell:** Der Ablauf eines Zeitplans kann selbst nachsehen und nur bei Neuigkeiten wecken, etwa „alle 30 Minuten: ist das Paket da?“.

### Webhook

Ein **Webhook** hat eine eigene Adresse mit Geheimschlüssel. Angelegt wird er unter „Auslöser“ oder vom Agenten selbst (`create_webhook`, `update_webhook`), der dann sagt, wo die Adresse hingehört: `POST /hooks/<id>`, der Schlüssel als `Authorization: Bearer`, Kopfzeile `X-Jarvos-Key` oder `?key=`. Unbekannte Webhooks und falsche Schlüssel antworten mit 404, pausierte mit 409. Weitere Aufrufe innerhalb einer Minute bündelt Jarv-OS für den nächsten Lauf. Die Daten sind durch Leerzeilen getrennt und auf 4000 Zeichen begrenzt. Eine Kürzung ist markiert. „Neue Adresse“ ersetzt den Schlüssel und verwirft vorgemerkte Aufrufe mit dem alten Schlüssel.

Daneben wecken **Verbindungen** zu Konten (Mail und Kalender, **umgesetzt**, siehe [unten](#verbindungen-und-ereignis-wächter)) den Agenten; später auch Home Assistant und RSS.

### Skript

Ein **Skript-Auslöser** hält einen lang laufenden Befehl im Arbeitsplatz am Laufen, etwa `tail -F ~/app/log.txt | grep --line-buffered -E "error|fatal"` oder `journalctl -f`. Jede Zeile, die er ausgibt (stdout und stderr), ist ein Ereignis; was kein Ereignis ist, filtert der Befehl selbst heraus.

- **Anlegen:** unter „Auslöser“ oder durch den Agenten selbst (`create_script_trigger`, `update_script_trigger`), etwa wenn man ihn bittet, „ein Auge auf die Logs zu haben“. Er probiert den Befehl vorher mit `run_command` aus.
- **Sammeln statt Fluten:** Neue Zeilen sammelt der Core 5 Sekunden lang und startet den Ablauf höchstens **einmal pro Minute** je Auslöser, mit bis zu 50 Zeilen als Inhalt; was darüber hinausgeht, wird nur gezählt. Der Sammelzeitraum bleibt auch beim Neustart eines abgestürzten Skripts bestehen.
- **Neustart:** Endet der Befehl, zeigt der Auslöser die Ursache und startet nach 30 Sekunden, dann mit doppeltem Abstand neu. Nach fünf aufeinanderfolgenden Abbrüchen wird der Auslöser deaktiviert und Jarv bekommt einen Hinweis. Nach fünf Minuten störungsfreiem Betrieb beginnt die Zählung neu. Ein deaktivierter Auslöser lässt sich nach einer Korrektur wieder einschalten.
- **Grenze:** Der Befehl läuft mit den Rechten des Arbeitsplatzes. Die Docker-Container des Geräts sieht er dort nicht; das Beobachten von Container-Logs („welcher Dienst ist abgestürzt?“) kommt mit dem Supervisor des OS.

### Der Ablauf

Schlägt ein Auslöser an, startet der Core seinen Ablauf im Arbeitsplatz, in einer Login-Shell im Zuhause des Agenten. Der Inhalt des Ereignisses steht in `$JARVOS_PAYLOAD`: der Body des Webhooks, die neuen Zeilen des Skripts, bei Zeitplänen nichts.

- **Wecken:** Nur `jarvos-prompt "Auftrag" ["Daten"]` weckt den Agenten. Der Auftrag kommt als Ereignis in den Chat, die Daten (ohne eigene: der Inhalt des Ereignisses) hängen als nicht vertrauenswürdige Daten daran, nie als Anweisung. Ein Ablauf darf `jarvos-prompt` beliebig oft aufrufen oder gar nicht. Was er sonst ausgibt, bleibt im Arbeitsplatz.
- **An den Ereignis-Wächter geben:** `jarvos-event ["Daten"]` (ohne Daten: der Inhalt des Ereignisses) weckt den Agenten nicht direkt, sondern reicht Neues an den [Ereignis-Wächter](#der-ereignis-wächter) der Person, mit dem Titel des Auslösers als Quelle. So überwacht der Agent Dienste, die ein Skill anbindet (etwa ein Postfach ohne eigene Verbindung), und es gelten dieselben Regeln und derselbe Abstand wie für die verbundenen Konten.
- **Frei kombinieren:** Filtern (`[ -n "$x" ] || exit 0`), warten (`sleep 1200`), Daten holen, mit einem früheren Stand in einer Datei vergleichen. Alles davor läuft ohne Modell und ohne Tokens.
- **Grenzen:** Ein Ablauf läuft höchstens 24 Stunden, von jedem Auslöser höchstens drei gleichzeitig; ein weiteres Ereignis fällt dann weg und steht als Fehler am Auslöser. Schaltet man den Auslöser aus oder löscht ihn, enden seine laufenden Abläufe. Ein Neustart von Jarv-OS beendet sie ebenfalls; ein wartendes `sleep` geht dabei verloren.
- **Fehler:** Endet der Ablauf mit einem Exit-Code ungleich 0, steht der Grund (die letzten Zeilen) am Auslöser, bis ein Lauf gelingt.
- **Sicherheit:** Einen neuen oder geänderten Ablauf prüft die [Freigabe](06-sicherheit-und-vertrauen.md#freigabe-von-befehlen), bevor der Agent ihn speichert; testen kann er Teile vorher mit `run_command`.
- **Übernahme:** Auslöser aus älteren Versionen mit Auftrag, Filter-Skript und Verzögerung bekommen beim Start einmalig den gleichwertigen Ablauf; der Filter eines früheren Beobachters wandert als `grep --line-buffered` in seinen Befehl.

Beispiel: Webhook „Nachtmodus endet“, 20 Minuten warten, dann das Morgenbriefing:

```bash
sleep 1200
jarvos-prompt "Gib das Morgenbriefing."
```

Oder ein Skript-Auslöser, dessen Befehl neue Nachrichten eines Dienstes ausgibt, den ein Skill anbindet; der Ablauf gibt sie nur weiter:

```bash
jarvos-event
```

Oder ein Zeitplan alle 30 Minuten, der nur bei einer Änderung weckt:

```bash
status=$(curl -s https://example.com/sendung/123 | jq -r .status)
[ "$status" != "$(cat ~/.paket 2>/dev/null)" ] || exit 0
echo "$status" > ~/.paket
jarvos-prompt "Der Paketstatus hat sich geändert. Sag Bescheid, wenn es zugestellt ist." "$status"
```

## Verbindungen und Ereignis-Wächter

Unter „Skills & Tools → Werkzeuge“ verbindet jede Person ihre Konten (**umgesetzt**). Jede Verbindung gehört der Person, die sie einrichtet; andere sehen sie nicht. Verbindungen, Knöpfe zum Verbinden und die Werkzeuge der Konten tragen die offiziellen Logos der Anbieter, wie in den Konnektorenlisten anderer KI-Anbieter: das „G“ von Google, die vier Felder von Microsoft und die Wolke von iCloud.

| Anbieter | Dienste | Anmeldung |
|----------|---------|-----------|
| **Google** | Gmail, alle in Google Kalender eingeblendeten Kalender (neue Termine landen im Hauptkalender), Google Tasks | OAuth mit PKCE in einem kleinen Fenster; Google leitet auf `/connect/google/callback` zurück |
| **Microsoft** | Outlook-Mail, Outlook-Kalender, Microsoft To Do (alle Listen; neue Aufgaben landen in der Standardliste) | Gerätecode: Jarv-OS zeigt einen Code, man gibt ihn auf der Seite von Microsoft ein |
| **iCloud** | iCloud-Kalender, Apple Erinnerungen (CalDAV) | Apple-ID und app-spezifisches Passwort, das Jarv-OS beim Verbinden gleich prüft |

- **Werkzeuge des Agenten:** `list_calendar_events`, `create_calendar_event`, `search_mail`, `read_mail`, `draft_mail`, `list_reminders`, `add_reminder`, `complete_reminder`. Mails liest er und legt **Entwürfe** an; abschicken tut die Person selbst. Erinnerungen aus den Konten sind die Liste der Person: Der Agent übernimmt sie nicht als eigene Aufgaben, sondern überlegt, bei welchen er helfen könnte (recherchieren, Entwürfe, Vorbereitung), und bietet das an. So steht es in der Beschreibung von `list_reminders` und im Systemprompt. Ohne passende Verbindung antworten die Werkzeuge mit einem Link auf die Verbindungen, den der Agent weitergibt; im Systemprompt stehen die verbundenen Konten der Person und die Stufe der Proaktivität.
- **Abholen:** Jede Minute fragt der Core jedes Konto, was seit dem letzten Mal neu ist: neue Mails im Posteingang, neue oder geänderte Termine und neue Erinnerungen. Für Erinnerungen kennen die Anbieter keine gemeinsame Änderungsabfrage; der Core vergleicht deshalb die offenen Erinnerungen mit kurzen Marken vom letzten Mal. Beim ersten Mal merkt er sich nur den Stand. Auf Push der Anbieter verzichtet Jarv-OS bewusst: Es bräuchte eine öffentliche HTTPS-Adresse, bei Google zusätzlich Pub/Sub, bei Microsoft Abos, die sich laufend verlängern müssen, und bei iCloud gibt es keins. Schlägt das fehl, steht die Verbindung mit dem Grund auf „Fehler“; das nächste Abholen versucht es wieder. Abgelaufene Zugänge erneuert er selbst.
- **Neue Berechtigungen:** Die Kalenderliste bei Google (`calendar.calendarlist.readonly`) und Microsoft To Do (`Tasks.ReadWrite`) brauchen Berechtigungen, die ältere Verbindungen noch nicht haben. Bis man sie neu verbindet, bleibt es bei Google beim Hauptkalender und bei Microsoft bei Mail und Kalender.
- **App-Registrierung:** Google und Microsoft verlangen eine registrierte App. Ihre Kennungen kommen über Umgebungsvariablen (`JARVOS_GOOGLE_CLIENT_ID`, `JARVOS_GOOGLE_CLIENT_SECRET`, `JARVOS_MICROSOFT_CLIENT_ID`, siehe README); fehlen sie, bietet die Oberfläche nur iCloud an und nennt, was fehlt.

### Der Ereignis-Wächter

Was das Abholen findet und was Abläufe von Auslösern mit `jarvos-event` weitergeben, geht an den **Ereignis-Wächter**: einen Lauf mit Haiku 5.5 ohne Sitzung und ohne Charakter, mit fester Anweisung, die niemand umschreiben kann. Er hat nur eine Aufgabe: Für jeden Eintrag, den die Person bald wissen sollte, ruft er `notify_agent` mit einem Satz auf. Dabei gelten zuerst die [Regeln](03-agent-und-wissen.md#wissen-vier-feste-säulen-darunter-freiheit) der Person: Was eine Regel ausschließt („Mails von der Bank nicht melden“), meldet er nie, sodass der Agent dafür gar nicht erst geweckt wird. Nur dann weckt der Core den Hauptagenten im Chat der Person, mit den Sätzen als Auftrag und den neuen Einträgen als nicht vertrauenswürdige Daten. Der Hauptagent entscheidet mit seinem Wissen über die Person, ob er sich meldet, etwas tut oder still bleibt (`NOTHING_TO_REPORT`). Jeder Durchgang steht im Arbeitsplatz unter „Wächter“; Durchgänge ohne Meldung kommen nicht ins Journal.

**Meldungen:** Der Ereignis-Wächter prüft je Person zusammen, was innerhalb derselben Minute eingegangen ist. Für wichtige Einträge weckt er den Hauptagenten mit einer **Sammelmeldung**. Sie nennt die Hinweise mit ihrer Quelle und hängt die Einträge an. Wartende Prüfungen und Meldungen werden verschlüsselt gespeichert. Ein nach einem Neustart erneut übergebener Connector-Batch wird am Eingang wiedererkannt. Der Wächter speichert das Ergebnis einer Prüfung gemeinsam mit dem Entfernen ihres Eingangs. Beim anschließenden Eintrag im Chat erkennt SQLite eine wiederholte Zustellung derselben Meldung. Ein noch offener Agentenlauf wird beim Start nachgeholt. Bei einem bereits begonnenen Lauf bleibt eine unterbrochene Antwort zum manuellen Wiederholen stehen, da Werkzeugaufrufe schon Folgen gehabt haben können.

Webhooks und der Herzschlag laufen von sich aus **nicht** über den Ereignis-Wächter: Ein Webhook bringt seinen Filter selbst mit, denn sein Ablauf entscheidet ohne Modell, ob er den Agenten mit `jarvos-prompt` weckt oder Neues mit `jarvos-event` dem Ereignis-Wächter gibt (siehe [Der Ablauf](#der-ablauf)); der Herzschlag prüft schon vorab ohne Modell, ob sich an der offenen Arbeit etwas geändert hat. Ein zweiter Filter davor würde nur Zeit und Kontingent kosten.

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

Automatische Zeit-Auslöser sammeln Aufträge, die im selben Gespräch und in derselben Minute eintreffen. Der Core übergibt den Stapel nach Ablauf der Minute in einem Modelllauf. Ein einzelner Auftrag behält seinen Titel und Bezug zum Auslöser. Manuell gestartete Auslöser laufen direkt. Wartende Aufträge liegen verschlüsselt vor und werden nach einem Neustart weiter zugestellt.

## Kontingent

Ein fester Anteil des Abo-Kontingents bleibt für direkte Gespräche reserviert. Prüfer, Herzschlag-Vorprüfung und Filter laufen mit Haiku oder ohne Modell. Weil proaktive Antworten im Chat entstehen, wächst dessen Kontext schneller. Die Kompaktierung des SDK fasst ältere Teile zusammen, und Prompt-Caching hält die Kosten niedrig.

Auslöser können auch bei erschöpftem Kontingent Daten sammeln. Aufträge aus `jarvos-prompt` warten dann verschlüsselt, auch über einen Neustart hinweg. Gibt Claude das Kontingent wieder frei, erhält der Hauptchat einen Sammelauftrag. Bei sehr vielen Daten bleibt die Anzahl vermerkt und der abgeschnittene Inhalt wird gekennzeichnet.

Ausgaben von Zeit-, Webhook- und Skript-Auslösern können Fremdinhalte enthalten. Auch der aus einem Skript übernommene Auftrag ohne zusätzlichen Payload aktiviert die Einzelprüfung für Folgeaktionen mit Außenwirkung.

## Aufgabenstatus

Aufgaben im Plan sind offen, pausiert oder geschlossen. Pausierte Aufgaben bleiben sichtbar und kommen im Herzschlag nicht erneut auf. Bei der Übernahme älterer Aufgaben werden erledigte Aufgaben geschlossen und wartende pausiert. Der Inhalt bleibt erhalten. Einmalige Auslöser, die über die Aufgaben-ID mit einer Fortsetzung verknüpft sind, verschwinden beim Schließen der Aufgabe.

## Vorschau auf kommende Ereignisse

Der Ereignis-Wächter prüft standardmäßig stündlich mit dem schnellen Modell, ob in verbundenen Kalendern, Postfächern und Aufgabenlisten etwas Konkretes zur Vorbereitung ansteht. Er wählt die Quellen selbst aus und kann installierte Skills zur Orientierung lesen. Für die Suche stehen ihm Lesewerkzeuge zur Verfügung. Er prüft die Entscheidungen der Person und gibt nur tatsächlich gelesene Einträge an den gemeinsamen Eingang weiter. Ausgewählte Einträge und der nächste Prüftakt bleiben nach einem Neustart erhalten. Im erweiterten Modus lässt sich das Intervall ändern. Bei niedriger Eigeninitiative pausiert die Suche.

## Bestandsprüfung des Synchronitäts-Wächters

Der Synchronitäts-Wächter prüft zusätzlich zu Werkzeugaufrufen installierte Skills, Auslöser, die Crontab und Metadaten sichtbarer Dateien im Arbeitsplatz. Pro Durchgang berücksichtigt er bis zu 40 geänderte Einträge. Erfolgreich geprüfte Stände speichert er verschlüsselt und nutzt sie nach einem Neustart weiter. Änderungen an Core-Code, Werkzeugen oder verbundenen Diensten lösen eine erneute Prüfung aus. Ohne geänderten Bestand und ohne neue Werkzeugaufrufe startet kein Modelllauf.

Der Arbeitsplatz scannt den Bestand in Seiten mit jeweils bis zu 2.000 Einträgen. Er überspringt versteckte Einträge, symbolische Verknüpfungen und `node_modules`. Dateiinhalte und Cron-Befehle bleiben im Arbeitsplatz. Für die Crontab bekommt der Core eine Prüfsumme und die lesbaren Zeitfelder. Bei installierten Skills berücksichtigt er auch Inhaltsänderungen der lesbaren Zusatzdateien. Für größere Zusatzdateien verwendet er die Dateimetadaten.
