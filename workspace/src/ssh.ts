import { execFile } from 'node:child_process';
import { appendFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { CommandResult, SshHostKey, SshRequest } from '@jarvos/schema';
import { execute } from './exec.js';

const run = promisify(execFile);
const ASKPASS = fileURLToPath(new URL('../bin/jarvos-askpass', import.meta.url));

const quote = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`;
const knownHosts = (home: string): string => join(home, '.ssh', 'known_hosts');
/** So nennt `known_hosts` einen Rechner. */
const hostName = (host: string, port: number): string =>
  port === 22 ? host : `[${host}]:${String(port)}`;

/**
 * Verbindet sich mit einem anderen Rechner und führt dort einen Befehl aus oder überträgt
 * Dateien. Ein Schlüssel liegt nur für die Dauer der Verbindung in einer Datei, ein Passwort
 * reicht `jarvos-askpass` weiter. Unbekannte und geänderte Rechner lehnt `ssh` ab.
 */
export async function ssh(request: SshRequest, home: string): Promise<CommandResult> {
  const { host, port, user, secret, action, timeoutMs } = request;
  const scratch = await mkdtemp(join(tmpdir(), 'ssh-'));
  try {
    const options = [
      'StrictHostKeyChecking=yes',
      'UpdateHostKeys=no',
      `UserKnownHostsFile=${knownHosts(home)}`,
      'ConnectTimeout=15',
      'NumberOfPasswordPrompts=1',
    ];
    const args: string[] = [];
    const env: Record<string, string> = { LC_ALL: 'C' };
    if (secret?.startsWith('-----BEGIN')) {
      const file = join(scratch, 'key');
      await writeFile(file, secret, { mode: 0o600 });
      args.push('-i', file);
      options.push('IdentitiesOnly=yes', 'BatchMode=yes');
    } else if (secret) {
      Object.assign(env, {
        JARVOS_SSH_PASSWORD: secret,
        SSH_ASKPASS: ASKPASS,
        SSH_ASKPASS_REQUIRE: 'force',
      });
      options.push('PreferredAuthentications=password,keyboard-interactive');
    } else options.push('BatchMode=yes');
    for (const option of options) args.push('-o', option);

    const target = `${user}@${host.includes(':') ? `[${host}]` : host}`;
    const command =
      action.type === 'run'
        ? ['ssh', '-T', '-p', String(port), ...args, '--', `${user}@${host}`, action.command]
        : [
            'scp',
            '-r',
            '-P',
            String(port),
            ...args,
            '--',
            ...(action.type === 'upload'
              ? [action.local, `${target}:${action.remote}`]
              : [`${target}:${action.remote}`, action.local]),
          ];
    return await execute(command.map(quote).join(' '), { cwd: home, timeoutMs, env });
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

/** Fragt einen Rechner nach seinen Schlüsseln, ohne ihm schon zu vertrauen. */
export async function scanHost(host: string, port: number): Promise<SshHostKey | null> {
  const { stdout: lines } = await run('ssh-keyscan', ['-T', '10', '-p', String(port), '--', host], {
    timeout: 20_000,
  }).catch(() => ({ stdout: '' }));
  if (!lines.trim()) return null;
  const listing = run('ssh-keygen', ['-lf', '-']);
  listing.child.stdin?.end(lines);
  const prints = (await listing).stdout.trim().split('\n');
  const best = prints.find((line) => line.includes('ED25519')) ?? prints[0];
  const fingerprint = best?.split(' ')[1];
  return fingerprint ? { lines, fingerprint } : null;
}

/** Merkt sich die bestätigten Schlüssel eines Rechners; frühere gelten nicht mehr. */
export async function trustHost(
  home: string,
  host: string,
  port: number,
  lines: string,
): Promise<void> {
  const file = knownHosts(home);
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await appendFile(file, '', { mode: 0o600 });
  await run('ssh-keygen', ['-R', hostName(host, port), '-f', file]);
  await appendFile(file, lines.endsWith('\n') ? lines : `${lines}\n`);
}
