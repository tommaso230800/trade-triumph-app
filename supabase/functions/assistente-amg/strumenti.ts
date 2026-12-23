// Strumenti di SOLA LETTURA dell'Assistente AMG.
// - CRM: le query girano con il token dell'utente (RLS): l'assistente vede solo
//   ciò che l'utente vede nell'app. Nessuna scrittura, nessun SQL libero.
// - Mail: le legge il servizio agente email (Railway) con lo stesso token; il
//   servizio risponde solo al profilo autorizzato.
// Ogni risultato è testo compatto con dati reali; ciò che manca è "N/D".
// Il contenuto di mail e allegati viene racchiuso fra delimitatori e marcato
// come dato non attendibile (protezione da istruzioni malevole nelle mail).

import { euro, normalizza } from "../_shared/chatCommerciale.ts";
import { STRUMENTI as STRUMENTI_CATALOGO, eseguiStrumento as eseguiCatalogo, etichetta as etichettaCatalogo, type Db } from "../_shared/chatClienteStrumenti.ts";
import { livelloPermesso, type Reparto, type Scheda } from "../_shared/assistenteTipi.ts";
import { classificaConferma } from "../_shared/assistenteConferme.ts";
import type { CandidatoConferma, EsitoConferma } from "../_shared/assistenteTipi.ts";
import { STRUMENTI_ANALISI, caricaFatturato } from "./analisi.ts";
import { STRUMENTI_ARCHIVIO } from "./archivio.ts";
import { annoPrima, nelPeriodo, riassumi } from "../_shared/assistenteAnalisi.ts";
import { nomiAziende, bool, contenutoEsterno, type ContestoAssistente, DATA, dataIt, type EsitoStrumento, fn, like, n, num, righe, s, STATI_ESCLUSI, STATO, str, type Strumento, UUID } from "./comuni.ts";

/* ───────────────────────────── CRM ───────────────────────────── */

async function cercaClienti(ctx: ContestoAssistente, a: { testo?: string }) {
  const t = s(a.testo, 80);
  if (t.length < 2) return { testo: "Scrivi almeno 2 lettere del nome del cliente." };
  const l = like(t);
  const lista = await righe<Record<string, unknown>>(
    ctx.sb.from("clienti").select("id, nome, azienda, citta, provincia, telefono, email, partita_iva, status").is("deleted_at", null)
      .or(`nome.ilike.${l},azienda.ilike.${l},citta.ilike.${l},partita_iva.ilike.${l}`).order("nome").limit(12),
  );
  if (!lista.length) return { testo: `Nessun cliente trovato per "${t}". Prova con una parte del nome o con la città.` };
  return {
    testo: lista.map((c) => `- ${c.nome}${c.azienda && c.azienda !== c.nome ? ` (${c.azienda})` : ""} · ${[c.citta, c.provincia].filter(Boolean).join(" ") || "città N/D"} · tel ${c.telefono ?? "N/D"} · email ${c.email ?? "N/D"} · id ${c.id}`).join("\n"),
  };
}

async function schedaCliente(ctx: ContestoAssistente, a: { cliente_id?: string }) {
  const id = s(a.cliente_id, 40);
  if (!UUID.test(id)) return { testo: "Serve l'id del cliente: usa prima cerca_clienti." };
  const anno = Number(ctx.oggi.slice(0, 4));
  const corrente = { dal: `${anno}-01-01`, al: ctx.oggi };
  const [cl] = await righe<Record<string, unknown>>(ctx.sb.from("clienti").select("id, nome, azienda, indirizzo, cap, citta, provincia, telefono, email, email_aggiuntive, pec, partita_iva, status, tipologia_cliente").eq("id", id).is("deleted_at", null).limit(1));
  if (!cl) return { testo: "Cliente non trovato o non visibile." };
  const [fatt, ordini, scad, note, promemoria, eventi, stat, visite] = await Promise.all([
    caricaFatturato(ctx, { dal: annoPrima(corrente).dal, al: ctx.oggi }, { cliente: id }),
    righe<Record<string, unknown>>(ctx.sb.from("ordini_contabili").select("id, codice, data_rif, totale, status, azienda_id").eq("cliente_id", id).order("data_rif", { ascending: false }).order("created_at", { ascending: false }).limit(1)),
    righe<Record<string, unknown>>(ctx.sb.from("scadenziario_fatture").select("numero_fattura, data_scadenza, importo, stato, azienda_nome").eq("cliente_id", id).neq("stato", "pagata").order("data_scadenza").limit(10)),
    righe<Record<string, unknown>>(ctx.sb.from("client_notes").select("category, note, created_at").eq("client_id", id).order("created_at", { ascending: false }).limit(6)),
    righe<Record<string, unknown>>(ctx.sb.from("ai_promemoria").select("titolo, data_promemoria, stato").eq("user_id", ctx.userId).eq("cliente_id", id).eq("stato", "da_fare").order("data_promemoria").limit(6)),
    righe<Record<string, unknown>>(ctx.sb.from("eventi").select("titolo, data, orario_inizio").eq("cliente_id", id).gte("data", ctx.oggi).order("data").limit(5)),
    righe<Record<string, unknown>>(ctx.sb.from("statistiche_esterne").select("fatturato, periodo_dal, periodo_al, aziende(nome)").eq("cliente_id", id).order("periodo_al", { ascending: false }).limit(6)),
    righe<Record<string, unknown>>(ctx.sb.from("client_visits").select("data_visita, titolo, esito").eq("client_id", id).order("data_visita", { ascending: false }).limit(3)),
  ]);
  const ora = riassumi(nelPeriodo(fatt.righe, corrente));
  const prima = riassumi(nelPeriodo(fatt.righe, annoPrima(corrente)));
  const ultimo: Record<string, unknown> | undefined = ordini[0] ? { ...ordini[0], aziende: { nome: (await nomiAziende(ctx)).get(String(ordini[0].azienda_id))?.nome ?? null } } : undefined;
  const righeTesto = [
    `CLIENTE ${cl.nome}${cl.azienda && cl.azienda !== cl.nome ? ` (${cl.azienda})` : ""} · id ${cl.id}`,
    `Indirizzo: ${[cl.indirizzo, cl.cap, cl.citta, cl.provincia].filter(Boolean).join(" ") || "N/D"} · tel ${cl.telefono ?? "N/D"} · email ${cl.email ?? "N/D"}${(cl.email_aggiuntive as string[] | null)?.length ? ` (+ ${(cl.email_aggiuntive as string[]).join(", ")})` : ""} · P.IVA ${cl.partita_iva ?? "N/D"}`,
    `Fatturato ${anno} (1/1 → oggi, regola unica del CRM): ${euro(ora.totale)} su ${ora.ordini} ordini${ora.daStatistiche ? ` (di cui ${euro(ora.daStatistiche)} da statistiche aziende)` : ""} · stesso periodo ${anno - 1}: ${prima.totale || prima.ordini ? `${euro(prima.totale)} su ${prima.ordini} ordini` : "N/D (nessun dato)"} · differenza ${prima.totale || prima.ordini ? euro(ora.totale - prima.totale) : "N/D"}`,
    stat.length ? `Statistiche fornite dalle aziende (già comprese nel fatturato, NON sono ordini): ${stat.map((x) => `${(x.aziende as { nome?: string } | null)?.nome ?? "azienda"} ${dataIt(String(x.periodo_dal))}–${dataIt(String(x.periodo_al))} ${euro(n(x.fatturato))}`).join("; ")}` : "",
    ultimo ? `Ultimo ordine: ${ultimo.codice ?? "senza codice"} del ${dataIt(String(ultimo.data_rif))} · ${(ultimo.aziende as { nome?: string } | null)?.nome ?? "azienda N/D"} · ${euro(n(ultimo.totale))} · ${STATO[String(ultimo.status)] ?? ultimo.status} · id ${ultimo.id}` : "Nessun ordine contabile registrato.",
    scad.length ? `Fatture non pagate: ${scad.map((x) => `${x.numero_fattura} ${x.azienda_nome} scad. ${dataIt(String(x.data_scadenza))} ${euro(n(x.importo))} (${x.stato})`).join("; ")}` : "Fatture non pagate: nessuna nello scadenziario.",
    promemoria.length ? `Promemoria aperti: ${promemoria.map((p) => `${p.titolo} (${dataIt(String(p.data_promemoria))})`).join("; ")}` : "",
    eventi.length ? `Appuntamenti: ${eventi.map((e) => `${e.titolo} ${dataIt(String(e.data))}${e.orario_inizio ? ` ${String(e.orario_inizio).slice(0, 5)}` : ""}`).join("; ")}` : "",
    visite.length ? `Ultime visite: ${visite.map((v) => `${dataIt(String(v.data_visita))}${v.titolo ? ` ${s(v.titolo, 60)}` : ""}${v.esito ? ` (${s(v.esito, 60)})` : ""}`).join("; ")}` : "Ultime visite: nessuna registrata.",
    note.length ? `Note: ${note.map((x) => `[${x.category}] ${s(x.note, 160)}`).join(" | ")}` : "",
  ].filter(Boolean);
  const scheda: Scheda = {
    tipo: "scheda", id: ctx.prossimaVista(), genere: "cliente", titolo: String(cl.nome), link: `/clienti/${cl.id}`,
    righe: [
      [`Fatturato ${anno}`, euro(ora.totale)],
      [`Stesso periodo ${anno - 1}`, prima.totale || prima.ordini ? euro(prima.totale) : "N/D"],
      ["Ultimo ordine", ultimo ? `${dataIt(String(ultimo.data_rif))} · ${euro(n(ultimo.totale))}` : "N/D"],
      ["Telefono", String(cl.telefono ?? "N/D")],
    ],
  };
  return { testo: righeTesto.join("\n"), viste: [scheda], fonte: { etichetta: `Scheda ${cl.nome}`, link: `/clienti/${cl.id}` } };
}

async function cercaAziende(ctx: ContestoAssistente, a: { testo?: string }) {
  const t = s(a.testo, 80);
  const q = ctx.sb.from("aziende").select("id, nome, email, telefono").is("deleted_at", null).order("nome").limit(15);
  const lista = await righe<Record<string, unknown>>(t.length >= 2 ? q.ilike("nome", like(t)) : q);
  if (!lista.length) return { testo: `Nessuna azienda mandante trovata per "${t}".` };
  return { testo: lista.map((x) => `- ${x.nome} · email ${x.email ?? "N/D"} · tel ${x.telefono ?? "N/D"} · id ${x.id}`).join("\n") };
}

async function cercaOrdini(ctx: ContestoAssistente, a: { cliente_id?: string; azienda_id?: string; stato?: string; dal?: string; al?: string; codice?: string; non_verificati?: boolean }) {
  let q = ctx.sb.from("ordini").select("id, codice, data_ordine, totale, status, verificato_conferma, clienti(nome), aziende(nome)").is("deleted_at", null).order("data_ordine", { ascending: false }).limit(25);
  if (UUID.test(s(a.cliente_id, 40))) q = q.eq("cliente_id", a.cliente_id);
  if (UUID.test(s(a.azienda_id, 40))) q = q.eq("azienda_id", a.azienda_id);
  if (s(a.stato) && STATO[s(a.stato)]) q = q.eq("status", a.stato);
  if (DATA.test(s(a.dal))) q = q.gte("data_ordine", a.dal);
  if (DATA.test(s(a.al))) q = q.lte("data_ordine", a.al);
  if (s(a.codice, 40)) q = q.ilike("codice", like(s(a.codice, 40)));
  if (a.non_verificati) q = q.eq("verificato_conferma", false).not("status", "in", STATI_ESCLUSI);
  const lista = await righe<Record<string, unknown>>(q);
  if (!lista.length) return { testo: "Nessun ordine trovato con questi filtri." };
  return {
    testo: lista.map((o) => `- ${o.codice ?? "senza codice"} · ${dataIt(String(o.data_ordine))} · ${(o.clienti as { nome?: string } | null)?.nome ?? "cliente N/D"} · ${(o.aziende as { nome?: string } | null)?.nome ?? "azienda N/D"} · ${euro(n(o.totale))} · ${STATO[String(o.status)] ?? o.status}${o.verificato_conferma ? " · verificato" : ""} · id ${o.id}`).join("\n"),
  };
}

async function dettaglioOrdine(ctx: ContestoAssistente, a: { ordine_id?: string }) {
  const id = s(a.ordine_id, 40);
  if (!UUID.test(id)) return { testo: "Serve l'id dell'ordine: usa prima cerca_ordini." };
  const [o] = await righe<Record<string, unknown>>(ctx.sb.from("ordini").select("id, codice, data_ordine, data_consegna_prevista, totale, status, note, verificato_conferma, provvigione_prevista, stato_provvigione, clienti(id, nome), aziende(id, nome)").eq("id", id).is("deleted_at", null).limit(1));
  if (!o) return { testo: "Ordine non trovato o non visibile." };
  const [rr, conferme] = await Promise.all([
    righe<Record<string, unknown>>(ctx.sb.from("ordini_righe").select("quantita_cartoni, quantita_pezzi, pezzi_per_cartone, prezzo_unitario, sc1, sc2, sc3, is_omaggio, prodotti(nome, codice, formato)").eq("ordine_id", id).limit(200)),
    righe<Record<string, unknown>>(ctx.sb.from("ordini_conferme").select("created_at, score, righe_ok, righe_diff, righe_mancanti, righe_extra, note").eq("ordine_id", id).order("created_at", { ascending: false }).limit(3)),
  ]);
  const cl = o.clienti as { id?: string; nome?: string } | null;
  const az = o.aziende as { id?: string; nome?: string } | null;
  const out = [
    `ORDINE ${o.codice ?? "senza codice"} · id ${o.id} · ${dataIt(String(o.data_ordine))} · ${cl?.nome ?? "cliente N/D"} · ${az?.nome ?? "azienda N/D"} · ${STATO[String(o.status)] ?? o.status} · totale ${euro(n(o.totale))}${o.verificato_conferma ? " · verificato con conferma" : " · NON verificato"}`,
    `Consegna prevista: ${dataIt(o.data_consegna_prevista as string)} · provvigione prevista ${o.provvigione_prevista != null ? euro(n(o.provvigione_prevista)) : "N/D"} (${o.stato_provvigione ?? "N/D"})`,
    o.note ? `Note: ${s(o.note, 400)}` : "",
    "Righe:",
    ...rr.map((r) => {
      const p = r.prodotti as { nome?: string; codice?: string; formato?: string } | null;
      const sc = [r.sc1, r.sc2, r.sc3].map(n).filter((x) => x > 0);
      return `- ${p?.nome ?? "prodotto"}${p?.formato ? ` ${p.formato}` : ""}${p?.codice ? ` [${p.codice}]` : ""}: ${n(r.quantita_cartoni)} ct × ${n(r.pezzi_per_cartone)} pz${n(r.quantita_pezzi) ? ` (+${n(r.quantita_pezzi)} pz)` : ""} · ${euro(n(r.prezzo_unitario), 3)}/pz${sc.length ? ` sconti ${sc.join("+")}%` : ""}${r.is_omaggio ? " · OMAGGIO" : ""}`;
    }),
    conferme.length ? `Conferme confrontate: ${conferme.map((c) => `${dataIt(String(c.created_at))} righe ok ${c.righe_ok}, diverse ${c.righe_diff}, mancanti ${c.righe_mancanti}, extra ${c.righe_extra}${c.note ? ` — ${s(c.note, 200)}` : ""}`).join(" | ")}` : "Nessuna conferma confrontata.",
  ].filter(Boolean);
  const scheda: Scheda = {
    tipo: "scheda", id: ctx.prossimaVista(), genere: "ordine", titolo: `Ordine ${o.codice ?? "senza codice"}`, link: `/ordini?ordine=${o.id}`,
    righe: [["Cliente", cl?.nome ?? "N/D"], ["Azienda", az?.nome ?? "N/D"], ["Data", dataIt(String(o.data_ordine))], ["Totale", euro(n(o.totale))], ["Righe", String(rr.length)]],
  };
  return { testo: out.join("\n"), viste: [scheda], fonte: { etichetta: `Ordine ${o.codice ?? ""}`.trim(), link: `/ordini?ordine=${o.id}` } };
}

async function prezziStorici(ctx: ContestoAssistente, a: { prodotto?: string; cliente_id?: string }) {
  const t = s(a.prodotto, 80);
  if (t.length < 2) return { testo: "Indica il prodotto (nome o codice)." };
  const l = like(t);
  const prodotti = await righe<Record<string, unknown>>(ctx.sb.from("prodotti").select("id, nome, formato, codice, aziende(nome)").or(`nome.ilike.${l},codice.ilike.${l}`).limit(8));
  if (!prodotti.length) return { testo: `Nessun prodotto trovato per "${t}".` };
  const ids = prodotti.map((p) => p.id);
  let q = ctx.sb.from("ordini_righe").select("prezzo_unitario, sc1, sc2, sc3, quantita_cartoni, is_omaggio, prodotto_id, ordini!inner(codice, data_ordine, status, deleted_at, cliente_id, clienti(nome))").in("prodotto_id", ids).is("ordini.deleted_at", null).not("ordini.status", "in", STATI_ESCLUSI).order("created_at", { ascending: false }).limit(30);
  if (UUID.test(s(a.cliente_id, 40))) q = q.eq("ordini.cliente_id", a.cliente_id);
  const rr = await righe<Record<string, unknown>>(q);
  const nomi = new Map(prodotti.map((p) => [p.id, `${p.nome}${p.formato ? ` ${p.formato}` : ""}`]));
  if (!rr.length) return { testo: `Prodotti trovati (${[...nomi.values()].join(", ")}) ma nessuna vendita registrata${a.cliente_id ? " a questo cliente" : ""}.` };
  return {
    testo: rr.map((r) => {
      const o = r.ordini as { codice?: string; data_ordine?: string; clienti?: { nome?: string } | null };
      const sc = [r.sc1, r.sc2, r.sc3].map(n).filter((x) => x > 0);
      return `- ${dataIt(o.data_ordine)} · ${o.clienti?.nome ?? "cliente N/D"} · ${nomi.get(String(r.prodotto_id))} · ${euro(n(r.prezzo_unitario), 3)}/pz${sc.length ? ` sconti ${sc.join("+")}%` : ""} · ${n(r.quantita_cartoni)} ct${r.is_omaggio ? " · omaggio" : ""} · ordine ${o.codice ?? "N/D"}`;
    }).join("\n"),
  };
}

async function agenda(ctx: ContestoAssistente, a: { dal?: string; al?: string }) {
  const dal = DATA.test(s(a.dal)) ? s(a.dal) : ctx.oggi;
  const al = DATA.test(s(a.al)) ? s(a.al) : new Date(Date.parse(`${dal}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
  const [prom, scaduti, ev] = await Promise.all([
    righe<Record<string, unknown>>(ctx.sb.from("ai_promemoria").select("id, titolo, descrizione, data_promemoria, priorita, clienti(nome), aziende(nome)").eq("user_id", ctx.userId).eq("stato", "da_fare").gte("data_promemoria", `${dal}T00:00:00`).lte("data_promemoria", `${al}T23:59:59`).order("data_promemoria").limit(40)),
    righe<Record<string, unknown>>(ctx.sb.from("ai_promemoria").select("id, titolo, data_promemoria").eq("user_id", ctx.userId).eq("stato", "da_fare").lt("data_promemoria", `${ctx.oggi}T00:00:00`).order("data_promemoria").limit(15)),
    righe<Record<string, unknown>>(ctx.sb.from("eventi").select("titolo, data, orario_inizio, orario_fine, luogo, clienti(nome)").gte("data", dal).lte("data", al).order("data").limit(40)),
  ]);
  const ora = (iso: unknown) => new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(String(iso)));
  const out = [
    `Promemoria dal ${dataIt(dal)} al ${dataIt(al)}:`,
    ...(prom.length ? prom.map((p) => `- ${ora(p.data_promemoria)} · ${p.titolo}${(p.clienti as { nome?: string } | null)?.nome ? ` · ${(p.clienti as { nome: string }).nome}` : ""}${p.priorita === "alta" ? " · priorità alta" : ""} · id ${p.id}`) : ["- nessuno"]),
    scaduti.length ? `Promemoria scaduti non fatti: ${scaduti.map((p) => `${p.titolo} (${dataIt(String(p.data_promemoria))}, id ${p.id})`).join("; ")}` : "",
    "Appuntamenti:",
    ...(ev.length ? ev.map((e) => `- ${dataIt(String(e.data))}${e.orario_inizio ? ` ${String(e.orario_inizio).slice(0, 5)}` : ""} · ${e.titolo}${(e.clienti as { nome?: string } | null)?.nome ? ` · ${(e.clienti as { nome: string }).nome}` : ""}${e.luogo ? ` · ${e.luogo}` : ""}`) : ["- nessuno"]),
  ].filter(Boolean);
  return { testo: out.join("\n"), fonte: { etichetta: "Promemoria e agenda", link: "/promemoria" } };
}

async function scadenze(ctx: ContestoAssistente, a: { cliente_id?: string; azienda?: string; solo_scadute?: boolean }) {
  let q = ctx.sb.from("scadenziario_fatture").select("numero_fattura, data_fattura, data_scadenza, importo, stato, cliente_nome, azienda_nome, cliente_id").neq("stato", "pagata").order("data_scadenza").limit(40);
  if (UUID.test(s(a.cliente_id, 40))) q = q.eq("cliente_id", a.cliente_id);
  if (s(a.azienda, 60)) q = q.ilike("azienda_nome", like(s(a.azienda, 60)));
  if (a.solo_scadute) q = q.lt("data_scadenza", ctx.oggi);
  const lista = await righe<Record<string, unknown>>(q);
  if (!lista.length) return { testo: "Nessuna fattura aperta nello scadenziario con questi filtri.", fonte: { etichetta: "Scadenziario", link: "/provvigioni" } };
  const totale = lista.reduce((x, r) => x + n(r.importo), 0);
  return {
    testo: [`Fatture aperte: ${lista.length}, totale ${euro(totale)}`, ...lista.map((r) => `- ${r.cliente_nome} · ${r.azienda_nome} · fatt. ${r.numero_fattura} del ${dataIt(String(r.data_fattura))} · scadenza ${dataIt(String(r.data_scadenza))}${String(r.data_scadenza) < ctx.oggi ? " (SCADUTA)" : ""} · ${euro(n(r.importo))} · ${r.stato}`)].join("\n"),
    fonte: { etichetta: "Scadenziario", link: "/provvigioni" },
  };
}

async function canvassAttivi(ctx: ContestoAssistente, a: { azienda?: string }) {
  const lista = await righe<Record<string, unknown>>(ctx.sb.from("canvass").select("id, nome, descrizione, data_inizio, data_fine, tipo, valore, cartoni_acquisto, cartoni_omaggio, attivo, aziende(nome)").eq("attivo", true).gte("data_fine", ctx.oggi).order("data_fine").limit(30));
  const f = normalizza(s(a.azienda, 60));
  const filtrati = f ? lista.filter((c) => normalizza((c.aziende as { nome?: string } | null)?.nome ?? "").includes(f)) : lista;
  if (!filtrati.length) return { testo: "Nessun canvass attivo oggi.", fonte: { etichetta: "Canvass", link: "/canvass" } };
  return {
    testo: filtrati.map((c) => `- ${c.nome} · ${(c.aziende as { nome?: string } | null)?.nome ?? "azienda N/D"} · dal ${dataIt(String(c.data_inizio))} al ${dataIt(String(c.data_fine))}${c.cartoni_acquisto ? ` · ${c.cartoni_acquisto}+${c.cartoni_omaggio ?? 0} ct` : ""}${c.valore ? ` · valore ${c.valore}` : ""}${c.descrizione ? ` · ${s(c.descrizione, 140)}` : ""}`).join("\n"),
    fonte: { etichetta: "Canvass attivi", link: "/canvass" },
  };
}

/* ───────────────────────────── Mail (servizio agente email) ───────────────────────────── */

async function agente<T>(ctx: ContestoAssistente, percorso: string): Promise<T> {
  if (!ctx.agenteUrl) throw new Error("servizio email non configurato");
  const r = await fetch(`${ctx.agenteUrl}${percorso}`, { headers: { Authorization: `Bearer ${ctx.jwt}` }, signal: AbortSignal.timeout(25_000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { errore?: string }).errore ?? `servizio email: errore ${r.status}`);
  return j as T;
}

type MailRiep = { id: string; casella: string; ricevuta: string; mittente: string | null; inoltrata_da: string | null; oggetto: string; mandante: { nome: string } | null; cliente: { nome: string } | null; stato: string; etichette?: string[]; da_rispondere?: boolean; estratto?: string | null; allegati: number };

const rigaMail = (m: MailRiep) =>
  `- mail ${m.id} · ${dataIt(m.ricevuta)} ${new Date(m.ricevuta).toLocaleTimeString("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" })} · da ${m.inoltrata_da ?? m.mittente ?? "N/D"} · «${m.oggetto}»${m.cliente ? ` · cliente ${m.cliente.nome}` : ""}${m.mandante ? ` · mandante ${m.mandante.nome}` : ""}${m.etichette?.length ? ` · ${m.etichette.join(", ")}` : ""}${m.da_rispondere ? " · DA RISPONDERE" : ""} · stato ${m.stato.replace(/_/g, " ")}${m.allegati ? ` · ${m.allegati} allegati` : ""}${m.estratto ? `\n  estratto: ${m.estratto}` : ""}`;

async function cercaEmail(ctx: ContestoAssistente, a: Record<string, unknown>) {
  const p = new URLSearchParams();
  for (const k of ["q", "mittente", "destinatario", "dal", "al", "cliente", "mandante", "etichetta"]) if (s(a[k], 120)) p.set(k, s(a[k], 120));
  if (a.da_rispondere === true) p.set("da_rispondere", "1");
  p.set("limite", String(Math.min(20, Math.max(1, n(a.limite) || 10))));
  ctx.esterno = true;
  const r = await agente<{ totale: number; mail: MailRiep[] }>(ctx, `/assistente/cerca?${p}`);
  if (!r.mail.length) return { testo: "Nessuna mail trovata. Prova con meno parole, solo il cognome o un periodo più ampio. Le mail personali e pubblicitarie non sono conservate.", fonte: { etichetta: "Ricerca mail", link: "/mail" } };
  return { testo: contenutoEsterno("RISULTATI RICERCA MAIL", `Trovate ${r.totale}${r.totale > r.mail.length ? ` (mostrate ${r.mail.length})` : ""}:\n${r.mail.map(rigaMail).join("\n")}`), fonte: { etichetta: `Ricerca mail${s(a.q) ? ` "${s(a.q, 40)}"` : ""}`, link: "/mail" } };
}

async function leggiEmail(ctx: ContestoAssistente, a: { mail_id?: string }) {
  const id = s(a.mail_id, 20);
  if (!/^\d+$/.test(id)) return { testo: "Serve il numero della mail: usa prima cerca_email." };
  ctx.esterno = true;
  const [d, h] = await Promise.all([
    agente<Record<string, unknown>>(ctx, `/mail/${id}`),
    agente<Record<string, unknown>>(ctx, `/assistente/mail/${id}/intestazioni`).catch(() => null),
  ]);
  const t = d.testo as { nuovo?: string; inoltro?: { mittente?: string; data?: string; oggetto?: string; testo?: string } | null; citato?: string } | null;
  const allegati = (d.allegati as { indice: number; nome: string; tipo?: string | null; numero?: string | null; leggibile?: boolean }[]) ?? [];
  const azioni = (d.azioni as { titolo: string; stato: string; da_verificare?: string | null; candidati?: { id: string; codice?: string; motivi?: string[]; differenze?: string[]; punteggio?: number }[] }[]) ?? [];
  const testo = [
    `MAIL ${id} · casella ${d.casella} · ricevuta ${dataIt(String(d.ricevuta))}`,
    `Da: ${h?.da ? `${(h.da as { nome?: string }).nome ?? ""} <${(h.da as { email: string }).email}>` : (d.mittente ?? "N/D")} · A: ${((h?.a as string[]) ?? []).join(", ") || "N/D"}${(h?.cc as string[])?.length ? ` · Cc: ${(h!.cc as string[]).join(", ")}` : ""}`,
    `Oggetto: ${d.oggetto}`,
    `Riconosciuti dal bot: cliente ${(d.cliente as { nome?: string } | null)?.nome ?? "N/D"} · mandante ${(d.mandante as { nome?: string } | null)?.nome ?? "N/D"} · stato ${String(d.stato).replace(/_/g, " ")}${h?.risposto_at ? ` · risposta già inviata dall'assistente il ${dataIt(String(h.risposto_at))}` : ""}`,
    allegati.length ? `Allegati: ${allegati.map((x) => `[${x.indice}] ${x.nome}${x.tipo ? ` (${x.tipo}${x.numero ? ` n. ${x.numero}` : ""})` : ""}${x.leggibile === false ? " non leggibile" : ""}`).join("; ")}` : "Nessun allegato.",
    azioni.length ? `Cosa ha fatto il bot: ${azioni.map((x) => `${x.titolo} [${x.stato}]${x.da_verificare ? ` — da verificare: ${s(x.da_verificare, 300)}` : ""}${x.candidati?.length ? ` — ordini candidati: ${x.candidati.slice(0, 4).map((c) => `${c.codice ?? c.id} (id ${c.id}${c.motivi?.length ? `; ${c.motivi.slice(0, 2).join(", ")}` : ""}${c.differenze?.length ? `; differenze: ${c.differenze.slice(0, 2).join(", ")}` : ""})`).join(" | ")}` : ""}`).join(" · ")}` : "",
    contenutoEsterno(
      `TESTO MAIL ${id}`,
      [t?.nuovo ?? "(testo non disponibile)", t?.inoltro ? `\n--- Inoltrata: da ${t.inoltro.mittente ?? "N/D"} il ${t.inoltro.data ?? "N/D"}, oggetto «${t.inoltro.oggetto ?? ""}»\n${t.inoltro.testo ?? ""}` : "", t?.citato ? `\n--- Messaggi precedenti citati:\n${t.citato.slice(0, 4000)}` : ""].join("").slice(0, 14_000),
    ),
  ].filter(Boolean);
  return { testo: testo.join("\n"), fonte: { etichetta: `Mail «${String(d.oggetto).slice(0, 50)}»`, link: `/mail?id=${id}` } };
}

async function leggiAllegato(ctx: ContestoAssistente, a: { mail_id?: string; indice?: number }) {
  const id = s(a.mail_id, 20);
  const i = Math.round(n(a.indice));
  if (!/^\d+$/.test(id) || i < 0) return { testo: "Servono numero della mail e indice dell'allegato (da leggi_email)." };
  ctx.esterno = true;
  const r = await agente<{ nome: string; leggibile: boolean; motivo: string | null; testo: string; troncato: boolean }>(ctx, `/assistente/mail/${id}/allegati/${i}/testo`);
  if (!r.leggibile || !r.testo.trim()) return { testo: `Allegato ${r.nome}: testo non leggibile${r.motivo ? ` (${r.motivo})` : ""}. Va aperto dalla pagina Mail.` };
  return { testo: contenutoEsterno(`ALLEGATO ${r.nome}`, r.testo.slice(0, 16_000) + (r.troncato ? "\n[testo troncato]" : "")), fonte: { etichetta: `Allegato ${r.nome}`, link: `/mail?id=${id}` } };
}

async function attivitaEmail(ctx: ContestoAssistente) {
  ctx.esterno = true;
  const r = await agente<{ conteggi: Record<string, number>; [k: string]: unknown }>(ctx, "/assistente/riepilogo");
  const sez = (titolo: string, lista: unknown) => {
    const l = (Array.isArray(lista) ? lista : []) as { id: string; oggetto: string; mittente: string | null; cliente: string | null; mandante: string | null; motivo: string | null; ordine?: string | null }[];
    return l.length ? `${titolo}:\n${l.map((x) => `- mail ${x.id} · «${x.oggetto}» · ${x.mittente ?? ""}${x.cliente ? ` · ${x.cliente}` : ""}${x.mandante ? ` · ${x.mandante}` : ""}${x.ordine ? ` · ordine ${x.ordine}` : ""}${x.motivo ? ` — ${x.motivo}` : ""}`).join("\n")}` : `${titolo}: nessuna`;
  };
  const c = r.conteggi;
  return {
    testo: contenutoEsterno(
      "ATTIVITÀ MAIL",
      [
        `Conteggi: da rispondere ${c.daRispondere}, importanti ${c.importanti}, conferme abbinate da sole (24h) ${c.confermeAbbinate}, conferme da abbinare ${c.confermeDaAbbinare}, ordini con differenze ${c.ordiniConDifferenze}, mail da verificare ${c.daVerificare}`,
        sez("Da rispondere", r.da_rispondere),
        sez("Importanti", r.importanti),
        sez("Conferme da abbinare", r.conferme_da_abbinare),
        sez("Ordini con differenze", r.ordini_con_differenze),
        sez("Conferme abbinate da sole", r.conferme_abbinate),
      ].join("\n"),
    ),
    fonte: { etichetta: "Attività mail", link: "/mail?vista=intervento" },
  };
}

/* ───────────────────────────── Conferme d'ordine ───────────────────────────── */

type DocMail = { indice: number; nome: string; tipo?: string | null; numero?: string | null; data?: string | null; righe?: number; riferimentoAmg?: string | null; riferimentoOrdine?: string | null; imponibile?: number | null };
type AzioneMail = { chiave: string; titolo: string; stato: string; da_verificare?: string | null; visto?: boolean; candidati?: (CandidatoConferma & { motivi?: string[]; differenze?: string[] })[] };

/** Confronto di una conferma con gli ordini: riusa il motore del servizio mail e lo classifica con criteri verificabili. */
async function confrontaConferma(ctx: ContestoAssistente, a: Record<string, unknown>): Promise<EsitoStrumento> {
  const id = s(a.mail_id, 20);
  if (!/^\d+$/.test(id)) return { testo: "Serve il numero della mail: usa prima cerca_email con etichetta conferma." };
  ctx.esterno = true;
  const d = await agente<{ oggetto: string; stato: string; cliente: { id: string; nome: string } | null; mandante: { id: string; nome: string } | null; allegati: DocMail[]; azioni: AzioneMail[]; collegamenti?: { tipo: string; id: string; etichetta: string }[] }>(ctx, `/mail/${id}`);
  const doc = d.allegati.find((x) => ["conferma", "proforma"].includes(x.tipo ?? "")) ?? d.allegati.find((x) => x.numero || x.imponibile != null) ?? null;
  const documento: EsitoConferma["documento"] = { numero: doc?.numero ?? null, data: doc?.data ?? null, riferimento: doc?.riferimentoAmg ?? doc?.riferimentoOrdine ?? null, imponibile: doc?.imponibile ?? null, righe: doc?.righe ?? 0 };
  const candidati = new Map<string, CandidatoConferma>();
  for (const az of d.azioni) {
    for (const c of az.candidati ?? []) {
      const precedente = candidati.get(c.id);
      const differenze = new Set([...(precedente?.differenze ?? []), ...(c.differenze ?? [])]);
      if (precedente?.totale != null && c.totale != null && precedente.totale !== c.totale) {
        differenze.add("Totali diversi per lo stesso ordine");
      }
      candidati.set(c.id, {
        id: c.id, codice: c.codice ?? precedente?.codice ?? null, data: c.data ?? precedente?.data ?? null,
        totale: c.totale ?? precedente?.totale ?? null, prodotti: c.prodotti ?? precedente?.prodotti ?? null,
        motivi: [...new Set([...(precedente?.motivi ?? []), ...(c.motivi ?? [])])], differenze: [...differenze],
      });
    }
  }
  const ordiniCollegati = (d.collegamenti ?? []).filter(c => c.tipo === "ordine");
  const col = ordiniCollegati.length === 1 ? ordiniCollegati[0] : null;
  // Il servizio non ha candidati: ordini dello stesso cliente e azienda nei 60 giorni prima del documento.
  if (!candidati.size && !col && d.cliente?.id && d.mandante?.id) {
    const al = documento.data && DATA.test(documento.data) ? documento.data : ctx.oggi;
    const dal = new Date(Date.parse(`${al}T12:00:00Z`) - 60 * 86_400_000).toISOString().slice(0, 10);
    const lista = await righe<{ id: string; codice: string | null; data_ordine: string; totale: number }>(
      ctx.sb.from("ordini").select("id, codice, data_ordine, totale").is("deleted_at", null).not("status", "in", STATI_ESCLUSI).eq("cliente_id", d.cliente.id).eq("azienda_id", d.mandante.id).gte("data_ordine", dal).lte("data_ordine", al).order("data_ordine", { ascending: false }).limit(6),
    );
    for (const o of lista) candidati.set(o.id, { id: o.id, codice: o.codice, data: o.data_ordine, totale: n(o.totale), motivi: ["stesso cliente e stessa azienda, ordine nei 60 giorni precedenti"], differenze: [] });
  }
  const avvisi = d.azioni.filter((x) => x.da_verificare && !x.visto && x.stato === "applicata" && (col || x.da_verificare !== "Scegli l'ordine")).map((x) => String(x.da_verificare));
  if (ordiniCollegati.length > 1) avvisi.push("Più ordini collegati a questa mail. Controlla ogni documento.");
  if (d.allegati.filter(x => x.tipo === "conferma").length > 1) avvisi.push("Più conferme allegate. Controlla ogni documento.");
  if (doc?.tipo !== "conferma") avvisi.push("Nessuna conferma identificata con certezza");
  const esito = classificaConferma({ documento, candidati: [...candidati.values()], collegato: col ? { id: col.id, etichetta: col.etichetta } : null, avvisi });
  const vista: EsitoConferma = { tipo: "conferma", id: ctx.prossimaVista(), mail_id: id, oggetto: s(d.oggetto, 160), categoria: esito.categoria, criteri: esito.criteri, documento, candidati: esito.candidati.slice(0, 6), collegato: col ? { id: col.id, etichetta: col.etichetta } : null };
  const NOME = { verificata: "CORRISPONDENZA VERIFICATA", probabile: "CORRISPONDENZA PROBABILE DA VERIFICARE", nessuna: "NESSUNA CORRISPONDENZA" };
  return {
    testo: contenutoEsterno(`CONFRONTO CONFERMA mail ${id}`, [
      `${NOME[esito.categoria]} — criteri: ${esito.criteri.join("; ")}`,
      `Documento: ${doc ? `${doc.nome} · numero ${documento.numero ?? "N/D"} · data ${dataIt(documento.data)} · riferimento ordine ${documento.riferimento ?? "N/D"} · imponibile ${documento.imponibile != null ? euro(documento.imponibile) : "N/D"} · ${documento.righe} righe lette` : "nessuna conferma leggibile negli allegati"}`,
      `Cliente ${d.cliente?.nome ?? "N/D"} · azienda ${d.mandante?.nome ?? "N/D"}${col ? ` · collegata a ${col.etichetta} (id ${col.id})` : ""}`,
      ...esito.candidati.slice(0, 6).map((c) => `- ordine ${c.codice ?? "senza codice"} del ${dataIt(c.data)} · ${c.totale != null ? euro(c.totale) : "N/D"} · id ${c.id} · ${c.motivi.join(", ") || "motivo N/D"}${c.prodotti ? ` · ${c.prodotti}` : ""}${c.differenze.length ? ` · DIFFERENZE: ${c.differenze.join("; ")}` : " · nessuna differenza rilevata"}`),
      "Quantità, prezzi e condizioni non si modificano mai da soli: le differenze le decide Tommaso.",
    ].join("\n")),
    viste: [vista],
    daVerificare: esito.categoria !== "verificata",
    fonte: { etichetta: `Conferma «${s(d.oggetto, 40)}»`, link: `/mail?id=${id}` },
  };
}

/* ───────────────────────────── Registro degli strumenti ───────────────────────────── */

const T = (a: Record<string, unknown>, ...k: string[]) => {
  const v = k.map((x) => s(a[x], 50)).find(Boolean);
  return v ? ` «${v}»` : "";
};

const CRM: Strumento[] = [
  { reparto: "clienti", etichetta: (a) => `Cerco clienti${T(a, "testo")}`, esegui: cercaClienti, def: fn("cerca_clienti", "Cerca clienti per nome, insegna, città o partita IVA. Restituisce id e contatti.", { testo: str("Parte del nome o città") }, ["testo"]) },
  { reparto: "clienti", etichetta: () => "Leggo la scheda cliente", esegui: schedaCliente, def: fn("scheda_cliente", "Situazione di un cliente: contatti, fatturato anno in corso e stesso periodo anno prima (stesso numero della scheda), ultimo ordine, fatture non pagate, promemoria, appuntamenti, visite, note.", { cliente_id: str("id da cerca_clienti") }, ["cliente_id"]) },
  { reparto: "aziende", etichetta: (a) => `Cerco aziende${T(a, "testo")}`, esegui: cercaAziende, def: fn("cerca_aziende", "Cerca aziende mandanti per nome. Restituisce id e contatti.", { testo: str("Nome o parte del nome; vuoto = tutte") }) },
  { reparto: "ordini", etichetta: (a) => `Cerco ordini${T(a, "codice")}`, esegui: cercaOrdini, def: fn("cerca_ordini", "Elenco ordini con filtri (cliente, azienda, stato, periodo, codice, solo non verificati con conferma), dal più recente.", {
    cliente_id: str("id cliente"), azienda_id: str("id azienda"), stato: { type: ["string", "null"], enum: ["in_attesa", "spedito", "completato", "annullato", "stand_by", null] },
    dal: str("YYYY-MM-DD"), al: str("YYYY-MM-DD"), codice: str("Codice ordine CRM"), non_verificati: bool("solo ordini senza conferma verificata"),
  }) },
  { reparto: "ordini", etichetta: () => "Leggo il dettaglio dell'ordine", esegui: dettaglioOrdine, def: fn("dettaglio_ordine", "Righe di un ordine (prodotti, quantità, prezzi, sconti, omaggi), provvigione prevista, conferme confrontate.", { ordine_id: str("id ordine") }, ["ordine_id"]) },
  { reparto: "ordini", etichetta: (a) => `Leggo i prezzi praticati${T(a, "prodotto")}`, esegui: prezziStorici, def: fn("prezzi_storici", "Prezzi praticati in passato per un prodotto (a un cliente o a tutti), dal più recente.", { prodotto: str("Nome o codice"), cliente_id: str("id cliente, facoltativo") }, ["prodotto"]) },
  { reparto: "agenda", etichetta: () => "Leggo promemoria e agenda", esegui: agenda, def: fn("agenda", "Promemoria personali (anche scaduti, con id) e appuntamenti in un periodo.", { dal: str("YYYY-MM-DD, default oggi"), al: str("YYYY-MM-DD, default +7 giorni") }) },
  { reparto: "aziende", etichetta: () => "Leggo lo scadenziario", esegui: scadenze, def: fn("scadenze", "Fatture aperte dello scadenziario (pagamenti da incassare o sollecitare).", { cliente_id: str("id cliente"), azienda: str("nome azienda"), solo_scadute: bool("solo quelle già scadute") }) },
  { reparto: "aziende", etichetta: () => "Leggo canvass e promozioni", esegui: canvassAttivi, def: fn("canvass_attivi", "Canvass e promozioni a periodo attivi oggi.", { azienda: str("nome azienda, facoltativo") }) },
];

const MAIL: Strumento[] = [
  { reparto: "email", etichetta: (a) => `Cerco nelle mail${T(a, "q", "mittente")}`, esegui: cercaEmail, def: fn("cerca_email", "Cerca nelle mail di lavoro lette dall'agente email: parole nel testo, oggetto, allegati; mittente; destinatario; periodo; cliente; mandante; tipo; solo da rispondere. Dalla più recente.", {
    q: str("Parole da cercare (nomi, cognomi, numeri, argomento)"), mittente: str("Nome o indirizzo del mittente"), destinatario: str("Indirizzo del destinatario"),
    dal: str("YYYY-MM-DD"), al: str("YYYY-MM-DD"), cliente: str("id cliente"), mandante: str("id azienda mandante"),
    etichetta: { type: ["string", "null"], enum: ["ordine", "conferma", "proforma", "fattura", "sollecito", "listino", "canvass", "proposta", "variazione_prezzo", "campionatura", "consegna", "appuntamento", "promemoria", "richiesta_cliente", "informativa", null] },
    da_rispondere: bool("solo quelle senza risposta"), limite: num("default 10, max 20"),
  }) },
  { reparto: "email", etichetta: () => "Leggo la mail", esegui: leggiEmail, def: fn("leggi_email", "Legge una mail intera: mittente, destinatari, testo, messaggi citati, allegati con indice, cosa ha fatto il bot.", { mail_id: str("numero mail da cerca_email") }, ["mail_id"]) },
  { reparto: "documenti", etichetta: () => "Leggo l'allegato", esegui: leggiAllegato, def: fn("leggi_allegato", "Testo letto da un allegato (PDF, Excel) di una mail. Per 'tutti gli allegati' chiamalo una volta per indice.", { mail_id: str("numero mail"), indice: { type: "number", description: "indice allegato da leggi_email" } }, ["mail_id", "indice"]) },
  { reparto: "email", etichetta: () => "Controllo le mail da gestire", esegui: attivitaEmail, def: fn("attivita_email", "Mail da rispondere, importanti, conferme da abbinare, ordini con differenze, conferme abbinate da sole.", {}) },
  { reparto: "verifica", etichetta: () => "Confronto la conferma con gli ordini", esegui: confrontaConferma, def: fn("confronta_conferma", "Confronta la conferma d'ordine di una mail con gli ordini del CRM: categoria (verificata / probabile da verificare / nessuna), criteri, ordini compatibili e differenze di quantità, prezzi e importi.", { mail_id: str("numero mail da cerca_email") }, ["mail_id"]) },
];

const CATALOGO: Strumento[] = (STRUMENTI_CATALOGO as unknown as Strumento["def"][]).map((def) => ({
  reparto: "analisi" as Reparto,
  def,
  etichetta: (a) => etichettaCatalogo(def.function.name, a),
  esegui: async (ctx, a) => ({ testo: await eseguiCatalogo({ db: ctx.sb as Db, clienteId: "00000000-0000-0000-0000-000000000000", oggi: ctx.oggi, cache: ctx.cache }, def.function.name, a) }),
}));

/** Strumenti permessi a QUESTO profilo: quelli negati non esistono per il modello e non si possono eseguire. */
export function strumentiPer(ctx: ContestoAssistente): Map<string, Strumento> {
  const livello = (k: Parameters<typeof livelloPermesso>[2]) => livelloPermesso(ctx.modalita, ctx.permessi, k);
  const lista = [...CRM, ...STRUMENTI_ANALISI, ...CATALOGO.filter((x) => x.def.function.name !== "classifica_vendite"), ...STRUMENTI_ARCHIVIO.filter((x) => (x.reparto !== "documenti" || livello("documenti") !== "no") && (x.reparto !== "memoria" || ctx.memoriaAttiva)), ...(ctx.agenteUrl && livello("lettura_email") !== "no" ? MAIL : [])];
  return new Map(lista.map((x) => [x.def.function.name, x]));
}

/** Esegue uno strumento: un errore diventa un testo chiaro per il modello e uno stato "errore" nel registro. */
export async function esegui(ctx: ContestoAssistente, st: Strumento, args: Record<string, unknown>): Promise<EsitoStrumento & { errore?: boolean }> {
  try {
    return await st.esegui(ctx, args);
  } catch (e) {
    console.error("assistente strumento", st.def.function.name, e instanceof Error ? e.message : e);
    return { errore: true, testo: `Dati non disponibili in questo momento (${st.def.function.name}: ${e instanceof Error ? e.message.slice(0, 120) : "errore"}). Dillo all'utente, non inventare.` };
  }
}
