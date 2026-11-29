-- ROCE · App: recogida en franjas de media hora y pedidos programados, respetando los días cerrados de RoceCover.
-- Requiere app_recogida.sql y app_pago_mesa.sql. Se puede ejecutar más de una vez. Después, desplegar «agora-sync» y «booking-email».
--  · Con el local abierto se pide para hoy («lo antes posible» o una franja).
--  · Antes de abrir se programa para hoy; una vez cerrado, para mañana (solo si mañana se abre).
--  · «Abierto» = horario 9:00–20:00, turno «Day» de la planta baja y sin cierre en RoceCover. El equipo (pestaña «orders») puede probar siempre.
--  · Un pedido con hora entra en Ágora 30 minutos antes de la recogida.

create or replace function public.app_store_open_at(p_date date, p_min integer) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.dining_services s where s.id = 'day' and s.active
                  and (extract(isodow from p_date)::int = any (s.days)
                       or exists (select 1 from public.dining_openings o where p_date between o.date_from and o.date_to and (o.service_id is null or o.service_id = s.id))))
     and not exists (select 1 from public.dining_closures c
                      where p_date between c.date_from and c.date_to and c.kind = 'closed'
                        and (c.service_id is null or c.service_id = 'day') and (c.zone_id is null or c.zone_id = 'baja')
                        and p_min >= coalesce(c.start_min, 0) and p_min < coalesce(c.end_min, 1440))
$$;
revoke all on function public.app_store_open_at(date, integer) from public, anon, authenticated;

-- Lo que la app puede ofrecer ahora mismo: si se puede pedir ya y las franjas de hoy y de mañana (minutos desde las 00:00).
create or replace function public.app_store_info() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_now timestamp := now() at time zone 'Europe/Madrid';
  v_day date := (now() at time zone 'Europe/Madrid')::date;
  v_min integer := extract(hour from (now() at time zone 'Europe/Madrid'))::int * 60 + extract(minute from (now() at time zone 'Europe/Madrid'))::int;
  v_staff boolean := coalesce(public.has_tab('orders'), false);
  v_open boolean;
  v_today jsonb; v_tomorrow jsonb := '[]'::jsonb;
begin
  v_open := v_staff or (v_min >= 540 and v_min < 1200 and public.app_store_open_at(v_day, v_min));
  select coalesce(jsonb_agg(s order by s), '[]'::jsonb) into v_today from generate_series(570, 1200, 30) s
   where s >= v_min + 15 and (v_staff or public.app_store_open_at(v_day, least(s, 1199)));
  if not (v_min >= 540 and v_min < 1200 and public.app_store_open_at(v_day, v_min)) then
    select coalesce(jsonb_agg(s order by s), '[]'::jsonb) into v_tomorrow from generate_series(570, 1200, 30) s
     where v_staff or public.app_store_open_at(v_day + 1, least(s, 1199));
  end if;
  return jsonb_build_object('open', v_open, 'staff', v_staff, 'date', v_day, 'next_date', v_day + 1, 'today', v_today, 'tomorrow', v_tomorrow);
end $$;
revoke all on function public.app_store_info() from public;
grant execute on function public.app_store_info() to anon, authenticated;

-- El servidor lo vuelve a comprobar al crear el pedido (sustituye a la regla anterior de 9:00 a 20:00).
create or replace function public.app_orders_store_hours() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_day date := (now() at time zone 'Europe/Madrid')::date;
  v_min integer := extract(hour from (now() at time zone 'Europe/Madrid'))::int * 60 + extract(minute from (now() at time zone 'Europe/Madrid'))::int;
  v_open boolean; v_pday date; v_pmin integer;
begin
  if coalesce(public.has_tab('orders'), false) then return new; end if;
  v_open := v_min >= 540 and v_min < 1200 and public.app_store_open_at(v_day, v_min);
  if new.pickup_at is null then
    if not v_open then raise exception 'store_closed'; end if;
  else
    v_pday := (new.pickup_at at time zone 'Europe/Madrid')::date;
    v_pmin := extract(hour from (new.pickup_at at time zone 'Europe/Madrid'))::int * 60 + extract(minute from (new.pickup_at at time zone 'Europe/Madrid'))::int;
    if new.mode <> 'recoger' or not public.app_store_open_at(v_pday, least(v_pmin, 1199)) or (v_pday > v_day and v_open) then raise exception 'bad_pickup'; end if;
  end if;
  return new;
end $$;

-- Crear el pedido: igual que antes (app_rocecover.sql) y, además, la hora de recogida «AAAA-MM-DD HH:MM» (hora de España).
drop function if exists public.app_create_order(text, text, text, jsonb, integer);
create or replace function public.app_create_order(p_mode text, p_code text, p_notes text, p_items jsonb, p_party integer default null, p_pickup text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_cust public.app_customers%rowtype;
  v_table public.dining_tables%rowtype; v_id uuid; v_ref text; v_total integer := 0; v_min integer;
  v_open boolean; v_day date := (now() at time zone 'Europe/Madrid')::date; v_pday date; v_pmin integer; v_at timestamptz;
  it jsonb; m public.app_menu_items%rowtype; v_qty integer; v_unit integer; v_var text; v_exs jsonb; ex_name text; ex_cents integer;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into v_cust from public.app_customers where id = v_uid;
  if not found then raise exception 'profile_missing'; end if;
  if p_mode not in ('mesa', 'recoger') then raise exception 'bad_mode'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 40 then raise exception 'bad_items'; end if;
  if (select count(*) from public.app_orders where customer_id = v_uid and status = 'pending_payment' and created_at > now() - interval '1 hour') >= 5 then raise exception 'too_many_pending'; end if;
  if p_mode = 'mesa' then
    select * into v_table from public.dining_tables where qr_code = nullif(trim(p_code), '') and zone_id = 'baja';
    if not found then raise exception 'bad_table'; end if;
  end if;
  v_min := extract(hour from (now() at time zone 'Europe/Madrid'))::int * 60 + extract(minute from (now() at time zone 'Europe/Madrid'))::int;
  v_open := v_min >= 540 and v_min < 1200 and public.app_store_open_at(v_day, v_min);
  if p_pickup is not null then
    if p_mode <> 'recoger' or p_pickup !~ '^\d{4}-\d{2}-\d{2} ([01]\d|2[0-3]):(00|30)$' then raise exception 'bad_pickup'; end if;
    v_pday := left(p_pickup, 10)::date;
    v_pmin := substr(p_pickup, 12, 2)::int * 60 + substr(p_pickup, 15, 2)::int;
    v_at := (p_pickup::timestamp) at time zone 'Europe/Madrid';
    if v_pday < v_day or v_pday > v_day + 1 or v_pmin < 570 or v_pmin > 1200 or v_at < now() + interval '10 minutes' then raise exception 'bad_pickup'; end if;
  end if;
  v_ref := 'P' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 5));
  insert into public.app_orders (ref, customer_id, mode, table_id, table_name, notes, name, email, lang, total_cents, party, pickup_at)
  values (v_ref, v_uid, p_mode, v_table.id, coalesce(v_table.name, ''), left(coalesce(p_notes, ''), 300), v_cust.name, v_cust.email, v_cust.lang, 1,
          case when p_mode = 'mesa' then greatest(1, least(coalesce(p_party, 1), 20)) else null end, v_at)
  returning id into v_id;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into m from public.app_menu_items where key = it ->> 'key';
    if not found or not m.active then raise exception 'item_unavailable:%', coalesce(it ->> 'key', ''); end if;
    -- Horario del plato: ahora (si se pide con el local abierto) y a la hora de recogida (si se ha elegido).
    if (v_at is null or v_open) and ((m.from_min is not null and v_min < m.from_min) or (m.to_min is not null and v_min >= m.to_min)) then raise exception 'item_closed:%', m.name; end if;
    if v_at is not null and ((m.from_min is not null and v_pmin < m.from_min) or (m.to_min is not null and v_pmin > m.to_min)) then raise exception 'item_closed:%', m.name; end if;
    v_qty := (it ->> 'qty')::int; if v_qty is null or v_qty < 1 or v_qty > 20 then raise exception 'bad_qty'; end if;
    v_var := coalesce(it ->> 'variant', '');
    if jsonb_array_length(m.variants) > 0 and not (m.variants ? v_var) then raise exception 'bad_variant:%', m.name; end if;
    if jsonb_array_length(m.variants) = 0 then v_var := ''; end if;
    v_unit := m.price_cents; v_exs := '[]'::jsonb;
    for ex_name in select jsonb_array_elements_text(coalesce(it -> 'extras', '[]'::jsonb)) loop
      select (e ->> 'cents')::int into ex_cents from jsonb_array_elements(m.extras) e where e ->> 'k' = ex_name limit 1;
      if ex_cents is null then raise exception 'bad_extra:%', ex_name; end if;
      v_unit := v_unit + ex_cents; v_exs := v_exs || to_jsonb(ex_name); ex_cents := null;
    end loop;
    insert into public.app_order_items (order_id, item_key, name, cat, station, variant, extras, qty, unit_cents, note)
    values (v_id, m.key, m.name, m.cat, m.station, v_var, v_exs, v_qty, v_unit, left(coalesce(it ->> 'note', ''), 200));
    v_total := v_total + v_unit * v_qty;
  end loop;
  if v_total <= 0 or v_total > 50000 then raise exception 'bad_total'; end if;
  update public.app_orders set total_cents = v_total where id = v_id;
  return jsonb_build_object('id', v_id, 'ref', v_ref, 'total_cents', v_total);
end $$;
revoke all on function public.app_create_order(text, text, text, jsonb, integer, text) from public, anon;
grant execute on function public.app_create_order(text, text, text, jsonb, integer, text) to authenticated;

-- Ágora: los pedidos con hora de recogida esperan hasta 30 minutos antes.
do $$
declare d text;
begin
  select pg_get_functiondef('public.app_agora_claim(integer)'::regprocedure) into d;
  if d like '%pickup_at%' then return; end if;
  if d not like '%where o.payment_status in (''paid'', ''table'') and (%' then
    raise exception 'app_agora_claim: no encuentro la condición que hay que ampliar (revisar a mano)';
  end if;
  execute replace(d, 'where o.payment_status in (''paid'', ''table'') and (',
    'where (o.mode <> ''recoger'' or o.pickup_at is null or o.pickup_at <= now() + interval ''30 minutes'') and o.payment_status in (''paid'', ''table'') and (');
end $$;

notify pgrst, 'reload schema';
