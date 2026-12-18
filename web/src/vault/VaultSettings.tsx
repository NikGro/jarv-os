import type { VaultEntry } from '@jarvos/schema';
import { Copy, Eye, EyeOff, LockKeyhole, Pencil, Plus } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { PasswordField } from '@/auth';
import { ConfirmButton } from '@/components/confirm-button';
import { ErrorNote } from '@/components/error-note';
import { Field } from '@/components/field';
import { IconButton } from '@/components/icon-button';
import { Section } from '@/components/section';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatDateTime } from '@/format';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { copyText } from '@/lib/clipboard';
import { useAction } from '@/useAction';

/** Anlegen oder Ändern eines Eintrags; beim Ändern bleibt ein leeres Passwortfeld beim alten. */
function EntryForm({ entry, onDone }: { entry?: VaultEntry; onDone: () => void }) {
  const { t } = useI18n();
  const { attempt, client, error } = useAction();
  const [name, setName] = useState(entry?.name ?? '');
  const [username, setUsername] = useState(entry?.username ?? '');
  const [secret, setSecret] = useState('');
  const [note, setNote] = useState(entry?.note ?? '');

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const saved = await attempt(() =>
      client.request('vault.save', {
        ...(entry ? { id: entry.id } : {}),
        name,
        username,
        note,
        ...(secret ? { secret } : {}),
      }),
    );
    if (!saved) return;
    setName('');
    setUsername('');
    setSecret('');
    setNote('');
    onDone();
  };

  return (
    <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('vault.name')} hint={t('vault.name.hint')}>
          <Input
            value={name}
            required
            maxLength={80}
            onChange={(e) => {
              setName(e.target.value);
            }}
          />
        </Field>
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
      </div>
      <PasswordField
        label={t('vault.secret')}
        value={secret}
        onChange={setSecret}
        autoComplete="new-password"
        {...(entry ? { hint: t('vault.secret.keep') } : {})}
      />
      <Field label={t('vault.note')}>
        <Textarea
          value={note}
          rows={2}
          maxLength={1000}
          onChange={(e) => {
            setNote(e.target.value);
          }}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="secondary" disabled={!name || (!entry && !secret)}>
          {entry ? t('common.save') : t('vault.add')}
        </Button>
        {entry && (
          <Button type="button" variant="ghost" onClick={onDone}>
            {t('common.cancel')}
          </Button>
        )}
      </div>
      <ErrorNote error={error} />
    </form>
  );
}

function EntryRow({ entry }: { entry: VaultEntry }) {
  const { t, locale } = useI18n();
  const { attempt, client, error } = useAction();
  const [secret, setSecret] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const lastUse = entry.uses[0];

  const reveal = async () => {
    if (secret !== null) {
      setSecret(null);
      return;
    }
    const result = await attempt(() => client.request('vault.reveal', { id: entry.id }));
    if (result) setSecret(result.secret);
  };
  const copy = () =>
    void attempt(async () => {
      const { secret: value } = await client.request('vault.reveal', { id: entry.id });
      await copyText(value);
    });

  if (editing) {
    return (
      <li className="border-t pt-3 first:border-t-0 first:pt-0">
        <EntryForm
          entry={entry}
          onDone={() => {
            setEditing(false);
          }}
        />
      </li>
    );
  }
  return (
    <li className="grid gap-2 border-t pt-3 first:border-t-0 first:pt-0">
      <div className="flex items-center gap-2">
        <div className="grid min-w-0 flex-1 gap-0.5">
          <strong className="truncate font-medium">{entry.name}</strong>
          {entry.username && (
            <span className="truncate text-sm text-muted-foreground">{entry.username}</span>
          )}
        </div>
        <IconButton
          icon={secret === null ? Eye : EyeOff}
          label={secret === null ? t('vault.reveal') : t('vault.hide')}
          onClick={() => void reveal()}
        />
        <IconButton icon={Copy} label={t('vault.copy')} onClick={copy} />
        <IconButton
          icon={Pencil}
          label={t('vault.edit')}
          onClick={() => {
            setEditing(true);
          }}
        />
        <ConfirmButton
          label={t('vault.remove')}
          confirmLabel={t('vault.confirm_remove', { name: entry.name })}
          onConfirm={() => void attempt(() => client.request('vault.delete', { id: entry.id }))}
        />
      </div>
      {secret !== null && (
        <code className="rounded-lg bg-muted px-3 py-2 font-mono text-sm break-all">{secret}</code>
      )}
      {entry.note && <p className="text-sm whitespace-pre-wrap">{entry.note}</p>}
      <p className="text-xs text-muted-foreground">
        {lastUse
          ? t('vault.last_use', {
              time: formatDateTime(lastUse.at, locale),
              purpose: lastUse.purpose,
            })
          : t('vault.unused')}
      </p>
      <ErrorNote error={error} />
    </li>
  );
}

/** Bereich „Tresor“: die eigenen Passwörter, mit Nutzung durch den Agenten. */
export function VaultSettings({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const { data: entries, error } = useRemote('vault.list', {}, 'vault');
  return (
    <>
      <Section
        icon={LockKeyhole}
        title={t('vault.title')}
        description={t('vault.hint', { name: creatureName })}
      >
        <ErrorNote error={error} />
        {entries?.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t('vault.empty', { name: creatureName })}
          </p>
        ) : (
          <ul className="grid gap-3">
            {entries?.map((entry) => (
              <EntryRow key={entry.id} entry={entry} />
            ))}
          </ul>
        )}
      </Section>
      <Section icon={Plus} title={t('vault.add')}>
        <EntryForm onDone={() => undefined} />
      </Section>
    </>
  );
}
