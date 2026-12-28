import type { JarvObject, ObjectData, ReplyPhase } from '@jarvos/schema';
import type { Store } from '../store.js';

type Reply = Pick<
  ObjectData<'message'>,
  'notificationStart' | 'fileRequest' | 'text' | 'tools' | 'attachments' | 'choices' | 'gestures'
> & { phase: ReplyPhase | null };
type ReplyChanges = Partial<Pick<ObjectData<'message'>, 'status' | 'error'>>;

/**
 * Eine Antwort, die gerade entsteht oder nach einem Neustart weitergeht. Sie sammelt, was der Agent liefert, und speichert es
 * höchstens alle `flushIntervalMs`.
 */
export class LiveReply {
  readonly id: string;
  readonly reply: Reply;
  /** Wo der Text seit dem letzten Werkzeug beginnt. */
  #latest: number;
  /** Jarv-OS hat selbst etwas in die Antwort geschrieben; sie muss stehen bleiben. */
  noticed = false;
  /** Der nächste Text gehört in einen neuen Absatz. */
  #separate: boolean;
  #finished = false;
  #lastFlush = 0;
  #pending: ReturnType<typeof setTimeout> | undefined;

  constructor(
    { id, data }: JarvObject<'message'>,
    private readonly store: Store,
    private readonly signal: AbortSignal,
    private readonly flushIntervalMs: number,
  ) {
    const { fileRequest, text, tools, attachments, choices, gestures, phase } = data;
    this.id = id;
    this.reply = structuredClone({
      notificationStart: data.notificationStart,
      fileRequest,
      text,
      tools,
      attachments,
      choices,
      gestures,
      phase,
    });
    this.#latest = text.length;
    this.#separate = text.length > 0;
  }

  get empty(): boolean {
    const { text, tools, attachments, choices } = this.reply;
    return (
      !this.reply.fileRequest &&
      !text.trim() &&
      !tools.length &&
      !attachments.length &&
      !choices.length
    );
  }

  write(delta: string): void {
    const { reply } = this;
    if (this.#separate && delta.trim()) {
      if (reply.text.trim() && !/\n\s*\n\s*$/.test(reply.text))
        reply.text = reply.text.trimEnd() + '\n\n';
      this.#latest = reply.text.length;
      reply.notificationStart = this.#latest;
      this.#separate = false;
    }
    reply.text += delta;
    reply.phase = 'writing';
  }

  /** Ein Hinweis von Jarv-OS über der Antwort. */
  notice(text: string): void {
    this.noticed = true;
    this.reply.text = `${text}\n\n${this.reply.text}`;
    this.#latest += text.length + 2;
    if (this.reply.notificationStart !== undefined) this.reply.notificationStart += text.length + 2;
    this.flush();
  }

  /** Was der Agent seit seinem letzten Werkzeug schrieb. */
  get latest(): string {
    return this.reply.text.slice(this.#latest).trim();
  }

  /** Der Agent benutzt ein Werkzeug. Was er danach schreibt, ist ein neuer Absatz. */
  tool(name: string): void {
    const { reply } = this;
    this.#separate = reply.text.length > 0;
    this.#latest = reply.text.length;
    reply.tools.push(name);
    reply.phase = 'working';
    this.flush();
  }

  setPhase(phase: ReplyPhase): void {
    if (this.reply.phase === phase) return;
    this.reply.phase = phase;
    this.flush();
  }

  flush(changes: ReplyChanges = {}): void {
    clearTimeout(this.#pending);
    this.#pending = undefined;
    if (this.#finished || !this.store.get(this.id)) return;
    this.store.dispatch(
      { type: 'object.update', id: this.id, changes: { ...this.reply, ...changes } },
      'agent',
    );
    this.#lastFlush = Date.now();
  }

  /** Speichert bald, lässt aber nie Text liegen, wenn das Modell danach eine Pause macht. */
  schedule(): void {
    const delay = this.flushIntervalMs - (Date.now() - this.#lastFlush);
    if (delay <= 0) this.flush();
    else
      this.#pending ??= setTimeout(() => {
        this.flush();
      }, delay);
  }

  finish(changes: ReplyChanges): void {
    if (this.#finished) return;
    this.reply.phase = null;
    this.flush(this.signal.aborted ? { status: 'stopped' } : changes);
    this.cancel();
  }

  /** Der Core endet: Der Stand bleibt als laufend stehen, damit es nach dem Neustart weitergeht. */
  suspend(): void {
    this.flush();
    this.cancel();
  }

  /** Ab jetzt wird nichts mehr gespeichert. */
  cancel(): void {
    this.#finished = true;
    clearTimeout(this.#pending);
  }
}
