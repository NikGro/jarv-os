import { z } from 'zod';

/** Wofür ein Modell gearbeitet hat: Chat, Helfer, Import, jeder Wächter und kleine Dienste. */
export const ConsumptionPurpose = z.enum([
  'chat',
  'helper',
  'import',
  'heartbeat',
  'discovery',
  'learning',
  'sync',
  'tasks',
  'search',
  'memory',
]);
export type ConsumptionPurpose = z.infer<typeof ConsumptionPurpose>;

/** Tokens eines Laufs, wie die Anbieter sie zählen. */
export interface Tokens {
  /** Neu gelesen, ohne Cache. */
  input: number;
  /** Aus dem Cache gelesen. */
  cacheRead: number;
  /** In den Cache geschrieben. */
  cacheWrite: number;
  /** Geschrieben, samt Nachdenken. */
  output: number;
}

/** Der Verbrauch eines Zwecks mit einem Modell über einen Zeitraum. */
export interface Consumption extends Tokens {
  purpose: ConsumptionPurpose;
  model: string;
  runs: number;
}

/**
 * Wie stark eine Token-Art ungefähr aufs Kontingent geht, gemessen an neu Gelesenem. Das
 * Verhältnis folgt den Preisen der Anbieter: Cache ist fast geschenkt, Schreiben teuer.
 */
export function tokenWeight({ input, cacheRead, cacheWrite, output }: Tokens): number {
  return input + cacheRead * 0.05 + cacheWrite * 2 + output * 5;
}
