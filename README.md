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
5. Der Agent ist **proaktiv und bleibt dran**: Ein fester Herzschlag, Zeitpläne und Ereignis-Auslöser (Webhooks, E-Mail, Smart Home) antworten im Hauptgespräch, mit aktuellem Kontext. Übernommene Arbeit bleibt offen, bis ein unabhängiger Prüfer sie als erledigt bestätigt. Leere Versprechen fängt das System ab.

Angetrieben von **Claude** (Opus, Sonnet und Haiku 5.5, je nach Aufgabe) über das eigene Claude-Abo. Deutsch und Englisch von Anfang an, weitere Sprachen folgen.

## Dokumentation

| # | Dokument | Inhalt |
|---|----------|--------|
| 0 | [Entscheidungen](docs/00-entscheidungen.md) | Was bereits festgelegt ist |
| 1 | [Vision & Prinzipien](docs/01-vision-und-prinzipien.md) | Zielgruppe, Erlebnis, Leitprinzipien, Abgrenzung |
| 2 | [Systemarchitektur](docs/02-architektur.md) | Schichten, Supervisor, Core, Arbeitsplätze (Incus), Erweiterungen, Jarv-OS-Werkzeuge zuerst |
| 3 | [Agent, Wissen & Lernen](docs/03-agent-und-wissen.md) | Ein Agent und Subagenten, Charakter · Nutzer · Journal · Notizbuch, Zeichenlimits, mehrere Personen, Skills vs. Werkzeuge, Katalog, Lern- und Wege-Wächter, Modelle |
| 4 | [Proaktivität](docs/04-proaktivitaet.md) | Hauptgespräch, Herzschlag, Zeitpläne, Ereignis-Auslöser, offene Arbeit |
| 5 | [Oberfläche, Widgets, Sprache & Sync](docs/05-oberflaeche-und-sync.md) | Objektmodell, Kanäle, Mini-UI, Sprachein- und -ausgabe, Gestaltung (Akzent aus dem Wesen, Dunkel/Hell), Mehrsprachigkeit, Hintergrund-Fenster & Gedanken, Verbindung zum Handy, 3D-Wesen, Bildschirm am Gerät |
| 6 | [Sicherheit & Vertrauen](docs/06-sicherheit-und-vertrauen.md) | Berechtigungen (proaktiv als Standard), Tresor, Prompt-Injection, Undo |
| 7 | [Technik & Roadmap](docs/07-technik-und-roadmap.md) | Stack-Empfehlung, Repo-Struktur, Lizenz, Meilensteine |
| 8 | [Offene Fragen](docs/08-offene-fragen.md) | Entscheidungen, die noch ausstehen |

## Repository

```
jarv-os/
├── README.md               # dieser Überblick
├── CONTRIBUTING.md         # Arbeitsregeln, Best Practices, Glossar
├── CLAUDE.md               # Hinweise für Claude als Mitarbeiter
├── LICENSE                 # Apache-2.0
├── docs/                   # Konzept (Kapitel 0–8)
├── scripts/check_docs.py   # prüft Links und Anker der Dokumentation
└── .github/workflows/      # CI: führt die Prüfungen bei jedem Push aus
```

Die geplante Struktur für den Code steht in [Kapitel 7](docs/07-technik-und-roadmap.md#vorgeschlagene-repo-struktur-monorepo).

## Mitarbeiten

Jede Änderung wird direkt sauber umgesetzt, nie gestapelt, und nach jedem Schritt geprüft. Details und Checkliste: [CONTRIBUTING.md](CONTRIBUTING.md). Prüfung lokal: `python3 scripts/check_docs.py`.

## Status

Konzeptphase. Die Grundsatzentscheidungen stehen in [Kapitel 0](docs/00-entscheidungen.md), was noch offen ist in [Kapitel 8](docs/08-offene-fragen.md). Code gibt es noch keinen.

## Lizenz

Apache-2.0, siehe [LICENSE](LICENSE) und [Kapitel 7](docs/07-technik-und-roadmap.md#lizenz).
