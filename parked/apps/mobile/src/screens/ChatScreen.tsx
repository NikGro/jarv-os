import { BACKGROUND_EVENT_SOURCES } from '@jarvos/schema';
import {
  messagesOf,
  newConversationAction,
  objectsOfKind,
  sendAction,
  summarizeConversations,
  type Message,
} from '@jarvos/sdk';
import { useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { t } from '../i18n';
import { useJarv, useJarvState } from '../jarv';
import { RichText } from '../text';
import { useTheme } from '../theme';
import { Body, space } from '../ui';

function Bubble({ message }: { message: Message }) {
  const theme = useTheme();
  const { role, text, status, event } = message.data;
  if (role === 'event') {
    if (event && BACKGROUND_EVENT_SOURCES.has(event.source)) return null;
    return (
      <Text style={[styles.event, { color: theme.textMuted }]}>
        {event?.title || (event ? t(`chat.event.${event.source}`) : '')}
      </Text>
    );
  }
  const mine = role === 'user';
  return (
    <View
      style={[
        styles.bubble,
        mine
          ? { alignSelf: 'flex-end', backgroundColor: theme.accent }
          : { alignSelf: 'flex-start', backgroundColor: theme.surfaceRaised },
      ]}
    >
      <Text style={[styles.text, { color: mine ? theme.onAccent : theme.text }]}>
        {text ? <RichText text={text} /> : status === 'streaming' ? t('mobile.chat.thinking') : ''}
      </Text>
    </View>
  );
}

/** Das zuletzt aktive Gespräch, wie das Hauptgespräch in der Web-GUI. */
export function ChatScreen({ conversationId }: { conversationId: string | null }) {
  const theme = useTheme();
  const { client } = useJarv();
  const { objects } = useJarvState();
  const [draft, setDraft] = useState('');
  const name = objectsOfKind(objects, 'creature')[0]?.data.name ?? t('app.name');
  const summary = summarizeConversations(objects);
  const id = conversationId ?? summary[0]?.conversation.id ?? null;
  const messages = id ? messagesOf(objects, id) : [];
  const busy = summary.find((s) => s.conversation.id === id)?.busy ?? false;
  const last = messages.at(-1);
  const choices = last?.data.role === 'agent' && !busy ? last.data.choices : [];

  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setDraft('');
    const target = id ?? (await client.dispatch(newConversationAction));
    await client.dispatch(sendAction(target, trimmed));
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <FlatList
        inverted
        data={[...messages].reverse()}
        keyExtractor={(m) => m.id}
        renderItem={({ item }) => <Bubble message={item} />}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Body muted style={styles.empty}>
            {t('mobile.chat.empty', { name })}
          </Body>
        }
      />
      {choices.length > 0 && (
        <View style={styles.choices}>
          {choices.map((choice) => (
            <Pressable
              key={choice}
              onPress={() => void send(choice)}
              style={[styles.choice, { borderColor: theme.accent }]}
            >
              <Text style={{ color: theme.accent }}>{choice}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={[styles.composer, { borderColor: theme.surfaceBorder }]}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={t('mobile.chat.placeholder', { name })}
          placeholderTextColor={theme.textMuted}
          multiline
          style={[styles.input, { color: theme.text, backgroundColor: theme.surfaceRaised }]}
        />
        {busy && id ? (
          <Pressable
            accessibilityLabel={t('chat.stop')}
            onPress={() => void client.request('chat.stop', { conversationId: id })}
            style={[styles.send, { backgroundColor: theme.surfaceRaised }]}
          >
            <Text style={{ color: theme.text }}>■</Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityLabel={t('chat.send')}
            disabled={draft.trim() === ''}
            onPress={() => void send(draft)}
            style={[
              styles.send,
              { backgroundColor: theme.accent, opacity: draft.trim() ? 1 : 0.4 },
            ]}
          >
            <Text style={{ color: theme.onAccent, fontWeight: '700' }}>↑</Text>
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { padding: space, gap: 8, flexGrow: 1 },
  empty: { textAlign: 'center', marginTop: space * 4, transform: [{ scaleY: -1 }] },
  bubble: { maxWidth: '85%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  text: { fontSize: 16, lineHeight: 22 },
  event: { alignSelf: 'center', fontSize: 13, marginVertical: 4 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: space },
  choice: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    padding: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    maxHeight: 140,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
  },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
