-- RoceCover: cambiar una reserva de mesa o intercambiar las mesas de dos reservas («están en la mesa 5: pasarlos a la 8»).
-- Si la mesa de destino está libre en esa franja, la reserva se mueve. Si la ocupa otra reserva, se intercambian las mesas de ambas.
-- No toca ninguna otra cosa de la reserva (hora, personas, pago, estado). Deja constancia en el historial de cada reserva.
-- Ejecutar UNA vez en Supabase → SQL Editor. Es seguro repetirlo.
create or replace function public.dining_move_tables(p_booking uuid, p_tables uuid[], p_swap_with uuid default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.table_bookings%rowtype;
  c public.table_bookings%rowtype;
  v_a_old uuid[];
  v_c_old uuid[];
  v_a_new uuid[];
  v_who text := coalesce(nullif(auth.jwt() ->> 'email', ''), 'panel');
  v_from text;
  v_to text;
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
    if c.zone_id <> a.zone_id then raise exception 'bad_data'; end if;
    select array_agg(table_id) into v_c_old from public.table_booking_tables where booking_id = c.id;
    v_a_new := v_c_old;
    -- Ninguna tercera reserva debe quedar pisada por el cambio.
    if exists (select 1 from public.table_booking_tables bt join public.table_bookings o on o.id = bt.booking_id
               where bt.table_id = any (v_c_old) and o.id not in (a.id, c.id) and public.dining_holds(o.status, o.hold_until) and o.starts_at < a.ends_at and o.ends_at > a.starts_at)
       or exists (select 1 from public.table_booking_tables bt join public.table_bookings o on o.id = bt.booking_id
               where bt.table_id = any (v_a_old) and o.id not in (a.id, c.id) and public.dining_holds(o.status, o.hold_until) and o.starts_at < c.ends_at and o.ends_at > c.starts_at) then
      raise exception 'table_busy';
    end if;
    delete from public.table_booking_tables where booking_id in (a.id, c.id);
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
  if exists (select 1 from public.dining_tables t where t.id = any (p_tables) and t.zone_id <> a.zone_id) then raise exception 'bad_data'; end if;
  if exists (select 1 from public.table_booking_tables bt join public.table_bookings o on o.id = bt.booking_id
             where bt.table_id = any (p_tables) and o.id <> a.id and public.dining_holds(o.status, o.hold_until) and o.starts_at < a.ends_at and o.ends_at > a.starts_at) then
    raise exception 'table_busy';
  end if;
  delete from public.table_booking_tables where booking_id = a.id;
  insert into public.table_booking_tables (booking_id, table_id) select a.id, unnest(p_tables);
  select string_agg(name, ' + ' order by name) into v_from from public.dining_tables where id = any (v_a_old);
  select string_agg(name, ' + ' order by name) into v_to from public.dining_tables where id = any (p_tables);
  insert into public.dining_booking_log (booking_id, who, action, detail)
  values (a.id, v_who, 'update', jsonb_build_object('tables', jsonb_build_object('from', v_from, 'to', v_to)));
  return jsonb_build_object('ok', true, 'swapped', false);
end;
$$;
revoke all on function public.dining_move_tables(uuid, uuid[], uuid) from public, anon;
grant execute on function public.dining_move_tables(uuid, uuid[], uuid) to authenticated;
