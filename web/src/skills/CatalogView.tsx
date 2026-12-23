import type { CatalogSkill } from '@jarvos/schema';
import { Check, ChevronDown, Download, ExternalLink, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { ErrorNote } from '@/components/error-note';
import { EmptyState } from '@/components/page';
import { SearchInput } from '@/components/search-input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { Markdown } from '@/markdown';
import { useAction } from '@/useAction';

/** Ein Skill im Katalog: aufklappen zum Lesen, dann bewusst übernehmen. */
function CatalogEntry({ skill }: { skill: CatalogSkill }) {
  const { t } = useI18n();
  const { attempt, error, client } = useAction();
  const [adopting, setAdopting] = useState(false);
  const [body, setBody] = useState<string | null>(null);
  const { source, name } = skill;

  const load = async (open: boolean) => {
    if (open && body === null) {
      const text = await attempt(() => client.request('skills.catalogRead', { source, name }));
      if (text !== undefined) setBody(text);
    }
  };

  const adopt = async () => {
    setAdopting(true);
    await attempt(() => client.request('skills.adopt', { source, name }));
    setAdopting(false);
  };

  return (
    <Collapsible asChild onOpenChange={(open) => void load(open)}>
      <li className="grid min-w-0 content-start gap-2 rounded-2xl border p-4 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-start gap-3">
          <div className="grid min-w-0 flex-1 basis-60 gap-1">
            <span className="font-mono text-sm">{name}</span>
            <span className="line-clamp-3 text-sm text-muted-foreground">{skill.description}</span>
            {skill.license && (
              <span className="text-xs text-muted-foreground">
                {t('skills.catalog.license', { license: skill.license })}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="sm" className="group/read">
                <ChevronDown
                  className="transition-transform group-data-[state=open]/read:rotate-180"
                  aria-hidden="true"
                />
                {t('skills.catalog.read')}
              </Button>
            </CollapsibleTrigger>
            {skill.state === 'taken' ? (
              <span className="text-xs text-muted-foreground">{t('skills.catalog.taken')}</span>
            ) : (
              <Button
                size="sm"
                variant={skill.state === 'adopted' ? 'secondary' : 'default'}
                disabled={adopting}
                onClick={() => void adopt()}
              >
                {adopting ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : skill.state === 'adopted' ? (
                  <Check aria-hidden="true" />
                ) : (
                  <Download aria-hidden="true" />
                )}
                {t(skill.state === 'adopted' ? 'skills.catalog.update' : 'skills.catalog.adopt')}
              </Button>
            )}
          </div>
        </div>
        <CollapsibleContent>
          <div className="border-t pt-3">
            {body === null ? (
              <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
            ) : (
              <Markdown text={body} />
            )}
          </div>
        </CollapsibleContent>
        <ErrorNote error={error} />
      </li>
    </Collapsible>
  );
}

/**
 * Die Skill-Kataloge: gepflegte Skills im offenen Agent-Skills-Format von Anthropic und
 * OpenAI. Übernommen wird nur, was man hier selbst auswählt.
 */
export function CatalogView({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const catalog = useRemote('skills.catalog', {}, 'skills');
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const skills = (catalog.data ?? []).filter(
    (skill) =>
      !needle || skill.name.includes(needle) || skill.description.toLowerCase().includes(needle),
  );
  const sources = [...new Set(skills.map((skill) => skill.source))];

  return (
    <>
      <p className="text-muted-foreground">{t('skills.catalog.hint', { name: creatureName })}</p>
      <SearchInput
        value={query}
        placeholder={t('skills.catalog.search')}
        aria-label={t('skills.catalog.search')}
        className="max-w-md flex-none"
        onChange={(e) => {
          setQuery(e.target.value);
        }}
      />
      {catalog.error ? (
        <ErrorNote error={catalog.error} />
      ) : !catalog.data ? (
        <EmptyState>{t('skills.catalog.loading')}</EmptyState>
      ) : skills.length === 0 ? (
        <EmptyState>{t('common.no_results')}</EmptyState>
      ) : (
        sources.map((source) => (
          <Card key={source} className="gap-3 p-4">
            <a
              href={`https://github.com/${source}`}
              target="_blank"
              rel="noreferrer"
              className="flex w-fit items-center gap-1.5 font-medium hover:underline"
            >
              {source}
              <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden="true" />
            </a>
            <ul className="grid items-stretch gap-3 lg:grid-cols-2">
              {skills
                .filter((skill) => skill.source === source)
                .map((skill) => (
                  <CatalogEntry key={skill.name} skill={skill} />
                ))}
            </ul>
          </Card>
        ))
      )}
    </>
  );
}
