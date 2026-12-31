import SwiftUI
import WidgetKit

@main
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
