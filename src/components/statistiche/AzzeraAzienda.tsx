import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatEuro } from "@/lib/format";
import { invalidaVociStatistiche } from "@/lib/statisticheLoader";

/**
 * Azzeramento una tantum richiesto dall'agente il 02/12/2026 per ZUEGG:
 * elimina DEFINITIVAMENTE tutto ciò che riguarda l'azienda tranne la scheda
 * azienda e le sue impostazioni (email ordini, mandato, condizioni):
 * progressivi, ordini (con righe, registri d'invio email e incassi),
 * provvigioni (scadenziario, movimenti, incassi), prezzi riservati ai clienti
 * e prodotti del catalogo. Da rimuovere dopo l'uso.
 *
 * Tabelle con eliminazione "a cestino" (ordini, prodotti): due cancellazioni,
 * la prima sposta nel cestino, la seconda elimina davvero (soft_delete_intercept).
 */
const db = supabase as unknown as {
  from: (t: string) => {
    select: (c: string, o?: { count?: "exact"; head?: boolean }) => any;
    delete: () => any;
  };
};

async function ids(tabella: string, colonna: string, valore: string): Promise<string[]> {
  const out: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(tabella).select("id").eq(colonna, valore).order("id").range(from, from + 999);
    if (error) throw new Error(`${tabella}: ${error.message}`);
    out.push(...((data ?? []) as { id: string }[]).map((r) => r.id));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function elimina(tabella: string, colonna: string, valori: string[], dueVolte = false, extra?: (q: any) => any) {
  for (let i = 0; i < valori.length; i += 100) {
    const blocco = valori.slice(i, i + 100);
    for (let giro = 0; giro < (dueVolte ? 2 : 1); giro++) {
      let q = db.from(tabella).delete().in(colonna, blocco);
      if (extra) q = extra(q);
      const { error } = await q;
      if (error) throw new Error(`${tabella}: ${error.message}`);
    }
  }
}

type Conteggi = { progressivi: number; ordini: number; fatturato: number; prodotti: number; scadenziario: number; movimenti: number };

export function AzzeraAzienda({ azienda }: { azienda: { id: string; nome: string } }) {
  const qc = useQueryClient();
  const [aperto, setAperto] = useState(false);
  const [testo, setTesto] = useState("");
  const [inCorso, setInCorso] = useState<string | null>(null);
  const parola = azienda.nome.split(/\s+/)[0].toUpperCase();

  const { data: c, refetch } = useQuery({
    queryKey: ["azzera-azienda", azienda.id],
    queryFn: async (): Promise<Conteggi> => {
      const conta = async (t: string) => {
        const { count, error } = await db.from(t).select("id", { count: "exact", head: true }).eq("azienda_id", azienda.id);
        if (error) return 0;
        return count ?? 0;
      };
      const tot = async () => {
        let s = 0;
        for (let from = 0; ; from += 1000) {
          const { data, error } = await db.from("ordini").select("totale").eq("azienda_id", azienda.id).order("id").range(from, from + 999);
          if (error) return s;
          s += ((data ?? []) as { totale: number | null }[]).reduce((t, o) => t + Number(o.totale ?? 0), 0);
          if (!data || data.length < 1000) return s;
        }
      };
      const [progressivi, ordini, prodotti, scadenziario, movimenti, fatturato] = await Promise.all([
        conta("statistiche_esterne"), conta("ordini"), conta("prodotti"), conta("scadenziario_fatture"), conta("movimenti_provvigione"), tot(),
      ]);
      return { progressivi, ordini, fatturato, prodotti, scadenziario, movimenti };
    },
  });
  if (!c || c.progressivi + c.ordini + c.prodotti + c.scadenziario + c.movimenti === 0) return null;

  const azzera = async () => {
    setAperto(false);
    setTesto("");
    try {
      setInCorso("Progressivi…");
      await elimina("statistiche_esterne", "azienda_id", [azienda.id]);

      setInCorso("Ordini…");
      const ordini = await ids("ordini", "azienda_id", azienda.id);
      await elimina("order_email_sends", "ordine_id", ordini);
      await elimina("commission_receipts", "source_id", ordini, false, (q) => q.eq("source", "ordine"));
      await elimina("ordini", "id", ordini, true);

      setInCorso("Provvigioni…");
      const fatture = await ids("scadenziario_fatture", "azienda_id", azienda.id);
      await elimina("commission_receipts", "source_id", fatture, false, (q) => q.eq("source", "fattura"));
      await elimina("scadenziario_fatture", "id", fatture);
      const movimenti = await ids("movimenti_provvigione", "azienda_id", azienda.id);
      await elimina("commission_receipts", "source_id", movimenti, false, (q) => q.eq("source", "movimento"));
      await elimina("movimenti_provvigione", "id", movimenti);

      setInCorso("Prodotti…");
      const prodotti = await ids("prodotti", "azienda_id", azienda.id);
      await elimina("customer_price_history", "product_id", prodotti);
      await elimina("customer_product_prices", "product_id", prodotti);
      await elimina("prodotti", "id", prodotti, true);

      invalidaVociStatistiche();
      await qc.invalidateQueries();
      const dopo = (await refetch()).data;
      const resto = dopo ? dopo.progressivi + dopo.ordini + dopo.prodotti + dopo.scadenziario + dopo.movimenti : 0;
      if (resto > 0) {
        toast.error(`Rimasti: ${dopo!.progressivi} progressivi, ${dopo!.ordini} ordini, ${dopo!.prodotti} prodotti, ${dopo!.scadenziario + dopo!.movimenti} provvigioni. Riprova.`);
      } else {
        toast.success(`${azienda.nome}: eliminati progressivi, ${ordini.length} ordini, ${prodotti.length} prodotti e ${fatture.length + movimenti.length} provvigioni. Resta solo l'azienda.`);
      }
    } catch (e) {
      toast.error(`Azzeramento interrotto: ${e instanceof Error ? e.message : "riprova"}. Puoi ripremere: riparte da dove si è fermato.`);
      void refetch();
    } finally {
      setInCorso(null);
    }
  };

  return (
    <section className="space-y-3 rounded-xl border border-destructive/40 bg-card p-4 shadow-card sm:p-6">
      <h2 className="text-base font-semibold">Azzera {azienda.nome}</h2>
      <ul className="space-y-1 text-sm tabular-nums">
        <li>Progressivi di fatturato: {c.progressivi}</li>
        <li>Ordini: {c.ordini} ({formatEuro(c.fatturato)})</li>
        <li>Prodotti del catalogo: {c.prodotti}</li>
        <li>Provvigioni (scadenziario e movimenti): {c.scadenziario + c.movimenti}</li>
      </ul>
      <p className="text-xs text-muted-foreground">Resta solo la scheda dell'azienda con le sue impostazioni. L'eliminazione è definitiva, anche dal cestino.</p>
      <Button variant="destructive" className="h-11 w-full sm:w-auto" disabled={!!inCorso} onClick={() => setAperto(true)}>
        {inCorso ? `Eliminazione: ${inCorso}` : "Elimina tutto definitivamente"}
      </Button>
      <AlertDialog open={aperto} onOpenChange={(v) => { setAperto(v); if (!v) setTesto(""); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminare tutto di {azienda.nome}?</AlertDialogTitle>
            <AlertDialogDescription>
              Progressivi, {c.ordini} ordini ({formatEuro(c.fatturato)}), {c.prodotti} prodotti e {c.scadenziario + c.movimenti} provvigioni
              spariscono per sempre, per tutti gli account. Resta solo l'azienda. Per confermare scrivi {parola}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input className="h-11" value={testo} onChange={(e) => setTesto(e.target.value)} placeholder={parola} aria-label={`Scrivi ${parola} per confermare`} autoCapitalize="characters" />
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <Button variant="destructive" className="h-11" disabled={testo.trim().toUpperCase() !== parola} onClick={azzera}>
              Elimina tutto
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
