import CryptoKit
import Foundation

/// Eine verschlüsselte Verbindung zum Gerät über eine Adresse, vom Handschlag bis zum Abbruch.
/// Alle Aufrufe und Rückrufe laufen auf `queue`.
final class Link {
    /// Der Handschlag ist fertig.
    var onReady: (() -> Void)?
    var onMessage: ((Data) -> Void)?
    /// Kommt genau einmal, auch wenn der Handschlag scheitert.
    var onClose: (() -> Void)?

    private let queue: DispatchQueue
    private let deviceKey: Data
    private let socket: URLSessionWebSocketTask
    private let ephemeral = Session.Ephemeral()
    private var session: Session?
    private var closed = false

    init(url: URL, deviceKey: Data, queue: DispatchQueue) {
        self.queue = queue
        self.deviceKey = deviceKey
        socket = URLSession.shared.webSocketTask(with: url)
        socket.maximumMessageSize = 1024 * 1024
    }

    func start() {
        socket.resume()
        socket.send(.data(ephemeral.publicKey.rawRepresentation)) { [weak self] error in self?.check(error) }
        receive()
        queue.asyncAfter(deadline: .now() + 10) { [weak self] in
            if let self, self.session == nil { self.close() }
        }
    }

    func send(_ message: Data) {
        do {
            guard let sealed = try session?.seal(message) else { return }
            socket.send(.data(sealed)) { [weak self] error in self?.check(error) }
        } catch { close() }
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

    func close() {
        guard !closed else { return }
        closed = true
        socket.cancel(with: .goingAway, reason: nil)
        onClose?()
    }

    private func check(_ error: Error?) {
        if error != nil { queue.async { self.close() } }
    }

    private func receive() {
        socket.receive { [weak self] result in
            self?.queue.async {
                guard let self, !self.closed else { return }
                guard case .success(.data(let data)) = result else { return self.close() }
                do { try self.handle(data) } catch { return self.close() }
                self.receive()
            }
        }
    }

    private func handle(_ data: Data) throws {
        if let message = try session?.open(data) {
            onMessage?(message)
        } else {
            session = try Session(ephemeral: ephemeral, deviceKey: deviceKey, reply: data)
            onReady?()
        }
    }
}
