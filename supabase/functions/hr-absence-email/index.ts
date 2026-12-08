// Personal (RRHH): cuando alguien pide una ausencia (vacaciones, permiso, asuntos propios, baja…), avisa por email a su responsable en el organigrama
// para que la apruebe o la rechace en el panel (Personal → Vacaciones y ausencias).
// El destinatario NO viene del navegador: se lee del organigrama (responsable de la persona → su cuenta del panel). Si no tiene responsable, va a ABSENCE_FALLBACK_TO
// (por defecto gerard@roce.es), salvo que quien la pide sea esa misma persona (entonces no hay a quién avisar).
// Solo responde si quien llama puede ver esa ausencia (RLS) o es suya desde el portal del equipo, y la ausencia sigue «pendiente»; solo avisa UNA vez por ausencia (columna notified_at).
// El email no incluye el motivo de las bajas médicas (dato de salud): solo el tipo y las fechas.
// Secretos: BREVO_API_KEY (el mismo que booking-email); opcionales: STOCK_MAIL_FROM (remitente verificado en Brevo; por defecto no-reply@roce.es), ABSENCE_FALLBACK_TO.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const dmy = (d: string) => d.split('-').reverse().join('/');
const KIND: Record<string, string> = { vacaciones: 'vacaciones', baja: 'una baja médica', permiso: 'un permiso retribuido', asuntos: 'asuntos propios', otro: 'otra ausencia' };
const EMAIL = /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const key = Deno.env.get('BREVO_API_KEY') ?? '';
  if (!key) return json({ error: 'not_configured' }, 503);

  let body: { absence_id?: string };
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const id = String(body.absence_id ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'bad_request' }, 400);

  const url = Deno.env.get('SUPABASE_URL')!;
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: visible } = await caller.from('hr_absences').select('id').eq('id', id).maybeSingle();
  let allowed = !!visible;
  if (!allowed) { const { data: own } = await caller.rpc('crew_owns_absence', { p_id: id }); allowed = own === true; }   // solicitud hecha desde el portal del equipo (roce.es/crew)
  if (!allowed) return json({ error: 'forbidden' }, 403);

  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  // Se marca como avisada antes de enviar: si dos clics llegan a la vez, solo uno envía.
  const { data: a } = await db.from('hr_absences').update({ notified_at: new Date().toISOString() }).eq('id', id).eq('status', 'pendiente').is('notified_at', null)
    .select('id, kind, starts_on, ends_on, note, employee_id').maybeSingle();
  if (!a) return json({ ok: true, sent: 0, reason: 'already_sent_or_not_pending' });

  const { data: emp } = await db.from('hr_employees').select('first_name, last_name, panel_email, crew_email, manager_id').eq('id', a.employee_id).maybeSingle();
  if (!emp) return json({ error: 'no_employee' }, 404);
  const fallback = (Deno.env.get('ABSENCE_FALLBACK_TO') ?? 'gerard@roce.es').trim().toLowerCase();
  let to = '';
  if (emp.manager_id) {
    const { data: mg } = await db.from('hr_employees').select('panel_email, active').eq('id', emp.manager_id).maybeSingle();
    to = String(mg?.panel_email ?? '').trim().toLowerCase();
  }
  if (!EMAIL.test(to)) to = fallback;
  const own = [emp.panel_email, emp.crew_email].map((x) => String(x ?? '').trim().toLowerCase());
  if (!EMAIL.test(to) || own.includes(to)) {
    await db.from('hr_absences').update({ notified_at: null }).eq('id', id);
    return json({ ok: true, sent: 0, reason: 'no_approver' });
  }

  const name = `${emp.first_name ?? ''} ${emp.last_name ?? ''}`.trim();
  const days = Math.round((Date.parse(a.ends_on) - Date.parse(a.starts_on)) / 864e5) + 1;
  const when = a.starts_on === a.ends_on ? `el ${dmy(a.starts_on)}` : `del ${dmy(a.starts_on)} al ${dmy(a.ends_on)}`;
  const note = a.kind !== 'baja' && a.note ? `<p style="margin:0 0 14px"><b>Nota:</b> ${esc(a.note)}</p>` : '';
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;max-width:520px;color:#111;line-height:1.5">
<p style="margin:0 0 12px"><b>${esc(name)}</b> pide ${esc(KIND[a.kind] ?? 'una ausencia')} ${when} (${days} ${days === 1 ? 'día' : 'días'}).</p>
${note}<p style="margin:0 0 14px">Está pendiente de que la apruebes o la rechaces.</p>
<p style="margin:0 0 14px"><b>Dónde:</b> panel → Personal → Vacaciones y ausencias → «Aprobar» o «Rechazar».</p>
<p style="margin:0 0 18px"><a href="https://roce.es/admin/" style="background:#111;color:#fff;padding:10px 16px;text-decoration:none">Abrir el panel</a></p>
<p style="margin:0;color:#777;font-size:12px">Aviso automático de ROCE · Personal. Para decidir hay que entrar al panel con tu cuenta.</p></div>`;
  const from = (Deno.env.get('STOCK_MAIL_FROM') ?? 'no-reply@roce.es').trim();
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: 'ROCE · Personal', email: from }, to: [{ email: to }], subject: `ROCE · ${name} pide ${KIND[a.kind] ?? 'una ausencia'} ${when}`, htmlContent: html }),
  });
  if (!res.ok) {
    await db.from('hr_absences').update({ notified_at: null }).eq('id', id);
    return json({ ok: false, error: 'mail_failed' }, 502);
  }
  return json({ ok: true, sent: 1 });
});
