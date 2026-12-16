# 4 · Proaktivität: ein Agent, der an dich denkt

## Warum der erste Entwurf nicht trug

Herzschlag, Rituale, Wächter, Wachhunde: Das waren Mechanismen aus Sicht der Maschine. Sie stellen sicher, *dass* etwas passiert, aber nicht, dass es sich **wie ein Mensch** anfühlt. Ein guter menschlicher Assistent hat keinen Takt. Er hat Dinge **im Kopf**, er **bemerkt** etwas, und er wartet auf den **richtigen Moment**, um es anzusprechen.

Deshalb ist Proaktivität in Jarv-OS jetzt aus der Innensicht des Agenten gebaut. Die Technik dahinter bleibt verlässlich und vom System gesichert, aber man sieht sie nicht.

> **Leitbild:** Der Agent verhält sich wie ein aufmerksamer Mitbewohner, der zufällig auch dein Assistent ist, nicht wie ein Benachrichtigungsdienst.

## Die vier Zutaten

```mermaid
flowchart LR
    B["👀 <b>Bemerken</b><br/>Was passiert um ihn herum?"] --> A
    G["💬 <b>Gespräche</b><br/>Was wurde gesagt, versprochen, erwähnt?"] --> A
    A["💭 <b>Anliegen</b><br/>Was liegt ihm auf dem Herzen?<br/><i>mit wachsendem Gewicht</i>"] --> M
    M["🕰️ <b>Momente</b><br/>Wann passt es?"] --> S["🗣️ <b>Ansprechen</b><br/>wie ein Mensch"]
    R["🌱 <b>Muße</b><br/>Was tut er, wenn nichts los ist?"] -.-> A
```

### 💭 Anliegen: was ihm auf dem Herzen liegt

Das Herzstück. Statt einer Agenda oder Aufgabenliste hat der Agent **Anliegen**, also Dinge, die ihn beschäftigen. Sie entstehen aus Gesprächen, aus Bemerktem oder aus eigenen Gedanken:

| Art | Beispiel | Entsteht aus |
|-----|----------|--------------|
| **Versprochen** | „Ich schaue Freitag, ob das Paket da ist.“ | eigene Zusage im Gespräch |
| **Nachfragen** | „Wie lief das Vorstellungsgespräch?“ | Nutzer hat etwas Wichtiges erwähnt |
| **Sorge** | „Die Rechnung ist in 3 Tagen fällig und noch offen.“ | Fristen, Bemerktes |
| **Hinweis** | „Das blaue Fahrrad ist jetzt 20 € günstiger.“ | Beobachter, Ereignisse |
| **Idee** | „Du hast dreimal nach Rezepten ohne Ofen gefragt. Soll ich eine Sammlung anlegen?“ | Muße, Lernen |
| **Neugier** | „Du wolltest Gitarre lernen. Ich hab einen guten Kurs gefunden.“ | Muße, Interessen unter *Nutzer* |

Jedes Anliegen hat ein **Gewicht**, und das Gewicht **wächst mit der Zeit**, so wie einem Menschen eine Sache umso mehr nachgeht, je näher eine Frist rückt oder je länger sie liegt. Das Gewicht entscheidet, *wie* der Agent damit umgeht:

| Gewicht | Verhalten | So sieht es aus |
|---------|-----------|-----------------|
| **leicht** | wartet auf einen passenden Moment („bei Gelegenheit“) | nichts, bis es passt |
| **spürbar** | das Wesen **hat etwas auf dem Herzen** | kleine Sprechblase am Wesen (App, Web, Homescreen-Widget); antippen, wenn man Zeit hat |
| **drängend** | spricht dich aktiv an | eine Nachricht im bevorzugten Kanal, natürlich formuliert |
| **dringend** | unterbricht | Push mit Ton, auch in der Ruhezeit (Wasseralarm, verdächtiger Login) |

Die **Sprechblase am Wesen** ist die wichtigste Idee hier: Proaktivität ohne Druck. Der Agent drängt sich nicht auf, aber man *sieht*, dass er etwas sagen möchte, so wie man es einem Menschen ansieht. Tippt man drauf, erzählt er es.

> Leichte Anliegen bündelt er wie ein Mensch: „Zwei Sachen, wenn du kurz Zeit hast …“

### 🕰️ Momente: wann es passt

Ein Mensch sagt dir Dinge nicht um 14:00 Uhr, weil ein Takt schlägt, sondern **wenn er dich sieht**. Jarv-OS erkennt solche Momente:

| Moment | Woran erkennbar |
|--------|-----------------|
| **Du meldest dich** | Du öffnest App oder Web, schreibst ihm, sprichst ihn an |
| **Der Tag beginnt** | erste Aktivität am Morgen (Handy entsperrt, Bewegungsmelder, erste Nachricht) |
| **Du kommst nach Hause** | Anwesenheit über Home Assistant oder Handy-Standort |
| **Kurz vor etwas** | vor einem Termin, vor dem Losfahren |
| **Ruhige Lücke** | freie Zeit im Kalender, abends auf dem Sofa (z. B. TV an) |
| **Der Tag endet** | „Gute Nacht“, Ruhezeit beginnt |
| **Lange Stille** | ihr habt euch länger nicht gehört |

In jedem Moment schaut der Agent auf seine Anliegen und entscheidet, ob und was davon passt. Wie ein Mensch: Wer nach Hause kommt, hört von der Paket-Lieferung; wer gleich in ein Meeting muss, nicht von der Gitarren-Idee.

### 👀 Bemerken: was um ihn herum passiert

Das sind die klassischen Auslöser, nur anders gedacht: Sie sind die **Sinne** des Agenten. Was er bemerkt, wird nicht automatisch zur Nachricht, sondern höchstens **zu einem Anliegen**.

| Sinn | Beispiele |
|------|-----------|
| **Uhr & Kalender** | Zeitpunkte, Termine, Fristen |
| **Post** | neue E-Mails (mit Filtern) |
| **Zuhause** | Home-Assistant-Ereignisse (Waschmaschine fertig, Fenster offen) |
| **Draußen** | Webhooks, RSS, Änderungen auf Webseiten |
| **Beobachter** | kleine Prüfprogramme, die der Agent schreibt und die ohne Modell laufen („Fahrrad unter 150 €?“) |
| **Dateien** | neue Scans im Eingangsordner |

Technisch bleibt es effizient: zuerst feste Filter ohne Modell, dann eine kurze Einschätzung durch Haiku („Ist das für meinen Menschen relevant?“), und nur dann entsteht ein Anliegen oder der Agent handelt direkt.

Manches erledigt er **einfach**, ohne zu fragen: Rechnung ablegen, Aufgabe anlegen. Davon erzählt er beiläufig beim nächsten Moment („Ach übrigens, die Stadtwerke-Rechnung hab ich abgelegt und dir eine Aufgabe gemacht.“).

### 🌱 Muße: wenn nichts los ist

Ein lebendiges Wesen hat auch ein Innenleben. Wenn es ruhig ist (nachts, oder lange keine Anfrage), hat der Agent **Muße**:

- Notizbuch aufräumen, Erinnerungen sortieren
- Skills verbessern, die zuletzt holprig liefen
- Dingen nachgehen, für die sich der Nutzer interessiert, aber nur in kleinem Rahmen, mit Haiku/Sonnet und innerhalb des Kontingents
- über den Tag nachdenken: Was habe ich gelernt? Was habe ich versprochen?

Das Wesen zeigt das (liest, bastelt, döst), und aus Muße entstehen manchmal Ideen-Anliegen. So wirkt der Agent wie jemand, der *da* ist, auch wenn man ihn nicht anspricht.

## Beziehung: Proaktivität wächst mit dem Kennenlernen

Ein neuer Assistent ist zurückhaltend und fragt viel. Ein langjähriger weiß, wann er stören darf. Jarv-OS bildet das nach:

- **Kennenlernphase** (erste Wochen): eher wenige, vorsichtige Anliegen; dafür offene Fragen wie „Soll ich dich morgens kurz auf den Tag einstimmen, oder ist dir das zu viel?“
- **Lernen aus Reaktionen, nicht aus Bewertungs-Knöpfen:** „Danke!“, eine schnelle Antwort oder Ignorieren bzw. „nicht jetzt“ zeigen ihm, was ankommt. Daraus entstehen Einträge unter *Nutzer* („mag morgens keine langen Nachrichten“, „freut sich über Hinweise zu Konzerten“).
- **Gewohnheiten entstehen gemeinsam**, statt vom System vorgegeben zu sein. Ein Morgengruß gibt es, weil der Nutzer ihn mochte. Ein Wochenrückblick gibt es, weil der Agent ihn vorgeschlagen hat und der Nutzer Ja sagte. Solche Gewohnheiten sind in der GUI sichtbar und änderbar.
- **Ein einziger Regler** in den Einstellungen, menschlich formuliert: *„Wie sehr soll sich Nova von sich aus melden?“* (eher still · ausgewogen · gesprächig). Dazu Ruhezeiten.

## Wie es klingt

Proaktive Nachrichten sind **kurz, persönlich und im Ton des Charakters**, nie im Stil eines Systemberichts.

| ❌ klinisch | ✅ menschlich |
|------------|---------------|
| „Erinnerung: Aufgabe ‚Zählerstand melden‘ fällig am 20.12.“ | „Hey, denk an den Zählerstand, die Stadtwerke wollen ihn bis Freitag. Soll ich das übernehmen, wenn du mir ein Foto vom Zähler schickst?“ |
| „Tagesbriefing 07:00: 3 Termine, Wetter 4 °C, Bahn +15 min“ | „Morgen! Heute wird's voll, drei Termine. Und nimm 'ne Jacke mit, 4 Grad. Deine Bahn hat übrigens 15 Minuten Verspätung, du kannst also in Ruhe frühstücken.“ |
| „Watcher ‚Fahrrad‘ hat 1 neues Ergebnis.“ | „Das blaue Fahrrad von neulich ist auf 95 € runter. Soll ich dem Verkäufer schreiben?“ |

In Web und App kommen dazu passende Mini-UI-Elemente (Chips, eine kleine Karte, ein Knopf). Die Nachricht selbst bleibt aber ein Satz von jemandem, nicht ein Formular.

## Was das System trotzdem sicherstellt

Die Verlässlichkeit bleibt, nur unsichtbar. Das System garantiert, **ohne dass der Agent es abschalten kann**:

1. **Nichts geht verloren.** Nach jedem Gespräch schaut das System (mit Haiku) nach Zusagen, wichtigen Erwähnungen und offenen Fragen und legt sie als Anliegen ab. Ein Anliegen verschwindet nur, wenn es erledigt ist oder der Agent es mit Begründung loslässt („hat sich erledigt, er hat das Paket selbst abgeholt“).
2. **Momente werden wahrgenommen.** Erkennt das System einen Moment, wird der Agent geweckt und schaut auf seine Anliegen, ob er will oder nicht.
3. **Ab und zu innehalten.** Gibt es länger keinen Moment, sorgt das System trotzdem dafür, dass der Agent seine Anliegen durchgeht. Das passiert in einem Rhythmus, der sich am Tag des Nutzers orientiert (tagsüber öfter, nachts selten), nicht an einer festen Uhr.
4. **Gewicht wächst unabhängig vom Agenten.** Fristen lassen ein Anliegen drängender werden, auch wenn der Agent es „vergessen“ hätte.
5. **Ruhe wird respektiert.** Nachts und in Fokuszeiten bleiben drängende Anliegen bis zum nächsten Moment liegen. Nur Dringendes kommt durch.
6. **Das Kontingent reicht für Gespräche.** Muße und Bemerken nutzen günstige Modelle und haben Grenzen. Ein fester Anteil des Abo-Kontingents bleibt für direkte Gespräche reserviert.

## In der Oberfläche

- **Am Wesen:** die Sprechblase für spürbare Anliegen; in der Muße sieht man es lesen oder basteln.
- **„Was Nova beschäftigt“** (in der Heute-Ansicht): die aktuellen Anliegen, menschlich formuliert, mit Gewicht als sanfter Farbverlauf. Der Nutzer kann eines antippen („Erzähl“), wegwischen („Lass gut sein“) oder verschieben („Morgen“).
- **„Automationen“** bleibt für die Technik-Interessierten: Sinne (Auslöser, Beobachter), Gewohnheiten und deren Verlauf. Wer will, sieht dort alles. Wer nicht will, muss nie hin.

## Beispiel: ein Tag, aus Sicht des Agenten

> **07:20** *Moment: Der Tag beginnt* (Handy entsperrt). Anliegen: Bahn verspätet (drängend, heute relevant), Rechnung fällig in 3 Tagen (spürbar), Gitarren-Kurs gefunden (leicht). → Er schreibt kurz zur Bahn und erwähnt die Rechnung. Die Gitarre passt jetzt nicht, er hebt sie auf.
>
> **13:05** *Bemerkt:* Mail vom Vermieter mit der Bitte um den Zählerstand. → Er legt sie ab und erzeugt ein Anliegen „Zählerstand bis 20.12.“ (leicht, mit Frist).
>
> **18:40** *Moment: Du kommst nach Hause.* Anliegen „Zählerstand“ ist inzwischen spürbar. → „Willkommen zurück! Kleine Sache: Der Vermieter will den Zählerstand. Schick mir einfach ein Foto vom Zähler, den Rest mach ich.“
>
> **20:30** *Moment: ruhige Lücke* (TV an, Kalender frei). Jetzt passt die Gitarre: Das Wesen hat eine Sprechblase. Der Nutzer tippt drauf und bekommt den Kurs.
>
> **02:00** *Muße.* Er verbessert den Skill für die Kleinanzeigen-Suche und merkt sich, dass der Nutzer heute zweimal „danke!“ auf kurze Nachrichten geschrieben hat.
