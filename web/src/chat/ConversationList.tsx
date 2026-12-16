import { ConfirmButton, InlineEdit } from '../components.js';
import { formatDay } from '../format.js';
import { useI18n } from '../i18n.js';
import { Icon } from '../icons.js';
import { useJarvState } from '../jarv.js';
import { navigate, routeHref } from '../router.js';
import { useAction } from '../useAction.js';
import { newConversationAction, summarizeConversations } from './conversations.js';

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
    <div className="conversations">
      <button
        type="button"
        className="new-chat"
        disabled={status !== 'online'}
        onClick={() => void startNew()}
      >
        <Icon name="plus" size={18} />
        {t('chat.new')}
      </button>
      {error && <p className="error">{t('error.action', { message: error })}</p>}
      <ul aria-label={t('chat.conversations')}>
        {summaries.map(({ conversation, lastActivity, busy }) => (
          <li
            key={conversation.id}
            className={conversation.id === activeId ? 'active' : ''}
            aria-current={conversation.id === activeId ? 'page' : undefined}
          >
            {conversation.id === activeId ? (
              <InlineEdit
                value={conversation.data.title}
                placeholder={t('chat.untitled')}
                label={t('chat.rename')}
                className="conversation-title"
                onSave={(title) =>
                  void run({ type: 'object.update', id: conversation.id, changes: { title } })
                }
              />
            ) : (
              <a
                href={routeHref('chat', conversation.id)}
                className="conversation-title"
                onClick={onNavigate}
              >
                {conversation.data.title || t('chat.untitled')}
              </a>
            )}
            <span className="conversation-meta">
              {busy ? (
                <span className="spinner" aria-label={t('chat.busy')} />
              ) : (
                formatDay(lastActivity, locale)
              )}
            </span>
            <ConfirmButton
              label={t('chat.delete')}
              onConfirm={() => {
                void run({ type: 'object.delete', id: conversation.id });
                if (conversation.id === activeId) navigate('chat');
              }}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
