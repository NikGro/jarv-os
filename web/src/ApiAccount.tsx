import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ErrorNote } from '@/components/error-note';
import { useI18n } from '@/i18n';
import { useAction } from '@/useAction';
import type { AccountStatus } from '@jarvos/schema';

export function ApiAccount({ account }: { account?: AccountStatus }) {
  const { t } = useI18n();
  const { attempt, client, error } = useAction();
  const [provider, setProvider] = useState<'openai' | 'gemini'>('openai');
  const [busy, setBusy] = useState(false);
  const label = provider === 'openai' ? 'OpenAI (ChatGPT)' : 'Google Gemini';
  if (account?.provider)
    return (
      <div className="grid gap-3">
        <p>
          {account.provider === 'openai' ? 'OpenAI' : 'Gemini'} · {account.model}
        </p>
        <Button
          variant="secondary"
          onClick={() => void attempt(() => client.request('account.api', null))}
        >
          {t('api.disconnect')}
        </Button>
        <ErrorNote error={error} />
      </div>
    );
  return (
    <details className="rounded-2xl border p-4">
      <summary className="cursor-pointer text-sm font-medium">
        OpenAI (ChatGPT) · Google Gemini
      </summary>
      <form
        key={provider}
        className="mt-4 grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const value = (name: string) =>
            (form.elements.namedItem(name) as HTMLInputElement).value.trim();
          setBusy(true);
          void attempt(() =>
            client.request('account.api', {
              provider,
              key: value('apiKey'),
              model: value('model'),
              fast: value('fast'),
            }),
          ).then(() => {
            setBusy(false);
            form.reset();
          });
        }}
      >
        <select
          disabled={busy}
          className="rounded-xl border bg-card p-2"
          value={provider}
          aria-label={t('settings.section.claude')}
          onChange={(e) => {
            setProvider(e.target.value === 'gemini' ? 'gemini' : 'openai');
          }}
        >
          <option value="openai">OpenAI (ChatGPT)</option>
          <option value="gemini">Google Gemini</option>
        </select>
        <label>
          {t('api.key')}
          <Input
            name="apiKey"
            type="password"
            autoComplete="off"
            required
            minLength={10}
            maxLength={1000}
          />
        </label>
        <label>
          {t('api.model')}
          <Input
            name="model"
            defaultValue={provider === 'openai' ? 'gpt-4.1' : 'gemini-2.5-flash'}
            required
          />
        </label>
        <label>
          {t('api.fast')}
          <Input
            name="fast"
            defaultValue={provider === 'openai' ? 'gpt-4.1-mini' : 'gemini-2.5-flash-lite'}
            required
          />
        </label>
        <label className="flex items-start gap-2 text-sm text-muted-foreground">
          <input type="checkbox" required className="mt-1 shrink-0" />
          {t('api.cost', { provider: label })}
        </label>
        <ErrorNote error={error} />
        <Button disabled={busy}>{t('api.activate')}</Button>
      </form>
    </details>
  );
}
