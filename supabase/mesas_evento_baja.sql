-- Con evento en la planta baja, la web solo admite mesas abajo hasta 60 minutos antes de que empiece, y no durante el evento.
-- No afecta a la planta de arriba ni a las reservas que crea el equipo desde el panel. Se puede ejecutar más de una vez.
-- Cuentan todos los eventos de la tabla (también los aún sin publicar), salvo los que se hacen en la planta alta.
create or replace function public.dining_closed(p_date date, p_service text, p_zone text, p_min integer default null)
returns boolean language sql stable set search_path = public as $$
  select exists (
    select 1 from public.dining_closures c
    where p_date between c.date_from and c.date_to
      and (c.service_id is null or c.service_id = p_service)
      and (c.zone_id is null or c.zone_id = p_zone)
      and ((c.start_min is null and c.end_min is null)
        or (p_min is not null and p_min >= coalesce(c.start_min, 0) and p_min < coalesce(c.end_min, 100000)))
  )
  or coalesce(p_zone = 'baja' and exists (
    select 1 from public.events e,
      lateral (select (p_date::timestamp + make_interval(mins => p_min)) at time zone 'Europe/Madrid' as t) x
    where e.place_es not ilike '%alta%'
      and x.t > e.starts_at - interval '60 minutes'
      and x.t < e.starts_at + make_interval(mins => (e.duration_h * 60)::int)
  ), false);
$$;
