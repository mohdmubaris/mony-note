import UIKit
import Capacitor

/// The app's web view controller, plus Money Note's own native plugins.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(MonyWidgetsPlugin())
    }
}