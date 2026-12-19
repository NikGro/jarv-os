import { SKILL_BODY_LIMIT, SkillName, type Skill } from '@jarvos/schema';
import { ArrowLeft, BookOpen, FileText, Pencil, Plus } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { ConfirmButton } from '@/components/confirm-button';
import { ErrorNote } from '@/components/error-note';
import { Field } from '@/components/field';
import { IconButton } from '@/components/icon-button';
import { EmptyState } from '@/components/page';
import { SearchInput } from '@/components/search-input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatDateTime } from '@/format';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { cn } from '@/lib/utils';
import { Markdown } from '@/markdown';
import { navigate, routeHref } from '@/router';
import { useAdvancedMode } from '@/settings';
import { useAction } from '@/useAction';

const skillHref = (name: string) => routeHref('skills', `library/${name}`);

interface Draft {
  name: string;
  description: string;
  body: string;
}

/** Formular für einen neuen oder einen bestehenden Skill (dann ist der Name fest). */
function SkillForm({
  initial,
  creatureName,
  onDone,
}: {
  initial: Draft | null;
  creatureName: string;
  onDone: (name: string | null) => void;
}) {
  const { t } = useI18n();
  const { attempt, error, client } = useAction();
  const [draft, setDraft] = useState<Draft>(initial ?? { name: '', description: '', body: '' });
  const [saving, setSaving] = useState(false);
  const nameValid = SkillName.safeParse(draft.name).success;
  const complete = nameValid && draft.description.trim() !== '';
  const dirty =
    !initial || draft.description !== initial.description || draft.body !== initial.body;
  const set = (changes: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...changes }));
  };

  const save = async () => {
    if (!complete || saving) return;
    setSaving(true);
    const ok = await attempt(() => client.request('skills.write', draft));
    setSaving(false);
    if (ok !== undefined) onDone(draft.name);
  };
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void save();
  };

  return (
    <form
      aria-busy={saving}
      className="grid gap-4 p-4"
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === 's' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          void save();
        }
      }}
    >
      {!initial && (
        <Field label={t('skills.field.name')} hint={t('skills.field.name.hint')}>
          <Input
            readOnly={saving}
            autoFocus
            value={draft.name}
            className="font-mono"
            maxLength={64}
            spellCheck={false}
            autoCapitalize="off"
            aria-invalid={draft.name !== '' && !nameValid}
            onChange={(e) => {
              set({ name: e.target.value.toLowerCase().replace(/[\s_]+/g, '-') });
            }}
          />
        </Field>
      )}
      <Field
        label={t('skills.field.description')}
        hint={t('skills.field.description.hint', { name: creatureName })}
      >
        <Textarea
          readOnly={saving}
          value={draft.description}
          rows={2}
          maxLength={1024}
          required
          onChange={(e) => {
            set({ description: e.target.value });
          }}
        />
      </Field>
      <Field label={t('skills.field.body')}>
        <Textarea
          readOnly={saving}
          value={draft.body}
          className="min-h-[45dvh] font-mono text-sm leading-relaxed"
          maxLength={SKILL_BODY_LIMIT}
          onChange={(e) => {
            set({ body: e.target.value });
          }}
        />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" disabled={saving || !complete || !dirty}>
          {initial ? t('common.save') : t('common.create')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            onDone(null);
          }}
        >
          {t('common.discard')}
        </Button>
      </div>
      <ErrorNote error={error} />
    </form>
  );
}

function SkillDetail({ name, creatureName }: { name: string; creatureName: string }) {
  const { t, locale } = useI18n();
  const remote = useRemote('skills.read', { name }, 'skills');
  const { attempt, error, client } = useAction();
  const [editing, setEditing] = useState(false);
  const advanced = useAdvancedMode();
  const skill: Skill | undefined = remote.data;

  return (
    <Card className="gap-0 overflow-hidden p-0">
      <header className="flex min-h-12 items-center gap-1 border-b px-3 py-1.5">
        <IconButton
          icon={ArrowLeft}
          label={t('common.back')}
          className="md:hidden"
          onClick={() => {
            navigate('skills');
          }}
        />
        <h2 className="min-w-0 flex-1 truncate px-1 font-mono text-sm">{name}</h2>
        {advanced && !editing && (
          <>
            <IconButton
              icon={Pencil}
              label={t('common.edit')}
              disabled={!skill}
              onClick={() => {
                setEditing(true);
              }}
            />
            <ConfirmButton
              label={t('skills.delete')}
              onConfirm={() =>
                void attempt(() => client.request('skills.delete', { name })).then(() => {
                  navigate('skills');
                })
              }
            />
          </>
        )}
      </header>
      {remote.error ? (
        <EmptyState>{t('skills.missing')}</EmptyState>
      ) : !skill ? (
        <p className="p-4 text-muted-foreground">{t('common.loading')}</p>
      ) : advanced && editing ? (
        <SkillForm
          initial={skill}
          creatureName={creatureName}
          onDone={() => {
            setEditing(false);
          }}
        />
      ) : (
        <div className="grid gap-4 p-5">
          <div className="grid gap-1">
            <p className="text-sm font-medium">{t('skills.field.description')}</p>
            <p className="text-muted-foreground">{skill.description}</p>
          </div>
          <div className="border-t pt-4">
            <Markdown text={skill.body} />
          </div>
          {skill.files.length > 0 && (
            <div className="grid gap-1.5 border-t pt-4">
              <p className="text-sm font-medium">{t('skills.files')}</p>
              <ul className="grid gap-1">
                {skill.files.map((file) => (
                  <li key={file} className="flex items-center gap-2 font-mono text-xs">
                    <FileText className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    {file}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            {t('skills.updated', { time: formatDateTime(skill.updatedAt, locale) })}
          </p>
        </div>
      )}
      <ErrorNote error={error} className="px-4 pb-3" />
    </Card>
  );
}

/** Die Skills: Liste mit Suche, daneben ein Skill zum Lesen; bearbeiten nur im erweiterten Modus. */
export function SkillsView({
  selected,
  creatureName,
}: {
  selected: string | null;
  creatureName: string;
}) {
  const { t } = useI18n();
  const list = useRemote('skills.list', {}, 'skills');
  const [query, setQuery] = useState('');
  const advanced = useAdvancedMode();
  const [creating, setCreating] = useState(false);
  const needle = query.trim().toLowerCase();
  const skills = (list.data ?? []).filter(
    (skill) =>
      !needle || skill.name.includes(needle) || skill.description.toLowerCase().includes(needle),
  );
  const isCreating = advanced && creating;
  const open = isCreating || selected !== null;

  return (
    <>
      <p className="text-muted-foreground">{t('skills.hint', { name: creatureName })}</p>
      <section className="grid items-start gap-4 md:grid-cols-[19rem_minmax(0,1fr)]">
        <div className={cn('grid gap-3', open && 'max-md:hidden')}>
          <div className="flex items-center gap-2">
            <SearchInput
              value={query}
              placeholder={t('skills.search')}
              aria-label={t('skills.search')}
              onChange={(e) => {
                setQuery(e.target.value);
              }}
            />
            {advanced && (
              <IconButton
                icon={Plus}
                variant="secondary"
                label={t('skills.new')}
                aria-pressed={creating}
                onClick={() => {
                  setCreating(true);
                }}
              />
            )}
          </div>
          {list.data?.length === 0 ? (
            <EmptyState>{t('skills.empty', { name: creatureName })}</EmptyState>
          ) : (
            <ul className="grid gap-0.5">
              {skills.map((skill) => (
                <li key={skill.name}>
                  <a
                    href={skillHref(skill.name)}
                    aria-current={skill.name === selected && !isCreating ? 'page' : undefined}
                    className="grid gap-0.5 rounded-xl px-3 py-2 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-[current=page]:bg-accent"
                    onClick={() => {
                      setCreating(false);
                    }}
                  >
                    <span className="flex items-center gap-2 font-mono text-sm">
                      <BookOpen className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                      <span className="truncate">{skill.name}</span>
                    </span>
                    <span className="line-clamp-2 text-sm text-muted-foreground">
                      {skill.description}
                    </span>
                  </a>
                </li>
              ))}
              {skills.length === 0 && needle && (
                <li className="px-3 text-sm text-muted-foreground">{t('common.no_results')}</li>
              )}
            </ul>
          )}
          <ErrorNote error={list.error} />
        </div>
        <div className={cn(!open && 'max-md:hidden')}>
          {isCreating ? (
            <Card className="gap-0 p-0">
              <SkillForm
                initial={null}
                creatureName={creatureName}
                onDone={(name) => {
                  setCreating(false);
                  if (name) navigate('skills', `library/${name}`);
                }}
              />
            </Card>
          ) : selected ? (
            <SkillDetail key={selected} name={selected} creatureName={creatureName} />
          ) : (
            <EmptyState className="rounded-2xl border border-dashed">{t('skills.pick')}</EmptyState>
          )}
        </div>
      </section>
    </>
  );
}
