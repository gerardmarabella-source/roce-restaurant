-- Nueva ubicación de producto: «Planta 1».
alter table public.stock_items drop constraint if exists stock_items_location_check;
alter table public.stock_items add constraint stock_items_location_check check (location in ('almacen', 'camara', 'cocina', 'barra', 'planta1'));
