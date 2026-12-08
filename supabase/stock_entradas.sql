-- ROCE STOCK · módulo «Entradas de mercancía»: corregir o anular una entrada ya recibida.
-- Ejecutar una vez en Supabase → SQL Editor (después de stock.sql y hr.sql). Se puede repetir sin problema.
--
-- Una «entrada» es un pedido recibido (con pedido previo o sin él). Corregirla cambia a la vez:
--   · los envases recibidos, el precio, la caducidad de cada producto,
--   · el stock teórico y el coste medio de cada producto afectado,
--   · el albarán (número, importe, fecha de recepción) y el importe a pagar.
-- Anularla devuelve el stock a como estaba y deja el pedido como «cancelado».
-- Todo queda apuntado en el registro de cambios del panel (panel_audit).

-- Retira el stock que aportó un producto en una entrada y deshace su efecto en el coste medio. Devuelve la fecha original del movimiento.
create or replace function public.stock_entry_unapply(p_order uuid, p_item uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_qty numeric; v_val numeric; v_at timestamptz; v_stock numeric; v_cost numeric; v_prev numeric; v_prev_cost numeric;
begin
  select coalesce(sum(qty), 0), coalesce(sum(qty * coalesce(unit_cost, 0)), 0), min(moved_at)
    into v_qty, v_val, v_at
  from public.stock_movements where order_id = p_order and item_id = p_item and kind = 'entrada';
  if v_qty = 0 then return null; end if;
  select stock, cost into v_stock, v_cost from public.stock_items where id = p_item for update;
  delete from public.stock_movements where order_id = p_order and item_id = p_item and kind = 'entrada';   -- el disparador resta el stock
  v_prev := coalesce(v_stock, 0) - v_qty;
  if v_prev > 0 then
    v_prev_cost := (coalesce(v_cost, 0) * coalesce(v_stock, 0) - v_val) / v_prev;
    if v_prev_cost >= 0 then update public.stock_items set cost = round(v_prev_cost, 4) where id = p_item; end if;
  end if;
  return v_at;
end $$;
revoke all on function public.stock_entry_unapply(uuid, uuid) from public, anon, authenticated;

-- Corrige una entrada.
--   p_lines: [{"id": línea o null (producto añadido), "item_id", "packs": envases recibidos, "pack_qty", "price_cents", "expires_on": fecha o null}]
--   p_head : {"received_on": "AAAA-MM-DD", "albaran_ref": "...", "albaran_cents": 1234 o null, "note": "..."}  (todo opcional)
create or replace function public.stock_entry_edit(p_order uuid, p_lines jsonb, p_head jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  o record; x jsonb; v_item uuid; v_packs numeric; v_pq numeric; v_price int; v_exp date; v_id uuid;
  v_total int := 0; v_at timestamptz; v_moved timestamptz; v_who text := coalesce(auth.jwt() ->> 'email', ''); v_unplanned boolean;
  v_new_day date; v_pay int; v_qty numeric; v_val numeric; v_exps jsonb := '{}'::jsonb; v_seen uuid[] := '{}'; r record; v_n int := 0;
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
        update public.stock_order_lines set received_packs = v_packs, pack_qty = v_pq, price_cents = v_price where id = v_id;
      end if;
    else
      v_item := (x ->> 'item_id')::uuid;
      if v_item is null or not exists (select 1 from public.stock_items where id = v_item) then raise exception 'bad_item'; end if;
      if v_packs > 0 then
        insert into public.stock_order_lines (order_id, item_id, packs, pack_qty, price_cents, received_packs) values (p_order, v_item, v_packs, v_pq, v_price, v_packs);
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
    select coalesce(sum(coalesce(received_packs, 0) * pack_qty), 0),
           coalesce(sum(coalesce(received_packs, 0) * price_cents / 100.0), 0)
      into v_qty, v_val
    from public.stock_order_lines where order_id = p_order and item_id = v_item;
    v_exp := nullif(v_exps ->> v_item::text, '')::date;
    if v_qty > 0 then
      insert into public.stock_movements (item_id, kind, qty, unit_cost, ref, note, order_id, moved_at, expires_on, created_by)
      values (v_item, 'entrada', v_qty, v_val / v_qty, 'pedido', 'entrada corregida', p_order, v_moved, v_exp, v_who);
      v_n := v_n + 1;
    end if;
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

-- Anula una entrada: devuelve el stock y deja el pedido como «cancelado».
create or replace function public.stock_entry_void(p_order uuid, p_reason text default '') returns void
language plpgsql security definer set search_path = public as $$
declare o record; r record; v_who text := coalesce(auth.jwt() ->> 'email', '');
begin
  if not public.has_tab('stock_edit') then raise exception 'forbidden'; end if;
  select * into o from public.stock_orders where id = p_order for update;
  if o.id is null then raise exception 'no_order'; end if;
  if o.status <> 'recibido' then raise exception 'not_received'; end if;
  for r in select distinct item_id from public.stock_movements where order_id = p_order and kind = 'entrada' loop
    perform public.stock_entry_unapply(p_order, r.item_id);
  end loop;
  update public.stock_order_lines set received_packs = 0 where order_id = p_order;
  update public.stock_orders set status = 'cancelado', total_cents = 0, paid_at = null,
    note = left('ENTRADA ANULADA' || case when btrim(coalesce(p_reason, '')) <> '' then ' (' || btrim(p_reason) || ')' else '' end || ' · ' || coalesce(note, ''), 500)
  where id = p_order;
  perform public.panel_log('stock', 'entrada_anulada', p_order::text, jsonb_build_object('reason', coalesce(p_reason, ''), 'by', v_who));
end $$;
revoke all on function public.stock_entry_void(uuid, text) from public, anon;
grant execute on function public.stock_entry_void(uuid, text) to authenticated;
