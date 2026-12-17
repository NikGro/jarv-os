import { useState } from 'react';
import { Section } from '@/components/section';
import { SettingRow } from '@/components/setting-row';
import { Switch } from '@/components/ui/switch';
import { useI18n } from '@/i18n';
import {
  browserBlocker,
  browserNotificationsActive,
  setBrowserNotifications,
} from '@/notifications/browser';

/** Ob dieses Gerät Mitteilungen im Browser zeigt, wenn Jarv sich von selbst meldet. */
export function NotificationSettings({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const [active, setActive] = useState(browserNotificationsActive);
  const [blocker, setBlocker] = useState(browserBlocker);

  return (
    <Section>
      <SettingRow
        label={t('settings.notifications.browser')}
        hint={t('settings.notifications.hint', { name: creatureName })}
      >
        <Switch
          checked={active}
          disabled={blocker !== null && !active}
          aria-label={t('settings.notifications.browser')}
          onCheckedChange={(on) => {
            void setBrowserNotifications(on).then((result) => {
              setActive(result);
              setBlocker(browserBlocker());
            });
          }}
        />
      </SettingRow>
      {blocker && (
        <p className="text-sm text-muted-foreground">
          {t(`settings.notifications.blocked.${blocker}`)}
        </p>
      )}
    </Section>
  );
}
