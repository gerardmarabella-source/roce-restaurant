// «Compras y almacén»: envía un pedido aprobado al email de su proveedor (el de su ficha) con Brevo, como un documento de pedido completo:
// número de pedido, fecha de pedido y de entrega, datos de ROCE, condiciones de pago, líneas numeradas con la referencia del proveedor,
// formato, cantidad, precio e importe. Se envía desde no-reply@roce.es y cualquier duda se aclara escribiendo a bill@roce.es.
// El destinatario NO viene del navegador: se lee de la ficha del proveedor, así la función no sirve para mandar correo a cualquiera.
// Solo responde a quien tenga el permiso `stock_edit`; el pedido debe estar aprobado o enviado. Tras enviarlo queda «enviado».
// bill@roce.es y la persona que lo envía reciben copia; las respuestas del proveedor llegan a bill@roce.es (o a ORDER_REPLY_TO si existe).
// Secretos: BREVO_API_KEY (el mismo que booking-email); opcionales: STOCK_MAIL_FROM (remitente verificado en Brevo; por defecto no-reply@roce.es), ORDER_REPLY_TO.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const CONTACT = 'bill@roce.es';
const ROCE = { legal: 'BRUNCH DINNER ETC SL', nif: 'B25943804', brand: 'ROCE · Coffee, Bakery & Kitchen', address: 'Gran Vía Marqués del Túria, 16 · 46005 Valencia' };
const EMAIL = /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const num = (n: number, d = 2) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
const qty = (n: number) => (Math.round(n * 1000) / 1000).toLocaleString('es-ES', { maximumFractionDigits: 3 });
const dateEs = (d: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(d + 'T12:00:00Z'));
const dmy = (d: string) => d.split('-').reverse().join('/');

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
  const { data: o } = await db.from('stock_orders').select('*, stock_suppliers(name, email, contact, phone, payment_days), stock_order_lines(packs, pack_qty, price_cents, stock_items(name, unit), stock_offers(format, supplier_ref))').eq('id', id).maybeSingle();
  if (!o) return json({ error: 'no_order' }, 404);
  if (o.status !== 'aprobado' && o.status !== 'enviado') return json({ error: 'bad_status' }, 409);
  const sup = o.stock_suppliers ?? {};
  const to = String(sup.email ?? '').trim();
  if (!EMAIL.test(to)) return json({ error: 'no_email' }, 422);
  const lines: any[] = o.stock_order_lines ?? [];
  if (!lines.length) return json({ error: 'empty' }, 422);

  const year = String(o.ordered_on).slice(0, 4);
  const ref = o.order_no ? `P-${year}-${String(o.order_no).padStart(4, '0')}` : 'P-' + String(o.ordered_on).replaceAll('-', '').slice(2) + '-' + id.slice(0, 4).toUpperCase();
  const who = sup.contact ? esc(sup.contact) : esc(sup.name ?? '');
  const pay = Number(sup.payment_days) > 0 ? `Giro a ${Number(sup.payment_days)} días desde la entrega` : 'Contado';
  const priced = lines.some((l) => Number(l.price_cents) > 0);
  let base = 0;
  const td = 'padding:6px 8px;border-bottom:1px solid #e5e5e5;vertical-align:top';
  const rows = lines.map((l, i) => {
    const it = l.stock_items ?? {}, off = l.stock_offers ?? {}, packs = Number(l.packs), price = Number(l.price_cents) / 100, amount = packs * price;
    base += amount;
    const fmt = off.format || 'envase', total = packs * Number(l.pack_qty), u = it.unit === 'l' ? 'L' : (it.unit ?? '');
    const showTotal = Number(l.pack_qty) !== 1 ? `<br><span style="color:#777;font-size:12px">= ${qty(total)} ${esc(u)}</span>` : '';
    const priceTxt = price > 0 ? num(price) + ' €' : (priced ? 'Sin cargo' : '—');
    return `<tr><td style="${td};color:#777">${i + 1}</td><td style="${td};white-space:nowrap">${esc(off.supplier_ref || '—')}</td><td style="${td}"><b>${esc(it.name)}</b></td><td style="${td};white-space:nowrap">${qty(packs)} × ${esc(fmt)}${showTotal}</td><td style="${td};text-align:right;white-space:nowrap">${priceTxt}</td><td style="${td};text-align:right;white-space:nowrap">${price > 0 ? num(amount) + ' €' : '—'}</td></tr>`;
  }).join('');
  const th = 'padding:6px 8px;border-bottom:2px solid #111;text-align:left;font-size:12px;text-transform:uppercase;letter-spacing:0.03em';
  const box = 'vertical-align:top;padding:10px 12px;border:1px solid #ddd;width:50%';
  const html = `<div style="font:14px/1.5 Arial,sans-serif;color:#111;max-width:760px">
<table style="width:100%;border-collapse:collapse;margin-bottom:12px"><tr><td style="font-size:22px;font-weight:700;letter-spacing:0.02em">PEDIDO ${esc(ref)}</td><td style="text-align:right;color:#555">Fecha del pedido: <b>${esc(dmy(o.ordered_on))}</b>${o.expected_on ? `<br>Entrega solicitada: <b>${esc(dateEs(o.expected_on))}</b>` : ''}</td></tr></table>
<p>Hola ${who},</p>
<p>Os enviamos el siguiente pedido. Por favor, confirmadnos por respuesta a este correo que lo habéis recibido y la fecha de entrega.</p>
<table style="width:100%;border-collapse:collapse;margin:12px 0"><tr>
<td style="${box}"><b>Cliente / entrega</b><br>${esc(ROCE.legal)}<br>NIF ${esc(ROCE.nif)}<br>${esc(ROCE.brand)}<br>${esc(ROCE.address)}</td>
<td style="${box}"><b>Proveedor</b><br>${esc(sup.name)}${sup.contact ? '<br>Att.: ' + esc(sup.contact) : ''}${sup.phone ? '<br>Tel. ' + esc(sup.phone) : ''}<br><br><b>Condiciones de pago:</b> ${esc(pay)}</td></tr></table>
<table style="border-collapse:collapse;width:100%;font-size:13px"><thead><tr><th style="${th}">Nº</th><th style="${th}">Ref. proveedor</th><th style="${th}">Producto</th><th style="${th}">Cantidad</th><th style="${th};text-align:right">Precio envase</th><th style="${th};text-align:right">Importe</th></tr></thead><tbody>${rows}</tbody>
${priced ? `<tfoot><tr><td colspan="5" style="padding:8px;text-align:right"><b>Base imponible</b></td><td style="padding:8px;text-align:right;white-space:nowrap"><b>${num(base)} €</b></td></tr><tr><td colspan="6" style="padding:0 8px 8px;text-align:right;color:#777;font-size:12px">Importes sin IVA; se aplicará el tipo vigente de cada producto.</td></tr></tfoot>` : ''}</table>
${priced ? '' : '<p style="color:#777;font-size:13px">Pedido pendiente de precios: confirmadnos la tarifa aplicable al responder.</p>'}
<p style="margin-top:16px">Si algo no está disponible o hay cualquier diferencia, avisadnos antes de preparar el pedido. <b>Para cualquier duda o aclaración escribid a <a href="mailto:${CONTACT}">${CONTACT}</a>.</b></p>
<p>Gracias,<br><b>${esc(ROCE.brand)}</b><br><span style="color:#777">Pedido ${esc(ref)}</span></p></div>`;

  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'ROCE', email: Deno.env.get('STOCK_MAIL_FROM') ?? 'no-reply@roce.es' },
      to: [{ email: to, name: sup.name ?? undefined }],
      cc: [{ email: CONTACT }, ...(EMAIL.test(myEmail) && myEmail !== CONTACT ? [{ email: myEmail }] : [])],
      replyTo: { email: Deno.env.get('ORDER_REPLY_TO') ?? CONTACT },
      subject: `Pedido ROCE ${ref}${o.expected_on ? ' · entrega ' + dmy(o.expected_on) : ''}`,
      htmlContent: html,
    }),
  });
  if (!r.ok) { console.error('brevo', r.status, (await r.text()).slice(0, 300)); return json({ error: 'send_failed', status: r.status }, 502); }
  await db.from('stock_orders').update({ status: 'enviado', sent_at: new Date().toISOString(), sent_to: to }).eq('id', id);
  return json({ ok: true, to, ref });
});
