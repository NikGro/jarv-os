import { statfs } from 'node:fs/promises';
import { availableParallelism, freemem, loadavg, totalmem, uptime } from 'node:os';
import { CreatureData, SettingsData, type RpcMethod } from '@jarvos/schema';
import { z } from 'zod';
import type { Approvals } from '../approvals.js';
import type { RpcHandler } from '../rpc.js';
import type { Store } from '../store.js';
import { approve } from './approve.js';
import { defineTool, type AgentTool } from './provider.js';

/**
 * Was die Person selbst festlegt: Mit den Freigaben könnte sich der Agent seine eigenen
 * Rückfragen abschalten. `syncCheckedAt` führt der Core.
 */
const Settings = SettingsData.omit({ approvals: true, syncCheckedAt: true });
const AREAS = { settings: Settings, creature: CreatureData } as const;
const Area = z.enum(['settings', 'creature']);

/** Aufträge, die sofort laufen. */
const FREE = ['triggers.run', 'jobs.stop', 'account.check'] as const;
/** Aufträge, die etwas trennen, löschen oder neu starten; davor fragt der Agent. */
const GUARDED = [
  'system.update',
  'skills.adopt',
  'mcp.add',
  'mcp.change',
  'connectors.remove',
  'account.switch',
  'access.revoke',
  'triggers.rotateWebhook',
  'decisions.delete',
  'vault.delete',
] as const satisfies readonly RpcMethod[];
const Request = z.enum([...FREE, ...GUARDED]);

export interface SystemToolsOptions {
  store: Store;
  approvals: Approvals;
  /** Dieselben Anfragen, die auch die Oberfläche stellt. */
  rpc: RpcHandler;
  dataDir: string;
  /** Die Adresse im Heimnetz, die im Kopplungs-Code der App steht. */
  localUrl: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Womit der Agent Jarv-OS selbst bedient: nachsehen, einstellen, steuern. */
export function createSystemTools({
  store,
  approvals,
  rpc,
  dataDir,
  localUrl,
}: SystemToolsOptions): AgentTool[] {
  const call = <M extends RpcMethod>(method: M, params: unknown = {}) => rpc(method, params, '');
  const objectOf = (area: z.infer<typeof Area>) => {
    const object = store.byKind(area)[0];
    if (!object) throw new Error(`No ${area}`);
    return object;
  };
  const values = (area: z.infer<typeof Area>) => ({
    current: AREAS[area].parse(objectOf(area).data),
    schema: z.toJSONSchema(AREAS[area], { io: 'input', unrepresentable: 'any' }),
  });
  const sections = {
    settings: () => values('settings'),
    creature: () => values('creature'),
    resources: async () => {
      const disk = await statfs(dataDir);
      return {
        cpus: availableParallelism(),
        load: loadavg(),
        memoryBytes: { total: totalmem(), free: freemem() },
        diskBytes: { total: disk.blocks * disk.bsize, free: disk.bavail * disk.bsize },
        uptimeSeconds: Math.round(uptime()),
      };
    },
    updates: () => call('system.status'),
    iphone_app: () => call('remote.status', { local: localUrl }),
    ai_provider: async () => ({
      ...(await call('account.status')),
      usage: await call('account.usage'),
    }),
    connections: async () => ({
      accounts: store.byKind('connector').map(({ id, data }) => ({ id, ...data })),
      mcpServers: await call('mcp.list'),
    }),
    devices: () => call('access.sessions'),
    services: async () => ({
      speech: await call('speech.status'),
      workspace: await call('workspace.status'),
    }),
    watchers: () =>
      store
        .byKind('job')
        .slice(-20)
        .map(({ id, createdAt, data: { type, title, state } }) => ({
          id,
          createdAt,
          type,
          title,
          state,
        })),
  };
  const Section = z.enum(Object.keys(sections) as [keyof typeof sections]);

  /** Der Auftrag, wie ihn die Person in der Rückfrage liest: mit Namen statt nur Kennungen. */
  const describe = async (request: string, params: Record<string, unknown>): Promise<string> => {
    const { id } = params;
    const text = `${request} ${JSON.stringify(params)}`;
    if (typeof id !== 'string') return text;
    const named = [
      ...(await call('access.sessions')),
      ...(await call('mcp.list')),
      ...(await call('vault.list')),
      ...(await call('decisions.list')).map((d) => ({ id: d.id, name: d.text })),
      ...store.byKind('connector').map((c) => ({ id: c.id, name: c.data.account })),
      ...store.byKind('webhook').map((w) => ({ id: w.id, name: w.data.title })),
    ].find((entry) => entry.id === id);
    if (!named) throw new Error(`Nothing with id ${id}`);
    return `${request}: ${named.name}\n${text}`.slice(0, 4000);
  };

  return [
    defineTool({
      name: 'read_system',
      description:
        'Look at Jarv-OS itself: settings and creature (current values and what is allowed), resources (CPU, memory, disk), updates, iphone_app (reachability and pairing link), ai_provider (account and quota), connections (accounts and MCP servers), devices (signed in), services (speech, workspace), watchers (latest background work). Ids for control_system come from here, list_vault, list_decisions and read_objects.',
      input: { sections: z.array(Section).min(1) },
      run: async ({ sections: wanted }) =>
        JSON.stringify(
          Object.fromEntries(
            await Promise.all(wanted.map(async (name) => [name, await sections[name]()] as const)),
          ),
        ),
    }),
    defineTool({
      name: 'change_settings',
      description:
        'Change settings of Jarv-OS or the look, name and voice of your creature when the user asks for it. Read the area with read_system first; send only the fields to change. Theme, language and notifications belong to each device, and approvals only the user sets: point to Settings for those.',
      input: { area: Area, changes: z.record(z.string(), z.unknown()) },
      run: ({ area, changes }) => {
        const { id, data } = objectOf(area);
        const current: Record<string, unknown> = data;
        const unknown = Object.keys(changes).filter((key) => !(key in AREAS[area].shape));
        if (unknown.length) throw new Error(`Not available here: ${unknown.join(', ')}`);
        if (typeof changes.timezone === 'string')
          new Intl.DateTimeFormat('en', { timeZone: changes.timezone });
        const merged = Object.fromEntries(
          Object.entries(changes).map(([key, value]) => {
            const before = current[key];
            return [key, isRecord(before) && isRecord(value) ? { ...before, ...value } : value];
          }),
        );
        store.dispatch({ type: 'object.update', id, changes: merged }, 'agent');
        return JSON.stringify(AREAS[area].parse(objectOf(area).data));
      },
    }),
    defineTool({
      name: 'control_system',
      description:
        'Operate Jarv-OS when the user asks for it. Requests and params: triggers.run {id}; jobs.stop {id}; account.check {}; system.update {request: "check"|"install"} (install briefly interrupts Jarv-OS; new versions are usually downloaded ahead); skills.adopt {source, name} from search_skill_catalog; mcp.add {name, endpoint, local, vault: vault entry name or ""}; mcp.change {id, action: enable|disable|delete}; connectors.remove {id}; account.switch {provider: claude|openai|gemini}; access.revoke {id} signs a device out; triggers.rotateWebhook {id}; decisions.delete {id}; vault.delete {id}. The user confirms anything that disconnects, deletes, installs or restarts.',
      input: { request: Request, params: z.record(z.string(), z.unknown()).default({}) },
      run: async ({ request, params }, context) => {
        const guarded =
          (GUARDED as readonly string[]).includes(request) && params.request !== 'check';
        if (guarded) {
          const refusal = await approve(
            approvals,
            await describe(request, params),
            context,
            'system',
          );
          if (refusal) return refusal;
        }
        return JSON.stringify((await call(request, params)) ?? 'Done');
      },
    }),
  ];
}
