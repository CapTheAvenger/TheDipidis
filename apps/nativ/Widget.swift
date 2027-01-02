import SwiftUI
import WidgetKit

/// Startbildschirm-Widget von The Dipidis (TS-53): nächstes Major und die Top-Decks unserer Prognose. Holt sich beides
/// selbst von thedipidis.app; ohne Netz bleibt der letzte Stand stehen. Diese Datei steckt auch in der App (Prüfbild).
struct Termin: Codable { let datum: String; let bis: String; let ort: String; let art: String; let land: String }
struct TopDeck: Codable { let name: String; let anteil: Double }
struct Stand: Codable { var termine: [Termin]; var decks: [TopDeck]; var vom: String }

struct Eintrag: TimelineEntry { let date: Date; let stand: Stand? }

/// Kalendertage in der Zeitzone des Geräts, sonst steht westlich von uns der Vortag da
let tagFormat: DateFormatter = { let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.calendar = Calendar(identifier: .gregorian); f.dateFormat = "yyyy-MM-dd"; return f }()

enum Quelle {
    static let speicher = "widget-stand"
    static func gemerkt() -> Stand? { UserDefaults.standard.data(forKey: speicher).flatMap { try? JSONDecoder().decode(Stand.self, from: $0) } }
    static func json(_ name: String) async -> [String: Any]? {
        guard let u = URL(string: "https://thedipidis.app/data/\(name).json"), let (d, a) = try? await URLSession.shared.data(from: u), (a as? HTTPURLResponse)?.statusCode == 200 else { return nil }
        return (try? JSONSerialization.jsonObject(with: d)) as? [String: Any]
    }
    static func hole() async -> (stand: Stand?, frisch: Bool) {
        var frisch = false
        var s = gemerkt() ?? Stand(termine: [], decks: [], vom: "")
        if let t = await json("major_termine"), let liste = t["termine"] as? [[String: Any]] {
            s.termine = liste.compactMap { guard let d = $0["datum"] as? String, let o = $0["ort"] as? String, let a = $0["art"] as? String else { return nil }; return Termin(datum: d, bis: $0["bis"] as? String ?? d, ort: o, art: a, land: $0["land"] as? String ?? "") }
        }
        if let p = await json("meta_prognose"), let liste = p["prognose"] as? [[String: Any]] {
            s.decks = liste.compactMap { guard let n = $0["archetyp_name"] as? String, let a = ($0["prognose"] as? NSNumber)?.doubleValue else { return nil }; return TopDeck(name: n, anteil: a) }.sorted { $0.anteil > $1.anteil }.prefix(5).map { $0 }
            frisch = true
            s.vom = String(((p["_meta"] as? [String: Any])?["erzeugt_am"] as? String ?? "").prefix(10))
        }
        guard !s.termine.isEmpty || !s.decks.isEmpty else { return (nil, false) }
        if let d = try? JSONEncoder().encode(s) { UserDefaults.standard.set(d, forKey: speicher) }
        return (s, frisch)
    }
}

struct Anbieter: TimelineProvider {
    func placeholder(in context: Context) -> Eintrag { Eintrag(date: Date(), stand: nil) }
    func getSnapshot(in context: Context, completion: @escaping (Eintrag) -> Void) { completion(Eintrag(date: Date(), stand: Quelle.gemerkt())) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Eintrag>) -> Void) {
        Task {
            let (s, frisch) = await Quelle.hole(), jetzt = Date(), morgen = Calendar.current.startOfDay(for: jetzt).addingTimeInterval(86400 + 60)
            // Um Mitternacht zählt „in n Tagen“ weiter; neue Daten alle sechs Stunden, ohne Antwort in einer Stunde
            completion(Timeline(entries: [Eintrag(date: jetzt, stand: s), Eintrag(date: morgen, stand: s)], policy: .after(jetzt.addingTimeInterval(!frisch ? 3600 : 21600))))
        }
    }
}

struct WidgetAnsicht: View {
    let eintrag: Eintrag
    let breit: Bool
    let gelb = Color(red: 1, green: 203 / 255, blue: 5 / 255)
    private var de: Bool { Locale.preferredLanguages.first?.hasPrefix("de") ?? true }
    private var naechste: [Termin] {
        let heute = tagFormat.string(from: eintrag.date)
        // Ein Major steht bis zum Turniersonntag da
        let offen = (eintrag.stand?.termine ?? []).filter { $0.bis >= heute }.sorted { $0.datum < $1.datum }
        return offen.filter { $0.datum == offen.first?.datum }
    }
    private func wann(_ t: Termin) -> String {
        guard let d = tagFormat.date(from: t.datum) else { return t.datum }
        let n = Calendar.current.dateComponents([.day], from: Calendar.current.startOfDay(for: eintrag.date), to: d).day ?? 0
        let f = DateFormatter(); f.locale = Locale(identifier: de ? "de_DE" : "en_GB"); f.setLocalizedDateFormatFromTemplate("d MMM")
        return f.string(from: d) + (n > 1 ? (de ? " · in \(n) Tagen" : " · in \(n) days") : n == 1 ? (de ? " · morgen" : " · tomorrow") : (de ? " · läuft" : " · live"))
    }
    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            VStack(alignment: .leading, spacing: 3) {
                Text(de ? "Nächstes Major" : "Next major").font(.caption2).foregroundColor(.white.opacity(0.7))
                if let t = naechste.first {
                    ForEach(Array(naechste.prefix(2).enumerated()), id: \.offset) { _, x in Text(x.ort).font(.headline).foregroundColor(.white).lineLimit(1).minimumScaleFactor(0.7) }
                    if naechste.count > 2 { Text(de ? "und \(naechste.count - 2) mehr" : "and \(naechste.count - 2) more").font(.caption2).foregroundColor(.white.opacity(0.7)) }
                    Text(wann(t)).font(.caption).foregroundColor(gelb).lineLimit(2)
                } else { Text(de ? "Kein Termin" : "No date").font(.subheadline).foregroundColor(.white) }
                Spacer(minLength: 0)
                if !breit { ForEach(eintrag.stand?.decks.prefix(2) ?? [], id: \.name) { zeile($0) } }
            }.frame(maxWidth: .infinity, alignment: .leading)
            if breit {
                VStack(alignment: .leading, spacing: 4) {
                    Text(de ? "Top-Decks (Prognose)" : "Top decks (forecast)").font(.caption2).foregroundColor(.white.opacity(0.7))
                    ForEach(eintrag.stand?.decks ?? [], id: \.name) { zeile($0) }
                    Spacer(minLength: 0)
                }.frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
    private func zeile(_ d: TopDeck) -> some View {
        HStack(spacing: 4) {
            Text(d.name).font(.caption).foregroundColor(.white).lineLimit(1).minimumScaleFactor(0.8)
            Spacer(minLength: 2)
            Text(String(format: "%.1f %%", locale: Locale(identifier: de ? "de_DE" : "en_GB"), d.anteil)).font(.caption).monospacedDigit().foregroundColor(gelb)
        }
    }
}
let widgetGrund = Color(red: 20 / 255, green: 20 / 255, blue: 43 / 255)

/// Widget „Karte scannen“ (FE-157). scan=1 versteht js/app-bruecke.js
let scanLink = "thedipidis://open?p=%2F%23cards&scan=1"
struct ScanAnsicht: View {
    let rund: Bool
    private var de: Bool { Locale.preferredLanguages.first?.hasPrefix("de") ?? true }
    var body: some View {
        if rund { Image(systemName: "camera.viewfinder").font(.system(size: 26)).accessibilityLabel(de ? "Karte scannen" : "Scan a card") } else {
            VStack(spacing: 10) {
                Image(systemName: "camera.viewfinder").font(.system(size: 54, weight: .light)).foregroundColor(Color(red: 1, green: 203 / 255, blue: 5 / 255))
                Text(de ? "Karte scannen" : "Scan a card").font(.headline).foregroundColor(.white).lineLimit(1).minimumScaleFactor(0.7)
            }.frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}
