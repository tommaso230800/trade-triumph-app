// Controllo sul server dei record citati nelle proposte: ogni id deve esistere
// ed essere visibile all'utente (RLS); i nomi mostrati vengono dal database,
// mai dal modello. Ciò che non torna viene scartato con il motivo.
import type { Proposta } from "../_shared/assistenteProposte.ts";
import { type ContestoAssistente, righe } from "./comuni.ts";

type Nome = { id: string; nome: string };

export async function verificaProposte(ctx: ContestoAssistente, proposte: Proposta[]): Promise<{ proposte: Proposta[]; scartate: string[] }> {
  const buone: Proposta[] = [], scartate: string[] = [];
  const uno = async <T>(tab: string, campi: string, id: string, extra?: (q: ReturnType<ContestoAssistente["sb"]["from"]>) => unknown): Promise<T | null> => {
    const q = ctx.sb.from(tab).select(campi).eq("id", id);
    return (await righe<T>((extra ? extra(q) : q) as never))[0] ?? null;
  };
  const vivo = (q: { is: (c: string, v: null) => unknown }) => q.is("deleted_at", null);
  const cliente = (id: string) => uno<Nome>("clienti", "id, nome", id, vivo);
  const azienda = (id: string) => uno<Nome>("aziende", "id, nome", id, vivo);

  for (const p of proposte) {
    try {
      if (p.tipo === "nota") {
        const c = await cliente(p.dati.cliente_id);
        if (!c) { scartate.push("nota: cliente non trovato"); continue; }
        p.dati.cliente_nome = c.nome;
      } else if (p.tipo === "promemoria" || p.tipo === "appuntamento" || p.tipo === "memoria") {
        // Un collegamento sbagliato si toglie: l'azione resta valida senza.
        if (p.dati.cliente_id) {
          const c = await cliente(p.dati.cliente_id);
          if (!c) p.dati.cliente_id = null;
          else if (p.tipo === "appuntamento") p.dati.cliente_nome = c.nome;
        }
        if (p.tipo !== "appuntamento" && p.dati.azienda_id && !(await azienda(p.dati.azienda_id))) p.dati.azienda_id = null;
      } else if (p.tipo === "abbina_conferma") {
        if (!(await uno("ordini", "id", p.dati.ordine_id, vivo))) { scartate.push("abbinamento: ordine non trovato"); continue; }
      } else if (p.tipo === "promemoria_fatto") {
        const r = await uno<{ titolo: string; stato: string }>("ai_promemoria", "titolo, stato", p.dati.promemoria_id, (q) => q.eq("user_id", ctx.userId));
        if (!r || r.stato !== "da_fare") { scartate.push("promemoria non trovato o già fatto"); continue; }
        p.dati.titolo = r.titolo;
      } else if (p.tipo === "dimentica") {
        const m = await uno<{ testo: string }>("assistente_memoria", "testo", p.dati.memoria_id, (q) => q.eq("user_id", ctx.userId));
        if (!m) { scartate.push("memoria non trovata"); continue; }
        p.dati.testo = m.testo;
      } else if (p.tipo === "ordine") {
        const [c, a, prodotti] = await Promise.all([
          cliente(p.dati.cliente_id), azienda(p.dati.azienda_id),
          righe<Nome & { azienda_id: string; formato: string | null }>(ctx.sb.from("prodotti").select("id, nome, formato, azienda_id").in("id", p.dati.righe.map((r) => r.prodotto_id)).is("deleted_at", null)),
        ]);
        if (!c || !a) { scartate.push("ordine: cliente o azienda non trovati"); continue; }
        const per = new Map(prodotti.map((x) => [x.id, x]));
        const fuori = p.dati.righe.filter((r) => per.get(r.prodotto_id)?.azienda_id !== a.id);
        if (fuori.length) { scartate.push(`ordine: ${fuori.length} prodott${fuori.length === 1 ? "o" : "i"} non nel catalogo di ${a.nome}`); continue; }
        p.dati.cliente_nome = c.nome;
        p.dati.azienda_nome = a.nome;
        for (const r of p.dati.righe) {
          const { nome, formato } = per.get(r.prodotto_id)!;
          r.nome = formato && !nome.toLowerCase().includes(formato.toLowerCase()) ? `${nome} ${formato}` : nome;
        }
      }
      buone.push(p);
    } catch (e) {
      console.error("proposta", p.tipo, e instanceof Error ? e.message : e);
      scartate.push(`${p.tipo.replace(/_/g, " ")}: controllo non riuscito, riprova`);
    }
  }
  return { proposte: buone, scartate };
}
