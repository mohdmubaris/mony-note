import Foundation
import Capacitor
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
    ]

    static let group = "group.com.monynote.app"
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
        UserDefaults(suiteName: MonyWidgetsPlugin.group)?.set(json, forKey: "summary")
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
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
            pendingAction = "add"
        case "water":
            // monynote://water?ml=250 → log water;  monynote://water → open the water tracker
            let ml = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "ml" })?.value.flatMap { Int($0) }
            if let ml = ml, ml > 0, ml <= 5000 { pendingAction = "water:\(ml)" } else { pendingAction = "water" }
        default:
            return
        }
        NotificationCenter.default.post(name: actionNote, object: nil)
    }
}