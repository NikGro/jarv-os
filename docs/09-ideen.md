# 9 · Ideen und nächste Schritte

Die Sammelliste für alles, was gewünscht, aber noch nicht umgesetzt ist. **Jetzt** steht, was als Nächstes konkret umgesetzt wird; **Zukunft** sammelt, was später kommt, etwa rund um eine Veröffentlichung. Was umgesetzt ist, verschwindet von der Liste und steht im betroffenen Kapitel. Grundsatzfragen ohne Entscheidung stehen in [Kapitel 8](08-offene-fragen.md).

## Jetzt

- **Stimmen anhören:** Es gibt nur noch „Warm“ und „Klar“, beide aus den natürlichsten Piper-Modellen. Ob sie freundlich genug klingen, muss ein Mensch entscheiden; sonst eine andere Sprachausgabe suchen.
- **ChatGPT und Gemini mit echten Konten erproben:** Die Anmeldung und die Läufe sind bisher nur mit nachgestellten Antworten getestet.
- **iPhone-App, Verbindungsaufbau zeigen:** Ist der Projekt-Server nicht erreichbar, bleibt die App heute leer und zeigt nur den Hintergrund. Ursache: Stand die Verbindung einmal, blendet sie die Web-Ansicht dauerhaft ein (`loaded` in `ios/Sources/JarvApp.swift`), auch wenn darin nichts geladen ist. Hat iOS die Seite im Hintergrund verworfen oder scheitert das Laden, versucht es `WebView.swift` stumm jede Sekunde neu. Die Web-Ansicht darf erst erscheinen, wenn die Seite wirklich steht, und muss der Ladeansicht weichen, sobald sie leer ist. Beim Öffnen und nach einem Abbruch zeigt die App dann eine ruhige Ladeanimation. Scheitert die Verbindung, sagt sie verständlich, woran es liegt, soweit sie es erkennen kann: kein Internet, Projekt-Server nicht erreichbar, Gerät nicht verbunden (aus oder im Neustart) oder Kopplung nicht mehr gültig. Dazu gehört je ein passender nächster Schritt, etwa „Erneut versuchen“ oder „Neu koppeln“. Sie versucht es im Hintergrund weiter, und die Meldung verschwindet von selbst, sobald die Verbindung steht.
- **iPhone-App, Leiste über der Tastatur entfernen:** Die Leiste mit den Pfeilen und „Fertig“ kommt von iOS und kostet beim Schreiben Platz. Die App soll sie ausblenden; die Tastatur schließt sich dann durch Wischen oder Tippen in den Verlauf.
- **iPhone-App, Chat bei offener Tastatur:** Das Eingabefeld rückt wie bisher direkt über die Tastatur, die Navigation bleibt aber unten und verschwindet hinter ihr. Der Kopf mit dem Wesen bleibt oben stehen, und nur der Verlauf dazwischen wird kürzer; heute rutscht der ganze Chat hoch und läuft durch Uhrzeit und Dynamic Island. Vorbild ist die Claude-App: Kopf fest, weicher Übergang, Eingabefeld, Tastatur, sonst nichts.
- **iPhone-App, Rückkehr mit offener Tastatur:** Verlässt man die App beim Schreiben und kommt zurück, stellt iOS die Tastatur wieder her, das Eingabefeld liegt aber zunächst verborgen dahinter. Die App muss die Höhe beim Zurückkehren neu bestimmen, damit das Feld sofort über der Tastatur steht. Auf einem echten iPhone prüfen, auch nach längerer Pause und nach dem Wechsel zu einer anderen App mit Tastatur.
- **iPhone-App, Mitteilung bei neuer Nachricht:** Hat Jarv etwas geschrieben, während die App nicht offen ist, meldet sie es mit seinem Namen und einem kurzen Text; ein Tipp öffnet die Stelle im Chat. Das gilt für fertige Antworten und für alles, womit er sich von selbst meldet. **Ohne Apple-Entwicklerkonto** geht das nur mit lokalen Mitteilungen: kurz nach dem Verlassen der App, solange iOS sie noch laufen lässt, danach nur, wenn iOS den Hintergrundabruf zulässt, also verzögert und ohne Zusage. **Sofort und zuverlässig** geht es nur über Apple-Pushes; dafür braucht es ein bezahltes Entwicklerkonto und den Projekt-Server als Absender, der nur „neue Nachricht“ ohne Inhalt schickt. Umgesetzt wird zuerst die Fassung ohne Entwicklerkonto; ob sie reicht, zeigt der Alltag.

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
- **Mehr Natives in der iPhone-App:** Widgets, Live Activities und Teilen-Menü.
- **Android-App** als dieselbe Hülle um die Web-GUI.

### Verbindungen

- **Home Assistant als Konnektor:** Jarv-OS meldet sich in Home Assistant als Benachrichtigungsziel an, wie ein Handy. Sofort gemeldet wird nur, was Home Assistant ausdrücklich an Jarv schickt (eigene Automationen, Alarme, Hinweise); einzelne Zustände kommen nicht durch, und niemand wählt Entitäten aus. Wünsche wie „sag mir, wenn die Waschmaschine fertig ist“ setzt Jarv als kleine Automation in Home Assistant um, die dann an Jarv meldet. Steuern läuft über die Werkzeuge des Konnektors oder den MCP-Server von Home Assistant.
- Gesundheitsdaten: Apple Health und Google Health Connect, ebenfalls per Knopf verbunden, soweit die Anbieter das zulassen.
