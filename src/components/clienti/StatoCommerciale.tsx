import { Link } from "react-router-dom";
import type { Cliente } from "@/hooks/useClienti";
import { formatEuroInt } from "@/lib/format";
import { dataRoma } from "@/lib/oggi";
import { giornoBreve } from "@/lib/chatCliente";

type Ritmo = { azienda_nome: string; da_ricontattare: boolean; storico_insufficiente: boolean;
  numero_ordini: number; prossimo_riordino_previsto: string | null; giorni_ritardo: number };

export function StatoCommerciale({cliente, fatturato, variazione, scadute, ritmi}: {
  cliente: Cliente; fatturato?: number; variazione: number | null; scadute?: number; ritmi?: Ritmo[];
}) {
  const oggi = dataRoma(new Date());
  const obiettivo = Number(cliente.fatturato_target);
  const mancanti = obiettivo > 0 && fatturato != null ? Math.max(0,obiettivo-fatturato) : null;
  const inRitardo = ritmi?.filter(r => r.da_ricontattare).sort((a,b) => b.giorni_ritardo-a.giorni_ritardo)[0];
  const previsti = ritmi?.filter(r => !r.storico_insufficiente && r.prossimo_riordino_previsto && r.prossimo_riordino_previsto >= oggi)
    .sort((a,b) => a.prossimo_riordino_previsto!.localeCompare(b.prossimo_riordino_previsto!));
  const prossimo = previsti?.[0];
  const suggerimento = scadute ? "Verifica gli incassi" : inRitardo ? `Proponi un riordino · ${inRitardo.azienda_nome}` :
    variazione != null && variazione < 0 ? "Controlla le vendite in calo" : "Prepara il prossimo contatto";
  return <section className="space-y-3 rounded-2xl border bg-card p-4 shadow-card sm:p-5">
    <h3 className="text-lg font-semibold">{suggerimento}</h3>
    <div className="grid gap-3 text-sm sm:grid-cols-3">
      <div><p className="text-xs text-muted-foreground">Da verificare</p>
        <p>{scadute == null ? "Scaduti N/D" : `${scadute} fatture scadute`}</p>
        {inRitardo && <p>{inRitardo.azienda_nome} · +{inRitardo.giorni_ritardo} gg</p>}
        {variazione != null && <p>{variazione.toLocaleString("it-IT",{maximumFractionDigits:1})}% sullo stesso periodo</p>}
      </div>
      <div><p className="text-xs text-muted-foreground">Prossimo riordino stimato</p>
        {prossimo ? <><p>{giornoBreve(prossimo.prossimo_riordino_previsto!)} · {prossimo.azienda_nome}</p>
          <p className="text-xs text-muted-foreground">Stima basata su {prossimo.numero_ordini} ordini</p></> :
          <p>{ritmi ? "Nessuna data futura stimata" : "N/D"}</p>}
      </div>
      <div><p className="text-xs text-muted-foreground">Obiettivo cliente</p>
        <p>{mancanti == null ? obiettivo > 0 ? "Fatturato N/D" : "Non impostato" : mancanti ? `Mancano ${formatEuroInt(mancanti)}` : "Raggiunto"}</p>
        {mancanti != null && <progress aria-label="Avanzamento obiettivo" className="mt-2 h-2 w-full accent-primary" max={obiettivo} value={obiettivo-mancanti} />}
      </div>
    </div>
    <div className="flex flex-wrap gap-x-4 border-t text-sm font-medium text-primary">
      {Boolean(scadute) && <Link className="py-3" to="/provvigioni?tab=scadenziario">Scadenziario</Link>}
      <Link className="py-3" to={"/prepara-visita?cliente="+cliente.id}>Prepara visita</Link>
      <Link className="py-3" to={"/ordini?nuovo=1&cliente="+cliente.id}>Nuovo ordine</Link>
      <Link className="py-3" to="/canvass?tab=contratti">Contratti e premi</Link>
    </div>
  </section>;
}
