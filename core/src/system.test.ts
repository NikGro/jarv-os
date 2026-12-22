import { existsSync, mkdtempSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished, vi } from 'vitest';
import { System } from './system.js';

it('liest den Zustand des Betriebssystems und gibt Aufträge ab', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'system-'));
  const system = new System(dir);
  onTestFinished(() => {
    system.close();
  });
  const changed = vi.fn();
  system.changes.subscribe(changed);
  expect(system.status()).toBeNull();

  const status = {
    version: '2026.12.1',
    available: '2026.12.2',
    notes: 'Neues',
    state: 'idle',
    checkedAt: '2026-12-22T10:00:00Z',
  };
  // So wie das System: daneben schreiben und umbenennen.
  writeFileSync(join(dir, 'status', 'neu'), JSON.stringify(status));
  renameSync(join(dir, 'status', 'neu'), join(dir, 'status', 'status.json'));
  await vi.waitFor(() => {
    expect(changed).toHaveBeenCalled();
  });
  expect(system.status()).toEqual(status);

  system.request('install');
  expect(existsSync(join(dir, 'requests', 'install'))).toBe(true);
});
