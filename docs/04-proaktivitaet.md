# 4 · Proaktivität

Vier Bausteine, bewusst einfach.

## 1. Herzschlag: fest und erzwungen

- Jarv-OS weckt den Agenten in einem **festen Rhythmus** (z. B. alle 30 Minuten). Der Rhythmus ist **nicht einstellbar**, weder vom Nutzer noch vom Agenten, und lässt sich nicht abschalten.
- Bei jedem Herzschlag geht der Agent seine offenen Punkte durch: Aufgaben und Fristen, offene **Ziele** (siehe unten), neue Ereignisse, den Kalender.
- Er entscheidet selbst, ob etwas zu tun ist. Meistens ist nichts, dann bleibt er still (wie `HEARTBEAT_OK` bei OpenClaw).
- Den ersten Blick macht **Haiku 5.5**. Nur wenn es etwas zu tun gibt, übernimmt **Opus 5.5**. Das schont das Abo-Kontingent.
- Der Herzschlag erscheint in „Automationen“ als feste Karte mit 🔒. Man sieht, wann er lief und was er getan hat, kann ihn aber nicht bearbeiten.

## 2. Zeitpläne

Normale Zeitpläne, einmalig oder wiederkehrend: „Werktags 7:00 Morgenbriefing“, „Am 20.12. um 9:00“, „In 2 Stunden“. Der Agent legt sie selbst über das Werkzeug `zeitplan` an, wenn er gebeten wird oder etwas für später zusagt. Der Nutzer kann sie per Chat oder GUI anlegen. Alle stehen in „Automationen“ und lassen sich pausieren, bearbeiten und löschen.

Wie bei Hermes kann ein Zeitplan auch **ganz ohne Modell** laufen: Ein Skript läuft, und seine Ausgabe wird direkt zugestellt.

## 3. Ereignis-Auslöser

Der Agent wird geweckt, wenn draußen etwas passiert:

- **Webhooks:** Jeder Auslöser bekommt eine eigene Adresse mit Geheimschlüssel. Externe Dienste rufen sie auf.
- **Konnektoren**, die Ereignisse liefern: E-Mail (IMAP), Home Assistant, Kalender, RSS. Sie werden in „Verbindungen“ eingerichtet.
- **Filter:** Vor dem Wecken läuft ein einfacher Filter ohne Modell, z. B. Absender enthält „stadtwerke“, Betreff passt auf `grep -i rechnung`, ein Home-Assistant-Wert überschreitet eine Grenze.
- **Skript-Auslöser:** Ein kleines Skript des Agenten prüft etwas regelmäßig (z. B. ob ein Preis gefallen ist) und weckt den Agenten nur bei einem Treffer.

```yaml
# Beispiel: E-Mail-Auslöser mit Filter
name: Rechnungen ablegen
quelle: email
filter: { from: "*@stadtwerke.de", subject_grep: "(?i)rechnung" }
auftrag: "PDF ablegen unter Dokumente/Rechnungen und Aufgabe 'Bezahlen' mit Frist anlegen."
```

## 4. Dranbleiben: Ziele und Schleifen

Damit Aufgaben nicht liegen bleiben, übernimmt Jarv-OS zwei Mechanismen von Hermes:

### Ziele (wie `/goal` bei Hermes)

Ein **Ziel** ist ein Auftrag, an dem der Agent so lange weiterarbeitet, bis er erledigt ist.

- Nach jedem Arbeitsschritt prüft ein **unabhängiger Prüfer** (Haiku 5.5, ohne den Charakter des Agenten): „Ist das Ziel erreicht?“ Wenn nicht, arbeitet der Agent automatisch weiter.
- Grenze: eine maximale Zahl von Arbeitsschritten pro Ziel, damit nichts endlos läuft. Danach meldet sich der Agent beim Nutzer.
- Ziele, die auf etwas warten müssen (Antwort per Mail, Lieferung), bleiben offen. **Der Herzschlag sieht alle offenen Ziele** und stößt sie wieder an, sobald es weitergehen kann.
- Der Agent legt Ziele selbst an, wenn eine Aufgabe mehrere Schritte oder Tage braucht. Der Nutzer kann sagen: „Bleib dran, bis …“.
- In der GUI: eine Liste offener Ziele mit Fortschritt, pausier- und abbrechbar.

### Schleifen (wie `/loop` bei Hermes)

Eine **Schleife** wiederholt einen Auftrag in kurzen Abständen **innerhalb eines laufenden Gesprächs**, z. B. „Schau alle 5 Minuten, ob das Paket zugestellt ist, und sag mir Bescheid“. Der Unterschied zum Zeitplan: Die Schleife läuft im selben Gespräch und kennt dessen Verlauf. Sie endet, wenn ihr Zweck erfüllt ist oder der Nutzer sie stoppt. Für dauerhafte Dinge nimmt man einen Zeitplan.

## Zustellung und Ruhezeiten

- Proaktive Nachrichten gehen an den **bevorzugten Kanal** des Nutzers.
- **Ruhezeiten** (vom Nutzer eingestellt) gelten für Benachrichtigungen. Der Herzschlag läuft weiter, aber außer Dringendem (z. B. Wasseralarm) wird nichts zugestellt, bis die Ruhezeit endet.

## Kontingent

Ein fester Anteil des Abo-Kontingents bleibt für direkte Gespräche reserviert. Herzschlag, Prüfer und Filter nutzen Haiku oder gar kein Modell. Opus läuft nur, wenn es wirklich etwas zu tun gibt.
