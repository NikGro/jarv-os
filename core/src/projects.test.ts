import { describe, expect, it } from 'vitest';
import { idleProjects, mainChatExcerpt, projectsOf } from './projects.js';
import { Store } from './store.js';

function setup() {
  const store = new Store(':memory:');
  const create = (kind: 'conversation' | 'message', data: Record<string, unknown>) =>
    store.dispatch({ type: 'object.create', kind, data }, 'system').id;
  return { store, create };
}

describe('Projekte', () => {
  it('listet nur angenommene Projekte der Person', () => {
    const { store, create } = setup();
    create('conversation', { kind: 'main', owner: 'anna' });
    const umzug = create('conversation', { kind: 'project', title: 'Umzug', owner: 'anna' });
    create('conversation', { kind: 'project', title: 'Vorschlag', owner: 'anna', suggested: true });
    create('conversation', { kind: 'project', title: 'Fremd', owner: 'ben' });
    expect(projectsOf(store, 'anna').map((p) => p.id)).toEqual([umzug]);
  });

  it('erkennt Projekte, in denen eine Woche niemand geschrieben hat', () => {
    const { store, create } = setup();
    const umzug = create('conversation', { kind: 'project', title: 'Umzug', owner: 'anna' });
    create('message', { conversationId: umzug, role: 'user', text: 'Kartons zählen' });
    const soon = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const later = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
    expect(idleProjects(store, 'anna', soon)).toEqual([]);
    expect(idleProjects(store, 'anna', later).map((p) => p.id)).toEqual([umzug]);
  });

  it('zeigt Projekten die letzten Nachrichten aus dem Chat', () => {
    const { store, create } = setup();
    const main = create('conversation', { kind: 'main', owner: 'anna' });
    create('message', { conversationId: main, role: 'user', text: 'Der Umzug ist im April.' });
    create('message', { conversationId: main, role: 'agent', text: 'Notiert.' });
    const mainConversation = store.byKind('conversation').find((c) => c.id === main);
    const lines = mainChatExcerpt(store, mainConversation);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('user: Der Umzug ist im April.');
    expect(lines[1]).toContain('you: Notiert.');
  });
});
