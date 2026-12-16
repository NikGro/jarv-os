import type { JarvObject, MessageError } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { Card, ErrorNote } from '../components.js';
import { useI18n } from '../i18n.js';
import { useJarvState } from '../jarv.js';
import { useAction } from '../useAction.js';

const errorKeys = {
  not_connected: 'chat.error.not_connected',
  failed: 'chat.error.failed',
} as const satisfies Record<MessageError, string>;

function Message({ message, name }: { message: JarvObject<'message'>; name: string }) {
  const { t } = useI18n();
  const { role, text, status, error } = message.data;
  return (
    <li className={`message ${role} ${status}`}>
      {text && <p>{text}</p>}
      {status === 'streaming' && !text && <p className="muted">{t('chat.thinking', { name })}</p>}
      {error && <p className="error">{t(errorKeys[error])}</p>}
    </li>
  );
}

export function Chat({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const { run, error } = useAction();
  const [text, setText] = useState('');
  const endRef = useRef<HTMLLIElement>(null);
  const conversation = objectsOfKind(objects, 'conversation')[0];
  const messages = objectsOfKind(objects, 'message').filter(
    (m) => m.data.conversationId === conversation?.id,
  );
  const lastText = messages.at(-1)?.data.text;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [messages.length, lastText]);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = text.trim();
    if (!value || !conversation) return;
    setText('');
    void run({
      type: 'object.create',
      kind: 'message',
      data: { conversationId: conversation.id, role: 'user', text: value },
    });
  };

  return (
    <Card className="chat">
      {messages.length === 0 ? (
        <p className="muted empty">{t('chat.empty')}</p>
      ) : (
        <ul className="messages" aria-live="polite">
          {messages.map((message) => (
            <Message key={message.id} message={message} name={creatureName} />
          ))}
          <li ref={endRef} aria-hidden="true" />
        </ul>
      )}
      <form className="add-form" onSubmit={submit}>
        <input
          value={text}
          placeholder={t('chat.placeholder', { name: creatureName })}
          aria-label={t('chat.placeholder', { name: creatureName })}
          onChange={(e) => {
            setText(e.target.value);
          }}
        />
        <button type="submit" className="button-accent" aria-label={t('chat.send')}>
          ↑
        </button>
      </form>
      <ErrorNote error={error} />
    </Card>
  );
}
