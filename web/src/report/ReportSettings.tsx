import type { SystemStatus } from '@jarvos/schema';
import { ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { appLog, nativeApp } from '@/app/native';
import { Details } from '@/components/disclosure';
import { Field } from '@/components/field';
import { Section } from '@/components/section';
import { SettingRow } from '@/components/setting-row';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useI18n } from '@/i18n';
import { issueUrl } from '@/report/issue';
import { readLog, withoutTraces } from '@/report/log';

/** Meldet einen Fehler als Issue: Die Person sieht vorher alles und schickt es auf GitHub selbst ab. */
export function ReportSettings({ system }: { system: SystemStatus | null }) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [debug, setDebug] = useState(true);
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
  return (
    <Section>
      <p className="text-sm text-muted-foreground">{t('report.hint')}</p>
      <Field label={t('report.text')}>
        <Textarea
          value={text}
          rows={5}
          maxLength={800}
          placeholder={t('report.placeholder')}
          onChange={(event) => {
            setText(event.target.value);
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
            {[...facts, '', ...log].join('\n')}
          </pre>
        </Details>
      )}
      {text.trim() ? (
        <Button asChild className="w-fit">
          <a
            href={issueUrl({ text, facts: debug ? facts : [], log: debug ? log : [] })}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink aria-hidden="true" />
            {t('report.send')}
          </a>
        </Button>
      ) : (
        <Button type="button" className="w-fit" disabled>
          <ExternalLink aria-hidden="true" />
          {t('report.send')}
        </Button>
      )}
    </Section>
  );
}
