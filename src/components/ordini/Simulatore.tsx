import { useState } from "react";
import { Calculator, Minus, Plus } from "lucide-react";
import { formatEuro } from "@/lib/format";
import { simula, type RigaSimulabile } from "@/lib/simulazione";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

type Props<T extends RigaSimulabile> = {
  righe: T[];
  totale: number;
  sconto: string;
  abbuono: number;
  subtotale: (r: T) => number;
  applica: (righe: T[], sconto: string) => void;
};

export function Simulatore<T extends RigaSimulabile>(props: Props<T>) {
  const [aperto, apri] = useState(false);
  return <section className="rounded-xl border border-order-line bg-order-surface px-4">
    <button className="flex min-h-12 w-full items-center gap-2 text-sm font-semibold" type="button" aria-expanded={aperto}
      onClick={() => apri(!aperto)}><Calculator className="size-4" /> Simula e prepara preventivo
      <span className="ml-auto">{aperto ? "−" : "+"}</span></button>
    {aperto && <Scenario {...props} applica={(righe,sconto) => { props.applica(righe,sconto); apri(false); }} />}
  </section>;
}

function Scenario<T extends RigaSimulabile>({righe, sconto, abbuono, subtotale, totale, applica}: Props<T>) {
  const [indice, seleziona] = useState(() => righe.findIndex(r => !r.is_omaggio));
  const [ct, cartoni] = useState(String(righe[indice]?.quantita_cartoni ?? 0));
  const [extra, omaggi] = useState("0");
  const [minimo, soglia] = useState("0");
  const [pct, sconta] = useState(sconto || "0");
  const esito = simula(righe, indice, ct, extra, pct, abbuono, minimo, subtotale);
  const delta = esito ? esito.netto-totale : 0;
  async function copia() {
    if (!esito) return;
    const testo = ["Agenzia Mazzi Group · Preventivo indicativo", ...esito.righe.map(r =>
      [r.prodotto_nome, r.quantita_cartoni+" ct", r.quantita_pezzi+" pz sfusi",
       r.is_omaggio ? "Omaggio" : formatEuro(subtotale(r))].join(" · ")),
      "Sconto in fattura "+pct+"% · Sconto merce "+formatEuro(abbuono),
      "Totale indicativo "+formatEuro(esito.netto)+" · IVA e accise escluse",
      "Condizioni da confermare. Nessun ordine trasmesso."].join("\n");
    try { await navigator.clipboard.writeText(testo); toast.success("Preventivo copiato"); }
    catch { toast.error("Copia non disponibile su questo dispositivo"); }
  }
  return <div className="space-y-4 pb-4 text-sm">
    <p className="text-xs text-order-muted">Simulazione separata dalla bozza. Prezzi e sconti di riga restano quelli inseriti.</p>
    <select aria-label="Prodotto da simulare" className="h-11 w-full min-w-0 rounded-lg border bg-order-paper px-2 text-base" value={indice}
      onChange={e => { const i = Number(e.target.value); seleziona(i); cartoni(String(righe[i].quantita_cartoni)); omaggi("0"); }}>
      {righe.map((r,i) => !r.is_omaggio && <option key={i} value={i}>{r.prodotto_nome}</option>)}
    </select>
    <div className="grid grid-cols-2 gap-3">
      <div className="col-span-2 flex items-center justify-between gap-1">
        <label htmlFor="sim-cartoni">Cartoni</label>
        <div className="flex items-center gap-1">
          <Button type="button" aria-label="Togli cartone" variant="outline" className="size-11 p-0" onClick={() => cartoni(String(Math.max(0,Number(ct)-1)))}><Minus className="size-4" /></Button>
          <Input id="sim-cartoni" className="h-11 w-16 text-center text-base" inputMode="numeric" value={ct} onChange={e => cartoni(e.target.value)} />
          <Button type="button" aria-label="Aggiungi cartone" variant="outline" className="size-11 p-0" onClick={() => cartoni(String(Number(ct)+1))}><Plus className="size-4" /></Button>
        </div>
      </div>
      <label>Omaggi extra (ct)<Input className="mt-1 h-11 text-base" inputMode="numeric" value={extra} onChange={e => omaggi(e.target.value)} /></label>
      <label>Sconto ordine %<Input className="mt-1 h-11 text-base" inputMode="decimal" value={pct} onChange={e => sconta(e.target.value)} /></label>
      <label className="col-span-2">Minimo di cartoni venduti (0 se assente)<Input className="mt-1 h-11 text-base" inputMode="numeric" value={minimo} onChange={e => soglia(e.target.value || "0")} /></label>
    </div>
    <div className="rounded-xl bg-order-paper p-3" aria-live="polite">
      {esito ? <>
        <p className="text-xs text-order-muted">Da {formatEuro(totale)} · IVA e accise escluse</p>
        <p className="text-xl font-semibold tabular-nums">{formatEuro(esito.netto)} <span className="text-sm">({delta>0?"+":""}{formatEuro(delta)})</span></p>
        <p>{esito.quantita.cartoni} ct venduti · {esito.quantita.omaggioCartoni} ct omaggio</p>
        {Number(minimo)>0 && <p className="font-medium">{esito.mancanti ? `Mancano ${esito.mancanti} cartoni al minimo` : "Minimo raggiunto"}</p>}
      </> : "Controlla quantità, confezioni, prezzi e sconti delle righe."}
    </div>
    <div className="flex flex-wrap gap-2">
      <Button type="button" className="min-h-11" disabled={!esito} onClick={() => esito && applica(esito.righe, pct)}>Applica alla bozza</Button>
      <Button type="button" variant="outline" className="min-h-11" disabled={!esito} onClick={copia}>Copia preventivo</Button>
    </div>
  </div>;
}
