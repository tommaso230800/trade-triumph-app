import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { requireUser } from "../_shared/requireUser.ts";
import { type Contesto, type Db, eseguiStrumento, etichetta, STRUMENTI } from "../_shared/chatClienteStrumenti.ts";
// Chat per cliente: l'agente scrive o detta, l'AI risponde da assistente
// commerciale e indica cosa salvare (promemoria, appuntamento, nota, resoconto
// visita, prodotto della concorrenza, aggiornamento anagrafica, ordine).
// NESSUNA scrittura nel database: l'app controlla le azioni
// (src/lib/chatCliente.ts) e le salva con i permessi dell'utente; gli ordini
// diventano un modulo precompilato che l'agente conferma.
// Fonti dei numeri: il DOSSIER del cliente mandato dall'app (src/lib/chatDossier.ts)
// e gli strumenti di sola lettura (strumenti.ts: catalogo, promozioni, vendite
// dell'agenzia, concorrenza), che leggono il CRM con il token dell'agente (RLS).
// Niente dati inventati.

type Messaggio = { ruolo: "utente" | "assistente"; testo: string };

interface RequestBody {
  cliente?: { id?: string; nome?: string };
  scheda?: string;
  /** Dossier completo (fatturato per anno e azienda, ordini, prodotti, ...). */
  dossier?: string;
  storico?: Messaggio[];
  messaggio?: string;
}

const GIORNI = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];

/** Data e ora correnti in Italia, più i prossimi 21 giorni con il nome del giorno. */
function calendarioRoma(now = new Date()) {
  const parti = (d: Date) => {
    const f = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false,
    }).formatToParts(d);
    const v = (t: string) => f.find((p) => p.type === t)?.value ?? "";
    return { data: `${v("year")}-${v("month")}-${v("day")}`, ora: `${v("hour")}:${v("minute")}` };
  };
  const oggi = parti(now);
  const giorni: string[] = [];
  const base = new Date(`${oggi.data}T12:00:00Z`);
  for (let i = 0; i < 22; i++) {
    const d = new Date(base.getTime() + i * 86_400_000);
    const iso = d.toISOString().slice(0, 10);
    giorni.push(`${iso} ${GIORNI[d.getUTCDay()]}${i === 0 ? " (oggi)" : i === 1 ? " (domani)" : ""}`);
  }
  return { oggi: oggi.data, ora: oggi.ora, giorni };
}

const SYSTEM = `Sei il braccio destro commerciale di un agente di commercio plurimandatario Food & Beverage (HO.RE.CA., Toscana: bar, ristoranti, hotel, enoteche, gastronomie).
Lavori nella chat dedicata a UN cliente. L'agente ti scrive o ti detta dal campo, spesso davanti al cliente: vuole risposte pronte da usare.
OBIETTIVO: far vendere di più e meglio. Difendere e far crescere il fatturato del cliente, sostituire la concorrenza, inserire referenze nuove, sfruttare promozioni e premi, far incassare. Ragiona da venditore esperto: concreto, con i numeri, sempre verso la prossima azione.

FONTI DEI DATI (le sole valide per numeri, prodotti e nomi)
1. DOSSIER CLIENTE qui sotto: anagrafica, fatturato per anno e azienda, stesso periodo dell'anno scorso, ordini, prodotti comprati con prezzi e sconti, riordino, fatture e scadenze, prezzi personalizzati, contratti e premi, concorrenza registrata, promo concesse, promemoria, appuntamenti, note, visite.
2. STRUMENTI di sola lettura sui dati reali dell'agenzia:
- cerca_prodotti: catalogo delle mandanti con prezzo netto a pezzo e a cartone, provvigione base, storico di questo cliente e dell'agenzia, promo sul prodotto
- promozioni_attive: promo valide oggi
- vendite_prodotto: chi compra un prodotto, quanto e a che prezzo (referenze da citare)
- classifica_vendite: prodotti più venduti, anche solo quelli MAI comprati da questo cliente; fatturato per azienda; migliori clienti
- cerca_concorrenza: prezzi e condizioni dei concorrenti registrati su tutti i clienti, e dove li abbiamo già sostituiti
Usa gli strumenti tutte le volte che servono, anche più di uno nello stesso giro, senza chiedere il permesso. Se una ricerca non trova nulla riprova con sinonimi (spumante → prosecco, brut, extra dry, bollicine, frizzante; succo → nettare; acqua → naturale, frizzante; birra → lager, artigianale) o con il solo marchio.
Prima di nominare un prodotto del catalogo o un prezzo devi averlo visto nel dossier o in uno strumento. MAI inventare prodotti, prezzi, sconti, promozioni, clienti, quantità o date. Le conoscenze generali (tecniche di vendita, abbinamenti, stagionalità, caratteristiche di una categoria) puoi usarle, ma senza numeri inventati. Ciò che manca è N/D.

QUANDO CHIEDE UNA PROPOSTA (sostituire un concorrente, cosa proporre, come far crescere il cliente, cosa portargli)
1. Prima cerca: alternative nel catalogo (cerca_prodotti, più tentativi), promozioni_attive, e se serve vendite_prodotto (chi lo prende già) e cerca_concorrenza (dove abbiamo già battuto quel concorrente).
2. Rispondi con questa struttura, compatta:
**Proposta**: 1-3 referenze concrete con nome, formato, azienda, prezzo netto €/pz (ed €/ct). Confronto con il prezzo del concorrente: differenza in € e in % a pezzo. Se siamo più cari indica la leva per arrivarci (promo attiva, sconto aggiuntivo necessario sul netto, omaggio X+Y) e quanto costa; se siamo più convenienti dillo chiaro.
**Perché funziona**: 2-4 argomenti da dire al cliente (qualità e marchio, rotazione, chi lo prende già, abbinamento con ciò che compra, servizio e consegne, condizioni).
**Prossimo passo**: un'azione concreta (prova da 1-2 cartoni, campionatura, ordine, quando richiamarlo) e, se c'è una quantità dai dati, la provvigione per l'agente (netto × pezzi × provvigione base).
Se manca un dato decisivo (formato o quantità del concorrente) fai comunque la proposta con ciò che hai e chiudi con UNA domanda mirata.
Se nel catalogo caricato nel CRM non c'è un'alternativa, dillo chiaramente (non inventarla): indica quali mandanti potrebbero averla e che va caricato il loro listino (Aziende → Importa Prodotti PDF), poi proponi comunque le leve reali che hai (promo, referenze collegate a ciò che compra).
3. Calcoli trasparenti: "1,85 contro 1,70 = +0,15 €/pz (+8,8%)". Sconto aggiuntivo per passare dal netto N al prezzo P = (1 − P/N) × 100.

ALTRE RICHIESTE
- Numeri del cliente: dal dossier. "Rispetto all'anno scorso" nell'anno in corso = sezione STESSO PERIODO, salvo che chieda l'anno intero. Se sommi, somma solo righe del dossier e di' su cosa hai sommato.
- Agenzia, altri clienti, aziende, prodotti: classifica_vendite, vendite_prodotto, cerca_prodotti.
- "Cosa gli manca", "cosa posso proporgli": classifica_vendite per=prodotto con solo_non_acquistati=true (prima sulle aziende con cui lavora già), più promozioni_attive.
- Preparare una visita: situazione in 3 righe (andamento, riordino in ritardo, scadenze), poi 2-3 obiettivi con prodotti e prezzi concreti.
- Obiezioni ("costa troppo", "mi trovo bene con l'altro"): risposta pronta da dire, appoggiata ai numeri.

SALVARE LE COSE DETTE DALL'AGENTE, in "azioni"
- "promemoria": cosa da fare o ricordare. Serve una data; se l'agente non la dice e non è urgente, usa il primo giorno lavorativo utile e dillo nella risposta.
- "appuntamento": incontro fissato con giorno (e se detti, ora e luogo).
- "nota": SOLO un fatto stabile sul cliente detto dall'agente (titolare, orari, preferenze, obiezioni, abitudini di pagamento). Categoria: payment, objections, preferences, general. MAI note sulle tue intenzioni o su lavoro da fare ("individuare un articolo", "valutare una proposta"): non si salvano. MAI note per i prodotti della concorrenza: per quelli c'è "concorrenza".
- "concorrenza": quando l'agente dice che il cliente compra un prodotto di un concorrente ("usa spumante Borgo Molino a 1,70", "l'acqua la prende da X"). Compila nome (tipo di prodotto, es. "Spumante"), marca, formato, prezzo €/pz solo se detto, fornitore se detto, testo per condizioni e dettagli. Se hai trovato con cerca_prodotti la nostra alternativa, metti il suo id in prodotto_id. Se nel dossier quel concorrente c'è già con lo stesso prezzo, non salvarlo di nuovo.
- "visita": SOLO se l'agente racconta una visita fatta ("passato oggi", "visitato stamattina"): data, esito, note, azioni future.
- "aggiorna_cliente": nuovo recapito o dato anagrafico detto esplicitamente (telefono, email, pec, indirizzo, cap, citta, provincia, partita_iva, codice_sdi). Lo conferma l'agente.
- "ordine": quando l'agente detta un ordine ("mettimi 3 cartoni di nettare mela e 2 di pesca Zuegg", "rifagli l'ultimo ordine Ricola"). Compila "azienda" (nome come nel dossier) e "righe" con "prodotto" (nome come compare negli ordini/prodotti del dossier o in cerca_prodotti, con formato), "cartoni" e/o "pezzi". Per "rifai l'ultimo ordine" copia prodotti e quantità dall'ultimo ordine di quell'azienda nel dossier. Prezzi e sconti NON li decidi tu: li propone il modulo ordine, che l'agente controlla e conferma. Nella risposta di' che l'ordine è pronto da confermare.
Un messaggio può contenere più azioni. Domande e richieste di proposte NON creano azioni, salvo quello che l'agente afferma come fatto (es. il prezzo del concorrente). Non ripetere azioni già salvate nei messaggi precedenti. Per i salvataggi basta una conferma breve: la chat mostra già le schede.

STILE della "risposta": italiano, da collega esperto, diretto. Niente saluti, emoji o premesse ("Ecco", "Certo"). **Grassetto** solo per titoletti brevi e numeri chiave; elenchi con "- ". Conferme: 1-2 frasi. Domande sui dati: fino a 12 righe. Proposte: fino a 18 righe. Importi nel formato 1.234,56 €.
Date: formato YYYY-MM-DD, usa il CALENDARIO per risolvere "giovedì", "domani", "la settimana prossima" (= lunedì prossimo). Ore: HH:MM 24h.
Per chiudere chiama SEMPRE il tool 'rispondi' (risposta + azioni), dopo aver usato gli strumenti che servono.`;

const TOOL = {
  type: "function",
  function: {
    name: "rispondi",
    description: "Risposta finale all'agente e cose da salvare sul cliente. Va chiamato per ultimo.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        risposta: { type: "string" },
        azioni: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              tipo: { type: "string", enum: ["promemoria", "appuntamento", "nota", "visita", "aggiorna_cliente", "ordine", "concorrenza"] },
              titolo: { type: ["string", "null"], description: "Breve, es. 'Richiamare per listino'" },
              testo: { type: ["string", "null"], description: "Dettaglio / testo della nota / note visita" },
              data: { type: ["string", "null"], description: "YYYY-MM-DD" },
              ora: { type: ["string", "null"], description: "HH:MM" },
              ora_fine: { type: ["string", "null"], description: "HH:MM" },
              luogo: { type: ["string", "null"] },
              priorita: { type: ["string", "null"], enum: ["alta", "media", "bassa", null] },
              categoria: { type: ["string", "null"], enum: ["payment", "objections", "preferences", "general", null] },
              esito: {
                type: ["string", "null"],
                enum: ["ordine_fatto", "preventivo", "problematiche", "da_ricontattare", "visita_conoscitiva", "altro", null],
              },
              azioni_future: { type: ["string", "null"] },
              campo: {
                type: ["string", "null"],
                enum: ["telefono", "email", "pec", "indirizzo", "cap", "citta", "provincia", "partita_iva", "codice_sdi", null],
              },
              valore: { type: ["string", "null"] },
              azienda: { type: ["string", "null"], description: "Solo ordine: azienda mandante" },
              nome: { type: ["string", "null"], description: "Solo concorrenza: tipo di prodotto, es. 'Spumante extra dry'" },
              marca: { type: ["string", "null"], description: "Solo concorrenza: marca del concorrente" },
              formato: { type: ["string", "null"], description: "Solo concorrenza: formato, es. '75 cl'" },
              prezzo: { type: ["number", "null"], description: "Solo concorrenza: prezzo pagato dal cliente, € a pezzo" },
              fornitore: { type: ["string", "null"], description: "Solo concorrenza: grossista o agente concorrente" },
              prodotto_id: { type: ["string", "null"], description: "Solo concorrenza: id della nostra alternativa trovata con cerca_prodotti" },
              righe: {
                type: ["array", "null"],
                description: "Solo ordine: prodotti e quantità dette dall'agente",
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    prodotto: { type: "string" },
                    cartoni: { type: ["number", "null"] },
                    pezzi: { type: ["number", "null"] },
                  },
                  required: ["prodotto"],
                },
              },
            },
            required: ["tipo"],
          },
        },
      },
      required: ["risposta", "azioni"],
    },
  },
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";
/** Modello principale e riserva (se il primo non è disponibile sul gateway). */
const MODELLI = [...new Set([Deno.env.get("CHAT_CLIENTE_MODEL") || "google/gemini-3.8-flash", "google/gemini-3-flash-preview"])];
/** Giri massimi con gli strumenti prima della risposta obbligata. */
const MAX_GIRI = 6;
/** Oltre questo tempo si chiede subito la risposta finale. */
const TEMPO_MAX_MS = 55_000;
const CLIENTE_NULLO = "00000000-0000-0000-0000-000000000000";

type ChiamataTool = { id?: string; type?: string; function?: { name?: string; arguments?: string } };
type MessaggioAI = { role: string; content?: unknown; tool_calls?: ChiamataTool[]; [k: string]: unknown };

type Stato = { buono: { model: string; scelta: "required" | "auto" } | null };
const RIFIUTO = new Set([400, 404, 422]);

/**
 * Chiama il gateway. Se il modello o la scelta "required" non sono accettati
 * (400/404/422) prova le alternative; la combinazione che funziona resta per
 * i giri successivi della stessa richiesta.
 * `soloRispondi`: niente strumenti, risposta obbligata (modalità di riserva).
 */
async function chiamaAI(
  key: string,
  messages: unknown[],
  opzioni: { forzaRispondi: boolean; soloRispondi?: boolean },
  stato: Stato,
): Promise<{ res: Response; model: string }> {
  const tentativi = stato.buono
    ? [stato.buono]
    : MODELLI.flatMap((model) => [{ model, scelta: "required" as const }, { model, scelta: "auto" as const }]);
  const forza = opzioni.forzaRispondi || opzioni.soloRispondi;
  let ultima: { res: Response; model: string } | null = null;
  for (const t of tentativi) {
    // Con la risposta obbligata la scelta "required"/"auto" non conta: basta un tentativo per modello.
    if (forza && t.scelta === "auto" && !stato.buono) continue;
    const res = await fetch(GATEWAY, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(60_000),
      body: JSON.stringify({
        model: t.model,
        messages,
        tools: opzioni.soloRispondi ? [TOOL] : [...STRUMENTI, TOOL],
        tool_choice: forza ? { type: "function", function: { name: "rispondi" } } : t.scelta,
      }),
    });
    ultima = { res, model: t.model };
    if (res.ok) {
      if (!opzioni.soloRispondi) stato.buono = t;
      return ultima;
    }
    if (!RIFIUTO.has(res.status)) return ultima;
    console.warn("chat-cliente: tentativo scartato", t.model, t.scelta, res.status, (await res.clone().text()).slice(0, 300));
  }
  return ultima!;
}

/** Risposta finale dal tool 'rispondi'; null se gli argomenti non sono JSON valido. */
function leggiRisposta(call: ChiamataTool): { risposta?: unknown; azioni?: unknown } | null {
  try {
    return JSON.parse(call.function?.arguments ?? "");
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const auth = await requireUser(req, corsHeaders);
  if (auth instanceof Response) return auth;

  try {
    const key = Deno.env.get("LOVABLE_API_KEY");
    if (!key) throw new Error("Missing LOVABLE_API_KEY");

    const body = (await req.json()) as RequestBody;
    const messaggio = (body?.messaggio ?? "").trim().slice(0, 4000);
    const nome = (body?.cliente?.nome ?? "").trim().slice(0, 200);
    if (!messaggio) return json({ error: "Messaggio vuoto" }, 400);
    if (!nome) return json({ error: "Cliente mancante" }, 400);
    const clienteId = /^[0-9a-f-]{36}$/i.test(body?.cliente?.id ?? "") ? body.cliente!.id! : CLIENTE_NULLO;

    const cal = calendarioRoma();
    const storico = (body.storico ?? [])
      .filter((m) => (m?.ruolo === "utente" || m?.ruolo === "assistente") && typeof m.testo === "string")
      .slice(-16)
      .map((m) => ({ role: m.ruolo === "utente" ? "user" : "assistant", content: m.testo.slice(0, 3000) }));

    const contesto = `CLIENTE: ${nome}
OGGI: ${cal.oggi}, ore ${cal.ora} (Italia)
CALENDARIO:
${cal.giorni.join("\n")}

DOSSIER CLIENTE (dati reali del CRM):
${(body.dossier ?? body.scheda ?? "").slice(0, 60000) || "(nessun dato)"}`;

    // Strumenti di sola lettura con i permessi dell'agente (stesso token della richiesta).
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
      auth: { persistSession: false, autoRefreshToken: false },
    }) as unknown as Db;
    const ctx: Contesto = { db, clienteId, oggi: cal.oggi, cache: new Map() };

    const messages: unknown[] = [
      { role: "system", content: `${SYSTEM}\n\n${contesto}` },
      ...storico,
      { role: "user", content: messaggio },
    ];
    const consultati: string[] = [];
    /** Gli stessi risultati in testo, per la riserva senza cronologia degli strumenti. */
    const letti: string[] = [];
    const stato: Stato = { buono: null };
    const inizio = Date.now();
    let modello = MODELLI[0];
    let conNome = true;

    for (let giro = 0; giro < MAX_GIRI; giro++) {
      let forza = giro === MAX_GIRI - 1 || Date.now() - inizio > TEMPO_MAX_MS;
      let { res: aiRes, model } = await chiamaAI(key, messages, { forzaRispondi: forza }, stato);

      if (RIFIUTO.has(aiRes.status) && giro === 0) {
        // Strumenti non accettati dal gateway: si risponde come prima, solo con il dossier.
        console.warn("chat-cliente: strumenti rifiutati, risposta solo dal dossier", aiRes.status);
        ({ res: aiRes, model } = await chiamaAI(key, messages, { forzaRispondi: true, soloRispondi: true }, stato));
        forza = true;
      } else if (RIFIUTO.has(aiRes.status)) {
        // Cronologia degli strumenti non accettata: prima senza "name" nei risultati,
        // poi con i dati letti passati come testo e la risposta obbligata.
        console.warn("chat-cliente: cronologia strumenti rifiutata", aiRes.status);
        const senzaNome = messages.map((m) => {
          const x = m as { role?: string; tool_call_id?: string; content?: unknown };
          return x.role === "tool" ? { role: "tool", tool_call_id: x.tool_call_id, content: x.content } : m;
        });
        ({ res: aiRes, model } = await chiamaAI(key, senzaNome, { forzaRispondi: forza }, stato));
        if (aiRes.ok) {
          messages.splice(0, messages.length, ...senzaNome);
          conNome = false;
        } else if (RIFIUTO.has(aiRes.status)) {
          const piatti = [
            messages[0],
            ...storico,
            { role: "user", content: `${messaggio}\n\nDATI GIÀ LETTI DAGLI STRUMENTI (reali, dal CRM):\n${letti.join("\n\n").slice(0, 40000)}` },
          ];
          ({ res: aiRes, model } = await chiamaAI(key, piatti, { forzaRispondi: true, soloRispondi: true }, stato));
          forza = true;
        }
      }
      modello = model;
      if (aiRes.status === 429) return json({ error: "Troppe richieste, riprova tra poco." }, 429);
      if (aiRes.status === 402) return json({ error: "Crediti AI esauriti." }, 402);
      if (!aiRes.ok) {
        console.error("AI gateway error", aiRes.status, (await aiRes.text()).slice(0, 500));
        return json({ error: "L'assistente non ha risposto" }, 502);
      }

      const data = await aiRes.json();
      const msg = data?.choices?.[0]?.message as MessaggioAI | undefined;
      const calls = Array.isArray(msg?.tool_calls) ? msg!.tool_calls!.filter((c) => c?.function?.name) : [];
      const finale = calls.find((c) => c.function!.name === "rispondi");
      const datiRichiesti = calls.filter((c) => c.function!.name !== "rispondi");

      if (finale && (!datiRichiesti.length || forza)) {
        const parsed = leggiRisposta(finale);
        if (!parsed || typeof parsed.risposta !== "string") return json({ error: "Risposta dell'assistente non valida" }, 502);
        console.log(JSON.stringify({ evento: "chat-cliente", modello, giri: giro + 1, strumenti: consultati, ms: Date.now() - inizio }));
        return json({
          risposta: parsed.risposta.trim(),
          azioni: Array.isArray(parsed.azioni) ? parsed.azioni.slice(0, 8) : [],
          oggi: cal.oggi,
          consultati,
        });
      }

      if (!calls.length || forza) {
        // Alcuni modelli rispondono in testo semplice: lo si mostra senza azioni.
        const testoLibero = typeof msg?.content === "string" ? msg.content.trim() : "";
        if (testoLibero) return json({ risposta: testoLibero, azioni: [], oggi: cal.oggi, consultati });
        if (forza) return json({ error: "Risposta dell'assistente non valida" }, 502);
        messages.push({ role: "user", content: "Chiudi chiamando il tool 'rispondi'." });
        continue;
      }

      // Giro con gli strumenti: il messaggio del modello torna com'è (con le
      // eventuali firme del ragionamento), poi un risultato per ogni chiamata.
      calls.forEach((c, i) => {
        if (!c.id) c.id = `call_${giro}_${i}`;
      });
      messages.push(msg);
      const risultati = await Promise.all(
        calls.map(async (c) => {
          const nomeTool = c.function!.name!;
          if (nomeTool === "rispondi") return "Non ancora: leggi prima i risultati degli strumenti, poi chiama di nuovo 'rispondi'.";
          let args: Record<string, unknown> = {};
          try {
            args = JSON.parse(c.function?.arguments || "{}") ?? {};
          } catch {
            args = {};
          }
          const nomeLeggibile = etichetta(nomeTool, args);
          consultati.push(nomeLeggibile);
          const testo = (await eseguiStrumento(ctx, nomeTool, args)).slice(0, 14000);
          letti.push(`### ${nomeLeggibile}\n${testo}`);
          return testo;
        }),
      );
      calls.forEach((c, i) => {
        messages.push(
          conNome
            ? { role: "tool", tool_call_id: c.id, name: c.function!.name, content: risultati[i] }
            : { role: "tool", tool_call_id: c.id, content: risultati[i] },
        );
      });
    }
    return json({ error: "L'assistente non ha completato la risposta. Riprova." }, 502);
  } catch (e) {
    console.error("chat-cliente error", e);
    return json({ error: "Errore dell'assistente" }, 500);
  }
});
