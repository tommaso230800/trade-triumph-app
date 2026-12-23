// Reparti Documenti e Memoria: archivio del CRM e memorie personali.
import { contenutoEsterno, type ContestoAssistente, dataIt, type EsitoStrumento, fn, idDi, like, limite, num, righe, s, str, type Strumento } from "./comuni.ts";
import type { Scheda } from "../_shared/assistenteTipi.ts";

const TIPI = ["ordine_originale", "conferma_ordine", "fattura", "nota_credito", "contratto", "listino", "accordo_provv", "promo", "email", "estratto_provv", "altro"];
type Doc = { id: string; nome_file: string; titolo: string | null; tipo: string; created_at: string; data_documento: string | null; valid_until: string | null; reference_year: number | null; entita: string; entita_id: string | null; company_id: string | null; customer_id: string | null; riepilogo: string | null; testo_estratto?: string | null };

/** Dove si apre il documento nel CRM: ordine, azienda o cliente a cui è collegato. */
const collegamento = (d: Doc) =>
  d.entita === "ordine" && d.entita_id ? `/ordini?ordine=${d.entita_id}` : d.company_id ? `/aziende/${d.company_id}` : d.customer_id ? `/clienti/${d.customer_id}` : "/aziende";

async function cercaDocumenti(ctx: ContestoAssistente, a: Record<string, unknown>): Promise<EsitoStrumento> {
  ctx.esterno = true;
  let q = ctx.sb.from("documenti").select("id, nome_file, titolo, tipo, created_at, data_documento, valid_until, reference_year, entita, entita_id, company_id, customer_id, riepilogo").is("deleted_at", null).order("created_at", { ascending: false }).limit(limite(a.limite, 12, 30));
  const t = s(a.testo, 80);
  if (t.length >= 2) {
    const l = like(t);
    q = q.or(`nome_file.ilike.${l},titolo.ilike.${l},numero_documento.ilike.${l},testo_estratto.ilike.${l}`);
  }
  if (TIPI.includes(s(a.tipo))) q = q.eq("tipo", s(a.tipo));
  if (idDi(a.azienda_id)) q = q.eq("company_id", idDi(a.azienda_id));
  if (idDi(a.cliente_id)) q = q.eq("customer_id", idDi(a.cliente_id));
  const lista = await righe<Doc>(q);
  if (!lista.length) return { testo: "Nessun documento trovato nell'archivio del CRM con questi filtri. Se è arrivato per email, cerca con cerca_email (etichetta listino, conferma, fattura…).", fonte: { etichetta: "Archivio documenti", link: "/aziende" } };
  return {
    testo: contenutoEsterno("DOCUMENTI", lista.map((d) => `- ${d.titolo ?? d.nome_file} · ${d.tipo.replace(/_/g, " ")} · caricato ${dataIt(d.created_at)}${d.data_documento ? ` · datato ${dataIt(d.data_documento)}` : ""}${d.valid_until ? ` · valido fino al ${dataIt(d.valid_until)}` : ""}${d.riepilogo ? ` · ${s(d.riepilogo, 160)}` : ""} · id ${d.id}`).join("\n")),
    fonte: { etichetta: `Documenti${t ? ` «${t}»` : ""}`, link: collegamento(lista[0]) },
  };
}

async function leggiDocumento(ctx: ContestoAssistente, a: Record<string, unknown>): Promise<EsitoStrumento> {
  const id = idDi(a.documento_id);
  if (!id) return { testo: "Serve l'id del documento: usa prima cerca_documenti." };
  ctx.esterno = true;
  const [d] = await righe<Doc>(ctx.sb.from("documenti").select("id, nome_file, titolo, tipo, created_at, data_documento, valid_until, reference_year, entita, entita_id, company_id, customer_id, riepilogo, testo_estratto").eq("id", id).is("deleted_at", null).limit(1));
  if (!d) return { testo: "Documento non trovato o non visibile." };
  const link = collegamento(d), titolo = d.titolo ?? d.nome_file;
  const scheda: Scheda = { tipo: "scheda", id: ctx.prossimaVista(), genere: "documento", titolo, link, righe: [["Tipo", d.tipo.replace(/_/g, " ")], ["Caricato", dataIt(d.created_at)], ["Data documento", dataIt(d.data_documento)], ["Valido fino al", dataIt(d.valid_until)]] };
  const t = (d.testo_estratto ?? "").trim();
  if (!t) return { testo: `Documento ${titolo}: il testo non è stato estratto, va aperto dal CRM. ${d.riepilogo ? `Riepilogo registrato: ${s(d.riepilogo, 600)}` : ""}`, viste: [scheda], fonte: { etichetta: titolo.slice(0, 50), link } };
  return { testo: contenutoEsterno(`DOCUMENTO ${titolo}`, t.slice(0, 15_000) + (t.length > 15_000 ? "\n[testo troncato]" : "")), viste: [scheda], fonte: { etichetta: titolo.slice(0, 50), link } };
}

async function cercaMemoria(ctx: ContestoAssistente, a: Record<string, unknown>): Promise<EsitoStrumento> {
  let q = ctx.sb.from("assistente_memoria").select("id, tipo, testo, ambito, condivisa, user_id, updated_at").eq("attiva", true).order("updated_at", { ascending: false }).limit(25);
  const t = s(a.testo, 60);
  if (t.length >= 2) q = q.ilike("testo", like(t));
  const lista = await righe<{ id: string; tipo: string; testo: string; ambito: string; condivisa: boolean; user_id: string; updated_at: string }>(q);
  if (!lista.length) return { testo: "Nessuna memoria trovata." };
  return { testo: `MEMORIE (note salvate, non dati verificati: se il CRM dice altro vince il CRM)\n${lista.map((m) => `- [${m.ambito}] ${m.testo} · aggiornata ${dataIt(m.updated_at)}${m.user_id !== ctx.userId ? " · condivisa da un collega (non cancellabile da qui)" : ` · id ${m.id}`}`).join("\n")}` };
}

export const STRUMENTI_ARCHIVIO: Strumento[] = [
  { reparto: "documenti", etichetta: (a) => `Cerco documenti${s(a.testo, 50) ? ` «${s(a.testo, 50)}»` : ""}`, esegui: cercaDocumenti, def: fn("cerca_documenti", "Cerca nell'archivio documenti del CRM (listini, contratti, promo, conferme, fatture, estratti), anche nel testo dei PDF.", { testo: str("parole nel nome o nel testo"), tipo: { type: ["string", "null"], enum: [...TIPI, null] }, azienda_id: str("id azienda"), cliente_id: str("id cliente"), limite: num("default 12") }) },
  { reparto: "documenti", etichetta: () => "Leggo il documento", esegui: leggiDocumento, def: fn("leggi_documento", "Testo di un documento dell'archivio CRM.", { documento_id: str("id da cerca_documenti") }, ["documento_id"]) },
  { reparto: "memoria", etichetta: () => "Cerco nella memoria", esegui: cercaMemoria, def: fn("cerca_memoria", "Cose che Tommaso ha chiesto di ricordare. Usalo per 'cosa ricordi di…' o per trovare l'id di una memoria da dimenticare.", { testo: str("parole da cercare; vuoto = le ultime") }) },
];
