import Foundation
import Capacitor
import UIKit
import WidgetKit

/// Home-screen widgets: the app saves a small summary in the shared App Group, the widget shows it.
/// JavaScript name: MonyWidgetsIOS (see src/lib/iosWidget.ts)
@objc(MonyWidgetsPlugin)
public class MonyWidgetsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MonyWidgetsPlugin"
    public let jsName = "MonyWidgetsIOS"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takeAction", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setQuick", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takeQuick", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "diagnose", returnType: CAPPluginReturnPromise),
    ]

    /// Do the app and the widgets really share storage? (sideloading can break the App Group)
    @objc func diagnose(_ call: CAPPluginCall) {
        let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: MonyWidgetsPlugin.groupID) != nil
        let ping = MonyWidgetsPlugin.shared?.dictionary(forKey: "ext.ping")
        call.resolve([
            "group": MonyWidgetsPlugin.groupID,
            "container": container,
            "widgetSeenAt": (ping?["at"] as? Double).map { $0 * 1000 } ?? NSNull(),
            "widgetGroup": ping?["group"] as? String ?? NSNull(),
            "timeSensitive": MonyWidgetsPlugin.timeSensitiveAllowed,
        ])
    }

    /// The entitlements this install was really signed with (sideloading with a free Apple ID drops some).
    static let profileEntitlements: [String: Any] = {
        guard let p = Bundle.main.path(forResource: "embedded", ofType: "mobileprovision"),
              let raw = try? Data(contentsOf: URL(fileURLWithPath: p)),
              let text = String(data: raw, encoding: .isoLatin1),
              let a = text.range(of: "<?xml"), let b = text.range(of: "</plist>"),
              let plist = try? PropertyListSerialization.propertyList(from: Data(String(text[a.lowerBound..<b.upperBound]).utf8), format: nil) as? [String: Any],
              let ent = plist["Entitlements"] as? [String: Any] else { return [:] }
        return ent
    }()
    /// Time Sensitive notifications need Apple's entitlement in the signing profile. Without it iOS
    /// silently drops every notification marked Time Sensitive, so the app must send them as normal ones.
    static let timeSensitiveAllowed: Bool = (profileEntitlements["com.apple.developer.usernotifications.time-sensitive"] as? Bool) == true

    static let group = "group.com.monynote.app"
    /// the App Group really granted to this install (sideloading tools may rename it) — read from the signing profile
    static let groupID: String = {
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
        names.append(group)
        return names.first { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) != nil } ?? group
    }()
    static var shared: UserDefaults? { UserDefaults(suiteName: groupID) }
    /// set when the widget's "+" opened the app (monynote://add)
    static var pendingAction: String?
    static let actionNote = Notification.Name("MonyWidgetAction")

    override public func load() {
        NotificationCenter.default.addObserver(forName: MonyWidgetsPlugin.actionNote, object: nil, queue: .main) { [weak self] _ in
            self?.notifyListeners("action", data: [:])
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        guard let json = call.getString("json") else { return call.reject("json missing") }
        MonyWidgetsPlugin.shared?.set(json, forKey: "summary")
        if let f = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: MonyWidgetsPlugin.groupID)?.appendingPathComponent("summary.json") {
            try? json.write(to: f, atomically: true, encoding: .utf8)
        }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    /// categories + currency for the Siri / Back Tap "Add expense" questions
    @objc func setQuick(_ call: CAPPluginCall) {
        var cats: [String: [String]] = [:]
        if let c = call.getObject("categories") {
            for key in ["expense", "income"] { cats[key] = (c[key] as? [String])?.prefix(40).map { String($0.prefix(40)) } ?? [] }
        }
        UserDefaults.standard.set(cats, forKey: "mony.quick.categories")
        UserDefaults.standard.set(String((call.getString("currency") ?? "").prefix(6)), forKey: "mony.quick.currency")
        // the widgets and Control Center buttons run outside the app: give them the same list
        MonyWidgetsPlugin.shared?.set(cats, forKey: "mony.quick.categories")
        MonyWidgetsPlugin.shared?.set(String((call.getString("currency") ?? "").prefix(6)), forKey: "mony.quick.currency")
        MonyWidgetsPlugin.setDynamicShortcuts(call.getObject("favorite"), water: call.getInt("water"))
        call.resolve()
    }

    /// long-press quick actions on the app icon → same paths as the widget links
    static func handleShortcut(_ item: UIApplicationShortcutItem) {
        let info = item.userInfo ?? [:]
        let link: String
        switch item.type {
        case "com.monynote.add-income": link = "monynote://add?type=income"
        case "com.monynote.scan": link = "monynote://add?type=expense&scan=1"
        case "com.monynote.water": link = "monynote://water?ml=\((info["ml"] as? Int) ?? 250)"
        case "com.monynote.category": link = "monynote://add?type=expense&cat=\((info["cat"] as? Int) ?? 0)"
        default: link = "monynote://add?type=expense"
        }
        if let u = URL(string: link) { handle(u) }
    }

    /// the changing quick actions: your #1 favourite category, and water (or Scan receipt)
    static func setDynamicShortcuts(_ fav: [String: Any]?, water: Int?) {
        var items: [UIApplicationShortcutItem] = []
        if let fav = fav, let id = fav["id"] as? Int, let name = fav["name"] as? String {
            let emoji = (fav["emoji"] as? String) ?? ""
            items.append(UIApplicationShortcutItem(type: "com.monynote.category", localizedTitle: "\(emoji) \(name)".trimmingCharacters(in: .whitespaces), localizedSubtitle: "Add expense", icon: UIApplicationShortcutIcon(systemImageName: "star"), userInfo: ["cat": id as NSNumber]))
        }
        if let ml = water, ml > 0 {
            items.append(UIApplicationShortcutItem(type: "com.monynote.water", localizedTitle: "+\(ml) ml water", localizedSubtitle: "Water tracker", icon: UIApplicationShortcutIcon(systemImageName: "drop"), userInfo: ["ml": ml as NSNumber]))
        } else {
            items.append(UIApplicationShortcutItem(type: "com.monynote.scan", localizedTitle: "Scan receipt", localizedSubtitle: nil, icon: UIApplicationShortcutIcon(systemImageName: "doc.text.viewfinder"), userInfo: nil))
        }
        DispatchQueue.main.async { UIApplication.shared.shortcutItems = items }
    }

    /// entries saved from Siri / Shortcuts / Back Tap while the app was closed
    @objc func takeQuick(_ call: CAPPluginCall) {
        var list = (UserDefaults.standard.array(forKey: "mony.quick.pending") as? [[String: Any]]) ?? []
        UserDefaults.standard.removeObject(forKey: "mony.quick.pending")
        // one-tap presets saved straight from the home-screen widget (shared App Group)
        var water: [[String: Any]] = []
        // bank messages saved by the "Save bank message" action (Shortcuts automations, Siri)
        var captures = (UserDefaults.standard.array(forKey: "mony.capture.pending") as? [[String: Any]]) ?? []
        UserDefaults.standard.removeObject(forKey: "mony.capture.pending")
        if let g = MonyWidgetsPlugin.shared {
            list += (g.array(forKey: "mony.quick.pending") as? [[String: Any]]) ?? []
            g.removeObject(forKey: "mony.quick.pending")
            water = (g.array(forKey: "mony.water.pending") as? [[String: Any]]) ?? []
            g.removeObject(forKey: "mony.water.pending")
            captures += (g.array(forKey: "mony.capture.pending") as? [[String: Any]]) ?? []
            g.removeObject(forKey: "mony.capture.pending")
        }
        call.resolve(["items": list, "water": water, "captures": captures])
    }

    @objc func takeAction(_ call: CAPPluginCall) {
        let a = MonyWidgetsPlugin.pendingAction
        MonyWidgetsPlugin.pendingAction = nil
        call.resolve(["action": a ?? NSNull()])
    }

    /// monynote://add from the widget
    static func handle(_ url: URL) {
        guard url.scheme == "monynote" else { return }
        switch url.host {
        case "add":
            // monynote://add?type=expense&cat=123&amount=15 (widgets) — only simple, known keys are kept
            let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.filter { ["type", "cat", "amount", "scan"].contains($0.name) } ?? []
            var c = URLComponents()
            c.queryItems = items.isEmpty ? nil : items
            pendingAction = "add" + (c.percentEncodedQuery.map { "?" + $0 } ?? "")
        case "water":
            // monynote://water?ml=250 → log water;  monynote://water → open the water tracker
            let ml = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "ml" })?.value.flatMap { Int($0) }
            if let ml = ml, ml > 0, ml <= 5000 { pendingAction = "water:\(ml)" } else { pendingAction = "water" }
        case "bills":
            pendingAction = "bills"
        case "widget":
            // monynote://widget?id=123 → open the screen that widget belongs to
            let id = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "id" })?.value ?? ""
            guard !id.isEmpty, id.count < 20, id.allSatisfy({ $0.isNumber }) else { return }
            pendingAction = "widget:" + id
        default:
            return
        }
        NotificationCenter.default.post(name: actionNote, object: nil)
    }
}