# 0 · Entscheidungen

Der **aktuelle Stand** aller Grundsatzentscheidungen. Ändert sich eine Entscheidung, wird die Zeile direkt angepasst, nicht ergänzt. Den Verlauf zeigt die Git-Historie.

## Grundlagen

| Thema | Entscheidung | Details |
|-------|--------------|---------|
| **Name** | Das System heißt **Jarv-OS**. Den Agenten benennt jeder Nutzer selbst. | [README](../README.md) |
| **Ein Agent** | Genau ein Hauptagent; Subagenten sind Delegationen ohne eigene Identität. | [Kap. 3](03-agent-und-wissen.md) |
| **Modell-Anbieter** | Zum Start **nur Claude**. | [Kap. 3](03-agent-und-wissen.md#modelle-nur-claude-fest-vorgegeben) |
| **Anbindung** | Zum Start **nur über das Claude-Abo** des Nutzers, API-Keys später. Wie bei Hermes: **Claude Code läuft im Hintergrund** und wird angezapft; der Nutzer meldet sich per Knopf in der Web-GUI an: Der Core führt `claude setup-token` im Hintergrund aus, die Person meldet sich bei Claude an und fügt den angezeigten Code ein. Ein Token von einem anderen Rechner geht weiterhin. Jarv-OS prüft das Token sofort. | [Kap. 3](03-agent-und-wissen.md#modelle-nur-claude-fest-vorgegeben) |
| **Modelle** | Je nach Aufgabe **Opus 5.5** (Hauptagent), **Sonnet 5.5** (Subagenten), **Haiku 5.5** (Triage, Reflexion, Hilfsaufgaben). Keine Modellwahl für Nutzer. | [Kap. 3](03-agent-und-wissen.md#modelle-nur-claude-fest-vorgegeben) |
| **Gesprächsverdichtung** | Claude Code verdichtet ein Gespräch, sobald es **25 % des Kontextfensters** füllt. Fest vorgegeben, nicht einstellbar. | [Kap. 3](03-agent-und-wissen.md#kontext-management) |
| **Arbeitsweise** | Änderungen werden **immer direkt sauber** umgesetzt, nie gestapelt. Nach jedem Schritt wird geprüft und aufgeräumt; Repo und README sind immer aktuell. Code folgt gängigen Best Practices, erzwungen durch CI. | [CONTRIBUTING](../CONTRIBUTING.md) |
| **Lizenz** | **Apache-2.0** für alles (OS, Core, Supervisor, Apps, SDK, Server). | [Kap. 7](07-technik-und-roadmap.md#lizenz) |

## Agent & Wissen

| Thema | Entscheidung | Details |
|-------|--------------|---------|
| **Wissen** | Drei feste Säulen: **Charakter** (einer für alle), **Nutzer** und **Journal** (je Person; Nutzerprofil und Wissen sind eins). Alles darunter organisiert der Agent frei als Dateien in seinem **Zuhause** im Arbeitsplatz. | [Kap. 3](03-agent-und-wissen.md#wissen-drei-feste-säulen-darunter-freiheit) |
| **Zeichenlimits** | Charakter max. 2.000, Nutzer max. 3.000 Zeichen; bei Überlauf muss der Agent verdichten oder in eine Datei im Zuhause auslagern. | [Kap. 3](03-agent-und-wissen.md#wissen-drei-feste-säulen-darunter-freiheit) |
| **Mehrere Personen** | Vorerst per Prompting und **eine Nutzer-Datei pro Person**; die Kanal-Identität bestimmt, wer spricht. | [Kap. 3](03-agent-und-wissen.md#mehrere-personen) |
| **Skills & Tools** | Ein gemeinsamer Bereich **„Skills & Tools“** mit strikter Trennung: **Skills** (wie ich etwas selbst mache, offenes Agent-Skills-Format, der Agent schreibt und verbessert sie selbst) vs. **Werkzeuge** (wen ich frage: native Jarv-OS-Werkzeuge, später eigene MCP-Server). Hierher kommen auch externe Skills. | [Kap. 3](03-agent-und-wissen.md#fähigkeiten-skills-und-werkzeuge) |
| **Katalog** | Skills, Werkzeuge und Erweiterungen werden direkt über einen **Katalog** auf dem Projekt-Server geteilt. | [Kap. 3](03-agent-und-wissen.md#skills-teilen-der-katalog) |
| **Wächter** | Zwei unabhängige Hintergrundprüfer ohne Charakter: **Lern-Wächter** nach jeder Aufgabe, **Wege-Wächter** weist auf Abweichungen vom vorgesehenen Weg hin; der Hauptagent entscheidet. | [Kap. 3](03-agent-und-wissen.md#wächter-unabhängige-prüfer-im-hintergrund) |
| **Jarv-OS-Werkzeuge zuerst** | Der Agent nutzt von sich aus die Jarv-OS-Werkzeuge; will der Nutzer es anders, macht er es anders. Keine Sperren, keine Umleitungen. | [Kap. 2](02-architektur.md#jarv-os-werkzeuge-zuerst) |

## Proaktivität & Arbeit

| Thema | Entscheidung | Details |
|-------|--------------|---------|
| **Proaktivität** | **Herzschlag** fest und erzwungen, **Zeitpläne** (optional mit **Vorab-Skript**, das nur bei Ausgabe weckt), **Ereignis-Auslöser** (Webhooks, **Beobachter**: ein lang laufender Befehl im Arbeitsplatz, dessen Ausgabe durch einen `grep`-Filter läuft und bei Treffern weckt; später Konnektoren). In der Oberfläche heißt das alles **„Auslöser“**. Alle antworten im **Hauptchat** der Person, der sie gehören, mit aktuellem Kontext; der Herzschlag arbeitet auch nachts; stille Zeiten regelt das Gerät (Fokus, Schlafmodus), Jarv-OS hat keine eigenen Ruhezeiten; große Arbeit läuft im Hintergrund (Helfer, Hintergrundprozesse). Der Herzschlag schaut zuerst **ohne Modell** auf die offene Arbeit und weckt nur bei Neuem; ohne Neuigkeit bleibt der Agent still. | [Kap. 4](04-proaktivitaet.md) |
| **Offene Arbeit** | Übernommene Aufgaben werden zu offener Arbeit, die nur ein unabhängiger Prüfer schließen kann. Leere Ankündigungen („ich mach mich dran“) fängt ein Hook am Antwortende ab. | [Kap. 4](04-proaktivitaet.md#offene-arbeit-dranbleiben-bis-es-erledigt-ist) |
| **Autonomie** | **Proaktiv starten:** Der Agent handelt standardmäßig selbstständig und fragt nur bei Unumkehrbarem mit Außenwirkung. | [Kap. 6](06-sicherheit-und-vertrauen.md#berechtigungsmodell) |

## Sicherheit & System

| Thema | Entscheidung | Details |
|-------|--------------|---------|
| **Zugang** | **Konten mit Benutzername und Passwort**, alle gleichberechtigt (keine Admins); das erste entsteht beim ersten Öffnen. Gespräche, Aufgaben, Zeitpläne, Webhooks, Journal und Wissen über den Nutzer gehören je einer Person; Charakter, Wesen und Skills teilen sich alle. Browser bekommen ein Sitzungs-Cookie, Apps ein Token; jedes Gerät lässt sich einzeln abmelden. | [Kap. 6](06-sicherheit-und-vertrauen.md#zugang-zur-oberfläche) |
| **Profil** | Vorname, Nachname, Geburtstag und Wohnort, alles freiwillig. Den Wohnort wählt man per Adresssuche oder auf einer kleinen Karte (OpenStreetMap, lädt erst nach Zustimmung). Der Agent kennt das Profil der Person, mit der er spricht. | [Kap. 3](03-agent-und-wissen.md#mehrere-personen) |
| **Arbeitsplätze** | **System-Container mit Incus**; Werkbänke optional als VM. Bis zum OS-Image läuft das Zuhause als eigener Docker-Container mit dem Arbeitsplatz-Dienst; dessen API bleibt beim Wechsel gleich. | [Kap. 2](02-architektur.md#der-arbeitsplatz-heute-ein-container-im-compose-betrieb) |
| **Hintergrundarbeit** | Der Agent gibt abgeschlossene Teilaufgaben an **Helfer** ab (Subagenten mit Sonnet 5.5, denselben Werkzeugen, ohne eigene Helfer). Sie laufen parallel innerhalb seiner Antwort und enden mit ihr. Lange Befehle startet er als **Hintergrundprozess** im Arbeitsplatz; ist er fertig, weckt er den Agenten im selben Gespräch. Beides steht unter **„Im Hintergrund“** im Chat-Kopf, Beendetes einen Tag lang. | [Kap. 3](03-agent-und-wissen.md#subagenten), [Kap. 5](05-oberflaeche-und-sync.md#das-hintergrund-fenster) |
| **Freigabe von Befehlen** | Instanzweiter Modus: **jeder Befehl**, **nur gefährliche** (Standard) oder **alles frei** (mit deutlicher Warnung). Rückfragen als Karte im Chat mit **einmal**, **für diese Sitzung** (das Gespräch, bis eine Stunde kein Befehl kam), **für heute** (bis Mitternacht), **für immer** oder **ablehnen**; ohne Antwort nach 15 Minuten abgelehnt. Gilt für `run_command`, Hintergrundprozesse, Beobachter und Vorab-Skripte. | [Kap. 6](06-sicherheit-und-vertrauen.md#freigabe-von-befehlen) |
| **Tresor** | Passwörter über maskiertes Feld (Web/Apps) bzw. Link (Messenger). Besteht der Nutzer auf dem Chat, übernimmt der Agent es und bittet, die Nachricht zu löschen. Das Claude-Token bleibt für den Agenten unerreichbar. | [Kap. 6](06-sicherheit-und-vertrauen.md#tresor) |
| **Verbindung** | **Kein Tunnel.** Das Gerät hält eine ausgehende Verbindung zum Projekt-Server; der reicht Ende-zu-Ende-verschlüsselte Nachrichten weiter (X25519, ChaCha20-Poly1305, Geräteschlüssel aus dem QR-Code). Kopplung per QR-Code mit Einmal-Code statt Passwort. Zuhause direkt im WLAN. Der Server ist ein Container, den jeder selbst betreiben kann. | [Kap. 5](05-oberflaeche-und-sync.md#verbindung-zwischen-jarv-os-und-dem-handy) |
| **Jarv meldet sich** | **Keine eigene Benachrichtigungs-Schicht:** Was Jarv-OS von sich aus zu sagen hat, steht im Hauptchat. Der Core kennzeichnet proaktive Antworten mit Inhalt, und die Geräte zeigen sie als Mitteilung, die den Chat öffnet (Browser, App); die iOS-App kommt über SideStore und holt sie selbst ab, ohne Apple-Pushes. Stille Zeiten regelt das Gerät. | [Kap. 5](05-oberflaeche-und-sync.md#jarv-meldet-sich) |
| **Bildschirm am Gerät** | Kein Kiosk-Modus. Ein angeschlossener Bildschirm zeigt nur QR-Code und Adresse der Web-GUI. | [Kap. 5](05-oberflaeche-und-sync.md#bildschirm-am-gerät) |

## Oberfläche & Kanäle

| Thema | Entscheidung | Details |
|-------|--------------|---------|
| **Kanäle** | Der Agent antwortet dort, wo er gefragt wird. Gespräche sind pro Kanal getrennt, Gedächtnis und Stand der Dinge sind gemeinsam. Web/Apps üppig mit Mini-UI, Telegram & Co. kanalgerecht. | [Kap. 5](05-oberflaeche-und-sync.md#kanäle-getrennte-gespräche-gemeinsames-gedächtnis) |
| **Sichtbarkeit** | Eigenes **Hintergrund-Fenster**: Liste aller Hintergrundarbeit, Details live ansehen, pausieren, abbrechen. Gedanken auf Wunsch (einklappbar). | [Kap. 5](05-oberflaeche-und-sync.md#das-hintergrund-fenster) |
| **Wesen** | Echtes **3D-gerendertes Wesen**: ein weiches, aufgeblasenes Plüschwesen **ohne Mund**, mit kleinen glänzenden Augen; Gefühle zeigt es über Augen, Blick und Körper. Im Baukasten mit Bild-Kacheln gestaltet: Farbe, zwölf Formen (auch Bär, Katze, Hase), Augen, Brille, Oberfläche und Extras. Prozedural in **three.js** gebaut, Fell per Shell-Texturing; ohne WebGL eine 2D-Figur. Im Chat wacht es oben über das Gespräch. | [Kap. 5](05-oberflaeche-und-sync.md#das-wesen-avatar) |
| **Gestaltung** | **Akzentfarbe folgt der Farbe des Wesens** (automatisch abgeleitete, kontrastsichere Palette); **Dunkel- und Hell-Modus umschaltbar**, Standard „Wie das System“. Warme Verläufe, große runde Karten mit Glas-Effekt, Chips, untere Pill-Navigation mit Mikrofon-Knopf. Das 3D-Wesen lebt in der Oberfläche. | [Kap. 5](05-oberflaeche-und-sync.md#gestaltung-der-oberfläche) |
| **Sync** | Objekte ändern sich nur über **Aktionen** (Event-Log, JSON-Patches an alle). Gedächtnis, Journal, Skills und Steuerbefehle laufen als **Anfrage mit Antwort** über dieselbe WebSocket-Verbindung; Änderungen daran kündigt der Core kurz an (`notify`), offene Ansichten laden neu. | [Kap. 5](05-oberflaeche-und-sync.md#alles-ist-ein-objekt) |
| **Apps** | **Komplett nativ** mit React Native/Expo, eine Codebasis für iOS und Android, dieselben Pakete wie die Web-GUI. Die iOS-App kommt **über SideStore** aufs Handy, ohne Apple-Entwicklerkonto: Die CI baut eine unsignierte `.ipa`, Releases enthalten die SideStore-Quelle. Ohne Apple-Pushes holt die App neue Meldungen beim Öffnen und im Hintergrundabruf selbst ab. | [Kap. 5](05-oberflaeche-und-sync.md#ios--und-android-apps) |
| **Keine Listen** | Jarv-OS verwaltet keine Einkaufs- oder anderen Listen; dafür gibt es eigene Apps. Aufgaben bleiben. | [Kap. 5](05-oberflaeche-und-sync.md#ansichten-der-web-gui-und-apps) |
| **Haupt- und Unterchats** | Jede Person hat **einen festen Hauptchat**, der immer bleibt und in dem alle Ereignisse ankommen. Für größere Themen gibt es **Unterchats**: Die Person legt sie an, oder der Agent schlägt einen per Karte vor (mit Auftrag), und sie entscheidet. | [Kap. 5](05-oberflaeche-und-sync.md#haupt--und-unterchats) |
| **Onboarding** | Jede neue Person durchläuft nach der Anmeldung einmal ein mehrstufiges **Onboarding** mit dem Wesen, das dem Mauszeiger folgt. Statt Formularen gibt es ein **Hatching** wie bei OpenClaw: das erste echte Gespräch mit dem Agenten, in dem er eine feste Agenda abarbeitet (Anrede, Leben, wobei er hilft, mit der ersten Person sein Charakter), Punkte selbst abhakt und das Gespräch beendet, sobald alles besprochen ist; was er lernt, speichert er selbst. Was für alle gilt (Wesen, Zeit), richtet nur die erste Person ein. | [Kap. 5](05-oberflaeche-und-sync.md#onboarding-ziel-unter-10-minuten) |
| **Aufgaben als Plan** | Aufgaben sind der **Plan des Agenten**: Man gibt sie im Chat, der Agent legt Schritte für sich und Aufgaben für die Person an und hakt sie ab. Es gibt keine eigene Aufgaben-Ansicht; der Plan steht als Punkt-Zeitleiste direkt im Chat. | [Kap. 5](05-oberflaeche-und-sync.md#der-plan-aufgaben-im-chat) |
| **Widgets im Chat** | Was der Agent anlegt oder ändert, hängt als **lebendes Objekt** an seiner Antwort und ist dort bedienbar. Antwortmöglichkeiten erscheinen als Knöpfe. Der Chat ist Vollbild, ohne umgebende Karte. | [Kap. 5](05-oberflaeche-und-sync.md#web-gui) |
| **Bausteine der Web-GUI** | **shadcn/ui** (Radix + Tailwind CSS) statt eigener Komponenten und eines eigenen Stylesheets. Die Farben kommen weiter aus `@jarvos/theme` und folgen dem Wesen. | [Kap. 7](07-technik-und-roadmap.md) |
| **Mehrsprachigkeit** | Alle festen Texte (Web-GUI, Apps, Push, Telegram-Knöpfe, Gerätebildschirm, Supervisor) laufen über **Übersetzungsschlüssel**. Start mit **Deutsch und Englisch**, weitere Sprachen nur durch neue Übersetzungsdateien. | [Kap. 5](05-oberflaeche-und-sync.md#mehrsprachigkeit) |
| **Sprache** | Spracheingabe und Vorlesen sind **fester Teil des OS**. **Eine Sprach-Pipeline für alle Kanäle**, sie läuft auf dem Gerät. Bietet Anthropic eigene Sprach-Schnittstellen an, wechseln wir dorthin. In den Einstellungen wählbar: Jarv-OS (Whisper und Piper, Standard) oder die Spracherkennung und -ausgabe des Geräts. | [Kap. 5](05-oberflaeche-und-sync.md#sprache-zuhören-und-vorlesen) |
