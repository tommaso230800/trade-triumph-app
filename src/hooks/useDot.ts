import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { KEY_ASSISTENTE } from "@/hooks/useAssistente";
import type { PropostaApp } from "@/lib/assistente";
import type { Modalita, Passo, Permessi } from "../../supabase/functions/_shared/assistenteTipi";
import { NOME_PREDEFINITO } from "@/lib/dot";

// Impostazioni, attività, automazioni e memoria di DOT (migrazione 0062).
// Finché la 0062 non è applicata le letture restituiscono "assente" e la chat
// continua a funzionare con i valori predefiniti.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as { from: (t: string) => any; rpc: (f: string, a?: unknown) => any };
const ASSENTE = new Set(["42P01", "PGRST205", "PGRST202", "42883", "PGRST204", "42703"]);
export class AggiornamentoMancante extends Error {}
const controlla = (error: { code?: string } | null, m: string) => {
  if (!error) return;
  if (ASSENTE.has(error.code ?? "")) throw new AggiornamentoMancante("Funzione disponibile dopo la pubblicazione dell'aggiornamento del database.");
  if (error.code === "42501") throw new Error("Operazione non autorizzata.");
  throw new Error(m);
};
const riprova = (n: number, e: Error) => !(e instanceof AggiornamentoMancante) && n < 1;

export type ImpostazioniDot = {
  nome: string;
  modalita: Modalita;
  permessi: Permessi;
  memoria_attiva: boolean;
  silenzio_dal: string | null;
  silenzio_al: string | null;
  max_notifiche_giorno: number;
  tetto_giorno: number | null;
  tetto_token_mese: number | null;
};
export const IMPOSTAZIONI_PREDEFINITE: ImpostazioniDot = { nome: NOME_PREDEFINITO, modalita: "operativa", permessi: {}, memoria_attiva: true, silenzio_dal: null, silenzio_al: null, max_notifiche_giorno: 6, tetto_giorno: null, tetto_token_mese: null };

export function useImpostazioniDot() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const chiave = [...KEY_ASSISTENTE, "impostazioni", user?.id];
  const q = useQuery<ImpostazioniDot>({
    queryKey: chiave,
    enabled: !!user?.id,
    staleTime: 60_000,
    retry: riprova,
    queryFn: async () => {
      const { data, error } = await db.from("assistente_impostazioni").select("*").eq("user_id", user!.id).maybeSingle();
      controlla(error, "Impostazioni dell'assistente non disponibili.");
      return { ...IMPOSTAZIONI_PREDEFINITE, ...(data ?? {}) };
    },
  });
  const salva = useMutation({
    mutationFn: async (campi: Partial<ImpostazioniDot>) => {
      const { error } = await db.from("assistente_impostazioni").upsert({ user_id: user!.id, ...campi }, { onConflict: "user_id" });
      controlla(error, "Impostazioni non salvate. Riprova.");
    },
    onMutate: async (campi) => {
      await qc.cancelQueries({ queryKey: chiave });
      const prima = qc.getQueryData<ImpostazioniDot>(chiave);
      qc.setQueryData(chiave, { ...(prima ?? IMPOSTAZIONI_PREDEFINITE), ...campi });
      return { prima };
    },
    onError: (_e, _c, x) => qc.setQueryData(chiave, x?.prima),
    onSettled: () => qc.invalidateQueries({ queryKey: chiave }),
  });
  return { ...q, impostazioni: q.data ?? IMPOSTAZIONI_PREDEFINITE, salva };
}

export type StatoAttivita = "in_attesa" | "in_esecuzione" | "completata" | "da_verificare" | "errore" | "annullata";
export type Attivita = {
  id: string; tipo: "chat" | "automazione"; titolo: string; stato: StatoAttivita; automazione: string | null; conversazione_id: string | null; passi: Passo[];
  tentativi: number; prossimo_tentativo: string; esito: { notifica?: string; testo?: string; fonti?: { etichetta: string; link: string | null }[] }; errore: string | null; created_at: string; iniziato_at: string | null; finito_at: string | null;
};
export function useAttivitaDot(attivo = true) {
  const { user } = useAuth();
  return useQuery<Attivita[]>({
    queryKey: [...KEY_ASSISTENTE, "attivita", user?.id],
    enabled: attivo && !!user?.id,
    retry: riprova,
    // Si aggiorna da sola solo finché c'è qualcosa in corso.
    refetchInterval: (q) => (q.state.data?.some((a) => a.stato === "in_esecuzione" || a.stato === "in_attesa") ? 5000 : false),
    queryFn: async () => {
      const { data, error } = await db.from("assistente_processi").select("id, tipo, titolo, stato, automazione, conversazione_id, passi, tentativi, prossimo_tentativo, esito, errore, created_at, iniziato_at, finito_at").order("created_at", { ascending: false }).limit(60);
      controlla(error, "Attività non disponibili.");
      return data ?? [];
    },
  });
}

export type AzioneRegistrata = { id: string; tipo: string; stato: string; dati: Record<string, unknown>; esito: Record<string, unknown> | null; errore: string | null; automatica?: boolean; created_at: string };
/** Registro delle operazioni eseguite o tentate: non cancellabile. */
export function useRegistroDot(attivo = true) {
  const { user } = useAuth();
  return useQuery<AzioneRegistrata[]>({
    queryKey: [...KEY_ASSISTENTE, "registro", user?.id],
    enabled: attivo && !!user?.id,
    retry: riprova,
    queryFn: async () => {
      const { data, error } = await db.from("assistente_azioni").select("*").order("created_at", { ascending: false }).limit(60);
      controlla(error, "Registro non disponibile.");
      return data ?? [];
    },
  });
}

export type InAttesaDiTe = { conversazione_id: string; created_at: string; proposta: PropostaApp };
/** Azioni proposte negli ultimi 14 giorni e non ancora confermate né scartate. */
export function useDaAutorizzare(attivo = true) {
  const { user } = useAuth();
  return useQuery<InAttesaDiTe[]>({
    queryKey: [...KEY_ASSISTENTE, "da-autorizzare", user?.id],
    enabled: attivo && !!user?.id,
    retry: riprova,
    queryFn: async () => {
      const { data, error } = await db.from("assistente_messaggi").select("conversazione_id, created_at, proposte").eq("ruolo", "assistente").gte("created_at", new Date(Date.now() - 14 * 86_400_000).toISOString()).order("created_at", { ascending: false }).limit(100);
      controlla(error, "Azioni in attesa non disponibili.");
      return ((data ?? []) as { conversazione_id: string; created_at: string; proposte: PropostaApp[] | null }[]).flatMap((m) =>
        (m.proposte ?? []).filter((p) => (p.stato === "proposta" || p.stato === "incerta") && p.tipo !== "conferma_invio").map((proposta) => ({ conversazione_id: m.conversazione_id, created_at: m.created_at, proposta })));
    },
  });
}

export const AUTOMAZIONI = [
  { tipo: "riepilogo", nome: "Riepilogo giornaliero", aiuto: "Mail, ordini, appuntamenti e scadenze della giornata" },
  { tipo: "mail_senza_risposta", nome: "Mail senza risposta", aiuto: "Avviso se restano mail di lavoro a cui rispondere" },
  { tipo: "conferme", nome: "Conferme da verificare", aiuto: "Conferme d'ordine da abbinare o con differenze" },
  { tipo: "clienti_fermi", nome: "Clienti da ricontattare", aiuto: "Clienti senza ordini da oltre 60 giorni e riordini in ritardo" },
] as const;
export type TipoAutomazione = (typeof AUTOMAZIONI)[number]["tipo"];
export const CONTENUTI_RIEPILOGO = [
  { id: "mail", nome: "Mail importanti e senza risposta" },
  { id: "conferme", nome: "Conferme e differenze" },
  { id: "ordini", nome: "Ordini nuovi, da inviare e da verificare" },
  { id: "agenda", nome: "Appuntamenti e promemoria" },
  { id: "scadenze", nome: "Fatture scadute" },
  { id: "clienti", nome: "Clienti fermi e riordini" },
] as const;
export type Automazione = { tipo: TipoAutomazione; attiva: boolean; ora: string; giorni: number[]; opzioni: { escludi?: string[] } };
/** Predefinite del server: il riepilogo delle 8 è attivo, le altre si accendono da qui. */
const predefinita = (tipo: TipoAutomazione): Automazione => ({ tipo, attiva: tipo === "riepilogo", ora: "08:00", giorni: [1, 2, 3, 4, 5, 6, 7], opzioni: {} });

export function useAutomazioniDot(attivo = true) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const chiave = [...KEY_ASSISTENTE, "automazioni", user?.id];
  const q = useQuery<Automazione[]>({
    queryKey: chiave,
    enabled: attivo && !!user?.id,
    retry: riprova,
    queryFn: async () => {
      const { data, error } = await db.from("assistente_automazioni").select("tipo, attiva, ora, giorni, opzioni");
      controlla(error, "Automazioni non disponibili.");
      return AUTOMAZIONI.map((a) => ({ ...predefinita(a.tipo), ...((data ?? []) as Automazione[]).find((x) => x.tipo === a.tipo) })).map((a) => ({ ...a, ora: a.ora.slice(0, 5) }));
    },
  });
  const salva = useMutation({
    mutationFn: async (a: Automazione) => {
      const { error } = await db.from("assistente_automazioni").upsert({ user_id: user!.id, tipo: a.tipo, attiva: a.attiva, ora: a.ora, giorni: a.giorni, opzioni: a.opzioni }, { onConflict: "user_id,tipo" });
      controlla(error, "Automazione non salvata. Riprova.");
    },
    onMutate: (a) => {
      const prima = qc.getQueryData<Automazione[]>(chiave);
      qc.setQueryData<Automazione[]>(chiave, (l) => l?.map((x) => (x.tipo === a.tipo ? a : x)));
      return { prima };
    },
    onError: (_e, _a, x) => qc.setQueryData(chiave, x?.prima),
    onSettled: () => qc.invalidateQueries({ queryKey: chiave }),
  });
  return { ...q, salva };
}

export type Memoria = { id: string; user_id: string; tipo: string; testo: string; attiva: boolean; ambito: "personale" | "commerciale" | "conversazione"; origine: "chat" | "manuale"; condivisa: boolean; created_at: string; updated_at: string };
export function useMemorieDot(attivo = true) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const chiave = [...KEY_ASSISTENTE, "memoria", user?.id];
  const aggiorna = () => qc.invalidateQueries({ queryKey: chiave });
  const q = useQuery<Memoria[]>({
    queryKey: chiave,
    enabled: attivo && !!user?.id,
    retry: riprova,
    queryFn: async () => {
      const { data, error } = await db.from("assistente_memoria").select("id, user_id, tipo, testo, attiva, ambito, origine, condivisa, created_at, updated_at").order("updated_at", { ascending: false }).limit(200);
      controlla(error, "Memoria non disponibile.");
      return data ?? [];
    },
  });
  const salva = useMutation({
    mutationFn: async (m: Partial<Memoria> & { testo?: string }) => {
      const { id, ...campi } = m;
      const { error } = id
        ? await db.from("assistente_memoria").update(campi).eq("id", id).eq("user_id", user!.id)
        : await db.from("assistente_memoria").insert({ user_id: user!.id, tipo: "fatto", origine: "manuale", ambito: "personale", ...campi });
      controlla(error, "Memoria non salvata. Riprova.");
    },
    onSettled: aggiorna,
  });
  const cancella = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from("assistente_memoria").delete().eq("id", id).eq("user_id", user!.id);
      controlla(error, "Memoria non cancellata. Riprova.");
    },
    onSettled: aggiorna,
  });
  return { ...q, salva, cancella, mioId: user?.id };
}

export type UsoDot = { oggi: number; richieste_mese: number; chiamate_mese: number; token_ingresso: number | null; token_uscita: number | null; richieste_misurate: number; costo: number | null; tempo_medio_ms: number | null };
export function useUsoDot(attivo = true) {
  const { user } = useAuth();
  return useQuery<UsoDot>({
    queryKey: [...KEY_ASSISTENTE, "uso", user?.id],
    enabled: attivo && !!user?.id,
    retry: riprova,
    queryFn: async () => {
      const { data, error } = await db.rpc("assistente_uso");
      controlla(error, "Consumo non disponibile.");
      return data;
    },
  });
}

/** Nome del record aperto nella pagina, per l'etichetta "Stai parlando di…". */
export function useNomePagina(p: { tipo: string; id: string } | null) {
  const { user } = useAuth();
  return useQuery<string | null>({
    queryKey: [...KEY_ASSISTENTE, "pagina", p?.tipo, p?.id, user?.id],
    enabled: !!p && !!user?.id && p.tipo !== "mail",
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await db.from(p!.tipo === "ordine" ? "ordini" : p!.tipo === "cliente" ? "clienti" : "aziende").select(p!.tipo === "ordine" ? "codice" : "nome").eq("id", p!.id).maybeSingle();
      return data ? (p!.tipo === "ordine" ? `Ordine ${data.codice ?? ""}`.trim() : data.nome) : null;
    },
  });
}
