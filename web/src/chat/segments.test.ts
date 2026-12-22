import { expect, it } from 'vitest';
import { replySegments } from './segments';

it('stellt Anhänge an die Stelle, an der sie entstanden', () => {
  const first = 'Ich räume auf.';
  const text = `${first}\n\nFertig.`;
  expect(
    replySegments(text, [
      { id: 'freigabe', at: first.length },
      { id: 'datei', at: first.length },
      { id: 'alt', at: null },
    ]),
  ).toEqual([
    { kind: 'text', text: first },
    { kind: 'attachments', ids: ['freigabe', 'datei'] },
    { kind: 'text', text: '\n\nFertig.' },
    { kind: 'attachments', ids: ['alt'] },
  ]);
});

it('zerteilt keine Zeile, wenn sich der Text davor geändert hat', () => {
  expect(replySegments('Erste Zeile\nZweite', [{ id: 'a', at: 3 }])).toEqual([
    { kind: 'text', text: 'Erste Zeile' },
    { kind: 'attachments', ids: ['a'] },
    { kind: 'text', text: '\nZweite' },
  ]);
});

it('kommt ohne Text aus', () => {
  expect(replySegments('', [{ id: 'a', at: 0 }])).toEqual([{ kind: 'attachments', ids: ['a'] }]);
  expect(replySegments('', [])).toEqual([]);
});
