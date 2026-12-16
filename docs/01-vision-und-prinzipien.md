# 1 · Vision & Prinzipien

## Das Problem

Open-Source-Agenten wie OpenClaw oder Hermes sind sehr fähig, aber:

- **Sie verlangen Bastelei.** Node- oder Python-Setup, YAML- und JSON-Konfiguration, API-Keys in `.env`-Dateien, Docker-Kenntnisse, Reverse-Proxy für den Fernzugriff.
- **Sie sind chat-only.** Was der Agent weiß, plant, gelernt hat oder gerade tut, steckt in Dateien und Logs. Man muss *fragen*, um es zu sehen.
- **Sie laufen „irgendwo“.** Entweder direkt auf dem eigenen Rechner (riskant) oder in einer extra Sandbox-VM, die man selbst bauen und pflegen muss.
- **Ihr Wissen verwildert.** Persönlichkeit, Nutzerpräferenzen, Fakten und Prozeduren landen oft im selben Memory-Topf.

Home Assistant hat für die Hausautomatisierung gezeigt, wie die Lösung aussieht: ein **Appliance-OS** mit Supervisor, Add-ons, Auto-Discovery, Backups, einer Companion-App und einer Oberfläche, in der man fast alles grafisch erledigt.

## Die Vision

> **JarvOS ist das Home Assistant OS für einen persönlichen Agenten.**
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
Es gibt genau einen Zustand im Backend. Web, iOS, Android, Telegram und der Agent selbst sind nur **Projektionen** darauf. Frontend und Backend können nicht auseinanderlaufen, weil das Frontend keinen eigenen Zustand besitzt, sondern nur abonniert (Details in [Kapitel 5](05-oberflaeche-und-sync.md)).

### P3 · Nativ vor selbstgebaut
Wenn das OS eine Fähigkeit mitbringt (Browser, Zeitplanung, Dateien, Benachrichtigungen, Listen), **muss** der Agent sie nutzen, statt eine eigene zu basteln. Kein privater `crontab`, kein per pip installierter Headless-Browser, keine Todo-Liste in einer Markdown-Datei. Das wird technisch durchgesetzt, nicht nur im Prompt erbeten (siehe [Kapitel 2](02-architektur.md#native-first-durchsetzen)).

### P4 · Ein Agent, eine Identität
Es gibt genau einen Hauptagenten mit Namen, Persönlichkeit und Gedächtnis. Subagenten sind seine **Hände**, keine eigenen Persönlichkeiten. Wechselt der Agent den Arbeitsplatz, bleibt er derselbe.

### P5 · Zero-Tinkering ist ein Feature
Jede Einstellung, die ein Nutzer anfassen *muss*, gilt als Bug. Sinnvolle Defaults, Auto-Discovery und geführte Assistenten ersetzen Konfigurationsdateien. Wer will, findet trotzdem den Expertenmodus.

### P6 · Kuratiert statt beliebig
Die Modelle gibt JarvOS vor (nur Claude oder GPT, keine freie Modellwahl). Prompts, Tool-Beschreibungen, Widgets und Evals werden auf genau diese Modelle abgestimmt. Lieber eine exzellente Erfahrung als hundert mittelmäßige Kombinationen.

### P7 · Proaktiv, aber höflich
Der Agent darf von sich aus handeln, aber mit **Budget, Ruhezeiten und abgestuften Benachrichtigungen**. Proaktivität, die nervt, ist schlechter als keine.

### P8 · Durchschaubar und umkehrbar
Alles, was der Agent tut, steht im Journal. Riskante Aktionen brauchen Zustimmung. Arbeitsplätze haben Snapshots. Gelerntes kann man ansehen, bearbeiten und verwerfen.

### P9 · Abgeschottet, aber zuhause
Der Agent lebt auf demselben Gerät, aber in eigenen Containern. Der Kern (Supervisor, Secrets, Updates) ist für ihn unerreichbar. Er bekommt keine Root-Rechte auf dem Host.

## Abgrenzung: was JarvOS (vorerst) nicht ist

- **Kein Multi-Agent-Framework.** Keine Agenten-Teams mit eigenen Persönlichkeiten, die miteinander chatten.
- **Kein Desktop-OS.** Man sitzt nicht vor JarvOS wie vor Ubuntu. Es ist ein Server/Appliance. Der Agent hat einen Desktop, der Nutzer schaut darauf.
- **Kein Modell-Spielplatz.** Kein Ollama, keine Modellauswahl, kein Prompt-Tuning durch Nutzer. (Lokale Modelle eventuell später nur für Hilfsaufgaben, siehe offene Fragen.)
- **Kein Ersatz für Home Assistant.** JarvOS *nutzt* Home Assistant (und andere Systeme) über Integrationen, statt es nachzubauen. Das ist Prinzip P3 im Großen.

## Ein Tag mit JarvOS (Szenario)

> **07:12** Das Wesen auf dem Handy-Widget streckt sich. Eine Push-Nachricht kommt: *„Guten Morgen! Dein 9-Uhr-Termin ist auf Teams umgezogen, die Bahn hat 15 Minuten Verspätung. Ich habe dir den Link in die Heute-Ansicht gelegt.“* Dazu erscheint eine Karte mit Termin, Verbindung und einem Knopf „Kollegen Bescheid geben“.
>
> **09:40** Per Telegram: *„Such mir drei gebrauchte Kinderfahrräder, 20 Zoll, unter 150 €, in der Nähe.“* Der Agent startet zwei Subagenten im Browser. In der Web-GUI sieht man live, wie sie Kleinanzeigen durchsuchen. Das Ergebnis kommt als Kachel-Galerie mit Bild, Preis und Entfernung, darunter der Knopf „Jeden Tag weitersuchen“. Ein Tipp darauf, und ein **Beobachter** ist angelegt, der in der Trigger-Ansicht als Karte auftaucht.
>
> **13:05** Eine E-Mail vom Vermieter kommt rein. Der E-Mail-Trigger filtert deterministisch nach Absender, der Agent wacht auf, liest sie und legt eine Aufgabe „Zählerstand bis 20.12. melden“ an, mit Erinnerung. Er schreibt nicht in den Chat, sondern nur eine leise Karte in den Feed.
>
> **18:30** Der Nutzer korrigiert: *„Bei Einkaufslisten bitte immer nach Supermarkt-Gang sortieren.“* Der Agent speichert das als **Präferenz**, nicht als Skill, und zeigt es kurz als „Gelernt“-Chip an.
>
> **22:00** Ruhezeit. Das Wesen schläft. In der Nacht arbeitet der Agent an einer Recherche, schickt aber keine Pushs. Am nächsten Morgen liegt ein Bericht im Feed, dazu ein **Lernvorschlag**: *„Ich habe dreimal Kleinanzeigen durchsucht. Soll ich daraus einen Skill ‚Gebrauchtkauf-Recherche‘ machen?“* Ein Knopf für Ja, ein Knopf für „Zeig erst“.
