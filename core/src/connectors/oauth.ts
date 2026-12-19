import { createHash, randomBytes } from 'node:crypto';
import { ConnectorError, requestJson, withQuery } from './http.js';
import type { Credentials } from './types.js';

/** Die App-Registrierungen beim Anbieter; ohne sie gibt es den Knopf nicht. */
export interface OAuthConfig {
  google?: { clientId: string; clientSecret: string };
  microsoft?: { clientId: string };
}

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const GOOGLE_SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/tasks',
];
const MICROSOFT = 'https://login.microsoftonline.com/common/oauth2/v2.0';
const MICROSOFT_SCOPES =
  'offline_access User.Read Mail.ReadWrite Calendars.ReadWrite Tasks.ReadWrite';

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  id_token?: string;
}

function credentials(token: TokenResponse, now: number, refreshToken = ''): Credentials {
  return {
    kind: 'oauth',
    accessToken: token.access_token,
    refreshToken: token.refresh_token ?? refreshToken,
    expiresAt: now + (token.expires_in - 60) * 1000,
  };
}

/** Die E-Mail-Adresse aus dem ID-Token, das direkt vom Anbieter kommt. */
function emailFromIdToken(idToken: string | undefined): string {
  const payload = idToken?.split('.')[1];
  if (!payload) return '';
  const { email } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
    email?: string;
  };
  return email ?? '';
}

/** Für die Anmeldung mit PKCE: ein zufälliger Prüfwert und sein Hash. */
export function pkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

export function googleAuthUrl(
  clientId: string,
  redirectUri: string,
  state: string,
  challenge: string,
): string {
  return withQuery(GOOGLE_AUTH, {
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GOOGLE_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
}

export async function googleExchange(
  config: NonNullable<OAuthConfig['google']>,
  code: string,
  redirectUri: string,
  verifier: string,
  now: number,
): Promise<{ account: string; credentials: Credentials }> {
  const token = await requestJson<TokenResponse>(GOOGLE_TOKEN, {
    method: 'POST',
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    }),
  });
  if (!token.refresh_token)
    throw new ConnectorError('Google hat keinen dauerhaften Zugang erteilt.');
  return { account: emailFromIdToken(token.id_token), credentials: credentials(token, now) };
}

export interface DeviceCode {
  userCode: string;
  verificationUri: string;
  /** Wartet, bis die Person die Anmeldung bestätigt hat. */
  done: Promise<{ account: string; credentials: Credentials }>;
}

/**
 * Anmeldung bei Microsoft mit Gerätecode: Die Person öffnet die Seite von Microsoft, gibt
 * den Code ein und bestätigt; Jarv-OS fragt solange nach, bis der Zugang da ist.
 */
export async function microsoftDeviceCode(
  config: NonNullable<OAuthConfig['microsoft']>,
  now: () => number,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<DeviceCode> {
  const start = await requestJson<{
    user_code: string;
    device_code: string;
    verification_uri: string;
    interval: number;
    expires_in: number;
  }>(`${MICROSOFT}/devicecode`, {
    method: 'POST',
    body: new URLSearchParams({ client_id: config.clientId, scope: MICROSOFT_SCOPES }),
  });
  const deadline = now() + start.expires_in * 1000;
  const done = (async () => {
    while (now() < deadline) {
      await wait(start.interval * 1000);
      try {
        const token = await requestJson<TokenResponse>(`${MICROSOFT}/token`, {
          method: 'POST',
          body: new URLSearchParams({
            client_id: config.clientId,
            grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
            device_code: start.device_code,
          }),
        });
        const me = await requestJson<{ mail?: string; userPrincipalName?: string }>(
          'https://graph.microsoft.com/v1.0/me',
          { token: token.access_token },
        );
        return {
          account: me.mail ?? me.userPrincipalName ?? '',
          credentials: credentials(token, now()),
        };
      } catch (error) {
        // Bis zur Bestätigung meldet Microsoft „authorization_pending“.
        if (
          !(error instanceof ConnectorError) ||
          !error.message.includes('authorization_pending')
        ) {
          throw error;
        }
      }
    }
    throw new ConnectorError('Die Anmeldung bei Microsoft ist abgelaufen.');
  })();
  return { userCode: start.user_code, verificationUri: start.verification_uri, done };
}

/** Holt mit dem dauerhaften Zugang einen frischen. */
export async function refresh(
  provider: 'google' | 'microsoft',
  config: OAuthConfig,
  refreshToken: string,
  now: number,
): Promise<Credentials> {
  const google = provider === 'google' ? config.google : undefined;
  const microsoft = provider === 'microsoft' ? config.microsoft : undefined;
  if (!google && !microsoft) throw new ConnectorError('Die App-Registrierung fehlt.');
  const token = await requestJson<TokenResponse>(google ? GOOGLE_TOKEN : `${MICROSOFT}/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      ...(google
        ? { client_id: google.clientId, client_secret: google.clientSecret }
        : { client_id: microsoft?.clientId ?? '', scope: MICROSOFT_SCOPES }),
    }),
  });
  return credentials(token, now, refreshToken);
}
