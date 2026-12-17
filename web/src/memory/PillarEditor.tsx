import type { Pillar } from '@jarvos/schema';
import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { ErrorNote } from '@/components/error-note';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { useRemote } from '@/jarv';
import { useAction } from '@/useAction';

/** Ab diesem Anteil des Limits wird der Zähler gelb. */
const WARN_AT = 0.9;

/** Bearbeiten von Charakter oder Nutzer, mit Zeichenzähler am festen Limit. */
export function PillarEditor({ pillar }: { pillar: Pillar }) {
  const { t } = useI18n();
  const remote = useRemote('memory.read', { pillar }, 'memory');
  const { attempt, error, client } = useAction();
  const [draft, setDraft] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const stored = remote.data?.content ?? '';
  const limit = remote.data?.limit ?? 0;
  const text = draft ?? stored;
  const dirty = draft !== null && draft !== stored;
  const over = text.trim().length > limit;
  const tone = over
    ? 'text-destructive'
    : text.length > limit * WARN_AT
      ? 'text-warning'
      : 'text-muted-foreground';

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => {
      setSaved(false);
    }, 2000);
    return () => {
      clearTimeout(timer);
    };
  }, [saved]);

  const save = async () => {
    const ok = await attempt(() => client.request('memory.write', { pillar, content: text }));
    if (ok !== undefined) {
      setDraft(null);
      setSaved(true);
    }
  };

  return (
    <section className="grid gap-3">
      <p className="text-muted-foreground">
        {t(pillar === 'character' ? 'memory.character.hint' : 'memory.user.hint')}
      </p>
      <Textarea
        className="min-h-[50dvh] rounded-2xl bg-card p-4 leading-relaxed"
        value={text}
        disabled={!remote.data}
        placeholder={t('memory.empty')}
        aria-label={t(pillar === 'character' ? 'memory.tab.character' : 'memory.tab.user')}
        onChange={(e) => {
          setDraft(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 's' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            if (dirty && !over) void save();
          }
        }}
      />
      <footer className="flex flex-wrap items-center gap-2">
        <span className={cn('mr-auto text-sm tabular-nums', tone)}>
          {t('memory.counter', { used: text.trim().length, limit })}
        </span>
        {saved && (
          <span className="flex items-center gap-1 text-sm text-success" role="status">
            <Check className="size-4" />
            {t('common.saved')}
          </span>
        )}
        {dirty && (
          <Button
            variant="ghost"
            onClick={() => {
              setDraft(null);
            }}
          >
            {t('common.discard')}
          </Button>
        )}
        <Button disabled={!dirty || over} onClick={() => void save()}>
          {t('common.save')}
        </Button>
      </footer>
      <ErrorNote error={error ?? remote.error} />
    </section>
  );
}
