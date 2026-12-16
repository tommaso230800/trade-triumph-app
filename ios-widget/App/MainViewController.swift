import Capacitor

/// Registra il plugin locale WidgetAMG (Capacitor 8 non scopre da solo i
/// plugin scritti dentro l'app). In Main.storyboard la classe del controller
/// principale va impostata su MainViewController.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(WidgetAMGPlugin())
    }
}
