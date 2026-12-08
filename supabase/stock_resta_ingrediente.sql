-- Un escandallo puede restar un ingrediente (cantidad negativa): p. ej. el extra de Red Bull lleva 1 Red Bull y −1 botellín de refresco.
-- Al vender, el −1 devuelve ese botellín al stock (el cubata ya había descontado uno), de modo que el consumo neto es el correcto.
alter table public.stock_recipe_lines drop constraint if exists stock_recipe_lines_qty_check;
alter table public.stock_recipe_lines add constraint stock_recipe_lines_qty_check check (qty <> 0);
