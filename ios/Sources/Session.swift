import CryptoKit
import Foundation

enum TunnelError: Error { case handshake, frame }

/// Die App-Seite der Ende-zu-Ende-Verschlüsselung; das Gegenstück steht in
/// `packages/tunnel/src/session.ts`. Nachrichten müssen in Reihenfolge ankommen.
struct Session {
    private let sendKey: SymmetricKey
    private let receiveKey: SymmetricKey
    private var sent: UInt64 = 0
    private var received: UInt64 = 0

    /// Der flüchtige Schlüssel eines Handschlags; sein öffentlicher Teil geht als Erstes ans Gerät.
    typealias Ephemeral = Curve25519.KeyAgreement.PrivateKey

    /// Schließt den Handschlag mit der Antwort des Geräts ab. Nur das Gerät mit dem Schlüssel aus
    /// dem QR-Code kann sie bilden.
    init(ephemeral: Ephemeral, deviceKey: Data, reply: Data) throws {
        let reply = Data(reply)
        guard reply.count > 32 else { throw TunnelError.handshake }
        let deviceEphemeral = reply.prefix(32)
        var shared = Data()
        for key in [deviceKey, deviceEphemeral] {
            let peer = try Curve25519.KeyAgreement.PublicKey(rawRepresentation: key)
            try ephemeral.sharedSecretFromKeyAgreement(with: peer).withUnsafeBytes { shared.append(contentsOf: $0) }
        }
        let salt = SHA256.hash(data: ephemeral.publicKey.rawRepresentation + deviceEphemeral + deviceKey)
        let keys = HKDF<SHA256>.deriveKey(
            inputKeyMaterial: SymmetricKey(data: shared), salt: Data(salt),
            info: Data("jarvos tunnel v1".utf8), outputByteCount: 64
        ).withUnsafeBytes { Data($0) }
        sendKey = SymmetricKey(data: keys.prefix(32))
        receiveKey = SymmetricKey(data: keys.suffix(32))
        guard try open(reply.dropFirst(32)) == Data("jarvos tunnel ok".utf8) else { throw TunnelError.handshake }
    }

    mutating func seal(_ plaintext: Data) throws -> Data {
        let box = try ChaChaPoly.seal(plaintext, using: sendKey, nonce: Self.nonce(sent))
        sent += 1
        return box.ciphertext + box.tag
    }

    mutating func open(_ message: Data) throws -> Data {
        guard message.count >= 16 else { throw TunnelError.frame }
        let box = try ChaChaPoly.SealedBox(
            nonce: Self.nonce(received), ciphertext: message.dropLast(16), tag: message.suffix(16))
        received += 1
        return try ChaChaPoly.open(box, using: receiveKey)
    }

    private static func nonce(_ counter: UInt64) throws -> ChaChaPoly.Nonce {
        try ChaChaPoly.Nonce(data: Data(count: 4) + counter.bytes)
    }
}

extension FixedWidthInteger {
    /// Die Zahl als Bytes, höchstwertiges zuerst.
    var bytes: Data { withUnsafeBytes(of: bigEndian) { Data($0) } }

    init(bytes: Data) { self = bytes.reduce(0) { $0 << 8 | Self($1) } }
}
