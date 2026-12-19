import type { MoveStatus } from '@jarvos/schema';
import { useEffect, useState } from 'react';
import { CopyButton } from '@/components/copy-button';
import { ErrorNote } from '@/components/error-note';
import { Section } from '@/components/section';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { useAction } from '@/useAction';
import { formatDateTime } from '@/format';

export function MigrationSettings({
  creatureName,
  onBusy,
}: {
  creatureName: string;
  onBusy?: (busy: boolean) => void;
}) {
  const { t, locale } = useI18n();
  const { attempt, client, error } = useAction();
  const { data, error: loadError, reload } = useRemote('migration.status', {}, null);
  const [pending, setPending] = useState(false);
  const state = data?.state;
  const open = state === 'waiting' || state === 'receiving';
  const busy = open || state === 'sorting';
  useEffect(() => {
    onBusy?.(pending || busy || state === 'failed' || (!state && !loadError));
  }, [pending, busy, state, onBusy, loadError]);
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(reload, 2500);
    return () => {
      clearInterval(timer);
    };
  }, [busy, reload]);
  async function act(method: 'migration.open' | 'migration.finish' | 'migration.cancel') {
    setPending(true);
    await attempt(() => client.request(method, {}));
    reload();
    setPending(false);
  }
  function instructions(info: MoveStatus) {
    if (!info.url || !info.password) return '';
    return [
      t('migration.prompt'),
      t('migration.address') + ' ' + info.url,
      t('migration.password') + ' ' + info.password,
      t('migration.protocol'),
      '1. POST /login   Authorization: Bearer ' + info.password + '   Body: {} → token',
      '2. POST /upload   Authorization: Bearer <token>   Body: {"name":"memory/01.md","text":"…"} ' +
        t('migration.or') +
        ' {"name":"skills/demo/SKILL.md","base64":"…"}',
      '3. POST /finish   Authorization: Bearer <token>   Body: {} → 202',
      t('migration.complete'),
    ].join('\n\n');
  }
  const prompt = data ? instructions(data) : '';
  return (
    <Section description={t('migration.hint', { name: creatureName })}>
      <div className="grid min-w-0 grid-cols-1 gap-3 text-sm">
        {state && <p role="status">{t(`migration.state.${state}`)}</p>}
        {(state === 'idle' || state === 'done') && (
          <Button disabled={pending} onClick={() => void act('migration.open')}>
            {t('migration.open')}
          </Button>
        )}
        {open && !data?.online && <p>{t('migration.connecting')}</p>}
        {prompt && (
          <div className="relative min-w-0">
            <pre className="max-h-64 overflow-auto rounded-xl bg-muted p-3 pr-12 font-sans text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
              {prompt}
            </pre>
            <div className="absolute top-1 right-1">
              <CopyButton text={prompt} label={t('common.copy')} />
            </div>
          </div>
        )}
        {data?.expires && (
          <p>{t('migration.expires', { time: formatDateTime(data.expires, locale) })}</p>
        )}
        {data && data.files.length > 0 && (
          <details>
            <summary className="cursor-pointer">
              {t('migration.files', { count: data.files.length, bytes: data.bytes })}
            </summary>
            <ul className="max-h-48 overflow-auto rounded-xl bg-muted p-3 [overflow-wrap:anywhere]">
              {data.files.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </details>
        )}
        {(open || state === 'failed') && (
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={pending || !data?.files.length}
              onClick={() => void act('migration.finish')}
            >
              {t(state === 'failed' ? 'migration.retry' : 'migration.finish')}
            </Button>
            <Button
              disabled={pending}
              variant="secondary"
              onClick={() => {
                if (!data?.files.length || window.confirm(t('migration.confirm')))
                  void act('migration.cancel');
              }}
            >
              {t('migration.cancel')}
            </Button>
          </div>
        )}
        <ErrorNote error={error ?? loadError} />
      </div>
    </Section>
  );
}
