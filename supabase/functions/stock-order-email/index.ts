// «Compras y almacén»: envía un pedido aprobado al email de su proveedor (el de su ficha) con Brevo.
// El destinatario NO viene del navegador: se lee de la ficha del proveedor, así la función no sirve para mandar correo a cualquiera.
// Solo responde a quien tenga el permiso `stock_edit`; el pedido debe estar aprobado o enviado. Tras enviarlo queda «enviado».
// Se envía desde bill@roce.es; la persona que lo envía y bill@roce.es reciben copia y las respuestas del proveedor llegan a bill@roce.es (o a ORDER_REPLY_TO si existe).
// Secretos: BREVO_API_KEY (el mismo que booking-email); opcionales: STOCK_MAIL_FROM (remitente verificado en Brevo; por defecto bill@roce.es), ORDER_REPLY_TO.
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
const num = (n: number) => (Math.round(n * 100) / 100).toLocaleString('es-ES', { maximumFractionDigits: 2 });
const dateEs = (d: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(d + 'T12:00:00Z'));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const key = Deno.env.get('BREVO_API_KEY') ?? '';
  if (!key) return json({ error: 'not_configured' }, 503);
  const url = Deno.env.get('SUPABASE_URL')!;
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: ok } = await caller.rpc('has_tab', { t: 'stock_edit' });
  if (ok !== true) return json({ error: 'forbidden' }, 403);
  const { data: me } = await caller.auth.getUser();
  const myEmail = (me.user?.email ?? '').trim().toLowerCase();

  let body: { order_id?: string };
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const id = String(body.order_id ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'bad_request' }, 400);

  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: o } = await db.from('stock_orders').select('*, stock_suppliers(name, email, contact), stock_order_lines(packs, pack_qty, stock_items(name, unit), stock_offers(format))').eq('id', id).maybeSingle();
  if (!o) return json({ error: 'no_order' }, 404);
  if (o.status !== 'aprobado' && o.status !== 'enviado') return json({ error: 'bad_status' }, 409);
  const to = String(o.stock_suppliers?.email ?? '').trim();
  if (!EMAIL.test(to)) return json({ error: 'no_email' }, 422);
  const lines: any[] = o.stock_order_lines ?? [];
  if (!lines.length) return json({ error: 'empty' }, 422);

  const ref = 'P-' + String(o.ordered_on).replaceAll('-', '').slice(2) + '-' + id.slice(0, 4).toUpperCase();
  const who = o.stock_suppliers?.contact ? esc(o.stock_suppliers.contact) : esc(o.stock_suppliers?.name ?? '');
  const rows = lines.map((l) => {
    const it = l.stock_items ?? {}, fmt = l.stock_offers?.format ?? '';
    return `<tr><td style="padding:6px 10px;border-bottom:1px solid #e5e5e5"><b>${esc(it.name)}</b></td><td style="padding:6px 10px;border-bottom:1px solid #e5e5e5">${num(Number(l.packs))} × ${esc(fmt || 'envase')}</td><td style="padding:6px 10px;border-bottom:1px solid #e5e5e5;color:#666">${num(Number(l.packs) * Number(l.pack_qty))} ${esc(it.unit === 'l' ? 'L' : it.unit)}</td></tr>`;
  }).join('');
  const html = `<div style="font:15px/1.55 Arial,sans-serif;color:#111;max-width:620px">
<p>Hola ${who},</p>
<p>Os hacemos el siguiente pedido${o.expected_on ? ` para entregar el <b>${esc(dateEs(o.expected_on))}</b>` : ''}:</p>
<table style="border-collapse:collapse;width:100%;font-size:14px"><thead><tr><th align="left" style="padding:6px 10px;border-bottom:2px solid #111">Producto</th><th align="left" style="padding:6px 10px;border-bottom:2px solid #111">Cantidad</th><th align="left" style="padding:6px 10px;border-bottom:2px solid #111">Total</th></tr></thead><tbody>${rows}</tbody></table>
<p>Por favor, confirmadnos por respuesta a este correo que lo habéis recibido y la fecha de entrega. Si algo no está disponible, avisadnos antes de preparar el pedido.</p>
<p>Gracias,<br><b>ROCE</b> · Coffee, Bakery &amp; Kitchen<br>Gran Vía Marqués del Túria, 16 · Valencia<br><span style="color:#666">Pedido ${esc(ref)}</span></p></div>`;

  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'ROCE', email: Deno.env.get('STOCK_MAIL_FROM') ?? 'bill@roce.es' },
      to: [{ email: to, name: o.stock_suppliers?.name ?? undefined }],
      cc: [{ email: 'bill@roce.es' }, ...(EMAIL.test(myEmail) && myEmail !== 'bill@roce.es' ? [{ email: myEmail }] : [])],
      replyTo: { email: Deno.env.get('ORDER_REPLY_TO') ?? 'bill@roce.es' },
      subject: `Pedido ROCE${o.expected_on ? ' · entrega ' + o.expected_on.split('-').reverse().join('/') : ''} · ${ref}`,
      htmlContent: html,
    }),
  });
  if (!r.ok) { console.error('brevo', r.status, (await r.text()).slice(0, 300)); return json({ error: 'send_failed', status: r.status }, 502); }
  await db.from('stock_orders').update({ status: 'enviado', sent_at: new Date().toISOString(), sent_to: to }).eq('id', id);
  return json({ ok: true, to, ref });
});
