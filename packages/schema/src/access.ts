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

/** Benutzername: klein geschrieben, ohne Leerzeichen, eindeutig auf dem Gerät. */
export const Username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9][a-z0-9._-]{1,31}$/,
    'Der Benutzername braucht 2 bis 32 Zeichen: Buchstaben a–z, Ziffern, Punkt, Binde- oder Unterstrich.',
  );
export type Username = z.infer<typeof Username>;

/** Ein Ort auf der Karte, z. B. die Wohnadresse. */
export const Place = z.object({
  /** Die Adresse, wie sie angezeigt wird. */
  label: z.string().trim().min(1).max(300),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});
export type Place = z.infer<typeof Place>;

/** Was eine Person über sich angibt. Alles ist freiwillig. */
export const Profile = z.object({
  firstName: z.string().trim().max(80).default(''),
  lastName: z.string().trim().max(80).default(''),
  /** Geburtstag als `YYYY-MM-DD`. */
  birthday: z.iso.date().nullable().default(null),
  home: Place.nullable().default(null),
});
export type Profile = z.output<typeof Profile>;

/**
 * Rolle eines Kontos. Administratoren legen Konten an, vergeben Rollen, verschicken
 * Einladungen und können Jarv-OS zurücksetzen; es gibt immer mindestens einen.
 */
export const Role = z.enum(['admin', 'user']);
export type Role = z.infer<typeof Role>;

/** Eine Person mit Konto, wie sie die Einstellungen zeigen. */
export interface Person {
  id: string;
  username: string;
  role: Role;
  profile: Profile;
  createdAt: string;
  /** Ob die Person das Onboarding abgeschlossen hat. */
  onboarded: boolean;
  /** Das Konto, über das gerade gefragt wird. */
  current: boolean;
}

/** Anzeigename einer Person: Vorname, sonst Benutzername. */
export function displayName({ username, profile }: Pick<Person, 'username' | 'profile'>): string {
  return profile.firstName || username;
}

/** Anfrage an `/auth/setup` und `/auth/login`. */
export const LoginRequest = z.object({
  username: Username,
  password: Password,
  kind: SessionKind.default('browser'),
  /** Gerätename für die Liste der Sitzungen; ohne leitet der Core ihn aus dem Browser ab. */
  name: z.string().trim().min(1).max(80).optional(),
});
export type LoginRequest = z.input<typeof LoginRequest>;

/** Anfrage an `/auth/register`: ein Konto über einen Einladungslink anlegen. */
export const RegisterRequest = LoginRequest.extend({ invite: z.string().min(1).max(200) });
export type RegisterRequest = z.input<typeof RegisterRequest>;

/** Pfad des Einladungslinks in der Web-GUI: `#/einladung/<code>`. */
export const INVITE_ROUTE = 'einladung';

/** Der Einladungslink für eine Adresse der Web-GUI, z. B. `http://10.0.0.5:8040`. */
export function inviteLink(origin: string, code: string): string {
  return `${origin}/#/${INVITE_ROUTE}/${encodeURIComponent(code)}`;
}

/** Eine Einladung für ein neues Konto; den Link baut {@link inviteLink}. */
export interface Invite {
  code: string;
  role: Role;
  expiresAt: string;
}

/** Pfad für den Bildschirm am Gerät; der Core antwortet nur auf Anfragen vom Gerät selbst. */
export const DEVICE_SCREEN_PATH = '/device';

/** Was der Bildschirm am Gerät zeigt. */
export interface DeviceScreen {
  /** Ob es schon ein Konto gibt; vorher führt der QR-Code zur Einrichtung. */
  configured: boolean;
  /** Adressen, unter denen sich Jarv-OS selbst erreicht hat, die beste zuerst. */
  addresses: string[];
  /** Einladung für ein Administratorkonto, falls man sich ausgesperrt hat. */
  invite: Invite | null;
}

/** Anfrage an `/auth/pair`: Eine App tauscht den Code aus dem QR-Code gegen ein Token. */
export const PairRequest = z.object({
  code: z.string().min(1).max(200),
  name: z.string().trim().min(1).max(80),
});
export type PairRequest = z.input<typeof PairRequest>;

/** Antwort von `/auth/status`. */
export interface AuthStatus {
  /** Ob es schon ein Konto gibt. Vorher ist nur die Einrichtung möglich. */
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
