-- Dati DIMOSTRATIVI per il collaudo dell'agente email (stessi della cartella
-- services/agente-email/test): mandante Polara, grossista Michelozzi, catalogo.
-- Domini .example: nessun indirizzo reale.
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', false),
       set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);

insert into public.aziende (id, user_id, nome, settore, citta, email, telefono, partita_iva, provvigione_percentuale, colore, status)
values ('a0000000-0000-4000-8000-0000000000a1', '11111111-1111-4111-8111-111111111111', 'Polara', 'Beverage', 'Catania',
        'info@polara.example', '095 000000', '09876543210', 8, '#dc2626', 'attivo')
on conflict (id) do nothing;

insert into public.aziende_email_contatti (user_id, azienda_id, nome, email, ruolo, created_by)
select '11111111-1111-4111-8111-111111111111', 'a0000000-0000-4000-8000-0000000000a1', n, e, r, '11111111-1111-4111-8111-111111111111'
from (values ('Ufficio ordini Polara', 'ordini@polara.example', 'ordini'), ('Conferme Polara', 'conferme@polara.example', 'conferme'), ('Giulia Rossi', 'g.rossi@polara.example', 'commerciale')) v(n, e, r)
where not exists (select 1 from public.aziende_email_contatti c where c.azienda_id = 'a0000000-0000-4000-8000-0000000000a1' and c.email = v.e);

insert into public.aziende_alias (user_id, azienda_id, denominazione_alternativa, partita_iva)
select '11111111-1111-4111-8111-111111111111', 'a0000000-0000-4000-8000-0000000000a1', 'Polara S.p.A.', '09876543210'
where not exists (select 1 from public.aziende_alias where azienda_id = 'a0000000-0000-4000-8000-0000000000a1');

insert into public.prodotti (id, azienda_id, user_id, nome, prezzo_listino, pezzi_per_cartone, codice, formato, iva) values
  ('b0000000-0000-4000-8000-0000000000c1', 'a0000000-0000-4000-8000-0000000000a1', '11111111-1111-4111-8111-111111111111', 'Aranciata Rossa 27,5cl vetro', 0.85, 24, 'POL-ARA275', '27,5cl', 22),
  ('b0000000-0000-4000-8000-0000000000c2', 'a0000000-0000-4000-8000-0000000000a1', '11111111-1111-4111-8111-111111111111', 'Limonata 27,5cl vetro', 0.85, 24, 'POL-LIM275', '27,5cl', 22),
  ('b0000000-0000-4000-8000-0000000000c3', 'a0000000-0000-4000-8000-0000000000a1', '11111111-1111-4111-8111-111111111111', 'Chinotto 27,5cl vetro', 0.85, 24, 'POL-CHI275', '27,5cl', 22),
  ('b0000000-0000-4000-8000-0000000000c4', 'a0000000-0000-4000-8000-0000000000a1', '11111111-1111-4111-8111-111111111111', 'Gassosa 1l PET', 1.10, 12, 'POL-GAS1L', '1l', 22),
  ('b0000000-0000-4000-8000-0000000000c5', 'a0000000-0000-4000-8000-0000000000a1', '11111111-1111-4111-8111-111111111111', 'Aranciata Rossa 1l PET', 1.20, 12, 'POL-ARA1L', '1l', 22)
on conflict (id) do nothing;

insert into public.clienti (id, user_id, nome, azienda, email, telefono, partita_iva, indirizzo, cap, citta, provincia, tipologia_cliente, status)
values ('d0000000-0000-4000-8000-0000000000b1', '11111111-1111-4111-8111-111111111111', 'Michelozzi', 'Michelozzi Distribuzione Bevande S.r.l.',
        'ordini@michelozzi.example', '0574 000000', '01234567890', 'Via del Commercio 5', '59100', 'Prato', 'PO', 'Grossista', 'standard')
on conflict (id) do nothing;

-- Un ordine Polara già presente (altro cliente): deve restare intatto dopo "Annulla prova".
insert into public.ordini (id, user_id, cliente_id, azienda_id, totale, status, data_ordine, created_at, tipo_pagamento, prodotti)
values ('e0000000-0000-4000-8000-0000000000f1', '11111111-1111-4111-8111-111111111111', 'd0000000-0000-4000-8000-000000000001',
        'a0000000-0000-4000-8000-0000000000a1', 61.20, 'completato', '2026-11-20', '2026-11-20T09:30:00Z', 'Bonifico 30gg', 1)
on conflict (id) do nothing;
insert into public.ordini_righe (ordine_id, prodotto_id, user_id, quantita_cartoni, quantita_pezzi, prezzo_unitario, sc1, pezzi_per_cartone)
select 'e0000000-0000-4000-8000-0000000000f1', 'b0000000-0000-4000-8000-0000000000c3', '11111111-1111-4111-8111-111111111111', 3, 72, 0.85, 0, 24
where not exists (select 1 from public.ordini_righe where ordine_id = 'e0000000-0000-4000-8000-0000000000f1');
