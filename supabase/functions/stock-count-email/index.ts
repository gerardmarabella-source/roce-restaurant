// «Compras y almacén»: avisa por email de cada cambio de stock hecho a mano (recuentos, mermas, ajustes y entradas manuales).
// El destinatario NO viene del navegador: es siempre COUNT_EMAIL_TO (por defecto bill@roce.es).
// Solo responde a quien tenga el permiso `stock_count`, y solo avisa de movimientos creados por esa misma persona en los últimos
// 7 días que aún no se hayan avisado; los movimientos se leen de la base de datos, no del navegador. Tras enviar se marcan como avisados.
// Secretos: BREVO_API_KEY (el mismo que booking-email); opcionales: STOCK_MAIL_FROM (remitente verificado en Brevo; por defecto bill@roce.es), COUNT_EMAIL_TO.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const EMAIL = /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const num = (n: number, d = 2) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString('es-ES', { maximumFractionDigits: d });
const eur = (n: number) => (n < 0 ? '−' : n > 0 ? '+' : '') + num(Math.abs(n)) + ' €';
const KIND: Record<string, string> = { recuento: 'Recuento', merma: 'Merma', ajuste: 'Ajuste', entrada: 'Entrada manual' };
const UNIT: Record<string, string> = { l: 'L' };
const BIG = 20;   // € a partir de los cuales una diferencia se marca en rojo

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const key = Deno.env.get('BREVO_API_KEY') ?? '';
  if (!key) return json({ error: 'not_configured' }, 503);
  const url = Deno.env.get('SUPABASE_URL')!;
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: ok } = await caller.rpc('has_tab', { t: 'stock_count' });
  if (ok !== true) return json({ error: 'forbidden' }, 403);
  const { data: me } = await caller.auth.getUser();
  const myEmail = (me.user?.email ?? '').trim().toLowerCase();
  if (!EMAIL.test(myEmail)) return json({ error: 'forbidden' }, 403);

  let body: { ids?: unknown };
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 300);
  if (!ids.length) return json({ error: 'bad_request' }, 400);

  const to = (Deno.env.get('COUNT_EMAIL_TO') ?? 'bill@roce.es').trim();
  const from = (Deno.env.get('STOCK_MAIL_FROM') ?? 'bill@roce.es').trim();
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const { data: rows } = await db.from('stock_movements').select('id, kind, qty, note, moved_at, created_by, order_id, notified_at, stock_items(name, unit, cost, stock)')
    .in('id', ids).in('kind', ['recuento', 'merma', 'ajuste', 'entrada']).gte('moved_at', since).order('moved_at');
  const mv = (rows ?? []).filter((m: any) => !m.notified_at && String(m.created_by ?? '').trim().toLowerCase() === myEmail && !(m.kind === 'entrada' && m.order_id));
  if (!mv.length) return json({ ok: true, sent: 0 });

  let up = 0, down = 0;
  const lines = mv.map((m: any) => {
    const it = m.stock_items ?? {}, q = Number(m.qty), v = q * Number(it.cost ?? 0);
    if (v > 0) up += v; else down += v;
    return { m, it, q, v };
  });
  const net = up + down;
  const kinds = [...new Set(mv.map((m: any) => m.kind))];
  const title = kinds.length === 1 ? KIND[kinds[0] as string] : 'Cambios de stock';
  const who = myEmail.split('@')[0];
  const when = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(mv[0].moved_at));
  const td = 'padding:6px 10px;border-bottom:1px solid #e5e5e5';
  const tr = lines.sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).map(({ m, it, q, v }) => {
    const big = Math.abs(v) >= BIG, u = UNIT[it.unit] ?? it.unit ?? '';
    return `<tr><td style="${td}"><b>${esc(it.name)}</b><br><span style="color:#666;font-size:12px">${esc(KIND[m.kind])}${m.note ? ' · ' + esc(m.note) : ''}</span></td><td style="${td};white-space:nowrap">${q > 0 ? '+' : ''}${num(q, 3)} ${esc(u)}</td><td style="${td};white-space:nowrap;${big ? 'color:#c0281c;font-weight:700' : ''}">${it.cost ? eur(v) : '—'}</td></tr>`;
  }).join('');
  const html = `<div style="font:15px/1.55 Arial,sans-serif;color:#111;max-width:640px">
<p><b>${esc(title)}</b> en el almacén de ROCE, hecho por <b>${esc(who)}</b> (${esc(myEmail)}) el ${esc(when)}.</p>
<p style="margin:0 0 10px">${lines.length} ${lines.length === 1 ? 'producto' : 'productos'} · sobra ${esc(eur(up))} · falta ${esc(eur(down))} · <b>balance ${esc(eur(net))}</b></p>
<table style="border-collapse:collapse;width:100%;font-size:14px"><thead><tr><th align="left" style="padding:6px 10px;border-bottom:2px solid #111">Producto</th><th align="left" style="padding:6px 10px;border-bottom:2px solid #111">Diferencia</th><th align="left" style="padding:6px 10px;border-bottom:2px solid #111">Valor</th></tr></thead><tbody>${tr}</tbody></table>
<p style="color:#666;font-size:12px">En rojo, diferencias de ${BIG} € o más. Valorado al coste medio actual de cada producto. Aviso automático del panel de Compras y almacén.</p></div>`;

  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'ROCE · Almacén', email: from },
      to: [{ email: to }],
      replyTo: { email: myEmail },
      subject: `${title} ROCE · ${lines.length} ${lines.length === 1 ? 'producto' : 'productos'} · balance ${eur(net)} · ${who}`,
      htmlContent: html,
    }),
  });
  if (!r.ok) { console.error('brevo', r.status, (await r.text()).slice(0, 300)); return json({ error: 'send_failed', status: r.status }, 502); }
  await db.from('stock_movements').update({ notified_at: new Date().toISOString() }).in('id', mv.map((m: any) => m.id));
  return json({ ok: true, sent: mv.length, to });
});
