import type { MessageKey } from '@jarvos/i18n';
import type { ObjectMap } from '@jarvos/schema';
import type { Conversation } from '@jarvos/sdk';
import { mainConversation, messagesOf, newConversationAction, sendAction } from '@jarvos/sdk';
import { ArrowDown, Menu } from 'lucide-react';
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { ConnectForm, needsConnection, useAccount } from '@/account';
import { LimitBanner } from '@/chat/LimitBanner';
import { Composer } from '@/chat/Composer';
import { ConversationList } from '@/chat/ConversationList';
import { MessageView } from '@/chat/MessageView';
import { ConnectionBadge } from '@/components/connection-badge';
import { ErrorNote } from '@/components/error-note';
import { IconButton } from '@/components/icon-button';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Creature } from '@/creature/Creature';
import { useCreaturePlace } from '@/creature/place';
import { useGesture, useMood } from '@/creature/useMood';
import { formatDay, groupByDay } from '@/format';
import { useI18n } from '@/i18n';
import { InstallHint } from '@/install/InstallHint';
import { useJarvState } from '@/jarv';
import { Plan } from '@/plan/Plan';
import { navigate } from '@/router';
import { useAutoRead } from '@/speech/ReadAloud';
import { useAction } from '@/useAction';

const suggestions: MessageKey[] = [
  'chat.suggestion.plan',
  'chat.suggestion.remember',
  'chat.suggestion.workspace',
  'chat.suggestion.skills',
];

/** Ab diesem Abstand vom Ende gilt der Verlauf als „hochgescrollt“. */
const BOTTOM_THRESHOLD = 120;
/** Unterhalb dieser Breite (Tailwind md) wird das Wesen oben kleiner. */
const NARROW_QUERY = '(width < 48rem)';

function useNarrow(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(NARROW_QUERY);
      query.addEventListener('change', onChange);
      return () => {
        query.removeEventListener('change', onChange);
      };
    },
    () => window.matchMedia(NARROW_QUERY).matches,
  );
}

/**
 * Das Wesen wacht über das Gespräch: Es zeigt allein durch seine Bewegung, ob es nachdenkt,
 * arbeitet oder schreibt, und reagiert mit Gesten auf Wendepunkte. Oben über dem Verlauf
 * steht es groß mit Namen, neben dem Eingabefeld klein.
 */
function Watcher({ name, beside = false }: { name: string; beside?: boolean }) {
  const { t } = useI18n();
  const mood = useMood();
  const cue = useGesture();
  const narrow = useNarrow();
  const creature = (
    <Creature
      size={beside ? (narrow ? 48 : 64) : narrow ? 72 : 112}
      mood={mood}
      cue={cue}
      label={t('creature.label', { name, mood: t(`creature.mood.${mood}`) })}
    />
  );
  if (beside) return <div className="flex shrink-0 items-center">{creature}</div>;
  return (
    <div className="flex shrink-0 flex-col items-center">
      {creature}
      <p className="text-sm font-semibold" aria-hidden="true">
        {name}
      </p>
    </div>
  );
}

/** Das offene Gespräch: aus dem Link, sonst der Hauptchat. */
export function activeConversation(objects: ObjectMap, param: string | null): Conversation | null {
  if (param) {
    const object = objects[param];
    return object?.kind === 'conversation' ? (object as Conversation) : null;
  }
  return mainConversation(objects) ?? null;
}

export function Chat({ creatureName, param }: { creatureName: string; param: string | null }) {
  const { t, locale } = useI18n();
  const { objects, status } = useJarvState();
  const account = useAccount();
  const { run, attempt, error, client } = useAction();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const place = useCreaturePlace();
  const scroller = useRef<HTMLDivElement>(null);
  // Ob der Verlauf unten steht, gilt immer für ein bestimmtes Gespräch.
  const [scrollState, setScrollState] = useState({ conversationId: '', atBottom: true });

  const conversation = activeConversation(objects, param);
  const messages = conversation ? messagesOf(objects, conversation.id) : [];
  const atBottom = scrollState.conversationId !== conversation?.id || scrollState.atBottom;
  const setAtBottom = (value: boolean) => {
    setScrollState({ conversationId: conversation?.id ?? '', atBottom: value });
  };
  const busy = messages.some((m) => m.data.status === 'streaming');
  useAutoRead(messages);
  const last = messages.at(-1);
  /** Folgt der Verlauf neuem Inhalt? Ein Ref, weil es bei jedem Scroll-Ereignis wechselt. */
  const follow = useRef(true);
  const lastScrollTop = useRef(0);
  const content = useRef<HTMLDivElement>(null);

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
    if (param && status === 'online' && !objects[param]) navigate('chat');
  }, [param, status, objects]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior) => {
    const element = scroller.current;
    element?.scrollTo({ top: element.scrollHeight, behavior });
  }, []);

  // Beim Gesprächswechsel ans Ende springen und wieder mitlaufen.
  useLayoutEffect(() => {
    follow.current = true;
    scrollToBottom('auto');
  }, [conversation?.id, scrollToBottom]);

  // Wächst der Inhalt (Text, Widgets, Bilder), folgt der Verlauf, solange er unten stand.
  useEffect(() => {
    const element = content.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      if (follow.current) scrollToBottom('auto');
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [scrollToBottom]);

  const send = async (text: string) => {
    const id = conversation?.id ?? (await run(newConversationAction));
    if (!id) return;
    if (!conversation) navigate('chat', id);
    follow.current = true;
    setAtBottom(true);
    await run(sendAction(id, text));
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center gap-1 px-3 pt-2 md:px-6 md:pt-4">
        <IconButton
          icon={Menu}
          label={t('chat.conversations')}
          className="md:hidden"
          onClick={() => {
            setDrawerOpen(true);
          }}
        />
        <h1 className="min-w-0 flex-1 truncate text-center text-sm font-medium text-muted-foreground md:text-left">
          {conversation?.data.kind === 'main'
            ? t('chat.main')
            : conversation?.data.title || t('chat.untitled')}
        </h1>
        <Plan creatureName={creatureName} />
        <ConnectionBadge className="md:hidden" />
      </header>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="left" closeLabel={t('common.close')} className="gap-2 pt-5">
          <SheetTitle className="px-2">{t('chat.conversations')}</SheetTitle>
          <ConversationList
            activeId={conversation?.id ?? null}
            creatureName={creatureName}
            onNavigate={() => {
              setDrawerOpen(false);
            }}
          />
        </SheetContent>
      </Sheet>

      {place === 'top' && <Watcher name={creatureName} />}

      <div
        ref={scroller}
        className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
        style={{
          maskImage:
            place === 'top'
              ? 'linear-gradient(to bottom,transparent,#0002 0.6rem,#0008 1.25rem,#000e 1.9rem,black 2.5rem)'
              : 'linear-gradient(to bottom,transparent,black 1.5rem)',
        }}
        onScroll={(e) => {
          const el = e.currentTarget;
          const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_THRESHOLD;
          // Nur wer selbst nach oben scrollt, hält das Mitlaufen an. Ein eigener Sprung ans
          // Ende kann ankommen, nachdem der Inhalt schon weiter gewachsen ist.
          if (bottom) follow.current = true;
          else if (el.scrollTop < lastScrollTop.current - 1) follow.current = false;
          lastScrollTop.current = el.scrollTop;
          if (bottom !== atBottom) setAtBottom(bottom);
        }}
      >
        <div
          ref={content}
          className="mx-auto w-full max-w-3xl px-4 pb-6 md:px-6"
          style={{ paddingTop: place === 'top' ? '2rem' : '1.5rem' }}
        >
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
                <div className="grid w-full max-w-lg gap-2 rounded-2xl border bg-card p-5 text-left">
                  <h3 className="font-semibold">
                    {t('account.onboarding_title', { name: creatureName })}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {t('account.onboarding_text', { name: creatureName })}
                  </p>
                  <ConnectForm />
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
            <ol className="grid grid-cols-[minmax(0,1fr)] gap-6" aria-live="polite">
              {groupByDay(messages, (m) => m.createdAt).map(([day, group]) => (
                <Fragment key={day}>
                  <li
                    className="flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border"
                    aria-hidden="true"
                  >
                    {formatDay(group[0]?.createdAt ?? day, locale)}
                  </li>
                  {group.map((message) => (
                    <MessageView
                      key={message.id}
                      message={message}
                      creatureName={creatureName}
                      isLast={message.id === last?.id}
                      onChoice={(text) => void send(text)}
                      onRetry={() =>
                        void attempt(() => client.request('chat.retry', { messageId: message.id }))
                      }
                    />
                  ))}
                </Fragment>
              ))}
            </ol>
          )}
        </div>
      </div>

      <div className="relative mx-auto grid w-full max-w-3xl shrink-0 gap-1.5 px-3 pb-3 md:px-6 md:pb-4">
        {!atBottom && (
          <Button
            variant="secondary"
            size="sm"
            className="absolute -top-11 left-1/2 -translate-x-1/2 rounded-full border shadow-md"
            onClick={() => {
              follow.current = true;
              scrollToBottom('smooth');
            }}
          >
            <ArrowDown />
            {t('chat.jump')}
          </Button>
        )}
        <InstallHint />
        <LimitBanner />
        <ErrorNote error={error} className="px-2" />
        <div className="grid min-w-0 gap-1.5">
          <Composer
            beside={place === 'composer' && <Watcher name={creatureName} beside />}
            placeholder={t('chat.placeholder', { name: creatureName })}
            busy={busy}
            disabled={status !== 'online'}
            conversationId={conversation?.id ?? null}
            onSend={(text) => void send(text)}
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
    </div>
  );
}
