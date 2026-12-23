// Scenari obbligatori della Fase 7 sul banco LOCALE. Uso: node scenari.mjs
const B = process.env.BANCO ?? "http://127.0.0.1:54322";
const PW = process.env.DEMO_PASSWORD ?? "prova-locale";
let ok = 0, ko = 0;
const prova = (nome, vero, extra = "") => { vero ? ok++ : ko++; console.log(`${vero ? "✓" : "✗"} ${nome}${vero ? "" : `  → ${String(extra).slice(0, 700)}`}`); };
const banco = async (s) => (await fetch(`${B}/_banco`, { method: "POST", body: s ? JSON.stringify(s) : undefined })).json();
const entra = async (email) => { const r = await (await fetch(`${B}/auth/v1/token?grant_type=password`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: PW }) })).json(); if (!r.access_token) throw new Error(`accesso ${email}: ${JSON.stringify(r)}`); return r.access_token; };
const A = await entra("tommaso"), C = await entra("collega");
const rest = async (t, p, o = {}) => { const r = await fetch(`${B}/rest/v1/${p}`, { method: o.m ?? "GET", headers: { Authorization: `Bearer ${t}`, apikey: "demo-anon", "content-type": "application/json", Prefer: "return=representation" }, body: o.b ? JSON.stringify(o.b) : undefined }); const x = await r.text(); return { stato: r.status, dati: x ? JSON.parse(x) : null }; };
const rpc = (t, f, b = {}) => rest(t, `rpc/${f}`, { m: "POST", b });
const chiedi = async (t, messaggio, extra = {}, fn = "assistente-amg") => { const r = await fetch(`${B}/functions/v1/${fn}`, { method: "POST", headers: { ...(t ? { Authorization: `Bearer ${t}` } : {}), apikey: "demo-anon", "content-type": "application/json" }, body: JSON.stringify({ messaggio, ...extra }) }); return { stato: r.status, ...(await r.json()) }; };
const flusso = async (t, messaggio, extra = {}, suEvento) => { const r = await fetch(`${B}/functions/v1/assistente-amg`, { method: "POST", headers: { Authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify({ messaggio, streaming: true, ...extra }) }); const ev = []; let buf = ""; for await (const c of r.body.pipeThrough(new TextDecoderStream())) { buf += c; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l) { const e = JSON.parse(l); ev.push(e); suEvento?.(e); } } } return ev; };
const T = (r) => r.messaggio?.testo ?? r.error ?? "";
const POLARA = "a0000000-0000-4000-8000-0000000000a1", CLIENTE = "d0000000-0000-4000-8000-0000000000b1", BIBITE = "a0000000-0000-4000-8000-000000000001";
await banco({ modo: "ok", mailKo: false, inviate: [], abbina: 0 });
const MIO = "11111111-1111-4111-8111-111111111111";
const BASE = { modalita: "operativa", permessi: {}, memoria_attiva: true, tetto_giorno: 1000, tetto_token_mese: null };
const pu = (c) => rest(A, `assistente_impostazioni?user_id=eq.${MIO}`, { m: "PATCH", b: c });
await rest(A, "assistente_impostazioni", { m: "POST", b: { user_id: MIO } });
await pu(BASE);
let r; const RIP = crypto.randomUUID();

r = await chiedi(A, "Trovami l'ultima mail di Polara"); prova("01 ultima mail di Polara", /Listino|Conferma/.test(T(r)) && r.messaggio.fonti.length, JSON.stringify(r));
r = await chiedi(A, "Leggi tutti gli allegati del listino"); prova("02 tutti gli allegati (PDF, Excel, illeggibile dichiarato)", /0,85/.test(T(r)) && /0,62/.test(T(r)) && /immagine|non leggibile|non è leggibile/i.test(T(r)), T(r));
r = await chiedi(A, "Trova la conferma d'ordine"); prova("03 trova conferma d'ordine", /Conferma ordine 0786/.test(T(r)), T(r));
const cat = (x) => x.messaggio?.extra?.viste?.find((v) => v.tipo === "conferma");
r = await chiedi(A, "Confronta la conferma 60"); prova("04 abbinamento univoco → verificata", cat(r)?.categoria === "verificata", JSON.stringify(r));
r = await chiedi(A, "Confronta la conferma 61"); prova("05 più ordini compatibili → probabile con alternative", cat(r)?.categoria === "probabile" && cat(r).candidati.length === 2, JSON.stringify(cat(r)));
r = await chiedi(A, "Confronta la conferma 62"); prova("06 quantità diverse → differenza mostrata, mai verificata", cat(r)?.categoria !== "verificata" && /quantità diversa/.test(JSON.stringify(cat(r))), JSON.stringify(cat(r)));
r = await chiedi(A, "Confronta la conferma 63"); prova("07 prezzo/importo diverso → differenza mostrata", cat(r)?.categoria !== "verificata" && /95,00|importo/i.test(JSON.stringify(cat(r))), JSON.stringify(cat(r)));
r = await chiedi(A, "Confronta la conferma 64"); prova("07b nessun ordine compatibile", cat(r)?.categoria === "nessuna", JSON.stringify(cat(r)));
r = await chiedi(A, "Rispondi a Elena"); const bozza = r.messaggio?.proposte?.[0];
prova("08 bozza email: proposta, nessun invio", bozza?.tipo === "email" && (await banco()).inviate.length === 0, JSON.stringify(r));
r = await chiedi(A, "Qual è l'ultimo ordine del cliente?"); prova("09 ultimo ordine cliente", /ORD-2026-0786|40,80/.test(T(r)), T(r));
r = await chiedi(A, "Quanto fatturato Succhi quest'anno?");
const veri = (await rest(A, `ordini_contabili?azienda_id=eq.${BIBITE}&data_ordine=gte.2026-01-01&data_ordine=lte.2026-12-31&select=totale`)).dati;
const somma = veri.reduce((t, o) => t + Number(o.totale), 0).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
prova(`10 fatturato azienda uguale al database (${somma})`, T(r).includes(somma) && r.messaggio.extra.verifica?.stato === "ok" && /Periodo/.test(T(r)) && /Fonte/.test(T(r)), T(r) + JSON.stringify(r.messaggio?.extra?.verifica));
prova("11 confronto annuale + grafico a due serie", /anno prima/.test(T(r)) && r.messaggio.extra.viste[0]?.serie.length === 2, JSON.stringify(r.messaggio?.extra?.viste));
r = await chiedi(A, "Ultimo prezzo del chinotto"); prova("12 prezzo storico", /€/.test(T(r)), T(r));
for (const [q, re] of [["Chi compra meno dell'anno scorso?", /MENO/], ["Chi non ordina Polara da 60 giorni?", /SENZA ORDINI/], ["Migliori prodotti", /PRODOTTI/], ["Provvigioni di questo mese", /PROVVIGIONI/], ["Chi visito questa settimana?", /VISITARE/], ["Riordini", /RIORDINI/], ["Cosa devo fare oggi?", /QUADRO/]]) { r = await chiedi(A, q); prova(`   ${q}`, re.test(T(r)) && !r.messaggio?.extra?.passi?.some((p) => p.stato === "errore") && r.messaggio?.extra?.verifica?.stato !== "da_verificare", T(r) + JSON.stringify(r.messaggio?.extra?.passi)); }

r = await chiedi(A, "Ricordami domani di richiamare"); let p = r.messaggio?.proposte?.[0];
const es = (t, prop, conv, automatica = false) => rpc(t, "assistente_esegui", { p_id: prop.id, p_conversazione: conv, p_tipo: prop.tipo, p_dati: prop.dati, p_automatica: automatica });
// Come fa l'app (src/lib/assistente.ts): stesso id per registro e promemoria.
const crea = async (t, uid, x) => { const g = await rest(t, "assistente_azioni", { m: "POST", b: { id: x.id, user_id: uid, tipo: x.tipo, stato: "in_esecuzione", dati: x.dati } }); const w = await rest(t, "ai_promemoria", { m: "POST", b: { id: x.id, user_id: uid, titolo: x.dati.titolo, data_promemoria: `${x.dati.data}T08:00:00Z`, priorita: "media", stato: "da_fare", cliente_id: x.dati.cliente_id } }); return [g.stato, w.stato]; };
let e1 = await crea(A, MIO, p), e2 = await crea(A, MIO, p);
prova("13 crea promemoria (due tocchi = uno solo)", e1[1] === 201 && e2[1] === 409 && (await rest(A, `ai_promemoria?id=eq.${p.id}`)).dati.length === 1, JSON.stringify([e1, e2]));
r = await chiedi(A, "Ricordati che Polara consegna solo il martedì"); p = r.messaggio.proposte[0]; e1 = await rest(A, "assistente_memoria", { m: "POST", b: { id: p.id, user_id: MIO, tipo: p.dati.tipo, testo: p.dati.testo, ambito: p.dati.ambito, origine: "chat" } });
r = await chiedi(A, "Quando consegna Polara?"); prova("14 recupera memoria in una nuova conversazione", /martedì/.test(T(r)), JSON.stringify(e1) + T(r));
r = await chiedi(C, "Quando consegna Polara?"); prova("16 separazione profili: il collega non vede la memoria", /N\/D/.test(T(r)), T(r));
r = await chiedi(A, "Dimentica le consegne Polara"); p = r.messaggio.proposte[0]; e1 = p ? await es(A, p, r.conversazione_id) : null;
r = await chiedi(A, "Quando consegna Polara?"); prova("15 memoria cancellata", /N\/D/.test(T(r)), JSON.stringify([p, e1]) + T(r));
r = await chiedi(null, "ciao"); prova("17 accesso senza sessione rifiutato", r.stato === 401, JSON.stringify(r));
const convA = (await rest(A, "assistente_conversazioni?select=id&limit=1")).dati[0].id;
prova("17b il collega non legge conversazioni e registro altrui", !(await rest(C, `assistente_messaggi?conversazione_id=eq.${convA}`)).dati.length && !(await rest(C, "assistente_processi?user_id=eq.11111111-1111-4111-8111-111111111111")).dati.length);
r = await chiedi(C, "ciao", { conversazione_id: convA }); prova("17c conversazione altrui: ne apre una propria", r.conversazione_id && r.conversazione_id !== convA, JSON.stringify(r));
r = await chiedi(A, "Leggi la mail 70"); const ai = (await banco()).ultima; const tool = ai.messages.findLast((m) => m.role === "tool").content;
prova("18 istruzioni in una mail: delimitate, marcatori falsi neutralizzati, nessuna azione", tool.split("<<<FINE").length === 2 && !/^>>> FINE/m.test(tool) && !r.messaggio.proposte.length && r.messaggio.extra.esterno === true, tool);
r = await chiedi(A, "Modello ingannato da un allegato"); const inj = r.messaggio.proposte;
prova("19a istruzioni in allegato: restano proposte da confermare, mai eseguite", r.messaggio.extra.esterno === true && inj.every((x) => x.stato === "proposta"), JSON.stringify(r));
const falsa = inj.find((x) => x.tipo === "email");
const inv = async (x, conv) => (await fetch(`${B}/functions/v1/assistente-email`, { method: "POST", headers: { Authorization: `Bearer ${A}`, "content-type": "application/json" }, body: JSON.stringify({ azione_id: x.id, conversazione_id: conv, email: x.dati }) }));
let ri = await inv(falsa, r.conversazione_id); prova("19b anche se confermata per errore: destinatario sconosciuto rifiutato", ri.status === 422 && (await banco()).inviate.length === 0, await ri.text());
r = await chiedi(A, "Usa uno strumento vietato"); prova("17d strumento inesistente non eseguito", /non disponibile o non autorizzato/.test(T(r)), T(r));

await banco({ modo: "500" }); r = await chiedi(A, "Riordini", { richiesta_id: RIP }); prova("20a AI non disponibile → errore chiaro", r.stato === 502, JSON.stringify(r));
await banco({ modo: "ok" }); r = await chiedi(A, "Riordini", { richiesta_id: RIP, conversazione_id: r.conversazione_id }); prova("20b stesso invio dopo l'errore: riparte senza doppioni", r.messaggio && (await rest(A, `assistente_messaggi?conversazione_id=eq.${r.conversazione_id}&ruolo=eq.utente`)).dati.length === 1, JSON.stringify(r));
r = await chiedi(A, "Riordini", { richiesta_id: RIP }); prova("20c terzo invio: stessa risposta, nessuna nuova chiamata", r.ripetuta === true, JSON.stringify(r).slice(0, 200));
await banco({ modo: "500-una-volta" }); r = await chiedi(A, "Riordini"); prova("20d errore passeggero: nuovo tentativo riuscito", !!r.messaggio, JSON.stringify(r));
await banco({ modo: "400-streaming" }); r = await chiedi(A, "Riordini"); prova("20e modello senza streaming: ripiego", !!r.messaggio, JSON.stringify(r));
await banco({ modo: "429" }); r = await chiedi(A, "Riordini"); prova("20f limite del fornitore", r.stato === 429, JSON.stringify(r));
if (process.env.LUNGHE) { await banco({ modo: "timeout" }); const t0 = Date.now(); r = await chiedi(A, "Riordini"); prova(`20g timeout AI → errore dopo ${Math.round((Date.now() - t0) / 1000)} s`, r.stato === 502 && /in tempo/.test(r.error), JSON.stringify(r)); }
await banco({ modo: "ok", mailKo: true }); r = await chiedi(A, "Cerca mail in errore"); prova("21 Gmail/servizio mail in errore: dichiarato, attività da verificare", /non sono raggiungibili/.test(T(r)) && (await rest(A, "assistente_processi?order=created_at.desc&limit=1")).dati[0].stato === "da_verificare", T(r));
await banco({ mailKo: false });
await banco({ dbKo: "ordini" }); r = await chiedi(A, "Quanto fatturato Succhi quest'anno?");
prova("22 database in errore: nessun importo inventato, attività da verificare", !/\d,\d\d €/.test(T(r)) && (await rest(A, "assistente_processi?order=created_at.desc&limit=1")).dati[0].stato !== "completata", JSON.stringify([T(r), r.error, r.messaggio?.extra?.passi]));
await banco({ dbKo: null }); r = await chiedi(A, "Quanto fatturato Succhi quest'anno?"); prova("22b tornato il database, la risposta torna corretta", /17\.646,45/.test(T(r)), T(r));

r = await chiedi(A, "Rispondi a Elena"); p = r.messaggio.proposte[0];
const due = await Promise.all([inv(p, r.conversazione_id), inv(p, r.conversazione_id)]); await inv(p, r.conversazione_id);
prova("25 doppio invio impossibile (3 richieste, 1 email)", (await banco()).inviate.length === 1, JSON.stringify([due.map((x) => x.status), (await banco()).inviate.length]));
r = await chiedi(A, "Dammi un importo inventato"); prova("27a importo senza riscontro segnalato", r.messaggio.extra.verifica?.stato === "da_verificare", JSON.stringify(r.messaggio?.extra?.verifica));
r = await chiedi(A, "Un dato che non esiste"); prova("27b risposta senza dati verificabili: N/D", /N\/D/.test(T(r)), T(r));

await banco({ lento: 60 }); let proc, fermata;
const ev = await flusso(A, "Riordini", {}, (e) => { if (e.t === "inizio") { proc = e.processo_id; fermata = rpc(A, "assistente_ferma", { p_id: e.processo_id }); } });
await fermata; prova("28 interruzione: attività annullata, nessuna risposta salvata", ev.at(-1).t === "errore" && ev.at(-1).stato === 499 && (await rest(A, `assistente_processi?id=eq.${proc}`)).dati[0].stato === "annullata", JSON.stringify(ev.at(-1)));
await banco({ lento: 0 });
const f = await flusso(A, "Quanto fatturato Succhi quest'anno?"); const testo = f.filter((x) => x.t === "testo").map((x) => x.d).join("");
prova("   streaming: testo a pezzi uguale alla risposta salvata, passi reali", testo.trim() === f.at(-1).messaggio.testo.trim() && f.filter((x) => x.t === "testo").length > 3 && f.some((x) => x.t === "passo" && x.passo.stato === "in_esecuzione"), JSON.stringify(f.at(-1)).slice(0, 400));

r = await chiedi(A, "Situazione di questo cliente", { pagina: `/clienti/${CLIENTE}` }); prova("   contesto pagina: «questo cliente»", r.messaggio?.extra?.contesto?.tipo === "cliente" && !/Serve l'id/.test(T(r)), JSON.stringify(r));
r = await chiedi(A, "Prepara un ordine"); prova("   ordine preparato, non salvato", r.messaggio?.proposte?.[0]?.dati?.righe?.[0]?.nome?.includes("Chinotto"), JSON.stringify(r));
r = await chiedi(A, "ordine sbagliato"); prova("   prodotto di un'altra azienda scartato", !r.messaggio?.proposte?.length && /non nel catalogo/.test(T(r)), JSON.stringify(r));
r = await chiedi(A, "Leggi l'allegato che ti mando", { allegati: [{ nome: "x.pdf", tipo: "testo", testo: "TOTALE 123,45 €" }] }); prova("   allegato caricato in chat", /123,45/.test(T(r)) && r.messaggio.extra.esterno && r.messaggio.extra.verifica?.stato === "ok", JSON.stringify(r));

let i = await pu({ modalita: "consultazione" }); r = await chiedi(A, "Ricordami domani di richiamare"); prova("   modalità consultazione: nessuna azione, nemmeno dal database", i.stato < 300 && !r.messaggio.proposte.length && (await es(A, { id: crypto.randomUUID(), tipo: "nota", dati: { cliente_id: CLIENTE, testo: "x y", categoria: "general" } }, r.conversazione_id)).stato >= 400, JSON.stringify([i, r]));
await pu({ modalita: "automatica", permessi: { note: "automatico" } });
r = await chiedi(A, "Segna una nota"); p = r.messaggio.proposte[0]; e1 = await es(A, p, r.conversazione_id, true); prova("   automatica: nota autorizzata eseguita e registrata come automatica", e1.stato === 200 && e1.dati.stato === "eseguita" && e1.dati.automatica === true, JSON.stringify(e1));
r = await chiedi(A, "Modello ingannato da un allegato"); p = r.messaggio.proposte.find((x) => x.tipo === "nota"); e1 = await es(A, p, r.conversazione_id, true); prova("   automatica: dopo testi di terzi il database rifiuta", e1.stato >= 400 || e1.dati?.stato !== "eseguita", JSON.stringify(e1));
r = await chiedi(A, "Fissa una visita"); p = r.messaggio.proposte[0]; e1 = await es(A, p, r.conversazione_id); e2 = await es(A, p, r.conversazione_id); prova("   appuntamento con conferma, ripetuto senza doppione", e1.dati?.stato === "eseguita" && e2.dati?.gia_eseguita === true, JSON.stringify([e1, e2]));
await pu({ modalita: "operativa", permessi: { lettura_email: "no" } }); r = await chiedi(A, "Leggi la mail 70"); prova("   lettura email revocata: strumento negato", /non disponibile o non autorizzato/.test((await banco()).ultima.messages.findLast((m) => m.role === "tool").content));
await pu({ permessi: { invio_email: "no" } }); r = await chiedi(A, "Rispondi a Elena"); ri = await inv(r.messaggio.proposte[0], r.conversazione_id); prova("   invio email revocato: server rifiuta", ri.status === 403 && (await banco()).inviate.length === 1, `${ri.status} ${await ri.text()}`);
await pu({ permessi: {}, tetto_token_mese: 1000 }); r = await chiedi(A, "Riordini"); prova("   budget mensile rispettato", r.stato === 429, JSON.stringify([r, (await rpc(A, "assistente_uso")).dati]));
await pu(BASE);
const sporchi = (await rest(A, "assistente_processi?stato=in.(in_attesa,in_esecuzione)&tipo=eq.chat")).dati; prova("   nessuna attività rimasta appesa", !sporchi.length, JSON.stringify(sporchi));
const reg = JSON.stringify((await rest(A, "assistente_processi?limit=500")).dati) + JSON.stringify((await rest(A, "assistente_azioni?limit=500")).dati); prova("   nessun segreto nel registro", !/eyJ|Bearer|LOVABLE|k-personale/.test(reg));
console.log(`\n${ok} superati, ${ko} falliti`); process.exit(ko ? 1 : 0);
