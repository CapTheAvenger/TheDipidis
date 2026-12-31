
/// Karte mit der Kamera lesen (FE-154): Die App erkennt nur Text, auf dem Gerät und ohne Netz. Welche Karte das ist,
/// entscheidet die Seite (js/karten-scan.js), damit eine bessere Zuordnung keine neue App braucht.
@objc(KartenScanPlugin)
class KartenScanPlugin: CAPPlugin, CAPBridgedPlugin, DataScannerViewControllerDelegate {
    let identifier = "KartenScanPlugin"
    let jsName = "KartenScan"
    let pluginMethods: [CAPPluginMethod] = ["start", "stopp", "hinweis", "lies"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }
    private var fenster: UIViewController?
    private var zeile: UILabel?
    private var zuletzt = Date.distantPast

    /// Laufende Kamera: meldet alles Gelesene als Ereignis „texte“. live = false, wenn das Gerät das nicht kann.
    @objc func start(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? "", zu = call.getString("schliessen") ?? "Fertig"
        AVCaptureDevice.requestAccess(for: .video) { ok in
            DispatchQueue.main.async {
                guard ok else { call.reject("kamera"); return }
                guard #available(iOS 16.0, *), DataScannerViewController.isSupported, DataScannerViewController.isAvailable else { call.resolve(["live": false]); return }
                guard self.fenster == nil else { call.resolve(["live": true]); return }
                let s = DataScannerViewController(recognizedDataTypes: [.text()], qualityLevel: .accurate, recognizesMultipleItems: true, isHighFrameRateTrackingEnabled: false, isHighlightingEnabled: true)
                s.delegate = self
                s.modalPresentationStyle = .fullScreen
                let l = UILabel()
                l.text = text; l.textColor = .white; l.numberOfLines = 0; l.textAlignment = .center; l.font = .preferredFont(forTextStyle: .headline)
                l.backgroundColor = UIColor(red: 20 / 255, green: 20 / 255, blue: 43 / 255, alpha: 0.85); l.layer.cornerRadius = 12; l.clipsToBounds = true
                let k = UIButton(configuration: .filled(), primaryAction: UIAction(title: zu) { _ in self.schliesse(vonHand: true) })
                k.configuration?.title = zu; k.configuration?.cornerStyle = .capsule; k.configuration?.baseBackgroundColor = UIColor(red: 1, green: 203 / 255, blue: 5 / 255, alpha: 1); k.configuration?.baseForegroundColor = .black
                for v in [l, k] { v.translatesAutoresizingMaskIntoConstraints = false; s.overlayContainerView.addSubview(v) }
                let g = s.overlayContainerView.safeAreaLayoutGuide
                NSLayoutConstraint.activate([
                    l.topAnchor.constraint(equalTo: g.topAnchor, constant: 12), l.leadingAnchor.constraint(equalTo: g.leadingAnchor, constant: 16), l.trailingAnchor.constraint(equalTo: g.trailingAnchor, constant: -16), l.heightAnchor.constraint(greaterThanOrEqualToConstant: 56),
                    k.bottomAnchor.constraint(equalTo: g.bottomAnchor, constant: -16), k.centerXAnchor.constraint(equalTo: g.centerXAnchor), k.heightAnchor.constraint(equalToConstant: 50), k.widthAnchor.constraint(greaterThanOrEqualToConstant: 160)])
                self.zeile = l
                self.fenster = s
                self.bridge?.viewController?.present(s, animated: true) {
                    do { try s.startScanning(); call.resolve(["live": true]) } catch { self.schliesse(vonHand: false); call.reject(error.localizedDescription) }
                }
            }
        }
    }

    @objc func hinweis(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.zeile?.text = call.getString("text") ?? ""; call.resolve() }
    }

    @objc func stopp(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.schliesse(vonHand: false); call.resolve() }
    }

    private func schliesse(vonHand: Bool) {
        if #available(iOS 16.0, *) { (fenster as? DataScannerViewController)?.stopScanning() }
        fenster?.dismiss(animated: true)
        fenster = nil
        zeile = nil
        if vonHand { notifyListeners("zu", data: [:]) }
    }

    @available(iOS 16.0, *) private func melde(_ alle: [RecognizedItem]) {
        guard Date().timeIntervalSince(zuletzt) > 0.25 else { return }
        zuletzt = Date()
        notifyListeners("texte", data: ["texte": alle.compactMap { if case .text(let t) = $0 { return t.transcript } else { return nil } }])
    }
    @available(iOS 16.0, *) func dataScanner(_ s: DataScannerViewController, didAdd neu: [RecognizedItem], allItems: [RecognizedItem]) { melde(allItems) }
    @available(iOS 16.0, *) func dataScanner(_ s: DataScannerViewController, didUpdate neu: [RecognizedItem], allItems: [RecognizedItem]) { melde(allItems) }

    @available(iOS 16.0, *) func dataScanner(_ s: DataScannerViewController, becameUnavailableWithError fehler: DataScannerViewController.ScanningUnavailable) { schliesse(vonHand: true) }

    /// Ein Foto lesen (Geräte ohne laufende Texterkennung).
    @objc func lies(_ call: CAPPluginCall) {
        guard let d = Data(base64Encoded: call.getString("bild") ?? ""), let b = UIImage(data: d)?.cgImage else { call.reject("bild"); return }
        DispatchQueue.global(qos: .userInitiated).async {
            let r = VNRecognizeTextRequest()
            r.recognitionLevel = .accurate; r.usesLanguageCorrection = false; r.recognitionLanguages = ["en-US", "de-DE"]; r.minimumTextHeight = 0.008
            do { try VNImageRequestHandler(cgImage: b).perform([r]) } catch { call.reject(error.localizedDescription); return }
            call.resolve(["texte": (r.results ?? []).compactMap { $0.topCandidates(1).first?.string }])
        }
    }
}
