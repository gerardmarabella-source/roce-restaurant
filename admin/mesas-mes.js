/* RoceCover · Mes: los comensales de cada día del mes de un vistazo (calendario).
   Todo se calcula en el navegador con las reservas del mes elegido (nada que configurar). Lo ve todo el que entra en RoceCover. */
(function () {
  'use strict';
  var A = window.ROCE_ADMIN; if (!A) return;
  var esc = A.esc, api = A.api, TZ = A.TZ;
  var M = { month: '', data: null, loading: false, err: '' };

  var DAYF = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });
  function today() { return DAYF.format(new Date()); }
  function addDays(d, n) { var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function shiftMonth(m, n) { var y = +m.slice(0, 4), k = +m.slice(5, 7) - 1 + n; y += Math.floor(k / 12); k = ((k % 12) + 12) % 12; return y + '-' + ('0' + (k + 1)).slice(-2); }
  function daysIn(m) { return new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate(); }
  function monthName(m) { var t = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(m + '-01T12:00:00Z')).replace(' de ', ' '); return t.charAt(0).toUpperCase() + t.slice(1); }
  function num(n) { return Math.round(n).toLocaleString('es-ES'); }
  // Día de servicio: lo de madrugada (antes de las 05:00) cuenta como el día anterior, igual que en la pantalla Día.
  function svcDay(iso) { return DAYF.format(new Date(Date.parse(iso) - 5 * 3600e3)); }

  function compute() {
    var m = M.month, n = daysIn(m), now = Date.now(), days = {};
    for (var i = 1; i <= n; i++) days[m + '-' + ('0' + i).slice(-2)] = { pax: 0, res: 0, day: 0, night: 0, pend: 0 };
    M.data.rows.forEach(function (b) {
      if (String(b.notes || '').indexOf('Pedido de la app') === 0) return;   // los pedidos de la app no son reservas de mesa
      var d = days[svcDay(b.starts_at)]; if (!d) return;
      if (b.status === 'confirmed' || b.status === 'seated' || b.status === 'completed') {
        d.pax += b.party; d.res++;
        if (b.ambience === 'night') d.night += b.party; else d.day += b.party;
      } else if (b.status === 'pending' && new Date(b.hold_until).getTime() > now) d.pend += b.party;   // esperando la tarjeta: aún no cuenta
    });
    var c = { days: days, pax: 0, res: 0, open: 0, max: 0, best: '', pend: 0 };
    Object.keys(days).forEach(function (k) {
      var d = days[k]; c.pax += d.pax; c.res += d.res; c.pend += d.pend;
      if (d.pax > 0) c.open++;
      if (d.pax > c.max) { c.max = d.pax; c.best = k; }
    });
    return c;
  }

  function kpi(label, value, sub) { return '<div class="st-kpi"><span>' + esc(label) + '</span><b>' + esc(String(value)) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>'; }

  function render(body) {
    var m = M.month || (M.month = today().slice(0, 7)), t = today();
    var head = '<div class="mm-head"><button type="button" class="ad-btn is-ghost" data-mm="-1" aria-label="Mes anterior">‹</button>' +
      '<h2 class="mm-title">' + esc(monthName(m)) + '</h2>' +
      '<button type="button" class="ad-btn is-ghost" data-mm="1" aria-label="Mes siguiente">›</button>' +
      '<button type="button" class="ad-btn is-ghost" data-mm="today"' + (m === t.slice(0, 7) ? ' disabled' : '') + '>Hoy</button></div>';
    if (M.err) { body.innerHTML = head + '<p class="ad-empty">No se han podido cargar las reservas: ' + esc(M.err) + '</p>'; bind(body); return; }
    if (!M.data) { body.innerHTML = head + '<p class="ad-meta">Cargando…</p>'; bind(body); return; }
    var c = compute(), first = new Date(m + '-01T12:00:00Z').getUTCDay(), off = (first + 6) % 7, n = daysIn(m);
    var kpis = '<div class="st-kpis">' +
      kpi('Comensales', num(c.pax), num(c.res) + ' reservas') +
      kpi('Media por día con reservas', c.open ? num(c.pax / c.open) : '—', c.open + (c.open === 1 ? ' día' : ' días') + ' con reservas') +
      kpi('Mejor día', c.max ? num(c.max) : '—', c.best ? new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric' }).format(new Date(c.best + 'T12:00:00Z')) : 'sin reservas') +
      (c.pend ? kpi('Sin confirmar', num(c.pend), 'esperando la tarjeta: no cuentan aún') : '') + '</div>';
    var grid = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(function (d) { return '<div class="mm-dow">' + d + '</div>'; }).join('');
    for (var i = 0; i < off; i++) grid += '<div class="mm-blank"></div>';
    for (var k = 1; k <= n; k++) {
      var key = m + '-' + ('0' + k).slice(-2), d = c.days[key], pct = c.max ? Math.round(d.pax / c.max * 100) : 0;
      grid += '<button type="button" class="mm-day' + (key === t ? ' is-today' : '') + (key < t ? ' is-past' : '') + (d.pax ? '' : ' is-empty') + '" data-day="' + key + '" title="' + esc(d.pax + ' comensales · ' + d.res + ' reservas') + '">' +
        '<span class="mm-n">' + k + '</span><b class="mm-pax">' + (d.pax ? d.pax : '·') + '</b>' +
        '<small class="mm-sub">' + (d.pax ? d.res + ' res.' : '') + (d.pend ? ' · +' + d.pend + ' pend.' : '') + '</small>' +
        '<small class="mm-split">' + (d.day || d.night ? 'día ' + d.day + ' · noche ' + d.night : '') + '</small>' +
        '<i class="mm-bar" style="width:' + pct + '%"></i></button>';
    }
    body.innerHTML = head + kpis + '<div class="mm-grid" role="grid" aria-label="Comensales por día">' + grid + '</div>' +
      '<p class="ad-meta">Suma las personas de las reservas confirmadas, sentadas y terminadas (sin anuladas ni no-shows ni pedidos de la app). «Día» y «noche» son los dos espacios, Coffee, Bakery &amp; Kitchen y Restaurant &amp; Cocktails. Toca un día para abrirlo.</p>';
    bind(body);
  }

  function bind(body) {
    [].forEach.call(body.querySelectorAll('[data-mm]'), function (b) {
      b.addEventListener('click', function () {
        var v = b.dataset.mm;
        M.month = v === 'today' ? today().slice(0, 7) : shiftMonth(M.month, +v);
        M.data = null; render(body); load(body);
      });
    });
    [].forEach.call(body.querySelectorAll('[data-day]'), function (b) { b.addEventListener('click', function () { if (A.mesasGoDay) A.mesasGoDay(b.dataset.day); }); });
  }

  var seq = 0;
  function load(body) {
    var m = M.month || (M.month = today().slice(0, 7)), me = ++seq;
    var from = A.madridToISO(m + '-01T05:00'), to = A.madridToISO(shiftMonth(m, 1) + '-01T05:00');
    M.loading = true; M.err = '';
    return api('table_bookings?select=starts_at,party,status,hold_until,ambience,notes&starts_at=gte.' + encodeURIComponent(from) + '&starts_at=lt.' + encodeURIComponent(to) + '&order=starts_at&limit=5000')
      .then(function (rows) { if (me !== seq) return; M.data = { rows: rows || [] }; M.loading = false; render(body); })
      .catch(function (e) { if (me !== seq) return; M.loading = false; M.err = (e && e.message) || 'error'; render(body); });
  }

  A.renderMonth = function (body) { render(body); if (!M.data && !M.loading) load(body); };
  // En directo: el canal compartido vuelve a pedir el mes (con límite de frecuencia).
  A.reloadMonth = function () { var b = document.getElementById('mtBody'); if (!b || M.loading) return; return load(b); };
})();
