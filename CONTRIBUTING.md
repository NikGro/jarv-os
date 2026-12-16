# Mitarbeiten an Jarv-OS

Diese Regeln gelten für alle Beiträge, von Menschen wie von KI-Agenten.

## Grundsatz: immer sauber, nie gestapelt

- **Jede Änderung wird direkt sauber umgesetzt.** Keine Flicken auf Flicken, keine „vorerst so, später richtig“-Schichten, kein toter oder auskommentierter Code, keine verwaisten Dateien.
- **Ändert sich eine Entscheidung, wird der bestehende Text bzw. Code angepasst**, nicht ergänzt. Dokumente beschreiben immer den **aktuellen Stand**, nie den Weg dorthin („früher“, „entfällt“, „neu:“). Den Verlauf zeigt Git.
- **Nach jedem Schritt prüfen und aufräumen:** Passt alles noch zusammen? Gibt es veraltete Begriffe, doppelte Stellen, kaputte Links, unnötige Komplexität? Gefundenes wird sofort im selben Schritt behoben.
- **Repo und README sind immer aktuell.** Jede Änderung, die Struktur, Inhalt oder Status betrifft, aktualisiert im selben Commit die README und die betroffenen Kapitel.

## Checkliste für jeden Schritt (Definition of Done)

1. Die Änderung ist an der richtigen Stelle umgesetzt, nicht daneben angehängt.
2. Alle betroffenen Stellen sind angepasst: [Entscheidungen](docs/00-entscheidungen.md), Kapitel, Roadmap, [offene Fragen](docs/08-offene-fragen.md) (entschiedene Fragen werden gelöscht), README.
3. Begriffe sind überall einheitlich (siehe Glossar unten).
4. Keine Reste: nichts Veraltetes, nichts Doppeltes, keine TODOs ohne Eintrag in den offenen Fragen.
5. Die Prüfungen laufen grün: `python3 scripts/check_docs.py` (und, sobald es Code gibt, Format, Lint, Typen, Tests).
6. Ein Commit pro abgeschlossenem Schritt mit aussagekräftiger Nachricht.

## Best Practices für den Code

Gelten ab dem ersten Code und werden in der CI erzwungen:

- **Formatierung & Lint:** Prettier + ESLint (TypeScript, strict), `rustfmt` + `clippy -D warnings` (Rust), Ruff (Python)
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
| **Charakter · Nutzer · Journal · Notizbuch** | die Wissensbereiche |
| **Skill / Werkzeug** | wie der Agent etwas selbst macht / wen er fragt (MCP, native Tools) |
| **Herzschlag · Zeitplan · Ereignis-Auslöser** | die drei Arten von Auslösern |
| **Hauptgespräch** | das Gespräch, in dem alle Auslöser antworten |
| **Offene Arbeit** | übernommene Aufgabe, bis ein Prüfer sie schließt |
| **Lern-Wächter / Wege-Wächter** | unabhängige Prüfer im Hintergrund |
| **Zuhause / Werkbank** | Haupt-Arbeitsplatz des Agenten / zusätzliche Arbeitsplätze |
| **Projekt-Server** | Weiterleitung, Push und Katalog |
