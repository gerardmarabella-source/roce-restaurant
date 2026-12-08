// Portal del equipo (roce.es/crew): invitar a una persona, quitarle el acceso y enviar el enlace de «he olvidado mi contraseña».
// - invite / revoke: solo quien puede editar Personal (hr_edit) y ve a esa persona en el organigrama.
// - forgot / redeem: sin sesión (lo llama la pantalla de entrada del portal). Responde SIEMPRE lo mismo, exista o no el email, para no revelar quién tiene acceso.
// «Olvidé mi contraseña»: el enlace lleva un código de un solo uso (hashed_token) que caduca pronto.
// Invitación: el enlace lleva un código firmado (HMAC) que NO caduca; al abrirlo (action redeem) se genera en ese momento un código de un solo uso nuevo.
// Deja de valer cuando la persona elige su contraseña (hr_employees.crew_setup_at) o si se le quita el acceso.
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
const SITE = 'https://roce.es/crew/';

function randomPassword(): string {
  const a = new Uint8Array(24); crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
async function sign(empId: string, mail: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('crew-invite:' + Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(empId + '|' + mail.toLowerCase()))).slice(0, 40);
}
const same = (a: string, b: string) => a.length === b.length && a.split('').reduce((r, c, i) => r | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;

async function sendMail(to: string, name: string, subject: string, html: string): Promise<boolean> {
  const key = Deno.env.get('BREVO_API_KEY') ?? '';
  if (!key) return false;
  const from = (Deno.env.get('STOCK_MAIL_FROM') ?? 'no-reply@roce.es').trim();
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: 'ROCE · Crew', email: from }, to: [{ email: to, name }], subject, htmlContent: html }),
  });
  return res.ok;
}

function mailHtml(first: string, link: string, invite: boolean): string {
  const intro = invite
    ? `Te hemos dado acceso a <b>ROCE Crew</b>, el portal del equipo. Ahí puedes ver tus turnos, tus vacaciones, pedir ausencias y descargar tus nóminas y documentos.`
    : `Has pedido cambiar tu contraseña de <b>ROCE Crew</b>.`;
  return `<div style="font-family:Helvetica,Arial,sans-serif;max-width:520px;color:#111;line-height:1.5">
<p style="margin:0 0 12px">Hola ${esc(first)},</p>
<p style="margin:0 0 14px">${intro}</p>
<p style="margin:0 0 18px"><a href="${esc(link)}" style="background:#111;color:#fff;padding:12px 18px;text-decoration:none;display:inline-block">${invite ? 'Crear mi contraseña y entrar' : 'Elegir una contraseña nueva'}</a></p>
<p style="margin:0 0 10px;color:#555;font-size:13px">${invite ? 'Este enlace no caduca: úsalo cuando quieras hasta que elijas tu contraseña.' : 'El enlace sirve una sola vez. Si caduca, pide otro en roce.es/crew con «He olvidado mi contraseña».'}</p>
<p style="margin:0;color:#777;font-size:12px">${invite ? 'Si no esperabas este mensaje, ignóralo: sin la contraseña nadie entra.' : 'Si no lo has pedido tú, ignora este mensaje: tu contraseña no cambia.'}</p></div>`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  let body: { action?: string; employee_id?: string; email?: string; code?: string };
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }

  const url = Deno.env.get('SUPABASE_URL')!;
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const email = String(body.email ?? '').trim().toLowerCase();
  const like = (v: string) => v.replace(/[\\%_]/g, '\\$&');   // para ilike: que _ y % no cuenten como comodines

  async function findUser(mail: string) {
    for (let page = 1; page <= 10; page++) {
      const { data } = await db.auth.admin.listUsers({ page, perPage: 1000 });
      const u = data?.users.find((x) => (x.email ?? '').toLowerCase() === mail);
      if (u || !data || data.users.length < 1000) return u;
    }
    return undefined;
  }
  async function linkFor(mail: string): Promise<string | null> {
    const { data, error } = await db.auth.admin.generateLink({ type: 'recovery', email: mail });
    const t = data?.properties?.hashed_token;
    if (error || !t) return null;
    return `${SITE}?t=${encodeURIComponent(t)}`;
  }

  // ── Sin sesión: «he olvidado mi contraseña» ──
  if (body.action === 'forgot') {
    const same = { ok: true };
    if (!EMAIL.test(email)) return json(same);
    const pat = like(email);
    const cols = 'id, first_name, active, ended_on, crew_link_at';
    let { data: emp } = await db.from('hr_employees').select(cols).ilike('crew_email', pat).eq('active', true).limit(1).maybeSingle();
    if (!emp) ({ data: emp } = await db.from('hr_employees').select(cols).ilike('panel_email', pat).eq('active', true).limit(1).maybeSingle());
    if (!emp || (emp.ended_on && emp.ended_on < new Date().toISOString().slice(0, 10))) return json(same);
    if (emp.crew_link_at && Date.now() - Date.parse(emp.crew_link_at) < 120_000) return json(same);   // una vez cada 2 minutos
    const user = await findUser(email);
    if (!user) return json(same);
    const link = await linkFor(email);
    if (link) {
      await db.from('hr_employees').update({ crew_link_at: new Date().toISOString() }).eq('id', emp.id);
      await sendMail(email, emp.first_name ?? '', 'ROCE Crew · nueva contraseña', mailHtml(emp.first_name ?? '', link, false));
    }
    return json(same);
  }

  // ── Sin sesión: canjear el enlace de la invitación (no caduca hasta que se elige la contraseña) ──
  if (body.action === 'redeem') {
    const code = String(body.code ?? '');
    const m = /^([0-9a-f-]{36})\.([0-9a-f]{40})$/i.exec(code);
    if (!m) return json({ error: 'bad_code' }, 400);
    const { data: emp } = await db.from('hr_employees').select('id, crew_email, active, ended_on, crew_setup_at').eq('id', m[1].toLowerCase()).maybeSingle();
    const mail = String(emp?.crew_email ?? '').toLowerCase();
    if (!emp || !mail || !same(m[2].toLowerCase(), await sign(emp.id, mail))) return json({ error: 'bad_code' }, 400);
    if (!emp.active || (emp.ended_on && emp.ended_on < new Date().toISOString().slice(0, 10))) return json({ error: 'bad_code' }, 400);
    if (emp.crew_setup_at) return json({ error: 'done' }, 409);
    const link = await linkFor(mail);
    const t = link ? new URL(link).searchParams.get('t') : null;
    return t ? json({ ok: true, t }) : json({ error: 'link_failed' }, 502);
  }

  // ── Con sesión del panel: invitar / quitar acceso ──
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const id = String(body.employee_id ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'bad_request' }, 400);
  const { data: edit } = await caller.rpc('has_tab', { t: 'hr_edit' });
  const { data: see } = await caller.rpc('hr_can_see', { p_emp: id });
  if (edit !== true || see !== true) return json({ error: 'forbidden' }, 403);
  const { data: emp } = await db.from('hr_employees').select('id, first_name, last_name, crew_email, panel_email').eq('id', id).maybeSingle();
  if (!emp) return json({ error: 'no_employee' }, 404);

  if (body.action === 'invite') {
    if (!EMAIL.test(email)) return json({ error: 'bad_email' }, 400);
    const { data: other } = await db.from('hr_employees').select('id').ilike('crew_email', like(email)).neq('id', id).maybeSingle();
    if (other) return json({ error: 'email_in_use' }, 409);
    const { error: upErr } = await db.from('hr_employees').update({ crew_email: email, crew_invited_at: new Date().toISOString(), crew_link_at: new Date().toISOString(), crew_setup_at: null }).eq('id', id);
    if (upErr) return json({ error: 'update_failed', detail: upErr.message }, 500);
    let user = await findUser(email);
    if (!user) {
      const { error } = await db.auth.admin.createUser({ email, password: randomPassword(), email_confirm: true });
      if (error) return json({ error: 'create_failed', detail: error.message }, 400);
    }
    const link = `${SITE}?i=${await sign(id, email).then((h) => id + '.' + h)}`;
    const sent = await sendMail(email, emp.first_name ?? '', 'ROCE Crew · tu acceso', mailHtml(emp.first_name ?? '', link, true));
    await db.rpc('panel_log', { p_area: 'acceso', p_action: 'invita al portal del equipo', p_subject: id, p_detail: {} });
    return json({ ok: true, sent });
  }

  if (body.action === 'revoke') {
    const mail = String(emp.crew_email ?? '').toLowerCase();
    await db.from('hr_employees').update({ crew_email: null }).eq('id', id);
    if (mail) {
      const { data: adm } = await db.from('admins').select('email').ilike('email', like(mail)).maybeSingle();
      const stillEmp = String(emp.panel_email ?? '').toLowerCase() === mail;
      if (!adm && !stillEmp) { const u = await findUser(mail); if (u) await db.auth.admin.deleteUser(u.id); }
    }
    await db.rpc('panel_log', { p_area: 'acceso', p_action: 'quita acceso al portal del equipo', p_subject: id, p_detail: {} });
    return json({ ok: true });
  }

  return json({ error: 'bad_action' }, 400);
});
