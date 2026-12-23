import { describe, expect, it } from 'vitest';
import { shorten, visibleRecords } from '@/workspace/terminal';

describe('Terminal', () => {
  it('kürzt lange Ausgaben auf ihr Ende', () => {
    expect(shorten('kurz')).toEqual({ text: 'kurz', hidden: false });
    const lines = Array.from({ length: 30 }, (_, index) => `Zeile ${String(index)}`);
    expect(shorten(lines.join('\n'))).toEqual({ text: lines.slice(-12).join('\n'), hidden: true });
    expect(shorten('x'.repeat(5000))).toEqual({ text: 'x'.repeat(1200), hidden: true });
  });

  it('blendet beim Leeren alles Bisherige aus, nur Laufendes bleibt', () => {
    const records = [
      { startedAt: '2026-01-01T10:00:00Z', result: {} },
      { startedAt: '2026-01-01T10:01:00Z', result: null },
      { startedAt: '2026-01-01T10:03:00Z', result: {} },
    ];
    expect(visibleRecords(records, null)).toEqual(records);
    expect(visibleRecords(records, '2026-01-01T10:02:00Z')).toEqual(records.slice(1));
  });
});
