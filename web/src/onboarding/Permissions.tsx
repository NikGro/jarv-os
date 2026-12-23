import { Bell, Check, Mic, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Section } from '@/components/section';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { useNotifications } from '@/notifications/useNotifications';

type State = 'ask' | 'granted' | 'blocked';

/** Ob dieses Gerät das Mikrofon schon freigegeben hat; ohne Auskunft des Browsers „fragen“. */
async function microphoneState(): Promise<State> {
  if (!window.isSecureContext || !('mediaDevices' in navigator)) return 'blocked';
  try {
    const { state } = await navigator.permissions.query({ name: 'microphone' });
    return state === 'granted' ? 'granted' : state === 'denied' ? 'blocked' : 'ask';
  } catch {
    return 'ask';
  }
}

/** Fragt nach dem Mikrofon und gibt es gleich wieder frei; das Diktat holt es sich später. */
async function requestMicrophone(): Promise<State> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    for (const track of stream.getTracks()) track.stop();
    return 'granted';
  } catch {
    return 'blocked';
  }
}

function Permission({
  icon: Icon,
  title,
  text,
  state,
  blockedText,
  onAllow,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  state: State;
  blockedText: string;
  onAllow: () => void;
}) {
  const { t } = useI18n();
  return (
    <li className="flex flex-wrap items-center gap-3 border-t pt-4 first:border-t-0 first:pt-0">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary">
        <Icon className="size-5" />
      </span>
      <div className="grid min-w-0 flex-1 gap-0.5">
        <strong className="font-medium">{title}</strong>
        <span className="text-sm text-muted-foreground">
          {state === 'blocked' ? blockedText : text}
        </span>
      </div>
      {state === 'granted' ? (
        <span className="flex items-center gap-1.5 text-sm font-medium text-success">
          <Check className="size-4" />
          {t('onboarding.permissions.granted')}
        </span>
      ) : (
        state === 'ask' && (
          <Button variant="secondary" className="rounded-full" onClick={onAllow}>
            {t('onboarding.permissions.allow')}
          </Button>
        )
      )}
    </li>
  );
}

/**
 * Erlaubnisse dieses Geräts gleich im Onboarding: Mitteilungen, damit sich Jarv von selbst
 * melden kann, und das Mikrofon fürs Diktat. Beides fragt der Browser oder iOS selbst ab.
 */
export function Permissions({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const { state: notifications, change } = useNotifications();
  const [microphone, setMicrophone] = useState<State>('ask');

  useEffect(() => {
    let current = true;
    void microphoneState().then((state) => {
      if (current) setMicrophone(state);
    });
    return () => {
      current = false;
    };
  }, []);

  const insecure = !window.isSecureContext;
  return (
    <Section>
      <ul className="grid gap-4">
        <Permission
          icon={Bell}
          title={t('onboarding.permissions.notifications')}
          text={t('onboarding.permissions.notifications.text', { name: creatureName })}
          state={
            notifications === 'on'
              ? 'granted'
              : notifications === 'off' || !notifications
                ? 'ask'
                : 'blocked'
          }
          blockedText={
            notifications && notifications !== 'on' && notifications !== 'off'
              ? t(`settings.notifications.blocked.${notifications}`)
              : ''
          }
          onAllow={() => {
            change(true);
          }}
        />
        <Permission
          icon={Mic}
          title={t('onboarding.permissions.microphone')}
          text={t('onboarding.permissions.microphone.text')}
          state={microphone}
          blockedText={t(insecure ? 'speech.blocked.insecure' : 'onboarding.permissions.denied')}
          onAllow={() => {
            void requestMicrophone().then(setMicrophone);
          }}
        />
      </ul>
    </Section>
  );
}
