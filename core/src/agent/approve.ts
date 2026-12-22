import type { ApprovalRisk } from '@jarvos/schema';
import type { Approvals } from '../approvals.js';
import type { RunContext } from './provider.js';

/**
 * Holt die Freigabe für einen Befehl ein, bevor ein Werkzeug ihn ausführt oder ablegt.
 * Gibt `null` zurück, wenn er laufen darf, sonst die Erklärung für das Modell.
 */
export async function approve(
  approvals: Approvals,
  command: string,
  context: RunContext,
  risk?: ApprovalRisk,
): Promise<string | null> {
  context.signal.throwIfAborted();
  const verdict = await approvals.check({
    command,
    risk,
    conversationId: context.conversationId,
    attach: (id) => {
      context.attach(id);
    },
    signal: context.signal,
  });
  if (verdict.ok) return null;
  return verdict.state === 'denied'
    ? 'The user declined this, so it did not run. Do not retry it; ask how to proceed or find another way.'
    : 'Nobody approved this in time, so it did not run. Ask the user before you try it again.';
}
