-- RoceCover: los solapes ya no bloquean, solo se avisan.
-- 1) Al cambiar la hora (o las mesas) de una reserva, si se pisa con otra, el panel avisa y deja guardarla igualmente (p_force = true).
-- 2) Al cambiar de mesa o intercambiar, igual: si pisa a una tercera reserva, avisa y permite hacerlo.
-- 3) Cambiar/intercambiar mesas funciona también entre plantas (arriba ↔ abajo): la reserva pasa a la planta de su nueva mesa.
-- Sin p_force todo funciona como antes. Ejecutar UNA vez en Supabase → SQL Editor. Es seguro repetirlo.
drop function if exists public.dining_admin_update(uuid, integer, timestamptz, text, text, text, text, uuid[], integer, text);
drop function if exists public.dining_admin_update(uuid, integer, timestamptz, text, text, text, text, uuid[], integer, text, boolean);
drop function if exists public.dining_move_tables(uuid, uuid[], uuid);
drop function if exists public.dining_move_tables(uuid, uuid[], uuid, boolean);

create function public.dining_admin_update(
  p_booking uuid, p_party integer, p_starts timestamptz, p_name text, p_phone text, p_email text, p_notes text, p_tables uuid[],
  p_duration integer default null, p_prescriber text default null, p_force boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  b public.table_bookings%rowtype;
  v_start timestamptz;
  v_end timestamptz;
  v_tables uuid[];
begin
  if not public.has_tab('tables') then raise exception 'forbidden'; end if;
  perform pg_advisory_xact_lock(7001);
  select * into b from public.table_bookings where id = p_booking for update;
  if not found then raise exception 'not_found'; end if;
  if b.status in ('cancelled', 'no_show', 'completed') then raise exception 'not_editable'; end if;
  if p_party is null or p_party < 1 or p_party > 60 then raise exception 'bad_data'; end if;

  v_start := coalesce(p_starts, b.starts_at);
  v_end := v_start + case when p_duration between 15 and 600 then make_interval(mins => p_duration) else (b.ends_at - b.starts_at) end;

  if p_tables is not null and cardinality(p_tables) > 0 then
    v_tables := p_tables;
  else
    select array_agg(t.table_id) into v_tables from public.table_booking_tables t where t.booking_id = b.id;
  end if;

  -- ¿Siguen libres esas mesas en la nueva franja? Si no, y no se eligieron a mano, se busca otra combinación.
  if exists (
    select 1 from public.table_booking_tables bt join public.table_bookings o on o.id = bt.booking_id
    where bt.table_id = any (v_tables) and o.id <> b.id and public.dining_holds(o.status, o.hold_until) and o.starts_at < v_end and o.ends_at > v_start
  ) then
    if p_tables is not null and cardinality(p_tables) > 0 then
      -- Con p_force (el panel ya avisó del solape y se confirmó) se guarda igualmente sobre las mesas elegidas.
      if not coalesce(p_force, false) then raise exception 'table_busy'; end if;
    else
      v_tables := coalesce(public.dining_assign(v_start, v_end, p_party, b.zone_id, b.id), case when coalesce(p_force, false) then v_tables end);
      if v_tables is null then raise exception 'no_table'; end if;
    end if;
  end if;

  update public.table_bookings bk
     set party = p_party, starts_at = v_start, ends_at = v_end, name = trim(coalesce(p_name, '')),
         phone = trim(coalesce(p_phone, '')), email = lower(trim(coalesce(p_email, ''))), notes = left(coalesce(p_notes, ''), 500),
         prescriber = case when p_prescriber is null then bk.prescriber else coalesce((select pr.code from public.dining_prescribers pr where pr.code = lower(trim(p_prescriber)) and pr.active), '') end
   where bk.id = b.id;
  delete from public.table_booking_tables where booking_id = b.id;
  insert into public.table_booking_tables (booking_id, table_id) select b.id, unnest(v_tables);
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.dining_admin_update(uuid, integer, timestamptz, text, text, text, text, uuid[], integer, text, boolean) from public, anon;
grant execute on function public.dining_admin_update(uuid, integer, timestamptz, text, text, text, text, uuid[], integer, text, boolean) to authenticated;

create function public.dining_move_tables(p_booking uuid, p_tables uuid[], p_swap_with uuid default null, p_force boolean default false)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.table_bookings%rowtype;
  c public.table_bookings%rowtype;
  v_a_old uuid[];
  v_c_old uuid[];
  v_who text := coalesce(nullif(auth.jwt() ->> 'email', ''), 'panel');
  v_from text;
  v_to text;
  v_nz integer;
  v_zone text;
begin
  if not public.has_tab('tables') then raise exception 'forbidden'; end if;
  perform pg_advisory_xact_lock(7001);
  select * into a from public.table_bookings where id = p_booking for update;
  if not found then raise exception 'not_found'; end if;
  if a.status in ('cancelled', 'no_show', 'completed') then raise exception 'not_editable'; end if;
  select array_agg(table_id) into v_a_old from public.table_booking_tables where booking_id = a.id;

  if p_swap_with is not null then
    select * into c from public.table_bookings where id = p_swap_with for update;
    if not found then raise exception 'not_found'; end if;
    if c.status in ('cancelled', 'no_show', 'completed') then raise exception 'not_editable'; end if;
    select array_agg(table_id) into v_c_old from public.table_booking_tables where booking_id = c.id;
    -- Ninguna tercera reserva debe quedar pisada por el cambio.
    if not coalesce(p_force, false) and (exists (select 1 from public.table_booking_tables bt join public.table_bookings o on o.id = bt.booking_id
               where bt.table_id = any (v_c_old) and o.id not in (a.id, c.id) and public.dining_holds(o.status, o.hold_until) and o.starts_at < a.ends_at and o.ends_at > a.starts_at)
       or exists (select 1 from public.table_booking_tables bt join public.table_bookings o on o.id = bt.booking_id
               where bt.table_id = any (v_a_old) and o.id not in (a.id, c.id) and public.dining_holds(o.status, o.hold_until) and o.starts_at < c.ends_at and o.ends_at > c.starts_at)) then
      raise exception 'table_busy';
    end if;
    delete from public.table_booking_tables where booking_id in (a.id, c.id);
    -- Si las mesas son de plantas distintas (arriba ↔ abajo), cada reserva pasa también a la planta de su nueva mesa.
    if a.zone_id <> c.zone_id then
      update public.table_bookings set zone_id = c.zone_id where id = a.id;
      update public.table_bookings set zone_id = a.zone_id where id = c.id;
    end if;
    insert into public.table_booking_tables (booking_id, table_id) select a.id, unnest(v_c_old);
    insert into public.table_booking_tables (booking_id, table_id) select c.id, unnest(v_a_old);
    select string_agg(name, ' + ' order by name) into v_from from public.dining_tables where id = any (v_a_old);
    select string_agg(name, ' + ' order by name) into v_to from public.dining_tables where id = any (v_c_old);
    insert into public.dining_booking_log (booking_id, who, action, detail) values
      (a.id, v_who, 'update', jsonb_build_object('tables', jsonb_build_object('from', v_from, 'to', v_to))),
      (c.id, v_who, 'update', jsonb_build_object('tables', jsonb_build_object('from', v_to, 'to', v_from)));
    return jsonb_build_object('ok', true, 'swapped', true);
  end if;

  if p_tables is null or cardinality(p_tables) = 0 then raise exception 'bad_data'; end if;
  -- Las mesas elegidas deben ser de una misma planta (puede ser otra distinta a la actual: pasar de arriba a abajo).
  select count(distinct t.zone_id), min(t.zone_id) into v_nz, v_zone from public.dining_tables t where t.id = any (p_tables);
  if v_nz <> 1 or (select count(*) from public.dining_tables t where t.id = any (p_tables)) <> cardinality(p_tables) then raise exception 'bad_data'; end if;
  if not coalesce(p_force, false) and exists (select 1 from public.table_booking_tables bt join public.table_bookings o on o.id = bt.booking_id
             where bt.table_id = any (p_tables) and o.id <> a.id and public.dining_holds(o.status, o.hold_until) and o.starts_at < a.ends_at and o.ends_at > a.starts_at) then
    raise exception 'table_busy';
  end if;
  delete from public.table_booking_tables where booking_id = a.id;
  insert into public.table_booking_tables (booking_id, table_id) select a.id, unnest(p_tables);
  if v_zone <> a.zone_id then update public.table_bookings set zone_id = v_zone where id = a.id; end if;
  select string_agg(name, ' + ' order by name) into v_from from public.dining_tables where id = any (v_a_old);
  select string_agg(name, ' + ' order by name) into v_to from public.dining_tables where id = any (p_tables);
  insert into public.dining_booking_log (booking_id, who, action, detail)
  values (a.id, v_who, 'update', jsonb_build_object('tables', jsonb_build_object('from', v_from, 'to', v_to)));
  return jsonb_build_object('ok', true, 'swapped', false);
end;
$$;
revoke all on function public.dining_move_tables(uuid, uuid[], uuid, boolean) from public, anon;
grant execute on function public.dining_move_tables(uuid, uuid[], uuid, boolean) to authenticated;
