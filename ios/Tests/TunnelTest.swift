import Foundation

/// Öffnet den Tunnel mit einem Kopplungs-Link und lädt die Oberfläche hindurch. Mit einem
/// zweiten Argument soll das scheitern, und zwar aus diesem Grund.
@main
struct TunnelTest {
    static func main() async throws {
        precondition(Tunnel.trusts(mainFrame: true, scheme: "http", host: "127.0.0.1", port: 48040))
        precondition(!Tunnel.trusts(mainFrame: false, scheme: "http", host: "127.0.0.1", port: 48040))
        precondition(!Tunnel.trusts(mainFrame: true, scheme: "http", host: "127.0.0.1", port: 48041))
        precondition(!Tunnel.trusts(mainFrame: true, scheme: "https", host: "127.0.0.1", port: 48040))
        precondition(!Tunnel.trusts(mainFrame: true, scheme: "http", host: "example.org", port: 48040))
        let base = "jarvos://pair?k=" + String(repeating: "A", count: 43) + "&d=" + String(repeating: "B", count: 22) + "&r="
        precondition(Pairing(link: URL(string: base + "http://example.org")!) == nil)
        precondition(Pairing(link: URL(string: base + "https://example.org")!)?.relay?.scheme == "wss")
        var progress = NewsProgress(since: Date(timeIntervalSince1970: 0))
        precondition(progress.cursor == "1970-01-01T00:00:00.000Z~*")
        progress.confirm("first")
        let saved = try JSONEncoder().encode(progress)
        var resumed = try JSONDecoder().decode(NewsProgress.self, from: saved)
        precondition(resumed.cursor == progress.cursor && resumed.accepted.contains("first"))
        resumed.finish("next")
        precondition(resumed.cursor == "next" && resumed.accepted.isEmpty)
        guard let pairing = URL(string: CommandLine.arguments[1]).flatMap(Pairing.init(link:)) else {
            fatalError("Kopplungs-Link ist ungültig")
        }
        NSLog("Verbindung zum Gerät")
        let (statuses, continuation) = AsyncStream<Tunnel.Status>.makeStream()
        let tunnel = Tunnel(pairing: pairing) { continuation.yield($0) }
        // Wie beim Koppeln eines anderen Geräts: Eben hatte noch ein anderer Tunnel den Port.
        let former = Tunnel(pairing: pairing) { _ in }
        former.wake()
        try await Task.sleep(for: .milliseconds(500))
        former.stop()
        tunnel.wake()
        Task {
            try await Task.sleep(for: .seconds(20))
            fatalError("Der Schritt ist nach 20 Sekunden nicht fertig")
        }
        for await status in statuses {
            if case .failed(let reason) = status {
                precondition(CommandLine.arguments.dropFirst(2).first == String(describing: reason), "\(reason)")
                tunnel.stop()
                return print("Grund erkannt: \(reason)")
            }
            if status == .ready { break }
        }

        // Der Port ist frei, sobald der alte Tunnel ihn losgelassen hat.
        while (try? await URLSession.shared.data(from: Tunnel.origin.appending(path: "health"))) == nil {
            try await Task.sleep(for: .milliseconds(200))
        }

        // Wie nach einer Pause im Hintergrund: Der Port wird neu geöffnet und ist gleich wieder da.
        NSLog("Port erneuern")
        for _ in 0..<3 {
            tunnel.wake(renewPort: true)
            try await Task.sleep(for: .seconds(1))
            _ = try await URLSession.shared.data(from: Tunnel.origin.appending(path: "health"))
        }

        NSLog("Viele Verbindungen gleichzeitig")
        // Mehrere Verbindungen gleichzeitig, dazu Antworten mit und ohne Inhalt.
        try await withThrowingTaskGroup(of: Void.self) { group in
            for index in 0..<20 {
                group.addTask {
                    let path = index % 2 == 0 ? "health" : "auth/status"
                    let (data, response) = try await URLSession.shared.data(from: Tunnel.origin.appending(path: path))
                    precondition((response as? HTTPURLResponse)?.statusCode == 200)
                    let json = try JSONSerialization.jsonObject(with: data)
                    precondition(json is [String: Any])
                }
            }
            try await group.waitForAll()
        }

        NSLog("Die ganze Oberfläche, so wie die Web-Ansicht sie lädt")
        let page = try await String(decoding: URLSession.shared.data(from: Tunnel.origin).0, as: UTF8.self)
        let files = page.matches(of: #/"(/assets/[^"]+)"/#).map { String($0.1) }
        precondition(files.count > 3, page)
        try await withThrowingTaskGroup(of: Void.self) { group in
            for file in files {
                group.addTask {
                    let (data, response) = try await URLSession.shared.data(from: Tunnel.origin.appending(path: file))
                    precondition((response as? HTTPURLResponse)?.statusCode == 200 && !data.isEmpty, file)
                }
            }
            try await group.waitForAll()
        }

        NSLog("Anfrage, größer als das Fenster")
        // Eine Anfrage, die größer ist als das Fenster: Der Core lehnt sie ab, der Tunnel hält.
        var large = URLRequest(url: Tunnel.origin.appending(path: "auth/login"))
        large.httpMethod = "POST"
        large.setValue("application/json", forHTTPHeaderField: "content-type")
        _ = try? await URLSession.shared.upload(for: large, from: Data(count: 1_000_000))
        NSLog("Neue Anfrage nach der großen")
        let (_, response) = try await URLSession.shared.data(from: Tunnel.origin.appending(path: "health"))
        precondition((response as? HTTPURLResponse)?.statusCode == 200)
        tunnel.stop()
        print("Tunnel in Ordnung: \(pairing.address)")
    }
}
