import { useEffect, useId, useRef, useState } from 'react';
import { formatDay, formatTime } from '../format.js';
import { useI18n } from '../i18n.js';
import { Icon } from '../icons.js';
import { useClient, useJarvState } from '../jarv.js';
import { isUnread, notificationsOf } from './notifications.js';
import { useNotificationTitle, useOpenNotification } from './useNotifications.js';

/** So viele Benachrichtigungen zeigt die Liste. */
const SHOWN = 50;

/** Glocke mit Zähler; öffnet die Liste der Benachrichtigungen. */
export function NotificationBell({ className = '' }: { className?: string }) {
  const { t, locale } = useI18n();
  const jarv = useClient();
  const { objects } = useJarvState();
  const title = useNotificationTitle();
  const open = useOpenNotification();
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const notifications = notificationsOf(objects);
  const unread = notifications.filter(isUnread).length;

  useEffect(() => {
    if (!expanded) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setExpanded(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [expanded]);

  const label =
    unread > 0 ? t('notifications.unread', { count: unread }) : t('notifications.title');

  return (
    <div className={`notification-bell ${className}`} ref={root}>
      <button
        type="button"
        className="icon-button"
        aria-label={label}
        title={label}
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => {
          setExpanded((e) => !e);
        }}
      >
        <Icon name="bell" size={18} />
        {unread > 0 && (
          <span className="badge" aria-hidden="true">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {expanded && (
        <section className="notification-panel" id={panelId} aria-label={t('notifications.title')}>
          <header>
            <h2>{t('notifications.title')}</h2>
            {unread > 0 && (
              <button
                type="button"
                className="link-button"
                onClick={() => void jarv.request('notifications.markRead', {})}
              >
                {t('notifications.read_all')}
              </button>
            )}
          </header>
          {notifications.length === 0 ? (
            <p className="muted small">{t('notifications.empty')}</p>
          ) : (
            <ul>
              {notifications.slice(0, SHOWN).map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    className={`notification ${isUnread(n) ? 'unread' : ''}`}
                    onClick={() => {
                      open(n);
                      setExpanded(false);
                    }}
                  >
                    <span className="notification-head">
                      <strong>{title(n)}</strong>
                      <time dateTime={n.createdAt}>
                        {formatDay(n.createdAt, locale)}, {formatTime(n.createdAt, locale)}
                      </time>
                    </span>
                    {n.data.body && <span className="notification-body">{n.data.body}</span>}
                    {n.data.quiet && (
                      <span className="notification-note">{t('notifications.quiet')}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
