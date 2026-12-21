import type { ClientObject, ObjectData, ClientObjectMap } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import {
  deriveMood,
  HAPPY_MS,
  nextMoodChange,
  SLEEP_AFTER_MS,
  type MoodInput,
} from '@/creature/mood';

const now = Date.parse('2026-12-16T12:00:00Z');

function reply(data: Partial<ObjectData<'message'>>, updatedAt = now - 60_000): ClientObjectMap {
  const message: ClientObject<'message'> = {
    id: 'm1',
    kind: 'message',
    rev: 1,
    createdAt: new Date(updatedAt).toISOString(),
    updatedAt: new Date(updatedAt).toISOString(),
    data: {
      conversationId: 'c1',
      role: 'agent',
      text: 'Hallo',
      status: 'done',
      tools: [],
      attachments: [],
      choices: [],
      phase: null,
      gestures: [],
      ...data,
    } as ObjectData<'message'>,
  };
  return { m1: message };
}

const base: MoodInput = {
  objects: {},
  online: true,
  account: 'working',
  typing: false,
  lastActivity: now,
  now,
};

describe('Stimmung des Wesens', () => {
  it('ist ohne Anlass wach', () => {
    expect(deriveMood(base)).toBe('awake');
  });

  it('denkt, bis Text kommt, und spricht dann', () => {
    expect(deriveMood({ ...base, objects: reply({ status: 'streaming', text: '' }) })).toBe(
      'thinking',
    );
    expect(deriveMood({ ...base, objects: reply({ status: 'streaming', text: 'Ich' }) })).toBe(
      'speaking',
    );
  });

  it('folgt der Phase der Antwort: nachdenken, arbeiten, schreiben', () => {
    const mood = (phase: ObjectData<'message'>['phase']) =>
      deriveMood({ ...base, objects: reply({ status: 'streaming', text: 'Ich', phase }) });
    expect(mood('thinking')).toBe('thinking');
    expect(mood('working')).toBe('working');
    expect(mood('writing')).toBe('speaking');
  });

  it('hört zu, wenn der Nutzer schreibt, außer der Agent arbeitet', () => {
    expect(deriveMood({ ...base, typing: true })).toBe('listening');
    expect(
      deriveMood({ ...base, typing: true, objects: reply({ status: 'streaming', text: '' }) }),
    ).toBe('thinking');
  });

  it('freut sich kurz über eine fertige Antwort', () => {
    const objects = reply({ status: 'done' }, now - 1000);
    expect(deriveMood({ ...base, objects })).toBe('happy');
    expect(deriveMood({ ...base, objects, now: now - 1000 + HAPPY_MS + 1 })).toBe('awake');
    expect(nextMoodChange({ ...base, objects })).toBe(now - 1000 + HAPPY_MS);
  });

  it('ist besorgt bei Fehlern und ohne Verbindung zum Core', () => {
    const objects = reply({ status: 'error', error: 'limited' }, now);
    expect(deriveMood({ ...base, objects })).toBe('worried');
    expect(deriveMood({ ...base, objects, now: now + HAPPY_MS })).toBe('awake');
    expect(nextMoodChange({ ...base, objects })).toBe(now + HAPPY_MS);
    expect(deriveMood({ ...base, online: false, connecting: true })).toBe('loading');
    expect(deriveMood({ ...base, online: false })).toBe('worried');
  });

  it('wartet auf den Nutzer bei fehlendem Konto und offener Auswahl', () => {
    expect(deriveMood({ ...base, account: 'missing' })).toBe('waiting');
    expect(deriveMood({ ...base, objects: reply({ choices: ['Ja', 'Nein'] }) })).toBe('waiting');
  });

  it('schläft nach längerer Ruhe ein', () => {
    const idle = { ...base, lastActivity: now - SLEEP_AFTER_MS - 1 };
    expect(deriveMood(idle)).toBe('sleeping');
    expect(nextMoodChange(base)).toBe(now + SLEEP_AFTER_MS);
  });
});
