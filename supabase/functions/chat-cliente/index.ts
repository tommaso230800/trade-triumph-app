import { corsHeaders } from "../_shared/cors.ts";
import { requireUser } from "../_shared/requireUser.ts";
// Chat per cliente: l'agente scrive o detta, l'AI risponde e indica cosa
// salvare (promemoria, appuntamento, nota, resoconto visita, aggiornamento
// anagrafica). NESSUNA scrittura nel database: l'app controlla le azioni
// (src/lib/chatCliente.ts) e le salva con i permessi dell'utente.
// Le risposte sui numeri del cliente usano solo la SCHEDA mandata dall'app,
// costruita dai dati reali del CRM: niente dati inventati.

type Messaggio = { ruolo: "utente" | "assistente"; testo: string };

interface RequestBody {
  cliente?: { id?: string; nome?: string };
  scheda?: string;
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
Compiti:
1. Capire se il messaggio contiene cose da salvare e restituirle in "azioni":
   - "promemoria": una cosa da fare o ricordare (richiamare, mandare listino, passare a ritirare…). Serve una data; se l'agente non la dice e la cosa non è urgente, usa il primo giorno lavorativo utile e scrivilo nella risposta.
   - "appuntamento": un incontro fissato con il cliente con giorno (e se detta, ora e luogo).
   - "nota": un'informazione stabile sul cliente (titolare, preferenze, obiezioni, abitudini di pagamento, prodotti che vuole provare). Categoria: payment (pagamenti), objections (obiezioni), preferences (preferenze/gusti/prodotti), general (altro).
   - "visita": SOLO se l'agente racconta una visita fatta (es. "passato oggi", "visitato stamattina"): data, esito, note, eventuali azioni future.
   - "aggiorna_cliente": un nuovo recapito o dato anagrafico detto esplicitamente (telefono, email, pec, indirizzo, cap, citta, provincia, partita_iva, codice_sdi). Verrà confermato dall'agente, non salvato da solo.
   Un messaggio può contenere più azioni. Se non c'è niente da salvare, "azioni" è vuoto.
   Non creare azioni da domande ("com'è messo?") né ripetere azioni già salvate nei messaggi precedenti.
2. Rispondere in "risposta": italiano, breve (1-3 frasi), tono da collega, senza saluti né emoji.
   Se hai salvato qualcosa, conferma in poche parole cosa e quando (l'app mostra comunque le schede con Annulla).
   Se ti chiedono dati del cliente (fatturato, ultimo ordine, riordino, promemoria…) usa SOLO la SCHEDA CLIENTE.
   Se un dato non è nella scheda, rispondi che non è disponibile (N/D). Non inventare MAI numeri, date, ordini o prodotti.
   Non creare ordini: se l'agente vuole fare un ordine, digli di usare "Nuovo ordine" nella scheda cliente.
Date: formato YYYY-MM-DD, usa il CALENDARIO fornito per risolvere "giovedì", "domani", "la settimana prossima" (= lunedì prossimo). Ore: HH:MM 24h.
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
              tipo: { type: "string", enum: ["promemoria", "appuntamento", "nota", "visita", "aggiorna_cliente"] },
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

SCHEDA CLIENTE (dati reali del CRM, unica fonte per i numeri):
${(body.scheda ?? "").slice(0, 6000) || "(nessun dato)"}`;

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
