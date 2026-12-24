import type { ObjectData, ReplyPhase } from '@jarvos/schema';
import type { Store } from '../store.js';

type Reply = Pick<
  ObjectData<'message'>,
  'text' | 'interim' | 'tools' | 'attachments' | 'choices' | 'gestures'
> & { phase: ReplyPhase | null };
type ReplyChanges = Partial<Pick<ObjectData<'message'>, 'status' | 'error'>>;

/** Länger ist kein Zwischenstand; im Prompt steht dafür „one short sentence“. */
const MAX_INTERIM = 160;

/**
 * Eine Antwort, die gerade entsteht. Sie sammelt, was der Agent liefert, und speichert es
 * höchstens alle `flushIntervalMs`.
 */
export class LiveReply {
  readonly reply: Reply;
  /** Hinweise von Jarv-OS selbst; sie bleiben in der Antwort, auch wenn Werkzeuge folgen. */
  #notice = '';
  /** Der nächste Text gehört in einen neuen Absatz. */
  #separate = false;
  #finished = false;
  #lastFlush = 0;
  #pending: ReturnType<typeof setTimeout> | undefined;

  constructor(
    readonly id: string,
    private readonly store: Store,
    private readonly signal: AbortSignal,
    private readonly flushIntervalMs: number,
    phase: ReplyPhase,
  ) {
    this.reply = {
      text: '',
      interim: [],
      tools: [],
      attachments: [],
      choices: [],
      gestures: [],
      phase,
    };
  }

  get empty(): boolean {
    const { text, interim, tools, attachments, choices } = this.reply;
    return (
      !text.trim() && !interim.length && !tools.length && !attachments.length && !choices.length
    );
  }

  write(delta: string): void {
    const { reply } = this;
    if (this.#separate && delta.trim()) {
      if (reply.text.trim() && !/\n\s*\n\s*$/.test(reply.text))
        reply.text = reply.text.trimEnd() + '\n\n';
      this.#separate = false;
    }
    reply.text += delta;
    reply.phase = 'writing';
  }

  /** Ein Hinweis von Jarv-OS über der Antwort. */
  notice(text: string): void {
    this.#notice += `${text}\n\n`;
    this.reply.text = `${text}\n\n${this.reply.text}`;
    this.flush();
  }

  /**
   * Der Agent benutzt ein Werkzeug. Ein kurzer Satz davor war ein Zwischenstand, außer das
   * Werkzeug zeigt selbst etwas in der Antwort (`inline`). Hat er mehr geschrieben, gehört es zur
   * Antwort, auch wenn er danach noch etwas erledigt.
   */
  tool(name: string, inline: boolean): void {
    const { reply } = this;
    const text = reply.text.slice(this.#notice.length).trim();
    if (inline || text.length > MAX_INTERIM || text.includes('\n'))
      this.#separate = reply.text.length > 0;
    else this.#setAside(text);
    reply.tools.push(name);
    reply.phase = 'working';
    this.flush();
  }

  #setAside(text: string): void {
    if (!text) return;
    const { reply } = this;
    reply.interim.push({ text, at: reply.tools.length });
    reply.text = this.#notice;
    reply.attachments = reply.attachments.map(({ id }) => ({ id, at: reply.text.length }));
  }

  /** Schrieb der Agent nach dem letzten Werkzeug nichts mehr, war der Text davor die Antwort. */
  conclude(): string {
    const { reply } = this;
    if (!reply.text.slice(this.#notice.length).trim())
      reply.text = this.#notice + (reply.interim.pop()?.text ?? '');
    return reply.text.trim();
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

  /** Ab jetzt wird nichts mehr gespeichert. */
  cancel(): void {
    this.#finished = true;
    clearTimeout(this.#pending);
  }
}
