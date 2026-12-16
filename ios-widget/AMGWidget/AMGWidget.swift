import WidgetKit
import SwiftUI

// MARK: - Dati (scritti dall'app, mai calcolati qui)

struct DatiWidget: Codable {
    let fatturatoMese: Double
    let fatturatoAnnoScorso: Double?
    let variazionePct: Double?
    let ordiniInAttesa: Int
    let promemoriaOggi: Int
    let promemoriaTitoli: [String]
    let mese: String
    let aggiornatoAlle: String
}

enum Archivio {
    static let gruppo = "group.com.amg.horeca"
    static let chiave = "amg.widget.dati"

    static func leggi() -> DatiWidget? {
        guard let json = UserDefaults(suiteName: gruppo)?.string(forKey: chiave),
              let data = json.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(DatiWidget.self, from: data)
    }
}

// MARK: - Formati italiani

enum Formato {
    static let euro: NumberFormatter = {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "it_IT")
        f.numberStyle = .currency
        f.currencyCode = "EUR"
        f.maximumFractionDigits = 0
        return f
    }()

    static func importo(_ v: Double) -> String { euro.string(from: NSNumber(value: v)) ?? "N/D" }

    static func percentuale(_ v: Double) -> String {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "it_IT")
        f.maximumFractionDigits = 1
        f.minimumFractionDigits = 1
        let s = f.string(from: NSNumber(value: abs(v))) ?? "0,0"
        return (v >= 0 ? "+" : "−") + s + "%"
    }

    static func ora(_ iso: String) -> String {
        let p = ISO8601DateFormatter()
        p.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let d = p.date(from: iso) ?? ISO8601DateFormatter().date(from: iso) else { return "" }
        let f = DateFormatter()
        f.locale = Locale(identifier: "it_IT")
        f.dateFormat = Calendar.current.isDateInToday(d) ? "'agg.' HH:mm" : "'agg.' d MMM HH:mm"
        return f.string(from: d)
    }
}

// MARK: - Timeline

struct Voce: TimelineEntry {
    let date: Date
    let dati: DatiWidget?
}

struct Fornitore: TimelineProvider {
    func placeholder(in context: Context) -> Voce { Voce(date: .now, dati: nil) }
    func getSnapshot(in context: Context, completion: @escaping (Voce) -> Void) {
        completion(Voce(date: .now, dati: Archivio.leggi()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Voce>) -> Void) {
        // I dati arrivano dall'app (reloadAllTimelines). Il ricaricamento orario
        // serve solo ad aggiornare la scritta "agg." e il cambio di giorno.
        let voce = Voce(date: .now, dati: Archivio.leggi())
        completion(Timeline(entries: [voce], policy: .after(.now.addingTimeInterval(3600))))
    }
}

// MARK: - Viste

struct Variazione: View {
    let pct: Double?
    var body: some View {
        if let pct {
            // Colore di stato: verde in crescita, rosso in calo.
            Text(Formato.percentuale(pct))
                .font(.caption.weight(.semibold)).monospacedDigit()
                .foregroundStyle(pct >= 0 ? Color.green : Color.red)
        } else {
            Text("N/D").font(.caption).foregroundStyle(.secondary)
        }
    }
}

struct Protagonista: View {
    let d: DatiWidget
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Fatturato · \(d.mese)").font(.caption2).foregroundStyle(.secondary).lineLimit(1)
            Text(Formato.importo(d.fatturatoMese))
                .font(.title2.weight(.bold)).monospacedDigit()
                .minimumScaleFactor(0.6).lineLimit(1)
            HStack(spacing: 4) {
                Variazione(pct: d.variazionePct)
                Text("vs anno scorso").font(.caption2).foregroundStyle(.secondary).lineLimit(1)
            }
        }
    }
}

struct Vuoto: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("AMG HORECA").font(.caption.weight(.semibold))
            Text("Apri l'app per vedere i dati del mese.").font(.caption2).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

struct Azione: View {
    let titolo: String
    let simbolo: String
    let link: String
    var body: some View {
        Link(destination: URL(string: link)!) {
            Label(titolo, systemImage: simbolo)
                .font(.caption2.weight(.semibold))
                .lineLimit(1)
                .frame(maxWidth: .infinity, minHeight: 32)
                .background(Color.accentColor.opacity(0.12), in: RoundedRectangle(cornerRadius: 8))
        }
    }
}

struct WidgetPiccolo: View {
    let d: DatiWidget?
    var body: some View {
        if let d {
            VStack(alignment: .leading, spacing: 8) {
                Protagonista(d: d)
                Spacer(minLength: 0)
                HStack {
                    Label("\(d.ordiniInAttesa)", systemImage: "clock")
                        .font(.caption.weight(.semibold)).monospacedDigit()
                        .foregroundStyle(d.ordiniInAttesa > 0 ? Color.orange : Color.secondary)
                    Spacer()
                    Text(Formato.ora(d.aggiornatoAlle)).font(.caption2).foregroundStyle(.tertiary)
                }
            }
            .widgetURL(URL(string: "amghoreca://dashboard"))
        } else {
            Vuoto().widgetURL(URL(string: "amghoreca://dashboard"))
        }
    }
}

struct WidgetMedio: View {
    let d: DatiWidget?
    var body: some View {
        if let d {
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .top, spacing: 12) {
                    Link(destination: URL(string: "amghoreca://dashboard")!) { Protagonista(d: d) }
                    Spacer(minLength: 0)
                    VStack(alignment: .trailing, spacing: 4) {
                        Link(destination: URL(string: "amghoreca://ordini/in-attesa")!) {
                            Text("\(d.ordiniInAttesa) in attesa")
                                .font(.caption.weight(.semibold)).monospacedDigit()
                                .foregroundStyle(d.ordiniInAttesa > 0 ? Color.orange : Color.secondary)
                        }
                        Link(destination: URL(string: "amghoreca://promemoria")!) {
                            Text(d.promemoriaOggi == 1 ? "1 promemoria" : "\(d.promemoriaOggi) promemoria")
                                .font(.caption).monospacedDigit()
                                .foregroundStyle(d.promemoriaOggi > 0 ? Color.primary : Color.secondary)
                        }
                        if let primo = d.promemoriaTitoli.first {
                            Text(primo).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
                        }
                    }
                }
                Spacer(minLength: 0)
                HStack(spacing: 8) {
                    Azione(titolo: "Ordine", simbolo: "plus", link: "amghoreca://ordini/nuovo")
                    Azione(titolo: "Cerca", simbolo: "magnifyingglass", link: "amghoreca://cerca")
                    Azione(titolo: "Promemoria", simbolo: "bell", link: "amghoreca://promemoria/nuovo")
                }
            }
        } else {
            VStack(alignment: .leading, spacing: 8) {
                Vuoto()
                HStack(spacing: 8) {
                    Azione(titolo: "Ordine", simbolo: "plus", link: "amghoreca://ordini/nuovo")
                    Azione(titolo: "Cerca", simbolo: "magnifyingglass", link: "amghoreca://cerca")
                }
            }
        }
    }
}

struct VistaWidget: View {
    @Environment(\.widgetFamily) var famiglia
    let voce: Voce
    var body: some View {
        Group {
            switch famiglia {
            case .systemMedium: WidgetMedio(d: voce.dati)
            default: WidgetPiccolo(d: voce.dati)
            }
        }
        .containerBackground(.fill.tertiary, for: .widget)
    }
}

// MARK: - Widget

struct AMGWidget: Widget {
    let kind = "AMGWidget"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: Fornitore()) { voce in
            VistaWidget(voce: voce)
        }
        .configurationDisplayName("AMG HORECA")
        .description("Fatturato del mese, ordini in attesa e azioni rapide.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@main
struct AMGWidgetBundle: WidgetBundle {
    var body: some Widget { AMGWidget() }
}
