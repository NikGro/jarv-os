# 1 · Vision & Prinzipien

## Das Problem

Open-Source-Agenten wie OpenClaw oder Hermes sind sehr fähig, aber:

- **Sie verlangen Bastelei.** Node- oder Python-Setup, YAML- und JSON-Konfiguration, API-Keys in `.env`-Dateien, Docker-Kenntnisse, Reverse-Proxy für den Fernzugriff.
- **Sie sind chat-only.** Was der Agent weiß, plant, gelernt hat oder gerade tut, steckt in Dateien und Logs. Man muss *fragen*, um es zu sehen.
- **Sie laufen „irgendwo“.** Entweder direkt auf dem eigenen Rechner (riskant) oder in einer extra Sandbox-VM, die man selbst bauen und pflegen muss.
- **Ihr Wissen verwildert.** Persönlichkeit, Nutzerpräferenzen, Fakten und Prozeduren landen oft im selben Memory-Topf.

Home Assistant hat für die Hausautomatisierung gezeigt, wie die Lösung aussieht: ein **Appliance-OS** mit Supervisor, Add-ons, Auto-Discovery, Backups, einer Companion-App und einer Oberfläche, in der man fast alles grafisch erledigt.

## Die Vision

> **Jarv-OS ist das Home Assistant OS für einen persönlichen Agenten.**
> Ein Gerät, ein Agent, eine Identität. Er hat einen eigenen Arbeitsplatz, ist von überall erreichbar, ist proaktiv, lernt dazu und ist dabei vollständig durchschaubar.

### Wie es sich anfühlen soll

- **Wie ChatGPT/Gemini:** Antworten mit Karten, Listen, Kacheln, Diagrammen, Formularen und Bestätigungsknöpfen statt nur Markdown.
- **Wie ein Mitbewohner, nicht wie ein Terminal:** Ein kleines Wesen (Avatar) zeigt, ob der Agent schläft, nachdenkt, arbeitet, auf mich wartet oder sich freut.
- **Wie Home Assistant:** Alles hat eine Seite. Trigger sieht man als Karten, Skills als Bibliothek, Subagenten als Live-Baum, Verbindungen als Integrationsliste.
- **Wie ein Gerät, nicht wie ein Projekt:** Updates per Klick, Backup per Klick, keine Shell nötig.

## Zielgruppe

1. **Primär: der „Home-Assistant-Mensch“.** Technikaffin, will Kontrolle und Self-Hosting, aber keine Wochenenden mit Konfiguration verbringen.
2. **Sekundär: Power-User und Entwickler.** Sie wollen erweitern (Skills, MCP-Server, Widgets) und bekommen dafür saubere Schnittstellen, ohne das System aufbrechen zu müssen.
3. **Später: Haushalte.** Mehrere Menschen, ein Agent (siehe [offene Fragen](08-offene-fragen.md)).

## Leitprinzipien

Diese Prinzipien sind Entscheidungsregeln. Wenn zwei Lösungen konkurrieren, gewinnt die, die besser zu ihnen passt.

### P1 · Grafik zuerst, Chat gleichberechtigt
Jedes Konzept (Aufgabe, Liste, Trigger, Skill, Subagent, Erinnerung, Verbindung) ist ein **Objekt mit eigener Oberfläche**. Der Chat ist *ein* Weg, diese Objekte zu erzeugen und zu verändern, aber nicht der einzige. Was im Chat entsteht, ist sofort auch in der GUI sichtbar, und umgekehrt.

### P2 · Eine Wahrheit, viele Ansichten
Es gibt genau einen Zustand im Backend. Web-GUI, Apps und der Agent selbst sind nur **Projektionen** darauf. Frontend und Backend können nicht auseinanderlaufen, weil das Frontend keinen eigenen Zustand besitzt, sondern nur abonniert. **Gespräche** dagegen gehören dem Kanal: Der Agent antwortet dort, wo er gefragt wird, mit demselben Gedächtnis und Stand der Dinge, wie ein echter Assistent (Details in [Kapitel 5](05-oberflaeche-und-sync.md)).

### P2b · Üppig, wo es geht; passend, wo nicht
In Web-GUI und Apps sind Antworten **reich an kleinen UI-Elementen**: Chips, Karten, Listen, Knöpfe. In Telegram & Co. schreibt der Agent so, wie man dort eben schreibt. Sprache ist überall ein vollwertiger Weg hinein und hinaus.

### P3 · Frei im Zuhause, geschützt im Kern
Der Agent nutzt **von sich aus immer** die Jarv-OS-Wege (Automationen, Browser, Tresor, Listen …). Nennt der Nutzer einen anderen Weg, wird genau der genommen, ohne Kommentar und ohne Umdeuten. Damit dabei nichts versehentlich kaputtgeht, liegen die Jarv-OS-Teile in einer **geschützten Basis**, und die GUI **bildet ab, was wirklich existiert**, auch Selbstgebautes wie Cronjobs (siehe [Kapitel 2](02-architektur.md#freiheit-im-zuhause-ohne-dass-etwas-kaputtgeht)).

### P3b · Den Nutzer nicht zu seinem Glück zwingen
Keine Sperren, keine Belehrungen, kein Nudging. Gute Wege werden so bequem gemacht, dass man sie gern nimmt, etwa ein Passwort-Feld direkt im Chat.

### P4 · Ein Agent, eine Identität
Es gibt genau einen Hauptagenten mit Namen (vom Nutzer vergeben), Charakter und Gedächtnis. Subagenten sind seine **Hände**, keine eigenen Persönlichkeiten. Wechselt der Agent den Arbeitsplatz, bleibt er derselbe.

### P5 · Zero-Tinkering ist ein Feature
Jede Einstellung, die ein Nutzer anfassen *muss*, gilt als Bug. Sinnvolle Defaults, Auto-Discovery und geführte Assistenten ersetzen Konfigurationsdateien. Wer will, findet trotzdem den Expertenmodus.

### P6 · Kuratiert statt beliebig
Zum Start gibt es nur **Claude** (über das Abo des Nutzers), und Jarv-OS wählt je nach Aufgabe zwischen **Opus 5.5, Sonnet 5.5 und Haiku 5.5**. Eine Modellwahl für Nutzer gibt es nicht. Prompts, Tool-Beschreibungen, Widgets und Evals werden auf genau diese Modelle abgestimmt. Lieber eine exzellente Erfahrung als hundert mittelmäßige Kombinationen.

### P7 · Proaktiv nach Lage, nicht nach Uhr
Der Agent meldet sich, wenn es **zur Lage des Nutzers passt**: Jarv-OS weiß aus freigegebenen Signalen (Handy, Kalender, Home Assistant), ob er zuhause ist, im Termin, unterwegs oder schläft. Der Agent entscheidet, *was* wichtig ist. Das System entscheidet verbindlich, *wann und wo* es ankommt. Sachlich, ohne gespielte Gefühle (siehe [Kapitel 4](04-proaktivitaet.md)).

### P8 · Durchschaubar und umkehrbar
Alles, was der Agent tut, steht im Journal. Riskante Aktionen brauchen Zustimmung. Arbeitsplätze haben Snapshots. Gelerntes kann man ansehen, bearbeiten und verwerfen.

### P9 · Abgeschottet, aber zuhause
Der Agent lebt auf demselben Gerät, aber in eigenen System-Containern. Der Kern (Supervisor, Claude-Zugang, Updates) ist für ihn unerreichbar. Er bekommt keine Root-Rechte auf dem Host.

## Abgrenzung: was Jarv-OS (vorerst) nicht ist

- **Kein Multi-Agent-Framework.** Keine Agenten-Teams mit eigenen Persönlichkeiten, die miteinander chatten.
- **Kein Desktop-OS.** Man sitzt nicht vor Jarv-OS wie vor Ubuntu. Es ist ein Server/Appliance. Der Agent hat einen Desktop, der Nutzer schaut darauf.
- **Kein Modell-Spielplatz.** Nur Claude, keine Modellauswahl, kein Prompt-Tuning durch Nutzer. Lokal laufen nur Hilfsmodelle für Sprache (Spracherkennung, Sprachausgabe) und Suche (Embeddings).
- **Kein Ersatz für Home Assistant.** Jarv-OS *nutzt* Home Assistant (und andere Systeme) über Integrationen, statt es nachzubauen. Das ist Prinzip P3 im Großen.

## Ein Tag mit Jarv-OS (Szenario)

> **07:12** Das Handy kommt vom Ladekabel, das Wesen auf dem Widget streckt sich. Eine Nachricht kommt: *„Morgen! Dein 9-Uhr-Termin ist übrigens auf Teams umgezogen, und deine Bahn hat 15 Minuten Verspätung, also kein Stress beim Frühstück.“* In der App hängen ein Termin-Chip und ein Knopf „Kollegen Bescheid geben“ dran.
>
> **09:40** Per Telegram-Sprachnachricht: *„Such mir drei gebrauchte Kinderfahrräder, 20 Zoll, unter 150 €, in der Nähe.“* Der Agent startet zwei Subagenten im Browser. Wer will, sieht in der Web-GUI live zu. Die Antwort kommt **in Telegram**: drei Fotos mit Preis und Entfernung, kurz kommentiert, dazu der Knopf „Täglich weitersuchen“. Ein Tipp darauf, und ein **Beobachter** ist angelegt, der in „Automationen“ als Karte auftaucht.
>
> **12:15** Mittagspause, der Nutzer öffnet die App: *„Welches der Fahrräder war nochmal das blaue?“* Der Agent weiß Bescheid, obwohl die Frage vorhin in Telegram kam, und antwortet in der App reichhaltig: eine Kachel-Galerie, das blaue hervorgehoben, Karte mit Abholort, Chip **[💬 Verkäufer anschreiben]**.
>
> **13:05** Eine E-Mail vom Vermieter kommt rein. Der Agent legt eine Aufgabe „Zählerstand bis 20.12. melden“ an und eine Vormerkung „wenn zuhause“, denn der Zähler hängt im Keller. Als die App meldet, dass der Nutzer zuhause ist: *„Der Vermieter will den Zählerstand bis 20.12. Schick mir ein Foto vom Zähler, dann trag ich ihn ein.“*
>
> **18:30** Der Nutzer korrigiert: *„Bei Einkaufslisten bitte immer nach Supermarkt-Gang sortieren.“* Der Agent speichert das unter **Nutzer**, nicht als Skill, und zeigt es kurz als „Gelernt“-Chip an.
>
> **15:00** Der Nutzer sitzt in einem langen Meeting. Zwei unwichtige Infos des Agenten werden gesammelt statt zugestellt. Nach dem Meeting kommt eine kurze Nachricht mit beiden Punkten.
>
> **22:00** Ruhezeit. Das Wesen schläft. In der Nacht arbeitet der Agent an einer Recherche, schickt aber keine Pushs. Am nächsten Morgen liegt ein Bericht im Feed, dazu ein **Lernvorschlag**: *„Ich habe dreimal Kleinanzeigen durchsucht. Soll ich daraus einen Skill ‚Gebrauchtkauf-Recherche‘ machen?“* Ein Knopf für Ja, ein Knopf für „Zeig erst“.
