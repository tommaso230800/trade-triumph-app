import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AGENTE_EMAIL_URL, chiamaAgente } from "@/lib/agenteEmail";
import { parametriMail } from "@/lib/mail";
import type { ConteggiMail, MailDettaglio, MailRiepilogo, VistaMail } from "@/lib/mail";

// Sotto la chiave dell'agente: ogni azione dell'agente aggiorna anche la pagina Mail.
const KEY = ["agente-email", "mail"] as const;

export type FiltriMail = { vista: VistaMail; q: string; mandante: string; cliente: string; categoria: string; dal: string; al: string };

export function useElencoMail(f: FiltriMail, enabled = true) {
  // "Oggi" legge lo stesso elenco di "Tutte": il riepilogo si compone nella pagina.
  const qs = parametriMail(f);
  return useQuery({
    queryKey: [...KEY, "elenco", qs],
    enabled,
    queryFn: () => chiamaAgente<{ conteggi: ConteggiMail; mail: MailRiepilogo[] }>(`/mail${qs ? `?${qs}` : ""}`),
    refetchInterval: 60_000,
    retry: 1,
  });
}

/** Solo i contatori, per il numero accanto a "Mail" nella navigazione. */
export function useConteggiMail(enabled = true) {
  return useQuery({
    queryKey: [...KEY, "conteggi"],
    enabled,
    queryFn: async () => (await chiamaAgente<{ conteggi: ConteggiMail }>("/mail?vista=da_abbinare")).conteggi,
    refetchInterval: 5 * 60_000,
    staleTime: 60_000,
    retry: 0,
  });
}

export function useDettaglioMail(id: string | null) {
  return useQuery({
    queryKey: [...KEY, "dettaglio", id],
    enabled: !!id,
    queryFn: () => chiamaAgente<MailDettaglio>(`/mail/${id}`),
    retry: 1,
  });
}

/** Mail da cui nasce un elemento del CRM (link "Apri mail" dall'ordine). */
export async function idMailDaRif(rif: string) {
  return (await chiamaAgente<{ id: string }>(`/mail/rif?rif=${encodeURIComponent(rif)}`)).id;
}

function useAzioneMail<C>(percorso: (id: string) => string, successo?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...corpo }: { id: string } & C) => chiamaAgente<MailDettaglio>(percorso(id), corpo),
    onSuccess: (d) => {
      qc.setQueryData([...KEY, "dettaglio", d.id], d);
      qc.invalidateQueries({ queryKey: ["agente-email"] });
      qc.invalidateQueries({ queryKey: ["ordini_conferme"] });
      qc.invalidateQueries({ queryKey: ["stati-email-ordini"] });
      qc.invalidateQueries({ queryKey: ["documenti-email-scheda"] });
      qc.invalidateQueries({ queryKey: ["ordini"] });
      qc.invalidateQueries({ queryKey: ["fonti-email"] });
      qc.invalidateQueries({ queryKey: ["documenti"] });
      if (successo) toast.success(successo);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export const useAbbinaMail = () =>
  useAzioneMail<{ ordine_id: string | null; mandante_id?: string | null; cliente_id?: string | null }>((id) => `/mail/${id}/abbina`);
export const useVistoMail = () => useAzioneMail<object>((id) => `/mail/${id}/visto`, "Segnata come controllata");
/** "Ignora" o "Ripristina": la mail esce (o torna) nelle code, senza abbinarla a niente. */
export const useIgnoraMail = () => useAzioneMail<{ ignora: boolean }>((id) => `/mail/${id}/ignora`);
export const useRiprovaMail = () => useAzioneMail<object>((id) => `/messaggi/${id}/riprova?risposta=mail`, "Mail rielaborata");
export const useCorreggiMail = () =>
  useAzioneMail<{ mandante_id?: string | null; cliente_id?: string | null; categoria?: string; prodotti?: Record<string, string> }>((id) => `/messaggi/${id}/correggi?risposta=mail`, "Correzione salvata");

/** Allegato originale della mail (letto dal worker, mai salvato sul dispositivo). */
export async function scaricaAllegatoMail(id: string, indice: number): Promise<Blob> {
  const { data } = await supabase.auth.getSession();
  const r = await fetch(`${AGENTE_EMAIL_URL}/mail/${id}/allegati/${indice}`, { headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` } });
  if (!r.ok) throw new Error(r.status === 404 ? "Allegato non trovato" : "Allegato non disponibile, riprova");
  return r.blob();
}

// ── Ricerca ordini per l'abbinamento manuale (tutti gli ordini visibili all'utente, RLS) ──

export type OrdineCercato = {
  id: string;
  codice: string;
  data_ordine: string | null;
  totale: number;
  status: string;
  azienda_id: string | null;
  cliente_id: string | null;
  aziende: { nome: string } | null;
  clienti: { nome: string } | null;
  ordini_righe: { quantita_cartoni: number; quantita_pezzi: number; prodotti: { nome: string } | null }[];
};

export type FiltriOrdini = { q: string; mandante: string; cliente: string; dal: string; al: string; min: string; max: string };

export function riassuntoProdotti(o: Pick<OrdineCercato, "ordini_righe">): string {
  const r = o.ordini_righe ?? [];
  const nomi = r.slice(0, 3).map((x) => `${x.prodotti?.nome ?? "Prodotto"} ${x.quantita_cartoni ? `${x.quantita_cartoni} ct` : `${x.quantita_pezzi} pz`}`);
  return r.length ? nomi.join(", ") + (r.length > 3 ? ` e altri ${r.length - 3}` : "") : "Nessuna riga";
}

const SELECT_ORDINE = "id, codice, data_ordine, totale, status, azienda_id, cliente_id, aziende (nome), clienti (nome), ordini_righe (quantita_cartoni, quantita_pezzi, prodotti (nome))";

export function useCercaOrdini(f: FiltriOrdini, enabled = true) {
  return useQuery({
    queryKey: ["ordini", "abbina-mail", f],
    enabled,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      let q = supabase.from("ordini").select(SELECT_ORDINE).order("data_ordine", { ascending: false }).limit(40);
      const t = f.q.trim().replace(/[,()%]/g, " ").trim().slice(0, 60);
      if (t) {
        const like = `%${t}%`;
        const [cl, az] = await Promise.all([
          supabase.from("clienti").select("id").or(`nome.ilike.${like},azienda.ilike.${like}`).limit(50),
          supabase.from("aziende").select("id").ilike("nome", like).limit(20),
        ]);
        const parti = [`codice.ilike.${like}`];
        const cid = (cl.data ?? []).map((x) => x.id);
        const aid = (az.data ?? []).map((x) => x.id);
        if (cid.length) parti.push(`cliente_id.in.(${cid.join(",")})`);
        if (aid.length) parti.push(`azienda_id.in.(${aid.join(",")})`);
        q = q.or(parti.join(","));
      }
      if (f.mandante) q = q.eq("azienda_id", f.mandante);
      if (f.cliente) q = q.eq("cliente_id", f.cliente);
      if (f.dal) q = q.gte("data_ordine", f.dal);
      if (f.al) q = q.lte("data_ordine", f.al);
      const min = Number(f.min.replace(",", "."));
      const max = Number(f.max.replace(",", "."));
      if (f.min && Number.isFinite(min)) q = q.gte("totale", min);
      if (f.max && Number.isFinite(max)) q = q.lte("totale", max);
      const { data, error } = await q;
      if (error) throw new Error("Ricerca ordini non riuscita. Controlla la connessione e riprova.");
      return (data ?? []) as unknown as OrdineCercato[];
    },
  });
}

/** Ordini suggeriti dal bot, completati con cliente, mandante e prodotti letti dal CRM. */
export function useOrdiniPerId(ids: string[]) {
  const unici = [...new Set(ids)].sort();
  return useQuery({
    queryKey: ["ordini", "per-id", unici],
    enabled: unici.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("ordini").select(SELECT_ORDINE).in("id", unici);
      if (error) throw new Error("Ordini non caricati");
      return (data ?? []) as unknown as OrdineCercato[];
    },
  });
}
