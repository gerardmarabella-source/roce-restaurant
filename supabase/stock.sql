-- ROCE STOCK · Compras y almacén (panel de administración). Se puede ejecutar más de una vez.
-- Crea las tablas del motor de aprovisionamiento: proveedores (con calendario de pedidos y reparto, plazos de pago y mínimos),
-- productos/ingredientes con su stock, ofertas por proveedor (formato y precio), escandallos, ventas registradas, movimientos
-- de almacén (entradas, consumos, mermas, ajustes y recuentos) y pedidos con sus recepciones.
-- Permisos: ver = «stock»; editar = «stock_edit» (se dan desde Equipo; los administradores tienen todo). Requiere permisos_finos.sql (has_tab).
-- Cantidades siempre en unidad base del producto: kg, l o ud. Importes en céntimos (precio por envase) o € por unidad base (coste).

create table if not exists public.stock_suppliers (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  email            text not null default '',
  phone            text not null default '',
  contact          text not null default '',
  order_days       int[] not null default '{1,2,3,4,5}',         -- días en que se puede pedir (1 = lunes … 7 = domingo)
  cutoff_min       int  not null default 1080 check (cutoff_min between 0 and 1439),   -- hora límite del pedido (minutos desde las 0:00)
  lead_days        int  not null default 1 check (lead_days between 0 and 30),         -- días entre el pedido y la entrega
  delivery_days    int[] not null default '{1,2,3,4,5,6}',       -- días en que reparte
  closed_dates     date[] not null default '{}',                  -- festivos o cierres propios del proveedor
  payment_days     int  not null default 0 check (payment_days between 0 and 180),    -- 0 = contado
  min_order_cents  int  not null default 0 check (min_order_cents >= 0),
  fill_sum         numeric not null default 0,                    -- fiabilidad: suma de % servido y nº de recepciones (se aprende solo)
  fill_n           int not null default 0,
  notes            text not null default '',
  active           boolean not null default true,
  demo             boolean not null default false,
  created_at       timestamptz not null default now()
);

create table if not exists public.stock_items (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  category        text not null default '',
  unit            text not null default 'kg' check (unit in ('kg', 'l', 'ud')),
  location        text not null default 'almacen' check (location in ('almacen', 'camara', 'cocina', 'barra')),
  stock           numeric not null default 0,                     -- stock teórico (lo mantiene el trigger de movimientos)
  safety          numeric not null default 0 check (safety >= 0), -- stock de seguridad
  shelf_life_days int check (shelf_life_days is null or shelf_life_days > 0),
  daily_use       numeric not null default 0 check (daily_use >= 0),   -- consumo diario estimado a mano (sirve hasta que haya ventas)
  dow             jsonb not null default '[1,1,1,1,1,1,1]',        -- factor por día de la semana (lunes … domingo)
  cost            numeric not null default 0,                     -- coste medio por unidad base (€)
  yurest_id       bigint,
  active          boolean not null default true,
  demo            boolean not null default false,
  created_at      timestamptz not null default now()
);

create table if not exists public.stock_offers (
  id          uuid primary key default gen_random_uuid(),
  item_id     uuid not null references public.stock_items(id) on delete cascade,
  supplier_id uuid not null references public.stock_suppliers(id) on delete cascade,
  format      text not null default '',                           -- «caja 6 botellas», «saco 25 kg»…
  pack_qty    numeric not null check (pack_qty > 0),              -- unidades base por envase
  price_cents int not null check (price_cents >= 0),              -- precio por envase, sin IVA
  min_packs   int not null default 1 check (min_packs >= 1),
  active      boolean not null default true,
  unique (item_id, supplier_id, format)
);

create table if not exists public.stock_recipes (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  agora_id   text not null default '',                            -- enlace con el producto de Ágora (para cuando se conecten las ventas)
  price_cents int not null default 0 check (price_cents >= 0),    -- precio de venta con IVA incluido
  active     boolean not null default true,
  demo       boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.stock_recipe_lines (
  id        uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.stock_recipes(id) on delete cascade,
  item_id   uuid not null references public.stock_items(id) on delete cascade,
  qty       numeric not null check (qty > 0)                      -- unidades base por ración
);

create table if not exists public.stock_orders (
  id          uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.stock_suppliers(id) on delete cascade,
  status      text not null default 'aprobado' check (status in ('borrador', 'aprobado', 'enviado', 'recibido', 'cancelado')),
  ordered_on  date not null default current_date,
  expected_on date,
  total_cents int not null default 0,
  due_on      date,                                               -- vencimiento del pago
  paid_at     timestamptz,
  note        text not null default '',
  approved_by text not null default '',
  received_at timestamptz,
  created_at  timestamptz not null default now()
);
create table if not exists public.stock_order_lines (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.stock_orders(id) on delete cascade,
  item_id       uuid not null references public.stock_items(id) on delete cascade,
  offer_id      uuid references public.stock_offers(id) on delete set null,
  packs         numeric not null check (packs > 0),
  rec_packs     numeric,                                          -- lo que recomendó el motor (para aprender de las desviaciones)
  pack_qty      numeric not null check (pack_qty > 0),
  price_cents   int not null check (price_cents >= 0),
  received_packs numeric
);

create table if not exists public.stock_sales (
  id         uuid primary key default gen_random_uuid(),
  recipe_id  uuid not null references public.stock_recipes(id) on delete cascade,
  qty        numeric not null check (qty > 0),
  day        date not null default current_date,
  extra      boolean not null default false,                      -- venta extraordinaria (evento…): no cuenta para la previsión
  note       text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.stock_movements (
  id         uuid primary key default gen_random_uuid(),
  item_id    uuid not null references public.stock_items(id) on delete cascade,
  kind       text not null check (kind in ('entrada', 'consumo', 'merma', 'ajuste', 'recuento')),
  qty        numeric not null,                                    -- con signo: + entra, − sale
  unit_cost  numeric,                                             -- € por unidad base (entradas)
  extra      boolean not null default false,
  ref        text not null default '',
  note       text not null default '',
  order_id   uuid references public.stock_orders(id) on delete set null,
  sale_id    uuid references public.stock_sales(id) on delete cascade,
  moved_at   timestamptz not null default now(),
  created_by text not null default ''
);
create index if not exists stock_movements_item_idx on public.stock_movements (item_id, moved_at desc);
create index if not exists stock_movements_kind_idx on public.stock_movements (kind, moved_at desc);

-- Calendario de demanda: aumentos o bajadas de consumo en un periodo (Fallas +40 % en cervezas, Navidad, cierres…).
-- scope: 'all' = toda la actividad · 'family' = una categoría de productos · 'item' = un producto. pct: +40 sube un 40 %, -30 baja un 30 %.
create table if not exists public.stock_uplifts (
  id         uuid primary key default gen_random_uuid(),
  name       text not null default '',
  scope      text not null default 'family' check (scope in ('all', 'family', 'item')),
  family     text not null default '',
  item_id    uuid references public.stock_items(id) on delete cascade,
  starts_on  date not null,
  ends_on    date not null,
  pct        numeric not null check (pct > -100 and pct <= 1000),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

create table if not exists public.stock_settings (
  key   text primary key,
  value jsonb not null
);

-- Catálogo de Ágora (lo rellena la función stock-agora, solo lectura del TPV): familias y productos que se venden.
create table if not exists public.stock_agora_families (
  id        bigint primary key,
  name      text not null,
  synced_at timestamptz not null default now()
);
create table if not exists public.stock_agora_products (
  id          bigint primary key,
  name        text not null,
  family_id   bigint,
  price_cents int not null default 0,                              -- precio de la tarifa general (IVA incluido)
  vat_rate    numeric,
  formats     jsonb not null default '[]',                         -- formatos de venta (copa, botella, chupito…): [{id, name, ratio, price_cents}]
  active      boolean not null default true,                       -- false = ya no existe en Ágora
  synced_at   timestamptz not null default now()
);
create index if not exists stock_agora_products_family_idx on public.stock_agora_products (family_id);
-- Un escandallo se cuelga de un producto de Ágora (agora_id) y, si el producto tiene formatos, de uno de ellos (agora_format = nombre del formato; vacío = formato base).
alter table public.stock_recipes add column if not exists agora_format text not null default '';
-- Envío del pedido al proveedor por email.
alter table public.stock_orders add column if not exists sent_at timestamptz;
alter table public.stock_orders add column if not exists sent_to  text not null default '';

-- Mantiene el stock teórico y el coste medio ponderado.
create or replace function public.stock_movements_apply() returns trigger language plpgsql as $$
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
    return new;
  else
    update public.stock_items set stock = stock - old.qty where id = old.item_id;
    return old;
  end if;
end $$;
drop trigger if exists stock_movements_apply on public.stock_movements;
create trigger stock_movements_apply after insert or delete on public.stock_movements for each row execute function public.stock_movements_apply();

-- Consumo observado (sin lo extraordinario) por producto y día de la semana, de las últimas semanas: {item: {dow: {s: total, n: días}}}
create or replace function public.stock_consumption(p_days int default 56) returns jsonb language sql stable as $$
  with t as (select (now() at time zone 'Europe/Madrid')::date today),
  m as (
    select item_id, (moved_at at time zone 'Europe/Madrid')::date d, sum(-qty) q
    from public.stock_movements, t
    where kind = 'consumo' and not extra and moved_at >= now() - make_interval(days => p_days)
      and (moved_at at time zone 'Europe/Madrid')::date < t.today
    group by 1, 2
  ),
  f as (select item_id, min(d) d0 from m group by 1),
  cnt as (
    select f.item_id, extract(isodow from g)::int dow, count(*) n
    from f, t, generate_series(f.d0::timestamp, (t.today - 1)::timestamp, interval '1 day') g group by 1, 2
  ),
  tot as (select item_id, extract(isodow from d)::int dow, sum(q) s from m group by 1, 2)
  select coalesce(jsonb_object_agg(x.item_id, x.o), '{}'::jsonb) from (
    select c.item_id, jsonb_object_agg(c.dow, jsonb_build_object('s', coalesce(tt.s, 0), 'n', c.n)) o
    from cnt c left join tot tt on tt.item_id = c.item_id and tt.dow = c.dow group by c.item_id
  ) x;
$$;

-- Registra la venta de N raciones de un escandallo y descuenta de golpe todos sus ingredientes.
create or replace function public.stock_register_sale(p_recipe uuid, p_qty numeric, p_day date default current_date, p_extra boolean default false, p_note text default '')
returns uuid language plpgsql as $$
declare v_id uuid; r record; v_name text;
begin
  if p_qty is null or p_qty <= 0 then raise exception 'bad_qty'; end if;
  select name into v_name from public.stock_recipes where id = p_recipe;
  if v_name is null then raise exception 'no_recipe'; end if;
  insert into public.stock_sales (recipe_id, qty, day, extra, note) values (p_recipe, p_qty, p_day, p_extra, coalesce(p_note, '')) returning id into v_id;
  for r in select item_id, qty from public.stock_recipe_lines where recipe_id = p_recipe loop
    insert into public.stock_movements (item_id, kind, qty, extra, ref, sale_id, moved_at, created_by)
    values (r.item_id, 'consumo', -(r.qty * p_qty), p_extra, 'venta · ' || v_name, v_id, ((p_day + time '12:00') at time zone 'Europe/Madrid'), coalesce(auth.jwt() ->> 'email', ''));
  end loop;
  return v_id;
end $$;

-- Recepción de un pedido: p_lines = [{"id": línea, "packs": envases recibidos}, …]. Entra el stock, se guarda el coste y se aprende la fiabilidad del proveedor.
create or replace function public.stock_receive_order(p_order uuid, p_lines jsonb) returns void language plpgsql as $$
declare o record; l record; r numeric; v_ord numeric := 0; v_got numeric := 0; v_total int := 0; v_pay int;
begin
  select * into o from public.stock_orders where id = p_order for update;
  if o.id is null then raise exception 'no_order'; end if;
  if o.status in ('recibido', 'cancelado') then raise exception 'order_closed'; end if;
  for l in select * from public.stock_order_lines where order_id = p_order loop
    r := coalesce((select (x ->> 'packs')::numeric from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) x where x ->> 'id' = l.id::text), l.packs);
    if r < 0 then r := 0; end if;
    update public.stock_order_lines set received_packs = r where id = l.id;
    if r > 0 then
      insert into public.stock_movements (item_id, kind, qty, unit_cost, ref, order_id, created_by)
      values (l.item_id, 'entrada', r * l.pack_qty, (l.price_cents / 100.0) / l.pack_qty, 'pedido', p_order, coalesce(auth.jwt() ->> 'email', ''));
    end if;
    v_ord := v_ord + l.packs * l.price_cents; v_got := v_got + least(r, l.packs) * l.price_cents; v_total := v_total + round(r * l.price_cents);
  end loop;
  select payment_days into v_pay from public.stock_suppliers where id = o.supplier_id;
  update public.stock_orders set status = 'recibido', received_at = now(), total_cents = v_total, due_on = current_date + coalesce(v_pay, 0) where id = p_order;
  if v_ord > 0 then update public.stock_suppliers set fill_sum = fill_sum + (v_got / v_ord), fill_n = fill_n + 1 where id = o.supplier_id; end if;
end $$;

-- Permisos
do $$
declare t text;
begin
  foreach t in array array['stock_suppliers', 'stock_items', 'stock_offers', 'stock_recipes', 'stock_recipe_lines', 'stock_orders', 'stock_order_lines', 'stock_sales', 'stock_movements', 'stock_uplifts', 'stock_agora_families', 'stock_agora_products', 'stock_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_write', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.has_tab(%L))', t || '_read', t, 'stock');
    execute format('create policy %I on public.%I for all to authenticated using (public.has_tab(%L)) with check (public.has_tab(%L))', t || '_write', t, 'stock_edit', 'stock_edit');
  end loop;
end $$;

-- En directo (la conexión única del panel, admin/directo.js)
do $$
declare t text;
begin
  foreach t in array array['stock_suppliers', 'stock_items', 'stock_offers', 'stock_recipes', 'stock_recipe_lines', 'stock_orders', 'stock_order_lines', 'stock_sales', 'stock_movements', 'stock_uplifts', 'stock_agora_families', 'stock_agora_products', 'stock_settings'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Datos de ejemplo (marcados «demo»): 5 proveedores, 20 productos, 8 escandallos y 4 semanas de ventas simuladas. Se borran con stock_clear_demo().
create or replace function public.stock_load_demo() returns void language plpgsql as $$
declare d int; r record; v_f numeric; v_n numeric; v_dow int;
begin
  if exists (select 1 from public.stock_items where demo) then return; end if;
  insert into public.stock_suppliers (name, order_days, cutoff_min, lead_days, delivery_days, payment_days, min_order_cents, notes, demo) values
    ('Frutas Mercavalencia',  '{1,2,3,4,5,6}', 1260, 1, '{2,3,4,5,6,7}', 0,  6000, 'Fruta y verdura fresca. Reparto de martes a domingo.', true),
    ('Cárnicas del Turia',    '{1,2,3,4,5}',   1020, 1, '{2,3,4,5,6}',   15, 10000, 'Carne y embutidos. Pedido antes de las 17:00.', true),
    ('Distribuciones Levante','{1,2,3,4,5}',   1080, 2, '{1,3,5}',       30, 15000, 'Seco, lácteos y bebidas. Reparte lunes, miércoles y viernes.', true),
    ('Pescados Aucejo',       '{1,2,3,4,5,6}', 900,  1, '{2,3,4,5,6}',   7,  8000, 'Pescado fresco. Pedido antes de las 15:00.', true),
    ('Cash & Carry Valencia', '{1,2,3,4,5,6,7}', 1200, 0, '{1,2,3,4,5,6,7}', 0, 4000, 'Recurso de urgencia: más caro pero llega el mismo día.', true);
  insert into public.stock_items (name, category, unit, location, safety, shelf_life_days, daily_use, demo) values
    ('Leche entera','Lácteos','l','camara',6,7,0,true), ('Tomate pera','Verdura','kg','camara',4,6,0,true), ('Café en grano','Seco','kg','almacen',2,180,0,true),
    ('Pan de hamburguesa','Panadería','ud','almacen',20,4,0,true), ('Ternera picada','Carne','kg','camara',3,3,0,true), ('Queso cheddar','Lácteos','kg','camara',1,45,0,true),
    ('Lechuga','Verdura','kg','camara',2,5,0,true), ('Patata','Verdura','kg','almacen',10,30,0,true), ('Aceite de oliva','Seco','l','almacen',4,365,0,true),
    ('Huevos','Huevos','ud','camara',30,21,0,true), ('Aguacate','Fruta','ud','camara',8,5,0,true), ('Salmón ahumado','Pescado','kg','camara',1,15,0,true),
    ('Pan de masa madre','Panadería','ud','almacen',10,3,0,true), ('Mantequilla','Lácteos','kg','camara',1,60,0,true), ('Naranja de zumo','Fruta','kg','camara',6,10,0,true),
    ('Limón','Fruta','kg','camara',2,14,0,true), ('Harina','Seco','kg','almacen',5,180,0,true), ('Azúcar','Seco','kg','almacen',3,365,0,true),
    ('Cerveza 33 cl','Bebidas','ud','almacen',48,365,0,true), ('Ginebra','Bebidas','l','barra',2,730,0,true);
  -- Ofertas: producto, proveedor, formato, unidades por envase, precio (céntimos), mínimo de envases
  insert into public.stock_offers (item_id, supplier_id, format, pack_qty, price_cents, min_packs)
  select i.id, s.id, v.f, v.q, v.p, v.m from (values
    ('Leche entera','Distribuciones Levante','pack 6 × 1 L',6,540,2), ('Leche entera','Cash & Carry Valencia','pack 6 × 1 L',6,640,1),
    ('Tomate pera','Frutas Mercavalencia','caja 6 kg',6,1080,1), ('Tomate pera','Cash & Carry Valencia','caja 5 kg',5,1100,1),
    ('Café en grano','Distribuciones Levante','paquete 1 kg',1,1250,4), ('Café en grano','Cash & Carry Valencia','paquete 1 kg',1,1390,1),
    ('Pan de hamburguesa','Distribuciones Levante','caja 48 ud',48,2150,1), ('Pan de hamburguesa','Cash & Carry Valencia','caja 24 ud',24,1320,1),
    ('Ternera picada','Cárnicas del Turia','bandeja 2 kg',2,1950,1), ('Ternera picada','Cash & Carry Valencia','bandeja 2 kg',2,2300,1),
    ('Queso cheddar','Distribuciones Levante','pieza 1 kg',1,980,1), ('Queso cheddar','Cárnicas del Turia','pieza 1 kg',1,1040,1),
    ('Lechuga','Frutas Mercavalencia','caja 5 kg',5,950,1), ('Lechuga','Cash & Carry Valencia','caja 4 kg',4,980,1),
    ('Patata','Frutas Mercavalencia','saco 25 kg',25,1650,1), ('Patata','Distribuciones Levante','saco 25 kg',25,1790,1),
    ('Aceite de oliva','Distribuciones Levante','garrafa 5 L',5,3450,1), ('Aceite de oliva','Cash & Carry Valencia','garrafa 5 L',5,3890,1),
    ('Huevos','Distribuciones Levante','cartón 180 ud',180,3600,1), ('Huevos','Cash & Carry Valencia','cartón 90 ud',90,2100,1),
    ('Aguacate','Frutas Mercavalencia','caja 20 ud',20,3200,1), ('Salmón ahumado','Pescados Aucejo','paquete 1 kg',1,2850,2),
    ('Pan de masa madre','Distribuciones Levante','caja 20 ud',20,3600,1), ('Pan de masa madre','Cash & Carry Valencia','caja 10 ud',10,2100,1),
    ('Mantequilla','Distribuciones Levante','bloque 1 kg',1,890,3), ('Naranja de zumo','Frutas Mercavalencia','caja 15 kg',15,1800,1),
    ('Limón','Frutas Mercavalencia','caja 10 kg',10,1900,1), ('Harina','Distribuciones Levante','saco 25 kg',25,1650,1),
    ('Azúcar','Distribuciones Levante','saco 10 kg',10,1150,1), ('Cerveza 33 cl','Distribuciones Levante','caja 24 ud',24,2100,2),
    ('Cerveza 33 cl','Cash & Carry Valencia','caja 24 ud',24,2380,1), ('Ginebra','Distribuciones Levante','botella 1 L',1,1450,6)
  ) v(it, su, f, q, p, m)
  join public.stock_items i on i.name = v.it and i.demo join public.stock_suppliers s on s.name = v.su and s.demo;
  -- Escandallos
  insert into public.stock_recipes (name, price_cents, demo) values
    ('Hamburguesa ROCE', 1450, true), ('Tostada de aguacate', 950, true), ('Tostada de salmón', 1150, true), ('Huevos rotos', 1250, true),
    ('Café con leche', 220, true), ('Zumo de naranja', 450, true), ('Ensalada de la casa', 1050, true), ('Gin tonic', 950, true);
  insert into public.stock_recipe_lines (recipe_id, item_id, qty)
  select r.id, i.id, v.q from (values
    ('Hamburguesa ROCE','Pan de hamburguesa',1), ('Hamburguesa ROCE','Ternera picada',0.18), ('Hamburguesa ROCE','Queso cheddar',0.03), ('Hamburguesa ROCE','Lechuga',0.03), ('Hamburguesa ROCE','Tomate pera',0.04),
    ('Tostada de aguacate','Pan de masa madre',1), ('Tostada de aguacate','Aguacate',1), ('Tostada de aguacate','Aceite de oliva',0.01), ('Tostada de aguacate','Limón',0.01),
    ('Tostada de salmón','Pan de masa madre',1), ('Tostada de salmón','Salmón ahumado',0.08), ('Tostada de salmón','Mantequilla',0.02),
    ('Huevos rotos','Huevos',2), ('Huevos rotos','Patata',0.25), ('Huevos rotos','Aceite de oliva',0.06),
    ('Café con leche','Café en grano',0.018), ('Café con leche','Leche entera',0.15),
    ('Zumo de naranja','Naranja de zumo',0.5),
    ('Ensalada de la casa','Lechuga',0.15), ('Ensalada de la casa','Tomate pera',0.12), ('Ensalada de la casa','Aceite de oliva',0.02),
    ('Gin tonic','Ginebra',0.05)
  ) v(rn, it, q) join public.stock_recipes r on r.name = v.rn and r.demo join public.stock_items i on i.name = v.it and i.demo;
  -- Ventas simuladas de las últimas 4 semanas (más fuertes de viernes a domingo)
  for d in 1..28 loop
    v_dow := extract(isodow from current_date - d)::int;
    v_f := case v_dow when 5 then 1.3 when 6 then 1.8 when 7 then 1.6 when 1 then 0.7 else 0.9 end;
    for r in select id, name from public.stock_recipes where demo loop
      v_n := round(case r.name when 'Hamburguesa ROCE' then 14 when 'Tostada de aguacate' then 18 when 'Tostada de salmón' then 8 when 'Huevos rotos' then 9
                   when 'Café con leche' then 55 when 'Zumo de naranja' then 20 when 'Ensalada de la casa' then 10 else 12 end * v_f
                   + ((d * 7 + length(r.name)) % 5) - 2);
      if v_n > 0 then perform public.stock_register_sale(r.id, v_n, current_date - d, false, 'ventas simuladas'); end if;
    end loop;
  end loop;
  -- Stock actual (recuento) y consumo estimado a mano de los productos que no salen en escandallos
  for r in select i.id, v.s from (values ('Leche entera',14),('Tomate pera',9),('Café en grano',7),('Pan de hamburguesa',64),('Ternera picada',6),('Queso cheddar',2.5),('Lechuga',4),('Patata',30),
      ('Aceite de oliva',9),('Huevos',160),('Aguacate',22),('Salmón ahumado',1.6),('Pan de masa madre',30),('Mantequilla',2),('Naranja de zumo',12),('Limón',4),('Harina',18),('Azúcar',8),
      ('Cerveza 33 cl',120),('Ginebra',3)) v(n, s) join public.stock_items i on i.name = v.n and i.demo loop
    insert into public.stock_movements (item_id, kind, qty, ref, note)
    select r.id, 'recuento', r.s - stock, 'recuento inicial', 'datos de ejemplo' from public.stock_items where id = r.id;
  end loop;
  insert into public.stock_uplifts (name, scope, family, starts_on, ends_on, pct)
  select 'Ejemplo: fin de semana grande (cervezas)', 'family', 'Bebidas', current_date + 10, current_date + 16, 40 where not exists (select 1 from public.stock_uplifts where name like 'Ejemplo:%');
  update public.stock_items set daily_use = 12 where demo and name = 'Cerveza 33 cl';
  update public.stock_items set daily_use = 0.1 where demo and name = 'Harina';
  update public.stock_items set daily_use = 0.3 where demo and name = 'Azúcar';
end $$;

create or replace function public.stock_clear_demo() returns void language plpgsql as $$
begin
  delete from public.stock_uplifts where name like 'Ejemplo:%';
  delete from public.stock_recipes where demo;
  delete from public.stock_suppliers where demo;   -- arrastra sus ofertas y pedidos
  delete from public.stock_items where demo;       -- arrastra sus movimientos
end $$;

-- ═══ Versión 2: cierres de proveedores y festivos, recepción por albarán y pagos comprobados con el extracto ═══
-- (idempotente: se puede ejecutar sola sobre una base que ya tenga lo anterior)

-- Cierres: un periodo en el que un proveedor (o todos, si supplier_id es null) ni sirve ni recoge pedidos.
-- Festivos nacionales, vacaciones, «tenemos inventario y cerramos esos días», etc.
create table if not exists public.stock_closures (
  id          uuid primary key default gen_random_uuid(),
  supplier_id uuid references public.stock_suppliers(id) on delete cascade,   -- null = todos los proveedores
  starts_on   date not null,
  ends_on     date not null,
  reason      text not null default '',
  created_at  timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index if not exists stock_closures_dates_idx on public.stock_closures (starts_on, ends_on);

-- Cómo aparece el proveedor en el extracto del banco (ayuda a emparejar recibos).
alter table public.stock_suppliers add column if not exists bank_alias text not null default '';
-- Lo que dijo el albarán al recibir, y con qué línea del extracto se comprobó el pago.
alter table public.stock_orders add column if not exists albaran_ref   text not null default '';
alter table public.stock_orders add column if not exists albaran_cents int;
alter table public.stock_orders add column if not exists paid_ref      text not null default '';

do $$
declare t text;
begin
  foreach t in array array['stock_closures'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_write', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.has_tab(%L))', t || '_read', t, 'stock');
    execute format('create policy %I on public.%I for all to authenticated using (public.has_tab(%L)) with check (public.has_tab(%L))', t || '_write', t, 'stock_edit', 'stock_edit');
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ═══ Versión 3: estacionalidad con IA, vida útil estimada y origen de los periodos de demanda ═══
-- (idempotente)
alter table public.stock_items add column if not exists season    jsonb;                          -- 12 factores mensuales (ene…dic), media 1
alter table public.stock_items add column if not exists ai_dow    jsonb;                          -- 7 factores por día de la semana (lun…dom), media 1, propuestos por IA
alter table public.stock_items add column if not exists ai_note   text not null default '';
alter table public.stock_items add column if not exists ai_at     timestamptz;
alter table public.stock_items add column if not exists shelf_ai  boolean not null default false;  -- la vida útil la estimó la IA (editable)
alter table public.stock_uplifts add column if not exists source  text not null default '';        -- 'ia' = propuesto por IA y aprobado por una persona
alter table public.stock_uplifts add column if not exists note    text not null default '';

-- ═══ Versión 4: permiso «Recuento y ajustes» (stock_count) y aviso por email de cada cambio de stock ═══
-- (idempotente) El stock solo puede cambiarlo quien tenga stock_count: recuentos, mermas, ajustes y entradas manuales.
-- Las entradas por recepción de un pedido y los consumos por venta siguen siendo de stock_edit.
alter table public.stock_movements add column if not exists notified_at timestamptz;   -- cuándo se avisó por email (función stock-count-email)

drop policy if exists stock_movements_write on public.stock_movements;
create policy stock_movements_write on public.stock_movements for all to authenticated
  using (case when kind in ('merma', 'ajuste', 'recuento') or (kind = 'entrada' and order_id is null) then public.has_tab('stock_count') else public.has_tab('stock_edit') end)
  with check (case when kind in ('merma', 'ajuste', 'recuento') or (kind = 'entrada' and order_id is null) then public.has_tab('stock_count') else public.has_tab('stock_edit') end);

-- Nadie con sesión de usuario puede escribir el stock a mano (PATCH directo): solo cambia por movimientos (disparador) o con stock_count.
create or replace function public.stock_items_guard() returns trigger language plpgsql as $$
begin
  if new.stock is distinct from old.stock and pg_trigger_depth() < 2 and coalesce(auth.role(), '') = 'authenticated' and not public.has_tab('stock_count') then
    raise exception 'stock_count_required' using hint = 'Cambiar el stock requiere el permiso de recuento y ajustes';
  end if;
  return new;
end $$;
drop trigger if exists stock_items_guard on public.stock_items;
create trigger stock_items_guard before update on public.stock_items for each row execute function public.stock_items_guard();

-- El disparador que aplica cada movimiento al stock corre con permisos del dueño: así quien solo tiene stock_count (sin editar productos) también ve cambiar el stock.
alter function public.stock_movements_apply() security definer set search_path = public;

-- ═══ Versión 5: documento de pedido completo, doble unidad de medida, fichas de merma y caducidades ═══
-- (idempotente)
-- Referencia del proveedor (código de artículo en su catálogo) y número de pedido correlativo.
alter table public.stock_offers add column if not exists supplier_ref text not null default '';
create sequence if not exists public.stock_order_no_seq;
alter table public.stock_orders add column if not exists order_no int default nextval('public.stock_order_no_seq');

-- Un producto puede medirse además en otra unidad: alt_factor = unidades base que hay en 1 unidad alternativa (p. ej. base kg, alternativa ud, 1 ud = 0,15 kg).
alter table public.stock_items add column if not exists alt_unit   text check (alt_unit is null or alt_unit in ('kg', 'l', 'ud'));
alter table public.stock_items add column if not exists alt_factor numeric check (alt_factor is null or alt_factor > 0);

-- Fichas de merma: una ficha agrupa las líneas (movimientos tipo merma) con su motivo; se avisa por email a bill@roce.es.
create sequence if not exists public.stock_waste_no_seq;
create table if not exists public.stock_waste_sheets (
  id          uuid primary key default gen_random_uuid(),
  waste_no    int not null default nextval('public.stock_waste_no_seq'),
  reason      text not null default 'otro' check (reason in ('caducado', 'rotura', 'calidad', 'sobreproduccion', 'error', 'otro')),
  note        text not null default '',
  created_by  text not null default '',
  created_at  timestamptz not null default now(),
  notified_at timestamptz
);
alter table public.stock_movements add column if not exists sheet_id   uuid references public.stock_waste_sheets(id) on delete set null;
alter table public.stock_movements add column if not exists input_qty  numeric;     -- cantidad tal como se escribió (en input_unit), por si no era la unidad base
alter table public.stock_movements add column if not exists input_unit text;
alter table public.stock_movements add column if not exists expires_on date;        -- caducidad del lote que entra (por defecto: día de entrada + vida útil del producto)
create index if not exists stock_movements_sheet_idx   on public.stock_movements (sheet_id);
create index if not exists stock_movements_expires_idx on public.stock_movements (expires_on) where kind = 'entrada';

create or replace function public.stock_movements_expiry() returns trigger language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if new.kind = 'entrada' and new.expires_on is null and new.qty > 0 then
    select shelf_life_days into v from public.stock_items where id = new.item_id;
    if v is not null then new.expires_on := ((new.moved_at at time zone 'Europe/Madrid')::date) + v; end if;
  end if;
  return new;
end $$;
drop trigger if exists stock_movements_expiry on public.stock_movements;
create trigger stock_movements_expiry before insert on public.stock_movements for each row execute function public.stock_movements_expiry();

do $$
begin
  alter table public.stock_waste_sheets enable row level security;
  drop policy if exists stock_waste_sheets_read on public.stock_waste_sheets;
  drop policy if exists stock_waste_sheets_write on public.stock_waste_sheets;
  create policy stock_waste_sheets_read on public.stock_waste_sheets for select to authenticated using (public.has_tab('stock'));
  create policy stock_waste_sheets_write on public.stock_waste_sheets for all to authenticated using (public.has_tab('stock_count')) with check (public.has_tab('stock_count'));
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'stock_waste_sheets') then
    alter publication supabase_realtime add table public.stock_waste_sheets;
  end if;
end $$;

-- ═══ Versión 6: histórico de tarifas de proveedores, PVP recomendado y datos para márgenes y caja ═══
-- (idempotente)
-- PVP recomendado por el proveedor (céntimos, IVA incl., por unidad base: p. ej. por botella).
alter table public.stock_offers add column if not exists rrp_cents int check (rrp_cents is null or rrp_cents >= 0);

-- Cada vez que cambia el precio de una oferta se guarda el coste por unidad base: así se ve qué proveedores han subido y cómo afecta al margen.
create table if not exists public.stock_price_log (
  id          uuid primary key default gen_random_uuid(),
  item_id     uuid not null references public.stock_items(id) on delete cascade,
  offer_id    uuid references public.stock_offers(id) on delete set null,
  supplier_id uuid references public.stock_suppliers(id) on delete set null,
  unit_cost   numeric not null,                                   -- € por unidad base
  pack_cents  int not null,                                       -- precio del envase, sin IVA
  source      text not null default 'tarifa',
  noted_at    timestamptz not null default now()
);
create index if not exists stock_price_log_item_idx on public.stock_price_log (item_id, noted_at);
create index if not exists stock_price_log_offer_idx on public.stock_price_log (offer_id, noted_at);

create or replace function public.stock_offers_log() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.price_cents > 0 and new.pack_qty > 0 and (tg_op = 'INSERT' or new.price_cents is distinct from old.price_cents or new.pack_qty is distinct from old.pack_qty) then
    insert into public.stock_price_log (item_id, offer_id, supplier_id, unit_cost, pack_cents, source)
    values (new.item_id, new.id, new.supplier_id, round(new.price_cents / 100.0 / new.pack_qty, 4), new.price_cents, case when tg_op = 'INSERT' then 'alta' else 'cambio' end);
  end if;
  return new;
end $$;
drop trigger if exists stock_offers_log on public.stock_offers;
create trigger stock_offers_log after insert or update of price_cents, pack_qty on public.stock_offers for each row execute function public.stock_offers_log();

do $$
begin
  alter table public.stock_price_log enable row level security;
  drop policy if exists stock_price_log_read on public.stock_price_log;
  create policy stock_price_log_read on public.stock_price_log for select to authenticated using (public.has_tab('stock'));
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'stock_price_log') then
    alter publication supabase_realtime add table public.stock_price_log;
  end if;
end $$;

-- Punto de partida: las tarifas que hay hoy.
insert into public.stock_price_log (item_id, offer_id, supplier_id, unit_cost, pack_cents, source)
select o.item_id, o.id, o.supplier_id, round(o.price_cents / 100.0 / o.pack_qty, 4), o.price_cents, 'inicial'
from public.stock_offers o where o.price_cents > 0 and o.pack_qty > 0 and not exists (select 1 from public.stock_price_log l where l.offer_id = o.id);
