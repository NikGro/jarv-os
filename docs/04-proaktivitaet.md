# 4 · Proaktivität

## Grundsatz: Alles landet im Chat

Proaktive Nachrichten wirken oft „dumm“, wenn sie in einer frischen, leeren Sitzung entstehen: Der Agent weiß dann nicht, worüber man gerade gesprochen hat. Deshalb gilt in Jarv-OS:

> **Aufgaben-Wächter, Zeitpläne und Ereignis-Auslöser lösen ihre Antwort im Chat aus**, mit dem aktuellen, frischen Kontext.

- **Chat:** Es gibt genau einen, fest und dauerhaft (siehe [Chat und Projekte](05-oberflaeche-und-sync.md#chat-und-projekte)). Ereignisse von Auslösern und Aufgaben kommen dorthin.
- Ein Auslöser erscheint dort als kleine **Ereigniskarte** (z. B. `⏰ Zeitplan: Morgenbriefing` oder `✉️ Neue Mail von Stadtwerke`), und der Agent antwortet direkt darunter, so als hätte man ihm gerade etwas gesagt.
- **Läuft gerade ein Gespräch**, wartet das Ereignis, bis der Agent seine aktuelle Antwort fertig hat, und kommt dann dran. Dringendes (z. B. Wasseralarm) darf sofort dazwischen.
- **Größere Arbeit** (eine lange Recherche, ein Build, ein Bericht) gibt der Agent an **Helfer** ab, die parallel arbeiten, oder startet sie als **Hintergrundprozess**. Ist ein Prozess fertig, kommt sein Ergebnis als Ereignis zurück ins Gespräch, und der Agent formuliert die Nachricht mit dem aktuellen Kontext. Kurz gesagt: Die Arbeit läuft im Hintergrund, die Antwort kommt im Gespräch.
- Scheitert derselbe Auslöser mehrmals hintereinander aus demselben Grund, stapeln sich die Karten zu einer mit Zähler (`×3`); aufgeklappt stehen die früheren Zeiten.
- Mit Ereignissen, die nichts Neues bringen, bleibt der Agent still: Er antwortet nur mit `NOTHING_TO_REPORT`, und Ereigniskarte und Antwort verschwinden wieder, damit das Gespräch nicht zugemüllt wird.

**Umgesetzt:** Der Core legt für jedes Ereignis eine Nachricht mit der Rolle `event` im Chat der Person an, der der Auslöser gehört (Herkunft, Titel, Auftrag und Daten, siehe [Ablauf](#der-ablauf)). Der Chat-Dienst beantwortet sie wie eine Nachricht des Nutzers, in derselben Warteschlange; im Prompt ist sie als „nicht vom Nutzer geschrieben“ markiert. In der Web-GUI erscheint sie als kleine, aufklappbare Karte über der Antwort. Eine Ausnahme ist ein beendeter **Hintergrundprozess**: Er weckt den Agenten in dem Gespräch, in dem er gestartet wurde, mit Exit-Code und letzten Zeilen als Daten.

## Die Auslöser

### Aufgaben-Wächter

Der Core prüft jede Minute die offenen Aufgaben. Während eines Chats wartet er. Andernfalls bearbeitet er die am längsten unveränderte offene Aufgabe einen Schritt lang. Das Arbeitsmodell bekommt den aktuellen Stand, die Entscheidungen, das Umgebungsgedächtnis und eine begrenzte Skill-Übersicht. Es sucht fehlende Fakten bei Bedarf im Verlauf und in den Tresor-Metadaten. Frühere Inhalte sind keine Freigaben. Nach einem Fehlschlag soll es eine andere sichere Methode wählen. Der Wächter merkt sich je Aufgabe die letzten vier Bewertungen mit einem Vorschlag für die nächste Prüfung, der Anzahl passender Belege und bis zu 24 Prüfsummen je Schritt. So erkennt er identische Aufrufe mit identischen Ergebnissen auch nach einem Neustart. Die Prüfsummen bleiben lokal. Bei einer manuellen Änderung der Aufgabe beginnt die Bewertung neu.

Die getrennte Prüfung sieht die verfügbaren Werkzeugnamen, kann aber keine Werkzeuge aufrufen. Normalerweise prüft das schnelle Modell. Nach einem Stillstand oder bei unveränderten Ergebnissen prüft das Hauptmodell und soll eine andere sichere Methode vorschlagen. Wiederholte Ergebnisse, fehlende Werkzeugaufrufe und unbestätigte Zitate zählen für sich nicht als Fortschritt. Ein aktueller Beleg kann trotzdem den Abschluss bestätigen. Er prüft die berichteten Belege und hat keinen eigenen Zugriff auf die Arbeitsdateien.

Der Core gleicht kurze, ausdrücklich markierte Zitate aus dem Arbeitsbericht mit der Standardausgabe erfolgreicher lokaler und SSH-Befehle ab. Der Prüfer erhält die Treffer zum Bericht, keine zusätzliche Rohausgabe. Ein Treffer belegt nur den Wortlaut. Scheitert die Auswertung, darf nur der werkzeuglose Prüfer unmittelbar ein zweites Mal laufen. Fehlt laut Prüfung eine nachschlagbare Angabe, bekommt ein bisher nur lesender Lauf ohne Verlauf- oder Tresorabfrage einmal Gelegenheit zur Suche. Echte Entscheidungen und Freigaben bleiben beim Nutzer.

Eine neue Chatnachricht unterbricht laufende Arbeit. Nach rein lesenden Aufrufen bleibt die Aufgabe offen, sofern das Durchlauflimit es erlaubt. Bei möglichen Außenwirkungen und unklarem Ausgang wartet sie auf Prüfung. Eine bereits laufende Abschlussprüfung ohne Werkzeuge darf fertig werden. Änderungen an der Aufgabe haben immer Vorrang.

Bei drei erfolglosen Schritten hintereinander, einer konkret fehlenden Eingabe oder Erlaubnis, einem unklaren Abbruch oder spätestens nach 25 Durchläufen pausiert die Aufgabe. Der Chat erhält den Stand einmal. Bei einer erneuten Öffnung beginnt die Zählung neu. Wenn Claude mindestens 80 Prozent Wochenverbrauch meldet, pausiert der Wächter die offenen Aufgaben. Bei fehlenden Verbrauchsdaten lässt sich diese Reserve nicht garantieren. Ein bekanntes Kontingentlimit stoppt die Arbeit ebenfalls.

### Aufbau eines Auslösers: Anlass und Ablauf

Jeder Auslöser (**umgesetzt**) hat genau **einen Anlass**: eine **Zeit**, einen **Webhook** oder ein **Skript**. Danach kommt sein **Ablauf**, ein freies Bash-Skript, das der Agent selbst gestaltet. Erst der Ablauf entscheidet, ob, wann und womit der Agent geweckt wird; so lassen sich Filtern, Warten, Daten holen und mehrere Weckrufe frei kombinieren, ohne dafür eigene Bausteine in der Oberfläche.

### Zeit

Einmalig (nie in der Vergangenheit) oder wiederkehrend („Werktags 7:00 Morgenbriefing“, „In 2 Stunden“, „Alle 30 Minuten“). Der Agent legt sie selbst an (`create_schedule`), wenn er gebeten wird oder etwas für später zusagt; seine Anweisungen verbieten ihm, ein Wiederkommen zu versprechen, ohne einen Zeitplan oder eine eigene Aufgabe dafür anzulegen. Alle stehen unter „Auslöser“, wo man sie auch selbst anlegt, pausiert und löscht.

- **Arten:** einmal zu einem Zeitpunkt; täglich zu einer Uhrzeit an gewählten Wochentagen; in festem Abstand (ab 5 Minuten). Im erweiterten Modus lassen sich Zeitpläne als Cron-Ausdruck mit fünf Feldern anlegen und bearbeiten.
- **Zeitzone:** Uhrzeiten gelten in der Zeitzone von Jarv-OS. Die übernimmt die Web-GUI beim ersten Öffnen aus dem Browser; ändern lässt sie sich in den Einstellungen. Bei der Zeitumstellung läuft ein Auslöser genau einmal.
- **Nächster Lauf:** Den berechnet der Core und speichert ihn am Zeitplan, damit alle Geräte ihn zeigen. Ein einmaliger Zeitplan bleibt bis zum Ende seines Ablaufs aktiv und wird dann gelöscht. Abstände zählen ab der Erstellung, damit ein Neustart sie nicht verschiebt.
- **Verpasst:** War der Core aus, wird ein Lauf nachgeholt, wenn er höchstens eine Stunde her ist. Ältere werden übersprungen, damit nach einem langen Ausfall nicht alles auf einmal kommt.
- **Läuft der vorige Lauf noch**, wird der Zeitpunkt übersprungen und am Auslöser vermerkt.
- **Gebündelt:** Aufträge aus derselben Minute für dasselbe Gespräch bekommt der Agent in einem Modelllauf. Ein einzelner behält seinen Titel und den Bezug zum Auslöser; von Hand gestartete laufen direkt. Wartende Aufträge liegen verschlüsselt vor und überstehen einen Neustart.
- **Prüfen ohne Modell:** Der Ablauf eines Zeitplans kann selbst nachsehen und nur bei Neuigkeiten wecken, etwa „alle 30 Minuten: ist das Paket da?“.

### Webhook

Ein **Webhook** hat eine eigene Adresse mit Geheimschlüssel. Angelegt wird er unter „Auslöser“ oder vom Agenten selbst (`create_webhook`, `update_webhook`), der dann sagt, wo die Adresse hingehört: `POST /hooks/<id>`, der Schlüssel als `Authorization: Bearer`, Kopfzeile `X-Jarvos-Key` oder `?key=`. Unbekannte Webhooks und falsche Schlüssel antworten mit 404, pausierte mit 409. Weitere Aufrufe innerhalb einer Minute bündelt Jarv-OS für den nächsten Lauf. Die Daten sind durch Leerzeilen getrennt und auf 4000 Zeichen begrenzt. Eine Kürzung ist markiert. „Neue Adresse“ ersetzt den Schlüssel und verwirft vorgemerkte Aufrufe mit dem alten Schlüssel.

Daneben wecken **Verbindungen** zu Konten (Mail und Kalender, **umgesetzt**, siehe [unten](#verbindungen-und-herzschlag)) den Agenten; später auch Home Assistant und RSS.

### Skript

Ein **Skript-Auslöser** hält einen lang laufenden Befehl im Arbeitsplatz am Laufen, etwa `tail -F ~/app/log.txt | grep --line-buffered -E "error|fatal"` oder `journalctl -f`. Jede Zeile, die er ausgibt (stdout und stderr), ist ein Ereignis; was kein Ereignis ist, filtert der Befehl selbst heraus.

- **Anlegen:** unter „Auslöser“ oder durch den Agenten selbst (`create_script_trigger`, `update_script_trigger`), etwa wenn man ihn bittet, „ein Auge auf die Logs zu haben“. Er probiert den Befehl vorher mit `run_command` aus.
- **Sammeln statt Fluten:** Neue Zeilen sammelt der Core 5 Sekunden lang und startet den Ablauf höchstens **einmal pro Minute** je Auslöser, mit bis zu 50 Zeilen als Inhalt; was darüber hinausgeht, wird nur gezählt. Der Sammelzeitraum bleibt auch beim Neustart eines abgestürzten Skripts bestehen.
- **Neustart:** Endet der Befehl, zeigt der Auslöser die Ursache und startet nach 30 Sekunden, dann mit doppeltem Abstand neu. Nach fünf aufeinanderfolgenden Abbrüchen wird der Auslöser deaktiviert und Jarv bekommt einen Hinweis. Nach fünf Minuten störungsfreiem Betrieb beginnt die Zählung neu. Ein deaktivierter Auslöser lässt sich nach einer Korrektur wieder einschalten.
- **Grenze:** Der Befehl läuft mit den Rechten des Arbeitsplatzes. Die Docker-Container des Geräts sieht er dort nicht; das Beobachten von Container-Logs („welcher Dienst ist abgestürzt?“) kommt mit dem Supervisor des OS.

### Der Ablauf

Schlägt ein Auslöser an, startet der Core seinen Ablauf im Arbeitsplatz, in einer Login-Shell im Zuhause des Agenten. Der Inhalt des Ereignisses steht in `$JARVOS_PAYLOAD`: der Body des Webhooks, die neuen Zeilen des Skripts, bei Zeitplänen nichts.

- **Wecken:** Nur `jarvos-prompt "Auftrag" ["Daten"]` weckt den Agenten. Der Auftrag kommt als Ereignis in den Chat, die Daten (ohne eigene: der Inhalt des Ereignisses) hängen als nicht vertrauenswürdige Daten daran, nie als Anweisung. Ein Ablauf darf `jarvos-prompt` beliebig oft aufrufen oder gar nicht. Was er sonst ausgibt, bleibt im Arbeitsplatz.
- **An den Herzschlag geben:** `jarvos-event ["Daten"]` (ohne Daten: der Inhalt des Ereignisses) weckt den Agenten nicht direkt, sondern reicht Neues an den [Herzschlag](#der-herzschlag), mit dem Titel des Auslösers als Quelle. So überwacht der Agent Dienste, die ein Skill anbindet (etwa ein Postfach ohne eigene Verbindung), und es gelten dieselben Entscheidungen wie für die verbundenen Konten.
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

## Verbindungen und Herzschlag

Unter „Skills & Tools → Konnektoren“ verbindet man seine Konten (**umgesetzt**). Verbindungen, Knöpfe zum Verbinden und die Werkzeuge der Konten tragen die offiziellen Logos der Anbieter, wie in den Konnektorenlisten anderer KI-Anbieter: das „G“ von Google, die vier Felder von Microsoft und die Wolke von iCloud.

| Anbieter | Dienste | Anmeldung |
|----------|---------|-----------|
| **Google** | Gmail, alle in Google Kalender eingeblendeten Kalender (neue Termine landen im Hauptkalender), Google Tasks | OAuth mit PKCE in einem kleinen Fenster; Google leitet auf `/connect/google/callback` zurück |
| **Microsoft** | Outlook-Mail, Outlook-Kalender, Microsoft To Do (alle Listen; neue Aufgaben landen in der Standardliste) | Gerätecode: Jarv-OS zeigt einen Code, man gibt ihn auf der Seite von Microsoft ein |
| **iCloud** | iCloud-Kalender, Apple Erinnerungen (CalDAV) | Apple-ID und app-spezifisches Passwort, das Jarv-OS beim Verbinden gleich prüft |

- **Werkzeuge des Agenten:** `list_calendar_events`, `create_calendar_event`, `search_mail`, `read_mail`, `draft_mail`, `list_reminders`, `add_reminder`, `complete_reminder`. Mails liest er und legt **Entwürfe** an; abschicken tut die Person selbst. Erinnerungen aus den Konten sind die Liste der Person: Der Agent übernimmt sie nicht als eigene Aufgaben, sondern überlegt, bei welchen er helfen könnte (recherchieren, Entwürfe, Vorbereitung), und bietet das an. So steht es in der Beschreibung von `list_reminders` und im Systemprompt. Ohne passende Verbindung antworten die Werkzeuge mit einem Link auf die Verbindungen, den der Agent weitergibt; im Systemprompt stehen die verbundenen Konten und die Stufe der Proaktivität.
- **Abholen:** Jede Minute fragt der Core jedes Konto, was seit dem letzten Mal neu ist: neue Mails im Posteingang, neue oder geänderte Termine und neue Erinnerungen. Für Erinnerungen kennen die Anbieter keine gemeinsame Änderungsabfrage; der Core vergleicht deshalb die offenen Erinnerungen mit kurzen Marken vom letzten Mal. Beim ersten Mal merkt er sich nur den Stand. Auf Push der Anbieter verzichtet Jarv-OS bewusst: Es bräuchte eine öffentliche HTTPS-Adresse, bei Google zusätzlich Pub/Sub, bei Microsoft Abos, die sich laufend verlängern müssen, und bei iCloud gibt es keins. Schlägt das fehl, steht die Verbindung mit dem Grund auf „Fehler“; das nächste Abholen versucht es wieder. Abgelaufene Zugänge erneuert er selbst.
- **Neue Berechtigungen:** Die Kalenderliste bei Google (`calendar.calendarlist.readonly`) und Microsoft To Do (`Tasks.ReadWrite`) brauchen Berechtigungen, die ältere Verbindungen noch nicht haben. Bis man sie neu verbindet, bleibt es bei Google beim Hauptkalender und bei Microsoft bei Mail und Kalender.
- **App-Registrierung:** Google und Microsoft verlangen eine registrierte App. Ihre Kennungen kommen über Umgebungsvariablen (`JARVOS_GOOGLE_CLIENT_ID`, `JARVOS_GOOGLE_CLIENT_SECRET`, `JARVOS_MICROSOFT_CLIENT_ID`, siehe README); fehlen sie, bietet die Oberfläche nur iCloud an und nennt, was fehlt.

### Der Herzschlag

Was das Abholen findet und was Abläufe von Auslösern mit `jarvos-event` weitergeben, geht an den **Herzschlag**: einen Lauf mit Haiku 5.5 ohne Sitzung und ohne Charakter, mit fester Anweisung, die niemand umschreiben kann. Er hat nur eine Aufgabe: Für jeden Eintrag, den die Person bald wissen sollte, ruft er `notify_agent` mit einem Satz auf. Dabei gelten zuerst die [Entscheidungen](03-agent-und-wissen.md#wissen-charakter-über-dich-memory-und-entscheidungen) der Person: Was eine Entscheidung ausschließt („Mails von der Bank nicht melden“), meldet er nie, sodass der Agent dafür gar nicht erst geweckt wird. Nur dann weckt der Core den Hauptagenten im Chat, mit den Sätzen als Auftrag und den neuen Einträgen als nicht vertrauenswürdige Daten. Der Hauptagent entscheidet mit seinem Wissen über die Person, ob er sich meldet, etwas tut oder still bleibt (`NOTHING_TO_REPORT`). Jeder Durchgang steht im Arbeitsplatz unter „Wächter“; Durchgänge ohne Meldung kommen nicht ins Archiv.

**Meldungen:** Der Herzschlag prüft zusammen, was innerhalb derselben Minute eingegangen ist. Für wichtige Einträge weckt er den Hauptagenten mit einer **Sammelmeldung**. Sie nennt die Hinweise mit ihrer Quelle und hängt die Einträge an. Wartende Prüfungen und Meldungen werden verschlüsselt gespeichert. Ein nach einem Neustart erneut übergebener Connector-Batch wird am Eingang wiedererkannt. Der Wächter speichert das Ergebnis einer Prüfung gemeinsam mit dem Entfernen ihres Eingangs. Beim anschließenden Eintrag im Chat erkennt SQLite eine wiederholte Zustellung derselben Meldung. Ein noch offener Agentenlauf wird beim Start nachgeholt. Bei einem bereits begonnenen Lauf bleibt eine unterbrochene Antwort zum manuellen Wiederholen stehen, da Werkzeugaufrufe schon Folgen gehabt haben können.

Webhooks laufen von sich aus **nicht** über den Herzschlag: Ein Webhook bringt seinen Filter selbst mit, denn sein Ablauf entscheidet ohne Modell, ob er den Agenten mit `jarvos-prompt` weckt oder Neues mit `jarvos-event` dem Herzschlag gibt (siehe [Der Ablauf](#der-ablauf)). Ein zweiter Filter davor würde nur Zeit und Kontingent kosten.

**Eigene Initiative:** Stündlich (im erweiterten Modus einstellbar) schaut der Herzschlag mit dem schnellen Modell selbst nach, ob in Kalendern, Postfächern, Aufgabenlisten oder über installierte Skills etwas Neues oder bald Anstehendes wartet. Was er nachsieht, entscheidet er selbst; er hat dafür nur Lesewerkzeuge und gibt nur tatsächlich Gelesenes weiter. Bereits Ausgewähltes und der nächste Zeitpunkt bleiben nach einem Neustart erhalten.

**MCP-Server:** Meldungen aus Abonnements nimmt Jarv-OS bei der minütlichen Abfrage mit (siehe [Kapitel 6](06-sicherheit-und-vertrauen.md#mcp-server)).

**Stufen der Proaktivität** (erweiterter Modus, Standard „mittel“, `proactivity` in den Einstellungen):

| Stufe | Herzschlag | Agent |
|-------|------------------|-------|
| **Niedrig** | schweigt, Neues wird verworfen | nutzt die Konten nur, wenn man fragt |
| **Mittel** | meldet, was bald wichtig ist: Nachrichten echter Menschen, die etwas erwarten, geänderte Termine, Einladungen, Fristen, Zahlungen, Lieferungen, Sicherheitshinweise | darf sich bei Kalender und Mail selbst passende Zeitpläne anlegen und sagt es |
| **Hoch** | meldet alles, was die Person interessieren könnte; nur Werbung und Newsletter fallen weg | ergreift von sich aus die Initiative bei Terminen und Mails |

## Offene Arbeit: dranbleiben, bis es erledigt ist

Eine Aufgabe hat Titel, Inhalt und Status: **Offen** heißt, sie wird bearbeitet oder steht an. **Pausiert** heißt, sie bleibt liegen, bis die Person sie wieder freigibt. **Geschlossen** heißt erledigt. Fortschritt, Hindernisse und Abnahmekriterien gehören in den Inhalt.

Soll es zu einer bestimmten Zeit weitergehen, bindet der Agent einen einmaligen Zeitplan an die Aufgabe; er verschwindet, sobald sie geschlossen wird. Bearbeitet und geprüft wird sie vom [Aufgaben-Wächter](#aufgaben-wächter).

## Zustellung

- Antworten auf proaktive Ereignisse erscheinen im Chat, und jede Antwort, die etwas zu sagen hat, [meldet sich](05-oberflaeche-und-sync.md#jarv-meldet-sich) als Mitteilung auf den Geräten. Mit Telegram kommt die Nachricht dorthin, wenn das zuletzt der aktive Kanal war.
- Jarv-OS hat **keine eigenen Ruhezeiten**: Wann Mitteilungen still bleiben, regelt das Gerät mit Fokus oder Schlafmodus.

## Kontingent

Während eines bekannten Limits sammelt der Core die Aufträge der Auslöser verschlüsselt. Meldet der Anbieter erstmals ein Limit, merkt der Chat den Auftrag zur erneuten Zustellung vor, wenn noch kein Werkzeugaufruf und keine Antwort begonnen haben. Bei unklarem Ausführungsstand vermeidet er eine automatische Wiederholung.
