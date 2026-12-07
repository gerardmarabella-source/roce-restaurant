-- ═══ ROCE · Personal (RRHH): empleados, contratos, turnos, ausencias, fichajes, nóminas y coste de personal ═══
-- Se puede ejecutar más de una vez. Ejecútalo DESPUÉS de schema.sql (usa has_tab y can_manage_team).
--
-- DATOS MUY SENSIBLES. Cada parte tiene su propio permiso (se dan en Equipo; los administradores lo tienen todo):
--   hr            ver personas, turnos, ausencias y fichajes DE SU EQUIPO (él mismo y quienes tiene debajo en el organigrama)
--   hr_all        ver a TODA la plantilla (sin este permiso, solo el equipo propio)
--   hr_edit       crear/editar turnos, ausencias, altas y bajas, y corregir fichajes (dentro de lo que ve)
--   hr_contracts  datos personales (NIF, dirección, IBAN, teléfono…) y contratos
--   hr_pay        sueldos, coste por hora, nóminas importadas y % de personal sobre ventas
-- Nadie sin sesión lee nada: todas las tablas tienen RLS y no hay ninguna política para «anon».
-- El fichaje de la plantilla pasa solo por funciones controladas (hr_clock…) con clave del dispositivo + PIN personal.
-- Todos los cambios en permisos, datos personales, sueldos y nóminas quedan en panel_audit (solo lo lee un administrador).

-- ─── Registro de auditoría (quién cambió qué y cuándo) ───
create table if not exists public.panel_audit (
  id      bigint generated always as identity primary key,
  at      timestamptz not null default now(),
  actor   text not null default '',
  area    text not null,                 -- 'permisos', 'personal', 'sueldos', 'nominas', 'fichajes', 'acceso'
  action  text not null,
  subject text not null default '',
  detail  jsonb not null default '{}'::jsonb
);
create index if not exists panel_audit_at_idx on public.panel_audit (at desc);

create or replace function public.panel_actor() returns text language sql stable as $$
  select coalesce(lower(auth.jwt() ->> 'email'), current_user::text);
$$;

create or replace function public.panel_log(p_area text, p_action text, p_subject text, p_detail jsonb default '{}'::jsonb) returns void
language sql security definer set search_path = public as $$
  insert into public.panel_audit (actor, area, action, subject, detail) values (public.panel_actor(), p_area, p_action, coalesce(p_subject, ''), coalesce(p_detail, '{}'::jsonb));
$$;
revoke all on function public.panel_log(text, text, text, jsonb) from public, anon, authenticated;

-- ─── Roles del panel: paquetes de permisos con nombre (p. ej. «Manager de Cocina») que se asignan a cada persona en Equipo ───
-- Los permisos de una persona = sus permisos propios + los de su rol. Si cambias un rol, cambia para todos los que lo tienen.
create table if not exists public.panel_roles (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (btrim(name) <> ''),
  description text not null default '',
  tabs        text[] not null default '{}',
  created_at  timestamptz not null default now()
);
alter table public.admins add column if not exists role_id uuid references public.panel_roles(id) on delete set null;

create or replace function public.has_tab(t text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admins a left join public.panel_roles r on r.id = a.role_id
    where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (a.role = 'admin'
        or coalesce(a.tabs, array['events', 'events_edit', 'events_delete', 'bookings', 'bookings_manage', 'checkin', 'lists']) @> array[t]
        or coalesce(r.tabs, '{}'::text[]) @> array[t])
  );
$$;

alter table public.panel_roles enable row level security;
drop policy if exists panel_roles_read on public.panel_roles;
create policy panel_roles_read on public.panel_roles for select to authenticated using (public.is_admin());
drop policy if exists panel_roles_write on public.panel_roles;
create policy panel_roles_write on public.panel_roles for all to authenticated using (public.can_manage_team()) with check (public.can_manage_team());
grant select, insert, update, delete on public.panel_roles to authenticated;
revoke all on public.panel_roles from anon;

-- Avisa de cada cambio de nivel o de permisos en Equipo.
create or replace function public.admins_audit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.panel_log('permisos', 'alta', new.email, jsonb_build_object('role', new.role, 'tabs', new.tabs));
  elsif tg_op = 'DELETE' then
    perform public.panel_log('permisos', 'baja', old.email, jsonb_build_object('role', old.role, 'tabs', old.tabs));
  elsif new.role is distinct from old.role or new.tabs is distinct from old.tabs or new.role_id is distinct from old.role_id then
    perform public.panel_log('permisos', 'cambio', new.email, jsonb_build_object(
      'role_antes', old.role, 'role_ahora', new.role,
      'rol_antes', (select name from public.panel_roles where id = old.role_id), 'rol_ahora', (select name from public.panel_roles where id = new.role_id),
      'tabs_antes', old.tabs, 'tabs_ahora', new.tabs,
      'añadidos', (select coalesce(jsonb_agg(x), '[]'::jsonb) from unnest(coalesce(new.tabs, '{}'::text[])) x where not (x = any(coalesce(old.tabs, '{}'::text[])))),
      'quitados', (select coalesce(jsonb_agg(x), '[]'::jsonb) from unnest(coalesce(old.tabs, '{}'::text[])) x where not (x = any(coalesce(new.tabs, '{}'::text[]))))));
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists admins_audit on public.admins;
create trigger admins_audit after insert or update of role, tabs, role_id or delete on public.admins for each row execute function public.admins_audit();

create or replace function public.panel_roles_audit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then perform public.panel_log('permisos', 'borra rol', old.name, jsonb_build_object('tabs', old.tabs));
  elsif tg_op = 'INSERT' then perform public.panel_log('permisos', 'crea rol', new.name, jsonb_build_object('tabs', new.tabs));
  elsif new.tabs is distinct from old.tabs or new.name is distinct from old.name then
    perform public.panel_log('permisos', 'cambia rol', new.name, jsonb_build_object('tabs_antes', old.tabs, 'tabs_ahora', new.tabs,
      'añadidos', (select coalesce(jsonb_agg(x), '[]'::jsonb) from unnest(new.tabs) x where not (x = any(old.tabs))),
      'quitados', (select coalesce(jsonb_agg(x), '[]'::jsonb) from unnest(old.tabs) x where not (x = any(new.tabs)))));
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists panel_roles_audit on public.panel_roles;
create trigger panel_roles_audit after insert or update or delete on public.panel_roles for each row execute function public.panel_roles_audit();

-- Lo abre un administrador desde la pestaña de sueldos/personales: queda constancia de quién miró datos sensibles.
create or replace function public.hr_log_access(p_what text) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_what = 'sueldos' and not public.has_tab('hr_pay') then raise exception 'forbidden'; end if;
  if p_what = 'datos' and not public.has_tab('hr_contracts') then raise exception 'forbidden'; end if;
  if p_what not in ('sueldos', 'datos') then raise exception 'bad_request'; end if;
  perform public.panel_log('acceso', 'abre ' || p_what, '', '{}'::jsonb);
end $$;
revoke all on function public.hr_log_access(text) from public, anon;
grant execute on function public.hr_log_access(text) to authenticated;

-- ─── Personas ───
create table if not exists public.hr_employees (
  id          uuid primary key default gen_random_uuid(),
  first_name  text not null,
  last_name   text not null default '',
  job_title   text not null default '',                      -- puesto: camarero/a, cocinero/a…
  area        text not null default 'sala',
  manager_id  uuid references public.hr_employees(id) on delete set null,   -- a quién reporta (organigrama)
  started_on  date,
  ended_on    date,
  active      boolean not null default true,
  color       text not null default '#888888',
  panel_email text,                                           -- su cuenta del panel: de ahí sale a quién puede ver (él y quienes tiene debajo)
  created_at  timestamptz not null default now()
);

alter table public.hr_employees add column if not exists manager_id uuid references public.hr_employees(id) on delete set null;
alter table public.hr_employees drop constraint if exists hr_employees_area_check;
alter table public.hr_employees add constraint hr_employees_area_check check (area in ('sala', 'cocina', 'barra', 'marketing', 'direccion', 'gestion', 'otro'));
create unique index if not exists hr_employees_panel_email_uk on public.hr_employees (lower(panel_email)) where panel_email is not null and panel_email <> '';
create index if not exists hr_employees_manager_idx on public.hr_employees (manager_id);

-- Equipo visible para quien está conectado: su propia ficha y todas las que cuelgan de ella en el organigrama (a cualquier nivel).
-- Nadie ve a sus iguales ni a quien está por encima. hr_all lo salta (ve a toda la plantilla).
create or replace function public.hr_scope_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  with recursive t(id) as (
    select e.id from public.hr_employees e where e.panel_email is not null and lower(e.panel_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    union
    select c.id from public.hr_employees c join t on c.manager_id = t.id
  ) select id from t;
$$;
revoke all on function public.hr_scope_ids() from public, anon;
grant execute on function public.hr_scope_ids() to authenticated;

-- ¿Puede esta persona ver/tocar a este empleado?
create or replace function public.hr_can_see(p_emp uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_tab('hr_all') or p_emp in (select public.hr_scope_ids());
$$;
revoke all on function public.hr_can_see(uuid) from public, anon;
grant execute on function public.hr_can_see(uuid) to authenticated;

-- Quién reporta a quién y qué cuenta del panel tiene cada persona solo lo cambia quien ve a toda la plantilla (si no, un manager podría darse más alcance).
create or replace function public.hr_employees_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.manager_id is not null and new.manager_id = new.id then raise exception 'Una persona no puede reportarse a sí misma.'; end if;
  if tg_op = 'UPDATE' and new.manager_id is distinct from old.manager_id and new.manager_id is not null and exists (
    with recursive d(id) as (select new.id union select c.id from public.hr_employees c join d on c.manager_id = d.id) select 1 from d where d.id = new.manager_id) then
    raise exception 'Eso crearía un círculo en el organigrama.';
  end if;
  -- Sin sesión de persona (editor SQL, funciones del servidor) no se aplican las reglas de alcance.
  if coalesce(auth.jwt() ->> 'email', '') <> '' and not public.has_tab('hr_all') then
    if coalesce(new.panel_email, '') <> '' and (tg_op = 'INSERT' or new.panel_email is distinct from old.panel_email) then raise exception 'Solo quien ve a toda la plantilla puede vincular una cuenta del panel.'; end if;
    if tg_op = 'INSERT' and (new.manager_id is null or not (new.manager_id in (select public.hr_scope_ids()))) then raise exception 'La persona nueva tiene que colgar de alguien de tu equipo.'; end if;
    if tg_op = 'UPDATE' and new.manager_id is distinct from old.manager_id and (new.manager_id is null or not (new.manager_id in (select public.hr_scope_ids()))) then raise exception 'Solo puedes moverla bajo alguien de tu equipo.'; end if;
  end if;
  return new;
end $$;
drop trigger if exists hr_employees_guard on public.hr_employees;
create trigger hr_employees_guard before insert or update on public.hr_employees for each row execute function public.hr_employees_guard();

-- Datos personales (hr_contracts).
create table if not exists public.hr_private (
  employee_id uuid primary key references public.hr_employees(id) on delete cascade,
  nif         text not null default '',
  ss_number   text not null default '',
  birth_date  date,
  phone       text not null default '',
  email       text not null default '',
  address     text not null default '',
  iban        text not null default '',
  emergency   text not null default '',
  notes       text not null default '',
  updated_at  timestamptz not null default now()
);

-- Contratos (hr_contracts): condiciones sin dinero.
create table if not exists public.hr_contracts (
  id            uuid primary key default gen_random_uuid(),
  employee_id   uuid not null references public.hr_employees(id) on delete cascade,
  kind          text not null default 'indefinido' check (kind in ('indefinido', 'temporal', 'fijo_discontinuo', 'practicas', 'formacion', 'obra', 'otro')),
  starts_on     date not null,
  ends_on       date,
  weekly_hours  numeric not null default 40 check (weekly_hours > 0 and weekly_hours <= 60),
  category      text not null default '',                     -- grupo / categoría del convenio
  vacation_days int not null default 30 check (vacation_days between 0 and 60),   -- días naturales de vacaciones al año (convenio de hostelería: 30)
  trial_until   date,
  notes         text not null default '',
  created_at    timestamptz not null default now()
);
create index if not exists hr_contracts_emp_idx on public.hr_contracts (employee_id, starts_on);

-- Condiciones económicas (hr_pay): histórico por fecha de efecto.
create table if not exists public.hr_pay_terms (
  id               uuid primary key default gen_random_uuid(),
  employee_id      uuid not null references public.hr_employees(id) on delete cascade,
  from_date        date not null,
  gross_year_cents bigint not null check (gross_year_cents >= 0),     -- bruto anual
  payments         int not null default 14 check (payments in (12, 14, 15)),
  ss_pct           numeric not null default 31.5 check (ss_pct between 0 and 60),  -- % de Seguridad Social a cargo de la empresa
  extra_year_cents bigint not null default 0,                         -- otros costes anuales (uniforme, formación, mutua…)
  note             text not null default '',
  created_at       timestamptz not null default now()
);
create index if not exists hr_pay_terms_emp_idx on public.hr_pay_terms (employee_id, from_date);

-- Nóminas importadas (hr_pay): una fila por persona y mes. Sirve para el coste real y el % sobre ventas.
create table if not exists public.hr_payroll (
  id                  uuid primary key default gen_random_uuid(),
  period_start        date not null,
  period_end          date not null,
  kind                text not null default 'mensual',
  worker_name         text not null,
  nif                 text not null default '',
  employee_id         uuid references public.hr_employees(id) on delete set null,
  gross_cents         bigint not null default 0,
  net_cents           bigint not null default 0,
  employer_cost_cents bigint not null default 0,                      -- coste empresa (bruto + SS empresa)
  ss_company_cents    bigint not null default 0,                      -- TC1
  irpf_cents          bigint not null default 0,
  company             text not null default '',
  source              text not null default '',
  imported_at         timestamptz not null default now(),
  imported_by         text not null default ''
);
create unique index if not exists hr_payroll_uk on public.hr_payroll (period_start, kind, nif, worker_name);
create index if not exists hr_payroll_emp_idx on public.hr_payroll (employee_id, period_start);

-- Ventas netas (sin IVA) de cada mes, para el % de personal sobre ventas (hr_pay).
create table if not exists public.hr_month_sales (
  month       date primary key,                                       -- día 1 del mes
  sales_cents bigint not null check (sales_cents >= 0),
  note        text not null default '',
  updated_at  timestamptz not null default now()
);

-- Festivos (para calcular las horas reales del año).
create table if not exists public.hr_holidays (
  day  date primary key,
  name text not null default ''
);

-- Turnos.
create table if not exists public.hr_shifts (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  day         date not null,
  start_min   int not null check (start_min between 0 and 1439),
  end_min     int not null check (end_min between 1 and 2160),       -- puede pasar de medianoche (hasta 36 h)
  area        text not null default '',
  note        text not null default '',
  created_by  text not null default '',
  created_at  timestamptz not null default now(),
  check (end_min > start_min)
);
create index if not exists hr_shifts_day_idx on public.hr_shifts (day);
create index if not exists hr_shifts_emp_idx on public.hr_shifts (employee_id, day);

-- Ausencias: vacaciones, bajas, permisos.
create table if not exists public.hr_absences (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  kind        text not null default 'vacaciones' check (kind in ('vacaciones', 'baja', 'permiso', 'asuntos', 'otro')),
  starts_on   date not null,
  ends_on     date not null,
  status      text not null default 'aprobada' check (status in ('pendiente', 'aprobada', 'rechazada')),
  note        text not null default '',
  created_by  text not null default '',
  created_at  timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index if not exists hr_absences_emp_idx on public.hr_absences (employee_id, starts_on);

-- Fichajes: solo se añaden filas; nunca se borran ni se reescriben (solo se pueden anular con motivo).
create table if not exists public.hr_punches (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  kind        text not null check (kind in ('in', 'out')),
  at          timestamptz not null default now(),
  source      text not null default 'quiosco' check (source in ('quiosco', 'manual')),
  ip          text not null default '',
  note        text not null default '',
  created_by  text not null default '',
  voided      boolean not null default false,
  voided_by   text not null default '',
  voided_at   timestamptz,
  void_reason text not null default ''
);
create index if not exists hr_punches_emp_idx on public.hr_punches (employee_id, at desc);
create index if not exists hr_punches_at_idx on public.hr_punches (at desc);

create or replace function public.hr_punches_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'Los fichajes no se pueden borrar: anúlalos con un motivo.'; end if;
  if old.voided or new.employee_id is distinct from old.employee_id or new.kind is distinct from old.kind or new.at is distinct from old.at
     or new.source is distinct from old.source or new.ip is distinct from old.ip or new.note is distinct from old.note or new.created_by is distinct from old.created_by then
    raise exception 'Un fichaje no se puede modificar: solo anular.';
  end if;
  if new.voided and btrim(new.void_reason) = '' then raise exception 'Indica el motivo de la anulación.'; end if;
  new.voided_by := public.panel_actor(); new.voided_at := now();
  return new;
end $$;
drop trigger if exists hr_punches_guard on public.hr_punches;
create trigger hr_punches_guard before update or delete on public.hr_punches for each row execute function public.hr_punches_guard();

-- PIN de cada persona (nunca se lee desde el panel) y claves del quiosco.
create table if not exists public.hr_pins (
  employee_id  uuid primary key references public.hr_employees(id) on delete cascade,
  salt         text not null,
  pin_hash     text not null,
  fails        int not null default 0,
  lock_count   int not null default 0,
  locked_until timestamptz,
  updated_at   timestamptz not null default now()
);
create table if not exists public.hr_secrets (key text primary key, value text not null);
create table if not exists public.hr_settings (key text primary key, value jsonb not null default 'null'::jsonb);

-- ─── Auditoría automática de datos sensibles ───
create or replace function public.hr_audit_trg() returns trigger language plpgsql security definer set search_path = public as $$
declare v_row jsonb := to_jsonb(coalesce(new, old)); v_area text := case tg_table_name when 'hr_pay_terms' then 'sueldos' when 'hr_payroll' then 'nominas' else 'personal' end; v_emp text;
begin
  v_emp := coalesce(v_row ->> 'employee_id', v_row ->> 'id', '');
  -- Los datos personales y sueldos no se copian al registro: solo se anota qué campos cambian.
  if tg_op = 'UPDATE' then
    perform public.panel_log(v_area, 'cambia ' || tg_table_name, v_emp, jsonb_build_object('campos', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_each(to_jsonb(new)) n(k, v) where v is distinct from (to_jsonb(old) -> k))));
  else
    perform public.panel_log(v_area, lower(tg_op) || ' ' || tg_table_name, v_emp, '{}'::jsonb);
  end if;
  return coalesce(new, old);
end $$;
do $$
declare t text;
begin
  foreach t in array array['hr_private', 'hr_contracts', 'hr_pay_terms', 'hr_payroll'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.hr_audit_trg()', t || '_audit', t);
  end loop;
end $$;

-- ─── Permisos de lectura y escritura (RLS) ───
-- Además del permiso, cada fila solo se ve si es de tu equipo (hr_scope_ids) o tienes hr_all.
do $$
declare r record; cond text;
begin
  -- (tabla, permiso para leer, permiso para escribir, columna que identifica a la persona; '*' = dato de empresa → exige hr_all)
  for r in select * from (values
    ('hr_employees', 'hr', 'hr_edit', 'id'), ('hr_shifts', 'hr', 'hr_edit', 'employee_id'), ('hr_absences', 'hr', 'hr_edit', 'employee_id'),
    ('hr_private', 'hr_contracts', 'hr_contracts', 'employee_id'), ('hr_contracts', 'hr_contracts', 'hr_contracts', 'employee_id'),
    ('hr_pay_terms', 'hr_pay', 'hr_pay', 'employee_id'), ('hr_payroll', 'hr_pay', 'hr_pay', 'employee_id'),
    ('hr_month_sales', 'hr_pay', 'hr_pay', '*'), ('hr_holidays', 'hr', 'hr_edit', '')
  ) as x(t, rd, wr, col) loop
    cond := case when r.col = '' then 'true' when r.col = '*' then 'public.has_tab(''hr_all'')' else format('public.hr_can_see(%I)', r.col) end;
    execute format('alter table public.%I enable row level security', r.t);
    execute format('drop policy if exists %I on public.%I', r.t || '_read', r.t);
    execute format('drop policy if exists %I on public.%I', r.t || '_write', r.t);
    execute format('create policy %I on public.%I for select to authenticated using (public.has_tab(%L) and %s)', r.t || '_read', r.t, r.rd, cond);
    execute format('create policy %I on public.%I for all to authenticated using (public.has_tab(%L) and %s) with check (public.has_tab(%L) and %s)', r.t || '_write', r.t, r.wr, cond, r.wr, cond);
  end loop;
end $$;

-- Alta de personas por un manager: la fila nueva todavía no está en su equipo, así que se permite si cuelga de alguien de su equipo (lo comprueba el guard).
drop policy if exists hr_employees_insert on public.hr_employees;
create policy hr_employees_insert on public.hr_employees for insert to authenticated with check (public.has_tab('hr_edit') and (public.has_tab('hr_all') or manager_id in (select public.hr_scope_ids())));

-- Los contratos solo los ve quien tiene hr_contracts, pero las horas semanales y los días de vacaciones hacen falta para el cuadrante: se exponen sin más datos.
create or replace function public.hr_weekly_hours() returns table (employee_id uuid, weekly_hours numeric, vacation_days int)
language sql stable security definer set search_path = public as $$
  select distinct on (c.employee_id) c.employee_id, c.weekly_hours, c.vacation_days from public.hr_contracts c
  where public.has_tab('hr') and public.hr_can_see(c.employee_id) and c.starts_on <= current_date and (c.ends_on is null or c.ends_on >= current_date)
  order by c.employee_id, c.starts_on desc;
$$;
revoke all on function public.hr_weekly_hours() from public, anon;
grant execute on function public.hr_weekly_hours() to authenticated;

-- Fichajes: ver = hr; añadir correcciones a mano y anular = hr_edit (el quiosco usa hr_clock).
alter table public.hr_punches enable row level security;
drop policy if exists hr_punches_read on public.hr_punches;
create policy hr_punches_read on public.hr_punches for select to authenticated using (public.has_tab('hr') and public.hr_can_see(employee_id));
drop policy if exists hr_punches_insert on public.hr_punches;
create policy hr_punches_insert on public.hr_punches for insert to authenticated with check (public.has_tab('hr_edit') and public.hr_can_see(employee_id) and source = 'manual' and btrim(note) <> '');
drop policy if exists hr_punches_update on public.hr_punches;
create policy hr_punches_update on public.hr_punches for update to authenticated using (public.has_tab('hr_edit') and public.hr_can_see(employee_id)) with check (public.has_tab('hr_edit') and public.hr_can_see(employee_id));

-- Solo administradores: claves del quiosco, ajustes y registro de auditoría. Los PIN no se leen nunca.
alter table public.hr_secrets  enable row level security;
alter table public.hr_settings enable row level security;
alter table public.hr_pins     enable row level security;
alter table public.panel_audit enable row level security;
drop policy if exists hr_secrets_admin on public.hr_secrets;
create policy hr_secrets_admin on public.hr_secrets for all to authenticated using (public.can_manage_team()) with check (public.can_manage_team());
drop policy if exists hr_settings_read on public.hr_settings;
create policy hr_settings_read on public.hr_settings for select to authenticated using (public.has_tab('hr'));
drop policy if exists hr_settings_write on public.hr_settings;
create policy hr_settings_write on public.hr_settings for all to authenticated
  using (public.can_manage_team() or (key = 'labor_target_pct' and public.has_tab('hr_pay')))
  with check (public.can_manage_team() or (key = 'labor_target_pct' and public.has_tab('hr_pay')));
drop policy if exists panel_audit_read on public.panel_audit;
create policy panel_audit_read on public.panel_audit for select to authenticated using (public.can_manage_team());

revoke all on public.hr_employees, public.hr_private, public.hr_contracts, public.hr_pay_terms, public.hr_payroll, public.hr_month_sales, public.hr_holidays,
  public.hr_shifts, public.hr_absences, public.hr_punches, public.hr_pins, public.hr_secrets, public.hr_settings, public.panel_audit from anon;
grant select, insert, update, delete on public.hr_employees, public.hr_private, public.hr_contracts, public.hr_pay_terms, public.hr_payroll, public.hr_month_sales,
  public.hr_holidays, public.hr_shifts, public.hr_absences, public.hr_settings, public.hr_secrets to authenticated;
grant select, insert, update on public.hr_punches to authenticated;
grant select on public.panel_audit to authenticated;
revoke all on public.hr_pins from authenticated;

-- ─── PIN y fichaje ───
create or replace function public.hr_pin_hash(p_salt text, p_pin text) returns text language sql immutable as $$
  select encode(sha256(convert_to(p_salt || ':' || p_pin, 'utf8')), 'hex');
$$;
revoke all on function public.hr_pin_hash(text, text) from public, anon, authenticated;

create or replace function public.hr_set_pin(p_employee uuid, p_pin text) returns void language plpgsql security definer set search_path = public as $$
declare v_salt text := encode(gen_random_bytes_compat(), 'hex');
begin
  if not public.has_tab('hr_edit') or not public.hr_can_see(p_employee) then raise exception 'forbidden'; end if;
  if p_pin !~ '^[0-9]{4,6}$' then raise exception 'bad_pin'; end if;
  if not exists (select 1 from public.hr_employees where id = p_employee) then raise exception 'not_found'; end if;
  insert into public.hr_pins (employee_id, salt, pin_hash) values (p_employee, v_salt, public.hr_pin_hash(v_salt, p_pin))
  on conflict (employee_id) do update set salt = excluded.salt, pin_hash = excluded.pin_hash, fails = 0, lock_count = 0, locked_until = null, updated_at = now();
  perform public.panel_log('fichajes', 'cambia PIN', p_employee::text, '{}'::jsonb);
end $$;

-- Sal aleatoria sin depender de pgcrypto: gen_random_uuid() viene de serie.
create or replace function public.gen_random_bytes_compat() returns bytea language sql volatile as $$
  select decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex');
$$;
revoke all on function public.gen_random_bytes_compat() from public, anon, authenticated;
revoke all on function public.hr_set_pin(uuid, text) from public, anon;
grant execute on function public.hr_set_pin(uuid, text) to authenticated;

create or replace function public.hr_unlock_pin(p_employee uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_tab('hr_edit') or not public.hr_can_see(p_employee) then raise exception 'forbidden'; end if;
  update public.hr_pins set fails = 0, lock_count = 0, locked_until = null where employee_id = p_employee;
  perform public.panel_log('fichajes', 'desbloquea PIN', p_employee::text, '{}'::jsonb);
end $$;
revoke all on function public.hr_unlock_pin(uuid) from public, anon;
grant execute on function public.hr_unlock_pin(uuid) to authenticated;

-- ¿Qué personas tienen PIN? (sin revelar nada más)
create or replace function public.hr_pin_status() returns table (employee_id uuid, locked boolean, fails int, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.employee_id, coalesce(p.locked_until > now(), false), p.fails, p.updated_at from public.hr_pins p where public.has_tab('hr') and public.hr_can_see(p.employee_id);
$$;
revoke all on function public.hr_pin_status() from public, anon;
grant execute on function public.hr_pin_status() to authenticated;

create or replace function public.hr_client_ip() returns text language plpgsql stable as $$
declare h json;
begin
  begin h := current_setting('request.headers', true)::json; exception when others then h := null; end;
  return coalesce(btrim(split_part(coalesce(h ->> 'x-forwarded-for', h ->> 'cf-connecting-ip', ''), ',', 1)), '');
end $$;

create or replace function public.hr_kiosk_ok(p_key text) returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_key text; v_ips jsonb; v_ip text := public.hr_client_ip();
begin
  select value into v_key from public.hr_secrets where key = 'kiosk_key';
  if v_key is null or length(v_key) < 16 or p_key is distinct from v_key then return false; end if;
  select value into v_ips from public.hr_settings where key = 'allowed_ips';
  if v_ips is not null and jsonb_typeof(v_ips) = 'array' and jsonb_array_length(v_ips) > 0 and not (v_ips ? v_ip) then return false; end if;
  return true;
end $$;
revoke all on function public.hr_kiosk_ok(text) from public, anon, authenticated;

-- Lista de personas activas para el quiosco (solo nombre y color).
create or replace function public.hr_kiosk_roster(p_key text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.hr_kiosk_ok(p_key) then return jsonb_build_object('ok', false, 'error', 'device'); end if;
  return jsonb_build_object('ok', true, 'people', coalesce((
    select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.first_name, 'initial', left(e.last_name, 1), 'color', e.color, 'has_pin', exists (select 1 from public.hr_pins p where p.employee_id = e.id)) order by e.first_name, e.last_name)
    from public.hr_employees e where e.active and (e.ended_on is null or e.ended_on >= current_date)), '[]'::jsonb));
end $$;
revoke all on function public.hr_kiosk_roster(text) from public;
grant execute on function public.hr_kiosk_roster(text) to anon, authenticated;

-- Fichar. p_action: 'peek' (solo mirar), 'auto' (entrar si estaba fuera, salir si estaba dentro), 'in' o 'out'.
-- Los errores de PIN se devuelven (no se lanzan) para que el contador de intentos se guarde.
create or replace function public.hr_clock(p_key text, p_employee uuid, p_pin text, p_action text default 'peek') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_emp public.hr_employees; v_pin public.hr_pins; v_last public.hr_punches; v_kind text; v_now timestamptz := now(); v_ip text := public.hr_client_ip();
  v_day_start timestamptz := (date_trunc('day', v_now at time zone 'Europe/Madrid')) at time zone 'Europe/Madrid';
  v_today jsonb; v_in timestamptz; v_min int := 0; r record; v_forgot boolean := false; v_wait int; v_shift jsonb;
begin
  if not public.hr_kiosk_ok(p_key) then return jsonb_build_object('ok', false, 'error', 'device'); end if;
  select * into v_emp from public.hr_employees where id = p_employee and active and (ended_on is null or ended_on >= current_date);
  if not found then return jsonb_build_object('ok', false, 'error', 'pin', 'left', 0); end if;
  select * into v_pin from public.hr_pins where employee_id = p_employee for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'no_pin'); end if;
  if v_pin.locked_until is not null and v_pin.locked_until > v_now then
    return jsonb_build_object('ok', false, 'error', 'locked', 'minutes', ceil(extract(epoch from (v_pin.locked_until - v_now)) / 60)::int);
  end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4,6}$' or public.hr_pin_hash(v_pin.salt, p_pin) <> v_pin.pin_hash then
    update public.hr_pins set fails = fails + 1,
      lock_count = case when fails + 1 >= 5 then lock_count + 1 else lock_count end,
      locked_until = case when fails + 1 >= 5 then v_now + make_interval(mins => 10 * least(power(2, lock_count)::int, 64)) else locked_until end
      where employee_id = p_employee returning * into v_pin;
    if v_pin.locked_until is not null and v_pin.locked_until > v_now then
      update public.hr_pins set fails = 0 where employee_id = p_employee;
      perform public.panel_log('fichajes', 'PIN bloqueado por intentos fallidos', p_employee::text, jsonb_build_object('ip', v_ip));
      return jsonb_build_object('ok', false, 'error', 'locked', 'minutes', ceil(extract(epoch from (v_pin.locked_until - v_now)) / 60)::int);
    end if;
    return jsonb_build_object('ok', false, 'error', 'pin', 'left', greatest(0, 5 - v_pin.fails));
  end if;
  if v_pin.fails > 0 or v_pin.lock_count > 0 then update public.hr_pins set fails = 0, lock_count = 0, locked_until = null where employee_id = p_employee; end if;

  select * into v_last from public.hr_punches where employee_id = p_employee and not voided order by at desc limit 1;
  v_kind := case when v_last.id is not null and v_last.kind = 'in' then 'out' else 'in' end;
  -- Una entrada abierta de hace más de 16 h es un olvido: no se puede «salir» de ella.
  if v_kind = 'out' and v_now - v_last.at > interval '16 hours' then v_kind := 'in'; v_forgot := true; end if;

  if p_action in ('in', 'out') and p_action <> v_kind and not v_forgot then
    return jsonb_build_object('ok', false, 'error', 'state', 'next', v_kind);
  end if;

  if p_action <> 'peek' then
    if v_last.id is not null and v_now - v_last.at < interval '20 seconds' then
      return jsonb_build_object('ok', false, 'error', 'too_fast');
    end if;
    insert into public.hr_punches (employee_id, kind, at, source, ip) values (p_employee, v_kind, v_now, 'quiosco', v_ip);
  end if;

  -- Fichajes de hoy y minutos trabajados hoy.
  v_today := '[]'::jsonb; v_in := null;
  for r in select kind, at from public.hr_punches where employee_id = p_employee and not voided and at >= v_day_start order by at loop
    v_today := v_today || jsonb_build_array(jsonb_build_object('kind', r.kind, 'at', r.at));
    if r.kind = 'in' then v_in := r.at; elsif v_in is not null then v_min := v_min + (extract(epoch from (r.at - v_in)) / 60)::int; v_in := null; end if;
  end loop;
  if v_in is not null then v_min := v_min + (extract(epoch from (v_now - v_in)) / 60)::int; end if;
  select jsonb_build_object('start_min', s.start_min, 'end_min', s.end_min) into v_shift
    from public.hr_shifts s where s.employee_id = p_employee and s.day = (v_now at time zone 'Europe/Madrid')::date order by s.start_min limit 1;
  return jsonb_build_object('ok', true, 'name', v_emp.first_name, 'next', case when p_action = 'peek' then v_kind else (case v_kind when 'in' then 'out' else 'in' end) end,
    'done', case when p_action = 'peek' then null else v_kind end, 'at', v_now, 'forgot', v_forgot, 'today', v_today, 'minutes_today', v_min, 'shift', v_shift,
    'inside', case when p_action = 'peek' then v_kind = 'out' else v_kind = 'in' end);
end $$;
revoke all on function public.hr_clock(text, uuid, text, text) from public;
grant execute on function public.hr_clock(text, uuid, text, text) to anon, authenticated;

-- Roles de ejemplo (puedes cambiarlos o borrarlos en Equipo → Roles). Ven y gestionan solo a su equipo: lo decide el organigrama (a quién reporta cada persona).
insert into public.panel_roles (name, description, tabs) values
  ('Manager de Cocina', 'Ve y gestiona a su equipo de cocina: turnos, vacaciones y fichajes.', array['hr', 'hr_edit']),
  ('Manager de Sala', 'Ve y gestiona a su equipo de sala: turnos, vacaciones y fichajes.', array['hr', 'hr_edit']),
  ('Manager de Marketing', 'Ve y gestiona a su equipo de marketing: turnos, vacaciones y fichajes.', array['hr', 'hr_edit'])
on conflict (name) do nothing;
