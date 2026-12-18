# Auf Halde

Code, der für spätere Vorhaben schon geschrieben ist, aber gerade nicht gebraucht wird. Er liegt hier, damit man ihn nicht aus der Git-Geschichte holen oder neu schreiben muss, wenn das Vorhaben an der Reihe ist (siehe [Zukunft](../docs/09-ideen.md#zukunft)).

**Wichtig:** Nichts hier wird gebaut, geprüft oder getestet. pnpm, TypeScript, ESLint, Prettier, Vitest und die Doku-Prüfung lassen den Ordner aus. Der Code zeigt den Stand, an dem er beiseitegelegt wurde, und passt nicht mehr zwangsläufig zum übrigen Repository.

## Was hier liegt

| Pfad | Was es ist | Für |
|------|-----------|-----|
| `apps/mobile/` | Die iOS-App (React Native/Expo): Koppeln per QR-Code, Chat, Aufgaben, Mitteilungen über den Hintergrundabruf | [Apps](../docs/09-ideen.md#apps) |
| `.github/workflows/ios.yml`, `scripts/sidestore_source.py` | Build der unsignierten `Jarv-OS.ipa` und die SideStore-Quelle für Releases | Apps |
| `relay/` | Der Projekt-Server: reicht Ende-zu-Ende-verschlüsselte Nachrichten zwischen Apps und Jarv-OS-Geräten weiter (ein Container mit Caddy) | [Zentraler Server](../docs/09-ideen.md#zentraler-server-und-website) |
| `packages/tunnel/` | Schlüssel, Handschlag (X25519), Verschlüsselung und Protokoll zwischen App, Projekt-Server und Gerät; dazu das Format der Kopplungslinks | App und zentraler Server |
| `packages/schema/src/remote.ts` | Typen für den Zustand der Verbindung zum Projekt-Server und für Kopplungslinks | App und zentraler Server |
| `core/src/remote.ts` | `RemoteLink`: die ausgehende Verbindung des Cores zum Projekt-Server, die Tunnel der Apps auf den lokalen Sync weiterleitet | App und zentraler Server |
| `web/src/pairing/PairingSettings.tsx` | Der Einstellungsbereich „Apps koppeln“ mit QR-Code | App |
| `packages/i18n/locales/` | Die Texte der App (`mobile.*`) und von „Apps koppeln“ (`settings.pairing.*`) | App |
| `anbindung.patch` | Alles, was diese Teile im übrigen Code angebunden hat (siehe unten) | alles oben |

## Wieder einbauen

Die Teile, die nur hier liegen, verschiebt man zurück an ihren alten Ort (`parked/<pfad>` → `<pfad>`). Die Anbindung im übrigen Code steht in `anbindung.patch`; sie lässt sich mit `git apply --3way parked/anbindung.patch` versuchen und sonst von Hand übernehmen:

- **Core:** `RemoteLink` in `main.ts` anlegen, starten und beim Beenden schließen, sein Änderungssignal als Sync-Thema `remote`; die RPC-Methoden `remote.status` und `remote.invite` in `rpc.ts`; Kopplungscodes in `access.ts` (`createPairingCode`, `pair`) und der Endpunkt `POST /auth/pair` in `auth.ts`; `JARVOS_RELAY_URL` in `config.ts`.
- **Schema:** `PairRequest` in `access.ts`, die beiden RPC-Methoden und das Thema `remote` in `rpc.ts`, der Export von `remote.ts`.
- **Web:** der Bereich „Apps koppeln“ in `views/Settings.tsx`. `PairingSettings` brauchte dazu `isLoopback(hostname)` aus `lib/qr.ts` (`localhost`, `[::1]` und `127.*` erreicht ein Handy nicht).
- **Werkzeuge und Betrieb:** `relay` und `apps/*` in `pnpm-workspace.yaml` und `vitest.config.ts`, die Ausnahmen für Metro in `eslint.config.js`, `dev:relay` und `dev:mobile` in `package.json`, die Stufe `relay` im `Dockerfile`, `JARVOS_RELAY_URL` in `compose.yaml` und die Prüfung „Gerät meldet sich beim Projekt-Server an“ in `.github/workflows/checks.yml`.

Die Anmeldung mit Token für Apps (`kind: 'app'` beim Anmelden, `Authorization: Bearer`) ist im Core geblieben; sie ist nicht an die Kopplung gebunden.
