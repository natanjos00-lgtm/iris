-- ÍRIS · busca as ideias do Trello às 06:40 e 18:40 em Salvador (09:40 e 21:40 UTC). Aplicado em 02/12/2026 (job 5).
select cron.schedule('iris-trello-ideias','40 9,21 * * *',
  $$ select net.http_post(url := 'https://dzmkqbcyiplhmdpmchii.supabase.co/functions/v1/trello',
       headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select value from public.push_cfg where key = 'cron_secret')),
       body := '{}'::jsonb, timeout_milliseconds := 60000) $$);
-- Para desligar:  select cron.unschedule('iris-trello-ideias');
