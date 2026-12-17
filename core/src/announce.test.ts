import { describe, expect, it } from 'vitest';
import { announceReply } from './announce.js';
import { ensureSettings } from './proactive.js';
import { Store } from './store.js';

function setup() {
  const store = new Store(':memory:');
  ensureSettings(store);
  const conversationId = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: { title: 'Hauptchat' } },
    'system',
  ).id;
  const messageId = store.dispatch(
    { type: 'object.create', kind: 'message', data: { conversationId, role: 'agent', text: 'Hi' } },
    'agent',
  ).id;
  const announced = () => store.get(messageId)?.data as { announce: boolean };
  return { store, messageId, announced };
}

describe('Jarv meldet sich', () => {
  it('lässt eine proaktive Antwort am Tag als Mitteilung erscheinen', () => {
    const { store, messageId, announced } = setup();
    expect(announceReply(store, messageId, 'Europe/Berlin', new Date('2026-12-16T12:00:00Z'))).toBe(
      true,
    );
    expect(announced().announce).toBe(true);
  });

  it('bleibt in den Ruhezeiten still im Chat', () => {
    const { store, messageId, announced } = setup();
    expect(announceReply(store, messageId, 'Europe/Berlin', new Date('2026-12-16T23:00:00Z'))).toBe(
      false,
    );
    expect(announced().announce).toBe(false);
  });
});
