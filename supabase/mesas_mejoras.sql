-- ROCE · Mejoras de RoceCover (lista del equipo). Se puede ejecutar más de una vez.

-- 1) Reservas anuladas por el restaurante: se marcan aparte y no cuentan como anulación del cliente.
alter table public.table_bookings add column if not exists cancelled_by text not null default '';

do $$
declare d text;
begin
  select pg_get_functiondef('public.dining_crm()'::regprocedure) into d;
  if position('cancelled_by' in d) = 0 then
    if position($a$where t.status = 'cancelled')$a$ in d) = 0 then raise exception 'dining_crm ha cambiado: revisar este script'; end if;
    execute replace(d, $a$where t.status = 'cancelled')$a$, $b$where t.status = 'cancelled' and t.cancelled_by <> 'restaurant')$b$);
  end if;
end $$;

-- 2) Última hora reservable: comida a las 15:30 y cena a las 22:30 (se cambia en RoceCover → Configuración).
update public.dining_services set last_min = 930  where id = 'night-lunch';
update public.dining_services set last_min = 1350 where id = 'night';
