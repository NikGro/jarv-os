import { describe, expect, it } from 'vitest';
import { characterText } from './personality';

describe('characterText', () => {
  it('macht aus jeder Antwort und dem Wunsch eine Zeile', () => {
    const t = (key: string) => `<${key}>`;
    expect(characterText(['sie', 'short'], '  Sei ehrlich. ', t)).toBe(
      '- <character.sie>\n- <character.short>\n- Sei ehrlich.',
    );
    expect(characterText(['du'], '', t)).toBe('- <character.du>');
  });
});
