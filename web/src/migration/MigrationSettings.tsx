import type { MoveStatus } from '@jarvos/schema';
import {
  ArrowRight,
  Check,
  Circle,
  CircleCheck,
  CircleHelp,
  Copy,
  EyeOff,
  FileQuestion,
  KeyRound,
  LoaderCircle,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Disclosure } from '@/components/disclosure';
import { ErrorNote } from '@/components/error-note';
import { Meter } from '@/components/meter';
import { Section } from '@/components/section';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { formatDateTime } from '@/format';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { copyText } from '@/lib/clipboard';
import { cn } from '@/lib/utils';
import { MigrationReview } from '@/migration/MigrationReview';
import { useAction } from '@/useAction';
import { formatSize } from '@/workspace/paths';

/** Der Auftrag für den bisherigen Assistenten: was er schicken soll und wie es technisch geht. */
function usePrompt(info: MoveStatus | undefined): string {
  const { t } = useI18n();
  if (!info?.url || !info.password) return '';
  return [
    t('migration.prompt'),
    t(info.chats === false ? 'migration.withoutChats' : 'migration.withChats'),
    t('migration.promptSecrets'),
    t('migration.promptSafety'),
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

/** Eine Zeile mit Ladekreis, solange der nächste Schritt woanders passiert. */
function Waiting({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="flex items-center gap-2.5 text-muted-foreground">
      <LoaderCircle
        className="size-4.5 shrink-0 text-primary motion-safe:animate-spin"
        aria-hidden="true"
      />
      {children}
    </p>
  );
}

/** Der Auftrag zum Kopieren; danach wartet die Seite auf das erste Zeichen. */
function Prompt({ text }: { text: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <>
      <Button
        className="justify-self-start"
        variant={copied ? 'secondary' : 'default'}
        onClick={() => {
          void copyText(text).then(() => {
            setCopied(true);
          });
        }}
      >
        {copied ? <Check /> : <Copy />}
        {t(copied ? 'common.copied' : 'migration.copy')}
      </Button>
      {copied && <Waiting>{t('migration.awaiting')}</Waiting>}
      <Disclosure label={t('migration.show')}>
        <p className="whitespace-pre-wrap wrap-anywhere text-muted-foreground">{text}</p>
      </Disclosure>
    </>
  );
}

/** Dass Geheimnisse nicht mitkommen, steht vor der Übergabe und bei der Prüfung. */
function SecretsNote() {
  const { t } = useI18n();
  return (
    <p className="flex gap-2.5 rounded-2xl bg-muted/60 p-3">
      <KeyRound className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      {t('migration.secrets')}
    </p>
  );
}

/** Verbunden, Übergabe, Einsortieren: Erledigtes mit Haken, darunter der laufende Schritt. */
function Steps({
  sorting,
  failed,
  children,
}: {
  sorting: boolean;
  failed: boolean;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const current = sorting ? 2 : 1;
  return (
    <ol className="grid gap-4" aria-label={t('migration.steps')}>
      {(['connected', 'transfer', 'sort'] as const).map((step, index) => {
        const running = index === current && !failed;
        const Icon = index < current ? CircleCheck : running ? LoaderCircle : Circle;
        return (
          <li
            key={step}
            aria-current={index === current ? 'step' : undefined}
            className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 gap-y-2"
          >
            <Icon
              className={cn(
                'size-5',
                index <= current ? 'text-primary' : 'text-muted-foreground/40',
                running && 'motion-safe:animate-spin',
              )}
              aria-hidden="true"
            />
            <span className={index > current ? 'text-muted-foreground' : 'font-medium'}>
              {t(`migration.step.${step}`)}
            </span>
            {index === current && <div className="col-start-2 grid gap-3">{children}</div>}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Der Import von einem früheren Assistenten, je Phase ein eigener Stand, der von selbst
 * wechselt: Auftrag, Übergabe, Einsortieren und Prüfung. Mit `onNext` ist er ein Schritt der
 * Einrichtung.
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
  const running = state === 'waiting' || state === 'receiving' || state === 'sorting';
  const received = data?.files.length ?? 0;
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
  const notes = (
    <>
      {data?.gaps && data.gaps.length > 0 && (
        <li>
          <Disclosure icon={EyeOff} label={t('migration.gaps')} aside={data.gaps.length}>
            <div className="grid gap-2 text-muted-foreground">
              <p>{t('migration.gapsHint')}</p>
              <p className="wrap-anywhere">{data.gaps.join(', ')}</p>
            </div>
          </Disclosure>
        </li>
      )}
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
    <Section>
      <div className="grid min-w-0 grid-cols-1 gap-4 text-sm">
        {text && state !== 'receiving' && state !== 'sorting' && <p role="status">{text}</p>}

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

        {(state === 'waiting' || state === 'review') && <SecretsNote />}

        {state === 'waiting' &&
          (prompt ? <Prompt text={prompt} /> : <Waiting>{t('migration.connecting')}</Waiting>)}

        {(state === 'receiving' || state === 'sorting' || state === 'failed') && (
          <Steps sorting={state !== 'receiving'} failed={state === 'failed'}>
            {state !== 'failed' && <p className="text-muted-foreground">{text}</p>}
            {state === 'receiving' && received > 0 && (
              <p className="text-muted-foreground tabular-nums">
                {t('migration.files', {
                  count: received,
                  size: formatSize(data?.bytes ?? 0, locale),
                })}
              </p>
            )}
            {state !== 'receiving' && (
              <Meter
                label={t('migration.progress')}
                value={(data?.progress ?? 0) * 100}
                hint={
                  state === 'sorting' && data?.minutes
                    ? t('migration.minutes', { count: data.minutes })
                    : null
                }
              />
            )}
          </Steps>
        )}
        {data?.expires && (
          <p className="text-xs text-muted-foreground">
            {t('migration.expires', { time: formatDateTime(data.expires, locale) })}
          </p>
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
          {((state === 'receiving' && received > 0) || state === 'failed') && (
            <Button
              variant={state === 'failed' ? 'default' : 'secondary'}
              disabled={pending}
              onClick={() => void act(() => client.request('migration.finish', {}))}
            >
              {t(state === 'failed' ? 'migration.retry' : 'migration.finish')}
            </Button>
          )}
          {(running || state === 'failed') && (
            <Button
              disabled={pending}
              variant="outline"
              onClick={() => {
                if (!received || window.confirm(t('migration.confirm')))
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
