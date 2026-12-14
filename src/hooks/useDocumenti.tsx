import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { spreadsheetText, wordText, isWordFile } from "@/lib/documentText";

export type DocumentoTipo =
  | "ordine_originale"
  | "conferma_ordine"
  | "fattura"
  | "nota_credito"
  | "contratto"
  | "listino"
  | "accordo_provv"
  | "promo"
  | "email"
  | "estratto_provv"
  | "altro";

export type DocumentoEntita =
  | "ordine"
  | "cliente"
  | "azienda"
  | "provvigione"
  | "segnalazione"
  | "generico";

export type Documento = {
  id: string;
  user_id: string;
  entita: DocumentoEntita;
  entita_id: string | null;
  tipo: DocumentoTipo;
  nome_file: string;
  storage_path: string;
  mime_type: string | null;
  dimensione: number | null;
  hash_sha256: string | null;
  tags: string[] | null;
  note: string | null;
  classificazione_ai: any | null;
  suggerimenti_ai: any | null;
  verificato: boolean;
  created_at: string;
  updated_at: string;
  company_id: string | null;
  customer_id: string | null;
  reference_year: number | null;
  category: string | null;
  valid_from: string | null;
  valid_until: string | null;
  proposal_id: string | null;
  proposal_version: number | null;
  association_status: "automatic"|"manual"|"review";
  association_details: any;
  titolo: string | null;
  riepilogo: string | null;
  data_documento: string | null;
  numero_documento: string | null;
  keywords: string[] | null;
  testo_estratto: string | null;
  stato_elaborazione: "in_elaborazione"|"archiviato"|"da_verificare"|"errore";
  errore_elaborazione: string | null;
  versione_di: string | null;
  onedrive_item_id: string | null;
  onedrive_drive_id: string | null;
  onedrive_web_url: string | null;
  onedrive_etag: string | null;
  onedrive_modified_at: string | null;
  sync_stato: "locale"|"sincronizzato"|"solo_riferimento"|"conflitto"|"eliminato_remoto";
  sync_origine: "lovable"|"onedrive"|null;
};

export const STATO_LABEL: Record<Documento["stato_elaborazione"], string> = {
  in_elaborazione: "In elaborazione",
  archiviato: "Archiviato",
  da_verificare: "Da verificare",
  errore: "Errore",
};

export const CATEGORIE_DOCUMENTO = [
  "Ordini e proforme",
  "Listini",
  "Promozioni e canvass",
  "Proposte commerciali",
  "Volantini e locandine",
  "Cataloghi e schede prodotto",
  "Contratti e condizioni commerciali",
  "Fatture e note di credito",
  "Altri documenti",
] as const;

export const TIPO_TO_CATEGORIA: Record<string, string> = {
  ordine_originale: "Ordini e proforme",
  conferma_ordine: "Ordini e proforme",
  listino: "Listini",
  promo: "Promozioni e canvass",
  contratto: "Contratti e condizioni commerciali",
  accordo_provv: "Contratti e condizioni commerciali",
  fattura: "Fatture e note di credito",
  nota_credito: "Fatture e note di credito",
};

export type DocumentoAziendaLink = { id: string; documento_id: string; azienda_id: string; ruolo: string };

export function useDocumentiAziende() {
  return useQuery({
    queryKey: ["documenti_aziende"],
    queryFn: async () => {
      const { data, error } = await supabase.from("documenti_aziende").select("id,documento_id,azienda_id,ruolo");
      if (error) throw error;
      return (data ?? []) as DocumentoAziendaLink[];
    },
  });
}

export const TIPO_LABEL: Record<DocumentoTipo, string> = {
  ordine_originale: "Ordine originale",
  conferma_ordine: "Conferma d'ordine",
  fattura: "Fattura",
  nota_credito: "Nota di credito",
  contratto: "Contratto",
  listino: "Listino",
  accordo_provv: "Accordo provvigionale",
  promo: "Promozione",
  email: "Email",
  estratto_provv: "Estratto provvigioni",
  altro: "Altro",
};

export function useDocumenti(entita?: DocumentoEntita, entita_id?: string | null) {
  return useQuery({
    queryKey: ["documenti", entita, entita_id],
    queryFn: async () => {
      const all: Documento[] = [];
      for (let from=0;;from+=1000) {
        // I riferimenti solo-OneDrive (onedrive://) restano nel database ma non si mostrano: OneDrive non è più collegato.
        let q = supabase.from("documenti").select("*").is("deleted_at", null).not("storage_path", "like", "onedrive://%").order("created_at", { ascending: false }).order('id').range(from,from+999);
        if(entita_id && entita === 'azienda') q=q.or(`company_id.eq.${entita_id},and(entita.eq.azienda,entita_id.eq.${entita_id})`);
        else if(entita_id && entita === 'cliente') q=q.or(`customer_id.eq.${entita_id},and(entita.eq.cliente,entita_id.eq.${entita_id})`);
        else {if(entita)q=q.eq('entita',entita);if(entita_id)q=q.eq('entita_id',entita_id);}
        const {data,error}=await q;if(error)throw error;all.push(...(data || []) as Documento[]);if(!data || data.length<1000)return all;
      }
    },
  });
}

async function sha256Hex(file: File): Promise<string | null> {
  try {
    const buf = await file.arrayBuffer();
    const hash = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}

export function useUploadDocumento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      file: File;
      entita: DocumentoEntita;
      entita_id?: string | null;
      tipo?: DocumentoTipo;
      note?: string;
      tags?: string[];
      autoClassify?: boolean;
      company_id?: string | null;
      customer_id?: string | null;
      reference_year?: number | null;
      category?: string | null;
      valid_from?: string | null;
      valid_until?: string | null;
      proposal_id?: string | null;
      proposal_version?: number | null;
      generated?:boolean;
    }) => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Non autenticato");

      const hash = await sha256Hex(input.file);
      if(hash&&!input.generated){const {data:existing,error}=await supabase.from('documenti').select('*').eq('hash_sha256',hash).is('deleted_at',null).limit(1).maybeSingle();if(error)throw error;if(existing){toast.info('File già presente: conservato un solo documento con i suoi collegamenti.');return existing as Documento;}}
      const safeName = input.file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${user.id}/${input.entita}/${crypto.randomUUID()}-${safeName}`;

      const { error: upErr } = await supabase.storage
        .from("documenti")
        .upload(path, input.file, { contentType: input.file.type, upsert: false });
      if (upErr) throw upErr;

      const willClassify = input.autoClassify !== false;
      const { data: row, error: insErr } = await supabase
        .from("documenti")
        .insert({
          association_status: input.generated?'automatic':input.autoClassify===false || input.entita_id || input.company_id || input.customer_id ? "manual" : "review",
          stato_elaborazione: willClassify ? "in_elaborazione" : "archiviato",
          user_id: user.id,
          entita: input.entita,
          entita_id: input.entita_id ?? null,
          tipo: input.tipo ?? "altro",
          nome_file: input.file.name,
          storage_path: path,
          mime_type: input.file.type || null,
          dimensione: input.file.size,
          hash_sha256: hash,
          tags: input.tags ?? [],
          note: input.note ?? null,
          company_id: input.company_id ?? (input.entita === 'azienda' ? input.entita_id : null),
          customer_id: input.customer_id ?? (input.entita === 'cliente' ? input.entita_id : null),
          reference_year: input.reference_year ?? null,
          category: input.category ?? null,
          valid_from: input.valid_from ?? null,
          valid_until: input.valid_until ?? null,
          proposal_id: input.proposal_id ?? null,
          proposal_version: input.proposal_version ?? null,
        })
        .select()
        .single();
      if (insErr) { await supabase.storage.from('documenti').remove([path]); throw insErr; }

      // Auto-classifica in background (best-effort)
      if (willClassify) {
        let text: string | undefined;
        if (/\.(xlsx?|xlsm|csv)$/i.test(input.file.name)) text = await spreadsheetText(input.file).catch(() => "");
        else if (isWordFile(input.file.name)) text = await wordText(input.file).catch(() => "");
        else if (/\.pdf$/i.test(input.file.name) || input.file.type === "application/pdf") {
          const { readPdfText } = await import("@/lib/pdfDocumentText");
          text = await readPdfText(input.file).catch(() => "");
        }
        const {error:analysisError}=await supabase.functions.invoke("classify-document", { body: { documento_id: row.id, text } });
        if(analysisError)toast.warning("File salvato; associazioni da verificare.");
      }
      return row as Documento;
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["documenti"] });
      toast.success(`Documento "${v.file.name}" caricato`);
    },
    onError: () => toast.error("Caricamento non riuscito. Riprova."),
  });
}

export function useUpdateDocumento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Documento> & { id: string }) => {
      const { error } = await supabase.from("documenti").update(updates).eq("id", id);
      if (error) throw error;
      // Manual corrections become verified aliases that improve future recognition.
      if (updates.association_status === "manual" && updates.company_id && updates.association_details?.extracted_company?.name) {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const extracted = updates.association_details.extracted_company;
          await supabase.from("aziende_alias").upsert({
            user_id: user.id,
            azienda_id: updates.company_id,
            denominazione_alternativa: String(extracted.name).slice(0, 200),
            partita_iva: extracted.vat ? String(extracted.vat).slice(0, 20) : null,
            source: "correzione_manuale",
          }, { onConflict: "azienda_id,denominazione_alternativa" });
        }
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["documenti"] });
      toast.success("Documento aggiornato");
    },
    onError: (e: any) => toast.error("Errore: " + e.message),
  });
}

export function useDeleteDocumento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (doc: Documento) => {
      const { error } = await supabase.from("documenti").delete().eq("id", doc.id);
      if (error) throw error;
      // Soft deletion preserves the file for trash restoration and accepted-document history.
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["documenti"] });
      toast.success("Documento eliminato");
    },
    onError: (e: any) => toast.error("Errore: " + e.message),
  });
}

export async function getDocumentoSignedUrl(storage_path: string, _expiresIn = 60) {
  // OneDrive non è più collegato all'app: il file resta su OneDrive e si apre da lì.
  if (storage_path.startsWith('onedrive://')) {
    throw new Error("Questo file è conservato solo su OneDrive: aprilo da OneDrive.");
  }
  // Documenti archiviati dall'agente email su Railway: il servizio verifica che l'utente veda quel documento.
  if (storage_path.includes('/agente-email/')) {
    const { eFileAgente, scaricaFileAgente } = await import('@/lib/agenteEmail');
    if (eFileAgente(storage_path)) return URL.createObjectURL(await scaricaFileAgente(storage_path));
  }
  // Authenticated download enforces live Storage RLS on every access and never mints long-lived bearer URLs.
  const { data, error } = await supabase.storage
    .from("documenti")
    .download(storage_path);
  if (error || !data) throw error ?? new Error("File non disponibile");
  return URL.createObjectURL(data);
}
