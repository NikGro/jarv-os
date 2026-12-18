import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  LoginRequest,
  PairRequest,
  RegisterRequest,
  SESSION_COOKIE,
  TOKEN_PROTOCOL_PREFIX,
  type AuthStatus,
  type LoginResponse,
} from '@jarvos/schema';
import { AccessError, ThrottledError, type Access, type Device, type Session } from './access.js';

export const AUTH_PATH = '/auth';
const MAX_BODY = 4096;
/** Browser-Sitzungen halten ein gutes Jahr; der Core lässt sie nach 90 Tagen ohne Nutzung verfallen. */
const COOKIE_MAX_AGE = 400 * 24 * 60 * 60;

function cookies(request: IncomingMessage): Map<string, string> {
  const result = new Map<string, string>();
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0) result.set(part.slice(0, index).trim(), part.slice(index + 1).trim());
  }
  return result;
}

/**
 * Cookies schickt der Browser bei jeder Anfrage mit, auch wenn eine fremde Seite sie
 * auslöst. Darum gelten sie nur, wenn die Anfrage von der eigenen Oberfläche kommt.
 */
function sameOrigin(request: IncomingMessage): boolean {
  const origin = request.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.host;
  } catch {
    return false;
  }
}

/** Das Token einer Anfrage: Cookie im Browser, sonst `Authorization: Bearer` oder Unterprotokoll. */
export function requestToken(request: IncomingMessage): string | undefined {
  const bearer = /^Bearer\s+(\S+)$/i.exec(request.headers.authorization ?? '')?.[1];
  if (bearer) return bearer;
  const protocol = (request.headers['sec-websocket-protocol'] ?? '')
    .split(',')
    .map((p) => p.trim())
    .find((p) => p.startsWith(TOKEN_PROTOCOL_PREFIX));
  if (protocol) return protocol.slice(TOKEN_PROTOCOL_PREFIX.length);
  const cookie = cookies(request).get(SESSION_COOKIE);
  return cookie && sameOrigin(request) ? cookie : undefined;
}

/** Die Sitzung, zu der eine Anfrage gehört, oder `undefined`. */
export function authenticate(access: Access, request: IncomingMessage): Session | undefined {
  return access.authenticate(requestToken(request));
}

/** Ein lesbarer Name für die Liste der Sitzungen, z. B. „Firefox · Linux“. */
export function deviceName(userAgent: string | undefined): string {
  const ua = userAgent ?? '';
  const browser =
    [
      ['Edge', /Edg\//],
      ['Firefox', /Firefox\//],
      ['Chrome', /Chrome\//],
      ['Safari', /Safari\//],
    ].find(([, pattern]) => (pattern as RegExp).test(ua))?.[0] ?? 'Browser';
  const system =
    [
      ['iPhone', /iPhone/],
      ['iPad', /iPad/],
      ['Android', /Android/],
      ['Windows', /Windows/],
      ['macOS', /Mac OS X/],
      ['Linux', /Linux/],
    ].find(([, pattern]) => (pattern as RegExp).test(ua))?.[0] ?? null;
  return system ? `${String(browser)} · ${String(system)}` : String(browser);
}

function secure(request: IncomingMessage): boolean {
  return (
    ('encrypted' in request.socket && request.socket.encrypted === true) ||
    request.headers['x-forwarded-proto'] === 'https'
  );
}

function sessionCookie(request: IncomingMessage, token: string, maxAge: number): string {
  const parts = [
    `${SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${String(maxAge)}`,
  ];
  if (secure(request)) parts.push('Secure');
  return parts.join('; ');
}

function send(
  response: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...headers,
  });
  response.end(JSON.stringify(body));
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  if (!request.headers['content-type']?.startsWith('application/json')) {
    throw new AccessError('Erwartet wird JSON.');
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new AccessError('Anfrage zu groß.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new AccessError('Ungültiges JSON.');
  }
}

/**
 * Meldet ein Gerät an: Browser bekommen das Token als Cookie, Apps im Antworttext.
 * `setup` legt das erste Konto an, `register` eines über einen Einladungslink.
 */
async function signIn(
  access: Access,
  request: IncomingMessage,
  response: ServerResponse,
  mode: 'setup' | 'login' | 'register',
): Promise<void> {
  const body = await readJson(request);
  const parsed = LoginRequest.safeParse(body);
  if (!parsed.success) {
    throw new AccessError(
      parsed.error.issues.some((issue) => issue.path[0] === 'username')
        ? (parsed.error.issues[0]?.message ?? 'Ungültige Anfrage.')
        : 'Ungültige Anfrage.',
    );
  }
  const { username, password, kind, name } = parsed.data;
  const device: Device = { kind, name: name ?? deviceName(request.headers['user-agent']) };
  const address = request.socket.remoteAddress ?? '';
  let token: string;
  if (mode === 'setup') {
    token = await access.setup(username, password, device);
  } else if (mode === 'register') {
    const invite = RegisterRequest.safeParse(body);
    if (!invite.success) throw new AccessError('Ungültige Anfrage.');
    token = await access.register(invite.data.invite, username, password, device, address);
  } else {
    token = await access.login(username, password, device, address);
  }
  if (kind === 'app') {
    send(response, 200, { token } satisfies LoginResponse);
    return;
  }
  send(response, 200, {} satisfies LoginResponse, {
    'set-cookie': sessionCookie(request, token, COOKIE_MAX_AGE),
  });
}

/**
 * Beantwortet `/auth/*`: Zustand, Einrichtung beim ersten Start, Anmelden und Abmelden.
 * Gibt `false` zurück, wenn die Anfrage nicht hierher gehört.
 */
export function handleAuth(
  access: Access,
  request: IncomingMessage,
  response: ServerResponse,
): boolean {
  const path = new URL(request.url ?? '/', 'http://jarvos').pathname;
  if (!path.startsWith(`${AUTH_PATH}/`)) return false;
  const route = `${request.method ?? 'GET'} ${path.slice(AUTH_PATH.length)}`;

  void (async () => {
    try {
      if (route !== 'GET /status' && !sameOrigin(request)) {
        send(response, 403, { error: 'Fremde Herkunft.' });
        return;
      }
      switch (route) {
        case 'GET /status':
          send(response, 200, {
            configured: access.configured,
            authenticated: authenticate(access, request) !== undefined,
          } satisfies AuthStatus);
          return;
        case 'POST /setup':
          await signIn(access, request, response, 'setup');
          return;
        case 'POST /login':
          await signIn(access, request, response, 'login');
          return;
        case 'POST /register':
          await signIn(access, request, response, 'register');
          return;
        case 'POST /pair': {
          const parsed = PairRequest.safeParse(await readJson(request));
          if (!parsed.success) throw new AccessError('Ungültige Anfrage.');
          const { code, name } = parsed.data;
          const token = access.pair(code, name, request.socket.remoteAddress ?? '');
          send(response, 200, { token } satisfies LoginResponse);
          return;
        }
        case 'POST /logout': {
          const session = authenticate(access, request);
          if (session) access.revoke(session.id, session.accountId);
          send(response, 200, {}, { 'set-cookie': sessionCookie(request, '', 0) });
          return;
        }
        default:
          send(response, 404, { error: 'Unbekannt.' });
      }
    } catch (error) {
      if (error instanceof ThrottledError) {
        send(response, 429, { error: error.message }, { 'retry-after': String(error.retryAfter) });
      } else if (error instanceof AccessError) {
        send(response, 400, { error: error.message });
      } else {
        console.error('Anmeldung fehlgeschlagen', error);
        send(response, 500, { error: 'Interner Fehler' });
      }
    }
  })();
  return true;
}
