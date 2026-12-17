-- ROCE · Personal · Horarios: días libres y envío de los horarios (borrador → enviado).
-- Ejecutar UNA vez en el SQL editor de Supabase, después de hr.sql y crew.sql. Se puede repetir sin problema.
--
-- Cómo funciona:
--   · Un horario de una semana y un equipo (sala, cocina…) es BORRADOR mientras no exista su fila en hr_schedule_sends. En borrador, el equipo
--     NO ve esos turnos en el portal (crew_shifts devuelve solo lo enviado).
--   · «Enviar horarios» (función hr-schedule-email) manda el email a cada persona y crea esa fila.
--   · Si después se cambia un turno o un día libre de una semana ya enviada, la fila se marca (changed_at): el panel avisa de que hay
--     cambios sin comunicar y se puede volver a enviar.
--   · Los días libres (hr_days_off) no cuentan horas ni coste: solo dicen «ese día no trabaja».

-- ─── Días libres ───
create table if not exists public.hr_days_off (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  day         date not null,
  note        text not null default '',
  created_by  text not null default '',
  created_at  timestamptz not null default now(),
  unique (employee_id, day)
);
create index if not exists hr_days_off_day_idx on public.hr_days_off (day);

-- ─── Envíos de horarios (uno por semana y equipo) ───
create table if not exists public.hr_schedule_sends (
  week       date not null,                       -- lunes de la semana
  area       text not null,                       -- equipo (hr_employees.area)
  sent_at    timestamptz not null default now(),
  sent_by    text not null default '',
  notified   int not null default 0,              -- a cuántas personas se les mandó email
  changed_at timestamptz,                         -- último cambio posterior al envío (null = sin cambios)
  primary key (week, area)
);

-- Cada cambio en turnos o días libres de una semana ya enviada deja constancia.
create or replace function public.hr_sched_touch() returns trigger language plpgsql security definer set search_path = public as $$
declare r record; v_days date[] := '{}'; v_emps uuid[] := '{}';
begin
  if tg_op in ('UPDATE', 'DELETE') then v_days := v_days || old.day; v_emps := v_emps || old.employee_id; end if;
  if tg_op in ('INSERT', 'UPDATE') then v_days := v_days || new.day; v_emps := v_emps || new.employee_id; end if;
  for r in
    select date_trunc('week', u.d)::date as wk, e.area
    from unnest(v_days, v_emps) as u(d, emp) join public.hr_employees e on e.id = u.emp
  loop
    update public.hr_schedule_sends set changed_at = now() where week = r.wk and area = r.area;
  end loop;
  return coalesce(new, old);
end $$;
drop trigger if exists hr_shifts_sched_touch on public.hr_shifts;
create trigger hr_shifts_sched_touch after insert or update or delete on public.hr_shifts for each row execute function public.hr_sched_touch();
drop trigger if exists hr_days_off_sched_touch on public.hr_days_off;
create trigger hr_days_off_sched_touch after insert or update or delete on public.hr_days_off for each row execute function public.hr_sched_touch();

-- Lo que ya estaba puesto antes de existir los borradores cuenta como enviado (si no, el equipo dejaría de ver sus turnos).
insert into public.hr_schedule_sends (week, area, sent_by)
select distinct date_trunc('week', s.day)::date, e.area, 'anterior a los borradores'
from public.hr_shifts s join public.hr_employees e on e.id = s.employee_id
on conflict do nothing;

-- ─── Permisos (RLS) ───
-- Días libres: como los turnos (ver = hr, escribir = hr_edit, solo de tu equipo).
alter table public.hr_days_off enable row level security;
drop policy if exists hr_days_off_read on public.hr_days_off;
drop policy if exists hr_days_off_write on public.hr_days_off;
create policy hr_days_off_read on public.hr_days_off for select to authenticated using (public.has_tab('hr') and public.hr_can_see(employee_id));
create policy hr_days_off_write on public.hr_days_off for all to authenticated
  using (public.has_tab('hr_edit') and public.hr_can_see(employee_id)) with check (public.has_tab('hr_edit') and public.hr_can_see(employee_id));
revoke all on public.hr_days_off from anon;
grant select, insert, update, delete on public.hr_days_off to authenticated;

-- Envíos: se leen desde el panel; solo los escribe la función hr-schedule-email (con la clave de servicio).
alter table public.hr_schedule_sends enable row level security;
drop policy if exists hr_schedule_sends_read on public.hr_schedule_sends;
create policy hr_schedule_sends_read on public.hr_schedule_sends for select to authenticated using (public.has_tab('hr'));
revoke all on public.hr_schedule_sends from anon, authenticated;
grant select on public.hr_schedule_sends to authenticated;

-- ─── Portal del equipo (roce.es/crew): solo ven lo que ya se ha enviado ───
create or replace function public.crew_shifts(p_from date, p_to date) returns table (id uuid, day date, start_min int, end_min int, area text, note text)
language sql stable security definer set search_path = public as $$
  select s.id, s.day, s.start_min, s.end_min, s.area, s.note from public.hr_shifts s
  join public.hr_employees e on e.id = s.employee_id
  where s.employee_id = public.crew_emp() and s.day >= p_from and s.day <= least(p_to, p_from + 120)
    and exists (select 1 from public.hr_schedule_sends x where x.week = date_trunc('week', s.day)::date and x.area = e.area)
  order by s.day, s.start_min;
$$;
revoke all on function public.crew_shifts(date, date) from public, anon;
grant execute on function public.crew_shifts(date, date) to authenticated;

create or replace function public.crew_days_off(p_from date, p_to date) returns table (id uuid, day date, note text)
language sql stable security definer set search_path = public as $$
  select o.id, o.day, o.note from public.hr_days_off o
  join public.hr_employees e on e.id = o.employee_id
  where o.employee_id = public.crew_emp() and o.day >= p_from and o.day <= least(p_to, p_from + 120)
    and exists (select 1 from public.hr_schedule_sends x where x.week = date_trunc('week', o.day)::date and x.area = e.area)
  order by o.day;
$$;
revoke all on function public.crew_days_off(date, date) from public, anon;
grant execute on function public.crew_days_off(date, date) to authenticated;

-- ¿Está enviada esa semana para mi equipo? (para decir «todavía no hay horario» en vez de enseñar todo libre)
create or replace function public.crew_week_sent(p_week date) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.hr_employees e join public.hr_schedule_sends x on x.area = e.area and x.week = date_trunc('week', p_week)::date
                 where e.id = public.crew_emp());
$$;
revoke all on function public.crew_week_sent(date) from public, anon;
grant execute on function public.crew_week_sent(date) to authenticated;
