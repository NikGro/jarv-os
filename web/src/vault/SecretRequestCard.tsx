import type { ClientObject } from '@jarvos/schema';
import { KeyRound, LockKeyhole } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { PasswordField } from '@/auth';
import { ErrorNote } from '@/components/error-note';
import { Field } from '@/components/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAction } from '@/useAction';

/**
 * Die Bitte des Agenten um ein Passwort. Was die Person eintippt, geht direkt in ihren
 * Tresor und nie in den Chat; danach zeigt die Karte nur noch, wie es ausging.
 */
export function SecretRequestCard({
  request,
  creatureName,
}: {
  request: ClientObject<'secret_request'>;
  creatureName: string;
}) {
  const { t } = useI18n();
  const { attempt, client, error } = useAction();
  const { name, reason, state } = request.data;
  const [username, setUsername] = useState(request.data.username);
  const [secret, setSecret] = useState('');
  const pending = state === 'pending';
  const answer = (value: string | null) =>
    void attempt(() => client.request('vault.answer', { id: request.id, secret: value, username }));
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    answer(secret);
  };

  return (
    <div className="grid max-w-xl gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-start gap-3">
        <span
          className={cn(
            'grid size-9 shrink-0 place-items-center rounded-xl',
            state === 'saved' || pending
              ? 'bg-primary/12 text-primary'
              : 'bg-muted text-muted-foreground',
          )}
        >
          <LockKeyhole className="size-4.5" aria-hidden="true" />
        </span>
        <div className="grid min-w-0 gap-0.5">
          <strong className="font-semibold">
            {t('vault.request.title', { name: creatureName, entry: name })}
          </strong>
          {reason && <span className="text-sm text-muted-foreground">{reason}</span>}
        </div>
      </div>
      {pending ? (
        <form className="grid gap-3" onSubmit={submit}>
          <Field label={t('vault.username')}>
            <Input
              value={username}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              onChange={(e) => {
                setUsername(e.target.value);
              }}
            />
          </Field>
          <PasswordField
            label={t('vault.secret')}
            value={secret}
            onChange={setSecret}
            autoComplete="current-password"
            hint={t('vault.request.hint')}
            autoFocus
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!secret}>
              <KeyRound />
              {t('vault.request.save')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                answer(null);
              }}
            >
              {t('vault.request.decline')}
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">{t(`vault.request.state.${state}`)}</p>
      )}
      <ErrorNote error={error} />
    </div>
  );
}
