import type { Program } from '@jarvos/schema';
import type { ReactNode } from 'react';
import { Disclosure } from '@/components/disclosure';
import { ErrorNote } from '@/components/error-note';
import { Card } from '@/components/ui/card';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { systemToolGroups } from '@/skills/system-tools';

function Row({ name, purpose, aside }: { name: string; purpose: string; aside?: string }) {
  return (
    <li className="grid gap-0.5 py-2">
      <span className="flex min-w-0 items-baseline justify-between gap-3">
        <span className="min-w-0 font-medium wrap-anywhere">{name}</span>
        {aside && <span className="shrink-0 text-xs text-muted-foreground">{aside}</span>}
      </span>
      <span className="text-sm wrap-anywhere text-muted-foreground">{purpose}</span>
    </li>
  );
}

function Group({ label, count, children }: { label: string; count: number; children: ReactNode }) {
  return (
    <Card className="gap-0 px-4 py-1">
      <Disclosure label={<span className="font-medium">{label}</span>} aside={count}>
        {children}
      </Disclosure>
    </Card>
  );
}

function InstalledRow({ program }: { program: Program }) {
  const { t } = useI18n();
  const { source, name, version, summary, purpose } = program;
  return (
    <Row
      name={name}
      purpose={version === null ? t('programs.restoring') : (purpose ?? summary)}
      aside={source}
    />
  );
}

/** Womit der Agent arbeitet: was Jarv-OS mitbringt und was im Arbeitsplatz dazukam. */
export function Programs({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const programs = useRemote('programs.list', {}, 'workspace');
  const tools = useRemote('tools.list', {}, null);
  const groups = systemToolGroups(tools.data ?? []);
  const { system = [], installed = [] } = programs.data ?? {};
  return (
    <>
      <ErrorNote error={programs.error ?? tools.error} />
      <Group label={t('programs.system')} count={groups.length + system.length}>
        <ul className="divide-y">
          {groups.map((id) => (
            <Row key={id} name={t(`programs.tool.${id}`)} purpose={t(`programs.tool.${id}.text`)} />
          ))}
          {system.map(({ name }) => (
            <Row key={name} name={name} purpose={t(`programs.system.${name}`)} />
          ))}
        </ul>
      </Group>
      <Group label={t('programs.installed')} count={installed.length}>
        {installed.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t('programs.installed.empty', { name: creatureName })}
          </p>
        ) : (
          <ul className="divide-y">
            {installed.map((program) => (
              <InstalledRow key={`${program.source}:${program.name}`} program={program} />
            ))}
          </ul>
        )}
      </Group>
    </>
  );
}
