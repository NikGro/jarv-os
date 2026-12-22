# 9 · Ideen und nächste Schritte

Die Sammelliste für alles, was gewünscht, aber noch nicht umgesetzt ist. **Jetzt** steht, was als Nächstes konkret umgesetzt wird; **Zukunft** sammelt, was später kommt, etwa rund um eine Veröffentlichung. Was umgesetzt ist, verschwindet von der Liste und steht im betroffenen Kapitel. Grundsatzfragen ohne Entscheidung stehen in [Kapitel 8](08-offene-fragen.md).

## Jetzt

- **Stimmen anhören:** Es gibt nur noch „Warm“ und „Klar“, beide aus den natürlichsten Piper-Modellen. Ob sie freundlich genug klingen, muss ein Mensch entscheiden; sonst eine andere Sprachausgabe suchen.
- **ChatGPT und Gemini mit echten Konten erproben:** Die Anmeldung und die Läufe sind bisher nur mit nachgestellten Antworten getestet.
- **Name des Ereignis-Wächters:** Gesucht ist ein schönerer Name, etwa „Herzschlag“.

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
