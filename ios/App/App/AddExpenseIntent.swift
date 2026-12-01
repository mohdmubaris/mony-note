import AppIntents
import Foundation

// "Add expense" / "Add income" for Siri, Shortcuts, Back Tap, the Action Button and home-screen shortcuts.
// Asks: How much? → Which category? → Note (optional) — then saves without opening the app.
// The entry waits on the phone and is added to Money Note the next time the app opens.

enum QuickStore {
    static let pendingKey = "mony.quick.pending"
    static let catsKey = "mony.quick.categories"
    static let currencyKey = "mony.quick.currency"
    static let defaults = UserDefaults.standard

    static func categories(_ type: String) -> [String] {
        let all = defaults.dictionary(forKey: catsKey) as? [String: [String]]
        let list = all?[type] ?? []
        if !list.isEmpty { return list }
        return type == "income"
            ? ["Salary", "Business", "Freelance", "Gifts", "Refund", "Other Income"]
            : ["Food", "Groceries", "Eating Out", "Transportation", "Shopping", "Bills", "Health", "Other"]
    }

    static func add(type: String, amount: Double, category: String, note: String?) {
        var list = (defaults.array(forKey: pendingKey) as? [[String: Any]]) ?? []
        var e: [String: Any] = ["type": type, "amount": amount, "category": category, "at": Date().timeIntervalSince1970 * 1000]
        if let n = note?.trimmingCharacters(in: .whitespacesAndNewlines), !n.isEmpty { e["note"] = String(n.prefix(120)) }
        list.append(e)
        defaults.set(Array(list.suffix(200)), forKey: pendingKey)
    }

    static func money(_ v: Double) -> String {
        let cur = defaults.string(forKey: currencyKey) ?? ""
        let f = NumberFormatter()
        f.numberStyle = .decimal
        f.maximumFractionDigits = 2
        return (cur.isEmpty ? "" : cur + " ") + (f.string(from: NSNumber(value: v)) ?? String(v))
    }
}

@available(iOS 16.0, *)
struct ExpenseCategories: DynamicOptionsProvider {
    func results() async throws -> [String] { QuickStore.categories("expense") }
}

@available(iOS 16.0, *)
struct IncomeCategories: DynamicOptionsProvider {
    func results() async throws -> [String] { QuickStore.categories("income") }
}

@available(iOS 16.0, *)
struct AddExpenseIntent: AppIntent {
    static var title: LocalizedStringResource = "Add expense"
    static var description = IntentDescription("Record a spending in Money Note in seconds, without opening the app.")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Amount", requestValueDialog: IntentDialog("How much did you spend?"))
    var amount: Double

    @Parameter(title: "Category", requestValueDialog: IntentDialog("Which category?"), optionsProvider: ExpenseCategories())
    var category: String

    @Parameter(title: "Note", requestValueDialog: IntentDialog("Add a note? (optional)"))
    var note: String?

    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard amount > 0, amount < 1_000_000_000 else { throw $amount.needsValueError("Please enter an amount above zero.") }
        if note == nil { note = try? await $note.requestValue() }
        QuickStore.add(type: "expense", amount: amount, category: category, note: note)
        return .result(dialog: IntentDialog("Saved \(QuickStore.money(amount)) · \(category) ✓"))
    }
}

@available(iOS 16.0, *)
struct AddIncomeIntent: AppIntent {
    static var title: LocalizedStringResource = "Add income"
    static var description = IntentDescription("Record money you received in Money Note, without opening the app.")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Amount", requestValueDialog: IntentDialog("How much did you receive?"))
    var amount: Double

    @Parameter(title: "Category", requestValueDialog: IntentDialog("Which category?"), optionsProvider: IncomeCategories())
    var category: String

    @Parameter(title: "Note", requestValueDialog: IntentDialog("Add a note? (optional)"))
    var note: String?

    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard amount > 0, amount < 1_000_000_000 else { throw $amount.needsValueError("Please enter an amount above zero.") }
        if note == nil { note = try? await $note.requestValue() }
        QuickStore.add(type: "income", amount: amount, category: category, note: note)
        return .result(dialog: IntentDialog("Saved \(QuickStore.money(amount)) · \(category) ✓"))
    }
}

/// For Shortcuts automations: "When I get a message from my bank → Save bank message in Money Note".
/// No links to build: the automation passes the message, this asks "What was it for?" in a pop-up and saves it.
@available(iOS 16.0, *)
struct SaveBankMessageIntent: AppIntent {
    static var title: LocalizedStringResource = "Save bank message"
    static var description = IntentDescription("Reads a bank SMS or email (amount, shop, card), asks what it was for and adds it to Money Note — without opening the app.")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Message", description: "The bank SMS or email text", requestValueDialog: IntentDialog("Paste the bank message"))
    var message: String

    @Parameter(title: "Category", requestValueDialog: IntentDialog("What was it for?"), optionsProvider: ExpenseCategories())
    var category: String?

    static var parameterSummary: some ParameterSummary {
        Summary("Save \(\.$message) in Money Note as \(\.$category)")
    }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let text = String(message.trimmingCharacters(in: .whitespacesAndNewlines).prefix(2000))
        guard !text.isEmpty else { throw $message.needsValueError("Which message should I save?") }
        if category == nil { category = try? await $category.requestValue("What was it for?") }
        var list = (QuickStore.defaults.array(forKey: "mony.capture.pending") as? [[String: Any]]) ?? []
        var e: [String: Any] = ["text": text, "at": Date().timeIntervalSince1970 * 1000]
        if let c = category, !c.isEmpty { e["category"] = c }
        list.append(e)
        QuickStore.defaults.set(Array(list.suffix(100)), forKey: "mony.capture.pending")
        if let c = category, !c.isEmpty { return .result(dialog: IntentDialog("Saved as \(c) ✓")) }
        return .result(dialog: IntentDialog("Saved to your Capture Inbox ✓"))
    }
}

/// Shows up by itself in the Shortcuts app and Siri — no setup needed.
@available(iOS 16.0, *)
struct MonyShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: AddExpenseIntent(),
            phrases: ["Add expense in \(.applicationName)", "Record spending in \(.applicationName)", "\(.applicationName) expense"],
            shortTitle: "Add expense",
            systemImageName: "minus.circle.fill"
        )
        AppShortcut(
            intent: SaveBankMessageIntent(),
            phrases: ["Save bank message in \(.applicationName)", "\(.applicationName) bank message"],
            shortTitle: "Save bank message",
            systemImageName: "text.bubble.fill"
        )
        AppShortcut(
            intent: AddIncomeIntent(),
            phrases: ["Add income in \(.applicationName)", "\(.applicationName) income"],
            shortTitle: "Add income",
            systemImageName: "plus.circle.fill"
        )
    }
}
