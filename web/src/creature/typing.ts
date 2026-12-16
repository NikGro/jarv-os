/** Ob der Nutzer gerade etwas schreibt. Das Eingabefeld meldet es, das Wesen hört zu. */
let typing = false;
const listeners = new Set<() => void>();

export function setTyping(value: boolean): void {
  if (value === typing) return;
  typing = value;
  for (const listener of listeners) listener();
}

export function isTyping(): boolean {
  return typing;
}

export function subscribeTyping(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
