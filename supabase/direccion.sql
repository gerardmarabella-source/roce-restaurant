-- ─── Dirección: plan de negocio frente a lo real (pestaña «Dirección» del panel) ──────────
-- Solo el nivel Admin puede leer o escribir (public.can_manage_team()).
-- AVISO: este repositorio es público. Las cifras del plan NO van aquí; se cargan aparte en el editor SQL.
-- Importes en céntimos y SIN IVA.

create table if not exists public.bp_plan (
  year  int    not null,
  key   text   not null,              -- rev_brunch, cogs, sal… (ver admin/direccion.js); open_days y months son parámetros
  value bigint not null,              -- céntimos (o número, en los parámetros)
  primary key (year, key)
);

create table if not exists public.bp_sales_day (
  day            date primary key,
  lunch_cents    bigint not null default 0,
  dinner_cents   bigint not null default 0,
  delivery_cents bigint not null default 0,
  tickets        int,
  note           text not null default '',
  updated_at     timestamptz not null default now()
);

create table if not exists public.bp_cost_month (
  month date   not null,              -- día 1 del mes
  key   text   not null,
  cents bigint not null check (cents >= 0),
  note  text   not null default '',
  primary key (month, key)
);

create table if not exists public.bp_notes (
  id         bigint generated always as identity primary key,
  body       text not null,
  due        date,
  done_at    timestamptz,
  created_at timestamptz not null default now()
);

-- Caja: saldos de cuentas y fondos (free = se puede usar) y pagos que vienen.
create table if not exists public.bp_accounts (
  name   text primary key,
  cents  bigint not null,
  free   boolean not null default true,
  note   text not null default '',
  as_of  date not null default current_date
);

create table if not exists public.bp_payments (
  id         bigint generated always as identity primary key,
  due        date not null,
  body       text not null,
  cents      bigint not null check (cents >= 0),
  paid_at    timestamptz,
  created_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['bp_plan', 'bp_sales_day', 'bp_cost_month', 'bp_notes', 'bp_accounts', 'bp_payments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_manage_team()) with check (public.can_manage_team())', t || '_admin', t);
  end loop;
end $$;

-- Todo lo real, junto, para una sola llamada desde el panel.
create or replace function public.bp_summary()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.can_manage_team() then raise exception 'Solo el nivel Admin puede ver Dirección'; end if;
  with hoy as (select (now() at time zone 'Europe/Madrid')::date d),
  staff as (
    select e.id, coalesce(e.area, 'otros') area, e.active, e.started_on, e.ended_on, m.mes, m.fin,
           t.gross_year_cents, t.gross_year_cents * (1 + t.ss_pct / 100.0) + coalesce(t.extra_year_cents, 0) cost_year
    from public.hr_employees e
    cross join lateral (
      select g::date mes, least((g + interval '1 month - 1 day')::date, (select d from hoy)) fin
      from generate_series(date_trunc('month', coalesce((select min(started_on) from public.hr_employees), (select d from hoy)))::timestamp,
                           date_trunc('month', (select d from hoy))::timestamp, interval '1 month') g
    ) m
    cross join lateral (
      select * from public.hr_pay_terms p where p.employee_id = e.id order by (p.from_date <= m.fin) desc, p.from_date desc limit 1
    ) t
  ),
  staff_months as (
    select mes,
           round(sum(cost_year / 365.0 * greatest(0, (least(coalesce(ended_on, fin), fin) - greatest(coalesce(started_on, mes), mes)) + 1))) accrued,
           count(*) filter (where coalesce(started_on, mes) <= fin and coalesce(ended_on, mes) >= mes) n
    from staff group by mes
  ),
  payroll as (
    select date_trunc('month', period_start)::date mes, sum(coalesce(employer_cost_cents, 0)) cents, count(distinct coalesce(employee_id::text, nif, worker_name)) n
    from public.hr_payroll group by 1
  )
  select jsonb_build_object(
    'today', (select d from hoy),
    'plan', coalesce((select jsonb_agg(to_jsonb(p)) from public.bp_plan p), '[]'),
    'sales', coalesce((select jsonb_agg(to_jsonb(s) order by s.day) from public.bp_sales_day s), '[]'),
    'costs', coalesce((select jsonb_agg(to_jsonb(c) order by c.month) from public.bp_cost_month c), '[]'),
    'notes', coalesce((select jsonb_agg(to_jsonb(n) order by n.due, n.id) from public.bp_notes n where n.done_at is null), '[]'),
    'accounts', coalesce((select jsonb_agg(to_jsonb(a) order by a.free desc, a.cents desc) from public.bp_accounts a), '[]'),
    'payments', coalesce((select jsonb_agg(to_jsonb(y) order by y.due, y.id) from public.bp_payments y where y.paid_at is null), '[]'),
    -- Litros gastados de lo que sirve el distribuidor de cerveza (para el adelanto que se amortiza por litro).
    'litres', (select coalesce(round(sum(-m.qty * case when i.unit = 'l' then 1
          else coalesce(replace((regexp_match(i.name, '([0-9]+(,[0-9]+)?) cl'))[1], ',', '.')::numeric / 100, 0) end)), 0)
        from public.stock_movements m join public.stock_items i on i.id = m.item_id
        where m.kind in ('consumo', 'merma') and exists (select 1 from public.stock_offers o join public.stock_suppliers s on s.id = o.supplier_id
          where o.item_id = i.id and s.name ilike 'Diresa%')),
    'staff', coalesce((select jsonb_agg(x order by x.cost_cents desc) from (
        select area, count(*) n, sum(gross_year_cents) gross_cents, round(sum(cost_year)) cost_cents
        from staff where active and mes = date_trunc('month', (select d from hoy))::date group by area) x), '[]'),
    'staff_months', coalesce((select jsonb_agg(x order by x.month) from (
        select coalesce(s.mes, p.mes) "month", coalesce(s.accrued, 0) accrued_cents, coalesce(s.n, 0) n, p.cents payroll_cents, p.n payroll_n
        from staff_months s full join payroll p on p.mes = s.mes) x), '[]'),
    'bookings', coalesce((select jsonb_agg(x order by x.day) from (
        select (starts_at at time zone 'Europe/Madrid')::date "day",
               coalesce(sum(party) filter (where status in ('completed', 'seated')), 0) pax,
               count(*) filter (where status in ('completed', 'seated')) reservations,
               count(*) filter (where status = 'no_show') noshow,
               count(*) filter (where status = 'cancelled') cancelled
        from public.table_bookings where starts_at < now() group by 1) x), '[]'),
    'events', coalesce((select jsonb_agg(x order by x.month) from (
        select date_trunc('month', issued_at at time zone 'Europe/Madrid')::date "month", sum(base_cents) base_cents
        from public.invoices group by 1) x), '[]'),
    'app', coalesce((select jsonb_agg(x order by x.month) from (
        select date_trunc('month', created_at at time zone 'Europe/Madrid')::date "month", round(sum(total_cents) / 1.1) base_cents
        from public.app_orders where payment_status = 'paid' group by 1) x), '[]'),
    'purchases', coalesce((select jsonb_agg(x order by x.month) from (
        select "month", sum(received) received_cents, sum(pending) pending_cents, sum(invoiced) invoiced_cents from (
          select date_trunc('month', ordered_on)::date "month",
                 case when status = 'recibido' then total_cents else 0 end received,
                 case when status = 'enviado' then total_cents else 0 end pending, 0 invoiced
          from public.stock_orders where ordered_on is not null
          union all
          select date_trunc('month', invoice_date)::date, 0, 0, coalesce(base_cents, 0) from public.stock_invoices where invoice_date is not null
        ) u group by 1) x), '[]'),
    'cogs', coalesce((select jsonb_agg(x order by x.month) from (
        select date_trunc('month', m.moved_at at time zone 'Europe/Madrid')::date "month",
               round(sum(-m.qty * coalesce(i.cost, 0)) * 100) cents,
               count(*) lines, count(*) filter (where coalesce(i.cost, 0) > 0) lines_costed
        from public.stock_movements m join public.stock_items i on i.id = m.item_id
        where m.kind in ('consumo', 'merma') group by 1) x), '[]'),
    'pending', (select jsonb_build_object('units', coalesce(sum(qty), 0), 'total', (select coalesce(sum(qty), 0) from public.stock_agora_lines))
        from public.stock_agora_lines where applied_at is null)
  )
  into r;
  return r;
end $$;

revoke all on function public.bp_summary() from public, anon;
grant execute on function public.bp_summary() to authenticated;
