import { describe, expect, it } from 'vitest';
import { parseHash, routeHref } from '@/router';

describe('Router', () => {
  it('liest Ansicht und Unterpfad aus dem Hash', () => {
    expect(parseHash('')).toEqual({ view: 'chat', param: null });
    expect(parseHash('#triggers')).toEqual({ view: 'triggers', param: null });
    expect(parseHash('#chat/abc')).toEqual({ view: 'chat', param: 'abc' });
    expect(parseHash('#unbekannt/x')).toEqual({ view: 'chat', param: null });
  });

  it('führt Links von früher zu „Skills & Tools“ im Arbeitsplatz', () => {
    expect(parseHash('#skills')).toEqual({ view: 'workspace', param: 'skills' });
    expect(parseHash('#skills/tools%2Fcatalog').param).toBe('skills/connectors/catalog');
    expect(parseHash('#skills/library%2Ftee').param).toBe('skills/library/tee');
  });

  it('erzeugt Links, die wieder genauso gelesen werden', () => {
    const href = routeHref('workspace', 'skills/library/zaehlerstand-melden');
    expect(parseHash(href)).toEqual({
      view: 'workspace',
      param: 'skills/library/zaehlerstand-melden',
    });
    expect(parseHash(routeHref('chat', 'a/b c'))).toEqual({ view: 'chat', param: 'a/b c' });
  });
});
