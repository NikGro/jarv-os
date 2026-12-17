import { messagesOf, sendAction } from '@jarvos/sdk';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Composer } from '@/chat/Composer';
import { MessageView } from '@/chat/MessageView';
import { ErrorNote } from '@/components/error-note';
import { useI18n } from '@/i18n';
import { useClient, useJarvState } from '@/jarv';
import { useAction } from '@/useAction';

/**
 * Das Hatching im Onboarding: das erste echte Gespräch mit dem Agenten. Er eröffnet selbst,
 * die Person antwortet frei, und er hält fest, was er über sie und sich lernt. Es läuft im
 * Hauptchat, dort geht es nach dem Onboarding nahtlos weiter.
 */
export function HatchingChat({ name }: { name: string }) {
  const { t, locale } = useI18n();
  const jarv = useClient();
  const { objects, status } = useJarvState();
  const { run, attempt, error, client } = useAction();
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const log = useRef<HTMLOListElement>(null);
  const input = useRef<HTMLDivElement>(null);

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
  const start = all.findIndex((m) => m.data.event?.source === 'hatching');
  const messages = start < 0 ? [] : all.slice(start + 1);
  const busy = all.some((m) => m.data.status === 'streaming');
  const last = messages.at(-1);

  /** Läuft der Verlauf mit? Nur solange die Person nicht selbst nach oben gescrollt hat. */
  const follow = useRef(true);

  // Wächst die Antwort, läuft der Verlauf mit, solange er unten stand.
  useLayoutEffect(() => {
    if (follow.current) log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [last?.data.text, messages.length]);

  // Bei einer neuen Nachricht rutscht das Eingabefeld wieder über die Leiste, nicht bei jedem Wort.
  useEffect(() => {
    if (messages.length > 0)
      input.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [messages.length]);

  const send = (text: string) => {
    follow.current = true;
    if (conversationId) void run(sendAction(conversationId, text));
  };

  return (
    <div className="grid gap-3">
      <ol
        ref={log}
        aria-live="polite"
        className="grid h-[max(16rem,calc(100dvh-28rem))] content-start gap-5 overflow-y-auto rounded-3xl border bg-background/60 p-4"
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
            key={message.id}
            message={message}
            creatureName={name}
            isLast={message.id === last?.id}
            onChoice={send}
            onRetry={() =>
              void attempt(() => client.request('chat.retry', { messageId: message.id }))
            }
          />
        ))}
      </ol>
      <ErrorNote error={startError ?? error} />
      {/* Der Abstand unten hält das Feld beim Mitlaufen über der Leiste mit Zurück und Weiter */}
      <div ref={input} className="scroll-mb-28">
        <Composer
          placeholder={t('chat.placeholder', { name })}
          busy={busy}
          disabled={status !== 'online' || !conversationId}
          focusKey={conversationId}
          onSend={send}
          onStop={() => {
            if (conversationId) {
              void attempt(() => client.request('chat.stop', { conversationId }));
            }
          }}
        />
      </div>
    </div>
  );
}
