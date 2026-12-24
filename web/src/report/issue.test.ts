import { expect, it } from 'vitest';
import { issueUrl } from './issue';
import { withoutTraces } from './log';

const bodyOf = (url: string) => new URL(url).searchParams.get('body') ?? '';

it('füllt Titel und Beschreibung aus und hängt nur auf Wunsch Debug-Daten an', () => {
  const url = issueUrl({ text: ' App hängt\nbeim Öffnen ', facts: [], log: [] });
  expect(new URL(url).searchParams.get('title')).toBe('App hängt');
  expect(bodyOf(url)).toBe('App hängt\nbeim Öffnen');
  expect(bodyOf(issueUrl({ text: 'a', facts: ['App 1.1.4'], log: ['x'] }))).toContain(
    'App 1.1.4\n\nx\n',
  );
});

it('lässt die ältesten Zeilen weg, bis GitHub die Adresse annimmt', () => {
  const log = Array.from({ length: 300 }, (_, i) => `Zeile ${String(i)} mit etwas Umlaut: äöü`);
  const url = issueUrl({ text: 'ä'.repeat(500), facts: ['App'], log });
  expect(url.length).toBeLessThanOrEqual(7500);
  expect(bodyOf(url)).toContain('Zeile 299');
  expect(bodyOf(url)).not.toContain('Zeile 0 ');
});

it('nimmt Adressen und Kennungen aus dem Protokoll', () => {
  expect(
    withoutTraces(
      'bei http://10.3.1.22:8080/assets/a.js:1:2, 192.168.0.4, 5f0c9d1e-8c1b-4b52-9d6e-0a1b2c3d4e5f',
    ),
  ).toBe('bei …/assets/a.js:1:2, …, …');
});
