// Estacionalidad y calendario de eventos con IA para «Trastienda».
// Mientras no hay ventas suficientes, la previsión de cada producto arranca de un perfil que propone Claude a partir de su
// nombre y familia: cuánto sube o baja el consumo a lo largo del año (helados en verano, caldos en invierno…), qué días de la
// semana se consume más y cuánto suele durar el producto. También propone los eventos de Valencia (Fallas, Navidad, puentes…)
// con su efecto por familia. El panel muestra todo como PROPUESTA editable; con los datos reales el modelo va ganando peso.
// Solo responde a quien tenga el permiso `stock_edit`. Nada se guarda aquí.
// Secretos: ANTHROPIC_API_KEY; opcional: FORECAST_MODEL (por defecto claude-sonnet-5-5).
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const KEY = Deno.env.get('ANTHROPIC_API_KEY') ?? '';
const MODEL = Deno.env.get('FORECAST_MODEL') ?? 'claude-sonnet-5-5';

const CONTEXT = 'Restaurante en el centro de Valencia (España): brunch, panadería, café y cocina todo el día, con coctelería; abre de día todos los días, con clientes locales y turistas.';

const PROFILE_TOOL = {
  name: 'registrar_perfiles',
  description: 'Registra el perfil de demanda de cada producto.',
  input_schema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'El id del producto tal como se recibió.' },
            season: { type: 'array', items: { type: 'number' }, description: '12 factores mensuales de enero a diciembre. 1 = consumo medio del año; 2 = el doble; 0.5 = la mitad. La media de los 12 debe ser aprox. 1.' },
            dow: { type: 'array', items: { type: 'number' }, description: '7 factores de lunes a domingo. 1 = día medio de la semana. La media debe ser aprox. 1.' },
            shelf_life_days: { type: ['integer', 'null'], description: 'Días que dura el producto desde que se recibe, bien conservado, en un restaurante (tomate maduro 3, pescado fresco 2, leche fresca 5, conserva o seco: null si dura más de 60 días).' },
            note: { type: 'string', description: 'Una frase corta (máx. 140 caracteres) con el porqué: qué estacionalidad o patrón semanal has asumido.' },
          },
          required: ['id', 'season', 'dow', 'note'],
        },
      },
    },
    required: ['items'],
  },
};

const EVENTS_TOOL = {
  name: 'registrar_eventos',
  description: 'Registra los eventos y periodos que cambian la demanda en los próximos 12 meses.',
  input_schema: {
    type: 'object',
    properties: {
      events: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Nombre corto del evento o periodo.' },
            starts_on: { type: 'string', description: 'AAAA-MM-DD' },
            ends_on: { type: 'string', description: 'AAAA-MM-DD (igual que el inicio si es un solo día)' },
            family: { type: 'string', description: 'Familia afectada, copiada EXACTAMENTE de la lista de familias; vacío si afecta a toda la actividad.' },
            pct: { type: 'number', description: 'Variación del consumo en %: +40 sube un 40 %, -30 baja un 30 %.' },
            why: { type: 'string', description: 'Motivo en una frase corta.' },
          },
          required: ['name', 'starts_on', 'ends_on', 'family', 'pct', 'why'],
        },
      },
    },
    required: ['events'],
  },
};

async function ask(tool: { name: string }, prompt: string, maxTokens: number) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, tools: [tool], tool_choice: { type: 'auto' }, messages: [{ role: 'user', content: prompt + '\n\nResponde SOLO llamando a la herramienta ' + tool.name + '.' }] }),
  });
  if (!r.ok) { console.error('anthropic', r.status, (await r.text()).slice(0, 300)); return { error: 'read_failed', status: r.status }; }
  const out = await r.json();
  const use = (out.content ?? []).find((c: { type: string }) => c.type === 'tool_use');
  if (!use?.input) return { error: 'unreadable' };
  return { input: use.input as Record<string, unknown> };
}

// Normaliza a media 1 y limita los extremos (la IA propone, el motor no se fía de números locos).
function factors(a: unknown, n: number, lo: number, hi: number): number[] | null {
  if (!Array.isArray(a) || a.length !== n) return null;
  const v = a.map((x) => Math.min(hi, Math.max(lo, Number(x) || 1)));
  const mean = v.reduce((s, x) => s + x, 0) / n;
  return v.map((x) => Math.round((x / mean) * 100) / 100);
}
const isDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!KEY) return json({ error: 'not_configured' }, 503);

  const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: ok } = await caller.rpc('has_tab', { t: 'stock_edit' });
  if (ok !== true) return json({ error: 'forbidden' }, 403);

  let body: { mode?: string; today?: string; items?: Array<Record<string, unknown>>; families?: string[] };
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const today = isDate(body.today) ? String(body.today) : new Date().toISOString().slice(0, 10);

  if (body.mode === 'profiles') {
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 30).map((i) => ({
      id: String(i.id ?? ''), name: String(i.name ?? '').slice(0, 80), category: String(i.category ?? '').slice(0, 40), unit: String(i.unit ?? ''),
      location: String(i.location ?? ''), shelf_life_days: i.shelf_life_days ?? null,
    })).filter((i) => i.id && i.name);
    if (!items.length) return json({ error: 'no_items' }, 400);
    const res = await ask(PROFILE_TOOL, `${CONTEXT}\nHoy es ${today}. El local es nuevo y aún casi no hay datos de ventas, así que necesito un perfil de demanda inicial para cada producto de compra:\n` +
      '- season: cómo varía el consumo según el mes del año en Valencia (clima mediterráneo: veranos calurosos con turismo, inviernos suaves). Productos neutros → todos 1. Ej.: helados, horchata, bebidas frías, ensaladas, fruta de verano suben en verano; caldos, cremas, chocolate, café caliente, guisos suben en invierno; Navidad, Fallas (marzo) y verano suben vinos, espumosos y cócteles.\n' +
      '- dow: qué días de la semana se consume más en un restaurante de brunch/café de día (fin de semana más fuerte para brunch, bollería y mimosas; entre semana más café y menú; pescado fresco y verduras según repartos). Sé moderado: variaciones típicas entre 0.7 y 1.5.\n' +
      '- shelf_life_days: días de vida útil realista desde la recepción.\n' +
      'Sé prudente: sin motivo claro deja 1. No inventes extremos (rango 0.3–2.5 mensual). Productos:\n' + items.map((i) => JSON.stringify(i)).join('\n'), 6000);
    if ('error' in res) return json(res, res.error === 'unreadable' ? 422 : 502);
    const list = Array.isArray(res.input.items) ? res.input.items as Array<Record<string, unknown>> : [];
    const valid = new Set(items.map((i) => i.id));
    const outItems = list.filter((x) => valid.has(String(x.id))).map((x) => {
      const sh = Number(x.shelf_life_days);
      return {
        id: String(x.id), season: factors(x.season, 12, 0.3, 2.5), dow: factors(x.dow, 7, 0.4, 2),
        shelf_life_days: Number.isFinite(sh) && sh >= 1 && sh <= 365 ? Math.round(sh) : null, note: String(x.note ?? '').slice(0, 160),
      };
    }).filter((x) => x.season && x.dow);
    return json({ ok: true, items: outItems });
  }

  if (body.mode === 'events') {
    const fams = (Array.isArray(body.families) ? body.families : []).map((f) => String(f).slice(0, 40)).filter(Boolean).slice(0, 40);
    const res = await ask(EVENTS_TOOL, `${CONTEXT}\nHoy es ${today}. Lista los eventos, fiestas y periodos de los próximos 12 meses en Valencia que cambian de forma apreciable el consumo del restaurante: Fallas (marzo), Semana Santa y Pascua, Navidad y Nochevieja, Reyes, puentes y festivos (Constitución, Inmaculada, 9 d'Octubre, 1 de mayo, 15 de agosto…), San Juan, verano de turismo alto, Black Friday, Halloween, ferias o congresos relevantes que conozcas con fecha fija, etc. Usa fechas exactas del calendario de esos años. Familias de productos disponibles (copia el nombre exacto; vacío = toda la actividad):\n` +
      (fams.length ? fams.map((f) => '- ' + f).join('\n') : '- (sin familias: usa siempre vacío)') + '\nPara cada evento da 1 a 4 efectos por familia (p. ej. cerveza +40 % en Fallas, o toda la actividad −25 % un 25 de diciembre). Solo efectos que de verdad crees que ocurren; máximo 40 filas en total. Los % son sobre el consumo normal de esos días.', 6000);
    if ('error' in res) return json(res, res.error === 'unreadable' ? 422 : 502);
    const list = Array.isArray(res.input.events) ? res.input.events as Array<Record<string, unknown>> : [];
    const fam = new Set(fams);
    const events = list.filter((e) => !String(e.family ?? '') || fam.has(String(e.family))).map((e) => ({
      name: String(e.name ?? '').slice(0, 80), starts_on: String(e.starts_on ?? ''), ends_on: String(e.ends_on ?? e.starts_on ?? ''),
      family: String(e.family ?? ''), pct: Math.max(-90, Math.min(200, Math.round(Number(e.pct) || 0))), why: String(e.why ?? '').slice(0, 200),
    })).filter((e) => e.name && isDate(e.starts_on) && isDate(e.ends_on) && e.ends_on >= e.starts_on && e.ends_on >= today && e.pct !== 0).slice(0, 60);
    return json({ ok: true, events });
  }

  return json({ error: 'bad_mode' }, 400);
});
