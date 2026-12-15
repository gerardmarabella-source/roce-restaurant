// Lectura de albaranes de entrega (foto o captura) para «Trastienda».
// El panel envía la imagen del albarán y esta función la lee con Claude (visión) y devuelve las líneas
// estructuradas: proveedor, número, fecha y, por línea, descripción, cantidad, unidad y precio.
// El panel las empareja con el pedido y deja la recepción PRECARGADA; una persona la revisa y confirma.
// Si el panel envía el catálogo (proveedores y productos que ya existen), también propone qué ficha corresponde a cada línea y,
// cuando no existe, los datos para CREARLA (proveedor con su contacto; producto con nombre, categoría, unidad, envase…).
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
const MEDIA = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];   // fotos y PDF (albarán o factura)
const MAX_B64 = 7_000_000;   // ~5 MB de imagen

const TOOL = {
  name: 'registrar_albaran',
  description: 'Registra los datos leídos de un albarán de entrega de un proveedor.',
  input_schema: {
    type: 'object',
    properties: {
      supplier: { type: 'string', description: 'Nombre del proveedor que emite el albarán (cabecera), vacío si no se lee.' },
      supplier_info: {
        type: 'object',
        description: 'Datos del proveedor que emite el albarán, tal como constan en la cabecera o el pie. Deja vacío lo que no se lea.',
        properties: {
          name: { type: 'string', description: 'Nombre comercial corto y limpio (sin S.L., S.A. ni dirección), con mayúscula inicial normal.' },
          legal_name: { type: 'string' }, tax_id: { type: 'string', description: 'CIF/NIF.' },
          email: { type: 'string' }, phone: { type: 'string' }, address: { type: 'string' },
        },
      },
      supplier_match: { type: 'string', description: 'Si el proveedor del albarán es EXACTAMENTE uno de la lista de proveedores existentes, escribe aquí su nombre tal cual está en la lista. Si no estás seguro o no está, déjalo vacío.' },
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
            match: { type: 'string', description: 'Si esta línea es EXACTAMENTE el mismo producto (misma marca, variedad y formato) que uno de la lista de productos existentes, escribe su nombre tal cual está en la lista. Si hay duda, déjalo vacío: es mejor crear la ficha que equivocarse.' },
            packs: { type: 'number', description: 'Número de ENVASES (cajas, sacos, bandejas o botellas sueltas) entregados en esta línea.' },
            units_per_pack: { type: 'number', description: 'Cuántas unidades base trae cada envase (botellas por caja, kg por saco, litros por garrafa…). 1 si se vende suelto. Se deduce de la descripción (C/12, 6x75cl, 25 kg…).' },
            product: {
              type: 'object',
              description: 'Ficha propuesta para el producto (se usa si no existe ya).',
              properties: {
                name: { type: 'string', description: 'Nombre limpio y completo en español, sin abreviaturas ni códigos, con marca y formato si lo distingue (p. ej. «Tomate pera», «Ron Brugal Añejo 70 cl»). Sin la cantidad del pedido.' },
                category: { type: 'string', description: 'Categoría corta (Verduras, Carnes, Pescado, Lácteos, Panadería, Vinos, Espumosos, Licores, Refrescos, Cervezas, Limpieza, Desechables…). Usa una de las categorías existentes si encaja.' },
                base_unit: { type: 'string', enum: ['ud', 'kg', 'l'], description: 'En qué se cuenta el stock: unidades (botellas, piezas), kg o litros.' },
                location: { type: 'string', enum: ['almacen', 'camara', 'cocina', 'barra'], description: 'Dónde se guarda normalmente: camara si es fresco o refrigerado, barra para bebidas de servicio, cocina, almacen para el resto.' },
                format: { type: 'string', description: 'Formato del envase: «botella», «caja 6 botellas», «saco 25 kg»… vacío si no se sabe.' },
              },
            },
            gift: { type: 'boolean', description: 'true si la línea es un regalo, promoción sin cargo o importe 0.' },
          },
          required: ['description', 'qty'],
        },
      },
      notes: { type: 'string', description: 'Cualquier incidencia escrita a mano o sellada (faltas, roturas, devoluciones), vacío si no hay.' },
    },
    required: ['lines'],
  },
};

// Un mismo PDF puede traer varios albaranes (uno por proveedor y día). Primera pasada, rápida: solo los lista, con sus páginas.
const INDEX_TOOL = {
  name: 'listar_albaranes',
  description: 'Lista los documentos distintos (albarán o factura) que contiene el archivo.',
  input_schema: {
    type: 'object',
    properties: {
      docs: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            number: { type: 'string', description: 'Número de albarán o de documento tal como se lee.' },
            date: { type: 'string', description: 'Fecha AAAA-MM-DD, vacío si no se lee.' },
            supplier: { type: 'string', description: 'Proveedor que lo emite, vacío si no se lee.' },
            pages: { type: 'string', description: 'Páginas del archivo que ocupa, p. ej. «1-2» o «3».' },
            lines: { type: 'number', description: 'Número aproximado de líneas de producto.' },
          },
          required: ['number', 'pages'],
        },
      },
    },
    required: ['docs'],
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

  let body: { mode?: string; part?: { from?: number; to?: number }; only?: { number?: string; pages?: string; supplier?: string }; docs?: { media_type?: string; data?: string }[]; image?: string; images?: string[]; media_type?: string; hint?: string; catalog?: { suppliers?: string[]; items?: string[]; categories?: string[] } };
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  // Una o varias fotos (páginas o tomas del MISMO albarán): hasta 40, 7 MB de base64 cada una y 28 MB en total.
  // Cada archivo lleva su tipo (foto o PDF). Se admite también el formato antiguo: images + media_type.
  const media0 = String(body.media_type ?? 'image/jpeg');
  const files = (Array.isArray(body.docs) && body.docs.length ? body.docs : (Array.isArray(body.images) && body.images.length ? body.images : [body.image]).map((x) => ({ media_type: media0, data: x })))
    .slice(0, 40).map((x) => ({ media: String(x?.media_type ?? 'image/jpeg'), data: String(x?.data ?? '').replace(/^data:[^,]*,/, '') })).filter((x) => x.data);
  const imgs = files.map((x) => x.data);
  if (!files.length || files.some((x) => !MEDIA.includes(x.media))) return json({ error: 'bad_image' }, 400);
  if (imgs.some((x) => x.length > MAX_B64) || imgs.reduce((n, x) => n + x.length, 0) > 4 * MAX_B64) return json({ error: 'too_big' }, 413);
  const hint = String(body.hint ?? '').slice(0, 800);
  const cat = body.catalog ?? {};
  const list = (a: unknown, n: number, each: number) => (Array.isArray(a) ? a : []).slice(0, n).map((x) => String(x).slice(0, each)).filter(Boolean);
  const sups = list(cat.suppliers, 200, 80), items = list(cat.items, 800, 90), cats = list(cat.categories, 80, 40);
  const catalogTxt = (sups.length || items.length)
    ? `\n\nPROVEEDORES QUE YA EXISTEN (para supplier_match):\n${sups.join(' | ') || '(ninguno)'}\n\nCATEGORÍAS QUE YA EXISTEN:\n${cats.join(' | ') || '(ninguna)'}\n\nPRODUCTOS QUE YA EXISTEN (para match de cada línea):\n${items.join(' | ') || '(ninguno)'}\n\nReglas: rellena supplier_match y match SOLO si es exactamente lo mismo; si no hay coincidencia clara, déjalos vacíos y rellena supplier_info y product para que se creen las fichas nuevas. Rellena siempre packs, units_per_pack y product (supplier_info y product son propuestas razonadas tuyas para crear la ficha: ahí sí puedes deducir categoría, unidad y formato; lo que no se pueda saber, vacío).`
    : '';

  if (body.mode === 'index') {
    const ri = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL, max_tokens: 2000, tools: [INDEX_TOOL], tool_choice: { type: 'auto' },
        messages: [{ role: 'user', content: [
          ...files.map((f) => (f.media === 'application/pdf' ? { type: 'document', source: { type: 'base64', media_type: f.media, data: f.data } } : { type: 'image', source: { type: 'base64', media_type: f.media, data: f.data } })),
          { type: 'text', text: 'Este archivo de un restaurante puede traer UN albarán/factura o VARIOS de números distintos (también de proveedores distintos). No leas las líneas: solo lista cada documento distinto con su número, fecha, proveedor, las páginas del archivo que ocupa y cuántas líneas de producto tiene aproximadamente. Una hoja sin líneas que repite la cabecera del mismo número es continuación de ese documento, no uno nuevo. Responde SOLO llamando a la herramienta listar_albaranes.' },
        ] }],
      }),
    });
    if (!ri.ok) { console.error('anthropic index', ri.status, (await ri.text()).slice(0, 300)); return json({ error: 'read_failed', status: ri.status }, 502); }
    const oi = await ri.json();
    const ui = (oi.content ?? []).find((c: { type: string }) => c.type === 'tool_use');
    const docs = Array.isArray(ui?.input?.docs) ? ui.input.docs.slice(0, 8) : [];
    return json({ ok: true, docs });
  }
  const only = body.only && body.only.number ? body.only : null;
  const part = body.part && Number(body.part.from) >= 1 && Number(body.part.to) >= Number(body.part.from) ? { from: Math.floor(Number(body.part.from)), to: Math.min(Math.floor(Number(body.part.to)), 400) } : null;
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 14000,   // un albarán de 45 líneas con su ficha propuesta por línea superaba los 6000 y la lectura salía cortada
      tools: [TOOL],
      tool_choice: { type: 'auto' },   // este modelo no admite forzar la herramienta: se le pide en el texto
      messages: [{
        role: 'user',
        content: [
          ...files.map((f) => (f.media === 'application/pdf' ? { type: 'document', source: { type: 'base64', media_type: f.media, data: f.data } } : { type: 'image', source: { type: 'base64', media_type: f.media, data: f.data } })),
          { type: 'text', text: (only ? `El archivo trae varios albaranes: lee SOLO el albarán nº ${String(only.number).slice(0, 40)}${only.pages ? ' (páginas ' + String(only.pages).slice(0, 20) + ')' : ''}${only.supplier ? ' de ' + String(only.supplier).slice(0, 60) : ''} e ignora los demás por completo. ` : '') + (part ? `El albarán es largo y se lee por trozos: devuelve SOLO las líneas de producto de la nº ${part.from} a la nº ${part.to}, contando de arriba abajo desde la primera línea de producto del albarán, sin saltarte ninguna ni repetir ninguna. Si hay menos, devuelve las que haya (o ninguna). La cabecera (proveedor, número, fecha y total) rellénala igualmente. ` : '') + (imgs.length > 1 ? `Son ${imgs.length} archivos del MISMO albarán (páginas o tomas distintas, pueden solaparse): léelos juntos y no repitas líneas. ` : '') + 'Esto es un albarán de entrega (o, a veces, una factura) de un proveedor de un restaurante en España (puede ser una foto torcida, con sombras, una pantalla o un PDF). Si es una factura, léela igual: las líneas de producto con su cantidad y su precio unitario sin IVA, y anota en notes que es una factura. Lee todas las líneas de producto con su cantidad entregada y, si constan, unidad y precio. Lo que no es un producto (portes, «servir el día…», «de pedido nº…», avisos) NO es una línea: va en notes. Una línea a 0,00 o de promoción es un regalo (gift). Si el albarán tiene columnas separadas de «Cajas» y «Unidades», la cantidad es la de la columna que tenga cifra; «C/6» en la descripción indica cómo se presenta el producto, no que la cantidad sean cajas: razona con el precio (si el precio unitario es el de una sola botella o pieza, son unidades sueltas y units_per_pack = 1). El importe de la línea ya lleva el descuento aplicado. No inventes nada: si un dato no se lee con claridad, déjalo vacío o null. Los números van con punto decimal (1,5 → 1.5). Si el archivo trae VARIOS albaranes (números distintos), lee solo el primero y avisa en notes de que hay más. Para no alargar la respuesta: si una línea tiene match, NO rellenes product; y omite packs y units_per_pack cuando valgan 1. Responde SOLO llamando a la herramienta registrar_albaran.' + catalogTxt + (hint ? '\nPedido que se espera (solo como ayuda para interpretar abreviaturas, no copies de aquí lo que no esté en el albarán):\n' + hint : '') },
        ],
      }],
    }),
  });
  if (!r.ok) {
    console.error('anthropic', r.status, (await r.text()).slice(0, 300));
    return json({ error: 'read_failed', status: r.status }, 502);
  }
  const out = await r.json();
  if (out.stop_reason === 'max_tokens') { console.error('albaran cortado por longitud', out.usage?.output_tokens); return json({ error: 'too_long' }, 422); }   // mejor avisar que devolver un albarán a medias
  const use = (out.content ?? []).find((c: { type: string }) => c.type === 'tool_use');
  if (!use?.input) return json({ error: 'unreadable' }, 422);
  const d = use.input as Record<string, unknown>;
  const lines = Array.isArray(d.lines) ? d.lines : [];
  return json({ ok: true, supplier: d.supplier ?? '', supplier_info: d.supplier_info ?? null, supplier_match: d.supplier_match ?? '', number: d.number ?? '', date: d.date ?? '', total: d.total ?? null, notes: d.notes ?? '', lines });
});
