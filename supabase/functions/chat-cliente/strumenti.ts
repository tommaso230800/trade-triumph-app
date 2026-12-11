// Strumenti di SOLA LETTURA che l'assistente della chat può usare prima di
// rispondere: catalogo con prezzi netti, promozioni valide, chi compra un
// prodotto, classifiche di vendita, prodotti della concorrenza.
// Le query girano con il token dell'agente (RLS): l'assistente vede solo ciò
// che l'agente vede nell'app. Nessuna scrittura. Ogni risultato è testo
// compatto con i dati reali del CRM; ciò che manca è scritto "N/D".
import {
  aggregaClientiPerProdotti,
  aggregaOrdini,
  aggregaProdotti,
  type AziendaListino,
  conta,
  dataOrdine,
  euro,
  FILTRO_STATI_ESCLUSI,
  giorniPrima,
  intero,
  nettoCascata,
  nettoMedio,
  nomeConFormato,
  normalizza,
  num,
  numeroIt,
  type OrdineVendita,
  paroleRicerca,
  pctTesto,
  perQuestoCliente,
  prezzoAlPezzo,
  type ProdottoListino,
  type Promo,
  promoValida,
  punteggio,
  type RigaVendita,
  scontiPredefiniti,
  terminiCompatti,
  testoSconti,
  trovaAzienda,
  vantaggioPromo,
} from "../_shared/chatCommerciale.ts";

/* ───────────── accesso al database (client Supabase con il token utente) ───────────── */

type Risposta = { data: unknown; error: { message: string } | null };
export interface Query extends PromiseLike<Risposta> {
  select(c: string): Query;
  eq(c: string, v: unknown): Query;
  in(c: string, v: unknown[]): Query;
  is(c: string, v: null): Query;
  not(c: string, op: string, v: string): Query;
  or(filtro: string): Query;
  gte(c: string, v: string): Query;
  order(c: string, o?: { ascending?: boolean }): Query;
  range(da: number, a: number): Query;
  limit(n: number): Query;
}
export interface Db {
  from(tabella: string): Query;
}

export type Contesto = {
  db: Db;
  clienteId: string;
  oggi: string;
  cache: Map<string, Promise<unknown>>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function memo<T>(ctx: Contesto, chiave: string, f: () => Promise<T>): Promise<T> {
  if (!ctx.cache.has(chiave)) ctx.cache.set(chiave, f());
  return ctx.cache.get(chiave) as Promise<T>;
}

async function leggi<T>(q: PromiseLike<Risposta>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (Array.isArray(data) ? data : []) as T[];
}

/** Legge a pagine (PostgREST restituisce al massimo 1.000 righe per volta). */
async function leggiPagine<T>(build: () => Query, max: number, pagina = 1000): Promise<{ righe: T[]; troncato: boolean }> {
  const righe: T[] = [];
  for (let da = 0; da < max; da += pagina) {
    const blocco = await leggi<T>(build().range(da, Math.min(da + pagina, max) - 1));
    righe.push(...blocco);
    if (blocco.length < pagina) return { righe, troncato: false };
  }
  return { righe, troncato: true };
}

/** Testo sicuro dentro un filtro PostgREST (niente virgole, parentesi, asterischi). */
const pulito = (w: string) => w.replace(/[^a-z0-9]/g, "");

const aziende = (ctx: Contesto) =>
  memo(ctx, "aziende", () =>
    leggi<AziendaListino>(
      ctx.db.from("aziende").select("id, nome, provvigione_percentuale, default_sc1, default_sc2, default_sc3").is("deleted_at", null).order("nome").limit(1000),
    ),
  );

const elencoMandanti = async (ctx: Contesto) => (await aziende(ctx)).map((a) => a.nome).join(", ") || "nessuna";

/* ───────────────────────── catalogo ───────────────────────── */

const SELECT_PRODOTTO =
  "id, nome, codice, formato, pezzi_per_cartone, prezzo_listino, prezzo_vendita, prezzo_riferimento, sc1_default, sc2_default, sc3_default, accisa_pezzo, iva, azienda_id, brands(name)";

const unisci = (a: ProdottoListino[], b: ProdottoListino[]) => {
  const visti = new Set(a.map((p) => p.id));
  return [...a, ...b.filter((p) => !visti.has(p.id))];
};

/** Prodotti per parole (nome, codice, formato, marchio), i più pertinenti per primi. */
async function trovaProdotti(ctx: Contesto, testo: string | null, aziendaId: string | null, max = 60): Promise<ProdottoListino[]> {
  const parole = paroleRicerca(testo).map(pulito).filter((w) => w.length >= 2);
  const base = () => {
    let q = ctx.db.from("prodotti").select(SELECT_PRODOTTO).is("deleted_at", null);
    if (aziendaId) q = q.eq("azienda_id", aziendaId);
    return q;
  };
  if (!parole.length) return leggi<ProdottoListino>(base().order("nome").limit(max));

  const campi = (w: string) => `nome.ilike.*${w}*,codice.ilike.*${w}*,formato.ilike.*${w}*`;
  let tutte = base();
  for (const w of parole) tutte = tutte.or(campi(w));
  let trovati = await leggi<ProdottoListino>(tutte.limit(300));

  const marchi = await leggi<{ id: string }>(
    ctx.db.from("brands").select("id").or(parole.map((w) => `name.ilike.*${w}*`).join(",")).limit(50),
  ).catch(() => []);
  if (marchi.length) trovati = unisci(trovati, await leggi<ProdottoListino>(base().in("brand_id", marchi.map((m) => m.id)).limit(300)));

  if (trovati.length < 5 && parole.length > 1) {
    trovati = unisci(trovati, await leggi<ProdottoListino>(base().or(parole.map(campi).join(",")).limit(300)));
  }

  const nomiAz = new Map((await aziende(ctx)).map((a) => [a.id, a.nome]));
  return trovati
    .map((p) => ({ p, s: punteggio([p.nome, p.formato, p.codice, p.brands?.name, nomiAz.get(p.azienda_id ?? "")].filter(Boolean).join(" "), parole) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.p.nome.localeCompare(b.p.nome))
    .slice(0, max)
    .map((x) => x.p);
}

type RigaConOrdine = RigaVendita & {
  ordini: { id: string; cliente_id: string | null; data_ordine: string | null; data_conferma: string | null; created_at: string | null; status: string | null; deleted_at: string | null; clienti?: { nome?: string | null; citta?: string | null } | null } | null;
};

/** Righe d'ordine contate (no cestino, annullati, stand-by) dei prodotti indicati. */
async function righeProdotti(ctx: Contesto, ids: string[], dal?: string, conClienti = false) {
  const sel =
    "id, prodotto_id, quantita_cartoni, quantita_pezzi, pezzi_per_cartone, prezzo_unitario, sc1, sc2, sc3, is_omaggio, prodotti(nome, formato, pezzi_per_cartone), " +
    `ordini!inner(id, cliente_id, data_ordine, data_conferma, created_at, status, deleted_at${conClienti ? ", clienti(nome, citta)" : ""})`;
  return leggiPagine<RigaConOrdine>(() => {
    let q = ctx.db.from("ordini_righe").select(sel).in("prodotto_id", ids).is("ordini.deleted_at", null).not("ordini.status", "in", FILTRO_STATI_ESCLUSI);
    if (dal) q = q.gte("ordini.data_ordine", dal);
    return q.order("id");
  }, 6000);
}

/** Righe raggruppate per ordine, nel formato degli aggregati. */
function inOrdini(righe: RigaConOrdine[]): OrdineVendita[] {
  const mappa = new Map<string, OrdineVendita>();
  for (const r of righe) {
    const o = r.ordini;
    if (!o) continue;
    const esistente = mappa.get(o.id) ?? { ...o, azienda_id: null, totale: 0, ordini_righe: [] };
    esistente.ordini_righe!.push(r);
    mappa.set(o.id, esistente);
  }
  return [...mappa.values()];
}

const nomeProdotto = (p: { nome?: string | null; formato?: string | null }) => nomeConFormato(p.nome, p.formato);

export async function cercaProdotti(ctx: Contesto, args: { testo?: string | null; azienda?: string | null; limite?: number | null }): Promise<string> {
  const tutte = await aziende(ctx);
  const az = args.azienda ? trovaAzienda(args.azienda, tutte) : null;
  if (args.azienda && !az) return `Azienda "${args.azienda}" non trovata. Mandanti nel CRM: ${await elencoMandanti(ctx)}.`;
  const testo = (args.testo ?? "").trim();
  if (!testo && !az) return "Indica cosa cercare (parole del prodotto) e/o l'azienda.";
  const limite = Math.min(Math.max(Math.round(num(args.limite)) || 25, 1), 40);

  const prodotti = (await trovaProdotti(ctx, testo || null, az?.id ?? null, 60)).slice(0, limite);
  const dove = az ? ` tra i prodotti di ${az.nome}` : "";
  if (!prodotti.length) {
    return `Nessun prodotto trovato per "${testo}"${dove}. Riprova con sinonimi o una parola sola (es. "prosecco", "brut", "frizzante", "nettare", il marchio). Mandanti nel CRM: ${await elencoMandanti(ctx)}.`;
  }
  const ids = prodotti.map((p) => p.id);
  const dal = giorniPrima(ctx.oggi, 365);
  const [storico, personalizzati, promo] = await Promise.all([
    righeProdotti(ctx, ids),
    leggi<{ product_id: string; custom_price: number; valid_from: string | null }>(
      ctx.db.from("customer_product_prices").select("product_id, custom_price, valid_from").eq("customer_id", ctx.clienteId).in("product_id", ids).limit(200),
    ).catch(() => []),
    leggi<{ prodotto_id: string; valore_override: number | null; canvass: Promo | null }>(
      ctx.db
        .from("canvass_prodotti")
        .select("prodotto_id, valore_override, canvass(id, nome, tipo, valore, data_inizio, data_fine, attivo, tutti_clienti, cartoni_acquisto, cartoni_omaggio, canvass_periodi(data_inizio, data_fine), canvass_clienti(cliente_id))")
        .in("prodotto_id", ids)
        .limit(500),
    ).catch(() => []),
  ]);
  const azPer = new Map(tutte.map((a) => [a.id, a]));
  const prezzoCli = new Map(personalizzati.map((p) => [p.product_id, p]));
  const righe: string[] = [
    `${testo ? `${conta(prodotti.length, "prodotto", "prodotti")} per "${testo}"${dove}` : `Listino ${az?.nome}: ${conta(prodotti.length, "prodotto", "prodotti")}`}. Netto = listino con gli sconti standard; il modulo ordine propone prima il prezzo personalizzato del cliente o l'ultimo prezzo applicato.`,
  ];
  for (const p of prodotti) {
    const a = azPer.get(p.azienda_id ?? "") ?? null;
    const ppc = num(p.pezzi_per_cartone);
    const listino = num(p.prezzo_listino);
    const sc = scontiPredefiniti(p, a);
    const netto = nettoCascata(listino, sc);
    const unita = prezzoAlPezzo(p) ? "/pz" : ` a ${p.prezzo_riferimento}`;
    const testa = [
      `• [id:${p.id}] ${nomeProdotto(p)} — ${a?.nome ?? "Azienda N/D"}`,
      p.brands?.name ? `marchio ${p.brands.name}` : null,
      p.codice ? `cod. ${p.codice}` : null,
      ppc > 0 ? `${intero(ppc)} pz/ct` : "pz/ct N/D",
    ].filter(Boolean).join(" · ");
    const prezzi = [
      listino > 0 ? `listino ${euro(listino)}${unita}` : "listino N/D",
      listino > 0 && testoSconti(sc) ? `sconti std ${testoSconti(sc)} → netto ${euro(netto)}${unita}` : listino > 0 ? `netto ${euro(netto)}${unita}` : null,
      listino > 0 && ppc > 0 && prezzoAlPezzo(p) ? `${euro(netto * ppc)}/ct` : null,
      num(p.accisa_pezzo) > 0 ? `+ accisa ${euro(num(p.accisa_pezzo), 4)}/pz` : null,
      num(p.iva) > 0 ? `IVA ${numeroIt(num(p.iva), 0)}%` : null,
      num(p.prezzo_vendita) > 0 ? `prezzo vendita a listino ${euro(num(p.prezzo_vendita))}` : null,
      num(a?.provvigione_percentuale) > 0 ? `provvigione base ${pctTesto(num(a?.provvigione_percentuale))}` : null,
    ].filter(Boolean).join(" · ");

    const mie = storico.righe.filter((r) => r.prodotto_id === p.id);
    const delCliente = mie.filter((r) => r.ordini?.cliente_id === ctx.clienteId && !r.is_omaggio).sort((x, y) => dataOrdine(y.ordini!).localeCompare(dataOrdine(x.ordini!)));
    const cliente: string[] = [];
    const pers = prezzoCli.get(p.id);
    if (pers) cliente.push(`prezzo personalizzato ${euro(num(pers.custom_price))}/pz${pers.valid_from ? ` dal ${pers.valid_from}` : ""}`);
    if (delCliente.length) {
      const u = delCliente[0];
      const cartoni = delCliente.reduce((t, r) => t + num(r.quantita_cartoni), 0);
      const nOrd = new Set(delCliente.map((r) => r.ordini!.id)).size;
      cliente.push(
        `ultimo acquisto ${dataOrdine(u.ordini!)} a ${euro(nettoCascata(num(u.prezzo_unitario), [num(u.sc1), num(u.sc2), num(u.sc3)]))}/pz netto (prezzo ${euro(num(u.prezzo_unitario))}${testoSconti([num(u.sc1), num(u.sc2), num(u.sc3)]) ? ` sc. ${testoSconti([num(u.sc1), num(u.sc2), num(u.sc3)])}` : ""}) · in tutto ${intero(cartoni)} ct in ${conta(nOrd, "ordine", "ordini")}`,
      );
    } else cliente.push("mai acquistato");

    const anno = inOrdini(mie.filter((r) => r.ordini && dataOrdine(r.ordini) >= dal));
    const agg = aggregaProdotti(anno)[0];
    const agenzia = agg
      ? `agenzia ultimi 12 mesi: ${conta(agg.clienti.size, "cliente", "clienti")}, ${intero(agg.cartoni)} ct${nettoMedio(agg) != null ? `, netto medio ${euro(nettoMedio(agg)!)}/pz` : ""}`
      : "agenzia ultimi 12 mesi: nessuna vendita";

    const promoValide = promo
      .filter((x) => x.prodotto_id === p.id && x.canvass && promoValida(x.canvass, ctx.oggi))
      .map((x) => {
        const c = x.canvass!;
        const per = perQuestoCliente(c, ctx.clienteId);
        const v = num(x.valore_override) > 0 ? vantaggioPromo({ ...c, valore: x.valore_override }) : vantaggioPromo(c);
        return `PROMO "${c.nome}": ${v}${c.data_fine ? ` fino al ${c.data_fine}` : ""} (${per === "tutti" ? "tutti i clienti" : per === "si" ? "vale per questo cliente" : "NON assegnata a questo cliente"})`;
      });

    righe.push(testa, `  ${prezzi}`, `  questo cliente: ${cliente.join(" · ")}`, `  ${agenzia}`, ...promoValide.map((t) => `  ${t}`));
  }
  if (storico.troncato) righe.push("(Storico vendite parziale: troppe righe, contate le prime 6.000.)");
  return righe.join("\n");
}

/* ───────────────────────── promozioni ───────────────────────── */

export async function promozioniAttive(ctx: Contesto, args: { azienda?: string | null }): Promise<string> {
  const az = args.azienda ? trovaAzienda(args.azienda, await aziende(ctx)) : null;
  if (args.azienda && !az) return `Azienda "${args.azienda}" non trovata. Mandanti nel CRM: ${await elencoMandanti(ctx)}.`;
  let q = ctx.db
    .from("canvass")
    .select(
      "id, nome, descrizione, tipo, valore, data_inizio, data_fine, attivo, tutti_clienti, cartoni_acquisto, cartoni_omaggio, commercial_terms, azienda_id, aziende(nome), canvass_periodi(data_inizio, data_fine), canvass_prodotti(valore_override, prodotti(nome, formato)), canvass_clienti(cliente_id)",
    )
    .eq("attivo", true);
  if (az) q = q.eq("azienda_id", az.id);
  const tutte = await leggi<Promo>(q.limit(300));
  const valide = tutte
    .filter((p) => promoValida(p, ctx.oggi))
    .map((p) => ({ p, per: perQuestoCliente(p, ctx.clienteId) }))
    .sort((a, b) => (a.per === "no" ? 1 : 0) - (b.per === "no" ? 1 : 0) || (a.p.data_fine ?? "9999").localeCompare(b.p.data_fine ?? "9999"));
  if (!valide.length) return `Nessuna promozione attiva oggi${az ? ` per ${az.nome}` : ""} (sezione Promozioni & PFA).`;
  const righe = [`${conta(valide.length, "promozione attiva", "promozioni attive")} oggi${az ? ` per ${az.nome}` : ""}:`];
  for (const { p, per } of valide.slice(0, 25)) {
    const prodotti = (p.canvass_prodotti ?? []).map((x) => nomeProdotto(x.prodotti ?? {}));
    const termini = terminiCompatti(p.commercial_terms);
    righe.push(
      [
        `• "${p.nome}" — ${p.aziende?.nome ?? "Azienda N/D"}: ${vantaggioPromo(p)}`,
        `dal ${p.data_inizio ?? "N/D"} al ${p.data_fine ?? "N/D"}`,
        prodotti.length ? `prodotti: ${prodotti.slice(0, 12).join(", ")}${prodotti.length > 12 ? ` (+${prodotti.length - 12})` : ""}` : "prodotti: non specificati",
        per === "tutti" ? "per tutti i clienti" : per === "si" ? "assegnata a questo cliente" : "NON assegnata a questo cliente",
        p.descrizione ? `note: ${p.descrizione.slice(0, 200)}` : null,
        termini ? `termini: ${termini}` : null,
      ].filter(Boolean).join(" · "),
    );
  }
  return righe.join("\n");
}

/* ───────────────────────── chi compra un prodotto ───────────────────────── */

export async function venditeProdotto(
  ctx: Contesto,
  args: { prodotto?: string | null; prodotto_id?: string | null; mesi?: number | null },
): Promise<string> {
  const mesi = Math.min(Math.max(Math.round(num(args.mesi)) || 12, 1), 36);
  let prodotti: ProdottoListino[] = [];
  if (args.prodotto_id && UUID.test(args.prodotto_id)) {
    prodotti = await leggi<ProdottoListino>(ctx.db.from("prodotti").select(SELECT_PRODOTTO).eq("id", args.prodotto_id).limit(1));
  }
  if (!prodotti.length && args.prodotto) {
    const trovati = await trovaProdotti(ctx, args.prodotto, null, 20);
    const parole = paroleRicerca(args.prodotto);
    const migliore = trovati.length ? punteggio([trovati[0].nome, trovati[0].formato, trovati[0].codice, trovati[0].brands?.name].join(" "), parole) : 0;
    prodotti = trovati.filter((p) => punteggio([p.nome, p.formato, p.codice, p.brands?.name].join(" "), parole) === migliore).slice(0, 8);
  }
  if (!prodotti.length) return `Prodotto non trovato${args.prodotto ? ` per "${args.prodotto}"` : ""}. Cercalo prima con cerca_prodotti.`;

  const dal = giorniPrima(ctx.oggi, Math.round(mesi * 30.44));
  const { righe, troncato } = await righeProdotti(ctx, prodotti.map((p) => p.id), dal, true);
  const clienti = aggregaClientiPerProdotti(inOrdini(righe), new Set(prodotti.map((p) => p.id)));
  const nomi = prodotti.map((p) => nomeProdotto(p)).join(", ");
  if (!clienti.length) return `${nomi}: nessuna vendita dal ${dal} a oggi.`;
  const totCt = clienti.reduce((t, c) => t + c.cartoni, 0);
  const out = [`${nomi} — dal ${dal} a oggi: ${conta(clienti.length, "cliente", "clienti")}, ${intero(totCt)} ct in totale (esclusi omaggi). Clienti per quantità:`];
  for (const c of clienti.slice(0, 15)) {
    const m = nettoMedio(c);
    out.push(
      `- ${c.nome}${c.extra ? ` (${c.extra})` : ""}: ${intero(c.cartoni)} ct = ${intero(c.pezzi)} pz in ${conta(c.ordini, "ordine", "ordini")}${m != null ? `, netto medio ${euro(m)}/pz` : ""}, ultimo ${c.ultimo}${c.chiave === ctx.clienteId ? "  ← questo cliente" : ""}`,
    );
  }
  if (clienti.length > 15) out.push(`(+${conta(clienti.length - 15, "altro cliente", "altri clienti")})`);
  if (troncato) out.push("(Dati parziali: contate le prime 6.000 righe.)");
  return out.join("\n");
}

/* ───────────────────────── classifiche ───────────────────────── */

const SELECT_ORDINI =
  "id, cliente_id, azienda_id, totale, status, deleted_at, data_ordine, data_conferma, created_at, clienti(nome, citta), aziende(nome), " +
  "ordini_righe(prodotto_id, quantita_cartoni, quantita_pezzi, pezzi_per_cartone, prezzo_unitario, sc1, sc2, sc3, is_omaggio, prodotti(nome, formato, pezzi_per_cartone))";

/** Ordini contati del periodo (fatturato = ordini.totale, come in tutta l'app). */
function ordiniPeriodo(ctx: Contesto, dal: string, aziendaId: string | null) {
  return memo(ctx, `ordini:${dal}:${aziendaId ?? ""}`, () =>
    leggiPagine<OrdineVendita>(() => {
      let q = ctx.db
        .from("ordini")
        .select(SELECT_ORDINI)
        .is("deleted_at", null)
        .not("status", "in", FILTRO_STATI_ESCLUSI)
        .or(`data_ordine.gte.${dal},and(data_ordine.is.null,created_at.gte.${dal})`);
      if (aziendaId) q = q.eq("azienda_id", aziendaId);
      return q.order("id");
    }, 6000, 500),
  );
}

/** Prodotti che questo cliente ha comprato almeno una volta. */
function acquistatiDalCliente(ctx: Contesto) {
  return memo(ctx, "acquistati", async () => {
    const { righe } = await leggiPagine<{ prodotto_id: string | null }>(
      () => ctx.db.from("ordini_righe").select("prodotto_id, ordini!inner(cliente_id, deleted_at)").eq("ordini.cliente_id", ctx.clienteId).is("ordini.deleted_at", null).order("id"),
      10000,
    );
    return new Set(righe.map((r) => r.prodotto_id).filter((x): x is string => !!x));
  });
}

export async function classificaVendite(
  ctx: Contesto,
  args: { per?: string | null; azienda?: string | null; citta?: string | null; mesi?: number | null; solo_non_acquistati?: boolean | null; limite?: number | null },
): Promise<string> {
  const per = args.per === "azienda" || args.per === "cliente" ? args.per : "prodotto";
  const mesi = Math.min(Math.max(Math.round(num(args.mesi)) || 12, 1), 36);
  const limite = Math.min(Math.max(Math.round(num(args.limite)) || 15, 1), 30);
  const az = args.azienda ? trovaAzienda(args.azienda, await aziende(ctx)) : null;
  if (args.azienda && !az) return `Azienda "${args.azienda}" non trovata. Mandanti nel CRM: ${await elencoMandanti(ctx)}.`;
  const dal = giorniPrima(ctx.oggi, Math.round(mesi * 30.44));
  const { righe: tutti, troncato } = await ordiniPeriodo(ctx, dal, az?.id ?? null);
  const citta = normalizza(args.citta ?? "");
  const ordini = citta ? tutti.filter((o) => normalizza(o.clienti?.citta ?? "").includes(citta)) : tutti;

  const filtri = [az ? az.nome : null, citta ? `clienti di ${args.citta}` : null].filter(Boolean).join(", ");
  const testa = `Dal ${dal} a oggi${filtri ? ` (${filtri})` : ""}: ${conta(ordini.length, "ordine contato", "ordini contati")} (esclusi annullati, stand-by e cestino). Solo ordini nel CRM: i fatturati caricati da statistiche aziende non sono inclusi.`;
  if (!ordini.length) return `${testa}\nNessun ordine nel periodo.`;
  const out = [testa];

  if (per === "prodotto") {
    const esclusi = args.solo_non_acquistati ? await acquistatiDalCliente(ctx) : null;
    const lista = aggregaProdotti(ordini, esclusi ? (id) => !esclusi.has(id) : undefined);
    out.push(`Prodotti per fatturato${esclusi ? " (solo quelli che questo cliente non ha mai comprato)" : ""}:`);
    lista.slice(0, limite).forEach((a, i) => {
      const m = nettoMedio(a);
      out.push(`${i + 1}. [id:${a.chiave}] ${a.nome}${a.extra ? ` (${a.extra})` : ""}: ${euro(a.fatturato)} · ${intero(a.cartoni)} ct · ${conta(a.clienti.size, "cliente", "clienti")}${m != null ? ` · netto medio ${euro(m)}/pz` : ""}`);
    });
  } else {
    const lista = aggregaOrdini(ordini, per);
    const totale = lista.reduce((t, a) => t + a.fatturato, 0);
    out.push(`Totale ${euro(totale)}. ${per === "azienda" ? "Aziende" : "Clienti"} per fatturato:`);
    lista.slice(0, limite).forEach((a, i) => {
      out.push(
        per === "azienda"
          ? `${i + 1}. ${a.nome}: ${euro(a.fatturato)} · ${conta(a.ordini, "ordine", "ordini")} · ${conta(a.clienti.size, "cliente", "clienti")}`
          : `${i + 1}. ${a.nome}${a.extra ? ` (${a.extra})` : ""}: ${euro(a.fatturato)} · ${conta(a.ordini, "ordine", "ordini")} · ultimo ${a.ultimo}${a.chiave === ctx.clienteId ? "  ← questo cliente" : ""}`,
      );
    });
  }
  if (troncato) out.push("(Dati parziali: contati i primi 6.000 ordini del periodo.)");
  return out.join("\n");
}

/* ───────────────────────── concorrenza ───────────────────────── */

type Concorrente = {
  id: string;
  cliente_id: string;
  nome: string;
  marca: string | null;
  formato: string | null;
  categoria: string | null;
  prezzo_acquisto: number | null;
  sconto: number | null;
  omaggi: string | null;
  condizioni: string | null;
  pagamento: string | null;
  stato: string | null;
  vantaggio: string | null;
  nostro_prezzo: number | null;
  nostro_prodotto_id: string | null;
  agente_concorrente: string | null;
  last_updated_at: string | null;
};

const STATO_CONC: Record<string, string> = {
  da_attaccare: "da attaccare",
  da_monitorare: "da monitorare",
  difficile: "difficile",
  sostituito: "SOSTITUITO con il nostro",
  perso: "perso",
};

export async function cercaConcorrenza(ctx: Contesto, args: { testo?: string | null }): Promise<string> {
  const parole = paroleRicerca(args.testo).map(pulito).filter((w) => w.length >= 2);
  if (!parole.length) return "Indica marca, prodotto o categoria del concorrente.";
  const sel = "id, cliente_id, nome, marca, formato, categoria, prezzo_acquisto, sconto, omaggi, condizioni, pagamento, stato, vantaggio, nostro_prezzo, nostro_prodotto_id, agente_concorrente, last_updated_at";
  const campi = (w: string) => `nome.ilike.*${w}*,marca.ilike.*${w}*,categoria.ilike.*${w}*`;
  let q = ctx.db.from("competitor_products").select(sel);
  for (const w of parole) q = q.or(campi(w));
  let lista = await leggi<Concorrente>(q.limit(60));
  if (!lista.length && parole.length > 1) lista = await leggi<Concorrente>(ctx.db.from("competitor_products").select(sel).or(parole.map(campi).join(",")).limit(60));
  if (!lista.length) return `Nessun prodotto concorrente registrato per "${args.testo}" (scheda cliente → Visite → Concorrenza).`;

  const idClienti = [...new Set(lista.map((c) => c.cliente_id))];
  const idNostri = [...new Set(lista.map((c) => c.nostro_prodotto_id).filter((x): x is string => !!x))];
  const [clienti, nostri] = await Promise.all([
    leggi<{ id: string; nome: string; citta: string | null }>(ctx.db.from("clienti").select("id, nome, citta").in("id", idClienti).limit(100)).catch(() => []),
    idNostri.length ? leggi<{ id: string; nome: string; formato: string | null }>(ctx.db.from("prodotti").select("id, nome, formato").in("id", idNostri).limit(100)).catch(() => []) : [],
  ]);
  const cli = new Map(clienti.map((c) => [c.id, c]));
  const nos = new Map(nostri.map((p) => [p.id, p]));
  const out = [`${conta(lista.length, "scheda", "schede")} concorrenza per "${args.testo}":`];
  for (const c of lista.slice(0, 30)) {
    const k = cli.get(c.cliente_id);
    const nostro = c.nostro_prodotto_id ? nos.get(c.nostro_prodotto_id) : null;
    out.push(
      [
        `- ${k?.nome ?? "Cliente"}${k?.citta ? ` (${k.citta})` : ""}${c.cliente_id === ctx.clienteId ? " ← questo cliente" : ""}: ${[c.marca, c.nome, c.formato].filter(Boolean).join(" ")}`,
        num(c.prezzo_acquisto) > 0 ? `paga ${euro(num(c.prezzo_acquisto))}/pz` : "prezzo N/D",
        num(c.sconto) > 0 ? `sconto ${numeroIt(num(c.sconto), 1)}%` : null,
        c.omaggi ? `omaggi: ${c.omaggi}` : null,
        c.condizioni ? `condizioni: ${c.condizioni}` : null,
        c.pagamento ? `pagamento: ${c.pagamento}` : null,
        c.agente_concorrente ? `fornitore/agente: ${c.agente_concorrente}` : null,
        `stato: ${STATO_CONC[c.stato ?? ""] ?? c.stato ?? "N/D"}`,
        nostro ? `nostra alternativa: ${nomeProdotto(nostro)}${num(c.nostro_prezzo) > 0 ? ` a ${euro(num(c.nostro_prezzo))}` : ""}` : null,
        c.vantaggio ? `vantaggio: ${c.vantaggio}` : null,
        c.last_updated_at ? `aggiornato ${c.last_updated_at.slice(0, 10)}` : null,
      ].filter(Boolean).join(" · "),
    );
  }
  return out.join("\n");
}

/* ───────────────────────── definizioni per il modello ───────────────────────── */

const str = (description: string) => ({ type: ["string", "null"], description });
const int = (description: string) => ({ type: ["integer", "null"], description });

export const STRUMENTI = [
  {
    type: "function",
    function: {
      name: "cerca_prodotti",
      description:
        "Cerca nel catalogo delle aziende mandanti. Per ogni prodotto: id, formato, pezzi per cartone, listino, sconti standard e prezzo netto a pezzo e a cartone, accisa, provvigione base, prezzo personalizzato e ultimo acquisto di QUESTO cliente, quanti clienti dell'agenzia lo comprano e a che netto medio, promozioni attive. Usalo PRIMA di proporre o citare qualsiasi prodotto o prezzo del catalogo.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          testo: str("Parole del prodotto: tipo, marchio, formato (es. 'prosecco', 'spumante brut', 'nettare pesca 200ml'). Vuoto per tutto il listino di un'azienda."),
          azienda: str("Nome dell'azienda mandante per restringere la ricerca"),
          limite: int("Quanti prodotti (default 25, max 40)"),
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "promozioni_attive",
      description: "Promozioni valide oggi (sconti, prezzi fissi, X+Y omaggio, premi), con prodotti coinvolti e se valgono per questo cliente.",
      parameters: { type: "object", additionalProperties: false, properties: { azienda: str("Solo le promo di questa azienda") } },
    },
  },
  {
    type: "function",
    function: {
      name: "vendite_prodotto",
      description:
        "Chi compra un prodotto nell'agenzia: clienti (con città), cartoni, prezzo netto medio pagato, ultimo acquisto. Utile come referenza ('lo prende già il bar X') e per capire il prezzo praticato.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          prodotto_id: str("id esatto avuto da cerca_prodotti (preferibile)"),
          prodotto: str("In alternativa, parole del prodotto"),
          mesi: int("Periodo in mesi fino a oggi (default 12)"),
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "classifica_vendite",
      description:
        "Classifiche dell'agenzia dagli ordini del CRM: prodotti più venduti (anche solo quelli MAI comprati da questo cliente = opportunità), fatturato per azienda, migliori clienti. Filtri per azienda, città e periodo.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          per: { type: "string", enum: ["prodotto", "azienda", "cliente"] },
          azienda: str("Solo questa azienda mandante"),
          citta: str("Solo clienti di questa città"),
          mesi: int("Periodo in mesi fino a oggi (default 12)"),
          solo_non_acquistati: { type: ["boolean", "null"], description: "Con per=prodotto: escludi ciò che questo cliente ha già comprato" },
          limite: int("Quante righe (default 15, max 30)"),
        },
        required: ["per"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cerca_concorrenza",
      description:
        "Prodotti della concorrenza registrati su TUTTI i clienti (marca, prezzo pagato, condizioni, fornitore, stato, nostra alternativa). Utile per sapere a che prezzo gira un concorrente e dove lo abbiamo già sostituito.",
      parameters: { type: "object", additionalProperties: false, properties: { testo: str("Marca, prodotto o categoria (es. 'Borgo Molino', 'spumante')") } },
    },
  },
];

/** Etichetta breve di cosa ha consultato l'assistente (per i log e la risposta). */
export function etichetta(nome: string, args: Record<string, unknown>): string {
  const v = (k: string) => (typeof args[k] === "string" && (args[k] as string).trim() ? `"${(args[k] as string).trim()}"` : "");
  switch (nome) {
    case "cerca_prodotti":
      return `Catalogo ${[v("testo"), v("azienda")].filter(Boolean).join(" ")}`.trim();
    case "promozioni_attive":
      return `Promozioni attive ${v("azienda")}`.trim();
    case "vendite_prodotto":
      return `Chi compra ${v("prodotto") || "il prodotto"}`;
    case "classifica_vendite":
      return `Classifica per ${typeof args.per === "string" ? args.per : "prodotto"} ${[v("azienda"), v("citta")].filter(Boolean).join(" ")}`.trim();
    case "cerca_concorrenza":
      return `Concorrenza ${v("testo")}`.trim();
    default:
      return nome;
  }
}

export async function eseguiStrumento(ctx: Contesto, nome: string, args: Record<string, unknown>): Promise<string> {
  try {
    switch (nome) {
      case "cerca_prodotti":
        return await cercaProdotti(ctx, args as Parameters<typeof cercaProdotti>[1]);
      case "promozioni_attive":
        return await promozioniAttive(ctx, args as Parameters<typeof promozioniAttive>[1]);
      case "vendite_prodotto":
        return await venditeProdotto(ctx, args as Parameters<typeof venditeProdotto>[1]);
      case "classifica_vendite":
        return await classificaVendite(ctx, args as Parameters<typeof classificaVendite>[1]);
      case "cerca_concorrenza":
        return await cercaConcorrenza(ctx, args as Parameters<typeof cercaConcorrenza>[1]);
      default:
        return `Strumento "${nome}" non disponibile.`;
    }
  } catch (e) {
    console.error("strumento", nome, e instanceof Error ? e.message : e);
    return `Dati non disponibili in questo momento (${nome}). Rispondi con ciò che hai e dillo all'agente.`;
  }
}
