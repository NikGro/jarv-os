import type { JarvObject } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { checkHatchingTopic, hatchingAgenda, hatchingBrief, startHatching } from './hatching.js';
import { Store } from './store.js';

function setup() {
  const store = new Store(':memory:');
  const main = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: { kind: 'main', owner: 'anna' } },
    'system',
  ).id;
  const events = () =>
    Object.values(store.objects).filter(
      (o): o is JarvObject<'message'> =>
        o.kind === 'message' && (o as JarvObject<'message'>).data.role === 'event',
    );
  return { store, main, events };
}

const previousAgenda = () => hatchingAgenda().filter((item) => item.topic !== 'character');
describe('Hatching', () => {
  it('startet einmal je Hauptchat', () => {
    const { store, main, events } = setup();
    const start = { agenda: hatchingAgenda(), language: 'de' };
    expect(startHatching(store, main, start).started).toBe(true);
    expect(startHatching(store, main, start).started).toBe(false);
    expect(events()).toHaveLength(1);
    store.close();
  });

  it('pflegt persönliche Fakten als einzelne Einträge und liest alte Themenlisten', () => {
    expect(hatchingAgenda().map((i) => i.topic)).toContain('character');
    expect(previousAgenda().map((i) => i.topic)).not.toContain('character');
    const later = hatchingBrief({ agenda: previousAgenda(), language: 'de' });
    expect(hatchingBrief({ agenda: hatchingAgenda(), language: 'de' })).toContain('area character');
    expect(later).not.toContain('area character');
    expect(later).toContain('edit_memory');
    expect(later).not.toContain('update_profile');
    expect(later).toContain('do not use offer_choices');
  });

  it('hakt Punkte ab, bis nichts mehr offen ist', () => {
    const { store, main, events } = setup();
    startHatching(store, main, { agenda: previousAgenda(), language: 'de' });
    expect(checkHatchingTopic(store, 'anna', 'address')).toEqual(['details', 'life', 'help']);
    expect(checkHatchingTopic(store, 'anna', 'details')).toEqual(['life', 'help']);
    expect(checkHatchingTopic(store, 'anna', 'life')).toEqual(['help']);
    expect(checkHatchingTopic(store, 'anna', 'help')).toEqual([]);
    expect(events()[0]?.data.event?.agenda.every((i) => i.done)).toBe(true);
    expect(() => checkHatchingTopic(store, 'anna', 'character')).toThrow();
    expect(() => checkHatchingTopic(store, 'ben', 'life')).toThrow();
    store.close();
  });
});
