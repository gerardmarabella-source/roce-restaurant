// Portal del equipo · nóminas: se sube UN solo PDF con todas las nóminas del mes y esta función lo reparte por persona.
//   analyze: lee el PDF (páginas y, con IA, a quién corresponde cada una) y propone el reparto. No guarda nada.
//   publish: corta el PDF según el reparto confirmado, guarda cada nómina en la carpeta privada de su dueño, la publica en su portal,
//            avisa por email a quien tiene acceso y BORRA el PDF original con todas las nóminas.
//   remove : retira una nómina publicada (fila + archivo).
// Solo responde a quien tiene el permiso `hr_pay` y ve a la persona en el organigrama (hr_can_see).
// Privacidad: con `ai: true` el PDF se envía al servicio de IA (Anthropic) únicamente para leer el nombre/NIF de cada página; no se usa para nada más.
// Secretos: ANTHROPIC_API_KEY (solo analyze con IA), BREVO_API_KEY (aviso por email); opcionales: PAYSLIP_MODEL (por defecto claude-sonnet-5-5), STOCK_MAIL_FROM.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { PDFDocument } from 'npm:pdf-lib@1.17.1';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const KEY = Deno.env.get('ANTHROPIC_API_KEY') ?? '';
const MODEL = Deno.env.get('PAYSLIP_MODEL') ?? 'claude-sonnet-5-5';
const MAX_PAGES = 400;
const MAX_BYTES = 40 * 1024 * 1024;

const TOOL = {
  name: 'asignar_paginas',
  description: 'Indica, para cada página del PDF, a qué trabajador corresponde la nómina.',
  input_schema: {
    type: 'object',
    properties: {
      pages: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            page: { type: 'integer', description: 'Número de página (la primera es 1).' },
            name: { type: 'string', description: 'Nombre completo del trabajador tal como aparece, vacío si la página no lo indica (p. ej. segunda hoja de la misma nómina).' },
            nif: { type: 'string', description: 'NIF / DNI / NIE del trabajador si aparece, vacío si no.' },
            continuation: { type: 'boolean', description: 'true si la página es continuación de la nómina de la página anterior (misma persona).' },
          },
          required: ['page', 'name'],
        },
      },
    },
    required: ['pages'],
  },
};

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const nifNorm = (s: string) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function b64(bytes: Uint8Array): string {
  let s = ''; const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode(...bytes.subarray(i, i + CH));
  return btoa(s);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  let body: { action?: string; path?: string; ai?: boolean; period?: string; kind?: string; assignments?: { employee_id: string; pages: number[] }[]; notify?: boolean; payslip_id?: string };
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }

  const url = Deno.env.get('SUPABASE_URL')!;
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: ok } = await caller.rpc('has_tab', { t: 'hr_pay' });
  if (ok !== true) return json({ error: 'forbidden' }, 403);
  const { data: me } = await caller.auth.getUser();
  const who = (me.user?.email ?? '').toLowerCase();
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  async function canSee(id: string): Promise<boolean> {
    const { data } = await caller.rpc('hr_can_see', { p_emp: id });
    return data === true;
  }
  async function download(path: string): Promise<Uint8Array | null> {
    const { data, error } = await db.storage.from('crew-docs').download(path);
    if (error || !data) return null;
    const buf = new Uint8Array(await data.arrayBuffer());
    return buf.length > MAX_BYTES ? null : buf;
  }

  // ── Retirar una nómina publicada ──
  if (body.action === 'remove') {
    const id = String(body.payslip_id ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'bad_request' }, 400);
    const { data: p } = await db.from('hr_payslips').select('id, employee_id, path').eq('id', id).maybeSingle();
    if (!p) return json({ error: 'not_found' }, 404);
    if (!(await canSee(p.employee_id))) return json({ error: 'forbidden' }, 403);
    await db.storage.from('crew-docs').remove([p.path]);
    await db.from('hr_payslips').delete().eq('id', id);
    return json({ ok: true });
  }

  const path = String(body.path ?? '');
  if (!/^_inbox\/[A-Za-z0-9._-]{1,120}\.pdf$/.test(path)) return json({ error: 'bad_path' }, 400);
  const pdfBytes = await download(path);
  if (!pdfBytes) return json({ error: 'no_file' }, 404);
  let src: PDFDocument;
  try { src = await PDFDocument.load(pdfBytes, { ignoreEncryption: false }); } catch { return json({ error: 'bad_pdf' }, 422); }
  const total = src.getPageCount();
  if (total < 1 || total > MAX_PAGES) return json({ error: 'bad_pages', pages: total }, 422);

  // ── Proponer el reparto ──
  if (body.action === 'analyze') {
    const { data: emps } = await db.from('hr_employees').select('id, first_name, last_name, active').eq('active', true);
    const { data: priv } = await db.from('hr_private').select('employee_id, nif');
    const nifOf = new Map((priv ?? []).map((p: { employee_id: string; nif: string }) => [p.employee_id, nifNorm(p.nif)]));
    const visible: { id: string; name: string; toks: string[]; nif: string }[] = [];
    for (const e of emps ?? []) {
      if (!(await canSee(e.id))) continue;
      const name = `${e.first_name ?? ''} ${e.last_name ?? ''}`.trim();
      visible.push({ id: e.id, name, toks: norm(name).split(' ').filter((t) => t.length > 1), nif: nifOf.get(e.id) ?? '' });
    }
    const pages: { page: number; read_name: string; read_nif: string; employee_id: string | null; how: string }[] = [];
    for (let i = 1; i <= total; i++) pages.push({ page: i, read_name: '', read_nif: '', employee_id: null, how: '' });
    let aiState = 'off';
    if (body.ai === true) {
      if (!KEY) aiState = 'not_configured';
      else {
        const r = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
          body: JSON.stringify({
            model: MODEL, max_tokens: 8000, tools: [TOOL], tool_choice: { type: 'auto' },
            messages: [{ role: 'user', content: [
              { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: b64(pdfBytes) } },
              { type: 'text', text: `Este PDF reúne las nóminas de un mes de los trabajadores de un restaurante en España: una o varias páginas por persona. Tiene ${total} páginas. Para CADA página indica el nombre completo del trabajador y su NIF/DNI/NIE tal como aparecen. Si una página es la continuación de la anterior (misma persona, sin cabecera) márcala como continuación. No inventes nada: si no lo ves, déjalo vacío. Responde SOLO llamando a la herramienta asignar_paginas.` },
            ] }],
          }),
        });
        if (!r.ok) { console.error('anthropic', r.status, (await r.text()).slice(0, 300)); aiState = 'failed'; }
        else {
          const out = await r.json();
          const use = (out.content ?? []).find((c: { type: string }) => c.type === 'tool_use');
          const list = Array.isArray(use?.input?.pages) ? use.input.pages : [];
          if (!list.length) aiState = 'unreadable';
          else {
            aiState = 'ok';
            let prev: string | null = null;
            for (const x of list as { page: number; name?: string; nif?: string; continuation?: boolean }[]) {
              const p = pages[(x.page | 0) - 1]; if (!p) continue;
              p.read_name = String(x.name ?? '').slice(0, 120); p.read_nif = String(x.nif ?? '').slice(0, 20);
              const nif = nifNorm(p.read_nif), nm = norm(p.read_name);
              let hit = nif ? visible.find((v) => v.nif && v.nif === nif) : undefined, how = hit ? 'NIF' : '';
              if (!hit && nm) {
                const toks = nm.split(' ').filter((t) => t.length > 1);
                let best: typeof hit, bs = 0;
                for (const v of visible) {
                  const common = v.toks.filter((t) => toks.includes(t)).length;
                  const sc = v.toks.length ? common / Math.max(v.toks.length, 1) : 0;
                  if (common >= 2 && sc > bs) { bs = sc; best = v; }
                  else if (common >= 1 && v.toks.length === 1 && toks.length <= 2 && sc > bs) { bs = sc; best = v; }
                }
                if (best && bs >= 0.6) { hit = best; how = 'nombre'; }
              }
              if (hit) { p.employee_id = hit.id; p.how = how; prev = hit.id; }
              else if ((x.continuation || (!nm && !nif)) && prev) { p.employee_id = prev; p.how = 'continuación'; }
              else prev = null;
            }
          }
        }
      }
    }
    return json({ ok: true, total, ai: aiState, pages });
  }

  // ── Publicar ──
  if (body.action === 'publish') {
    const period = String(body.period ?? '');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return json({ error: 'bad_period' }, 400);
    const kind = ['mensual', 'extra', 'otra'].includes(String(body.kind)) ? String(body.kind) : 'mensual';
    const asg = Array.isArray(body.assignments) ? body.assignments : [];
    const used = new Set<number>();
    for (const a of asg) {
      if (!/^[0-9a-f-]{36}$/i.test(String(a.employee_id)) || !Array.isArray(a.pages) || !a.pages.length) return json({ error: 'bad_assignment' }, 400);
      for (const pg of a.pages) {
        if (!Number.isInteger(pg) || pg < 1 || pg > total || used.has(pg)) return json({ error: 'bad_assignment', detail: `página ${pg}` }, 400);
        used.add(pg);
      }
      if (!(await canSee(a.employee_id))) return json({ error: 'forbidden' }, 403);
    }
    if (!asg.length) return json({ error: 'nothing' }, 400);
    const published: { employee_id: string; pages: number }[] = [];
    const failed: string[] = [];
    for (const a of asg) {
      try {
        const out = await PDFDocument.create();
        const copied = await out.copyPages(src, a.pages.slice().sort((x, y) => x - y).map((n) => n - 1));
        copied.forEach((pg) => out.addPage(pg));
        const bytes = await out.save();
        const dest = `${a.employee_id}/nominas/${period}-${kind}.pdf`;
        const up = await db.storage.from('crew-docs').upload(dest, bytes, { contentType: 'application/pdf', upsert: true });
        if (up.error) throw new Error(up.error.message);
        const { error } = await db.from('hr_payslips').upsert({ employee_id: a.employee_id, period: `${period}-01`, kind, path: dest, pages: a.pages.length, created_by: who, created_at: new Date().toISOString(), notified_at: null }, { onConflict: 'employee_id,period,kind' });
        if (error) throw new Error(error.message);
        published.push({ employee_id: a.employee_id, pages: a.pages.length });
      } catch (e) { console.error('publish', a.employee_id, (e as Error).message); failed.push(a.employee_id); }
    }
    // Borrar el PDF con todas las nóminas solo si no ha fallado nada (si falla, se puede reintentar con el mismo archivo).
    if (!failed.length) await db.storage.from('crew-docs').remove([path]);
    // Aviso por email a quien tiene acceso al portal.
    let mails = 0;
    const brevo = Deno.env.get('BREVO_API_KEY') ?? '';
    if (body.notify !== false && brevo && published.length) {
      const from = (Deno.env.get('STOCK_MAIL_FROM') ?? 'no-reply@roce.es').trim();
      const { data: es } = await db.from('hr_employees').select('id, first_name, crew_email, panel_email').in('id', published.map((p) => p.employee_id));
      const label = `${MONTHS[+period.slice(5, 7) - 1]} de ${period.slice(0, 4)}`;
      for (const e of es ?? []) {
        const to = String(e.crew_email || e.panel_email || '').trim();
        if (!/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(to)) continue;
        const html = `<div style="font-family:Helvetica,Arial,sans-serif;max-width:520px;color:#111;line-height:1.5"><p style="margin:0 0 12px">Hola ${esc(e.first_name)},</p><p style="margin:0 0 14px">Ya tienes disponible tu nómina de <b>${esc(label)}</b> en ROCE Crew.</p><p style="margin:0 0 18px"><a href="https://roce.es/crew/" style="background:#111;color:#fff;padding:12px 18px;text-decoration:none;display:inline-block">Abrir ROCE Crew</a></p><p style="margin:0;color:#777;font-size:12px">Solo tú puedes verla, con tu email y tu contraseña.</p></div>`;
        const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': brevo, 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ sender: { name: 'ROCE · Crew', email: from }, to: [{ email: to }], subject: `ROCE Crew · tu nómina de ${label}`, htmlContent: html }) });
        if (r.ok) { mails++; await db.from('hr_payslips').update({ notified_at: new Date().toISOString() }).eq('employee_id', e.id).eq('period', `${period}-01`).eq('kind', kind); }
      }
    }
    await db.rpc('panel_log', { p_area: 'nominas', p_action: 'publica nóminas en el portal', p_subject: period, p_detail: { personas: published.length, fallos: failed.length, avisos: mails, por: who } });
    return json({ ok: failed.length === 0, published: published.length, failed, mails, unassigned: total - used.size });
  }

  return json({ error: 'bad_action' }, 400);
});
