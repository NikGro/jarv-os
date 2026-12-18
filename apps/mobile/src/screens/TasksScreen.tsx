import { objectsOfKind } from '@jarvos/sdk';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { t } from '../i18n';
import { useJarv, useJarvState } from '../jarv';
import { useTheme } from '../theme';
import { Body, space } from '../ui';

/** Offene Aufgaben in der Reihenfolge, in der sie dazukamen; abhaken und neue anlegen. */
export function TasksScreen() {
  const theme = useTheme();
  const { client } = useJarv();
  const { objects } = useJarvState();
  const [title, setTitle] = useState('');
  const tasks = objectsOfKind(objects, 'task')
    .filter((task) => !task.data.done)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const add = () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    setTitle('');
    void client.dispatch({ type: 'object.create', kind: 'task', data: { title: trimmed } });
  };

  return (
    <FlatList
      data={tasks}
      keyExtractor={(task) => task.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        <TextInput
          value={title}
          onChangeText={setTitle}
          onSubmitEditing={add}
          returnKeyType="done"
          placeholder={t('mobile.tasks.add')}
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { color: theme.text, backgroundColor: theme.surfaceRaised }]}
        />
      }
      ListEmptyComponent={<Body muted>{t('mobile.tasks.empty')}</Body>}
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: false }}
          accessibilityLabel={item.data.title}
          onPress={() =>
            void client.dispatch({ type: 'object.update', id: item.id, changes: { done: true } })
          }
          style={[styles.row, { borderColor: theme.surfaceBorder }]}
        >
          <View style={[styles.check, { borderColor: theme.accent }]} />
          <View style={styles.rowText}>
            <Text style={[styles.title, { color: theme.text }]}>{item.data.title}</Text>
            {item.data.notes !== '' && (
              <Text numberOfLines={2} style={{ color: theme.textMuted, fontSize: 13 }}>
                {item.data.notes}
              </Text>
            )}
          </View>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: space, gap: 8 },
  input: { borderRadius: 14, padding: 14, fontSize: 16, marginBottom: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  check: { width: 22, height: 22, borderRadius: 11, borderWidth: 2 },
  rowText: { flex: 1, gap: 2 },
  title: { fontSize: 16 },
});
