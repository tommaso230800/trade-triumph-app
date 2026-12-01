import { corsHeaders } from "../_shared/cors.ts";
import { requireUser } from "../_shared/requireUser.ts";

/**
 * Legge le statistiche di vendita che un'azienda fornisce (PDF o Excel) ed
 * estrae, per ogni cliente, il fatturato progressivo fino a una data.
 * Non scrive nulla: restituisce i dati all'app, dove l'utente li rivede,
 * abbina i clienti e decide cosa salvare. Nessun ordine viene creato.
 */

const SYSTEM_PROMPT = `Sei un assistente che legge statistiche di vendita italiane fornite da un'azienda fornitrice (Food & Beverage) al suo agente di commercio.
Il documento elenca i CLIENTI dell'agente con il FATTURATO (venduto, imponibile, valore) che ciascuno ha sviluppato con l'azienda in un periodo.

Estrai SOLO dati presenti nel documento. Non inventare clienti, importi o date.

Restituisci JSON RIGOROSO in questa forma:
{
  "periodo_dal": "YYYY-MM-DD" | null,   // inizio del periodo a cui si riferiscono i fatturati (es. 1 gennaio), se indicato
  "periodo_al": "YYYY-MM-DD" | null,    // data a cui i dati sono aggiornati ("al", "fino al", "aggiornato al", data di stampa se è l'unica)
  "valuta_imponibile": true,             // true se gli importi sono imponibili (senza IVA)
  "righe": [
    {
      "cliente_nome": "...",             // ragione sociale / insegna come scritta
      "citta": "..." | null,
      "partita_iva": "..." | null,
      "codice_cliente": "..." | null,    // codice cliente dell'azienda, se c'è
      "fatturato": 0,                    // fatturato PROGRESSIVO del periodo corrente, in euro, numero
      "fatturato_anno_precedente": 0 | null  // se il documento riporta anche lo stesso periodo dell'anno prima
    }
  ],
  "note": "..." | null                   // dubbi o avvisi utili alla revisione (es. colonne ambigue)
}

REGOLE:
- Numeri come number (12450.8, non "12.450,80 €").
- Se ci sono più colonne di importo, usa quella del periodo corrente/progressivo; il periodo precedente va in fatturato_anno_precedente.
- Se ci sono importi per mese, somma i mesi del periodo corrente nel campo fatturato.
- Se lo stesso cliente compare su più righe (es. più punti vendita o più linee prodotto), restituisci UNA riga con la somma.
- NON includere righe di totale, subtotale, intestazioni, agenti, zone o categorie prodotto.
- Ignora clienti con fatturato 0 solo se non hanno nemmeno fatturato_anno_precedente.
- Restituisci SOLO il JSON, senza testo prima o dopo.`;

type Body = { pdfBase64?: string; sheetText?: string; aziendaNome?: string };

async function callAI(body: Body, apiKey: string): Promise<Response> {
  const intro = `Statistiche dell'azienda${body.aziendaNome ? ` "${body.aziendaNome}"` : ""}. Estrai i fatturati per cliente.`;
  const content = body.pdfBase64
    ? [
        { type: "text", text: intro },
        { type: "image_url", image_url: { url: `data:application/pdf;base64,${body.pdfBase64}` } },
      ]
    : `${intro}\n\nContenuto del file Excel (fogli in CSV, separatore |):\n\n${body.sheetText}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content },
          ],
        }),
      });
      if (res.ok || res.status === 429 || res.status === 402 || res.status < 500 || attempt === 3) return res;
    } catch (e) {
      if (attempt === 3) throw e;
    }
    await new Promise((r) => setTimeout(r, attempt * 2000));
  }
  throw new Error("Tutti i tentativi falliti");
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const auth = await requireUser(req, corsHeaders);
  if (auth instanceof Response) return auth;

  try {
    const body = (await req.json()) as Body;
    if (!body.pdfBase64 && !body.sheetText?.trim()) return json({ error: "Allega un PDF o un file Excel." }, 400);
    if (body.sheetText && body.sheetText.length > 400_000) return json({ error: "File troppo grande: dividi le statistiche in più file." }, 413);
    const apiKey = Deno.env.get("LOVABLE_API_KEY");
    if (!apiKey) return json({ error: "Servizio AI non configurato." }, 500);

    const res = await callAI(body, apiKey);
    if (!res.ok) {
      if (res.status === 429) return json({ error: "Troppe richieste all'AI: riprova tra poco." }, 429);
      if (res.status === 402) return json({ error: "Crediti AI esauriti nel workspace." }, 402);
      console.error("AI gateway error:", res.status, await res.text());
      return json({ error: "Servizio AI temporaneamente non disponibile. Riprova." }, 503);
    }
    const ai = await res.json();
    let text: string = ai.choices?.[0]?.message?.content ?? "";
    if (!text) return json({ error: "L'AI non ha restituito dati." }, 502);
    text = text.replace(/```json\s*/g, "").replace(/```/g, "").trim();
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    let data: unknown;
    try {
      data = JSON.parse(start >= 0 && end > start ? text.slice(start, end + 1) : text);
    } catch {
      console.error("JSON non valido dall'AI:", text.slice(0, 500));
      return json({ error: "Non sono riuscito a leggere le statistiche. Prova con un altro formato o inseriscile a mano." }, 422);
    }
    return json({ success: true, data });
  } catch (e) {
    console.error("parse-statistiche:", e);
    return json({ error: "Lettura del file non riuscita. Riprova." }, 500);
  }
});
