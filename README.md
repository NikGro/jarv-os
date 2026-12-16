# JarvOS

**Ein Betriebssystem für genau einen persönlichen KI-Agenten.**
So einfach wie Home Assistant OS, so fähig wie Hermes oder OpenClaw, und so angenehm wie ChatGPT oder Gemini.

> Arbeitstitel. „Jarvis“ ist eine Marvel-Figur. Vor einer öffentlichen Veröffentlichung sollte der Name markenrechtlich geprüft werden (siehe [offene Fragen](docs/08-offene-fragen.md)).

---

## Die Idee in fünf Sätzen

1. Man spielt ein Image auf einen Mini-PC, einen Raspberry Pi 5 oder eine VM, öffnet `http://jarvos.local` und hat nach zehn Minuten einen eigenen Agenten.
2. Das OS **ist** die Umgebung des Agenten: Er hat einen eigenen Arbeitsplatz mit Shell, Dateien, Browser und Desktop. Eine zweite VM braucht es nicht, aber der Agent bleibt vom Systemkern abgeschottet.
3. Alles, was der Agent hat oder tut, ist **sichtbar und bedienbar**: Subagenten, Skills, MCP-Server, Trigger, Aufgaben, Listen, Erinnerungen. Das gibt es als eigene Oberflächen, nicht nur als Chattext.
4. Der Chat besteht aus **lebendigen Widgets**. Eine Liste im Chat ist dieselbe Liste wie im Aufgaben-Bereich und in der App, und sie bleibt überall synchron.
5. Der Agent ist **proaktiv und lernt**: Er wacht durch Zeitpläne, Ereignisse, Webhooks, E-Mails und eigene Beobachter auf. Aus seiner Arbeit legt er strukturiert neue Skills an.

## Dokumentation

| # | Dokument | Inhalt |
|---|----------|--------|
| 1 | [Vision & Prinzipien](docs/01-vision-und-prinzipien.md) | Zielgruppe, Erlebnis, Leitprinzipien, Abgrenzung |
| 2 | [Systemarchitektur](docs/02-architektur.md) | Schichten, Supervisor, Core, Arbeitsplätze, Erweiterungen |
| 3 | [Agent, Wissen & Lernen](docs/03-agent-und-wissen.md) | Ein Agent und Subagenten, Wissensschichten, Skill-Lernschleife, Modelle |
| 4 | [Proaktivität](docs/04-proaktivitaet.md) | Trigger, Event-Bus, Weckstufen, Agenda, Budget |
| 5 | [Oberfläche, Widgets & Sync](docs/05-oberflaeche-und-sync.md) | Generative UI, Objektmodell, Clients, Kanäle, Avatar |
| 6 | [Sicherheit & Vertrauen](docs/06-sicherheit-und-vertrauen.md) | Berechtigungen, Secrets, Prompt-Injection, Undo, Audit |
| 7 | [Technik & Roadmap](docs/07-technik-und-roadmap.md) | Stack-Empfehlung, Repo-Struktur, Meilensteine |
| 8 | [Offene Fragen](docs/08-offene-fragen.md) | Entscheidungen, die noch ausstehen |

## Status

Konzeptphase. Alle Punkte sind Richtungen, keine Festlegungen.
