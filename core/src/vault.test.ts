import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { JarvObject } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { Store } from './store.js';
import { removeOwned } from './visibility.js';
import { Vault, VaultError } from './vault.js';

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'jarvos-tresor-'));
  const store = new Store(':memory:');
  const conversationId = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: { owner: 'anna' } },
    'system',
  ).id;
  return { dir, store, conversationId, vault: new Vault({ dir, store }) };
}

describe('Tresor', () => {
  it('speichert Passwörter verschlüsselt und nur für ihre Person', () => {
    const { dir, store, vault } = setup();
    const entry = vault.save('anna', { name: 'NAS', username: 'admin', secret: 'sehr-geheim' });
    expect(readFileSync(join(dir, 'tresor.json'), 'utf8')).not.toContain('sehr-geheim');
    expect(statSync(join(dir, 'tresor.json')).mode & 0o777).toBe(0o600);
    expect(vault.list('anna')).toMatchObject([{ name: 'NAS', username: 'admin' }]);
    expect(vault.list('ben')).toEqual([]);
    expect(() => vault.reveal('ben', entry.id)).toThrow(VaultError);

    // Nach einem Neustart mit demselben Schlüssel lesbar
    expect(new Vault({ dir, store }).reveal('anna', entry.id)).toBe('sehr-geheim');
  });

  it('ändert ohne neues Passwort nur die Angaben und vermerkt Nutzungen', () => {
    const { vault } = setup();
    const { id } = vault.save('anna', { name: 'NAS', secret: 'alt' });
    vault.save('anna', { id, name: 'Synology', note: 'im Keller' });
    expect(vault.use('anna', 'synology', 'ssh nas')).toBe('alt');
    expect(vault.list('anna')).toMatchObject([
      { name: 'Synology', note: 'im Keller', uses: [{ purpose: 'ssh nas' }] },
    ]);
    expect(() => vault.save('anna', { name: 'Neu' })).toThrow(VaultError);
    vault.save('anna', { name: 'Mail', secret: 'x' });
    expect(() => vault.save('anna', { id, name: 'mail' })).toThrow(VaultError);
  });

  it('nimmt ein erbetenes Passwort direkt in den Tresor', async () => {
    const { store, vault, conversationId } = setup();
    let requestId = '';
    const answer = vault.request({
      owner: 'anna',
      conversationId,
      name: 'Stadtwerke',
      username: 'anna@example.org',
      reason: 'Zählerstand eintragen',
      attach: (id) => (requestId = id),
    });
    expect(() => {
      vault.answer('ben', requestId, 'falsch');
    }).toThrow(VaultError);
    vault.answer('anna', requestId, 'strom123');
    expect(await answer).toBe('saved');
    expect((store.get(requestId) as JarvObject<'secret_request'>).data.state).toBe('saved');
    expect(JSON.stringify(store.objects)).not.toContain('strom123');
    expect(vault.use('anna', 'Stadtwerke', 'test')).toBe('strom123');
  });

  it('ersetzt ein im Chat geschicktes Passwort im Verlauf', () => {
    const { store, vault, conversationId } = setup();
    const id = store.dispatch(
      {
        type: 'object.create',
        kind: 'message',
        data: { conversationId, role: 'user', text: 'Das Passwort ist hallo123, bitte merken' },
      },
      'user',
    ).id;
    vault.scrub(conversationId, 'hallo123', 'Mail');
    expect((store.get(id) as JarvObject<'message'>).data.text).toBe(
      'Das Passwort ist 🔐 Mail, bitte merken',
    );
  });

  it('endet abgelehnt oder abgebrochen ohne Eintrag', async () => {
    const { vault, conversationId } = setup();
    let requestId = '';
    const declined = vault.request({
      owner: 'anna',
      conversationId,
      name: 'A',
      username: '',
      reason: '',
      attach: (id) => (requestId = id),
    });
    vault.answer('anna', requestId, null);
    expect(await declined).toBe('declined');

    const stop = new AbortController();
    const aborted = vault.request({
      owner: 'anna',
      conversationId,
      name: 'B',
      username: '',
      reason: '',
      attach: () => undefined,
      signal: stop.signal,
    });
    stop.abort();
    expect(await aborted).toBe('expired');
    expect(vault.list('anna')).toEqual([]);
  });
});

it('bereinigt ein Konto mit Passwortanfrage idempotent', () => {
  const { store, vault, conversationId, dir } = setup();
  vault.save('anna', { name: 'Test', secret: 'a' });
  vault.save('ben', { name: 'Test', secret: 'b' });
  store.dispatch(
    {
      type: 'object.create',
      kind: 'secret_request',
      data: { owner: 'anna', conversationId, name: 'Test' },
    },
    'system',
  );
  const task = store.dispatch(
    { type: 'object.create', kind: 'task', data: { owner: 'anna', title: 'Test' } },
    'system',
  ).id;
  for (let i = 0; i < 2; i++) {
    vault.forget('anna');
    removeOwned(store, 'anna');
  }
  expect(store.get(task)).toBeUndefined();
  const again = new Vault({ store, dir });
  expect(again.list('anna')).toEqual([]);
  expect(again.list('ben')).toHaveLength(1);
});
