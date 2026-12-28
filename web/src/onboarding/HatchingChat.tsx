import { agendaDone, hatchingOf, messagesOf, sendAction } from '@jarvos/sdk';
import { Check } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ChatContext } from '@jarvos/schema';
import { useChatContext } from '@/chat/ChatContext';
import { Composer } from '@/chat/Composer';
import { OpenRequests } from '@/chat/OpenRequests';
import { MessageView } from '@/chat/MessageView';
import { ErrorNote } from '@/components/error-note';
import { useI18n } from '@/i18n';
import { useClient, useJarvState } from '@/jarv';
import { useAction } from '@/useAction';

/**
 * Das Hatching im Onboarding: das erste echte Gespräch mit dem Agenten. Er eröffnet selbst,
 * arbeitet seine Punkte im freien Gespräch ab und hakt sie für sich ab. Ist alles besprochen,
 * endet es, und es bleibt nur „Weiter“. Es läuft im Hauptchat, dort geht es nahtlos weiter.
 */
export function HatchingChat({ name }: { name: string }) {
  const { t, locale } = useI18n();
  const jarv = useClient();
  const { objects, status } = useJarvState();
  const { run, attempt, error, client } = useAction();
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const log = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (status !== 'online' || conversationId) return;
    jarv
      .request('onboarding.hatch', { language: locale })
      .then(({ conversationId: id }) => {
        setConversationId(id);
      })
      .catch((e: unknown) => {
        setStartError(e instanceof Error ? e.message : String(e));
      });
  }, [jarv, locale, status, conversationId]);

  // Nur das Gespräch ab dem Hatching; ältere Nachrichten im Hauptchat bleiben dort.
  const all = conversationId ? messagesOf(objects, conversationId) : [];
  const hatching = conversationId ? hatchingOf(objects, conversationId) : undefined;
  const messages = hatching ? all.slice(all.indexOf(hatching) + 1) : [];
  const busy = all.some((m) => m.data.status === 'streaming');
  const last = messages.at(-1);
  const done = hatching !== undefined && agendaDone(hatching) && !busy;

  /** Läuft der Verlauf mit? Nur solange die Person nicht selbst nach oben gescrollt hat. */
  const follow = useRef(true);

  // Wächst die Antwort, läuft der Verlauf mit, solange er unten stand.
  useLayoutEffect(() => {
    if (follow.current) log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [last?.data.text, messages.length]);

  const extras = useChatContext(conversationId ?? undefined);
  const send = async (text: string, context?: ChatContext) => {
    follow.current = true;
    return conversationId ? await run(sendAction(conversationId, text, context)) : undefined;
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <ol
        ref={log}
        aria-live="polite"
        className="grid min-h-40 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-5 overflow-y-auto rounded-3xl border bg-background/60 p-4"
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
        }}
      >
        {messages.length === 0 && (
          <li className="text-sm text-muted-foreground">
            {t('onboarding.hatching.waking', { name })}
          </li>
        )}
        {messages.map((message) => (
          <MessageView
            onReply={extras.reply}
            key={message.id}
            message={message}
            creatureName={name}
            isLast={message.id === last?.id}
            onChoice={(text) => void send(text)}
            onRetry={(messageId) => void attempt(() => client.request('chat.retry', { messageId }))}
          />
        ))}
        {conversationId && <OpenRequests conversationId={conversationId} creatureName={name} />}
      </ol>
      <ErrorNote error={startError ?? error} />
      <div className="shrink-0">
        {done ? (
          <div className="flex items-center gap-3 rounded-3xl border border-primary/30 bg-primary/8 p-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
              <Check className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="font-medium">{t('onboarding.hatching.done.title')}</p>
              <p className="text-sm text-muted-foreground">{t('onboarding.hatching.done.text')}</p>
            </div>
          </div>
        ) : (
          <Composer
            creatureName={name}
            extras={extras}
            placeholder={t('chat.placeholder', { name })}
            busy={busy}
            disabled={status !== 'online' || !conversationId}
            conversationId={conversationId}
            onSend={send}
            onStop={() => {
              if (conversationId) {
                void attempt(() => client.request('chat.stop', { conversationId }));
              }
            }}
          />
        )}
      </div>
    </div>
  );
}
