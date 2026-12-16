# 3 · Agent, Wissen & Lernen

## Ein Agent, viele Hände

### Der Hauptagent

- Hat **Name, Charakter, Avatar, Gedächtnis**. Er wird beim Onboarding „geboren“, und der Nutzer gibt ihm seinen Namen.
- Ist der **einzige Gesprächspartner** des Nutzers, egal über welchen Kanal.
- **Antwortet immer dort, wo er gefragt wird.** Web, App, Telegram usw. sind getrennte Gespräche, aber mit **demselben Gedächtnis und demselben Stand der Dinge**, wie bei einem echten Assistenten (Details in [Kapitel 5](05-oberflaeche-und-sync.md#kanäle-getrennte-gespräche-gemeinsames-gedächtnis)).

### Subagenten

Subagenten sind **Delegationen**, keine Persönlichkeiten:

| Eigenschaft | Hauptagent | Subagent |
|-------------|-----------|----------|
| Charakter | ja | nein, nur ein Auftrag |
| Spricht mit dem Nutzer | ja | nein, nur über den Hauptagenten (Ausnahme: Rückfragen als Widget) |
| Gedächtnis | liest und schreibt | liest, schreibt nur Vorschläge |
| Arbeitsplatz | Zuhause | Zuhause oder eigene Werkbank |
| Lebensdauer | dauerhaft | bis der Auftrag erledigt ist |
| Modell | Opus 5.5 | je nach Auftrag Sonnet 5.5 oder Haiku 5.5 |

**Visualisierung:** Jeder Lauf erscheint in der Ansicht **„Aktivität“** als Live-Baum:

```
🧠 Hauptagent · „Kinderfahrrad finden“                  01:42
 ├─ 🔎 Recherche Kleinanzeigen · Werkbank #3  ✓ 12 Treffer  00:51
 ├─ 🔎 Recherche eBay           · Werkbank #4  ⟳ Seite 3/5    01:10
 └─ 📊 Auswerten & sortieren                   ⏸ wartet
```

Jeder Knoten lässt sich aufklappen (Tool-Aufrufe, Screenshots, Verbrauch), anhalten oder abbrechen. Für den Browser gibt es zusätzlich einen „Zuschauen“-Knopf.

### Agenten-Loop (vereinfacht)

```
Ereignis → Kontext bauen → Modell → [Tool-Aufrufe → Berechtigung → Ausführen]* → Antwort (kanalgerecht)
                                                ↘ Subagent starten (eigener Loop, eigenes Kontingent)
→ Nachbereitung durch das System: Journal · Vormerkungen aus Zusagen · Lern-Reflexion (asynchron, Haiku)
```

**Runtime-Empfehlung:** Weil Jarv-OS zum Start ausschließlich **Claude über ein Abo** nutzt (siehe [Modelle](#modelle-nur-claude-fest-vorgegeben)), bauen wir auf dem **Claude Agent SDK** (TypeScript) auf. Es bringt Subagenten, MCP, Skills, Hooks und Kontext-Kompaktierung bereits mit. Jarv-OS ergänzt darüber, was spezifisch ist: Objekte, Widgets, Kanäle, Proaktivität und Rechte. Die Anbindung kapseln wir hinter einer eigenen Schnittstelle (`provider`), damit später API-Keys oder weitere Anbieter möglich sind.

## Wissen: drei feste Säulen, darunter Freiheit

Das Wissen ist bewusst **einfach** strukturiert. Es gibt nur drei vom System vorgegebene, übergeordnete Bereiche. Alles darunter organisiert der Agent selbst.

```mermaid
flowchart TB
    subgraph Fest["Vom System vorgegeben"]
        SEELE["🫀 <b>Charakter</b><br/>Wer bin ich?"]
        NUTZER["👤 <b>Nutzer</b><br/>Für wen arbeite ich, und was weiß ich über seine Welt?"]
        JOURNAL["📓 <b>Journal</b><br/>Was ist passiert?"]
    end
    subgraph Frei["Vom Agenten frei organisiert"]
        NOTIZ["🗂️ <b>Notizbuch</b><br/>Ordner, Verzeichnisse, Inhaltsübersichten<br/>z. B. Ortskunde/Home-Assistant, Projekte, Recherchen"]
    end
    subgraph Faeh["Fähigkeiten (eigener Bereich)"]
        SKILLS["📘 <b>Skills</b><br/>Wie ich etwas selbst mache"]
        TOOLS["🔧 <b>Werkzeuge</b><br/>Wen ich fragen kann"]
    end
```

| Bereich | Inhalt | Beispiel | Wer schreibt | Im Prompt |
|---------|--------|----------|--------------|-----------|
| **🫀 Charakter** | Persönlichkeit, Ton, Werte, Grenzen | „Ich bin Nova, trocken-humorvoll, duze, fasse mich kurz.“ | Nutzer; Agent nur als Vorschlag | immer (klein) |
| **👤 Nutzer** | Alles über den Menschen **und seine Welt**: Fakten, Präferenzen, Routinen, Menschen, Orte | „Vegetarier“, „Einkaufslisten nach Gang sortieren“, „Steuerberaterin: Frau Kaya“, „Arbeitet Mo–Do“ | Agent (mit sichtbarem „Gelernt“-Hinweis), Nutzer | kompakte Zusammenfassung immer, Rest per Suche |
| **📓 Journal** | Chronik: was wann passiert ist, über alle Kanäle | „16.12., Telegram: Kinderfahrrad-Recherche, Nutzer wählte #2“ | nur das System | jüngste Einträge als „Lagebild“, Rest per Suche |
| **🗂️ Notizbuch** | Alles andere, frei strukturiert | `ortskunde/home-assistant.md`, `recherchen/fahrrad-2026/`, `projekte/umzug/index.md` | Agent (frei), Nutzer | per Suche & Inhaltsverzeichnis |

**Warum so?**

- Die Frage „Wo gehört das hin?“ hat fast immer eine offensichtliche Antwort: Geht es um mich (Charakter), um den Nutzer und sein Leben (Nutzer) oder ist es Arbeitsmaterial (Notizbuch)?
- Nutzerprofil und Weltwissen sind **eins**. Die Trennung von „Präferenz“ und „Fakt“ hätte mehr verwirrt als geholfen.
- Das Notizbuch ist ein **echtes Dateisystem** mit Markdown-Dateien. Der Agent darf Ordner anlegen, Inhaltsverzeichnisse (`index.md`) pflegen, umstrukturieren und aufräumen. Er nutzt also seine natürliche Stärke im Umgang mit Dateien, statt in ein starres Schema gezwungen zu werden.
- Ein paar **Leitplanken per Skill** (mitgeliefert, nicht erzwungen) helfen: „Halte für jeden Hauptordner eine `index.md` aktuell“, „Fakten über den Nutzer gehören nach *Nutzer*, nicht ins Notizbuch“.

### Speicherort

```
/data/agent/
  charakter.md               # fest, kurz (~1–2k Tokens)
  nutzer/                    # fest; intern Einträge mit Quelle, Datum, ggf. Ablauf
    profil.md                # kompakte Zusammenfassung (wird vom System gepflegt, immer geladen)
    eintraege/               # einzelne Fakten/Präferenzen, durchsuchbar
  journal/                   # fest; nur das System schreibt
  notizbuch/                 # frei; der Agent organisiert selbst
  faehigkeiten/
    skills/{mitgeliefert,installiert,gelernt,eigene}/
```

Alles ist **menschenlesbar und versioniert**. In der GUI („🧠 Gedächtnis“) sind Charakter, Nutzer und Journal eigene Seiten, das Notizbuch ein Datei-Browser mit Markdown-Vorschau und Suche.

## Fähigkeiten: Skills und Werkzeuge

Skills und Werkzeuge liegen in der GUI in **einem gemeinsamen Bereich „Fähigkeiten“**, sind aber **strikt getrennt**:

| | 📘 **Skills** | 🔧 **Werkzeuge** |
|---|---|---|
| **Was** | Anleitungen: *wie ich etwas selbst mache* | Dienste: *wen ich fragen oder beauftragen kann, und er antwortet* |
| **Form** | Text (Markdown), ggf. mit Hilfsskripten | Ausführbare Schnittstelle (MCP-Server, native Jarv-OS-Tools, Integrationen) |
| **Beispiel** | „Zählerstand bei Stadtwerk melden“, „HA-Automationen sicher ändern“ | `browser`, `aufgaben`, `home_assistant.call_service`, ein Wetter-MCP |
| **Entsteht durch** | Lernen, Nutzer, Skill-Pakete | Integrationen, MCP-Katalog, Jarv-OS selbst |
| **Agent darf anlegen** | ja (Lernschleife) | nein, er schlägt höchstens vor, eins zu installieren |

Eine gute Faustregel für die UI: **Skills liest der Agent, Werkzeuge ruft er auf.** Ein Skill kann Werkzeuge *benutzen* („Öffne im `browser` …“), aber nie eins sein.

### Skill-Format

Kompatibel zum offenen **Agent-Skills-Format** (`SKILL.md` mit YAML-Frontmatter). Das Claude Agent SDK lädt es nativ. Zusätzliche Jarv-OS-Felder:

```markdown
---
name: zaehlerstand-stadtwerk
description: Meldet Strom- und Gaszählerstände im Kundenportal der Stadtwerke. Nutzen, wenn Zählerstände gemeldet werden sollen oder eine Ablesungs-Aufforderung kommt.
jarvos:
  kategorie: haushalt
  herkunft: gelernt              # mitgeliefert | installiert | gelernt | eigene
  status: aktiv                  # entwurf | vorgeschlagen | aktiv | archiviert
  version: 3
  benutzt_werkzeuge: [browser]
  gelernt_aus: [lauf_2026-11-03_8f2, lauf_2026-12-01_a71]
  erfolg: { laeufe: 4, erfolgreich: 4, zuletzt: 2026-12-01 }
---

# Zählerstand bei Stadtwerk melden
1. Öffne das Kundenportal im Browser (Profil „Zuhause“). Login ist gespeichert.
2. …
## Stolperfallen
- Das Datumsfeld akzeptiert nur TT.MM.JJJJ.
```

Im Prompt stehen nur **Name und Beschreibung**. Den Volltext lädt der Agent, wenn er den Skill braucht (progressive disclosure).

### Die Lernschleife

```mermaid
flowchart LR
    A[Lauf beendet] --> B{Reflexion<br/>Haiku 5.5, vom System angestoßen}
    B -->|Wiederholbarer Ablauf?| C[Skill-Entwurf / -Update]
    B -->|Etwas über den Nutzer?| P[Eintrag in „Nutzer“]
    B -->|Arbeitsmaterial?| N[Notizbuch]
    B -->|Charakter-Feedback?| S[Charakter-Vorschlag]
    C --> D{Lern-Einstellung}
    D -->|Automatisch| E[aktiv + „Gelernt“-Hinweis]
    D -->|Mit Rückfrage| G[Lernvorschlag im Feed]
    G -->|OK / bearbeiten / verwerfen| E
    S --> G
```

**Regeln:**

1. **Erst beobachten, dann lernen.** Ein neuer Skill entsteht typischerweise ab dem zweiten ähnlichen Lauf oder wenn der Nutzer es sagt („Merk dir, wie das geht“).
2. **Verbessern statt duplizieren.** Vor dem Anlegen wird nach ähnlichen Skills gesucht; bevorzugt wird ein Update mit Versions-Diff.
3. **Messbar.** Erfolgsquote, letzte Nutzung, verknüpfte Läufe. Oft scheiternde Skills werden markiert, ungenutzte zum Archivieren vorgeschlagen.
4. **Der Charakter lernt nicht still.** Änderungen sind immer Vorschläge.
5. **Skills mit Skripten** laufen beim ersten Mal in einer Werkbank.

## Kontext-Management

- **Fester Kopf:** Charakter + Nutzer-Zusammenfassung + **Lagebild** (Datum, Uhrzeit, aktueller Kanal und dessen Möglichkeiten, aktuelle `lage` (Ort, Aktivität, Verfügbarkeit), fällige Vormerkungen, die letzten Ereignisse aus anderen Kanälen)
- **Dynamisch:** passende Skills (Name/Beschreibung), Notizbuch-Inhaltsverzeichnis, Suchtreffer aus Nutzer, Notizbuch und Journal
- **Gesprächsverlauf** mit Kompaktierung (vom SDK); Objekte werden per Referenz statt Volltext eingebunden
- **Prompt-Caching:** stabile Teile vorne. Das schont auch das Abo-Kontingent.

## Modelle: nur Claude, fest vorgegeben

**Entscheidung:** Zum Start unterstützt Jarv-OS ausschließlich **Claude**, angebunden über das **Claude-Abo des Nutzers**. API-Keys folgen später. Der Nutzer wählt kein Modell; Jarv-OS ordnet je nach Aufgabe zu:

| Rolle | Modell | Verwendung |
|-------|--------|------------|
| `haupt` | **Claude Opus 5.5** | Hauptagent: Gespräche, Planung, schwierige Subagenten-Aufträge |
| `arbeiter` | **Claude Sonnet 5.5** | Standard-Subagenten, Browser-Steuerung, Code, Recherche |
| `schnell` | **Claude Haiku 5.5** | Einschätzung von Ereignissen, Reflexion & Lernen, Zusagen in Gesprächen erkennen, Zugangsdaten erkennen, Zusammenfassungen, Titel, Kanal-Formatierung |

- Die Zuordnung ist ein **Jarv-OS-Release-Bestandteil** und wird mit der Eval-Suite getestet. Neue Modellversionen kommen per Update.
- **Kontingent statt Euro:** Abos haben Nutzungsgrenzen statt Kosten pro Token. Jarv-OS zeigt die Auslastung des Abo-Kontingents an und plant danach: Proaktives läuft möglichst mit Haiku, und wenn das Kontingent knapp wird, stuft Jarv-OS automatisch herab (z. B. Hauptagent zeitweise auf Sonnet, weniger Herzschläge) und sagt das dem Nutzer.
- **Anmeldung:** Der Nutzer meldet sich im Onboarding mit seinem Claude-Konto an (OAuth-Ablauf im Browser). Der Token liegt im Supervisor-Tresor und ist für den Agenten selbst nicht lesbar.

> ⚠️ **Rechtliches Risiko, vor dem Release klären:** Nach unserem Kenntnisstand untersagt Anthropic Drittanbietern, ohne vorherige Genehmigung einen claude.ai-Login bzw. Abo-Kontingente in eigenen Produkten anzubieten. Die Bedingungen können sich ändern. Deshalb: (1) die aktuellen Bedingungen vor dem Release prüfen, (2) frühzeitig eine Genehmigung bei Anthropic anfragen, (3) die API-Key-Anbindung technisch von Anfang an mitbauen, damit ein Wechsel nur eine Einstellung ist.
