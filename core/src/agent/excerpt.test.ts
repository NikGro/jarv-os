import { expect, it } from 'vitest';
import { excerpt, fitResult, RESULT_LIMIT } from './excerpt.js';

it('liest einen langen Text in Abschnitten vollständig', () => {
  const text = Array.from({ length: 20_000 }, (_, i) => String(i)).join('\n');
  let offset = 0;
  let read = '';
  for (;;) {
    const part = excerpt(text, offset);
    expect(part.length).toBeLessThanOrEqual(RESULT_LIMIT);
    const more = /\n\n\(continues at offset (\d+) of \d+\)$/.exec(part);
    read += more ? part.slice(0, more.index) : part;
    if (!more) break;
    offset = Number(more[1]);
  }
  expect(read).toBe(text);
});

it('lässt kurze Texte unverändert', () => {
  expect(excerpt('kurz')).toBe('kurz');
  expect(fitResult('kurz')).toBe('kurz');
});

it('nimmt aus zu langen Ergebnissen die Mitte heraus und sagt es', () => {
  const result = fitResult(`Anfang${'x'.repeat(RESULT_LIMIT)}Fehler am Ende`);
  expect(result.length).toBeLessThanOrEqual(RESULT_LIMIT);
  expect(result).toMatch(/^Anfang/);
  expect(result).toContain('characters cut out here');
  expect(result).toMatch(/Fehler am Ende$/);
});
