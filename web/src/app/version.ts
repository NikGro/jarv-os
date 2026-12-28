/** Vergleicht numerische Release-Versionen von App und System. */
export function isNewer(installed: string, candidate: string): boolean {
  const valid = /^\d+(?:\.\d+)*$/;
  if (!valid.test(installed) || !valid.test(candidate)) return false;
  const before = installed.split('.').map(Number),
    after = candidate.split('.').map(Number);
  for (let i = 0; i < Math.max(before.length, after.length); i++) {
    const delta = (after[i] ?? 0) - (before[i] ?? 0);
    if (delta !== 0) return delta > 0;
  }
  return false;
}
