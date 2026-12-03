-- ÍRIS · agenda do agente de Finanças (07:10 e 19:10 em Salvador = 10:10 e 22:10 UTC).
-- Não cria nem altera tabelas. Usa o mesmo segredo de cron dos avisos (push_cfg.cron_secret).
-- Aplicar só depois de implantar a função "agentes".
select cron.schedule(
  'iris-agente-financas',
  '10 10,22 * * *',
  $$ select net.http_post(
       url := 'https://dzmkqbcyiplhmdpmchii.supabase.co/functions/v1/agentes',
       headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select value from public.push_cfg where key = 'cron_secret')),
       body := '{}'::jsonb, timeout_milliseconds := 30000
     ) $$
);
-- Para desligar:  select cron.unschedule('iris-agente-financas');
