import type { JarvObject } from '@jarvos/schema';
import { waitingMessagesOf } from '@jarvos/sdk';
import { CornerDownRight, Pencil, X } from 'lucide-react';
import { ErrorNote } from '@/components/error-note';
import { IconButton } from '@/components/icon-button';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { useAction } from '@/useAction';

/**
 * Was die Person schreibt, während der Agent arbeitet, wartet hier über dem Eingabefeld. Es
 * folgt von selbst, sobald er fertig ist, oder geht gleich in die laufende Arbeit.
 */
export function WaitingMessages({
  conversationId,
  onEdit,
  blockContextEdit,
}: {
  conversationId: string;
  /** Holt den Text zurück ins Eingabefeld. */
  blockContextEdit: boolean;
  onEdit: (text: string, context?: JarvObject<'waiting_message'>['data']['context']) => void;
}) {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const { run, attempt, error, client } = useAction();
  const waiting = waitingMessagesOf(objects, conversationId);
  if (waiting.length === 0) return null;

  const remove = ({ id }: JarvObject<'waiting_message'>) => run({ type: 'object.delete', id });
  return (
    <div className="grid gap-1.5 rounded-2xl border bg-card/90 p-2 pl-3.5 backdrop-blur-xl animate-in fade-in-0 slide-in-from-bottom-2">
      <ul className="grid max-h-40 gap-1 overflow-y-auto" aria-label={t('chat.waiting')}>
        {waiting.map((message) => (
          <li key={message.id} className="flex min-w-0 items-center gap-1 text-sm">
            <span className="line-clamp-2 min-w-0 flex-1 break-words">{message.data.text}</span>
            {!message.data.inserted && (
              <>
                <IconButton
                  icon={Pencil}
                  disabled={Boolean(message.data.context && blockContextEdit)}
                  size="icon-sm"
                  label={t('chat.waiting.edit')}
                  onClick={() => {
                    void remove(message).then((id) => {
                      if (id) onEdit(message.data.text, message.data.context);
                    });
                  }}
                />
                <IconButton
                  icon={X}
                  size="icon-sm"
                  label={t('chat.waiting.remove')}
                  onClick={() => void remove(message)}
                />
              </>
            )}
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground" role="status">
          {t(waiting.every((m) => m.data.inserted) ? 'chat.waiting.inserted' : 'chat.waiting')}
        </span>
        {waiting.some((m) => !m.data.inserted) && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void attempt(() => client.request('chat.insert', { conversationId }))}
          >
            <CornerDownRight />
            {t('chat.waiting.insert')}
          </Button>
        )}
      </div>
      <ErrorNote error={error} />
    </div>
  );
}
