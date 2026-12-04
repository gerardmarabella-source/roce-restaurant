/* ROCE · Panel · Tiempo real compartido.
   Una sola conexión (websocket de Supabase Realtime) para TODO el panel: eventos, reservas, asistencia, listas, equipo y todo RoceCover.
   Cada pantalla se apunta con A.live.on(tablas, función) y recibe un aviso (agrupado, sin repeticiones) cuando cambia alguna de esas tablas.
   - Respeta los permisos: solo llegan los cambios que esa persona ya puede ver (Supabase aplica las políticas RLS a cada aviso).
   - Si falta alguna tabla en la publicación `supabase_realtime`, solo esa tabla queda sin directo (sigue el refresco periódico) y el resto funciona.
   - Si la función devuelve `false` es que la pantalla está ocupada (ventana abierta, escribiendo…): se vuelve a avisar en cuanto se libere.
   - Si el canal se corta, se reconecta solo y mientras tanto cada pantalla se refresca por consulta periódica. */
(function () {
  'use strict';
  var A = window.ROCE_ADMIN; if (!A) return;
  var TZ = A.TZ || 'Europe/Madrid';
  var TICK_MS = 6000, SAFETY_MS = 5 * 60000, FALLBACK_MS = 30000, DEBOUNCE_MS = 250;
  var CORE = ['table_bookings', 'table_booking_tables', 'dining_blocks', 'app_orders'];   // las que ya estaban en la publicación
  var L = { ws: null, joined: false, hb: null, ref: 0, tok: '', backoff: 0, next: 0, lastMsg: 0, joinSet: [], bad: {}, tries: 0, fire: null, queue: {} };
  var subs = [];
  var st = { ok: false, fails: 0, last: 0, busy: false };

  function wanted() {
    var set = {}; subs.forEach(function (s) { s.tables.forEach(function (t) { set[t] = 1; }); });
    return Object.keys(set).filter(function (t) { return !L.bad[t]; }).sort();
  }
  function session() { var s = A.session && A.session(); return s && s.access_token ? s : null; }

  // ─── Estado y aviso «En vivo» ───────────────────────────────────────
  function good() { st.ok = true; st.fails = 0; st.last = Date.now(); badge(); }
  function bad() { st.fails++; if (st.fails >= 2 || navigator.onLine === false) st.ok = false; badge(); }
  // Con el aviso en rojo se comprueba la conexión con una consulta mínima, aunque la pantalla esté ocupada.
  function ping() {
    if (st.busy || document.hidden || !session()) return;
    st.busy = true;
    A.api('dining_blocks?select=id&limit=1').then(good).catch(bad).then(function () { st.busy = false; });
  }
  function badge() {
    var b = document.getElementById('mtLive'), on = !!session();
    if (!b) {
      if (!on) return;
      b = document.createElement('div'); b.id = 'mtLive'; b.setAttribute('role', 'status');
      b.style.cssText = 'position:fixed;right:0.8rem;bottom:0.8rem;z-index:20;padding:0.25rem 0.6rem;border-radius:999px;background:#0a0a0a;color:#fff;font:600 0.68rem/1.2 inherit;letter-spacing:0.04em;opacity:0.85;pointer-events:none';
      document.body.appendChild(b);
    }
    b.style.display = on ? '' : 'none'; if (!on) return;
    var t = st.last ? new Intl.DateTimeFormat('es-ES', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(st.last)) : '';
    // «Al instante» solo si el canal está recibiendo ahora (latidos recientes); si no, hora de la última actualización; en ámbar si hace rato.
    var age = st.last ? Date.now() - st.last : Infinity, chan = L.joined && L.lastMsg && Date.now() - L.lastMsg < 70000;
    var dot = '#ff6b5e', txt = 'Sin conexión · reintentando';
    if (st.ok) {
      if (chan) { dot = '#3ddc84'; txt = 'En vivo · al instante'; }
      else if (age < 30000) { dot = '#3ddc84'; txt = 'En vivo · ' + t; }
      else { dot = '#f5c04a'; txt = 'Actualizando… · última ' + (t || '—'); }
    }
    b.innerHTML = '<span style="color:' + dot + '">●</span> ' + txt;
  }
  window.addEventListener('online', function () { st.fails = 0; ping(); connect(); });

  // ─── Pantallas apuntadas ────────────────────────────────────────────
  // on(tablas, función, {poll: ms}) → la función recibe {tabla: true} con lo que ha cambiado (o null si es una comprobación periódica).
  function on(tables, fn, opt) {
    var s = { tables: tables.slice(), fn: fn, poll: (opt && opt.poll) || FALLBACK_MS, last: Date.now(), dirty: false };
    subs.push(s); clearTimeout(L.boot); L.boot = setTimeout(connect, 0);
    if (L.ws && wanted().some(function (t) { return L.joinSet.indexOf(t) === -1; })) drop(true);   // tabla nueva: se reabre el canal con ella
    return s;
  }
  function run(s, changed) {
    if (document.hidden) { s.dirty = true; return; }
    var r; try { r = s.fn(changed); } catch (e) { r = undefined; }
    if (r === false) { s.dirty = true; return; }
    s.dirty = false; s.last = Date.now();
    if (r && r.then) r.then(good, bad);
  }
  function flush() {
    var q = L.queue; L.queue = {}; L.fire = null;
    subs.forEach(function (s) {
      var hit = {}, any = false;
      s.tables.forEach(function (t) { if (q[t]) { hit[t] = true; any = true; } });
      if (any) run(s, hit);
    });
  }
  // Cada pantalla se comprueba por consulta si el canal no cubre sus tablas, si lleva mucho sin actualizarse, o si quedó pendiente por estar ocupada.
  function sweep() {
    var now = Date.now();
    subs.forEach(function (s) {
      var covered = L.joined && s.tables.some(function (t) { return L.joinSet.indexOf(t) !== -1; });
      var all = L.joined && s.tables.every(function (t) { return L.joinSet.indexOf(t) !== -1; });
      if (s.dirty) run(s, null);
      else if (!all && now - s.last > s.poll) run(s, null);                // sin directo (total o parcial): consulta periódica
      else if (covered && now - s.last > SAFETY_MS) run(s, null);          // seguro de vida por si se perdió algún aviso
    });
  }

  // ─── Conexión ───────────────────────────────────────────────────────
  function send(topic, event, payload) { try { L.ws.send(JSON.stringify({ topic: topic, event: event, payload: payload, ref: String(++L.ref) })); } catch (e) { /* se reconecta */ } }
  function drop(now) {
    clearInterval(L.hb);
    if (L.ws) { var w = L.ws; L.ws = null; w.onclose = null; w.onerror = null; try { w.close(); } catch (e) { /* ya cerrado */ } }
    L.joined = false;
    if (now) { L.next = 0; } else { L.backoff = Math.min(60000, (L.backoff || 2000) * 2); L.next = Date.now() + L.backoff; }
    badge();
  }
  function connect() {
    var s = session(); if (!s || L.ws || Date.now() < L.next || !subs.length) return;
    var set = wanted(); if (!set.length) return;
    var ws; try { ws = new WebSocket(A.cfg.url.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(A.cfg.anonKey) + '&vsn=1.0.0'); } catch (e) { return; }
    L.ws = ws; L.joined = false; L.tok = s.access_token; L.joinSet = set;
    ws.onopen = function () {
      send('realtime:rc-live', 'phx_join', { config: { broadcast: { ack: false, self: false }, presence: { key: '' }, postgres_changes: set.map(function (t) { return { event: '*', schema: 'public', table: t }; }) }, access_token: L.tok });
      L.hb = setInterval(function () {
        send('phoenix', 'heartbeat', {});
        var s2 = session(); if (s2 && s2.access_token !== L.tok) { L.tok = s2.access_token; send('realtime:rc-live', 'access_token', { access_token: L.tok }); }
      }, 25000);
    };
    ws.onmessage = function (m) {
      var d; try { d = JSON.parse(m.data); } catch (e) { return; }
      L.lastMsg = Date.now();
      if (d.event === 'phx_reply' && d.topic === 'realtime:rc-live') {
        if (d.payload && d.payload.status === 'ok') {
          L.joined = true; L.backoff = 0; L.tries = 0; good();
          var t0 = Date.now(), again = L.was; L.was = true; subs.forEach(function (x) { if (again || t0 - x.last > 20000) x.dirty = true; });   // tras un corte se pone todo al día (pudo perderse algún aviso); la primera vez, solo lo que lleva rato sin actualizarse
          sweep();
        } else rejected(d.payload);
      } else if (d.event === 'postgres_changes') {
        var tb = d.payload && d.payload.data && d.payload.data.table; if (tb) L.queue[tb] = true;
        clearTimeout(L.fire); L.fire = setTimeout(flush, DEBOUNCE_MS);
      } else if (d.event === 'phx_close' || d.event === 'phx_error') drop(false);
    };
    ws.onclose = function () { drop(false); }; ws.onerror = function () { try { ws.close(); } catch (e) { /* ya cerrado */ } };
  }
  // Supabase rechaza el canal entero si UNA tabla no está en la publicación: se apartan las tablas que den error (o, si no dice cuáles, todas las nuevas) y se reintenta.
  function rejected(p) {
    var txt = ''; try { txt = JSON.stringify(p || {}); } catch (e) { /* sin detalle */ }
    var named = [], re = /table:\s*([a-z_0-9]+)/g, m; while ((m = re.exec(txt))) named.push(m[1]);
    var before = Object.keys(L.bad).length;
    if (named.length) named.forEach(function (t) { L.bad[t] = true; });
    else if (/publication|realtime is enabled|subscribe to changes/i.test(txt)) wanted().forEach(function (t) { if (CORE.indexOf(t) === -1) L.bad[t] = true; });
    drop(false);
    if (Object.keys(L.bad).length > before && ++L.tries <= 4) L.next = Date.now() + 500;   // reintento rápido sin las tablas que fallan
  }

  // Cada 6 s: reconecta, detecta un canal muerto, y comprueba pantallas pendientes o sin directo.
  setInterval(function () {
    if (!session()) { badge(); return; }
    if (L.joined && L.lastMsg && Date.now() - L.lastMsg > 70000) drop(false);   // el canal murió sin avisar (portátil dormido, cambio de red…)
    connect(); sweep();
    if (!st.ok || Date.now() - st.last > 60000) ping();
    badge();
  }, TICK_MS);
  // Cada 10 min se vuelve a intentar con las tablas apartadas (por si ya se añadieron a la publicación).
  setInterval(function () { if (Object.keys(L.bad).length) { L.bad = {}; L.tries = 0; if (L.ws) drop(true); } }, 10 * 60000);
  // Al volver a la pestaña o despertar el ordenador: se pone todo al día ya, sin esperar a los 6 s.
  function wake() {
    if (document.hidden) return; badge();
    var now = Date.now();
    subs.forEach(function (s) { if (s.dirty || now - s.last > 15000) { s.dirty = true; } });
    connect(); sweep(); if (!L.joined) ping();
  }
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('focus', wake);

  // Pantallas del panel general (eventos, reservas, asistencia, listas, equipo): las gestiona admin/index.html.
  if (A.tabsLive) on(['events', 'bookings', 'invoices', 'guest_lists', 'guest_list_entries', 'admins'], A.tabsLive, { poll: 20000 });

  A.live = {
    on: on, ok: good, fail: bad, ping: ping, badge: badge, connect: connect,
    joined: function () { return L.joined; },
    // ¿Este nombre de tabla llega en directo ahora mismo?
    covers: function (t) { return L.joined && L.joinSet.indexOf(t) !== -1; }
  };
})();
