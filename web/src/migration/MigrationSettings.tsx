import type { MoveStatus } from '@jarvos/schema';
import { ArrowRight, Check, CircleHelp, Copy, FileQuestion, Files } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ErrorNote } from '@/components/error-note';
import { Meter } from '@/components/meter';
import { Section } from '@/components/section';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { formatDateTime } from '@/format';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { copyText } from '@/lib/clipboard';
import { Disclosure } from '@/components/disclosure';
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

/** Der Auftrag zum Kopieren; nachlesen lässt er sich auf Wunsch. */
function Prompt({ text }: { text: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid min-w-0 gap-2">
      <Button
        className="justify-self-start"
        onClick={() => {
          void copyText(text).then(() => {
            setCopied(true);
          });
        }}
      >
        {copied ? <Check /> : <Copy />}
        {t(copied ? 'common.copied' : 'migration.copy')}
      </Button>
      <Disclosure label={t('migration.show')}>
        <p className="whitespace-pre-wrap wrap-anywhere text-muted-foreground">{text}</p>
      </Disclosure>
    </div>
  );
}

/**
 * Der Import von einem früheren Assistenten: erst die Übergabe, dann das Einsortieren im
 * Hintergrund und zuletzt die Prüfung. Mit `onNext` ist er ein Schritt der Einrichtung.
 */
export function MigrationSettings({
  creatureName,
  onNext,
}: {
  creatureName: string;
  onNext?: () => void;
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
  // Bei der Einrichtung geht es nach dem Import weiter; sonst lässt er sich wiederholen.
  const startable = state === 'idle' || (state === 'done' && !onNext);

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
  const notes = (
    <>
      {data?.open && (
        <li>
          <Disclosure icon={CircleHelp} label={t('migration.openPoints')}>
            <p className="whitespace-pre-wrap wrap-anywhere text-muted-foreground">{data.open}</p>
          </Disclosure>
        </li>
      )}
      {data?.left && data.left.length > 0 && (
        <li>
          <Disclosure icon={FileQuestion} label={t('migration.left')} aside={data.left.length}>
            <p className="wrap-anywhere text-muted-foreground">{data.left.join(', ')}</p>
          </Disclosure>
        </li>
      )}
    </>
  );

  return (
    <Section title={step}>
      <div className="grid min-w-0 grid-cols-1 gap-4 text-sm">
        {text && <p role="status">{text}</p>}

        {startable && (
          <>
            <label className="flex items-center gap-2.5">
              <Checkbox
                checked={chats}
                onCheckedChange={(checked) => {
                  setChats(checked === true);
                }}
              />
              {t('migration.chats')}
            </label>
            <p className="text-xs text-muted-foreground">{t('migration.hint')}</p>
          </>
        )}

        {open && !data?.online && (
          <p className="text-muted-foreground">{t('migration.connecting')}</p>
        )}
        {prompt && <Prompt text={prompt} />}
        {open && data && data.files.length > 0 && (
          <Disclosure
            icon={Files}
            label={t('migration.files', { count: data.files.length })}
            aside={formatSize(data.bytes, locale)}
          >
            <ul className="max-h-48 overflow-auto wrap-anywhere text-muted-foreground">
              {data.files.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </Disclosure>
        )}
        {data?.expires && (
          <p className="text-xs text-muted-foreground">
            {t('migration.expires', { time: formatDateTime(data.expires, locale) })}
          </p>
        )}

        {state === 'sorting' && (
          <Meter label={t('migration.progress')} value={(data?.progress ?? 0) * 100} />
        )}

        {state === 'review' && data?.review ? (
          <MigrationReview
            key={data.review.id}
            review={data.review}
            pending={pending}
            onAccept={(accept) => {
              const id = data.review?.id ?? '';
              void act(() => client.request('migration.review', { id, accept }));
            }}
          >
            {notes}
          </MigrationReview>
        ) : (
          <ul className="grid min-w-0 divide-y empty:hidden">{notes}</ul>
        )}

        <div className="flex flex-wrap gap-2 empty:hidden">
          {startable && (
            <Button
              disabled={pending}
              variant={state === 'done' ? 'secondary' : 'default'}
              onClick={() => void act(() => client.request('migration.open', { chats }))}
            >
              {t('migration.open')}
            </Button>
          )}
          {onNext && (state === 'idle' || state === 'unavailable' || (!state && loadError)) && (
            <Button variant="secondary" disabled={pending} onClick={onNext}>
              {t('migration.fresh')}
            </Button>
          )}
          {onNext && state === 'done' && (
            <Button onClick={onNext}>
              {t('onboarding.next')}
              <ArrowRight />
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
              variant="ghost"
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
