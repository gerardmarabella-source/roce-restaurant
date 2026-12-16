-- ROCE · Wifi de clientes (Roce_Cliente) · Portal que pide el email antes de dar internet. Se puede ejecutar más de una vez.
-- La página (wifi/index.html) llama a la función wifi-portal, que guarda aquí el email y, solo si el cliente marcó la casilla de
-- novedades, lo añade a la lista de Brevo. Nadie lee ni escribe esta tabla desde el navegador: solo la función (clave de servicio) y
-- quien tenga la pestaña «Clientes» en el panel. De la conexión NO se guarda nada (ni MAC, ni IP, ni dispositivo).

create table if not exists public.wifi_leads (
  id                    uuid primary key default gen_random_uuid(),
  email                 text not null,
  lang                  text not null default 'es' check (lang in ('es', 'en')),
  -- Casilla opcional «quiero recibir novedades»: solo con ella el email va a la lista de marketing.
  marketing_optin       boolean not null default false,
  terms_at              timestamptz not null default now(),   -- cuándo aceptó las condiciones de uso y la política de privacidad
  marketing_at          timestamptz,                          -- cuándo marcó la casilla de novedades (null = nunca)
  terms_version         text not null default '2026-12',      -- versión del texto que aceptó
  first_seen            timestamptz not null default now(),
  last_seen             timestamptz not null default now(),
  visits                integer not null default 1,
  brevo_synced_at       timestamptz
);
create unique index if not exists wifi_leads_email_key on public.wifi_leads (lower(email));

alter table public.wifi_leads enable row level security;
drop policy if exists wifi_leads_admin_read on public.wifi_leads;
create policy wifi_leads_admin_read on public.wifi_leads for select using (public.is_admin());

-- Alta o vuelta de un cliente. Si ya existía, suma una visita y NO quita un consentimiento ya dado (para retirarlo está la baja del email).
-- Devuelve si hay consentimiento de novedades, para que la función sepa si toca añadirlo a Brevo.
create or replace function public.wifi_register(p_email text, p_lang text, p_news boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(trim(coalesce(p_email, ''))); v_news boolean;
begin
  if v_email !~ '^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]{2,}$' or length(v_email) > 254 then raise exception 'bad_email'; end if;
  insert into public.wifi_leads (email, lang, marketing_optin, marketing_at)
  values (v_email, case when p_lang = 'en' then 'en' else 'es' end, coalesce(p_news, false), case when p_news then now() end)
  on conflict (lower(email)) do update set
    last_seen = now(), visits = public.wifi_leads.visits + 1,
    lang = excluded.lang, terms_at = now(),
    marketing_optin = public.wifi_leads.marketing_optin or excluded.marketing_optin,
    marketing_at = case when excluded.marketing_optin and public.wifi_leads.marketing_at is null then now() else public.wifi_leads.marketing_at end;
  select marketing_optin into v_news from public.wifi_leads where lower(email) = v_email;
  return coalesce(v_news, false);
end $$;
-- Solo la función (clave de servicio) puede llamarla: ni el navegador ni los usuarios.
revoke all on function public.wifi_register(text, text, boolean) from public, anon, authenticated;
grant execute on function public.wifi_register(text, text, boolean) to service_role;
