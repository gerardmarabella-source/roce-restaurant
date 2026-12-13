// Ventas de Ágora → ROCE STOCK. SOLO LEE de Ágora (export de facturas); guarda las líneas en stock_agora_lines y
// llama a stock_agora_apply() para descontarlas. La lanza pg_cron cada noche (supabase/agora_ventas_cron.sql).
// Es idempotente: cada línea se identifica por documento y posición, así que repetirla no descuenta dos veces.
// No devuelve ventas ni importes por HTTP: el resultado queda en stock_agora_sync.
// Secretos (los mismos que agora-sync): AGORA_API_TOKEN y, opcional, AGORA_URL.
import { createClient } from 'npm:@supabase/supabase-js@2';

const SINCE = '2026-12-11';   // primer día de ventas que se importa
// Ya cargados a mano desde los informes de Ágora (agora_ventas_carga_1.sql): no se vuelven a importar.
const LOADED = (doc: string) => doc === 'F-1' || doc === 'TD-1' || (/^T-\d+$/.test(doc) && Number(doc.slice(2)) <= 64);
// Un refresco apuntado como complemento es el mixer de la copa, que su escandallo ya descuenta.
const MIXER = /^(PEPSI|KAS |7UP|AQUARADE|TONICA|LIPTON)/i;
const WINDOW = 14;            // días laborables que se vuelven a mirar (si un día no se cierra en caja, Ágora sigue apuntando en él)

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const madridToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
// Lo cobrado antes de las 7:00 pertenece al servicio de la noche anterior.
const serviceDay = (local: string) => (local.length > 12 && Number(local.slice(11, 13)) < 7 ? addDays(local.slice(0, 10), -1) : local.slice(0, 10));

// Líneas de un documento, con los complementos (leche, extra de Red Bull…) como líneas propias.
function linesOf(doc: any): any[] {
  const out: any[] = [];
  for (const item of doc.InvoiceItems ?? [doc]) {
    for (const l of item.Lines ?? []) {
      out.push(l);
      for (const a of l.Addins ?? []) if (!MIXER.test(String(a.ProductName ?? a.Name ?? ''))) out.push({ ...a, Quantity: (Number(a.Quantity) || 1) * (Number(l.Quantity) || 0) });
    }
  }
  return out;
}
const scrub = (v: any): any => Array.isArray(v) ? v.slice(0, 4).map(scrub)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !/customer|payment|user|address|cif|fiscal|company|signature|hash|qr/i.test(k)).map(([k, x]) => [k, scrub(x)]))
  : v;

Deno.serve(async (req) => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const token = (Deno.env.get('AGORA_API_TOKEN') ?? '').replace(/^\s*API\s*:\s*/i, '').trim();
  if (!token) return json({ ok: false, error: 'not_configured' }, 503);
  const base = (Deno.env.get('AGORA_URL') ?? 'https://roce.tpvvalencia.es').replace(/\/+$/, '');
  let body: any = {};
  try { body = await req.json(); } catch { /* sin cuerpo */ }
  const dry = body?.dry === true;   // solo lee y deja una muestra para revisar el formato; no guarda ventas ni toca el stock

  const { data: prev } = await db.from('stock_agora_sync').select('last_run').eq('id', 1).maybeSingle();
  if (prev?.last_run && Date.now() - Date.parse(prev.last_run) < 20_000) return json({ ok: true, skipped: true });
  await db.from('stock_agora_sync').upsert({ id: 1, last_run: new Date().toISOString() });

  if (dry && body?.diag === true) {   // qué admite el API de Ágora (solo lectura)
    const tries: unknown[] = [];
    const day = SINCE;
    for (const q of [`business-day=${day}&filter=Invoices&include-processed`, `business-day=${day}&filter=Invoices`, `business-day=${day}&filter=SalesOrders&include-processed`, `business-day=${day}&include-processed`, `business-day=${day}&filter=PosCloseOuts`, `business-day=${day}&filter=DeliveryNotes`, `filter=Invoices`, `business-day=${madridToday()}&filter=Invoices`]) {
      try {
        const r = await fetch(`${base}/api/export/?${q}`, { headers: { 'Api-Token': token, 'Accept': 'application/json' }, signal: AbortSignal.timeout(30_000) });
        const t = await r.text();
        let counts: unknown = null;
        try { counts = Object.fromEntries(Object.entries(JSON.parse(t)).map(([k, v]) => [k, Array.isArray(v) ? v.length : typeof v])); } catch { /* no es JSON */ }
        tries.push({ q, status: r.status, bytes: t.length, counts, text: counts ? undefined : t.slice(0, 250) });
      } catch (e) { tries.push({ q, error: String(e).slice(0, 150) }); }
    }
    await db.from('stock_agora_sync').upsert({ id: 1, last_run: new Date().toISOString(), ok: true, error: null, detail: { tries } });
    return json({ ok: true, diag: true });
  }

  try {
    const today = madridToday();
    let from = addDays(today, -WINDOW);
    if (from < SINCE) from = SINCE;
    const rows = new Map<string, any>();
    const perDay: Record<string, number> = {};
    const samples: any[] = [];
    let docs = 0;
    for (let d = from; d <= today; d = addDays(d, 1)) {
      const r = await fetch(`${base}/api/export/?business-day=${d}&filter=Invoices&include-processed`, { headers: { 'Api-Token': token }, signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error(`Ágora respondió ${r.status} al pedir el día ${d}: ${(await r.text()).slice(0, 180)}`);
      const invoices: any[] = (await r.json())?.Invoices ?? [];
      perDay[d] = invoices.length;
      for (const inv of invoices) {
        docs++;
        const local = String(inv.Date ?? '');
        // Si el formato no es el esperado no se escribe nada: es preferible parar a descontar mal.
        if (!dry && (!inv.Serie || inv.Number == null || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(local))) throw new Error('Formato inesperado: documento sin serie, número o fecha con hora');
        const day = serviceDay(local || d);
        if (day < SINCE) continue;
        const doc = `${inv.Serie}-${inv.Number}`;
        if (LOADED(doc) && !dry) continue;
        const lines = linesOf(inv);
        if (!dry && lines.some((l) => l.ProductId == null || !Number.isFinite(Number(l.Quantity)))) throw new Error(`Formato inesperado en ${doc}: línea sin producto o cantidad`);
        if (dry && samples.length < 3 && (!samples.length || lines.some((l) => l.Addins?.length || /menu/i.test(l.ProductName ?? '')))) samples.push(scrub(inv));
        lines.forEach((l, i) => {
          const qty = Number(l.Quantity);
          if (!qty) return;
          const name = String(l.ProductName ?? l.Name ?? '');
          const fmt = String(l.SaleFormatName ?? '');
          rows.set(`${doc}#${i}`, { doc, line: i, day, sold_at_local: local.slice(0, 19), product_id: l.ProductId ?? null, name, format: fmt, qty });
        });
      }
    }
    const list = [...rows.values()];
    if (dry) {
      await db.from('stock_agora_sync').upsert({ id: 1, last_run: new Date().toISOString(), ok: true, error: null, detail: { dry: true, docs, lines: list.length, perDay, samples } });
      return json({ ok: true, dry: true, docs, lines: list.length });
    }
    // Ágora da la hora local sin zona: se le pone el desfase de Madrid de ese día antes de guardarla.
    const offset = (local: string) => {
      const p = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Madrid', timeZoneName: 'longOffset' }).formatToParts(new Date(local + 'Z'));
      return (p.find((x) => x.type === 'timeZoneName')?.value ?? 'GMT+01:00').replace('GMT', '') || '+00:00';
    };
    const insert = list.map(({ sold_at_local, ...row }) => ({ ...row, sold_at: sold_at_local + offset(sold_at_local) }));
    for (let i = 0; i < insert.length; i += 500) {
      const { error } = await db.from('stock_agora_lines').upsert(insert.slice(i, i + 500), { onConflict: 'doc,line', ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    }
    const { data: res, error } = await db.rpc('stock_agora_apply');
    if (error) throw new Error(error.message);
    await db.from('stock_agora_sync').upsert({ id: 1, last_run: new Date().toISOString(), ok: true, error: null, detail: { docs, lines: list.length, perDay, ...res } });
    return json({ ok: true, docs, lines: list.length, ...res });
  } catch (e) {
    await db.from('stock_agora_sync').upsert({ id: 1, last_run: new Date().toISOString(), ok: false, error: String((e as Error).message).slice(0, 300) });
    return json({ ok: false }, 502);
  }
});
