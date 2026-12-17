-- ROCE · Listas de invitados: cada persona se apunta sola con su nombre y su email.
-- Antes, quien abría el enlace rellenaba la lista entera (sus datos y los de sus invitados). Ahora el enlace se puede
-- compartir con quien sea: cada persona pone su nombre y su email y queda añadida a la lista, sin tocar a las demás.
-- Ejecutar UNA vez en el SQL editor de Supabase (después de schema.sql y lista_version.sql). Se puede repetir.
--
--  · guest_list_join  : añade UNA persona a la lista (si el email ya estaba, no se duplica). Respeta el cierre de la lista,
--                       el máximo de personas de la lista y el aforo del evento.
--  · guest_list_get   : ya no devuelve los nombres ni los emails de quienes están apuntados (el enlace es público), solo
--                       cuántas personas hay.
--  · guest_list_save  : el guardado antiguo (sustituía la lista entera) deja de estar abierto al público: una página
--                       antigua que siguiera abierta podría borrar a quienes se han apuntado después.
--  El panel sigue viendo y editando todo directamente sobre las tablas, como hasta ahora. La entrada con QR sale por
--  email cuando se cierra la lista, igual que antes.

create or replace function public.guest_list_get(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare l public.guest_lists%rowtype; ev public.events%rowtype; n integer;
begin
  select * into l from public.guest_lists where token = p_token;
  if not found then return null; end if;
  select * into ev from public.events where id = l.event_id;
  select count(*) into n from public.guest_list_entries e where e.list_id = l.id;
  return jsonb_build_object(
    'rev', l.rev, 'label', l.label, 'note', l.note, 'max_people', l.max_people, 'closes_at', l.closes_at, 'count', n,
    'closed', (l.closed or l.validated_at is not null or l.closes_at <= now() or ev.starts_at + (ev.duration_h * interval '1 hour') <= now()),
    'validated', (l.validated_at is not null),
    'host_name', '', 'host_contact', '', 'names', '[]'::jsonb, 'guests', '[]'::jsonb,
    'event', jsonb_build_object('title_es', ev.title_es, 'title_en', ev.title_en, 'env', ev.env, 'starts_at', ev.starts_at,
                                'duration_h', ev.duration_h, 'place_es', ev.place_es, 'place_en', ev.place_en, 'image_url', ev.image_url));
end;
$$;

create or replace function public.guest_list_join(p_token text, p_name text, p_email text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  l public.guest_lists%rowtype; ev public.events%rowtype;
  v_name text := left(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), 80);
  v_email text := lower(left(trim(coalesce(p_email, '')), 120));
  v_id uuid; v_emailed timestamptz;
begin
  select * into l from public.guest_lists where token = p_token for update;
  if not found then raise exception 'list_not_found'; end if;
  select * into ev from public.events where id = l.event_id for update;
  if l.closed or l.validated_at is not null or l.closes_at <= now() or ev.starts_at + (ev.duration_h * interval '1 hour') <= now() then raise exception 'list_closed'; end if;
  if length(v_name) < 2 or v_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'bad_data'; end if;

  -- Mismo email: ya estaba apuntado/a. Solo se corrige el nombre si todavía no se le ha enviado la entrada.
  select id, emailed_at into v_id, v_emailed from public.guest_list_entries where list_id = l.id and lower(email) = v_email limit 1;
  if v_id is not null then
    if v_emailed is null then update public.guest_list_entries set name = v_name where id = v_id; end if;
    return jsonb_build_object('ok', true, 'already', true);
  end if;

  if (select count(*) from public.guest_list_entries where list_id = l.id) >= l.max_people then raise exception 'too_many'; end if;
  if public.event_taken(ev.id) + 1 > ev.capacity then raise exception 'sold_out'; end if;

  insert into public.guest_list_entries (list_id, name, email) values (l.id, v_name, v_email);
  update public.guest_lists set rev = rev + 1 where id = l.id;
  return jsonb_build_object('ok', true, 'already', false);
end;
$$;

revoke all on function public.guest_list_get(text) from public;
grant execute on function public.guest_list_get(text) to anon, authenticated;
revoke all on function public.guest_list_join(text, text, text) from public;
grant execute on function public.guest_list_join(text, text, text) to anon, authenticated;
revoke all on function public.guest_list_save(text, text, text, jsonb, integer) from public, anon, authenticated;
