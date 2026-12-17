/** Feste Zuordnung von Rollen zu Modellen. Nutzer wählen kein Modell (siehe Kapitel 3). */
export const models = {
  /** Hauptagent: Gespräche, Planung, schwierige Aufträge */
  main: 'claude-opus-5-5',
  /** Subagenten: Browser, Code, Recherche */
  worker: 'claude-sonnet-5-5',
  /** Schnelle Hilfsaufgaben: Herzschlag, Wächter, Prüfer */
  fast: 'claude-haiku-5-5',
} as const;
export type ModelRole = keyof typeof models;
