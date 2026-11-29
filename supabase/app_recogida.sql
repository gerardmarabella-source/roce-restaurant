-- ROCE · App: hora de recogida de los pedidos «para recoger». Se puede ejecutar más de una vez. Solo añade una función
-- (la columna app_orders.pickup_at ya existe). La app la llama justo después de crear el pedido y antes de pagar.
-- Sin hora (pickup_at vacío) significa «lo antes posible».
create or replace function public.app_order_set_pickup(p_order uuid, p_time text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.app_orders%rowtype;
  v_min integer;
  v_limit integer;
  v_at timestamptz;
begin
  select * into o from public.app_orders where id = p_order for update;
  if not found or o.customer_id is distinct from auth.uid() then raise exception 'not_found'; end if;
  if o.mode <> 'recoger' or o.payment_status <> 'pending' then raise exception 'not_editable'; end if;
  if p_time is null or p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'bad_pickup'; end if;
  v_min := split_part(p_time, ':', 1)::integer * 60 + split_part(p_time, ':', 2)::integer;
  v_at := (((now() at time zone 'Europe/Madrid')::date)::timestamp + make_interval(mins => v_min)) at time zone 'Europe/Madrid';
  -- Como muy tarde, al cierre (20:00) o cuando deja de servirse lo más temprano del pedido (el brunch, 12:30).
  select least(1200, coalesce(min(m.to_min), 1200)) into v_limit
    from public.app_order_items i join public.app_menu_items m on m.key = i.item_key
   where i.order_id = o.id;
  if v_at < now() + interval '5 minutes' or v_min > v_limit then raise exception 'bad_pickup'; end if;
  update public.app_orders set pickup_at = v_at where id = o.id;
  return jsonb_build_object('ok', true, 'pickup_at', v_at);
end;
$$;
revoke all on function public.app_order_set_pickup(uuid, text) from public, anon;
grant execute on function public.app_order_set_pickup(uuid, text) to authenticated;
notify pgrst, 'reload schema';
