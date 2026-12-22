import type { MoveStatus } from '@jarvos/schema';
import { useEffect, useState } from 'react';
import { CopyButton } from '@/components/copy-button';
import { ErrorNote } from '@/components/error-note';
import { Meter } from '@/components/meter';
import { Section } from '@/components/section';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { formatDateTime } from '@/format';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { MigrationReview } from '@/migration/MigrationReview';
import { useAction } from '@/useAction';
import { formatSize } from '@/workspace/paths';

/** Der Auftrag für den bisherigen Assistenten: was er schicken soll und wie es technisch geht. */
function usePrompt(info: MoveStatus | undefined): string {
  const { t } = useI18n();
  if (!info?.url || !info.password) return '';
  return [
    t('migration.prompt'),
    ...(info.chats === false ? [t('migration.withoutChats')] : []),
    `${t('migration.address')} ${info.url}\n${t('migration.password')} ${info.password}`,
    t('migration.protocol'),
    [
      `1. POST /login   Authorization: Bearer ${info.password}   Body: {} → token`,
      `2. POST /upload   Authorization: Bearer <token>   Body: {"name":"memory/01.md","text":"…"} ${t('migration.or')} {"name":"skills/demo/run.sh","base64":"…"}`,
      '3. POST /finish   Authorization: Bearer <token>   Body: {} → 202',
    ].join('\n'),
    t('migration.complete'),
  ].join('\n\n');
}

/**
 * Der Import von einem früheren Assistenten: erst die Übergabe, dann das Einsortieren im
 * Hintergrund und zuletzt die Prüfung. `onSkip` bietet beim Einrichten den Neuanfang an.
 */
export function MigrationSettings({
  creatureName,
  onBusy,
  onSkip,
}: {
  creatureName: string;
  onBusy?: (busy: boolean) => void;
  onSkip?: () => void;
}) {
  const { t, locale } = useI18n();
  const { attempt, client, error } = useAction();
  const { data, error: loadError, reload } = useRemote('migration.status', {}, null);
  const [chats, setChats] = useState(true);
  const [pending, setPending] = useState(false);
  const prompt = usePrompt(data);
  const state = data?.state;
  const open = state === 'waiting' || state === 'receiving';
  const running = open || state === 'sorting';

  useEffect(() => {
    onBusy?.(
      pending || running || state === 'review' || state === 'failed' || (!state && !loadError),
    );
  }, [pending, running, state, onBusy, loadError]);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(reload, 2500);
    return () => {
      clearInterval(timer);
    };
  }, [running, reload]);

  async function act(request: () => Promise<unknown>) {
    setPending(true);
    await attempt(request);
    reload();
    setPending(false);
  }

  const applied = data?.applied ?? 0;
  const nothing =
    state === 'review' ? data?.review?.changes.length === 0 : state === 'done' && applied === 0;
  const text = !state
    ? null
    : nothing
      ? t(
          state === 'review' ? 'migration.state.reviewEmpty' : 'migration.state.doneWithoutChanges',
          {
            name: creatureName,
          },
        )
      : t(`migration.state.${state}`, { name: creatureName, count: applied });
  const step = open
    ? t('migration.step.transfer')
    : state === 'sorting' || state === 'review' || state === 'failed'
      ? t('migration.step.sort')
      : undefined;

  return (
    <Section title={step} description={t('migration.hint', { name: creatureName })}>
      <div className="grid min-w-0 grid-cols-1 gap-4 text-sm">
        {text && <p role="status">{text}</p>}

        {(state === 'idle' || state === 'done') && (
          <label className="flex items-center gap-2.5">
            <Checkbox
              checked={chats}
              onCheckedChange={(checked) => {
                setChats(checked === true);
              }}
            />
            {t('migration.chats')}
          </label>
        )}

        {open && !data?.online && (
          <p className="text-muted-foreground">{t('migration.connecting')}</p>
        )}
        {prompt && (
          <div className="relative min-w-0">
            <pre className="max-h-64 overflow-auto rounded-xl bg-muted p-3 pr-12 font-sans text-sm whitespace-pre-wrap wrap-anywhere">
              {prompt}
            </pre>
            <div className="absolute top-1 right-1">
              <CopyButton text={prompt} label={t('common.copy')} />
            </div>
          </div>
        )}
        {open && data && data.files.length > 0 && (
          <details>
            <summary className="cursor-pointer">
              {t('migration.files', {
                count: data.files.length,
                size: formatSize(data.bytes, locale),
              })}
            </summary>
            <ul className="mt-2 max-h-48 overflow-auto rounded-xl bg-muted p-3 wrap-anywhere">
              {data.files.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </details>
        )}
        {data?.expires && (
          <p className="text-muted-foreground">
            {t('migration.expires', { time: formatDateTime(data.expires, locale) })}
          </p>
        )}

        {state === 'sorting' && (
          <Meter label={t('migration.progress')} value={(data?.progress ?? 0) * 100} />
        )}

        {data?.open && (
          <div className="grid gap-1 rounded-xl bg-muted p-3">
            <strong className="font-medium">{t('migration.openPoints')}</strong>
            <p className="whitespace-pre-wrap wrap-anywhere">{data.open}</p>
          </div>
        )}
        {data?.left && data.left.length > 0 && (
          <details>
            <summary className="cursor-pointer">
              {t('migration.left', { count: data.left.length })}
            </summary>
            <p className="mt-2 text-muted-foreground wrap-anywhere">{data.left.join(', ')}</p>
          </details>
        )}
        {state === 'review' && data?.review && (
          <MigrationReview
            key={data.review.id}
            review={data.review}
            pending={pending}
            onAccept={(accept) => {
              const id = data.review?.id ?? '';
              void act(() => client.request('migration.review', { id, accept }));
            }}
          />
        )}

        <div className="flex flex-wrap gap-2 empty:hidden">
          {(state === 'idle' || state === 'done') && (
            <Button
              disabled={pending}
              variant={state === 'done' ? 'secondary' : 'default'}
              onClick={() => void act(() => client.request('migration.open', { chats }))}
            >
              {t('migration.open')}
            </Button>
          )}
          {onSkip && (state === 'idle' || state === 'unavailable') && (
            <Button variant="secondary" disabled={pending} onClick={onSkip}>
              {t('migration.fresh')}
            </Button>
          )}
          {((open && data && data.files.length > 0) || state === 'failed') && (
            <Button
              disabled={pending}
              onClick={() => void act(() => client.request('migration.finish', {}))}
            >
              {t(state === 'failed' ? 'migration.retry' : 'migration.finish')}
            </Button>
          )}
          {(running || state === 'failed') && (
            <Button
              disabled={pending}
              variant="secondary"
              onClick={() => {
                if (!data?.files.length || window.confirm(t('migration.confirm')))
                  void act(() => client.request('migration.cancel', {}));
              }}
            >
              {t('migration.cancel')}
            </Button>
          )}
        </div>
        <ErrorNote error={error ?? loadError} />
      </div>
    </Section>
  );
}
