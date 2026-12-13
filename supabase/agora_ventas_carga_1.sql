-- Carga puntual aprobada el 13-12-2026: escandallos que faltaban y ventas del 11 al 13 de diciembre.
-- Las ventas salen de «Análisis de Ventas» de Ágora (su API estaba desactivada). Se puede repetir sin duplicar.

-- 1) Platos que ya tenían escandallo sin enlazar
update public.stock_recipes r set agora_id = p.id::text
from (values
  ('Puerro a la brasa%', 'PUERRO A LA BRASA'), ('Langostino a la brasa%', 'LANGOSTINO A LA BRASA'), ('Vieiras a la brasa%', 'VIEIRAS A LA BRASA'),
  ('Tartaleta de setas%', 'TARTALETA DE SETAS'), ('Bacalao a la brasa%', 'BACALAO A LA BRASA'), ('Pluma ibérica%', 'PLUMA IBERICA'),
  ('Milhojas crujiente de patata%', 'MILHOJAS DE PATATAS SETAS Y TRUFA')) v(receta, producto)
join public.stock_agora_products p on p.name = v.producto and p.active
where r.name like v.receta and r.agora_id = '';

-- 2) Aguas y Rippa Dorii: productos nuevos (sin precio hasta que entre el primer albarán)
insert into public.stock_items (name, category, unit, location)
select v.* from (values ('Solán de Cabras 0,5 L', 'Refrescos', 'ud', 'barra'), ('Solán de Cabras con gas 0,5 L', 'Refrescos', 'ud', 'barra'),
  ('Rippa Dorii verdejo', 'Vinos', 'ud', 'almacen')) v(name, category, unit, location)
where not exists (select 1 from public.stock_items i where i.name = v.name);

-- 3) Escandallos: aguas, vino y cafés (espresso y cortado 9 g, doble 18 g, cortado 40 ml de leche, latte 200 ml)
do $$
declare p record; l record; v_id uuid;
begin
  for p in select id, name, price_cents from public.stock_agora_products
           where active and name in ('SOLAN DE CABRAS 0,5 L', 'SOLAN DE CABRAS CON GAS 0,5 L', 'COPA RIPPA DORRI', 'RIPPA DORII',
                                     'ESPRESSO', 'CORTADO', 'DOUBLE ESPRESSO', 'LATTE', 'DESCAFEINADO') loop
    continue when exists (select 1 from public.stock_recipes r where r.agora_id = p.id::text);
    insert into public.stock_recipes (name, agora_id, price_cents) values (p.name, p.id::text, p.price_cents) returning id into v_id;
    for l in select * from (values
      ('SOLAN DE CABRAS 0,5 L', 'Solán de Cabras 0,5 L', 1::numeric), ('SOLAN DE CABRAS CON GAS 0,5 L', 'Solán de Cabras con gas 0,5 L', 1),
      ('COPA RIPPA DORRI', 'Rippa Dorii verdejo', 0.13), ('RIPPA DORII', 'Rippa Dorii verdejo', 1),
      ('ESPRESSO', 'Café tostado Santa Monica%', 0.009), ('CORTADO', 'Café tostado Santa Monica%', 0.009), ('CORTADO', 'Leche entera', 0.04),
      ('DOUBLE ESPRESSO', 'Café tostado Santa Monica%', 0.018), ('LATTE', 'Café tostado Santa Monica%', 0.009), ('LATTE', 'Leche entera', 0.2),
      ('DESCAFEINADO', 'Café tostado Dominum descafeinado%', 0.009), ('DESCAFEINADO', 'Café tostado Santa Monica%', -0.009)
    ) v(producto, item, qty) where v.producto = p.name loop
      insert into public.stock_recipe_lines (recipe_id, item_id, qty)
      select v_id, i.id, l.qty from public.stock_items i where i.name like l.item order by i.created_at limit 1;
    end loop;
  end loop;
end $$;

-- 4) Ventas del 11, 12 y 13 (701,2 unidades en Ágora; sin los refrescos que son el mixer de una copa)
insert into public.stock_agora_lines (doc, line, day, sold_at, product_id, name, format, qty)
select 'WEB-2026-12-' || v.d, v.n, make_date(2026, 12, v.d),
       (case when v.d = 13 then timestamp '2026-12-13 23:00' else make_date(2026, 12, v.d + 1) + time '02:30' end) at time zone 'Europe/Madrid',
       (select p.id from public.stock_agora_products p where p.name = v.prod order by p.active desc, p.id limit 1),
       v.prod, v.fmt, v.qty
from (values
  (1000,11,'MAHOU RESERVA','',6),
  (1001,11,'DOBLE MAHOU CLASICA','',77),
  (1000,12,'DOBLE MAHOU CLASICA','',33),
  (1000,13,'DOBLE MAHOU CLASICA','',4),
  (1002,11,'APEROL SPRITZ','',5),
  (1001,12,'APEROL SPRITZ','',2),
  (1003,11,'TANQUERAY','',1),
  (1002,12,'TANQUERAY','',11),
  (1004,11,'BARCELO','COPA BARCELO',1),
  (1005,11,'KAS NARANJA','',1),
  (1006,11,'BRUGAL','COPA BRUGAL',1),
  (1003,12,'BRUGAL','COPA BRUGAL',2),
  (1007,11,'DOBLE MAHOU MAESTRA','',10),
  (1004,12,'DOBLE MAHOU MAESTRA','',1),
  (1008,11,'CROQUETA DE LANGOSTINO AL CARBON','',14),
  (1005,12,'CROQUETA DE LANGOSTINO AL CARBON','',19),
  (1001,13,'CROQUETA DE LANGOSTINO AL CARBON','',4),
  (1009,11,'PULPO AL CARBON','',2),
  (1006,12,'PULPO AL CARBON','',4),
  (1010,11,'PUERRO CON QUESO AZUL','',1),
  (1007,12,'PUERRO CON QUESO AZUL','',1),
  (1002,13,'PUERRO CON QUESO AZUL','',2),
  (1011,11,'DIVINA CLEMENTIA TINTO','',9),
  (1012,11,'TOMAHAWK','',1.2),
  (1008,12,'TOMAHAWK','',1),
  (1003,13,'TOMAHAWK','',1),
  (1013,11,'LAS CABAÑUELAS','',1),
  (1014,11,'DOBLE RADLER','',3),
  (1015,11,'SOLAN DE CABRAS 0,5 L','',26),
  (1009,12,'SOLAN DE CABRAS 0,5 L','',23),
  (1004,13,'SOLAN DE CABRAS 0,5 L','',1),
  (1016,11,'SOLAN DE CABRAS CON GAS 0,5 L','',6),
  (1010,12,'SOLAN DE CABRAS CON GAS 0,5 L','',1),
  (1017,11,'COPA RIPPA DORRI','',1),
  (1011,12,'COPA RIPPA DORRI','',2),
  (1018,11,'MENU 30€','',23),
  (1012,12,'MENU 30€','',4),
  (1019,11,'PORN STAR MARTINI','',1),
  (1020,11,'CROQUETA PEKIN','',10),
  (1013,12,'CROQUETA PEKIN','',40),
  (1005,13,'CROQUETA PEKIN','',4),
  (1021,11,'POLLO BRASEADO','',2),
  (1014,12,'POLLO BRASEADO','',4),
  (1006,13,'POLLO BRASEADO','',2),
  (1022,11,'TARTA QUESO CREMOSA','',5),
  (1015,12,'TARTA QUESO CREMOSA','',6),
  (1007,13,'TARTA QUESO CREMOSA','',1),
  (1023,11,'SALMON MISO','',3),
  (1016,12,'SALMON MISO','',2),
  (1024,11,'FLAN CASERO DE TURRON','',1),
  (1017,12,'FLAN CASERO DE TURRON','',6),
  (1008,13,'FLAN CASERO DE TURRON','',1),
  (1025,11,'PALOMA','',4),
  (1018,12,'PALOMA','',4),
  (1026,11,'CHAI CHAI CHA','',1),
  (1027,11,'TONICA','',1),
  (1028,11,'MAHOU 5 ESTRELLAS','',2),
  (1019,12,'MAHOU 5 ESTRELLAS','',13),
  (1009,13,'MAHOU 5 ESTRELLAS','',1),
  (1029,11,'MARGARITA','',2),
  (1030,11,'VIÑA ZORZAL','',2),
  (1020,12,'VIÑA ZORZAL','',1),
  (1010,13,'VIÑA ZORZAL','',2),
  (1031,11,'DON JULIO BLANCO','',7),
  (1032,11,'BEEFEATER','',5),
  (1033,11,'CROQUETA BOLETUS SALVAJE','',9),
  (1034,11,'BURGER ROCE','',1),
  (1021,12,'BURGER ROCE','',6),
  (1011,13,'BURGER ROCE','',1),
  (1035,11,'SANDWICH DE TERNERA BLACK ANGUS','',1),
  (1022,12,'SANDWICH DE TERNERA BLACK ANGUS','',14),
  (1036,11,'ALCACHOFA CRUJIENTE','',5),
  (1023,12,'ALCACHOFA CRUJIENTE','',6),
  (1037,11,'MARTINI ROSSO','',2),
  (1038,11,'MARTINI FIERO','',1),
  (1039,11,'ENTRECOT MADURADO','',3),
  (1024,12,'ENTRECOT MADURADO','',6),
  (1040,11,'COPA DIVINA CLEMENTIA','',1),
  (1025,12,'COPA DIVINA CLEMENTIA','',3),
  (1041,11,'MANZANA ASADA','',1),
  (1012,13,'MANZANA ASADA','',1),
  (1042,11,'PATATAS ARTESANAS','',3),
  (1026,12,'PATATAS ARTESANAS','',6),
  (1043,11,'SOLOMILLO DE VACUNO','',2),
  (1027,12,'SOLOMILLO DE VACUNO','',4),
  (1044,11,'ROGER DE FLOR BRUT NATURE','',1),
  (1045,11,'COPA CASAGRANDE','',4),
  (1028,12,'COPA CASAGRANDE','',1),
  (1046,11,'MAHOU 0,0 TOSTADA','',2),
  (1029,12,'MAHOU 0,0 TOSTADA','',2),
  (1047,11,'MENU DE CELEBRACIÓN','',29),
  (1048,11,'PAN AOVE','',2),
  (1030,12,'PAN AOVE','',4),
  (1049,11,'COPA BREZO BLANCO','',2),
  (1050,11,'PEPSI MAX','',1),
  (1031,12,'PEPSI MAX','',3),
  (1013,13,'PEPSI MAX','',1),
  (1051,11,'BONIATO A LA BRASA','',1),
  (1052,11,'PAN PAYES DE CURRY CON MANTEQUILLA','',1),
  (1032,12,'PAN PAYES DE CURRY CON MANTEQUILLA','',1),
  (1033,12,'BROWNIE CHOCOLATE Y NUECES','',2),
  (1014,13,'BROWNIE CHOCOLATE Y NUECES','',1),
  (1053,11,'CORTADO','',3),
  (1034,12,'CORTADO','',5),
  (1035,12,'LATTE','',1),
  (1054,11,'ESPRESSO MARTINI','',9),
  (1015,13,'ESPRESSO MARTINI','',8),
  (1055,11,'TINTO DE VERANO','',1),
  (1056,11,'ALHAMBRA RESERVA 1925','',1),
  (1036,12,'ALHAMBRA RESERVA 1925','',2),
  (1057,11,'TOKAJI','',1),
  (1058,11,'ESPRESSO','',1),
  (1059,11,'TANQUERAY Nº TEN','',2),
  (1060,11,'PUERTO DE INDIAS FRESA','',1),
  (1061,11,'BULLDOG','',2),
  (1037,12,'GIN MARE','',1),
  (1038,12,'BURRATA ROCHER','',6),
  (1039,12,'TARTAR DE ATUN ROJO','',3),
  (1040,12,'PATATAS ROTAS CRUJIENTES','',2),
  (1016,13,'PATATAS ROTAS CRUJIENTES','',2),
  (1041,12,'ESPARRAGOS PARMESANO','',2),
  (1042,12,'ALHAMBRA RESERVA ROJA','',1),
  (1043,12,'BOMBAY SAPPHIRE','',3),
  (1044,12,'ANDRE CLOUET GRANDE RESERVE BLANC DE NOIRS','',2),
  (1045,12,'LARIOS 12','',7),
  (1046,12,'PIQUILLOS CARAMELIZADOS','',1),
  (1047,12,'NORDES','',2),
  (1048,12,'ZACAPA','COPA ZACAPA',1),
  (1049,12,'ENSALADA ROCE','',1),
  (1050,12,'MAHOU SIN GLUTEN','',1),
  (1051,12,'BASIL INSTINCT','',1),
  (1052,12,'DOUBLE ESPRESSO','',1),
  (1053,12,'ABSOLUT','COPA ABSOLUT',2),
  (1054,12,'NEGRITA','COPA NEGRITA',1),
  (1055,12,'JAGERMEISTER','',7),
  (1056,12,'JW RED LABEL','COPA JW RED LABEL',2),
  (1057,12,'TEQUILA DE FRESA','',7),
  (1058,12,'PEPSI','',1),
  (1059,12,'PUERTO DE INDIAS MELON','',1),
  (1017,13,'LUBINA A LA BRASA','',1),
  (1018,13,'TORRIJA CON CREMA PISTACHO','',1),
  (1019,13,'MILHOJAS ROCE','',1),
  (1020,13,'CLOS LOJEN','',1),
  (1021,13,'CONSUMO','',1),
  (1062,11,'DESCAFEINADO','',1),
  (1060,12,'VEGETAL BARISTA','',1),
  (1061,12,'EXTRA RED BULL','',2)
) v(n, d, prod, fmt, qty)
on conflict (doc, line) do nothing;

select public.stock_agora_apply();
