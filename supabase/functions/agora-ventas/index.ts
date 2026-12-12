// «Ventas» ← Ágora: lee del TPV las facturas, los cierres de caja y las propinas para las estadísticas de ventas, márgenes y propinas.
// SOLO LEE de Ágora (export): nunca escribe en él. Solo responde a quien tenga el permiso `sales` («Ventas (Ágora)» en Equipo).
// Acción {"action":"probe","day":"YYYY-MM-DD"}: mira qué datos ofrece el API de Ágora para ese día laborable (qué filtros existen,
// qué campos trae cada documento, dónde están las propinas y los cierres) y lo devuelve resumido, sin guardar nada.
// Secretos (los mismos que agora-sync): AGORA_API_TOKEN y, opcional, AGORA_URL (por defecto https://roce.tpvvalencia.es).
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// Recorta un documento a algo legible: conserva las claves y los primeros elementos de cada lista.
function shrink(v: any, depth = 0): any {
  if (Array.isArray(v)) return v.slice(0, 2).map((x) => shrink(x, depth + 1)).concat(v.length > 2 ? [`… (${v.length} en total)`] : []);
  if (v && typeof v === 'object') {
    if (depth > 4) return '{…}';
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(v)) o[k] = shrink(v[k], depth + 1);
    return o;
  }
  if (typeof v === 'string' && v.length > 60) return v.slice(0, 60) + '…';
  return v;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!;
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: ok } = await caller.rpc('has_tab', { t: 'sales' });
  if (ok !== true) return json({ error: 'forbidden' }, 403);

  const token = (Deno.env.get('AGORA_API_TOKEN') ?? '').replace(/^\s*API\s*:\s*/i, '').trim();
  if (!token) return json({ error: 'not_configured' }, 503);
  const base = (Deno.env.get('AGORA_URL') ?? 'https://roce.tpvvalencia.es').replace(/\/+$/, '');
  let body: any = {};
  try { body = await req.json(); } catch { /* sin cuerpo */ }

  if (body?.action === 'probe') {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(body.day ?? '')) ? String(body.day) : new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    const filters: string[] = Array.isArray(body.filters) && body.filters.length ? body.filters.map(String).slice(0, 12) : ['Invoices', 'SalesOrders', 'DeliveryNotes', 'WorkPeriods', 'Closings', 'CashClosings', 'ZReports'];
    const out: Record<string, unknown> = { day };
    for (const f of filters) {
      try {
        const r = await fetch(`${base}/api/export/?business-day=${day}&filter=${encodeURIComponent(f)}&include-processed`, { headers: { 'Api-Token': token }, signal: AbortSignal.timeout(25_000) });
        const t = await r.text();
        if (!r.ok) { out[f] = { status: r.status, text: t.slice(0, 200) }; continue; }
        let j: any; try { j = JSON.parse(t); } catch { out[f] = { status: r.status, text: t.slice(0, 200) }; continue; }
        const keys = Object.keys(j ?? {});
        out[f] = { status: r.status, bytes: t.length, keys, counts: Object.fromEntries(keys.map((k) => [k, Array.isArray(j[k]) ? j[k].length : typeof j[k]])), sample: shrink(Object.fromEntries(keys.map((k) => [k, Array.isArray(j[k]) ? j[k].slice(0, 1) : j[k]]))) };
      } catch (e) { out[f] = { error: String(e).slice(0, 200) }; }
    }
    return json({ ok: true, ...out });
  }
  return json({ error: 'unknown_action' }, 400);
});
