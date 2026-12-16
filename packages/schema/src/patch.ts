import { parsePointer, pointer, type PatchOperation } from './sync.js';

type Json = unknown;

function isRecord(value: Json): value is Record<string, Json> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Erzeugt minimale Patch-Operationen, die `before` in `after` überführen. */
export function diff(before: Json, after: Json, base: string[] = []): PatchOperation[] {
  if (Object.is(before, after)) return [];
  if (isRecord(before) && isRecord(after)) {
    const ops: PatchOperation[] = [];
    for (const key of Object.keys(before)) {
      if (!(key in after)) ops.push({ op: 'remove', path: pointer(...base, key) });
    }
    for (const [key, value] of Object.entries(after)) {
      if (!(key in before)) ops.push({ op: 'add', path: pointer(...base, key), value });
      else ops.push(...diff(before[key], value, [...base, key]));
    }
    return ops;
  }
  if (JSON.stringify(before) === JSON.stringify(after)) return [];
  return [{ op: 'replace', path: pointer(...base), value: after }];
}

/** Wendet Patch-Operationen unveränderlich an und gibt den neuen Zustand zurück. */
export function applyPatch<T>(state: T, ops: readonly PatchOperation[]): T {
  return ops.reduce<Json>((current, op) => applyOne(current, op), state) as T;
}

function applyOne(root: Json, op: PatchOperation): Json {
  const segments = parsePointer(op.path);
  if (segments.length === 0) {
    if (op.op === 'remove') throw new Error('Wurzel kann nicht entfernt werden');
    return op.value;
  }
  return update(root, segments, op);
}

function update(node: Json, [head, ...rest]: string[], op: PatchOperation): Json {
  if (head === undefined) throw new Error('Leerer Pfad');
  if (Array.isArray(node)) {
    const copy: Json[] = [...(node as Json[])];
    const index = Number(head);
    if (rest.length > 0) copy[index] = update(copy[index], rest, op);
    else if (op.op === 'remove') copy.splice(index, 1);
    else copy[index] = op.value;
    return copy;
  }
  if (!isRecord(node)) throw new Error(`Pfad nicht gefunden: ${head}`);
  if (rest.length > 0) return { ...node, [head]: update(node[head], rest, op) };
  if (op.op === 'remove') {
    const { [head]: _removed, ...remaining } = node;
    return remaining;
  }
  return { ...node, [head]: op.value };
}
