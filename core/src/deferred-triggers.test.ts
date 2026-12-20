import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { DeferredTriggers } from './deferred-triggers.js';

it('stellt wartende Aufträge wieder her und hält die Zustell-ID bei einem Fehler fest', () => {
  const dir = mkdtempSync(join(tmpdir(), 'jarv-trigger-queue-'));
  try {
    new DeferredTriggers(dir).enqueue('chat', 'Privater Auftrag');
    expect(readFileSync(join(dir, 'ausloeser-warteschlange.json'), 'utf8')).not.toContain(
      'Privater Auftrag',
    );
    const interrupted = new DeferredTriggers(dir);
    let first = '';
    expect(() => {
      interrupted.drain((batch) => {
        first = batch.id;
        throw new Error('Zustellung abgebrochen');
      });
    }).toThrow('Zustellung abgebrochen');
    const recovered = new DeferredTriggers(dir);
    recovered.enqueue('chat', 'Weiterer Auftrag');
    const post = vi.fn();
    recovered.drain(post);
    expect(post).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ id: first, count: 1 }),
      'Privater Auftrag',
    );
    expect(post).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ count: 1 }),
      'Weiterer Auftrag',
    );
    recovered.drain(post);
    expect(post).toHaveBeenCalledTimes(2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
