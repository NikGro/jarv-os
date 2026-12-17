import { displayName, PASSWORD_MIN_LENGTH, type Person } from '@jarvos/schema';
import { UserPlus, UsersRound } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { PasswordField } from '@/auth';
import { ConfirmButton } from '@/components/confirm-button';
import { ErrorNote } from '@/components/error-note';
import { Field } from '@/components/field';
import { Section } from '@/components/section';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/i18n';
import { useClient, useRemote } from '@/jarv';

function PersonRow({ person, removable }: { person: Person; removable: boolean }) {
  const { t } = useI18n();
  const jarv = useClient();
  const [error, setError] = useState<string | null>(null);
  const name = displayName(person);
  return (
    <li className="flex items-center gap-3 border-t pt-3 first:border-t-0 first:pt-0">
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/15 font-semibold text-primary uppercase"
      >
        {/\p{L}/u.exec(name)?.[0] ?? name.slice(0, 1)}
      </span>
      <div className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex min-w-0 items-center gap-2">
          <strong className="min-w-0 truncate font-medium">
            {[person.profile.firstName, person.profile.lastName].filter(Boolean).join(' ') ||
              person.username}
          </strong>
          {person.current && <Badge variant="secondary">{t('people.you')}</Badge>}
        </span>
        <span className="truncate text-sm text-muted-foreground">@{person.username}</span>
        <ErrorNote error={error} />
      </div>
      {removable && !person.current && (
        <ConfirmButton
          label={t('people.remove')}
          confirmLabel={t('people.confirm_remove', { name })}
          onConfirm={() => {
            jarv.request('people.remove', { id: person.id }).catch((e: unknown) => {
              setError(e instanceof Error ? e.message : String(e));
            });
          }}
        />
      )}
    </li>
  );
}

function AddPerson() {
  const { t } = useI18n();
  const jarv = useClient();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    jarv
      .request('people.create', { username, password })
      .then(() => {
        setUsername('');
        setPassword('');
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        setPending(false);
      });
  };

  return (
    <form className="grid gap-3" onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('auth.username')}>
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
          label={t('auth.password')}
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          hint={t('auth.password_hint', { min: PASSWORD_MIN_LENGTH })}
        />
      </div>
      <div>
        <Button type="submit" variant="secondary" disabled={pending || !username || !password}>
          <UserPlus />
          {t('people.add')}
        </Button>
      </div>
      <ErrorNote error={error} />
    </form>
  );
}

/** Bereich „Personen“: alle Konten, gleichberechtigt. */
export function PeopleSettings() {
  const { t } = useI18n();
  const { data: people, error } = useRemote('people.list', {}, 'access');
  return (
    <>
      <Section icon={UsersRound} title={t('people.title')} description={t('people.hint')}>
        <ErrorNote error={error} />
        <ul className="grid gap-3">
          {people?.map((person) => (
            <PersonRow key={person.id} person={person} removable={people.length > 1} />
          ))}
        </ul>
      </Section>
      <Section icon={UserPlus} title={t('people.add')} description={t('people.add_hint')}>
        <AddPerson />
      </Section>
    </>
  );
}
