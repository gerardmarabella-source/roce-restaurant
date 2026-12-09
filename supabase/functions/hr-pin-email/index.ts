// Personal (RRHH): envía por email a una persona el PIN que se acaba de crear para fichar.
// - Solo quien puede editar Personal (hr_edit) y ve a esa persona en el organigrama.
// - El PIN solo existe cifrado en la base de datos: el panel manda el que acaba de generar y aquí se COMPRUEBA que es el vigente
//   (mismo hash que hr_pin_hash) antes de enviarlo; así no se puede usar para mandar otra cosa ni un PIN viejo.
// - Destinatario: el que escribe quien lo envía (se rellena con el email de la persona); si viene vacío, el de su ficha (acceso al portal, cuenta del panel o email personal).
// Secretos: BREVO_API_KEY (el mismo que booking-email); opcional STOCK_MAIL_FROM (remitente verificado en Brevo; por defecto no-reply@roce.es).
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const EMAIL = /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/;
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const key = Deno.env.get('BREVO_API_KEY') ?? '';
  if (!key) return json({ error: 'not_configured' }, 503);

  let body: { employee_id?: string; pin?: string; to?: string };
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const id = String(body.employee_id ?? '');
  const pin = String(body.pin ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9]{4,6}$/.test(pin)) return json({ error: 'bad_request' }, 400);

  const url = Deno.env.get('SUPABASE_URL')!;
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: edit } = await caller.rpc('has_tab', { t: 'hr_edit' });
  const { data: see } = await caller.rpc('hr_can_see', { p_emp: id });
  if (edit !== true || see !== true) return json({ error: 'forbidden' }, 403);

  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: p } = await db.from('hr_pins').select('salt, pin_hash, updated_at').eq('employee_id', id).maybeSingle();
  if (!p) return json({ error: 'no_pin' }, 409);
  const h = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(p.salt + ':' + pin)));
  if (h !== p.pin_hash) return json({ error: 'pin_mismatch' }, 409);
  if (Date.now() - Date.parse(p.updated_at) > 30 * 60_000) return json({ error: 'too_old' }, 409);   // solo el PIN recién creado (30 min)

  const { data: emp } = await db.from('hr_employees').select('first_name, crew_email, panel_email').eq('id', id).maybeSingle();
  if (!emp) return json({ error: 'no_employee' }, 404);
  let to = String(body.to ?? '').trim().toLowerCase();
  if (!to) {
    const { data: pr } = await db.from('hr_private').select('email').eq('employee_id', id).maybeSingle();
    to = [emp.crew_email, emp.panel_email, pr?.email].map((x) => String(x ?? '').trim().toLowerCase()).find((x) => EMAIL.test(x)) ?? '';
  }
  if (!EMAIL.test(to)) return json({ error: 'no_email' }, 422);

  const name = String(emp.first_name ?? '').trim();
  const html = '<div style="font-family:Helvetica,Arial,sans-serif;max-width:480px;color:#111;line-height:1.5">' +
    '<p style="margin:0 0 12px">Hola' + (name ? ' ' + esc(name) : '') + ',</p>' +
    '<p style="margin:0 0 10px">Este es tu <b>PIN para fichar</b> en ROCE:</p>' +
    '<p style="margin:0 0 16px;font-size:34px;letter-spacing:8px;font-weight:700">' + esc(pin) + '</p>' +
    '<p style="margin:0 0 10px">Úsalo en el dispositivo de fichar del local al entrar y al salir. Memorízalo y <b>borra este email</b>: es personal, no se lo des a nadie.</p>' +
    '<p style="margin:0;color:#777;font-size:12px">Con 5 fallos seguidos el PIN se bloquea unos minutos. Si lo olvidas, pídele uno nuevo a tu responsable. Aviso automático de ROCE · Personal.</p></div>';
  const from = (Deno.env.get('STOCK_MAIL_FROM') ?? 'no-reply@roce.es').trim();
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: 'ROCE · Personal', email: from }, to: [{ email: to }], subject: 'ROCE · tu PIN para fichar', htmlContent: html }),
  });
  if (!res.ok) return json({ ok: false, error: 'mail_failed' }, 502);
  return json({ ok: true, sent: 1, to });
});
