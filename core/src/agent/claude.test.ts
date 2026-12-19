import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it } from 'vitest';
import { limitOf, mapSdkMessage, usageWindows } from './claude.js';

const as = (value: unknown) => value as SDKMessage;

describe('mapSdkMessage', () => {
  it('liefert Textstücke nur vom Hauptagenten', () => {
    const delta = {
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'text_delta', text: 'Hi' },
    };
    expect(
      mapSdkMessage(as({ type: 'stream_event', parent_tool_use_id: null, event: delta })),
    ).toEqual({ type: 'text', delta: 'Hi' });
    expect(
      mapSdkMessage(as({ type: 'stream_event', parent_tool_use_id: 'tool-1', event: delta })),
    ).toBeNull();
  });

  it('meldet Werkzeuge ohne Präfix, sobald der Agent sie aufruft', () => {
    const start = (name: string) =>
      mapSdkMessage(
        as({
          type: 'stream_event',
          parent_tool_use_id: null,
          event: {
            type: 'content_block_start',
            index: 1,
            content_block: { type: 'tool_use', name },
          },
        }),
      );
    expect(start('mcp__jarvos__create_task')).toEqual({ type: 'tool', name: 'create_task' });
    expect(start('other')).toEqual({ type: 'tool', name: 'other' });
  });

  it('meldet Nachdenken und Ergebnisse der Werkzeuge', () => {
    expect(
      mapSdkMessage(
        as({
          type: 'stream_event',
          parent_tool_use_id: null,
          event: { type: 'content_block_start', index: 0, content_block: { type: 'thinking' } },
        }),
      ),
    ).toEqual({ type: 'thinking' });
    const results = (...errors: boolean[]) =>
      mapSdkMessage(
        as({
          type: 'user',
          parent_tool_use_id: null,
          message: {
            role: 'user',
            content: errors.map((is_error) => ({
              type: 'tool_result',
              tool_use_id: 't',
              is_error,
            })),
          },
        }),
      );
    expect(results(false)).toEqual({ type: 'tool_result', ok: true });
    expect(results(false, true)).toEqual({ type: 'tool_result', ok: false });
    expect(results()).toBeNull();
  });

  it('meldet Start, Fortschritt und Ende von Subagenten', () => {
    expect(
      mapSdkMessage(
        as({
          type: 'system',
          subtype: 'task_started',
          task_id: 't1',
          description: 'Recherche',
          prompt: 'Suche …',
        }),
      ),
    ).toEqual({ type: 'subagent_started', id: 't1', title: 'Recherche', prompt: 'Suche …' });
    const progress = (fields: object) =>
      mapSdkMessage(
        as({ type: 'system', subtype: 'task_progress', task_id: 't1', description: '', ...fields }),
      );
    expect(progress({ last_tool_name: 'mcp__jarvos__search_journal' })).toEqual({
      type: 'subagent_progress',
      id: 't1',
      text: 'search_journal',
    });
    expect(progress({ summary: 'Liest Notizen', last_tool_name: 'x' })).toMatchObject({
      text: 'Liest Notizen',
    });
    expect(progress({})).toBeNull();
    expect(
      mapSdkMessage(
        as({
          type: 'system',
          subtype: 'task_notification',
          task_id: 't1',
          status: 'completed',
          summary: 'Gefunden.',
          output_file: '',
        }),
      ),
    ).toEqual({ type: 'subagent_ended', id: 't1', state: 'done', summary: 'Gefunden.' });
  });

  it('erkennt fehlenden Zugang', () => {
    expect(mapSdkMessage(as({ type: 'assistant', error: 'authentication_failed' }))).toMatchObject({
      type: 'error',
      reason: 'not_connected',
    });
  });

  it('erkennt ein erschöpftes Kontingent und wann es zurückgesetzt wird', () => {
    expect(mapSdkMessage(as({ type: 'assistant', error: 'rate_limit' }))).toMatchObject({
      type: 'error',
      reason: 'limited',
    });
    const event = (status: string, resetsAt?: number) =>
      as({ type: 'rate_limit_event', rate_limit_info: { status, resetsAt } });
    expect(limitOf(event('rejected', 1_797_588_000))).toBe('2026-12-18T10:00:00.000Z');
    expect(limitOf(event('rejected'))).toBeNull();
    expect(limitOf(event('allowed'))).toBe(false);
    expect(
      limitOf(
        as({ type: 'system', subtype: 'api_retry', usage_limit: { resets_at: 1_797_588_000 } }),
      ),
    ).toBe('2026-12-18T10:00:00.000Z');
    expect(limitOf(as({ type: 'system', subtype: 'api_retry' }))).toBeUndefined();
  });

  it('meldet Abschluss mit Sitzung und Fehler mit Grund', () => {
    expect(
      mapSdkMessage(
        as({ type: 'result', subtype: 'success', is_error: false, result: 'ok', session_id: 's1' }),
      ),
    ).toEqual({ type: 'done', sessionId: 's1' });
    expect(
      mapSdkMessage(
        as({ type: 'result', subtype: 'error_max_turns', errors: ['zu viele'], session_id: 's1' }),
      ),
    ).toEqual({ type: 'error', reason: 'failed', detail: 'zu viele' });
  });
});

describe('usageWindows', () => {
  it('nimmt bekannte Fenster und Modell-Fenster, lässt leere weg', () => {
    expect(
      usageWindows({
        five_hour: { utilization: 42, resets_at: '2026-12-18T15:00:00Z' },
        seven_day: { utilization: null, resets_at: null },
        seven_day_opus: null,
        seven_day_sonnet: { utilization: 10, resets_at: '2026-12-21T08:00:00Z' },
        model_scoped: [{ display_name: 'Fable', utilization: 95, resets_at: null }],
      }),
    ).toEqual([
      { kind: 'five_hour', label: null, utilization: 42, resetsAt: '2026-12-18T15:00:00Z' },
      { kind: 'model', label: 'Sonnet', utilization: 10, resetsAt: '2026-12-21T08:00:00Z' },
      { kind: 'model', label: 'Fable', utilization: 95, resetsAt: null },
    ]);
  });
});
