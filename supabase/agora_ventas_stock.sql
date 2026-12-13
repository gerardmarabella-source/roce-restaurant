-- ROCE STOCK · ventas de Ágora. Guarda cada línea vendida y descuenta del stock las que tienen escandallo.
-- Las que no lo tienen quedan pendientes y se descuentan solas cuando se cree (la función se llama cada noche).
-- El stock puede quedar en negativo: se compensa al meter los albaranes. Ejecutar en Supabase → SQL Editor (se puede repetir).

create table if not exists public.stock_agora_lines (
  doc        text not null,                 -- serie-número del ticket o factura
  line       int  not null,                 -- posición de la línea dentro del documento
  day        date not null,                 -- día de servicio (lo cobrado antes de las 7:00 es de la noche anterior)
  sold_at    timestamptz not null,
  product_id bigint,
  name       text not null,
  format     text not null default '',      -- formato de venta de Ágora (copa, chupito…)
  qty        numeric not null,
  applied_at timestamptz,                   -- cuándo se descontó; null = sin escandallo todavía
  primary key (doc, line)
);
create index if not exists stock_agora_lines_pending on public.stock_agora_lines (product_id) where applied_at is null;

create table if not exists public.stock_agora_sync (
  id       int primary key check (id = 1),
  last_run timestamptz,
  ok       boolean,
  error    text,
  detail   jsonb
);

alter table public.stock_agora_lines enable row level security;
alter table public.stock_agora_sync enable row level security;
drop policy if exists stock_agora_lines_read on public.stock_agora_lines;
create policy stock_agora_lines_read on public.stock_agora_lines for select to authenticated using (public.has_tab('stock'));
drop policy if exists stock_agora_sync_read on public.stock_agora_sync;
create policy stock_agora_sync_read on public.stock_agora_sync for select to authenticated using (public.has_tab('stock'));

create or replace function public.stock_agora_apply() returns jsonb
language plpgsql security definer set search_path = public as $$
declare g record; r record; v_sale uuid; v_at timestamptz; v_lines int := 0; v_sales int := 0; v_pending int;
begin
  perform pg_advisory_xact_lock(hashtext('stock_agora_apply'));
  for g in
    with pend as (
      select l.doc, l.line, l.day, l.sold_at, l.qty, rec.id as recipe_id, rec.name as recipe_name
      from public.stock_agora_lines l
      cross join lateral (
        select x.id, x.name from public.stock_recipes x
        where x.active and x.agora_id = l.product_id::text and coalesce(x.agora_format, '') in (l.format, '')
          -- los escandallos que solo llevan la línea «Coste cóctel · …» no descuentan nada: se quedan pendientes
          and exists (select 1 from public.stock_recipe_lines rl join public.stock_items i on i.id = rl.item_id
                      where rl.recipe_id = x.id and i.name not like 'Coste cóctel%')
        order by (coalesce(x.agora_format, '') = l.format) desc, x.created_at
        limit 1
      ) rec
      where l.applied_at is null
    )
    select recipe_id, recipe_name, day, sum(qty) as q, max(sold_at) as last_at, array_agg(doc || '#' || line) as keys, count(*) as n
    from pend group by recipe_id, recipe_name, day
  loop
    v_sale := null;
    v_at := (g.day + time '12:00') at time zone 'Europe/Madrid';
    if g.q > 0 then
      insert into public.stock_sales (recipe_id, qty, day, extra, note) values (g.recipe_id, g.q, g.day, false, 'Ágora') returning id into v_sale;
      v_sales := v_sales + 1;
    end if;
    if g.q <> 0 then                          -- negativo = devolución de algo vendido antes
      for r in select rl.item_id, rl.qty from public.stock_recipe_lines rl join public.stock_items i on i.id = rl.item_id
               where rl.recipe_id = g.recipe_id and i.name not like 'Coste cóctel%' loop
        insert into public.stock_movements (item_id, kind, qty, extra, ref, sale_id, moved_at, created_by)
        values (r.item_id, 'consumo', -(r.qty * g.q), false, 'venta · ' || g.recipe_name, v_sale, v_at, 'agora');
        -- si el producto se recontó después de venderse, el recuento ya lo recogía: se compensa para no restarlo dos veces
        if exists (select 1 from public.stock_movements m where m.item_id = r.item_id and m.kind = 'recuento' and m.moved_at > g.last_at) then
          insert into public.stock_movements (item_id, kind, qty, ref, sale_id, created_by)
          values (r.item_id, 'ajuste', r.qty * g.q, 'venta ya recogida en el recuento', v_sale, 'agora');
        end if;
      end loop;
    end if;
    update public.stock_agora_lines set applied_at = now() where (doc || '#' || line) = any (g.keys);
    v_lines := v_lines + g.n;
  end loop;
  select count(*) into v_pending from public.stock_agora_lines where applied_at is null;
  return jsonb_build_object('applied', v_lines, 'sales', v_sales, 'pending', v_pending);
end $$;
revoke all on function public.stock_agora_apply() from public, anon, authenticated;
grant execute on function public.stock_agora_apply() to service_role;
