import UIKit
import Intents

enum ShareContact {
    static func sent(to name: String) {
        guard let png = CreaturePicture.load()?.pngData() else { return }
        let person = INPerson(personHandle: INPersonHandle(value: "jarvos", type: .unknown),
            nameComponents: nil, displayName: name, image: INImage(imageData: png),
            contactIdentifier: nil, customIdentifier: "jarvos")
        let intent = INSendMessageIntent(recipients: [person], outgoingMessageType: .outgoingMessageText,
            content: nil, speakableGroupName: nil, conversationIdentifier: "jarvos",
            serviceName: "Jarv-OS", sender: nil, attachments: nil)
        let interaction = INInteraction(intent: intent, response: nil)
        interaction.direction = .outgoing
        interaction.donate(completion: nil)
    }

    static func clear() {
        INInteraction.deleteAll(completion: nil)
        if let folder = ShareDraft.folder { try? FileManager.default.removeItem(at: folder) }
    }
}
