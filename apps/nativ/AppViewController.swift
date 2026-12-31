
// ---- Ergänzt von apps/bauen.mjs ----

/// Eigene Ansicht, damit die App ihr Drucken anmelden kann.
class AppViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(DruckenPlugin())
        // Zurückwischen vom Rand wie in Safari; im laufenden Match stört es nicht, Showdown legt dort keine Seiten an.
        webView?.allowsBackForwardNavigationGestures = Bundle.main.bundleIdentifier?.contains("dipidis.dipidis") ?? false
    }
}

/// Druckt fertiges HTML (Proxys): lädt es unsichtbar, wartet auf die Bilder und öffnet das Druckfenster von iOS (auch „Als PDF sichern“).
@objc(DruckenPlugin)
class DruckenPlugin: CAPPlugin, CAPBridgedPlugin, WKNavigationDelegate {
    let identifier = "DruckenPlugin"
    let jsName = "Drucken"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "drucken", returnType: CAPPluginReturnPromise)]
    private var seite: WKWebView?
    private var ruf: CAPPluginCall?

    @objc func drucken(_ call: CAPPluginCall) {
        guard let html = call.getString("html") else { call.reject("html fehlt"); return }
        DispatchQueue.main.async {
            guard self.ruf == nil else { call.reject("Es wird schon gedruckt"); return }
            let w = WKWebView(frame: CGRect(x: -2000, y: 0, width: 794, height: 1123))
            w.navigationDelegate = self
            self.bridge?.viewController?.view.addSubview(w)
            self.seite = w
            self.ruf = call
            w.loadHTMLString(html, baseURL: URL(string: "https://thedipidis.app/"))
        }
    }

    private func fertig(_ fehler: String?) {
        if let f = fehler { ruf?.reject(f) } else { ruf?.resolve() }
        ruf = nil
        seite?.removeFromSuperview()
        seite = nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        let info = UIPrintInfo(dictionary: nil)
        info.outputType = .general
        info.jobName = ruf?.getString("name") ?? "The Dipidis"
        let c = UIPrintInteractionController.shared
        c.printInfo = info
        c.printFormatter = webView.viewPrintFormatter()
        c.present(animated: true) { _, _, fehler in self.fertig(fehler?.localizedDescription) }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { fertig(error.localizedDescription) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { fertig(error.localizedDescription) }
}

/// TCG Showdown rechnet mit der ganzen Bildhöhe: Die Seite bekommt deshalb nur die Fläche zwischen Uhr und Home-Strich.
/// Die Hauptseite kümmert sich selbst um die Ränder und bekommt den ganzen Bildschirm.
class RahmenViewController: UIViewController {
    private let innen = AppViewController()
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 20 / 255, green: 20 / 255, blue: 43 / 255, alpha: 1)
        addChild(innen)
        let v = innen.view!
        v.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(v)
        let r = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([v.topAnchor.constraint(equalTo: r.topAnchor), v.bottomAnchor.constraint(equalTo: r.bottomAnchor), v.leadingAnchor.constraint(equalTo: r.leadingAnchor), v.trailingAnchor.constraint(equalTo: r.trailingAnchor)])
        innen.didMove(toParent: self)
    }
}
