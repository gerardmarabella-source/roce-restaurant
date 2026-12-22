-- Grupos de más de 6 personas (7 o más): la mesa se ocupa 3 horas en total, en los tres turnos.
-- Usa el ajuste que ya existe («Grupos grandes desde» + «Tiempo extra»): extra = 180 − duración normal del turno.
-- Solo afecta a reservas nuevas; las ya hechas no cambian. Se puede cambiar luego en RoceCover → Configuración → Turnos.
update public.dining_services
   set big_party_from = 7,
       big_party_extra_min = greatest(0, 180 - duration_min);
