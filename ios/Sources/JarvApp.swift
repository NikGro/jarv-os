import BackgroundTasks
import SwiftUI
import UserNotifications
import WebKit

@main
struct JarvApp: App {
    @StateObject private var model: AppModel
    @Environment(\.scenePhase) private var phase

    init() {
        // Gleich hier, denn eine angetippte Mitteilung kann die App erst starten.
        Log.note("App gestartet")
        let model = AppModel()
        _model = StateObject(wrappedValue: model)
    }

    var body: some Scene {
        WindowGroup {
            RootView(model: model)
                .onOpenURL { model.proposed = Pairing(link: $0) }
                .onChange(of: phase) {
                    switch phase {
                    case .active: model.enter()
                    case .background: model.leave()
                    default: break
                    }
                }
        }
        .backgroundTask(.appRefresh(News.refreshTask)) { await model.refresh() }
    }
}

/// Das gekoppelte Gerät, seine Oberfläche und der Zustand der Verbindung.
@MainActor
final class AppModel: ObservableObject {
    private static let key = "pairing"

    @Published private(set) var status: Tunnel.Status = .connecting
    @Published private(set) var pairing: Pairing?
    @Published private(set) var page: Page?
    /// Ein geöffneter Kopplungs-Link, der noch auf ein Ja wartet.
    @Published var proposed: Pairing?
    private var tunnel: Tunnel?
    /// Ob die App seit dem letzten Mal im Hintergrund war.
    private var paused = false
    private let news = News()

    init() {
        UNUserNotificationCenter.current().delegate = news
        news.onOpen = { [weak self] in self?.page?.open(conversation: $0, message: $1) }
        if let link = UserDefaults.standard.url(forKey: Self.key), let saved = Pairing(link: link) {
            connect(saved)
        }
    }

    /// Koppelt die App neu. Die Anmeldung beim bisherigen Gerät geht vorher weg, damit das neue
    /// sie nie zu sehen bekommt.
    func pair(_ pairing: Pairing) async {
        disconnect()
        await WKWebsiteDataStore.default().removeData(
            ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast)
        UserDefaults.standard.set(pairing.link, forKey: Self.key)
        connect(pairing)
    }

    func unpair() {
        disconnect()
        UserDefaults.standard.removeObject(forKey: Self.key)
    }

    func retry() { tunnel?.retry() }

    func enter() {
        Log.note("App im Vordergrund")
        news.enter()
        tunnel?.wake(renewPort: paused)
        paused = false
        page?.resume()
    }

    func leave() {
        Log.note("App im Hintergrund")
        paused = true
        guard pairing != nil else { return }
        news.leave()
        scheduleRefresh()
    }

    /// iOS hat die App im Hintergrund geweckt: einmal nachsehen, sobald die Verbindung steht.
    func refresh() async {
        guard pairing != nil else { return }
        scheduleRefresh()
        tunnel?.wake(renewPort: true)
        for _ in 0..<8 {
            guard !Task.isCancelled else { return }
            if await news.check() { return }
            try? await Task.sleep(for: .seconds(2))
        }
    }

    /// Bittet iOS um den nächsten Blick; wann er kommt, entscheidet iOS.
    private func scheduleRefresh() {
        let request = BGAppRefreshTaskRequest(identifier: News.refreshTask)
        request.earliestBeginDate = .now + 15 * 60
        do {
            try BGTaskScheduler.shared.submit(request)
        } catch {
            Log.note("iOS hat die Hintergrundaktualisierung nicht eingeplant")
        }
    }

    private func disconnect() {
        news.enter()
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: News.refreshTask)
        CreaturePicture.remove()
        ShareContact.clear()
        tunnel?.stop()
        tunnel = nil
        page = nil
        pairing = nil
    }

    private func connect(_ pairing: Pairing) {
        status = .connecting
        self.pairing = pairing
        let page = Page()
        self.page = page
        let tunnel = Tunnel(pairing: pairing) { [weak self] status in
            Task { @MainActor in
                guard let self, self.page === page else { return }
                if status != self.status { Log.note("Verbindung: \(status)") }
                self.status = status
                page.reachable = status == .ready
            }
        }
        self.tunnel = tunnel
        page.onTrouble = { [weak tunnel] in tunnel?.wake(renewPort: true) }
        tunnel.wake()
    }
}

struct RootView: View {
    @ObservedObject var model: AppModel

    var body: some View {
        ZStack {
            Color("LaunchBackground").ignoresSafeArea()
            if let page = model.page {
                DeviceView(model: model, page: page).id(ObjectIdentifier(page))
            } else {
                SetupView(model: model)
            }
        }
        .confirmationDialog(
            "pair.question", isPresented: Binding(get: { model.proposed != nil }, set: { if !$0 { model.proposed = nil } }),
            titleVisibility: .visible, presenting: model.proposed
        ) { proposed in
            Button("pair.confirm") { Task { await model.pair(proposed) } }
            Button("cancel", role: .cancel) {}
        } message: { proposed in
            Text(verbatim: proposed.address)
        }
    }
}

/// Die Oberfläche, sobald sie steht; davor die Ladeansicht.
private struct DeviceView: View {
    @ObservedObject var model: AppModel
    @ObservedObject var page: Page

    var body: some View {
        ZStack {
            PageView(page: page).ignoresSafeArea().opacity(page.loaded ? 1 : 0).allowsHitTesting(page.loaded)
            if !page.loaded {
                ConnectingView(status: model.status, retry: model.retry, unpair: model.unpair).transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.25), value: page.loaded)
    }
}
