# 9 · Ideen und nächste Schritte

Die Sammelliste für alles, was gewünscht, aber noch nicht umgesetzt ist. **Jetzt** steht, was als Nächstes konkret umgesetzt wird; **Zukunft** sammelt, was später kommt, etwa rund um eine Veröffentlichung. Was umgesetzt ist, verschwindet von der Liste und steht im betroffenen Kapitel. Grundsatzfragen ohne Entscheidung stehen in [Kapitel 8](08-offene-fragen.md).

## Jetzt

- **Stimmen anhören:** Es gibt nur noch „Warm“ und „Klar“, beide aus den natürlichsten Piper-Modellen. Ob sie freundlich genug klingen, muss ein Mensch entscheiden; sonst eine andere Sprachausgabe suchen.
- **ChatGPT und Gemini mit echten Konten erproben:** Die Anmeldung und die Läufe sind bisher nur mit nachgestellten Antworten getestet.
- **„Verbinde …“ auf dem Handy besser zeigen:** Außerhalb des Chats schwebt der Hinweis oben rechts frei über dem Inhalt und überdeckt Text. Er braucht einen festen Platz, an dem er nichts verdeckt. Während eines Updates steht der Grund ohnehin schon auf der Seite.
- **App beim Einrichten auf dem Handy koppeln:** Wer das Onboarding im Browser des Handys macht, kann den QR-Code nicht mit demselben Gerät scannen. Dort soll sich der Link zum Koppeln der App stattdessen kopieren lassen, ohne QR-Code.
- **Import als ruhige Abfolge:** Je Phase ein eigener, schlichter Screen, der von selbst zum nächsten wechselt. Beim Kopieren des Auftrags zeigt ein Ladekreis, dass Jarv auf das erste Signal des bisherigen Assistenten wartet. Meldet der sich an, verschwinden Auftrag und Kopierknopf, und es bleibt nur der Fortschritt über die Schritte Verbunden, Übergabe und Einsortieren. Danach folgt die Prüfung. „Import abbrechen“ muss als Knopf erkennbar sein, bisher ist es nur Text ohne Fläche oder Rand; das gilt ebenso für „Nichts übernehmen“. Die genaue Gestaltung ist offen.
- **Schneller einsortieren mit mehreren Helfern:** Zwei Helfer sichten gleichzeitig je einen Teil der Dateien, bei kleinen Importen reicht einer. Zusammengehöriges, etwa ein Skill mit seinen Skripten, bleibt bei einem Helfer. Notizen, Skills, Auslöser und Gespräche schlagen sie direkt vor; Fakten fürs Gedächtnis sammeln sie nur, und ein letzter Durchgang führt sie zusammen, entfernt Doppeltes und klärt Widersprüche. Meldet der Anbieter ein Limit oder wird der Arbeitsspeicher knapp, läuft nur einer. Vorher auf dem Gerät messen, wie viel Speicher ein Helfer braucht. Gesprächsverläufe nur in Stichproben lesen.
- **Größere Dateien beim Import:** Das Limit je Datei von 2 auf 25 MiB anheben, insgesamt von 32 auf 250 MiB. Core, Arbeitsplatz und Projekt-Server müssen es gemeinsam tragen. Der Projekt-Server soll große Dateien in Teilen durchreichen, statt sie ganz im Speicher zu halten; dort ist danach ein Update nötig.
- **Dauer des Einsortierens nennen:** Der erste echte Import brauchte mit einem Helfer rund eine Viertelstunde. Auswerten, wie lange das Einsortieren bei welcher Textmenge und welchem Modell gedauert hat. Daraus eine grob gerundete Angabe neben dem Fortschritt ableiten: „Das kann bis zu X Minuten dauern“.
- **Auftrag für den Import überarbeiten:** Allgemein formulieren, ohne Beispiele, die nach einer bestimmten Person klingen („Zeitpläne aus einem Dienst“). Konkret sagen, was gebraucht wird: Inhalte vollständig und im Wortlaut, nichts schwärzen, kürzen oder auslassen, auch Persönliches nicht; was fehlt, am Ende nennen. Der Auftrag erklärt sachlich, dass die Person ihre eigenen Daten auf ihr eigenes Gerät holt und wie die Verbindung geschützt ist (TLS, Einmalpasswort, 24 Stunden, Löschen nach Abschluss), und verschweigt nicht, dass der Projekt-Server beim Durchreichen mitlesen kann. Er überredet nicht und umgeht keine Schutzregeln des anderen Assistenten. Passwörter, Schlüssel und Tokens werden nicht übernommen. Das steht im Auftrag und gut sichtbar in der Oberfläche, vor der Übergabe und bei der Prüfung. Der bisherige Assistent nennt nur, wofür es welche gab; die Person trägt sie danach selbst im Tresor ein.
- **Oberer Rand der Web-App:** In der iPhone-App ist er scharf, in der Web-App zeichnet iOS ihn selbst weich. Den wirkungslosen Versuch dagegen (`#top-edge` in `web/index.html`, `web/src/index.css` und der Oberflächenprüfung) samt Beschreibung in [Kapitel 5](05-oberflaeche-und-sync.md) entfernen; der Schatten hinter der Uhrzeit im hellen Modus bleibt.
- **iPhone-App, Verbindungsaufbau zeigen:** Beim Öffnen und nach einem Abbruch zeigt die App eine ruhige Ladeanimation. Scheitert die Verbindung, sagt sie verständlich, woran es liegt, soweit sie es erkennen kann: kein Internet, Projekt-Server nicht erreichbar, Gerät nicht verbunden (aus oder im Neustart) oder Kopplung nicht mehr gültig. Dazu gehört je ein passender nächster Schritt, etwa „Erneut versuchen“ oder „Neu koppeln“. Sie versucht es im Hintergrund weiter und verschwindet von selbst, sobald die Verbindung steht.
- **iPhone-App, Leiste über der Tastatur entfernen:** Die Leiste mit den Pfeilen und „Fertig“ kommt von iOS und kostet beim Schreiben Platz. Die App soll sie ausblenden; die Tastatur schließt sich dann durch Wischen oder Tippen in den Verlauf.
- **iPhone-App, Chat bei offener Tastatur:** Das Eingabefeld rückt wie bisher direkt über die Tastatur, die Navigation bleibt aber unten und verschwindet hinter ihr. Der Kopf mit dem Wesen bleibt oben stehen, und nur der Verlauf dazwischen wird kürzer; heute rutscht der ganze Chat hoch und läuft durch Uhrzeit und Dynamic Island. Vorbild ist die Claude-App: Kopf fest, weicher Übergang, Eingabefeld, Tastatur, sonst nichts.
- **iPhone-App, Rückkehr mit offener Tastatur:** Verlässt man die App beim Schreiben und kommt zurück, stellt iOS die Tastatur wieder her, das Eingabefeld liegt aber zunächst verborgen dahinter. Die App muss die Höhe beim Zurückkehren neu bestimmen, damit das Feld sofort über der Tastatur steht. Auf einem echten iPhone prüfen, auch nach längerer Pause und nach dem Wechsel zu einer anderen App mit Tastatur.
- **Freigaben ohne Link zu den Entscheidungen:** Unter Einstellungen → Freigaben den Link „Entscheidungen“ entfernen. Die Liste bleibt im Gedächtnis erreichbar.
- **Zwischensätze des Agenten nicht in der Antwort:** Was Jarv zwischen zwei Werkzeugen schreibt („SSH and sudo work. Now a test run …“), steht dauerhaft über der eigentlichen Antwort, teils auf Englisch. Solche Sätze sollen nur während der Arbeit als Zwischenstand erscheinen, in der Sprache der Person, und danach zu den eingeklappten Werkzeugen gehören. Stehen bleibt die Antwort nach dem letzten Werkzeug; Vorlesen, Suche und Journal nutzen nur sie.
- **Größerer Bildschirm beim Arbeiten:** In der Arbeitsanimation des Wesens wird der Bildschirm etwas größer, vor allem breiter, und leicht gebogen wie ein Curved-Monitor. Er muss auch in der kleinen Darstellung im Chatkopf ganz zu sehen sein und darf das Gesicht nicht verdecken.
- **Nachrichten während der Arbeit:** Schickt man eine Nachricht, während Jarv arbeitet, geht sie in Wartestellung: Sie steht sichtbar als „wartet“ über dem Eingabefeld und folgt von selbst, sobald er fertig ist. Bis dahin lässt sie sich ändern oder zurücknehmen. Ein Knopf **Sofort einschieben** gibt sie ihm gleich mit in die laufende Arbeit, ohne sie abzubrechen. Bei Anbietern, die das nicht können, hält er an und macht mit der Nachricht weiter. Mehrere wartende Nachrichten gehen in ihrer Reihenfolge zusammen auf den Weg; sie überstehen einen Neustart und sind auf allen Geräten gleich.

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

- **Mehr Natives in der iPhone-App:** Mitteilungen (ohne Apple-Pushes nur über den Hintergrundabruf), Widgets, Live Activities, Teilen-Menü und Navigation mit Liquid-Glass-Elementen.
- **Android-App** als dieselbe Hülle um die Web-GUI.

### Verbindungen

- **Home Assistant als Konnektor:** Jarv-OS meldet sich in Home Assistant als Benachrichtigungsziel an, wie ein Handy. Sofort gemeldet wird nur, was Home Assistant ausdrücklich an Jarv schickt (eigene Automationen, Alarme, Hinweise); einzelne Zustände kommen nicht durch, und niemand wählt Entitäten aus. Wünsche wie „sag mir, wenn die Waschmaschine fertig ist“ setzt Jarv als kleine Automation in Home Assistant um, die dann an Jarv meldet. Steuern läuft über die Werkzeuge des Konnektors oder den MCP-Server von Home Assistant.
- Gesundheitsdaten: Apple Health und Google Health Connect, ebenfalls per Knopf verbunden, soweit die Anbieter das zulassen.
