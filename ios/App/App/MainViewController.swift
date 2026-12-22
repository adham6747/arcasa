import UIKit
import Capacitor

/// The app's web view, with Arcasa's own native plugins registered (they live in this app, not in npm packages).
/// SceneDelegate makes it; Main.storyboard names it too.
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(RoomScanPlugin())
        bridge?.registerPluginInstance(ARMeasurePlugin())
    }
}
