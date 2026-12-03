-- ÍRIS · post da semana: toda terça às 08:00 em Salvador (11:00 UTC). Aplicado em 02/12/2026 (job 6).
select cron.schedule('iris-post-da-semana','0 11 * * 2',
  $$ select net.http_post(url := 'https://dzmkqbcyiplhmdpmchii.supabase.co/functions/v1/agente-conteudo',
       headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select value from public.push_cfg where key = 'cron_secret')),
       body := '{}'::jsonb, timeout_milliseconds := 120000) $$);
-- Para desligar:  select cron.unschedule('iris-post-da-semana');
