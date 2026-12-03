-- Eseguire nel progetto Supabase che ospita AMG dopo il deploy di sync-email-orders.
-- Prerequisiti: pg_cron, pg_net, Vault. In Vault creare amg_project_url (URL HTTPS
-- del progetto) e amg_email_cron_secret (uguale al LOVABLE_CRON_SECRET della funzione).
do $$
begin
  if not exists(select 1 from vault.decrypted_secrets where name='amg_email_cron_secret')
    or not exists(select 1 from vault.decrypted_secrets where name='amg_project_url') then
    raise exception 'Configurare amg_email_cron_secret e amg_project_url in Vault';
  end if;
end $$;
select cron.schedule('amg-email-lavoro','*/5 * * * *',$job$
  select net.http_post(
    url:=rtrim((select decrypted_secret from vault.decrypted_secrets where name='amg_project_url'),'/')||'/functions/v1/sync-email-orders',
    headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='amg_email_cron_secret'),'Content-Type','application/json'),
    body:='{}'::jsonb,timeout_milliseconds:=120000
  );
$job$);
