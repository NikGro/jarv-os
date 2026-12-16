# 4 · Proaktivität

Proaktivität ist in Jarv-OS **keine Eigenschaft, die der Agent selbst verwaltet**, sondern ein **Mechanismus des Systems**. Der Agent kann eigene Auslöser anlegen. Das Rückgrat aber, also *dass* er regelmäßig nachdenkt, nachfasst und Zusagen einhält, wird vom OS erzwungen. Ein Agent, der sich selbst den Wecker stellt, kann ihn auch vergessen. Jarv-OS lässt ihn nicht vergessen.

## Zwei Ebenen

```mermaid
flowchart TB
    subgraph SYS["🔒 System-Proaktivität (vom OS erzwungen)"]
        TAKT[💓 Takt]
        RIT[🌅 Rituale]
        ZUS[🤝 Zusagen-Wächter]
        WACH[🐕 Wachhunde]
    end
    subgraph AG["✳️ Agenten-Proaktivität (vom Agenten angelegt)"]
        T[⏰ Zeitpläne]
        B[👁️ Beobachter]
        E[🔗 Ereignis-Trigger]
    end
    SYS --> BUS((Event-Bus))
    AG --> BUS
    BUS --> PIPE[Filter → Triage → Agent → Zustellung]
```

| | 🔒 System-Proaktivität | ✳️ Agenten-Proaktivität |
|---|---|---|
| **Wer legt an** | Jarv-OS | Agent (oder Nutzer) |
| **Wer darf abschalten** | nur der Nutzer, in den Einstellungen | Agent und Nutzer |
| **Kann der Agent sie ignorieren?** | Nein: Er wird mit einem konkreten Auftrag geweckt und muss ein Ergebnis liefern (auch „nichts zu tun“, mit Begründung) | Ja, sie sind sein eigenes Werkzeug |
| **In der GUI** | Karten mit 🔒-Symbol | normale Karten |

## 🔒 System-Proaktivität

### Takt (Herzschlag)

- Läuft in einem vom Nutzer eingestellten Rhythmus (über den **Proaktivitäts-Regler**: *Zurückhaltend · Ausgewogen · Engagiert*, z. B. 2 h / 1 h / 30 min). Der Agent kann ihn weder pausieren noch verlangsamen.
- Bei jedem Schlag bekommt der Agent **kein leeres „Gibt es etwas zu tun?“**, sondern ein vom System zusammengestelltes **Lagebild**: neue Ereignisse seit dem letzten Schlag, fällige oder überfällige Agenda-Punkte, offene Aufgaben mit Frist, unbeantwortete Rückfragen, Kalender der nächsten Stunden.
- Erste Prüfung durch **Haiku**: Ist etwas zu tun? Nur dann wird Opus geweckt. Das schont das Kontingent.

### Rituale

Feste Zeitpunkte mit festem Auftrag:

| Ritual | Standardzeit | Auftrag |
|--------|-------------|---------|
| **Tagesstart** | vor dem ersten Kalendertermin, sonst 7:00 | Briefing: Termine, Wetter, Wege, Fälliges, Agenda → eine Karte „Dein Tag“ |
| **Tagesabschluss** | 21:00 (vor Ruhezeit) | Rückblick, Agenda aufräumen, Lern-Reflexion des Tages, offene Schleifen für morgen |
| **Wochenrückblick** | Sonntag | Was wurde erledigt, was hängt, welche Skills wurden gelernt, Vorschläge |
| **Aufräumen** | nachts, still | Notizbuch-Inhaltsverzeichnisse, veraltete Nutzer-Einträge prüfen, ungenutzte Skills markieren |

Der Nutzer kann Rituale verschieben, anpassen oder abschalten. Der Agent kann das nicht.

### Zusagen-Wächter

Nach **jedem Gespräch** (in jedem Kanal) analysiert ein Systemprozess mit Haiku den Verlauf und extrahiert:

- **Zusagen des Agenten:** „Ich schaue Freitag nach, ob das Paket da ist.“
- **Absichten des Nutzers:** „Ich entscheide mich bis Mittwoch.“
- **Wartepunkte:** „Frau Kaya meldet sich noch.“

Daraus entstehen **Agenda-Einträge mit Fälligkeit**, die das System verwaltet, nicht der Agent. Wird eine Zusage fällig, weckt das System den Agenten mit genau diesem Auftrag. Hat der Agent selbst schon einen passenden Trigger angelegt, verknüpft das System ihn, statt ihn zu duplizieren.

> Leere Versprechen sind damit **strukturell** unmöglich, nicht nur per Prompt.

### Wachhunde

Systemregeln, die bei bestimmten Zuständen anschlagen:

- Aufgabe mit Frist läuft in < 24 h ab und ist nicht erledigt
- Eine Freigabe-Anfrage ist seit X Stunden unbeantwortet
- Ein Beobachter oder Trigger ist mehrfach fehlgeschlagen
- Eine Integration ist getrennt (z. B. Home Assistant nicht erreichbar)
- Das Abo-Kontingent wird knapp

## ✳️ Agenten-Proaktivität: Auslöser

Alle Auslöser sind **Objekte** mit eigener Karte in der Ansicht **„Automationen“**. Man kann sie per GUI oder Chat anlegen, pausieren, testen und ihre Läufe ansehen.

| Art | Beispiele | Hinweise |
|-----|-----------|----------|
| **Zeitplan** | „Jeden Werktag 7:00“, „Am 20.12. um 9:00“, „In 2 Stunden“ | Natürliche Sprache → Cron/RRULE, Klartext-Anzeige, nächste Ausführungen |
| **Webhook** | IFTTT, GitHub, Paperless, eigene Skripte | Eigenes Secret pro Hook, Beispiel-Payload in der GUI |
| **E-Mail** | Neue Mail mit Filter (Absender, Betreff, Label) | IMAP IDLE / Gmail-Push; Filter laufen vor dem LLM |
| **Integration** | HA: „Waschmaschine fertig“ | typisierte Events |
| **Kalender** | „30 min vor jedem Termin mit Ort“ | relativ zu Objekten |
| **Beobachter** | „Prüfe stündlich, ob das Fahrrad < 150 € angeboten wird“ | Prüf-Skript ohne LLM, meldet nur bei Treffer |
| **Web-Änderung / RSS** | „Sag Bescheid, wenn sich Seite X ändert“ | Diff ohne LLM |
| **Datei** | Neue Datei in `~/Dokumente/Eingang` | z. B. Scans |

### Beobachter: günstige Proaktivität

Statt das Modell stündlich zu wecken, **schreibt der Agent einmalig ein kleines Prüfprogramm**:

```yaml
kind: watcher
name: Kinderfahrrad unter 150 €
schedule: "0 * * * *"
check:
  runtime: python           # läuft in einer Werkbank, ohne LLM
  script: watchers/fahrrad.py
  emits_when: "len(result.new_items) > 0"
on_emit:
  wake: triage              # triage | agent | notify_only
  context: "Neue Angebote: {{result.new_items}}"
limits: { max_wakes_per_day: 3 }
```

In der GUI erscheint jeder Lauf als Punkt auf einer Zeitleiste (grau = nichts, grün = gemeldet, rot = Fehler). Mehrfache Fehler meldet der Wachhund.

## Die Pipeline: Filter → Triage → Agent

1. **Filter (ohne LLM):** Absender-Regeln, JSONPath auf Payloads, Zustandsvergleiche, Skript-Rückgabewerte
2. **Triage (Haiku 5.5):** antwortet strukturiert mit `{relevant, dringlichkeit 0–3, zusammenfassung, vorschlag}`
3. **Agent (Opus 5.5):** nur relevante Ereignisse; normaler, in „Aktivität“ sichtbarer Lauf

Ausdrückliche Aufträge (Rituale, fällige Zusagen, „Morgenbriefing um 7“) springen direkt zu Stufe 3.

## Zustellung: wo und wie laut?

**Wohin?** Proaktive Nachrichten gehen an den **bevorzugten Kanal** des Nutzers (einstellbar). Ohne Vorgabe gehen sie dorthin, wo er zuletzt aktiv war. Sie landen außerdem immer im Feed der App/Web-GUI.

| Stufe | Wirkung | Wann |
|-------|---------|------|
| **0 · still** | nur Journal | Routine, nichts Neues |
| **1 · Feed** | Karte in „Heute“, Badge | informativ, nicht eilig |
| **2 · Nachricht** | Push bzw. Nachricht im bevorzugten Kanal | relevant, eher zeitnah |
| **3 · Unterbrechen** | Push mit Ton, durchbricht Ruhezeit | sicherheitsrelevant (Wasseralarm, verdächtiger Login) |

- **Ruhezeiten** und **Fokus-Modi** (optional mit iOS/Android synchronisiert)
- **Feedback an jeder Karte:** 👍 / 👎 „so etwas nicht melden“, das als Eintrag unter *Nutzer* gespeichert wird und die Triage nachschärft
- **Bündelung:** Mehrere Stufe-1-Ereignisse werden zu einem Digest zusammengefasst

## Kontingent

Mit einem Abo gibt es keine Kosten pro Aufruf, aber **Nutzungsgrenzen**. Proaktivität darf das Kontingent für Gespräche nicht aufbrauchen:

- **Reserve für Gespräche:** Ein einstellbarer Anteil des Kontingents (z. B. 70 %) bleibt immer für direkte Anfragen frei
- Proaktive Läufe nutzen zuerst Haiku, dann Sonnet; Opus nur, wenn die Triage es verlangt
- Wird es knapp: Takt verlangsamen, Rituale verkürzen, Hinweis an den Nutzer (über den Wachhund)
- Anzeige in „Automationen“: Verbrauch pro Auslöser der letzten 30 Tage

## Beispiele

**Morgen.** Ritual „Tagesstart“ → Agent lädt Kalender, Wetter, Pendelstrecke, Fälliges, Agenda → eine Karte „Dein Tag“ + Nachricht im bevorzugten Kanal (Stufe 2). Das Wesen „wacht auf“.

**Zusage.** Nutzer in Telegram: „Erinner mich, dass ich Oma anrufe, wenn ich am Wochenende Zeit habe.“ Der Agent antwortet kurz in Telegram. Der Zusagen-Wächter legt einen Agenda-Eintrag „Samstag: Oma anrufen, freie Zeit im Kalender prüfen“ an. Am Samstag weckt das System den Agenten, der eine freie Lücke findet und um 10:30 per Telegram erinnert.

**Rechnung per Mail.** E-Mail-Trigger (Betreff „Rechnung“) → Triage: relevant → Agent legt das PDF in `~/Dokumente/Rechnungen/2026/` ab, erstellt die Aufgabe „Bezahlen bis …“ → Feed-Karte mit Knopf „Als bezahlt markieren“. Zwei Tage vor Fälligkeit schlägt der Wachhund an, falls die Aufgabe noch offen ist.
