-- ROCE · App de pedidos · «Horno» con su carta (bollería y salados de la carta «Boulangerie & Pâtisserie»). Se puede ejecutar más de una vez.
-- Los precios de aquí son los de la carta impresa; en cuanto un producto se enlaza con Ágora (la función agora-sync lo hace sola por el nombre), manda Ágora.
-- Disponibles todo el horario de la app (9:00-20:00): sin hora límite. Hay que ejecutarlo ANTES de publicar la app, porque el servidor solo acepta productos que estén aquí.
insert into public.app_menu_items (key, cat, name, price_cents, station, extras, variants, from_min, to_min, sort) values
  ('Horno|Cookie de avena y pasas', 'Horno', 'Cookie de avena y pasas', 320, 'kitchen', '[]'::jsonb, '[]'::jsonb, null, null, 201),
  ('Horno|Cookie de chocolate negro, AOVE y chispas de chocolate blanco', 'Horno', 'Cookie de chocolate negro, AOVE y chispas de chocolate blanco', 320, 'kitchen', '[]'::jsonb, '[]'::jsonb, null, null, 202),
  ('Horno|Croissant de mantequilla', 'Horno', 'Croissant de mantequilla', 290, 'kitchen', '[]'::jsonb, '[]'::jsonb, null, null, 203),
  ('Horno|Pan de chocolate', 'Horno', 'Pan de chocolate', 320, 'kitchen', '[]'::jsonb, '[]'::jsonb, null, null, 204),
  ('Horno|Mini pizza margarita', 'Horno', 'Mini pizza margarita', 350, 'kitchen', '[]'::jsonb, '[]'::jsonb, null, null, 205),
  ('Horno|Empanadilla integral de espinacas y mozzarella', 'Horno', 'Empanadilla integral de espinacas y mozzarella', 420, 'kitchen', '[]'::jsonb, '[]'::jsonb, null, null, 206),
  ('Horno|Empanadilla de atún y tomate', 'Horno', 'Empanadilla de atún y tomate', 420, 'kitchen', '[]'::jsonb, '[]'::jsonb, null, null, 207)
on conflict (key) do update set cat = excluded.cat, name = excluded.name, station = excluded.station, sort = excluded.sort;
