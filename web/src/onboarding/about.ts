/** Längste Antwort auf die Frage nach dem Namen, etwa „Nenn mich Sir, aber ich heiße Niklas“. */
export const NAME_ANSWER_LIMIT = 300;
/** Längste Erzählung über sich; der Rest des Nutzerwissens bleibt dem Agenten. */
export const ABOUT_LIMIT = 1500;

/** Was die Person im Kennenlernen erzählt hat; leer, wo sie nichts sagen wollte. */
export interface About {
  /** Die Antwort auf „Wie darf ich dich nennen?“, so wie sie geschrieben wurde. */
  name: string;
  text: string;
}

const NAME = /^\p{L}[\p{L}'’.-]*(?: \p{L}[\p{L}'’.-]*)?$/u;

/**
 * Der Name, wenn die Antwort nur aus einem Namen besteht (ein oder zwei Wörter). Alles
 * andere, etwa ein Wunsch zur Anrede, ist kein Vorname fürs Profil.
 */
export function plainName(answer: string): string | null {
  const name = answer.trim();
  return name.length <= 40 && NAME.test(name) ? name : null;
}

/**
 * Was ins Nutzerwissen kommt: eine Antwort, die mehr als ein Name ist, als Wunsch zur
 * Anrede, dazu die Erzählung. Ein bloßer Name steht schon im Profil.
 */
export function aboutNotes(about: About, addressLine: (answer: string) => string): string {
  const answer = about.name.trim();
  return [answer && !plainName(answer) ? addressLine(answer) : '', about.text.trim()]
    .filter(Boolean)
    .join('\n\n');
}
