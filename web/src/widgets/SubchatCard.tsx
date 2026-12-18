import type { JarvObject } from '@jarvos/schema';
import { ArrowRight, MessagesSquare } from 'lucide-react';
import { ErrorNote } from '@/components/error-note';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { navigate, routeHref } from '@/router';
import { useAction } from '@/useAction';

/**
 * Ein Unterchat unter einer Antwort. Schlägt der Agent ihn vor, entscheidet die Person:
 * öffnen (er erscheint in der Liste) oder ablehnen (er verschwindet).
 */
export function SubchatCard({ conversation }: { conversation: JarvObject<'conversation'> }) {
  const { t } = useI18n();
  const { run, error } = useAction();
  const { id, data } = conversation;

  const open = async () => {
    if (data.suggested) {
      const ok = await run({ type: 'object.update', id, changes: { suggested: false } });
      if (ok === undefined) return;
    }
    navigate('chat', id);
  };

  return (
    <div className="grid max-w-xl gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary">
          <MessagesSquare className="size-4.5" />
        </span>
        <div className="grid min-w-0 gap-0.5">
          <span className="text-xs text-muted-foreground">
            {t(data.suggested ? 'subchat.suggested' : 'subchat.accepted')}
          </span>
          <strong className="font-semibold break-words">{data.title}</strong>
          {data.brief && <p className="text-sm text-muted-foreground">{data.brief}</p>}
        </div>
      </div>
      {data.suggested ? (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => void run({ type: 'object.delete', id })}>
            {t('subchat.decline')}
          </Button>
          <Button size="sm" onClick={() => void open()}>
            {t('subchat.open')}
            <ArrowRight />
          </Button>
        </div>
      ) : (
        <Button asChild variant="outline" size="sm" className="justify-self-end">
          <a href={routeHref('chat', id)}>
            {t('subchat.open')}
            <ArrowRight />
          </a>
        </Button>
      )}
      <ErrorNote error={error} />
    </div>
  );
}
