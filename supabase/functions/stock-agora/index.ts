// «Compras y almacén» ← Ágora: copia las FAMILIAS y los PRODUCTOS que ya existen en el TPV a las tablas
// stock_agora_families y stock_agora_products, para saber qué se vende y poder colgarle un escandallo a cada producto.
// Solo LEE de Ágora (export-master); nunca escribe en él. Ágora manda: cada sincronización deja el catálogo como está en el TPV
// y marca como inactivos los productos que ya no existen.
// Solo responde a quien tenga el permiso `stock_edit`.
// Secretos (los mismos que agora-sync): AGORA_API_TOKEN y, opcional, AGORA_URL (por defecto https://roce.tpvvalencia.es).
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const cents = (p: any): number => {
  const pr = (p?.Prices ?? []).find((x: any) => x.PriceListId === 1) ?? (p?.Prices ?? [])[0];
  return Math.round(Number(pr?.MainPrice ?? 0) * 100);
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: ok } = await caller.rpc('has_tab', { t: 'stock_edit' });
  if (ok !== true) return json({ error: 'forbidden' }, 403);

  const token = (Deno.env.get('AGORA_API_TOKEN') ?? '').replace(/^\s*API\s*:\s*/i, '').trim();
  if (!token) return json({ error: 'not_configured' }, 503);
  const base = (Deno.env.get('AGORA_URL') ?? 'https://roce.tpvvalencia.es').replace(/\/+$/, '');

  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  // Dos pulsaciones seguidas no deben cargar dos veces al TPV.
  const { data: last } = await db.from('stock_settings').select('value').eq('key', 'agora_synced_at').maybeSingle();
  if (last?.value && Date.now() - new Date(String(last.value)).getTime() < 15_000) {
    const [f, p] = await Promise.all([db.from('stock_agora_families').select('id', { count: 'exact', head: true }), db.from('stock_agora_products').select('id', { count: 'exact', head: true }).eq('active', true)]);
    return json({ ok: true, cached: true, families: f.count ?? 0, products: p.count ?? 0 });
  }

  let master: any;
  try {
    const r = await fetch(`${base}/api/export-master/?filter=Products,Families,Vats`, { headers: { 'Api-Token': token }, signal: AbortSignal.timeout(25_000) });
    if (!r.ok) return json({ error: 'agora_unreachable', status: r.status }, 502);
    master = await r.json();
  } catch (e) {
    console.error('agora', String(e));
    return json({ error: 'agora_unreachable' }, 502);
  }

  const started = new Date().toISOString();
  const vats = new Map<number, number>((master.Vats ?? []).map((v: any): [number, number] => [v.Id, Number(v.VatRate)]));
  const families = (master.Families ?? []).filter((f: any) => !f.DeletionDate).map((f: any) => ({ id: f.Id, name: String(f.Name ?? ''), synced_at: started }));
  const products = (master.Products ?? []).filter((p: any) => !p.DeletionDate).map((p: any) => ({
    id: p.Id, name: String(p.Name ?? ''), family_id: p.FamilyId ?? null, price_cents: cents(p), vat_rate: vats.get(p.VatId) ?? null, active: true, synced_at: started,
    formats: (p.AdditionalSaleFormats ?? []).filter((f: any) => !f.DeletionDate).map((f: any) => ({ id: f.Id, name: String(f.Name ?? ''), ratio: Number(f.Ratio ?? 1), price_cents: cents(f) })),
  }));
  if (!products.length) return json({ error: 'empty_catalog' }, 502);   // no se desactiva todo por un fallo de lectura

  for (let i = 0; i < families.length; i += 500) {
    const { error } = await db.from('stock_agora_families').upsert(families.slice(i, i + 500));
    if (error) return json({ error: 'db', detail: error.message }, 500);
  }
  for (let i = 0; i < products.length; i += 500) {
    const { error } = await db.from('stock_agora_products').upsert(products.slice(i, i + 500));
    if (error) return json({ error: 'db', detail: error.message }, 500);
  }
  await db.from('stock_agora_products').update({ active: false }).lt('synced_at', started);
  await db.from('stock_agora_families').delete().lt('synced_at', started);
  await db.from('stock_settings').upsert({ key: 'agora_synced_at', value: started });
  return json({ ok: true, families: families.length, products: products.length });
});
