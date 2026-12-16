// Portal de la wifi de clientes (wifi/index.html). Recibe el email del cliente, lo guarda (tabla wifi_leads, ver supabase/wifi_portal.sql)
// y, solo si marcó la casilla de novedades, lo añade a la lista de Brevo.
// Secretos: BREVO_API_KEY (el mismo que booking-email); BREVO_LIST_WIFI = id numérico de la lista de Brevo para quien pide novedades
// (si falta, el email se guarda igual pero no se envía a Brevo).
// Acceso a internet: los datos del portal (`ctx`: clientMac, apMac, ssidName, radioId, site) se apuntan en wifi_access_requests
// (supabase/wifi_acceso.sql) y el programa del local (wifi-agente/, vía la función wifi-agent) se lo concede al controlador Omada.
// La página pregunta con {action:'status', rid} hasta que la petición está concedida. La MAC no se guarda junto al email y se borra a los 2 días.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const EMAIL = /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]{2,}$/;
const MAC = /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean = (v: unknown, max = 64) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  let b: any;
  try { b = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // La página pregunta si el programa del local ya ha concedido el acceso (rid = id de la petición, imposible de adivinar).
  if (b?.action === 'status') {
    const rid = clean(b?.rid, 40);
    if (!UUID.test(rid)) return json({ error: 'bad_request' }, 400);
    const { data } = await db.from('wifi_access_requests').select('authorized_at').eq('id', rid).maybeSingle();
    return json({ authorized: !!data?.authorized_at });
  }

  // Trampa para robots: el campo «website» está oculto; si viene relleno se responde «bien» sin guardar nada.
  if (b?.website) return json({ ok: true });

  const email = String(b?.email ?? '').trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) return json({ error: 'email' }, 400);
  if (b?.terms !== true) return json({ error: 'terms' }, 400);
  const lang = b?.lang === 'en' ? 'en' : 'es';
  const news = b?.news === true;

  const { data: optin, error } = await db.rpc('wifi_register', { p_email: email, p_lang: lang, p_news: news });
  if (error) { console.error('wifi_register:', error.message); return json({ error: 'save' }, 500); }

  // Brevo: solo con consentimiento de novedades. Un fallo aquí no impide dar el wifi: el cliente ya está guardado y se puede reintentar.
  const key = Deno.env.get('BREVO_API_KEY') ?? '';
  const list = Number(Deno.env.get('BREVO_LIST_WIFI') ?? '0');
  if (optin === true && key && list > 0) {
    try {
      const r = await fetch('https://api.brevo.com/v3/contacts', {
        method: 'POST',
        headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ email, updateEnabled: true, listIds: [list] }),
      });
      if (r.ok) await db.from('wifi_leads').update({ brevo_synced_at: new Date().toISOString() }).ilike('email', email);
      else console.error('brevo wifi:', r.status, (await r.text()).slice(0, 200));
    } catch (e) { console.error('brevo wifi:', String(e)); }
  }

  // Acceso a internet: se apunta la petición para que el programa del local se la conceda al controlador.
  let rid: string | null = null;
  const ctx = b?.ctx ?? {};
  const mac = clean(ctx.clientMac, 17);
  if (MAC.test(mac)) {
    const norm = mac.toUpperCase().replace(/:/g, '-');
    await db.from('wifi_access_requests').delete().lt('created_at', new Date(Date.now() - 2 * 86400_000).toISOString());
    const radio = Number.parseInt(clean(ctx.radioId, 3), 10);
    const { data: row, error: e2 } = await db.from('wifi_access_requests').insert({
      client_mac: norm, ap_mac: clean(ctx.apMac, 17).toUpperCase().replace(/:/g, '-') || null, ssid: clean(ctx.ssidName) || null,
      radio_id: Number.isFinite(radio) ? radio : null, site: clean(ctx.site) || null,
    }).select('id').single();
    if (e2) console.error('wifi_access_requests:', e2.message); else rid = row.id;
  }

  return json({ ok: true, rid });
});
