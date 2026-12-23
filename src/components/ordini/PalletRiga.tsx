import { useId, useState } from "react";
import { Boxes, ChevronDown, ChevronLeft, ChevronRight, AlertTriangle, Undo2 } from "lucide-react";
import { Visualizzatore3D } from "@/components/tre-d/Visualizzatore3D";
import { calcolaPallet, dettaglioPallet, type DettaglioPallet } from "@/lib/pallet";
import { usePreferenza3D } from "@/lib/preferenze3d";
import { cn } from "@/lib/utils";
import { formatCurrency } from "./ordiniShared";

export type PalletRigaProps = {
  prodottoNome: string;
  cartoniPerStrato?: number | null;
  strati?: number | null;
  /** Cartoni venduti e in omaggio dello stesso prodotto in tutto l'ordine. */
  venduti: number;
  omaggio: number;
  pezziSfusi: number;
  /** Cartoni di questa riga: è la quantità che "Completa" modifica. */
  cartoniRiga: number;
  /** Assente = la riga non si può completare (omaggio, sola lettura). */
  onImpostaCartoni?: (cartoni: number) => void;
  /** Variazione del totale ordine con la nuova quantità, dallo stesso calcolo dell'ordine. */
  variazioneTotale?: (cartoni: number) => number;
  /** La riga non registra il pallet: la configurazione è quella attuale del catalogo. */
  configurazioneDaCatalogo?: boolean;
};

const nf = (n: number) => n.toLocaleString("it-IT");
const cartoniTxt = (n: number) => `${nf(n)} ${n === 1 ? "cartone" : "cartoni"}`;

function webglDisponibile() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Schema 2D con gli stessi conteggi: ripiego quando il 3D è spento o non disponibile. */
function SchemaPallet({ dettaglio, strati, selezionato, onSeleziona }: { dettaglio: DettaglioPallet; strati: number; selezionato: number | null; onSeleziona: (s: number | null) => void }) {
  const righe = Array.from({ length: strati }, (_, i) => strati - 1 - i);
  return (
    <div className="rounded-lg border border-border bg-muted/40 p-3" role="group" aria-label="Schema del pallet, strati dall’alto al basso">
      <div className="space-y-1">
        {righe.map((i) => {
          const s = dettaglio.strati[i];
          if (!s) return <div key={i} className="flex h-6 items-center rounded border border-dashed border-border px-2 text-xs text-muted-foreground">Strato {i + 1} · vuoto</div>;
          return (
            <button key={i} type="button" aria-pressed={selezionato === i} onClick={() => onSeleziona(selezionato === i ? null : i)}
              aria-label={`Strato ${i + 1}: ${s.venduti + s.omaggio} cartoni su ${s.venduti + s.omaggio + s.vuoti}`}
              className={cn("flex min-h-11 w-full items-center gap-0.5 rounded px-1 transition-opacity", selezionato !== null && selezionato !== i && "opacity-30", selezionato === i && "ring-2 ring-ring")}>
              {Array.from({ length: s.venduti }, (_, k) => <span key={`v${k}`} className="h-5 min-w-0 flex-1 rounded-sm bg-warning/70" />)}
              {Array.from({ length: s.omaggio }, (_, k) => <span key={`o${k}`} className="h-5 min-w-0 flex-1 rounded-sm bg-success/70" />)}
              {Array.from({ length: s.vuoti }, (_, k) => <span key={`e${k}`} className="h-5 min-w-0 flex-1 rounded-sm border border-dashed border-border" />)}
            </button>
          );
        })}
      </div>
      <div className="mt-2 h-2 rounded-sm bg-muted-foreground/40" aria-hidden />
    </div>
  );
}

/**
 * "Vedi pallet" di una riga d'ordine: pedana, strati pieni, strato parziale, spazi
 * residui e pallet completi. Le aggiunte si applicano solo con un tocco esplicito.
 */
export function PalletRiga({ prodottoNome, cartoniPerStrato, strati, venduti, omaggio, pezziSfusi, cartoniRiga, onImpostaCartoni, variazioneTotale, configurazioneDaCatalogo }: PalletRigaProps) {
  const pannello = useId();
  const preferenza = usePreferenza3D();
  const [aperto, setAperto] = useState(false);
  const [scelto, setScelto] = useState<number | null>(null);
  const [strato, setStrato] = useState<number | null>(null);
  const [richiesto3D, setRichiesto3D] = useState(false);
  const [fallito, setFallito] = useState(false);
  const [proposta, setProposta] = useState<"strato" | "pallet" | null>(null);
  const [applicata, setApplicata] = useState<{ prima: number; dopo: number } | null>(null);

  const cfg = { cartoniPerStrato, strati };
  const r = calcolaPallet(venduti, omaggio, cfg);
  const ok = r.stato === "ok";
  const ultimo = ok ? r.palletTotali - 1 : 0;
  const indice = Math.min(scelto ?? ultimo, ultimo);
  const dettaglio = ok ? dettaglioPallet(indice, venduti, omaggio, cfg) : null;
  const stratoValido = dettaglio && strato !== null && strato < dettaglio.strati.length ? strato : null;
  const mostra3D = !fallito && preferenza !== "off" && (preferenza === "auto" || richiesto3D);
  const selStrato = stratoValido !== null && dettaglio ? dettaglio.strati[stratoValido] : null;

  const aggiunta = proposta === "strato" && ok ? r.mancantiStrato : proposta === "pallet" && ok ? r.mancantiPallet : 0;
  const variazione = aggiunta > 0 && variazioneTotale ? variazioneTotale(cartoniRiga + aggiunta) : null;
  const annullabile = applicata && applicata.dopo === cartoniRiga ? applicata : null;

  const apri3D = () => {
    if (webglDisponibile()) setRichiesto3D(true);
    else setFallito(true);
  };

  return (
    <div className="min-w-0">
      <button type="button" aria-expanded={aperto} aria-controls={pannello} onClick={() => setAperto((a) => !a)}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-order-line bg-order-paper px-3 text-sm font-semibold text-order-ink transition-colors hover:bg-order-surface">
        <span className="flex min-w-0 items-center gap-2"><Boxes className="h-4 w-4 shrink-0" />Vedi pallet</span>
        <span className="flex min-w-0 items-center gap-2 text-xs font-medium tabular-nums text-order-muted">
          {ok && <span className="truncate" data-testid="pallet-sintesi">{r.palletCompleti > 0 ? `${nf(r.palletCompleti)} ${r.palletCompleti === 1 ? "completo" : "completi"}` : ""}{r.palletCompleti > 0 && r.mancantiPallet > 0 ? " · " : ""}{r.mancantiPallet > 0 ? `−${nf(r.mancantiPallet)} al pallet` : ""}</span>}
          <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform duration-200", aperto && "rotate-180")} />
        </span>
      </button>

      {aperto && (
        <div id={pannello} className="mt-3 space-y-3" data-testid="pallet-pannello">
          {r.stato === "configurazione_mancante" && (
            <p className="flex items-start gap-2 text-sm text-order-ink"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <span>Dato da completare: cartoni per strato e strati nella scheda del prodotto. L’ordine si può salvare comunque.</span></p>
          )}
          {r.stato === "quantita_mancante" && (
            <p className="text-sm text-order-muted" data-testid="pallet-vuoto">Nessun cartone su questa riga. Un pallet completo sono {cartoniTxt(r.perPallet)}.</p>
          )}
          {ok && dettaglio && (
            <div className="grid min-w-0 gap-3 lg:grid-cols-2">
              <div className="min-w-0 space-y-2">
                {r.palletTotali > 1 && (
                  <div className="flex items-center justify-between gap-2">
                    <button type="button" aria-label="Pallet precedente" disabled={indice === 0} onClick={() => { setScelto(indice - 1); setStrato(null); }} className="flex h-11 w-11 items-center justify-center rounded-lg border border-order-line disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
                    <p className="text-sm font-semibold tabular-nums text-order-ink" aria-live="polite">Pallet {indice + 1} di {r.palletTotali}{indice < r.palletCompleti ? " · completo" : ""}</p>
                    <button type="button" aria-label="Pallet successivo" disabled={indice === ultimo} onClick={() => { setScelto(indice + 1); setStrato(null); }} className="flex h-11 w-11 items-center justify-center rounded-lg border border-order-line disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
                  </div>
                )}
                {mostra3D ? (
                  <Visualizzatore3D
                    chiave={`${cartoniPerStrato}-${strati}-${dettaglio.venduti}-${dettaglio.omaggio}-${stratoValido}`}
                    crea={async () => (await import("@/components/tre-d/scenaPallet")).creaPallet({ cartoniPerStrato: Number(cartoniPerStrato), strati: Number(strati), riempimento: dettaglio.strati, selezionato: stratoValido })}
                    etichetta={`Pallet di ${prodottoNome}: ${dettaglio.stratiPieni} strati pieni${dettaglio.cartoniStratoParziale ? ` e ${dettaglio.cartoniStratoParziale} cartoni nello strato successivo` : ""}`}
                    onSeleziona={setStrato}
                    onErrore={() => setFallito(true)}
                    onSostituito={() => setRichiesto3D(false)}
                  />
                ) : (
                  <>
                    <SchemaPallet dettaglio={dettaglio} strati={Number(strati)} selezionato={stratoValido} onSeleziona={setStrato} />
                    {fallito ? <p className="text-xs text-order-muted">Modello 3D non disponibile su questo dispositivo: lo schema mostra gli stessi conteggi.</p>
                      : preferenza !== "off" && <button type="button" onClick={apri3D} className="min-h-11 rounded-lg border border-order-line px-3 text-sm font-semibold text-order-ink hover:bg-order-paper">Apri in 3D</button>}
                  </>
                )}
                <p className="text-xs text-order-muted">Schema indicativo, non in scala: le misure dei cartoni non sono registrate.</p>
              </div>

              <div className="min-w-0 space-y-3">
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                  <div><dt className="text-xs text-order-muted">Pallet completi</dt><dd className="font-semibold tabular-nums text-order-ink" data-testid="pallet-completi">{nf(r.palletCompleti)}</dd></div>
                  <div className="text-right"><dt className="text-xs text-order-muted">Cartoni spediti</dt><dd className="font-semibold tabular-nums text-order-ink">{nf(r.cartoni)}{omaggio > 0 ? ` · ${nf(omaggio)} omaggio` : ""}</dd></div>
                  <div><dt className="text-xs text-order-muted">Strati pieni</dt><dd className="font-semibold tabular-nums text-order-ink" data-testid="pallet-strati-pieni">{dettaglio.stratiPieni} di {strati}</dd></div>
                  <div className="text-right"><dt className="text-xs text-order-muted">Strato iniziato</dt><dd className="font-semibold tabular-nums text-order-ink" data-testid="pallet-strato-parziale">{dettaglio.cartoniStratoParziale > 0 ? `${dettaglio.cartoniStratoParziale} di ${cartoniPerStrato}` : "Nessuno"}</dd></div>
                  <div><dt className="text-xs text-order-muted">Mancano allo strato</dt><dd className="font-semibold tabular-nums text-order-ink" data-testid="pallet-mancanti-strato">{indice === ultimo ? nf(r.mancantiStrato) : "0"}</dd></div>
                  <div className="text-right"><dt className="text-xs text-order-muted">Mancano al pallet</dt><dd className="font-semibold tabular-nums text-order-ink" data-testid="pallet-mancanti-pallet">{indice === ultimo ? nf(r.mancantiPallet) : "0"}</dd></div>
                </dl>

                <div className="flex flex-wrap gap-1" role="group" aria-label="Isola uno strato">
                  {dettaglio.strati.map((s, i) => (
                    <button key={i} type="button" aria-pressed={stratoValido === i} onClick={() => setStrato(stratoValido === i ? null : i)}
                      className={cn("min-h-11 rounded-lg border px-3 text-xs font-semibold tabular-nums transition-colors", stratoValido === i ? "border-order-ink bg-order-ink text-order-surface" : "border-order-line text-order-ink hover:bg-order-paper")}>
                      Strato {i + 1}
                    </button>
                  ))}
                </div>
                {selStrato && stratoValido !== null && (
                  <p className="text-sm tabular-nums text-order-ink" aria-live="polite" data-testid="pallet-strato-conteggio">
                    Strato {stratoValido + 1}: {cartoniTxt(selStrato.venduti + selStrato.omaggio)} su {cartoniPerStrato}
                    {selStrato.omaggio > 0 ? `, di cui ${nf(selStrato.omaggio)} in omaggio` : ""}{selStrato.vuoti > 0 ? ` · ${nf(selStrato.vuoti)} posti liberi` : ""}
                  </p>
                )}
                {omaggio > 0 && <p className="flex items-center gap-2 text-xs text-order-muted"><span className="h-3 w-3 rounded-sm bg-success/70" aria-hidden />Verde = cartoni in omaggio, caricati dopo i venduti.</p>}
                {pezziSfusi > 0 && <p className="text-xs text-order-muted">{nf(pezziSfusi)} {pezziSfusi === 1 ? "pezzo sfuso" : "pezzi sfusi"} a parte: non sono cartoni e non sono nel disegno.</p>}
                {configurazioneDaCatalogo && <p className="text-xs text-order-muted">Strati e cartoni per strato sono quelli attuali del catalogo: la riga dell’ordine non li registra.</p>}

                {onImpostaCartoni && (r.mancantiStrato > 0 || r.mancantiPallet > 0) && !proposta && (
                  <div className="flex flex-wrap gap-2">
                    {r.mancantiStrato > 0 && r.mancantiStrato !== r.mancantiPallet && <button type="button" onClick={() => setProposta("strato")} className="min-h-11 rounded-lg border border-order-line px-3 text-sm font-semibold text-order-ink hover:bg-order-paper">Completa strato</button>}
                    {r.mancantiPallet > 0 && <button type="button" onClick={() => setProposta("pallet")} className="min-h-11 rounded-lg border border-order-line px-3 text-sm font-semibold text-order-ink hover:bg-order-paper">Completa pallet</button>}
                  </div>
                )}
                {onImpostaCartoni && proposta && aggiunta > 0 && (
                  <div className="space-y-2 rounded-lg border border-order-line bg-order-paper p-3" data-testid="pallet-proposta">
                    <p className="text-sm text-order-ink">
                      {proposta === "strato" ? "Completa strato" : "Completa pallet"}: <strong className="tabular-nums">+{cartoniTxt(aggiunta)}</strong> su questa riga ({nf(cartoniRiga)} → {nf(cartoniRiga + aggiunta)}).
                    </p>
                    <p className="text-sm tabular-nums text-order-ink">Totale ordine: {variazione === null ? "variazione N/D" : `${variazione >= 0 ? "+" : "−"}${formatCurrency(Math.abs(variazione))}`}</p>
                    <div className="flex gap-2">
                      <button type="button" className="min-h-11 flex-1 rounded-lg bg-order-ink px-3 text-sm font-semibold text-order-surface"
                        onClick={() => { setApplicata({ prima: cartoniRiga, dopo: cartoniRiga + aggiunta }); onImpostaCartoni(cartoniRiga + aggiunta); setProposta(null); setScelto(null); }}>
                        Applica
                      </button>
                      <button type="button" className="min-h-11 flex-1 rounded-lg border border-order-line px-3 text-sm font-semibold text-order-ink" onClick={() => setProposta(null)}>Lascia com’è</button>
                    </div>
                  </div>
                )}
                {onImpostaCartoni && annullabile && (
                  <button type="button" className="flex min-h-11 items-center gap-2 rounded-lg border border-order-line px-3 text-sm font-semibold text-order-ink hover:bg-order-paper"
                    onClick={() => { onImpostaCartoni(annullabile.prima); setApplicata(null); }}>
                    <Undo2 className="h-4 w-4" />Annulla aggiunta (torna a {nf(annullabile.prima)})
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
