# 9 · Ideen und nächste Schritte

Die Sammelliste für alles, was gewünscht, aber noch nicht umgesetzt ist. Neue Ideen kommen hierher, damit zwischendurch Releases möglich sind. Was umgesetzt ist, verschwindet von der Liste und steht im betroffenen Kapitel. Grundsatzfragen ohne Entscheidung stehen in [Kapitel 8](08-offene-fragen.md).

## Nächster Release

### Wächter

- **Subagenten heißen Wächter:** Der Bereich im Arbeitsplatz heißt „Wächter“. Oben stehen die Wächter von Jarv-OS (Lern-, Synchronitäts- und Herzschlag-Wächter, später der Ereignis-Wächter): Sie sind immer da, auch wenn sie gerade nicht laufen, und zeigen ihren Zustand. Darunter die temporären Wächter (vom Agenten gestartete Helfer und Prozesse): Laufende und inaktive bleiben mit ihrem Zustand sichtbar, fertig abgeschlossene verschwinden aus der Liste; was sie getan haben, steht danach nur noch im Journal.
- **Herzschlag nur noch bei den Wächtern:** Er verschwindet aus „Auslöser“. Im erweiterten Modus stellt man bei den Wächtern ein, wie oft Herzschlag- und Synchronitäts-Wächter laufen; im empfohlenen Modus läuft der Herzschlag alle 30 Minuten, der Synchronitäts-Wächter jede Stunde.

### Entscheidungen

- **Entscheidungsliste im Gedächtnis** (unter „Journal“ ein Punkt „Entscheidungen“): getroffene Entscheidungen wie Freigaben gefährlicher Befehle, „bei solchen Mails nicht melden“ oder „den Outlook-Konnektor will ich hier nicht“. Durchsuchbar, nach Kategorie geordnet, einzeln zu ändern und zu löschen. Wächter lesen nur die Einträge ihrer Kategorie bei jedem Lauf, statt dafür den Hauptagenten zu wecken; der Hauptagent schlägt einen Eintrag vor, wenn man so etwas sagt. *Wartet auf Rückmeldung zur Einschätzung, bevor es umgesetzt wird.*

### Oberfläche und Wesen

- **Wesen wieder wie vor der Leistungsoptimierung:** Seitdem rauscht das Fell, und klein dargestellt ist das Wesen verschwommen. Die bessere Darstellung ist wichtiger als die Grafikleistung.
- **Wo das Wesen sitzt:** umstellbar zwischen oben über dem Chat (wie bisher) und neben dem Eingabefeld.
- **Weichere Übergänge** zwischen den Animationen des Wesens.
- **Monokel** mit dickerem Rahmen.
- **Farbwahl des Wesens** bricht zu früh um, lange bevor der Platz im Container ausgeht.
- **Menü unten:** „Chat“ etwas hervorgehoben.
- **Journal** lässt sich auf dem Handy seitwärts scrollen; das darf nicht sein.
- **Shell ganz raus,** auch im erweiterten Modus: zu viel lässt sich damit kaputt machen. Alles geht über den Agenten auf dem sauberen Weg.

### Agent und Umgebung

- **Auslöser mit Bausteinen:** Die Kategorien nach dem eigentlichen Anlass bleiben: Zeitpläne, Webhooks, Beobachter (ein laufender Befehl mit Filter, etwa ein Log oder ein Home-Assistant-Ereignisstrom) und später Ereignisse aus Konnektoren. In jeder Kategorie lässt sich der Auslöser mit Bausteinen erweitern, alles ohne Modell und ohne Tokens: ein Filter-Skript (läuft, bevor Jarv geweckt wird, und kann den Lauf auslassen) und eine Verzögerung. Beispiel: Webhook „Nachtmodus endet“ → 20 Minuten warten → Briefing. Die Zeile beschreibt jede Kombination in einem Satz („Wenn …, dann nach 20 Minuten …“).
- **Journal:** bleibt gemeinsam für alle Personen (eine Trennung würde auch beim Gelernten neue Regeln verlangen). Statt jeder Chatnachricht steht dort eher eine Zusammenfassung; Wächterläufe und Herzschläge kommen kurz zusammengefasst dazu.

### Einstellungen

- **Drei Wächter, klar getrennt nach dem, was sie anschauen:** Der *Lern-Wächter* schaut auf das Gesagte und legt Gelerntes ab. Der *Synchronitäts-Wächter* schaut auf das Getane und hält Oberfläche und Jarv-OS-Wege in Einklang. Der *Ereignis-Wächter* schaut auf das Hereinkommende: Konnektor-Meldungen, Webhooks und den Herzschlag, der damit in ihm aufgeht. Der Umzug eines alten Agenten ist ein einmaliger Hintergrundjob, kein Wächter.
- **Ereignis-Wächter meldet Relevantes:** Seine Anweisung ist fest, niemand kann sie umschreiben, und es gibt keine Regeln, die ihn umbauen. Er hat nur eine Aufgabe: Was relevant sein könnte, meldet er dem Hauptagenten als kurze Nachricht. Der Hauptagent entscheidet dann mit seinem Wissen über die Person (etwa „solche Mails jucken mich nicht“), ob er sich meldet, etwas tut oder nichts. Ausprobieren, ob das so reicht; falls der Hauptagent zu oft geweckt wird, kommt als nächste Stufe eine Sammelmeldung dazu (sofort melden oder gebündelt, etwa morgens und abends).
- **Stufen der Proaktivität (erweiterter Modus, Standard „mittel“):** Wie sehr Jarv von sich aus auf Ereignisse eingeht, für die niemand ausdrücklich einen Auslöser angelegt hat.
  - *Niedrig:* Nur ausdrücklich angelegte Auslöser wecken Jarv. Beim Verbinden eines Dienstes richtet er nichts von selbst ein, Meldungen der Konnektoren werden verworfen.
  - *Mittel:* Konnektoren mit Push (neue Mail, neuer Kalendertermin) wecken einen sparsamen **Ereignis-Wächter** (kleines Modell, ohne Chat). Er entscheidet, ob es Handlungsbedarf gibt, und weckt nur dann den Hauptagenten. Bei wichtigen Diensten wie Kalender und Mail darf Jarv sich passende Auslöser selbst anlegen.
  - *Hoch:* Wie mittel, nur schaut der Wächter großzügiger hin und Jarv schlägt öfter von sich aus etwas vor.
  - Der Ereignis-Wächter ist neu. Der Lern- und der Synchronitäts-Wächter bewerten nur, was im Gespräch passiert ist, nicht was von außen hereinkommt. Später kann auch der Herzschlag als Hintergrundarbeit über ihn laufen.


### Konnektoren

- Standard-Anbindungen als Werkzeuge (nicht Skills): Gmail, Google Kalender, Google Tasks, Outlook-Mail und -Kalender, iCloud-Kalender, Apple Erinnerungen.
- **Einrichtung per Knopf:** Anmelden beim Anbieter in einem kleinen Fenster (OAuth), danach ist die Verbindung gespeichert. Bittet man im Chat darum („richte Outlook ein“), startet der Agent genau diesen Ablauf. Baut er stattdessen etwas Eigenes, meldet der Synchronitäts-Wächter das, und der Agent bietet den Umzug auf den eingebauten Konnektor an.

### Aus früheren Runden

- **Standard-Werkzeuge:** Chromium für den Agenten, Websuche, OCR; ein Bereich `tools/` im Repo, über den andere per Pull-Request Werkzeuge beitragen. Sobald der Browser da ist, ein Reiter „Desktop“ im Arbeitsplatz (Dateien, Terminal, Desktop, Subagenten).
- **Skill-Katalog:** Skills im offenen Agent-Skills-Format (`SKILL.md`) aus einem gepflegten Katalog übernehmen, zuerst `anthropics/skills`. Vorher prüfen, welche anbieterübergreifenden Kataloge im selben Format verbreitet und gepflegt sind. Skills werden bewusst übernommen, nie automatisch installiert.
- **Alten Agenten umziehen:** eine Seite über den Projekt-Server, die einen fertigen Text für den alten Agenten erzeugt, damit er Wissen, Persönlichkeit, Skills und auf Wunsch Chatverläufe herüberschickt; ein Hintergrund-Worker sortiert alles in die Bereiche von Jarv-OS. Im empfohlenen Modus mit Persönlichkeit und Skills, ohne Chatverläufe.
- **Tresor:** Link zum maskierten Feld für Telegram; Passwörter auch für Browser und Hintergrundprozesse.

## Später

- Gesundheitsdaten: Apple Health und Google Health Connect, ebenfalls per Knopf verbunden, soweit die Anbieter das zulassen.
