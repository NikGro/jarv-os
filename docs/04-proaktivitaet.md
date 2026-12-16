# 4 · Proaktivität

Proaktivität ist mehr als ein Cron-Job, der den Agenten weckt. JarvOS behandelt sie als **eigenes Subsystem** mit vier Bausteinen:

1. **Auslöser (Trigger):** *Wann* kann etwas passieren?
2. **Filter & Triage:** *Lohnt* es sich, den Agenten zu wecken?
3. **Agenda:** *Was* hat der Agent sich vorgenommen oder versprochen?
4. **Zustellung:** *Wie laut* darf das Ergebnis beim Nutzer ankommen?

```mermaid
flowchart LR
    subgraph Quellen
        T1[⏰ Zeitplan]
        T2[💓 Herzschlag]
        T3[🔗 Webhook]
        T4[✉️ E-Mail]
        T5[🏠 HA-Zustand]
        T6[📅 Kalender]
        T7[📜 Skript-Beobachter]
        T8[📰 RSS/Web-Änderung]
        T9[📁 Datei]
    end
    Quellen --> BUS((Event-Bus))
    BUS --> S1{Stufe 1<br/>deterministischer Filter}
    S1 -->|verworfen| LOG[(Event-Log)]
    S1 -->|passt| S2{Stufe 2<br/>Triage mit Schnellmodell}
    S2 -->|unwichtig| LOG
    S2 -->|relevant| S3[Stufe 3<br/>Hauptagent wacht auf]
    S3 --> Z{Zustellung}
    Z --> Z0[📓 nur Journal]
    Z --> Z1[🃏 Feed-Karte]
    Z --> Z2[🔔 Push]
    Z --> Z3[🚨 Unterbrechen]
```

## Auslöser

Alle Auslöser sind **Objekte** mit eigener Karte in der Ansicht **„Automationen“**. Man kann sie anlegen, pausieren, testen und Läufe ansehen, per GUI genauso wie per Chat.

| Art | Beispiele | Hinweise |
|-----|-----------|----------|
| **Zeitplan** | „Jeden Werktag 7:00“, „Am 20.12. um 9:00“, „In 2 Stunden“ | Natürliche Sprache → Cron/RRULE. Die GUI zeigt den Plan in Klartext und die nächsten Ausführungen |
| **Herzschlag** | alle 30–60 min, „Gibt es etwas zu tun?“ | Läuft nur gegen die *Agenda* und den *Situations-Snapshot*, nicht blind. Ist budgetiert und in Ruhezeiten gedrosselt |
| **Webhook** | `https://…/hook/abc123` von IFTTT, GitHub, Paperless, eigenen Skripten | Jeder Webhook hat eigenes Secret, Payload-Schema-Erkennung und Beispiel-Payload in der GUI |
| **E-Mail** | Neue Mail mit Filter (Absender, Betreff, Label) | IMAP IDLE / Gmail-Push. Filter laufen *vor* dem LLM |
| **Integration** | HA: „Waschmaschine fertig“, „Niemand zuhause und Fenster offen“ | Integrationen liefern typisierte Events |
| **Kalender** | „30 min vor jedem Termin mit Ort“ | relative Trigger zu Objekten |
| **Beobachter** | „Prüfe stündlich, ob das Fahrrad < 150 € angeboten wird“ | Agent schreibt ein **Prüf-Skript** (läuft ohne LLM in einer Werkbank) und meldet nur bei Treffer |
| **Web-Änderung / RSS** | „Sag Bescheid, wenn sich die Seite X ändert“ | Diffing ohne LLM, Triage nur bei Änderung |
| **Datei** | Neue Datei in `~/Dokumente/Eingang` | z. B. für Scans |
| **Kanal-Muster** | Nachricht in Telegram-Gruppe mit Stichwort | später |

### Beobachter: billige Proaktivität

Der wichtigste Baustein für bezahlbare Proaktivität. Statt das Modell stündlich zu wecken, **schreibt der Agent einmalig ein kleines Prüfprogramm**:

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
budget: { max_wakes_per_day: 3 }
```

Das Skript kann den nativen Browser nutzen (CDP), HTTP-Abfragen machen oder Integrations-Tools aufrufen. In der GUI sieht man jeden Lauf als Punkt auf einer Zeitleiste (grau = nichts, grün = gemeldet, rot = Fehler). Scheitert ein Beobachter mehrfach (z. B. weil die Website sich geändert hat), repariert der Agent ihn mit einem eigenen Lauf, wieder budgetiert.

## Filter & Triage (dreistufig)

1. **Stufe 1, deterministisch:** Regeln ohne LLM (Absender-Filter, JSONPath auf Webhook-Payload, Zustandsvergleiche, Skript-Rückgabewert). Kostet nichts und filtert schnell.
2. **Stufe 2, Triage:** Das Schnellmodell bekommt Event + kompakten Kontext und antwortet strukturiert mit `{relevant: bool, dringlichkeit: 0-3, zusammenfassung, vorgeschlagene_aktion}`. Kostet sehr wenig.
3. **Stufe 3, Agent:** Nur relevante Events wecken den Hauptagenten. Er arbeitet als normaler Lauf (sichtbar in „Aktivität“).

Jeder Trigger hat eine Einstellung, ab welcher Stufe er startet. Ein expliziter Zeitplan („Morgenbriefing um 7“) geht direkt zu Stufe 3.

## Die Agenda: Proaktivität aus dem Agenten heraus

Der Agent führt eine **Agenda**, also eine Liste offener Schleifen, die er selbst pflegt:

- **Versprechen:** „Ich melde mich Freitag, ob das Paket da ist.“ → wird zu Trigger + Agenda-Eintrag
- **Warten auf:** „Warte auf Antwort von Frau Kaya“ → wird mit E-Mail-Trigger verknüpft
- **Nachfassen:** „Nutzer wollte sich bis Mittwoch entscheiden“
- **Wiederkehrend:** „Wöchentlicher Rückblick“

Der Herzschlag prüft im Kern genau diese Agenda gegen die aktuelle Situation. Die Agenda ist in der GUI sichtbar („Was der Agent im Kopf hat“) und kann vom Nutzer bearbeitet werden. Das schafft Vertrauen: Proaktivität ist nachvollziehbar, nicht magisch.

> **Regel:** Wenn der Agent im Chat etwas Zukünftiges zusagt, *muss* daraus ein Agenda-Eintrag mit Trigger werden. Leere Versprechen sind ein Eval-Fehler.

## Zustellung: wie laut?

| Stufe | Wo | Wann |
|-------|-----|------|
| **0 · still** | nur Journal | Routine, nichts Neues |
| **1 · Feed** | Karte im Feed/„Heute“-Ansicht, Badge | Informativ, nicht eilig |
| **2 · Push** | Push-Benachrichtigung (App/Telegram) | Relevant, eher zeitnah |
| **3 · Unterbrechen** | Push mit Ton, ggf. kritischer Hinweis, durchbricht Ruhezeit | Sicherheitsrelevant (Wasseralarm, verdächtiger Login) |

Steuerung durch den Nutzer:

- **Proaktivitäts-Regler** in den Einstellungen: *Zurückhaltend · Ausgewogen · Engagiert*. Er steuert Herzschlag-Frequenz, Triage-Schwellen und Standard-Zustellstufen.
- **Ruhezeiten** und **Fokus-Modi** (optional mit iOS/Android-Fokus synchronisiert)
- **Feedback an jeder Karte:** 👍 „mehr davon“ / 👎 „sowas nicht melden“. Das wird zur Präferenz und lernt die Triage nach.
- **Bündelung:** Mehrere Stufe-1-Ereignisse werden zu einem Digest zusammengefasst („3 Dinge seit heute Morgen“).

## Budget

Proaktivität kostet Tokens. Deshalb:

- **Tagesbudget** (in € oder Tokens) für proaktive Läufe, getrennt vom Budget für Nutzeranfragen
- **Pro-Trigger-Limits** (max. Weckungen pro Tag)
- **Anzeige** in der Automationen-Ansicht: Kosten pro Trigger der letzten 30 Tage
- Bei Erreichen: Herabstufung (nur noch Stufe 1/2), Hinweis an den Nutzer, nie stilles Weiterlaufen ohne Limit

## Beispiele

**Morgenbriefing.** Zeitplan 7:00 → Agent lädt Kalender, Wetter, Pendelstrecke, offene Aufgaben, Agenda → **eine** Feed-Karte „Dein Tag“ + Push (Stufe 2) mit Kurzfassung. Das Wesen „wacht auf“.

**Waschmaschine.** HA-Event „Leistung < 5 W für 3 min“ (Stufe 1 in HA oder JarvOS) → direkt Push „Wäsche ist fertig 🧺“ (Stufe 2, *ohne* LLM, als Vorlage). Ist um 22 Uhr noch niemand an der Maschine gewesen, legt die Agenda einen Nachfass-Eintrag an.

**Rechnung per Mail.** E-Mail-Trigger (Betreff enthält „Rechnung“) → Triage: relevant → Agent lädt PDF, legt es in `~/Dokumente/Rechnungen/2026/`, erstellt Aufgabe „Bezahlen bis …“ → Feed-Karte mit Knopf „Als bezahlt markieren“.
