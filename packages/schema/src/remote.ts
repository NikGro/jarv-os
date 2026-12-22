/**
 * Zustand der Verbindung zum Projekt-Server. `off`: keiner eingerichtet; `connecting`:
 * Verbindung wird aufgebaut; `online`: die App erreicht das Gerät von unterwegs;
 * `offline`: nicht erreichbar, ein neuer Versuch folgt.
 */
export type RemoteState = 'off' | 'connecting' | 'online' | 'offline';

export interface RemoteStatus {
  state: RemoteState;
  /** Link für den QR-Code der App; `null`, wenn sie das Gerät auf keinem Weg erreichen kann. */
  link: string | null;
}
