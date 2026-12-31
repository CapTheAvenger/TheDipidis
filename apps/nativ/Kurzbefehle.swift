    /// Kurzbefehl auf dem App-Symbol (langes Drücken): läuft als Link, die Seite öffnet dann den Bereich.
    private func oeffneKurzbefehl(_ k: UIApplicationShortcutItem?) {
        guard let s = k?.userInfo?["url"] as? String, let url = URL(string: s) else { return }
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
    }

    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        oeffneKurzbefehl(shortcutItem)
        completionHandler(true)
    }

