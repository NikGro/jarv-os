import { existsSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SystemStatus } from '@jarvos/schema';
import { expect, it, onTestFinished, vi } from 'vitest';
import { System } from './system.js';

const STATUS: SystemStatus = {
  version: '2026.12.1',
  available: '2026.12.2',
  notes: 'Neues',
  state: 'idle',
  ready: false,
  progress: null,
  remainingSeconds: null,
  checkedAt: '2026-12-22T10:00:00Z',
};

function setup(preload: boolean) {
  const dir = mkdtempSync(join(tmpdir(), 'system-'));
  const system = new System(dir, () => preload);
  onTestFinished(() => {
    system.close();
  });
  const changed = vi.fn();
  system.changes.subscribe(changed);
  return {
    system,
    requested: (name: string) => existsSync(join(dir, 'requests', name)),
    done: (name: string) => {
      rmSync(join(dir, 'requests', name));
    },
    /** So wie das System: daneben schreiben und umbenennen. */
    report: async (status: Partial<SystemStatus>) => {
      changed.mockClear();
      writeFileSync(join(dir, 'status', 'neu'), JSON.stringify({ ...STATUS, ...status }));
      renameSync(join(dir, 'status', 'neu'), join(dir, 'status', 'status.json'));
      await vi.waitFor(() => {
        expect(changed).toHaveBeenCalled();
      });
    },
  };
}

it('liest den Zustand des Betriebssystems und gibt Aufträge ab', async () => {
  const { system, report, requested } = setup(false);
  expect(system.status()).toBeNull();
  await report({});
  expect(system.status()).toEqual(STATUS);
  expect(requested('load')).toBe(false);
  system.request('install');
  expect(requested('install')).toBe(true);
});

it('lädt eine gefundene Version im Voraus, je Suche einmal', async () => {
  const { report, requested, done } = setup(true);
  await report({ state: 'checking' });
  expect(requested('load')).toBe(false);
  await report({});
  expect(requested('load')).toBe(true);
  done('load');
  await report({});
  expect(requested('load')).toBe(false);
  await report({ checkedAt: '2026-12-22T16:00:00Z', ready: true });
  expect(requested('load')).toBe(false);
  await report({ checkedAt: '2026-12-22T22:00:00Z' });
  expect(requested('load')).toBe(true);
});
