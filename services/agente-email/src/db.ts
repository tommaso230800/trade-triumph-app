// Stato dell'agente nel PostgreSQL di Railway (schema "agente"): cursori per
// casella, messaggi ricevuti con lease e tentativi, allegati, azioni (outbox
// verso il CRM) e impostazioni. Il CRM resta la fonte di ordini/promemoria.

import postgres from "postgres";
import { config } from "./config.ts";

export const sql = postgres(config.databaseUrl, {
  max: 6,
  idle_timeout: 30,
  connect_timeout: 15,
  onnotice: () => {},
  types: { bigint: postgres.BigInt },
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Tx = postgres.TransactionSql<any>;

const SCHEMA = `
CREATE SCHEMA IF NOT EXISTS agente;

CREATE TABLE IF NOT EXISTS agente.impostazioni (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  titolare_id uuid,
  crm_token text,
  collegato_at timestamptz,
  in_pausa boolean NOT NULL DEFAULT true,
  modalita_prova boolean NOT NULL DEFAULT true,
  ora_richiamo text NOT NULL DEFAULT '09:00' CHECK (ora_richiamo ~ '^[0-2][0-9]:[0-5][0-9]$'),
  anticipo_giorni int NOT NULL DEFAULT 0 CHECK (anticipo_giorni BETWEEN 0 AND 14),
  aggiornato_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO agente.impostazioni (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS agente.caselle (
  indirizzo text PRIMARY KEY,
  attiva boolean NOT NULL DEFAULT false,
  uidvalidity bigint,
  ultimo_uid bigint NOT NULL DEFAULT 0,
  lettura_dal timestamptz,
  stato text NOT NULL DEFAULT 'non_collegata',
  ultimo_ok timestamptz,
  ultimo_errore text,
  ultimo_errore_at timestamptz,
  prossima_esecuzione timestamptz,
  aggiornato_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agente.file (
  sha256 text PRIMARY KEY,
  mime text NOT NULL,
  dimensione int NOT NULL,
  contenuto bytea NOT NULL,
  creato_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agente.messaggi (
  id bigserial PRIMARY KEY,
  casella text NOT NULL,
  uidvalidity bigint NOT NULL,
  uid bigint NOT NULL,
  message_id text NOT NULL,
  ricevuta timestamptz NOT NULL,
  mittente text,
  oggetto text,
  raw_sha text REFERENCES agente.file(sha256),
  stato text NOT NULL DEFAULT 'in_coda'
    CHECK (stato IN ('in_coda','in_lavoro','fatto','errore','duplicato','scartato')),
  categoria text,
  tentativi int NOT NULL DEFAULT 0,
  prossimo_tentativo timestamptz NOT NULL DEFAULT now(),
  lease_fino timestamptz,
  analisi jsonb,
  correzioni jsonb NOT NULL DEFAULT '{}'::jsonb,
  duplicato_di bigint REFERENCES agente.messaggi(id) ON DELETE SET NULL,
  lotto text,
  errore text,
  creato_at timestamptz NOT NULL DEFAULT now(),
  aggiornato_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (casella, uidvalidity, uid)
);
CREATE INDEX IF NOT EXISTS messaggi_coda ON agente.messaggi (prossimo_tentativo) WHERE stato IN ('in_coda','in_lavoro','errore');
CREATE INDEX IF NOT EXISTS messaggi_mid ON agente.messaggi (message_id);
CREATE INDEX IF NOT EXISTS messaggi_lotto ON agente.messaggi (lotto) WHERE lotto IS NOT NULL;

CREATE TABLE IF NOT EXISTS agente.azioni (
  chiave text PRIMARY KEY,
  messaggio_id bigint NOT NULL REFERENCES agente.messaggi(id) ON DELETE CASCADE,
  tipo text NOT NULL,
  titolo text NOT NULL,
  dove text,
  stato text NOT NULL DEFAULT 'da_applicare'
    CHECK (stato IN ('da_applicare','applicata','in_coda','simulata','scartata','errore')),
  da_verificare text,
  correggibile text[] NOT NULL DEFAULT '{}',
  candidati jsonb,
  payload jsonb,
  allegato_sha text,
  risultato jsonb,
  lotto text,
  tentativi int NOT NULL DEFAULT 0,
  errore text,
  creato_at timestamptz NOT NULL DEFAULT now(),
  applicata_at timestamptz
);
CREATE INDEX IF NOT EXISTS azioni_stato ON agente.azioni (stato);
CREATE INDEX IF NOT EXISTS azioni_messaggio ON agente.azioni (messaggio_id);

-- Righe del documento che il bot non ha saputo abbinare a un prodotto: le sceglie Tommaso.
ALTER TABLE agente.azioni ADD COLUMN IF NOT EXISTS abbinare jsonb;

-- Abbinamenti scelti a mano: "testo della mandante" → prodotto del catalogo AMG.
-- Valgono per tutte le mail successive della stessa mandante.
CREATE TABLE IF NOT EXISTS agente.abbinamenti (
  azienda_id uuid NOT NULL,
  testo text NOT NULL,
  prodotto_id uuid NOT NULL,
  originale text,
  creato_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (azienda_id, testo)
);
-- prodotto_id vuoto = "non è un prodotto" (bancale, contrassegno…): la riga si salta.
ALTER TABLE agente.abbinamenti ALTER COLUMN prodotto_id DROP NOT NULL;

-- Riferimenti esterni confermati (a mano o dal bot): numero di conferma della mandante e
-- riferimento del cliente → ordine CRM. Servono a riconoscere le comunicazioni successive.
CREATE TABLE IF NOT EXISTS agente.riferimenti (
  azienda_id uuid NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('conferma_mandante','rif_cliente')),
  valore text NOT NULL,
  ordine_id uuid NOT NULL,
  messaggio_id bigint,
  manuale boolean NOT NULL DEFAULT false,
  creato_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (azienda_id, tipo, valore)
);

-- Conferme in sospeso: impronta degli ordini compatibili all'ultimo controllo
-- (quando cambia, la conferma si rielabora e l'abbinamento si ripropone).
ALTER TABLE agente.messaggi ADD COLUMN IF NOT EXISTS impronta_ordini text;
ALTER TABLE agente.messaggi ADD COLUMN IF NOT EXISTS controllo_ordini_at timestamptz;
-- Differenze o avvisi già visti da Tommaso: escono da "Da verificare".
ALTER TABLE agente.azioni ADD COLUMN IF NOT EXISTS visto_at timestamptz;

-- Risposte dell'AI (facoltativa) per contenuto: una rielaborazione non richiama il modello.
CREATE TABLE IF NOT EXISTS agente.ai_cache (
  impronta text PRIMARY KEY,
  modello text NOT NULL,
  risposta jsonb NOT NULL,
  creato_at timestamptz NOT NULL DEFAULT now()
);

-- Assistente AMG: testo per la ricerca (mai per posta personale o pubblicità), tipo della
-- comunicazione, richiesta di risposta e risposta inviata dall'assistente.
ALTER TABLE agente.messaggi ADD COLUMN IF NOT EXISTS testo_ricerca text;
ALTER TABLE agente.messaggi ADD COLUMN IF NOT EXISTS etichette text[];
ALTER TABLE agente.messaggi ADD COLUMN IF NOT EXISTS da_rispondere boolean;
ALTER TABLE agente.messaggi ADD COLUMN IF NOT EXISTS risposto_at timestamptz;
ALTER TABLE agente.messaggi ADD COLUMN IF NOT EXISTS risposta_id text;
-- Riepilogo giornaliero dell'assistente: ultimo giorno (Europe/Rome) già inviato.
ALTER TABLE agente.impostazioni ADD COLUMN IF NOT EXISTS riepilogo_ultimo date;

CREATE TABLE IF NOT EXISTS agente.esecuzioni (
  id bigserial PRIMARY KEY,
  casella text NOT NULL,
  iniziata timestamptz NOT NULL DEFAULT now(),
  finita timestamptz,
  nuovi int NOT NULL DEFAULT 0,
  errore text
);
`;

export async function preparaDb() {
  await sql.begin(async (tx) => {
    // Due istanze che partono insieme (deploy sovrapposti) non creano lo schema due volte.
    await tx`select pg_advisory_xact_lock(hashtext('agente-email:schema'))`;
    await tx.unsafe(SCHEMA);
    for (const c of config.caselle) {
      await tx`insert into agente.caselle (indirizzo) values (${c.indirizzo}) on conflict do nothing`;
    }
  });
}

export type Impostazioni = {
  titolare_id: string | null;
  crm_token: string | null;
  collegato_at: Date | null;
  in_pausa: boolean;
  modalita_prova: boolean;
  ora_richiamo: string;
  anticipo_giorni: number;
};

export async function impostazioni(): Promise<Impostazioni> {
  const [r] = await sql<Impostazioni[]>`select titolare_id, crm_token, collegato_at, in_pausa, modalita_prova, ora_richiamo, anticipo_giorni from agente.impostazioni where id = 1`;
  return r;
}

export async function salvaFile(tx: Tx, sha: string, mime: string, contenuto: Buffer) {
  await tx`insert into agente.file (sha256, mime, dimensione, contenuto) values (${sha}, ${mime}, ${contenuto.length}, ${contenuto}) on conflict (sha256) do nothing`;
}

export async function leggiFile(sha: string): Promise<{ mime: string; contenuto: Buffer } | null> {
  const [r] = await sql<{ mime: string; contenuto: Buffer }[]>`select mime, contenuto from agente.file where sha256 = ${sha}`;
  return r ?? null;
}
