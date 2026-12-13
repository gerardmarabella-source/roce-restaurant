-- Cada noche descuenta las ventas que estaban esperando escandallo. No necesita que Ágora responda.
select cron.unschedule(jobid) from cron.job where jobname = 'roce-agora-escandallos';
select cron.schedule('roce-agora-escandallos', '45 5 * * *', 'select public.stock_agora_apply()');
