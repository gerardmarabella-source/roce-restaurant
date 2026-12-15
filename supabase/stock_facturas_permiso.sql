-- ROCE · Permiso «Aprobar facturas» (stock_approve).
-- Hasta ahora aprobar y reabrir una factura de Trastienda solo podía hacerlo la administración. Ahora también quien tenga
-- el permiso stock_approve (se da desde Equipo → Permisos). Las administradoras siguen pudiendo siempre.
-- Cambia solo esas dos comprobaciones de stock_invoice_action y deja intacto el resto de la función. Se puede ejecutar más de una vez.
do $$
declare
  fn regprocedure := 'public.stock_invoice_action(uuid,text,uuid,uuid,text,jsonb)'::regprocedure;
  d text := pg_get_functiondef(fn);
  n text;
begin
  n := replace(d,
    'if not public.is_admin() then raise exception ''Solo la administración puede aprobar facturas.''',
    'if not (public.is_admin() or public.has_tab(''stock_approve'')) then raise exception ''Solo la administración o quien tenga el permiso de aprobar facturas puede aprobarlas.''');
  n := replace(n,
    'if not public.is_admin() then raise exception ''Solo la administración puede reabrir facturas.''',
    'if not (public.is_admin() or public.has_tab(''stock_approve'')) then raise exception ''Solo la administración o quien tenga el permiso de aprobar facturas puede reabrirlas.''');
  if n = d and position('stock_approve' in d) = 0 then
    raise exception 'stock_invoice_action no tiene el formato esperado: no se ha cambiado nada';
  end if;
  if n <> d then execute n; end if;
end $$;
