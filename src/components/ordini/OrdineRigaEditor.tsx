import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Gift, Trash2, Boxes, Info, AlertTriangle } from "lucide-react";
import { format } from "date-fns";
import { formatCurrency } from "./ordiniShared";
import type { LastOrderPriceInfo } from "@/lib/priceResolver";
import { parseLocalDate } from "@/lib/periodRange";
import { PalletRiga } from "./PalletRiga";

interface OrdineRigaEditorProps {
  prodottoNome: string;
  prodottoCodice?: string;
  /** Problemi da correggere mostrati vicino ai campi (quantità, prezzo, confezione). */
  problems?: string[];
  formato?: string | null;
  pezziPerCartone: number;
  strati?: number;
  cartoniPerStrato?: number;
  isOmaggio?: boolean;
  prezzoUnitario: string;
  quantitaPezzi: number;
  quantitaCartoni: number;
  sc1: string;
  sc2: string;
  sc3: string;
  subtotale: number;
  prezzoSourceLabel?: string;
  prezzoSourceInfo?: LastOrderPriceInfo;
  onBlurPrezzo?: () => void;
  onChangePrezzo: (value: string) => void;
  onChangeQuantitaPezzi: (value: number) => void;
  onChangeQuantitaCartoni: (value: number) => void;
  onChangeSc1: (value: string) => void;
  onChangeSc2: (value: string) => void;
  onChangeSc3: (value: string) => void;
  onRemove?: () => void;
  onAddOmaggio?: () => void;
  /** Presente = la riga mostra "Vedi pallet" (cartoni dello stesso prodotto in tutto l'ordine). */
  pallet?: { venduti: number; omaggio: number; daCatalogo?: boolean; variazioneTotale?: (cartoni: number) => number };
}

export function OrdineRigaEditor({
  prodottoNome,
  prodottoCodice,
  problems = [],
  formato,
  pezziPerCartone,
  strati,
  cartoniPerStrato,
  isOmaggio,
  prezzoUnitario,
  quantitaPezzi,
  quantitaCartoni,
  sc1,
  sc2,
  sc3,
  subtotale,
  prezzoSourceLabel,
  prezzoSourceInfo,
  onBlurPrezzo,
  onChangePrezzo,
  onChangeQuantitaPezzi,
  onChangeQuantitaCartoni,
  onChangeSc1,
  onChangeSc2,
  onChangeSc3,
  onRemove,
  onAddOmaggio,
  pallet,
}: OrdineRigaEditorProps) {
  const numCls = "h-11 rounded-lg border-order-line bg-order-paper px-3 text-right text-base tabular-nums sm:text-sm";
  const confezioneMancante = !(pezziPerCartone > 0);
  const pezziTot = quantitaCartoni > 0 && confezioneMancante ? null : quantitaPezzi + quantitaCartoni * (pezziPerCartone || 0);
  const onlyDigits = (v: string) => Math.max(0, parseInt(v.replace(/\D/g, ""), 10) || 0);
  const qtyProblem = problems.includes("Quantità mancante");
  const priceProblem = problems.includes("Prezzo non valido");
  const scProblem = problems.includes("Sconto tra 0 e 99,99%");
  const nf = (n: number) => n.toLocaleString("it-IT");
  const prezzoNum = parseFloat(String(prezzoUnitario).replace(",", "."));
  const prezzoCartone = !isOmaggio && prezzoNum > 0 && pezziPerCartone > 0 ? prezzoNum * pezziPerCartone : null;
  // Su iPhone la tastiera copre la metà bassa: il campo su cui si scrive resta al centro dello schermo.
  const keepVisible = (e: React.FocusEvent<HTMLInputElement>) => {
    e.target.select();
    const el = e.target;
    window.setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 250);
  };
  const stepBtn = "flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-order-line bg-order-surface text-lg font-semibold text-order-ink transition-colors hover:bg-order-paper disabled:opacity-40";
  const quantitaLabel =
    pezziTot === null
      ? `${nf(quantitaCartoni)} ${quantitaCartoni === 1 ? "cartone" : "cartoni"} · pezzi per cartone mancanti`
      : [
          quantitaCartoni > 0 ? `${nf(quantitaCartoni)} ${quantitaCartoni === 1 ? "cartone" : "cartoni"} × ${nf(pezziPerCartone)} pz` : null,
          quantitaPezzi > 0 ? `${nf(quantitaPezzi)} ${quantitaPezzi === 1 ? "pezzo sfuso" : "pezzi sfusi"}` : null,
        ].filter(Boolean).join(" + ") || "Nessuna quantità";

  return (
    <div className={`min-w-0 rounded-xl border p-4 shadow-sm ${isOmaggio ? "border-success/40 bg-success/5" : "border-order-line bg-order-surface"}`}>
      {/* Prodotto + azioni secondarie */}
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 break-words text-sm font-semibold leading-snug text-order-ink">{prodottoNome}</p>
            {isOmaggio && (
              <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-xs font-semibold text-success">
                <Gift className="h-3 w-3" /> Omaggio
              </span>
            )}
          </div>
          <p className="mt-1 break-words text-xs text-order-muted">
            {[prodottoCodice, formato].filter(Boolean).join(" · ")}
            {(prodottoCodice || formato) && " · "}
            {confezioneMancante ? (
              <span className="inline-flex items-center gap-1 font-medium text-warning"><AlertTriangle className="h-3 w-3" /> Pezzi per cartone da completare</span>
            ) : (
              <span className="font-medium text-order-ink">{pezziPerCartone} pz per cartone</span>
            )}
            {strati !== undefined && cartoniPerStrato !== undefined && strati * cartoniPerStrato > 1 && (
              <span className="inline-flex items-center gap-1"> · <Boxes className="h-3 w-3" /> {strati * cartoniPerStrato} cart/pallet</span>
            )}
          </p>
        </div>
        {!isOmaggio && onAddOmaggio && (
          <button
            type="button"
            onClick={onAddOmaggio}
            aria-label={`Aggiungi omaggio di ${prodottoNome}`}
            title="Aggiungi riga omaggio"
            className="flex h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-order-muted transition-colors hover:bg-success/10 hover:text-success"
          >
            <Gift className="h-4 w-4" />
            <span className="hidden sm:inline">Omaggio</span>
          </button>
        )}
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Elimina ${prodottoNome} dall'ordine`}
            title="Elimina riga"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-order-muted transition-colors hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Quantità (cartoni con +/−, pezzi sfusi) e prezzo a pezzo */}
      <div className="mt-4 grid min-w-0 grid-cols-1 gap-3 min-[400px]:grid-cols-2 sm:grid-cols-[1.3fr_1fr_1.2fr]">
        <div className="min-w-0 space-y-1">
          <Label className="text-xs font-semibold text-order-ink">{isOmaggio ? "Cartoni omaggio" : "Cartoni"}</Label>
          <div className="flex items-center gap-1">
            <button type="button" className={stepBtn} aria-label="Un cartone in meno" disabled={quantitaCartoni <= 0} onClick={() => onChangeQuantitaCartoni(Math.max(0, quantitaCartoni - 1))}>−</button>
            <Input type="text" inputMode="numeric" pattern="[0-9]*" aria-label={isOmaggio ? "Cartoni omaggio" : "Cartoni"} aria-invalid={qtyProblem} className={`${numCls} min-w-0 flex-1 text-center ${qtyProblem ? "border-destructive" : ""}`} value={quantitaCartoni} onFocus={keepVisible}
              onChange={(e) => onChangeQuantitaCartoni(onlyDigits(e.target.value))} />
            <button type="button" className={stepBtn} aria-label="Un cartone in più" onClick={() => onChangeQuantitaCartoni(quantitaCartoni + 1)}>+</button>
          </div>
        </div>
        <div className="min-w-0 space-y-1">
          <Label className="text-xs font-semibold text-order-ink">{isOmaggio ? "Pezzi sfusi omaggio" : "Pezzi sfusi"}</Label>
          <Input type="text" inputMode="numeric" pattern="[0-9]*" aria-label={isOmaggio ? "Pezzi sfusi omaggio" : "Pezzi sfusi"} aria-invalid={qtyProblem} className={`${numCls} ${qtyProblem ? "border-destructive" : ""}`} value={quantitaPezzi} onFocus={keepVisible}
            onChange={(e) => onChangeQuantitaPezzi(onlyDigits(e.target.value))} />
        </div>
        <div className="min-w-0 space-y-1 min-[400px]:col-span-2 sm:col-span-1">
          <div className="flex min-w-0 items-center gap-1">
            <Label className="text-xs font-semibold text-order-ink">Prezzo € a pezzo</Label>
            {!isOmaggio && prezzoSourceInfo && (
              <Popover>
                <PopoverTrigger asChild>
                  <button type="button" className="-m-2 p-2 text-order-muted hover:text-order-ink" aria-label="Dettagli ultimo acquisto">
                    <Info className="h-3.5 w-3.5" />
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-64 text-xs" align="start">
                  <p className="font-semibold">Ultimo acquisto</p>
                  <p className="mt-1 text-muted-foreground">
                    {format(parseLocalDate(prezzoSourceInfo.date) ?? new Date(prezzoSourceInfo.date), "dd/MM/yyyy")}
                    {prezzoSourceInfo.orderCode && ` · ordine ${prezzoSourceInfo.orderCode}`}
                  </p>
                  <p className="mt-1 tabular-nums">
                    {formatCurrency(prezzoSourceInfo.price)} ×{" "}
                    {prezzoSourceInfo.quantitaCartoni > 0 && `${prezzoSourceInfo.quantitaCartoni} cartoni`}
                    {prezzoSourceInfo.quantitaCartoni > 0 && prezzoSourceInfo.quantitaPezzi > 0 && " + "}
                    {prezzoSourceInfo.quantitaPezzi > 0 && `${prezzoSourceInfo.quantitaPezzi} pz`}
                  </p>
                </PopoverContent>
              </Popover>
            )}
          </div>
          <Input type="text" inputMode="decimal" aria-label="Prezzo in euro a pezzo" aria-invalid={priceProblem} className={`${numCls} ${priceProblem ? "border-destructive" : ""}`} value={isOmaggio ? "0" : prezzoUnitario} disabled={isOmaggio}
            onChange={(e) => onChangePrezzo(e.target.value)} onBlur={onBlurPrezzo} onFocus={keepVisible} placeholder="0,00" />
          {(prezzoCartone !== null || (!isOmaggio && prezzoSourceLabel)) && (
            <p className="text-xs tabular-nums text-order-muted">
              {prezzoCartone !== null && `= ${formatCurrency(prezzoCartone)} a cartone`}
              {prezzoCartone !== null && !isOmaggio && prezzoSourceLabel && " · "}
              {!isOmaggio && prezzoSourceLabel}
            </p>
          )}
        </div>
      </div>

      {!isOmaggio && (
        <div className="mt-3 space-y-1">
          <Label className="text-xs text-order-muted">Sconti in cascata %</Label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { l: "1°", v: sc1, f: onChangeSc1 },
              { l: "2°", v: sc2, f: onChangeSc2 },
              { l: "3°", v: sc3, f: onChangeSc3 },
            ].map((x) => (
              <div key={x.l} className="relative min-w-0">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-order-muted">{x.l}</span>
                <Input type="text" inputMode="decimal" aria-label={`Sconto ${x.l} %`} aria-invalid={scProblem} className={`${numCls} pl-8 ${scProblem ? "border-destructive" : ""}`} value={x.v} onFocus={keepVisible}
                  onChange={(e) => x.f(e.target.value)} placeholder="0" />
              </div>
            ))}
          </div>
        </div>
      )}

      {problems.length > 0 && (
        <ul className="mt-3 space-y-1" aria-live="polite">
          {problems.map((p) => <li key={p} className="flex items-center gap-2 text-xs font-medium text-destructive"><AlertTriangle className="h-3 w-3 shrink-0" />{p}</li>)}
        </ul>
      )}

      {pallet && (
        <div className="mt-3">
          <PalletRiga
            prodottoNome={prodottoNome} cartoniPerStrato={cartoniPerStrato} strati={strati}
            venduti={pallet.venduti} omaggio={pallet.omaggio} pezziSfusi={quantitaPezzi} cartoniRiga={quantitaCartoni}
            onImpostaCartoni={isOmaggio ? undefined : onChangeQuantitaCartoni}
            variazioneTotale={pallet.variazioneTotale} configurazioneDaCatalogo={pallet.daCatalogo}
          />
        </div>
      )}

      {/* Lettura della riga: quantità in chiaro, pezzi totali, importo */}
      <div className="mt-4 space-y-3 border-t border-order-line pt-3" aria-live="polite">
        {/* Tre numeri separati, aggiornati mentre si digita: niente ambiguità tra cartoni e pezzi. */}
        <dl className="grid grid-cols-3 gap-2" data-testid="riga-quantita">
          <div className="min-w-0">
            <dt className="text-xs text-order-muted">Cartoni</dt>
            <dd className="text-base font-semibold tabular-nums text-order-ink" data-testid="riga-cartoni">{nf(quantitaCartoni)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-order-muted">Pezzi per cartone</dt>
            <dd className={`text-base font-semibold tabular-nums ${confezioneMancante ? "text-warning" : "text-order-ink"}`} data-testid="riga-pezzi-per-cartone">
              {confezioneMancante ? "N/D" : nf(pezziPerCartone)}
            </dd>
          </div>
          <div className="min-w-0 text-right">
            <dt className="text-xs text-order-muted">{isOmaggio ? "Pezzi in omaggio" : "Pezzi totali"}</dt>
            <dd className="text-base font-bold tabular-nums text-order-ink" data-testid="riga-pezzi-totali">{pezziTot === null ? "N/D" : nf(pezziTot)}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 text-xs tabular-nums text-order-muted">{quantitaLabel}</p>
        <div className="text-right">
          <p className="text-xs text-order-muted">{isOmaggio ? "Importo" : "Importo riga, sconti inclusi"}</p>
          <p className="text-base font-bold tabular-nums text-order-ink">
            {isOmaggio ? <span className="text-success">0,00 €</span> : formatCurrency(subtotale)}
          </p>
        </div>
      </div>
      </div>
    </div>
  );
}
