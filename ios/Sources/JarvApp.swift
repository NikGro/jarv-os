import SwiftUI
import WebKit

@main
struct JarvApp: App {
    @StateObject private var model = AppModel()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            RootView(model: model)
                .onOpenURL { model.proposed = Pairing(link: $0) }
                .onChange(of: phase) { if phase == .active { model.tunnel?.wake() } }
        }
    }
}

/// Das gekoppelte Gerät und der Zustand der Verbindung.
@MainActor
final class AppModel: ObservableObject {
    private static let key = "pairing"

    @Published private(set) var status: Tunnel.Status = .connecting
    @Published private(set) var pairing: Pairing?
    /// Ein geöffneter Kopplungs-Link, der noch auf ein Ja wartet.
    @Published var proposed: Pairing?
    private(set) var tunnel: Tunnel?

    init() {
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

    private func disconnect() {
        tunnel?.stop()
        tunnel = nil
        pairing = nil
    }

    private func connect(_ pairing: Pairing) {
        status = .connecting
        self.pairing = pairing
        let tunnel = Tunnel(pairing: pairing) { [weak self] status in
            Task { @MainActor in self?.status = status }
        }
        self.tunnel = tunnel
        tunnel.wake()
    }
}

struct RootView: View {
    @ObservedObject var model: AppModel
    /// Ob die Oberfläche schon einmal stand; danach kümmert sie sich selbst um Unterbrechungen.
    @State private var loaded = false

    var body: some View {
        ZStack {
            Color("LaunchBackground").ignoresSafeArea()
            if model.pairing == nil {
                SetupView(model: model)
            } else {
                if loaded || model.status == .ready {
                    WebView().ignoresSafeArea().onAppear { loaded = true }
                } else {
                    ConnectingView(model: model)
                }
            }
        }
        .onChange(of: model.pairing) { loaded = false }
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

private struct SetupView: View {
    let model: AppModel

    var body: some View {
        VStack(spacing: 20) {
            Image("Logo").resizable().scaledToFit().frame(width: 96).clipShape(RoundedRectangle(cornerRadius: 22))
            Text("setup.title").font(.title2.bold())
            Text("setup.hint").foregroundStyle(.secondary)
            PasteButton(payloadType: String.self) { texts in
                let pairing = texts.first
                    .flatMap { URL(string: $0.trimmingCharacters(in: .whitespacesAndNewlines)) }
                    .flatMap(Pairing.init(link:))
                Task { @MainActor in model.proposed = pairing }
            }
            .buttonBorderShape(.capsule)
        }
        .multilineTextAlignment(.center)
        .padding(32)
        .frame(maxWidth: 440)
    }
}

private struct ConnectingView: View {
    @ObservedObject var model: AppModel

    var body: some View {
        VStack(spacing: 20) {
            ProgressView().controlSize(.large)
            if model.status == .unreachable {
                Text("unreachable").foregroundStyle(.secondary).multilineTextAlignment(.center)
                Button("unpair") { model.unpair() }
            }
        }
        .padding(32)
    }
}
