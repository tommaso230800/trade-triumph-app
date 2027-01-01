import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { nomeConFormato, type DossierInput, type OrdineDossier, type ProdottoCatalogo } from "@/lib/chatDossier";
import type { StatisticaEsterna } from "@/lib/statisticheEsterne";

/**
 * Dati reali del cliente per l'assistente della chat (vedi src/lib/chatDossier.ts).
 * Letti con i permessi dell'utente (RLS): l'assistente vede ciò che vede l'agente.
 * Promemoria, appuntamenti, note e visite arrivano dagli hook già usati in pagina.
 */
export type DatiDossier = Omit<DossierInput, "oggi" | "promemoria" | "appuntamenti" | "note" | "visite">;

// Tabelle non sempre presenti nei tipi generati: si leggono senza tipi stretti.
type Risposta<T> = Promise<{ data: T[] | null; error: { message: string; code?: string } | null }>;
type Selezione<T> = {
  eq: (c: string, v: string | boolean) => Selezione<T>;
  is: (c: string, v: null) => Selezione<T>;
  in: (c: string, v: string[]) => Selezione<T>;
  order: (c: string, o: { ascending: boolean }) => Selezione<T>;
  range: (a: number, b: number) => Risposta<T>;
  limit: (n: number) => Risposta<T>;
} & Risposta<T>;
const db = supabase as unknown as { from: <T>(t: string) => { select: (c: string) => Selezione<T> } };

/** Tabella mancante o non leggibile: la sezione si salta invece di bloccare la chat. */
async function facoltativa<T>(q: Risposta<T>): Promise<T[] | null> {
  const { data, error } = await q;
  if (error) return null;
  return data ?? [];
}

export function useDossierChat(clienteId?: string) {
  const { user } = useAuth();
  return useQuery<DatiDossier>({
    queryKey: ["chat_cliente", "dossier", user?.id, clienteId],
    enabled: !!user?.id && !!clienteId,
    staleTime: 60_000,
    queryFn: async () => {
      const id = clienteId!;
      const [cliente, ordini, statistiche, aziende, riordino, scadenze, prezzi, contratti, concorrenza, promo] = await Promise.all([
        db.from<DatiDossier["cliente"]>("clienti")
          .select("id, nome, azienda, citta, provincia, indirizzo, cap, telefono, email, pec, partita_iva, codice_sdi, tipologia_cliente, consorzio, condizioni_attive")
          .eq("id", id)
          .limit(1),
        db.from<OrdineDossier>("ordini")
          .select(
            "id, codice, cliente_id, azienda_id, data_ordine, data_conferma, created_at, totale, status, deleted_at, provvigione_prevista, aziende(nome), ordini_righe(prodotto_id, quantita_cartoni, quantita_pezzi, pezzi_per_cartone, prezzo_unitario, sc1, sc2, sc3, is_omaggio, prodotti(nome, formato, codice, pezzi_per_cartone))",
          )
          .eq("cliente_id", id)
          .is("deleted_at", null)
          .order("data_ordine", { ascending: false })
          .limit(1000),
        facoltativa(db.from<StatisticaEsterna>("statistiche_esterne").select("*").eq("cliente_id", id).limit(1000)),
        db.from<{ id: string; nome: string }>("aziende").select("id, nome").is("deleted_at", null).order("nome", { ascending: true }).limit(1000),
        facoltativa(
          db.from<{ ultimo_ordine_data: string | null; media_giorni_riordino: number | null; prossimo_riordino_previsto: string | null; aziende: { nome: string } | null }>("reorder_tracking")
            .select("ultimo_ordine_data, media_giorni_riordino, prossimo_riordino_previsto, aziende(nome)")
            .eq("cliente_id", id)
            .limit(100),
        ),
        facoltativa(
          db.from<{ numero_fattura: string | null; azienda_nome: string | null; data_fattura: string | null; data_scadenza: string | null; importo: number | null; stato: string | null }>("scadenziario_fatture")
            .select("numero_fattura, azienda_nome, data_fattura, data_scadenza, importo, stato")
            .eq("cliente_id", id)
            .order("data_scadenza", { ascending: false })
            .limit(100),
        ),
        facoltativa(
          db.from<{ custom_price: number; valid_from: string | null; prodotti: { nome: string; formato: string | null } | null; aziende: { nome: string } | null }>("customer_product_prices")
            .select("custom_price, valid_from, prodotti(nome, formato), aziende(nome)")
            .eq("customer_id", id)
            .limit(200),
        ),
        facoltativa(
          db.from<{ anno: number; percentuale_premio: number | null; soglia_fatturato: number | null; note: string | null; deleted_at: string | null; aziende: { nome: string } | null }>("contratti_clienti")
            .select("anno, percentuale_premio, soglia_fatturato, note, deleted_at, aziende(nome)")
            .eq("cliente_id", id)
            .eq("is_consorzio", false) // il contratto del consorzio non è del singolo cliente
            .limit(100),
        ),
        facoltativa(
          db.from<{ nome: string; marca: string | null; formato: string | null; prezzo_acquisto: number | null; condizioni: string | null; agente_concorrente: string | null; stato: string | null; nostro_prodotto_id: string | null; nostro_prezzo: number | null; note: string | null; last_updated_at: string | null }>("competitor_products")
            .select("nome, marca, formato, prezzo_acquisto, condizioni, agente_concorrente, stato, nostro_prodotto_id, nostro_prezzo, note, last_updated_at")
            .eq("cliente_id", id)
            .limit(100),
        ),
        facoltativa(
          db.from<{ data_concessione: string | null; tipo_promo: string | null; descrizione: string | null; prodotto_nome: string | null; valore: number | null; costo_stimato: number | null; contropartita: string | null; deleted_at: string | null }>("promo_clienti")
            .select("data_concessione, tipo_promo, descrizione, prodotto_nome, valore, costo_stimato, contropartita, deleted_at")
            .eq("cliente_id", id)
            .order("data_concessione", { ascending: false })
            .limit(60),
        ),
      ]);
      if (cliente.error) throw cliente.error;
      if (ordini.error) throw ordini.error;
      if (aziende.error) throw aziende.error;
      const anagrafica = cliente.data?.[0];
      if (!anagrafica) throw new Error("Cliente non trovato");

      // Nome della nostra alternativa indicata nelle schede concorrenza.
      const idNostri = [...new Set((concorrenza ?? []).map((c) => c.nostro_prodotto_id).filter((x): x is string => !!x))];
      const nostri = idNostri.length
        ? (await facoltativa(db.from<{ id: string; nome: string; formato: string | null }>("prodotti").select("id, nome, formato").in("id", idNostri).limit(100))) ?? []
        : [];
      const nomeNostro = new Map(nostri.map((p) => [p.id, nomeConFormato(p.nome, p.formato)]));

      return {
        cliente: anagrafica,
        aziende: aziende.data ?? [],
        ordini: ordini.data ?? [],
        statistiche: statistiche ?? [],
        riordino: riordino?.map((r) => ({
          azienda: r.aziende?.nome ?? "Azienda",
          ultimo_ordine_data: r.ultimo_ordine_data,
          media_giorni: r.media_giorni_riordino == null ? null : Number(r.media_giorni_riordino),
          prossimo: r.prossimo_riordino_previsto,
        })) ?? null,
        scadenze: scadenze?.map((f) => ({ numero: f.numero_fattura, azienda: f.azienda_nome, data_fattura: f.data_fattura, data_scadenza: f.data_scadenza, importo: f.importo, stato: f.stato })) ?? null,
        prezzi: prezzi?.map((p) => ({
          prodotto: nomeConFormato(p.prodotti?.nome ?? "Prodotto", p.prodotti?.formato),
          azienda: p.aziende?.nome ?? null,
          prezzo: p.custom_price,
          dal: p.valid_from,
        })) ?? null,
        contratti: contratti
          ?.filter((k) => !k.deleted_at)
          .map((k) => ({ azienda: k.aziende?.nome ?? null, anno: k.anno, premio: k.percentuale_premio, soglia: k.soglia_fatturato, note: k.note })) ?? null,
        concorrenza: concorrenza?.map((c) => ({
          nome: c.nome,
          marca: c.marca,
          formato: c.formato,
          prezzo: c.prezzo_acquisto,
          condizioni: c.condizioni,
          fornitore: c.agente_concorrente,
          stato: c.stato,
          nostro: c.nostro_prodotto_id ? nomeNostro.get(c.nostro_prodotto_id) ?? null : null,
          nostro_prezzo: c.nostro_prezzo,
          note: c.note,
          aggiornato: c.last_updated_at,
        })) ?? null,
        promoConcesse: promo
          ?.filter((p) => !p.deleted_at)
          .map((p) => ({ data: p.data_concessione, tipo: p.tipo_promo, descrizione: p.descrizione, prodotto: p.prodotto_nome, valore: p.valore, costo: p.costo_stimato, contropartita: p.contropartita })) ?? null,
      };
    },
  });
}

/** Catalogo per gli ordini dettati in chat: solo l'azienda indicata, se c'è. */
export async function caricaCatalogo(aziendaIds?: string[]): Promise<ProdottoCatalogo[]> {
  const out: ProdottoCatalogo[] = [];
  for (let da = 0; da < 20_000; da += 1000) {
    let q = db.from<ProdottoCatalogo>("prodotti").select("id, nome, codice, formato, pezzi_per_cartone, azienda_id").is("deleted_at", null);
    if (aziendaIds?.length) q = q.in("azienda_id", aziendaIds);
    const { data, error } = await q.order("nome", { ascending: true }).range(da, da + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
