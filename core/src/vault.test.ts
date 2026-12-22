import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { JarvObject } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { Store } from './store.js';
import { Vault, VaultError } from './vault.js';

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'jarvos-tresor-'));
  const store = new Store(':memory:');
  const conversationId = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: {} },
    'system',
  ).id;
  return { dir, store, conversationId, vault: new Vault({ dir, store }) };
}

const login = (username: string, password = '') => [
  { label: 'username', secret: false, value: username },
  { label: 'password', secret: true, value: password },
];

describe('Tresor', () => {
  it('speichert Passwörter verschlüsselt', () => {
    const { dir, store, vault } = setup();
    const entry = vault.save({ name: 'NAS', fields: login('admin', 'sehr-geheim') });
    expect(readFileSync(join(dir, 'tresor.json'), 'utf8')).not.toContain('sehr-geheim');
    expect(statSync(join(dir, 'tresor.json')).mode & 0o777).toBe(0o600);
    expect(vault.list()).toMatchObject([
      {
        name: 'NAS',
        fields: [
          { label: 'username', secret: false, value: 'admin' },
          { label: 'password', secret: true, value: '' },
        ],
      },
    ]);

    // Nach einem Neustart mit demselben Schlüssel lesbar
    expect(new Vault({ dir, store }).reveal(entry.id, 'password')).toBe('sehr-geheim');
  });

  it('ändert ohne neues Passwort nur die Angaben und vermerkt Nutzungen', () => {
    const { vault } = setup();
    const { id } = vault.save({ name: 'NAS', fields: login('admin', 'alt') });
    vault.save({ id, name: 'Synology', note: 'im Keller', fields: login('root') });
    expect(vault.use('synology', 'ssh nas')).toBe('alt');
    expect(vault.list()).toMatchObject([
      { name: 'Synology', note: 'im Keller', uses: [{ purpose: 'ssh nas' }] },
    ]);
    expect(() => vault.save({ name: 'Neu', fields: login('x') })).toThrow(VaultError);
    vault.save({ name: 'Mail', fields: login('x', 'x') });
    expect(() => vault.save({ id, name: 'mail', fields: login('x') })).toThrow(VaultError);
  });

  it('nimmt ein erbetenes Passwort direkt in den Tresor', async () => {
    const { store, vault, conversationId } = setup();
    let requestId = '';
    const answer = vault.request({
      conversationId,
      name: 'Stadtwerke',
      fields: login('anna@example.org'),
      reason: 'Zählerstand eintragen',
      attach: (id) => (requestId = id),
    });
    vault.answer(requestId, ['anna@example.org', 'strom123']);
    expect(await answer).toBe('saved');
    expect((store.get(requestId) as JarvObject<'secret_request'>).data.state).toBe('saved');
    expect(JSON.stringify(store.objects)).not.toContain('strom123');
    expect(vault.use('Stadtwerke', 'test')).toBe('strom123');
  });

  it('nimmt beliebige Felder auf und lässt nicht erbetene stehen', async () => {
    const { vault, conversationId } = setup();
    vault.save({ name: 'Spotify', fields: login('anna', 'lied') });
    let requestId = '';
    const answer = vault.request({
      conversationId,
      name: 'Spotify',
      fields: [
        { label: 'Client-ID', secret: false, value: '' },
        { label: 'Client-Secret', secret: true, value: '' },
      ],
      reason: '',
      attach: (id) => (requestId = id),
    });
    vault.answer(requestId, ['abc', 'geheim']);
    expect(await answer).toBe('saved');
    expect(vault.use('Spotify/client-id', 'test')).toBe('abc');
    expect(vault.use('Spotify/Client-Secret', 'test')).toBe('geheim');
    expect(vault.use('Spotify/password', 'test')).toBe('lied');
    expect(() => vault.use('Spotify/PIN', 'test')).toThrow(VaultError);
  });

  it('übernimmt Einträge mit einem Benutzernamen und einem Passwort', () => {
    const { dir, store, vault } = setup();
    const { id } = vault.save({ name: 'NAS', fields: login('admin', 'alt') });
    const file = join(dir, 'tresor.json');
    const { entries } = JSON.parse(readFileSync(file, 'utf8')) as {
      entries: { fields: { value: unknown }[] }[];
    };
    const legacy = entries.map(({ fields, ...rest }) => ({
      ...rest,
      username: fields[0]?.value,
      secret: fields[1]?.value,
    }));
    writeFileSync(file, JSON.stringify({ entries: legacy }));
    const again = new Vault({ dir, store });
    expect(again.list()).toMatchObject([
      { name: 'NAS', fields: [{ label: 'username', value: 'admin' }, { label: 'password' }] },
    ]);
    expect(again.reveal(id, 'password')).toBe('alt');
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
      conversationId,
      name: 'A',
      fields: login(''),
      reason: '',
      attach: (id) => (requestId = id),
    });
    vault.answer(requestId, null);
    expect(await declined).toBe('declined');

    const stop = new AbortController();
    const aborted = vault.request({
      conversationId,
      name: 'B',
      fields: login(''),
      reason: '',
      attach: () => undefined,
      signal: stop.signal,
    });
    stop.abort();
    expect(await aborted).toBe('expired');
    expect(vault.list()).toEqual([]);
  });
});
