-- ÍRIS · avisa no celular 7 dias antes de a autorização do LinkedIn vencer. Todo dia às 09:00 em Salvador (12:00 UTC).
select cron.schedule('iris-linkedin-vencimento','0 12 * * *',
  $$ select net.http_post(url := 'https://dzmkqbcyiplhmdpmchii.supabase.co/functions/v1/linkedin',
       headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select value from public.push_cfg where key = 'cron_secret')),
       body := '{}'::jsonb, timeout_milliseconds := 30000) $$);
