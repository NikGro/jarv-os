import { isUnread, notificationsOf } from '@jarvos/sdk';
import { Bell } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatDay, formatTime } from '@/format';
import { useI18n } from '@/i18n';
import { useClient, useJarvState } from '@/jarv';
import { cn } from '@/lib/utils';
import { useNotificationTitle, useOpenNotification } from '@/notifications/useNotifications';

/** So viele Benachrichtigungen zeigt die Liste. */
const SHOWN = 50;

/** Glocke mit Zähler; öffnet die Liste der Benachrichtigungen. */
export function NotificationBell() {
  const { t, locale } = useI18n();
  const jarv = useClient();
  const { objects } = useJarvState();
  const title = useNotificationTitle();
  const open = useOpenNotification();
  const [expanded, setExpanded] = useState(false);
  const notifications = notificationsOf(objects);
  const unread = notifications.filter(isUnread).length;
  const label =
    unread > 0 ? t('notifications.unread', { count: unread }) : t('notifications.title');

  return (
    <Popover open={expanded} onOpenChange={setExpanded}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative rounded-full text-muted-foreground hover:text-foreground"
          aria-label={label}
          title={label}
        >
          <Bell />
          {unread > 0 && (
            <span
              aria-hidden="true"
              className="absolute top-1 right-0.5 min-w-4 rounded-full bg-primary px-1 text-[10px] leading-4 font-bold text-primary-foreground"
            >
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="grid max-h-[min(560px,calc(100dvh-6rem))] w-[min(380px,calc(100vw-1.5rem))] grid-rows-[auto_minmax(0,1fr)] gap-2 p-0"
        aria-label={t('notifications.title')}
      >
        <header className="flex items-center justify-between gap-3 px-4 pt-3.5">
          <h2 className="font-semibold">{t('notifications.title')}</h2>
          {unread > 0 && (
            <Button
              variant="link"
              size="sm"
              className="h-auto px-0"
              onClick={() => void jarv.request('notifications.markRead', {})}
            >
              {t('notifications.read_all')}
            </Button>
          )}
        </header>
        {notifications.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground">{t('notifications.empty')}</p>
        ) : (
          <ul className="grid gap-0.5 overflow-y-auto px-1.5 pb-2">
            {notifications.slice(0, SHOWN).map((n) => {
              const fresh = isUnread(n);
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    className={cn(
                      'relative grid w-full gap-0.5 rounded-xl py-2.5 pr-3 pl-6 text-left hover:bg-accent',
                      fresh ? 'text-foreground' : 'text-muted-foreground',
                    )}
                    onClick={() => {
                      open(n);
                      setExpanded(false);
                    }}
                  >
                    {fresh && (
                      <span className="absolute top-4 left-2.5 size-1.5 rounded-full bg-primary" />
                    )}
                    <span className="flex items-baseline justify-between gap-2.5">
                      <strong className="truncate font-semibold">{title(n)}</strong>
                      <time
                        dateTime={n.createdAt}
                        className="shrink-0 text-xs text-muted-foreground"
                      >
                        {formatDay(n.createdAt, locale)}, {formatTime(n.createdAt, locale)}
                      </time>
                    </span>
                    {n.data.body && <span className="line-clamp-3 text-sm">{n.data.body}</span>}
                    {n.data.quiet && (
                      <span className="text-xs text-muted-foreground">
                        {t('notifications.quiet')}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
