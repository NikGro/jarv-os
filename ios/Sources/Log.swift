import Foundation
import os

/// Das Protokoll der App, für die Systemkonsole und für einen Fehlerbericht. Es liegt in einer
/// Datei, damit es auch da ist, nachdem man die App hart beendet hat. Adressen und Inhalte gehören
/// nicht hinein: Ein Bericht ist öffentlich.
enum Log {
    private static let limit = 200
    private static let logger = Logger(subsystem: "org.jarvos.app", category: "App")
    private static let queue = DispatchQueue(label: "org.jarvos.log")
    private static let file = URL.cachesDirectory.appending(path: "protokoll.txt")

    static func note(_ text: String) {
        logger.notice("\(text, privacy: .public)")
        let line = "\(Date.now.ISO8601Format()) App: \(text)"
        queue.async {
            let lines = (stored() + [line]).suffix(limit)
            try? lines.joined(separator: "\n").write(to: file, atomically: true, encoding: .utf8)
        }
    }

    /// Art und Nummer eines Fehlers. Sein voller Text enthielte die Adresse des Geräts.
    static func name(_ error: Error) -> String {
        let error = error as NSError
        return "\(error.domain) \(error.code)"
    }

    static func lines() -> [String] { queue.sync { stored() } }

    private static func stored() -> [String] {
        ((try? String(contentsOf: file, encoding: .utf8)) ?? "").split(separator: "\n").map(String.init)
    }
}
