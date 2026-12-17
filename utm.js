/* ROCE · Contador de visitas por enlace de campaña (influencers).
   Si la dirección trae ?utm_source=<origen>, avisa a la base de datos (función utm_track) para sumar una visita a ese enlace.
   Sin cookies, sin almacenamiento en el dispositivo, sin IP ni datos personales: solo origen, medio, campaña y la página de entrada.
   Un origen que no esté dado de alta en el panel (Influencers) se ignora. No toca la dirección ni el Píxel/Tag Manager. */
(function () {
  var cfg = window.ROCE_BACKEND || {};
  if (!cfg.url || !cfg.anonKey || !window.URLSearchParams) return;
  var q = new URLSearchParams(location.search), src = String(q.get('utm_source') || '').toLowerCase();
  if (!/^[a-z0-9_-]{2,40}$/.test(src)) return;
  try {
    fetch(cfg.url + '/rest/v1/rpc/utm_track', {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json', apikey: cfg.anonKey, Authorization: 'Bearer ' + cfg.anonKey },
      body: JSON.stringify({ p_source: src, p_medium: q.get('utm_medium') || '', p_campaign: q.get('utm_campaign') || '', p_path: location.pathname })
    }).catch(function () { /* sin conexión: no pasa nada */ });
  } catch (e) { /* navegador antiguo */ }
})();
