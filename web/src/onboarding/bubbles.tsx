import type { ReactNode } from 'react';
import { Creature } from '@/creature/Creature';
import { useI18n } from '@/i18n';

/** So lange „schreibt“ das Wesen, bevor die nächste Frage erscheint. */
export const TYPING_MS = 650;

export function AgentBubble({ children }: { children: ReactNode }) {
  return (
    <li className="flex items-end gap-2">
      <Creature size={30} still />
      <div className="max-w-[85%] rounded-[20px_20px_20px_6px] border bg-card px-4 py-2.5">
        {children}
      </div>
    </li>
  );
}

export function UserBubble({ children }: { children: ReactNode }) {
  return (
    <li className="flex justify-end">
      <div className="max-w-[85%] rounded-[20px_20px_6px_20px] bg-primary px-4 py-2.5 text-primary-foreground">
        {children}
      </div>
    </li>
  );
}

export function Typing({ name }: { name: string }) {
  const { t } = useI18n();
  return (
    <AgentBubble>
      <span
        className="flex h-5 items-center gap-1"
        role="status"
        aria-label={t('onboarding.typing', { name })}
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
