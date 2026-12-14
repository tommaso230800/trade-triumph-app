-- 0058 · Documenti da email nelle schede cliente e azienda (sola lettura)
--
-- public.documenti_email_scheda(p_cliente, p_azienda, p_limite, p_offset):
-- documenti arrivati per email (tag 'da-email') di un cliente OPPURE di
-- un'azienda, già filtrati, deduplicati e paginati nel database.
--   · Documento collegato a un ordine (entita = 'ordine', ordine non eliminato):
--     cliente e azienda sono quelli DELL'ORDINE. Così una correzione manuale
--     (agente_email_sposta_documento, abbinamento da Mail) prevale sui campi
--     letti dall'email e il documento non compare più sulla scheda sbagliata.
--   · Documento senza ordine: customer_id / company_id del documento, più i
--     collegamenti multi-azienda di documenti_aziende. Compare quindi in
--     entrambe le schede finché l'ordine non c'è.
--   · Stesso file (stessa impronta SHA-256) una sola volta per scheda: si tiene
--     la copia collegata a un ordine, poi la più vecchia.
--   · I riferimenti solo-OneDrive (onedrive://) sono esclusi.
--   · stato: 'collegato' | 'da_verificare' | 'da_abbinare' | 'archiviato'.
--   · totale: numero complessivo di documenti (per la paginazione).
-- SECURITY INVOKER: valgono le regole di accesso (RLS) di documenti e ordini.
--
-- Ripristino: DROP FUNCTION IF EXISTS public.documenti_email_scheda(uuid, uuid, integer, integer);
--             DROP INDEX IF EXISTS public.documenti_customer_idx;

CREATE INDEX IF NOT EXISTS documenti_customer_idx ON public.documenti (customer_id) WHERE customer_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.documenti_email_scheda(
  p_cliente uuid DEFAULT NULL,
  p_azienda uuid DEFAULT NULL,
  p_limite integer DEFAULT 30,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  tipo text,
  numero_documento text,
  data_documento date,
  nome_file text,
  titolo text,
  storage_path text,
  mime_type text,
  stato text,
  versione_di uuid,
  created_at timestamptz,
  cliente_id uuid,
  cliente_nome text,
  azienda_id uuid,
  azienda_nome text,
  ordine_id uuid,
  ordine_codice text,
  totale bigint
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH email AS (
    SELECT d.*, o.id AS o_id, o.codice AS o_codice, o.cliente_id AS o_cliente, o.azienda_id AS o_azienda
    FROM public.documenti d
    LEFT JOIN public.ordini o ON d.entita::text = 'ordine' AND o.id = d.entita_id AND o.deleted_at IS NULL
    WHERE d.deleted_at IS NULL
      AND 'da-email' = ANY (coalesce(d.tags, '{}'))
      AND d.storage_path NOT LIKE 'onedrive://%'
      AND (p_cliente IS NOT NULL OR p_azienda IS NOT NULL)
  ),
  scheda AS (
    SELECT e.* FROM email e
    WHERE
      (p_cliente IS NULL OR (
        CASE WHEN e.o_id IS NOT NULL THEN e.o_cliente = p_cliente
             ELSE e.customer_id = p_cliente OR (e.entita::text = 'cliente' AND e.entita_id = p_cliente) END))
      AND
      (p_azienda IS NULL OR (
        CASE WHEN e.o_id IS NOT NULL THEN e.o_azienda = p_azienda
             ELSE e.company_id = p_azienda
               OR EXISTS (SELECT 1 FROM public.documenti_aziende da WHERE da.documento_id = e.id AND da.azienda_id = p_azienda) END))
  ),
  unici AS (
    SELECT DISTINCT ON (coalesce(s.hash_sha256, s.id::text)) s.*
    FROM scheda s
    ORDER BY coalesce(s.hash_sha256, s.id::text), (s.o_id IS NOT NULL) DESC, s.created_at, s.id
  )
  SELECT u.id, u.tipo::text, u.numero_documento, u.data_documento, u.nome_file, u.titolo, u.storage_path, u.mime_type,
    CASE
      WHEN u.o_id IS NOT NULL THEN 'collegato'
      WHEN u.stato_elaborazione::text = 'da_verificare' OR u.association_status::text = 'review' THEN 'da_verificare'
      WHEN u.tipo::text = 'conferma_ordine' THEN 'da_abbinare'
      ELSE 'archiviato'
    END,
    u.versione_di, u.created_at,
    coalesce(u.o_cliente, u.customer_id), c.nome,
    coalesce(u.o_azienda, u.company_id), a.nome,
    u.o_id, u.o_codice,
    count(*) OVER ()
  FROM unici u
  LEFT JOIN public.clienti c ON c.id = coalesce(u.o_cliente, u.customer_id)
  LEFT JOIN public.aziende a ON a.id = coalesce(u.o_azienda, u.company_id)
  ORDER BY coalesce(u.data_documento, u.created_at::date) DESC, u.created_at DESC, u.id
  LIMIT least(greatest(coalesce(p_limite, 30), 1), 100)
  OFFSET greatest(coalesce(p_offset, 0), 0);
$$;

REVOKE ALL ON FUNCTION public.documenti_email_scheda(uuid, uuid, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.documenti_email_scheda(uuid, uuid, integer, integer) TO authenticated;
