    /// Kurzbefehl auf dem App-Symbol (langes Drücken): läuft als Link, die Seite öffnet dann den Bereich.
    private func oeffneKurzbefehl(_ k: UIApplicationShortcutItem?) {
        guard let s = k?.userInfo?["url"] as? String, let url = URL(string: s) else { return }
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
    }

    /// Nur im Prüfbau: `simctl launch … -startlink <Link>` öffnet einen Link, ohne dass jemand „Öffnen“ antippen muss.
    private func pruefLink() {
        #if DEBUG
        if let s = UserDefaults.standard.string(forKey: "startlink"), let url = URL(string: s) {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
        }
        #endif
    }

    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        oeffneKurzbefehl(shortcutItem)
        completionHandler(true)
    }

