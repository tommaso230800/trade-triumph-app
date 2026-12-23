-- Verifica della migrazione 0062 su un database di PROVA (tutto si annulla: ROLLBACK).
-- Uso: psql -v ON_ERROR_STOP=1 -v a=<uuid titolare> -v b=<uuid collega> -f docs/dot-assistente/verifica-0062.sql
\set QUIET on
\pset format unaligned
\pset tuples_only on
BEGIN;
SELECT set_config('prova.a', :'a', true), set_config('prova.b', :'b', true) \gset _
CREATE FUNCTION pg_temp.come(u text) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', u, true), set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true) $$;
CREATE FUNCTION pg_temp.atteso(ok boolean, cosa text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'NON SUPERATO: %', cosa; END IF; RETURN 'ok  ' || cosa; END $$;
-- Vero se l'istruzione viene rifiutata.
CREATE FUNCTION pg_temp.rifiuta(q text) RETURNS boolean LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN false; EXCEPTION WHEN OTHERS THEN RETURN true; END $$;
UPDATE public.agente_email_collegamento SET revocato_at = now();
INSERT INTO public.agente_email_collegamento (user_id, token_hash) VALUES (:'a', encode(digest(repeat('t', 48), 'sha256'), 'hex')) ON CONFLICT (user_id) DO UPDATE SET token_hash = excluded.token_hash, revocato_at = NULL;
DELETE FROM public.assistente_automazioni; DELETE FROM public.assistente_processi; DELETE FROM public.assistente_impostazioni;
SELECT id AS cliente FROM public.clienti WHERE deleted_at IS NULL LIMIT 1 \gset

SET LOCAL ROLE authenticated;
SELECT pg_temp.come(:'a') \gset _
SELECT pg_temp.atteso(public.assistente_permesso('note') = 'conferma', 'permesso predefinito: conferma');
-- Operazioni atomiche e idempotenti
SELECT public.assistente_esegui('f0000000-0000-4000-8000-000000000001', NULL, 'nota', jsonb_build_object('cliente_id', :'cliente', 'testo', 'Nota di prova 0062')) \gset r1_
SELECT public.assistente_esegui('f0000000-0000-4000-8000-000000000001', NULL, 'nota', jsonb_build_object('cliente_id', :'cliente', 'testo', 'Nota di prova 0062')) \gset r2_
SELECT pg_temp.atteso((:'r1_assistente_esegui'::jsonb)->>'stato' = 'eseguita' AND (:'r2_assistente_esegui'::jsonb)->>'gia_eseguita' = 'true', 'stesso id: stessa operazione');
SELECT pg_temp.atteso((SELECT count(*) FROM public.client_notes WHERE note = 'Nota di prova 0062') = 1, 'doppia esecuzione: una sola nota');
SELECT public.assistente_esegui('f0000000-0000-4000-8000-000000000002', NULL, 'nota', '{"cliente_id":"00000000-0000-4000-8000-00000000dead","testo":"x y"}') \gset r3_
SELECT pg_temp.atteso((:'r3_assistente_esegui'::jsonb)->>'stato' = 'errore', 'cliente inesistente: errore registrato, nessun effetto');
SELECT pg_temp.atteso(pg_temp.rifiuta($$SELECT public.assistente_esegui(gen_random_uuid(), NULL, 'nota', '{}'::jsonb, true)$$), 'automatica senza autorizzazione: rifiutata');
SELECT pg_temp.atteso(pg_temp.rifiuta($$DELETE FROM public.assistente_azioni$$), 'registro operazioni non cancellabile');
-- Modalità
INSERT INTO public.assistente_impostazioni (user_id, modalita, permessi) VALUES (:'a', 'automatica', '{"note":"automatico","invio_email":"automatico","promemoria":"no"}');
SELECT pg_temp.atteso(public.assistente_permesso('note') = 'automatico', 'note automatiche se autorizzate');
SELECT pg_temp.atteso(public.assistente_permesso('invio_email') = 'conferma', 'email mai automatica, anche se richiesto');
-- Azione automatica: solo se proposta in chat da una risposta che non ha letto testi di terzi.
INSERT INTO public.assistente_conversazioni (id, user_id, titolo) VALUES ('77777777-0000-4000-8000-000000000001', :'a', 'prova');
INSERT INTO public.assistente_messaggi (conversazione_id, user_id, ruolo, testo, proposte, extra) VALUES
 ('77777777-0000-4000-8000-000000000001', :'a', 'assistente', 'x', '[{"id":"77777777-0000-4000-8000-0000000000a1","tipo":"nota","dati":{"testo":"da allegato"}}]', '{"esterno":true}'),
 ('77777777-0000-4000-8000-000000000001', :'a', 'assistente', 'x', '[{"id":"77777777-0000-4000-8000-0000000000a2","tipo":"nota","dati":{"testo":"chiesta in chat"}}]', '{"esterno":false}');
SELECT pg_temp.atteso(pg_temp.rifiuta($$SELECT public.assistente_esegui('77777777-0000-4000-8000-0000000000a1','77777777-0000-4000-8000-000000000001','nota','{"testo":"da allegato"}'::jsonb,true)$$), 'automatica dopo testi di terzi: rifiutata');
SELECT pg_temp.atteso(NOT pg_temp.rifiuta($$SELECT public.assistente_esegui('77777777-0000-4000-8000-0000000000a2','77777777-0000-4000-8000-000000000001','nota','{"testo":"chiesta in chat"}'::jsonb,true)$$), 'automatica chiesta in chat: ammessa');
SELECT pg_temp.atteso(pg_temp.rifiuta($$SELECT public.assistente_esegui(gen_random_uuid(),'77777777-0000-4000-8000-000000000001','nota','{"testo":"mai proposta"}'::jsonb,true)$$), 'automatica mai proposta: rifiutata');
SELECT pg_temp.atteso(pg_temp.rifiuta($$INSERT INTO public.assistente_azioni (id, user_id, tipo) VALUES (gen_random_uuid(), auth.uid(), 'promemoria')$$), 'permesso negato: operazione rifiutata dal server');
UPDATE public.assistente_impostazioni SET modalita = 'consultazione';
SELECT pg_temp.atteso(pg_temp.rifiuta($$INSERT INTO public.assistente_azioni (id, user_id, tipo) VALUES (gen_random_uuid(), auth.uid(), 'email')$$), 'consultazione: nessun invio');
SELECT pg_temp.atteso(public.assistente_permesso('lettura_email') = 'conferma', 'consultazione: le letture restano');
-- Memoria
INSERT INTO public.assistente_memoria (id, user_id, tipo, testo, ambito) VALUES ('f0000000-0000-4000-8000-00000000000a', :'a', 'fatto', 'Memoria personale', 'personale');
INSERT INTO public.assistente_memoria (id, user_id, tipo, testo, ambito, condivisa) VALUES ('f0000000-0000-4000-8000-00000000000b', :'a', 'fatto', 'Memoria commerciale', 'commerciale', true);
SELECT pg_temp.atteso(pg_temp.rifiuta($$INSERT INTO public.assistente_memoria (user_id, tipo, testo, condivisa) VALUES (auth.uid(), 'fatto', 'Privata condivisa', true)$$), 'una memoria personale non si condivide');
-- Attività
INSERT INTO public.assistente_processi (id, user_id, tipo, titolo, stato) VALUES ('f0000000-0000-4000-8000-0000000000c1', :'a', 'chat', 'Prova', 'in_esecuzione');
SELECT pg_temp.atteso(public.assistente_ferma('f0000000-0000-4000-8000-0000000000c1'), 'attività interrotta');
UPDATE public.assistente_processi SET stato = 'completata' WHERE id = 'f0000000-0000-4000-8000-0000000000c1';
SELECT pg_temp.atteso((SELECT stato FROM public.assistente_processi WHERE id = 'f0000000-0000-4000-8000-0000000000c1') = 'annullata', 'un''attività interrotta non torna completata');
SELECT pg_temp.atteso(pg_temp.rifiuta($$INSERT INTO public.assistente_processi (user_id, tipo, titolo) VALUES (auth.uid(), 'automazione', 'finta')$$), 'l''app non crea automazioni finte');
SELECT pg_temp.atteso(public.assistente_quadro() ? 'ordini_da_inviare', 'quadro della giornata');

-- Un altro profilo
SELECT pg_temp.come(:'b') \gset _
SELECT pg_temp.atteso((SELECT count(*) FROM public.assistente_impostazioni) + (SELECT count(*) FROM public.assistente_processi) + (SELECT count(*) FROM public.assistente_azioni) = 0, 'il collega non vede impostazioni, attività e operazioni');
SELECT pg_temp.atteso((SELECT array_agg(testo) FROM public.assistente_memoria WHERE id::text LIKE 'f0000000%') = ARRAY['Memoria commerciale'], 'il collega vede solo la memoria condivisa');
SELECT public.assistente_esegui('f0000000-0000-4000-8000-000000000003', NULL, 'dimentica', '{"memoria_id":"f0000000-0000-4000-8000-00000000000b"}') \gset r4_
SELECT pg_temp.atteso((:'r4_assistente_esegui'::jsonb)->>'stato' = 'errore', 'il collega non cancella la memoria altrui');
SELECT pg_temp.atteso(NOT public.assistente_ferma('f0000000-0000-4000-8000-0000000000c1'), 'il collega non ferma attività altrui');
SELECT pg_temp.atteso(pg_temp.rifiuta($$SELECT public.assistente_quadro_dati(auth.uid())$$), 'funzione interna non richiamabile');

-- Automazioni: worker (ruolo anon con chiave)
RESET ROLE;
SELECT set_config('assistente.sistema', '1', true), set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true) \gset _
UPDATE public.assistente_impostazioni SET modalita = 'operativa' WHERE user_id = :'a';
INSERT INTO public.assistente_automazioni (user_id, tipo, ora) VALUES (:'a', 'riepilogo', '00:00') ON CONFLICT (user_id, tipo) DO UPDATE SET ora = '00:00';
SELECT set_config('assistente.sistema', '', true) \gset _
-- La finestra di recupero è di 6 ore: si porta l'ora programmata a mezz'ora fa (o a mezzanotte).
UPDATE public.assistente_automazioni SET ora = greatest((now() AT TIME ZONE 'Europe/Rome') - interval '30 minutes', date_trunc('day', now() AT TIME ZONE 'Europe/Rome'))::time;
SET LOCAL ROLE anon;
SELECT pg_temp.atteso(pg_temp.rifiuta($$SELECT public.assistente_lavori_prendi(repeat('x', 48))$$), 'chiave errata: rifiutata');
SELECT public.assistente_lavori_prendi(repeat('t', 48)) \gset l1_
SELECT pg_temp.atteso((:'l1_assistente_lavori_prendi'::jsonb)->>'tipo' = 'riepilogo', 'il worker riceve l''attività dovuta');
SELECT pg_temp.atteso(public.assistente_lavori_prendi(repeat('t', 48)) IS NULL, 'secondo worker: niente doppia esecuzione');
-- Riavvio del worker: il lease scade e l'attività riparte
RESET ROLE;
SELECT set_config('assistente.sistema', '1', true) \gset _
UPDATE public.assistente_processi SET lease_fino = now() - interval '1 second' WHERE tipo = 'automazione';
SET LOCAL ROLE anon;
SELECT public.assistente_lavori_prendi(repeat('t', 48)) \gset l2_
SELECT pg_temp.atteso((:'l2_assistente_lavori_prendi'::jsonb)->>'tentativo' = '2', 'dopo un riavvio l''attività riparte');
SELECT pg_temp.atteso(public.assistente_lavoro_chiudi(repeat('t', 48), ((:'l1_assistente_lavori_prendi'::jsonb)->>'id')::uuid, 1, true, '{}', 'Vecchio', 'x', NULL, NULL) = 'superata', 'il worker vecchio non chiude il lavoro nuovo');
SELECT pg_temp.atteso(public.assistente_lavoro_chiudi(repeat('t', 48), ((:'l2_assistente_lavori_prendi'::jsonb)->>'id')::uuid, 2, true, '{}', 'Buongiorno', 'Prova', '/assistente?vista=attivita', NULL) = 'completata', 'attività completata');
SELECT pg_temp.atteso(public.assistente_lavoro_chiudi(repeat('t', 48), ((:'l2_assistente_lavori_prendi'::jsonb)->>'id')::uuid, 2, true, '{}', 'Buongiorno', 'Prova', NULL, NULL) = 'superata', 'seconda chiusura ignorata');
RESET ROLE;
SELECT pg_temp.atteso((SELECT count(*) FROM public.notifiche WHERE categoria = 'assistente' AND recipient_id = :'a' AND event_key LIKE 'assistente_riepilogo:%') = 1, 'una sola notifica');
SET LOCAL ROLE anon;
SELECT pg_temp.atteso(public.assistente_lavori_prendi(repeat('t', 48)) IS NULL, 'stesso giorno: nessun secondo riepilogo');
RESET ROLE;
ROLLBACK;
