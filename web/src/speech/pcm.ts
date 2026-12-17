import { SPEECH_SAMPLE_RATE } from '@jarvos/schema';

/**
 * Rechnet Audio des Mikrofons (Float32, Rate des Geräts) auf 16 kHz und 16 Bit um,
 * das Format für Whisper. Mittelt über jedes Zielintervall, damit nichts aliast.
 */
export function toPcm16(samples: Float32Array, rate: number): Int16Array<ArrayBuffer> {
  const ratio = rate / SPEECH_SAMPLE_RATE;
  const length = Math.floor(samples.length / ratio);
  const out = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.max(start + 1, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += samples[j] ?? 0;
    const value = Math.max(-1, Math.min(1, sum / (end - start)));
    out[i] = Math.round(value < 0 ? value * 0x8000 : value * 0x7fff);
  }
  return out;
}

/** Hängt die Puffer der Aufnahme aneinander. */
export function concat(chunks: readonly Float32Array[]): Float32Array {
  const out = new Float32Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}
