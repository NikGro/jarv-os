import Foundation

struct ShareDraft: Codable {
    struct Attachment: Codable {
        let name: String
        let data: Data
    }

    static let limit = 10 * 1024 * 1024
    var id = UUID()
    var created = Date()
    var text = ""
    var files: [Attachment] = []

    var valid: Bool {
        let age = Date().timeIntervalSince(created)
        return (0...3600).contains(age) && text.utf8.count <= 64000 && files.count <= 5
            && (!text.isEmpty || !files.isEmpty)
            && files.allSatisfy { !$0.data.isEmpty && !$0.name.isEmpty && !$0.name.contains("/") }
            && files.reduce(0) { $0 + $1.data.count } <= Self.limit
    }

    // Nur die App und ihre Erweiterung. Keine Zugangsdaten, keine allgemeine Zwischenablage.
    static var folder: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.org.jarvos.app")?
            .appending(path: "Library/Caches/JarvShare", directoryHint: .isDirectory)
    }

    func save() throws {
        guard valid, let folder = Self.folder else { throw CocoaError(.fileWriteNoPermission) }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try JSONEncoder().encode(self).write(to: folder.appending(path: id.uuidString),
            options: [.atomic, .completeFileProtection])
    }

    static func next() -> ShareDraft? {
        guard let folder, let entries = try? FileManager.default.contentsOfDirectory(at: folder,
            includingPropertiesForKeys: [.creationDateKey]) else { return nil }
        var first: ShareDraft?
        for url in entries {
            guard let id = UUID(uuidString: url.lastPathComponent),
                let data = try? Data(contentsOf: url) else { continue }
            guard let item = try? JSONDecoder().decode(Self.self, from: data), item.id == id, item.valid else {
                try? FileManager.default.removeItem(at: url)
                continue
            }
            if first == nil || item.created < first!.created { first = item }
        }
        return first
    }

    static func remove(_ id: UUID) throws {
        guard let folder else { throw CocoaError(.fileNoSuchFile) }
        try FileManager.default.removeItem(at: folder.appending(path: id.uuidString))
    }
}
