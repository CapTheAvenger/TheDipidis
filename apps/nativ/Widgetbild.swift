#if DEBUG
        // Prüfbild: zeigt das Widget in beiden Größen mit den echten Daten (`simctl launch … -widgetbild 1`)
        if UserDefaults.standard.bool(forKey: "widgetbild") {
            Task { @MainActor in
                let e = Eintrag(date: Date(), stand: await Quelle.hole().stand)
                let h = UIHostingController(rootView: VStack(spacing: 24) {
                    WidgetAnsicht(eintrag: e, breit: false).padding(16).frame(width: 170, height: 170).background(widgetGrund).cornerRadius(22)
                    WidgetAnsicht(eintrag: e, breit: true).padding(16).frame(width: 364, height: 170).background(widgetGrund).cornerRadius(22)
                    ScanAnsicht(rund: false).padding(16).frame(width: 170, height: 170).background(widgetGrund).cornerRadius(22)
                }.frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.gray))
                h.modalPresentationStyle = .fullScreen
                self.present(h, animated: false)
            }
            return
        }
        #endif
