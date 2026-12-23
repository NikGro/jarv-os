import UIKit
import UserNotifications
import WebKit

/// Meldet, was Jarv schreibt, während die App nicht offen ist. Ohne Apple-Entwicklerkonto gibt es
/// keine Pushes, deshalb sieht die App selbst nach (`core/src/news-http.ts`): kurz nach dem
/// Verlassen alle paar Sekunden, danach nur, wenn iOS sie im Hintergrund weckt.
@MainActor
final class News: NSObject, UNUserNotificationCenterDelegate {
    /// Unter diesem Namen weckt iOS die App (`BGTaskSchedulerPermittedIdentifiers`).
    static let refreshTask = "org.jarvos.app.news"
    private static let cursorKey = "news"
    private static let interval: Duration = .seconds(3)

    /// Öffnet das Gespräch zu einer angetippten Mitteilung.
    var onOpen: ((_ conversation: String, _ message: String) -> Void)?
    private var watching: Task<Void, Never>?

    private struct Answer: Decodable {
        struct Message: Decodable {
            let id: String
            let conversationId: String
            let text: String
        }
        let name: String
        let messages: [Message]
        let cursor: String
    }

    /// Ob die App Mitteilungen zeigen darf, in den Worten der Oberfläche.
    static func permission(asking: Bool) async -> String {
        let center = UNUserNotificationCenter.current()
        if asking { _ = try? await center.requestAuthorization(options: [.alert, .sound]) }
        switch await center.notificationSettings().authorizationStatus {
        case .notDetermined: return "ask"
        case .denied: return "denied"
        default: return "granted"
        }
    }

    /// Die App verschwindet: Solange iOS sie noch laufen lässt, sieht sie weiter nach.
    func leave() {
        // Bis hierher hat die Person alles gesehen.
        UserDefaults.standard.removeObject(forKey: Self.cursorKey)
        watching?.cancel()
        let application = UIApplication.shared
        var time = UIBackgroundTaskIdentifier.invalid
        let end = {
            application.endBackgroundTask(time)
            time = .invalid
        }
        time = application.beginBackgroundTask { [weak self] in
            self?.watching?.cancel()
            end()
        }
        watching = Task {
            while !Task.isCancelled {
                await check()
                try? await Task.sleep(for: Self.interval)
            }
            end()
        }
    }

    /// Die Person ist wieder da; im Chat sieht sie alles selbst.
    func enter() {
        watching?.cancel()
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }

    /// Fragt einmal nach und meldet Neues. Gelingt es nicht, holt der nächste Versuch es nach.
    @discardableResult
    func check() async -> Bool {
        let defaults = UserDefaults.standard
        let cookies = await WKWebsiteDataStore.default().httpCookieStore.allCookies()
            .filter { $0.domain == Tunnel.origin.host() }
        guard !cookies.isEmpty else { return false }
        var address = Tunnel.origin.appending(path: "news")
        if let cursor = defaults.string(forKey: Self.cursorKey) {
            address.append(queryItems: [URLQueryItem(name: "cursor", value: cursor)])
        }
        var request = URLRequest(url: address, timeoutInterval: 10)
        request.httpShouldHandleCookies = false
        request.allHTTPHeaderFields = HTTPCookie.requestHeaderFields(with: cookies)
        guard let (data, _) = try? await URLSession.shared.data(for: request),
            let answer = try? JSONDecoder().decode(Answer.self, from: data), !Task.isCancelled
        else { return false }
        defaults.set(answer.cursor, forKey: Self.cursorKey)
        for message in answer.messages {
            let content = UNMutableNotificationContent()
            content.title = answer.name
            content.body = message.text
            content.sound = .default
            content.threadIdentifier = message.conversationId
            content.userInfo = ["conversation": message.conversationId]
            try? await UNUserNotificationCenter.current().add(
                UNNotificationRequest(identifier: message.id, content: content, trigger: nil))
        }
        return true
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let request = response.notification.request
        let conversation = request.content.userInfo["conversation"] as? String
        // iOS will die Antwort im Hauptthread; die Fassung mit `async` gäbe sie von woanders.
        DispatchQueue.main.async {
            if let conversation { self.onOpen?(conversation, request.identifier) }
            completionHandler()
        }
    }
}
