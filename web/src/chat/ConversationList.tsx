import { newConversationAction, summarizeConversations } from '@jarvos/sdk';
import { LoaderCircle, Plus } from 'lucide-react';
import { ConfirmButton } from '@/components/confirm-button';
import { ErrorNote } from '@/components/error-note';
import { InlineEdit } from '@/components/inline-edit';
import { Button } from '@/components/ui/button';
import { formatDay } from '@/format';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { cn } from '@/lib/utils';
import { navigate, routeHref } from '@/router';
import { useAction } from '@/useAction';

/** Liste aller Gespräche mit „Neues Gespräch“, Umbenennen und Löschen. */
export function ConversationList({
  activeId,
  onNavigate,
}: {
  activeId: string | null;
  onNavigate?: () => void;
}) {
  const { t, locale } = useI18n();
  const { objects, status } = useJarvState();
  const { run, error } = useAction();
  const summaries = summarizeConversations(objects);

  const startNew = async () => {
    const empty = summaries.find((s) => s.messageCount === 0);
    const id = empty?.conversation.id ?? (await run(newConversationAction));
    if (id) navigate('chat', id);
    onNavigate?.();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <Button
        variant="outline"
        className="border-dashed hover:border-primary hover:text-primary"
        disabled={status !== 'online'}
        onClick={() => void startNew()}
      >
        <Plus />
        {t('chat.new')}
      </Button>
      <ErrorNote error={error} />
      <ul
        aria-label={t('chat.conversations')}
        className="grid min-h-0 grid-cols-[minmax(0,1fr)] gap-0.5 overflow-y-auto"
      >
        {summaries.map(({ conversation, lastActivity, busy }) => {
          const active = conversation.id === activeId;
          return (
            <li
              key={conversation.id}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'group flex items-center gap-1.5 rounded-xl py-1 pr-1 pl-2.5 text-sm hover:bg-accent',
                active && 'bg-accent font-semibold',
              )}
            >
              {active ? (
                <InlineEdit
                  value={conversation.data.title}
                  placeholder={t('chat.untitled')}
                  label={t('chat.rename')}
                  className="flex-1"
                  onSave={(title) =>
                    void run({ type: 'object.update', id: conversation.id, changes: { title } })
                  }
                />
              ) : (
                <a
                  href={routeHref('chat', conversation.id)}
                  className="min-w-0 flex-1 truncate"
                  onClick={onNavigate}
                >
                  {conversation.data.title || t('chat.untitled')}
                </a>
              )}
              <span className="shrink-0 text-[11px] font-normal text-muted-foreground">
                {busy ? (
                  <LoaderCircle className="size-3.5 animate-spin" aria-label={t('chat.busy')} />
                ) : (
                  formatDay(lastActivity, locale)
                )}
              </span>
              <ConfirmButton
                label={t('chat.delete')}
                className={cn(
                  'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
                  active && 'opacity-100',
                )}
                onConfirm={() => {
                  void run({ type: 'object.delete', id: conversation.id });
                  if (active) navigate('chat');
                }}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
