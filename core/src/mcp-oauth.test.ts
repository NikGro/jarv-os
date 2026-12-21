import { it, expect, vi } from 'vitest';
import { authorization, McpOAuth } from './mcp-oauth.js';
it('bindet OAuth an die Rückleitung, Herkunft und den zufälligen Statuswert', () => {
  expect(() => authorization('http://nas.example')).toThrow();
  const oauth = new McpOAuth(
    authorization('https://jarv.example'),
    'https://tools.example/mcp',
    vi.fn(),
  );
  const url = new URL('https://tools.example/login');
  url.searchParams.set('redirect_uri', oauth.redirectUrl);
  url.searchParams.set('state', oauth.state());
  oauth.redirectToAuthorization(url);
  expect(oauth.url).toBe(url.href);
  url.hostname = 'other.example';
  expect(() => {
    oauth.redirectToAuthorization(url);
  }).toThrow();
  url.hostname = 'tools.example';
  url.searchParams.set('state', 'another');
  expect(() => {
    oauth.redirectToAuthorization(url);
  }).toThrow();
  oauth.saveCodeVerifier('proof');
  expect(oauth.codeVerifier()).toBe('proof');
});
