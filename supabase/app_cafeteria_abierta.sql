-- La app de pedidos se quedaba cerrada siempre: leía como «local cerrado» el cierre permanente que solo quita las
-- reservas de mesa por web en la cafetería. Ese cierre pasa a marcarse «solo web» y la app lo ignora.
-- Los cierres de verdad (festivos, etc.) siguen cerrando la app. Se puede ejecutar más de una vez.
alter table public.dining_closures add column if not exists web_only boolean not null default false;
update public.dining_closures set web_only = true where service_id = 'day' and zone_id = 'baja' and date_to >= date '2099-12-31';

create or replace function public.app_store_open_at(p_date date, p_min integer) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.dining_services s where s.id = 'day' and s.active
                  and (extract(isodow from p_date)::int = any (s.days)
                       or exists (select 1 from public.dining_openings o where p_date between o.date_from and o.date_to and (o.service_id is null or o.service_id = s.id))))
     and not exists (select 1 from public.dining_closures c
                      where p_date between c.date_from and c.date_to and c.kind = 'closed' and not c.web_only
                        and (c.service_id is null or c.service_id = 'day') and (c.zone_id is null or c.zone_id = 'baja')
                        and p_min >= coalesce(c.start_min, 0) and p_min < coalesce(c.end_min, 1440))
$$;
revoke all on function public.app_store_open_at(date, integer) from public, anon, authenticated;
