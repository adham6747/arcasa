import UIKit
import Capacitor

/// The app's web view, with Arcasa's own native plugins registered (they live in this app, not in npm packages).
/// SceneDelegate makes it; Main.storyboard names it too.
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(RoomScanPlugin())
        bridge?.registerPluginInstance(ARMeasurePlugin())
        bridge?.registerPluginInstance(AppearancePlugin())
    }

    /// The last appearance the web app chose, applied before it has loaded, so the status bar is right from the start.
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        view.window?.overrideUserInterfaceStyle = AppearancePlugin.style(UserDefaults.standard.string(forKey: AppearancePlugin.key))
    }
}

/// White, Black or Auto, chosen in the web app's Account > Appearance (public/js/theme.js, docs/whitemode.md).
/// iOS follows it, so the status bar's clock and battery stay readable (light on Black, dark on White) and native
/// alerts and pickers match. Auto hands the choice back to iOS, so the phone's own light or dark setting keeps
/// reaching the web page.
///
/// From JavaScript (registered in MainViewController):
///   Capacitor.Plugins.Appearance.set({ theme: "auto" | "white" | "black" })
@objc(AppearancePlugin)
public class AppearancePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppearancePlugin"
    public let jsName = "Appearance"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)
    ]

    static let key = "arcasa.theme"

    static func style(_ theme: String?) -> UIUserInterfaceStyle {
        switch theme {
        case "white": return .light
        case "black": return .dark
        default: return .unspecified
        }
    }

    @objc func set(_ call: CAPPluginCall) {
        let theme = call.getString("theme") ?? "auto"
        UserDefaults.standard.set(theme, forKey: AppearancePlugin.key)
        DispatchQueue.main.async { [weak self] in
            let controller = self?.bridge?.viewController
            controller?.view.window?.overrideUserInterfaceStyle = AppearancePlugin.style(theme)
            controller?.setNeedsStatusBarAppearanceUpdate()
            call.resolve()
        }
    }
}
