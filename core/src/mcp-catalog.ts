import { z } from 'zod';
import type { McpEntry } from '@jarvos/schema';
import { endpoint } from './mcp-transport.js';
const curated: McpEntry[] = [
  {
    name: 'Microsoft Learn',
    endpoint: 'https://learn.microsoft.com/api/mcp',
    description: 'Microsoft Learn · Dokumentation',
  },
  {
    name: 'Cloudflare Docs',
    endpoint: 'https://docs.mcp.cloudflare.com/mcp',
    description: 'Cloudflare · Dokumentation',
  },
];
const entry = z.object({
  server: z.object({
    name: z.string().max(120),
    description: z.string().max(1000),
    remotes: z.array(z.object({ type: z.string(), url: z.string().max(1500) })),
  }),
});
export async function catalog(query: string) {
  const results = curated.filter((e) => e.name.toLowerCase().includes(query.toLowerCase()));
  const url = new URL('https://registry.modelcontextprotocol.io/v0.1/servers');
  url.searchParams.set('limit', '60');
  url.searchParams.set('version', 'latest');
  if (query) url.searchParams.set('search', query);
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: 'error' });
    if (!response.ok) throw new Error();
    const data = z.object({ servers: z.array(z.unknown()) }).parse(await response.json());
    for (const item of data.servers) {
      const row = entry.safeParse(item);
      if (!row.success) continue;
      const { name, description, remotes } = row.data.server;
      for (const r of remotes) {
        if (r.type !== 'streamable-http' || r.url.includes('{')) continue;
        try {
          const address = endpoint(r.url).href;
          if (!results.some((e) => e.endpoint === address))
            results.push({ name, description, endpoint: address });
        } catch {
          continue;
        }
      }
    }
  } catch {
    if (!results.length) throw new Error('MCP Registry nicht erreichbar.');
  }
  return results;
}
