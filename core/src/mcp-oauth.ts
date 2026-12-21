import { randomUUID } from 'node:crypto';
import type { OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js';
import type {
  OAuthClientInformationMixed,
  OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js';

export interface Authorization {
  redirect: string;
  client?: OAuthClientInformationMixed;
  tokens?: OAuthTokens;
}
export function authorization(origin: string): Authorization {
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
    )
  )
    throw new Error('OAuth benötigt HTTPS oder localhost.');
  return { redirect: origin + '/connect/mcp' };
}
/** PKCE and state live only until the initial browser flow finishes. */
export class McpOAuth implements OAuthClientProvider {
  readonly nonce = randomUUID();
  readonly expires = Date.now() + 600000;
  url?: string;
  #verifier = '';
  constructor(
    private readonly data: Authorization,
    private readonly address: string,
    private readonly persist: () => void,
  ) {}
  get redirectUrl() {
    return this.data.redirect;
  }
  get clientMetadata() {
    return {
      client_name: 'Jarv-OS',
      redirect_uris: [this.redirectUrl],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    };
  }
  state() {
    return this.nonce;
  }
  clientInformation() {
    return this.data.client;
  }
  saveClientInformation(client: OAuthClientInformationMixed) {
    this.data.client = client;
    this.persist();
  }
  tokens() {
    return this.data.tokens;
  }
  saveTokens(tokens: OAuthTokens) {
    this.data.tokens = tokens;
    this.persist();
  }
  saveCodeVerifier(verifier: string) {
    this.#verifier = verifier;
  }
  codeVerifier() {
    if (!this.#verifier) throw new Error('Anmeldung abgelaufen.');
    return this.#verifier;
  }
  redirectToAuthorization(url: URL) {
    if (
      url.origin !== new URL(this.address).origin ||
      url.username ||
      url.password ||
      url.searchParams.get('state') !== this.nonce ||
      url.searchParams.get('redirect_uri') !== this.redirectUrl
    )
      throw new Error('Anmeldeziel nicht zugelassen.');
    this.url = url.href;
  }
}
