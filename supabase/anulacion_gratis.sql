-- RoceCover: anulaciones y «no vino» gratis como EXCEPCIÓN, con el motivo obligatorio.
-- Cuando el equipo perdona una penalización, marca «No vino · sin cobrar» o anula sin coste fuera de plazo (o devuelve una fianza fuera de plazo),
-- el panel pide escribir por qué. El motivo queda en la reserva (waive_reason) y en el historial de cambios.
-- Ejecutar UNA vez en Supabase → SQL Editor. Es seguro repetirlo.
alter table public.table_bookings add column if not exists waive_reason text;

-- Tope de seguridad en el servidor: no se puede liberar la tarjeta de un «no vino» o de una anulación tardía sin motivo (mín. 5 letras).
create or replace function public.dining_waive_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') = 'authenticated'
     and old.payment_status = 'guaranteed' and new.payment_status = 'released'
     and (new.status = 'no_show' or coalesce(new.late_cancel, false))
     and length(trim(coalesce(new.waive_reason, ''))) < 5 then
    raise exception 'reason_required';
  end if;
  return new;
end;
$$;
drop trigger if exists table_bookings_waive_guard on public.table_bookings;
create trigger table_bookings_waive_guard before update on public.table_bookings for each row execute function public.dining_waive_guard();

-- Deja el motivo en el historial de la reserva.
create or replace function public.dining_waive_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.waive_reason is distinct from old.waive_reason and coalesce(trim(new.waive_reason), '') <> '' then
    insert into public.dining_booking_log (booking_id, who, action, detail)
    values (new.id, coalesce(nullif(auth.jwt() ->> 'email', ''), 'sistema'), 'updated', jsonb_build_object('waive_reason', jsonb_build_object('from', to_jsonb(old.waive_reason), 'to', to_jsonb(new.waive_reason))));
  end if;
  return new;
end;
$$;
drop trigger if exists table_bookings_waive_log on public.table_bookings;
create trigger table_bookings_waive_log after update on public.table_bookings for each row execute function public.dining_waive_log();
revoke execute on function public.dining_waive_guard() from public, anon, authenticated;
revoke execute on function public.dining_waive_log() from public, anon, authenticated;
