# 4 · Proaktivität

Bewusst einfach gehalten. Der Agent kann sich auf drei Arten von selbst melden, und das System sorgt dafür, dass die Grundversorgung nie ausfällt.

## 1. Herzschlag (vom System)

- Das System weckt den Agenten **regelmäßig**, z. B. stündlich tagsüber. Die Häufigkeit stellt der Nutzer ein, der Agent kann den Herzschlag nicht abschalten.
- Bei jedem Herzschlag schaut der Agent auf: offene Aufgaben und Fristen, seine Erinnerungen, neue Ereignisse, Kalender und die aktuellen **Signale** (siehe unten).
- Er entscheidet selbst, ob etwas zu tun oder zu sagen ist. Meistens ist nichts, dann passiert nichts.
- Der erste Blick läuft mit **Haiku 5.5**. Nur wenn es etwas zu tun gibt, übernimmt **Opus 5.5**. Das schont das Abo-Kontingent.

## 2. Auslöser (vom Agenten oder Nutzer)

Per Chat oder GUI anlegbar, sichtbar und pausierbar unter **„Automationen“**:

| Art | Beispiele |
|-----|-----------|
| **Zeitplan** | „Werktags 7:00 Morgenbriefing“, „Am 20.12. um 9:00“ |
| **Ereignis** | E-Mail mit Filter, Home-Assistant-Ereignis, Webhook |
| **Beobachter** | Kleines Prüfskript, das ohne Modell läuft und den Agenten nur bei einem Treffer weckt („Fahrrad unter 150 €?“) |

## 3. Erinnerungen (vom Agenten selbst)

Sagt der Agent etwas für später zu („Ich schau Freitag nach“), legt er sich eine Erinnerung an. Erinnerungen sind einfache Einträge mit Zeitpunkt. Sie sind in der GUI sichtbar und änderbar, und der Herzschlag sieht sie ebenfalls. Was der Agent vergisst, fällt also spätestens beim nächsten Herzschlag auf.

## Signale

Optional und einzeln freigebbar liefert Jarv-OS dem Agenten ein paar Signale über die Lage des Nutzers:

- **Kalender:** gerade im Termin? Was steht als Nächstes an?
- **Anwesenheit:** zuhause oder unterwegs (über die App oder Home Assistant)
- **Ruhezeiten / Fokus-Modus**

Die Signale stehen einfach im Kontext des Agenten, und er berücksichtigt sie beim Formulieren und beim Timing (z. B. „Sag ich ihm, wenn er zuhause ist“ → Erinnerung oder Auslöser). Signale können auch selbst Auslöser sein („wenn ich nach Hause komme“).

## Eine feste Regel

**Ruhezeiten gelten.** Während der Ruhezeit oder im Fokus-Modus stellt das System nur Dringendes zu (z. B. Wasseralarm). Alles andere wartet bis danach. Das setzt das System durch, nicht der Agent.

## Wohin?

Proaktive Nachrichten gehen an den **bevorzugten Kanal** des Nutzers (einstellbar, z. B. App oder Telegram).

## Kontingent

Ein fester Anteil des Abo-Kontingents bleibt für direkte Gespräche reserviert. Wird es knapp, wird der Herzschlag seltener.
