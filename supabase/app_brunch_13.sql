-- ROCE · App de pedidos: la comida de brunch se pide hasta las 13:00 (antes 12:30). Se puede ejecutar más de una vez.
update public.app_menu_items set to_min = 780 where to_min = 750;
select cat, count(*) as platos, array_agg(distinct to_min) as hasta
  from public.app_menu_items where to_min is not null group by cat order by cat;
