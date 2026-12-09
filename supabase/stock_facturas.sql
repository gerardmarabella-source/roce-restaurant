-- ROCE · Trastienda · Facturas del buzón de bill@roce.es
-- Pegar en Supabase → SQL Editor → Run. Se puede ejecutar más de una vez. Solo AÑADE tablas, funciones y un almacén de archivos.
--
-- Flujo: un script de Google (que corre como bill@roce.es) manda cada PDF a la función stock-facturas; la función lo lee,
-- lo guarda aquí y lo coteja con las entradas de mercancía:
--   con_entrada  → el proveedor tiene un albarán / entrada que cuadra con la factura
--   sin_entrada  → no hay albarán ni entrada: queda pendiente de mandar a la gestoría y de comprobar
--   aprobada     → la administración la ha comprobado (la sube a la carpeta de la gestoría el mismo script)
--   subida       → ya está en el Drive de la gestoría
--   descartada   → no es una factura que haya que llevar (duplicada, de otra empresa…)

create table if not exists public.stock_invoices (
  id            uuid primary key default gen_random_uuid(),
  message_id    text not null default '',                       -- id del correo de origen
  file_hash     text not null,                                  -- sha256 del PDF: la misma factura no entra dos veces
  from_email    text not null default '',
  subject       text not null default '',
  mail_at       timestamptz,
  file_name     text not null default '',
  file_path     text not null,                                  -- ruta en el almacén «stock-facturas»
  supplier_id   uuid references public.stock_suppliers(id) on delete set null,
  supplier_name text not null default '',                       -- tal como sale en la factura
  tax_id        text not null default '',
  number        text not null default '',
  invoice_date  date,
  due_date      date,
  base_cents    int,                                            -- base imponible (sin IVA)
  vat_cents     int,
  total_cents   int,                                            -- total con IVA
  albaran_refs  text[] not null default '{}',                   -- nº de albarán que cita la factura
  lines         jsonb not null default '[]',
  status        text not null default 'sin_entrada' check (status in ('con_entrada', 'sin_entrada', 'aprobada', 'subida', 'descartada')),
  match_note    text not null default '',                       -- por qué se ha cotejado así
  approved_by   text not null default '',
  approved_at   timestamptz,
  drive_file_id text not null default '',
  drive_url     text not null default '',
  drive_at      timestamptz,
  note          text not null default '',
  created_at    timestamptz not null default now(),
  unique (file_hash)
);
create index if not exists stock_invoices_status_idx on public.stock_invoices (status, invoice_date desc);
create index if not exists stock_invoices_supplier_idx on public.stock_invoices (supplier_id, invoice_date desc);

create table if not exists public.stock_invoice_orders (       -- qué entradas (pedidos recibidos) cubre cada factura
  invoice_id uuid not null references public.stock_invoices(id) on delete cascade,
  order_id   uuid not null references public.stock_orders(id) on delete cascade,
  primary key (invoice_id, order_id)
);

-- Clave del buzón: solo la administración la ve. La usa el script de Google para identificarse ante la función.
create table if not exists public.stock_secrets (key text primary key, value text not null);

alter table public.stock_invoices enable row level security;
alter table public.stock_invoice_orders enable row level security;
alter table public.stock_secrets enable row level security;
revoke all on public.stock_invoices, public.stock_invoice_orders, public.stock_secrets from anon, authenticated;
grant select on public.stock_invoices, public.stock_invoice_orders to authenticated;

drop policy if exists stock_invoices_read on public.stock_invoices;
create policy stock_invoices_read on public.stock_invoices for select to authenticated using (public.has_tab('stock'));
drop policy if exists stock_invoice_orders_read on public.stock_invoice_orders;
create policy stock_invoice_orders_read on public.stock_invoice_orders for select to authenticated using (public.has_tab('stock'));
-- stock_secrets: sin políticas = nadie del panel la lee directamente; se accede por stock_invoice_token() (solo administración).

-- ─── Almacén privado de los PDF ───
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('stock-facturas', 'stock-facturas', false, 10485760, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 10485760, allowed_mime_types = array['application/pdf'];
drop policy if exists stock_facturas_read on storage.objects;
create policy stock_facturas_read on storage.objects for select to authenticated using (bucket_id = 'stock-facturas' and public.has_tab('stock'));
-- Solo escribe la función del servidor (clave de servicio).

-- ─── Cotejo con las entradas de mercancía ───
-- 1) por nº de albarán que cita la factura; 2) por importe: un pedido recibido o la suma de los recibidos en las 5 semanas anteriores.
create or replace function public.stock_invoice_match(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i public.stock_invoices%rowtype;
  v_ids uuid[]; v_miss text[]; v_sum bigint; v_day date; v_tol int; v_note text; v_status text := 'sin_entrada';
  v_dup int;
begin
  select * into i from public.stock_invoices where id = p_id for update;
  if not found then raise exception 'not_found'; end if;
  if i.status in ('aprobada', 'subida', 'descartada') then return jsonb_build_object('status', i.status, 'note', i.match_note); end if;
  delete from public.stock_invoice_orders where invoice_id = i.id;
  v_day := coalesce(i.invoice_date, i.mail_at::date, current_date);
  v_tol := least(2000, greatest(100, round(coalesce(i.base_cents, i.total_cents, 0) * 0.005)::int));   -- ±1 € o ±0,5 % (máximo 20 €)

  if i.supplier_id is null then
    v_note := 'Proveedor sin identificar: elige cuál es para poder cotejarla.';
  else
    -- 0) una entrada con el mismo número que la factura (el proveedor usa un solo número para albarán y factura)
    if btrim(i.number) <> '' then
      select array_agg(o.id) into v_ids from public.stock_orders o
       where o.supplier_id = i.supplier_id and o.status = 'recibido' and lower(btrim(o.albaran_ref)) = lower(btrim(i.number));
      if v_ids is not null then v_status := 'con_entrada'; v_note := 'La entrada lleva el mismo número que la factura.'; end if;
    end if;
    -- 1) albaranes citados en la factura
    if v_status <> 'con_entrada' and cardinality(i.albaran_refs) > 0 then
      select array_agg(o.id), coalesce(sum(coalesce(o.albaran_cents, o.total_cents)), 0)
        into v_ids, v_sum from public.stock_orders o
       where o.supplier_id = i.supplier_id and o.status = 'recibido' and btrim(o.albaran_ref) <> ''
         and lower(btrim(o.albaran_ref)) in (select lower(btrim(x)) from unnest(i.albaran_refs) x);
      v_miss := array(select x from unnest(i.albaran_refs) x
                       where not exists (select 1 from public.stock_orders o where o.supplier_id = i.supplier_id and o.status = 'recibido' and lower(btrim(o.albaran_ref)) = lower(btrim(x))));
      if v_ids is not null and cardinality(v_miss) = 0 then
        v_status := 'con_entrada'; v_note := 'Cubre ' || cardinality(v_ids) || ' entrada' || case when cardinality(v_ids) = 1 then '' else 's' end || ' por nº de albarán.';
      elsif v_ids is not null then
        v_note := 'Faltan albaranes por recibir o registrar: ' || array_to_string(v_miss, ', ') || '.';
      else
        v_note := 'Cita los albaranes ' || array_to_string(i.albaran_refs, ', ') || ' y no hay ninguna entrada con ese número.';
      end if;
    end if;
    -- 2) por importe (solo si no se ha podido por albarán)
    if v_status <> 'con_entrada' and (i.base_cents is not null or i.total_cents is not null) then
      select array[o.id] into v_ids from public.stock_orders o
       where o.supplier_id = i.supplier_id and o.status = 'recibido'
         and coalesce(o.received_at::date, o.ordered_on) between v_day - 62 and v_day + 45
         and not exists (select 1 from public.stock_invoice_orders k where k.order_id = o.id)
         and (abs(coalesce(o.albaran_cents, o.total_cents) - coalesce(i.base_cents, -999999)) <= v_tol
              or abs(coalesce(o.albaran_cents, o.total_cents) - coalesce(i.total_cents, -999999)) <= v_tol)
       order by abs(coalesce(o.received_at::date, o.ordered_on) - v_day) limit 1;
      if v_ids is not null then
        v_status := 'con_entrada'; v_note := 'Una entrada del proveedor cuadra con el importe.';
      else
        select array_agg(o.id), coalesce(sum(coalesce(o.albaran_cents, o.total_cents)), 0) into v_ids, v_sum
          from public.stock_orders o
         where o.supplier_id = i.supplier_id and o.status = 'recibido'
           and coalesce(o.received_at::date, o.ordered_on) between v_day - 35 and v_day + 45
           and not exists (select 1 from public.stock_invoice_orders k where k.order_id = o.id);
        if v_ids is not null and cardinality(v_ids) > 1
           and (abs(v_sum - coalesce(i.base_cents, -999999)) <= v_tol or abs(v_sum - coalesce(i.total_cents, -999999)) <= v_tol) then
          v_status := 'con_entrada'; v_note := 'Suma de ' || cardinality(v_ids) || ' entradas de las últimas 5 semanas.';
        else
          v_ids := null;
          if v_note is null then v_note := 'No hay albarán ni entrada de este proveedor que cuadre con el importe.'; end if;
        end if;
      end if;
    elsif v_status <> 'con_entrada' and v_note is null then
      v_note := 'No se ha podido leer el importe de la factura.';
    end if;
  end if;

  if v_status = 'con_entrada' and v_ids is not null then
    insert into public.stock_invoice_orders (invoice_id, order_id) select i.id, unnest(v_ids) on conflict do nothing;
  end if;
  -- ¿La misma factura ya entró con otro PDF?
  select count(*) into v_dup from public.stock_invoices d
   where d.id <> i.id and btrim(i.number) <> '' and lower(btrim(d.number)) = lower(btrim(i.number))
     and (d.supplier_id is not distinct from i.supplier_id) and d.status <> 'descartada';
  if v_dup > 0 then v_note := 'Posible duplicada (ya hay otra con el mismo número). ' || coalesce(v_note, ''); end if;

  update public.stock_invoices set status = v_status, match_note = coalesce(v_note, '') where id = i.id;
  return jsonb_build_object('status', v_status, 'note', coalesce(v_note, ''));
end $$;
revoke all on function public.stock_invoice_match(uuid) from public, anon, authenticated;
grant execute on function public.stock_invoice_match(uuid) to service_role;

-- ─── Acciones desde el panel ───
--   recheck   volver a cotejar
--   link      vincular a mano con la entrada p_order
--   unlink    quitar el vínculo
--   supplier  fijar el proveedor p_supplier y cotejar
--   edit      corregir datos leídos (p_fields: number, invoice_date, base_cents, total_cents)
--   approve   aprobar (solo administración): queda lista para subir a la gestoría
--   reopen    deshacer una aprobación que aún no se ha subido (solo administración)
--   discard   descartar con motivo   ·   restore  recuperar una descartada
create or replace function public.stock_invoice_action(p_id uuid, p_action text, p_order uuid default null, p_supplier uuid default null, p_note text default null, p_fields jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare i public.stock_invoices%rowtype; v_me text := coalesce(auth.jwt() ->> 'email', ''); v_res jsonb;
begin
  if not public.has_tab('stock_edit') then raise exception 'forbidden'; end if;
  select * into i from public.stock_invoices where id = p_id for update;
  if not found then raise exception 'not_found'; end if;

  if p_action = 'approve' then
    if not public.is_admin() then raise exception 'Solo la administración puede aprobar facturas.' using errcode = '42501'; end if;
    if i.status not in ('con_entrada', 'sin_entrada') then raise exception 'bad_state'; end if;
    update public.stock_invoices set status = 'aprobada', approved_by = v_me, approved_at = now() where id = i.id;
  elsif p_action = 'reopen' then
    if not public.is_admin() then raise exception 'Solo la administración puede reabrir facturas.' using errcode = '42501'; end if;
    if i.status <> 'aprobada' then raise exception 'bad_state'; end if;
    update public.stock_invoices set status = 'sin_entrada', approved_by = '', approved_at = null where id = i.id;
    perform public.stock_invoice_match(i.id);
  elsif i.status in ('aprobada', 'subida') then
    raise exception 'La factura ya está aprobada: reábrela antes de cambiarla.';
  elsif p_action = 'recheck' then
    perform public.stock_invoice_match(i.id);
  elsif p_action = 'link' then
    if p_order is null or not exists (select 1 from public.stock_orders o where o.id = p_order and o.status = 'recibido') then raise exception 'bad_order'; end if;
    insert into public.stock_invoice_orders (invoice_id, order_id) values (i.id, p_order) on conflict do nothing;
    update public.stock_invoices set status = 'con_entrada', match_note = 'Vinculada a mano por ' || v_me || '.' where id = i.id;
  elsif p_action = 'unlink' then
    delete from public.stock_invoice_orders where invoice_id = i.id;
    update public.stock_invoices set status = 'sin_entrada', match_note = 'Sin entrada vinculada (quitada a mano).' where id = i.id;
  elsif p_action = 'supplier' then
    update public.stock_invoices set supplier_id = p_supplier where id = i.id;
    perform public.stock_invoice_match(i.id);
  elsif p_action = 'edit' then
    update public.stock_invoices set
      number = case when p_fields ? 'number' then left(btrim(coalesce(p_fields ->> 'number', '')), 60) else number end,
      invoice_date = case when p_fields ? 'invoice_date' then nullif(p_fields ->> 'invoice_date', '')::date else invoice_date end,
      base_cents = case when p_fields ? 'base_cents' then nullif(p_fields ->> 'base_cents', '')::int else base_cents end,
      total_cents = case when p_fields ? 'total_cents' then nullif(p_fields ->> 'total_cents', '')::int else total_cents end
     where id = i.id;
    perform public.stock_invoice_match(i.id);
  elsif p_action = 'discard' then
    delete from public.stock_invoice_orders where invoice_id = i.id;
    update public.stock_invoices set status = 'descartada', note = left(coalesce(p_note, ''), 300) where id = i.id;
  elsif p_action = 'restore' then
    update public.stock_invoices set status = 'sin_entrada' where id = i.id and status = 'descartada';
    perform public.stock_invoice_match(i.id);
  else
    raise exception 'bad_action';
  end if;
  select to_jsonb(s) into v_res from public.stock_invoices s where s.id = i.id;
  return v_res;
end $$;
revoke all on function public.stock_invoice_action(uuid, text, uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.stock_invoice_action(uuid, text, uuid, uuid, text, jsonb) to authenticated;

-- ─── Clave del buzón (solo administración) ───
create or replace function public.stock_invoice_token(p_reset boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_reset then delete from public.stock_secrets where key = 'invoice_token'; end if;
  select value into v from public.stock_secrets where key = 'invoice_token';
  if v is null then
    v := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    insert into public.stock_secrets (key, value) values ('invoice_token', v);
  end if;
  return v;
end $$;
revoke all on function public.stock_invoice_token(boolean) from public, anon;
grant execute on function public.stock_invoice_token(boolean) to authenticated;
