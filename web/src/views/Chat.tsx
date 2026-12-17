import type { MessageKey } from '@jarvos/i18n';
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  messagesOf,
  newConversationAction,
  sendAction,
  summarizeConversations,
} from '../chat/conversations.js';
import { ConnectForm, needsConnection, useAccount } from '../account.js';
import { Composer } from '../chat/Composer.js';
import { ConversationList } from '../chat/ConversationList.js';
import { MessageView } from '../chat/MessageView.js';
import { ConnectionBadge, ErrorNote, IconButton } from '../components.js';
import { Creature } from '../creature/Creature.js';
import { useGesture, useMood } from '../creature/useMood.js';
import { formatDay, groupByDay } from '../format.js';
import { useI18n } from '../i18n.js';
import { Icon } from '../icons.js';
import { useJarvState } from '../jarv.js';
import { navigate } from '../router.js';
import { useAutoRead } from '../speech/ReadAloud.js';
import { useAction } from '../useAction.js';
import { NotificationBell } from '../notifications/NotificationBell.js';

const suggestions: MessageKey[] = [
  'chat.suggestion.plan',
  'chat.suggestion.shopping',
  'chat.suggestion.remember',
  'chat.suggestion.notebook',
];

/** Ab diesem Abstand vom Ende gilt der Verlauf als „hochgescrollt“. */
const BOTTOM_THRESHOLD = 120;
/** Unterhalb dieser Breite (wie im Stylesheet) wird das Wesen oben etwas kleiner. */
const NARROW_QUERY = '(width < 900px)';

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
 * Das Wesen wacht oben über das Gespräch: Es zeigt, ob es nachdenkt, arbeitet oder
 * schreibt, und reagiert mit Gesten auf Wendepunkte.
 */
function Watcher({ name }: { name: string }) {
  const { t } = useI18n();
  const mood = useMood();
  const cue = useGesture();
  const narrow = useNarrow();
  const moodText = t(`creature.mood.${mood}`);
  return (
    <div className="watcher">
      <Creature
        size={narrow ? 80 : 128}
        mood={mood}
        cue={cue}
        label={t('creature.label', { name, mood: moodText })}
      />
      <p className="watcher-caption" aria-hidden="true">
        <strong>{name}</strong> · {moodText}
      </p>
    </div>
  );
}

export function Chat({ creatureName, param }: { creatureName: string; param: string | null }) {
  const { t, locale } = useI18n();
  const { objects, status } = useJarvState();
  const account = useAccount();
  const { run, attempt, error, client } = useAction();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  // Ob der Verlauf unten steht, gilt immer für ein bestimmtes Gespräch.
  const [scrollState, setScrollState] = useState({ conversationId: '', atBottom: true });

  const summaries = summarizeConversations(objects);
  const conversation =
    (param ? summaries.find((s) => s.conversation.id === param) : summaries[0])?.conversation ??
    null;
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

  // Verweist der Link auf ein gelöschtes Gespräch, zurück zum neuesten.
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

  // Escape schließt die Gesprächsliste.
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [drawerOpen]);

  const send = async (text: string) => {
    const id = conversation?.id ?? (await run(newConversationAction));
    if (!id) return;
    if (!conversation) navigate('chat', id);
    follow.current = true;
    setAtBottom(true);
    await run(sendAction(id, text));
  };

  return (
    <div className="chat-view">
      <header className="view-header chat-header">
        <IconButton
          icon="menu"
          label={t('chat.conversations')}
          className="mobile-only"
          onClick={() => {
            setDrawerOpen(true);
          }}
        />
        <h1 className="chat-title">{conversation?.data.title || t('chat.untitled')}</h1>
        <span className="mobile-only">
          <ConnectionBadge />
        </span>
        <NotificationBell className="mobile-only" />
      </header>

      <Watcher name={creatureName} />

      {drawerOpen && (
        <div
          className="drawer-backdrop"
          role="presentation"
          onClick={() => {
            setDrawerOpen(false);
          }}
        >
          <aside
            className="drawer"
            aria-label={t('chat.conversations')}
            onClick={(e) => {
              e.stopPropagation();
            }}
          >
            <header className="drawer-header">
              <h2>{t('chat.conversations')}</h2>
              <IconButton
                icon="close"
                label={t('common.close')}
                onClick={() => {
                  setDrawerOpen(false);
                }}
              />
            </header>
            <ConversationList
              activeId={conversation?.id ?? null}
              onNavigate={() => {
                setDrawerOpen(false);
              }}
            />
          </aside>
        </div>
      )}

      <div
        className="chat-scroll"
        ref={scroller}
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
        <div ref={content} className="chat-content">
          {messages.length === 0 ? (
            <div className="chat-empty">
              <h2>{t('greeting', { name: creatureName })}</h2>
              {needsConnection(account) ? (
                <div className="onboarding">
                  <h3>{t('account.onboarding_title', { name: creatureName })}</h3>
                  <p className="muted">{t('account.onboarding_text', { name: creatureName })}</p>
                  <ConnectForm />
                </div>
              ) : (
                <>
                  <p className="muted">{t('chat.empty')}</p>
                  <div className="suggestions">
                    {suggestions.map((key) => (
                      <button
                        key={key}
                        type="button"
                        className="suggestion"
                        disabled={status !== 'online'}
                        onClick={() => void send(t(key))}
                      >
                        {t(key)}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : (
            <ol className="messages" aria-live="polite">
              {groupByDay(messages, (m) => m.createdAt).map(([day, group]) => (
                <Fragment key={day}>
                  <li className="day-separator" aria-hidden="true">
                    <span>{formatDay(group[0]?.createdAt ?? day, locale)}</span>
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

      <div className="composer-dock">
        {!atBottom && (
          <button
            type="button"
            className="jump-button"
            onClick={() => {
              follow.current = true;
              scrollToBottom('smooth');
            }}
          >
            <Icon name="down" size={16} />
            {t('chat.jump')}
          </button>
        )}
        <ErrorNote error={error} />
        <Composer
          placeholder={t('chat.placeholder', { name: creatureName })}
          busy={busy}
          disabled={status !== 'online'}
          focusKey={conversation?.id ?? null}
          onSend={(text) => void send(text)}
          onStop={() => {
            if (conversation) {
              void attempt(() => client.request('chat.stop', { conversationId: conversation.id }));
            }
          }}
        />
        <p className="composer-hint muted">{t('chat.hint')}</p>
      </div>
    </div>
  );
}
