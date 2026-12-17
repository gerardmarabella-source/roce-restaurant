-- ROCE · Influencers: enlaces con UTM, contador de visitas sin cookies y panel para cada influencer.
-- Ejecutar UNA vez en el SQL editor de Supabase. Se puede repetir sin problema.
--
-- Cómo funciona:
--   · En el panel (pestaña Influencers, solo Admin) se crea un enlace por persona: nombre + utm_source (p. ej. «borja») y se genera una clave secreta para su panel.
--   · La web (utm.js) cuenta una visita cuando alguien llega con ?utm_source=<ese origen> (utm_track). No usa cookies, no guarda IP ni ningún dato personal: solo
--     el enlace, la campaña, la página de entrada y el momento. Un origen que no esté dado de alta se ignora.
--   · Cada influencer ve sus cifras en roce.es/influencers/?k=<clave> (influencer_stats). Solo ve lo suyo y solo conociendo su clave.
--   · Las tablas no se leen directamente desde fuera: todo pasa por funciones.

create table if not exists public.influencer_links (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (btrim(name) <> '' and length(name) <= 80),
  utm_source text not null unique check (utm_source ~ '^[a-z0-9_-]{2,40}$'),
  token      text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),   -- clave del panel del influencer (64 caracteres)
  active     boolean not null default true,
  note       text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.influencer_visits (
  id       bigint generated always as identity primary key,
  link_id  uuid not null references public.influencer_links(id) on delete cascade,
  at       timestamptz not null default now(),
  medium   text not null default '',
  campaign text not null default '',
  path     text not null default '/'
);
create index if not exists influencer_visits_link_idx on public.influencer_visits (link_id, at desc);

alter table public.influencer_links  enable row level security;
alter table public.influencer_visits enable row level security;
revoke all on public.influencer_links, public.influencer_visits from anon, authenticated;

-- Los enlaces los gestiona solo el Admin desde el panel.
drop policy if exists influencer_links_admin on public.influencer_links;
create policy influencer_links_admin on public.influencer_links for all to authenticated using (public.can_manage_team()) with check (public.can_manage_team());
grant select, insert, update, delete on public.influencer_links to authenticated;

-- ─── La web cuenta una visita ───
create or replace function public.utm_track(p_source text, p_medium text, p_campaign text, p_path text) returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_path text := coalesce(nullif(btrim(p_path), ''), '/');
begin
  select id into v_id from public.influencer_links where utm_source = lower(left(btrim(coalesce(p_source, '')), 40)) and active;
  if v_id is null then return; end if;
  -- Freno sencillo contra relleno: como mucho 120 visitas por minuto y enlace.
  if (select count(*) from public.influencer_visits where link_id = v_id and at > now() - interval '1 minute') >= 120 then return; end if;
  if left(v_path, 1) <> '/' then v_path := '/'; end if;
  insert into public.influencer_visits (link_id, medium, campaign, path)
  values (v_id, left(regexp_replace(lower(coalesce(p_medium, '')), '[^a-z0-9_ -]', '', 'g'), 40), left(regexp_replace(lower(coalesce(p_campaign, '')), '[^a-z0-9_ -]', '', 'g'), 60), left(v_path, 80));
end $$;
revoke all on function public.utm_track(text, text, text, text) from public;
grant execute on function public.utm_track(text, text, text, text) to anon, authenticated;

-- ─── Panel del influencer (con su clave) ───
create or replace function public.influencer_stats(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare l public.influencer_links; v_today date := (now() at time zone 'Europe/Madrid')::date; v jsonb;
begin
  if p_token is null or length(p_token) < 40 then return null; end if;
  select * into l from public.influencer_links where token = p_token and active;
  if l.id is null then return null; end if;
  select jsonb_build_object(
    'name', l.name,
    'since', l.created_at,
    'total', (select count(*) from public.influencer_visits where link_id = l.id),
    'today', (select count(*) from public.influencer_visits where link_id = l.id and (at at time zone 'Europe/Madrid')::date = v_today),
    'last7', (select count(*) from public.influencer_visits where link_id = l.id and (at at time zone 'Europe/Madrid')::date > v_today - 7),
    'last30', (select count(*) from public.influencer_visits where link_id = l.id and (at at time zone 'Europe/Madrid')::date > v_today - 30),
    'last_visit', (select max(at) from public.influencer_visits where link_id = l.id),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', g.d, 'n', coalesce(c.n, 0)) order by g.d), '[]'::jsonb)
             from (select v_today - 29 + i as d from generate_series(0, 29) as i) g
             left join (select (at at time zone 'Europe/Madrid')::date as d, count(*) as n from public.influencer_visits where link_id = l.id group by 1) c on c.d = g.d),
    'pages', (select coalesce(jsonb_agg(jsonb_build_object('path', x.path, 'n', x.n) order by x.n desc), '[]'::jsonb)
              from (select path, count(*) as n from public.influencer_visits where link_id = l.id group by path order by n desc limit 6) x),
    'campaigns', (select coalesce(jsonb_agg(jsonb_build_object('campaign', x.campaign, 'n', x.n) order by x.n desc), '[]'::jsonb)
                  from (select campaign, count(*) as n from public.influencer_visits where link_id = l.id and campaign <> '' group by campaign order by n desc limit 6) x)
  ) into v;
  return v;
end $$;
revoke all on function public.influencer_stats(text) from public;
grant execute on function public.influencer_stats(text) to anon, authenticated;

-- ─── Resumen para el Admin (pestaña Influencers) ───
create or replace function public.influencer_overview() returns table (id uuid, name text, utm_source text, token text, active boolean, note text, created_at timestamptz,
  total bigint, today bigint, last7 bigint, last30 bigint, last_visit timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare v_today date := (now() at time zone 'Europe/Madrid')::date;
begin
  if not public.can_manage_team() then raise exception 'forbidden'; end if;
  return query
    select l.id, l.name, l.utm_source, l.token, l.active, l.note, l.created_at,
      count(v.id), count(v.id) filter (where (v.at at time zone 'Europe/Madrid')::date = v_today),
      count(v.id) filter (where (v.at at time zone 'Europe/Madrid')::date > v_today - 7),
      count(v.id) filter (where (v.at at time zone 'Europe/Madrid')::date > v_today - 30), max(v.at)
    from public.influencer_links l left join public.influencer_visits v on v.link_id = l.id
    group by l.id order by l.created_at desc;
end $$;
revoke all on function public.influencer_overview() from public, anon;
grant execute on function public.influencer_overview() to authenticated;
