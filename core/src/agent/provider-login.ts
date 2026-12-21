import { randomUUID } from 'node:crypto';
import type { ApiConfig, LoginChallenge, ProviderLogin } from '@jarvos/schema';
import { googleExchange, refresh, pkce } from '../connectors/oauth.js';
import { Codex } from './codex.js';

type Google = Extract<ProviderLogin, { provider: 'gemini' }>;
export type Connection = ApiConfig &
  (
    | { login?: never }
    | { login: 'chatgpt' }
    | { login: 'google'; google: Google & { refreshToken: string; expiresAt: number } }
  );
interface Pending {
  id: string;
  expires: number;
  close: () => void;
  failed?: boolean;
  connection?: Connection;
  google?: { input: Google; verifier: string; state: string; redirect: string };
}
const invalid = () => new Error('Anmeldung abgelaufen oder fehlgeschlagen. Bitte erneut anmelden.');
export class ProviderLogins {
  #pending: Pending | null = null;
  close() {
    this.#pending?.close();
    this.#pending = null;
  }
  async start(input: ProviderLogin): Promise<LoginChallenge> {
    this.close();
    const id = randomUUID();
    const timeout = setTimeout(() => {
      if (this.#pending?.id === id) this.close();
    }, 600000);
    timeout.unref();
    const pending: Pending = {
      id,
      expires: Date.now() + 600000,
      close: () => {
        clearTimeout(timeout);
      },
    };
    this.#pending = pending;
    try {
      if (input.provider === 'chatgpt') {
        let auth = '';
        const client = new Codex('', (s) => {
          auth = s;
        });
        pending.close = () => {
          clearTimeout(timeout);
          client.close();
        };
        const challenge = await client.startLogin((ok) => {
          if (ok && auth)
            pending.connection = {
              provider: 'openai',
              login: 'chatgpt',
              key: auth,
              model: 'Codex',
              fast: 'Codex',
            };
          else pending.failed = true;
          client.close();
        });
        if (this.#pending !== pending) throw invalid();
        return { id, ...challenge };
      }
      const origin = new URL(input.origin);
      if (
        input.origin !== origin.origin ||
        !(
          origin.protocol === 'https:' ||
          (origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))
        )
      )
        throw invalid();
      const redirect = origin.origin + '/connect/gemini';
      const { verifier, challenge } = pkce();
      const state = randomUUID();
      pending.google = { input, verifier, state, redirect };
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.search = new URLSearchParams({
        client_id: input.clientId,
        redirect_uri: redirect,
        response_type: 'code',
        scope: 'https://www.googleapis.com/auth/generative-language.retriever',
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        access_type: 'offline',
        prompt: 'consent',
      }).toString();
      return { id, url: url.href };
    } catch {
      if (this.#pending === pending) this.close();
      throw invalid();
    }
  }
  async callback(state: string, code: string) {
    const p = this.#pending;
    if (!p?.google || p.expires <= Date.now() || p.google.state !== state || !code) throw invalid();
    const { input, verifier, redirect } = p.google;
    delete p.google;
    try {
      const { credentials: c } = await googleExchange(input, code, redirect, verifier, Date.now());
      if (
        c.kind !== 'oauth' ||
        !c.accessToken ||
        !Number.isFinite(c.expiresAt) ||
        p !== this.#pending
      )
        throw invalid();
      p.connection = {
        provider: 'gemini',
        login: 'google',
        key: c.accessToken,
        model: input.model,
        fast: input.fast,
        google: { ...input, refreshToken: c.refreshToken, expiresAt: c.expiresAt },
      };
    } catch {
      p.failed = true;
      throw invalid();
    }
  }
  take(id: string, cancel: boolean) {
    const p = this.#pending;
    if (!p || id !== p.id) throw invalid();
    if (cancel) {
      this.close();
      return null;
    }
    if (p.failed || p.expires <= Date.now()) {
      this.close();
      throw invalid();
    }
    if (!p.connection) return null;
    this.close();
    return p.connection;
  }
}
export async function renewGoogle(c: Connection) {
  if (c.login !== 'google') return;
  const g = c.google;
  const token = await refresh('google', { google: g }, g.refreshToken, Date.now());
  if (token.kind !== 'oauth' || !token.accessToken || !Number.isFinite(token.expiresAt))
    throw invalid();
  c.key = token.accessToken;
  g.refreshToken = token.refreshToken;
  g.expiresAt = token.expiresAt;
}
