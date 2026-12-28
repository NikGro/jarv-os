import Foundation

/// Der Zeitpunkt des Verlassens gilt auch, wenn der Tunnel erst viel später wieder steht.
/// Ein teilweise abgearbeiteter Abruf darf nach einer Unterbrechung fortgesetzt werden.
struct NewsProgress: Codable {
    private(set) var cursor: String
    private(set) var accepted = Set<String>()

    init(since date: Date) {
        let clock = ISO8601DateFormatter()
        clock.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        cursor = clock.string(from: date) + "~*"
    }

    mutating func confirm(_ id: String) {
        accepted.insert(id)
    }

    mutating func finish(_ next: String) {
        cursor = next
        accepted.removeAll()
    }
}
