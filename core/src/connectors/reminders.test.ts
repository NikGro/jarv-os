import { describe, expect, it } from 'vitest';
import { reminderNews } from './reminders.js';
import type { Reminder } from './types.js';

const reminder = (id: string, title: string): Reminder => ({
  id,
  title,
  notes: '',
  due: null,
  list: 'Einkauf',
});

describe('Neue Erinnerungen', () => {
  it('merkt sich beim ersten Mal nur den Stand und meldet danach nur Neues', () => {
    const first = reminderNews([reminder('a', 'Milch')], null);
    expect(first.lines).toEqual([]);
    const second = reminderNews([reminder('a', 'Milch'), reminder('b', 'Brot')], first.cursor);
    expect(second.lines).toEqual(['New reminder: "Brot" (list Einkauf)']);
    expect(reminderNews([reminder('b', 'Brot')], second.cursor).lines).toEqual([]);
  });
});
