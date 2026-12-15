-- Documenti da email · simulazione sullo storico e correzione reversibile
--
-- Da eseguire nell'editor SQL del progetto (Lovable → Cloud → Database),
-- DOPO le migrazioni 0057 e 0058. La PARTE 1 legge soltanto. La PARTE 2 scrive
-- solo dopo aver salvato una copia dei valori originali; la PARTE 3 la annulla.
-- Ripetibile: rieseguire la parte 1 dopo la 2 deve dare "ambigui_risolvibili" = 0.

-- ═══ PARTE 1 · Simulazione (sola lettura) ═══════════════════════════════════
-- Ogni documento arrivato per email (tag 'da-email') finisce in una categoria:
--   corretto   cliente e mandante coerenti (con l'ordine, se collegato)
--   mancante   senza ordine e senza mandante, o senza cliente (listini, promo
--              e contratti esclusi): non compare in una delle due schede → da completare in Mail → Da verificare
--   duplicato  stesso file (SHA-256) già presente in un altro documento: nelle
--              schede compare una volta sola
--   ambiguo    collegato a un ordine, ma cliente o mandante letti dall'email
--              diversi da quelli dell'ordine (la scheda segue l'ordine)
--   onedrive   riferimento solo-OneDrive: non apribile dall'app (non email)
WITH email AS (
  SELECT d.id, d.tipo::text AS tipo, d.hash_sha256, d.customer_id, d.company_id, d.storage_path, d.created_at,
         o.id AS ordine_id, o.cliente_id AS o_cliente, o.azienda_id AS o_azienda
  FROM public.documenti d
  LEFT JOIN public.ordini o ON d.entita::text = 'ordine' AND o.id = d.entita_id AND o.deleted_at IS NULL
  WHERE d.deleted_at IS NULL AND 'da-email' = ANY (coalesce(d.tags, '{}'))
),
classificati AS (
  SELECT e.*,
    CASE
      WHEN e.storage_path LIKE 'onedrive://%' THEN 'onedrive'
      WHEN e.hash_sha256 IS NOT NULL AND EXISTS (
        SELECT 1 FROM email x WHERE x.hash_sha256 = e.hash_sha256 AND (x.created_at, x.id) < (e.created_at, e.id)) THEN 'duplicato'
      WHEN e.ordine_id IS NOT NULL AND (e.customer_id IS DISTINCT FROM e.o_cliente OR e.company_id IS DISTINCT FROM e.o_azienda) THEN 'ambiguo'
      WHEN e.ordine_id IS NULL AND (e.company_id IS NULL OR (e.customer_id IS NULL
        AND e.tipo NOT IN ('listino', 'promo', 'contratto', 'accordo_provv', 'estratto_provv'))) THEN 'mancante'
      ELSE 'corretto'
    END AS esito
  FROM email e
)
SELECT esito, count(*) AS documenti FROM classificati GROUP BY esito
UNION ALL
SELECT 'ambigui_risolvibili', count(*) FROM classificati WHERE esito = 'ambiguo'
ORDER BY 1;

-- Allegati email che esistono SOLO su OneDrive (devono essere 0 prima di scollegare):
SELECT count(*) AS email_solo_onedrive FROM public.documenti
WHERE deleted_at IS NULL AND storage_path LIKE 'onedrive://%'
  AND ('da-email' = ANY (coalesce(tags, '{}')) OR tipo::text = 'email');

-- Dettaglio dei documenti ambigui o mancanti (da rivedere a mano):
-- SELECT d.id, d.nome_file, d.numero_documento, d.customer_id, d.company_id, d.entita, d.entita_id
-- FROM public.documenti d WHERE ... (stesse condizioni della CTE sopra)

-- ═══ PARTE 2 · Correzione (ambigui → cliente e mandante dell'ordine) ═════════
-- Allinea customer_id / company_id del documento a quelli dell'ordine collegato.
-- Non tocca ordini, file, collegamenti manuali né i documenti senza ordine.
-- BEGIN;
-- CREATE TABLE IF NOT EXISTS public.documenti_email_correzioni (
--   documento_id uuid PRIMARY KEY, customer_id_prima uuid, company_id_prima uuid,
--   corretto_at timestamptz NOT NULL DEFAULT now());
-- ALTER TABLE public.documenti_email_correzioni ENABLE ROW LEVEL SECURITY;
-- INSERT INTO public.documenti_email_correzioni (documento_id, customer_id_prima, company_id_prima)
--   SELECT d.id, d.customer_id, d.company_id
--   FROM public.documenti d JOIN public.ordini o ON d.entita::text = 'ordine' AND o.id = d.entita_id AND o.deleted_at IS NULL
--   WHERE d.deleted_at IS NULL AND 'da-email' = ANY (coalesce(d.tags, '{}'))
--     AND (d.customer_id IS DISTINCT FROM o.cliente_id OR d.company_id IS DISTINCT FROM o.azienda_id)
--   ON CONFLICT (documento_id) DO NOTHING;
-- UPDATE public.documenti d SET customer_id = o.cliente_id, company_id = o.azienda_id
--   FROM public.ordini o, public.documenti_email_correzioni c
--   WHERE c.documento_id = d.id AND o.id = d.entita_id AND d.entita::text = 'ordine';
-- COMMIT;

-- ═══ PARTE 3 · Annulla la correzione ════════════════════════════════════════
-- BEGIN;
-- UPDATE public.documenti d SET customer_id = c.customer_id_prima, company_id = c.company_id_prima
--   FROM public.documenti_email_correzioni c WHERE c.documento_id = d.id;
-- DROP TABLE public.documenti_email_correzioni;
-- COMMIT;
