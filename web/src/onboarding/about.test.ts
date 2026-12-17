import { describe, expect, it } from 'vitest';
import { aboutNotes, plainName } from './about';

describe('Kennenlernen', () => {
  it('erkennt einen bloßen Namen', () => {
    expect(plainName(' Niklas ')).toBe('Niklas');
    expect(plainName('Anna-Lena Groß')).toBe('Anna-Lena Groß');
    expect(plainName('nenn mich gerne Sir, aber mein Name ist Niklas')).toBeNull();
    expect(plainName('')).toBeNull();
  });

  it('merkt sich einen Wunsch zur Anrede und die Erzählung', () => {
    const line = (answer: string) => `Anrede: ${answer}`;
    expect(aboutNotes({ name: 'Niklas', text: 'Ich koche gern.' }, line)).toBe('Ich koche gern.');
    expect(aboutNotes({ name: 'Nenn mich Sir', text: '' }, line)).toBe('Anrede: Nenn mich Sir');
    expect(aboutNotes({ name: 'Nenn mich Sir', text: 'Ich koche gern.' }, line)).toBe(
      'Anrede: Nenn mich Sir\n\nIch koche gern.',
    );
    expect(aboutNotes({ name: '', text: '' }, line)).toBe('');
  });
});
