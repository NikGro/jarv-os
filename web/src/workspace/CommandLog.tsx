import type { CommandRecord } from '@jarvos/schema';
import { ArrowDown, Eraser, History, LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CopyButton } from '@/components/copy-button';
import { IconButton } from '@/components/icon-button';
import { formatTime } from '@/format';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { cn } from '@/lib/utils';
import { Frame, FrameHeader, Resting } from '@/workspace/Frame';
import { shorten, visibleRecords } from '@/workspace/terminal';

/** Bis wann dieses Gerät den Verlauf ausblendet; der Verlauf selbst bleibt. */
const CLEARED_KEY = 'jarvos.terminal.cleared';
/** So nah am Ende gilt die Ansicht als „unten“ und folgt neuer Ausgabe. */
const NEAR_END = 40;

function Output({ text, error = false }: { text: string; error?: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const full = text.trimEnd();
  const short = shorten(full);
  return (
    <>
      {short.hidden && (
        <button
          type="button"
          className="w-fit cursor-pointer rounded-md font-sans text-xs text-muted-foreground underline underline-offset-2 outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        >
          {t(open ? 'workspace.log.less' : 'workspace.log.more')}
        </button>
      )}
      <pre className={cn('break-all whitespace-pre-wrap', error && 'text-destructive')}>
        {open ? full : short.text}
      </pre>
    </>
  );
}

/** Ein Befehl wie im Terminal: Eingabezeile, Ausgabe, und wie er endete. */
function Entry({ record }: { record: CommandRecord }) {
  const { t, locale } = useI18n();
  const { command, cwd, startedAt, result } = record;
  const failed = result !== null && (result.exitCode !== 0 || result.timedOut);
  const output = result ? [result.stdout, result.stderr].filter(Boolean).join('\n').trimEnd() : '';
  return (
    <li className="grid grid-cols-[minmax(0,1fr)] gap-1">
      <div className="flex items-baseline gap-2">
        <span className="shrink-0 text-muted-foreground select-none">
          {cwd ? `~/${cwd}` : '~'} $
        </span>
        <span className="min-w-0 flex-1 break-all whitespace-pre-wrap text-primary">{command}</span>
        <time dateTime={startedAt} className="shrink-0 text-xs text-muted-foreground">
          {formatTime(startedAt, locale)}
        </time>
        <span className="-my-2 -mr-2 shrink-0 self-start">
          <CopyButton text={command} label={t('workspace.log.copy_command')} />
        </span>
      </div>
      {result === null ? (
        <span className="flex items-center gap-1.5 text-muted-foreground" role="status">
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
          {t('workspace.log.running')}
        </span>
      ) : (
        <>
          {output && (
            <div className="flex items-start gap-2">
              <div className="grid min-w-0 flex-1 gap-1">
                {result.stdout && <Output text={result.stdout} />}
                {result.stderr && <Output text={result.stderr} error />}
              </div>
              <span className="-mt-1.5 -mr-2 shrink-0">
                <CopyButton text={output} label={t('workspace.log.copy_output')} />
              </span>
            </div>
          )}
          {failed && (
            <span className="text-xs text-destructive">
              {result.timedOut
                ? t('workspace.log.timeout')
                : t('workspace.log.exit', { code: String(result.exitCode ?? '?') })}
            </span>
          )}
        </>
      )}
    </li>
  );
}

/**
 * Was der Agent im Arbeitsplatz ausführt, live wie in einem Terminal. Nur zum Zuschauen: Alles
 * läuft über den Agenten. Leeren betrifft allein diese Ansicht auf diesem Gerät.
 */
export function CommandLog({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const history = useRemote('workspace.history', {}, 'commands');
  const [clearedAt, setClearedAt] = useState(() => localStorage.getItem(CLEARED_KEY));
  const [atEnd, setAtEnd] = useState(true);
  const scroller = useRef<HTMLDivElement>(null);
  const all = history.data ?? [];
  const records = visibleRecords(all, clearedAt);
  const last = records.at(-1);
  const running = last?.result === null;

  const toEnd = (behavior: ScrollBehavior) => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior });
  };
  // Neues erscheint unten; der Blick folgt, solange man nicht nach oben gescrollt hat.
  useEffect(() => {
    if (atEnd) toEnd('instant');
    // Nur neue Ausgabe bewegt die Ansicht, nicht das Scrollen selbst.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last?.id, last?.result]);

  const clear = () => {
    const at = all.at(-1)?.startedAt ?? new Date().toISOString();
    localStorage.setItem(CLEARED_KEY, at);
    setClearedAt(at);
    setAtEnd(true);
  };
  const showAll = () => {
    localStorage.removeItem(CLEARED_KEY);
    setClearedAt(null);
  };

  return (
    <Frame className="h-[max(280px,calc(var(--app-height)-var(--page-top)-var(--nav-height)-8.5rem))] md:h-[max(360px,calc(100dvh-12rem))]">
      <FrameHeader>
        <span className="min-w-0 flex-1 truncate px-1 text-sm text-muted-foreground">
          {t(running ? 'workspace.log.busy' : 'workspace.log.idle')}
        </span>
        {records.length < all.length && (
          <IconButton icon={History} label={t('workspace.log.show_all')} onClick={showAll} />
        )}
        <IconButton
          icon={Eraser}
          label={t('workspace.log.clear')}
          disabled={records.length === 0}
          onClick={clear}
        />
      </FrameHeader>
      <div className="relative min-h-0 flex-1">
        <div
          ref={scroller}
          className="h-full overflow-y-auto p-4 font-mono text-sm"
          aria-live="polite"
          onScroll={({ currentTarget: { scrollHeight, scrollTop, clientHeight } }) => {
            setAtEnd(scrollHeight - scrollTop - clientHeight < NEAR_END);
          }}
        >
          {history.error ? (
            <p className="text-destructive">{history.error}</p>
          ) : records.length > 0 ? (
            <ol className="grid grid-cols-[minmax(0,1fr)] gap-4">
              {records.map((record) => (
                <Entry key={record.id} record={record} />
              ))}
            </ol>
          ) : (
            history.data && (
              <div className="font-sans">
                <Resting>
                  {all.length > 0
                    ? t('workspace.log.cleared')
                    : t('workspace.log.empty', { name: creatureName })}
                </Resting>
              </div>
            )
          )}
        </div>
        {!atEnd && (
          <IconButton
            icon={ArrowDown}
            variant="secondary"
            label={t('workspace.log.to_end')}
            className="absolute right-4 bottom-4 border shadow-sm"
            onClick={() => {
              toEnd('smooth');
            }}
          />
        )}
      </div>
    </Frame>
  );
}
