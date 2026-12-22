# Mitarbeiten an Jarv-OS

Diese Regeln gelten für alle Beiträge, von Menschen wie von KI-Agenten.

## Grundsatz: immer sauber, nie gestapelt

- **Jede Änderung wird direkt sauber umgesetzt.** Keine Flicken auf Flicken, keine „vorerst so, später richtig“-Schichten, kein toter oder auskommentierter Code, keine verwaisten Dateien.
- **Ändert sich eine Entscheidung, wird der bestehende Text bzw. Code angepasst**, nicht ergänzt. Dokumente beschreiben immer den **aktuellen Stand**, nie den Weg dorthin („früher“, „entfällt“, „neu:“). Den Verlauf zeigt Git.
- **Nach jedem Schritt prüfen und aufräumen:** Passt alles noch zusammen? Gibt es veraltete Begriffe, doppelte Stellen, kaputte Links, unnötige Komplexität? Gefundenes wird sofort im selben Schritt behoben.
- **Repo und README sind immer aktuell.** Jede Änderung, die Struktur, Inhalt oder Status betrifft, aktualisiert im selben Commit die README und die betroffenen Kapitel.

## Checkliste für jeden Schritt (Definition of Done)

1. Die Änderung ist an der richtigen Stelle umgesetzt, nicht daneben angehängt.
2. Alle betroffenen Stellen sind angepasst: [Entscheidungen](docs/00-entscheidungen.md), Kapitel, Roadmap, [offene Fragen](docs/08-offene-fragen.md) (entschiedene Fragen werden gelöscht), [Ideen](docs/09-ideen.md) (Umgesetztes wird gestrichen), README.
3. Begriffe sind überall einheitlich (siehe Glossar unten).
4. Keine Reste: nichts Veraltetes, nichts Doppeltes, keine TODOs ohne Eintrag in den offenen Fragen.
5. Der Agent kennt sein Umfeld: Kommt in Jarv-OS etwas dazu oder ändert sich, steht es im System-Prompt (`JARV_OS_GUIDE` in `core/src/agent/prompt.ts`), damit er es von sich aus anbietet.
6. Alle Prüfungen laufen grün: `pnpm check` (Format, Lint, Typen, ungenutzter Code, Tests mit Budgets, Doku-Links).
7. Ein Commit pro abgeschlossenem Schritt mit aussagekräftiger Nachricht.

## Revision: die Neubau-Frage

Viele kleine Änderungen lassen Code langsam von dem wegdriften, was man heute bauen würde. Dagegen hilft zweierlei:

**Automatisch bei jeder Prüfung.** Reißt eine Änderung eine dieser Grenzen, wird zuerst gekürzt; angehoben wird sie nur mit Begründung im Commit.

| Was | Wo |
|-----|-----|
| System-Prompt und Werkzeuge bleiben von Nachricht zu Nachricht gleich | `core/src/agent/chat.test.ts` |
| Größe von System-Prompt und Werkzeugbeschreibungen | `core/src/agent/budget.test.ts` |
| Verläufe kommen in begrenzten Stücken | `core/src/server.test.ts` |
| Größe der Web-GUI beim ersten Laden | `workspace/scripts/check-ui.js` |
| Ungenutzte Dateien, Exporte und Abhängigkeiten | `pnpm unused` (knip) |

**Von Hand vor einem größeren Abschluss**, etwa einer Version. `git diff --stat <letzte Revision>..` zeigt, welche Bereiche sich stark geändert haben; nur diese werden angesehen, höchstens drei. Je Bereich:

1. Beschreiben, was er für die Person tut, ohne in den Code zu sehen.
2. In ein paar Sätzen skizzieren, wie man genau das heute von null bauen würde.
3. Mit dem Code vergleichen: Was ist doppelt, was wächst ohne Grenze, was läuft oder kostet Token ohne Nutzen, was braucht niemand mehr?
4. Umbauen, was spürbar einfacher, schneller oder sparsamer wird, ohne dass sich Aussehen und Bedienung ändern. Reine Geschmacksfragen bleiben, wie sie sind.
5. Was sich messen lässt, bekommt eine Grenze in der Tabelle oben.

Der Commit einer Revision beginnt mit `refactor: Revision`, damit die nächste ihren Anfang findet.

## Best Practices für den Code

Werden in der CI erzwungen (`pnpm check`):

- **Formatierung & Lint:** Prettier + ESLint (`typescript-eslint` strict-type-checked); später `rustfmt` + `clippy -D warnings` (Rust) und Ruff (Python)
- **Bezeichner im Code auf Englisch**, Kommentare, Doku und Oberflächentexte auf Deutsch bzw. über Übersetzungsschlüssel
- **Typen:** TypeScript im `strict`-Modus; Schemas nur in `packages/schema`, nie doppelt definiert
- **Tests:** Unit-Tests neben dem Code, Integrationstests für Core und Sync, Evals für das Agentenverhalten
- **Struktur:** Monorepo wie in [Kapitel 7](docs/07-technik-und-roadmap.md#vorgeschlagene-repo-struktur-monorepo); kleine Module mit einer klaren Aufgabe; keine zirkulären Abhängigkeiten
- **Texte:** keine festen UI-Texte im Code, nur Übersetzungsschlüssel (siehe [Mehrsprachigkeit](docs/05-oberflaeche-und-sync.md#mehrsprachigkeit))
- **Commits:** [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `refactor:` …)
- **Abhängigkeiten:** nur mit Grund, Versionen gepinnt, Lizenz Apache-2.0-kompatibel

## Glossar (verbindliche Begriffe)

| Begriff | Bedeutung |
|---------|-----------|
| **Wesen** | der 3D-Avatar des Agenten |
| **Charakter · Über dich · Memory · Entscheidungen** | die Wissensbereiche; dazu Dateien im Zuhause |
| **Skill / Werkzeug** | wie der Agent etwas selbst macht / wen er fragt (MCP, native Tools) |
| **Auslöser** | Zeit, Webhook oder Skript mit einem Ablauf |
| **Chat** | das feste Gespräch, in dem alle Ereignisse ankommen; daneben gibt es Projekte |
| **Offene Arbeit** | übernommene Aufgabe, bis ein Prüfer sie schließt |
| **Lern-, Synchronitäts-, Aufgaben-Wächter, Herzschlag** | unabhängige Prüfer im Hintergrund |
| **Zuhause / Werkbank** | Haupt-Arbeitsplatz des Agenten / zusätzliche Arbeitsplätze |
| **Projekt-Server** | Weiterleitung, Push und Katalog |
