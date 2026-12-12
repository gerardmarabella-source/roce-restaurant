-- Cenas en la sala de la planta baja (donde luego hay fiesta) o en el salón de la planta 1.
-- Hasta ahora la web solo ofrecía las cenas en la planta alta. Esto abre también la planta baja SOLO para la cena
-- (turno «night»), con la misma garantía de tarjeta que la planta alta, y mantiene la cafetería («day») sin reservas por la web.
-- La web enseña un selector «Dónde quieres cenar» cuando hay las dos opciones. Ejecutar UNA vez en Supabase → SQL Editor. Es seguro repetirlo.
do $$
declare a public.dining_zones%rowtype;
begin
  select * into a from public.dining_zones where id = 'alta';
  if not found then raise exception 'No encuentro la zona alta'; end if;
  -- La planta baja se abre con las mismas condiciones de pago que la alta.
  update public.dining_zones set active = true, payment_mode = a.payment_mode, deposit_cents = a.deposit_cents,
         deposit_per_person = a.deposit_per_person, free_cancel_hours = a.free_cancel_hours, sort = a.sort + 1
   where id = 'baja';
  -- La cena se puede reservar en las dos plantas; la comida sigue solo en la alta.
  update public.dining_services set zone_ids = array['alta', 'baja'] where id = 'night';
  -- La cafetería (turno «day», planta baja) NO se reserva por la web: se cierra para siempre solo ese turno en esa zona.
  -- (Si algún día se quiere abrir, basta con borrar este cierre en RoceCover → Configuración → Cierres.)
  if not exists (select 1 from public.dining_closures where service_id = 'day' and zone_id = 'baja' and date_from <= current_date and date_to >= date '2099-12-31') then
    insert into public.dining_closures (date_from, date_to, service_id, zone_id, note)
    values (date '2026-01-01', date '2099-12-31', 'day', 'baja', 'Cafetería: sin reservas de mesa por la web (la planta baja se abre solo para la cena)');
  end if;
end $$;
