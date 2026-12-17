import { describe, expect, it } from 'vitest';
import { parseHash, routeHref } from '@/router';

describe('Router', () => {
  it('liest Ansicht und Unterpfad aus dem Hash', () => {
    expect(parseHash('')).toEqual({ view: 'chat', param: null });
    expect(parseHash('#triggers')).toEqual({ view: 'triggers', param: null });
    expect(parseHash('#chat/abc')).toEqual({ view: 'chat', param: 'abc' });
    expect(parseHash('#unbekannt/x')).toEqual({ view: 'chat', param: null });
  });

  it('erzeugt Links, die wieder genauso gelesen werden', () => {
    const href = routeHref('skills', 'zaehlerstand-melden');
    expect(parseHash(href)).toEqual({ view: 'skills', param: 'zaehlerstand-melden' });
    expect(parseHash(routeHref('chat', 'a/b c'))).toEqual({ view: 'chat', param: 'a/b c' });
  });
});
