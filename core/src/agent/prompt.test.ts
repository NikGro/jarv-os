import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Knowledge } from '../knowledge.js';
import { Skills } from '../skills.js';
import { buildSituation, buildSystemPrompt } from './prompt.js';
import type { Situation } from './provider.js';

type Context = Parameters<typeof buildSystemPrompt>[0];

function prompt(
  conversation: Context['conversation'] = { kind: 'main', title: '', brief: '' },
  {
    connectors = [],
    proactivity = 'medium',
  }: Partial<Pick<Context, 'connectors' | 'proactivity'>> = {},
) {
  const dir = join(mkdtempSync(join(tmpdir(), 'jarvos-')), 'wissen');
  const knowledge = new Knowledge(dir);
  knowledge.write('user', 'Trinkt keinen Kaffee.');
  knowledge.addDecision({ category: 'Post', text: 'Keine Bankmails.', until: null });
  const skills = new Skills(join(dir, 'skills'));
  skills.write(
    'zaehlerstand-melden',
    'Wenn der Stromzähler gemeldet werden soll.',
    'Geheim: Schritte',
  );
  return buildSystemPrompt({
    agentName: 'Jarv',
    knowledge,
    skills,
    conversation,
    connectors,
    proactivity,
  });
}

const situation = (changes: Partial<Parameters<typeof buildSituation>[0]>) =>
  JSON.stringify(
    buildSituation({
      conversation: { kind: 'main' },
      activity: [],
      now: new Date('2026-05-01T08:00:00Z'),
      timeZone: 'Europe/Berlin',
      projects: [],
      mainContext: [],
      ...changes,
    }),
  );

describe('buildSystemPrompt', () => {
  it('kennt Gedächtnis und Entscheidungen der Person', () => {
    const text = prompt();
    expect(text).toContain('serves exactly one person');
    expect(text).toContain('Trinkt keinen Kaffee.');
    expect(text).toContain('Keine Bankmails.');
  });

  it('listet Skills nur mit Name und Beschreibung', () => {
    const text = prompt();
    expect(text).toContain('- zaehlerstand-melden: Wenn der Stromzähler gemeldet werden soll.');
    expect(text).not.toContain('Geheim: Schritte');
  });

  it('zeigt im Chat die Projekte', () => {
    expect(prompt()).toContain('This is the chat');
    const text = situation({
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
    expect((JSON.parse(text) as Situation)["This person's projects"]).toBe(
      '- "Umzug" (p1): Plant den Umzug im März.; 12 messages, last activity 2026-04-01',
    );
  });

  it('gibt Projekten Auftrag und den Kontext aus dem Chat', () => {
    const text = prompt({ kind: 'project', title: 'Umzug', brief: 'Plant den Umzug im März.' });
    expect(text).toContain('project titled "Umzug"');
    expect(text).toContain('Brief: Plant den Umzug im März.');
    expect(
      situation({
        conversation: { kind: 'project' },
        mainContext: ['- 2026-04-30 08:00 user: Der Umzug ist doch erst im April.'],
      }),
    ).toContain('Der Umzug ist doch erst im April.');
  });

  it('nennt die verbundenen Konten und die Proaktivität', () => {
    const text = prompt(undefined, {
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
    expect(prompt()).toContain('(#workspace/skills/connectors)');
  });
});
