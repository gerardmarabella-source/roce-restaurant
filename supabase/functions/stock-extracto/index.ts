// Lectura de extractos bancarios para «Trastienda».
// El panel envía el extracto (PDF, CSV/TXT o captura) y esta función lo lee con Claude y devuelve SOLO los cargos
// que parecen pagos a los proveedores indicados (recibos, transferencias, tarjeta). El panel los empareja con los
// pedidos recibidos y propone qué pagos dar por comprobados; una persona revisa y confirma.
// Solo responde a quien tenga el permiso `stock_edit`. Nada se guarda aquí: el extracto no se almacena.
// Secretos: ANTHROPIC_API_KEY; opcional: EXTRACTO_MODEL (por defecto claude-sonnet-5-5).
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const KEY = Deno.env.get('ANTHROPIC_API_KEY') ?? '';
const MODEL = Deno.env.get('EXTRACTO_MODEL') ?? 'claude-sonnet-5-5';
const IMAGES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_B64 = 9_000_000;     // ~6,5 MB de PDF o imagen
const MAX_TEXT = 400_000;      // caracteres de un CSV/TXT

const TOOL = {
  name: 'registrar_extracto',
  description: 'Registra los cargos del extracto bancario que parecen pagos a los proveedores indicados.',
  input_schema: {
    type: 'object',
    properties: {
      account: { type: 'string', description: 'Banco y/o IBAN parcial de la cuenta si se ve, vacío si no.' },
      period_from: { type: 'string', description: 'Fecha del primer movimiento del extracto (AAAA-MM-DD), vacío si no se ve.' },
      period_to: { type: 'string', description: 'Fecha del último movimiento del extracto (AAAA-MM-DD), vacío si no se ve.' },
      lines: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            date: { type: 'string', description: 'Fecha de la operación AAAA-MM-DD (si hay fecha valor y fecha de operación, la de operación).' },
            concept: { type: 'string', description: 'Concepto / descripción del movimiento tal como aparece.' },
            amount: { type: 'number', description: 'Importe del cargo en euros, POSITIVO (el dinero que sale de la cuenta). Punto decimal.' },
            supplier: { type: 'string', description: 'Nombre del proveedor de la lista al que corresponde, copiado exactamente; vacío si no estás razonablemente seguro.' },
          },
          required: ['date', 'concept', 'amount', 'supplier'],
        },
      },
    },
    required: ['lines'],
  },
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!KEY) return json({ error: 'not_configured' }, 503);

  const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: ok } = await caller.rpc('has_tab', { t: 'stock_edit' });
  if (ok !== true) return json({ error: 'forbidden' }, 403);

  let body: { kind?: string; data?: string; media_type?: string; suppliers?: Array<string | { name?: string; alias?: string }> };
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const suppliers = (Array.isArray(body.suppliers) ? body.suppliers : [])
    .map((s) => (typeof s === 'string' ? { name: s, alias: '' } : { name: String(s?.name ?? ''), alias: String(s?.alias ?? '') }))
    .map((s) => ({ name: s.name.slice(0, 80), alias: s.alias.slice(0, 80) }))
    .filter((s) => s.name)
    .slice(0, 60);
  if (!suppliers.length) return json({ error: 'no_suppliers' }, 400);

  let doc: Record<string, unknown>;
  if (body.kind === 'text') {
    const text = String(body.data ?? '');
    if (!text.trim()) return json({ error: 'bad_file' }, 400);
    if (text.length > MAX_TEXT) return json({ error: 'too_big' }, 413);
    doc = { type: 'text', text: 'EXTRACTO (texto del archivo):\n' + text };
  } else {
    const data = String(body.data ?? '').replace(/^data:[^,]*,/, '');
    const media = String(body.media_type ?? '');
    if (!data || !(media === 'application/pdf' || IMAGES.includes(media))) return json({ error: 'bad_file' }, 400);
    if (data.length > MAX_B64) return json({ error: 'too_big' }, 413);
    doc = media === 'application/pdf'
      ? { type: 'document', source: { type: 'base64', media_type: media, data } }
      : { type: 'image', source: { type: 'base64', media_type: media, data } };
  }

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 8000,
      tools: [TOOL],
      tool_choice: { type: 'auto' },   // este modelo no admite forzar la herramienta: se le pide en el texto
      messages: [{
        role: 'user',
        content: [
          doc,
          { type: 'text', text: 'Este es un extracto bancario de un restaurante en España. Devuelve SOLO los cargos (dinero que sale: recibos domiciliados, transferencias emitidas, pagos con tarjeta, adeudos) cuyo concepto pueda corresponder a alguno de estos proveedores:\n' + suppliers.map((s) => '- ' + s.name + (s.alias ? ' (en el banco suele salir como: ' + s.alias + ')' : '')).join('\n') + '\nIgnora ingresos, comisiones, nóminas, impuestos y cualquier otro cargo que no parezca de estos proveedores. Los conceptos bancarios suelen abreviar o cambiar el nombre (razón social, siglas, nombre comercial): empareja con criterio, pero si dudas deja el proveedor vacío. No inventes líneas ni importes: copia lo que se lee. Los números van con punto decimal (1.234,56 → 1234.56) y el importe en positivo. Responde SOLO llamando a la herramienta registrar_extracto.' },
        ],
      }],
    }),
  });
  if (!r.ok) {
    console.error('anthropic', r.status, (await r.text()).slice(0, 300));
    return json({ error: 'read_failed', status: r.status }, 502);
  }
  const out = await r.json();
  const use = (out.content ?? []).find((c: { type: string }) => c.type === 'tool_use');
  if (!use?.input) return json({ error: 'unreadable' }, 422);
  const d = use.input as Record<string, unknown>;
  const lines = (Array.isArray(d.lines) ? d.lines : [])
    .map((l: Record<string, unknown>) => ({ date: String(l.date ?? ''), concept: String(l.concept ?? '').slice(0, 200), amount: Number(l.amount) || 0, supplier: String(l.supplier ?? '') }))
    .filter((l) => /^\d{4}-\d{2}-\d{2}$/.test(l.date) && l.amount > 0)
    .slice(0, 200);
  return json({ ok: true, account: d.account ?? '', period_from: d.period_from ?? '', period_to: d.period_to ?? '', lines, truncated: out.stop_reason === 'max_tokens' });
});
