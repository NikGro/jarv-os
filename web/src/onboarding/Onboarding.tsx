import type { MessageKey } from '@jarvos/i18n';
import { displayName, type Person } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import {
  ArrowLeft,
  ArrowRight,
  BookHeart,
  CircleCheck,
  House,
  ListChecks,
  MessagesSquare,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ConnectForm, needsConnection, useAccount } from '@/account';
import { ErrorNote } from '@/components/error-note';
import { Section } from '@/components/section';
import { Button } from '@/components/ui/button';
import { CreatureLookEditor, CreatureNameRow } from '@/creature/CreatureBuilder';
import type { Mood } from '@/creature/mood';
import { useI18n } from '@/i18n';
import { useClient, useJarvState } from '@/jarv';
import { cn } from '@/lib/utils';
import { aboutNotes, plainName, type About } from '@/onboarding/about';
import { AboutChat } from '@/onboarding/AboutChat';
import { FollowingCreature } from '@/onboarding/FollowingCreature';
import { PersonalityChat } from '@/onboarding/PersonalityChat';
import { stepsFor, type OnboardingStep } from '@/onboarding/steps';
import { navigate } from '@/router';
import { TimeSettings } from '@/time';
import { AppearanceSettings } from '@/views/Settings';

/** Wo das Onboarding steht, damit ein Neuladen nicht von vorn beginnt. */
const STEP_KEY = 'jarvos.onboarding.step';

const texts: Record<Exclude<OnboardingStep, 'welcome' | 'done'>, [MessageKey, MessageKey]> = {
  appearance: ['onboarding.appearance.title', 'onboarding.appearance.text'],
  about: ['onboarding.about.title', 'onboarding.about.text'],
  claude: ['onboarding.claude.title', 'onboarding.claude.text'],
  creature: ['onboarding.creature.title', 'onboarding.creature.text'],
  character: ['onboarding.character.title', 'onboarding.character.text'],
  time: ['onboarding.time.title', 'onboarding.time.text'],
};

const explanations: [LucideIcon, MessageKey][] = [
  [House, 'onboarding.done.main'],
  [MessagesSquare, 'onboarding.done.sub'],
  [ListChecks, 'onboarding.done.plan'],
  [BookHeart, 'onboarding.done.memory'],
];

/** Punkte oben: erledigte Schritte gefüllt, der aktuelle als Pille. */
function Progress({ steps, index }: { steps: OnboardingStep[]; index: number }) {
  const { t } = useI18n();
  return (
    <div
      className="flex items-center gap-1.5"
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={steps.length}
      aria-valuenow={index + 1}
      aria-valuetext={t('onboarding.progress', { step: index + 1, total: steps.length })}
    >
      {steps.map((step, i) => (
        <span
          key={step}
          className={cn(
            'h-2 rounded-full transition-all duration-300',
            i === index ? 'w-6 bg-primary' : 'w-2',
            i < index && 'bg-primary/60',
            i > index && 'bg-muted-foreground/25',
          )}
        />
      ))}
    </div>
  );
}

function Heading({ title, text }: { title: string; text: string }) {
  return (
    <div className="grid gap-2 text-center">
      <h1 className="text-3xl font-semibold tracking-tight text-balance">{title}</h1>
      <p className="mx-auto max-w-lg text-pretty text-muted-foreground">{text}</p>
    </div>
  );
}

/**
 * Das Onboarding in einem eigenen Fenster vor der eigentlichen Oberfläche. Die erste
 * Person richtet alles ein, wer später dazukommt, nur das Eigene. Am Ende erklärt das
 * Wesen, wie Hauptchat, Unterchats und der Plan zusammenspielen.
 */
export function Onboarding({ person, people }: { person: Person; people: Person[] }) {
  const account = useAccount();
  if (!account) return null;
  return <Flow person={person} people={people} initiallyConnected={!needsConnection(account)} />;
}

function Flow({
  person,
  people,
  initiallyConnected,
}: {
  person: Person;
  people: Person[];
  initiallyConnected: boolean;
}) {
  const { t } = useI18n();
  const jarv = useClient();
  const { objects } = useJarvState();
  const account = useAccount();
  const creature = objectsOfKind(objects, 'creature')[0];
  const name = creature?.data.name ?? t('app.name');
  const others = people.filter((p) => p.id !== person.id && p.onboarded);

  // Die Schritte stehen fest, damit sie sich nicht verschieben, sobald Claude verbunden ist.
  const [steps] = useState(() =>
    stepsFor({ first: others.length === 0, connected: initiallyConnected }),
  );
  const [step, setStep] = useState<OnboardingStep>(
    () => (localStorage.getItem(STEP_KEY) as OnboardingStep | null) ?? 'welcome',
  );
  const [about, setAbout] = useState<About>({ name: '', text: '' });
  /** Was schon im Nutzerwissen steht, damit Zurück und Weiter es nicht doppelt anhängen. */
  const told = useRef('');
  const [character, setCharacter] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onCharacter = useCallback((text: string | null) => {
    setCharacter(text);
  }, []);

  /** Übernimmt einen bloßen Namen ins Profil und hängt alles andere an das Nutzerwissen an. */
  const saveAbout = async () => {
    const firstName = plainName(about.name);
    if (firstName && firstName !== person.profile.firstName) {
      await jarv.request('profile.write', { ...person.profile, firstName });
    }
    const notes = aboutNotes(about, (answer) => t('onboarding.about.address', { answer }));
    if (!notes || notes === told.current) return;
    const { content } = await jarv.request('memory.read', { pillar: 'user' });
    const known = content.trim();
    await jarv.request('memory.write', {
      pillar: 'user',
      content: known ? `${known}\n\n${notes}` : notes,
    });
    told.current = notes;
  };

  const index = Math.max(0, steps.indexOf(step));
  const current = steps[index] ?? 'welcome';
  const go = (offset: number) => {
    const next = steps[index + offset];
    if (!next) return;
    localStorage.setItem(STEP_KEY, next);
    setStep(next);
    setError(null);
    window.scrollTo({ top: 0 });
  };

  /** Speichert, was der Schritt gesammelt hat, und geht weiter. */
  const advance = async (save?: () => Promise<unknown>) => {
    setPending(true);
    setError(null);
    try {
      await save?.();
      go(1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
    }
  };

  const finish = () => {
    setPending(true);
    jarv
      .request('onboarding.finish', {})
      .then(() => {
        localStorage.removeItem(STEP_KEY);
        navigate('chat');
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
        setPending(false);
      });
  };

  const connected = !needsConnection(account);
  const saveStep: Partial<Record<OnboardingStep, () => Promise<unknown>>> = {
    about: saveAbout,
    character: () =>
      character
        ? jarv.request('memory.write', { pillar: 'character', content: character })
        : Promise.resolve(),
  };
  const blocked = (current === 'claude' && !connected) || (current === 'character' && !character);
  const mood: Mood = pending
    ? 'thinking'
    : current === 'done' || (current === 'claude' && connected)
      ? 'happy'
      : 'awake';

  let body: ReactNode;
  switch (current) {
    case 'welcome':
      body = (
        <>
          <Heading
            title={t('onboarding.welcome.title', { name })}
            text={
              others.length > 0
                ? t('onboarding.welcome.again', { people: others.map(displayName).join(', ') })
                : t('onboarding.welcome.text')
            }
          />
          <Button
            size="lg"
            className="justify-self-center rounded-full px-8"
            onClick={() => {
              go(1);
            }}
          >
            {t('onboarding.welcome.start')}
            <ArrowRight />
          </Button>
        </>
      );
      break;
    case 'appearance':
      body = <AppearanceSettings />;
      break;
    case 'about':
      body = (
        <AboutChat
          name={name}
          initialName={person.profile.firstName || person.username}
          onChange={setAbout}
        />
      );
      break;
    case 'claude':
      body = connected ? (
        <p className="flex items-center justify-center gap-2 text-lg font-medium text-success">
          <CircleCheck className="size-5" />
          {t('onboarding.claude.done')}
        </p>
      ) : (
        <Section>
          <ConnectForm />
        </Section>
      );
      break;
    case 'creature':
      body = creature && (
        <>
          <div className="flex justify-center">
            <CreatureNameRow creature={creature} />
          </div>
          <CreatureLookEditor creature={creature} />
        </>
      );
      break;
    case 'character':
      body = <PersonalityChat name={name} onChange={onCharacter} />;
      break;
    case 'time':
      body = <TimeSettings />;
      break;
    case 'done':
      body = (
        <>
          <Heading title={t('onboarding.done.title')} text={t('onboarding.done.text')} />
          <ul className="grid gap-3 sm:grid-cols-2">
            {explanations.map(([Icon, key]) => (
              <li key={key} className="flex gap-3 rounded-3xl border bg-card p-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary">
                  <Icon className="size-4.5" />
                </span>
                <p className="text-sm">{t(key, { name })}</p>
              </li>
            ))}
          </ul>
          <Button
            size="lg"
            className="justify-self-center rounded-full px-8"
            disabled={pending}
            onClick={finish}
          >
            {t('onboarding.done.start')}
            <ArrowRight />
          </Button>
        </>
      );
      break;
  }

  const framed = current !== 'welcome' && current !== 'done';
  return (
    <main className="flex min-h-dvh flex-col bg-[radial-gradient(ellipse_at_top,var(--glow),transparent_55%)]">
      <header className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-4 pt-5">
        <Progress steps={steps} index={index} />
        <span className="text-xs text-muted-foreground">
          {t('onboarding.progress', { step: index + 1, total: steps.length })}
        </span>
      </header>
      <div className="mx-auto grid w-full max-w-2xl flex-1 content-start gap-6 px-4 pt-6 pb-10">
        <FollowingCreature size={framed ? 112 : 180} mood={mood} label={name} />
        {framed && <Heading title={t(texts[current][0])} text={t(texts[current][1], { name })} />}
        {body}
        <ErrorNote error={error} className="text-center" />
      </div>
      {framed && (
        <footer className="sticky bottom-0 border-t bg-background/85 backdrop-blur">
          <div className="mx-auto flex w-full max-w-2xl items-center gap-2 px-4 py-3">
            <Button
              variant="ghost"
              onClick={() => {
                go(-1);
              }}
            >
              <ArrowLeft />
              {t('onboarding.back')}
            </Button>
            <span className="flex-1" />
            {current === 'claude' && !connected && (
              <Button
                variant="ghost"
                onClick={() => {
                  go(1);
                }}
              >
                {t('onboarding.skip')}
              </Button>
            )}
            <Button
              className="rounded-full px-6"
              disabled={pending || blocked}
              onClick={() => void advance(saveStep[current])}
            >
              {t('onboarding.next')}
              <ArrowRight />
            </Button>
          </div>
        </footer>
      )}
    </main>
  );
}
