/**
 * Widget per la Home dell'iPhone (WidgetKit, solo app iOS nativa).
 *
 * Il widget NON legge il database e NON conserva credenziali: mostra soltanto
 * i numeri che l'app ha già calcolato in Dashboard (stessa fonte, stessi
 * numeri). L'app li passa al widget tramite il plugin nativo "WidgetAMG"
 * (ios-widget/App/WidgetAMGPlugin.swift), che li salva nel gruppo di app
 * condiviso e chiede a iOS di ridisegnare il widget.
 *
 * I pulsanti del widget aprono l'app con un link amghoreca://… che il plugin
 * inoltra qui come evento "apri": si naviga solo verso i percorsi ammessi.
 *
 * Sul web e su Android ogni funzione è un'operazione vuota.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export type DatiWidget = {
  /** Fatturato del mese in corso (come la Dashboard, periodo "Mese"). */
  fatturatoMese: number;
  /** Stesso periodo dell'anno scorso; null se non disponibile. */
  fatturatoAnnoScorso: number | null;
  /** Variazione percentuale già calcolata dalla Dashboard; null = N/D. */
  variazionePct: number | null;
  /** Ordini con stato "In attesa". */
  ordiniInAttesa: number;
  /** Promemoria da fare con data oggi o già passata. */
  promemoriaOggi: number;
  /** Titoli dei primi promemoria (max 3) per il widget medio. */
  promemoriaTitoli: string[];
  /** Etichetta del mese, es. "dicembre 2026". */
  mese: string;
  /** Momento del calcolo (ISO), mostrato come "agg. 14:32". */
  aggiornatoAlle: string;
};

type WidgetAMGPlugin = {
  salva(opzioni: { json: string }): Promise<void>;
  cancella(): Promise<void>;
  addListener(evento: "apri", cb: (e: { url: string }) => void): Promise<PluginListenerHandle>;
};

const WidgetAMG = registerPlugin<WidgetAMGPlugin>("WidgetAMG");

export function widgetDisponibile(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios";
}

/** Percorsi raggiungibili dai pulsanti del widget (nient'altro). */
const PERCORSI: Record<string, string> = {
  dashboard: "/",
  "ordini/nuovo": "/ordini?nuovo=1",
  "ordini/in-attesa": "/ordini",
  cerca: "/clienti?cerca=1",
  promemoria: "/promemoria",
  "promemoria/nuovo": "/promemoria?nuovo=1",
};

/**
 * amghoreca://ordini/nuovo → "/ordini?nuovo=1". Qualsiasi altro link → null.
 */
export function percorsoDaLink(url: string): string | null {
  const m = /^amghoreca:\/\/([a-z/-]+?)\/?$/i.exec(url.trim());
  if (!m) return null;
  return PERCORSI[m[1].toLowerCase()] ?? null;
}

const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

export function componiDatiWidget(input: {
  fatturatoMese: number;
  fatturatoAnnoScorso: number | null;
  variazionePct: number | null;
  ordini: Array<{ status?: string | null }>;
  promemoria: Array<{ titolo: string; stato?: string | null; data_promemoria?: string | null }>;
  oggi: Date;
}): DatiWidget {
  const giorno = `${input.oggi.getFullYear()}-${String(input.oggi.getMonth() + 1).padStart(2, "0")}-${String(input.oggi.getDate()).padStart(2, "0")}`;
  const daFare = input.promemoria
    .filter((p) => p.stato !== "fatto" && !!p.data_promemoria && p.data_promemoria.slice(0, 10) <= giorno)
    .sort((a, b) => (a.data_promemoria ?? "").localeCompare(b.data_promemoria ?? ""));
  return {
    fatturatoMese: input.fatturatoMese,
    fatturatoAnnoScorso: input.fatturatoAnnoScorso,
    variazionePct: input.variazionePct,
    ordiniInAttesa: input.ordini.filter((o) => o.status === "in_attesa").length,
    promemoriaOggi: daFare.length,
    promemoriaTitoli: daFare.slice(0, 3).map((p) => p.titolo),
    mese: `${MESI[input.oggi.getMonth()]} ${input.oggi.getFullYear()}`,
    aggiornatoAlle: input.oggi.toISOString(),
  };
}

let ultimoInviato = "";

/** Passa i dati al widget (solo se cambiati rispetto all'ultimo invio). */
export async function pubblicaWidget(dati: DatiWidget): Promise<void> {
  if (!widgetDisponibile()) return;
  const { aggiornatoAlle: _ignora, ...confronto } = dati;
  const firma = JSON.stringify(confronto);
  if (firma === ultimoInviato) return;
  try {
    await WidgetAMG.salva({ json: JSON.stringify(dati) });
    ultimoInviato = firma;
  } catch {
    // Plugin assente (app non ancora ricompilata): il widget resta com'è.
  }
}

/** All'uscita dall'account il widget non deve mostrare più nulla. */
export async function svuotaWidget(): Promise<void> {
  if (!widgetDisponibile()) return;
  ultimoInviato = "";
  try {
    await WidgetAMG.cancella();
  } catch {
    /* plugin assente */
  }
}

export async function ascoltaLinkWidget(vai: (percorso: string) => void): Promise<() => void> {
  if (!widgetDisponibile()) return () => {};
  try {
    const h = await WidgetAMG.addListener("apri", ({ url }) => {
      const p = percorsoDaLink(url);
      if (p) vai(p);
    });
    return () => void h.remove();
  } catch {
    return () => {};
  }
}
