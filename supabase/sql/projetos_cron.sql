-- ÍRIS · Agente de Projetos: toda segunda às 08:30 em Salvador (11:30 UTC).
select cron.schedule('iris-agente-projetos','30 11 * * 1',
  $$ select net.http_post(url := 'https://dzmkqbcyiplhmdpmchii.supabase.co/functions/v1/projetos',
       headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select value from public.push_cfg where key = 'cron_secret')),
       body := '{}'::jsonb, timeout_milliseconds := 90000) $$);
