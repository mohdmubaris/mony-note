import AppIntents
import SwiftUI
import WidgetKit

// Money Note home-screen & lock-screen widgets.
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
    // ── extras for the entry & insight widgets (optional: older app versions don't send them) ──
    struct Fav: Decodable { let id: Int; let emoji: String; let name: String; let type: String? }
    struct Preset: Decodable { let id: String; let categoryId: Int; let emoji: String; let name: String; let amount: Double; let label: String }
    struct Today: Decodable { let spent: String; let count: Int; let avg: String; let pct: Double }
    struct Budget: Decodable { let emoji: String; let name: String; let spent: String; let left: String; let pct: Double }
    struct Recent: Decodable { let emoji: String; let title: String; let amount: String; let income: Bool; let when: String }
    struct Day: Decodable { let label: String; let value: Double; let text: String }
    struct Friends: Decodable { let get: String; let give: String; let people: Int }
    struct Goal: Decodable { let emoji: String; let name: String; let saved: String; let target: String; let pct: Double }
    struct Acc: Decodable { let emoji: String; let name: String; let value: String }
    struct Bill: Decodable { let emoji: String; let name: String; let when: String; let amount: String; let days: Int }
    var currency: String? = nil
    var favorites: [Fav]? = nil
    var presets: [Preset]? = nil
    var todayInfo: Today? = nil
    var budgets: [Budget]? = nil
    var recent: [Recent]? = nil
    var week: [Day]? = nil
    var friends: Friends? = nil
    var goal: Goal? = nil
    var accounts: [Acc]? = nil
    var streak: Int? = nil
    var bills: [Bill]? = nil

    enum CodingKeys: String, CodingKey {
        case water, safe, balance, today, month, top, currency, favorites, presets, budgets, recent, week, friends, goal, accounts, streak, bills
        case todayInfo = "todayX"
    }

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
        guard let json = MonyShared.summaryJSON(), let data = json.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(Summary.self, from: data)
    }
    func placeholder(in context: Context) -> Entry { Entry(date: Date(), s: .sample) }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(Entry(date: Date(), s: load() ?? .sample))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        MonyShared.ping()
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
            Text("🪙 Money Note").font(.caption).foregroundColor(dim)
            Spacer()
            Text("Open Money Note").font(.headline).foregroundColor(.white)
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
                Text("Turn on water tracking in Money Note").font(.footnote).foregroundColor(.white)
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
        .configurationDisplayName("Money Note")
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
        QuickAddWidget()
        FavoritesWidget()
        PresetsWidget()
        TodayWidget()
        BudgetsWidget()
        RecentWidget()
        MoreMonyWidgets().body
    }
}

// ═════════ More widgets: easy entry + glanceable money ═════════

let accent = Color(red: 0.04, green: 0.52, blue: 1)
let green = Color(red: 0.19, green: 0.82, blue: 0.35)
let red = Color(red: 1, green: 0.27, blue: 0.23)
let group = MonyShared.defaults

/// numbers roll smoothly when they change (iOS 17+)
extension View {
    @ViewBuilder func rolling() -> some View {
        if #available(iOSApplicationExtension 17.0, *) { self.contentTransition(.numericText()) } else { self }
    }
}

func addURL(type: String = "expense", cat: Int? = nil, amount: Double? = nil) -> URL {
    var s = "monynote://add?type=\(type)"
    if let c = cat { s += "&cat=\(c)" }
    if let a = amount { s += "&amount=\(a)" }
    return URL(string: s)!
}

struct Header: View {
    let icon: String
    let title: String
    var body: some View {
        HStack(spacing: 5) {
            Text(icon).font(.caption)
            Text(title).font(.caption).foregroundColor(dim).lineLimit(1)
        }
    }
}

struct Ring: View {
    let value: Double
    let color: Color
    var width: CGFloat = 7
    var body: some View {
        ZStack {
            Circle().stroke(Color.white.opacity(0.14), lineWidth: width)
            Circle().trim(from: 0, to: min(1, max(0.001, value))).stroke(color, style: StrokeStyle(lineWidth: width, lineCap: .round)).rotationEffect(.degrees(-90))
        }
    }
}

struct EmptyHint: View {
    let text: String
    var body: some View {
        Text(text).font(.footnote).foregroundColor(dim).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

// ───── one-tap presets: save without opening the app (iOS 17 interactive widgets) ─────
@available(iOS 17.0, *)
struct LogPresetIntent: AppIntent {
    static var title: LocalizedStringResource = "Log usual expense"
    static var isDiscoverable: Bool = false
    @Parameter(title: "Category") var categoryId: Int
    @Parameter(title: "Name") var name: String
    @Parameter(title: "Amount") var amount: Double
    init() {}
    init(categoryId: Int, name: String, amount: Double) {
        self.categoryId = categoryId
        self.name = name
        self.amount = amount
    }
    func perform() async throws -> some IntentResult {
        guard amount > 0 else { return .result() }
        var list = (group?.array(forKey: "mony.quick.pending") as? [[String: Any]]) ?? []
        list.append(["type": "expense", "amount": amount, "categoryId": categoryId, "category": name, "at": Date().timeIntervalSince1970 * 1000])
        group?.set(Array(list.suffix(200)), forKey: "mony.quick.pending")
        group?.set(["text": "✓ Saved \(name)", "at": Date().timeIntervalSince1970], forKey: "mony.lastSaved")
        return .result()
    }
}

func lastSaved() -> String? {
    guard let d = group?.dictionary(forKey: "mony.lastSaved"), let at = d["at"] as? Double, Date().timeIntervalSince1970 - at < 90 else { return nil }
    return d["text"] as? String
}

// 1 ─ Quick add (small + Lock Screen)
struct QuickAddView: View {
    @Environment(\.widgetFamily) var family
    let e: Entry
    var body: some View {
        switch family {
        case .accessoryCircular:
            ZStack {
                AccessoryWidgetBackground()
                Image(systemName: "plus").font(.title2.weight(.bold))
            }
            .widgetURL(addURL())
        default:
            VStack(spacing: 8) {
                Link(destination: addURL()) {
                    HStack {
                        Text("💸")
                        Text("Expense").font(.subheadline.weight(.bold))
                        Spacer()
                        Image(systemName: "plus.circle.fill")
                    }
                    .foregroundColor(.white).padding(.horizontal, 12).frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(RoundedRectangle(cornerRadius: 16).fill(red))
                }
                Link(destination: addURL(type: "income")) {
                    HStack {
                        Text("💰")
                        Text("Income").font(.subheadline.weight(.bold))
                        Spacer()
                        Image(systemName: "plus.circle.fill")
                    }
                    .foregroundColor(.white).padding(.horizontal, 12).frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(RoundedRectangle(cornerRadius: 16).fill(green))
                }
            }
        }
    }
}

// 2 ─ Favourite categories → straight to the amount
struct FavoritesView: View {
    @Environment(\.widgetFamily) var family
    let e: Entry
    var body: some View {
        let favs = Array((e.s?.favorites ?? []).prefix(family == .systemLarge ? 8 : 4))
        VStack(alignment: .leading, spacing: 8) {
            Header(icon: "⭐", title: "Tap a category to add")
            if favs.isEmpty {
                EmptyHint(text: "Open Money Note once to load your categories")
            } else {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 4), spacing: 10) {
                    ForEach(favs, id: \.id) { c in
                        Link(destination: addURL(cat: c.id)) {
                            VStack(spacing: 4) {
                                Text(c.emoji).font(.system(size: 26))
                                    .frame(width: 48, height: 48)
                                    .background(Circle().fill(Color.white.opacity(0.1)))
                                Text(c.name).font(.system(size: 10, weight: .semibold)).foregroundColor(.white).lineLimit(1)
                            }
                        }
                    }
                }
                Spacer(minLength: 0)
            }
        }
    }
}

// 3 ─ One-tap usual entries (saved instantly)
struct PresetsView: View {
    @Environment(\.widgetFamily) var family
    let e: Entry
    var body: some View {
        let ps = Array((e.s?.presets ?? []).prefix(family == .systemSmall ? 2 : 4))
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Header(icon: "⚡", title: lastSaved() ?? "Your usual — one tap saves")
                Spacer()
            }
            if ps.isEmpty {
                EmptyHint(text: "Your frequent entries (like ☕ 15) appear here after a few days")
            } else {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 6), count: family == .systemSmall ? 1 : 2), spacing: 6) {
                    ForEach(ps, id: \.id) { p in presetButton(p) }
                }
                Spacer(minLength: 0)
            }
        }
    }
    @ViewBuilder func presetButton(_ p: Summary.Preset) -> some View {
        let label = HStack(spacing: 6) {
            Text(p.emoji)
            VStack(alignment: .leading, spacing: 0) {
                Text(p.name).font(.system(size: 11, weight: .semibold)).lineLimit(1)
                Text(p.label).font(.system(size: 13, weight: .bold, design: .rounded))
            }
            Spacer(minLength: 0)
            Image(systemName: "plus.circle.fill").foregroundColor(accent)
        }
        .foregroundColor(.white).padding(8).frame(maxWidth: .infinity)
        .background(RoundedRectangle(cornerRadius: 12).fill(Color.white.opacity(0.08)))
        if #available(iOSApplicationExtension 17.0, *) {
            Button(intent: LogPresetIntent(categoryId: p.categoryId, name: p.name, amount: p.amount)) { label }.buttonStyle(.plain)
        } else {
            Link(destination: addURL(cat: p.categoryId, amount: p.amount)) { label }
        }
    }
}

// 4 ─ Today (small + Lock Screen gauge)
struct TodayView: View {
    @Environment(\.widgetFamily) var family
    let e: Entry
    var body: some View {
        if let t = e.s?.todayInfo {
            switch family {
            case .accessoryCircular:
                Gauge(value: min(1, t.pct)) { Text("Today") } currentValueLabel: { Text(t.spent.split(separator: " ").last.map(String.init) ?? t.spent).font(.system(size: 11)) }
                    .gaugeStyle(.accessoryCircular)
            case .accessoryRectangular:
                VStack(alignment: .leading) {
                    Text("Spent today").font(.caption2)
                    Text(t.spent).font(.headline).rolling()
                    Text("\(t.count) item\(t.count == 1 ? "" : "s") · avg \(t.avg)").font(.caption2)
                }
            default:
                HStack(spacing: 12) {
                    ZStack {
                        Ring(value: t.pct, color: t.pct > 1 ? red : t.pct > 0.8 ? .orange : green)
                        Text("💸").font(.title3)
                    }
                    .frame(width: 54, height: 54)
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Today").font(.caption).foregroundColor(dim)
                        Text(t.spent).font(.system(size: 18, weight: .bold, design: .rounded)).foregroundColor(.white).minimumScaleFactor(0.6).lineLimit(1).rolling()
                        Text("avg \(t.avg)").font(.caption2).foregroundColor(dim).lineLimit(1)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                .overlay(alignment: .bottomTrailing) {
                    Link(destination: addURL()) { Image(systemName: "plus.circle.fill").font(.title2).foregroundColor(accent) }
                }
            }
        } else {
            EmptyHint(text: "Open Money Note to show today's spending")
        }
    }
}

// 5 ─ Budgets
struct BudgetsView: View {
    @Environment(\.widgetFamily) var family
    let e: Entry
    var body: some View {
        let bs = Array((e.s?.budgets ?? []).prefix(family == .systemLarge ? 4 : 2))
        VStack(alignment: .leading, spacing: 8) {
            Header(icon: "🎯", title: "Budgets")
            if bs.isEmpty { EmptyHint(text: "Create a budget in Money Note") }
            ForEach(Array(bs.enumerated()), id: \.offset) { _, b in
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text("\(b.emoji) \(b.name)").font(.footnote.weight(.semibold)).foregroundColor(.white).lineLimit(1)
                        Spacer()
                        Text(b.pct > 1 ? "Over" : "\(b.left) left").font(.caption.weight(.bold)).foregroundColor(b.pct > 1 ? red : dim).rolling()
                    }
                    Bar(value: min(1, b.pct), color: b.pct > 1 ? red : b.pct > 0.8 ? .orange : green)
                }
            }
            Spacer(minLength: 0)
        }
    }
}

// 6 ─ Recent
struct RecentView: View {
    @Environment(\.widgetFamily) var family
    let e: Entry
    var body: some View {
        let rs = Array((e.s?.recent ?? []).prefix(family == .systemLarge ? 6 : 3))
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Header(icon: "🧾", title: "Recent")
                Spacer()
                Link(destination: addURL()) { Image(systemName: "plus.circle.fill").foregroundColor(accent) }
            }
            if rs.isEmpty { EmptyHint(text: "No transactions yet") }
            ForEach(Array(rs.enumerated()), id: \.offset) { _, r in
                HStack(spacing: 8) {
                    Text(r.emoji).frame(width: 26, height: 26).background(RoundedRectangle(cornerRadius: 8).fill(Color.white.opacity(0.08)))
                    VStack(alignment: .leading, spacing: 0) {
                        Text(r.title).font(.footnote.weight(.semibold)).foregroundColor(.white).lineLimit(1)
                        Text(r.when).font(.system(size: 10)).foregroundColor(dim)
                    }
                    Spacer()
                    Text(r.amount).font(.footnote.weight(.bold)).foregroundColor(r.income ? green : .white).lineLimit(1)
                }
            }
            Spacer(minLength: 0)
        }
    }
}

// 7 ─ This week
struct WeekView: View {
    let e: Entry
    var body: some View {
        let w = e.s?.week ?? []
        let mx = max(1, w.map(\.value).max() ?? 1)
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Header(icon: "📊", title: "This week")
                Spacer()
                Text(w.last?.text ?? "").font(.caption.weight(.bold)).foregroundColor(.white).rolling()
            }
            HStack(alignment: .bottom, spacing: 6) {
                ForEach(Array(w.enumerated()), id: \.offset) { i, d in
                    VStack(spacing: 3) {
                        RoundedRectangle(cornerRadius: 4)
                            .fill(i == w.count - 1 ? accent : accent.opacity(0.45))
                            .frame(height: max(3, CGFloat(d.value / mx) * 70))
                        Text(d.label).font(.system(size: 9)).foregroundColor(dim)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            .frame(maxHeight: .infinity, alignment: .bottom)
        }
    }
}

// 8 ─ Friends
struct FriendsView: View {
    let e: Entry
    var body: some View {
        if let f = e.s?.friends {
            VStack(alignment: .leading, spacing: 6) {
                Header(icon: "🤝", title: "Friends")
                Text("You'll get").font(.caption2).foregroundColor(dim)
                Text(f.get).font(.system(size: 16, weight: .bold, design: .rounded)).foregroundColor(green).lineLimit(1).minimumScaleFactor(0.6).rolling()
                Text("You'll give").font(.caption2).foregroundColor(dim)
                Text(f.give).font(.system(size: 16, weight: .bold, design: .rounded)).foregroundColor(red).lineLimit(1).minimumScaleFactor(0.6).rolling()
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        } else { EmptyHint(text: "Open Money Note to show your friends ledger") }
    }
}

// 9 ─ Saving goal
struct GoalView: View {
    let e: Entry
    var body: some View {
        if let g = e.s?.goal {
            VStack(spacing: 6) {
                ZStack {
                    Ring(value: g.pct, color: Color(red: 0.75, green: 0.35, blue: 0.95), width: 8)
                    VStack(spacing: 0) {
                        Text(g.emoji).font(.title3)
                        Text("\(Int((g.pct * 100).rounded()))%").font(.caption.weight(.bold)).foregroundColor(.white).rolling()
                    }
                }
                .frame(width: 72, height: 72)
                Text(g.name).font(.caption.weight(.semibold)).foregroundColor(.white).lineLimit(1)
                Text("\(g.saved) of \(g.target)").font(.system(size: 10)).foregroundColor(dim).lineLimit(1).minimumScaleFactor(0.6)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else { EmptyHint(text: "Create a saving goal in Money Note") }
    }
}

// 10 ─ Balance & accounts
struct BalanceView: View {
    let e: Entry
    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            Header(icon: "👛", title: "Balance")
            Text(e.s?.balance ?? "—").font(.system(size: 20, weight: .bold, design: .rounded)).foregroundColor(.white).lineLimit(1).minimumScaleFactor(0.6).rolling()
            ForEach(Array((e.s?.accounts ?? []).prefix(2).enumerated()), id: \.offset) { _, a in
                HStack {
                    Text("\(a.emoji) \(a.name)").font(.system(size: 11)).foregroundColor(dim).lineLimit(1)
                    Spacer()
                    Text(a.value).font(.system(size: 11, weight: .semibold)).foregroundColor(.white).lineLimit(1)
                }
            }
            Spacer(minLength: 0)
        }
    }
}

// 11 ─ Logging streak
struct StreakView: View {
    let e: Entry
    var body: some View {
        let n = e.s?.streak ?? 0
        VStack(spacing: 4) {
            Text(n > 0 ? "🔥" : "✍️").font(.system(size: 34))
            Text("\(n)").font(.system(size: 30, weight: .heavy, design: .rounded)).foregroundColor(.white).rolling()
            Text(n == 1 ? "day logged" : "days in a row").font(.caption2).foregroundColor(dim)
            Link(destination: addURL()) {
                Text("+ Log today").font(.caption.weight(.bold)).foregroundColor(.white).padding(.horizontal, 10).padding(.vertical, 4).background(Capsule().fill(accent))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

// ───── widget definitions ─────
func config<V: View>(_ kind: String, _ name: String, _ desc: String, _ fams: [WidgetFamily], url: String = "monynote://open", @ViewBuilder _ view: @escaping (Entry) -> V) -> some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: Provider()) { e in view(e).widgetBackground().widgetURL(URL(string: url)) }
        .configurationDisplayName(name)
        .description(desc)
        .supportedFamilies(fams)
}

func lockFams(_ base: [WidgetFamily], _ extra: [WidgetFamily]) -> [WidgetFamily] {
    if #available(iOSApplicationExtension 16.0, *) { return base + extra }
    return base
}

struct QuickAddWidget: Widget {
    var body: some WidgetConfiguration {
        config("MonyQuickAdd", "Quick add", "+ Expense and + Income in one tap.", lockFams([.systemSmall], [.accessoryCircular])) { QuickAddView(e: $0) }
    }
}
struct FavoritesWidget: Widget {
    var body: some WidgetConfiguration {
        config("MonyFavorites", "Favourite categories", "Tap Food, Coffee, Fuel… and type the amount.", [.systemMedium, .systemLarge]) { FavoritesView(e: $0) }
    }
}
struct PresetsWidget: Widget {
    var body: some WidgetConfiguration {
        config("MonyPresets", "One-tap usual", "Your frequent expenses — one tap saves them, no app needed.", [.systemSmall, .systemMedium]) { PresetsView(e: $0) }
    }
}
struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        config("MonyToday", "Today", "What you spent today vs your daily average.", lockFams([.systemSmall], [.accessoryCircular, .accessoryRectangular])) { TodayView(e: $0) }
    }
}
struct BudgetsWidget: Widget {
    var body: some WidgetConfiguration {
        config("MonyBudgets", "Budgets", "Your budgets at a glance.", [.systemMedium, .systemLarge]) { BudgetsView(e: $0) }
    }
}
struct RecentWidget: Widget {
    var body: some WidgetConfiguration {
        config("MonyRecent", "Recent", "Your latest transactions.", [.systemMedium, .systemLarge]) { RecentView(e: $0) }
    }
}
struct WeekWidget: Widget {
    var body: some WidgetConfiguration {
        config("MonyWeek", "This week", "Daily spending for the last 7 days.", [.systemMedium]) { WeekView(e: $0) }
    }
}
struct FriendsWidget: Widget {
    var body: some WidgetConfiguration {
        config("MonyFriends", "Friends", "What friends owe you and what you owe.", [.systemSmall]) { FriendsView(e: $0) }
    }
}
struct GoalWidget: Widget {
    var body: some WidgetConfiguration {
        config("MonyGoal", "Saving goal", "Your goal's progress ring.", [.systemSmall]) { GoalView(e: $0) }
    }
}
struct BalanceWidget: Widget {
    var body: some WidgetConfiguration {
        config("MonyBalance", "Balance", "Total balance and your top accounts.", [.systemSmall]) { BalanceView(e: $0) }
    }
}
struct StreakWidget: Widget {
    var body: some WidgetConfiguration {
        config("MonyStreak", "Logging streak", "Days in a row you recorded your money.", [.systemSmall]) { StreakView(e: $0) }
    }
}

/// second group (a bundle can list 10 widgets at most)
struct MoreMonyWidgets: WidgetBundle {
    var body: some Widget {
        if #available(iOSApplicationExtension 17.0, *) {
            MyWidget()
        }
        LockMonyWidgets().body
        PadWidget()
        if #available(iOSApplicationExtension 18.0, *) {
            SpendControl()
            IncomeControl()
            WaterControl()
        }
        WeekWidget()
        FriendsWidget()
        GoalWidget()
        BalanceWidget()
        StreakWidget()
    }
}

// ═════════ My widget: any widget you designed in the app (iOS 17+) ═════════
// Long-press it on the home screen → Edit Widget → choose which of your widgets it shows.

struct CustomRow: Decodable { let e: String; let l: String; let v: String }
struct CustomBar: Decodable { let l: String; let v: Double; let hi: Bool? }
struct CustomW: Decodable {
    let id: Double
    let title: String
    let icon: String
    let color: String
    let bg: String
    let size: String
    let value: String
    let sub: String
    let progress: Double?
    let tone: String?
    let rows: [CustomRow]
    let bars: [CustomBar]
    let url: String
    var key: String { String(format: "%.0f", id) }

    static let sample = CustomW(id: 0, title: "Spent Today", icon: "💸", color: "#FF453A", bg: "gradient", size: "small", value: "AED 42", sub: "3 transactions", progress: nil, tone: nil, rows: [], bars: [], url: "monynote://open")
}
struct CustomList: Decodable { let custom: [CustomW]? }

func loadCustom() -> [CustomW] {
    guard let json = MonyShared.summaryJSON(),
          let data = json.data(using: .utf8),
          let l = try? JSONDecoder().decode(CustomList.self, from: data) else { return [] }
    return l.custom ?? []
}

func hexColor(_ s: String) -> Color? {
    var h = s.trimmingCharacters(in: .whitespaces)
    if h.hasPrefix("#") { h.removeFirst() }
    guard h.count == 6, let v = UInt64(h, radix: 16) else { return nil }
    return Color(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
}

@available(iOSApplicationExtension 17.0, *)
struct MyWidgetEntity: AppEntity {
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Widget"
    static var defaultQuery = MyWidgetQuery()
    let id: String
    let name: String
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

@available(iOSApplicationExtension 17.0, *)
struct MyWidgetQuery: EntityQuery {
    func all() -> [MyWidgetEntity] { loadCustom().map { MyWidgetEntity(id: $0.key, name: "\($0.icon) \($0.title)") } }
    func entities(for identifiers: [String]) async throws -> [MyWidgetEntity] { all().filter { identifiers.contains($0.id) } }
    func suggestedEntities() async throws -> [MyWidgetEntity] { all() }
    func defaultResult() async -> MyWidgetEntity? { all().first }
}

@available(iOSApplicationExtension 17.0, *)
struct PickMyWidget: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Choose widget"
    static var description = IntentDescription("Pick one of the widgets you made in Money Note.")
    @Parameter(title: "Widget") var widget: MyWidgetEntity?
}

struct MyEntry: TimelineEntry {
    let date: Date
    let w: CustomW?
}

@available(iOSApplicationExtension 17.0, *)
struct MyProvider: AppIntentTimelineProvider {
    func entry(_ c: PickMyWidget) -> MyEntry {
        let all = loadCustom()
        let chosen = c.widget.flatMap { sel in all.first { $0.key == sel.id } }
        return MyEntry(date: Date(), w: chosen ?? all.first)
    }
    func placeholder(in context: Context) -> MyEntry { MyEntry(date: Date(), w: .sample) }
    func snapshot(for configuration: PickMyWidget, in context: Context) async -> MyEntry {
        let e = entry(configuration)
        return e.w == nil ? MyEntry(date: Date(), w: .sample) : e
    }
    func timeline(for configuration: PickMyWidget, in context: Context) async -> Timeline<MyEntry> {
        Timeline(entries: [entry(configuration)], policy: .after(Date().addingTimeInterval(30 * 60)))
    }
}

struct MyWidgetView: View {
    @Environment(\.widgetFamily) var family
    let e: MyEntry

    var body: some View {
        if let w = e.w {
            content(w)
        } else {
            VStack(alignment: .leading, spacing: 4) {
                Text("🧩 My widget").font(.caption).foregroundColor(dim)
                Spacer()
                Text("Make a widget").font(.headline).foregroundColor(.white)
                Text("Money Note → More → Widgets → +").font(.caption2).foregroundColor(dim)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    func content(_ w: CustomW) -> some View {
        let c = hexColor(w.color) ?? accent
        let filled = w.bg == "gradient" || w.bg == "solid"
        let sub = filled ? Color.white.opacity(0.8) : dim
        let toneC: Color = w.tone == "bad" ? red : w.tone == "warn" ? Color.orange : c
        let maxRows = family == .systemSmall ? 2 : family == .systemLarge ? 5 : 3
        return VStack(alignment: .leading, spacing: 4) {
            Text("\(w.icon) \(w.title)").font(.caption.weight(.semibold)).foregroundColor(sub).lineLimit(1)
            if !w.value.isEmpty {
                Text(w.value)
                    .font(.system(size: family == .systemSmall ? 22 : 26, weight: .bold, design: .rounded))
                    .foregroundColor(filled ? .white : (w.tone != nil ? toneC : c))
                    .minimumScaleFactor(0.5).lineLimit(1).rolling()
            }
            if let p = w.progress { Bar(value: p, color: filled ? .white : toneC) }
            if !w.sub.isEmpty { Text(w.sub).font(.caption2).foregroundColor(sub).lineLimit(2) }
            Spacer(minLength: 0)
            if !w.bars.isEmpty && family != .systemSmall {
                HStack(alignment: .bottom, spacing: 4) {
                    ForEach(Array(w.bars.enumerated()), id: \.offset) { _, b in
                        VStack(spacing: 2) {
                            Capsule()
                                .fill((b.hi ?? false) ? (filled ? Color.white : c) : (filled ? Color.white.opacity(0.4) : c.opacity(0.4)))
                                .frame(height: max(3, 34 * min(1, max(0, b.v))))
                            Text(b.l).font(.system(size: 8)).foregroundColor(sub)
                        }
                        .frame(maxWidth: .infinity)
                    }
                }
                .frame(height: 48)
            }
            ForEach(Array(w.rows.prefix(maxRows).enumerated()), id: \.offset) { _, r in
                HStack {
                    Text("\(r.e) \(r.l)").lineLimit(1)
                    Spacer(minLength: 4)
                    Text(r.v).fontWeight(.semibold).lineLimit(1)
                }
                .font(.caption)
                .foregroundColor(.white)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

@ViewBuilder func myBackground(_ w: CustomW?) -> some View {
    if let w = w, w.bg == "gradient", let c = hexColor(w.color) {
        LinearGradient(colors: [c, c.opacity(0.7)], startPoint: .topLeading, endPoint: .bottomTrailing)
    } else if let w = w, w.bg == "solid", let c = hexColor(w.color) {
        c
    } else {
        cardBg
    }
}

@available(iOSApplicationExtension 17.0, *)
struct MyWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "MonyMyWidget", intent: PickMyWidget.self, provider: MyProvider()) { e in
            MyWidgetView(e: e)
                .containerBackground(for: .widget) { myBackground(e.w) }
                .widgetURL(URL(string: e.w?.url ?? "monynote://open"))
        }
        .configurationDisplayName("My widget")
        .description("Any widget you designed in Money Note. Long-press → Edit Widget to choose which.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

// ═════════ Shared data: works even when a sideloading tool renames the App Group ═════════
/// The App Group the app and the widgets really share. Tools like Sideloadly re-sign the app and may
/// rename "group.com.monynote.app"; the real name is read from the signing profile inside the bundle.
enum MonyShared {
    static let fallback = "group.com.monynote.app"
    static let id: String = {
        var names: [String] = []
        if let p = Bundle.main.path(forResource: "embedded", ofType: "mobileprovision"),
           let raw = try? Data(contentsOf: URL(fileURLWithPath: p)),
           let text = String(data: raw, encoding: .isoLatin1),
           let a = text.range(of: "<?xml"), let b = text.range(of: "</plist>"),
           let plist = try? PropertyListSerialization.propertyList(from: Data(String(text[a.lowerBound..<b.upperBound]).utf8), format: nil) as? [String: Any],
           let ent = plist["Entitlements"] as? [String: Any],
           let groups = ent["com.apple.security.application-groups"] as? [String] {
            names += groups.filter { !$0.contains("*") }.sorted { $0.contains("monynote") && !$1.contains("monynote") }
        }
        names.append(fallback)
        return names.first { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) != nil } ?? fallback
    }()
    static var defaults: UserDefaults? { UserDefaults(suiteName: id) }
    static var file: URL? { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: id)?.appendingPathComponent("summary.json") }
    /// lets the app check that it really shares storage with the widgets (More → Quick add shortcuts)
    static func ping() {
        defaults?.set(["at": Date().timeIntervalSince1970, "group": id, "container": file != nil], forKey: "ext.ping")
    }
    static func summaryJSON() -> String? {
        if let f = file, let s = try? String(contentsOf: f, encoding: .utf8), !s.isEmpty { return s }
        return defaults?.string(forKey: "summary")
    }
}

/// a missing or unexpected field never blanks the widgets: every part is read on its own
extension Summary {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        water = try? c.decodeIfPresent(Water.self, forKey: .water)
        safe = (try? c.decode(Safe.self, forKey: .safe)) ?? Safe(value: "—", sub: "Open Money Note once", tone: "good", progress: 0)
        balance = (try? c.decode(String.self, forKey: .balance)) ?? "—"
        today = (try? c.decode(String.self, forKey: .today)) ?? "—"
        month = (try? c.decode(String.self, forKey: .month)) ?? "—"
        top = (try? c.decode([Top].self, forKey: .top)) ?? []
        currency = try? c.decodeIfPresent(String.self, forKey: .currency)
        favorites = try? c.decodeIfPresent([Fav].self, forKey: .favorites)
        presets = try? c.decodeIfPresent([Preset].self, forKey: .presets)
        todayInfo = try? c.decodeIfPresent(Today.self, forKey: .todayInfo)
        budgets = try? c.decodeIfPresent([Budget].self, forKey: .budgets)
        recent = try? c.decodeIfPresent([Recent].self, forKey: .recent)
        week = try? c.decodeIfPresent([Day].self, forKey: .week)
        friends = try? c.decodeIfPresent(Friends.self, forKey: .friends)
        goal = try? c.decodeIfPresent(Goal.self, forKey: .goal)
        accounts = try? c.decodeIfPresent([Acc].self, forKey: .accounts)
        streak = try? c.decodeIfPresent(Int.self, forKey: .streak)
        bills = try? c.decodeIfPresent([Bill].self, forKey: .bills)
    }
}

// ═════════ Lock Screen: add money in one tap ═════════
func lockConfig<V: View>(_ kind: String, _ name: String, _ desc: String, _ fams: [WidgetFamily], url: String, @ViewBuilder _ view: @escaping (Entry) -> V) -> some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: Provider()) { e in
        view(e).lockBackground().widgetURL(URL(string: url))
    }
    .configurationDisplayName(name)
    .description(desc)
    .supportedFamilies(fams)
}
extension View {
    @ViewBuilder func lockBackground() -> some View {
        if #available(iOSApplicationExtension 17.0, *) { containerBackground(for: .widget) { Color.clear } } else { self }
    }
}
func accessory(_ base: [WidgetFamily]) -> [WidgetFamily] {
    if #available(iOSApplicationExtension 16.0, *) { return base }
    return [.systemSmall]
}

struct LockIcon: View {
    let symbol: String
    let label: String
    var body: some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: 0) {
                Image(systemName: symbol).font(.system(size: 20, weight: .bold))
                Text(label).font(.system(size: 9, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
            }
        }
    }
}

// 1 ─ Spend: + expense
struct LockSpendWidget: Widget {
    var body: some WidgetConfiguration {
        lockConfig("MonyLockSpend", "Add expense", "One tap from the Lock Screen: amount → category → done.", accessory([.accessoryCircular]), url: "monynote://add?type=expense") { _ in
            LockIcon(symbol: "minus", label: "Spend")
        }
    }
}
// 2 ─ Income
struct LockIncomeWidget: Widget {
    var body: some WidgetConfiguration {
        lockConfig("MonyLockIncome", "Add income", "Record money that came in.", accessory([.accessoryCircular]), url: "monynote://add?type=income") { _ in
            LockIcon(symbol: "plus", label: "Income")
        }
    }
}
// 3 ─ Scan a receipt
struct LockScanWidget: Widget {
    var body: some WidgetConfiguration {
        lockConfig("MonyLockScan", "Scan receipt", "Snap a receipt — the amount is read for you.", accessory([.accessoryCircular]), url: "monynote://add?type=expense&scan=1") { _ in
            LockIcon(symbol: "doc.text.viewfinder", label: "Scan")
        }
    }
}
// 4 ─ Your favourite category (most used)
struct LockFavView: View {
    @Environment(\.widgetFamily) var family
    let e: Entry
    var body: some View {
        let f = e.s?.favorites?.first
        switch family {
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text("Add to").font(.caption2)
                Text("\(f?.emoji ?? "💸") \(f?.name ?? "Expense")").font(.headline).lineLimit(1)
                Text("Tap → type the amount").font(.caption2).lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        default:
            ZStack {
                AccessoryWidgetBackground()
                VStack(spacing: 0) {
                    Text(f?.emoji ?? "💸").font(.system(size: 22))
                    Text(f?.name ?? "Add").font(.system(size: 9, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.6)
                }
            }
        }
    }
}
struct LockFavWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MonyLockFav", provider: Provider()) { e in
            LockFavView(e: e).lockBackground().widgetURL(addURL(cat: e.s?.favorites?.first?.id))
        }
        .configurationDisplayName("Favourite category")
        .description("Your most-used category: tap, type the amount, done.")
        .supportedFamilies(accessory([.accessoryCircular, .accessoryRectangular]))
    }
}
// 5 ─ Water: progress ring, tap logs a glass
struct LockWaterView: View {
    @Environment(\.widgetFamily) var family
    let e: Entry
    var body: some View {
        let w = e.s?.water
        switch family {
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 2) {
                Text("💧 Water").font(.caption2)
                Text(w?.text ?? "Turn on in Money Note").font(.headline).lineLimit(1).minimumScaleFactor(0.7)
                if let w = w { Gauge(value: min(1, w.pct)) { EmptyView() }.gaugeStyle(.accessoryLinearCapacity) }
                Text(w.map { "Tap: +\($0.quick) \($0.unit)" } ?? "").font(.caption2)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        case .accessoryInline:
            Text("💧 \(w?.text ?? "Water")")
        default:
            if #available(iOSApplicationExtension 17.0, *), let w = w {
                Button(intent: LogWaterIntent(ml: w.quick)) { ring(w.pct) }.buttonStyle(.plain)
            } else {
                ring(w?.pct ?? 0)
            }
        }
    }
    func ring(_ pct: Double) -> some View {
        Gauge(value: min(1, pct)) {
            Image(systemName: "drop.fill")
        } currentValueLabel: {
            Image(systemName: "plus").font(.system(size: 12, weight: .bold))
        }
        .gaugeStyle(.accessoryCircularCapacity)
    }
}
struct LockWaterWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MonyLockWater", provider: Provider()) { e in
            LockWaterView(e: e).lockBackground().widgetURL(URL(string: e.s?.water.map { "monynote://water?ml=\($0.quick)" } ?? "monynote://water"))
        }
        .configurationDisplayName("Water")
        .description("Today's water at a glance — tap to log a glass.")
        .supportedFamilies(accessory([.accessoryCircular, .accessoryRectangular, .accessoryInline]))
    }
}
// 6 ─ Next bill / subscription / card payment
struct LockBillView: View {
    @Environment(\.widgetFamily) var family
    let e: Entry
    var body: some View {
        let b = e.s?.bills?.first
        switch family {
        case .accessoryInline:
            Text(b.map { "\($0.emoji) \($0.name) · \($0.when)" } ?? "🧾 No bills due")
        default:
            VStack(alignment: .leading, spacing: 1) {
                Text("🧾 Next payment").font(.caption2)
                Text(b.map { "\($0.emoji) \($0.name)" } ?? "Nothing due").font(.headline).lineLimit(1)
                Text(b.map { "\($0.when) · \($0.amount)" } ?? "Add bills in Money Note").font(.caption2).lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
struct LockBillWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MonyLockBill", provider: Provider()) { e in
            LockBillView(e: e).lockBackground().widgetURL(URL(string: "monynote://bills"))
        }
        .configurationDisplayName("Next bill")
        .description("Your next subscription, bill or card payment.")
        .supportedFamilies(accessory([.accessoryRectangular, .accessoryInline]))
    }
}
// 7 ─ Your usual (e.g. ☕ Coffee 15): one tap saves it, no app (iOS 17)
struct LockUsualView: View {
    let e: Entry
    var body: some View {
        let p = e.s?.presets?.first
        VStack(alignment: .leading, spacing: 1) {
            Text(lastSaved() ?? "⚡ Your usual").font(.caption2).lineLimit(1)
            if let p = p {
                if #available(iOSApplicationExtension 17.0, *) {
                    Button(intent: LogPresetIntent(categoryId: p.categoryId, name: p.name, amount: p.amount)) {
                        Text("\(p.emoji) \(p.label)").font(.headline).lineLimit(1).minimumScaleFactor(0.7)
                    }
                    .buttonStyle(.plain)
                } else {
                    Text("\(p.emoji) \(p.label)").font(.headline).lineLimit(1)
                }
                Text("Tap to save").font(.caption2)
            } else {
                Text("Add the same thing twice").font(.headline).lineLimit(1).minimumScaleFactor(0.7)
                Text("…and it appears here").font(.caption2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
struct LockUsualWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MonyLockUsual", provider: Provider()) { e in
            LockUsualView(e: e).lockBackground().widgetURL(e.s?.presets?.first.map { addURL(cat: $0.categoryId, amount: $0.amount) } ?? addURL())
        }
        .configurationDisplayName("One-tap usual")
        .description("Your most frequent expense — one tap saves it from the Lock Screen.")
        .supportedFamilies(accessory([.accessoryRectangular]))
    }
}

struct LockMonyWidgets: WidgetBundle {
    var body: some Widget {
        LockSpendWidget()
        LockIncomeWidget()
        LockScanWidget()
        LockFavWidget()
        LockWaterWidget()
        LockBillWidget()
        LockUsualWidget()
    }
}

// ═════════ Enter money right inside the widget — the app never opens ═════════
// iPhone widgets can't show a text box, so the "Quick entry" widget has its own keypad (iOS 17 interactive widgets).
// Every key is a tiny action that runs in the background; Save puts the entry in the shared queue and
// Money Note adds it the next time it opens.

enum Pad {
    static var d: UserDefaults? { MonyShared.defaults }
    static var amount: String { d?.string(forKey: "pad.amt") ?? "" }
    static var type: String { d?.string(forKey: "pad.type") ?? "expense" }
    static var cat: Int { d?.integer(forKey: "pad.cat") ?? 0 }
    static func set(_ key: String, _ value: Any?) { d?.set(value, forKey: key) }

    struct Cat { let name: String; let emoji: String; let id: Int? }
    static func cats(_ s: Summary?) -> [Cat] {
        let favs = (s?.favorites ?? []).filter { ($0.type ?? "expense") == type }.prefix(4).map { Cat(name: $0.name, emoji: $0.emoji, id: $0.id) }
        if favs.count >= 2 { return Array(favs) }
        let names = (d?.dictionary(forKey: "mony.quick.categories") as? [String: [String]])?[type]
            ?? (type == "income" ? ["Salary", "Business", "Gifts", "Other Income"] : ["Food", "Groceries", "Transportation", "Shopping"])
        return names.prefix(4).map { Cat(name: $0, emoji: "•", id: nil) }
    }
    static func num(_ v: Double) -> String {
        v == v.rounded() ? String(Int(v)) : String(format: "%.2f", v).replacingOccurrences(of: "0+$", with: "", options: .regularExpression)
    }
    /// saves an entry for the app to pick up (same queue as Siri, Back Tap and the one-tap widgets)
    static func queue(type: String, amount: Double, category: String, categoryId: Int?, note: String?) {
        var list = (d?.array(forKey: "mony.quick.pending") as? [[String: Any]]) ?? []
        var e: [String: Any] = ["type": type, "amount": amount, "category": category, "at": Date().timeIntervalSince1970 * 1000]
        if let id = categoryId { e["categoryId"] = id }
        if let n = note?.trimmingCharacters(in: .whitespacesAndNewlines), !n.isEmpty { e["note"] = String(n.prefix(120)) }
        list.append(e)
        d?.set(Array(list.suffix(200)), forKey: "mony.quick.pending")
    }
}

@available(iOS 17.0, *)
struct PadKeyIntent: AppIntent {
    static var title: LocalizedStringResource = "Keypad key"
    static var isDiscoverable: Bool = false
    @Parameter(title: "Key") var key: String
    init() {}
    init(_ key: String) { self.key = key }
    func perform() async throws -> some IntentResult {
        var a = Pad.amount
        switch key {
        case "⌫":
            if !a.isEmpty { a.removeLast() }
        case "C":
            a = ""
        case ".":
            if !a.contains(".") { a = a.isEmpty ? "0." : a + "." }
        default:
            if key.hasPrefix("+"), let n = Double(key.dropFirst()) {
                a = Pad.num((Double(a) ?? 0) + n)
            } else if a.count < 9 {
                if let dot = a.firstIndex(of: "."), a.distance(from: dot, to: a.endIndex) > 2 { break }
                a = (a == "0" ? "" : a) + key
            }
        }
        Pad.set("pad.amt", a)
        return .result()
    }
}

@available(iOS 17.0, *)
struct PadCatIntent: AppIntent {
    static var title: LocalizedStringResource = "Keypad category"
    static var isDiscoverable: Bool = false
    @Parameter(title: "Index") var index: Int
    init() {}
    init(_ index: Int) { self.index = index }
    func perform() async throws -> some IntentResult {
        Pad.set("pad.cat", index)
        return .result()
    }
}

@available(iOS 17.0, *)
struct PadTypeIntent: AppIntent {
    static var title: LocalizedStringResource = "Expense or income"
    static var isDiscoverable: Bool = false
    func perform() async throws -> some IntentResult {
        Pad.set("pad.type", Pad.type == "expense" ? "income" : "expense")
        Pad.set("pad.cat", 0)
        return .result()
    }
}

@available(iOS 17.0, *)
struct PadSaveIntent: AppIntent {
    static var title: LocalizedStringResource = "Save entry"
    static var isDiscoverable: Bool = false
    func perform() async throws -> some IntentResult {
        guard let amount = Double(Pad.amount), amount > 0, amount < 1_000_000_000 else { return .result() }
        let cats = Pad.cats(Provider().load())
        let c = cats.indices.contains(Pad.cat) ? cats[Pad.cat] : cats.first
        Pad.queue(type: Pad.type, amount: amount, category: c?.name ?? "Other", categoryId: c?.id, note: nil)
        Pad.set("pad.amt", "")
        group?.set(["text": "✓ Saved \(Pad.num(amount)) · \(c?.name ?? "")", "at": Date().timeIntervalSince1970], forKey: "mony.lastSaved")
        return .result()
    }
}

/// 💧 one glass, logged in the background (widgets, Lock Screen, Control Center)
@available(iOS 17.0, *)
struct LogWaterIntent: AppIntent {
    static var title: LocalizedStringResource = "Log a glass of water"
    static var description = IntentDescription("Adds a glass of water in Money Note without opening the app.")
    static var openAppWhenRun: Bool = false
    @Parameter(title: "Millilitres", default: 250) var ml: Int
    init() {}
    init(ml: Int) { self.ml = ml }
    func perform() async throws -> some IntentResult {
        guard ml > 0, ml <= 5000 else { return .result() }
        var list = (group?.array(forKey: "mony.water.pending") as? [[String: Any]]) ?? []
        list.append(["ml": ml, "at": Date().timeIntervalSince1970 * 1000])
        group?.set(Array(list.suffix(200)), forKey: "mony.water.pending")
        group?.set(["text": "💧 +\(ml) ml logged", "at": Date().timeIntervalSince1970], forKey: "mony.lastSaved")
        return .result()
    }
}

struct PadKey: View {
    let label: String
    var wide = false
    var tint = Color.white.opacity(0.12)
    var body: some View {
        Text(label)
            .font(.system(size: 18, weight: .semibold, design: .rounded))
            .foregroundColor(.white)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(RoundedRectangle(cornerRadius: 10).fill(tint))
    }
}

struct PadView: View {
    @Environment(\.widgetFamily) var family
    let e: Entry
    var body: some View {
        if #available(iOSApplicationExtension 17.0, *) {
            content
        } else {
            Text("Quick entry needs iOS 17").font(.caption).foregroundColor(dim)
        }
    }

    @available(iOSApplicationExtension 17.0, *)
    var content: AnyView {
        let cats = Pad.cats(e.s)
        let sel = min(Pad.cat, max(0, cats.count - 1))
        let isExp = Pad.type == "expense"
        let tint = isExp ? red : green
        let cur = e.s?.currency ?? ""
        let amt = Pad.amount.isEmpty ? "0" : Pad.amount
        if family == .systemSmall {
            let c = cats.indices.contains(sel) ? cats[sel] : nil
            return AnyView(VStack(spacing: 5) {
                HStack(spacing: 4) {
                    Button(intent: PadTypeIntent()) {
                        Text(isExp ? "💸" : "💰").font(.system(size: 14)).frame(width: 26, height: 22).background(Capsule().fill(tint))
                    }
                    .buttonStyle(.plain)
                    Text(amt).font(.system(size: 22, weight: .bold, design: .rounded)).foregroundColor(.white).lineLimit(1).minimumScaleFactor(0.4).rolling()
                    Spacer(minLength: 0)
                }
                VStack(spacing: 4) {
                    HStack(spacing: 4) {
                        Button(intent: PadKeyIntent("+1")) { PadKey(label: "+1") }.buttonStyle(.plain)
                        Button(intent: PadKeyIntent("+5")) { PadKey(label: "+5") }.buttonStyle(.plain)
                    }
                    HStack(spacing: 4) {
                        Button(intent: PadKeyIntent("+10")) { PadKey(label: "+10") }.buttonStyle(.plain)
                        Button(intent: PadKeyIntent("+50")) { PadKey(label: "+50") }.buttonStyle(.plain)
                    }
                }
                HStack(spacing: 4) {
                    Button(intent: PadCatIntent(cats.isEmpty ? 0 : (sel + 1) % cats.count)) {
                        Text("\(c?.emoji ?? "•") \(c?.name ?? "")").font(.system(size: 10, weight: .semibold)).foregroundColor(.white).lineLimit(1).minimumScaleFactor(0.6)
                            .frame(maxWidth: .infinity, maxHeight: .infinity).background(RoundedRectangle(cornerRadius: 8).fill(tint.opacity(0.85)))
                    }
                    .buttonStyle(.plain)
                    Button(intent: PadSaveIntent()) { PadKey(label: "✓", tint: accent) }.buttonStyle(.plain).frame(width: 40)
                }
                .frame(height: 26)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity))
        }
        return AnyView(VStack(alignment: .leading, spacing: 6) {
            HStack {
                Button(intent: PadTypeIntent()) {
                    Text(isExp ? "💸 Expense" : "💰 Income").font(.caption.weight(.bold)).foregroundColor(.white)
                        .padding(.horizontal, 9).padding(.vertical, 4).background(Capsule().fill(tint))
                }
                .buttonStyle(.plain)
                Spacer()
                Text(lastSaved() ?? "No need to open the app").font(.caption2).foregroundColor(dim).lineLimit(1)
            }
            Text("\(cur) \(amt)").font(.system(size: family == .systemLarge ? 30 : 24, weight: .bold, design: .rounded))
                .foregroundColor(.white).lineLimit(1).minimumScaleFactor(0.5).rolling()
            HStack(spacing: 5) {
                ForEach(Array(cats.prefix(family == .systemLarge ? 4 : 3).enumerated()), id: \.offset) { i, c in
                    Button(intent: PadCatIntent(i)) {
                        Text("\(c.emoji) \(c.name)").font(.system(size: 11, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
                            .foregroundColor(.white).frame(maxWidth: .infinity).padding(.vertical, 5)
                            .background(RoundedRectangle(cornerRadius: 9).fill(i == sel ? tint.opacity(0.85) : Color.white.opacity(0.1)))
                    }
                    .buttonStyle(.plain)
                }
            }
            if family == .systemLarge {
                VStack(spacing: 5) {
                    ForEach([["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], [".", "0", "⌫"]], id: \.self) { row in
                        HStack(spacing: 5) {
                            ForEach(row, id: \.self) { k in
                                Button(intent: PadKeyIntent(k)) { PadKey(label: k) }.buttonStyle(.plain)
                            }
                        }
                    }
                }
            } else {
                HStack(spacing: 5) {
                    ForEach(["+1", "+5", "+10", "+50", "C"], id: \.self) { k in
                        Button(intent: PadKeyIntent(k)) { PadKey(label: k) }.buttonStyle(.plain)
                    }
                }
            }
            Button(intent: PadSaveIntent()) {
                PadKey(label: "Save ✓", tint: accent)
            }
            .buttonStyle(.plain)
            .frame(height: family == .systemLarge ? 40 : 30)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading))
    }
}

struct PadWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MonyPad", provider: Provider()) { e in
            PadView(e: e).widgetBackground()
        }
        .configurationDisplayName("Quick entry (keypad)")
        .description("Type the amount, pick a category, Save — right on the Home Screen. The app doesn't open.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

// ═════════ Control Center & Lock Screen buttons (iOS 18) ═════════
// These run Money Note's actions in a system pop-up — "How much?" → "Which category?" — without opening the app.

struct WidgetExpenseCats: DynamicOptionsProvider {
    func results() async throws -> [String] {
        (MonyShared.defaults?.dictionary(forKey: "mony.quick.categories") as? [String: [String]])?["expense"].flatMap { $0.isEmpty ? nil : $0 }
            ?? ["Food", "Groceries", "Eating Out", "Transportation", "Shopping", "Bills", "Health", "Other"]
    }
}
struct WidgetIncomeCats: DynamicOptionsProvider {
    func results() async throws -> [String] {
        (MonyShared.defaults?.dictionary(forKey: "mony.quick.categories") as? [String: [String]])?["income"].flatMap { $0.isEmpty ? nil : $0 }
            ?? ["Salary", "Business", "Freelance", "Gifts", "Refund", "Other Income"]
    }
}

@available(iOS 18.0, *)
struct ControlSpendIntent: AppIntent {
    static var title: LocalizedStringResource = "Add expense"
    static var description = IntentDescription("Asks how much, which category and a note — without opening Money Note.")
    static var openAppWhenRun: Bool = false
    static var isDiscoverable: Bool = false
    @Parameter(title: "Amount", requestValueDialog: IntentDialog("How much did you spend?")) var amount: Double
    @Parameter(title: "Category", requestValueDialog: IntentDialog("Which category?"), optionsProvider: WidgetExpenseCats()) var category: String
    @Parameter(title: "Note", requestValueDialog: IntentDialog("Add a note? (optional)")) var note: String?
    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard amount > 0, amount < 1_000_000_000 else { throw $amount.needsValueError("Please enter an amount above zero.") }
        Pad.queue(type: "expense", amount: amount, category: category, categoryId: nil, note: note)
        return .result(dialog: IntentDialog("Saved \(Pad.num(amount)) · \(category) ✓"))
    }
}

@available(iOS 18.0, *)
struct ControlIncomeIntent: AppIntent {
    static var title: LocalizedStringResource = "Add income"
    static var openAppWhenRun: Bool = false
    static var isDiscoverable: Bool = false
    @Parameter(title: "Amount", requestValueDialog: IntentDialog("How much did you receive?")) var amount: Double
    @Parameter(title: "Category", requestValueDialog: IntentDialog("Which category?"), optionsProvider: WidgetIncomeCats()) var category: String
    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard amount > 0, amount < 1_000_000_000 else { throw $amount.needsValueError("Please enter an amount above zero.") }
        Pad.queue(type: "income", amount: amount, category: category, categoryId: nil, note: nil)
        return .result(dialog: IntentDialog("Saved \(Pad.num(amount)) · \(category) ✓"))
    }
}

@available(iOS 18.0, *)
struct SpendControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "MonySpendControl") {
            ControlWidgetButton(action: ControlSpendIntent()) {
                Label("Add expense", systemImage: "minus.circle.fill")
            }
        }
        .displayName("Add expense")
        .description("Asks how much and which category in a pop-up. Money Note stays closed.")
    }
}

@available(iOS 18.0, *)
struct IncomeControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "MonyIncomeControl") {
            ControlWidgetButton(action: ControlIncomeIntent()) {
                Label("Add income", systemImage: "plus.circle.fill")
            }
        }
        .displayName("Add income")
        .description("Record money that came in, from a pop-up.")
    }
}

@available(iOS 18.0, *)
struct WaterControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "MonyWaterControl") {
            ControlWidgetButton(action: LogWaterIntent(ml: 250)) {
                Label("+250 ml water", systemImage: "drop.fill")
            }
        }
        .displayName("Log water")
        .description("One tap adds a glass of water.")
    }
}
