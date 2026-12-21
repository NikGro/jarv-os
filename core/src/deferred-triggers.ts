import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { PAYLOAD_LIMIT } from '@jarvos/schema';
import { readJson, Sealer, writeJson, type Sealed } from './sealed.js';

interface Batch {
  id: string;
  conversationId: string;
  count: number;
  payload: string;
  truncated: boolean;
  frozen: boolean;
  readyAt?: number;
  single?: ScheduledPrompt;
}
interface ScheduledPrompt {
  id: string;
  title: string;
  text: string;
  payload: string | null;
}

/** Aufträge warten verschlüsselt, bis danach wieder ein Modelllauf möglich ist. */
export class DeferredTriggers {
  readonly #disk: { file: string; sealer: Sealer } | undefined;
  #batches: Batch[] = [];

  constructor(dir?: string) {
    if (!dir) return;
    this.#disk = { file: join(dir, 'ausloeser-warteschlange.json'), sealer: new Sealer(dir) };
    const saved = readJson<Sealed | null>(this.#disk.file, null);
    if (saved) this.#batches = JSON.parse(this.#disk.sealer.open(saved)) as Batch[];
  }

  #save(batches: Batch[]): void {
    if (this.#disk) writeJson(this.#disk.file, this.#disk.sealer.seal(JSON.stringify(batches)));
    this.#batches = batches;
  }

  enqueue(
    conversationId: string,
    text: string,
    scheduled?: { readyAt: number; prompt: ScheduledPrompt },
  ): void {
    const current = this.#batches.find(
      (batch) =>
        batch.conversationId === conversationId &&
        batch.readyAt === scheduled?.readyAt &&
        !batch.frozen,
    );
    const combined = current?.payload ? current.payload + '\n\n' + text : text;
    const batch: Batch = {
      id: current?.id ?? randomUUID(),
      conversationId,
      count: (current?.count ?? 0) + 1,
      payload: combined.slice(0, PAYLOAD_LIMIT),
      truncated: current?.truncated === true || combined.length > PAYLOAD_LIMIT,
      frozen: false,
      ...(scheduled && {
        readyAt: scheduled.readyAt,
        ...(!current && { single: scheduled.prompt }),
      }),
    };
    this.#save(
      current
        ? this.#batches.map((entry) => (entry === current ? batch : entry))
        : [...this.#batches, batch],
    );
  }

  drain(post: (batch: Readonly<Batch>, payload: string) => void, now = Infinity): void {
    for (const batch of this.#batches) {
      if (batch.readyAt !== undefined && batch.readyAt > now) continue;
      // Der Inhalt derselben Zustell-ID bleibt bei Wiederholungen unverändert.
      if (!batch.frozen)
        this.#save(
          this.#batches.map((entry) => (entry === batch ? { ...batch, frozen: true } : entry)),
        );
      const marker = '\n… [payload truncated]';
      post(
        batch,
        batch.truncated
          ? batch.payload.slice(0, PAYLOAD_LIMIT - marker.length) + marker
          : batch.payload,
      );
      this.#save(this.#batches.filter((entry) => entry.id !== batch.id));
    }
  }
}
