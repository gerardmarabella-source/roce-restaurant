-- Los objetivos de margen y las alertas de precio solo los puede cambiar la administración (admins.role = 'admin').
-- El resto de ajustes de Trastienda (stock_settings) siguen como antes. La consola SQL / funciones del servidor no se ven afectadas.
create or replace function public.stock_settings_admin_only() returns trigger
language plpgsql security invoker set search_path = public as $$
declare k text := coalesce(case when tg_op = 'DELETE' then old.key else new.key end, '');
        k0 text := case when tg_op = 'UPDATE' then old.key else k end;
begin
  if current_user <> 'authenticated' then return coalesce(new, old); end if;   -- solo se controla a las personas que entran por el panel
  if (k in ('target_margin', 'margin_targets', 'price_alert_pct', 'margin_drop_pts', 'margin_window')
      or k0 in ('target_margin', 'margin_targets', 'price_alert_pct', 'margin_drop_pts', 'margin_window'))
     and not public.is_admin() then
    raise exception 'Solo la administración puede cambiar los objetivos de margen.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists stock_settings_admin_only on public.stock_settings;
create trigger stock_settings_admin_only before insert or update or delete on public.stock_settings
  for each row execute function public.stock_settings_admin_only();
