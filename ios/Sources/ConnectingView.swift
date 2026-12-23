import SwiftUI

/// Steht vor der Oberfläche, bis die Seite wirklich da ist. Dauert es, sagt sie, woran es liegt;
/// im Hintergrund versucht die App es weiter, und sobald es klappt, verschwindet sie von selbst.
struct ConnectingView: View {
    let status: Tunnel.Status
    let retry: () -> Void
    let unpair: () -> Void

    var body: some View {
        VStack(spacing: 28) {
            BreathingCreature()
            VStack(spacing: 8) {
                if case .failed(let reason) = status {
                    Text(reason.title).font(.title3.bold())
                    Text(reason.hint).foregroundStyle(.secondary)
                } else {
                    Text("connecting").foregroundStyle(.secondary)
                }
            }
            .multilineTextAlignment(.center)
            if case .failed(let reason) = status {
                VStack(spacing: 12) {
                    if reason == .pairing {
                        Button("unpair", action: unpair).buttonStyle(.borderedProminent)
                        Button("retry", action: retry)
                    } else {
                        Button("retry", action: retry).buttonStyle(.borderedProminent)
                        if reason != .offline { Button("unpair", action: unpair) }
                    }
                }
                .buttonBorderShape(.capsule)
                .controlSize(.large)
            }
        }
        .padding(32)
        .frame(maxWidth: 440)
        .animation(.easeInOut(duration: 0.3), value: status)
    }
}

/// Ein kleines Wesen, das ruhig atmet.
private struct BreathingCreature: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var inhaled = false

    var body: some View {
        Circle()
            .fill(Color.accentColor.gradient)
            .frame(width: 88, height: 88)
            .overlay {
                HStack(spacing: 14) {
                    ForEach(0..<2, id: \.self) { _ in
                        Capsule().fill(.black.opacity(0.75)).frame(width: 9, height: 16)
                    }
                }
            }
            .scaleEffect(inhaled ? 1.06 : 0.96)
            .animation(reduceMotion ? nil : .easeInOut(duration: 1.6).repeatForever(), value: inhaled)
            .onAppear { inhaled = !reduceMotion }
            .accessibilityHidden(true)
    }
}

extension Tunnel.Reason {
    fileprivate var title: LocalizedStringKey {
        switch self {
        case .offline: "reason.offline"
        case .server: "reason.server"
        case .device: "reason.device"
        case .pairing: "reason.pairing"
        }
    }

    fileprivate var hint: LocalizedStringKey {
        switch self {
        case .offline: "reason.offline.hint"
        case .server: "reason.server.hint"
        case .device: "reason.device.hint"
        case .pairing: "reason.pairing.hint"
        }
    }
}
