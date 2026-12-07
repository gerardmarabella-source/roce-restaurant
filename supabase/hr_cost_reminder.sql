-- Recordatorio por email, el último día de cada mes, para subir el coste de personal (Coste.xls).
-- Ejecutar UNA vez en Supabase → SQL Editor, DESPUÉS de ejecutar hr.sql y de desplegar la función hr-cost-reminder (sin «Verify JWT»).
-- El programador la llama los días 28-31 a las 09:00 UTC; la función solo actúa el último día del mes y una vez al mes.
create extension if not exists pg_net;
create extension if not exists pg_cron;
select cron.schedule(
  'roce-hr-cost-reminder',
  '0 9 28-31 * *',
  $job$
  select net.http_post(
    url := 'https://lhwmtknmjmhktpkcngyz.supabase.co/functions/v1/hr-cost-reminder',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imxod210a25tam1oa3Rwa2NuZ3l6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM2NTYwMjQsImV4cCI6MjEwOTIzMjAyNH0.IEY1VxVWeuVYUbW8xvBQWHzPT7xdYsI97t3xvBjiMyc'),
    body := '{}'::jsonb
  );
  $job$
);
