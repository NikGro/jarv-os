import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ObjectData } from '@jarvos/schema';
import { expect, it } from 'vitest';
import { z } from 'zod';
import type { Approvals } from '../approvals.js';
import type { Connectors } from '../connectors/connectors.js';
import type { Jobs } from '../jobs.js';
import { Journal } from '../journal.js';
import { Knowledge } from '../knowledge.js';
import { Mcp } from '../mcp.js';
import { SkillCatalog } from '../skill-catalog.js';
import { Skills } from '../skills.js';
import { Store } from '../store.js';
import { Vault } from '../vault.js';
import type { RpcHandler } from '../rpc.js';
import type { Workspace } from '../workspace.js';
import { createBrowserTools } from './browser-tools.js';
import { createCatalogTools } from './catalog-tools.js';
import { createConnectorTools } from './connector-tools.js';
import { buildSystemPrompt } from './prompt.js';
import { createSystemTools } from './system-tools.js';
import { createTools } from './tools.js';
import { createVaultTools } from './vault-tools.js';
import { createSshTools } from './ssh-tools.js';
import { createWorkspaceTools } from './workspace-tools.js';

/**
 * Was bei jedem Lauf des Agenten mitgeht, in Zeichen (rund vier je Token). Reißt eine Änderung
 * ein Budget, zuerst kürzen; angehoben wird es nur bewusst, wenn der Text seinen Preis wert ist.
 */
const BUDGET = { systemPrompt: 14_500, tools: 44_500, singleTool: 3_000 };

const dir = mkdtempSync(join(tmpdir(), 'budget-'));
const store = new Store(':memory:');
const knowledge = new Knowledge(join(dir, 'wissen'));
const skills = new Skills(join(dir, 'skills'));
const vault = new Vault({ dir, store });
/** Beschrieben werden die Werkzeuge ohne ihre Dienste; aufgerufen wird hier keines. */
const absent = {} as unknown;
const approvals = absent as Approvals;
const jobs = absent as Jobs;
const connectors = absent as Connectors;
const workspace = absent as Workspace;

const tools = [
  ...createTools({
    store,
    knowledge,
    skills,
    approvals,
    journal: new Journal(':memory:'),
  }),
  ...createVaultTools(vault),
  ...createConnectorTools(connectors),
  ...new Mcp({
    dir,
    workspace: null,
    vault,
    approvals,
    advanced: () => false,
    news: () => undefined,
  }).tools(),
  ...createCatalogTools(new SkillCatalog(skills)),
  ...createSystemTools({
    store,
    approvals,
    rpc: absent as RpcHandler,
    dataDir: dir,
    localUrl: null,
  }),
  ...createWorkspaceTools(store, workspace, approvals, jobs, vault),
  ...createSshTools(workspace, approvals, vault),
  ...createBrowserTools(workspace, vault),
];

const conversation: ObjectData<'conversation'> = {
  kind: 'main',
  title: '',
  brief: '',
  suggested: false,
  channel: 'web',
  sessionId: null,
};
const systemPrompt = () =>
  buildSystemPrompt({
    agentName: 'Jarv',
    knowledge,
    skills,
    conversation,
    connectors: [],
    proactivity: 'medium',
  });

it('hält den System-Prompt im Budget', () => {
  expect(systemPrompt().length).toBeLessThan(BUDGET.systemPrompt);
});

it('hält die Beschreibungen der Werkzeuge im Budget', () => {
  const sizes = tools.map(({ name, description, input }) => {
    const schema = z.toJSONSchema(z.object(input), { io: 'input', unrepresentable: 'any' });
    return { name, size: JSON.stringify({ name, description, schema }).length };
  });
  expect(sizes.filter(({ size }) => size > BUDGET.singleTool)).toEqual([]);
  expect(sizes.reduce((sum, { size }) => sum + size, 0)).toBeLessThan(BUDGET.tools);
});
