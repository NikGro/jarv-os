import { describe, expect, it } from 'vitest';
import {
  acceptHandshake,
  createDeviceKey,
  decodeFrame,
  deviceIdOf,
  deviceKeyFromSecret,
  encodeFrame,
  encodeInvite,
  fromBase64Url,
  signChallenge,
  decodeStreamFrame,
  encodeStreamFrame,
  startClientHandshake,
  StreamKind,
  toBase64Url,
  tunnelKeyOf,
  verifyChallenge,
} from './index.js';

const text = new TextEncoder();
const read = new TextDecoder();

describe('Tunnel', () => {
  it('kodiert Base64url ohne Buffer', () => {
    for (let length = 0; length < 40; length++) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + length) % 256);
      const encoded = toBase64Url(bytes);
      expect(encoded).toBe(Buffer.from(bytes).toString('base64url'));
      expect(fromBase64Url(encoded)).toEqual(bytes);
    }
    expect(() => fromBase64Url('a+b')).toThrow();
  });

  it('weist ein Gerät mit seiner Unterschrift aus', () => {
    const key = createDeviceKey();
    const nonce = crypto.getRandomValues(new Uint8Array(32));
    const signature = signChallenge(key, nonce);
    expect(verifyChallenge(key.publicKey, nonce, signature)).toBe(true);
    expect(verifyChallenge(createDeviceKey().publicKey, nonce, signature)).toBe(false);
    expect(verifyChallenge(key.publicKey, nonce, 'kaputt')).toBe(false);
    expect(deviceIdOf(key.publicKey)).toHaveLength(22);
    expect(deviceKeyFromSecret(key.secretKey).publicKey).toEqual(key.publicKey);
  });

  it('verschlüsselt in beide Richtungen, nur mit dem echten Gerät', () => {
    const device = createDeviceKey();
    const client = startClientHandshake(tunnelKeyOf(device.publicKey));
    const { reply, session: deviceSession } = acceptHandshake(device, client.hello);
    const clientSession = client.finish(reply);

    for (const word of ['eins', 'zwei', 'drei']) {
      const sealed = clientSession.seal(text.encode(word));
      expect(read.decode(sealed)).not.toContain(word);
      expect(read.decode(deviceSession.open(sealed))).toBe(word);
    }
    expect(read.decode(clientSession.open(deviceSession.seal(text.encode('hallo'))))).toBe('hallo');

    // Ein anderes Gerät kann sich nicht für dieses ausgeben.
    const victim = startClientHandshake(tunnelKeyOf(device.publicKey));
    const impostor = acceptHandshake(createDeviceKey(), victim.hello);
    expect(() => victim.finish(impostor.reply)).toThrow();
  });

  it('lehnt wiederholte oder veränderte Nachrichten ab', () => {
    const device = createDeviceKey();
    const client = startClientHandshake(tunnelKeyOf(device.publicKey));
    const { reply, session } = acceptHandshake(device, client.hello);
    const clientSession = client.finish(reply);
    const sealed = clientSession.seal(text.encode('einmal'));
    session.open(sealed);
    expect(() => session.open(sealed)).toThrow();
    const tampered = clientSession.seal(text.encode('echt'));
    tampered[0] = (tampered[0] ?? 0) ^ 1;
    expect(() => session.open(tampered)).toThrow();
  });

  it('rahmt Kanäle und Verbindungen', () => {
    const payload = new Uint8Array([1, 2, 3]);
    expect(decodeFrame(encodeFrame(70_000, payload))).toEqual({ channel: 70_000, payload });
    const frame = { stream: 70_000, kind: StreamKind.credit, payload };
    expect(decodeStreamFrame(encodeStreamFrame(frame))).toEqual(frame);
    expect(() => decodeStreamFrame(new Uint8Array(4))).toThrow();
  });

  it('nennt im Kopplungs-Link Schlüssel, Kennung und Adressen', () => {
    const { publicKey } = createDeviceKey();
    const link = new URL(
      encodeInvite({
        publicKey,
        local: 'http://jarv-os.local',
        relay: 'https://relay.example.org',
      }),
    );
    expect(link.protocol).toBe('jarvos:');
    expect(Object.fromEntries(link.searchParams)).toEqual({
      k: toBase64Url(tunnelKeyOf(publicKey)),
      d: deviceIdOf(publicKey),
      l: 'http://jarv-os.local',
      r: 'https://relay.example.org',
    });
  });
});
