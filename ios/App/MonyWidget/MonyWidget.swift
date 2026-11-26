import SwiftUI
import WidgetKit

// Mony Note home-screen & lock-screen widgets.
// The app writes a ready-to-show summary into the shared App Group (see MonyWidgetsPlugin.swift);
// these widgets only display it, so they use no battery and work while the app is closed.

struct Summary: Decodable {
    struct Safe: Decodable {
        let value: String
        let sub: String
        let tone: String
        let progress: Double
    }
    struct Top: Decodable {
        let emoji: String
        let name: String
        let value: String
        let share: Double
    }
    struct Water: Decodable {
        let text: String
        let pct: Double
        let quick: Int
        let unit: String
    }
    let water: Water?
    let safe: Safe
    let balance: String
    let today: String
    let month: String
    let top: [Top]

    static let sample = Summary(
        water: Water(text: "1.25 L / 2 L", pct: 0.62, quick: 250, unit: "ml"),
        safe: Safe(value: "AED 120", sub: "of AED 150/day · 12d left", tone: "good", progress: 0.8),
        balance: "AED 2,483", today: "AED 30", month: "AED 1,240",
        top: [Top(emoji: "🛒", name: "Groceries", value: "AED 540", share: 0.44), Top(emoji: "🍟", name: "Eating Out", value: "AED 310", share: 0.25), Top(emoji: "🚌", name: "Transport", value: "AED 120", share: 0.1)]
    )
}

struct Entry: TimelineEntry {
    let date: Date
    let s: Summary?
}

struct Provider: TimelineProvider {
    func load() -> Summary? {
        guard let json = UserDefaults(suiteName: "group.com.monynote.app")?.string(forKey: "summary"),
              let data = json.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(Summary.self, from: data)
    }
    func placeholder(in context: Context) -> Entry { Entry(date: Date(), s: .sample) }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(Entry(date: Date(), s: load() ?? .sample))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        // the app refreshes the widget whenever data changes; this is just a safety refresh
        completion(Timeline(entries: [Entry(date: Date(), s: load())], policy: .after(Date().addingTimeInterval(30 * 60))))
    }
}

// ───────── look ─────────
let cardBg = Color(red: 0.11, green: 0.11, blue: 0.12)
let dim = Color.white.opacity(0.6)
func toneColor(_ t: String) -> Color {
    switch t {
    case "bad": return Color(red: 1, green: 0.27, blue: 0.23)
    case "warn": return Color(red: 1, green: 0.62, blue: 0.04)
    default: return Color(red: 0.19, green: 0.82, blue: 0.35)
    }
}

extension View {
    @ViewBuilder func widgetBackground() -> some View {
        if #available(iOSApplicationExtension 17.0, *) {
            containerBackground(for: .widget) { cardBg }
        } else {
            padding().background(cardBg)
        }
    }
}

struct Bar: View {
    let value: Double
    let color: Color
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.white.opacity(0.18))
                Capsule().fill(color).frame(width: max(4, g.size.width * min(1, max(0, value))))
            }
        }
        .frame(height: 6)
    }
}

struct NeedsApp: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("🪙 Mony Note").font(.caption).foregroundColor(dim)
            Spacer()
            Text("Open Mony Note").font(.headline).foregroundColor(.white)
            Text("to show your money here").font(.caption2).foregroundColor(dim)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// ───────── Safe to spend (small + lock screen) ─────────
struct SafeView: View {
    @Environment(\.widgetFamily) var family
    let e: Entry
    var body: some View {
        if let s = e.s {
            switch family {
            case .accessoryInline:
                Text("🪙 \(s.safe.value) left today")
            case .accessoryRectangular:
                VStack(alignment: .leading, spacing: 2) {
                    Text("Safe to spend").font(.caption2)
                    Text(s.safe.value).font(.headline)
                    Text(s.safe.sub).font(.caption2).lineLimit(1)
                }
            default:
                VStack(alignment: .leading, spacing: 6) {
                    Text("🪙 Safe to spend today").font(.caption).foregroundColor(dim)
                    Spacer()
                    Text(s.safe.value).font(.system(size: 24, weight: .bold, design: .rounded)).foregroundColor(toneColor(s.safe.tone)).minimumScaleFactor(0.6).lineLimit(1)
                    Bar(value: s.safe.progress, color: toneColor(s.safe.tone))
                    Text(s.safe.sub).font(.caption2).foregroundColor(dim).lineLimit(2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        } else {
            NeedsApp()
        }
    }
}

// ───────── Summary (medium + large) ─────────
struct Stat: View {
    let label: String
    let value: String
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(label).font(.caption2).foregroundColor(dim)
            Text(value).font(.system(size: 13, weight: .bold, design: .rounded)).foregroundColor(.white).minimumScaleFactor(0.6).lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct SummaryView: View {
    @Environment(\.widgetFamily) var family
    let e: Entry
    var body: some View {
        if let s = e.s {
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text("🪙 Safe to spend today").font(.caption).foregroundColor(dim)
                    Spacer()
                    Link(destination: URL(string: "monynote://add")!) {
                        Image(systemName: "plus")
                            .font(.system(size: 15, weight: .bold))
                            .foregroundColor(.white)
                            .frame(width: 30, height: 30)
                            .background(Circle().fill(Color(red: 0.04, green: 0.52, blue: 1)))
                    }
                }
                Text(s.safe.value).font(.system(size: 24, weight: .bold, design: .rounded)).foregroundColor(toneColor(s.safe.tone)).lineLimit(1).minimumScaleFactor(0.6)
                Bar(value: s.safe.progress, color: toneColor(s.safe.tone))
                Text(s.safe.sub).font(.caption2).foregroundColor(dim).lineLimit(1)
                Spacer(minLength: 2)
                HStack {
                    Stat(label: "Balance", value: s.balance)
                    Stat(label: "Today", value: s.today)
                    Stat(label: "This month", value: s.month)
                }
                if family == .systemLarge {
                    Divider().background(Color.white.opacity(0.15)).padding(.vertical, 4)
                    Text("Top spending this month").font(.caption).foregroundColor(dim)
                    ForEach(Array(s.top.enumerated()), id: \.offset) { _, t in
                        VStack(alignment: .leading, spacing: 3) {
                            HStack {
                                Text("\(t.emoji) \(t.name)").font(.footnote.weight(.semibold)).foregroundColor(.white)
                                Spacer()
                                Text(t.value).font(.footnote.weight(.bold)).foregroundColor(.white)
                            }
                            Bar(value: t.share, color: Color(red: 0.04, green: 0.52, blue: 1))
                        }
                    }
                    Spacer(minLength: 0)
                }
            }
        } else {
            NeedsApp()
        }
    }
}

// ───────── 💧 Water ─────────
struct WaterView: View {
    let e: Entry
    var body: some View {
        if let w = e.s?.water {
            VStack(alignment: .leading, spacing: 6) {
                Text("💧 Water today").font(.caption).foregroundColor(dim)
                Text(w.text).font(.system(size: 18, weight: .bold, design: .rounded)).foregroundColor(Color(red: 0.35, green: 0.78, blue: 0.98)).minimumScaleFactor(0.6).lineLimit(1)
                Bar(value: w.pct, color: Color(red: 0.04, green: 0.52, blue: 1))
                Spacer(minLength: 2)
                Link(destination: URL(string: "monynote://water?ml=\(w.quick)")!) {
                    Text(w.unit == "oz" ? "+ \(Int((Double(w.quick) / 29.5735).rounded())) oz" : "+ \(w.quick) ml")
                        .font(.system(size: 14, weight: .bold))
                        .foregroundColor(.white)
                        .frame(maxWidth: .infinity, minHeight: 32)
                        .background(Capsule().fill(Color(red: 0.04, green: 0.52, blue: 1)))
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            VStack(alignment: .leading, spacing: 4) {
                Text("💧 Water").font(.caption).foregroundColor(dim)
                Spacer()
                Text("Turn on water tracking in Mony Note").font(.footnote).foregroundColor(.white)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

struct WaterWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MonyWater", provider: Provider()) { e in
            WaterView(e: e).widgetBackground().widgetURL(URL(string: "monynote://water"))
        }
        .configurationDisplayName("Water")
        .description("Today's water, with a quick + button.")
        .supportedFamilies([.systemSmall])
    }
}

// ───────── the widgets ─────────
struct SafeWidget: Widget {
    var families: [WidgetFamily] {
        if #available(iOSApplicationExtension 16.0, *) { return [.systemSmall, .accessoryRectangular, .accessoryInline] }
        return [.systemSmall]
    }
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MonySafe", provider: Provider()) { e in
            SafeView(e: e).widgetBackground().widgetURL(URL(string: "monynote://open"))
        }
        .configurationDisplayName("Safe to spend")
        .description("How much you can spend today.")
        .supportedFamilies(families)
    }
}

struct SummaryWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MonySummary", provider: Provider()) { e in
            SummaryView(e: e).widgetBackground().widgetURL(URL(string: "monynote://open"))
        }
        .configurationDisplayName("Mony Note")
        .description("Safe to spend, balance, today and this month, with a quick + button.")
        .supportedFamilies([.systemMedium, .systemLarge])
    }
}

@main
struct MonyWidgets: WidgetBundle {
    var body: some Widget {
        SafeWidget()
        SummaryWidget()
        WaterWidget()
    }
}
