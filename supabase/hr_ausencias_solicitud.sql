-- ROCE · Personal · Solicitud de ausencias con aviso por email a quien las aprueba. Se puede ejecutar más de una vez.
-- 1) Cualquier persona con la pestaña «Personal» puede PEDIR una ausencia para sí misma (queda «pendiente»).
-- 2) Quien tiene a esa persona a su cargo en el organigrama recibe un email (función hr-absence-email) para aprobarla o rechazarla en el panel.
-- 3) Nadie resuelve su propia solicitud (salvo quien ve a toda la plantilla, hr_all).
alter table public.hr_absences add column if not exists notified_at timestamptz;

drop policy if exists hr_absences_self_request on public.hr_absences;
create policy hr_absences_self_request on public.hr_absences for insert to authenticated
  with check (
    public.has_tab('hr') and status = 'pendiente'
    and created_by = lower(coalesce(auth.jwt() ->> 'email', ''))
    and employee_id in (select e.id from public.hr_employees e where e.panel_email is not null and lower(e.panel_email) = lower(coalesce(auth.jwt() ->> 'email', '')))
  );

create or replace function public.hr_absences_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare v_mail text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  -- Sin sesión de persona (editor SQL, funciones del servidor) no se aplican las reglas.
  if v_mail = '' or public.has_tab('hr_all') then return new; end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status and new.status in ('aprobada', 'rechazada')
     and exists (select 1 from public.hr_employees e where e.id = new.employee_id and e.panel_email is not null and lower(e.panel_email) = v_mail) then
    raise exception 'No puedes resolver tu propia solicitud: tiene que hacerlo tu responsable.';
  end if;
  return new;
end $$;
drop trigger if exists hr_absences_guard on public.hr_absences;
create trigger hr_absences_guard before update on public.hr_absences for each row execute function public.hr_absences_guard();
