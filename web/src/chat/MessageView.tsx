import type { MessageKey } from '@jarvos/i18n';
import type { EventSource, MessageError } from '@jarvos/schema';
import { CopyButton, IconButton } from '../components.js';
import { formatTime } from '../format.js';
import { useI18n } from '../i18n.js';
import { Icon, type IconName } from '../icons.js';
import { useJarvState } from '../jarv.js';
import { Markdown } from '../markdown.js';
import { ListCard } from '../widgets/ListCard.js';
import { TaskItem } from '../widgets/TaskItem.js';
import { ReadAloudButton } from '../speech/ReadAloud.js';
import type { Message } from './conversations.js';

const errorKeys = {
  not_connected: 'chat.error.not_connected',
  failed: 'chat.error.failed',
} as const satisfies Record<MessageError, MessageKey>;

const eventIcons: Record<EventSource, IconName> = {
  heartbeat: 'pulse',
  schedule: 'clock',
  webhook: 'link',
};

/** Ereigniskarte: Herzschlag, Zeitplan oder Webhook hat den Agenten geweckt. */
function EventCard({ message }: { message: Message }) {
  const { t, locale } = useI18n();
  const { event, text } = message.data;
  if (!event) return null;
  const label = t(`chat.event.${event.source}`);
  return (
    <li className="message event">
      <details className="event-card">
        <summary title={t('chat.event.details')}>
          <Icon name={eventIcons[event.source]} size={14} />
          <span>{event.title ? `${label}: ${event.title}` : label}</span>
          <time dateTime={message.createdAt}>{formatTime(message.createdAt, locale)}</time>
        </summary>
        <div className="event-text">
          <Markdown text={text} />
          {event.payload && <pre className="event-payload">{event.payload}</pre>}
        </div>
      </details>
    </li>
  );
}

/** Werkzeuge mit eigener Beschriftung. Reine Anzeige-Werkzeuge erscheinen nicht als Chip. */
const toolKeys: Record<string, MessageKey | null> = {
  read_objects: 'chat.tool.read_objects',
  show_objects: null,
  offer_choices: null,
  gesture: null,
  create_task: 'chat.tool.create_task',
  update_task: 'chat.tool.update_task',
  create_list: 'chat.tool.create_list',
  rename_list: 'chat.tool.update_list',
  add_list_items: 'chat.tool.update_list',
  update_list_item: 'chat.tool.update_list',
  remove_list_items: 'chat.tool.update_list',
  delete_object: 'chat.tool.delete_object',
  create_schedule: 'chat.tool.schedule',
  update_schedule: 'chat.tool.schedule',
  write_user_memory: 'chat.tool.write_user_memory',
  search_journal: 'chat.tool.search_journal',
  notebook_list: 'chat.tool.notebook_read',
  notebook_read: 'chat.tool.notebook_read',
  notebook_search: 'chat.tool.notebook_read',
  notebook_write: 'chat.tool.notebook_write',
  notebook_delete: 'chat.tool.notebook_write',
  run_command: 'chat.tool.run_command',
  list_files: 'chat.tool.workspace_read',
  read_file: 'chat.tool.workspace_read',
  write_file: 'chat.tool.workspace_write',
};

/** Fasst gleiche Beschriftungen zusammen, in der Reihenfolge des ersten Auftretens. */
function toolChips(tools: readonly string[], t: (key: MessageKey) => string): [string, number][] {
  const chips = new Map<string, number>();
  for (const name of tools) {
    const key = name in toolKeys ? toolKeys[name] : 'chat.tool.other';
    if (key === null || key === undefined) continue;
    const label = t(key);
    chips.set(label, (chips.get(label) ?? 0) + 1);
  }
  return [...chips.entries()];
}

function Attachment({ id, creatureName }: { id: string; creatureName: string }) {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const object = objects[id];
  if (object?.kind === 'list') {
    return <ListCard list={object as Parameters<typeof ListCard>[0]['list']} embedded />;
  }
  if (object?.kind === 'task') {
    return (
      <ul className="task-list embedded">
        <TaskItem
          task={object as Parameters<typeof TaskItem>[0]['task']}
          creatureName={creatureName}
        />
      </ul>
    );
  }
  return <p className="muted attachment-gone">{t('chat.attachment.gone')}</p>;
}

export function MessageView({
  message,
  creatureName,
  isLast,
  onChoice,
  onRetry,
}: {
  message: Message;
  creatureName: string;
  isLast: boolean;
  onChoice: (text: string) => void;
  onRetry: () => void;
}) {
  const { t, locale } = useI18n();
  const { role, text, status, error, tools, attachments, choices } = message.data;
  const time = formatTime(message.createdAt, locale);

  if (role === 'event') return <EventCard message={message} />;

  if (role === 'user') {
    return (
      <li className="message user">
        <div className="bubble">{text}</div>
        <div className="message-actions">
          <time dateTime={message.createdAt}>{time}</time>
          <CopyButton text={text} label={t('common.copy')} />
        </div>
      </li>
    );
  }

  const streaming = status === 'streaming';
  const chips = toolChips(tools, t);
  const working = streaming && !text;

  return (
    <li className={`message agent ${status}`}>
      <div className="message-body">
        {chips.length > 0 && (
          <ul className="tool-chips" aria-label={t('chat.tools')}>
            {chips.map(([label, count], index) => (
              <li key={label} className="chip">
                {streaming && index === chips.length - 1 && !text ? (
                  <span className="spinner" aria-hidden="true" />
                ) : (
                  <Icon name="tool" size={13} />
                )}
                {label}
                {count > 1 && <span className="count">×{count}</span>}
              </li>
            ))}
          </ul>
        )}
        {working && chips.length === 0 && (
          <p className="thinking" role="status">
            {t('chat.thinking', { name: creatureName })}
            <span className="dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
          </p>
        )}
        {text && <Markdown text={text} />}
        {streaming && text && <span className="caret" aria-hidden="true" />}
        {attachments.length > 0 && (
          <div className="attachments">
            {attachments.map((id) => (
              <Attachment key={id} id={id} creatureName={creatureName} />
            ))}
          </div>
        )}
        {status === 'stopped' && <p className="muted note">{t('chat.stopped')}</p>}
        {error && (
          <p className="error note" role="alert">
            {t(errorKeys[error])}
            {error === 'not_connected' && (
              <>
                {' '}
                <a href="#settings">{t('chat.error.not_connected.help')}</a>
              </>
            )}
          </p>
        )}
        {choices.length > 0 && (
          <div className="choices" role="group" aria-label={t('chat.choices')}>
            {choices.map((choice) => (
              <button
                key={choice}
                type="button"
                className="choice"
                disabled={!isLast || streaming}
                onClick={() => {
                  onChoice(choice);
                }}
              >
                {choice}
              </button>
            ))}
          </div>
        )}
        {!streaming && (
          <div className="message-actions">
            <time dateTime={message.createdAt}>{time}</time>
            {text && <CopyButton text={text} label={t('common.copy')} />}
            {text && <ReadAloudButton id={message.id} text={text} />}
            {(isLast || status !== 'done') && (
              <IconButton icon="retry" label={t('chat.retry')} onClick={onRetry} />
            )}
          </div>
        )}
      </div>
    </li>
  );
}
