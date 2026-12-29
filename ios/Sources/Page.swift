import SwiftUI
import WebKit

/// Die Oberfläche des Geräts. Sie weiß, ob die Seite wirklich steht: iOS verwirft sie im
/// Hintergrund manchmal, und solange das Gerät nicht erreichbar ist, lädt sie nicht.
@MainActor
final class Page: NSObject, ObservableObject {
    @Published private(set) var loaded = false
    /// Entsteht erst, wenn sie gebraucht wird: Das gekoppelte Gerät lädt die App schon, bevor iOS
    /// sie fertig gestartet hat. Die Gesten einer so frühen Webansicht kennt iOS nicht und beendet
    /// die App bei der ersten Berührung.
    private(set) lazy var view = makeView()
    /// Ob die Verbindung zum Gerät steht; erst dann lohnt sich das Laden.
    var reachable = false {
        didSet { if reachable && !oldValue && !loaded { load() } }
    }
    /// Die Seite lädt nicht, obwohl die Verbindung stehen soll.
    var onTrouble: (() -> Void)?
    /// Unterscheidet Ladeversuche, damit nur der jüngste überwacht wird.
    private var attempt = 0
    /// Die Stelle, die nach dem Laden offen sein soll, z. B. aus einer Mitteilung.
    private var place = ""
    private var keyboard: CGFloat = 0
    private var downloads: [WKDownload: URL] = [:]

    private func makeView() -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        // Jarv liest Antworten vor, ohne dass man noch einmal tippt.
        configuration.mediaTypesRequiringUserActionForPlayback = []
        // Daran erkennt die Oberfläche die App und ihre Version (`web/src/app/native.ts`).
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        configuration.userContentController.addUserScript(
            WKUserScript(
                source: "window.jarvApp = { version: '\(version)' }", injectionTime: .atDocumentStart,
                forMainFrameOnly: true))
        configuration.userContentController.addScriptMessageHandler(Bridge(), contentWorld: .page, name: "jarv")
        let view = PlainWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = self
        view.uiDelegate = self
        view.isOpaque = false
        view.backgroundColor = UIColor(named: "LaunchBackground")
        view.scrollView.backgroundColor = view.backgroundColor
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.bounces = false
        view.scrollView.delegate = self
        view.allowsBackForwardNavigationGestures = true
        return view
    }

    private func load() {
        Log.note("Oberfläche lädt")
        var address = URLComponents(url: Tunnel.origin, resolvingAgainstBaseURL: false)!
        if !place.isEmpty { address.fragment = place }
        view.load(URLRequest(url: address.url!, timeoutInterval: 15))
        attempt += 1
        // Bei diesem Wert beginnt WebKit jedes Laden.
        watch(attempt, progress: 0.1)
    }

    /// Kommt das Laden nicht mehr voran, beginnt es neu; von selbst meldet WebKit das nicht immer.
    private func watch(_ current: Int, progress: Double) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in
            guard let self, self.attempt == current, self.reachable, !self.loaded else { return }
            let reached = self.view.estimatedProgress
            if reached > progress { return self.watch(current, progress: reached) }
            Log.note("Oberfläche bleibt beim Laden stehen")
            self.stuck()
        }
    }

    private func stuck() {
        if reachable { onTrouble?() }
        lost(retryAfter: 1)
    }

    /// Die Seite ist leer: Die Ladeansicht übernimmt, bis sie wieder steht.
    private func lost(retryAfter delay: Double = 0) {
        loaded = false
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
            if let self, self.reachable && !self.loaded { self.load() }
        }
    }

    /// Nach einer Pause im Hintergrund: Lud die Seite noch, beginnt sie neu. Sonst: Lebt sie noch,
    /// und stimmt die Höhe der Tastatur?
    func resume() {
        guard loaded else {
            if reachable { load() }
            return
        }
        view.evaluateJavaScript("document.readyState") { [weak self] _, error in
            if error != nil { self?.lost() }
        }
        tellKeyboard()
    }

    /// Öffnet ein Gespräch an einer Nachricht.
    func open(conversation: String, message: String) {
        place = "chat/\(conversation)/\(message)"
        if loaded { goToPlace() }
    }

    private func goToPlace() {
        guard !place.isEmpty else { return }
        view.callAsyncJavaScript("location.hash = place", arguments: ["place": place], in: nil, in: .page)
        place = ""
    }

    func keyboardChanged(to height: CGFloat) {
        // WebKit receives whole CSS pixels. Avoid duplicate bridge calls and disk logging during layout.
        let pixels = max(0, height.rounded())
        guard pixels != keyboard else { return }
        keyboard = pixels
        tellKeyboard()
    }

    private func tellKeyboard() {
        guard loaded else { return }
        view.evaluateJavaScript(
            "window.dispatchEvent(new CustomEvent('jarv:keyboard', { detail: \(Int(keyboard.rounded())) }))")
    }
}

/// Ohne die Leiste mit Pfeilen und „Fertig“ über der Tastatur.
private final class PlainWebView: WKWebView {
    override var inputAccessoryView: UIView? { nil }
}

/// Zeigt die Seite bildschirmfüllend und misst, wie viel davon die Tastatur verdeckt.
struct PageView: UIViewRepresentable {
    let page: Page

    func makeUIView(context: Context) -> UIView {
        let container = UIView()
        let covered = CoveredView { [weak page] in page?.keyboardChanged(to: $0) }
        // Ohne Tastatur endet die Führung am unteren Rand, dann ist nichts verdeckt.
        container.keyboardLayoutGuide.usesBottomSafeArea = false
        for view in [page.view, covered] {
            view.translatesAutoresizingMaskIntoConstraints = false
            container.addSubview(view)
        }
        NSLayoutConstraint.activate([
            page.view.topAnchor.constraint(equalTo: container.topAnchor),
            page.view.bottomAnchor.constraint(equalTo: container.bottomAnchor),
            page.view.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            page.view.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            covered.topAnchor.constraint(equalTo: container.keyboardLayoutGuide.topAnchor),
            covered.bottomAnchor.constraint(equalTo: container.bottomAnchor),
            covered.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            covered.trailingAnchor.constraint(equalTo: container.trailingAnchor),
        ])
        return container
    }

    func updateUIView(_ view: UIView, context: Context) {}
}

/// Unsichtbar und genau so groß wie der verdeckte Teil.
private final class CoveredView: UIView {
    private let onChange: (CGFloat) -> Void

    init(onChange: @escaping (CGFloat) -> Void) {
        self.onChange = onChange
        super.init(frame: .zero)
        isUserInteractionEnabled = false
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("Nur im Code erzeugt") }

    override func layoutSubviews() {
        super.layoutSubviews()
        onChange(bounds.height)
    }
}

/// Beantwortet, worum die Oberfläche die App bittet (`web/src/app/native.ts`).
private final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    func userContentController(
        _ controller: WKUserContentController, didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void
    ) {
        let frame = message.frameInfo
        let source = frame.securityOrigin
        guard Tunnel.trusts(mainFrame: frame.isMainFrame, scheme: source.protocol, host: source.host, port: source.port) else {
            replyHandler(nil, "Diese Seite hat keinen App-Zugriff.")
            return
        }
        let body = message.body as? [String: Any]
        switch body?["type"] as? String {
        case "sent":
            if let name = body?["name"] as? String { ShareContact.sent(to: String(name.prefix(80))) }
            replyHandler(nil, nil)
        case "sharePending":
            replyHandler(ShareDraft.next()?.id.uuidString, nil)
        case "shareRead", "shareDone":
            guard let item = ShareDraft.next(), item.id.uuidString == body?["id"] as? String else {
                replyHandler(nil, "Freigabe abgelaufen.")
                return
            }
            do {
                if body?["type"] as? String == "shareDone" {
                    try ShareDraft.remove(item.id)
                    replyHandler(nil, nil)
                } else {
                    replyHandler(try JSONSerialization.jsonObject(with: JSONEncoder().encode(item)), nil)
                }
            } catch { replyHandler(nil, "Freigabe nicht verfügbar.") }
        case "haptic":
            UISelectionFeedbackGenerator().selectionChanged()
            replyHandler(nil, nil)
        case "creature":
            CreaturePicture.save(body?["image"] as? String ?? "")
            replyHandler(nil, nil)
        case "log":
            replyHandler(Log.lines(), nil)
        case "notifications":
            let action = body?["action"] as? String
            Task { @MainActor in
                if action == "settings", let url = URL(string: UIApplication.openNotificationSettingsURLString) {
                    await UIApplication.shared.open(url)
                }
                replyHandler(await News.permission(asking: action == "request"), nil)
            }
        default:
            replyHandler(nil, "Unbekannte Bitte")
        }
    }
}

extension Page: UIScrollViewDelegate {
    /// Die Seite selbst steht fest. Sonst schöbe iOS sie beim Tippen samt Kopf nach oben.
    func scrollViewDidScroll(_ scrollView: UIScrollView) {
        if scrollView.contentOffset != .zero { scrollView.contentOffset = .zero }
    }
}

extension Page: WKNavigationDelegate, WKUIDelegate {
    private func isOwn(_ url: URL?) -> Bool {
        url?.scheme == Tunnel.origin.scheme && url?.host() == Tunnel.origin.host() && url?.port == Tunnel.origin.port
    }

    // Fremde Seiten und andere Apps (Mail, SideStore) öffnet das System, nie diese Ansicht.
    func webView(
        _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        if action.shouldPerformDownload { return decisionHandler(.download) }
        guard let url = action.request.url, action.targetFrame?.isMainFrame != false, !isOwn(url),
            url.scheme != "about", url.scheme != "blob"
        else { return decisionHandler(.allow) }
        UIApplication.shared.open(url)
        decisionHandler(.cancel)
    }

    func webView(
        _ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        decisionHandler(response.canShowMIMEType ? .allow : .download)
    }

    func webView(
        _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
        for action: WKNavigationAction, windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = action.request.url, isOwn(url) { webView.load(action.request) }
        return nil
    }

    func webView(
        _ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
        initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
        decisionHandler: @escaping (WKPermissionDecision) -> Void
    ) {
        // Nach der Erlaubnis fragt schon iOS selbst.
        let own = Tunnel.trusts(mainFrame: frame.isMainFrame, scheme: origin.protocol, host: origin.host, port: origin.port)
        decisionHandler(own && type == .microphone ? .grant : .deny)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        Log.note("Oberfläche steht")
        loaded = true
        tellKeyboard()
        goToPlace()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(error) }

    private func failed(_ error: Error) {
        let error = error as NSError
        // Kein Fehler: Eine neuere Navigation kam dazwischen, oder daraus wurde ein Download.
        if error.code == NSURLErrorCancelled || error.domain == "WebKitErrorDomain" { return }
        Log.note("Oberfläche lädt nicht: \(Log.name(error))")
        stuck()
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        Log.note("iOS hat die Oberfläche beendet")
        lost()
    }
}

/// Dateien herunterladen und teilen.
extension Page: WKDownloadDelegate {
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(
        _ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
        completionHandler: @escaping (URL?) -> Void
    ) {
        let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let name = (suggestedFilename as NSString).lastPathComponent
        guard !name.isEmpty, name != ".", name != "..", name != "/" else {
            completionHandler(nil)
            return
        }
        let file = folder.appendingPathComponent(name, isDirectory: false)
        downloads[download] = file
        completionHandler(file)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: download),
            let controller = view.window?.rootViewController
        else { return }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 0, height: 0)
        controller.present(sheet, animated: true)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads[download] = nil
    }
}
