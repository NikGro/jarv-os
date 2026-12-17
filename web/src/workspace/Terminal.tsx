import { SYNC_PROTOCOL, TERMINAL_PATH, type TerminalInput } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import { createTheme, defaultCreatureColor } from '@jarvos/theme';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal as XTerm } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { cn } from '@/lib/utils';
import { useThemePreference } from '@/theme';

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
      fontFamily: getComputedStyle(element).getPropertyValue('--font-mono') || 'monospace',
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
    <div className="grid h-[max(280px,calc(100dvh-22rem))] grid-rows-[minmax(0,1fr)_auto] overflow-hidden rounded-2xl border bg-background md:h-[max(360px,calc(100dvh-17rem))]">
      <div className="min-h-0 overflow-hidden pt-2.5 pl-3" ref={container} />
      <div className="flex items-center gap-2.5 border-t px-3 py-2">
        <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
          {keys.map(([label, data]) => (
            <Button
              key={label}
              variant="secondary"
              size="sm"
              className="h-7 rounded-full px-2.5 font-mono text-xs"
              disabled={state !== 'open'}
              onClick={() => {
                send({ type: 'input', data });
                terminal.current?.focus();
              }}
            >
              {label}
            </Button>
          ))}
        </div>
        <span
          className={cn(
            'text-xs whitespace-nowrap',
            state === 'open' ? 'text-success' : 'text-muted-foreground',
          )}
          role="status"
        >
          {t(`workspace.terminal.${state}`)}
        </span>
        {state === 'closed' && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setSession((s) => s + 1);
            }}
          >
            {t('workspace.terminal.reconnect')}
          </Button>
        )}
      </div>
    </div>
  );
}
