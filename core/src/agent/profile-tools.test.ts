import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Access } from '../access.js';
import { createProfileTools } from './profile-tools.js';
import type { RunContext } from './provider.js';

const device = { kind: 'browser', name: 'Test' } as const;
const berlin = { label: 'Berlin, Deutschland', lat: 52.52, lon: 13.4 };

async function setup() {
  const access = new Access(join(mkdtempSync(join(tmpdir(), 'jarvos-profil-')), 'geheim'));
  await access.setup('niklas', 'ein langes passwort', device);
  const person = access.people()[0];
  if (!person) throw new Error('Kein Konto');
  const searched: string[] = [];
  const [update] = createProfileTools(access, (query) => {
    searched.push(query);
    return Promise.resolve(query === 'Berlin' ? berlin : null);
  });
  const context = { person: person.id, signal: new AbortController().signal } as RunContext;
  return { access, person, update, context, searched };
}

describe('Profil-Werkzeuge', () => {
  it('speichert nur, was die Person gesagt hat, und sucht den Wohnort', async () => {
    const { access, person, update, context, searched } = await setup();
    access.updateProfile(person.id, { ...person.profile, birthday: '1990-05-01' });
    await update?.run({ firstName: 'Niklas' }, context);
    expect(access.person(person.id)?.profile).toMatchObject({
      firstName: 'Niklas',
      lastName: '',
      birthday: '1990-05-01',
      home: null,
    });
    expect(searched).toEqual([]);

    await update?.run({ birthday: '1991-02-03', home: 'Berlin' }, context);
    expect(access.person(person.id)?.profile).toMatchObject({
      firstName: 'Niklas',
      birthday: '1991-02-03',
      home: berlin,
    });
  });

  it('meldet unbekannte Orte und Gespräche ohne Person', async () => {
    const { update, context } = await setup();
    await expect(update?.run({ home: 'Nirgendwo' }, context)).rejects.toThrow('No place found');
    await expect(
      Promise.resolve().then(() => update?.run({ firstName: 'X' }, { person: null } as RunContext)),
    ).rejects.toThrow();
  });
});
