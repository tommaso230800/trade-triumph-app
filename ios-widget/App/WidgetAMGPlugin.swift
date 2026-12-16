import Foundation
import Capacitor
import WidgetKit

/// Ponte app → widget.
/// - salva: riceve dalla Dashboard i numeri già calcolati (JSON) e li mette nel
///   gruppo di app condiviso, poi chiede a iOS di ridisegnare il widget.
/// - cancella: svuota il widget all'uscita dall'account.
/// - evento "apri": inoltra all'app i link amghoreca://… toccati nel widget.
/// Nessuna credenziale passa al widget: solo numeri e titoli già visibili in app.
@objc(WidgetAMGPlugin)
public class WidgetAMGPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WidgetAMGPlugin"
    public let jsName = "WidgetAMG"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "salva", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancella", returnType: CAPPluginReturnPromise)
    ]

    static let gruppo = "group.com.amg.horeca"
    static let chiave = "amg.widget.dati"

    public override func load() {
        NotificationCenter.default.addObserver(
            self, selector: #selector(linkAperto(_:)),
            name: Notification.Name.capacitorOpenURL, object: nil)
        // Avvio a freddo dal widget: il link è arrivato prima che la pagina fosse pronta.
        if let url = ApplicationDelegateProxy.shared.lastURL, url.scheme == "amghoreca" {
            notifyListeners("apri", data: ["url": url.absoluteString], retainUntilConsumed: true)
        }
    }

    @objc func linkAperto(_ notifica: Notification) {
        guard let dati = notifica.object as? [String: Any],
              let url = dati["url"] as? URL, url.scheme == "amghoreca" else { return }
        notifyListeners("apri", data: ["url": url.absoluteString], retainUntilConsumed: true)
    }

    @objc func salva(_ call: CAPPluginCall) {
        guard let json = call.getString("json"), let defaults = UserDefaults(suiteName: Self.gruppo) else {
            call.reject("Gruppo di app non configurato")
            return
        }
        defaults.set(json, forKey: Self.chiave)
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    @objc func cancella(_ call: CAPPluginCall) {
        UserDefaults(suiteName: Self.gruppo)?.removeObject(forKey: Self.chiave)
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }
}
