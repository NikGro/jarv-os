# 9 · Ideen und nächste Schritte

Die Sammelliste für alles, was gewünscht, aber noch nicht umgesetzt ist. Neue Ideen kommen hierher, damit zwischendurch Releases möglich sind. Was umgesetzt ist, verschwindet von der Liste und steht im betroffenen Kapitel. Grundsatzfragen ohne Entscheidung stehen in [Kapitel 8](08-offene-fragen.md).

## Nächster Release

### Chat und Projekte

- **Getipptes bleibt:** Ein angefangener Text im Eingabefeld bleibt erhalten, wenn man den Tab wechselt oder die Seite neu lädt (Entwurf je Gespräch).
- **Projekte statt Unterchats:** Unterchats heißen „Projekte“ und dienen dem Arbeiten an einem Thema. Der Hauptchat heißt dann einfach „Chat“. Projekte kennen den Kontext des Hauptchats; der Hauptagent sieht in die Projekte hinein (offene Punkte, letzte Aktivität) und schlägt von sich aus vor, ein lange liegengebliebenes Projekt wieder aufzunehmen.
- **Plan-Ansicht überarbeiten:** Der Pfeil zum Auf- und Zuklappen einer Aufgabe reagiert nicht, nur die Fläche daneben; die ganze Zeile samt Pfeil soll klappen. Der Pfeil hat einen anderen Abstand zum Kartenrand als der Knopf auf der anderen Seite; beide sollen gleich sitzen.
- **„Im Hintergrund“ im Chat entfällt:** Das Symbol mit der Liste der Hintergrundarbeit im Chatkopf fällt weg; Helfer, Prozesse und Wächter stehen nur noch im Arbeitsplatz unter „Subagenten“. Was für die Person zählt (z. B. „Outlook-Anmeldung abschließen“), steht stattdessen als Aufgabe im Plan. Jede Aufgabe bekommt ein kleines Symbol, das zeigt, wer daran arbeitet: gemeinsam im Gespräch, gerade im Hintergrund durch einen Helfer oder wartet auf die Person. Kein Umschalter, nur das Symbol in der Zeile.
- **Erledigte Aufgaben räumen sich weg:** Eine abgehakte Aufgabe merkt sich, wann sie erledigt wurde, bleibt noch etwa eine Stunde sichtbar und verschwindet dann aus dem Plan. Im Journal bleibt vermerkt, dass sie erledigt wurde.
- **Token-Limit:** Ist das Kontingent des Abos erschöpft, sagt der Chat das deutlich und zeigt ein Banner, wann es wieder weitergeht.
- **UI-Bausteine ausbauen:** Der Agent bekommt möglichst die ganze Komponentenbibliothek der Oberfläche als Bausteine (Kacheln, Überschriften, Raster, Tabellen, Abzeichen …) und nutzt sie von sich aus für Übersicht. Die Bausteine sind von sich aus responsiv; der Agent kennt den Rahmen (Chatbreite, Gerät) und die Regeln dafür.

### Agent und Umgebung

- **Der Agent kennt Jarv-OS:** Eine kurze, gepflegte Beschreibung aller Bereiche und Möglichkeiten (Auslöser-Arten, Tresor, Arbeitsplatz, Einstellungen, Projekte) gehört zu seinen Anweisungen, damit er sie von sich aus anbietet.
- **Nicht alles ist Cron:** Der Agent wählt bewusst den passenden Auslöser (Webhook, Beobachter, Ereignis) statt regelmäßiger Abfragen.
- **Auslöser mit Bausteinen:** Die Kategorien nach dem eigentlichen Anlass bleiben: Zeitpläne, Webhooks, Beobachter (ein laufender Befehl mit Filter, etwa ein Log oder ein Home-Assistant-Ereignisstrom) und später Ereignisse aus Konnektoren. In jeder Kategorie lässt sich der Auslöser mit Bausteinen erweitern, alles ohne Modell und ohne Tokens: ein Filter-Skript (läuft, bevor Jarv geweckt wird, und kann den Lauf auslassen) und eine Verzögerung. Beispiel: Webhook „Nachtmodus endet“ → 20 Minuten warten → Briefing. Die Zeile beschreibt jede Kombination in einem Satz („Wenn …, dann nach 20 Minuten …“).
- **Herzschlag als Hintergrundarbeit:** Der Herzschlag erscheint nicht mehr im Chat, sondern läuft als Wächter im Hintergrund und weckt den Hauptagenten nur, wenn er etwas findet.
- **Arbeitsplatz „Subagenten“:** System-Wächter (Lernen, Wege, Herzschlag) optisch klar getrennt von den Helfern, die der Agent selbst beauftragt.
- **Journal:** bleibt gemeinsam für alle Personen (eine Trennung würde auch beim Gelernten neue Regeln verlangen). Statt jeder Chatnachricht steht dort eher eine Zusammenfassung; Wächterläufe und Herzschläge kommen kurz zusammengefasst dazu.

### Einstellungen

- **Skills im empfohlenen Modus nur lesen:** Unter „Skills & Tools“ sieht man die Skills, bearbeiten, anlegen und löschen kann man sie nur im erweiterten Modus (wie Dateien im Arbeitsplatz). Jarv selbst pflegt sie weiter.
- **Erweiterter Modus mit Warnung:** Wer umschaltet, bestätigt erst einen Hinweis: Jarv-OS ist „Tinker-free, yet powerful“, und eigene Einstellungen im erweiterten Modus können vom gedachten Erlebnis abweichen.
- **Drei Wächter, klar getrennt nach dem, was sie anschauen:** Der *Lern-Wächter* schaut auf das Gesagte und legt Gelerntes ab. Der *Synchronitäts-Wächter* (bisher „Wege-Wächter“, überall umbenennen) schaut auf das Getane und hält Oberfläche und Jarv-OS-Wege in Einklang. Der *Ereignis-Wächter* schaut auf das Hereinkommende: Konnektor-Meldungen, Webhooks und den Herzschlag, der damit in ihm aufgeht. Der Umzug eines alten Agenten ist ein einmaliger Hintergrundjob, kein Wächter.
- **Ereignis-Wächter meldet Relevantes:** Seine Anweisung ist fest, niemand kann sie umschreiben, und es gibt keine Regeln, die ihn umbauen. Er hat nur eine Aufgabe: Was relevant sein könnte, meldet er dem Hauptagenten als kurze Nachricht. Der Hauptagent entscheidet dann mit seinem Wissen über die Person (etwa „solche Mails jucken mich nicht“), ob er sich meldet, etwas tut oder nichts. Ausprobieren, ob das so reicht; falls der Hauptagent zu oft geweckt wird, kommt als nächste Stufe eine Sammelmeldung dazu (sofort melden oder gebündelt, etwa morgens und abends).
- **Stufen der Proaktivität (erweiterter Modus, Standard „mittel“):** Wie sehr Jarv von sich aus auf Ereignisse eingeht, für die niemand ausdrücklich einen Auslöser angelegt hat.
  - *Niedrig:* Nur ausdrücklich angelegte Auslöser wecken Jarv. Beim Verbinden eines Dienstes richtet er nichts von selbst ein, Meldungen der Konnektoren werden verworfen.
  - *Mittel:* Konnektoren mit Push (neue Mail, neuer Kalendertermin) wecken einen sparsamen **Ereignis-Wächter** (kleines Modell, ohne Chat). Er entscheidet, ob es Handlungsbedarf gibt, und weckt nur dann den Hauptagenten. Bei wichtigen Diensten wie Kalender und Mail darf Jarv sich passende Auslöser selbst anlegen.
  - *Hoch:* Wie mittel, nur schaut der Wächter großzügiger hin und Jarv schlägt öfter von sich aus etwas vor.
  - Der Ereignis-Wächter ist neu. Der Lern- und der Synchronitäts-Wächter bewerten nur, was im Gespräch passiert ist, nicht was von außen hereinkommt. Später kann auch der Herzschlag als Hintergrundarbeit über ihn laufen.
- **Herzschlag-Abstand (erweiterter Modus):** wie oft der Herzschlag schaut, statt fest alle 30 Minuten.

- **Kontingente:** Bei der Verbindung zum Abo (Claude, später weitere Anbieter) die verbleibenden Kontingente zeigen.
- **Modelle wählen (erweiterter Modus):** je ein Modell für den Hauptagenten, für Subagenten und für Wächter; im empfohlenen Modus fest.
- **Vorlesen:** Ladeanzeige, solange die Stimme erzeugt wird; beim Abspielen Pause, Weiter, schneller, langsamer. Die Stimme gehört zum Wesen und ist in dessen Einstellungen wählbar.
- **Wesen blinkt:** Nach dem Wechsel auf eine Seite verschwindet das Wesen manchmal kurz und erscheint sofort wieder. Es soll ohne Flackern stehen bleiben.
- **Wesen-Seite:** Ladezeit verbessern; das 3D-Fell kostet bei großen Darstellungen viel Grafikleistung.

### Konnektoren

- Standard-Anbindungen als Werkzeuge (nicht Skills): Gmail, Google Kalender, Google Tasks, Outlook-Mail und -Kalender, iCloud-Kalender, Apple Erinnerungen.
- **Einrichtung per Knopf:** Anmelden beim Anbieter in einem kleinen Fenster (OAuth), danach ist die Verbindung gespeichert. Bittet man im Chat darum („richte Outlook ein“), startet der Agent genau diesen Ablauf. Baut er stattdessen etwas Eigenes, meldet der Synchronitäts-Wächter das, und der Agent bietet den Umzug auf den eingebauten Konnektor an.

### Aus früheren Runden

- **Konten:** Rollen (Administrator, normale Person), eigenes Konto löschen, Werksreset (das letzte Konto zu löschen setzt alles zurück), Einladungslinks. Ein halbfertiger Stand liegt im Git-Stash „Konten: Rollen, Einladungen, Werksreset (halbfertig)“.
- **Bildschirm am Gerät:** QR-Code nur mit einer Adresse, unter der Jarv-OS sich selbst erreicht, dazu ein zweiter QR-Code mit einem Einladungslink für ein Administratorkonto (falls man sich ausgesperrt hat).
- **Standard-Werkzeuge:** Chromium für den Agenten, Websuche, OCR; ein Bereich `tools/` im Repo, über den andere per Pull-Request Werkzeuge beitragen. Sobald der Browser da ist, ein Reiter „Desktop“ im Arbeitsplatz (Dateien, Terminal, Desktop, Subagenten).
- **Skill-Katalog:** Skills im offenen Agent-Skills-Format (`SKILL.md`) aus einem gepflegten Katalog übernehmen, zuerst `anthropics/skills`. Vorher prüfen, welche anbieterübergreifenden Kataloge im selben Format verbreitet und gepflegt sind. Skills werden bewusst übernommen, nie automatisch installiert.
- **Alten Agenten umziehen:** eine Seite über den Projekt-Server, die einen fertigen Text für den alten Agenten erzeugt, damit er Wissen, Persönlichkeit, Skills und auf Wunsch Chatverläufe herüberschickt; ein Hintergrund-Worker sortiert alles in die Bereiche von Jarv-OS. Im empfohlenen Modus mit Persönlichkeit und Skills, ohne Chatverläufe.
- **Tresor:** Link zum maskierten Feld für Telegram; Passwörter auch für Browser und Hintergrundprozesse.

## Später

- Gesundheitsdaten: Apple Health und Google Health Connect, ebenfalls per Knopf verbunden, soweit die Anbieter das zulassen.
