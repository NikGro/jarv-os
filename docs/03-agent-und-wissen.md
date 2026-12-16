# 3 · Agent, Wissen & Lernen

## Ein Agent, viele Hände

### Der Hauptagent

- Hat **Name, Persönlichkeit, Avatar, Gedächtnis**. Er wird beim Onboarding „geboren“.
- Ist der **einzige Gesprächspartner** des Nutzers, egal über welchen Kanal.
- Hat **einen durchgehenden Faden**: Telegram, App und Web sind derselbe Agent mit demselben Kontext. Es gibt aber mehrere **Gespräche** (Threads), die man wie in ChatGPT anlegen kann, plus einen Standard-Thread „Alltag“, in den Kanäle wie Telegram fließen.

### Subagenten

Subagenten sind **Delegationen**, keine Persönlichkeiten:

| Eigenschaft | Hauptagent | Subagent |
|-------------|-----------|----------|
| Identität/Seele | ja | nein, nur ein Auftrag |
| Spricht mit dem Nutzer | ja | nein, nur über den Hauptagenten (Ausnahme: Rückfragen als Widget) |
| Gedächtnis | liest und schreibt | liest (gefiltert), schreibt nur Vorschläge |
| Arbeitsplatz | Zuhause | Zuhause oder eigene Werkbank |
| Lebensdauer | dauerhaft | bis der Auftrag erledigt ist |
| Modell | Hauptmodell | je nach Auftragstyp (Haupt- oder Schnellmodell) |

**Visualisierung:** Jeder Lauf erscheint in der Ansicht **„Aktivität“** als Live-Baum:

```
🧠 Hauptagent · „Kinderfahrrad finden“                  01:42
 ├─ 🔎 Recherche Kleinanzeigen · Werkbank #3  ✓ 12 Treffer  00:51
 ├─ 🔎 Recherche eBay           · Werkbank #4  ⟳ Seite 3/5    01:10
 └─ 📊 Auswerten & sortieren                   ⏸ wartet
```

Jeder Knoten lässt sich aufklappen (Tool-Aufrufe, Screenshots, Kosten), anhalten oder abbrechen. Es gibt auch einen „Zuschauen“-Knopf für den Browser.

### Agenten-Loop (vereinfacht)

```
Ereignis → Kontext bauen → Modell → [Tool-Aufrufe → Berechtigung → Ausführen]* → Antwort + Widgets
                                                ↘ Subagent starten (eigener Loop, eigenes Budget)
→ Nachbereitung: Journal-Eintrag · Gedächtnis-Kandidaten · Lern-Reflexion (asynchron)
```

Die Runtime ist **modell-neutral** (eigene schlanke Abstraktion über Anthropic- und OpenAI-APIs). Für bestimmte Funktionen lohnt sich ein Blick auf die offiziellen Agent-SDKs beider Anbieter. Der Kern-Loop sollte aber uns gehören, weil Widgets, Objekte und Proaktivität sehr JarvOS-spezifisch sind.

## Wissensschichten: nichts vermischen

Das ist eines der wichtigsten Konzepte. Statt eines großen „Memory“ gibt es **sechs klar getrennte Schichten**. Jede hat eigene Schreibregeln, eigenes Format und eine eigene Oberfläche.

```mermaid
flowchart LR
    subgraph Wer["Wer bin ich?"]
        SEELE["🫀 Seele<br/><i>Persönlichkeit, Stimme, Werte</i>"]
    end
    subgraph Wen["Für wen arbeite ich?"]
        NUTZER["👤 Nutzerprofil<br/><i>Fakten & Präferenzen</i>"]
    end
    subgraph Was["Was ist passiert / was weiß ich?"]
        EPI["📓 Journal<br/><i>episodisch</i>"]
        FAKT["🧩 Wissen<br/><i>semantische Fakten</i>"]
    end
    subgraph Wo["Wo bin ich?"]
        ORT["🗺️ Ortskunde<br/><i>Umgebung & Systeme</i>"]
    end
    subgraph Wie["Wie mache ich etwas?"]
        SKILL["🛠️ Skills<br/><i>Prozeduren</i>"]
    end
```

| Schicht | Inhalt | Beispiel | Wer darf schreiben | Ins Prompt geladen |
|---------|--------|----------|--------------------|-------------------|
| **🫀 Seele** | Name, Persönlichkeit, Ton, Werte, Grenzen | „Ich bin Nova, trocken-humorvoll, duze, fasse mich kurz.“ | Nutzer; Agent nur als Vorschlag | immer (klein!) |
| **👤 Nutzerprofil** | Fakten über den Nutzer, Präferenzen, Routinen | „Vegetarier“, „Einkaufslisten nach Gang sortieren“, „Arbeitet Mo–Do“ | Agent (sichtbar, mit „Gelernt“-Hinweis), Nutzer | immer (kompakt) + bei Bedarf |
| **📓 Journal** | Was wann passiert ist | „16.12.: Kinderfahrrad-Recherche, 3 Treffer, Nutzer wählte #2“ | nur das System (automatisch) | per Suche |
| **🧩 Wissen** | Fakten über die Welt des Nutzers | „Die Steuerberaterin heißt Frau Kaya, Tel. …“, „WLAN-Passwort Gäste liegt im Tresor“ | Agent, Nutzer | per Suche (Embeddings + Volltext) |
| **🗺️ Ortskunde** | Struktur der angebundenen Systeme | „HA: Wohnzimmer hat `light.sofa`, `light.decke`; ‚Kino-Modus‘ = `scene.movie`“ | Integrationen (automatisch) + Agent | wenn die Integration aktiv ist |
| **🛠️ Skills** | Wie man Aufgaben löst | „So meldet man Zählerstände bei Stadtwerk X“, „HA-Automationen sicher ändern“ | Agent (mit Lernschleife), Nutzer, Pakete | per Relevanz (progressive disclosure) |

**Warum diese Trennung?**

- Die **Seele** verwässert nicht, weil Präferenzen nicht hineinwachsen.
- **Präferenzen** gelten überall (Ton, Formate, Gewohnheiten). **Skills** gelten für eine Art von Aufgabe.
- Die **Ortskunde** veraltet schnell und muss *automatisch* aus den Systemen kommen (HA-Entitäten, Kalendernamen, Ordnerstruktur), statt vom Agenten „auswendig gelernt“ zu werden. So entstehen keine Halluzinationen über Entitäten, die es nicht mehr gibt.
- Das **Journal** ist reine Historie und wird nie umgeschrieben. Daraus *destilliert* der Agent Wissen und Skills.

### Speicherformat

Alles **menschenlesbar und versioniert** (git-artiges Versionieren im Core):

```
/data/agent/
  seele.md                    # kurz, ~1–2k Tokens
  nutzer/
    profil.md                 # kompakte Zusammenfassung (immer geladen)
    praeferenzen.yaml         # strukturierte Einträge mit Quelle & Datum
  wissen/                     # Einträge mit Embeddings (SQLite + Vektorindex)
  ortskunde/
    home-assistant.md         # automatisch generiert + manuelle Anmerkungen
    kalender.md
  skills/
    builtin/…                 # mit JarvOS ausgeliefert, read-only
    installiert/…             # aus Skill-Packs
    gelernt/…                 # vom Agenten erstellt
  journal/                    # Event-Log-Auszüge, Tageszusammenfassungen
```

Jeder Eintrag hat **Herkunft** (gelernt aus Gespräch X, vom Nutzer eingetragen, aus Integration), **Datum**, **Vertrauen** und optional ein **Ablaufdatum**.

## Skills

### Format

Kompatibel zum offenen **Agent-Skills-Format** (`SKILL.md` mit YAML-Frontmatter, optional Skripte und Ressourcen). Damit kann man bestehende Skills aus dem Ökosystem übernehmen. Dazu kommen JarvOS-spezifische Felder:

```markdown
---
name: zaehlerstand-stadtwerk
description: Meldet Strom- und Gaszählerstände im Kundenportal der Stadtwerke. Nutzen, wenn der Nutzer Zählerstände melden will oder eine Ablesungs-Aufforderung kommt.
jarvos:
  kategorie: haushalt            # haushalt | arbeit | smart-home | recherche | system | …
  herkunft: gelernt              # builtin | installiert | gelernt | nutzer
  status: aktiv                  # entwurf | vorgeschlagen | aktiv | archiviert
  version: 3
  benoetigt:
    faehigkeiten: [browser]      # native Fähigkeiten
    integrationen: []
    secrets: [stadtwerk_login]   # Handles, nie Werte
  gelernt_aus: [lauf_2026-11-03_8f2, lauf_2026-12-01_a71]
  erfolg: { laeufe: 4, erfolgreich: 4, zuletzt: 2026-12-01 }
---

# Zählerstand bei Stadtwerk melden

1. Öffne https://kundenportal.… im Browser (Profil „Zuhause“). Login ist gespeichert.
2. …
## Stolperfallen
- Das Datumsfeld akzeptiert nur TT.MM.JJJJ.
```

### Laden: progressive disclosure

Im Prompt stehen standardmäßig nur **Name und Beschreibung** der relevanten Skills. Der Agent lädt den Volltext erst, wenn er einen Skill nutzt. So bleiben auch Hunderte Skills kostengünstig.

### Die Lernschleife

```mermaid
flowchart LR
    A[Aufgabe erledigt] --> B{Reflexion<br/>Schnellmodell}
    B -->|Wiederholbares Muster?| C[Skill-Entwurf]
    B -->|Nutzer-Präferenz?| P[Präferenz-Vorschlag]
    B -->|Fakt?| F[Wissenseintrag]
    B -->|Skill war falsch/veraltet?| U[Skill-Update-Entwurf]
    C --> D{Richtlinie}
    U --> D
    D -->|Auto-Lernen an| E[aktiv + „Gelernt“-Hinweis]
    D -->|Standard| G[Lernvorschlag im Feed]
    G -->|Nutzer: OK / bearbeiten / verwerfen| E
```

**Regeln, die das Lernen gesund halten:**

1. **Erst beobachten, dann lernen.** Ein neuer Skill entsteht nicht nach einem einzigen Lauf, sondern typischerweise ab dem zweiten ähnlichen Lauf oder wenn der Nutzer es ausdrücklich sagt („Merk dir, wie das geht“).
2. **Richtige Schicht wählen.** Der Reflexions-Prompt klassifiziert *zuerst*, ob es um Seele, Präferenz, Fakt, Ortskunde oder Prozedur geht. Nur Prozeduren werden Skills.
3. **Skills verbessern statt duplizieren.** Vor dem Anlegen wird nach ähnlichen Skills gesucht. Bevorzugt wird ein Update (neue Version mit Diff).
4. **Skills sind versioniert und messbar.** Erfolgsquote, letzte Nutzung, verknüpfte Läufe. Skills, die oft scheitern, werden markiert. Ungenutzte werden zum Archivieren vorgeschlagen.
5. **Die Seele lernt nicht still.** Änderungen an der Persönlichkeit sind *immer* nur Vorschläge.
6. **Keine Secrets in Skills.** Skills referenzieren Secret-*Handles*. Ein Linter im Core lehnt Skills ab, die wie Credentials aussehen.
7. **Gelernte Skills mit Code** (Skripte) laufen beim ersten Mal in einer Werkbank und brauchen eine einmalige Freigabe.

### Skills in der GUI

Die **Fähigkeiten-Ansicht** zeigt eine Bibliothek, gefiltert nach Kategorie und Herkunft:

- Kacheln mit Icon, Name, Kurzbeschreibung, Herkunfts-Badge (🏷️ mitgeliefert, 📦 installiert, 🌱 gelernt, ✍️ selbst geschrieben) und Erfolgsquote
- Detailseite mit gerendertem Markdown, Versionshistorie (Diff), verknüpften Läufen und den Knöpfen „Testen“, „Bearbeiten“, „Archivieren“
- **Lernvorschläge** als eigener Tab (Badge am Menüpunkt)

## Kontext-Management

- **Fester Kopf:** Seele + Nutzerprofil (kompakt) + aktuelle Situation (Datum, Ort, Ruhezeit ja/nein, aktive Gespräche, offene Agenda-Punkte)
- **Dynamisch:** relevante Skills (Name/Beschreibung), Ortskunde der aktiven Integrationen, Suchergebnisse aus Wissen und Journal
- **Gesprächsverlauf** mit automatischer Kompaktierung (Zusammenfassung älterer Teile, Objekte werden per Referenz statt Volltext eingebunden)
- **Prompt-Caching** konsequent nutzen: Stabile Teile stehen vorne, damit Kosten und Latenz sinken

## Modelle: kuratiert, nicht wählbar

**Entscheidung:** Der Nutzer wählt nur den **Anbieter** (Anthropic *oder* OpenAI) und hinterlegt einen API-Key. Welches Modell wofür genutzt wird, legt JarvOS fest.

Intern gibt es **Modellrollen**, die pro Anbieter auf konkrete, getestete Modellversionen zeigen:

| Rolle | Verwendung | Charakter |
|-------|-----------|-----------|
| `haupt` | Hauptagent, komplexe Subagenten | stärkstes verfügbares Modell |
| `arbeiter` | Standard-Subagenten, Browser-Steuerung | gutes Preis-Leistungs-Modell |
| `schnell` | Trigger-Triage, Reflexion, Zusammenfassungen, Titel | kleinstes schnelles Modell |
| `vision` | Screenshots, Dokumente | multimodal (meist = `haupt` oder `arbeiter`) |

- Modell-Updates kommen **mit JarvOS-Updates**, nachdem sie unsere **Eval-Suite** bestanden haben (Tool-Nutzung, Widget-Ausgabe, Native-first-Verhalten, Skill-Lernqualität, Sicherheitsfälle).
- Prompts und Tool-Beschreibungen gibt es pro Anbieter in **leicht unterschiedlichen Varianten**, wo nötig.
- **Kosten sind sichtbar:** Verbrauch pro Tag, pro Lauf, pro Trigger. Dazu Budgets mit Warnung und hartem Limit (siehe [Kapitel 4](04-proaktivitaet.md#budget)).
- **Hinweis zu Abo-Logins:** Die Anbindung über Consumer-Abos (z. B. Login mit dem Chat-Abo statt API-Key) ist verlockend, kann aber gegen die Nutzungsbedingungen der Anbieter verstoßen. Für den Start sollten wir **offizielle API-Keys** verwenden (siehe offene Fragen).
