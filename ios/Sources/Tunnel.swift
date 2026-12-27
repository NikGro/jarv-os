import Foundation
import Network

/// Trägt die Oberfläche des Geräts auf das iPhone: Die App öffnet einen Port nur für sich selbst,
/// und jede Verbindung dorthin läuft verschlüsselt durch den Tunnel zum Webserver von Jarv-OS.
/// Das Gegenstück ist `core/src/tunnel.ts`.
final class Tunnel {
    enum Status: Equatable { case connecting, ready, failed(Reason) }

    /// Woran die Verbindung scheitert. Passt mehreres, zählt das Letzte in dieser Reihenfolge.
    enum Reason: Comparable { case device, server, pairing, offline }

    /// Fest, damit Anmeldung und Einstellungen der Oberfläche an derselben Adresse hängen.
    static let origin = URL(string: "http://127.0.0.1:48040")!
    /// Nur die Hauptseite am lokalen Tunnel darf native Funktionen aufrufen.
    static func trusts(mainFrame: Bool, scheme: String, host: String, port: Int) -> Bool {
        mainFrame && scheme == origin.scheme && host == origin.host() && port == origin.port
    }

    private static let port = NWEndpoint.Port(rawValue: 48040)!

    private enum Kind: UInt8 { case data, end, credit }
    /// Wie in `packages/tunnel/src/streams.ts`.
    private static let window = 256 * 1024
    private static let chunk = 32 * 1024
    /// So lange hat der direkte Weg im Heimnetz Vorsprung vor dem Projekt-Server.
    private static let headStart = 0.7
    /// So lange heißt es nur „Verbinde“, auch wenn alle Versuche hängen.
    private static let patience = 6.0

    private final class Stream {
        let connection: NWConnection
        var window = Tunnel.window
        var reading = false
        init(_ connection: NWConnection) { self.connection = connection }
    }

    private let pairing: Pairing
    private let onStatus: (Status) -> Void
    private let queue = DispatchQueue(label: "org.jarvos.tunnel")
    private let paths = NWPathMonitor()
    private var listener: NWListener?
    private var link: Link?
    private var attempts: [Link] = []
    /// Wege zum Gerät, die in dieser Runde noch nicht versucht wurden.
    private var untried: [URL] = []
    private var failures = 0
    /// Der bisher deutlichste Grund in dieser Runde.
    private var reason = Reason.device
    /// Der Grund, der gerade zu lesen ist; er bleibt stehen, bis es klappt.
    private var shown: Reason?
    /// Unterscheidet Versuche, damit ein überholter keinen neuen auslöst.
    private var round = 0
    private var streams: [UInt32: Stream] = [:]
    private var nextStream: UInt32 = 1
    private var stopped = false

    init(pairing: Pairing, onStatus: @escaping (Status) -> Void) {
        self.pairing = pairing
        self.onStatus = onStatus
        paths.pathUpdateHandler = { [weak self] _ in self?.verify() }
        paths.start(queue: queue)
    }

    /// Steht alles noch? Nach einer Pause im Hintergrund kann iOS der App den Port genommen haben,
    /// ohne es zu melden; `renewPort` öffnet ihn neu. Bestehende Verbindungen bleiben dabei stehen.
    func wake(renewPort: Bool = false) {
        queue.async {
            if renewPort {
                self.listener?.cancel()
                self.listener = nil
            }
            self.verify()
        }
    }

    /// Die Person will nicht bis zum nächsten Versuch warten.
    func retry() {
        queue.async {
            self.failures = 0
            self.shown = nil
            if self.link == nil { self.verify() }
        }
    }

    func stop() {
        queue.sync {
            stopped = true
            paths.cancel()
            listener?.cancel()
            dropLink()
        }
    }

    private func verify() {
        guard !stopped else { return }
        if listener == nil { listen() }
        if let link { link.probe() } else { connect() }
    }

    // MARK: Verbindung zum Gerät

    private func connect() {
        round += 1
        let current = round
        let previous = attempts
        attempts = []
        previous.forEach { $0.close() }
        onStatus(shown.map(Status.failed) ?? .connecting)
        reason = .device
        untried = [pairing.local, pairing.relay].compactMap { $0 }
        attemptNext()
        queue.asyncAfter(deadline: .now() + Self.headStart) {
            if self.round == current && self.link == nil { self.attemptNext() }
        }
        queue.asyncAfter(deadline: .now() + Self.patience) {
            if self.round == current && self.link == nil { self.complain() }
        }
        // Auch wenn alle Versuche hängen, geht es weiter.
        queue.asyncAfter(deadline: .now() + 12) { self.retry(after: current) }
    }

    private func attemptNext() {
        guard !untried.isEmpty, !stopped else { return }
        let url = untried.removeFirst()
        let candidate = Link(url: url, isRelay: url == pairing.relay, deviceKey: pairing.deviceKey, queue: queue)
        let current = round
        attempts.append(candidate)
        candidate.onReady = { [weak self, weak candidate] in
            guard let self, let candidate, self.round == current, self.link == nil else { return }
            self.link = candidate
            self.failures = 0
            self.shown = nil
            let others = self.attempts.filter { $0 !== candidate }
            self.attempts = []
            others.forEach { $0.close() }
            self.onStatus(.ready)
        }
        candidate.onMessage = { [weak self] in self?.receive($0) }
        candidate.onClose = { [weak self, weak candidate] cause in
            guard let self, self.round == current else { return }
            self.reason = max(self.reason, cause)
            if let link = self.link {
                if link === candidate { self.lost() }
                return
            }
            self.attempts.removeAll { $0 === candidate }
            if !self.untried.isEmpty {
                self.attemptNext()
            } else if self.attempts.isEmpty {
                let delay = min(10, pow(2, Double(self.failures)))
                self.queue.asyncAfter(deadline: .now() + delay) { self.retry(after: current) }
            }
        }
        candidate.start()
    }

    private func retry(after previous: Int) {
        guard round == previous, link == nil, !stopped else { return }
        failures += 1
        if failures >= 2 { complain() }
        connect()
    }

    private func complain() {
        // Wer noch wartet, nennt, was er vermutet.
        let likely = attempts.map(\.suspicion).reduce(reason, max)
        let current = paths.currentPath.status == .satisfied ? likely : .offline
        shown = current
        onStatus(.failed(current))
    }

    private func lost() {
        dropLink()
        connect()
    }

    private func dropLink() {
        let old = link
        link = nil
        old?.onClose = nil
        old?.close()
        streams.values.forEach { $0.connection.cancel() }
        streams = [:]
    }

    // MARK: Verbindungen der Oberfläche

    private func listen() {
        let parameters = NWParameters.tcp
        parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: Self.port)
        parameters.allowLocalEndpointReuse = true
        guard let listener = try? NWListener(using: parameters) else { return }
        self.listener = listener
        listener.newConnectionHandler = { [weak self] in self?.accept($0) }
        listener.stateUpdateHandler = { [weak self, weak listener] state in
            Log.note("Port der App: \(state)")
            guard let self, self.listener === listener else { return }
            // Im Hintergrund nimmt iOS der App den Port weg, und nach dem Koppeln eines anderen
            // Geräts ist er noch kurz belegt.
            switch state {
            case .failed, .waiting: break
            default: return
            }
            listener?.cancel()
            self.listener = nil
            self.queue.asyncAfter(deadline: .now() + 0.5) { if self.listener == nil && !self.stopped { self.listen() } }
        }
        listener.start(queue: queue)
    }

    private func accept(_ connection: NWConnection) {
        guard link != nil else { return connection.cancel() }
        let id = nextStream
        nextStream &+= 1
        let stream = Stream(connection)
        streams[id] = stream
        connection.stateUpdateHandler = { [weak self] state in
            if case .failed = state { self?.end(id) }
        }
        connection.start(queue: queue)
        read(id, stream)
    }

    /// Liest von der Oberfläche, solange das Gerät mit dem Verarbeiten nachkommt.
    private func read(_ id: UInt32, _ stream: Stream) {
        guard !stream.reading, stream.window > 0 else { return }
        stream.reading = true
        let limit = min(stream.window, Self.chunk)
        stream.connection.receive(minimumIncompleteLength: 1, maximumLength: limit) { [weak self] data, _, done, error in
            guard let self, self.streams[id] === stream else { return }
            stream.reading = false
            if let data, !data.isEmpty {
                stream.window -= data.count
                self.send(id, .data, data)
            }
            if done || error != nil { self.end(id) } else { self.read(id, stream) }
        }
    }

    private func end(_ id: UInt32) {
        guard let stream = streams.removeValue(forKey: id) else { return }
        stream.connection.cancel()
        send(id, .end, Data())
    }

    private func send(_ id: UInt32, _ kind: Kind, _ payload: Data) {
        link?.send(id.bytes + Data([kind.rawValue]) + payload)
    }

    private func receive(_ message: Data) {
        guard message.count >= 5, let kind = Kind(rawValue: message[message.startIndex + 4]) else { return }
        let id = UInt32(bytes: message.prefix(4))
        let payload = message.dropFirst(5)
        guard let stream = streams[id] else { return }
        switch kind {
        case .data:
            stream.connection.send(content: payload, completion: .contentProcessed { [weak self] error in
                guard let self, self.streams[id] === stream else { return }
                if error != nil { self.end(id) } else { self.send(id, .credit, UInt32(payload.count).bytes) }
            })
        case .credit:
            stream.window += Int(UInt32(bytes: payload))
            read(id, stream)
        case .end:
            streams[id] = nil
            stream.connection.send(content: nil, contentContext: .finalMessage, isComplete: true,
                completion: .contentProcessed { _ in stream.connection.cancel() })
        }
    }
}
