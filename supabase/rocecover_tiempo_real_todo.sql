-- ROCE · Panel en directo en TODAS las pantallas. Se puede ejecutar más de una vez.
-- Completa rocecover_tiempo_real.sql: añade a la publicación «supabase_realtime» el resto de tablas que usa el panel
-- (lista de espera, cuentas, notas de clientes, ajustes de mesas, eventos, reservas de eventos, listas de invitados y equipo),
-- para que admin/directo.js las reciba al instante y cada pantalla se actualice sola, sin recargar.
-- Los permisos no cambian: Realtime aplica las políticas de seguridad (RLS) de cada tabla al avisar, así que solo recibe un cambio
-- quien ya puede leer esa fila; todas estas tablas tienen RLS activado. Si alguna tabla aún no existe en tu proyecto, se salta.
-- Si no ejecutas este archivo no se rompe nada: esas pantallas siguen refrescándose por consulta periódica.
do $$
declare t text;
begin
  foreach t in array array[
    'dining_waitlist', 'dining_accounts', 'dining_account_moves', 'dining_customer_notes', 'dining_closures', 'dining_openings',
    'dining_tables', 'dining_zones', 'dining_services', 'dining_tags', 'dining_prescribers', 'dining_settings',
    'events', 'bookings', 'invoices', 'guest_lists', 'guest_list_entries', 'admins'
  ] loop
    if to_regclass('public.' || t) is not null
       and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
