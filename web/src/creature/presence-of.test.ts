import { describe, expect, it } from 'vitest';
import { presenceOf } from '@/creature/presence-of';

describe('Statuspunkt', () => {
  it('folgt mit Verbindung der Stimmung des Wesens', () => {
    expect(presenceOf('online', 'awake').tone).toBe('ready');
    expect(presenceOf('online', 'thinking').tone).toBe('busy');
    expect(presenceOf('online', 'waiting').tone).toBe('attention');
    expect(presenceOf('online', 'sleeping').tone).toBe('asleep');
  });

  it('zeigt ohne Verbindung die Verbindung statt der Stimmung', () => {
    expect(presenceOf('connecting', 'worried')).toEqual({
      kind: 'connection',
      status: 'connecting',
      tone: 'connecting',
    });
    expect(presenceOf('offline', 'worried').tone).toBe('trouble');
  });
});
