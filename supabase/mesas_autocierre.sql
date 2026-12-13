-- ROCE · Cierre automático de mesas: lo que siga abierto 4 h después de la hora de la reserva se marca como terminado.
-- Abierto = sentada, o confirmada con la llegada anotada. Las confirmadas sin llegada anotada NO se tocan: no se sabe si
-- vinieron y, con tarjeta de garantía, cerrarlas impediría cobrar el «no vino».
-- La hora de salida que se apunta es la prevista de la reserva (así no se disparan las duraciones en Estadísticas).
-- Al quedar terminada sale sola la petición de reseña (función booking-email). Se puede ejecutar más de una vez.
create or replace function public.dining_autoclose() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.table_bookings b
     set status = 'completed', finished_at = least(b.ends_at, now()), cleaned_at = coalesce(b.cleaned_at, least(b.ends_at, now()))
   where (b.status = 'seated' or (b.status = 'confirmed' and b.arrived_at is not null))
     and b.starts_at < now() - interval '4 hours';
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.dining_autoclose() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'roce-mesas-autocierre';
select cron.schedule('roce-mesas-autocierre', '*/10 * * * *', 'select public.dining_autoclose()');
