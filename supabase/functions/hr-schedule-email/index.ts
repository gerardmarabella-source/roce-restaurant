// Personal (RRHH) · Horarios: envía a cada persona de un equipo su horario de la semana y marca la semana como ENVIADA (a partir de ahí el equipo
// lo ve en el portal roce.es/crew). También permite publicar sin avisar por email (notify: false).
// - Solo quien puede editar Personal (hr_edit). Se avisa únicamente a las personas que esa cuenta ve en el organigrama (RLS de hr_employees).
// - El destinatario NO viene del navegador: es el email de la ficha de cada persona (acceso al portal, cuenta del panel o email personal).
// - Cada email lleva solo SU semana: turnos, días libres y ausencias aprobadas. No lleva nada de nómina ni de salud (de las bajas solo pone «Baja»).
// - Si la semana ya estaba enviada, el asunto dice «Cambios en tu horario» y se vuelve a avisar a todo el equipo con horario esa semana.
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
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DN = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const MN = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const addDays = (d: string, n: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const hhmm = (m: number) => { m = m % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const hrs = (m: number) => { const h = Math.floor(m / 60), r = m % 60; return r ? `${h} h ${r} min` : `${h} h`; };
const ABS: Record<string, string> = { vacaciones: 'Vacaciones', baja: 'Baja', permiso: 'Permiso', asuntos: 'Asuntos propios', otro: 'Ausencia' };

type Shift = { employee_id: string; day: string; start_min: number; end_min: number; area: string; note: string };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const key = Deno.env.get('BREVO_API_KEY') ?? '';

  let body: { week?: string; area?: string; notify?: boolean };
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const week = String(body.week ?? '');
  const area = String(body.area ?? '').trim();
  const notify = body.notify !== false;
  if (!DAY.test(week) || !area || area.length > 40) return json({ error: 'bad_request' }, 400);
  if (new Date(week + 'T12:00:00Z').getUTCDay() !== 1) return json({ error: 'not_monday' }, 400);
  if (notify && !key) return json({ error: 'not_configured' }, 503);

  const url = Deno.env.get('SUPABASE_URL')!;
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: edit } = await caller.rpc('has_tab', { t: 'hr_edit' });
  if (edit !== true) return json({ error: 'forbidden' }, 403);
  const { data: u } = await caller.auth.getUser();
  const by = String(u?.user?.email ?? '').toLowerCase();

  // Solo las personas de ese equipo que esta cuenta puede ver (y en activo esa semana).
  const end = addDays(week, 6);
  const { data: seen } = await caller.from('hr_employees').select('id, first_name, last_name, crew_email, panel_email, active, ended_on, area').eq('area', area);
  const emps = (seen ?? []).filter((e) => e.active && (!e.ended_on || e.ended_on >= week));
  if (!emps.length) return json({ error: 'no_people' }, 404);
  const ids = emps.map((e) => e.id);

  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const [sh, off, ab, pr, prev] = await Promise.all([
    db.from('hr_shifts').select('employee_id, day, start_min, end_min, area, note').in('employee_id', ids).gte('day', week).lte('day', end).order('day').order('start_min'),
    db.from('hr_days_off').select('employee_id, day, note').in('employee_id', ids).gte('day', week).lte('day', end),
    db.from('hr_absences').select('employee_id, kind, starts_on, ends_on').in('employee_id', ids).eq('status', 'aprobada').lte('starts_on', end).gte('ends_on', week),
    db.from('hr_private').select('employee_id, email').in('employee_id', ids),
    db.from('hr_schedule_sends').select('week').eq('week', week).eq('area', area).maybeSingle(),
  ]);
  if (sh.error || off.error) return json({ error: 'db' }, 500);
  const resend = !!prev.data;
  const priv: Record<string, string> = {};
  (pr.data ?? []).forEach((x) => { priv[x.employee_id] = x.email; });

  const from = (Deno.env.get('STOCK_MAIL_FROM') ?? 'no-reply@roce.es').trim();
  const d0 = new Date(week + 'T12:00:00Z'), d6 = new Date(end + 'T12:00:00Z');
  const range = d0.getUTCMonth() === d6.getUTCMonth()
    ? `${d0.getUTCDate()} al ${d6.getUTCDate()} de ${MN[d6.getUTCMonth()]}`
    : `${d0.getUTCDate()} de ${MN[d0.getUTCMonth()]} al ${d6.getUTCDate()} de ${MN[d6.getUTCMonth()]}`;

  let sent = 0;
  const noEmail: string[] = [], failed: string[] = [], noSchedule: string[] = [];
  if (notify) {
    for (const e of emps) {
      const name = `${e.first_name ?? ''} ${e.last_name ?? ''}`.trim();
      const mine = (sh.data ?? []).filter((s: Shift) => s.employee_id === e.id), libres = (off.data ?? []).filter((o) => o.employee_id === e.id);
      if (!mine.length && !libres.length) { noSchedule.push(name); continue; }
      const to = [e.crew_email, e.panel_email, priv[e.id]].map((x) => String(x ?? '').trim().toLowerCase()).find((x) => EMAIL.test(x)) ?? '';
      if (!to) { noEmail.push(name); continue; }
      let total = 0;
      const rows = [0, 1, 2, 3, 4, 5, 6].map((i) => {
        const d = addDays(week, i), n = new Date(d + 'T12:00:00Z');
        const label = `${DN[i].charAt(0).toUpperCase() + DN[i].slice(1)} ${n.getUTCDate()}`;
        const ss = mine.filter((s: Shift) => s.day === d);
        const a = (ab.data ?? []).find((x) => x.employee_id === e.id && x.starts_on <= d && x.ends_on >= d);
        let cell: string;
        if (ss.length) {
          cell = ss.map((s: Shift) => { total += s.end_min - s.start_min; return `<b>${hhmm(s.start_min)} – ${hhmm(s.end_min)}</b>` + (s.area || s.note ? ` <span style="color:#777">· ${esc([s.area, s.note].filter(Boolean).join(' · '))}</span>` : ''); }).join('<br>');
        } else if (a) cell = `<span style="color:#777">${esc(ABS[a.kind] ?? 'Ausencia')}</span>`;
        else if (libres.some((o) => o.day === d)) cell = '<b>Día libre</b>';
        else cell = '<span style="color:#aaa">—</span>';
        return `<tr><td style="padding:7px 12px 7px 0;border-bottom:1px solid #eee;white-space:nowrap">${label}</td><td style="padding:7px 0;border-bottom:1px solid #eee">${cell}</td></tr>`;
      }).join('');
      const html = '<div style="font-family:Helvetica,Arial,sans-serif;max-width:520px;color:#111;line-height:1.5">' +
        `<p style="margin:0 0 12px">Hola${e.first_name ? ' ' + esc(String(e.first_name).trim()) : ''},</p>` +
        `<p style="margin:0 0 12px">${resend ? '<b>Hay cambios en tu horario</b> de la semana' : 'Este es tu <b>horario</b> de la semana'} del ${range}:</p>` +
        `<table style="border-collapse:collapse;font-size:15px;width:100%">${rows}</table>` +
        (total ? `<p style="margin:12px 0 0;color:#555">Total: <b>${hrs(total)}</b></p>` : '') +
        '<p style="margin:14px 0 0">También lo tienes en el portal del equipo: <a href="https://roce.es/crew/">roce.es/crew</a>.</p>' +
        '<p style="margin:14px 0 0;color:#777;font-size:12px">Si algo no te cuadra, habla con tu responsable. Aviso automático de ROCE · Personal.</p></div>';
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: { name: 'ROCE · Personal', email: from }, to: [{ email: to }], subject: `ROCE · ${resend ? 'cambios en tu horario' : 'tu horario'} del ${range}`, htmlContent: html }),
      });
      if (res.ok) sent++; else failed.push(name);
    }
  }

  // Si todos los emails han fallado no se marca como enviada (se puede reintentar).
  if (notify && sent === 0 && failed.length) return json({ ok: false, error: 'mail_failed', failed }, 502);
  const { error: up } = await db.from('hr_schedule_sends').upsert({ week, area, sent_at: new Date().toISOString(), sent_by: by, notified: sent, changed_at: null }, { onConflict: 'week,area' });
  if (up) return json({ error: 'db' }, 500);
  return json({ ok: true, sent, no_email: noEmail, failed, no_schedule: noSchedule, resend });
});
