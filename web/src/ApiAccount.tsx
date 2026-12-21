import { useEffectEvent, useEffect, useRef, useState, type ReactNode } from 'react';
import { ExternalLink, Unplug } from 'lucide-react';
import type { AccountStatus, LoginChallenge } from '@jarvos/schema';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CopyButton } from '@/components/copy-button';
import { ConfirmButton } from '@/components/confirm-button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/field';
import { ErrorNote } from '@/components/error-note';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { useAction } from '@/useAction';

type Provider = 'openai' | 'gemini';
export function ProviderPicker({
  children,
  initial = 'claude',
  onConnected,
}: {
  children: ReactNode;
  onConnected?: (() => void) | undefined;
  initial?: Provider | 'claude';
}) {
  const { t } = useI18n();
  return (
    <Tabs defaultValue={initial} className="min-w-0 gap-4">
      <TabsList
        aria-label={t('settings.section.claude')}
        className="grid w-full auto-cols-fr grid-flow-col gap-0.5"
      >
        {children && (
          <TabsTrigger className="px-1" value="claude">
            Claude
          </TabsTrigger>
        )}
        <TabsTrigger className="px-1" value="openai">
          ChatGPT
        </TabsTrigger>
        <TabsTrigger className="px-1" value="gemini">
          Gemini
        </TabsTrigger>
      </TabsList>
      {children && <TabsContent value="claude">{children}</TabsContent>}
      {(['openai', 'gemini'] as const).map((provider) => (
        <TabsContent value={provider} key={provider}>
          <ProviderForm provider={provider} onConnected={onConnected} />
        </TabsContent>
      ))}
    </Tabs>
  );
}

export function ApiAccount({ account, children }: { account: AccountStatus; children: ReactNode }) {
  const { t } = useI18n();
  const { attempt, client, error } = useAction();
  const [change, setChange] = useState(false);
  const label =
    account.login === 'chatgpt'
      ? 'ChatGPT'
      : account.login === 'google'
        ? 'Google Gemini'
        : account.provider === 'openai'
          ? 'OpenAI API'
          : 'Gemini API';
  return (
    <div className="grid min-w-0 gap-4">
      <h3 className="font-medium [overflow-wrap:anywhere]">
        {label} · {account.model}
      </h3>
      {account.state === 'rejected' && (
        <p className="text-sm text-destructive">{t('api.rejected')}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          onClick={() => {
            setChange(!change);
          }}
        >
          {t(change ? 'common.cancel' : 'api.change')}
        </Button>
        <ConfirmButton
          icon={Unplug}
          showLabel
          label={t(account.claudeAvailable ? 'api.returnClaude' : 'api.disconnect')}
          confirmLabel={t('account.confirm_disconnect')}
          onConfirm={() => {
            void attempt(() => client.request('account.api', null));
          }}
        />
      </div>
      <ErrorNote error={error} />
      {change && account.provider && (
        <ProviderPicker
          initial={account.provider}
          onConnected={() => {
            setChange(false);
          }}
        >
          {children}
        </ProviderPicker>
      )}
    </div>
  );
}

function ProviderForm({
  provider,
  onConnected,
}: {
  provider: Provider;
  onConnected: (() => void) | undefined;
}) {
  const { t } = useI18n();
  const { attempt, client, error } = useAction();
  const [keyMode, setKeyMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState<LoginChallenge | null>(null);
  const [waiting, setWaiting] = useState(false);
  const chat = provider === 'openai';
  const google = !chat && !keyMode;
  const redirect = location.origin + '/connect/gemini';
  const secure =
    location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  const { status } = useJarvState();
  const checking = useRef(false);
  const connected = useEffectEvent(() => onConnected?.());
  // Only the tab that initiated device authorization can complete this challenge.
  // Pause in the background and resume when returning from OpenAI or reconnecting.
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
      if (ok) connected();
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
    if (ok) onConnected?.();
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
            ).then((result) => {
              if (result) onConnected?.();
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
          <>
            <Field label={t('api.model')}>
              <Input name="model" defaultValue={chat ? 'gpt-4.1' : 'gemini-3.8-flash'} required />
            </Field>
            <Field label={t('api.fast')}>
              <Input
                name="fast"
                defaultValue={chat ? 'gpt-4.1-mini' : 'gemini-3.5-flash-lite'}
                required
              />
            </Field>
          </>
        )}
        <label className="flex items-start gap-2 text-sm text-muted-foreground">
          <input type="checkbox" required className="mt-1 shrink-0" />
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
