-- ROCE · Portal del equipo (roce.es/crew): cada empleado entra con su email y su contraseña y ve SOLO lo suyo:
-- turnos, vacaciones y ausencias (puede pedirlas), documentación y nóminas.
-- Ejecutar una vez en Supabase → SQL Editor (después de hr.sql y hr_ausencias_solicitud.sql). Se puede repetir sin problema.
--
-- Seguridad: quien entra al portal es un usuario normal de Supabase que NO está en `admins`, así que las reglas del panel (has_tab) no le dan nada.
-- Todo lo que ve lo recibe a través de funciones (crew_*) que devuelven únicamente las filas de su propia ficha (crew_emp()).
-- Los archivos (documentos y nóminas) van en un almacén privado: cada uno solo puede abrir los de su carpeta.

-- ─── 1) Acceso: qué ficha es la tuya ───
alter table public.hr_employees add column if not exists crew_email     text;          -- email con el que entra al portal
alter table public.hr_employees add column if not exists crew_invited_at timestamptz;   -- cuándo se le invitó
alter table public.hr_employees add column if not exists crew_link_at    timestamptz;   -- último enlace de acceso enviado (para no repetir en bucle)
alter table public.hr_employees add column if not exists crew_setup_at   timestamptz;   -- cuándo eligió su contraseña (hasta entonces el enlace de la invitación no caduca)
create unique index if not exists hr_employees_crew_email_uk on public.hr_employees (lower(crew_email)) where crew_email is not null and crew_email <> '';

-- Ficha de la persona conectada: la de su email del portal o, si tiene cuenta del panel, la de su email del panel. Solo personal en activo.
create or replace function public.crew_emp() returns uuid
language sql stable security definer set search_path = public as $$
  select e.id from public.hr_employees e
  where e.active and (e.ended_on is null or e.ended_on >= current_date)
    and coalesce(auth.jwt() ->> 'email', '') <> ''
    and exists (select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null)   -- cuenta con el email confirmado (defensa extra)
    and lower(auth.jwt() ->> 'email') in (lower(coalesce(e.crew_email, '')), lower(coalesce(e.panel_email, '')))
  order by (lower(coalesce(e.crew_email, '')) = lower(auth.jwt() ->> 'email')) desc
  limit 1;
$$;
revoke all on function public.crew_emp() from public, anon;
grant execute on function public.crew_emp() to authenticated;

-- ─── 2) Documentos y nóminas (metadatos; los archivos van al almacén) ───
create table if not exists public.hr_documents (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid references public.hr_employees(id) on delete cascade,     -- null = documento para toda la plantilla (manual, protocolos…)
  title       text not null check (btrim(title) <> ''),
  kind        text not null default 'otro' check (kind in ('contrato', 'certificado', 'normativa', 'formacion', 'otro')),
  path        text not null,
  size_bytes  bigint not null default 0,
  uploaded_by text not null default '',
  created_at  timestamptz not null default now()
);
create index if not exists hr_documents_emp_idx on public.hr_documents (employee_id, created_at desc);

create table if not exists public.hr_payslips (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  period      date not null,                                                 -- día 1 del mes
  kind        text not null default 'mensual' check (kind in ('mensual', 'extra', 'otra')),
  path        text not null,
  pages       int not null default 1,
  created_by  text not null default '',
  created_at  timestamptz not null default now(),
  notified_at timestamptz,
  unique (employee_id, period, kind)
);
create index if not exists hr_payslips_emp_idx on public.hr_payslips (employee_id, period desc);

alter table public.hr_documents enable row level security;
alter table public.hr_payslips  enable row level security;
-- Panel: documentos = permiso «hr_contracts» y que la persona sea de tu equipo (los de toda la plantilla, solo hr_all). Nóminas = «hr_pay».
drop policy if exists hr_documents_panel on public.hr_documents;
create policy hr_documents_panel on public.hr_documents for all to authenticated
  using (public.has_tab('hr_contracts') and (case when employee_id is null then public.has_tab('hr_all') else public.hr_can_see(employee_id) end))
  with check (public.has_tab('hr_contracts') and (case when employee_id is null then public.has_tab('hr_all') else public.hr_can_see(employee_id) end));
drop policy if exists hr_payslips_panel on public.hr_payslips;
create policy hr_payslips_panel on public.hr_payslips for all to authenticated
  using (public.has_tab('hr_pay') and public.hr_can_see(employee_id)) with check (public.has_tab('hr_pay') and public.hr_can_see(employee_id));
revoke all on public.hr_documents, public.hr_payslips from anon;
grant select, insert, update, delete on public.hr_documents, public.hr_payslips to authenticated;

-- Auditoría: quién sube, borra o publica qué (sin guardar nada del contenido).
create or replace function public.hr_crew_audit_trg() returns trigger language plpgsql security definer set search_path = public as $$
declare v_row jsonb := to_jsonb(coalesce(new, old));
begin
  perform public.panel_log(case tg_table_name when 'hr_payslips' then 'nominas' else 'personal' end, lower(tg_op) || ' ' || tg_table_name, coalesce(v_row ->> 'employee_id', 'toda la plantilla'),
    jsonb_build_object('titulo', v_row ->> 'title', 'periodo', v_row ->> 'period'));
  return coalesce(new, old);
end $$;
drop trigger if exists hr_documents_audit on public.hr_documents;
create trigger hr_documents_audit after insert or delete on public.hr_documents for each row execute function public.hr_crew_audit_trg();
drop trigger if exists hr_payslips_audit on public.hr_payslips;
create trigger hr_payslips_audit after insert or update or delete on public.hr_payslips for each row execute function public.hr_crew_audit_trg();

-- ─── 3) Almacén privado de archivos ───
-- Rutas:  <id de la persona>/docs/<archivo>   ·  <id de la persona>/nominas/<AAAA-MM>-<tipo>.pdf  ·  _all/docs/<archivo> (para toda la plantilla)  ·  _inbox/<archivo> (PDF mensual sin repartir)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('crew-docs', 'crew-docs', false, 52428800, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = 52428800, allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png'];

-- ¿Puede la persona conectada leer (p_write = false) o escribir (true) este archivo?
create or replace function public.crew_file_ok(p_name text, p_write boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare a text := split_part(p_name, '/', 1); b text := split_part(p_name, '/', 2); v_emp uuid;
begin
  if a = '_inbox' then return public.has_tab('hr_pay'); end if;
  if a = '_all' then
    if b <> 'docs' then return false; end if;
    return case when p_write then (public.has_tab('hr_contracts') and public.has_tab('hr_all')) else (public.crew_emp() is not null or (public.has_tab('hr_contracts') and public.has_tab('hr_all'))) end;
  end if;
  if a !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  v_emp := a::uuid;
  if b not in ('docs', 'nominas') then return false; end if;
  if not p_write and v_emp = public.crew_emp() then return true; end if;                       -- su propia carpeta
  if b = 'docs' then return public.has_tab('hr_contracts') and public.hr_can_see(v_emp); end if;
  return public.has_tab('hr_pay') and public.hr_can_see(v_emp) and not p_write;                -- las nóminas las escribe solo la función de reparto
end $$;
revoke all on function public.crew_file_ok(text, boolean) from public, anon;
grant execute on function public.crew_file_ok(text, boolean) to authenticated;

drop policy if exists crew_files_read on storage.objects;
create policy crew_files_read on storage.objects for select to authenticated using (bucket_id = 'crew-docs' and public.crew_file_ok(name, false));
drop policy if exists crew_files_write on storage.objects;
create policy crew_files_write on storage.objects for insert to authenticated with check (bucket_id = 'crew-docs' and public.crew_file_ok(name, true));
drop policy if exists crew_files_delete on storage.objects;
create policy crew_files_delete on storage.objects for delete to authenticated using (bucket_id = 'crew-docs' and public.crew_file_ok(name, true));

-- ─── 4) Lo que ve el empleado (solo lo suyo) ───
create or replace function public.crew_profile() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', e.id, 'first_name', e.first_name, 'last_name', e.last_name, 'job_title', e.job_title, 'area', e.area, 'started_on', e.started_on,
    'vacation_days', coalesce((select c.vacation_days from public.hr_contracts c where c.employee_id = e.id and c.starts_on <= current_date and (c.ends_on is null or c.ends_on >= current_date) order by c.starts_on desc limit 1), 30),
    'weekly_hours', (select c.weekly_hours from public.hr_contracts c where c.employee_id = e.id and c.starts_on <= current_date and (c.ends_on is null or c.ends_on >= current_date) order by c.starts_on desc limit 1),
    'manager', (select btrim(m.first_name || ' ' || m.last_name) from public.hr_employees m where m.id = e.manager_id)
  ) from public.hr_employees e where e.id = public.crew_emp();
$$;
revoke all on function public.crew_profile() from public, anon;
grant execute on function public.crew_profile() to authenticated;

create or replace function public.crew_shifts(p_from date, p_to date) returns table (id uuid, day date, start_min int, end_min int, area text, note text)
language sql stable security definer set search_path = public as $$
  select s.id, s.day, s.start_min, s.end_min, s.area, s.note from public.hr_shifts s
  where s.employee_id = public.crew_emp() and s.day >= p_from and s.day <= least(p_to, p_from + 120)
  order by s.day, s.start_min;
$$;
revoke all on function public.crew_shifts(date, date) from public, anon;
grant execute on function public.crew_shifts(date, date) to authenticated;

create or replace function public.crew_absences() returns table (id uuid, kind text, starts_on date, ends_on date, status text, note text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, a.kind, a.starts_on, a.ends_on, a.status, a.note, a.created_at from public.hr_absences a
  where a.employee_id = public.crew_emp() and a.ends_on >= (current_date - interval '2 years')
  order by a.starts_on desc;
$$;
revoke all on function public.crew_absences() from public, anon;
grant execute on function public.crew_absences() to authenticated;

-- Pedir una ausencia: queda «pendiente» hasta que la apruebe su responsable en el panel.
create or replace function public.crew_request_absence(p_kind text, p_from date, p_to date, p_note text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.crew_emp(); v_id uuid;
begin
  if v_emp is null then raise exception 'no_access'; end if;
  if p_kind not in ('vacaciones', 'permiso', 'asuntos', 'baja', 'otro') then raise exception 'bad_kind'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'bad_dates'; end if;
  if p_to - p_from > 59 then raise exception 'too_long'; end if;
  if p_from < current_date - 30 then raise exception 'too_old'; end if;
  if exists (select 1 from public.hr_absences a where a.employee_id = v_emp and a.status in ('pendiente', 'aprobada') and a.starts_on <= p_to and a.ends_on >= p_from) then raise exception 'overlap'; end if;
  if (select count(*) from public.hr_absences a where a.employee_id = v_emp and a.status = 'pendiente') >= 10 then raise exception 'too_many'; end if;
  insert into public.hr_absences (employee_id, kind, starts_on, ends_on, status, note, created_by)
  values (v_emp, p_kind, p_from, p_to, 'pendiente', left(coalesce(p_note, ''), 300), lower(coalesce(auth.jwt() ->> 'email', ''))) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.crew_request_absence(text, date, date, text) from public, anon;
grant execute on function public.crew_request_absence(text, date, date, text) to authenticated;

-- Retirar una solicitud que aún está pendiente.
create or replace function public.crew_cancel_absence(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.hr_absences where id = p_id and employee_id = public.crew_emp() and status = 'pendiente';
  if not found then raise exception 'not_pending'; end if;
end $$;
revoke all on function public.crew_cancel_absence(uuid) from public, anon;
grant execute on function public.crew_cancel_absence(uuid) to authenticated;

-- Para la función que avisa al responsable: ¿es esta ausencia de la persona conectada?
create or replace function public.crew_owns_absence(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.hr_absences a where a.id = p_id and a.employee_id = public.crew_emp());
$$;
revoke all on function public.crew_owns_absence(uuid) from public, anon;
grant execute on function public.crew_owns_absence(uuid) to authenticated;

create or replace function public.crew_docs() returns table (id uuid, title text, kind text, path text, size_bytes bigint, created_at timestamptz, shared boolean)
language sql stable security definer set search_path = public as $$
  select d.id, d.title, d.kind, d.path, d.size_bytes, d.created_at, d.employee_id is null from public.hr_documents d
  where public.crew_emp() is not null and (d.employee_id = public.crew_emp() or d.employee_id is null)
  order by d.created_at desc;
$$;
revoke all on function public.crew_docs() from public, anon;
grant execute on function public.crew_docs() to authenticated;

create or replace function public.crew_payslips() returns table (id uuid, period date, kind text, path text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.period, p.kind, p.path, p.created_at from public.hr_payslips p
  where p.employee_id = public.crew_emp() order by p.period desc, p.kind;
$$;
revoke all on function public.crew_payslips() from public, anon;
grant execute on function public.crew_payslips() to authenticated;

-- Panel → Personal: quién tiene acceso al portal (sin revelar nada más).
create or replace function public.crew_access_status() returns table (employee_id uuid, crew_email text, invited_at timestamptz, last_sign_in timestamptz)
language sql stable security definer set search_path = public as $$
  select e.id, e.crew_email, e.crew_invited_at, (select u.last_sign_in_at from auth.users u where lower(u.email) = lower(e.crew_email) limit 1)
  from public.hr_employees e where public.has_tab('hr') and public.hr_can_see(e.id) and e.crew_email is not null and e.crew_email <> '';
$$;
revoke all on function public.crew_access_status() from public, anon;
grant execute on function public.crew_access_status() to authenticated;

-- Al elegir su contraseña con el enlace de la invitación, la persona marca que ya ha terminado: el enlace deja de valer.
create or replace function public.crew_setup_done() returns void
language sql security definer set search_path = public as $$
  update public.hr_employees set crew_setup_at = now() where id = public.crew_emp() and crew_setup_at is null;
$$;
revoke all on function public.crew_setup_done() from public, anon;
grant execute on function public.crew_setup_done() to authenticated;
