import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { ProgramStore } from './programs.js';
import { createWorkspaceServer } from './server.js';

const home = resolve(process.env.JARVOS_HOME ?? homedir());
mkdirSync(home, { recursive: true });
const keyFile = process.env.JARVOS_WORKSPACE_KEY_FILE ?? '/run/jarvos/arbeitsplatz-schluessel';
const port = Number(process.env.JARVOS_WORKSPACE_PORT ?? 7070);

/** Den Schlüssel legt der Core an; bis dahin lehnt der Dienst alles ab. */
function key(): string | undefined {
  try {
    return readFileSync(keyFile, 'utf8').trim() || undefined;
  } catch {
    return undefined;
  }
}

const programs = new ProgramStore(home);
const server = createWorkspaceServer({ home, key, programs });
server.listen(port, process.env.JARVOS_WORKSPACE_HOST ?? '0.0.0.0', () => {
  console.log(`Arbeitsplatz bereit: Zuhause ${home}, Port ${String(port)}`);
});
programs.start().catch((error: unknown) => {
  console.error('Programme lassen sich nicht wieder einrichten', error);
});

const shutdown = (): void => {
  programs.stop();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
