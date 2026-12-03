-- Private by design: commercial summaries do not participate in the shared agency archive.
create table public.email_lavoro_elementi (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  origine text not null, posizione integer not null,
  tipo text not null check (tipo in ('canvass','proposta','conferma','proforma','ordine','sollecito','listino','attivita')),
  titolo text not null, dettagli text not null,
  mandante text, grossista text, azienda_id uuid references public.aziende on delete set null,
  cliente_id uuid references public.clienti on delete set null, ordine_id uuid references public.ordini on delete set null,
  scadenza date, ora time, promemoria_id uuid references public.ai_promemoria on delete set null, allegato text, nome_file text, verifica boolean not null default false,
  completato boolean not null default false,
  created_at timestamptz not null default now(), unique(user_id, origine, posizione)
);
create index email_lavoro_sezione on public.email_lavoro_elementi(user_id,tipo,created_at desc);
alter table public.email_lavoro_elementi enable row level security;
revoke all on public.email_lavoro_elementi from public,anon,authenticated;
grant select, update(completato) on public.email_lavoro_elementi to authenticated;
grant all on public.email_lavoro_elementi to service_role;
create policy personale on public.email_lavoro_elementi for all to authenticated
using (user_id=auth.uid() and exists(select 1 from public.agency_members where user_id=auth.uid() and active and username_norm='tommaso'))
with check (user_id=auth.uid() and exists(select 1 from public.agency_members where user_id=auth.uid() and active and username_norm='tommaso'));

create table public.email_lavoro_cursori (
  user_id uuid not null references auth.users on delete cascade, casella text not null,
  validita text not null, ultimo_uid bigint not null, primary key(user_id,casella)
);
alter table public.email_lavoro_cursori enable row level security;
revoke all on public.email_lavoro_cursori from public,anon,authenticated;
grant all on public.email_lavoro_cursori to service_role;

insert into storage.buckets(id,name,public) values ('email-lavoro-private','email-lavoro-private',false);
create policy "Tommaso apre solo allegati importati" on storage.objects for select to authenticated
using(bucket_id='email-lavoro-private' and exists(select 1 from public.email_lavoro_elementi e where e.allegato=storage.objects.name and e.user_id=auth.uid()));

-- Documents, reminders and cursor commit together. Concurrent or repeated runs cannot
-- duplicate reminders. A changed IMAP epoch cannot be overwritten by an older run.
create function public.registra_email_lavoro(p_user uuid,p_casella text,p_validita text,p_atteso bigint,p_uid bigint,p_origine text,p_elementi jsonb)
returns void language plpgsql set search_path=public as $$
declare v jsonb; inserted uuid; pos int:=0; avanzato int; reminder uuid;
begin
  if not exists(select 1 from agency_members where user_id=p_user and username_norm='tommaso' and active) then
    raise exception 'Profilo non abilitato';
  end if;
  update email_lavoro_cursori set ultimo_uid=p_uid where user_id=p_user and casella=p_casella and validita=p_validita and ultimo_uid=p_atteso and p_uid>p_atteso;
  get diagnostics avanzato = row_count;
  if avanzato=0 then raise exception 'Cursore cambiato'; end if;
  if jsonb_array_length(p_elementi)>0 then
    perform pg_advisory_xact_lock(hashtextextended(p_user::text || p_origine,0));
    if exists(select 1 from email_lavoro_elementi where user_id=p_user and origine=p_origine) then return; end if;
  end if;
  for v in select value from jsonb_array_elements(p_elementi) loop
    pos:=pos+1;
    insert into email_lavoro_elementi(user_id,origine,posizione,tipo,titolo,dettagli,mandante,grossista,azienda_id,cliente_id,ordine_id,scadenza,ora,allegato,nome_file,verifica)
    values(p_user,p_origine,pos,v->>'tipo',v->>'titolo',v->>'dettagli',v->>'mandante',v->>'grossista',(v->>'azienda_id')::uuid,(v->>'cliente_id')::uuid,(v->>'ordine_id')::uuid,(v->>'scadenza')::date,(v->>'ora')::time,v->>'allegato',v->>'nome_file',(v->>'verifica')::boolean)
    on conflict(user_id,origine,posizione) do nothing returning id into inserted;
    if inserted is not null and v->>'scadenza' is not null and not (v->>'verifica')::boolean then
      insert into ai_promemoria(user_id,titolo,descrizione,data_promemoria,azienda_id,cliente_id,stato,priorita)
      values(p_user,v->>'titolo',v->>'dettagli',((v->>'scadenza')::date + coalesce((v->>'ora')::time,'09:00'::time)) at time zone 'Europe/Rome',(v->>'azienda_id')::uuid,(v->>'cliente_id')::uuid,'da_fare','media') returning id into reminder;
      update email_lavoro_elementi set promemoria_id=reminder where id=inserted;
    end if;
  end loop;
end $$;
revoke all on function public.registra_email_lavoro(uuid,text,text,bigint,bigint,text,jsonb) from public,anon,authenticated;
grant execute on function public.registra_email_lavoro(uuid,text,text,bigint,bigint,text,jsonb) to service_role;

-- Private review also handles undated tasks and unassigned documents.
create function public.verifica_elemento_email(p_id uuid,p_azienda uuid,p_cliente uuid,p_ordine uuid)
returns void language plpgsql security definer set search_path=public as $$
declare e email_lavoro_elementi%rowtype; owner_id uuid; r uuid;
begin
  if not exists(select 1 from agency_members where user_id=auth.uid() and active and username_norm='tommaso') then raise exception 'Profilo non abilitato'; end if;
  select * into strict e from email_lavoro_elementi where id=p_id and user_id=auth.uid() for update;
  owner_id:=agency_data_owner(auth.uid());
  if p_azienda is not null and not exists(select 1 from aziende where id=p_azienda and user_id=owner_id) then raise exception 'Mandante non disponibile'; end if;
  if p_cliente is not null and not exists(select 1 from clienti where id=p_cliente and user_id=owner_id) then raise exception 'Cliente non disponibile'; end if;
  if p_ordine is not null and not exists(select 1 from ordini where id=p_ordine and user_id=owner_id and (p_cliente is null or cliente_id=p_cliente) and (p_azienda is null or azienda_id=p_azienda)) then raise exception 'Ordine non coerente'; end if;
  r:=e.promemoria_id;
  if e.verifica and e.scadenza is not null and r is null then
    insert into ai_promemoria(user_id,titolo,descrizione,data_promemoria,azienda_id,cliente_id,stato,priorita)
    values(e.user_id,e.titolo,e.dettagli,(e.scadenza + coalesce(e.ora,'09:00'::time)) at time zone 'Europe/Rome',p_azienda,p_cliente,'da_fare','media') returning id into r;
  end if;
  update email_lavoro_elementi set azienda_id=p_azienda,cliente_id=p_cliente,ordine_id=p_ordine,promemoria_id=r,verifica=false where id=e.id;
end $$;
revoke all on function public.verifica_elemento_email(uuid,uuid,uuid,uuid) from public,anon;
grant execute on function public.verifica_elemento_email(uuid,uuid,uuid,uuid) to authenticated;
