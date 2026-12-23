// Reparto Analisi: fatturato, confronti, clienti fermi o in calo, riordini,
// prodotti, provvigioni, visite. Nessun motore parallelo: si usano le stesse
// regole dell'app (statisticheEsterne, regoleProvvigioni, reorder/*, funzioni
// product_sales_* del database). Ogni risposta dichiara periodo, fonte, filtri,
// aggiornamento e dati mancanti.
import { euro, pctTesto } from "../_shared/chatCommerciale.ts";
import { filtraVoci, type OrdineBase, type StatisticaEsterna, vociDaStatistiche } from "../_shared/statisticheEsterne.ts";
import { lordoOrdine, lordoVoce } from "../_shared/regoleProvvigioni.ts";
import { computeReorderPairs, type ReorderOrder } from "../_shared/reorder/reorderPairs.ts";
import { annoPrima, clientiFermi, giorniTra, mesiDelPeriodo, nelPeriodo, perChiave, type Periodo, riassumi, type RigaFatturato, variazionePct } from "../_shared/assistenteAnalisi.ts";
import type { Grafico, Scheda } from "../_shared/assistenteTipi.ts";
import { anagraficaClienti, type ContestoAssistente, DATA, dataIt, type EsitoStrumento, fn, idDi, limite, memo, n, nomiAziende, num, righe, s, STATI_ESCLUSI, str, type Strumento, tutte } from "./comuni.ts";

const MESI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

type OrdineFatt = OrdineBase & { updated_at?: string | null; fiscal_data?: { gross?: number | null } | null; provvigione_prevista?: number | null; provvigione_riconosciuta?: number | null; condizione_applicata_id?: string | null };
export type Fatturato = { righe: RigaFatturato[]; ordini: OrdineFatt[]; voci: ReturnType<typeof vociDaStatistiche>; aggiornato: string | null; statistiche: StatisticaEsterna[] };

/** Righe di fatturato (ordini contabili + voci da statistiche) che coprono il periodo, con filtri facoltativi. */
export function caricaFatturato(ctx: ContestoAssistente, p: Periodo, f: { cliente?: string | null; azienda?: string | null } = {}): Promise<Fatturato> {
  return memo(ctx, `fatt:${p.dal}:${p.al}:${f.cliente ?? ""}:${f.azienda ?? ""}`, async () => {
    const statistiche = await tutte<StatisticaEsterna>(() => {
      let q = ctx.sb.from("statistiche_esterne").select("*").order("id");
      if (f.cliente) q = q.eq("cliente_id", f.cliente);
      if (f.azienda) q = q.eq("azienda_id", f.azienda);
      return q;
    });
    // Le voci si calcolano sull'intero tratto coperto dalle statistiche, poi si filtra il periodo.
    const dal = statistiche.reduce((m, x) => (x.periodo_dal < m ? x.periodo_dal : m), p.dal);
    const al = statistiche.reduce((m, x) => (x.periodo_al > m ? x.periodo_al : m), p.al);
    const ordini = await tutte<OrdineFatt>(() => {
      let q = ctx.sb.from("ordini").select("id, cliente_id, azienda_id, data_ordine, totale, status, updated_at, fiscal_data, provvigione_prevista, provvigione_riconosciuta, condizione_applicata_id")
        .is("deleted_at", null).not("status", "in", STATI_ESCLUSI).gte("data_ordine", dal).lte("data_ordine", al).order("id");
      if (f.cliente) q = q.eq("cliente_id", f.cliente);
      if (f.azienda) q = q.eq("azienda_id", f.azienda);
      return q;
    });
    const voci = vociDaStatistiche(statistiche, ordini);
    const nel = ordini.filter((o) => o.data_ordine! >= p.dal && o.data_ordine! <= p.al);
    return {
      ordini: nel,
      voci: filtraVoci(voci, { start: p.dal, end: p.al }),
      statistiche,
      aggiornato: nel.reduce<string | null>((m, o) => (o.updated_at && (!m || o.updated_at > m) ? o.updated_at : m), null),
      righe: [
        ...nel.map((o) => ({ cliente_id: o.cliente_id, azienda_id: o.azienda_id, data: o.data_ordine!.slice(0, 10), totale: Number(o.totale) || 0, ordine: true })),
        ...filtraVoci(voci, { start: p.dal, end: p.al }).map((v) => ({ cliente_id: v.cliente_id, azienda_id: v.azienda_id, data: v.data_ordine, totale: v.totale, ordine: false })),
      ],
    };
  });
}

const periodoDa = (ctx: ContestoAssistente, a: Record<string, unknown>): Periodo => {
  const dal = DATA.test(s(a.dal)) ? s(a.dal) : `${ctx.oggi.slice(0, 4)}-01-01`;
  const al = DATA.test(s(a.al)) ? s(a.al) : ctx.oggi;
  return dal <= al ? { dal, al } : { dal: al, al: dal };
};
const testoPeriodo = (p: Periodo) => `${dataIt(p.dal)} – ${dataIt(p.al)}`;
const pct = (v: number | null) => (v == null ? "N/D" : `${v > 0 ? "+" : ""}${pctTesto(v)}`);

/** Riga finale obbligatoria: periodo, filtri, fonte, aggiornamento, mancanze. */
function piede(x: { periodo?: Periodo; confronto?: Periodo | null; filtri?: string[]; fonte: string; aggiornato?: string | null; mancanti?: (string | null | false)[] }) {
  const m = (x.mancanti ?? []).filter(Boolean);
  return [
    x.periodo ? `Periodo: ${testoPeriodo(x.periodo)}${x.confronto ? ` (confronto ${testoPeriodo(x.confronto)})` : ""}` : "",
    `Filtri: ${x.filtri?.filter(Boolean).join(", ") || "nessuno"}`,
    `Fonte: ${x.fonte}`,
    `Ultimo aggiornamento dei dati: ${x.aggiornato ? new Date(x.aggiornato).toLocaleString("it-IT", { timeZone: "Europe/Rome", dateStyle: "short", timeStyle: "short" }) : "N/D"}`,
    m.length ? `Dati mancanti: ${m.join("; ")}` : "",
  ].filter(Boolean).join("\n");
}
const FONTE = "ordini contabili del CRM + statistiche aziende (regola unica dell'app)";

async function nomiFiltri(ctx: ContestoAssistente, a: { cliente?: string | null; azienda?: string | null }) {
  const az = a.azienda ? (await nomiAziende(ctx)).get(a.azienda)?.nome : null;
  const cl = a.cliente ? (await anagraficaClienti(ctx)).get(a.cliente)?.nome : null;
  if (a.azienda && !az) throw new Error("azienda non trovata: usa cerca_aziende");
  if (a.cliente && !cl) throw new Error("cliente non trovato: usa cerca_clienti");
  return { az, cl, filtri: [az ? `azienda ${az}` : "", cl ? `cliente ${cl}` : ""] };
}

async function fatturato(ctx: ContestoAssistente, a: Record<string, unknown>): Promise<EsitoStrumento> {
  const p = periodoDa(ctx, a);
  const prima = annoPrima(p);
  const f = { cliente: idDi(a.cliente_id), azienda: idDi(a.azienda_id) };
  const { az, cl, filtri } = await nomiFiltri(ctx, f);
  const [ora, passato] = await Promise.all([caricaFatturato(ctx, p, f), caricaFatturato(ctx, prima, f)]);
  const t = riassumi(ora.righe), v = riassumi(passato.righe);
  const conPrima = passato.righe.length > 0;
  const per = ["mese", "cliente", "azienda"].includes(s(a.per)) ? s(a.per) : "mese";
  const chi = [az, cl].filter(Boolean).join(" · ") || "agenzia";
  const out = [
    `FATTURATO ${chi}: ${euro(t.totale)} (${euro(t.daOrdini)} da ${t.ordini} ordini${t.daStatistiche ? ` + ${euro(t.daStatistiche)} da statistiche aziende` : ""})`,
    conPrima ? `Stesso periodo anno prima: ${euro(v.totale)} su ${v.ordini} ordini · differenza ${euro(t.totale - v.totale)} (${pct(variazionePct(t.totale, v.totale))})` : "Stesso periodo anno prima: N/D (nessun dato registrato)",
  ];
  const viste: Grafico[] = [];
  const anno = p.al.slice(0, 4), annoP = prima.al.slice(0, 4);
  if (per === "mese") {
    const mesi = mesiDelPeriodo(p);
    const m1 = perChiave(ora.righe, (r) => r.data.slice(0, 7)), m0 = perChiave(passato.righe, (r) => r.data.slice(0, 7));
    const indietro = (k: string) => `${Number(k.slice(0, 4)) - 1}${k.slice(4)}`;
    const nome = (k: string) => `${MESI[Number(k.slice(5)) - 1]}${p.dal.slice(0, 4) !== p.al.slice(0, 4) ? ` ${k.slice(2, 4)}` : ""}`;
    out.push("Per mese:", ...mesi.map((k) => `- ${nome(k)}: ${euro(m1.get(k)?.totale ?? 0)}${conPrima ? ` (anno prima ${euro(m0.get(indietro(k))?.totale ?? 0)})` : ""}`));
    if (mesi.length > 1) {
      viste.push({ tipo: "grafico", id: ctx.prossimaVista(), titolo: `Fatturato ${chi}`, forma: "mesi", unita: "euro", etichette: mesi.map(nome), link: f.azienda ? `/aziende/${f.azienda}` : f.cliente ? `/clienti/${f.cliente}` : "/analytics", nota: t.daStatistiche ? "Le statistiche aziende sono datate all'ultimo giorno che coprono" : null,
        serie: [{ nome: anno, valori: mesi.map((k) => m1.get(k)?.totale ?? 0) }, ...(conPrima ? [{ nome: annoP, valori: mesi.map((k) => m0.get(indietro(k))?.totale ?? 0) }] : [])] });
    }
  } else {
    const k = (r: RigaFatturato) => (per === "cliente" ? r.cliente_id : r.azienda_id);
    const g1 = perChiave(ora.righe, k), g0 = perChiave(passato.righe, k);
    const cli = per === "cliente" ? await anagraficaClienti(ctx) : null;
    const azi = per === "azienda" ? await nomiAziende(ctx) : null;
    const nome = (id: string) => (cli?.get(id)?.nome ?? azi?.get(id)?.nome ?? "N/D");
    const lista = [...g1].sort((x, y) => y[1].totale - x[1].totale);
    const max = limite(a.limite, 12, 40);
    out.push(`Per ${per} (${lista.length}):`, ...lista.slice(0, max).map(([id, x]) => `- ${nome(id)}: ${euro(x.totale)} · ${x.ordini} ordini · anno prima ${g0.has(id) ? `${euro(g0.get(id)!.totale)} (${pct(variazionePct(x.totale, g0.get(id)!.totale))})` : "N/D"} · id ${id}`));
    if (lista.length > 1) viste.push({ tipo: "grafico", id: ctx.prossimaVista(), titolo: `Fatturato per ${per} · ${chi}`, forma: "barre", unita: "euro", etichette: lista.slice(0, 8).map(([id]) => nome(id)), serie: [{ nome: anno, valori: lista.slice(0, 8).map(([, x]) => x.totale) }], link: "/analytics", nota: lista.length > 8 ? `Primi 8 su ${lista.length}` : null });
  }
  const ultimaStat = ora.statistiche.reduce<string | null>((m, x) => (!m || x.periodo_al > m ? x.periodo_al : m), null);
  out.push(piede({ periodo: p, confronto: prima, filtri, fonte: FONTE, aggiornato: ora.aggiornato, mancanti: [!conPrima && "nessun fatturato registrato nello stesso periodo dell'anno prima", ultimaStat && ultimaStat < p.al && `statistiche aziende ferme al ${dataIt(ultimaStat)}`] }));
  return { testo: out.join("\n"), viste, fonte: { etichetta: `Fatturato ${chi}`, link: f.azienda ? `/aziende/${f.azienda}` : f.cliente ? `/clienti/${f.cliente}` : "/analytics" } };
}

async function clientiInCalo(ctx: ContestoAssistente, a: Record<string, unknown>): Promise<EsitoStrumento> {
  const p = periodoDa(ctx, a), prima = annoPrima(p);
  const f = { azienda: idDi(a.azienda_id) };
  const { filtri } = await nomiFiltri(ctx, f);
  const [ora, passato, cli] = await Promise.all([caricaFatturato(ctx, p, f), caricaFatturato(ctx, prima, f), anagraficaClienti(ctx)]);
  const g1 = perChiave(ora.righe, (r) => r.cliente_id), g0 = perChiave(passato.righe, (r) => r.cliente_id);
  const citta = s(a.citta, 60).toLowerCase();
  const lista = [...g0].map(([id, x]) => ({ id, c: cli.get(id), prima: x.totale, ora: g1.get(id)?.totale ?? 0 })).filter((x) => x.c && !x.c.deleted_at && x.ora < x.prima && (!citta || (x.c.citta ?? "").toLowerCase().includes(citta))).map((x) => ({ ...x, diff: x.ora - x.prima })).sort((x, y) => x.diff - y.diff);
  const max = limite(a.limite, 15, 40);
  const nota = piede({ periodo: p, confronto: prima, filtri: [...filtri, citta ? `città ${citta}` : ""], fonte: FONTE, aggiornato: ora.aggiornato, mancanti: [!passato.righe.length && "nessun dato dell'anno prima: confronto impossibile"] });
  if (!lista.length) return { testo: `${passato.righe.length ? "Nessun cliente ha comprato meno dell'anno prima." : "Confronto N/D."}\n${nota}`, fonte: { etichetta: "Clienti in calo", link: "/clienti" } };
  return {
    testo: [`CLIENTI CHE COMPRANO MENO DELL'ANNO PRIMA: ${lista.length}, differenza totale ${euro(lista.reduce((t, x) => t + x.diff, 0))}`, ...lista.slice(0, max).map((x) => `- ${x.c!.nome}${x.c!.citta ? ` (${x.c!.citta})` : ""}: ${euro(x.ora)} contro ${euro(x.prima)} · ${euro(x.diff)} (${pct(variazionePct(x.ora, x.prima))}) · id ${x.id}`), nota].join("\n"),
    viste: [{ tipo: "grafico", id: ctx.prossimaVista(), titolo: "Clienti in calo", forma: "barre", unita: "euro", etichette: lista.slice(0, 8).map((x) => x.c!.nome), serie: [{ nome: p.al.slice(0, 4), valori: lista.slice(0, 8).map((x) => x.ora) }, { nome: prima.al.slice(0, 4), valori: lista.slice(0, 8).map((x) => x.prima) }], link: "/clienti", nota: lista.length > 8 ? `Primi 8 su ${lista.length}` : null }],
    fonte: { etichetta: "Clienti in calo", link: "/clienti" },
  };
}

async function fermi(ctx: ContestoAssistente, a: Record<string, unknown>): Promise<EsitoStrumento> {
  const giorni = Math.min(720, Math.max(7, Math.round(n(a.giorni)) || 60));
  const f = { azienda: idDi(a.azienda_id) };
  const { filtri } = await nomiFiltri(ctx, f);
  const p = { dal: `${Number(ctx.oggi.slice(0, 4)) - 2}-01-01`, al: ctx.oggi };
  const [fatt, cli] = await Promise.all([caricaFatturato(ctx, p, f), anagraficaClienti(ctx)]);
  const citta = s(a.citta, 60).toLowerCase();
  const lista = clientiFermi(fatt.righe, ctx.oggi, giorni).map((x) => ({ ...x, c: cli.get(x.cliente_id) })).filter((x) => x.c && !x.c.deleted_at && (!citta || (x.c.citta ?? "").toLowerCase().includes(citta)));
  const max = limite(a.limite, 20, 50);
  return {
    testo: [
      `CLIENTI SENZA ORDINI DA ALMENO ${giorni} GIORNI: ${lista.length}`,
      ...lista.slice(0, max).map((x) => `- ${x.c!.nome}${x.c!.citta ? ` (${x.c!.citta})` : ""}: ultimo ordine ${dataIt(x.ultimo)}, ${x.giorni} giorni fa · ${x.ordini} ordini dal ${dataIt(p.dal)} · tel ${x.c!.telefono ?? "N/D"} · id ${x.cliente_id}`),
      piede({ periodo: p, filtri: [...filtri, citta ? `città ${citta}` : ""], fonte: "ordini contabili del CRM (le statistiche aziende non dicono quando ha ordinato il cliente)", aggiornato: fatt.aggiornato, mancanti: ["i clienti che non hanno mai ordinato nel periodo non compaiono"] }),
    ].join("\n"),
    fonte: { etichetta: `Clienti fermi da ${giorni} giorni`, link: "/riordino" },
  };
}

const coppieRiordino = (ctx: ContestoAssistente) =>
  memo(ctx, "riordini", async () => {
    const [ordini, imp] = await Promise.all([
      tutte<ReorderOrder>(() => ctx.sb.from("ordini").select("id, cliente_id, azienda_id, data_ordine, status, totale, deleted_at, note").is("deleted_at", null).order("id")),
      righe<{ tolleranza: number }>(ctx.sb.from("riordino_impostazioni").select("tolleranza").limit(1)),
    ]);
    return computeReorderPairs(ordini, ctx.oggi, imp[0]?.tolleranza ?? 6);
  });

async function riordini(ctx: ContestoAssistente, a: Record<string, unknown>): Promise<EsitoStrumento> {
  const f = { azienda: idDi(a.azienda_id), cliente: idDi(a.cliente_id) };
  const { filtri } = await nomiFiltri(ctx, f);
  const [coppie, cli, az] = await Promise.all([coppieRiordino(ctx), anagraficaClienti(ctx), nomiAziende(ctx)]);
  const entro = Math.min(90, Math.max(0, Math.round(n(a.entro_giorni))));
  const fine = new Date(Date.parse(`${ctx.oggi}T12:00:00Z`) + entro * 86_400_000).toISOString().slice(0, 10);
  const base = coppie.filter((c) => !cli.get(c.cliente_id)?.deleted_at && cli.has(c.cliente_id) && (!f.azienda || c.azienda_id === f.azienda) && (!f.cliente || c.cliente_id === f.cliente));
  const scelti = base.filter((c) => f.cliente || c.stato === "ritardo" || (entro > 0 && c.prossimo_riordino_previsto && c.prossimo_riordino_previsto <= fine)).sort((x, y) => (y.giorni_ritardo ?? 0) - (x.giorni_ritardo ?? 0));
  const max = limite(a.limite, 20, 50);
  return {
    testo: [
      `RIORDINI${entro ? ` in ritardo o previsti entro ${entro} giorni` : " in ritardo"}: ${scelti.length} (coppie cliente–azienda)`,
      ...scelti.slice(0, max).map((c) => `- ${cli.get(c.cliente_id)?.nome} · ${az.get(c.azienda_id)?.nome ?? "N/D"}: ${c.storico_insufficiente ? "storico insufficiente per una previsione" : c.giorni_ritardo > 0 && c.stato === "ritardo" ? `in ritardo di ${Math.round(c.giorni_ritardo)} giorni` : `previsto ${dataIt(c.prossimo_riordino_previsto)}`} · ultimo ordine ${dataIt(c.ultimo_ordine_data)} ${euro(c.ultimo_importo)} · ritmo ${c.media_giorni_riordino ? `${Math.round(c.media_giorni_riordino)} giorni` : "N/D"} · id cliente ${c.cliente_id}`),
      piede({ filtri, fonte: "motore Riordino del CRM (stessi numeri della pagina Riordino)", mancanti: [`${base.filter((c) => c.storico_insufficiente).length} coppie con storico insufficiente`] }),
    ].join("\n"),
    fonte: { etichetta: "Riordini", link: "/riordino" },
  };
}

type RigaProd = { prodotto_id: string; nome: string | null; codice: string | null; formato: string | null; azienda_nome: string | null; fatturato: number; cartoni: number; pezzi: number; ordini: number };

async function prodotti(ctx: ContestoAssistente, a: Record<string, unknown>): Promise<EsitoStrumento> {
  const p = periodoDa(ctx, a), prima = annoPrima(p);
  const f = { azienda: idDi(a.azienda_id), cliente: idDi(a.cliente_id) };
  const { az, cl, filtri } = await nomiFiltri(ctx, f);
  const par = (x: Periodo) => ({ p_from: x.dal, p_to: x.al, p_azienda_id: f.azienda, p_cliente_id: f.cliente });
  const [ora, passato, cop] = await Promise.all([
    righe<RigaProd>(ctx.sb.rpc("product_sales_stats", { ...par(p), p_prodotto_id: null })),
    righe<RigaProd>(ctx.sb.rpc("product_sales_stats", { ...par(prima), p_prodotto_id: null })),
    righe<Record<string, unknown>>(ctx.sb.rpc("product_sales_coverage", par(p))),
  ]);
  const vecchi = new Map(passato.map((x) => [x.prodotto_id, x]));
  const perCartoni = s(a.ordina_per) === "cartoni";
  const lista = ora.filter((x) => n(x.fatturato) > 0 || n(x.cartoni) > 0).sort((x, y) => (perCartoni ? n(y.cartoni) - n(x.cartoni) : n(y.fatturato) - n(x.fatturato)));
  const max = limite(a.limite, 12, 40);
  const chi = [az, cl].filter(Boolean).join(" · ") || "agenzia";
  const senza = n(cop[0]?.ordini_senza_righe);
  const nome = (x: RigaProd) => `${x.nome ?? "prodotto N/D"}${x.formato ? ` ${x.formato}` : ""}`;
  return {
    testo: [
      `PRODOTTI PIÙ VENDUTI ${chi} (per ${perCartoni ? "cartoni" : "fatturato"}): ${lista.length} prodotti`,
      ...lista.slice(0, max).map((x) => `- ${nome(x)}${az ? "" : ` · ${x.azienda_nome ?? "N/D"}`}: ${euro(n(x.fatturato))} · ${n(x.cartoni).toLocaleString("it-IT")} ct · ${n(x.pezzi).toLocaleString("it-IT")} pz · ${x.ordini} ordini · anno prima ${vecchi.has(x.prodotto_id) ? euro(n(vecchi.get(x.prodotto_id)!.fatturato)) : "N/D"}`),
      piede({ periodo: p, confronto: prima, filtri, fonte: "righe degli ordini contabili (stessi numeri di Statistiche prodotti)", mancanti: [senza > 0 && `${senza} ordini senza dettaglio prodotti (${euro(n(cop[0]?.valore_senza_righe))})`, "le statistiche aziende non riportano i prodotti"] }),
    ].join("\n"),
    viste: lista.length > 1 ? [{ tipo: "grafico", id: ctx.prossimaVista(), titolo: `Prodotti più venduti · ${chi}`, forma: "barre", unita: perCartoni ? "numero" : "euro", etichette: lista.slice(0, 8).map(nome), serie: [{ nome: perCartoni ? "Cartoni" : "Fatturato", valori: lista.slice(0, 8).map((x) => (perCartoni ? n(x.cartoni) : n(x.fatturato))) }], link: "/statistiche", nota: lista.length > 8 ? `Primi 8 su ${lista.length}` : null }] : [],
    fonte: { etichetta: `Prodotti ${chi}`, link: "/statistiche" },
  };
}

async function provvigioni(ctx: ContestoAssistente, a: Record<string, unknown>): Promise<EsitoStrumento> {
  const p = periodoDa(ctx, a);
  const f = { azienda: idDi(a.azienda_id) };
  const { filtri } = await nomiFiltri(ctx, f);
  const [fatt, az] = await Promise.all([caricaFatturato(ctx, p, f), nomiAziende(ctx)]);
  const per = new Map<string, { fatt: number; prov: number; nd: number; stat: number }>();
  const voce = (id: string | null) => {
    const k = id ?? "nd";
    if (!per.has(k)) per.set(k, { fatt: 0, prov: 0, nd: 0, stat: 0 });
    return per.get(k)!;
  };
  for (const o of fatt.ordini) {
    const v = voce(o.azienda_id), g = lordoOrdine(o, az.get(o.azienda_id ?? ""));
    v.fatt += Number(o.totale) || 0;
    if (g == null) v.nd++; else v.prov += Number(g);
  }
  for (const x of fatt.voci) {
    const v = voce(x.azienda_id), g = lordoVoce(x.totale, az.get(x.azienda_id));
    v.fatt += x.totale;
    if (g == null) v.nd++; else { v.prov += g; v.stat += g; }
  }
  const lista = [...per].sort((x, y) => y[1].prov - x[1].prov);
  const tot = lista.reduce((t, [, v]) => t + v.prov, 0), nd = lista.reduce((t, [, v]) => t + v.nd, 0);
  return {
    testo: [
      `PROVVIGIONI MATURATE (previste o riconosciute, NON incassi): ${euro(tot)}`,
      ...lista.map(([id, v]) => `- ${az.get(id)?.nome ?? "Senza azienda"}: ${euro(v.prov)} su ${euro(v.fatt)} di fatturato${v.stat ? ` (di cui ${euro(v.stat)} stimate da statistiche)` : ""}${v.nd ? ` · ${v.nd} righe senza percentuale: N/D` : ""}`),
      piede({ periodo: p, filtri, fonte: "ordini contabili e statistiche aziende, regola della pagina Provvigioni. Fatture e movimenti registrati a mano si vedono in Provvigioni", aggiornato: fatt.aggiornato, mancanti: [nd > 0 && `${nd} righe senza percentuale di provvigione`] }),
    ].join("\n"),
    viste: lista.length > 1 ? [{ tipo: "grafico", id: ctx.prossimaVista(), titolo: "Provvigioni maturate per azienda", forma: "barre", unita: "euro", etichette: lista.slice(0, 8).map(([id]) => az.get(id)?.nome ?? "Senza azienda"), serie: [{ nome: "Provvigioni", valori: lista.slice(0, 8).map(([, v]) => Math.round(v.prov * 100) / 100) }], link: "/provvigioni" }] : [],
    fonte: { etichetta: "Provvigioni", link: "/provvigioni" },
  };
}

async function chiVisitare(ctx: ContestoAssistente, a: Record<string, unknown>): Promise<EsitoStrumento> {
  const fine = new Date(Date.parse(`${ctx.oggi}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
  const [coppie, cli, az, visite, eventi, scadute, fatt] = await Promise.all([
    coppieRiordino(ctx), anagraficaClienti(ctx), nomiAziende(ctx),
    tutte<{ client_id: string; data_visita: string }>(() => ctx.sb.from("client_visits").select("client_id, data_visita").lte("data_visita", ctx.oggi).order("data_visita", { ascending: false }), 5000),
    righe<{ cliente_id: string | null; data: string }>(ctx.sb.from("eventi").select("cliente_id, data").gte("data", ctx.oggi).lte("data", fine).not("cliente_id", "is", null).limit(100)),
    righe<{ cliente_id: string | null; importo: number }>(ctx.sb.from("scadenziario_fatture").select("cliente_id, importo").neq("stato", "pagata").lt("data_scadenza", ctx.oggi).limit(500)),
    caricaFatturato(ctx, { dal: `${ctx.oggi.slice(0, 4)}-01-01`, al: ctx.oggi }),
  ]);
  const ultimaVisita = new Map<string, string>();
  for (const v of visite) if (!ultimaVisita.has(v.client_id)) ultimaVisita.set(v.client_id, v.data_visita);
  const citta = s(a.citta, 60).toLowerCase();
  const valore = perChiave(fatt.righe, (r) => r.cliente_id);
  type Voce = { id: string; ritardo: number; motivi: string[] };
  const per = new Map<string, Voce>();
  const voce = (id: string) => per.get(id) ?? per.set(id, { id, ritardo: 0, motivi: [] }).get(id)!;
  for (const c of coppie) if (c.stato === "ritardo") {
    const v = voce(c.cliente_id);
    v.ritardo = Math.max(v.ritardo, Math.round(c.giorni_ritardo));
    v.motivi.push(`riordino ${az.get(c.azienda_id)?.nome ?? "N/D"} in ritardo di ${Math.round(c.giorni_ritardo)} giorni`);
  }
  for (const x of scadute) if (x.cliente_id) voce(x.cliente_id).motivi.push(`fattura scaduta ${euro(n(x.importo))}`);
  const inAgenda = new Map(eventi.map((e) => [e.cliente_id!, e.data]));
  const lista = [...per.values()].map((v) => ({ ...v, c: cli.get(v.id), val: valore.get(v.id)?.totale ?? 0 })).filter((v) => v.c && !v.c.deleted_at && (!citta || (v.c.citta ?? "").toLowerCase().includes(citta)));
  // Criterio dichiarato: prima chi vale di più nell'anno fra chi è in ritardo o ha fatture scadute.
  lista.sort((x, y) => y.val - x.val || y.ritardo - x.ritardo);
  const max = limite(a.limite, 10, 25);
  return {
    testo: [
      `CLIENTI DA VISITARE (criterio: riordino in ritardo o fatture scadute, ordinati per fatturato dell'anno): ${lista.length}`,
      ...lista.slice(0, max).map((v) => `- ${v.c!.nome}${v.c!.citta ? ` (${v.c!.citta})` : ""}: ${v.motivi.slice(0, 3).join("; ")} · fatturato anno ${euro(v.val)} · ultima visita ${ultimaVisita.has(v.id) ? `${dataIt(ultimaVisita.get(v.id))} (${giorniTra(ultimaVisita.get(v.id)!, ctx.oggi)} giorni fa)` : "N/D"}${inAgenda.has(v.id) ? ` · GIÀ IN AGENDA ${dataIt(inAgenda.get(v.id))}` : ""} · id ${v.id}`),
      piede({ filtri: [citta ? `città ${citta}` : ""], fonte: "Riordino, scadenziario, visite e agenda del CRM", aggiornato: fatt.aggiornato, mancanti: [!visite.length && "nessuna visita registrata"] }),
    ].join("\n"),
    fonte: { etichetta: "Clienti da visitare", link: "/riordino" },
  };
}

async function schedaAzienda(ctx: ContestoAssistente, a: Record<string, unknown>): Promise<EsitoStrumento> {
  const id = idDi(a.azienda_id);
  if (!id) return { testo: "Serve l'id dell'azienda: usa prima cerca_aziende." };
  const p = { dal: `${ctx.oggi.slice(0, 4)}-01-01`, al: ctx.oggi }, prima = annoPrima(p);
  const [[x], ora, passato, promo, docs] = await Promise.all([
    righe<Record<string, unknown>>(ctx.sb.from("aziende").select("id, nome, settore, citta, telefono, email, provvigione_percentuale, default_sc1, default_sc2, default_sc3").eq("id", id).is("deleted_at", null).limit(1)),
    caricaFatturato(ctx, p, { azienda: id }), caricaFatturato(ctx, prima, { azienda: id }),
    righe<Record<string, unknown>>(ctx.sb.from("canvass").select("nome, data_fine").eq("azienda_id", id).eq("attivo", true).gte("data_fine", ctx.oggi).limit(10)),
    righe<Record<string, unknown>>(ctx.sb.from("documenti").select("id, nome_file, titolo, tipo, created_at").eq("company_id", id).is("deleted_at", null).order("created_at", { ascending: false }).limit(5)),
  ]);
  if (!x) return { testo: "Azienda non trovata o non visibile." };
  const t = riassumi(ora.righe), v = riassumi(passato.righe);
  const sc = [x.default_sc1, x.default_sc2, x.default_sc3].map(n).filter((k) => k > 0);
  const scheda: Scheda = { tipo: "scheda", id: ctx.prossimaVista(), genere: "azienda", titolo: String(x.nome), link: `/aziende/${id}`, righe: [["Fatturato anno", euro(t.totale)], ["Stesso periodo anno prima", passato.righe.length ? euro(v.totale) : "N/D"], ["Ordini", String(t.ordini)], ["Clienti attivi", String(new Set(ora.righe.map((r) => r.cliente_id)).size)]] };
  return {
    testo: [
      `AZIENDA ${x.nome} · id ${id} · ${x.settore ?? "settore N/D"} · ${x.citta ?? "città N/D"} · email ${x.email ?? "N/D"} · tel ${x.telefono ?? "N/D"}`,
      `Fatturato: ${euro(t.totale)} su ${t.ordini} ordini · stesso periodo anno prima ${passato.righe.length ? `${euro(v.totale)} · differenza ${euro(t.totale - v.totale)}` : "N/D"}`,
      `Provvigione base ${x.provvigione_percentuale != null ? pctTesto(n(x.provvigione_percentuale)) : "N/D"} · sconti standard ${sc.length ? `${sc.join("+")}%` : "nessuno"}`,
      promo.length ? `Promozioni attive: ${promo.map((k) => `${k.nome} fino al ${dataIt(String(k.data_fine))}`).join("; ")}` : "Promozioni attive: nessuna",
      docs.length ? `Ultimi documenti: ${docs.map((d) => `${d.titolo ?? d.nome_file} (${d.tipo}, ${dataIt(String(d.created_at))}, id ${d.id})`).join("; ")}` : "Documenti: nessuno collegato",
      piede({ periodo: p, confronto: prima, fonte: FONTE, aggiornato: ora.aggiornato }),
    ].join("\n"),
    viste: [scheda],
    fonte: { etichetta: `Azienda ${x.nome}`, link: `/aziende/${id}` },
  };
}

async function giornata(ctx: ContestoAssistente): Promise<EsitoStrumento> {
  const { data: q, error } = await ctx.sb.rpc("assistente_quadro");
  if (error || !q) throw new Error("quadro della giornata non disponibile");
  const r = (k: string) => (q[k] == null ? "N/D" : String(q[k]));
  return {
    testo: [
      "QUADRO DELLA GIORNATA (conteggi del CRM)",
      `Ordini inseriti nelle ultime 24 ore: ${r("ordini_nuovi")} · ordini in attesa non ancora inviati per email (14 giorni): ${r("ordini_da_inviare")} · ordini inviati senza conferma verificata (60 giorni): ${r("ordini_da_verificare")}`,
      `Appuntamenti di oggi: ${r("appuntamenti_oggi")} · promemoria di oggi: ${r("promemoria_oggi")} · promemoria scaduti: ${r("promemoria_scaduti")}`,
      `Fatture scadute: ${r("fatture_scadute")} per ${q.fatture_scadute_importo == null ? "N/D" : euro(n(q.fatture_scadute_importo))} · clienti fermi da oltre 60 giorni: ${r("clienti_fermi")} · clienti in ritardo sul riordino: ${r("riordini_in_ritardo")}`,
      "Per il dettaglio usa agenda, riordini, cerca_ordini, scadenze; per la posta attivita_email.",
    ].join("\n"),
    fonte: { etichetta: "Quadro della giornata", link: "/assistente?vista=attivita" },
  };
}

const PERIODO = { dal: str("YYYY-MM-DD, default 1 gennaio di quest'anno"), al: str("YYYY-MM-DD, default oggi") };

export const STRUMENTI_ANALISI: Strumento[] = [
  { reparto: "analisi", etichetta: () => "Calcolo il fatturato", esegui: fatturato, def: fn("fatturato", "Fatturato dell'agenzia, di un'azienda o di un cliente in un periodo, con confronto automatico sullo stesso periodo dell'anno prima e dettaglio per mese, cliente o azienda. È lo stesso numero mostrato nel CRM.", { azienda_id: str("id azienda"), cliente_id: str("id cliente"), ...PERIODO, per: { type: ["string", "null"], enum: ["mese", "cliente", "azienda", null] }, limite: num("righe, default 12") }) },
  { reparto: "analisi", etichetta: () => "Confronto i clienti con l'anno prima", esegui: clientiInCalo, def: fn("clienti_in_calo", "Clienti che stanno comprando MENO dello stesso periodo dell'anno prima, dal calo più forte.", { azienda_id: str("solo questa azienda"), citta: str("solo questa città"), ...PERIODO, limite: num("default 15") }) },
  { reparto: "clienti", etichetta: (a) => `Cerco i clienti fermi da ${Math.round(n(a.giorni)) || 60} giorni`, esegui: fermi, def: fn("clienti_fermi", "Clienti che non ordinano da almeno N giorni (in generale o con una azienda, es. 'chi non ordina Polara da più di 60 giorni').", { giorni: num("default 60"), azienda_id: str("solo ordini di questa azienda"), citta: str("solo questa città"), limite: num("default 20") }) },
  { reparto: "clienti", etichetta: () => "Controllo i riordini", esegui: riordini, def: fn("riordini", "Riordini in ritardo o previsti a breve per cliente e azienda, dal motore Riordino del CRM.", { azienda_id: str("id azienda"), cliente_id: str("id cliente"), entro_giorni: num("include anche quelli previsti entro N giorni (0 = solo ritardi)"), limite: num("default 20") }) },
  { reparto: "analisi", etichetta: () => "Calcolo i prodotti più venduti", esegui: prodotti, def: fn("prodotti_venduti", "Classifica dei prodotti venduti (fatturato, cartoni, pezzi, ordini, anno prima), per azienda e/o cliente.", { azienda_id: str("id azienda"), cliente_id: str("id cliente"), ...PERIODO, ordina_per: { type: ["string", "null"], enum: ["fatturato", "cartoni", null] }, limite: num("default 12") }) },
  { reparto: "analisi", etichetta: () => "Calcolo le provvigioni", esegui: provvigioni, def: fn("provvigioni", "Provvigioni maturate (previste o riconosciute) per azienda in un periodo, con la regola della pagina Provvigioni. Non sono incassi. Per 'questo mese' passa dal = primo del mese.", { ...PERIODO, azienda_id: str("id azienda") }) },
  { reparto: "agenda", etichetta: () => "Preparo i clienti da visitare", esegui: chiVisitare, def: fn("chi_visitare", "Clienti da visitare o richiamare questa settimana, con motivi reali (riordini in ritardo, fatture scadute), ultima visita e appuntamenti già presi.", { citta: str("solo questa città"), limite: num("default 10") }) },
  { reparto: "aziende", etichetta: () => "Leggo la scheda azienda", esegui: schedaAzienda, def: fn("scheda_azienda", "Situazione di un'azienda mandante: contatti, fatturato, provvigione base, sconti, promozioni attive, ultimi documenti.", { azienda_id: str("id da cerca_aziende") }, ["azienda_id"]) },
  { reparto: "agenda", etichetta: () => "Leggo il quadro della giornata", esegui: giornata, def: fn("quadro_giornata", "Conteggi della giornata: ordini nuovi, da inviare e da verificare, appuntamenti, promemoria, fatture scadute, clienti fermi. Primo passo per 'cosa devo fare oggi'.", {}) },
];
