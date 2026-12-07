// Personal (RRHH): recordatorio por email, el último día de cada mes, para subir el coste de personal (Coste.xls de la gestoría).
// Lo lanza el programador de la base de datos (pg_cron, ver supabase/hr_cost_reminder.sql) los días 28-31; la función solo actúa el último día del mes
// (hora de Madrid) y como mucho UNA vez al mes (se anota en hr_settings). Si el coste del mes ya está importado, no molesta.
// Seguridad: la llama el programador con la clave pública, así que cualquiera podría llamarla. Por eso el destinatario NO viene de la petición
// (siempre COST_REMINDER_TO), el email no lleva ningún dato de personal (solo si falta o no el coste y las ventas del mes) y hacia fuera solo devuelve contadores.
// {"test":true} envía un email de PRUEBA (como mucho uno cada 6 horas) para comprobar que el envío funciona.
// Secretos: BREVO_API_KEY (el mismo que booking-email); opcionales: COST_REMINDER_TO (por defecto gerard@roce.es), STOCK_MAIL_FROM (remitente verificado en Brevo; por defecto no-reply@roce.es).
import { createClient } from 'npm:@supabase/supabase-js@2';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const key = Deno.env.get('BREVO_API_KEY') ?? '';
  if (!key) return json({ error: 'not_configured' }, 503);
  let body: { test?: unknown } = {};
  try { body = await req.json(); } catch { /* sin cuerpo */ }
  const test = body.test === true;

  // Hoy en Madrid y si mañana ya es otro mes.
  const p: Record<string, string> = {};
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
  const y = +p.year, m = +p.month, d = +p.day;
  const tomorrow = new Date(Date.UTC(y, m - 1, d + 1));
  const lastDay = tomorrow.getUTCMonth() !== m - 1;
  const month = `${y}-${p.month}`, first = `${month}-01`, label = `${MESES[m - 1]} de ${y}`;
  if (!test && !lastDay) return json({ ok: true, sent: 0, reason: 'not_month_end' });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const setting = async (k: string) => (await db.from('hr_settings').select('value').eq('key', k).maybeSingle()).data?.value as Record<string, string> | undefined;

  if (test) {
    const last = await setting('cost_reminder_test');
    if (last?.at && Date.now() - new Date(last.at).getTime() < 6 * 3600e3) return json({ ok: true, sent: 0, reason: 'too_soon' });
  } else {
    const done = await setting('cost_reminder');
    if (done?.month === month) return json({ ok: true, sent: 0, reason: 'already_sent' });
  }

  // ¿Ya está importado el coste de este mes? ¿Y las ventas del mes?
  const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  const { count: pay } = await db.from('hr_payroll').select('id', { count: 'exact', head: true }).gte('period_start', first).lt('period_start', next);
  const { count: sales } = await db.from('hr_month_sales').select('month', { count: 'exact', head: true }).eq('month', first);
  if (!test && (pay ?? 0) > 0 && (sales ?? 0) > 0) {
    await db.from('hr_settings').upsert({ key: 'cost_reminder', value: { month, skipped: true } });
    return json({ ok: true, sent: 0, reason: 'already_done' });
  }

  const to = (Deno.env.get('COST_REMINDER_TO') ?? 'gerard@roce.es').trim();
  const from = (Deno.env.get('STOCK_MAIL_FROM') ?? 'no-reply@roce.es').trim();
  const item = (ok: boolean, yes: string, no: string) => `<li style="margin:6px 0">${ok ? '✅' : '⬜'} ${ok ? yes : no}</li>`;
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;max-width:520px;color:#111;line-height:1.5">
<p style="margin:0 0 12px">${test ? '<b>PRUEBA</b> · ' : ''}Hoy es fin de mes: toca subir el <b>coste de personal de ${label}</b> para que el panel pueda calcular el % de personal sobre ventas.</p>
<ul style="padding-left:0;list-style:none;margin:0 0 14px">
${item((pay ?? 0) > 0, 'Coste de personal importado', 'Subir el Coste.xls de la gestoría')}
${item((sales ?? 0) > 0, 'Ventas netas del mes escritas', 'Escribir las ventas netas (sin IVA) del mes')}
</ul>
<p style="margin:0 0 14px"><b>Dónde:</b> panel → Personal → Coste de personal → «Importar nóminas».</p>
<p style="margin:0 0 18px"><a href="https://roce.es/admin/" style="background:#111;color:#fff;padding:10px 16px;text-decoration:none">Abrir el panel</a></p>
<p style="margin:0;color:#777;font-size:12px">Aviso automático de fin de mes. Si ya lo has hecho, no recibirás más recordatorios este mes.</p></div>`;
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: 'ROCE · Personal', email: from }, to: [{ email: to }], subject: `${test ? 'PRUEBA · ' : ''}ROCE · Fin de mes: sube el coste de personal de ${MESES[m - 1]}`, htmlContent: html }),
  });
  if (!res.ok) return json({ ok: false, error: 'mail_failed' }, 502);
  await db.from('hr_settings').upsert(test ? { key: 'cost_reminder_test', value: { at: new Date().toISOString() } } : { key: 'cost_reminder', value: { month } });
  return json({ ok: true, sent: 1, test });
});
