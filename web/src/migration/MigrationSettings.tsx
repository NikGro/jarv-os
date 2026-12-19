import { MIGRATION_TEXT_LIMIT } from '@jarvos/schema';
import { FileUp } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type SubmitEvent } from 'react';
import { CopyButton } from '@/components/copy-button';
import { ErrorNote } from '@/components/error-note';
import { Field } from '@/components/field';
import { Section } from '@/components/section';
import { SettingRow } from '@/components/setting-row';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useI18n } from '@/i18n';
import { routeHref } from '@/router';
import { useAdvancedMode } from '@/settings';
import { useAction } from '@/useAction';

/**
 * Umzug von einem früheren Assistenten: Die Seite erzeugt den Text, mit dem der alte
 * Assistent alles exportiert, nimmt seine Antwort entgegen und übergibt sie einem Helfer,
 * der sie einsortiert. Frühere Gespräche kommen nur im erweiterten Modus und auf Wunsch mit.
 */
export function MigrationSettings({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const advanced = useAdvancedMode();
  const { attempt, client, error } = useAction();
  const [chats, setChats] = useState(false);
  const [text, setText] = useState('');
  const [started, setStarted] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const withChats = advanced && chats;
  const prompt = [
    t('migration.prompt'),
    withChats && t('migration.prompt.chats'),
    t('migration.prompt.end'),
  ]
    .filter(Boolean)
    .join('\n\n');

  const load = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    if (chosen)
      void chosen.text().then((content) => {
        setText(content.slice(0, MIGRATION_TEXT_LIMIT));
      });
  };

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const done = await attempt(() =>
      client.request('migration.import', { text, chats: withChats }),
    );
    if (done === undefined) return;
    setText('');
    setStarted(true);
  };

  return (
    <>
      <Section
        title={t('migration.step.prompt')}
        description={t('migration.step.prompt.hint', { name: creatureName })}
      >
        {advanced && (
          <SettingRow label={t('migration.chats')} hint={t('migration.chats.hint')}>
            <Switch checked={chats} aria-label={t('migration.chats')} onCheckedChange={setChats} />
          </SettingRow>
        )}
        <div className="relative">
          <pre className="max-h-72 overflow-auto rounded-xl bg-muted p-3 pr-11 font-sans text-sm whitespace-pre-wrap">
            {prompt}
          </pre>
          <div className="absolute top-1.5 right-1.5">
            <CopyButton text={prompt} label={t('common.copy')} />
          </div>
        </div>
      </Section>

      <Section
        title={t('migration.step.answer')}
        description={t('migration.step.answer.hint', { name: creatureName })}
      >
        <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
          <Field label={t('migration.answer')}>
            <Textarea
              value={text}
              rows={8}
              maxLength={MIGRATION_TEXT_LIMIT}
              onChange={(e) => {
                setText(e.target.value);
                setStarted(false);
              }}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!text.trim()}>
              {t('migration.start')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                file.current?.click();
              }}
            >
              <FileUp />
              {t('migration.file')}
            </Button>
            <input
              ref={file}
              type="file"
              accept=".md,.txt,.json,text/*,application/json"
              className="hidden"
              onChange={load}
            />
          </div>
          {started && (
            <p className="text-sm text-muted-foreground">
              {t('migration.started')}{' '}
              <a
                className="text-primary underline-offset-4 hover:underline"
                href={routeHref('workspace', 'watchers')}
              >
                {t('migration.started.link')}
              </a>
            </p>
          )}
          <ErrorNote error={error} />
        </form>
      </Section>
    </>
  );
}
