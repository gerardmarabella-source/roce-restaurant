-- RoceCover: registro de los correos que la web manda a los clientes (confirmación, tarjeta, anulación, entradas…).
-- La función booking-email anota cada envío; el panel lo muestra en la reserva («Correos enviados») y, con
-- «Comprobar entrega», pregunta a Brevo si llegó, se abrió o rebotó. Ejecutar UNA vez en Supabase → SQL Editor.
create table if not exists public.email_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  to_email   text not null,
  subject    text not null default '',
  ok         boolean not null,
  message_id text,
  error      text
);
create index if not exists email_log_to on public.email_log (to_email, at desc);
alter table public.email_log enable row level security;
drop policy if exists email_log_read on public.email_log;
create policy email_log_read on public.email_log for select to authenticated using (public.has_tab('tables'));
