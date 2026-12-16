# 0 · Entscheidungen

Getroffene Grundsatzentscheidungen. Neue Einträge oben anfügen.

| Datum | Thema | Entscheidung | Details |
|-------|-------|--------------|---------|
| 2026-12-16 | **Name** | Das System heißt **Jarv-OS**. Den Agenten benennt jeder Nutzer selbst. | [README](../README.md) |
| 2026-12-16 | **Modell-Anbieter** | Zum Start **nur Claude**. | [Kap. 3](03-agent-und-wissen.md#modelle-nur-claude-fest-vorgegeben) |
| 2026-12-16 | **Anbindung** | Zum Start **nur über das Claude-Abo** des Nutzers, API-Keys später. Rechtliche Klärung offen. | [Kap. 3](03-agent-und-wissen.md#modelle-nur-claude-fest-vorgegeben), [Offene Fragen #1](08-offene-fragen.md) |
| 2026-12-16 | **Modelle** | Je nach Aufgabe **Opus 5.5** (Hauptagent), **Sonnet 5.5** (Subagenten), **Haiku 5.5** (Triage, Reflexion, Hilfsaufgaben). Keine Modellwahl für Nutzer. | [Kap. 3](03-agent-und-wissen.md#modelle-nur-claude-fest-vorgegeben) |
| 2026-12-16 | **Sprache** | Spracheingabe und Vorlesen sind **fester Teil des OS**, standardmäßig lokal. | [Kap. 5](05-oberflaeche-und-sync.md#sprache-zuhören-und-vorlesen) |
| 2026-12-16 | **Arbeitsplätze** | **System-Container mit Incus**; Werkbänke optional als VM. | [Kap. 2](02-architektur.md#womit-werden-arbeitsplätze-umgesetzt) |
| 2026-12-16 | **Tresor** | Werkzeug des Agenten zum Ablegen und Nutzen von Passwörtern, Keys und Logins. Zugangsdaten im Chat landen automatisch darin (Jarv-OS-Verläufe enthalten nur Verweise); in Telegram wird die Nachricht gelöscht, wo möglich, sonst ein einmaliger Hinweis. Der Agent fragt von sich aus per sicherem Eingabefeld. Das Claude-Token bleibt unerreichbar. | [Kap. 6](06-sicherheit-und-vertrauen.md#tresor-passwörter-schlüssel-und-logins) |
| 2026-12-16 | **Freiheit im Zuhause** | Kein Nudging, kein Umdeuten. Der Agent wählt ohne Vorgabe die nativen Wege, mit Vorgabe genau die genannten. Jarv-OS-Teile liegen in einer schreibgeschützten Basis; die GUI bildet ab, was wirklich existiert (z. B. crontab). | [Kap. 2](02-architektur.md#freiheit-im-zuhause-ohne-dass-etwas-kaputtgeht) |
| 2026-12-16 | **Kanäle** | Der Agent antwortet dort, wo er gefragt wird. Gespräche sind pro Kanal getrennt, Gedächtnis und Stand der Dinge sind gemeinsam. Web/Apps üppig mit Mini-UI, Telegram & Co. kanalgerecht. | [Kap. 5](05-oberflaeche-und-sync.md#kanäle-getrennte-gespräche-gemeinsames-gedächtnis) |
| 2026-12-16 | **Wissen** | Drei feste Säulen: **Charakter, Nutzer, Journal** (Nutzerprofil und Wissen sind eins). Alles darunter organisiert der Agent frei im **Notizbuch**. | [Kap. 3](03-agent-und-wissen.md#wissen-drei-feste-säulen-darunter-freiheit) |
| 2026-12-16 | **Fähigkeiten** | Ein gemeinsamer Bereich mit strikter Trennung: **Skills** (wie ich etwas selbst mache) vs. **Werkzeuge** (wen ich frage, z. B. MCP). | [Kap. 3](03-agent-und-wissen.md#fähigkeiten-skills-und-werkzeuge) |
| 2026-12-16 | **Proaktivität** | Sachlich, ohne gespielte Menschlichkeit: **Lage** aus freigegebenen Signalen, **Auslöser** (inkl. Lagewechsel statt Herzschlag), **Vormerkungen** (Zusagen erkennt das System), **Zustellregeln** Wichtigkeit × Lage, die das System verbindlich durchsetzt. | [Kap. 4](04-proaktivitaet.md) |
| 2026-12-16 | **Ein Agent** | Genau ein Hauptagent; Subagenten sind Delegationen ohne eigene Identität. | [Kap. 3](03-agent-und-wissen.md) |
