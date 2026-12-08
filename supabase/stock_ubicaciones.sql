-- ROCE STOCK · un producto puede estar en varias ubicaciones a la vez (almacén y cámara, barra y planta 1…).
-- Ejecutar una vez en Supabase → SQL Editor (después de stock.sql, stock_entradas.sql y stock_ubicacion_planta1.sql). Se puede repetir sin problema.
--
-- · stock_items.location sigue siendo la ubicación HABITUAL (la que se propone por defecto).
-- · stock_item_locs guarda cuánto hay de cada producto en cada ubicación (su suma = stock_items.stock).
-- · Cada movimiento lleva su ubicación; si no se indica, se usa la habitual del producto.
-- · Entrar mercancía permite elegir dónde se guarda; «Mover de ubicación» pasa stock de un sitio a otro sin cambiar el total.

alter table public.stock_movements    add column if not exists location text;
alter table public.stock_order_lines  add column if not exists location text;
alter table public.stock_movements    drop constraint if exists stock_movements_location_check;
alter table public.stock_movements    add constraint stock_movements_location_check   check (location is null or location in ('almacen', 'camara', 'cocina', 'barra', 'planta1'));
alter table public.stock_order_lines  drop constraint if exists stock_order_lines_location_check;
alter table public.stock_order_lines  add constraint stock_order_lines_location_check check (location is null or location in ('almacen', 'camara', 'cocina', 'barra', 'planta1'));

create table if not exists public.stock_item_locs (
  item_id  uuid not null references public.stock_items (id) on delete cascade,
  location text not null check (location in ('almacen', 'camara', 'cocina', 'barra', 'planta1')),
  stock    numeric not null default 0,
  primary key (item_id, location)
);
alter table public.stock_item_locs enable row level security;
drop policy if exists stock_item_locs_read on public.stock_item_locs;
create policy stock_item_locs_read on public.stock_item_locs for select to authenticated using (public.has_tab('stock'));
-- Sin política de escritura: solo cambia a través de los movimientos y de stock_move_location (que corren con permisos del dueño).

-- Los movimientos antiguos se consideran de la ubicación habitual; el stock actual se reparte ahí.
update public.stock_movements m set location = i.location from public.stock_items i where m.item_id = i.id and m.location is null;
insert into public.stock_item_locs (item_id, location, stock)
select id, location, stock from public.stock_items
on conflict (item_id, location) do nothing;

-- Un movimiento sin ubicación se guarda en la habitual del producto.
create or replace function public.stock_movements_loc() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.location is null then select location into new.location from public.stock_items where id = new.item_id; end if;
  return new;
end $$;
drop trigger if exists stock_movements_loc on public.stock_movements;
create trigger stock_movements_loc before insert on public.stock_movements for each row execute function public.stock_movements_loc();

-- Aplica cada movimiento al stock total, al coste medio y al stock de su ubicación.
create or replace function public.stock_movements_apply() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.kind = 'entrada' and new.unit_cost is not null and new.qty > 0 then
      update public.stock_items set
        cost = case when stock > 0 then round(((stock * cost) + (new.qty * new.unit_cost)) / (stock + new.qty), 4) else new.unit_cost end,
        stock = stock + new.qty
      where id = new.item_id;
    else
      update public.stock_items set stock = stock + new.qty where id = new.item_id;
    end if;
    insert into public.stock_item_locs (item_id, location, stock) values (new.item_id, new.location, new.qty)
    on conflict (item_id, location) do update set stock = public.stock_item_locs.stock + excluded.stock;
    return new;
  else
    update public.stock_items set stock = stock - old.qty where id = old.item_id;
    if old.location is not null then
      insert into public.stock_item_locs (item_id, location, stock) values (old.item_id, old.location, -old.qty)
      on conflict (item_id, location) do update set stock = public.stock_item_locs.stock + excluded.stock;
    end if;
    return old;
  end if;
end $$;

-- Pasa stock de una ubicación a otra (el total no cambia).
create or replace function public.stock_move_location(p_item uuid, p_from text, p_to text, p_qty numeric) returns void
language plpgsql security definer set search_path = public as $$
declare v_who text := coalesce(auth.jwt() ->> 'email', '');
begin
  if not (public.has_tab('stock_count') or public.has_tab('stock_edit')) then raise exception 'forbidden'; end if;
  if p_from is null or p_to is null or p_from = p_to or p_from not in ('almacen', 'camara', 'cocina', 'barra', 'planta1') or p_to not in ('almacen', 'camara', 'cocina', 'barra', 'planta1') then raise exception 'bad_location'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'bad_qty'; end if;
  if not exists (select 1 from public.stock_items where id = p_item) then raise exception 'bad_item'; end if;
  insert into public.stock_item_locs (item_id, location, stock) values (p_item, p_from, -p_qty)
    on conflict (item_id, location) do update set stock = public.stock_item_locs.stock - p_qty;
  insert into public.stock_item_locs (item_id, location, stock) values (p_item, p_to, p_qty)
    on conflict (item_id, location) do update set stock = public.stock_item_locs.stock + p_qty;
  perform public.panel_log('stock', 'ubicacion_movida', p_item::text, jsonb_build_object('from', p_from, 'to', p_to, 'qty', p_qty, 'by', v_who));
end $$;
revoke all on function public.stock_move_location(uuid, text, text, numeric) from public, anon;
grant execute on function public.stock_move_location(uuid, text, text, numeric) to authenticated;

-- Recepción de un pedido: p_lines = [{"id": línea, "packs": envases recibidos, "location": dónde se guarda (opcional)}, …]
create or replace function public.stock_receive_order(p_order uuid, p_lines jsonb) returns void language plpgsql as $$
declare o record; l record; r numeric; v_loc text; v_ord numeric := 0; v_got numeric := 0; v_total int := 0; v_pay int;
begin
  select * into o from public.stock_orders where id = p_order for update;
  if o.id is null then raise exception 'no_order'; end if;
  if o.status in ('recibido', 'cancelado') then raise exception 'order_closed'; end if;
  for l in select * from public.stock_order_lines where order_id = p_order loop
    r := coalesce((select (x ->> 'packs')::numeric from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) x where x ->> 'id' = l.id::text), l.packs);
    if r < 0 then r := 0; end if;
    v_loc := coalesce(nullif((select x ->> 'location' from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) x where x ->> 'id' = l.id::text), ''), l.location);
    update public.stock_order_lines set received_packs = r, location = v_loc where id = l.id;
    if r > 0 then
      insert into public.stock_movements (item_id, kind, qty, unit_cost, ref, order_id, location, created_by)
      values (l.item_id, 'entrada', r * l.pack_qty, (l.price_cents / 100.0) / l.pack_qty, 'pedido', p_order, v_loc, coalesce(auth.jwt() ->> 'email', ''));
    end if;
    v_ord := v_ord + l.packs * l.price_cents; v_got := v_got + least(r, l.packs) * l.price_cents; v_total := v_total + round(r * l.price_cents);
  end loop;
  select payment_days into v_pay from public.stock_suppliers where id = o.supplier_id;
  update public.stock_orders set status = 'recibido', received_at = now(), total_cents = v_total, due_on = current_date + coalesce(v_pay, 0) where id = p_order;
  if v_ord > 0 then update public.stock_suppliers set fill_sum = fill_sum + (v_got / v_ord), fill_n = fill_n + 1 where id = o.supplier_id; end if;
end $$;

-- Corrige una entrada.
--   p_lines: [{"id": línea o null (producto añadido), "item_id", "packs": envases recibidos, "pack_qty", "price_cents", "expires_on": fecha o null, "location": ubicación o null}]
--   p_head : {"received_on": "AAAA-MM-DD", "albaran_ref": "...", "albaran_cents": 1234 o null, "note": "..."}  (todo opcional)
create or replace function public.stock_entry_edit(p_order uuid, p_lines jsonb, p_head jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  o record; x jsonb; v_item uuid; v_packs numeric; v_pq numeric; v_price int; v_exp date; v_id uuid;
  v_total int := 0; v_at timestamptz; v_moved timestamptz; v_who text := coalesce(auth.jwt() ->> 'email', ''); v_unplanned boolean;
  v_new_day date; v_pay int; v_qty numeric; v_val numeric; v_loc text; g record; v_exps jsonb := '{}'::jsonb; v_seen uuid[] := '{}'; r record; v_n int := 0;
begin
  if not public.has_tab('stock_edit') then raise exception 'forbidden'; end if;
  select * into o from public.stock_orders where id = p_order for update;
  if o.id is null then raise exception 'no_order'; end if;
  if o.status <> 'recibido' then raise exception 'not_received'; end if;
  v_unplanned := coalesce(o.note, '') like 'ENTRADA SIN PEDIDO%';
  v_new_day := nullif(p_head ->> 'received_on', '')::date;
  if v_new_day is not null and v_new_day > (now() at time zone 'Europe/Madrid')::date then raise exception 'future_date'; end if;

  -- 1) Validar y fijar las líneas
  for x in select * from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    v_packs := coalesce((x ->> 'packs')::numeric, 0);
    v_pq := coalesce((x ->> 'pack_qty')::numeric, 0);
    v_price := coalesce((x ->> 'price_cents')::int, 0);
    if v_packs < 0 or v_price < 0 then raise exception 'bad_line'; end if;
    if v_pq <= 0 then raise exception 'bad_pack'; end if;
    if nullif(x ->> 'id', '') is not null then
      v_id := (x ->> 'id')::uuid; v_item := null;
      select item_id into v_item from public.stock_order_lines where id = v_id and order_id = p_order;
      if v_item is null then raise exception 'bad_line'; end if;
      if v_packs = 0 and v_unplanned then
        delete from public.stock_order_lines where id = v_id;
      else
        update public.stock_order_lines set received_packs = v_packs, pack_qty = v_pq, price_cents = v_price, location = case when x ? 'location' then nullif(x ->> 'location', '') else location end where id = v_id;
      end if;
    else
      v_item := (x ->> 'item_id')::uuid;
      if v_item is null or not exists (select 1 from public.stock_items where id = v_item) then raise exception 'bad_item'; end if;
      if v_packs > 0 then
        insert into public.stock_order_lines (order_id, item_id, packs, pack_qty, price_cents, received_packs, location) values (p_order, v_item, v_packs, v_pq, v_price, v_packs, nullif(x ->> 'location', ''));
      end if;
    end if;
    v_seen := v_seen || v_item;
    if nullif(x ->> 'expires_on', '') is not null then v_exps := v_exps || jsonb_build_object(v_item::text, x ->> 'expires_on'); end if;
  end loop;
  -- Líneas que no vienen en la lista: se quedan como estaban (no se tocan) y siguen contando.
  for r in select item_id from public.stock_order_lines where order_id = p_order loop v_seen := v_seen || r.item_id; end loop;

  -- 2) Rehacer los movimientos de stock de cada producto afectado
  for v_item in select distinct u from unnest(v_seen) u loop
    v_at := public.stock_entry_unapply(p_order, v_item);
    v_moved := coalesce(case when v_new_day is not null then (v_new_day + time '12:00') at time zone 'Europe/Madrid' end, v_at, o.received_at, now());
    v_exp := nullif(v_exps ->> v_item::text, '')::date;
    -- un movimiento por ubicación (las líneas sin ubicación van a la habitual del producto)
    for g in
      select coalesce(l.location, i.location) loc, sum(coalesce(l.received_packs, 0) * l.pack_qty) qty, sum(coalesce(l.received_packs, 0) * l.price_cents / 100.0) val
      from public.stock_order_lines l join public.stock_items i on i.id = l.item_id
      where l.order_id = p_order and l.item_id = v_item group by 1
    loop
      if g.qty > 0 then
        insert into public.stock_movements (item_id, kind, qty, unit_cost, ref, note, order_id, moved_at, expires_on, location, created_by)
        values (v_item, 'entrada', g.qty, g.val / g.qty, 'pedido', 'entrada corregida', p_order, v_moved, v_exp, g.loc, v_who);
        v_n := v_n + 1;
      end if;
    end loop;
  end loop;

  -- 3) Cabecera: importes, fechas, albarán
  select coalesce(sum(round(coalesce(received_packs, 0) * price_cents)), 0)::int into v_total from public.stock_order_lines where order_id = p_order;
  select payment_days into v_pay from public.stock_suppliers where id = o.supplier_id;
  update public.stock_orders set
    total_cents = v_total,
    received_at = case when v_new_day is not null then (v_new_day + time '12:00') at time zone 'Europe/Madrid' else received_at end,
    due_on = case when v_new_day is not null then v_new_day + coalesce(v_pay, 0) else due_on end,
    albaran_ref = case when p_head ? 'albaran_ref' then left(coalesce(p_head ->> 'albaran_ref', ''), 60) else albaran_ref end,
    albaran_cents = case when p_head ? 'albaran_cents' then nullif(p_head ->> 'albaran_cents', '')::int else albaran_cents end,
    note = case when p_head ? 'note' then left(coalesce(p_head ->> 'note', ''), 500) else note end
  where id = p_order;
  perform public.panel_log('stock', 'entrada_corregida', p_order::text, jsonb_build_object('lines', jsonb_array_length(coalesce(p_lines, '[]'::jsonb)), 'total_cents', v_total, 'by', v_who));
end $$;
revoke all on function public.stock_entry_edit(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.stock_entry_edit(uuid, jsonb, jsonb) to authenticated;

