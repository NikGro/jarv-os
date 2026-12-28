import UIKit
import UniformTypeIdentifiers

final class ShareViewController: UIViewController {
    private var started = false

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !started else { return }
        started = true
        let dialog = UIAlertController(title: "Mit Jarv-OS teilen?",
            message: "Öffne danach Jarv-OS und übernimm den Inhalt innerhalb einer Stunde in deinen Chat. Erst dort entscheidest du, was du sendest.",
            preferredStyle: .alert)
        dialog.addAction(UIAlertAction(title: "Abbrechen", style: .cancel) { _ in self.cancel() })
        dialog.addAction(UIAlertAction(title: "Bereitstellen", style: .default) { _ in
            Task { await self.save() }
        })
        present(dialog, animated: true)
    }

    private func cancel() {
        extensionContext?.cancelRequest(withError: CocoaError(.userCancelled))
    }

    private func save() async {
        do {
            let inputs = extensionContext?.inputItems as? [NSExtensionItem] ?? []
            let items = inputs.flatMap { $0.attachments ?? [] }
            guard items.count <= 5 else { throw CocoaError(.fileReadTooLarge) }
            var draft = ShareDraft()
            var remaining = ShareDraft.limit
            for item in items {
                if item.hasItemConformingToTypeIdentifier(UTType.url.identifier),
                    !item.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier),
                    let url = try await item.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) as? URL,
                    ["https", "http"].contains(url.scheme ?? "") {
                    draft.text += url.absoluteString + "\n"
                } else if item.hasItemConformingToTypeIdentifier(UTType.plainText.identifier),
                    item.suggestedName == nil,
                    let text = try await item.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) as? String {
                    draft.text += text + "\n"
                } else {
                    let file = try await attachment(item, limit: remaining)
                    remaining -= file.data.count
                    draft.files.append(file)
                }
            }
            draft.text = draft.text.trimmingCharacters(in: .whitespacesAndNewlines)
            try draft.save()
            extensionContext?.completeRequest(returningItems: nil)
        } catch {
            let dialog = UIAlertController(title: "Teilen fehlgeschlagen",
                message: ShareDraft.folder == nil ? "Die gemeinsame App-Gruppe fehlt. Prüfe die Signierung in SideStore." :
                    "Wähle Text, einen Weblink oder bis zu fünf Dateien mit insgesamt höchstens 10 MB.",
                preferredStyle: .alert)
            dialog.addAction(UIAlertAction(title: "OK", style: .default) { _ in self.cancel() })
            present(dialog, animated: true)
        }
    }

    // Die temporäre URL ist nur während des Callbacks gültig.
    private func attachment(_ item: NSItemProvider, limit: Int) async throws -> ShareDraft.Attachment {
        guard let type = item.registeredTypeIdentifiers.first(where: {
            guard let kind = UTType($0) else { return false }
            return kind.conforms(to: .data) && !kind.conforms(to: .url)
        }) else { throw CocoaError(.fileReadUnsupportedScheme) }
        return try await withCheckedThrowingContinuation { continuation in
            item.loadFileRepresentation(forTypeIdentifier: type) { url, error in
                do {
                    if let error { throw error }
                    guard let url else { throw CocoaError(.fileNoSuchFile) }
                    let handle = try FileHandle(forReadingFrom: url)
                    defer { try? handle.close() }
                    guard let data = try handle.read(upToCount: limit + 1), data.count <= limit,
                        try handle.seekToEnd() == UInt64(data.count) else { throw CocoaError(.fileReadTooLarge) }
                    continuation.resume(returning: .init(name: url.lastPathComponent, data: data))
                } catch { continuation.resume(throwing: error) }
            }
        }
    }
}
