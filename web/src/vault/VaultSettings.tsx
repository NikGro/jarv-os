import type { VaultEntry, VaultField } from '@jarvos/schema';
import { Copy, Eye, EyeOff, LockKeyhole, Pencil, Plus } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { ConfirmButton } from '@/components/confirm-button';
import { ErrorNote } from '@/components/error-note';
import { Field } from '@/components/field';
import { IconButton } from '@/components/icon-button';
import { Section } from '@/components/section';
import { Segmented } from '@/components/segmented';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatDateTime } from '@/format';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { copyText } from '@/lib/clipboard';
import { useAction } from '@/useAction';
import { useFieldLabel } from '@/vault/labels';
import { VaultFields } from '@/vault/VaultFields';

/** Womit ein neuer Eintrag beginnt: eine Anmeldung oder ein einzelner Schlüssel. */
const templates = {
  login: () => [
    { label: 'username', secret: false, value: '' },
    { label: 'password', secret: true, value: '' },
  ],
  key: (label: string) => [{ label, secret: true, value: '' }],
} satisfies Record<string, (label: string) => VaultField[]>;
type Template = keyof typeof templates;

/** Anlegen oder Ändern eines Eintrags; beim Ändern bleiben leere Geheimnisse beim alten Wert. */
function EntryForm({ entry, onDone }: { entry?: VaultEntry; onDone: () => void }) {
  const { t } = useI18n();
  const { attempt, client, error } = useAction();
  const [template, setTemplate] = useState<Template>('login');
  const [name, setName] = useState(entry?.name ?? '');
  const [fields, setFields] = useState<VaultField[]>(entry?.fields ?? templates.login());
  const [note, setNote] = useState(entry?.note ?? '');

  const choose = (next: Template) => {
    setTemplate(next);
    setFields(templates[next](t('vault.label.key')));
  };
  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const saved = await attempt(() =>
      client.request('vault.save', { ...(entry ? { id: entry.id } : {}), name, note, fields }),
    );
    if (saved) onDone();
  };

  return (
    <form
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 [overflow-wrap:anywhere]"
      onSubmit={(event) => void submit(event)}
    >
      {!entry && (
        <Segmented<Template>
          label={t('vault.template')}
          value={template}
          options={[
            { value: 'login', label: t('vault.template.login') },
            { value: 'key', label: t('vault.template.key') },
          ]}
          onChange={choose}
        />
      )}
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
      <VaultFields
        fields={fields}
        keep={Boolean(entry)}
        onChange={(index, value) => {
          setFields(fields.map((field, i) => (i === index ? { ...field, value } : field)));
        }}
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
        <Button type="submit">{t('common.save')}</Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          {t('common.cancel')}
        </Button>
      </div>
      <ErrorNote error={error} />
    </form>
  );
}

/** Ein Feld eines Eintrags: Geheimnisse erst auf Wunsch lesbar, alles lässt sich kopieren. */
function FieldRow({ entry, field }: { entry: VaultEntry; field: VaultField }) {
  const { t } = useI18n();
  const labelOf = useFieldLabel();
  const { attempt, client, error } = useAction();
  const [secret, setSecret] = useState<string | null>(null);
  const label = labelOf(field.label);
  const value = field.secret ? (secret ?? '••••••••') : field.value;
  const load = async () =>
    (await client.request('vault.reveal', { id: entry.id, label: field.label })).secret;

  return (
    <div className="grid min-w-0 [overflow-wrap:anywhere]">
      <div className="flex items-center gap-1">
        <dl className="grid min-w-0 flex-1">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-sm break-all">{value}</dd>
        </dl>
        {field.secret && (
          <IconButton
            icon={secret === null ? Eye : EyeOff}
            size="icon-sm"
            label={t(secret === null ? 'vault.reveal' : 'vault.hide', { label })}
            onClick={() => {
              if (secret === null)
                void attempt(load).then((v) => {
                  if (v !== undefined) setSecret(v);
                });
              else setSecret(null);
            }}
          />
        )}
        <IconButton
          icon={Copy}
          size="icon-sm"
          label={t('vault.copy', { label })}
          onClick={() =>
            void attempt(async () => {
              await copyText(field.secret ? await load() : field.value);
            })
          }
        />
      </div>
      <ErrorNote error={error} />
    </div>
  );
}

function EntryRow({ entry }: { entry: VaultEntry }) {
  const { t, locale } = useI18n();
  const { attempt, client, error } = useAction();
  const [editing, setEditing] = useState(false);
  const lastUse = entry.uses[0];
  const className =
    'grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 [overflow-wrap:anywhere] border-t pt-3 first:border-t-0 first:pt-0';

  if (editing) {
    return (
      <li className={className}>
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
    <li className={className}>
      <div className="flex items-center gap-1">
        <strong className="min-w-0 flex-1 truncate font-medium">{entry.name}</strong>
        <IconButton
          icon={Pencil}
          size="icon-sm"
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
      {entry.fields.map((field) => (
        <FieldRow key={field.label} entry={entry} field={field} />
      ))}
      {entry.note && (
        <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{entry.note}</p>
      )}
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

/** Bereich „Tresor“: die eigenen Zugangsdaten, mit Nutzung durch den Agenten. */
export function VaultSettings({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const { data: entries, error } = useRemote('vault.list', {}, 'vault');
  const [adding, setAdding] = useState(false);
  return (
    <Section
      icon={LockKeyhole}
      title={t('vault.title')}
      description={t('vault.hint', { name: creatureName })}
      action={
        <IconButton
          icon={Plus}
          variant="secondary"
          label={t('vault.add')}
          disabled={adding}
          onClick={() => {
            setAdding(true);
          }}
        />
      }
    >
      <ErrorNote error={error} />
      {adding && (
        <EntryForm
          onDone={() => {
            setAdding(false);
          }}
        />
      )}
      {entries?.length === 0 && !adding && (
        <p className="text-sm text-muted-foreground">{t('vault.empty', { name: creatureName })}</p>
      )}
      {!!entries?.length && (
        <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 [overflow-wrap:anywhere]">
          {entries.map((entry) => (
            <EntryRow key={entry.id} entry={entry} />
          ))}
        </ul>
      )}
    </Section>
  );
}
