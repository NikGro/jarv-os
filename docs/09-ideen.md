# 9 · Ideen und nächste Schritte

Die Sammelliste für alles, was gewünscht, aber noch nicht umgesetzt ist. **Jetzt** steht, was als Nächstes konkret umgesetzt wird; **Zukunft** sammelt, was später kommt, etwa rund um eine Veröffentlichung. Was umgesetzt ist, verschwindet von der Liste und steht im betroffenen Kapitel. Grundsatzfragen ohne Entscheidung stehen in [Kapitel 8](08-offene-fragen.md).

## Jetzt

### Wesen

- **Hochwertigere Extras:** Die übrigen 3D-Extras auf Form, Material und Textur prüfen. Die Krone wurde überarbeitet.
- **Stimmen:** Die Stimmen zum Vorlesen klingen gruselig. Bessere, freundlichere Stimmen suchen und passend zum Wesen einstellen.

### Oberfläche

- **Weniger Erklärtexte:** Überall stehen zu viele Erklärungen, etwa der lange Text unter „Auslöser“ („Jarv meldet sich auch von selbst. Jeder Auslöser hat einen Anlass …“). Auf ein Minimum kürzen.

### Gedächtnis und Entscheidungen

- **Freigaben als Entscheidungen:** Freigaben für Befehle erscheinen bereits bei den Entscheidungen. Die Datenquelle für Freigaben und ausdrückliche Nutzerentscheidungen vereinheitlichen.
- **Wer sie liest:** Der künftige Aufgaben-Wächter soll dieselben Entscheidungen lesen wie der Ereignis- und der Synchronitäts-Wächter.
- **Suche statt Journal, wie bei Hermes:** Die Volltextsuche in der Gesprächsübersicht, das Springen zur Nachricht, das Werkzeug für Jarv und das Lagebild aus Titeln und Zeiten sind vorhanden. Der Lern-Wächter erstellt keine Modellzusammenfassungen mehr. Das historische Journal bleibt vorerst als Archiv zugänglich. Archivtreffer in die neue Suche integrieren und Suchtreffer bei Bedarf durch ein günstiges Modell zusammenfassen.

### Wächter

- **Herzschlag fällt weg.** An seine Stelle treten der Aufgaben-Wächter und der stündliche Lauf des Ereignis-Wächters.
- **Aufgaben-Wächter, wie die Ziele bei Hermes:** Eine Aufgabe, die Jarv übernommen hat, bearbeitet er in einer Schleife, bis sie abgeschlossen ist oder kein Fortschritt mehr erkennbar oder möglich ist. Ob sie fertig ist und ob es noch vorangeht, beurteilt nach jedem Schritt ein unabhängiges, günstiges Modell, nicht Jarv selbst. Kommt er nicht weiter, meldet er sich mit dem Stand bei der Person. Entscheidungen wie „Projekt X nur, wenn ich es sage“ hält er ein.
  - **Bremsen:** Sagt der Richter dreimal hintereinander „kein Fortschritt“, pausiert die Aufgabe. Als Sicherheitsnetz endet sie spätestens nach 25 Läufen. Wird das Kontingent des Abos knapp (etwa unter 20 % in der Woche), pausieren alle Aufgaben; der Chat hat Vorrang. Keine immer eindringlicheren Zusätze im Prompt: Sie bremsen nur weich und brechen das Caching.
  - **Nach einer Pause** steht die Aufgabe auf „pausiert“, und Jarv meldet sich einmal im Chat mit dem Stand und dem, woran es hängt; derselbe Stand steht im Inhalt der Aufgabe. Sagt die Person „mach weiter“, ist sie wieder offen und die Zählung beginnt neu.
- **Aufgaben vereinfachen:** Eine Aufgabe hat nur noch Titel, Inhalt und einen Status. **Offen** heißt: wird gerade bearbeitet oder steht an. **Pausiert** heißt: wurde angehalten, Jarv fragt nicht laufend nach und der Aufgaben-Wächter lässt sie liegen. Soll es zu einer bestimmten Zeit weitergehen, legt Jarv dafür einen einmaligen Auslöser an, der sich danach selbst löscht. **Geschlossen** heißt erledigt. Der Inhalt ist Freitext und wird laufend aktualisiert: Fortschritt, Stand, Begründungen, woran es hängt; daraus liest man den Fortschritt ab (keine geschätzten Prozent), und darin stehen auch die Abnahmekriterien für den Richter. Der Status ersetzt die heutigen Felder `done` und `mode`, die sich widersprechen können; `owner` fällt mit dem einen Konto weg. Unteraufgaben, Fälligkeit und Priorität gibt es bewusst nicht: Termine gehören in den Kalender, Erinnerungen in die Erinnerungen. Dabei den veralteten Doku-Kommentar über `TaskData` entfernen.
- **Ereignis-Wächter mit Eigeninitiative:**
  - **Stündlich** (im erweiterten Modus einstellbar) schaut er mit einem günstigen Modell selbst nach, was es Neues oder bald Anstehendes gibt: in den verbundenen Konten und über Skills, aus denen Neuigkeiten kommen können. Er entscheidet selbst, was er nachsieht; es gibt keine Liste dafür und keine Auslöser im Hintergrund. Was er schon gesehen hat, merkt er sich, damit er nichts doppelt meldet.
  - **Abholen jede Minute statt Push:** Die eingebauten Verbindungen werden bereits minütlich ohne KI abgeholt. Push ist bewusst nicht vorgesehen, auch künftig nicht: Abholen funktioniert mit jeder Quelle gleich, braucht keinen zentralen Server und keine öffentliche Adresse. Jeder Konnektor filtert schon an der Quelle ohne KI (bei Mail nur neue Mails im Posteingang, bei Home Assistant nur Benachrichtigungen und Alarme) und meldet Neues in den gemeinsamen Eingang des Ereignis-Wächters. Konnektoren ohne Neuigkeiten (Texterkennung, Suche …) werden nicht abgeholt.
  - **Prüfung innerhalb derselben Minute:** Was neu ankommt, prüft der Ereignis-Wächter sofort; was in derselben Minute zusammenkommt, in einem Lauf. Das Bündeln über 15 Minuten fällt weg.
  - **Immer gegen die Entscheidungen:** Bevor er Jarv weckt, prüft er jedes Mal gegen die Entscheidungsliste.

### Konnektoren, MCP-Server und Skills

- **Konnektoren, zwei Arten:**
  - **Eingebaute Konnektoren:** wenige, vom Projekt gepflegt (Google, Microsoft, iCloud, später Home Assistant). Sie werden jede Minute ohne KI abgeholt und lassen nur durch, was die Quelle selbst als neu und für die Person kennzeichnet.
  - **MCP-Server:** viele, von Anbietern oder der Gemeinschaft. Jarv-OS unterstützt MCP vollständig. Unterstützt ein Server Abonnements (er meldet von selbst, wenn sich eine Ressource ändert), nimmt Jarv-OS diese Meldungen bei der minütlichen Abfrage mit.
  - **Skills:** Anleitungen, die Jarv selbst schreibt.
  - MCP-Server ohne Abonnements und Skills nutzt der Ereignis-Wächter in seinem stündlichen Lauf.
  - **Regel:** Ist eine Quelle so wichtig, dass sie innerhalb einer Minute ankommen muss, wird sie ein eingebauter Konnektor oder nutzt einen MCP-Server mit Abonnements.
- **Eine Konnektoren-Bibliothek:** Eingebaute Konnektoren und MCP-Server stehen gemeinsam in der Konnektoren-Bibliothek unter „Werkzeuge“ und werden gleich per Knopf verbunden. Getrennt sind sie nur als Kategorien innerhalb der Bibliothek („Eingebaut“ und „MCP“).
- **Badge „Meldet sofort“:** Was innerhalb einer Minute meldet (eingebaute Konnektoren und MCP-Server mit Abonnements), trägt ein kleines Blitz-Symbol mit „Meldet sofort“, benannt nach dem Nutzen, nicht nach der Technik. Jarv-OS erkennt die Abonnements beim Verbinden selbst; Code je Server braucht es nicht.
- **Katalog der MCP-Server:** Die Kategorie „MCP“ speist sich aus der offiziellen MCP Registry, oben ergänzt um eine kleine kuratierte Auswahl.
- **Eigene MCP-Server:** Im erweiterten Modus lassen sich eigene MCP-Server hinzufügen, per Adresse (entfernter Server über HTTPS, Anmeldung per OAuth oder Schlüssel aus dem Tresor) oder per Befehl (lokaler Server im Arbeitsplatz, etwa als `npx`- oder Python-Paket). Beim Hinzufügen weist ein Hinweis darauf hin, dass ein eigener Server alles tun kann, was seine Werkzeuge erlauben.
- **Jarv baut MCP-Server selbst:** Möchte die Person über etwas sofort informiert werden, das bisher nur stündlich oder gar nicht ankommt, schlägt Jarv im Chat vor, dafür einen eigenen MCP-Server mit Abonnement zu bauen. Erst nach einem Ja schreibt er ihn im Arbeitsplatz; der Server fragt die Quelle selbst ohne KI ab und meldet Änderungen über das Abonnement. Er steht als eigener MCP-Server in der Konnektoren-Bibliothek, bekommt den Blitz durch dieselbe Erkennung wie alle anderen und lässt sich abschalten und löschen. Zugangsdaten kommen nur aus dem Tresor. Bricht er, etwa weil sich die Quelle ändert, wird er rot und Jarv bekommt Bescheid, um ihn zu reparieren. Das gilt auch im einfachen Modus, weil die Person nur zustimmt und nichts selbst eingibt.

### Synchronitäts-Wächter

- **Auch den Bestand prüfen:** Heute liest der Wächter nur mit, was der Agent gerade tut (Befehle, Hintergrundprozesse, geschriebene Dateien), und prüft das stündlich. Vorhandene Skills, Auslöser und Dateien sieht er nie: Ein Outlook-Skill von früher blieb liegen, obwohl es inzwischen die Outlook-Anbindung gab. Künftig bildet Jarv-OS zwei Prüfsummen:
  - **Fähigkeiten:** vorhandene Werkzeuge, verbundene Konten, Version von Jarv-OS. Ändern sie sich, prüft der Wächter einmal den ganzen Bestand gegen die neuen Wege.
  - **Bestand:** je Skill, je Auslöser und Zeitplan, dazu `crontab` und die Dateien im Home-Ordner. Ändert sich ein Teil, prüft er nur diesen.
  - Ändert sich nichts, prüft er nichts und es kostet nichts. Das Mitlesen der Aufrufe bleibt zusätzlich.
- **Wege aus dem tatsächlichen Stand:** Die Liste der vorgesehenen Wege im Prompt des Wächters entsteht aus den vorhandenen Werkzeugen und Verbindungen, statt fest im Prompt zu stehen. So kennt er jede neue Anbindung von selbst.
- **Keine Ausnahme für Neues:** „Die Anbindung war neu“ ist kein Grund, eine Abweichung durchgehen zu lassen. Eine Ausnahme gibt es nur, wenn die Person es ausdrücklich so will (eine Entscheidung).

### Auslöser

- **Drei Arten bleiben:** Zeit, Webhook und Ereignis. Sie unterscheiden sich danach, wer wacht: Bei Zeit hält Jarv-OS die Uhr, beim Webhook hält Jarv-OS eine Adresse bereit, beim Ereignis wacht ein Skript selbst (etwa `tail` auf eine Datei). Die Vorhaben „ohne feste Typen“ und „von Jarv gepflegte Kategorien“ entfallen.
- **Aufbau einer Karte:** oben, wann ausgelöst wird (bei Zeit Schalter für die üblichen Fälle und ein lesbarer Satz, das rohe Cron-Feld nur im erweiterten Modus), darunter, was dann passiert. Das ist immer ein Skript, das Jarv bei Bedarf mit `jarvos-prompt` weckt. Das Skript ist eingeklappt und nur im erweiterten Modus bearbeitbar. Als lesbare Beschreibung dient der vorhandene Pflichttitel, damit auch von Hand angelegte Auslöser verständlich sind. Ein-Aus-Schalter, „Zuletzt ausgelöst“, manuelle Ausführung und ein eingeklappter Skriptbereich sind vorhanden. Das rohe Cron-Feld ist offen.
- **Sonderfälle bei Zeit:**
  - War Jarv-OS zur Startzeit aus, wird einmal nachgeholt, wenn es höchstens wenige Stunden her ist, sonst ausgelassen. Nie mehrfach nachholen.
  - Mehrere Auslöser in derselben Minute bekommt Jarv gebündelt in einem Lauf.
- **Sonderfälle beim Webhook:**
  - Die Karte zeigt, ob die Adresse nur im Heimnetz gilt. Aus dem Internet erreichbar wird sie später über den zentralen Server (siehe Zukunft).
- **Sonderfälle beim Ereignis:**
  - Stürzt das Skript ab, startet Jarv-OS es mit wachsender Pause neu, Status rot. Nach mehreren Fehlschlägen hört es auf und sagt Jarv Bescheid.
  - Ausgaben werden wie beim Webhook begrenzt und pro Minute gebündelt.
  - Jarv-OS merkt sich die zuletzt gemeldeten Zeilen und meldet nach einem Neustart nichts doppelt.
- **Sonderfälle für alle:**
  - Inhalte von außen bekommt Jarv immer als Daten, nie als Anweisung.
  - Ist das Kontingent aufgebraucht, wird das Auslösen vermerkt und Jarv bekommt es gebündelt, sobald wieder Kontingent da ist.
  - Widerspricht ein Auslöser einer Entscheidung, gewinnt der Auslöser als ausdrücklicher Wunsch. Jarv weist einmal auf den Widerspruch hin.
  - Wird ein Auslöser gelöscht, während er läuft, endet der Lauf sofort.
  - Bricht ein Skript, weil sich ein Skill oder Konnektor geändert hat, wird der Status rot. Der Synchronitäts-Wächter merkt es beim Abgleich des Bestands.
  - Ein Wegwerf-Auslöser einer Aufgabe verschwindet, wenn die Aufgabe geschlossen wird.

### Konto und KI-Anbieter

- **Nur ein Konto pro Jarv-OS:** Jarv-OS gehört einer Person, wie Hermes. Personen, Einladungslinks, Rollen und alle Besitzerfelder (an Gesprächen, Aufgaben, Auslösern, Verbindungen, Gedächtnis, Tresor) fallen weg; es bleibt ein Konto mit Passwort und angemeldeten Geräten. Die Suche durchsucht alles, und Jarv darf alles wissen. Wer Jarv-OS mit jemandem teilt, teilt damit alles.
- **Kein Profilformular:** Die Seite zur Person fragt nicht mehr nach Vor- und Nachname, Geburtsdatum und Adresse. Das schreibt Jarv in „Über dich“, wenn er es erfährt.
- **KI-Anbieter:** „Claude-Konto“ heißt künftig „KI-Anbieter“. Neben Claude kommen eine Verbindung zu ChatGPT und eine zu Google für Gemini dazu.

## Zukunft

### Zentraler Server und Website

- **Zentraler Server:** Ein Server des Projekts (geplant ist ein kleiner V-Server bei Hetzner) verbindet die Jarv-OS-Geräte der Nutzer mit ihren Handys und nimmt beim Umzug die Daten früherer KI-Assistenten entgegen, die er an das Jarv-OS der Person weiterreicht. Eine erste Umsetzung des Projekt-Servers liegt auf Halde in [`parked/relay/`](../parked/relay/).
- **Webhooks aus dem Internet:** Jarv-OS hält eine ausgehende Verbindung zum zentralen Server offen, und der Server reicht Aufrufe an die Webhook-Adresse durch. So braucht niemand eine Portfreigabe oder einen Tunnel. Das gilt nur für Webhooks: Konnektoren bleiben bei der minütlichen Abfrage, weil nicht alle Anbieter Push können und Google und Microsoft auch mit Push regelmäßiges Abgleichen verlangen.
- **Website** auf diesem Server: eine große Landingpage, Impressum und Datenschutzerklärung (vor jeder Veröffentlichung nötig, siehe [Kapitel 8](08-offene-fragen.md)).
- **Grundverbrauch auf der Website:** Für jeden KI-Anbieter zeigt die Website, wie viel Prozent vom Wochenkontingent des günstigsten Abos Jarv-OS im Leerlauf durchschnittlich verbraucht (Wächter, stündliche Eigeninitiative), ohne dass man mit Jarv spricht. Gemessen auf einer Testinstallation und bei neuen Versionen aktualisiert.
- **Installieren aus dem Browser:** ohne etwas herunterzuladen entweder einen Installations-Stick flashen, der Jarv-OS auf dem Gerät installiert, in das man ihn steckt, oder Jarv-OS direkt auf eine SD-Karte für einen Raspberry Pi schreiben. Vorher prüfen, was Browser dafür erlauben: Direkt auf USB-Sticks und SD-Karten schreiben können sie heute nicht ohne Weiteres.
- **Fertige VM-Abbilder** zum Herunterladen, mit passenden Einstellungen für den Virtual Machine Manager von Synology und andere Hypervisoren.
- **Empfohlene Geräte** für Jarv-OS, gern mit Affiliate-Links, die das Projekt mitfinanzieren.
- **Spenden:** ein kleiner Bereich mit den laufenden Kosten und einem Spendenziel.

### Betriebssystem und Updates

- **Vom Docker-Container zum Betriebssystem:** Jarv-OS läuft heute als Container (etwa auf dem NAS). Das Ziel bleibt das eigene Betriebssystem für ein Gerät, wie in [Kapitel 7](07-technik-und-roadmap.md) beschrieben.
- **Updates in der Oberfläche:** wie bei Home Assistant. Jarv-OS merkt, wenn es ein neues Release gibt, und zeigt es in den Einstellungen in einem eigenen Bereich „Updates“ an, mit den Neuerungen und einem Knopf zum Aktualisieren.

### GitHub

- Mehr Screenshots und Bilder in README und Doku, dazu ein Logo.

### Mehrere Personen

- **Ein Jarv pro Person:** Für einen Haushalt bekommt jede Person ihren eigenen Jarv, auf einem eigenen Gerät oder als zweiter Container auf demselben. Später können sich zwei Jarvs austauschen, etwa für gemeinsame Aufgaben.

### Apps

- **Native Apps für iOS und Android** mit React Native/Expo, sobald die Web-Oberfläche eine solide Basis ist: auf iOS mit Liquid-Glass-Elementen, auf Android mit den nativen Material-Elementen. Die erste iOS-App (Koppeln per QR-Code, Chat, Aufgaben, Mitteilungen über den Hintergrundabruf, Installation über SideStore) liegt in der Git-Geschichte und kann als Ausgangspunkt dienen.

### Verbindungen

- **Home Assistant als Konnektor:** Jarv-OS meldet sich in Home Assistant als Benachrichtigungsziel an, wie ein Handy. Sofort gemeldet wird nur, was Home Assistant ausdrücklich an Jarv schickt (eigene Automationen, Alarme, Hinweise); einzelne Zustände kommen nicht durch, und niemand wählt Entitäten aus. Wünsche wie „sag mir, wenn die Waschmaschine fertig ist“ setzt Jarv als kleine Automation in Home Assistant um, die dann an Jarv meldet. Steuern läuft über die Werkzeuge des Konnektors oder den MCP-Server von Home Assistant.
- Gesundheitsdaten: Apple Health und Google Health Connect, ebenfalls per Knopf verbunden, soweit die Anbieter das zulassen.
