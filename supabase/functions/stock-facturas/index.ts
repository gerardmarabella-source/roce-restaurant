// Facturas del buzón bill@roce.es para «Trastienda».
// Lo llama el script de Google que corre como bill@roce.es (no hay sesión del panel), así que se identifica con una clave
// guardada en la base (stock_secrets, solo la ve la administración) en la cabecera `x-ingest-token`.
//
// Acciones (POST JSON):
//   ping                                  → comprueba la conexión
//   ingest {message_id, from, subject, mail_at, file_name, pdf_b64}
//                                         → lee el PDF con Claude; si es una factura la guarda y la coteja con las entradas
//   queue                                 → facturas aprobadas pendientes de subir a la gestoría (con enlace temporal al PDF) y carpeta de Drive
//   done {id, drive_file_id, drive_url}   → marca una factura como subida a la gestoría
// Secretos: ANTHROPIC_API_KEY; opcional FACTURAS_MODEL (por defecto claude-sonnet-5-5).
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-ingest-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const KEY = Deno.env.get('ANTHROPIC_API_KEY') ?? '';
const MODEL = Deno.env.get('FACTURAS_MODEL') ?? 'claude-sonnet-5-5';
const MAX_B64 = 9_000_000;   // ~6,5 MB de PDF

const TOOL = {
  name: 'registrar_factura',
  description: 'Registra los datos leídos de un documento recibido por correo.',
  input_schema: {
    type: 'object',
    properties: {
      is_invoice: { type: 'boolean', description: 'true solo si el documento es una FACTURA (o abono/rectificativa) de un proveedor. false para albaranes, pedidos, presupuestos, extractos, publicidad, contratos u otros.' },
      kind: { type: 'string', description: 'factura, abono, albaran, pedido, presupuesto u otro.' },
      supplier: { type: 'string', description: 'Nombre comercial corto del proveedor que EMITE el documento (sin S.L./S.A.).' },
      legal_name: { type: 'string', description: 'Razón social completa del emisor.' },
      tax_id: { type: 'string', description: 'CIF/NIF del EMISOR (no el del cliente; el cliente es BRUNCH DINNER SL / ROCE). Vacío si no consta.' },
      number: { type: 'string', description: 'Número de factura.' },
      date: { type: 'string', description: 'Fecha de la factura AAAA-MM-DD.' },
      due_date: { type: 'string', description: 'Fecha de vencimiento AAAA-MM-DD, vacío si no consta.' },
      base: { type: 'number', description: 'Base imponible total (sin IVA) en euros. Si hay varios tipos de IVA, la suma de las bases.' },
      vat: { type: 'number', description: 'Importe total de IVA en euros.' },
      total: { type: 'number', description: 'Total de la factura con IVA en euros (negativo en un abono).' },
      albaran_refs: { type: 'array', items: { type: 'string' }, description: 'Números de los albaranes (o notas de entrega) que cita la factura, solo el número, sin repetir. Vacío si no cita ninguno.' },
      lines: {
        type: 'array',
        description: 'Líneas de producto o de albarán (máximo 40, resume si hay más).',
        items: { type: 'object', properties: { description: { type: 'string' }, qty: { type: 'number' }, unit: { type: 'string' }, amount: { type: 'number', description: 'Importe de la línea sin IVA.' } }, required: ['description'] },
      },
    },
    required: ['is_invoice'],
  },
};

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const STOP = new Set(['slu', 'sl', 'sa', 'sociedad', 'limitada', 'anonima', 'distribuciones', 'distribuidora', 'distribuidores', 'bebidas', 'alimentacion', 'alimentos', 'comercial', 'grupo', 'valencia', 'espana', 'hosteleria', 'suministros', 'servicios', 'industrias', 'de', 'del', 'la', 'el', 'los', 'las', 'y', 'e']);
const words = (s: string) => norm(s).split(' ').filter((w) => w && !STOP.has(w));
function pickSupplier(names: string[], sups: { id: string; name: string }[]): string | null {
  for (const n of names.filter(Boolean)) {
    const a = words(n);
    if (!a.length) continue;
    const hits = sups.filter((s) => {
      const b = words(s.name);
      if (!b.length) return false;
      const same = a.length === b.length && a.every((w) => b.includes(w));
      const sub = (a.every((w) => b.includes(w)) || b.every((w) => a.includes(w))) && [...a, ...b].some((w) => w.length >= 5);
      return same || sub;
    });
    if (hits.length === 1) return hits[0].id;
  }
  return null;
}
const cents = (v: unknown) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 100) : null);
const dateOk = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
const safe = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80) || 'factura';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  const token = (req.headers.get('x-ingest-token') ?? '').trim();
  const { data: sec } = await db.from('stock_secrets').select('value').eq('key', 'invoice_token').maybeSingle();
  if (!token || !sec?.value || token !== sec.value) return json({ error: 'forbidden' }, 403);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const action = String(body.action ?? '');

  if (action === 'ping') return json({ ok: true });

  if (action === 'queue') {
    const { data: set } = await db.from('stock_settings').select('value').eq('key', 'invoice_drive').maybeSingle();
    const folder = String((set?.value as { folder_id?: string } | null)?.folder_id ?? '').trim();
    const { data: rows } = await db.from('stock_invoices').select('id, file_name, file_path, supplier_name, number, invoice_date, supplier_id, stock_suppliers(name)').eq('status', 'aprobada').is('drive_at', null).order('approved_at').limit(15);
    const items = [];
    for (const r of rows ?? []) {
      const { data: u } = await db.storage.from('stock-facturas').createSignedUrl(r.file_path, 600);
      if (!u?.signedUrl) continue;
      const sup = (r as { stock_suppliers?: { name?: string } | null }).stock_suppliers?.name || r.supplier_name || 'Sin proveedor';
      items.push({ id: r.id, file_name: r.file_name, url: u.signedUrl, supplier: sup, number: r.number, date: r.invoice_date });
    }
    return json({ ok: true, config: { folder_id: folder }, items });
  }

  if (action === 'done') {
    const id = String(body.id ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'bad_request' }, 400);
    const { error } = await db.from('stock_invoices').update({ status: 'subida', drive_file_id: String(body.drive_file_id ?? '').slice(0, 200), drive_url: String(body.drive_url ?? '').slice(0, 500), drive_at: new Date().toISOString() }).eq('id', id).eq('status', 'aprobada');
    return error ? json({ error: 'db' }, 500) : json({ ok: true });
  }

  if (action !== 'ingest') return json({ error: 'bad_action' }, 400);
  if (!KEY) return json({ error: 'not_configured' }, 503);

  const b64 = String(body.pdf_b64 ?? '').replace(/^data:[^,]*,/, '');
  if (!b64) return json({ error: 'bad_request' }, 400);
  if (b64.length > MAX_B64) return json({ ok: true, ignored: 'too_big' });
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const hash = hex(await crypto.subtle.digest('SHA-256', bytes));
  const { data: dup } = await db.from('stock_invoices').select('id').eq('file_hash', hash).maybeSingle();
  if (dup) return json({ ok: true, duplicate: true, id: dup.id });

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 4000,
      tools: [TOOL],
      tool_choice: { type: 'auto' },
      messages: [{
        role: 'user',
        content: [
          { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: b64 } },
          { type: 'text', text: 'Este PDF llegó al correo de administración de un restaurante en España (la empresa es BRUNCH DINNER SL, marca ROCE). Decide si es una FACTURA de un proveedor y, si lo es, léela. El proveedor es quien EMITE la factura, nunca BRUNCH DINNER. Los importes en euros con punto decimal. Si cita albaranes, anota solo sus números. No inventes: lo que no se lea, vacío. Responde SOLO llamando a la herramienta registrar_factura.' + (String(body.subject ?? '') ? '\nAsunto del correo: ' + String(body.subject).slice(0, 200) : '') },
        ],
      }],
    }),
  });
  if (!r.ok) { console.error('anthropic', r.status, (await r.text()).slice(0, 300)); return json({ error: 'read_failed' }, 502); }
  const out = await r.json();
  const use = (out.content ?? []).find((c: { type: string }) => c.type === 'tool_use');
  if (!use?.input) return json({ error: 'unreadable' }, 422);
  const d = use.input as Record<string, unknown>;
  if (d.is_invoice !== true) return json({ ok: true, ignored: 'not_invoice', kind: d.kind ?? '' });

  const { data: sups } = await db.from('stock_suppliers').select('id, name').eq('active', true);
  const supplierId = pickSupplier([String(d.supplier ?? ''), String(d.legal_name ?? '')], sups ?? []);
  const fileName = String(body.file_name ?? 'factura.pdf').slice(0, 150);
  const path = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID().slice(0, 8)}-${safe(fileName)}`;
  const up = await db.storage.from('stock-facturas').upload(path, bytes, { contentType: 'application/pdf', upsert: false });
  if (up.error) { console.error('storage', up.error.message); return json({ error: 'storage' }, 500); }

  const lines = (Array.isArray(d.lines) ? d.lines : []).slice(0, 40);
  const refs = [...new Set((Array.isArray(d.albaran_refs) ? d.albaran_refs : []).map((x) => String(x).trim()).filter(Boolean))].slice(0, 30);
  const { data: ins, error } = await db.from('stock_invoices').insert({
    message_id: String(body.message_id ?? '').slice(0, 200), file_hash: hash, from_email: String(body.from ?? '').slice(0, 200), subject: String(body.subject ?? '').slice(0, 300),
    mail_at: body.mail_at ? new Date(String(body.mail_at)).toISOString() : null, file_name: fileName, file_path: path,
    supplier_id: supplierId, supplier_name: String(d.supplier ?? d.legal_name ?? '').slice(0, 120), tax_id: String(d.tax_id ?? '').slice(0, 30), number: String(d.number ?? '').slice(0, 60),
    invoice_date: dateOk(d.date), due_date: dateOk(d.due_date), base_cents: cents(d.base), vat_cents: cents(d.vat), total_cents: cents(d.total), albaran_refs: refs, lines,
  }).select('id').single();
  if (error || !ins) {
    await db.storage.from('stock-facturas').remove([path]);
    if (error?.code === '23505') return json({ ok: true, duplicate: true });   // otra llamada la acaba de guardar
    console.error('insert', error?.message);
    return json({ error: 'db' }, 500);
  }
  const { data: m } = await db.rpc('stock_invoice_match', { p_id: ins.id });
  return json({ ok: true, id: ins.id, status: (m as { status?: string } | null)?.status ?? 'sin_entrada' });
});
