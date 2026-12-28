import { useNarrow } from '@/useNarrow';
import type { MessageKey } from '@jarvos/i18n';
import { useChatContext } from '@/chat/ChatContext';
import type { ChatContext, ObjectMap } from '@jarvos/schema';
import type { Conversation } from '@jarvos/sdk';
import { mainConversation, messagesOf, newConversationAction, sendAction } from '@jarvos/sdk';
import { ArrowDown, Menu } from 'lucide-react';
import { Fragment, useMemo, useCallback, useEffect, useRef, useState } from 'react';
import { Providers } from '@/account/Providers';
import { needsConnection, useAccount } from '@/account/useAccount';
import { LimitBanner } from '@/chat/LimitBanner';
import { Composer } from '@/chat/Composer';
import { ConversationList } from '@/chat/ConversationList';
import { MessageView } from '@/chat/MessageView';
import { OpenRequests } from '@/chat/OpenRequests';
import { timeline } from '@/chat/timeline';
import { useChatScroll } from '@/chat/useChatScroll';
import { ConnectionBadge } from '@/components/connection-badge';
import { ErrorNote } from '@/components/error-note';
import { IconButton } from '@/components/icon-button';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { Creature } from '@/creature/Creature';
import { useCreaturePlace } from '@/creature/place';
import { useGesture, useMood } from '@/creature/useMood';
import { formatDay } from '@/format';
import { useI18n } from '@/i18n';
import { InstallHint } from '@/install/InstallHint';
import { useJarvState } from '@/jarv';
import { headerButton, Plan } from '@/plan/Plan';
import { cn } from '@/lib/utils';
import { navigate } from '@/router';
import { useAutoRead } from '@/speech/ReadAloud';
import { useAction } from '@/useAction';

const suggestions: MessageKey[] = [
  'chat.suggestion.plan',
  'chat.suggestion.remember',
  'chat.suggestion.workspace',
  'chat.suggestion.skills',
];

/**
 * Das Wesen wacht über das Gespräch: Es zeigt allein durch seine Bewegung, ob es nachdenkt,
 * arbeitet oder schreibt, und reagiert mit Gesten auf Wendepunkte. Es steht oben in der Mitte
 * des Kopfes oder klein neben dem Eingabefeld.
 */
function Watcher({ name, beside = false }: { name: string; beside?: boolean }) {
  const { t } = useI18n();
  const mood = useMood();
  const cue = useGesture();
  const narrow = useNarrow();
  return (
    <div className="flex shrink-0 items-center">
      <Creature
        size={beside ? (narrow ? 48 : 64) : narrow ? 64 : 96}
        mood={mood}
        cue={cue}
        label={t('creature.label', { name, mood: t(`creature.mood.${mood}`) })}
      />
    </div>
  );
}

/** Unsichtbare Marke über dem Verlauf: Kommt sie in die Nähe, laden ältere Nachrichten nach. */
function OlderMessages({ load }: { load: () => Promise<void> }) {
  const mark = useRef<HTMLDivElement>(null);
  const latest = useRef(load);
  useEffect(() => {
    latest.current = load;
  });
  useEffect(() => {
    const element = mark.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) void latest.current().catch(() => undefined);
      },
      { root: element.closest('.edge-content'), rootMargin: '1000px 0px 0px' },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  return <div ref={mark} aria-hidden="true" />;
}

/** Das offene Gespräch: aus dem Link, sonst der Hauptchat. */
export function activeConversation(objects: ObjectMap, param: string | null): Conversation | null {
  if (param) {
    const [conversationId = ''] = param.split('/');
    const object = objects[conversationId];
    return object?.kind === 'conversation' ? (object as Conversation) : null;
  }
  return mainConversation(objects) ?? null;
}

function useTimeline(objects: ObjectMap, conversationId: string | undefined) {
  const messages = useMemo(
    () => (conversationId ? messagesOf(objects, conversationId) : []),
    [objects, conversationId],
  );
  const entries = useMemo(() => timeline(messages), [messages]);
  return { messages, entries };
}

/** Schickt eine Nachricht; ohne offenes Gespräch entsteht dafür ein neues. */
function useSend(
  conversationId: string | undefined,
  run: ReturnType<typeof useAction>['run'],
  followNextMessage: () => void,
) {
  return useCallback(
    async (text: string, context?: ChatContext) => {
      const id = conversationId ?? (await run(newConversationAction));
      if (!id) return undefined;
      if (!conversationId) navigate('chat', id);
      followNextMessage();
      return run(sendAction(id, text, context));
    },
    [conversationId, run, followNextMessage],
  );
}

export function Chat({ creatureName, param }: { creatureName: string; param: string | null }) {
  const { t, locale } = useI18n();
  const { objects, older, status } = useJarvState();
  const account = useAccount();
  const { run, attempt, error, client } = useAction();
  const [listOpen, setListOpen] = useState(false);
  const place = useCreaturePlace();
  const sides = place === 'top' ? 'h-16 md:h-24' : 'h-12';
  const conversation = activeConversation(objects, param);
  const conversationId = conversation?.id;
  const { messages, entries } = useTimeline(objects, conversationId);
  // Im Chat steht der Name des Wesens im Kopf, in einem Projekt dessen Titel.
  const project = conversation?.data.kind === 'project' ? conversation : null;
  const targetId = param?.split('/')[1];
  const targetLoaded = messages.some((message) => message.id === targetId);
  const {
    scroller,
    content,
    atBottom,
    header,
    footer,
    viewport,
    onScroll,
    followNextMessage,
    jumpToBottom,
  } = useChatScroll(conversationId, messages[0]?.id, targetLoaded ? targetId : undefined);
  // Verweist der Link auf eine ältere Nachricht, etwa aus der Suche, kommt der Verlauf bis dorthin.
  const searchedId = conversation && !targetLoaded ? conversation.id : undefined;
  useEffect(() => {
    if (searchedId && targetId && status === 'online')
      void client.loadOlder(searchedId, targetId).catch(() => undefined);
  }, [searchedId, targetId, status, client]);
  const busy = messages.some((m) => m.data.status === 'streaming');
  useAutoRead(messages);
  const last = messages.at(-1);
  // Ist der Hauptchat noch leer, eröffnet das Wesen selbst mit dem ersten Kennenlernen,
  // etwa wenn Claude im Onboarding noch nicht verbunden war.
  const hatchable =
    conversation?.data.kind === 'main' &&
    messages.length === 0 &&
    status === 'online' &&
    !needsConnection(account);
  const hatchRequested = useRef(false);
  useEffect(() => {
    if (!hatchable || hatchRequested.current) return;
    hatchRequested.current = true;
    void client.request('onboarding.hatch', { language: locale }).catch(() => undefined);
  }, [hatchable, client, locale]);

  // Verweist der Link auf ein gelöschtes Gespräch, zurück zum Hauptchat.
  useEffect(() => {
    if (param && status === 'online' && !conversation) navigate('chat');
  }, [param, status, conversation]);

  const extras = useChatContext(conversationId);
  const send = useSend(conversationId, run, followNextMessage);
  const choose = useCallback((text: string) => void send(text), [send]);
  const retry = useCallback(
    (messageId: string) => void attempt(() => client.request('chat.retry', { messageId })),
    [attempt, client],
  );

  return (
    <div className="isolate flex h-full min-h-0 flex-col bg-background">
      <div ref={header} className="relative z-10 shrink-0">
        <header className="grid grid-cols-[1fr_auto_1fr] items-start px-3 pt-[calc(var(--status-bar)+0.25rem)] md:px-6 md:pt-3">
          {/* Beide Seiten sind so hoch wie das Wesen; so liegen ihre Symbole auf seiner Mitte. */}
          <div className={cn('flex min-w-0 items-center gap-1', sides)}>
            <IconButton
              icon={Menu}
              label={t('chat.conversations')}
              className={cn('md:hidden', headerButton)}
              onClick={() => {
                setListOpen(true);
              }}
            />
            <ConnectionBadge className="md:hidden" />
          </div>
          <div className="grid max-w-[55vw] justify-items-center">
            {place === 'top' && <Watcher name={creatureName} />}
            <h1
              className={cn(
                'max-w-full truncate text-sm leading-5 font-semibold',
                place === 'composer' && (project ? 'pt-3.5' : 'sr-only'),
              )}
            >
              {project ? project.data.title || t('chat.untitled') : creatureName}
            </h1>
          </div>
          <div className={cn('flex items-center justify-self-end', sides)}>
            <Plan creatureName={creatureName} />
          </div>
        </header>
      </div>

      <Sheet open={listOpen} onOpenChange={setListOpen}>
        <SheetContent title={t('chat.conversations')} closeLabel={t('common.close')}>
          <ConversationList
            activeId={conversation?.id ?? null}
            onNavigate={() => {
              setListOpen(false);
            }}
          />
        </SheetContent>
      </Sheet>

      <div className="edge-viewport relative flex min-h-0 flex-1 flex-col" ref={viewport}>
        <div aria-hidden="true" className="edge edge-top">
          <span />
        </div>
        <div aria-hidden="true" className="edge edge-bottom">
          <span />
        </div>
        <div
          ref={scroller}
          className="edge-content min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
          onScroll={onScroll}
          // Wer den Text berührt, will lesen: Die Tastatur geht zu. Formulare und Knöpfe nicht,
          // sie rutschten sonst unter dem Finger weg.
          onPointerDown={({ pointerType, target }) => {
            const control = (target as Element).closest('form, button, a, input, textarea');
            if (pointerType === 'touch' && !control) {
              (document.activeElement as HTMLElement | null)?.blur();
            }
          }}
        >
          <div ref={content} className="mx-auto w-full max-w-3xl px-4 pt-3 pb-4 md:px-6 md:py-6">
            {messages.length === 0 ? (
              <div className="grid justify-items-center gap-3 pt-6 text-center">
                <h2 className="text-2xl font-semibold tracking-tight">
                  {t('greeting', { name: creatureName })}
                </h2>
                {conversation?.data.brief && (
                  <div className="grid w-full max-w-lg gap-1 rounded-2xl border bg-card p-4 text-left">
                    <span className="text-xs text-muted-foreground">{t('chat.brief')}</span>
                    <p className="text-sm">{conversation.data.brief}</p>
                  </div>
                )}
                {needsConnection(account) ? (
                  <div className="grid w-full max-w-lg gap-2 text-left">
                    <h3 className="font-semibold">
                      {t('account.onboarding_title', { name: creatureName })}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {t('account.onboarding_text', { name: creatureName })}
                    </p>
                    <Providers />
                  </div>
                ) : conversation?.data.brief ? (
                  <p className="text-muted-foreground">{t('chat.empty')}</p>
                ) : (
                  <>
                    <p className="text-muted-foreground">{t('chat.empty')}</p>
                    <div className="mt-2 grid w-full max-w-xl gap-2 sm:grid-cols-2">
                      {suggestions.map((key) => (
                        <Button
                          key={key}
                          variant="outline"
                          className="h-auto justify-start rounded-2xl bg-card px-4 py-3 text-left whitespace-normal hover:border-primary/60"
                          disabled={status !== 'online'}
                          onClick={() => void send(t(key))}
                        >
                          {t(key)}
                        </Button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            ) : (
              <>
                {conversation && older.includes(conversation.id) && status === 'online' && (
                  <OlderMessages
                    key={messages[0]?.id}
                    load={() => client.loadOlder(conversation.id)}
                  />
                )}
                <ol className="grid grid-cols-[minmax(0,1fr)] gap-6" aria-live="polite">
                  {entries.map(({ day, message, repeats }) => (
                    <Fragment key={message.id}>
                      {day && (
                        <li
                          className="flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border"
                          aria-hidden="true"
                        >
                          {formatDay(day, locale)}
                        </li>
                      )}
                      <MessageView
                        message={message}
                        repeats={repeats}
                        creatureName={creatureName}
                        isLast={message.id === last?.id}
                        onReply={extras.reply}
                        onChoice={choose}
                        onRetry={retry}
                      />
                    </Fragment>
                  ))}
                  {conversation && (
                    <OpenRequests conversationId={conversation.id} creatureName={creatureName} />
                  )}
                </ol>
              </>
            )}
          </div>
        </div>
      </div>
      <div ref={footer} className="relative z-10 shrink-0">
        <div className="relative mx-auto grid w-full max-w-3xl min-w-0 shrink-0 gap-1.5 px-3 pt-1.5 pb-1 md:px-6 md:pb-4">
          {!atBottom && (
            <IconButton
              icon={ArrowDown}
              label={t('chat.jump')}
              variant="secondary"
              className="absolute -top-11 left-1/2 -translate-x-1/2 border bg-background/85 text-foreground shadow-md backdrop-blur-xl"
              onClick={jumpToBottom}
            />
          )}
          <InstallHint />
          <LimitBanner />
          <ErrorNote error={error} className="px-2" />
          <div className="grid min-w-0 gap-1.5">
            <Composer
              creatureName={creatureName}
              extras={extras}
              beside={place === 'composer' && <Watcher name={creatureName} beside />}
              placeholder={t('chat.placeholder', { name: creatureName })}
              busy={busy}
              disabled={status !== 'online'}
              conversationId={conversation?.id ?? null}
              onSend={send}
              onStop={() => {
                if (conversation) {
                  void attempt(() =>
                    client.request('chat.stop', { conversationId: conversation.id }),
                  );
                }
              }}
            />
          </div>
          <p className="hidden text-center text-xs text-muted-foreground md:block">
            {t('chat.hint')}
          </p>
        </div>
        {/* Platz für die Navigation, die darunter liegt, oder die Tastatur, die sie verdeckt. */}
        <div
          className="h-(--covered) transition-[height] duration-250 ease-out md:h-(--keyboard)"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
