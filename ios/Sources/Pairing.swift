import Foundation

/// Das gekoppelte Gerät, wie es im Link aus dem QR-Code steht (`packages/tunnel/src/invite.ts`).
struct Pairing: Equatable {
    let link: URL
    /// Mit diesem Schlüssel erkennt die App das echte Gerät.
    let deviceKey: Data
    /// Wo das Gerät zu erreichen ist: zuhause direkt, unterwegs über den Projekt-Server.
    let local: URL?
    let relay: URL?

    init?(link: URL) {
        guard link.scheme == "jarvos", link.host() == "pair",
            let items = URLComponents(url: link, resolvingAgainstBaseURL: false)?.queryItems
        else { return nil }
        let value = { (name: String) in items.first { $0.name == name }?.value }
        guard let key = value("k").flatMap(Data.init(base64Url:)), key.count == 32,
            let id = value("d"), id.range(of: "^[A-Za-z0-9_-]{22}$", options: .regularExpression) != nil
        else { return nil }
        self.link = link
        deviceKey = key
        local = value("l").flatMap { Self.webSocket($0, path: "/tunnel") }
        relay = value("r").flatMap { Self.webSocket($0, path: "/connect/\(id)") }
        if local == nil && relay == nil { return nil }
    }

    /// Der Name, unter dem die App nach dem Koppeln fragt.
    var address: String { (local ?? relay)?.host() ?? "" }

    private static func webSocket(_ address: String, path: String) -> URL? {
        guard var parts = URLComponents(string: address), parts.host?.isEmpty == false, parts.user == nil, parts.password == nil, parts.fragment == nil else { return nil }
        switch parts.scheme {
        case "http":
            guard path == "/tunnel" || ["127.0.0.1", "localhost", "::1", "[::1]"].contains(parts.host ?? "") else { return nil }
            parts.scheme = "ws"
        case "https": parts.scheme = "wss"
        default: return nil
        }
        parts.path = path
        parts.query = nil
        return parts.url
    }
}

extension Data {
    init?(base64Url text: String) {
        let base64 = text.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        self.init(base64Encoded: base64.padding(toLength: (base64.count + 3) / 4 * 4, withPad: "=", startingAt: 0))
    }
}
