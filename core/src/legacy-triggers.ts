import { PROMPT_COMMAND } from '@jarvos/schema';
import type { Store } from './store.js';

/** Felder, die Auslöser vor dem freien Ablauf hatten. */
interface LegacyTrigger {
  instruction?: unknown;
  script?: unknown;
  delayMinutes?: unknown;
  command?: unknown;
  pattern?: unknown;
  ignoreCase?: unknown;
  run?: unknown;
}

/** Setzt einen Text für Bash in einfache Anführungszeichen. */
export function shellQuote(text: string): string {
  return `'${text.replaceAll("'", `'\\''`)}'`;
}

/**
 * Baut aus den früheren Bausteinen eines Auslösers (Filter-Skript, Verzögerung, Auftrag)
 * den gleichwertigen Ablauf.
 */
export function legacyRun({ instruction, script, delayMinutes }: LegacyTrigger): string {
  const task = typeof instruction === 'string' && instruction.trim() ? instruction.trim() : '…';
  const lines: string[] = [];
  const filter = typeof script === 'string' && script.trim() ? script.trim() : null;
  if (filter) lines.push('filter() {', filter, '}', 'out=$(filter)', '[ -n "$out" ] || exit 0');
  if (typeof delayMinutes === 'number' && delayMinutes > 0) {
    lines.push(`sleep ${String(Math.round(delayMinutes * 60))}`);
  }
  lines.push(`${PROMPT_COMMAND} ${shellQuote(task)}${filter ? ' "$out"' : ''}`);
  return lines.join('\n');
}

/** Der Befehl eines früheren Beobachters, mit seinem Filter jetzt im Befehl selbst. */
export function legacyCommand({ command, pattern, ignoreCase }: LegacyTrigger): string | null {
  if (typeof command !== 'string' || typeof pattern !== 'string' || !pattern) return null;
  const flags = ignoreCase === true ? '-Ei' : '-E';
  return `( ${command} ) 2>&1 | grep --line-buffered ${flags} -e ${shellQuote(pattern)}`;
}

/**
 * Bringt Auslöser aus älteren Versionen einmalig ins heutige Format: Ihr Ablauf entsteht aus
 * Auftrag, Filter-Skript und Verzögerung, der Filter eines Beobachters wandert in seinen
 * Befehl. Gibt zurück, wie viele es waren.
 */
export function migrateTriggers(store: Store): number {
  let count = 0;
  for (const object of Object.values(store.objects)) {
    if (object.kind !== 'schedule' && object.kind !== 'webhook' && object.kind !== 'watcher') {
      continue;
    }
    const data = object.data as LegacyTrigger;
    if (typeof data.run === 'string') continue;
    const command = object.kind === 'watcher' ? legacyCommand(data) : null;
    try {
      store.dispatch(
        {
          type: 'object.update',
          id: object.id,
          changes: { run: legacyRun(data), ...(command && { command }) },
        },
        'system',
      );
      count += 1;
    } catch (error) {
      console.warn(`Auslöser ${object.id} nicht übernommen:`, error);
    }
  }
  return count;
}
