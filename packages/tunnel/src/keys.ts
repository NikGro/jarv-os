import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import { fromBase64Url, toBase64Url } from './bytes.js';

/**
 * Der Schlüssel eines Jarv-OS-Geräts (Ed25519). Mit ihm weist es sich beim Projekt-Server
 * aus, und aus ihm leitet sich der X25519-Schlüssel für die Verschlüsselung ab.
 */
export interface DeviceKey {
  secretKey: Uint8Array;
  publicKey: Uint8Array;
}

export function createDeviceKey(): DeviceKey {
  return ed25519.keygen();
}

export function deviceKeyFromSecret(secretKey: Uint8Array): DeviceKey {
  return { secretKey, publicKey: ed25519.getPublicKey(secretKey) };
}

/** Der X25519-Schlüssel des Geräts, mit dem die App den Tunnel aufbaut. */
export function tunnelKeyOf(publicKey: Uint8Array): Uint8Array {
  return ed25519.utils.toMontgomery(publicKey);
}

/** Die öffentliche Kennung eines Geräts: die ersten 16 Byte von SHA-256 seines Schlüssels. */
export function deviceIdOf(publicKey: Uint8Array): string {
  return toBase64Url(sha256(publicKey).slice(0, 16));
}

const CHALLENGE_PREFIX = utf8ToBytes('jarvos relay v1:');

function challengeMessage(nonce: Uint8Array): Uint8Array {
  const message = new Uint8Array(CHALLENGE_PREFIX.length + nonce.length);
  message.set(CHALLENGE_PREFIX);
  message.set(nonce, CHALLENGE_PREFIX.length);
  return message;
}

/** Unterschreibt die Herausforderung des Projekt-Servers. */
export function signChallenge(key: DeviceKey, nonce: Uint8Array): string {
  return toBase64Url(ed25519.sign(challengeMessage(nonce), key.secretKey));
}

export function verifyChallenge(
  publicKey: Uint8Array,
  nonce: Uint8Array,
  signature: string,
): boolean {
  try {
    return ed25519.verify(fromBase64Url(signature), challengeMessage(nonce), publicKey);
  } catch {
    return false;
  }
}
