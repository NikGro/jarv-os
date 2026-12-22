import AVFoundation
import SwiftUI

/// Das Kamerabild, das QR-Codes erkennt. Einen Code meldet es erst wieder, wenn ein anderer kam.
struct QrScanner: UIViewRepresentable {
    let onCode: (String) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(onCode: onCode) }

    func makeUIView(context: Context) -> Preview {
        let view = Preview()
        view.camera.session = context.coordinator.session
        view.camera.videoGravity = .resizeAspectFill
        context.coordinator.start()
        return view
    }

    func updateUIView(_ view: Preview, context: Context) { context.coordinator.onCode = onCode }

    static func dismantleUIView(_ view: Preview, coordinator: Coordinator) { coordinator.stop() }

    final class Preview: UIView {
        override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
        var camera: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
    }

    final class Coordinator: NSObject, AVCaptureMetadataOutputObjectsDelegate {
        let session = AVCaptureSession()
        var onCode: (String) -> Void
        private let queue = DispatchQueue(label: "org.jarvos.scanner")
        private var last: String?

        init(onCode: @escaping (String) -> Void) { self.onCode = onCode }

        // Starten und Anhalten blockieren, deshalb nie auf dem Hauptthread.
        func start() {
            queue.async { [self] in
                let output = AVCaptureMetadataOutput()
                guard let device = AVCaptureDevice.default(for: .video),
                    let input = try? AVCaptureDeviceInput(device: device),
                    session.canAddInput(input), session.canAddOutput(output)
                else { return }
                session.beginConfiguration()
                session.addInput(input)
                session.addOutput(output)
                output.setMetadataObjectsDelegate(self, queue: .main)
                output.metadataObjectTypes = [.qr]
                session.commitConfiguration()
                session.startRunning()
            }
        }

        func stop() {
            queue.async { [session] in session.stopRunning() }
        }

        func metadataOutput(
            _ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection
        ) {
            guard let code = (objects.first as? AVMetadataMachineReadableCodeObject)?.stringValue, code != last
            else { return }
            last = code
            onCode(code)
        }
    }
}
