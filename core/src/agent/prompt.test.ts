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

type Context = Parameters<typeof buildSystemPrompt>[0];

function prompt(
  person: string | null,
  conversation: Context['conversation'] = { kind: 'main', title: '', brief: '' },
  {
    projects = [],
    mainContext = [],
    connectors = [],
    proactivity = 'medium',
  }: Partial<Pick<Context, 'projects' | 'mainContext' | 'connectors' | 'proactivity'>> = {},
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
    projects,
    mainContext,
    connectors,
    proactivity,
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

  it('zeigt im Chat die Projekte der Person', () => {
    const text = prompt(anna.id, undefined, {
      projects: [
        {
          id: 'p1',
          title: 'Umzug',
          brief: 'Plant den Umzug im März.',
          lastActivity: '2026-04-01T10:00:00Z',
          messageCount: 12,
        },
      ],
    });
    expect(text).toContain('This is the chat');
    expect(text).toContain(
      '- "Umzug" (p1): Plant den Umzug im März.; 12 messages, last activity 2026-04-01',
    );
  });

  it('gibt Projekten Auftrag und den Kontext aus dem Chat', () => {
    const text = prompt(
      anna.id,
      { kind: 'project', title: 'Umzug', brief: 'Plant den Umzug im März.' },
      { mainContext: ['- 2026-04-30 08:00 user: Der Umzug ist doch erst im April.'] },
    );
    expect(text).toContain('project titled "Umzug"');
    expect(text).toContain('Brief: Plant den Umzug im März.');
    expect(text).toContain('Der Umzug ist doch erst im April.');
  });

  it('nennt die verbundenen Konten und die Proaktivität', () => {
    const text = prompt(anna.id, undefined, {
      connectors: [
        {
          provider: 'google',
          account: 'anna@example.org',
          services: ['mail', 'calendar'],
          state: 'failed',
        },
      ],
      proactivity: 'high',
    });
    expect(text).toContain('- google anna@example.org: mail, calendar (currently failing');
    expect(text).toContain('Proactivity is high');
  });

  it('verlinkt ohne Konten auf die Verbindungen', () => {
    expect(prompt(anna.id)).toContain('(#skills/tools)');
    expect(prompt(null)).not.toContain('Connected accounts');
  });
});
