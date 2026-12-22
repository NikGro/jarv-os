import AVFoundation
import SwiftUI

/// Der erste Bildschirm: den QR-Code des Geräts scannen oder ersatzweise den Link eingeben.
struct SetupView: View {
    let model: AppModel
    @State private var link = ""
    /// Ob das zuletzt Gelesene kein Kopplungs-Link war.
    @State private var isInvalid = false

    var body: some View {
        ScrollView {
            VStack(spacing: 20) {
                Text("setup.title").font(.title.bold())
                Text("setup.hint").foregroundStyle(.secondary)
                CameraView { pair($0) }
                    .frame(width: 280, height: 280)
                    .background(.quaternary)
                    .clipShape(RoundedRectangle(cornerRadius: 28))
                if isInvalid { Text("setup.invalid").foregroundStyle(.red) }
                Text("setup.link").font(.subheadline).foregroundStyle(.secondary).padding(.top, 12)
                HStack {
                    TextField("setup.link.placeholder", text: $link)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .keyboardType(.URL)
                        .submitLabel(.go)
                        .onSubmit { pair(link) }
                        .multilineTextAlignment(.leading)
                    PasteButton(payloadType: String.self) { texts in
                        Task { @MainActor in link = texts.first ?? "" }
                    }
                    .labelStyle(.titleOnly)
                    .buttonBorderShape(.capsule)
                }
                .padding(.leading, 16)
                .padding([.vertical, .trailing], 8)
                .background(.quaternary, in: .capsule)
                Button { pair(link) } label: { Text("pair.confirm").frame(maxWidth: .infinity) }
                    .buttonStyle(.borderedProminent)
                    .buttonBorderShape(.capsule)
                    .controlSize(.large)
                    .disabled(link.isEmpty)
            }
            .multilineTextAlignment(.center)
            .padding(24)
            .frame(maxWidth: 440)
            .frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
        .scrollDismissesKeyboard(.interactively)
        .sensoryFeedback(.error, trigger: isInvalid) { $1 }
    }

    private func pair(_ text: String) {
        let pairing = URL(string: text.trimmingCharacters(in: .whitespacesAndNewlines)).flatMap(Pairing.init(link:))
        isInvalid = pairing == nil
        if let pairing { Task { await model.pair(pairing) } }
    }
}

/// Der Scanner, sobald die Kamera erlaubt ist; sonst der Weg zu den Einstellungen von iOS.
private struct CameraView: View {
    let onCode: (String) -> Void
    @State private var access = AVCaptureDevice.authorizationStatus(for: .video)

    var body: some View {
        switch access {
        case .authorized:
            QrScanner(onCode: onCode).accessibilityLabel("setup.scanner")
        case .notDetermined:
            Color.clear.task {
                _ = await AVCaptureDevice.requestAccess(for: .video)
                access = AVCaptureDevice.authorizationStatus(for: .video)
            }
        default:
            VStack(spacing: 16) {
                Text("setup.camera.denied")
                Button("setup.camera.settings") {
                    UIApplication.shared.open(URL(string: UIApplication.openSettingsURLString)!)
                }
                .buttonStyle(.bordered)
            }
            .padding(24)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}
