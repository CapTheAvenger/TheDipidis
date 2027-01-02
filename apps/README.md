# Apps: The Dipidis und TCG Showdown

Zwei eigenständige Apps, beide schlanke Hüllen (Capacitor 8.7.2) um die Seite: **The Dipidis** (iPhone) lädt `thedipidis.app`, **TCG Showdown** (iPhone, Android) lädt `thedipidis.app/showdown/`. Ein neuer Stand der Seite ist damit sofort in der App, ohne neue Installation. Neu bauen muss man nur, wenn sich `apps/` ändert.

| Datei | wozu |
| --- | --- |
| `bauen.mjs` | erzeugt das iPhone- bzw. Android-Projekt aus der Capacitor-Vorlage und trägt unsere Änderungen ein |
| `<app>/capacitor.config.json`, `<app>/www/` | Einstellungen und die Seite „Keine Verbindung“ |
| `nativ/` | eigener Swift- und Java-Code (Drucken, Kurzbefehle, Rand, Aufnahme, Karte scannen, Widget), Prüfschlüssel für Android |
| `symbole/` | App-Symbole und Startbilder, gezeichnet von `zeichnen.cjs` |
| `../js/app-bruecke.js` | alles, was die Seite nur in der App tut; im Browser wirkungslos |
| `../app-login.html` | Google-Anmeldung für die Apps über den Browser |

**Bau:** Ablauf `apps-bauen.yml`. Von `main` landen die Dateien in der Veröffentlichung `apps`, Bilder aus Simulator und Emulator auf dem Zweig `app-bilder`.

**Unterschrift:** Die iPhone-Dateien sind nicht unterschrieben, das macht Sideloadly mit der eigenen Apple-ID (kostenlos, 7 Tage gültig, höchstens 3 Apps je iPhone). Die APK trägt den Prüfschlüssel `nativ/test.keystore` mit dem öffentlich bekannten Android-Standardpasswort. Er ist kein Geheimnis: Er hält neue Fassungen über alte installierbar, beweist aber nicht, von wem eine Datei stammt; auch `.well-known/assetlinks.json` würde eine fremde APK mit derselben Kennung anerkennen. APKs deshalb nur von der eigenen Seite laden, und für den Play Store braucht es einen eigenen, geheimen Schlüssel.

**Karte scannen (FE-154, nur The Dipidis auf dem iPhone):** `nativ/KartenScan.swift` liest den Text der Karte auf dem Gerät, `js/karten-scan.js` macht daraus Set und Nummer. Gemessen am 31.12.2026 mit Apples Texterkennung an 95 Kartenbildern: gerade und scharf 90 von 95 erkannt, schief, unscharf und dunkel 63 von 95, keine einzige falsch; mit je einer absichtlich falschen Ziffer trafen 63 von 4.194 Lesungen eine andere Karte (`tests/unit/test-karten-scan.js`). An echten Karten vor der Kamera ist es NICHT GEPRÜFT.

**Widget (TS-53):** nächstes Major und die Top-Decks unserer Prognose, auf dem iPhone in The Dipidis (`nativ/Widget.swift`, eigenes Ziel im Projekt, `nativ/widget-ziel.rb`), unter Android in TCG Showdown (`nativ/WidgetAnbieter.java`). Daten: `data/major_termine.json` (`scripts/major_termine.py`) und `data/meta_prognose.json`. In Sideloadly „Remove app extensions“ nicht anhaken, sonst fehlt es; es belegt bei Apple eine zweite App-Kennung.

**Widget „Karte scannen“ (FE-157):** zweites Widget im selben Ziel (`ScanWidget` in `nativ/WidgetStart.swift`), Startbildschirm klein und Sperrbildschirm rund. Es öffnet `thedipidis://open?p=%2F%23cards&scan=1`; `js/app-bruecke.js` merkt sich `scan=1`, `js/karten-scan.js` öffnet die Kamera.

**Ohne Apple-Entwicklerkonto geht nicht:** Mitteilungen vom Server, Einladungslinks, die direkt die App öffnen (Universal Links), TestFlight und App Store.
