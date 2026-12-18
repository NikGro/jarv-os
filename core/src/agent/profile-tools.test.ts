import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Access } from '../access.js';
import { createProfileTools } from './profile-tools.js';
import type { RunContext } from './provider.js';

const device = { kind: 'browser', name: 'Test' } as const;

describe('Profil-Werkzeuge', () => {
  it('speichert nur den Namen der Person, mit der der Agent spricht', async () => {
    const access = new Access(join(mkdtempSync(join(tmpdir(), 'jarvos-profil-')), 'geheim'));
    await access.setup('niklas', 'ein langes passwort', device);
    const person = access.people()[0];
    if (!person) throw new Error('Kein Konto');
    access.updateProfile(person.id, { ...person.profile, birthday: '1990-05-01' });
    const [setName] = createProfileTools(access);
    const context = { person: person.id } as RunContext;
    await setName?.run({ firstName: 'Niklas' }, context);
    expect(access.person(person.id)?.profile).toMatchObject({
      firstName: 'Niklas',
      lastName: '',
      birthday: '1990-05-01',
    });
    await expect(
      Promise.resolve().then(() =>
        setName?.run({ firstName: 'X' }, { person: null } as RunContext),
      ),
    ).rejects.toThrow();
  });
});
