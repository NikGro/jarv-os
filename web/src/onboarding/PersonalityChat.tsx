import { ArrowUp, RotateCcw } from 'lucide-react';
import { Fragment, useEffect, useRef, useState, type ReactNode, type SubmitEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Creature } from '@/creature/Creature';
import { useI18n } from '@/i18n';
import { Markdown } from '@/markdown';
import {
  characterText,
  PERSONALITY_QUESTIONS,
  type PersonalityAnswer,
} from '@/onboarding/personality';

/** So lange „schreibt“ das Wesen, bevor die nächste Frage erscheint. */
const TYPING_MS = 650;

function AgentBubble({ children }: { children: ReactNode }) {
  return (
    <li className="flex items-end gap-2">
      <Creature size={30} still />
      <div className="max-w-[85%] rounded-[20px_20px_20px_6px] border bg-card px-4 py-2.5">
        {children}
      </div>
    </li>
  );
}

function UserBubble({ children }: { children: ReactNode }) {
  return (
    <li className="flex justify-end">
      <div className="max-w-[85%] rounded-[20px_20px_6px_20px] bg-primary px-4 py-2.5 text-primary-foreground">
        {children}
      </div>
    </li>
  );
}

function Typing({ name }: { name: string }) {
  const { t } = useI18n();
  return (
    <AgentBubble>
      <span
        className="flex h-5 items-center gap-1"
        role="status"
        aria-label={t('onboarding.character.typing', { name })}
      >
        {[0, 1, 2].map((dot) => (
          <span
            key={dot}
            className="size-1.5 animate-bounce rounded-full bg-muted-foreground"
            style={{ animationDelay: `${String(dot * 120)}ms` }}
          />
        ))}
      </span>
    </AgentBubble>
  );
}

/**
 * Die Persönlichkeit im Chat-Look: Das Wesen fragt, die Person tippt Antworten an oder
 * schreibt einen eigenen Wunsch. Am Ende steht der Charakter da, wie er gespeichert wird.
 * `onChange` bekommt ihn, sobald alles beantwortet ist, sonst `null`.
 */
export function PersonalityChat({
  name,
  onChange,
}: {
  name: string;
  onChange: (character: string | null) => void;
}) {
  const { t } = useI18n();
  const [answers, setAnswers] = useState<PersonalityAnswer[]>([]);
  const [extra, setExtra] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [typing, setTyping] = useState(true);
  const log = useRef<HTMLOListElement>(null);
  const asking = PERSONALITY_QUESTIONS[answers.length];
  const finished = !asking && extra !== null;
  const character = finished ? characterText(answers, extra, t) : null;

  useEffect(() => {
    onChange(character);
  }, [character, onChange]);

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
  }, [answers, extra, typing]);

  const answer = (id: PersonalityAnswer) => {
    setAnswers([...answers, id]);
    setTyping(true);
  };
  const finish = (text: string) => {
    setExtra(text);
    setTyping(true);
  };
  const submitExtra = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (draft.trim()) finish(draft.trim());
  };
  const restart = () => {
    setAnswers([]);
    setExtra(null);
    setDraft('');
    setTyping(true);
  };

  return (
    <div className="grid gap-4">
      <ol
        ref={log}
        aria-live="polite"
        className="grid max-h-[50dvh] min-h-64 content-start gap-3 overflow-y-auto rounded-3xl border bg-background/60 p-4"
      >
        {answers.map((id, index) => {
          const question = PERSONALITY_QUESTIONS[index];
          const label = question?.answers.find((a) => a.id === id)?.label;
          return (
            <Fragment key={question?.question ?? index}>
              {question && <AgentBubble>{t(question.question)}</AgentBubble>}
              {label && <UserBubble>{t(label)}</UserBubble>}
            </Fragment>
          );
        })}
        {!asking && (extra !== null || !typing) && (
          <AgentBubble>{t('onboarding.character.q_extra')}</AgentBubble>
        )}
        {extra !== null && <UserBubble>{extra || t('onboarding.character.extra_none')}</UserBubble>}
        {typing && <Typing name={name} />}
        {!typing && asking && <AgentBubble>{t(asking.question)}</AgentBubble>}
        {!typing && character && (
          <AgentBubble>
            <p className="mb-1">{t('onboarding.character.summary')}</p>
            <Markdown text={character} />
          </AgentBubble>
        )}
      </ol>

      {!typing && asking && (
        <div
          className="flex flex-wrap justify-end gap-2"
          role="group"
          aria-label={t('onboarding.character.answers')}
        >
          {asking.answers.map(({ id, label }) => (
            <Button
              key={id}
              variant="outline"
              className="rounded-full bg-card hover:border-primary hover:text-primary"
              onClick={() => {
                answer(id);
              }}
            >
              {t(label)}
            </Button>
          ))}
        </div>
      )}
      {!typing && !asking && extra === null && (
        <form className="flex items-center gap-2" onSubmit={submitExtra}>
          <Input
            value={draft}
            maxLength={500}
            className="rounded-full px-4"
            placeholder={t('onboarding.character.extra_placeholder')}
            aria-label={t('onboarding.character.q_extra')}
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
          <Button
            type="button"
            variant="outline"
            className="shrink-0 rounded-full"
            onClick={() => {
              finish('');
            }}
          >
            {t('onboarding.character.extra_none')}
          </Button>
        </form>
      )}
      {finished && !typing && (
        <Button variant="ghost" size="sm" className="justify-self-end" onClick={restart}>
          <RotateCcw />
          {t('onboarding.character.restart')}
        </Button>
      )}
    </div>
  );
}
