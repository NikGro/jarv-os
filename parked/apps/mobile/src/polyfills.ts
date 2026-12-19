import { getRandomValues } from 'expo-crypto';

// Die Verschlüsselung (noble) braucht `crypto.getRandomValues`; Hermes bringt es nicht mit.
const holder = globalThis as { crypto?: Partial<Crypto> };
if (typeof holder.crypto?.getRandomValues !== 'function') {
  Object.defineProperty(globalThis, 'crypto', {
    value: { ...holder.crypto, getRandomValues },
    configurable: true,
  });
}

// Ältere Hermes-Versionen kennen TextDecoder nicht; der Tunnel braucht nur UTF-8.
if (typeof globalThis.TextDecoder === 'undefined') {
  class Utf8Decoder {
    readonly encoding = 'utf-8';
    decode(input?: ArrayBuffer | ArrayBufferView): string {
      if (!input) return '';
      const bytes =
        input instanceof ArrayBuffer
          ? new Uint8Array(input)
          : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
      let escaped = '';
      for (const byte of bytes) escaped += `%${byte.toString(16).padStart(2, '0')}`;
      return decodeURIComponent(escaped);
    }
  }
  Object.defineProperty(globalThis, 'TextDecoder', { value: Utf8Decoder, configurable: true });
}
