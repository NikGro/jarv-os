import { describe, expect, it } from 'vitest';
import { parseHash, routeHref } from './router.js';

describe('Router', () => {
  it('liest Ansicht und Unterpfad aus dem Hash', () => {
    expect(parseHash('')).toEqual({ view: 'chat', param: null });
    expect(parseHash('#tasks')).toEqual({ view: 'tasks', param: null });
    expect(parseHash('#chat/abc')).toEqual({ view: 'chat', param: 'abc' });
    expect(parseHash('#unbekannt/x')).toEqual({ view: 'chat', param: null });
  });

  it('erzeugt Links, die wieder genauso gelesen werden', () => {
    const href = routeHref('memory', 'notebook');
    expect(parseHash(href)).toEqual({ view: 'memory', param: 'notebook' });
    expect(parseHash(routeHref('chat', 'a/b c'))).toEqual({ view: 'chat', param: 'a/b c' });
  });
});
