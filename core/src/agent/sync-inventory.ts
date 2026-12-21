import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Skills } from '../skills.js';
import type { Store } from '../store.js';
import type { Workspace } from '../workspace.js';
import type { AgentTool } from './provider.js';
import type { ReviewInventory } from './sync-watcher.js';

function hash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function createSyncInventory(
  store: Store,
  skills: Skills,
  tools: readonly AgentTool[],
  workspace: Workspace | undefined,
) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const version = hash(
    readdirSync(root, { recursive: true, encoding: 'utf8' })
      .sort()
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
      .map((file) => [file, readFileSync(join(root, file), 'utf8')]),
  );
  const descriptions = tools
    .map(({ name, description }) => `${name}: ${description.slice(0, 200)}`)
    .sort();
  const capabilities = () => {
    const connectors = store
      .byKind('connector')
      .filter(({ data }) => data.state === 'connected')
      .map(({ data }) => `${data.provider}: ${[...data.services].sort().join(', ')}`)
      .sort();
    return JSON.stringify({ availableTools: descriptions, connectedServices: connectors });
  };

  return {
    capabilities,
    async inventory(): Promise<ReviewInventory | undefined> {
      const conversation = store.byKind('conversation').find(({ data }) => data.kind === 'main');
      if (!conversation) return undefined;
      const entries: ReviewInventory['entries'] = [];
      for (const { name } of skills.list()) {
        const { description, body, files } = skills.read(name);
        entries.push({
          key: `skill/${name}`,
          fingerprint: hash([description, body, skills.attachmentFingerprints(name, files)]),
          summary: JSON.stringify({
            skill: name,
            description,
            body: body.slice(0, 600),
            attachments: files.slice(0, 20),
          }),
        });
      }
      for (const kind of ['schedule', 'watcher', 'webhook'] as const) {
        for (const { id, data } of store.byKind(kind)) {
          const details = {
            kind,
            title: data.title,
            enabled: data.enabled,
            run: data.run,
            command: 'command' in data ? data.command : undefined,
            repeat: 'repeat' in data ? data.repeat : undefined,
          };
          entries.push({
            key: id,
            fingerprint: hash(details),
            summary: JSON.stringify({
              ...details,
              run: details.run.slice(0, 600),
              command: details.command?.slice(0, 300),
            }),
          });
        }
      }
      const home = await workspace?.inventory().catch((error: unknown) => {
        console.warn('Arbeitsplatzbestand konnte nicht gelesen werden', error);
        return undefined;
      });
      for (const file of home?.files ?? [])
        entries.push({
          key: `file/${file.path}`,
          fingerprint: file.fingerprint,
          summary: JSON.stringify({ workspaceFile: file.path }),
        });
      if (home?.cron)
        entries.push({
          key: 'crontab',
          fingerprint: home.cron.fingerprint,
          summary: JSON.stringify({ crontab: home.cron.schedules }),
        });
      return {
        conversationId: conversation.id,
        capability: hash([version, capabilities()]),
        partial: Boolean(workspace && (!home || home.truncated)),
        entries,
      };
    },
  };
}
