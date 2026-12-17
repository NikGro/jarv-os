import * as Notifications from 'expo-notifications';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { t } from '../i18n';
import { useJarv, useJarvState } from '../jarv';
import { clearPairing, type Pairing } from '../storage';
import { Body, Button, Card, space } from '../ui';

/** Verbindung, Mitteilungen und Entkoppeln. */
export function SettingsScreen({ pairing, onUnpair }: { pairing: Pairing; onUnpair: () => void }) {
  const { route } = useJarv();
  const { status } = useJarvState();
  const [allowed, setAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    void Notifications.getPermissionsAsync().then((p) => {
      setAllowed(p.granted);
    });
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Card>
        <Body>{t('mobile.settings.connection')}</Body>
        <Body muted>
          {status === 'online' ? t(`mobile.route.${route}`) : t(`mobile.status.${status}`)}
        </Body>
        <Body muted>
          {[pairing.local, pairing.relay].filter((a): a is string => a !== null).join('\n')}
        </Body>
      </Card>
      <Card>
        <Body>{t('mobile.settings.notifications')}</Body>
        <Body muted>{t('mobile.settings.notifications_hint')}</Body>
        {allowed === true && <Body muted>{t('mobile.settings.notifications_on')}</Body>}
        {allowed === false && (
          <Button
            label={t('mobile.settings.notifications_allow')}
            onPress={() => {
              void Notifications.requestPermissionsAsync().then((p) => {
                setAllowed(p.granted);
              });
            }}
          />
        )}
      </Card>
      <Card>
        <Body>{t('mobile.settings.device')}</Body>
        <Body muted>{pairing.deviceId}</Body>
        <Body muted>{t('mobile.settings.unpair_hint')}</Body>
        <Button
          label={t('mobile.settings.unpair')}
          kind="danger"
          onPress={() => {
            void clearPairing().then(onUnpair);
          }}
        />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space, gap: space },
});
