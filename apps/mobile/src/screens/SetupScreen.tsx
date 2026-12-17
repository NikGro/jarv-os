import { decodeInvite, type Invite } from '@jarvos/tunnel';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '../i18n';
import { pair, PairingError } from '../pairing';
import { savePairing, type Pairing } from '../storage';
import { useTheme } from '../theme';
import { Body, Button, Card, space, Title } from '../ui';

const deviceName = Platform.OS === 'ios' ? (Platform.isPad ? 'iPad' : 'iPhone') : 'Android';

/** Koppelt die App per QR-Code oder Link mit einem Jarv-OS-Gerät. */
export function SetupScreen({
  notice,
  onPaired,
}: {
  notice?: string | undefined;
  onPaired: (pairing: Pairing) => void;
}) {
  const theme = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(notice ?? null);
  const handled = useRef(false);

  const pairWith = async (invite: Invite) => {
    setScanning(false);
    setBusy(true);
    setError(null);
    try {
      const pairing = await pair(invite, deviceName);
      await savePairing(pairing);
      onPaired(pairing);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(
        e instanceof PairingError && message === 'unreachable'
          ? t('mobile.setup.unreachable')
          : t('mobile.setup.failed', { message }),
      );
      handled.current = false;
    } finally {
      setBusy(false);
    }
  };

  const accept = (text: string) => {
    if (handled.current) return;
    const invite = decodeInvite(text.trim());
    if (!invite) {
      setError(t('mobile.setup.invalid'));
      return;
    }
    handled.current = true;
    void pairWith(invite);
  };

  // Ein Kopplungs-Link, mit dem die App geöffnet wurde (z. B. aus der Kamera-App).
  useEffect(() => {
    void Linking.getInitialURL().then((url) => {
      if (url) accept(url);
    });
    const subscription = Linking.addEventListener('url', ({ url }) => {
      accept(url);
    });
    return () => {
      subscription.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nur beim ersten Anzeigen
  }, []);

  if (scanning) {
    return (
      <View style={styles.camera}>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            accept(data);
          }}
        />
        <SafeAreaView style={styles.cameraBar} edges={['bottom']}>
          <Button
            label={t('mobile.setup.cancel')}
            kind="secondary"
            onPress={() => {
              setScanning(false);
            }}
          />
        </SafeAreaView>
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.content}
      >
        <Title>{t('mobile.setup.title')}</Title>
        <Body muted>{t('mobile.setup.text')}</Body>
        <Button
          label={busy ? t('mobile.setup.pairing') : t('mobile.setup.scan')}
          busy={busy}
          onPress={() => {
            void (async () => {
              const granted = permission?.granted ?? (await requestPermission()).granted;
              if (granted) {
                handled.current = false;
                setScanning(true);
              } else setError(t('mobile.setup.camera_denied'));
            })();
          }}
        />
        <Card>
          <Body muted>{t('mobile.setup.paste')}</Body>
          <TextInput
            value={link}
            onChangeText={setLink}
            placeholder={t('mobile.setup.link')}
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.input, { color: theme.text, borderColor: theme.surfaceBorder }]}
          />
          <Button
            label={t('mobile.setup.connect')}
            kind="secondary"
            disabled={busy || link.trim() === ''}
            onPress={() => {
              handled.current = false;
              accept(link);
            }}
          />
        </Card>
        {error && <Body style={{ color: theme.danger }}>{error}</Body>}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flex: 1, padding: space * 1.5, gap: space, justifyContent: 'center' },
  input: { borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 15 },
  camera: { flex: 1, backgroundColor: '#000' },
  cameraBar: { position: 'absolute', left: space, right: space, bottom: space },
});
