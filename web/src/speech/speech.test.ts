import { describe, expect, it } from 'vitest';
import { concat, toPcm16 } from '@/speech/pcm';
import { joinResults } from '@/speech/recognition';
import { speakableText, speechLocale } from '@/speech/text';

describe('Sprache', () => {
  it('macht aus Markdown einen Text zum Vorlesen', () => {
    const markdown = [
      '## Dein Tag',
      '',
      '- **Zahnarzt** um 9 Uhr',
      '- [Wetter](https://example.org): _sonnig_',
      '',
      '```sh',
      'rm -rf /',
      '```',
      '| A | B |',
      '|---|---|',
      '> Viel Erfolg mit `jarv`!',
    ].join('\n');
    expect(speakableText(markdown)).toBe(
      'Dein Tag\nZahnarzt um 9 Uhr\nWetter: sonnig\nViel Erfolg mit jarv!',
    );
    expect(speechLocale('de')).toBe('de-DE');
  });

  it('rechnet Mikrofon-Audio auf 16 kHz und 16 Bit um', () => {
    const samples = concat([new Float32Array([1, 1, 1]), new Float32Array([-1, -1, -1])]);
    expect(Array.from(toPcm16(samples, 48_000))).toEqual([32767, -32768]);
    expect(toPcm16(new Float32Array(16_000), 16_000)).toHaveLength(16_000);
    expect(Array.from(toPcm16(new Float32Array([0.5, -0.5]), 16_000))).toEqual([16384, -16384]);
  });

  it('fügt die erkannten Abschnitte des Browsers zusammen', () => {
    expect(joinResults([[{ transcript: 'Hallo' }], [{ transcript: ' Welt ' }]])).toBe('Hallo Welt');
  });
});
