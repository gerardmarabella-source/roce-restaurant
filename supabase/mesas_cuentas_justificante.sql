-- ROCE · RoceCover · Cuentas · Ingresos a un bote prepagado con justificante y validación por email.
--  · Todo ingreso de saldo («Ingresar saldo», saldo inicial) exige adjuntar el justificante de la transferencia (bucket privado account-proofs).
--  · El ingreso nace «pendiente»: NO suma al saldo hasta que la propietaria lo valida con el enlace del email (la función booking-email,
--    acciones topup_notify / topup_view / topup_decide). Si lo rechaza, queda como «rechazado» y no cuenta nunca.
--  · Lo exige la propia base de datos, no solo el panel: quien usa RoceCover no puede marcar un ingreso como validado, ni sumar saldo con un
--    «ajuste» positivo, ni cambiar ni borrar un ingreso ya registrado. (Los ingresos anteriores a este cambio quedan validados y exentos.)
-- Ejecutar UNA vez en Supabase → SQL Editor, después de mesas_cuentas.sql y permisos_finos.sql. Se puede repetir.

alter table public.dining_account_moves add column if not exists status        text not null default 'validated';   -- pending | validated | rejected
alter table public.dining_account_moves add column if not exists proof_path    text not null default '';             -- ruta en el bucket account-proofs
alter table public.dining_account_moves add column if not exists proof_exempt  boolean not null default false;       -- ingresos anteriores a este control
alter table public.dining_account_moves add column if not exists decided_at    timestamptz;
alter table public.dining_account_moves add column if not exists decided_by    text not null default '';
alter table public.dining_account_moves add column if not exists reject_reason text not null default '';

-- Los ingresos que ya existían siguen contando y no necesitan justificante.
update public.dining_account_moves set proof_exempt = true where kind = 'topup' and proof_path = '' and not proof_exempt;

alter table public.dining_account_moves drop constraint if exists dining_account_moves_status_check;
alter table public.dining_account_moves add constraint dining_account_moves_status_check check (status in ('pending', 'validated', 'rejected'));
alter table public.dining_account_moves drop constraint if exists dining_account_moves_proof_chk;
alter table public.dining_account_moves add constraint dining_account_moves_proof_chk check (kind <> 'topup' or proof_path <> '' or proof_exempt);

-- Enlaces de validación: solo la función de email (clave de servicio) los lee. Se guarda el hash, nunca el enlace.
create table if not exists public.dining_account_approvals (
  move_id    uuid primary key references public.dining_account_moves(id) on delete cascade,
  token_hash text not null,
  expires_at timestamptz not null
);
alter table public.dining_account_approvals enable row level security;   -- sin políticas: ni el panel ni la web pueden leerla

-- Candado: lo que hace el personal desde RoceCover (rol «authenticated»). El SQL Editor y la función de email no pasan por aquí.
create or replace function public.dining_moves_guard() returns trigger language plpgsql as $$
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if old.kind = 'topup' and old.status = 'validated' then
      raise exception 'Un ingreso validado no se puede borrar.';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    if new.kind = 'topup' then
      if new.amount_cents <= 0 then raise exception 'Un ingreso debe ser un importe positivo.'; end if;
      if coalesce(new.proof_path, '') = '' then raise exception 'Adjunta el justificante de la transferencia.'; end if;
      new.status := 'pending'; new.proof_exempt := false; new.decided_at := null; new.decided_by := ''; new.reject_reason := '';
    else
      if new.amount_cents > 0 then raise exception 'Para sumar saldo usa «Ingresar saldo» con el justificante de la transferencia.'; end if;
      new.status := 'validated'; new.proof_exempt := false; new.decided_at := null; new.decided_by := ''; new.reject_reason := '';
    end if;
    return new;
  end if;
  -- UPDATE
  if old.kind = 'topup' or new.kind = 'topup' then
    if (new.amount_cents, new.kind, new.account_id, new.status, new.proof_path, new.proof_exempt, new.decided_at, new.decided_by, new.reject_reason)
       is distinct from (old.amount_cents, old.kind, old.account_id, old.status, old.proof_path, old.proof_exempt, old.decided_at, old.decided_by, old.reject_reason) then
      raise exception 'Un ingreso ya registrado no se puede modificar.';
    end if;
  elsif new.amount_cents > 0 and new.amount_cents is distinct from old.amount_cents then
    raise exception 'Para sumar saldo usa «Ingresar saldo» con el justificante de la transferencia.';
  elsif new.status is distinct from old.status or new.proof_exempt is distinct from old.proof_exempt then
    raise exception 'Estado no modificable.';
  end if;
  return new;
end $$;
drop trigger if exists dining_moves_guard on public.dining_account_moves;
create trigger dining_moves_guard before insert or update or delete on public.dining_account_moves for each row execute function public.dining_moves_guard();

-- Justificantes: bucket PRIVADO (JPG, PNG, WebP o PDF, máx. 10 MB). El equipo con acceso a Cuentas sube y ve; nadie modifica ni borra.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('account-proofs', 'account-proofs', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = 10485760, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
drop policy if exists account_proofs_select on storage.objects;
create policy account_proofs_select on storage.objects for select to authenticated using (bucket_id = 'account-proofs' and public.has_tab('tables_accounts'));
drop policy if exists account_proofs_insert on storage.objects;
create policy account_proofs_insert on storage.objects for insert to authenticated with check (bucket_id = 'account-proofs' and public.has_tab('tables_accounts'));
