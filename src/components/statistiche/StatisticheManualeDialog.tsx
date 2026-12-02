import { useEffect, useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { formatEuro } from "@/lib/format";
import { toLocalISODate } from "@/lib/periodRange";
import { useClienti } from "@/hooks/useClienti";
import { useSalvaStatistiche } from "@/hooks/useStatisticheEsterne";
import {
  inizioAnno,
  leggiImporto,
  normalizzaNome,
  periodoSovrapposto,
  progressivoPrecedente,
  ultimaPerCoppia,
  type StatisticaEsterna,
} from "@/lib/statisticheEsterne";
import { dataBreve } from "./formatStatistiche";
import { cancellaBozza, leggiBozza, salvaBozza } from "./bozzeStatistiche";

type BozzaManuale = { dal: string; al: string; importi: [string, string][] };

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  azienda: { id: string; nome: string };
  statistiche: StatisticaEsterna[];
  preselezionati?: string[];
}

/** Inserimento a mano: scegli i clienti e scrivi il fatturato fatto con
 *  l'azienda fino alla data indicata. Rifarlo più avanti con una data nuova
 *  aggiorna il progressivo (la crescita si calcola da sola). */
export function StatisticheManualeDialog({ open, onOpenChange, azienda, statistiche, preselezionati = [] }: Props) {
  const oggi = toLocalISODate(new Date());
  const { data: clienti } = useClienti();
  const salva = useSalvaStatistiche();
  const [dal, setDal] = useState(inizioAnno(oggi));
  const [al, setAl] = useState(oggi);
  const [cerca, setCerca] = useState("");
  const [importi, setImporti] = useState<Map<string, string>>(new Map());
  const [ripresaIl, setRipresaIl] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setCerca("");
    // Dati scritti in precedenza e non ancora salvati: si riprendono.
    const bozza = leggiBozza<BozzaManuale>("manuale", azienda.id);
    if (bozza && bozza.importi.length > 0) {
      setDal(bozza.dal);
      setAl(bozza.al);
      const m = new Map(bozza.importi);
      preselezionati.forEach((id) => !m.has(id) && m.set(id, ""));
      setImporti(m);
      setRipresaIl(bozza.salvataIl);
      return;
    }
    setRipresaIl(null);
    setDal(inizioAnno(oggi));
    setAl(oggi);
    setImporti(new Map(preselezionati.map((id) => [id, ""])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Ogni modifica resta sul dispositivo finché il salvataggio non riesce.
  useEffect(() => {
    if (open && importi.size > 0) salvaBozza<BozzaManuale>("manuale", azienda.id, { dal, al, importi: [...importi.entries()] });
  }, [open, dal, al, importi, azienda.id]);

  const scarta = () => {
    cancellaBozza("manuale", azienda.id);
    setRipresaIl(null);
    setImporti(new Map());
    setDal(inizioAnno(oggi));
    setAl(oggi);
  };

  const ultime = useMemo(() => ultimaPerCoppia(statistiche), [statistiche]);
  const elenco = useMemo(() => {
    const t = normalizzaNome(cerca);
    const tutti = (clienti ?? []).filter((c) => !t || normalizzaNome(`${c.nome} ${c.citta ?? ""}`).includes(t));
    // Prima i clienti già selezionati e quelli che hanno statistiche con questa azienda.
    return tutti.sort((a, b) => {
      const sa = (importi.has(a.id) ? 2 : 0) + (ultime.has(`${a.id}|${azienda.id}`) ? 1 : 0);
      const sb = (importi.has(b.id) ? 2 : 0) + (ultime.has(`${b.id}|${azienda.id}`) ? 1 : 0);
      return sb - sa || a.nome.localeCompare(b.nome, "it");
    });
  }, [clienti, cerca, importi, ultime, azienda.id]);
  const visibili = elenco.slice(0, 150);

  const toggle = (id: string) =>
    setImporti((prev) => {
      const next = new Map(prev);
      if (next.has(id)) next.delete(id);
      else next.set(id, "");
      return next;
    });
  const setImporto = (id: string, v: string) => setImporti((prev) => new Map(prev).set(id, v));

  const selezionati = [...importi.entries()];
  const totale = selezionati.reduce((t, [, v]) => t + (leggiImporto(v) ?? 0), 0);
  const nomeDi = (id: string) => clienti?.find((c) => c.id === id)?.nome ?? "Cliente";

  const salvaTutto = async () => {
    if (!dal || !al || al < dal) return toast.error("Controlla le date: «fino al» deve essere dopo «dal».");
    if (al > oggi) return toast.error("La data «fino al» non può essere nel futuro.");
    if (selezionati.length === 0) return toast.error("Seleziona almeno un cliente.");
    for (const [id, v] of selezionati) {
      const n = leggiImporto(v);
      if (n == null || n < 0) return toast.error(`Scrivi il fatturato di ${nomeDi(id)}.`);
      const conflitto = periodoSovrapposto(statistiche, id, azienda.id, dal, al);
      if (conflitto) {
        return toast.error(
          `${nomeDi(id)} ha già statistiche dal ${dataBreve(conflitto.periodo_dal)}: usa la stessa data di inizio per aggiornarle.`,
        );
      }
    }
    try {
      await salva.mutateAsync(
      selezionati.map(([id, v]) => ({
        azienda_id: azienda.id,
        cliente_id: id,
        periodo_dal: dal,
        periodo_al: al,
        fatturato: Math.round((leggiImporto(v) ?? 0) * 100) / 100,
        fonte: "manuale" as const,
      })),
    );
    } catch {
      return; // messaggio già mostrato; i dati restano nella finestra e nella bozza
    }
    cancellaBozza("manuale", azienda.id);
    toast.success(`Statistiche salvate per ${selezionati.length} ${selezionati.length === 1 ? "cliente" : "clienti"}`);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] w-full max-w-2xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b px-4 py-4 text-left sm:px-6">
          <DialogTitle>Statistiche a mano · {azienda.nome}</DialogTitle>
          <DialogDescription>Fatturato di ogni cliente con l'azienda nel periodo. Non crea ordini.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3 border-b px-4 py-3 sm:px-6">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Fatturato dal</Label>
              <Input type="date" className="h-11" value={dal} max={al} onChange={(e) => e.target.value && setDal(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">fino al</Label>
              <Input type="date" className="h-11" value={al} min={dal} max={oggi} onChange={(e) => e.target.value && setAl(e.target.value)} />
            </div>
          </div>
          {ripresaIl && (
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              Ripresi i dati non ancora salvati.
              <button type="button" className="min-h-11 font-medium text-primary" onClick={scarta}>Scarta</button>
            </p>
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="h-11 pl-9" placeholder="Cerca cliente o città" value={cerca} onChange={(e) => setCerca(e.target.value)} aria-label="Cerca cliente" />
          </div>
        </div>

        <ul className="min-h-0 flex-1 divide-y overflow-y-auto px-4 sm:px-6">
          {visibili.map((c) => {
            const sel = importi.has(c.id);
            const ultima = ultime.get(`${c.id}|${azienda.id}`);
            const precedente = sel ? progressivoPrecedente(statistiche, c.id, azienda.id, dal, al) : null;
            const valore = sel ? leggiImporto(importi.get(c.id) ?? "") : null;
            const cala = precedente && valore != null && valore < Number(precedente.fatturato);
            return (
              <li key={c.id} className="py-2">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => toggle(c.id)}
                    aria-pressed={sel}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded border",
                        sel ? "border-primary bg-primary text-primary-foreground" : "border-input",
                      )}
                    >
                      {sel && <Check className="h-3.5 w-3.5" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{c.nome}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {c.citta || "—"}
                        {ultima && ` · ${formatEuro(Number(ultima.fatturato))} al ${dataBreve(ultima.periodo_al)}`}
                      </span>
                    </span>
                  </button>
                  {sel && (
                    <div className="relative w-32 shrink-0">
                      <Input
                        autoFocus={importi.size === 1 && !importi.get(c.id)}
                        inputMode="decimal"
                        className="h-11 pr-7 text-right tabular-nums"
                        placeholder={ultima ? String(ultima.fatturato).replace(".", ",") : "0,00"}
                        value={importi.get(c.id) ?? ""}
                        onChange={(e) => setImporto(c.id, e.target.value)}
                        aria-label={`Fatturato di ${c.nome}`}
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">€</span>
                    </div>
                  )}
                </div>
                {cala && (
                  <p className="mt-1 pl-8 text-xs text-warning">
                    Più basso del {dataBreve(precedente!.periodo_al)} ({formatEuro(Number(precedente!.fatturato))}): verrà letto come correzione.
                  </p>
                )}
              </li>
            );
          })}
          {elenco.length > visibili.length && (
            <li className="py-3 text-center text-xs text-muted-foreground">Altri {elenco.length - visibili.length} clienti: affina la ricerca.</li>
          )}
          {elenco.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Nessun cliente trovato.</li>}
        </ul>

        <div className="flex items-center gap-3 border-t px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">{selezionati.length} {selezionati.length === 1 ? "selezionato" : "selezionati"}</p>
            <p className="text-base font-semibold tabular-nums">{formatEuro(totale)}</p>
          </div>
          <Button variant="outline" className="h-11" onClick={() => onOpenChange(false)}>Annulla</Button>
          <Button className="h-11" onClick={salvaTutto} disabled={salva.isPending || selezionati.length === 0}>
            Salva
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
