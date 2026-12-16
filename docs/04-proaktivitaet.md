# 4 · Proaktivität

## Grundidee

Proaktivität in Jarv-OS ist **sachlich und nachvollziehbar**. Es gibt keine simulierten Gefühle und keinen künstlichen Takt. Sie entsteht aus vier Bausteinen:

```mermaid
flowchart LR
    L["📡 <b>Lage</b><br/>Was ist gerade beim Nutzer los?<br/><i>aus Signalen</i>"]
    A["⚡ <b>Auslöser</b><br/>Zeit · Ereignisse · Beobachter · Lagewechsel"]
    V["📌 <b>Vormerkungen</b><br/>Dinge für später, an Bedingungen geknüpft"]
    Z["📬 <b>Zustellung</b><br/>Wann, wo und wie laut?"]
    A --> AG[Agent]
    V --> AG
    L --> AG
    AG --> Z
    L --> Z
```

- **Auslöser** wecken den Agenten.
- **Vormerkungen** sind Dinge, die er für später festhält.
- Die **Lage** sagt ihm und dem System, was beim Nutzer gerade los ist.
- Die **Zustellung** entscheidet anhand der Lage, ob, wann, wo und wie laut eine Nachricht ankommt.

Die Lage ist der Schlüssel. Ohne sie kann ein Agent nur nach der Uhr handeln. Mit ihr kann er sich nach dem Nutzer richten.

## 📡 Die Lage: Signale statt Takt

Jarv-OS führt ein Objekt **`lage`**, das laufend aus Signalen berechnet wird:

```ts
type Lage = {
  ort: "zuhause" | "arbeit" | "unterwegs" | "unbekannt";
  raum?: string;                       // aus Home Assistant, falls freigegeben
  aktivitaet: "aktiv_am_handy" | "aktiv_am_rechner" | "faehrt" | "im_termin" | "schlaeft" | "unbekannt";
  verfuegbarkeit: "frei" | "beschaeftigt" | "nicht_stoeren";
  zuletzt_aktiv: { kanal: "app" | "web" | "telegram" | …; zeit: string };
  naechster_termin?: { titel: string; beginn: string };
  quellen: string[];                   // welche Signale gerade beitragen
};
```

### Signalquellen

Jede Quelle ist **einzeln freizugeben**, wird **lokal** ausgewertet und nur kurz gespeichert (aktueller Zustand + wenige Tage Verlauf, abschaltbar).

| Quelle | Signale | Daraus z. B. |
|--------|---------|-------------|
| **Jarv-OS-App** | Geofence Zuhause/Arbeit, Fokus-Modus, Bewegung (gehen/fahren), Bildschirm an, Ladekabel nachts | „unterwegs“, „fährt“, „schläft“, „nicht stören“ |
| **Kalender** | aktueller und nächster Termin | „im Termin“, „in 20 min beschäftigt“ |
| **Home Assistant** | Anwesenheit, Raum, Bewegungsmelder, TV/Medien, Schlafmodus | „zuhause, Wohnzimmer“, „schläft“ |
| **Web-GUI** | Tab aktiv, Eingaben | „aktiv am Rechner“ |
| **Kanäle** | letzte Nachricht in Telegram usw. | „zuletzt aktiv in Telegram“ |
| **Uhrzeit & Ruhezeiten** | Einstellungen | Grundgerüst, wenn sonst nichts bekannt ist |

Ohne Freigaben funktioniert alles trotzdem, nur gröber (Tageszeit, Ruhezeiten, letzte Aktivität).

### In der GUI

Eine kleine **Lage-Anzeige** (z. B. in „Heute“ und in den Einstellungen) zeigt, was Jarv-OS gerade annimmt, und woher:

```
📍 Zuhause · 🛋️ Wohnzimmer · ✅ frei · zuletzt aktiv: App (vor 3 min)
   Quellen: App-Standort, Home Assistant, Kalender        [Quellen verwalten]
```

Stimmt etwas nicht, kann der Nutzer es mit einem Tipp korrigieren („Ich bin nicht zuhause“, „Bitte nicht stören bis 15 Uhr“). Diese Transparenz ist wichtig: Signale fühlen sich nur dann nicht nach Überwachung an, wenn man jederzeit sieht und steuert, was das System weiß.

## ⚡ Auslöser

Alle Auslöser sind **Objekte** mit eigener Karte in **„Automationen“**: anlegen per GUI oder Chat, pausieren, testen, Läufe ansehen.

| Art | Beispiele |
|-----|-----------|
| **Zeit** | „Werktags 7:00“, „Am 20.12. um 9:00“, „In 2 Stunden“ |
| **Lagewechsel** | „Wenn ich nach Hause komme“, „Wenn mein Termin endet“, „Wenn ich morgens aufstehe“ (Handy vom Ladekabel / Schlafmodus aus) |
| **Ereignis** | E-Mail mit Filter, Home-Assistant-Ereignis, Webhook, neue Datei, RSS |
| **Beobachter** | kleines Prüfprogramm des Agenten, läuft ohne Modell, meldet nur bei Treffer („Fahrrad unter 150 €?“) |

**Lagewechsel** sind der neue, wichtigste Auslösertyp. Sie ersetzen den festen Herzschlag: Statt alle 30 Minuten „Gibt es etwas zu tun?“ zu fragen, schaut der Agent dann nach, wenn sich beim Nutzer etwas ändert. Das ist relevanter und spart Kontingent.

**Verarbeitung**, damit es günstig bleibt:

1. **Filter ohne Modell:** Absender-Regeln, Payload-Bedingungen, Skript-Ergebnisse
2. **Kurze Einschätzung mit Haiku 5.5:** relevant? wie wichtig? `{relevant, wichtigkeit: 0–3, zusammenfassung}`
3. **Agent (Opus 5.5)** nur bei Relevanz, als normaler, in „Aktivität“ sichtbarer Lauf

Beobachter-Beispiel:

```yaml
kind: watcher
name: Kinderfahrrad unter 150 €
schedule: "0 * * * *"
check: { runtime: python, script: watchers/fahrrad.py, emits_when: "len(result.new_items) > 0" }
on_emit: { wake: triage }
limits: { max_wakes_per_day: 3 }
```

## 📌 Vormerkungen

Vormerkungen sind **Dinge für später, an eine Bedingung geknüpft**:

| Bedingung | Beispiel |
|-----------|----------|
| Zeitpunkt | „Freitag: nachsehen, ob das Paket da ist“ |
| Lage | „Wenn er nach Hause kommt: Paket ist beim Nachbarn“ |
| Ereignis | „Wenn Frau Kaya antwortet: Termin vorschlagen“ |
| Nächste Gelegenheit | „Bei nächster freier Minute: Kursempfehlung Gitarre“ |

**Wer legt sie an?**

- **Der Agent**, wann immer er etwas für später festhalten will (Werkzeug `vormerken`)
- **Der Nutzer**, per Chat oder GUI („Erinner mich, wenn ich zuhause bin, an …“)
- **Das System**, automatisch: Nach jedem Gespräch prüft Haiku, ob darin eine **Zusage** steckt („Ich schau Freitag nach“) oder etwas, das der Nutzer für später erwähnt hat. Daraus wird eine Vormerkung, sichtbar mit Herkunft „aus Gespräch vom …“. So hängt es nicht allein am Agenten, ob ein Versprechen gehalten wird.

Vormerkungen sind eine schlichte, bearbeitbare Liste (in „Heute“ und „Automationen“). Erledigte verschwinden, veraltete laufen ab. Der Nutzer kann jede löschen oder ändern. Es gibt keinen Zwang, sie formal „abzuschließen“.

## 📬 Zustellung: die Lage entscheidet

Hat der Agent etwas mitzuteilen, entscheidet **nicht er allein**, sondern eine vom System verwaltete Regel aus **Wichtigkeit × Lage**:

| Lage | Wichtigkeit 0–1 (Info) | 2 (relevant) | 3 (dringend) |
|------|------------------------|--------------|--------------|
| **frei, aktiv am Handy** | sammeln | sofort, App-Push | sofort, Push mit Ton |
| **aktiv am Rechner** | sammeln | sofort, Web-Benachrichtigung | sofort, Web + Push |
| **im Termin** | sammeln | nach dem Termin | sofort, Push mit Ton |
| **fährt** | sammeln | nach der Fahrt | Push mit Ton (bzw. Vorlesen, wenn verbunden) |
| **schläft / nicht stören** | sammeln | beim Aufwachen | Push mit Ton |
| **unbekannt** | sammeln | im bevorzugten Kanal | Push mit Ton |

- **Wohin?** In den Kanal, in dem der Nutzer gerade aktiv ist. Ist er am Rechner, kommt die Nachricht im Web an, sitzt er in Telegram, dort.
- **Gesammelt** heißt: Es landet in „Heute“ unter **„Gesammelt“** (mit Zahl am App-Symbol) und wird beim nächsten passenden Lagewechsel (z. B. „frei“ nach einem Termin) zusammengefasst angeboten, als *eine* Nachricht statt fünf.
- **Die Regeln sind sichtbar und änderbar** in den Einstellungen. Der Agent kann sie nicht umgehen. Das ist der Teil der Proaktivität, den das System verbindlich vorgibt: Der Agent entscheidet, *was* wichtig ist, aber nicht, *wann* er den Nutzer stört.
- **Ein Regler** in den Einstellungen verschiebt die Grenzen: *eher still · ausgewogen · eher gesprächig*.

Proaktive Nachrichten sind **kurz und im Stil des Charakters**, nicht im Stil eines Systemberichts. Sie geben aber nichts vor, was nicht stimmt (keine „Ich hab an dich gedacht“-Floskeln). In Web und App kommen passende Mini-UI-Elemente dazu.

## Wer macht was?

| | System (verbindlich) | Agent (eigenständig) |
|---|---|---|
| Lage aus Signalen berechnen | ✅ | |
| Agent bei Zeit, Ereignis, Lagewechsel wecken | ✅ | |
| Zusagen aus Gesprächen als Vormerkungen festhalten | ✅ | |
| Zustellregeln (wann, wo, wie laut) durchsetzen | ✅ | |
| Kontingent-Grenzen für Proaktives | ✅ | |
| Auslöser, Beobachter und Vormerkungen anlegen | | ✅ |
| Einschätzen, was wichtig ist und was er tut | | ✅ |
| Formulierung und Inhalt | | ✅ |

## Kontingent

Proaktivität läuft über das Claude-Abo und darf Gespräche nicht ausbremsen:

- Ein fester Anteil des Kontingents (z. B. 70 %) bleibt für direkte Anfragen reserviert.
- Einschätzungen laufen mit Haiku, Beobachter ganz ohne Modell; Opus nur bei Relevanz.
- Lagewechsel statt Herzschlag bedeutet von sich aus weniger Aufrufe.
- Wird es knapp: weniger Weckungen, mehr Sammeln, ein Hinweis in den Einstellungen.

## Beispiele

**Morgens.** Lagewechsel „aufgestanden“ (Handy vom Ladekabel, Schlafmodus in HA aus). Der Agent schaut auf Kalender, Wetter, Bahn und Gesammeltes und schickt eine kurze Nachricht in die App: drei Termine, Bahn 15 min später, Rechnung fällig Freitag.

**Paket.** Mittags meldet Home Assistant die Türklingel und die Kamera erkennt einen Paketboten, aber der Nutzer ist nicht zuhause. Der Agent legt eine Vormerkung „Wenn zuhause: Paket liegt vermutlich beim Nachbarn“ an. Lagewechsel „zuhause“ um 18:40 → Nachricht kommt genau dann.

**Im Termin.** Eine Mail vom Vermieter (Wichtigkeit 2) kommt während eines Termins. Zustellregel: nach dem Termin. Der Agent legt schon mal eine Aufgabe „Zählerstand bis 20.12.“ an; die Nachricht kommt, sobald der Termin endet.

**Zusage.** In Telegram schreibt der Agent: „Ich schau Freitag nach, ob die Lieferung bestätigt ist.“ Das System hält das als Vormerkung fest (Herkunft: Telegram-Gespräch). Freitag weckt es den Agenten mit genau diesem Punkt.
