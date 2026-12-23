import CryptoKit
import Foundation

/// Eine verschlüsselte Verbindung zum Gerät über eine Adresse, vom Handschlag bis zum Abbruch.
/// Alle Aufrufe und Rückrufe laufen auf `queue`.
final class Link {
    /// Der Handschlag ist fertig.
    var onReady: (() -> Void)?
    var onMessage: ((Data) -> Void)?
    /// Kommt genau einmal, auch wenn der Handschlag scheitert, und nennt den Grund.
    var onClose: ((Tunnel.Reason) -> Void)?

    private let queue: DispatchQueue
    private let deviceKey: Data
    private let isRelay: Bool
    private let socket: URLSessionWebSocketTask
    private let ephemeral = Session.Ephemeral()
    private var session: Session?
    private var closed = false
    /// Ob die Gegenstelle schon einmal etwas angenommen hat.
    private var accepted = false

    init(url: URL, isRelay: Bool, deviceKey: Data, queue: DispatchQueue) {
        self.queue = queue
        self.deviceKey = deviceKey
        self.isRelay = isRelay
        socket = URLSession.shared.webSocketTask(with: url)
        socket.maximumMessageSize = 1024 * 1024
    }

    func start() {
        socket.resume()
        socket.send(.data(ephemeral.publicKey.rawRepresentation)) { [weak self] error in
            if error == nil { self?.queue.async { self?.accepted = true } }
            self?.check(error)
        }
        receive()
        queue.asyncAfter(deadline: .now() + 10) { [weak self] in
            if let self, self.session == nil { self.close() }
        }
    }

    func send(_ message: Data) {
        do {
            guard let sealed = try session?.seal(message) else { return }
            socket.send(.data(sealed)) { [weak self] error in self?.check(error) }
        } catch { close(because: error) }
    }

    /// Schließt die Verbindung, wenn das Gerät nicht bald antwortet.
    func probe() {
        var answered = false
        socket.sendPing { [weak self] error in
            self?.queue.async { answered = error == nil }
        }
        queue.asyncAfter(deadline: .now() + 3) { [weak self] in
            if !answered { self?.close() }
        }
    }

    /// Woran es liegt, wenn die Verbindung nicht zustande kommt. Hat der Projekt-Server die
    /// Leitung angenommen, fehlt nur das Gerät dahinter.
    var suspicion: Tunnel.Reason { isRelay && !accepted ? .server : .device }

    func close() {
        close(as: suspicion)
    }

    private func close(as reason: Tunnel.Reason) {
        guard !closed else { return }
        closed = true
        socket.cancel(with: .goingAway, reason: nil)
        onClose?(reason)
    }

    private func close(because error: Error) {
        if !closed { NSLog("Verbindung zum Gerät beendet: %@", String(describing: error)) }
        close()
    }

    private func check(_ error: Error?) {
        if let error { queue.async { self.close(because: error) } }
    }

    private func receive() {
        socket.receive { [weak self] result in
            self?.queue.async {
                guard let self, !self.closed else { return }
                do {
                    guard case .data(let data) = try result.get() else { throw TunnelError.frame }
                    try self.handle(data)
                    self.receive()
                } catch { self.close(because: error) }
            }
        }
    }

    private func handle(_ data: Data) throws {
        if let message = try session?.open(data) {
            onMessage?(message)
        } else {
            guard let session = try? Session(ephemeral: ephemeral, deviceKey: deviceKey, reply: data) else {
                // Es antwortet jemand, aber nicht mit dem Schlüssel aus dem QR-Code.
                return close(as: .pairing)
            }
            self.session = session
            onReady?()
        }
    }
}
