import SwiftUI
import WidgetKit

@main
struct DipidisWidgets: WidgetBundle {
    var body: some Widget { DipidisWidget(); ScanWidget() }
}

/// „Karte scannen“ (FE-157): Tippen öffnet die App gleich mit der Kamera, auf dem Startbildschirm und dem Sperrbildschirm
struct ScanWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "dipidis-scan", provider: ScanAnbieter()) { _ in ScanHuelle() }
            .configurationDisplayName("Karte scannen")
            .description("Öffnet direkt die Kamera für die Kartendatenbank")
            .supportedFamilies([.systemSmall, .accessoryCircular])
    }
}
struct ScanAnbieter: TimelineProvider {
    func placeholder(in context: Context) -> Eintrag { Eintrag(date: Date(), stand: nil) }
    func getSnapshot(in context: Context, completion: @escaping (Eintrag) -> Void) { completion(Eintrag(date: Date(), stand: nil)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Eintrag>) -> Void) { completion(Timeline(entries: [Eintrag(date: Date(), stand: nil)], policy: .never)) }
}
struct ScanHuelle: View {
    @Environment(\.widgetFamily) var groesse
    var body: some View {
        let inhalt = ScanAnsicht(rund: groesse == .accessoryCircular).widgetURL(URL(string: scanLink))
        if #available(iOS 17.0, *) { inhalt.containerBackground(widgetGrund, for: .widget) } else { inhalt.frame(maxWidth: .infinity, maxHeight: .infinity).background(groesse == .accessoryCircular ? Color.clear : widgetGrund) }
    }
}

struct DipidisWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "dipidis-meta", provider: Anbieter()) { Huelle(eintrag: $0) }
            .configurationDisplayName("The Dipidis")
            .description("Nächstes Major und die Top-Decks")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct Huelle: View {
    @Environment(\.widgetFamily) var groesse
    let eintrag: Eintrag
    var body: some View {
        let inhalt = WidgetAnsicht(eintrag: eintrag, breit: groesse == .systemMedium).widgetURL(URL(string: "thedipidis://open?p=%2F%23meta-call"))
        if #available(iOS 17.0, *) { inhalt.containerBackground(widgetGrund, for: .widget) } else { inhalt.padding().frame(maxWidth: .infinity, maxHeight: .infinity).background(widgetGrund) }
    }
}
