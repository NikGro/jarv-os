/**
 * Zustand der Verbindung zum Projekt-Server. `off`: keiner eingerichtet; `connecting`:
 * Verbindung wird aufgebaut; `online`: Apps erreichen das Gerät von unterwegs;
 * `offline`: nicht erreichbar, ein neuer Versuch folgt.
 */
export type RemoteState = 'off' | 'connecting' | 'online' | 'offline';

export interface RemoteStatus {
  state: RemoteState;
  /** Adresse des Projekt-Servers, falls eingerichtet. */
  relay: string | null;
  /** Kennung dieses Geräts beim Projekt-Server. */
  deviceId: string;
}

/** Eine Einladung zum Koppeln einer App, als Link für den QR-Code. */
export interface PairingInvite {
  link: string;
  expiresAt: string;
}
