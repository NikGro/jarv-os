import { isUnread, notificationsOf, type JarvNotification } from '@jarvos/sdk';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { locale, t } from '../i18n';
import { useJarv, useJarvState } from '../jarv';
import { useTheme } from '../theme';
import { Body, Button, space } from '../ui';

function when(iso: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(iso),
  );
}

/** Alles, was Jarv-OS von selbst gemeldet hat; ein Tipp öffnet das Gespräch. */
export function NotificationsScreen({ onOpen }: { onOpen: (conversationId: string) => void }) {
  const theme = useTheme();
  const { client } = useJarv();
  const { objects } = useJarvState();
  const notifications = notificationsOf(objects).slice(0, 100);
  const unread = notifications.some(isUnread);

  const open = (n: JarvNotification) => {
    if (isUnread(n)) void client.request('notifications.markRead', { ids: [n.id] });
    if (n.data.conversationId) onOpen(n.data.conversationId);
  };

  return (
    <FlatList
      data={notifications}
      keyExtractor={(n) => n.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        unread ? (
          <Button
            label={t('notifications.read_all')}
            kind="secondary"
            onPress={() => void client.request('notifications.markRead', {})}
          />
        ) : undefined
      }
      ListEmptyComponent={<Body muted>{t('notifications.empty')}</Body>}
      renderItem={({ item }) => (
        <Pressable
          onPress={() => {
            open(item);
          }}
          style={[styles.row, { borderColor: theme.surfaceBorder }]}
        >
          <View
            style={[styles.dot, { backgroundColor: isUnread(item) ? theme.accent : 'transparent' }]}
          />
          <View style={styles.rowText}>
            <View style={styles.head}>
              <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
                {item.data.title || t(`notifications.source.${item.data.source}`)}
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>{when(item.createdAt)}</Text>
            </View>
            {item.data.body !== '' && (
              <Text style={{ color: theme.textMuted }} numberOfLines={3}>
                {item.data.body}
              </Text>
            )}
          </View>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: space, gap: 4 },
  row: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 7 },
  rowText: { flex: 1, gap: 4 },
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 16, fontWeight: '600', flexShrink: 1 },
});
