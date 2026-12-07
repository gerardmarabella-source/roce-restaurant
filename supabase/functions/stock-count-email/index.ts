// «Compras y almacén»: avisa por email de cada cambio de stock hecho a mano (recuentos, mermas, ajustes y entradas manuales).
// El destinatario NO viene del navegador: es siempre COUNT_EMAIL_TO (por defecto bill@roce.es).
// Solo responde a quien tenga el permiso `stock_count`, y solo avisa de movimientos creados por esa misma persona en los últimos
// 7 días que aún no se hayan avisado; los movimientos se leen de la base de datos, no del navegador. Tras enviar se marcan como avisados.
// Secretos: BREVO_API_KEY (el mismo que booking-email); opcionales: STOCK_MAIL_FROM (remitente verificado en Brevo; por defecto no-reply@roce.es), COUNT_EMAIL_TO.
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

  let body: { ids?: unknown; sheet_id?: unknown };
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const to = (Deno.env.get('COUNT_EMAIL_TO') ?? 'bill@roce.es').trim();
  const from = (Deno.env.get('STOCK_MAIL_FROM') ?? 'no-reply@roce.es').trim();
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const send = (subject: string, html: string) => fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: 'ROCE · Almacén', email: from }, to: [{ email: to }], replyTo: { email: myEmail }, subject, htmlContent: html }),
  });

  // ── Ficha de merma: documento con todas sus líneas, motivo y valor ──
  if (body.sheet_id !== undefined) {
    const sid = String(body.sheet_id ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(sid)) return json({ error: 'bad_request' }, 400);
    const { data: sh } = await db.from('stock_waste_sheets').select('*').eq('id', sid).maybeSingle();
    if (!sh || String(sh.created_by ?? '').trim().toLowerCase() !== myEmail) return json({ error: 'forbidden' }, 403);
    if (sh.notified_at) return json({ ok: true, sent: 0, already: true });
    const { data: ms } = await db.from('stock_movements').select('id, qty, input_qty, input_unit, note, stock_items(name, unit, cost)').eq('sheet_id', sid).eq('kind', 'merma').order('moved_at');
    if (!ms?.length) return json({ error: 'empty' }, 422);
    const REASON: Record<string, string> = { caducado: 'Caducado', rotura: 'Rotura o accidente', calidad: 'Mala calidad / devuelto', sobreproduccion: 'Sobreproducción', error: 'Error de preparación o pedido', otro: 'Otro' };
    let total = 0;
    const tdw = 'padding:6px 10px;border-bottom:1px solid #e5e5e5;vertical-align:top';
    const body_rows = ms.map((m: any, i: number) => {
      const it = m.stock_items ?? {}, q = Math.abs(Number(m.qty)), v = q * Number(it.cost ?? 0), u = UNIT[it.unit] ?? it.unit ?? '';
      total += v;
      const inp = m.input_unit && m.input_unit !== it.unit && m.input_qty ? `${num(Math.abs(Number(m.input_qty)), 3)} ${esc(UNIT[m.input_unit] ?? m.input_unit)}<br><span style="color:#777;font-size:12px">= ${num(q, 3)} ${esc(u)}</span>` : `${num(q, 3)} ${esc(u)}`;
      return `<tr><td style="${tdw};color:#777">${i + 1}</td><td style="${tdw}"><b>${esc(it.name)}</b>${m.note ? `<br><span style="color:#666;font-size:12px">${esc(m.note)}</span>` : ''}</td><td style="${tdw};white-space:nowrap">${inp}</td><td style="${tdw};white-space:nowrap;text-align:right;${v >= BIG ? 'color:#c0281c;font-weight:700' : ''}">${it.cost ? '−' + num(v) + ' €' : '—'}</td></tr>`;
    }).join('');
    const ref = `M-${String(sh.created_at).slice(0, 4)}-${String(sh.waste_no).padStart(4, '0')}`;
    const when = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(sh.created_at));
    const html = `<div style="font:14px/1.5 Arial,sans-serif;color:#111;max-width:680px">
<p style="font-size:20px;font-weight:700;margin:0 0 4px">FICHA DE MERMA ${esc(ref)}</p>
<p style="margin:0 0 10px;color:#555">${esc(when)} · hecha por <b>${esc(myEmail.split('@')[0])}</b> (${esc(myEmail)})</p>
<p style="margin:0 0 10px"><b>Motivo:</b> ${esc(REASON[sh.reason] ?? sh.reason)}${sh.note ? '<br><b>Observaciones:</b> ' + esc(sh.note) : ''}</p>
<table style="border-collapse:collapse;width:100%;font-size:14px"><thead><tr><th align="left" style="padding:6px 10px;border-bottom:2px solid #111">Nº</th><th align="left" style="padding:6px 10px;border-bottom:2px solid #111">Producto</th><th align="left" style="padding:6px 10px;border-bottom:2px solid #111">Cantidad</th><th align="right" style="padding:6px 10px;border-bottom:2px solid #111">Valor</th></tr></thead><tbody>${body_rows}</tbody>
<tfoot><tr><td colspan="3" style="padding:8px 10px;text-align:right"><b>Valor total de la merma</b></td><td style="padding:8px 10px;text-align:right;white-space:nowrap"><b>−${num(total)} €</b></td></tr></tfoot></table>
<p style="color:#666;font-size:12px">En rojo, líneas de ${BIG} € o más. Valorado al coste medio actual de cada producto. Aviso automático del panel de Compras y almacén.</p></div>`;
    const r = await send(`Ficha de merma ${ref} · ${ms.length} ${ms.length === 1 ? 'producto' : 'productos'} · −${num(total)} € · ${REASON[sh.reason] ?? sh.reason}`, html);
    if (!r.ok) { console.error('brevo', r.status, (await r.text()).slice(0, 300)); return json({ error: 'send_failed', status: r.status }, 502); }
    const now = new Date().toISOString();
    await db.from('stock_waste_sheets').update({ notified_at: now }).eq('id', sid);
    await db.from('stock_movements').update({ notified_at: now }).eq('sheet_id', sid);
    return json({ ok: true, sent: ms.length, to, ref });
  }

  const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 300);
  if (!ids.length) return json({ error: 'bad_request' }, 400);

  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const { data: rows } = await db.from('stock_movements').select('id, kind, qty, note, moved_at, created_by, order_id, sheet_id, notified_at, stock_items(name, unit, cost, stock)')
    .in('id', ids).in('kind', ['recuento', 'merma', 'ajuste', 'entrada']).gte('moved_at', since).order('moved_at');
  const mv = (rows ?? []).filter((m: any) => !m.notified_at && String(m.created_by ?? '').trim().toLowerCase() === myEmail && !(m.kind === 'entrada' && m.order_id) && !m.sheet_id);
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
