import { isUnread, notificationsOf, objectsOfKind, type JarvClient } from '@jarvos/sdk';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { registerBackgroundCheck } from './background';
import { chooseRoute, createClient, type Route } from './connection';
import { t } from './i18n';
import { JarvProvider, useJarvState } from './jarv';
import { ChatScreen } from './screens/ChatScreen';
import { NotificationsScreen } from './screens/NotificationsScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { SetupScreen } from './screens/SetupScreen';
import { TasksScreen } from './screens/TasksScreen';
import { clearPairing, loadPairing, markAnnounced, type Pairing } from './storage';
import { StandaloneTheme, ThemeProvider, useTheme } from './theme';

type Tab = 'chat' | 'tasks' | 'notifications' | 'settings';
const tabs: Tab[] = ['chat', 'tasks', 'notifications', 'settings'];
const tabLabel = (tab: Tab) =>
  tab === 'notifications' ? t('mobile.tab.notifications') : t(`nav.${tab}`);

function Main({ pairing, onUnpair }: { pairing: Pairing; onUnpair: (notice?: string) => void }) {
  const theme = useTheme();
  const { status, objects } = useJarvState();
  const [tab, setTab] = useState<Tab>('chat');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const name = objectsOfKind(objects, 'creature')[0]?.data.name ?? t('app.name');
  const notifications = notificationsOf(objects);
  const unread = notifications.filter(isUnread).length;

  // Eine abgemeldete App muss neu gekoppelt werden.
  useEffect(() => {
    if (status === 'unauthorized') {
      void clearPairing().then(() => {
        onUnpair(t('mobile.unauthorized'));
      });
    }
  }, [status, onUnpair]);

  // Was die App offen zeigt, muss die Hintergrundabfrage nicht mehr melden.
  const newest = notifications[0]?.createdAt;
  useEffect(() => {
    if (newest && status === 'online') void markAnnounced(newest);
  }, [newest, status]);

  // Ein Tipp auf eine Mitteilung öffnet ihr Gespräch.
  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as { conversationId?: unknown };
      if (typeof data.conversationId === 'string') setConversationId(data.conversationId);
      setTab('chat');
    });
    return () => {
      subscription.remove();
    };
  }, []);

  const open = (id: string) => {
    setConversationId(id);
    setTab('chat');
  };

  return (
    <SafeAreaView style={[styles.app, { backgroundColor: theme.background }]} edges={['top']}>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
      <View style={styles.header}>
        <View style={[styles.creature, { backgroundColor: theme.creature }]} />
        <Text style={[styles.name, { color: theme.text }]}>{name}</Text>
        <Text style={{ color: status === 'online' ? theme.success : theme.textMuted }}>
          {status === 'online' ? '●' : t(`mobile.status.${status}`)}
        </Text>
      </View>
      <View style={styles.body}>
        {tab === 'chat' && <ChatScreen conversationId={conversationId} />}
        {tab === 'tasks' && <TasksScreen />}
        {tab === 'notifications' && <NotificationsScreen onOpen={open} />}
        {tab === 'settings' && (
          <SettingsScreen
            pairing={pairing}
            onUnpair={() => {
              onUnpair();
            }}
          />
        )}
      </View>
      <SafeAreaView
        edges={['bottom']}
        style={[
          styles.tabs,
          { borderColor: theme.surfaceBorder, backgroundColor: theme.background },
        ]}
      >
        {tabs.map((item) => (
          <Pressable
            key={item}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === item }}
            onPress={() => {
              setTab(item);
            }}
            style={styles.tab}
          >
            <Text
              style={{
                color: tab === item ? theme.accent : theme.textMuted,
                fontWeight: tab === item ? '700' : '500',
              }}
            >
              {tabLabel(item)}
              {item === 'notifications' && unread > 0 ? ` · ${String(unread)}` : ''}
            </Text>
          </Pressable>
        ))}
      </SafeAreaView>
    </SafeAreaView>
  );
}

/** Verbindet sich zuhause direkt, unterwegs über den Projekt-Server, und prüft das bei jeder Rückkehr in die App. */
function Connected({
  pairing,
  onUnpair,
}: {
  pairing: Pairing;
  onUnpair: (notice?: string) => void;
}) {
  const [connection, setConnection] = useState<{ client: JarvClient; route: Route } | null>(null);

  useEffect(() => {
    let current: { client: JarvClient; route: Route } | null = null;
    let active = true;
    const connect = async () => {
      const route = await chooseRoute(pairing);
      if (!active || !route || route === current?.route) return;
      current?.client.close();
      current = { client: createClient(pairing, route), route };
      setConnection(current);
    };
    void connect();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void connect();
    });
    void registerBackgroundCheck();
    void Notifications.getPermissionsAsync().then((p) => {
      if (!p.granted && p.canAskAgain) void Notifications.requestPermissionsAsync();
    });
    return () => {
      active = false;
      subscription.remove();
      current?.client.close();
    };
  }, [pairing]);

  if (!connection) return <Loading />;
  return (
    <JarvProvider client={connection.client} route={connection.route}>
      <ThemeProvider>
        <Main pairing={pairing} onUnpair={onUnpair} />
      </ThemeProvider>
    </JarvProvider>
  );
}

function Loading() {
  const theme = useTheme();
  return (
    <View style={[styles.center, { backgroundColor: theme.background }]}>
      <ActivityIndicator color={theme.accent} />
    </View>
  );
}

export function App() {
  const [pairing, setPairing] = useState<Pairing | null | undefined>(undefined);
  const [notice, setNotice] = useState<string | undefined>();

  useEffect(() => {
    void loadPairing().then(setPairing);
  }, []);

  return (
    <SafeAreaProvider>
      {pairing ? (
        <Connected
          pairing={pairing}
          onUnpair={(message) => {
            setNotice(message);
            setPairing(null);
          }}
        />
      ) : (
        <StandaloneTheme>
          {pairing === null ? <SetupScreen notice={notice} onPaired={setPairing} /> : <Loading />}
        </StandaloneTheme>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  creature: { width: 28, height: 28, borderRadius: 14 },
  name: { flex: 1, fontSize: 18, fontWeight: '700' },
  body: { flex: 1 },
  tabs: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 12 },
});
