import type { CommandRecord } from '@jarvos/schema';
import { LoaderCircle } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { formatTime } from '@/format';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';

/** Ein Befehl wie im Terminal: Eingabezeile, Ausgabe, und wie er endete. */
function Entry({ record }: { record: CommandRecord }) {
  const { t, locale } = useI18n();
  const { command, cwd, startedAt, result } = record;
  const failed = result !== null && (result.exitCode !== 0 || result.timedOut);
  return (
    <li className="grid gap-1">
      <div className="flex items-baseline gap-2">
        <span className="shrink-0 text-muted-foreground select-none">
          {cwd ? `~/${cwd}` : '~'} $
        </span>
        <span className="min-w-0 flex-1 break-all whitespace-pre-wrap text-primary">{command}</span>
        <time dateTime={startedAt} className="shrink-0 text-xs text-muted-foreground">
          {formatTime(startedAt, locale)}
        </time>
      </div>
      {result === null ? (
        <span className="flex items-center gap-1.5 text-muted-foreground" role="status">
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
          {t('workspace.log.running')}
        </span>
      ) : (
        <>
          {result.stdout && (
            <pre className="break-all whitespace-pre-wrap">{result.stdout.trimEnd()}</pre>
          )}
          {result.stderr && (
            <pre className="break-all whitespace-pre-wrap text-destructive">
              {result.stderr.trimEnd()}
            </pre>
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
 * Was der Agent im Arbeitsplatz ausführt, live wie in einem Terminal. Nur zum Zuschauen;
 * eine eigene Shell gibt es im erweiterten Modus.
 */
export function CommandLog({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const history = useRemote('workspace.history', {}, 'commands');
  const scroller = useRef<HTMLDivElement>(null);
  const records = history.data ?? [];
  const last = records.at(-1);

  // Neues erscheint unten; der Blick folgt, wie in einem Terminal.
  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [last?.id, last?.result]);

  return (
    <div
      ref={scroller}
      className="h-[max(280px,calc(100dvh-22rem))] overflow-y-auto rounded-2xl border bg-background p-4 font-mono text-sm md:h-[max(360px,calc(100dvh-17rem))]"
      aria-live="polite"
    >
      {history.error ? (
        <p className="text-destructive">{history.error}</p>
      ) : records.length === 0 ? (
        <p className="font-sans text-muted-foreground">
          {t('workspace.log.empty', { name: creatureName })}
        </p>
      ) : (
        <ol className="grid gap-4">
          {records.map((record) => (
            <Entry key={record.id} record={record} />
          ))}
        </ol>
      )}
    </div>
  );
}
