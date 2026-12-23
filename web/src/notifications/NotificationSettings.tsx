import { appNotifications, nativeApp } from '@/app/native';
import { Section } from '@/components/section';
import { SettingRow } from '@/components/setting-row';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useI18n } from '@/i18n';
import { useNotifications } from '@/notifications/useNotifications';

/** Ob dieses Gerät Mitteilungen zeigt, wenn Jarv etwas geschrieben hat. */
export function NotificationSettings({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const { state, change } = useNotifications();
  const app = nativeApp() !== null;
  const label = t(app ? 'onboarding.permissions.notifications' : 'settings.notifications.browser');
  const blocker = state === 'on' || state === 'off' ? null : state;

  return (
    <Section>
      <SettingRow
        label={label}
        hint={t(app ? 'settings.notifications.appHint' : 'settings.notifications.hint', {
          name: creatureName,
        })}
      >
        <Switch
          checked={state === 'on'}
          disabled={blocker !== null || state === null}
          aria-label={label}
          onCheckedChange={change}
        />
      </SettingRow>
      {blocker && (
        <p className="text-sm text-muted-foreground">
          {t(`settings.notifications.blocked.${blocker}`)}
        </p>
      )}
      {blocker === 'app' && (
        <Button
          variant="secondary"
          className="justify-self-start"
          onClick={() => void appNotifications('settings')}
        >
          {t('settings.notifications.openSettings')}
        </Button>
      )}
    </Section>
  );
}
