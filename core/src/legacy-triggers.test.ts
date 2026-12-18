import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { legacyCommand, legacyRun, migrateTriggers, shellQuote } from './legacy-triggers.js';
import { Store } from './store.js';

describe('alte Auslöser', () => {
  it('setzt Texte sicher in Anführungszeichen', () => {
    const text = `It's "$HOME" \`date\``;
    expect(
      execFileSync('bash', ['-c', `printf %s ${shellQuote(text)}`], { encoding: 'utf8' }),
    ).toBe(text);
  });

  it('baut den Ablauf aus Auftrag, Filter-Skript und Verzögerung', () => {
    expect(legacyRun({ instruction: 'Briefing' })).toBe("jarvos-prompt 'Briefing'");
    expect(legacyRun({ instruction: 'Preis melden', script: 'curl -s x', delayMinutes: 20 })).toBe(
      [
        'filter() {',
        'curl -s x',
        '}',
        'out=$(filter)',
        '[ -n "$out" ] || exit 0',
        'sleep 1200',
        `jarvos-prompt 'Preis melden' "$out"`,
      ].join('\n'),
    );
  });

  it('verlegt den Filter eines Beobachters in seinen Befehl', () => {
    expect(legacyCommand({ command: 'docker events', pattern: 'die', ignoreCase: true })).toBe(
      "( docker events ) 2>&1 | grep --line-buffered -Ei -e 'die'",
    );
    expect(legacyCommand({ command: 'x' })).toBeNull();
  });

  it('übernimmt gespeicherte Auslöser einmalig', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'jarvos-')), 'db.sqlite');
    const first = new Store(path);
    const { id } = first.dispatch(
      {
        type: 'object.create',
        kind: 'watcher',
        data: { title: 'Abstürze', command: 'x', run: 'y' },
      },
      'system',
    );
    // So hätte eine ältere Version den Beobachter geschrieben: Filter und Auftrag statt Ablauf.
    new DatabaseSync(path).exec(
      `UPDATE objects SET data = '{"title":"Abstürze","command":"docker events","pattern":"die","instruction":"Schau nach","enabled":true}'`,
    );

    const store = new Store(path);
    expect(migrateTriggers(store)).toBe(1);
    expect(store.get(id)?.data).toMatchObject({
      command: "( docker events ) 2>&1 | grep --line-buffered -E -e 'die'",
      run: "jarvos-prompt 'Schau nach'",
      runError: null,
    });
    expect(store.get(id)?.data).not.toHaveProperty('pattern');
    expect(migrateTriggers(store)).toBe(0);
  });
});
