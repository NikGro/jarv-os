import { chacha20poly1305 } from '@noble/ciphers/chacha.js';
import { ed25519, x25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { equalBytes } from '@noble/ciphers/utils.js';
import { concatBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { tunnelKeyOf, type DeviceKey } from './keys.js';

/**
 * Ende-zu-Ende-Verschlüsselung zwischen App und Gerät, durch den Projekt-Server hindurch.
 *
 * Die App kennt den öffentlichen Schlüssel des Geräts aus dem QR-Code der Kopplung. Beide
 * erzeugen einen flüchtigen X25519-Schlüssel; aus zwei Diffie-Hellman-Werten (flüchtig gegen
 * Geräteschlüssel, flüchtig gegen flüchtig) entstehen je Richtung ein ChaCha20-Poly1305-Schlüssel.
 * Nur das echte Gerät kann die Antwort bilden, und alte Mitschnitte bleiben auch dann
 * unlesbar, wenn der Geräteschlüssel später bekannt wird. Die App weist sich erst im Tunnel
 * mit ihrem Sitzungs-Token aus, wie bei TLS mit festem Zertifikat.
 */

const KEY_LENGTH = 32;
const INFO = utf8ToBytes('jarvos tunnel v1');
const CONFIRMATION = utf8ToBytes('jarvos tunnel ok');

/** Ein verschlüsselter Kanal; Nachrichten müssen in Reihenfolge ankommen. */
export interface TunnelSession {
  seal(plaintext: Uint8Array): Uint8Array;
  open(ciphertext: Uint8Array): Uint8Array;
}

export class TunnelError extends Error {}

function nonce(counter: number): Uint8Array {
  const bytes = new Uint8Array(12);
  new DataView(bytes.buffer).setBigUint64(4, BigInt(counter));
  return bytes;
}

function createSession(sendKey: Uint8Array, receiveKey: Uint8Array, start = 0): TunnelSession {
  let sent = start;
  let received = start;
  return {
    seal(plaintext) {
      return chacha20poly1305(sendKey, nonce(sent++)).encrypt(plaintext);
    },
    open(ciphertext) {
      try {
        return chacha20poly1305(receiveKey, nonce(received++)).decrypt(ciphertext);
      } catch {
        throw new TunnelError('Nachricht ist beschädigt oder nicht in Reihenfolge');
      }
    },
  };
}

function deriveKeys(
  shared: Uint8Array,
  clientEphemeral: Uint8Array,
  deviceEphemeral: Uint8Array,
  deviceStatic: Uint8Array,
) {
  const salt = sha256(concatBytes(clientEphemeral, deviceEphemeral, deviceStatic));
  const keys = hkdf(sha256, shared, salt, INFO, 2 * KEY_LENGTH);
  return { toDevice: keys.slice(0, KEY_LENGTH), toClient: keys.slice(KEY_LENGTH) };
}

/**
 * Die App beginnt: `hello` geht an das Gerät, `finish` nimmt dessen Antwort entgegen.
 * `deviceStatic` ist der Schlüssel aus dem QR-Code. In der App steht dasselbe in Swift
 * (`ios/Sources/Tunnel.swift`).
 */
export function startClientHandshake(deviceStatic: Uint8Array): {
  hello: Uint8Array;
  finish(reply: Uint8Array): TunnelSession;
} {
  const ephemeral = x25519.keygen();
  return {
    hello: ephemeral.publicKey,
    finish(reply) {
      if (reply.length <= 32) throw new TunnelError('Antwort des Geräts ist zu kurz');
      const deviceEphemeral = reply.slice(0, 32);
      const shared = concatBytes(
        x25519.getSharedSecret(ephemeral.secretKey, deviceStatic),
        x25519.getSharedSecret(ephemeral.secretKey, deviceEphemeral),
      );
      const keys = deriveKeys(shared, ephemeral.publicKey, deviceEphemeral, deviceStatic);
      const session = createSession(keys.toDevice, keys.toClient);
      const confirmation = session.open(reply.slice(32));
      if (!equalBytes(confirmation, CONFIRMATION)) {
        throw new TunnelError('Das Gerät hat sich nicht ausgewiesen');
      }
      return session;
    },
  };
}

/** Das Gerät antwortet auf `hello`; die Antwort belegt, dass es den Geräteschlüssel besitzt. */
export function acceptHandshake(
  key: DeviceKey,
  hello: Uint8Array,
): { reply: Uint8Array; session: TunnelSession } {
  if (hello.length !== 32) throw new TunnelError('Ungültiger Beginn des Tunnels');
  const ephemeral = x25519.keygen();
  const shared = concatBytes(
    x25519.getSharedSecret(ed25519.utils.toMontgomerySecret(key.secretKey), hello),
    x25519.getSharedSecret(ephemeral.secretKey, hello),
  );
  const keys = deriveKeys(shared, hello, ephemeral.publicKey, tunnelKeyOf(key.publicKey));
  const session = createSession(keys.toClient, keys.toDevice);
  const reply = concatBytes(ephemeral.publicKey, session.seal(CONFIRMATION));
  return { reply, session };
}
