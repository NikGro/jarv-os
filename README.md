# Jarv-OS

**Ein Betriebssystem für genau einen persönlichen KI-Agenten.**
So einfach wie Home Assistant OS, so fähig wie Hermes oder OpenClaw, und so angenehm wie ChatGPT oder Gemini.

> Das System heißt Jarv-OS. Den eigenen Agenten benennt jeder Nutzer selbst.

---

## Die Idee in fünf Sätzen

1. Man spielt ein Image auf einen Mini-PC, einen Raspberry Pi 5 oder eine VM, öffnet `http://jarv-os.local` und hat nach zehn Minuten einen eigenen Agenten.
2. Das OS **ist** die Umgebung des Agenten: Er hat einen eigenen Arbeitsplatz mit Shell, Dateien, Browser und Desktop. Eine zweite VM braucht es nicht, aber der Agent bleibt vom Systemkern abgeschottet.
3. Alles, was der Agent hat oder tut, ist **sichtbar und bedienbar**: Subagenten, Skills, Werkzeuge (MCP), Automationen, Aufgaben, Listen, Gedächtnis. Das gibt es als eigene Oberflächen, nicht nur als Chattext.
4. In Web und Apps ist der Chat **voller kleiner UI-Elemente**, die an echten, überall synchronen Objekten hängen. In Telegram & Co. antwortet der Agent kanalgerecht, mit demselben Gedächtnis. Sprechen und Vorlesen sind eingebaut.
5. Der Agent ist **proaktiv und bleibt dran**: ein fester Herzschlag, Zeitpläne, Ereignis-Auslöser (Webhooks, E-Mail, Smart Home) und Ziele, an denen er weiterarbeitet, bis sie erledigt sind. Zwei unabhängige Wächter achten im Hintergrund darauf, dass er dazulernt und die vorgesehenen Wege nutzt.

Angetrieben von **Claude** (Opus, Sonnet und Haiku 5.5, je nach Aufgabe) über das eigene Claude-Abo.

## Dokumentation

| # | Dokument | Inhalt |
|---|----------|--------|
| 0 | [Entscheidungen](docs/00-entscheidungen.md) | Was bereits festgelegt ist |
| 1 | [Vision & Prinzipien](docs/01-vision-und-prinzipien.md) | Zielgruppe, Erlebnis, Leitprinzipien, Abgrenzung |
| 2 | [Systemarchitektur](docs/02-architektur.md) | Schichten, Supervisor, Core, Arbeitsplätze (Incus), Erweiterungen, Jarv-OS-Werkzeuge zuerst |
| 3 | [Agent, Wissen & Lernen](docs/03-agent-und-wissen.md) | Ein Agent und Subagenten, Charakter · Nutzer · Journal · Notizbuch, Zeichenlimits, Skills vs. Werkzeuge, Lern- und Wege-Wächter, Modelle |
| 4 | [Proaktivität](docs/04-proaktivitaet.md) | Herzschlag, Zeitpläne, Ereignis-Auslöser, Ziele & Schleifen |
| 5 | [Oberfläche, Widgets, Sprache & Sync](docs/05-oberflaeche-und-sync.md) | Objektmodell, Kanäle, Mini-UI, Sprache, Clients, Avatar |
| 6 | [Sicherheit & Vertrauen](docs/06-sicherheit-und-vertrauen.md) | Berechtigungen, Tresor, Prompt-Injection, Undo |
| 7 | [Technik & Roadmap](docs/07-technik-und-roadmap.md) | Stack-Empfehlung, Repo-Struktur, Meilensteine |
| 8 | [Offene Fragen](docs/08-offene-fragen.md) | Entscheidungen, die noch ausstehen |

## Status

Konzeptphase. Alle Punkte sind Richtungen, keine Festlegungen.
