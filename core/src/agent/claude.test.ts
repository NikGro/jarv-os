import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it } from 'vitest';
import { mapSdkMessage } from './claude.js';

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

  it('erkennt fehlenden Zugang', () => {
    expect(mapSdkMessage(as({ type: 'assistant', error: 'authentication_failed' }))).toMatchObject({
      type: 'error',
      reason: 'not_connected',
    });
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
