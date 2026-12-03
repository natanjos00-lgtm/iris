-- ÍRIS · Resumo do dia às 07:00 em Salvador (10:00 UTC). Substitui o antigo iris-digest-manha (notify/digest). Aplicado em 03/12/2026 (job 8).
select cron.unschedule('iris-digest-manha');
select cron.schedule('iris-resumo-do-dia','0 10 * * *',
  $$ select net.http_post(url := 'https://dzmkqbcyiplhmdpmchii.supabase.co/functions/v1/resumo',
       headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select value from public.push_cfg where key = 'cron_secret')),
       body := '{}'::jsonb, timeout_milliseconds := 60000) $$);
