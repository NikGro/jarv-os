import type { ObjectData, ReplyPhase } from '@jarvos/schema';
import type { Store } from '../store.js';
type ReplyChanges = Partial<Pick<ObjectData<'message'>, 'status' | 'error'>>;
export function bufferedReply(
  store: Store,
  replyId: string,
  signal: AbortSignal,
  flushIntervalMs: number,
) {
  let finished = false;
  const reply = {
    text: '',
    tools: [] as string[],
    attachments: [] as ObjectData<'message'>['attachments'],
    choices: [] as string[],
    gestures: [] as ObjectData<'message'>['gestures'],
    phase: 'thinking' as ReplyPhase | null,
  };
  let lastFlush = 0;
  let pending: ReturnType<typeof setTimeout> | undefined;
  const flush = (changes: ReplyChanges = {}) => {
    clearTimeout(pending);
    pending = undefined;
    if (finished || !store.get(replyId)) return;
    store.dispatch(
      { type: 'object.update', id: replyId, changes: { ...reply, ...changes } },
      'agent',
    );
    lastFlush = Date.now();
  };
  const setPhase = (phase: ReplyPhase) => {
    if (reply.phase === phase) return;
    reply.phase = phase;
    flush();
  };

  const finish = (changes: ReplyChanges) => {
    if (finished) return;
    reply.phase = null;
    flush(signal.aborted ? { status: 'stopped' } : changes);
    finished = true;
  };

  function schedule() {
    const delay = flushIntervalMs - (Date.now() - lastFlush);
    if (delay <= 0) flush();
    else pending ??= setTimeout(flush, delay);
  }
  return {
    reply,
    flush,
    setPhase,
    finish,
    schedule,
    cancel: () => {
      finished = true;
      clearTimeout(pending);
    },
  };
}
