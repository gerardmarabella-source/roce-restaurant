// Lectura de albaranes de entrega (foto o captura) para «Trastienda».
// El panel envía la imagen del albarán y esta función la lee con Claude (visión) y devuelve las líneas
// estructuradas: proveedor, número, fecha y, por línea, descripción, cantidad, unidad y precio.
// El panel las empareja con el pedido y deja la recepción PRECARGADA; una persona la revisa y confirma.
// Solo responde a quien tenga el permiso `stock_edit`. Nada se guarda aquí: la imagen no se almacena.
// Secretos: ANTHROPIC_API_KEY; opcional: ALBARAN_MODEL (por defecto claude-sonnet-5-5).
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const KEY = Deno.env.get('ANTHROPIC_API_KEY') ?? '';
const MODEL = Deno.env.get('ALBARAN_MODEL') ?? 'claude-sonnet-5-5';
const MEDIA = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_B64 = 7_000_000;   // ~5 MB de imagen

const TOOL = {
  name: 'registrar_albaran',
  description: 'Registra los datos leídos de un albarán de entrega de un proveedor.',
  input_schema: {
    type: 'object',
    properties: {
      supplier: { type: 'string', description: 'Nombre del proveedor que emite el albarán (cabecera), vacío si no se lee.' },
      number: { type: 'string', description: 'Número de albarán o de documento, vacío si no se lee.' },
      date: { type: 'string', description: 'Fecha del albarán en formato AAAA-MM-DD, vacío si no se lee.' },
      total: { type: ['number', 'null'], description: 'Importe total del albarán en euros si aparece, si no null.' },
      lines: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            description: { type: 'string', description: 'Descripción del producto tal como aparece escrita.' },
            qty: { type: 'number', description: 'Cantidad entregada tal como aparece (puede ser en cajas, kg, unidades…).' },
            unit: { type: 'string', description: 'Unidad escrita junto a la cantidad (kg, caja, ud, L, bandeja…), vacío si no consta.' },
            unit_price: { type: ['number', 'null'], description: 'Precio por la unidad indicada, en euros, sin IVA si se distingue; null si no aparece.' },
            total: { type: ['number', 'null'], description: 'Importe de la línea en euros si aparece, si no null.' },
          },
          required: ['description', 'qty'],
        },
      },
      notes: { type: 'string', description: 'Cualquier incidencia escrita a mano o sellada (faltas, roturas, devoluciones), vacío si no hay.' },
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

  let body: { image?: string; media_type?: string; hint?: string };
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const image = String(body.image ?? '').replace(/^data:[^,]*,/, '');
  const media = String(body.media_type ?? 'image/jpeg');
  if (!image || !MEDIA.includes(media)) return json({ error: 'bad_image' }, 400);
  if (image.length > MAX_B64) return json({ error: 'too_big' }, 413);
  const hint = String(body.hint ?? '').slice(0, 800);

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 3000,
      tools: [TOOL],
      tool_choice: { type: 'auto' },   // este modelo no admite forzar la herramienta: se le pide en el texto
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: media, data: image } },
          { type: 'text', text: 'Esto es la foto de un albarán de entrega de un proveedor de un restaurante en España. Lee todas las líneas de producto con su cantidad entregada y, si constan, unidad y precio. No inventes nada: si un dato no se lee con claridad, déjalo vacío o null. Los números van con punto decimal (1,5 → 1.5). Responde SOLO llamando a la herramienta registrar_albaran.' + (hint ? '\nPedido que se espera (solo como ayuda para interpretar abreviaturas, no copies de aquí lo que no esté en el albarán):\n' + hint : '') },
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
  const lines = Array.isArray(d.lines) ? d.lines : [];
  return json({ ok: true, supplier: d.supplier ?? '', number: d.number ?? '', date: d.date ?? '', total: d.total ?? null, notes: d.notes ?? '', lines });
});
