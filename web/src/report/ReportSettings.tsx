import type { SystemStatus } from '@jarvos/schema';
import { ExternalLink, Send } from 'lucide-react';
import { useEffect, useState, type SubmitEvent } from 'react';
import { appLog, nativeApp } from '@/app/native';
import { Details } from '@/components/disclosure';
import { ErrorNote } from '@/components/error-note';
import { Field } from '@/components/field';
import { Section } from '@/components/section';
import { SettingRow } from '@/components/setting-row';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useI18n } from '@/i18n';
import { readLog, withoutTraces } from '@/report/log';
import { useAction } from '@/useAction';

/** So viel nimmt der Core an; ist das Protokoll länger, fehlen die ältesten Zeilen. */
const MAX_DEBUG = 50_000;

/** Meldet einen Fehler ans Projekt; was mitgeht, lässt sich vorher ansehen. */
export function ReportSettings({ system }: { system: SystemStatus | null }) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [contact, setContact] = useState('');
  const [debug, setDebug] = useState(true);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const { attempt, client, error } = useAction();
  const [log, setLog] = useState(readLog);
  useEffect(() => {
    void appLog().then((lines) => {
      // Beide Protokolle beginnen jede Zeile mit der Zeit.
      setLog([...readLog(), ...lines.map(withoutTraces)].sort());
    });
  }, []);
  const app = nativeApp();
  const facts = [
    `Jarv-OS: ${system?.version ?? 'Container'}`,
    ...(app ? [`App: ${app.version}`] : []),
    `Browser: ${navigator.userAgent}`,
    `Bildschirm: ${String(innerWidth)}×${String(innerHeight)}, ${String(devicePixelRatio)}x`,
  ];
  const shown = [...facts, '', ...log].join('\n').slice(-MAX_DEBUG);
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    setSending(true);
    const result = await attempt(() =>
      client.request('report.send', { text, contact, debug: debug ? shown : '' }),
    );
    setSending(false);
    if (result) setSent(result.url);
  };
  if (sent)
    return (
      <Section>
        <p role="status">{t('report.sent')}</p>
        <Button asChild variant="secondary" className="w-fit">
          <a href={sent} target="_blank" rel="noreferrer">
            <ExternalLink aria-hidden="true" />
            {t('report.open')}
          </a>
        </Button>
      </Section>
    );
  return (
    <Section>
      <form className="grid gap-4" onSubmit={(event) => void submit(event)}>
        <p className="text-sm text-muted-foreground">{t('report.hint')}</p>
        <Field label={t('report.text')}>
          <Textarea
            value={text}
            rows={5}
            maxLength={4000}
            placeholder={t('report.placeholder')}
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
        </Field>
        <Field label={t('report.contact')} hint={t('report.contact.hint')}>
          <Input
            value={contact}
            maxLength={200}
            onChange={(event) => {
              setContact(event.target.value);
            }}
          />
        </Field>
        <SettingRow
          label={t('report.debug')}
          hint={t(app ? 'report.debug.hint.app' : 'report.debug.hint')}
        >
          <Switch checked={debug} onCheckedChange={setDebug} aria-label={t('report.debug')} />
        </SettingRow>
        {debug && (
          <Details label={t('report.preview')}>
            <pre className="max-h-72 overflow-auto rounded-xl bg-muted p-3 text-xs whitespace-pre-wrap wrap-anywhere">
              {shown}
            </pre>
          </Details>
        )}
        <Button type="submit" className="w-fit" disabled={sending || !text.trim()}>
          <Send aria-hidden="true" />
          {t('report.send')}
        </Button>
        <ErrorNote error={error} />
      </form>
    </Section>
  );
}
