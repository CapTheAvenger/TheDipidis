# Apps: The Dipidis und TCG Showdown

Zwei eigenständige Apps, beide schlanke Hüllen (Capacitor 8.7.2) um die Seite: **The Dipidis** (iPhone) lädt `thedipidis.app`, **TCG Showdown** (iPhone, Android) lädt `thedipidis.app/showdown/`. Ein neuer Stand der Seite ist damit sofort in der App, ohne neue Installation. Neu bauen muss man nur, wenn sich `apps/` ändert.

| Datei | wozu |
| --- | --- |
| `bauen.mjs` | erzeugt das iPhone- bzw. Android-Projekt aus der Capacitor-Vorlage und trägt unsere Änderungen ein |
| `<app>/capacitor.config.json`, `<app>/www/` | Einstellungen und die Seite „Keine Verbindung“ |
| `nativ/` | eigener Swift-Code (Drucken, Kurzbefehle, Rand), Prüfschlüssel für Android |
| `symbole/` | App-Symbole und Startbilder, gezeichnet von `zeichnen.cjs` |
| `../js/app-bruecke.js` | alles, was die Seite nur in der App tut; im Browser wirkungslos |
| `../app-login.html` | Google-Anmeldung für die Apps über den Browser |

**Bau:** Ablauf `apps-bauen.yml`. Von `main` landen die Dateien in der Veröffentlichung `apps`, Bilder aus Simulator und Emulator auf dem Zweig `app-bilder`.

**Unterschrift:** Die iPhone-Dateien sind nicht unterschrieben, das macht Sideloadly mit der eigenen Apple-ID (kostenlos, 7 Tage gültig, höchstens 3 Apps je iPhone). Die APK trägt den Prüfschlüssel `nativ/test.keystore` mit dem öffentlich bekannten Android-Standardpasswort. Er ist kein Geheimnis: Er hält neue Fassungen über alte installierbar, beweist aber nicht, von wem eine Datei stammt; auch `.well-known/assetlinks.json` würde eine fremde APK mit derselben Kennung anerkennen. APKs deshalb nur von der eigenen Seite laden, und für den Play Store braucht es einen eigenen, geheimen Schlüssel.

**Ohne Apple-Entwicklerkonto geht nicht:** Mitteilungen vom Server, Einladungslinks, die direkt die App öffnen (Universal Links), TestFlight und App Store.
