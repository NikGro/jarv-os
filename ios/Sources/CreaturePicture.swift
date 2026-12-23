import UIKit

/// Das Bild des eigenen Wesens für die Ladeansicht. Die Oberfläche schickt es, sooft sich sein
/// Aussehen ändert (`web/src/creature/useCreaturePicture.ts`).
enum CreaturePicture {
    private static let file = URL.applicationSupportDirectory.appending(path: "creature.png")

    static func load() -> UIImage? { UIImage(contentsOfFile: file.path()) }

    /// Nimmt eine Data-URL mit einem PNG; alles andere lässt das bisherige Bild stehen.
    static func save(_ address: String) {
        let prefix = "data:image/png;base64,"
        guard address.hasPrefix(prefix), let data = Data(base64Encoded: String(address.dropFirst(prefix.count))),
            UIImage(data: data) != nil
        else { return }
        try? FileManager.default.createDirectory(at: .applicationSupportDirectory, withIntermediateDirectories: true)
        try? data.write(to: file, options: .atomic)
    }

    static func remove() { try? FileManager.default.removeItem(at: file) }
}
