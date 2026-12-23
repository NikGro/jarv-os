import { tokenWeight, type Consumption, type ConsumptionPurpose } from '@jarvos/schema';

/** Fasst die Modelle je Zweck zusammen, das Größte zuerst. `share` ist der Anteil von 0 bis 1. */
export function sharesByPurpose(entries: readonly Consumption[]) {
  const groups = new Map<ConsumptionPurpose, { weight: number; models: Consumption[] }>();
  let total = 0;
  for (const entry of entries) {
    const weight = tokenWeight(entry);
    const group = groups.get(entry.purpose) ?? { weight: 0, models: [] };
    group.weight += weight;
    group.models.push(entry);
    groups.set(entry.purpose, group);
    total += weight;
  }
  return [...groups]
    .map(([purpose, { weight, models }]) => ({
      purpose,
      share: total ? weight / total : 0,
      models: models.toSorted((a, b) => tokenWeight(b) - tokenWeight(a)),
    }))
    .sort((a, b) => b.share - a.share);
}
