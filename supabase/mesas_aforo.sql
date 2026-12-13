-- ROCE · Sin tarjeta de garantía (de momento) y tope de ocupación de la planta alta por turno. Se puede ejecutar más de una vez.
-- Si se vuelve a ejecutar mesas_tarjeta.sql, mesas_extras.sql, mesas_espera.sql o mesas_ritmo.sql, ejecutar este después.

-- 1) Las reservas de la web (hasta 8 personas) no piden tarjeta de garantía. La zona sigue en «Tarjeta de garantía»:
--    los grupos grandes se meten a mano desde el panel y SÍ la ponen. Para volver a pedirla en la web:
--    update public.dining_zones set web_card = true;
alter table public.dining_zones add column if not exists web_card boolean not null default true;
update public.dining_zones set payment_mode = 'card' where payment_mode = 'none';
update public.dining_zones set web_card = false;

do $$
declare
  f text; d text;
  a constant text := 'if public.dining_closed(p_date, s.id, z.id) then continue; end if;';
  b constant text := 'v_dep := case when z.payment_mode = ''none'' then 0';
  nocard constant text := 'if not z.web_card then z.payment_mode := ''none''; end if;';
begin
  foreach f in array array['public.dining_slots(date,integer,text)', 'public.dining_grid(date,integer,text)'] loop
    select pg_get_functiondef(f::regprocedure) into d;
    if position('web_card' in d) = 0 then
      if position(a in d) = 0 then raise exception '% ha cambiado: revisar este script', f; end if;
      execute replace(d, a, nocard || ' ' || a);
    end if;
  end loop;
  for f in select oid::regprocedure::text from pg_proc where pronamespace = 'public'::regnamespace and proname = 'book_table' loop
    select pg_get_functiondef(f::regprocedure) into d;
    if position('web_card' in d) = 0 then
      if position(b in d) = 0 then raise exception '% ha cambiado: revisar este script', f; end if;
      execute replace(d, b, nocard || ' ' || b);
    end if;
  end loop;
end $$;

-- 2) Por web no se reserva más de este % de las plazas de la zona en cada turno de comida o de cena (Restaurant & Cocktails).
--    Las reservas del equipo cuentan para el total, pero el equipo puede pasarse.
alter table public.dining_zones add column if not exists max_fill_pct integer;
alter table public.dining_zones drop constraint if exists dining_zones_fill_chk;
alter table public.dining_zones add constraint dining_zones_fill_chk check (max_fill_pct is null or max_fill_pct between 1 and 100);
update public.dining_zones set max_fill_pct = 80 where id = 'alta';

create or replace function public.dining_fill_ok(p_zone text, p_service text, p_starts timestamptz, p_party integer) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  s public.dining_services%rowtype;
  v_pct integer;
  v_max integer;
  v_total integer;
  v_day date;
  v_dinner boolean;
begin
  select max_fill_pct into v_pct from public.dining_zones where id = p_zone;
  select * into s from public.dining_services where id = p_service;
  if v_pct is null or s.id is null or s.ambience <> 'night' then return true; end if;
  select floor(coalesce(sum(seats_max), 0) * v_pct / 100.0) into v_max from public.dining_tables where zone_id = p_zone and active;
  -- El día empieza a las 06:00; comida = llegadas antes de las 18:00, cena = desde las 18:00.
  v_day := ((p_starts at time zone 'Europe/Madrid') - interval '6 hours')::date;
  v_dinner := s.start_min >= 1080;
  select coalesce(sum(b.party), 0) into v_total
    from public.table_bookings b
   where b.zone_id = p_zone and b.ambience = 'night'
     and b.starts_at >= (v_day::timestamp + make_interval(hours => case when v_dinner then 18 else 6 end)) at time zone 'Europe/Madrid'
     and b.starts_at <  (v_day::timestamp + make_interval(hours => case when v_dinner then 30 else 18 end)) at time zone 'Europe/Madrid'
     and (b.status = 'completed' or public.dining_holds(b.status, b.hold_until));
  return v_total + p_party <= v_max;
end;
$$;
revoke all on function public.dining_fill_ok(text, text, timestamptz, integer) from public, anon, authenticated;

-- El tope se aplica a las horas que se ofrecen (dining_slots, dining_grid) y, como cierre, al guardar la reserva web.
do $$
declare
  f text; d text;
  a constant text := 'public.dining_pace_ok(s.id, v_start, p_party)';
begin
  foreach f in array array['public.dining_slots(date,integer,text)', 'public.dining_grid(date,integer,text)'] loop
    select pg_get_functiondef(f::regprocedure) into d;
    if position('dining_fill_ok' in d) = 0 then
      if position(a in d) = 0 then raise exception '% ha cambiado: revisar este script', f; end if;
      execute replace(d, a, a || ' and public.dining_fill_ok(z.id, s.id, v_start, p_party)');
    end if;
  end loop;
end $$;

create or replace function public.dining_pace_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'web' and new.kind is distinct from 'walkin'
     and (not public.dining_pace_ok(new.service_id, new.starts_at, new.party)
          or not public.dining_fill_ok(new.zone_id, new.service_id, new.starts_at, new.party)) then
    raise exception 'no_table';
  end if;
  return new;
end;
$$;
