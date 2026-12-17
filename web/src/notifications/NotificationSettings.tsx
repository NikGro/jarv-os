import { useState } from 'react';
import { Card, Switch } from '../components.js';
import { useI18n } from '../i18n.js';
import { browserBlocker, browserNotificationsActive, setBrowserNotifications } from './browser.js';

/** Ob dieses Gerät Benachrichtigungen des Browsers zeigt. */
export function NotificationSettings() {
  const { t } = useI18n();
  const [active, setActive] = useState(browserNotificationsActive);
  const [blocker, setBlocker] = useState(browserBlocker);

  return (
    <Card>
      <div className="quiet-head">
        <h2>{t('settings.notifications.title')}</h2>
        <Switch
          checked={active}
          disabled={blocker !== null && !active}
          label={t('settings.notifications.browser')}
          onChange={(on) => {
            void setBrowserNotifications(on).then((result) => {
              setActive(result);
              setBlocker(browserBlocker());
            });
          }}
        />
      </div>
      <p className="muted small">{t('settings.notifications.hint')}</p>
      {blocker && <p className="muted small">{t(`settings.notifications.blocked.${blocker}`)}</p>}
    </Card>
  );
}
