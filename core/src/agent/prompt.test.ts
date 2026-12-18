import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Person } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { Journal } from '../journal.js';
import { Knowledge } from '../knowledge.js';
import { Skills } from '../skills.js';
import { buildSystemPrompt } from './prompt.js';

const anna: Person = {
  id: 'anna-id',
  username: 'anna',
  role: 'admin',
  createdAt: '2026-01-01T00:00:00.000Z',
  onboarded: true,
  current: false,
  profile: {
    firstName: 'Anna',
    lastName: 'Berg',
    birthday: '1990-04-12',
    home: { label: 'Holstenstraße 1, Kiel', lat: 54.3233, lon: 10.1228 },
  },
};
const ben: Person = {
  ...anna,
  id: 'ben-id',
  username: 'ben',
  profile: { ...anna.profile, firstName: '' },
};

function prompt(
  person: string | null,
  conversation: Parameters<typeof buildSystemPrompt>[0]['conversation'] = {
    kind: 'main',
    title: '',
    brief: '',
  },
) {
  const dir = join(mkdtempSync(join(tmpdir(), 'jarvos-')), 'wissen');
  const knowledge = new Knowledge(dir);
  knowledge.write('user', 'Trinkt keinen Kaffee.', anna.id);
  const skills = new Skills(join(dir, 'skills'));
  skills.write(
    'zaehlerstand-melden',
    'Wenn der Stromzähler gemeldet werden soll.',
    'Geheim: Schritte',
  );
  return buildSystemPrompt({
    agentName: 'Jarv',
    knowledge,
    journal: new Journal(':memory:'),
    skills,
    now: new Date('2026-05-01T08:00:00Z'),
    timeZone: 'Europe/Berlin',
    people: [anna, ben],
    person,
    conversation,
  });
}

describe('buildSystemPrompt', () => {
  it('kennt Profil und Gedächtnis der Person im Gespräch', () => {
    const text = prompt(anna.id);
    expect(text).toContain('You are talking to @anna.');
    expect(text).toContain('Name: Anna Berg');
    expect(text).toContain('Birthday: 1990-04-12');
    expect(text).toContain('Home: Holstenstraße 1, Kiel');
    expect(text).toContain('Trinkt keinen Kaffee.');
    expect(text).toContain('Anna (@anna), ben (@ben)');
  });

  it('listet Skills nur mit Name und Beschreibung', () => {
    const text = prompt(anna.id);
    expect(text).toContain('- zaehlerstand-melden: Wenn der Stromzähler gemeldet werden soll.');
    expect(text).not.toContain('Geheim: Schritte');
  });

  it('zeigt in Gesprächen für alle kein persönliches Gedächtnis', () => {
    const text = prompt(null);
    expect(text).toContain('shared by everyone');
    expect(text).not.toContain('Trinkt keinen Kaffee.');
  });

  it('unterscheidet Hauptchat und Unterchat mit Auftrag', () => {
    expect(prompt(anna.id)).toContain('This is the main conversation');
    const sub = prompt(anna.id, { kind: 'sub', title: 'Umzug', brief: 'Plant den Umzug im März.' });
    expect(sub).toContain('subchat titled "Umzug"');
    expect(sub).toContain('Brief: Plant den Umzug im März.');
  });
});
