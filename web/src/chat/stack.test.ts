import { MessageData } from '@jarvos/schema';
import type { Message } from '@jarvos/sdk';
import { expect, it } from 'vitest';
import { stackFailures } from './stack';

let count = 0;
const message = (data: object): Message => {
  const at = '2026-12-22T08:00:00.000Z';
  return {
    id: `m${String(++count)}`,
    kind: 'message',
    rev: 1,
    createdAt: at,
    updatedAt: at,
    data: MessageData.parse({ conversationId: 'c1', text: '', ...data }),
  };
};
const failed = (title: string, error = 'failed') => [
  message({ role: 'event', text: 'Auftrag', event: { source: 'webhook', title } }),
  message({ role: 'agent', status: 'error', error }),
];

it('stapelt nur gleiche Fehlschläge direkt hintereinander', () => {
  const first = failed('Nachtmodus');
  const second = failed('Nachtmodus');
  const third = failed('Nachtmodus');
  const other = failed('Briefing');
  const limited = failed('Briefing', 'limited');
  const answered = [
    message({ role: 'event', text: 'Auftrag', event: { source: 'webhook', title: 'Briefing' } }),
    message({ role: 'agent', text: 'Guten Morgen' }),
  ];
  const stacked = stackFailures([
    ...first,
    ...second,
    ...third,
    ...other,
    ...limited,
    ...answered,
    ...failed('Nachtmodus'),
  ]);
  expect(stacked).toHaveLength(10);
  expect(stacked[0]?.message).toBe(third[0]);
  expect(stacked[0]?.repeats).toEqual([first[0], second[0]]);
  expect(stacked[1]?.message).toBe(third[1]);
  expect(stacked.slice(1).every(({ repeats }) => repeats.length === 0)).toBe(true);
});
