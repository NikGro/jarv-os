import type { AgendaItem } from '@jarvos/schema';
import { agendaDone, hatchingOf, messagesOf, sendAction } from '@jarvos/sdk';
import { Check, Circle, CircleCheck } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Composer } from '@/chat/Composer';
import { MessageView } from '@/chat/MessageView';
import { ErrorNote } from '@/components/error-note';
import { useI18n } from '@/i18n';
import { useClient, useJarvState } from '@/jarv';
import { cn } from '@/lib/utils';
import { useAction } from '@/useAction';

/** Die Punkte, die das Wesen im Gespräch abarbeitet; erledigte sind abgehakt. */
function Agenda({ items }: { items: readonly AgendaItem[] }) {
  const { t } = useI18n();
  return (
    <ul
      aria-label={t('onboarding.hatching.agenda')}
      className="flex flex-wrap justify-center gap-2"
    >
      {items.map(({ topic, done }) => {
        const Icon = done ? CircleCheck : Circle;
        return (
          <li
            key={topic}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors',
              done ? 'border-primary/40 bg-primary/12' : 'text-muted-foreground',
            )}
          >
            <Icon className={cn('size-4', done && 'text-primary')} aria-hidden="true" />
            {t(`onboarding.hatching.topic.${topic}`)}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Das Hatching im Onboarding: das erste echte Gespräch mit dem Agenten. Er eröffnet selbst,
 * arbeitet seine Punkte im freien Gespräch ab und hakt sie ab. Ist alles besprochen, endet
 * es, und es bleibt nur „Weiter“. Es läuft im Hauptchat, dort geht es nahtlos weiter.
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
      {hatching && <Agenda items={hatching.data.event?.agenda ?? []} />}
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
        )}
      </div>
    </div>
  );
}
