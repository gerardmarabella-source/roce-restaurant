// Cola de accesos de la wifi de clientes. Solo la usa el programa del local (wifi-agente/), que no puede recibir llamadas desde fuera:
// pregunta aquí qué dispositivos esperan internet, se lo concede al controlador Omada y avisa del resultado.
// Secreto: WIFI_AGENT_KEY (clave larga inventada; la misma que lleva el programa del local). Sin ella, esta función no responde a nadie.
// Acciones (POST, cabecera x-agent-key):
//   {action:'pending'}                     → {items:[{id, client_mac, ap_mac, ssid, radio_id, site}]}  (las de los últimos 10 min sin conceder)
//   {action:'done', id, ok, error?}        → marca concedida (ok:true) o apunta el fallo (ok:false)
import { createClient } from 'npm:@supabase/supabase-js@2';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Comparación sin pistas de tiempo.
function same(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const key = Deno.env.get('WIFI_AGENT_KEY') ?? '';
  if (key.length < 24 || !same(req.headers.get('x-agent-key') ?? '', key)) return json({ error: 'unauthorized' }, 401);

  let b: any;
  try { b = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  if (b?.action === 'pending') {
    const since = new Date(Date.now() - 10 * 60_000).toISOString();
    const { data, error } = await db.from('wifi_access_requests')
      .select('id, client_mac, ap_mac, ssid, radio_id, site')
      .is('authorized_at', null).lt('attempts', 8).gte('created_at', since)
      .order('created_at').limit(20);
    if (error) return json({ error: 'db' }, 500);
    return json({ items: data ?? [] });
  }

  if (b?.action === 'done') {
    const id = String(b?.id ?? '');
    if (!UUID.test(id)) return json({ error: 'bad_request' }, 400);
    if (b?.ok === true) {
      await db.from('wifi_access_requests').update({ authorized_at: new Date().toISOString(), last_error: null }).eq('id', id);
    } else {
      const { data: cur } = await db.from('wifi_access_requests').select('attempts').eq('id', id).maybeSingle();
      await db.from('wifi_access_requests').update({ attempts: (cur?.attempts ?? 0) + 1, last_error: String(b?.error ?? '').slice(0, 300) }).eq('id', id);
    }
    return json({ ok: true });
  }

  return json({ error: 'bad_request' }, 400);
});
