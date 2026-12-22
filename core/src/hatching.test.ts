import type { JarvObject } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { checkHatchingTopic, hatchingAgenda, hatchingBrief, startHatching } from './hatching.js';
import { Store } from './store.js';

function setup() {
  const store = new Store(':memory:');
  const main = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: { kind: 'main' } },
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

  it('weiß nach einem Import, dass es die Person schon kennt', () => {
    const start = { agenda: hatchingAgenda(), language: 'de' };
    expect(hatchingBrief(start)).toContain('You are new');
    const brief = hatchingBrief({ ...start, imported: { open: 'Kalender verbinden' } });
    expect(brief).not.toContain('You are new');
    expect(brief).toContain('Kalender verbinden');
  });

  it('hakt Punkte ab, bis nichts mehr offen ist', () => {
    const { store, main, events } = setup();
    startHatching(store, main, { agenda: previousAgenda(), language: 'de' });
    expect(checkHatchingTopic(store, 'address')).toEqual(['details', 'life', 'help']);
    expect(checkHatchingTopic(store, 'details')).toEqual(['life', 'help']);
    expect(checkHatchingTopic(store, 'life')).toEqual(['help']);
    expect(checkHatchingTopic(store, 'help')).toEqual([]);
    expect(events()[0]?.data.event?.agenda.every((i) => i.done)).toBe(true);
    expect(() => checkHatchingTopic(store, 'character')).toThrow();
    store.close();
  });
});
