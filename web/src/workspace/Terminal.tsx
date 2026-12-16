import { SYNC_PROTOCOL, TERMINAL_PATH, type TerminalInput } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import { createTheme, defaultCreatureColor } from '@jarvos/theme';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal as XTerm } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n.js';
import { useJarvState } from '../jarv.js';
import { useThemePreference } from '../theme.js';

type State = 'connecting' | 'open' | 'closed';

/** Tasten, die auf Touch-Tastaturen fehlen. */
const keys = [
  ['Esc', '\x1b'],
  ['Tab', '\t'],
  ['Ctrl+C', '\x03'],
  ['Ctrl+D', '\x04'],
  ['↑', '\x1b[A'],
  ['↓', '\x1b[B'],
] as const;

function terminalUrl(cols: number, rows: number): string {
  const url = new URL(TERMINAL_PATH, location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  url.search = new URLSearchParams({ cols: String(cols), rows: String(rows) }).toString();
  return url.toString();
}

/**
 * Ein Terminal im Arbeitsplatz. Der Browser meldet sich über das Sitzungs-Cookie an; der
 * Core reicht Ein- und Ausgaben an die Shell im Arbeitsplatz durch.
 */
export default function Terminal() {
  const { t } = useI18n();
  const { mode } = useThemePreference();
  const { objects } = useJarvState();
  const color = objectsOfKind(objects, 'creature')[0]?.data.color ?? defaultCreatureColor;
  const container = useRef<HTMLDivElement>(null);
  const terminal = useRef<XTerm>(null);
  const socket = useRef<WebSocket>(null);
  const [state, setState] = useState<State>('connecting');
  const [session, setSession] = useState(0);

  const send = (message: TerminalInput) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message));
  };

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const term = new XTerm({
      cursorBlink: true,
      fontFamily: getComputedStyle(element).getPropertyValue('--mono') || 'monospace',
      fontSize: 14,
      scrollback: 5000,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(element);
    fit.fit();
    terminal.current = term;

    const ws = new WebSocket(terminalUrl(term.cols, term.rows), [SYNC_PROTOCOL]);
    ws.binaryType = 'arraybuffer';
    socket.current = ws;
    setState('connecting');
    ws.onopen = () => {
      setState('open');
      term.focus();
    };
    ws.onmessage = (event: MessageEvent<ArrayBuffer | string>) => {
      term.write(typeof event.data === 'string' ? event.data : new Uint8Array(event.data));
    };
    ws.onclose = () => {
      setState('closed');
    };
    const input = term.onData((data) => {
      send({ type: 'input', data });
    });
    const resize = term.onResize(({ cols, rows }) => {
      send({ type: 'resize', cols, rows });
    });
    const observer = new ResizeObserver(() => {
      fit.fit();
    });
    observer.observe(element);

    return () => {
      observer.disconnect();
      input.dispose();
      resize.dispose();
      ws.close();
      term.dispose();
      terminal.current = null;
      socket.current = null;
    };
  }, [session]);

  useEffect(() => {
    const theme = createTheme(color, mode);
    if (terminal.current) {
      terminal.current.options.theme = {
        background: theme.background,
        foreground: theme.text,
        cursor: theme.accent,
        cursorAccent: theme.background,
        selectionBackground: theme.accentSoft,
      };
    }
  }, [color, mode, session]);

  return (
    <div className="workspace-terminal">
      <div className="terminal-screen" ref={container} />
      <div className="terminal-bar">
        <div className="terminal-keys">
          {keys.map(([label, data]) => (
            <button
              key={label}
              type="button"
              className="chip"
              disabled={state !== 'open'}
              onClick={() => {
                send({ type: 'input', data });
                terminal.current?.focus();
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <span className={`terminal-state ${state}`} role="status">
          {t(`workspace.terminal.${state}`)}
        </span>
        {state === 'closed' && (
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              setSession((s) => s + 1);
            }}
          >
            {t('workspace.terminal.reconnect')}
          </button>
        )}
      </div>
    </div>
  );
}
