import type { JarvObject } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { hatchingBrief, startHatching } from './hatching.js';
import { Store } from './store.js';

describe('Hatching', () => {
  it('startet einmal je Hauptchat', () => {
    const store = new Store(':memory:');
    const main = store.dispatch(
      { type: 'object.create', kind: 'conversation', data: { kind: 'main', owner: 'anna' } },
      'system',
    ).id;
    expect(startHatching(store, main, 'brief').started).toBe(true);
    expect(startHatching(store, main, 'brief').started).toBe(false);
    const events = Object.values(store.objects).filter(
      (o) => o.kind === 'message' && (o as JarvObject<'message'>).data.role === 'event',
    );
    expect(events).toHaveLength(1);
    store.close();
  });

  it('formt den Charakter nur mit der ersten Person', () => {
    expect(hatchingBrief({ first: true, language: 'de' })).toContain('write_character');
    expect(hatchingBrief({ first: false, language: 'de' })).not.toContain('write_character');
  });

  it('lässt durchgehend frei antworten', () => {
    expect(hatchingBrief({ first: true, language: 'de' })).toContain('do not use offer_choices');
  });
});
