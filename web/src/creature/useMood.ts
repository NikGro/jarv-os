import type { ClientState } from '@jarvos/sdk';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useAccount } from '@/account/useAccount';
import { useClient, useJarvSelect } from '@/jarv';
import { GestureQueue } from '@/creature/gesture';
import type { GestureCue } from '@/creature/gesture-cue';
import { deriveMood, nextMoodChange, type Mood } from '@/creature/mood';
import { isTyping, subscribeTyping } from '@/creature/typing';

const activityEvents = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;

/** Zeitpunkt der letzten Bedienung, gedrosselt auf eine Aktualisierung pro Sekunde. */
function useLastActivity(): number {
  const [last, setLast] = useState(() => Date.now());
  useEffect(() => {
    const mark = () => {
      const now = Date.now();
      setLast((previous) => (now - previous > 1000 ? now : previous));
    };
    for (const name of activityEvents) window.addEventListener(name, mark, { passive: true });
    document.addEventListener('visibilitychange', mark);
    return () => {
      for (const name of activityEvents) window.removeEventListener(name, mark);
      document.removeEventListener('visibilitychange', mark);
    };
  }, []);
  return last;
}

/** Die aktuelle Stimmung des Wesens, aus Sync-Zustand, Konto und Bedienung. */
export function useMood(): Mood {
  const account = useAccount();
  const typing = useSyncExternalStore(subscribeTyping, isTyping);
  const lastActivity = useLastActivity();
  const [now, setNow] = useState(() => Date.now());

  const input = ({ objects, status }: ClientState) => ({
    objects,
    online: status === 'online',
    connecting: status === 'connecting',
    account: account?.state,
    typing,
    lastActivity,
    now,
  });
  const mood = useJarvSelect((state) => deriveMood(input(state)));
  const next = useJarvSelect((state) => nextMoodChange(input(state)));

  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(
      () => {
        setNow(Date.now());
      },
      Math.max(next - Date.now(), 0) + 50,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [next]);

  return mood;
}

/** Die Geste, die das Wesen gerade zeigt (Idee, Nicken, Kopfschütteln, Stirnrunzeln). */
export function useGesture(): GestureCue | null {
  const jarv = useClient();
  const [queue] = useState(() => new GestureQueue());
  useEffect(() => {
    const observe = () => {
      queue.observe(jarv.state.objects);
    };
    observe();
    return jarv.subscribe(observe);
  }, [queue, jarv]);
  useEffect(
    () => () => {
      queue.dispose();
    },
    [queue],
  );
  return useSyncExternalStore(queue.subscribe, queue.current);
}
