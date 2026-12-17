import { z } from 'zod';

/** Mindestlänge des Passworts für die Oberfläche und die Apps. */
export const PASSWORD_MIN_LENGTH = 8;

/** Name des Cookies, das die Sitzung im Browser trägt. */
export const SESSION_COOKIE = 'jarvos_session';

/** Schließcode, mit dem der Core eine Verbindung ohne gültige Sitzung beendet. */
export const UNAUTHORIZED_CLOSE_CODE = 4401;

/** Pfad des Syncs (WebSocket). */
export const SYNC_PATH = '/sync';

/** Unterprotokoll des Syncs; Apps hängen ihr Token als `jarvos.token.<token>` an. */
export const SYNC_PROTOCOL = 'jarvos';
export const TOKEN_PROTOCOL_PREFIX = 'jarvos.token.';

/** Browser bekommen ein Cookie, Apps ein Token, das sie selbst aufbewahren. */
export const SessionKind = z.enum(['browser', 'app']);
export type SessionKind = z.infer<typeof SessionKind>;

const Password = z.string().min(1).max(200);

/** Anfrage an `/auth/setup` und `/auth/login`. */
export const LoginRequest = z.object({
  password: Password,
  kind: SessionKind.default('browser'),
  /** Gerätename für die Liste der Sitzungen; ohne leitet der Core ihn aus dem Browser ab. */
  name: z.string().trim().min(1).max(80).optional(),
});
export type LoginRequest = z.input<typeof LoginRequest>;

/** Anfrage an `/auth/pair`: Eine App tauscht den Code aus dem QR-Code gegen ein Token. */
export const PairRequest = z.object({
  code: z.string().min(1).max(200),
  name: z.string().trim().min(1).max(80),
});
export type PairRequest = z.input<typeof PairRequest>;

/** Antwort von `/auth/status`. */
export interface AuthStatus {
  /** Ob schon ein Passwort festgelegt wurde. */
  configured: boolean;
  /** Ob diese Anfrage zu einer gültigen Sitzung gehört. */
  authenticated: boolean;
}

/** Antwort von `/auth/setup` und `/auth/login`; das Token nur für Apps. */
export interface LoginResponse {
  token?: string;
}

/** Eine angemeldete Sitzung, wie sie die Einstellungen zeigen. */
export interface SessionInfo {
  id: string;
  kind: SessionKind;
  name: string;
  createdAt: string;
  lastUsedAt: string;
  /** Die Sitzung, über die gerade gefragt wird. */
  current: boolean;
}
