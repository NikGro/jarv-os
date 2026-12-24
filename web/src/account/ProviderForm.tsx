import { useEffect, useRef, useState } from 'react';
import { ChevronRight, ExternalLink } from 'lucide-react';
import type { ApiConfig, LoginChallenge } from '@jarvos/schema';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/copy-button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/field';
import { ErrorNote } from '@/components/error-note';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useI18n } from '@/i18n';
import { useConnectionStatus } from '@/jarv';
import { useAction } from '@/useAction';

/** Verbinden mit ChatGPT oder Gemini: per Anmeldung oder mit einem API-Schlüssel. */
export function ProviderForm({ provider }: { provider: ApiConfig['provider'] }) {
  const { t } = useI18n();
  const { attempt, client, error } = useAction();
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState<LoginChallenge | null>(null);
  const [waiting, setWaiting] = useState(false);
  const chat = provider === 'openai';
  // Bei Google braucht die Anmeldung ein eigenes Cloud-Projekt, der Schlüssel ist dort der kurze Weg.
  const [keyMode, setKeyMode] = useState(!chat);
  const google = !chat && !keyMode;
  const redirect = location.origin + '/connect/gemini';
  const secure =
    location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  const status = useConnectionStatus();
  const checking = useRef(false);
  // Nur die Seite, die die Anmeldung begonnen hat, kann sie abschließen. Im Hintergrund ruht die
  // Abfrage und läuft weiter, sobald die Person von OpenAI zurückkommt.
  useEffect(() => {
    if (!chat || !challenge || status !== 'online' || busy) return;
    let active = true;
    const poll = async () => {
      if (document.hidden || checking.current) return;
      checking.current = true;
      const ok = await attempt(() =>
        client.request('account.provider.finish', { id: challenge.id, cancel: false }),
      );
      checking.current = false;
      if (!active || ok === false) return;
      setChallenge(null);
    };
    const resume = () => {
      void poll();
    };
    const timer = window.setInterval(resume, 2000);
    document.addEventListener('visibilitychange', resume);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [attempt, busy, challenge, chat, client, status]);
  const finish = async (cancel: boolean) => {
    if (!challenge) return;
    setBusy(true);
    const ok = await attempt(() =>
      client.request('account.provider.finish', { id: challenge.id, cancel }),
    );
    setWaiting(!cancel && ok === false);
    if (cancel || ok === undefined || ok) setChallenge(null);
    setBusy(false);
  };
  if (challenge)
    return (
      <div className="grid gap-3">
        <p className="text-sm text-muted-foreground">
          {t(chat ? 'api.deviceCode' : 'api.googleReturn')}
        </p>
        {challenge.code && (
          <div className="flex items-center justify-between rounded-xl bg-muted p-3">
            <code className="font-semibold tracking-wide">{challenge.code}</code>
            <CopyButton text={challenge.code} label={t('common.copy')} />
          </div>
        )}
        <Button asChild>
          <a href={challenge.url} target="_blank" rel="noopener noreferrer">
            {t(chat ? 'api.openChat' : 'api.openGoogle')}
            <ExternalLink />
          </a>
        </Button>
        {chat && (
          <p role="status" className="text-sm text-muted-foreground">
            {t('api.waitChat')}
          </p>
        )}
        {waiting && (
          <p role="status" className="text-sm">
            {t('api.waiting')}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {!chat && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                void finish(false);
              }}
            >
              {t('api.activate')}
            </Button>
          )}
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              void finish(true);
            }}
          >
            {t('common.cancel')}
          </Button>
        </div>
      </div>
    );
  return (
    <div className="grid min-w-0 gap-2">
      <form
        key={String(keyMode)}
        className="grid min-w-0 grid-cols-1 gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const value = (name: string) => {
            const entry = form.get(name);
            return typeof entry === 'string' ? entry.trim() : '';
          };
          const models = { model: value('model'), fast: value('fast') };
          setBusy(true);
          setWaiting(false);
          if (keyMode) {
            void attempt(() =>
              client.request('account.api', { provider, key: value('key'), ...models }),
            ).then(() => {
              setBusy(false);
            });
          } else {
            void attempt(() =>
              client.request(
                'account.provider.start',
                chat
                  ? { provider: 'chatgpt' }
                  : {
                      provider: 'gemini',
                      origin: location.origin,
                      clientId: value('clientId'),
                      clientSecret: value('clientSecret'),
                      project: value('project'),
                      ...models,
                    },
              ),
            ).then((result) => {
              if (result) setChallenge(result);
              setBusy(false);
            });
          }
        }}
      >
        {keyMode && (
          <Field label={t('api.key')}>
            <Input
              name="key"
              type="password"
              autoComplete="off"
              required
              minLength={10}
              maxLength={1000}
            />
          </Field>
        )}
        {google && (
          <>
            <p className="text-sm text-muted-foreground">
              {t(secure ? 'api.googleHint' : 'api.https')}
            </p>
            <div className="flex min-w-0 items-center gap-1 rounded-xl bg-muted p-2">
              <code className="min-w-0 flex-1 text-xs [overflow-wrap:anywhere]">{redirect}</code>
              <CopyButton text={redirect} label={t('common.copy')} />
            </div>
            <Field label={t('api.project')}>
              <Input
                name="project"
                autoComplete="off"
                required
                pattern="[a-z][a-z0-9\-]{4,28}[a-z0-9]"
              />
            </Field>
            <Field label="OAuth Client ID">
              <Input name="clientId" autoComplete="off" required />
            </Field>
            <Field label="OAuth Client Secret">
              <Input name="clientSecret" type="password" autoComplete="off" required />
            </Field>
          </>
        )}
        {(keyMode || google) && (
          <Collapsible className="rounded-xl bg-muted/60 px-3 py-2">
            <CollapsibleTrigger className="group/models flex w-full cursor-pointer items-center gap-1.5 rounded-lg text-sm text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <ChevronRight
                className="size-3.5 transition-transform group-data-[state=open]/models:rotate-90"
                aria-hidden="true"
              />
              {t('settings.models.title')}
            </CollapsibleTrigger>
            {/* Auch zugeklappt gehören die Felder zum Formular. */}
            <CollapsibleContent forceMount className="data-[state=closed]:hidden">
              <div className="grid gap-3 py-2">
                <Field label={t('api.model')}>
                  <Input name="model" defaultValue={chat ? 'gpt-4.1' : 'gemini-3.8-flash'} />
                </Field>
                <Field label={t('api.fast')}>
                  <Input
                    name="fast"
                    defaultValue={chat ? 'gpt-4.1-mini' : 'gemini-3.5-flash-lite'}
                  />
                </Field>
              </div>
            </CollapsibleContent>
          </Collapsible>
        )}
        <label className="flex items-start gap-2 text-sm text-muted-foreground">
          <input type="checkbox" required className="mt-1 shrink-0 accent-primary" />
          {chat && !keyMode
            ? t('api.chatConsent')
            : t('api.cost', { provider: chat ? 'OpenAI' : 'Google Gemini' })}
        </label>
        <ErrorNote error={error} />
        <Button disabled={busy || (google && !secure)}>
          {t(
            busy
              ? 'account.checking'
              : keyMode
                ? 'api.activate'
                : chat
                  ? 'api.startChat'
                  : 'api.startGoogle',
          )}
        </Button>
      </form>
      <Button
        variant="link"
        disabled={busy}
        className="h-auto justify-self-start p-0 text-xs"
        onClick={() => {
          setKeyMode(!keyMode);
        }}
      >
        {t(keyMode ? 'api.useLogin' : 'api.useKey')}
      </Button>
    </div>
  );
}
