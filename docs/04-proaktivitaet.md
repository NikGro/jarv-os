# 4 · Proaktivität

## Grundsatz: Alles landet im Hauptgespräch

Proaktive Nachrichten wirken oft „dumm“, wenn sie in einer frischen, leeren Sitzung entstehen: Der Agent weiß dann nicht, worüber man gerade gesprochen hat. Deshalb gilt in Jarv-OS:

> **Herzschlag, Zeitpläne und Ereignis-Auslöser lösen ihre Antwort im Hauptgespräch aus**, mit dem aktuellen, frischen Kontext.

- **Hauptgespräch** ist das Gespräch, in dem der Nutzer **zuletzt aktiv** war (Web/App oder Telegram). Ist das länger als ein paar Stunden her, ist es das Standardgespräch in Web/App.
- Ein Auslöser erscheint dort als kleine **Ereigniskarte** (z. B. `⏰ Zeitplan: Morgenbriefing` oder `✉️ Neue Mail von Stadtwerke`), und der Agent antwortet direkt darunter, so als hätte man ihm gerade etwas gesagt.
- **Läuft gerade ein Gespräch**, wartet das Ereignis, bis der Agent seine aktuelle Antwort fertig hat, und kommt dann dran. Dringendes (z. B. Wasseralarm) darf sofort dazwischen.
- **Größere Arbeit** (eine lange Recherche, ein Bericht) erledigt ein **Subagent im Hintergrund**. Sein Ergebnis kommt als Ereignis zurück ins Hauptgespräch, und der Hauptagent formuliert die Nachricht mit dem aktuellen Kontext. Kurz gesagt: Die Arbeit läuft im Hintergrund, die Antwort kommt im Hauptgespräch.
- Mit Ereignissen, die nichts Neues bringen, bleibt der Agent still. Die Ereigniskarte wird dann eingeklappt bzw. ausgeblendet, damit das Gespräch nicht zugemüllt wird.

## Die Auslöser

### Herzschlag: fest und erzwungen

- Fester Rhythmus (z. B. alle 30 Minuten), **nicht einstellbar**, nicht abschaltbar.
- Der Agent geht dabei seine **offene Arbeit** (siehe unten), Fristen und neue Ereignisse durch und bleibt still, wenn nichts ansteht.
- Erster Blick mit **Haiku 5.5**. Nur wenn es etwas zu tun gibt, übernimmt **Opus 5.5** im Hauptgespräch.

### Zeitpläne

Einmalig oder wiederkehrend („Werktags 7:00 Morgenbriefing“, „In 2 Stunden“, „Alle 5 Minuten, bis das Paket da ist“). Der Agent legt sie selbst an, wenn er gebeten wird oder etwas für später zusagt. Alle stehen in „Automationen“. Ein Zeitplan kann auch nur ein Skript ausführen, ohne Modell, und dessen Ausgabe zustellen.

### Ereignis-Auslöser

- **Webhooks** mit eigener Adresse und Geheimschlüssel
- **Konnektoren**, die Ereignisse liefern: E-Mail (IMAP), Home Assistant, Kalender, RSS
- **Filter ohne Modell** vor dem Wecken (Absender, `grep` auf den Betreff, Grenzwerte)
- **Skript-Auslöser:** Ein kleines Prüfskript weckt den Agenten nur bei einem Treffer.

```yaml
name: Rechnungen ablegen
quelle: email
filter: { from: "*@stadtwerke.de", subject_grep: "(?i)rechnung" }
auftrag: "PDF ablegen unter Dokumente/Rechnungen und Aufgabe 'Bezahlen' mit Frist anlegen."
```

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

## Zustellung und Ruhezeiten

- Antworten auf proaktive Ereignisse erscheinen im Hauptgespräch. War das zuletzt Telegram, kommt die Nachricht in Telegram, sonst in der App (mit Push).
- **Ruhezeiten** (vom Nutzer eingestellt) gelten für Benachrichtigungen. Der Herzschlag läuft weiter, aber außer Dringendem wird nichts zugestellt, bis die Ruhezeit endet.

## Kontingent

Ein fester Anteil des Abo-Kontingents bleibt für direkte Gespräche reserviert. Prüfer, Herzschlag-Vorprüfung und Filter laufen mit Haiku oder ohne Modell. Weil proaktive Antworten im Hauptgespräch entstehen, wächst dessen Kontext schneller. Die Kompaktierung des SDK fasst ältere Teile zusammen, und Prompt-Caching hält die Kosten niedrig.
