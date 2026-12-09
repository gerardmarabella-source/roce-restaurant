-- ROCE · Listas de invitados: evitar que una persona pise los cambios de otra.
-- Cada guardado sube la «versión» de la lista; el enlace manda la versión que vio al abrirla y, si otra persona la cambió
-- mientras tanto, el guardado se rechaza (list_changed) y la página recarga la lista sin perder lo que acabas de escribir.
-- Se puede ejecutar más de una vez. Compatible con páginas antiguas (sin versión se guarda como antes).
alter table public.guest_lists add column if not exists rev integer not null default 0;

create or replace function public.guest_list_get(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare l public.guest_lists%rowtype; ev public.events%rowtype; names jsonb; guests jsonb;
begin
  select * into l from public.guest_lists where token = p_token;
  if not found then return null; end if;
  select * into ev from public.events where id = l.event_id;
  select coalesce(jsonb_agg(e.name order by e.created_at), '[]'::jsonb),
         coalesce(jsonb_agg(jsonb_build_object('name', e.name, 'email', e.email, 'dni', e.dni) order by e.created_at), '[]'::jsonb)
    into names, guests from public.guest_list_entries e where e.list_id = l.id;
  return jsonb_build_object(
    'rev', l.rev, 'label', l.label, 'note', l.note, 'max_people', l.max_people, 'closes_at', l.closes_at,
    'closed', (l.closed or l.validated_at is not null or l.closes_at <= now() or ev.starts_at + (ev.duration_h * interval '1 hour') <= now()),
    'validated', (l.validated_at is not null),
    'host_name', l.host_name, 'host_contact', l.host_contact, 'names', names, 'guests', guests,
    'event', jsonb_build_object('title_es', ev.title_es, 'title_en', ev.title_en, 'env', ev.env, 'starts_at', ev.starts_at,
                                'duration_h', ev.duration_h, 'place_es', ev.place_es, 'place_en', ev.place_en, 'image_url', ev.image_url));
end;
$$;


drop function if exists public.guest_list_save(text, text, text, jsonb);
create or replace function public.guest_list_save(p_token text, p_host_name text, p_host_contact text, p_guests jsonb, p_rev integer default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  l public.guest_lists%rowtype; ev public.events%rowtype;
  v_names text[]; v_emails text[]; v_dnis text[];
  kept integer; added integer; final_n integer;
begin
  select * into l from public.guest_lists where token = p_token for update;
  if not found then raise exception 'list_not_found'; end if;
  select * into ev from public.events where id = l.event_id for update;
  if l.closed or l.validated_at is not null or l.closes_at <= now() or ev.starts_at + (ev.duration_h * interval '1 hour') <= now() then raise exception 'list_closed'; end if;
  -- Quien guarda con una versión antigua de la lista (otra persona la cambió después de abrirla) no pisa lo de los demás.
  if p_rev is not null and p_rev <> l.rev then raise exception 'list_changed'; end if;
  if length(trim(coalesce(p_host_name, ''))) < 2 or length(trim(coalesce(p_host_contact, ''))) < 5 then raise exception 'bad_data'; end if;
  if p_guests is null or jsonb_typeof(p_guests) <> 'array' then raise exception 'bad_data'; end if;

  -- Invitados limpios, sin repetidos (sin distinguir mayúsculas) y en el orden en que llegaron.
  select coalesce(array_agg(nm order by pos), '{}'), coalesce(array_agg(em order by pos), '{}'), coalesce(array_agg(dn order by pos), '{}')
    into v_names, v_emails, v_dnis
  from (
    select distinct on (lower(nm)) nm, em, dn, pos from (
      select left(trim(coalesce(x ->> 'name', '')), 80) as nm,
             lower(left(trim(coalesce(x ->> 'email', '')), 120)) as em,
             upper(regexp_replace(coalesce(x ->> 'dni', ''), '[\s.\-]', '', 'g')) as dn,
             ord as pos
      from jsonb_array_elements(p_guests) with ordinality as t(x, ord)
    ) s where length(nm) >= 2
    order by lower(nm), pos
  ) d;
  if exists (select 1 from unnest(v_emails) e where e !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$')
     or exists (select 1 from unnest(v_dnis) d2 where d2 <> '' and d2 !~ '^[A-Z0-9]{5,20}$') then raise exception 'bad_data'; end if;

  delete from public.guest_list_entries where list_id = l.id and not checked_in and lower(name) <> all (select lower(c) from unnest(v_names) c);
  select count(*) into kept from public.guest_list_entries where list_id = l.id;
  select count(*) into added from unnest(v_names) c where lower(c) not in (select lower(name) from public.guest_list_entries where list_id = l.id);
  final_n := kept + added;
  if final_n > l.max_people then raise exception 'too_many'; end if;
  if added > 0 and public.event_taken(ev.id) + added > ev.capacity then raise exception 'sold_out'; end if;

  insert into public.guest_list_entries (list_id, name, email, dni)
  select l.id, n.nm, n.em, n.dn from unnest(v_names, v_emails, v_dnis) as n(nm, em, dn)
  where lower(n.nm) not in (select lower(name) from public.guest_list_entries where list_id = l.id);
  update public.guest_list_entries ge set email = n.em, dni = n.dn
  from unnest(v_names, v_emails, v_dnis) as n(nm, em, dn)
  where ge.list_id = l.id and lower(ge.name) = lower(n.nm) and ge.emailed_at is null;
  update public.guest_lists set host_name = left(trim(p_host_name), 80), host_contact = left(trim(p_host_contact), 120), rev = rev + 1 where id = l.id;
  return jsonb_build_object('ok', true, 'count', final_n, 'rev', l.rev + 1);
end;
$$;

revoke all on function public.guest_list_get(text) from public;
grant execute on function public.guest_list_get(text) to anon, authenticated;
revoke all on function public.guest_list_save(text, text, text, jsonb, integer) from public;
grant execute on function public.guest_list_save(text, text, text, jsonb, integer) to anon, authenticated;
