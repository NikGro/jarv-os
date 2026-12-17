import { ArrowUp, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type SubmitEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useI18n } from '@/i18n';
import { AgentBubble, TYPING_MS, Typing, UserBubble } from '@/onboarding/bubbles';

/** Längste Erzählung über sich; der Rest des Nutzerwissens bleibt dem Agenten. */
export const ABOUT_LIMIT = 1500;

/** Was die Person im Kennenlernen erzählt hat. */
export interface About {
  firstName: string;
  /** Freier Text über sich, leer, wenn die Person nichts erzählen wollte. */
  text: string;
}

/**
 * Das Kennenlernen im Chat-Look: Das Wesen fragt nach dem Namen und lädt dann ein,
 * frei von sich zu erzählen, statt Felder abzufragen. Alles ist freiwillig.
 * `onChange` bekommt den aktuellen Stand nach jeder Antwort.
 */
export function AboutChat({
  name,
  initialName,
  onChange,
}: {
  /** Name des Wesens. */
  name: string;
  /** Vorschlag für den eigenen Namen, etwa der Benutzername. */
  initialName: string;
  onChange: (about: About) => void;
}) {
  const { t } = useI18n();
  const [firstName, setFirstName] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState(initialName);
  const [draft, setDraft] = useState('');
  const [typing, setTyping] = useState(true);
  const log = useRef<HTMLOListElement>(null);

  useEffect(() => {
    onChange({ firstName: firstName ?? '', text: text ?? '' });
  }, [firstName, text, onChange]);

  useEffect(() => {
    if (!typing) return;
    const timer = setTimeout(() => {
      setTyping(false);
    }, TYPING_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [typing]);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: 'smooth' });
  }, [firstName, text, typing]);

  const answerName = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFirstName(nameDraft.trim());
    setTyping(true);
  };
  const tell = (value: string) => {
    setText(value);
    setTyping(true);
  };
  const submitText = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (draft.trim()) tell(draft.trim());
  };
  const sendOnEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && draft.trim()) {
      event.preventDefault();
      tell(draft.trim());
    }
  };
  const restart = () => {
    setFirstName(null);
    setText(null);
    setTyping(true);
  };

  const askingName = firstName === null;
  const askingText = !askingName && text === null;
  const greeting = firstName
    ? t('onboarding.about.tell_named', { name: firstName })
    : t('onboarding.about.tell');

  return (
    <div className="grid gap-4">
      <ol
        ref={log}
        aria-live="polite"
        className="grid max-h-[50dvh] min-h-64 content-start gap-3 overflow-y-auto rounded-3xl border bg-background/60 p-4"
      >
        {(!askingName || !typing) && <AgentBubble>{t('onboarding.about.name')}</AgentBubble>}
        {firstName !== null && (
          <UserBubble>{firstName || t('onboarding.about.name_skip')}</UserBubble>
        )}
        {firstName !== null && (text !== null || !typing) && <AgentBubble>{greeting}</AgentBubble>}
        {text !== null && (
          <UserBubble>
            <p className="whitespace-pre-wrap">{text || t('onboarding.about.later')}</p>
          </UserBubble>
        )}
        {typing && <Typing name={name} />}
        {text !== null && !typing && (
          <AgentBubble>
            {t(text ? 'onboarding.about.thanks' : 'onboarding.about.thanks_later')}
          </AgentBubble>
        )}
      </ol>

      {askingName && !typing && (
        <form className="flex items-center gap-2" onSubmit={answerName}>
          <Input
            value={nameDraft}
            maxLength={80}
            autoComplete="given-name"
            className="rounded-full px-4"
            placeholder={t('onboarding.about.name_placeholder')}
            aria-label={t('onboarding.about.name')}
            onChange={(e) => {
              setNameDraft(e.target.value);
            }}
          />
          <Button
            type="submit"
            size="icon"
            className="shrink-0 rounded-full"
            aria-label={t('chat.send')}
          >
            <ArrowUp />
          </Button>
        </form>
      )}
      {askingText && !typing && (
        <form className="grid gap-2" onSubmit={submitText}>
          <div className="flex items-end gap-2">
            <Textarea
              value={draft}
              maxLength={ABOUT_LIMIT}
              rows={4}
              className="min-h-24 rounded-3xl px-4 py-3"
              placeholder={t('onboarding.about.placeholder')}
              aria-label={greeting}
              onKeyDown={sendOnEnter}
              onChange={(e) => {
                setDraft(e.target.value);
              }}
            />
            <Button
              type="submit"
              size="icon"
              className="shrink-0 rounded-full"
              aria-label={t('chat.send')}
              disabled={!draft.trim()}
            >
              <ArrowUp />
            </Button>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="justify-self-end"
            onClick={() => {
              tell('');
            }}
          >
            {t('onboarding.about.later')}
          </Button>
        </form>
      )}
      {text !== null && !typing && (
        <Button variant="ghost" size="sm" className="justify-self-end" onClick={restart}>
          <RotateCcw />
          {t('onboarding.restart')}
        </Button>
      )}
    </div>
  );
}
