import { useMemo, useState } from "react";
import { ChevronDown, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useStatisticheEsterne } from "@/hooks/useStatisticheEsterne";
import { useClienti } from "@/hooks/useClienti";
import { useAziende } from "@/hooks/useAziende";
import { usePersistentState } from "@/hooks/usePersistentState";
import { dataIt, formatCentesimi, riepilogoAnnuale, type ClienteMese } from "@/lib/fattureEsterne";

const MESI = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];

/**
 * Fatture storiche mese per mese (mese solare: dal giorno 1 al giorno 1 del
 * mese dopo escluso): chi ha acquistato, in quali giorni, quante fatture e
 * per quale importo. Ogni riga è una fattura dell'azienda, non un ordine.
 */
export function FattureMensiliPanel({ aziendaId: aziendaFissa, chiaveFiltri = "fatture-mensili" }: { aziendaId?: string; chiaveFiltri?: string }) {
  const { data, isLoading, isError, refetch } = useStatisticheEsterne();
  const { data: clienti } = useClienti();
  const { data: aziende } = useAziende();
  const fatture = useMemo(() => data?.fatture ?? [], [data]);

  const aziendeConFatture = useMemo(() => {
    const ids = new Set(fatture.map((f) => f.azienda_id));
    return (aziende ?? []).filter((a) => ids.has(a.id));
  }, [fatture, aziende]);
  const anni = useMemo(() => [...new Set(fatture.map((f) => Number(f.data_documento.slice(0, 4))))].sort((a, b) => b - a), [fatture]);

  const [aziendaScelta, setAziendaScelta] = usePersistentState<string>(`${chiaveFiltri}:azienda`, "tutte");
  const [annoScelto, setAnnoScelto] = usePersistentState<number>(`${chiaveFiltri}:anno`, new Date().getFullYear());
  const [meseScelto, setMeseScelto] = usePersistentState<number>(`${chiaveFiltri}:mese`, 0);
  const [aperti, setAperti] = useState<Set<string>>(new Set());

  const azienda = aziendaFissa ?? aziendaScelta;
  const anno = anni.includes(annoScelto) ? annoScelto : anni[0] ?? annoScelto;
  const filtrate = useMemo(() => fatture.filter((f) => azienda === "tutte" || f.azienda_id === azienda), [fatture, azienda]);
  const riepilogo = useMemo(() => riepilogoAnnuale(filtrate, anno), [filtrate, anno]);
  const nome = useMemo(() => new Map((clienti ?? []).map((c) => [c.id, c.nome])), [clienti]);
  const mesiVisibili = meseScelto === 0 ? riepilogo.mesi : [riepilogo.mesi[meseScelto - 1]];
  const totaleVista = meseScelto === 0 ? riepilogo : { ...mesiVisibili[0], clienti: mesiVisibili[0].clienti.length };

  const ordina = (cc: ClienteMese[]) => [...cc].sort((a, b) => (nome.get(a.cliente_id) ?? "").localeCompare(nome.get(b.cliente_id) ?? "", "it", { sensitivity: "base" }));

  const toggle = (k: string) =>
    setAperti((prev) => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  if (isLoading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (isError) {
    return (
      <div className="space-y-3 text-sm">
        <p>Fatture storiche non disponibili in questo momento.</p>
        <Button variant="outline" className="h-11" onClick={() => refetch()}>Riprova</Button>
      </div>
    );
  }
  if (filtrate.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-6 text-center">
        <FileText className="h-6 w-6 text-muted-foreground" />
        <p className="text-sm font-medium">Nessuna fattura storica</p>
        <p className="max-w-sm text-xs text-muted-foreground">Importa l'elenco fatture dell'azienda da Aziende → scheda azienda → Statistiche.</p>
      </div>
    );
  }

  const ClienteRiga = ({ c, chiave }: { c: ClienteMese; chiave: string }) => {
    const open = aperti.has(chiave);
    return (
      <li>
        <button type="button" className="flex min-h-11 w-full items-center gap-3 py-2 text-left" aria-expanded={open} onClick={() => toggle(chiave)}>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{nome.get(c.cliente_id) ?? c.fatture[0]?.cliente_id}</span>
            <span className="block text-xs text-muted-foreground tabular-nums">
              {c.fatture.length} {c.fatture.length === 1 ? "fattura" : "fatture"} · giorni {c.giorni.join(", ")}
            </span>
          </span>
          <span className="shrink-0 text-right text-sm font-semibold tabular-nums">{formatCentesimi(c.totaleCent)}</span>
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")} />
        </button>
        {open && (
          <ul className="mb-2 space-y-1 rounded-lg bg-muted/50 p-2">
            {c.fatture.map((f) => (
              <li key={f.id} className="flex items-start justify-between gap-3 px-1 py-1">
                <span className="min-w-0">
                  <span className="block text-xs font-medium">
                    {dataIt(f.data_documento)} · Fattura storica {f.codice_documento ?? ""} {f.numero}
                    {(f as { ordine_id?: string | null }).ordine_id ? " · ordine creato" : ""}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {[f.stato, f.scadenza ? `scad. ${dataIt(f.scadenza)}` : null, f.pagamento].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="shrink-0 text-right text-xs font-semibold tabular-nums">{formatCentesimi(f.importoCent)}</span>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {!aziendaFissa && (
          <Select value={azienda} onValueChange={(v) => v && setAziendaScelta(v)}>
            <SelectTrigger className="col-span-2 h-11 sm:col-span-1" aria-label="Azienda"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="tutte">Tutte le aziende</SelectItem>
              {aziendeConFatture.map((a) => <SelectItem key={a.id} value={a.id}>{a.nome}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        <Select value={String(anno)} onValueChange={(v) => v && setAnnoScelto(Number(v))}>
          <SelectTrigger className="h-11" aria-label="Anno"><SelectValue /></SelectTrigger>
          <SelectContent>{anni.map((a) => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={String(meseScelto)} onValueChange={(v) => v && setMeseScelto(Number(v))}>
          <SelectTrigger className="h-11" aria-label="Mese"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="0">Tutto l'anno</SelectItem>
            {MESI.map((m, i) => <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div>
        <p className="text-xs text-muted-foreground tabular-nums">
          {meseScelto === 0 ? `Anno ${anno}` : `${MESI[meseScelto - 1]} ${anno}`} · {totaleVista.clienti} clienti · {totaleVista.fatture} fatture
        </p>
        <p className="text-3xl font-bold tracking-tight tabular-nums">{formatCentesimi(totaleVista.totaleCent)}</p>
        <p className="text-xs text-muted-foreground">Fatture storiche dell'azienda, al giorno di emissione (non è la data dell'ordine).</p>
      </div>

      {meseScelto === 0 ? (
        <ul className="divide-y">
          {mesiVisibili.map((m) => {
            const k = `m${m.mese}`;
            const open = aperti.has(k);
            return (
              <li key={k}>
                <button type="button" className="flex min-h-11 w-full items-center gap-3 py-2 text-left" aria-expanded={open} onClick={() => toggle(k)} disabled={m.fatture === 0}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{MESI[m.mese - 1]}</span>
                    <span className="block text-xs text-muted-foreground tabular-nums">{m.clienti.length} clienti · {m.fatture} fatture</span>
                  </span>
                  <span className={cn("shrink-0 text-right text-sm font-semibold tabular-nums", m.fatture === 0 && "text-muted-foreground")}>{formatCentesimi(m.totaleCent)}</span>
                  <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180", m.fatture === 0 && "invisible")} />
                </button>
                {open && (
                  <ul className="divide-y pb-2 pl-3">
                    {ordina(m.clienti).map((c) => <ClienteRiga key={c.cliente_id} c={c} chiave={`${k}:${c.cliente_id}`} />)}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      ) : mesiVisibili[0].fatture === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">Nessuna fattura in {MESI[meseScelto - 1].toLowerCase()} {anno}.</p>
      ) : (
        <ul className="divide-y">
          {ordina(mesiVisibili[0].clienti).map((c) => <ClienteRiga key={c.cliente_id} c={c} chiave={`s${meseScelto}:${c.cliente_id}`} />)}
        </ul>
      )}
    </div>
  );
}
