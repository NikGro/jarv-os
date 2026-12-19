import {
  displayName,
  inviteLink,
  PASSWORD_MIN_LENGTH,
  type Invite,
  type Person,
  type Role,
} from '@jarvos/schema';
import { Link2, RotateCcw, ShieldCheck, UserPlus, UsersRound } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { PasswordField } from '@/auth';
import { ConfirmButton } from '@/components/confirm-button';
import { CopyButton } from '@/components/copy-button';
import { ErrorNote } from '@/components/error-note';
import { Field } from '@/components/field';
import { Section } from '@/components/section';
import { Segmented } from '@/components/segmented';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDateTime } from '@/format';
import { useI18n } from '@/i18n';
import { useClient, useRemote } from '@/jarv';

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function useRoleOptions() {
  const { t } = useI18n();
  return [
    { value: 'user', label: t('people.role.user') },
    { value: 'admin', label: t('people.role.admin') },
  ] as const satisfies readonly { value: Role; label: string }[];
}

function PersonRow({ person, admin, last }: { person: Person; admin: boolean; last: boolean }) {
  const { t } = useI18n();
  const jarv = useClient();
  const roles = useRoleOptions();
  const [error, setError] = useState<string | null>(null);
  const name = displayName(person);
  const run = (request: Promise<unknown>) => {
    setError(null);
    request.catch((e: unknown) => {
      setError(errorText(e));
    });
  };
  return (
    <li className="flex flex-wrap items-center gap-3 border-t pt-3 first:border-t-0 first:pt-0">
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
          {!admin && person.role === 'admin' && (
            <Badge variant="outline">
              <ShieldCheck />
              {t('people.role.admin')}
            </Badge>
          )}
        </span>
        <span className="truncate text-sm text-muted-foreground">@{person.username}</span>
        {!last && (admin || person.current) && (
          <p className="whitespace-normal text-xs text-muted-foreground">{t('people.retention')}</p>
        )}
        <ErrorNote error={error} />
      </div>
      {admin && (
        <Segmented
          value={person.role}
          options={roles}
          label={t('people.role.label', { name })}
          onChange={(role) => {
            run(jarv.request('people.setRole', { id: person.id, role }));
          }}
        />
      )}
      {(admin || person.current) && (
        <ConfirmButton
          label={person.current ? t('people.remove_self') : t('people.remove')}
          confirmLabel={
            person.current
              ? last
                ? t('people.confirm_remove_last')
                : t('people.confirm_remove_self')
              : t('people.confirm_remove', { name })
          }
          onConfirm={() => {
            run(jarv.request('people.remove', { id: person.id }));
          }}
        />
      )}
    </li>
  );
}

function AddPerson() {
  const { t } = useI18n();
  const jarv = useClient();
  const roles = useRoleOptions();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('user');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    jarv
      .request('people.create', { username, password, role })
      .then(() => {
        setUsername('');
        setPassword('');
        setRole('user');
      })
      .catch((e: unknown) => {
        setError(errorText(e));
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
      <div className="flex flex-wrap items-center gap-3">
        <Segmented value={role} options={roles} label={t('people.role.new')} onChange={setRole} />
        <Button type="submit" variant="secondary" disabled={pending || !username || !password}>
          <UserPlus />
          {t('people.add')}
        </Button>
      </div>
      <ErrorNote error={error} />
    </form>
  );
}

/** Einladungslink, mit dem sich jemand selbst ein Konto anlegt. */
function InviteLink() {
  const { t, locale } = useI18n();
  const jarv = useClient();
  const roles = useRoleOptions();
  const [role, setRole] = useState<Role>('user');
  const [invite, setInvite] = useState<Invite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const link = invite && inviteLink(location.origin, invite.code);
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          value={role}
          options={roles}
          label={t('people.role.new')}
          onChange={(next) => {
            setRole(next);
            setInvite(null);
          }}
        />
        <Button
          variant="secondary"
          onClick={() => {
            setError(null);
            jarv
              .request('people.invite', { role })
              .then(setInvite)
              .catch((e: unknown) => {
                setError(errorText(e));
              });
          }}
        >
          <Link2 />
          {t('people.invite.create')}
        </Button>
      </div>
      {invite && link && (
        <div className="grid min-w-0 gap-1">
          <div className="flex min-w-0 items-center gap-2 rounded-xl border bg-muted/40 px-3 py-2">
            <code className="min-w-0 flex-1 truncate text-sm">{link}</code>
            <CopyButton text={link} label={t('people.invite.copy')} />
          </div>
          <span className="text-sm text-muted-foreground">
            {t('people.invite.expires', { time: formatDateTime(invite.expiresAt, locale) })}
          </span>
        </div>
      )}
      <ErrorNote error={error} />
    </div>
  );
}

function FactoryReset() {
  const { t } = useI18n();
  const jarv = useClient();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="grid gap-3">
      <div>
        <ConfirmButton
          icon={RotateCcw}
          showLabel
          label={t('people.reset.action')}
          confirmLabel={t('people.reset.confirm')}
          onConfirm={() => {
            setError(null);
            jarv.request('system.reset', {}).catch((e: unknown) => {
              setError(errorText(e));
            });
          }}
        />
      </div>
      <ErrorNote error={error} />
    </div>
  );
}

/** Bereich „Personen“: alle Konten; Administratoren verwalten sie. */
export function PeopleSettings() {
  const { t } = useI18n();
  const { data: people, error } = useRemote('people.list', {}, 'access');
  const admin = people?.find((p) => p.current)?.role === 'admin';
  return (
    <>
      <Section icon={UsersRound} title={t('people.title')} description={t('people.hint')}>
        <ErrorNote error={error} />
        <ul className="grid gap-3">
          {people?.map((person) => (
            <PersonRow key={person.id} person={person} admin={admin} last={people.length === 1} />
          ))}
        </ul>
      </Section>
      {admin && (
        <>
          <Section icon={UserPlus} title={t('people.add')} description={t('people.add_hint')}>
            <AddPerson />
          </Section>
          <Section
            icon={Link2}
            title={t('people.invite.title')}
            description={t('people.invite.hint')}
          >
            <InviteLink />
          </Section>
          <Section
            icon={RotateCcw}
            title={t('people.reset.title')}
            description={t('people.reset.hint')}
          >
            <FactoryReset />
          </Section>
        </>
      )}
    </>
  );
}
