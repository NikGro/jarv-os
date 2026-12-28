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
    private var generation = 0
    private var checking = false
    private var foreground = false

    private var progress: NewsProgress? {
        get {
            guard let data = UserDefaults.standard.data(forKey: Self.cursorKey) else { return nil }
            return try? JSONDecoder().decode(NewsProgress.self, from: data)
        }
        set {
            let defaults = UserDefaults.standard
            if let value = newValue, let data = try? JSONEncoder().encode(value) {
                defaults.set(data, forKey: Self.cursorKey)
            } else {
                defaults.removeObject(forKey: Self.cursorKey)
            }
        }
    }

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
        if foreground || progress == nil { progress = NewsProgress(since: Date()) }
        foreground = false
        generation += 1
        let cycle = generation
        watching?.cancel()
        let application = UIApplication.shared
        var time = UIBackgroundTaskIdentifier.invalid
        let end = {
            guard time != .invalid else { return }
            application.endBackgroundTask(time)
            time = .invalid
        }
        time = application.beginBackgroundTask { [weak self] in
            if self?.generation == cycle { self?.watching?.cancel() }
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
        foreground = true
        generation += 1
        progress = nil
        watching?.cancel()
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }

    /// Fragt einmal nach und meldet Neues. Gelingt es nicht, holt der nächste Versuch es nach.
    @discardableResult
    func check() async -> Bool {
        guard !checking, !foreground, !Task.isCancelled, var batch = progress else { return false }
        checking = true
        defer { checking = false }
        let cycle = generation
        let cookies = await WKWebsiteDataStore.default().httpCookieStore.allCookies()
            .filter { $0.domain == Tunnel.origin.host() }
        guard !cookies.isEmpty else { return false }
        var address = Tunnel.origin.appending(path: "news")
        address.append(queryItems: [URLQueryItem(name: "cursor", value: batch.cursor)])
        var request = URLRequest(url: address, timeoutInterval: 10)
        request.httpShouldHandleCookies = false
        request.allHTTPHeaderFields = HTTPCookie.requestHeaderFields(with: cookies)
        guard generation == cycle, !Task.isCancelled,
            let (data, response) = try? await URLSession.shared.data(for: request),
            (response as? HTTPURLResponse)?.statusCode == 200,
            let answer = try? JSONDecoder().decode(Answer.self, from: data),
            generation == cycle, !Task.isCancelled
        else { return false }
        for message in answer.messages where !batch.accepted.contains(message.id) {
            guard !Task.isCancelled else { return false }
            let content = UNMutableNotificationContent()
            content.title = answer.name
            content.body = message.text
            content.sound = .default
            content.threadIdentifier = message.conversationId
            content.userInfo = ["conversation": message.conversationId]
            let center = UNUserNotificationCenter.current()
            do {
                try await center.add(
                    UNNotificationRequest(identifier: message.id, content: content, trigger: nil))
            } catch {
                Log.note("Mitteilung nicht angenommen, erneuter Versuch beim nächsten Abruf")
                return false
            }
            guard generation == cycle else {
                center.removeDeliveredNotifications(withIdentifiers: [message.id])
                return false
            }
            batch.confirm(message.id)
            progress = batch
        }
        batch.finish(answer.cursor)
        progress = batch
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
