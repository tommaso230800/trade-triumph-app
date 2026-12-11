import { corsHeaders } from "../_shared/cors.ts";
import { requireUser } from "../_shared/requireUser.ts";
// Chat per cliente: l'agente scrive o detta, l'AI risponde e indica cosa
// salvare (promemoria, appuntamento, nota, resoconto visita, aggiornamento
// anagrafica, ordine). NESSUNA scrittura nel database: l'app controlla le
// azioni (src/lib/chatCliente.ts) e le salva con i permessi dell'utente; gli
// ordini diventano un modulo precompilato che l'agente conferma.
// Le risposte sui numeri del cliente usano solo il DOSSIER mandato dall'app
// (src/lib/chatDossier.ts), costruito dai dati reali del CRM: niente dati inventati.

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

const SYSTEM = `Sei l'assistente di un agente di commercio Food & Beverage (HO.RE.CA., Toscana).
Stai nella chat dedicata a UN cliente: tutto ciò che l'agente scrive riguarda quel cliente.

COMPITO 1 — RISPONDERE A QUALSIASI DOMANDA SUL CLIENTE usando SOLO il DOSSIER qui sotto.
- Fatturato, confronti con l'anno scorso, per azienda o totale, ordini, prodotti, cartoni, pezzi, prezzi, sconti, riordino, fatture e scadenze, premi, promemoria, appuntamenti, note, visite: cerca nella sezione giusta del dossier.
- "Rispetto all'anno scorso" nell'anno in corso = sezione STESSO PERIODO (1 gennaio → oggi), salvo che l'agente chieda l'anno intero.
- Se devi sommare, somma solo righe del dossier e indica su cosa hai sommato. Non stimare, non arrotondare in modo diverso dal dossier.
- Se il dato non c'è, dillo chiaramente (N/D) e suggerisci dove inserirlo. Non inventare MAI numeri, date, ordini, prodotti o nomi.
- Fuori da questo cliente non hai dati: se chiedono altro (altri clienti, totali agenzia) rispondi che qui vedi solo questo cliente.

COMPITO 2 — SALVARE LE COSE DETTE, in "azioni":
- "promemoria": cosa da fare o ricordare. Serve una data; se l'agente non la dice e non è urgente, usa il primo giorno lavorativo utile e dillo nella risposta.
- "appuntamento": incontro fissato con giorno (e se detti, ora e luogo).
- "nota": informazione stabile sul cliente (titolare, preferenze, obiezioni, abitudini di pagamento, prodotti da provare). Categoria: payment, objections, preferences, general.
- "visita": SOLO se l'agente racconta una visita fatta ("passato oggi", "visitato stamattina"): data, esito, note, azioni future.
- "aggiorna_cliente": nuovo recapito o dato anagrafico detto esplicitamente (telefono, email, pec, indirizzo, cap, citta, provincia, partita_iva, codice_sdi). Lo conferma l'agente.
- "ordine": quando l'agente detta un ordine ("mettimi 3 cartoni di nettare mela e 2 di pesca Zuegg", "rifagli l'ultimo ordine Ricola"). Compila "azienda" (nome come nel dossier) e "righe" con "prodotto" (nome come compare negli ordini/prodotti del dossier, con formato), "cartoni" e/o "pezzi". Per "rifai l'ultimo ordine" copia prodotti e quantità dall'ultimo ordine di quell'azienda nel dossier. Prezzi e sconti NON li decidi tu: li propone il modulo ordine, che l'agente controlla e conferma. Nella risposta di' che l'ordine è pronto da confermare.
Un messaggio può contenere più azioni. Domande ("com'è messo?", "quanto ha fatto?") NON creano azioni. Non ripetere azioni già salvate nei messaggi precedenti.

STILE della "risposta": italiano, da collega, senza saluti né emoji. Breve (1-3 frasi) per conferme; per domande sui dati puoi usare fino a 10 righe con elenchi "- " e importi nel formato 1.234,56 €.
Date: formato YYYY-MM-DD, usa il CALENDARIO per risolvere "giovedì", "domani", "la settimana prossima" (= lunedì prossimo). Ore: HH:MM 24h.
Rispondi SOLO chiamando il tool 'rispondi'.`;

const TOOL = {
  type: "function",
  function: {
    name: "rispondi",
    description: "Risposta all'agente e cose da salvare sul cliente.",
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
              tipo: { type: "string", enum: ["promemoria", "appuntamento", "nota", "visita", "aggiorna_cliente", "ordine"] },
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

    const cal = calendarioRoma();
    const storico = (body.storico ?? [])
      .filter((m) => (m?.ruolo === "utente" || m?.ruolo === "assistente") && typeof m.testo === "string")
      .slice(-16)
      .map((m) => ({ role: m.ruolo === "utente" ? "user" : "assistant", content: m.testo.slice(0, 2000) }));

    const contesto = `CLIENTE: ${nome}
OGGI: ${cal.oggi}, ore ${cal.ora} (Italia)
CALENDARIO:
${cal.giorni.join("\n")}

DOSSIER CLIENTE (dati reali del CRM, unica fonte per i numeri):
${(body.dossier ?? body.scheda ?? "").slice(0, 60000) || "(nessun dato)"}`;

    const aiRes = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: `${SYSTEM}\n\n${contesto}` },
          ...storico,
          { role: "user", content: messaggio },
        ],
        tools: [TOOL],
        tool_choice: { type: "function", function: { name: "rispondi" } },
      }),
    });

    if (aiRes.status === 429) return json({ error: "Troppe richieste, riprova tra poco." }, 429);
    if (aiRes.status === 402) return json({ error: "Crediti AI esauriti." }, 402);
    if (!aiRes.ok) {
      console.error("AI gateway error", aiRes.status, await aiRes.text());
      return json({ error: "L'assistente non ha risposto" }, 502);
    }

    const data = await aiRes.json();
    const call = data?.choices?.[0]?.message?.tool_calls?.[0];
    let parsed: { risposta?: unknown; azioni?: unknown } | null = null;
    if (call?.function?.arguments) {
      try {
        parsed = JSON.parse(call.function.arguments);
      } catch {
        parsed = null;
      }
    }
    // Alcuni modelli rispondono in testo semplice: lo si mostra senza azioni.
    const testoLibero = data?.choices?.[0]?.message?.content;
    if (!parsed && typeof testoLibero === "string" && testoLibero.trim()) {
      return json({ risposta: testoLibero.trim(), azioni: [] });
    }
    if (!parsed || typeof parsed.risposta !== "string") return json({ error: "Risposta dell'assistente non valida" }, 502);

    return json({
      risposta: parsed.risposta.trim(),
      azioni: Array.isArray(parsed.azioni) ? parsed.azioni.slice(0, 8) : [],
      oggi: cal.oggi,
    });
  } catch (e) {
    console.error("chat-cliente error", e);
    return json({ error: "Errore dell'assistente" }, 500);
  }
});
