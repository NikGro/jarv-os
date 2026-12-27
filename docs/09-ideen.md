# 9 · Ideen und nächste Schritte

Die Sammelliste für alles, was gewünscht, aber noch nicht umgesetzt ist. **Jetzt** steht, was als Nächstes konkret umgesetzt wird; **Zukunft** sammelt, was später kommt, etwa rund um eine Veröffentlichung. Was umgesetzt ist, verschwindet von der Liste und steht im betroffenen Kapitel. Grundsatzfragen ohne Entscheidung stehen in [Kapitel 8](08-offene-fragen.md).

## Jetzt

- **Senden/Abbrechen im Textfeld:** Der Knopf sitzt nicht richtig; Position korrigieren.
- **Dateien im Chat:** Ein Plus-Knopf zum Hochladen und ein Chat-UI-Element, über das der Agent Dateien anfordern kann.
- **Nicht vorschnell pausieren:** Schutz dagegen, dass der Agent eine Aufgabe pausiert, nur weil er im ersten Anlauf keine Lösung findet.
- **Zeit seit der letzten Interaktion:** An den Agenten übergeben, damit er nach ein paar Stunden Pause angepasst reagiert.
- **Textüberlauf im Tresor:** Text läuft rechts über den Container hinaus.
- **Auf Nachrichten antworten:** Ein Antworten-Knopf an eigenen Nachrichten und an denen von Jarv, um sich gezielt auf eine davon zu beziehen.
- **Performance der App verbessern:** Die App soll spürbar schneller und flüssiger werden.
- **Allgemeines Code-Review und Fehlersuche:** Den aktuellen Stand auf Fehler, Sicherheitslücken, mögliche Datenverluste und Regressionen prüfen. Besonders auf das Zusammenspiel von Core, Arbeitsplatz, Weboberfläche und iPhone-App achten. Befunde nach Schwere priorisieren, Fehler reproduzieren und die Korrekturen mit Regressionstests absichern.
- **Schlafendes Wesen in der Browser-Ansicht entfernen:** Das Wesen, das dort schläft, solange der Browser nicht in Benutzung ist, kann raus.
- **Proportionen des schlafenden Wesens:** Es wirkt etwas zusammengedrückt.
- **Stimmen anhören:** Es gibt nur noch „Warm“ und „Klar“, beide aus den natürlichsten Piper-Modellen. Ob sie freundlich genug klingen, muss ein Mensch entscheiden; sonst eine andere Sprachausgabe suchen.
- **ChatGPT und Gemini mit echten Konten erproben:** Die Anmeldung und die Läufe sind bisher nur mit nachgestellten Antworten getestet.
- **iPhone-App im Alltag ausprobieren:** Kommt das Eingabefeld nach längerer Pause und nach einer anderen App mit Tastatur sofort wieder richtig, und reichen die Mitteilungen ohne Entwicklerkonto?

## Zukunft

### Zentraler Server und Website

- **Webhooks aus dem Internet:** Jarv-OS hält eine ausgehende Verbindung zum zentralen Server offen, und der Server reicht Aufrufe an die Webhook-Adresse durch. So braucht niemand eine Portfreigabe oder einen Tunnel. Das gilt nur für Webhooks: Konnektoren bleiben bei der minütlichen Abfrage, weil nicht alle Anbieter Push können und Google und Microsoft auch mit Push regelmäßiges Abgleichen verlangen.
- **Eigene Adresse je Gerät:** Auf Wunsch bekommt jedes Jarv-OS eine zufällige Unterdomain und ist darüber aus jedem Browser und in der App erreichbar. Das Zertifikat und sein Schlüssel liegen auf dem Gerät; der Server liest nur den Namen (SNI) und reicht die Verbindung verschlüsselt durch, wie Nabu Casa es bei Home Assistant macht. Die Anmeldung steht damit im Internet und braucht einen zweiten Faktor, etwa Passkeys. Der Server muss Port 443 selbst annehmen, also ein kleiner Mietserver statt der Synology; Website, Weiterleitung und Katalog teilen ihn sich.
- **Website** auf diesem Server: eine große Landingpage, Impressum und Datenschutzerklärung (vor jeder Veröffentlichung nötig, siehe [Kapitel 8](08-offene-fragen.md)).
- **Grundverbrauch auf der Website:** Für jeden KI-Anbieter zeigt die Website, wie viel Prozent vom Wochenkontingent des günstigsten Abos Jarv-OS im Leerlauf durchschnittlich verbraucht (Wächter, stündliche Eigeninitiative), ohne dass man mit Jarv spricht. Gemessen auf einer Testinstallation und bei neuen Versionen aktualisiert.
- **Installieren aus dem Browser:** ohne etwas herunterzuladen entweder einen Installations-Stick flashen, der Jarv-OS auf dem Gerät installiert, in das man ihn steckt, oder Jarv-OS direkt auf eine SD-Karte für einen Raspberry Pi schreiben. Vorher prüfen, was Browser dafür erlauben: Direkt auf USB-Sticks und SD-Karten schreiben können sie heute nicht ohne Weiteres.
- **Fertige VM-Abbilder** zum Herunterladen, mit passenden Einstellungen für den Virtual Machine Manager von Synology und andere Hypervisoren.
- **Empfohlene Geräte** für Jarv-OS, gern mit Affiliate-Links, die das Projekt mitfinanzieren.
- **Spenden:** ein kleiner Bereich mit den laufenden Kosten und einem Spendenziel.

### GitHub

- Mehr Screenshots und Bilder in README und Doku.

### Mehrere Personen

- **Ein Jarv pro Person:** Für einen Haushalt bekommt jede Person ihren eigenen Jarv, auf einem eigenen Gerät oder als zweiter Container auf demselben. Später können sich zwei Jarvs austauschen, etwa für gemeinsame Aufgaben.

### Apps

- **iPhone-App, Oberfläche liegt auf dem iPhone:** Die App lädt die Oberfläche nicht mehr bei jedem Öffnen über die Verbindung, sondern startet sofort aus einer lokalen Kopie und holt nur die Inhalte. Die Kopie stammt vom Gerät und wird nach jedem System-Update im Hintergrund erneuert. So bleibt es bei einer Oberfläche für alles, und App und System passen weiter zusammen. Ohne Verbindung zeigt sie den zuletzt geladenen Chat, lesbar und klar als „nicht verbunden“ gekennzeichnet; diese Inhalte liegen geschützt auf dem iPhone und verschwinden beim Entkoppeln. Anmeldung und Einstellungen überstehen den Umstieg.
- **iPhone-App mit nativen iOS-Elementen:** Alles rund um den Inhalt kommt von iOS selbst, ab iOS 26 automatisch mit Liquid Glass, auf älteren Versionen im normalen Stil des Systems:
  - Menüleiste unten mit gleitender Auswahl; sie bleibt bei offener Tastatur unten
  - Kopfzeile mit Titel, Zurück und den Knöpfen für Gespräche und Aufgaben
  - Eingabefeld mit Senden, Stopp und Diktat, direkt an der Tastatur
  - Seitenblätter, Menüs, Rückfragen, Teilen, Kontextmenü beim langen Drücken, Haptik

  Der Inhalt selbst bleibt die Web-Oberfläche: Chatverlauf, UI-Bausteine, Wesen, Einstellungen, Arbeitsplatz. So gibt es weiter nur eine Oberfläche zu pflegen, und neue Funktionen kommen mit dem System-Update auch in der App an. Die Web-Oberfläche blendet in der App die Teile aus, die nativ da sind; App und Web tauschen darüber eine kleine, feste Schnittstelle aus. Passt die Version der App nicht dazu, zeigt die Web-Oberfläche ihre eigenen Teile. Liquid Glass braucht das SDK von iOS 26, also vorher den Bau in `ios.yml` darauf prüfen. Im Browser gilt weiter die eigene Menüleiste mit gleitender Auswahl. Kommt erst, wenn die Web-Oberfläche rund ist.
- **Sofortige Mitteilungen auf dem iPhone:** Zuverlässig geht es nur über Apple-Pushes. Dafür braucht es ein bezahltes Entwicklerkonto und den Projekt-Server als Absender, der nur „neue Nachricht“ ohne Inhalt schickt.
- **Mehr Natives in der iPhone-App:** Widgets, Live Activities und Teilen-Menü.
- **Android-App** als dieselbe Hülle um die Web-GUI.

### Verbindungen

- **Home Assistant als Konnektor:** Jarv-OS meldet sich in Home Assistant als Benachrichtigungsziel an, wie ein Handy. Sofort gemeldet wird nur, was Home Assistant ausdrücklich an Jarv schickt (eigene Automationen, Alarme, Hinweise); einzelne Zustände kommen nicht durch, und niemand wählt Entitäten aus. Wünsche wie „sag mir, wenn die Waschmaschine fertig ist“ setzt Jarv als kleine Automation in Home Assistant um, die dann an Jarv meldet. Steuern läuft über die Werkzeuge des Konnektors oder den MCP-Server von Home Assistant.
- Gesundheitsdaten: Apple Health und Google Health Connect, ebenfalls per Knopf verbunden, soweit die Anbieter das zulassen.
