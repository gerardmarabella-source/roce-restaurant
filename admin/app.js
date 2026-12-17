/* Panel ROCE · núcleo: sesión, API, pestañas de Eventos, Reservas, Asistencia, Listas y Equipo (antes dentro de index.html). */
(function () {
  var cfg = window.ROCE_BACKEND || {};
  var A_ui = (window.ROCE_ADMIN || {}).ui;   // ventanas y formularios compartidos (admin/ui.js)
  var TZ = 'Europe/Madrid';
  var SESSION_KEY = 'roce_admin_session';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  if (!cfg.url || !cfg.anonKey) {
    document.body.innerHTML = '<div class="ad-login"><h1>Panel<br>ROCE</h1><p class="ad-msg is-error">Falta conectar la base de datos: rellena url y anonKey en eventos/config.js (guía en supabase/LEEME.md).</p></div>';
    return;
  }

  // ─── Sesión y API ───────────────────────────────────────────────────
  var session = null;
  try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) {}
  function saveSession(s) { session = s; try { s ? localStorage.setItem(SESSION_KEY, JSON.stringify(s)) : localStorage.removeItem(SESSION_KEY); } catch (e) {} }

  function auth(path, body) {
    return fetch(cfg.url + '/auth/v1/' + path, { method: 'POST', headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error_description || d.msg || d.message || 'auth'); return d; }); });
  }
  function toSession(d) { return { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in - 60) * 1000, email: (d.user && d.user.email) || (session && session.email) || '' }; }
  // Varias pestañas con RoceCover: si otra ya renovó la sesión (el token de renovación solo vale una vez), se usa esa en vez de renovar otra vez
  // (si no, esta pestaña se quedaba con una sesión caducada y todo salía «Sin conexión»). Y en una misma pestaña no se renueva dos veces a la vez.
  var refreshing = null;
  function adoptStored() {
    try {
      var st = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (st && st.access_token && st.expires_at > Date.now() && (!session || st.access_token !== session.access_token)) { session = st; return true; }
    } catch (e) {}
    return false;
  }
  window.addEventListener('storage', function (e) { if (e.key === SESSION_KEY) adoptStored(); });
  function refresh() {
    if (adoptStored()) return Promise.resolve();
    if (!session || !session.refresh_token) return Promise.reject(new Error('sin sesión'));
    if (refreshing) return refreshing;
    refreshing = auth('token?grant_type=refresh_token', { refresh_token: session.refresh_token }).then(function (d) { saveSession(toSession(d)); })
      .catch(function (e) {
        if (adoptStored()) return;
        // «Invalid Refresh Token…»: la sesión guardada ya no vale (se abrió en otro sitio, se cambió la contraseña o caducó). Se dice qué hacer.
        if (/refresh.?token|session.?(not.?found|expired)|jwt/i.test(String(e && e.message))) { e = new Error('Tu sesión ha caducado o se ha abierto en otro dispositivo. Pulsa «Salir» (arriba a la derecha) y vuelve a entrar; lo que has escrito no se ha guardado.'); e.code = 'session_expired'; }
        throw e;
      })
      .then(function () { refreshing = null; }, function (e) { refreshing = null; throw e; });
    return refreshing;
  }
  function api(path, opt) {
    opt = opt || {};
    function go() {
      var h = { apikey: cfg.anonKey, Authorization: 'Bearer ' + session.access_token };
      if (opt.body !== undefined) h['Content-Type'] = 'application/json';
      if (opt.prefer) h.Prefer = opt.prefer;
      return fetch(cfg.url + '/rest/v1/' + path, { method: opt.method || 'GET', headers: h, body: opt.body !== undefined ? JSON.stringify(opt.body) : undefined });
    }
    var pre = session && session.expires_at < Date.now() ? refresh() : Promise.resolve();
    return pre.then(go).then(function (r) {
      if (r.status === 401) return refresh().then(go);
      return r;
    }).then(function (r) {
      if (r.status === 204) return null;
      return r.text().then(function (txt) {
        var d = txt ? JSON.parse(txt) : null;
        if (!r.ok) { var e = new Error((d && (d.message || d.hint)) || ('Error ' + r.status)); e.code = d && d.code; throw e; }
        return d;
      });
    });
  }

  // ─── Fechas (Valencia) ──────────────────────────────────────────────
  function madridParts(date) {
    var p = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date).forEach(function (x) { p[x.type] = x.value; });
    return p;
  }
  function toInputValue(iso) { var p = madridParts(new Date(iso)); return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute; }
  // "2026-12-17T21:30" (hora de Valencia) → ISO con el desfase correcto (invierno/verano).
  function madridToISO(v) {
    var tries = ['+01:00', '+02:00'];
    for (var i = 0; i < tries.length; i++) {
      var d = new Date(v + ':00' + tries[i]);
      if (toInputValue(d.toISOString()) === v) return d.toISOString();
    }
    return new Date(v + ':00+01:00').toISOString();
  }
  function fmtDate(iso, opts) { return new Intl.DateTimeFormat('es-ES', Object.assign({ timeZone: TZ }, opts)).format(new Date(iso)); }
  function money(c) { return c === 0 ? 'Gratis' : (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' }); }

  // ─── Mensajes ───────────────────────────────────────────────────────
  var msgTimer;
  function flash(text, kind) { var m = $('appMsg'); m.textContent = text; m.className = 'ad-msg' + (kind ? ' is-' + kind : ''); m.hidden = false; clearTimeout(msgTimer); if (kind !== 'error') msgTimer = setTimeout(function () { m.hidden = true; }, 3500); window.scrollTo({ top: 0, behavior: 'smooth' }); }

  // ─── Entrar / salir ─────────────────────────────────────────────────
  function showLogin(msg) {
    $('appView').hidden = true; $('resetView').hidden = true; $('loginView').hidden = false;
    var m = $('loginMsg'); m.hidden = !msg; m.textContent = msg || '';
  }
  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    auth('token?grant_type=password', { email: $('lEmail').value.trim(), password: $('lPass').value })
      .then(function (d) { saveSession(toSession(d)); return start(); })
      .catch(function () { showLogin('Email o contraseña incorrectos.'); });
  });
  $('logout').addEventListener('click', function () { saveSession(null); showLogin(''); });

  // Recuperar la contraseña: se pide el enlace por email y, al abrirlo, se llega aquí con una sesión temporal para elegir la nueva.
  $('forgot').addEventListener('click', function () {
    var em = $('lEmail').value.trim();
    if (!em) { showLogin('Escribe tu email arriba y vuelve a pulsar «He olvidado mi contraseña».'); $('lEmail').focus(); return; }
    $('forgot').disabled = true;
    auth('recover?redirect_to=' + encodeURIComponent(location.origin + '/admin/'), { email: em })
      .then(function () { showLogin('Si ese email tiene cuenta, te hemos enviado un enlace para cambiar la contraseña. Mira también el spam.'); $('loginMsg').classList.remove('is-error'); })
      .catch(function (x) { showLogin('No se ha podido enviar el enlace: ' + x.message); $('loginMsg').classList.add('is-error'); })
      .then(function () { $('forgot').disabled = false; });
  });
  var resetTok = null;
  function showReset(msg) { $('appView').hidden = true; $('loginView').hidden = true; $('resetView').hidden = false; var m = $('resetMsg'); m.hidden = !msg; m.textContent = msg || ''; }
  $('resetForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var a = $('rNew').value, b = $('rNew2').value;
    if (a.length < 8) { showReset('La contraseña debe tener al menos 8 caracteres.'); return; }
    if (a !== b) { showReset('Las dos contraseñas no coinciden.'); return; }
    $('rSave').disabled = true;
    fetch(cfg.url + '/auth/v1/user', { method: 'PUT', headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + resetTok.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ password: a }) })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.msg || d.message || d.error_description || 'error'); return d; }); })
      .then(function (u) {
        saveSession({ access_token: resetTok.access_token, refresh_token: resetTok.refresh_token, expires_at: resetTok.expires_at, email: u.email || '' });
        resetTok = null; $('resetView').hidden = true; return start();
      })
      .catch(function (x) { showReset('No se ha podido guardar: ' + x.message); })
      .then(function () { $('rSave').disabled = false; });
  });

  // Pestañas que puede usar esta cuenta (las define un administrador en Equipo). Equipo/"Mi cuenta" siempre se ve.
  // Permisos: las cinco pestañas (events, bookings, checkin, lists, tables) y, dentro de cada una, permisos de detalle.
  // Un permiso de detalle solo tiene sentido con su pestaña (parent).
  var PERMS = [
    { group: 'Eventos', items: [['events', 'Ver eventos'], ['events_edit', 'Crear, editar, duplicar y publicar', 'events'], ['events_delete', 'Borrar eventos', 'events']] },
    { group: 'Reservas de eventos', items: [['bookings', 'Ver reservas'], ['bookings_manage', 'Cancelar, marcar cobrado y cambiar email', 'bookings']] },
    { group: 'Asistencia', items: [['checkin', 'Marcar llegadas en la puerta']] },
    { group: 'Listas', items: [['lists', 'Listas de invitados']] },
    { group: 'RoceCover', items: [['tables', 'Día: ver, crear y editar reservas de mesa'], ['tables_wait', 'Lista de espera', 'tables'], ['tables_crm', 'Clientes: fichas, notas y bloqueo de clientes', 'tables'], ['tables_accounts', 'Cuentas empresa: saldos, datos fiscales y cargos', 'tables'], ['tables_blocks', 'Bloquear mesas (retener una mesa mientras se espera una reserva; no se da por defecto)', 'tables'], ['tables_stats', 'Estadísticas y actividad (no se da por defecto)', 'tables'], ['tables_config', 'Configuración: zonas, horarios, mesas, prescriptores, cierres', 'tables'], ['tables_charge', 'Cobrar tarjetas (no vino / anulación tardía)', 'tables']] },
    { group: 'Trastienda', items: [['stock', 'Ver Trastienda: inventario, proveedores, pedidos y previsión'], ['stock_edit', 'Editar: productos, proveedores, escandallos, aprobar pedidos y recepciones', 'stock'], ['stock_count', 'Recuento y ajustes de stock: recuentos, mermas y correcciones (cada cambio se avisa por email a bill@roce.es; no se da por defecto)', 'stock'], ['stock_approve', 'Aprobar facturas: aprobarlas y reabrirlas para subirlas a la gestoría (la administración siempre puede; no se da por defecto)', 'stock_edit']] },
    { group: 'Ventas (Ágora)', items: [['sales', 'Ver las ventas de Ágora: cierres de caja, propinas y márgenes (datos del TPV, solo lectura)']] },
    { group: 'Personal (RRHH)', items: [['hr', 'Ver personal de SU EQUIPO: él mismo y quienes tiene debajo en el organigrama (turnos, vacaciones y fichajes; sin sueldos ni datos personales)'], ['hr_all', 'Ver a TODA la plantilla, no solo a su equipo (Dirección / RRHH)', 'hr', true], ['hr_edit', 'Editar: altas y bajas, turnos, vacaciones, PIN y corregir fichajes', 'hr'], ['hr_contracts', 'Contratos y datos personales (NIF, dirección, teléfono, IBAN, contratos y horas) de SU EQUIPO: él y quienes tiene debajo, nunca iguales ni superiores (salvo que también tenga «toda la plantilla»)', 'hr', true], ['hr_pay', 'Sueldos y coste de SU EQUIPO: él y quienes tiene debajo, nunca iguales ni superiores (salarios, coste por hora y nóminas). El % de personal sobre ventas exige además «toda la plantilla»', 'hr', true]] }
  ];
  // Permisos que dan acceso a información especialmente delicada (se marcan en rojo y se pide confirmación al darlos).
  var SENS = { hr_pay: 'Sueldos y nóminas de su equipo', hr_all: 'Toda la plantilla, también iguales y superiores', hr_contracts: 'Contratos y datos personales de su equipo', tables_accounts: 'Cuentas de empresa y saldos', tables_charge: 'Cobro de tarjetas de clientes', tables_stats: 'Estadísticas y actividad de RoceCover', sales: 'Ventas, cierres de caja, propinas y márgenes de Ágora' };
  // Plantillas para dar permisos de un golpe (se pueden retocar antes de guardar).
  var PRESETS = [
    ['Solo asistencia (puerta)', ['checkin']],
    ['Sala', ['checkin', 'tables', 'tables_wait', 'tables_crm']],
    ['Manager de equipo (solo su equipo)', ['hr', 'hr_edit']],
    ['Encargado/a de sala', ['events', 'bookings', 'checkin', 'lists', 'tables', 'tables_wait', 'tables_crm', 'tables_blocks', 'hr', 'hr_edit']],
    ['Trastienda', ['stock', 'stock_edit', 'stock_count']],
    ['Ventas (solo ver)', ['sales']],
    ['Gestión de personal (sin sueldos)', ['hr', 'hr_all', 'hr_edit', 'hr_contracts']],
    ['Finanzas (sueldos y compras, solo ver)', ['hr', 'hr_all', 'hr_pay', 'stock']],
    ['Sin acceso a nada', []]
  ];
  var ALL_PERMS = [].concat.apply([], PERMS.map(function (g) { return g.items.map(function (i) { return i[0]; }); }));
  var ALL_TABS = ['events', 'bookings', 'checkin', 'lists', 'tables', 'stock', 'hr'];
  var teamRoles = [];
  function roleOf(id) { return teamRoles.filter(function (r) { return r.id === id; })[0] || null; }
  // Permisos efectivos de una persona = los suyos + los de su rol.
  function effTabs(p) {
    if (p.role === 'admin') return ALL_PERMS.slice();
    var own = Array.isArray(p.tabs) ? p.tabs : DEFAULT_TABS, r = p.role_id ? roleOf(p.role_id) : null;
    return own.concat(r && Array.isArray(r.tabs) ? r.tabs : []).filter(function (x, i, a) { return a.indexOf(x) === i; });
  }
  var DEFAULT_TABS = ['events', 'events_edit', 'events_delete', 'bookings', 'bookings_manage', 'checkin', 'lists'], myTabs = DEFAULT_TABS.slice();
  function can(k) { return myTabs.indexOf(k) !== -1; }
  function applyTabs() {
    document.querySelectorAll('.ad-tab[data-tab]').forEach(function (b) {
      var t = b.dataset.tab; b.hidden = (t === 'bp' || t === 'infl') ? myRole !== 'admin' : t !== 'team' && t !== 'learn' && myTabs.indexOf(t) === -1;
    });
    $('newEvent').hidden = !can('events_edit');
    var evAny = ['events', 'bookings', 'checkin', 'lists'].some(function (t) { return myTabs.indexOf(t) !== -1; });
    document.querySelector('.ad-group[data-group="events"]').hidden = !evAny;
    document.querySelector('.ad-group[data-group="cover"]').hidden = myTabs.indexOf('tables') === -1;
    document.querySelector('.ad-group[data-group="stock"]').hidden = myTabs.indexOf('stock') === -1;
    document.querySelector('.ad-group[data-group="hr"]').hidden = myTabs.indexOf('hr') === -1;
    document.querySelector('.ad-group[data-group="bp"]').hidden = myRole !== 'admin';
    document.querySelector('.ad-group[data-group="infl"]').hidden = myRole !== 'admin';
    var first = ALL_TABS.filter(function (t) { return myTabs.indexOf(t) !== -1; })[0] || 'team';
    var btn = document.querySelector('.ad-tab[data-tab="' + first + '"]'); if (btn) btn.click();
  }
  function start() {
    return Promise.all([
      api('admins?select=email,role,tabs,role_id').catch(function () { return api('admins?select=email,role,tabs'); }),
      api('panel_roles?select=*&order=name').catch(function () { return []; })
    ]).then(function (res) {
      var rows = res[0]; teamRoles = res[1] || [];
      if (!rows || !rows.length) { saveSession(null); showLogin('Esta cuenta no tiene permiso para usar el panel.'); return; }
      var mine = rows.filter(function (r) { return String(r.email).toLowerCase() === String(session.email).toLowerCase(); })[0];
      myRole = mine && mine.role === 'admin' ? 'admin' : 'staff';
      myTabs = myRole === 'admin' ? ALL_PERMS.slice() : effTabs(mine || {});
      $('teamAdmin').hidden = myRole !== 'admin';
      $('teamTab').textContent = myRole === 'admin' ? 'Equipo' : 'Mi cuenta';
      $('whoami').textContent = session.email;
      $('loginView').hidden = true; $('appView').hidden = false;
      applyTabs(); loadMyNotify(); if (window.ROCE_ADMIN && window.ROCE_ADMIN.live) window.ROCE_ADMIN.live.connect();
      return loadAll();
    }).catch(function () { saveSession(null); showLogin('La sesión ha caducado. Entra de nuevo.'); });
  }

  // ─── Datos ──────────────────────────────────────────────────────────
  var events = [], bookings = [], lists = [];
  // quiet = actualización en directo/periódica: no avisa si falla y no repinta si no ha cambiado nada (devuelve true si hubo cambios).
  function loadAll(quiet) {
    return Promise.all([
      api('events?select=*&order=starts_at.desc'),
      api('bookings?select=*,invoices(number,kind,doc_type,drive_url)&order=created_at.desc'),
      api('guest_lists?select=*,guest_list_entries(*)&order=created_at.desc')
    ]).then(function (r) {
      if (quiet === true && JSON.stringify([r[0] || [], r[1] || [], r[2] || []]) === JSON.stringify([events, bookings, lists])) return false;
      events = r[0] || []; bookings = r[1] || []; lists = r[2] || []; renderEvents(); renderBookingFilter(); renderBookings(); return true;
    }).catch(function (e) { if (quiet === true) throw e; flash('No se han podido cargar los datos: ' + e.message, 'error'); });
  }
  // Compra a medias: pendiente de pago y de hace más de 30 min. Su plaza ya está libre (la base de datos solo retiene una compra sin pagar 30 min),
  // así que no cuenta como activa ni ocupa aforo en el panel. Sigue visible como «Caducada» por si hay que cancelarla o marcarla cobrada.
  function stale(b) { return b.status === 'pending' && b.payment_status === 'pending' && Date.now() - new Date(b.created_at).getTime() > 30 * 60000; }
  function taken(id) { return bookings.filter(function (b) { return b.event_id === id && b.status !== 'cancelled' && !stale(b); }).reduce(function (n, b) { return n + b.qty; }, 0); }
  function eventById(id) { return events.filter(function (e) { return e.id === id; })[0]; }

  // ─── Pestañas ───────────────────────────────────────────────────────
  document.querySelectorAll('.ad-tab').forEach(function (t) {
    t.addEventListener('click', function () {
      document.querySelectorAll('.ad-tab').forEach(function (x) { x.setAttribute('aria-pressed', x === t ? 'true' : 'false'); });
      $('tabEvents').hidden = t.dataset.tab !== 'events'; $('tabBookings').hidden = t.dataset.tab !== 'bookings'; $('tabTeam').hidden = t.dataset.tab !== 'team'; $('tabCheckin').hidden = t.dataset.tab !== 'checkin'; $('tabLists').hidden = t.dataset.tab !== 'lists'; $('tabTables').hidden = t.dataset.tab !== 'tables'; $('tabStock').hidden = t.dataset.tab !== 'stock'; $('tabHr').hidden = t.dataset.tab !== 'hr'; $('tabLearn').hidden = t.dataset.tab !== 'learn'; $('tabBp').hidden = t.dataset.tab !== 'bp'; $('tabInfl').hidden = t.dataset.tab !== 'infl';
      if (t.dataset.tab === 'lists') openLists();
      if (t.dataset.tab === 'checkin') openCheckin();
      if (t.dataset.tab === 'tables' && window.ROCE_ADMIN && window.ROCE_ADMIN.openTables) window.ROCE_ADMIN.openTables();
      if (t.dataset.tab === 'stock' && window.ROCE_ADMIN && window.ROCE_ADMIN.openStock) window.ROCE_ADMIN.openStock();
      if (t.dataset.tab === 'hr' && window.ROCE_ADMIN && window.ROCE_ADMIN.openHr) window.ROCE_ADMIN.openHr();
      if (t.dataset.tab === 'bp' && myRole === 'admin' && window.ROCE_ADMIN && window.ROCE_ADMIN.openBp) window.ROCE_ADMIN.openBp();
      if (t.dataset.tab === 'infl' && myRole === 'admin' && window.ROCE_ADMIN && window.ROCE_ADMIN.openInfl) window.ROCE_ADMIN.openInfl();
      if (t.dataset.tab === 'learn' && window.ROCE_ADMIN && window.ROCE_ADMIN.openLearn) window.ROCE_ADMIN.openLearn();
      if (t.dataset.tab === 'team' && myRole === 'admin') loadTeam();
    });
  });

  // Grupos del panel: "Eventos" (eventos, reservas, asistencia, listas) y "RoceCover" (todo lo del restaurante).
  var lastSub = 'events';
  function syncGroups(tab) {
    var grp = tab === 'tables' ? 'cover' : tab === 'stock' ? 'stock' : tab === 'hr' ? 'hr' : tab === 'team' ? 'team' : tab === 'learn' ? 'learn' : tab === 'bp' ? 'bp' : tab === 'infl' ? 'infl' : 'events';
    document.querySelectorAll('.ad-group').forEach(function (g) { g.setAttribute('aria-pressed', g.dataset.group === grp ? 'true' : 'false'); });
    $('subEvents').hidden = grp !== 'events';
  }
  document.querySelectorAll('.ad-tab').forEach(function (t) {
    t.addEventListener('click', function () {
      if (['events', 'bookings', 'checkin', 'lists'].indexOf(t.dataset.tab) !== -1) lastSub = t.dataset.tab;
      syncGroups(t.dataset.tab);
    });
  });
  document.querySelectorAll('.ad-group').forEach(function (g) {
    g.addEventListener('click', function () {
      if (g.dataset.group === 'cover') { $('coverTab').click(); return; }
      if (g.dataset.group === 'stock') { $('stockTab').click(); return; }
      if (g.dataset.group === 'hr') { $('hrTab').click(); return; }
      if (g.dataset.group === 'bp') { $('bpTab').click(); return; }
      if (g.dataset.group === 'infl') { $('inflTab').click(); return; }
      var subs = [].slice.call(document.querySelectorAll('#subEvents .ad-tab')).filter(function (b) { return !b.hidden; });
      var btn = subs.filter(function (b) { return b.dataset.tab === lastSub; })[0] || subs[0]; if (btn) btn.click();
    });
  });

  // ─── Eventos: lista ─────────────────────────────────────────────────
  $('showPast').addEventListener('change', renderEvents);
  function renderEvents() {
    var now = Date.now(), showPast = $('showPast').checked;
    var list = events.filter(function (e) { return showPast || new Date(e.starts_at).getTime() + e.duration_h * 3600000 > now; })
      .sort(function (a, b) { return new Date(a.starts_at) - new Date(b.starts_at); });
    if (showPast) list.reverse();
    $('eventList').innerHTML = list.length ? list.map(function (e) {
      var t = taken(e.id), past = new Date(e.starts_at).getTime() + e.duration_h * 3600000 <= now;
      var pct = e.capacity ? Math.min(100, Math.round(t * 100 / e.capacity)) : 0;
      return '<li class="ad-card' + (e.published ? '' : ' is-draft') + (past ? ' is-past' : '') + '">' +
        '<div class="ad-date"><b>' + esc(fmtDate(e.starts_at, { day: 'numeric' })) + '</b><span>' + esc(fmtDate(e.starts_at, { month: 'short' }).replace('.', '')) + '</span></div>' +
        '<div><div class="ad-name">' + esc(e.title_es) + '</div>' +
        '<div class="ad-meta"><span class="ad-tag ' + e.env + '">' + (e.env === 'night' ? 'Restaurant & Cocktails +18' : 'Coffee, Bakery & Kitchen') + '</span>' +
          '<span class="ad-tag ' + (e.published ? 'is-green' : 'is-red') + '">' + (e.published ? 'Publicado' : 'Borrador') + '</span>' +
          esc(fmtDate(e.starts_at, { weekday: 'short', hour: '2-digit', minute: '2-digit' })) + ' · ' + esc(money(e.price_cents)) + '</div>' +
        '<div class="ad-meta">' + t + ' de ' + e.capacity + ' plazas reservadas</div><div class="ad-bar-cap"><i style="width:' + pct + '%"></i></div></div>' +
        '<div class="ad-actions">' +
          (can('events_edit') ? '<button class="ad-btn is-small" data-act="edit" data-id="' + esc(e.id) + '" type="button">Editar</button>' +
          '<button class="ad-btn is-small is-ghost" data-act="dup" data-id="' + esc(e.id) + '" type="button">Duplicar</button>' +
          '<button class="ad-btn is-small is-ghost" data-act="pub" data-id="' + esc(e.id) + '" type="button">' + (e.published ? 'Despublicar' : 'Publicar') + '</button>' : '') +
          (can('bookings') ? '<button class="ad-btn is-small is-ghost" data-act="book" data-id="' + esc(e.id) + '" type="button">Ver reservas</button>' : '') +
          (can('events_delete') ? '<button class="ad-btn is-small is-danger" data-act="del" data-id="' + esc(e.id) + '" type="button">Borrar</button>' : '') +
        '</div></li>';
    }).join('') : '<li class="ad-empty">No hay eventos. Crea el primero con “+ Nuevo evento”.</li>';
  }
  $('eventList').addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-act]'); if (!b) return;
    var e = eventById(b.dataset.id); if (!e) return;
    var act = b.dataset.act;
    if (act === 'edit') openForm(e, false);
    else if (act === 'dup') openForm(e, true);
    else if (act === 'pub') api('events?id=eq.' + encodeURIComponent(e.id), { method: 'PATCH', body: { published: !e.published } }).then(function () { e.published = !e.published; renderEvents(); flash(e.published ? 'Evento publicado.' : 'Evento despublicado.', 'ok'); }).catch(function (x) { flash(x.message, 'error'); });
    else if (act === 'book') { document.querySelector('[data-tab="bookings"]').click(); $('bkEvent').value = e.id; renderBookings(); }
    else if (act === 'del') {
      var evb = bookings.filter(function (x) { return x.event_id === e.id; });
      var evLists = lists.filter(function (l) { return l.event_id === e.id; });
      if (evLists.length) { flash('Este evento tiene ' + evLists.length + (evLists.length === 1 ? ' lista de invitados' : ' listas de invitados') + '. Bórralas en la pestaña Listas antes de borrar el evento, o despublícalo para quitarlo de la web.', 'error'); return; }
      var withInvoice = evb.filter(function (x) { return invoiceOf(x); })[0];
      var active = evb.filter(function (x) { return x.status !== 'cancelled'; });
      var charged = evb.filter(function (x) { return x.payment_status === 'paid' || x.payment_status === 'refunded'; });
      if (withInvoice) { flash('No se puede borrar: la reserva ' + withInvoice.ref + ' tiene la factura ' + invoiceOf(withInvoice).number + ' emitida y las facturas no se borran. Despublica el evento para quitarlo de la web.', 'error'); return; }
      if (active.length) { flash('Este evento tiene ' + active.length + (active.length === 1 ? ' reserva activa' : ' reservas activas') + '. Cancélalas en Reservas para poder borrarlo, o despublícalo para quitarlo de la web.', 'error'); return; }
      if (charged.length) { flash('Tiene reservas canceladas que ya estaban cobradas (' + charged.map(function (x) { return x.ref; }).join(', ') + '). Se conservan para tener el registro del cobro: despublica el evento para quitarlo de la web.', 'error'); return; }
      var msg = evb.length ? '¿Borrar “' + e.title_es + '” y ' + (evb.length === 1 ? 'su reserva cancelada' : 'sus ' + evb.length + ' reservas canceladas') + '? No se puede deshacer.' : '¿Borrar “' + e.title_es + '”? No se puede deshacer.';
      if (!confirm(msg)) return;
      (evb.length ? api('bookings?event_id=eq.' + encodeURIComponent(e.id), { method: 'DELETE' }) : Promise.resolve())
        .then(function () { return api('events?id=eq.' + encodeURIComponent(e.id), { method: 'DELETE' }); })
        .then(function () { events = events.filter(function (x) { return x.id !== e.id; }); bookings = bookings.filter(function (x) { return x.event_id !== e.id; }); if (e.image_url) deleteImage(e.image_url); renderEvents(); renderBookingFilter(); renderBookings(); flash('Evento borrado.', 'ok'); })
        .catch(function (x) { flash('No se ha podido borrar: ' + x.message, 'error'); });
    }
  });

  // ─── Eventos: formulario ────────────────────────────────────────────
  var editing = null; // evento que se edita (null = nuevo)
  function slug(s) { return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50); }
  // ─── Imagen de cabecera ─────────────────────────────────────────────
  // Se elige, se reduce (máx. 1600 px de ancho, JPG) y se sube al guardar el evento.
  var imgUrl = '', imgBlob = null, imgPreview = '', imgFile = null;
  function paintImg() {
    var src = imgBlob ? imgPreview : imgUrl;
    $('imgPrev').hidden = !src; if (src) $('imgPrev').src = src;
    $('imgEmpty').hidden = !!src; $('imgRemove').hidden = !src;
    $('imgEdit').hidden = !src;
  }
  // ─── Editor de encuadre ─────────────────────────────────────────────
  // Se mueve y se hace zoom a la imagen dentro de un rectángulo vertical 9:16 (el mismo formato que las historias de Instagram); al aplicar
  // se exporta a 1080×1920 en JPG (comprimido solo, pese lo que pese el original).
  var ie = { img: null, W: 0, H: 0, s: 1, ox: 0, oy: 0, fit: 1, fill: 1, max: 4, bg: '#ffffff', pts: {}, pinch: 0 };
  function ieClamp() {
    var w = ie.img.naturalWidth * ie.s, h = ie.img.naturalHeight * ie.s;
    ie.ox = w <= ie.W ? (ie.W - w) / 2 : Math.min(0, Math.max(ie.W - w, ie.ox));
    ie.oy = h <= ie.H ? (ie.H - h) / 2 : Math.min(0, Math.max(ie.H - h, ie.oy));
  }
  function ieDraw(ctx, f) {
    ctx.fillStyle = ie.bg; ctx.fillRect(0, 0, ie.W * f, ie.H * f);
    ctx.drawImage(ie.img, ie.ox * f, ie.oy * f, ie.img.naturalWidth * ie.s * f, ie.img.naturalHeight * ie.s * f);
  }
  function iePaint() {
    var c = $('ieCanvas'), r = window.devicePixelRatio || 1; ie.W = $('ieStage').clientWidth; ie.H = $('ieStage').clientHeight;
    c.width = Math.round(ie.W * r); c.height = Math.round(ie.H * r);
    ieClamp(); ieDraw(c.getContext('2d'), r);
    $('ieZoom').value = Math.round(100 * Math.log(ie.s / ie.fit) / Math.log(ie.max / ie.fit));
  }
  function ieZoomTo(s, cx, cy) { // zoom manteniendo fijo el punto (cx, cy) del cuadro
    s = Math.min(ie.max, Math.max(ie.fit, s));
    var k = s / ie.s; ie.ox = cx - (cx - ie.ox) * k; ie.oy = cy - (cy - ie.oy) * k; ie.s = s; iePaint();
  }
  function ieSetScale(s) { ie.s = s; ie.ox = (ie.W - ie.img.naturalWidth * s) / 2; ie.oy = (ie.H - ie.img.naturalHeight * s) / 2; iePaint(); }
  function ieCornerColor() {
    var t = document.createElement('canvas'); t.width = t.height = 1; var g = t.getContext('2d');
    g.drawImage(ie.img, 0, 0, 1, 1, 0, 0, 1, 1); var d = g.getImageData(0, 0, 1, 1).data;
    return '#' + [d[0], d[1], d[2]].map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('');
  }
  function openEditor(src) { // src: File o URL
    var url = typeof src === 'string' ? src : URL.createObjectURL(src), img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function () {
      if (typeof src !== 'string') URL.revokeObjectURL(url);
      ie.img = img; $('ieModal').hidden = false; ie.W = $('ieStage').clientWidth; ie.H = $('ieStage').clientHeight;
      ie.fit = Math.min(ie.W / img.naturalWidth, ie.H / img.naturalHeight);
      ie.fill = Math.max(ie.W / img.naturalWidth, ie.H / img.naturalHeight);
      ie.max = Math.max(ie.fill * 4, ie.fit * 2);
      try { ie.bg = ieCornerColor(); } catch (e) { ie.bg = '#ffffff'; }
      $('ieBg').value = ie.bg; ieSetScale(ie.fill); // empieza rellenando el cartel
    };
    img.onerror = function () { $('evFormMsg').textContent = 'No se ha podido abrir la imagen.'; $('evFormMsg').hidden = false; };
    img.src = url;
  }
  function ieExport() {
    var f = 1080 / ie.W, c = document.createElement('canvas'); c.width = 1080; c.height = Math.round(ie.H * f);
    ieDraw(c.getContext('2d'), f);
    return new Promise(function (resolve, reject) {
      (function encode(q) {
        c.toBlob(function (blob) {
          if (!blob) return reject(new Error('No se ha podido procesar la imagen.'));
          if (blob.size > 900 * 1024 && q > 0.5) return encode(q - 0.15);
          resolve(blob);
        }, 'image/jpeg', q);
      })(0.85);
    });
  }
  $('ieZoom').addEventListener('input', function () {
    var t = Number(this.value) / 100; ieZoomTo(ie.fit * Math.pow(ie.max / ie.fit, t), ie.W / 2, ie.H / 2);
  });
  $('ieFit').addEventListener('click', function () { ieSetScale(ie.fit); });
  $('ieFill').addEventListener('click', function () { ieSetScale(ie.fill); });
  $('ieBg').addEventListener('input', function () { ie.bg = this.value; iePaint(); });
  $('ieStage').addEventListener('wheel', function (e) {
    e.preventDefault(); var r = this.getBoundingClientRect();
    ieZoomTo(ie.s * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  $('ieStage').addEventListener('pointerdown', function (e) {
    this.setPointerCapture(e.pointerId); ie.pts[e.pointerId] = { x: e.clientX, y: e.clientY }; this.classList.add('is-drag');
    var ids = Object.keys(ie.pts); if (ids.length === 2) ie.pinch = Math.hypot(ie.pts[ids[0]].x - ie.pts[ids[1]].x, ie.pts[ids[0]].y - ie.pts[ids[1]].y);
  });
  $('ieStage').addEventListener('pointermove', function (e) {
    var p = ie.pts[e.pointerId]; if (!p) return; var ids = Object.keys(ie.pts);
    if (ids.length === 2) { // pellizco
      var a = ie.pts[ids[0]], b = ie.pts[ids[1]]; if (e.pointerId == ids[0]) a = { x: e.clientX, y: e.clientY }; else b = { x: e.clientX, y: e.clientY };
      var d = Math.hypot(a.x - b.x, a.y - b.y), r = this.getBoundingClientRect();
      if (ie.pinch) ieZoomTo(ie.s * d / ie.pinch, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      ie.pinch = d;
    } else { ie.ox += e.clientX - p.x; ie.oy += e.clientY - p.y; iePaint(); }
    ie.pts[e.pointerId] = { x: e.clientX, y: e.clientY };
  });
  function ieUp(e) { delete ie.pts[e.pointerId]; ie.pinch = 0; if (!Object.keys(ie.pts).length) $('ieStage').classList.remove('is-drag'); }
  $('ieStage').addEventListener('pointerup', ieUp); $('ieStage').addEventListener('pointercancel', ieUp);
  $('ieCancel').addEventListener('click', function () { $('ieModal').hidden = true; if (!imgBlob && !imgUrl) { imgFile = null; $('fImgFile').value = ''; paintImg(); } });
  $('ieApply').addEventListener('click', function () {
    $('ieApply').disabled = true;
    ieExport().then(function (b) {
      imgBlob = b; if (imgPreview) URL.revokeObjectURL(imgPreview); imgPreview = URL.createObjectURL(b);
      $('ieModal').hidden = true; $('evFormMsg').hidden = true; paintImg();
    }).catch(function (x) { $('evFormMsg').textContent = x.message; $('evFormMsg').hidden = false; })
      .then(function () { $('ieApply').disabled = false; });
  });
  window.addEventListener('resize', function () { if (!$('ieModal').hidden && ie.img) { var k = $('ieStage').clientWidth / ie.W; if (k && isFinite(k)) { ie.fit *= k; ie.fill *= k; ie.max *= k; ie.s *= k; ie.ox *= k; ie.oy *= k; } iePaint(); } });

  $('fImgFile').addEventListener('change', function () {
    var f = this.files && this.files[0]; if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { $('evFormMsg').textContent = 'La imagen debe ser JPG, PNG o WebP.'; $('evFormMsg').hidden = false; return; }
    imgFile = f; openEditor(f);
  });
  $('imgEdit').addEventListener('click', function () { openEditor(imgFile || imgUrl); });
  $('imgRemove').addEventListener('click', function () { imgBlob = null; imgFile = null; imgUrl = ''; $('fImgFile').value = ''; paintImg(); });
  function storageAuth() {
    var pre = session && session.expires_at < Date.now() ? refresh() : Promise.resolve();
    return pre.then(function () { return { apikey: cfg.anonKey, Authorization: 'Bearer ' + session.access_token }; });
  }
  function uploadImage(blob) {
    var name = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) + '.jpg';
    return storageAuth().then(function (h) {
      h['Content-Type'] = 'image/jpeg';
      return fetch(cfg.url + '/storage/v1/object/event-images/' + name, { method: 'POST', headers: h, body: blob });
    }).then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (d) { throw new Error('No se ha podido subir la imagen: ' + (d.message || r.status)); });
      return cfg.url + '/storage/v1/object/public/event-images/' + name;
    });
  }
  function deleteImage(url) {
    var m = String(url || '').match(/\/object\/public\/event-images\/([^/?]+)$/); if (!m) return;
    if (events.some(function (x) { return x.image_url === url; })) return; // otra ficha la sigue usando
    storageAuth().then(function (h) { return fetch(cfg.url + '/storage/v1/object/event-images/' + m[1], { method: 'DELETE', headers: h }); }).catch(function () {});
  }

  // La planta solo puede ser una de estas dos (se guarda en place_es / place_en).
  var FLOORS = { ground: { es: 'Planta baja', en: 'Ground floor' }, first: { es: 'Primera planta', en: 'First floor' } };
  function floorKey(es) { return /primera|first|alta|upper/i.test(es || '') ? 'first' : 'ground'; }

  // Horas de cena que se pueden marcar como «regalan la entrada» (de 20:00 a 23:30, cada media hora).
  var DINNER_TIMES = []; for (var hh = 20; hh <= 23; hh++) { DINNER_TIMES.push(hh + ':00', hh + ':30'); }
  $('fTimes').innerHTML = DINNER_TIMES.map(function (x) { return '<label class="ad-time"><input type="checkbox" value="' + x + '" autocomplete="off">' + x + '</label>'; }).join('');
  function syncDinner() {
    var night = $('fEnv').value === 'night';
    $('fDinnerBox').hidden = !night; $('fTimesWrap').hidden = !(night && $('fDinner').checked);
  }
  function paintTimes() { [].forEach.call($('fTimes').querySelectorAll('.ad-time'), function (l) { l.classList.toggle('is-on', l.querySelector('input').checked); }); }
  $('fTimes').addEventListener('change', paintTimes);
  $('fEnv').addEventListener('change', syncDinner); $('fDinner').addEventListener('change', syncDinner);

  function openForm(e, asCopy) {
    editing = e && !asCopy ? e : null;
    $('evFormTitle').textContent = editing ? 'Editar evento' : (asCopy ? 'Duplicar evento' : 'Nuevo evento');
    $('evFormMsg').hidden = true;
    var v = e || { env: 'day', starts_at: '', title_es: '', title_en: '', desc_es: '', desc_en: '', place_es: '', place_en: '', price_cents: 0, price_label_es: '', duration_h: 2, capacity: 30, max_per_order: 6, published: false, id: '' };
    $('fEnv').value = v.env; $('fStart').value = asCopy || !v.starts_at ? '' : toInputValue(v.starts_at);
    $('fDinner').checked = !!v.dinner_access; $('fDrink').checked = !!v.drink_included;
    var vt = (v.dinner_times || []).map(function (x) { return String(x).slice(0, 5); });
    [].forEach.call($('fTimes').querySelectorAll('input'), function (i) { i.checked = vt.indexOf(i.value) !== -1 || vt.indexOf('0' + i.value) !== -1; });
    paintTimes(); syncDinner();
    $('fTitleEs').value = v.title_es; $('fTitleEn').value = v.title_en; $('fDescEs').value = v.desc_es; $('fDescEn').value = v.desc_en;
    $('fFloor').value = floorKey(v.place_es);
    $('fPrice').value = v.price_cents / 100; $('fVat').value = v.vat_percent == null ? 10 : v.vat_percent; $('fDur').value = v.duration_h; $('fCap').value = v.capacity; $('fMax').value = v.max_per_order;
    $('fLabelEs').value = v.price_label_es; $('fPub').checked = editing ? v.published : false;
    $('fId').value = editing ? v.id : (asCopy ? '' : ''); $('fId').readOnly = !!editing;
    imgUrl = v.image_url || ''; imgBlob = null; imgFile = null; $('fImgFile').value = ''; paintImg();
    $('evModal').hidden = false; document.body.style.overflow = 'hidden';
  }
  function closeForm() { $('evModal').hidden = true; document.body.style.overflow = ''; }
  $('newEvent').addEventListener('click', function () { openForm(null, false); });
  $('evCancel').addEventListener('click', closeForm);
  $('fTitleEs').addEventListener('input', function () { if (!editing && !$('fId').dataset.touched) $('fId').value = slug($('fTitleEs').value + (($('fStart').value || '').slice(0, 10) ? '-' + $('fStart').value.slice(5, 10).replace('-', '') : '')); });
  $('fStart').addEventListener('change', function () { $('fTitleEs').dispatchEvent(new Event('input')); });
  $('fId').addEventListener('input', function () { $('fId').dataset.touched = '1'; });
  $('evForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var msg = $('evFormMsg'); msg.hidden = true;
    var row = {
      env: $('fEnv').value, starts_at: madridToISO($('fStart').value),
      duration_h: Number($('fDur').value), title_es: $('fTitleEs').value.trim(), title_en: $('fTitleEn').value.trim(),
      desc_es: $('fDescEs').value.trim(), desc_en: $('fDescEn').value.trim(), place_es: FLOORS[$('fFloor').value].es, place_en: FLOORS[$('fFloor').value].en,
      price_cents: Math.round(Number($('fPrice').value) * 100), vat_percent: Number($('fVat').value), price_label_es: $('fLabelEs').value.trim(), price_label_en: '',
      capacity: Math.round(Number($('fCap').value)), max_per_order: Math.round(Number($('fMax').value)), published: $('fPub').checked
    };
    // Cena que regala la entrada: solo se envía si la base de datos ya tiene las columnas (supabase/eventos_acceso_cena.sql) o si se activa.
    var night = $('fEnv').value === 'night', dOn = night && $('fDinner').checked, dDrink = night && $('fDrink').checked;
    if (dOn || dDrink || events.some(function (x) { return 'dinner_access' in x; })) {
      row.dinner_access = dOn; row.drink_included = dDrink;
      row.dinner_times = dOn ? [].map.call($('fTimes').querySelectorAll('input:checked'), function (i) { return i.value; }) : [];
      if (row.dinner_times.length === DINNER_TIMES.length) row.dinner_times = [];   // todas marcadas = todas las reservas de cena
    }
    if (!row.title_es) return fail('Falta el título.');
    if (!$('fStart').value) return fail('Falta la fecha y hora.');
    if (editing && row.capacity < taken(editing.id)) return fail('Ya hay ' + taken(editing.id) + ' plazas reservadas: no puedes bajar el aforo por debajo.');
    var id = $('fId').value.trim();
    if (!/^[a-z0-9-]{3,60}$/.test(id)) return fail('El identificador debe tener 3-60 caracteres: minúsculas, números y guiones.');
    $('evSave').disabled = true;
    var oldImage = editing ? (editing.image_url || '') : '';
    (imgBlob ? uploadImage(imgBlob) : Promise.resolve(imgUrl)).then(function (url) {
      row.image_url = url;
      return editing
        ? api('events?id=eq.' + encodeURIComponent(editing.id), { method: 'PATCH', body: row, prefer: 'return=representation' })
        : api('events', { method: 'POST', body: Object.assign({ id: id }, row), prefer: 'return=representation' });
    }).then(function (rows) {
      var saved = rows && rows[0];
      if (saved) { events = events.filter(function (x) { return x.id !== saved.id; }).concat(saved); if (oldImage && oldImage !== saved.image_url) deleteImage(oldImage); }
      closeForm(); renderEvents(); renderBookingFilter(); flash(editing ? 'Evento guardado.' : 'Evento creado.' + (saved && !saved.published ? ' Está como borrador: publícalo para que salga en la web.' : ''), 'ok');
    }).catch(function (x) { fail(x.code === '23505' ? 'Ya existe un evento con ese identificador.' : x.message); })
      .then(function () { $('evSave').disabled = false; });
    function fail(t) { msg.textContent = t; msg.hidden = false; msg.scrollIntoView({ block: 'nearest' }); }
  });

  // ─── Reservas ───────────────────────────────────────────────────────
  function renderBookingFilter() {
    var cur = $('bkEvent').value;
    $('bkEvent').innerHTML = '<option value="">Todos los eventos</option>' + events.slice().sort(function (a, b) { return new Date(b.starts_at) - new Date(a.starts_at); })
      .map(function (e) { return '<option value="' + esc(e.id) + '">' + esc(fmtDate(e.starts_at, { day: 'numeric', month: 'short' })) + ' · ' + esc(e.title_es) + '</option>'; }).join('');
    $('bkEvent').value = cur;
  }
  $('bkEvent').addEventListener('change', renderBookings); $('bkSearch').addEventListener('input', renderBookings);
  function filteredBookings() {
    var id = $('bkEvent').value, q = $('bkSearch').value.trim().toLowerCase();
    return bookings.filter(function (b) { return (!id || b.event_id === id) && (!q || (b.name + ' ' + b.email + ' ' + b.ref + ' ' + b.phone + ' ' + (b.dni || '')).toLowerCase().indexOf(q) !== -1); });
  }
  function docsOf(b) { var i = b.invoices; return Array.isArray(i) ? i : (i ? [i] : []); }
  function invoiceOf(b) { return docsOf(b).filter(function (d) { return d.doc_type !== 'credit'; })[0]; }
  function creditOf(b) { return docsOf(b).filter(function (d) { return d.doc_type === 'credit'; })[0]; }
  function docTag(d, label, cls) { return '<br><span class="ad-tag ' + cls + '">' + label + esc(d.number) + '</span>' + (d.drive_url ? ' <a href="' + esc(d.drive_url) + '" target="_blank" rel="noopener">Drive</a>' : ''); }
  function invoiceCell(b) {
    var i = invoiceOf(b), c = creditOf(b), h = '';
    if (i) h += docTag(i, '', 'is-green');
    if (c) h += docTag(c, 'Abono ', 'is-red');
    if (!i && !c && b.invoice_tax_id) h += '<br><span class="ad-meta">Pide factura completa</span>';
    return h;
  }
  var STATUS = { confirmed: 'Confirmada', pending: 'Pendiente de pago', cancelled: 'Cancelada' };
  var PAY = { free: 'Gratis', pending: 'Por cobrar', paid: 'Cobrado', refunded: 'Devuelto', failed: 'Fallido' };
  function renderBookings() {
    var list = filteredBookings();
    var active = list.filter(function (b) { return b.status !== 'cancelled' && !stale(b); }), nst = list.filter(stale).length;
    $('bkSummary').textContent = active.length + ' reservas activas · ' + active.reduce(function (n, b) { return n + b.qty; }, 0) + ' entradas' + (nst ? ' · ' + nst + (nst === 1 ? ' caducada sin pagar' : ' caducadas sin pagar') : '');
    $('bkEmpty').hidden = list.length > 0;
    $('bkBody').innerHTML = list.map(function (b) {
      var e = eventById(b.event_id);
      return '<tr class="' + (b.status === 'cancelled' ? 'is-cancelled' : '') + '">' +
        '<td class="nowrap"><b>' + esc(b.ref) + '</b><br><span class="ad-meta">' + esc(fmtDate(b.created_at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) + '</span></td>' +
        '<td>' + esc(e ? e.title_es : b.event_id) + '</td>' +
        '<td>' + esc(b.name) + (b.dni ? '<br><span class="ad-meta">DNI ' + esc(b.dni) + '</span>' : '') + (b.notes ? '<br><span class="ad-meta">' + esc(b.notes) + '</span>' : '') + '</td>' +
        '<td>' + esc(b.email) + '<br>' + esc(b.phone) + (b.marketing_optin ? '<br><span class="ad-tag is-green">Quiere novedades</span>' : '') + '</td>' +
        '<td>' + b.qty + '<br><span class="ad-meta">' + esc(money(b.total_cents)) + '</span></td>' +
        '<td>' + (stale(b) ? '<span class="ad-tag">Caducada</span><br><span class="ad-meta">sin pagar, plaza libre</span>' : esc(STATUS[b.status])) + '</td><td>' + esc(PAY[b.payment_status]) + invoiceCell(b) + '</td>' +
        '<td class="nowrap">' + (!can('bookings_manage') ? '<span class="ad-meta">Solo ver</span>' : b.payment_status === 'paid'
          ? (myRole === 'admin' ? '<button class="ad-btn is-small is-danger" data-id="' + b.id + '" data-act="refund" type="button">Devolver</button>' : '<span class="ad-meta">Devolver: solo admin</span>')
          : (b.status !== 'cancelled' ? '<button class="ad-btn is-small is-danger" data-id="' + b.id + '" data-act="cancel" type="button">Cancelar</button>' : '')) +
          (can('bookings_manage') && b.payment_status === 'pending' && b.status !== 'cancelled' ? ' <button class="ad-btn is-small is-ghost" data-id="' + b.id + '" data-act="paid" type="button">Marcar cobrado</button>' : '') +
          (can('bookings_manage') && b.payment_status !== 'refunded' ? ' <button class="ad-btn is-small is-ghost" data-id="' + b.id + '" data-act="email" type="button">Cambiar email</button>' : '') + '</td></tr>';
    }).join('');
  }
  $('bkBody').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-act]'); if (!btn) return;
    var b = bookings.filter(function (x) { return x.id === btn.dataset.id; })[0]; if (!b) return;
    if (btn.dataset.act === 'refund') return doRefund(b, false, false);
    if (btn.dataset.act === 'email') {
      return A_ui.ask('Cambiar email de ' + b.name, b.email, { label: 'Email correcto', text: 'Reserva ' + b.ref + '. Los avisos y el abono que se envíen a partir de ahora irán a este email.' }).then(function (v) {
      var ne = (v || '').trim().toLowerCase();
      if (!ne || ne === b.email) return;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(ne)) { flash('Ese email no es válido.', 'error'); return; }
      return api('bookings?id=eq.' + b.id, { method: 'PATCH', body: { email: ne } }).then(function () { b.email = ne; renderBookings(); flash('Email actualizado a ' + ne + '.', 'ok'); }).catch(function (x) { flash(x.message, 'error'); });
      });
    }
    var patch;
    if (btn.dataset.act === 'cancel') { if (!confirm('¿Cancelar la reserva ' + b.ref + ' de ' + b.name + '? Se liberan sus plazas.')) return; patch = { status: 'cancelled' }; }
    else { if (!confirm('¿Marcar como cobrada la reserva ' + b.ref + '? Se emitirá la factura y se enviará por email al cliente.')) return; patch = { payment_status: 'paid', status: 'confirmed' }; }
    api('bookings?id=eq.' + b.id, { method: 'PATCH', body: patch }).then(function () { Object.assign(b, patch); renderBookings(); renderEvents(); flash('Reserva actualizada.', 'ok'); }).catch(function (x) { flash(x.message, 'error'); });
  });
  // Devolución: la hace la función "redsys" (servidor) con el banco, emite el abono y lo envía por email.
  var REFUND_ERR = {
    forbidden: 'No tienes permiso: solo los administradores pueden hacer devoluciones.',
    already_refunded: 'Esa reserva ya está devuelta.',
    not_paid: 'Esa reserva no figura como cobrada.',
    refund_in_progress: 'Ya hay una devolución en curso para esa reserva. Espera un minuto y recarga.',
    refund_done_but_not_saved: 'El banco ha hecho la devolución, pero no se ha podido actualizar la reserva. No la repitas: avisa para revisarlo.'
  };
  function refundCall(id, manual) {
    var pre = session && session.expires_at < Date.now() ? refresh() : Promise.resolve();
    return pre.then(function () {
      return fetch(cfg.url + '/functions/v1/redsys', { method: 'POST', headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'refund', booking_id: id, manual: !!manual }) });
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error(d.detail || d.error || ('Error ' + r.status)); e.code = d.error; throw e; } return d; }); });
  }
  function doRefund(b, manual, skipConfirm) {
    if (!skipConfirm) {
      var msg = '¿Devolver ' + money(b.total_cents) + ' a ' + b.name + ' (' + b.ref + ')?\n\n' +
        '• Se devuelve el importe a su tarjeta a través de Redsys.\n' +
        '• La reserva se cancela y la plaza queda libre.\n' +
        '• Se emite el abono y se envía por email a ' + b.email + '.\n\n' +
        'No se puede deshacer.';
      if (!confirm(msg)) return;
    }
    flash(manual ? 'Registrando la devolución…' : 'Haciendo la devolución con el banco…');
    return refundCall(b.id, manual).then(function (d) {
      return loadAll().then(function () { flash('Devolución hecha' + (d.credit_note ? ' · abono ' + d.credit_note + ' enviado a ' + b.email : ' · esta reserva no tenía factura, así que no hay abono') + '.', 'ok'); });
    }).catch(function (x) {
      if (!manual && (x.code === 'bank_refused' || x.code === 'no_online_payment')) {
        var why = x.code === 'no_online_payment' ? 'Esta reserva no se cobró online, así que no se puede devolver por Redsys.' : 'El banco no ha hecho la devolución: ' + x.message;
        flash(why, 'error');
        if (confirm(why + '\n\nHaz la devolución a mano en el portal del banco y, cuando esté hecha, pulsa Aceptar para registrarla: se emitirá el abono y se enviará por email a ' + b.email + '. No se mueve dinero desde aquí.\n\n¿Ya la has hecho en el banco?')) return doRefund(b, true, true);
        return;
      }
      flash(REFUND_ERR[x.code] || x.message, 'error');
    });
  }
  $('bkCsv').addEventListener('click', function () {
    var rows = [['Ref', 'Evento', 'Fecha evento', 'Nombre', 'Email', 'Teléfono', 'DNI', 'Entradas', 'Total €', 'Estado', 'Pago', 'Novedades', 'Comentarios', 'Reservado', 'Factura', 'Abono', 'Han venido']].concat(filteredBookings().map(function (b) {
      var e = eventById(b.event_id);
      return [b.ref, e ? e.title_es : b.event_id, e ? fmtDate(e.starts_at, { dateStyle: 'short', timeStyle: 'short' }) : '', b.name, b.email, b.phone, b.dni || '', b.qty, (b.total_cents / 100).toFixed(2).replace('.', ','), STATUS[b.status], PAY[b.payment_status], b.marketing_optin ? 'sí' : 'no', b.notes, fmtDate(b.created_at, { dateStyle: 'short', timeStyle: 'short' }), (invoiceOf(b) || {}).number || '', (creditOf(b) || {}).number || '', b.status === 'cancelled' ? '' : b.checked_in + '/' + b.qty];
    }));
    var csv = '﻿' + rows.map(function (r) { return r.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"'; }).join(';'); }).join('\r\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'reservas-roce.csv';
    document.body.appendChild(a); a.click(); a.remove();
  });

  // ─── Listas de invitados ────────────────────────────────────────────
  // Un enlace por lista: quien lo recibe apunta a sus invitados (sin pagar) hasta el
  // máximo y la fecha de cierre. Aquí se crean, se comparten y se revisan.
  var lsOpen = {}, lsEditing = null, lsCloseTouched = false;
  function listClosed(l) {
    var e = eventById(l.event_id);
    return l.closed || !!l.validated_at || new Date(l.closes_at).getTime() <= Date.now() || (e && new Date(e.starts_at).getTime() + e.duration_h * 3600000 <= Date.now());
  }
  function listLink(l) { return location.origin + '/lista/?t=' + l.token; }
  function lsEvents() {
    var now = Date.now();
    return events.filter(function (e) { return new Date(e.starts_at).getTime() + e.duration_h * 3600000 > now || lists.some(function (l) { return l.event_id === e.id; }); })
      .sort(function (a, b) { return new Date(b.starts_at) - new Date(a.starts_at); });
  }
  function evOptionLabel(e) { return fmtDate(e.starts_at, { day: 'numeric', month: 'short' }) + ' · ' + e.title_es + ' (' + (e.env === 'night' ? 'Restaurant & Cocktails' : 'Coffee, Bakery & Kitchen') + ')'; }
  function openLists() {
    var keep = $('lsEvent').value;
    $('lsEvent').innerHTML = '<option value="">Todos los eventos</option>' + lsEvents().map(function (e) { return '<option value="' + esc(e.id) + '">' + esc(evOptionLabel(e)) + '</option>'; }).join('');
    $('lsEvent').value = keep && lsEvents().some(function (e) { return e.id === keep; }) ? keep : '';
    renderLists();
  }
  function renderLists() {
    var id = $('lsEvent').value;
    var rows = lists.filter(function (l) { return !id || l.event_id === id; });
    $('lsEmpty').hidden = rows.length > 0;
    $('lsList').innerHTML = rows.map(function (l) {
      var e = eventById(l.event_id), names = (l.guest_list_entries || []).slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'es'); });
      var closed = listClosed(l), full = names.length >= l.max_people;
      var came = names.filter(function (n) { return n.checked_in; }).length;
      return '<li class="ls-card' + (closed ? ' is-closed' : '') + '" data-id="' + l.id + '">' +
        '<div class="ad-name">' + esc(l.label) + '</div>' +
        '<div class="ad-meta"><span class="ad-tag ' + (e && e.env === 'night' ? 'night' : 'day') + '">' + (e && e.env === 'night' ? 'Restaurant & Cocktails' : 'Coffee, Bakery & Kitchen') + '</span>' + esc(e ? e.title_es + ' · ' + fmtDate(e.starts_at, { day: 'numeric', month: 'short' }) : l.event_id) + '</div>' +
        '<div class="ad-meta"><b>' + names.length + ' / ' + l.max_people + '</b> personas' + (full ? ' · <span class="ad-tag is-red">Llena</span>' : '') + (came ? ' · ' + came + ' han venido' : '') + ' · ' +
          (l.validated_at ? '<span class="ad-tag is-green">Confirmada por quien la rellena</span>' : closed ? '<span class="ad-tag is-red">Cerrada</span>' : 'cierra el ' + esc(fmtDate(l.closes_at, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))) + '</div>' +
        (l.host_name ? '<div class="ad-meta">Apuntada por <b>' + esc(l.host_name) + '</b> · ' + esc(l.host_contact) + '</div>' : '<div class="ad-meta">Aún nadie ha abierto el enlace y la ha rellenado.</div>') +
        '<div class="ls-link"><input readonly value="' + esc(listLink(l)) + '" aria-label="Enlace de la lista"><button class="ad-btn is-small" data-act="copy" type="button">Copiar enlace</button></div>' +
        '<div class="ad-actions">' +
          '<button class="ad-btn is-small is-ghost" data-act="wa" type="button">WhatsApp</button>' +
          '<button class="ad-btn is-small is-ghost" data-act="names" type="button">' + (lsOpen[l.id] ? 'Ocultar nombres' : 'Ver nombres (' + names.length + ')') + '</button>' +
          '<button class="ad-btn is-small is-ghost" data-act="edit" type="button">Editar</button>' +
          '<button class="ad-btn is-small is-ghost" data-act="toggle" type="button">' + (l.closed ? 'Reabrir' : 'Cerrar') + '</button>' +
          '<button class="ad-btn is-small is-danger" data-act="del" type="button">Borrar</button>' +
        '</div>' +
        (lsOpen[l.id] ? '<div class="ls-names"><ul>' + (names.length ? names.map(function (n) {
          return '<li><span>' + esc(n.name) + (n.checked_in ? ' <span class="ck-tag">✓ ha venido</span>' : '') +
            '<br><span class="ad-meta">' + (n.email ? esc(n.email) : '<i>sin email: no recibe QR</i>') + (n.dni ? ' · DNI ' + esc(n.dni) : '') + (n.emailed_at ? ' · ✉ entrada enviada' : (n.email ? ' · entrada por enviar al cerrar' : '')) + '</span></span><button class="ls-rm" data-act="rm" data-eid="' + n.id + '" type="button" aria-label="Quitar a ' + esc(n.name) + '">×</button></li>';
        }).join('') : '<li><span class="ad-meta">Sin nombres todavía.</span></li>') + '</ul>' +
          '<div class="ls-add"><input type="text" maxlength="200" placeholder="Nombre, email (el email es opcional)"><button class="ad-btn is-small" data-act="add" type="button">Añadir</button></div></div>' : '') +
      '</li>';
    }).join('');
  }
  $('lsEvent').addEventListener('change', renderLists);

  // Crear / editar
  function lsFill() {
    $('fLsEvent').innerHTML = lsEvents().filter(function (e) { return new Date(e.starts_at).getTime() + e.duration_h * 3600000 > Date.now(); })
      .sort(function (a, b) { return new Date(a.starts_at) - new Date(b.starts_at); })
      .map(function (e) { return '<option value="' + esc(e.id) + '">' + esc(evOptionLabel(e)) + '</option>'; }).join('');
  }
  function lsOpenForm(l) {
    lsEditing = l || null; lsCloseTouched = !!l; lsFill();
    $('lsFormTitle').textContent = l ? 'Editar lista' : 'Nueva lista'; $('lsFormMsg').hidden = true;
    if (l && !$('fLsEvent').querySelector('option[value="' + l.event_id + '"]')) { var e0 = eventById(l.event_id); $('fLsEvent').innerHTML += '<option value="' + esc(l.event_id) + '">' + esc(e0 ? evOptionLabel(e0) : l.event_id) + '</option>'; }
    if (l) { $('fLsEvent').value = l.event_id; $('fLsLabel').value = l.label; $('fLsMax').value = l.max_people; $('fLsClose').value = toInputValue(l.closes_at); $('fLsNote').value = l.note; }
    else { $('fLsLabel').value = ''; $('fLsMax').value = 10; $('fLsNote').value = ''; lsDefaultClose(); }
    $('fLsEvent').disabled = !!l;
    $('lsModal').hidden = false; document.body.style.overflow = 'hidden';
  }
  function lsDefaultClose() { var e = eventById($('fLsEvent').value); $('fLsClose').value = e ? toInputValue(e.starts_at) : ''; }
  function lsCloseForm() { $('lsModal').hidden = true; document.body.style.overflow = ''; }
  $('newList').addEventListener('click', function () {
    if (!lsEvents().some(function (e) { return new Date(e.starts_at).getTime() + e.duration_h * 3600000 > Date.now(); })) { flash('Primero crea un evento (o uno que no haya terminado) para poder hacerle una lista.', 'error'); return; }
    lsOpenForm(null);
  });
  $('fLsEvent').addEventListener('change', function () { if (!lsCloseTouched) lsDefaultClose(); });
  $('fLsClose').addEventListener('input', function () { lsCloseTouched = true; });
  $('lsCancel').addEventListener('click', lsCloseForm);
  $('lsModal').addEventListener('click', function (e) { if (e.target === this) lsCloseForm(); });
  $('lsForm').addEventListener('submit', function (e) {
    e.preventDefault(); var msg = $('lsFormMsg'); msg.hidden = true;
    function fail(t) { msg.textContent = t; msg.hidden = false; }
    var row = { label: $('fLsLabel').value.trim(), max_people: Math.round(Number($('fLsMax').value)), closes_at: madridToISO($('fLsClose').value), note: $('fLsNote').value.trim() };
    if (row.label.length < 2) return fail('Pon un nombre a la lista.');
    if (!$('fLsClose').value) return fail('Falta la fecha de cierre.');
    if (!(row.max_people >= 1)) return fail('El máximo de personas debe ser al menos 1.');
    if (lsEditing && row.max_people < (lsEditing.guest_list_entries || []).length) return fail('Ya hay ' + lsEditing.guest_list_entries.length + ' personas apuntadas: no puedes bajar el máximo por debajo.');
    $('lsSave').disabled = true;
    var req = lsEditing
      ? api('guest_lists?id=eq.' + lsEditing.id, { method: 'PATCH', body: row, prefer: 'return=representation' })
      : api('guest_lists', { method: 'POST', body: Object.assign({ event_id: $('fLsEvent').value }, row), prefer: 'return=representation' });
    req.then(function (rows) {
      var saved = rows && rows[0];
      if (saved) {
        if (lsEditing) { Object.assign(lsEditing, saved); } else { saved.guest_list_entries = []; lists.unshift(saved); lsOpen[saved.id] = false; $('lsEvent').value = ''; }
      }
      var wasNew = !lsEditing; lsCloseForm(); openLists();
      flash(wasNew ? 'Lista creada. Copia el enlace y compártelo.' : 'Lista guardada.', 'ok');
    }).catch(function (x) { fail(x.message); }).then(function () { $('lsSave').disabled = false; });
  });

  // Acciones de cada lista
  function lsCopy(text) {
    function fallback() { var i = document.createElement('input'); i.value = text; document.body.appendChild(i); i.select(); try { document.execCommand('copy'); } catch (x) {} i.remove(); }
    (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text).catch(fallback) : Promise.resolve(fallback())).then(function () { flash('Enlace copiado.', 'ok'); });
  }
  $('lsList').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-act]'); if (!btn) return;
    var li = btn.closest('.ls-card'), l = lists.filter(function (x) { return x.id === li.dataset.id; })[0]; if (!l) return;
    var act = btn.dataset.act, e = eventById(l.event_id);
    if (act === 'copy') lsCopy(listLink(l));
    else if (act === 'wa') {
      var txt = 'Hola 👋 Aquí tienes el enlace para apuntar a tus invitados a ' + (e ? e.title_es + ' (' + fmtDate(e.starts_at, { weekday: 'long', day: 'numeric', month: 'long' }) + ')' : 'el evento') + '. Puedes apuntar hasta ' + l.max_people + ' personas, hasta el ' + fmtDate(l.closes_at, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + ': ' + listLink(l);
      window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank', 'noopener');
    }
    else if (act === 'names') { lsOpen[l.id] = !lsOpen[l.id]; renderLists(); }
    else if (act === 'edit') lsOpenForm(l);
    else if (act === 'toggle') {
      api('guest_lists?id=eq.' + l.id, { method: 'PATCH', body: { closed: !l.closed } }).then(function () { l.closed = !l.closed; renderLists(); flash(l.closed ? 'Lista cerrada.' : 'Lista reabierta (si la fecha de cierre ya pasó, cambia también la fecha en Editar).', 'ok'); }).catch(function (x) { flash(x.message, 'error'); });
    }
    else if (act === 'del') {
      var n = (l.guest_list_entries || []).length;
      if (!confirm('¿Borrar la lista “' + l.label + '”' + (n ? ' y sus ' + n + ' nombres' : '') + '? El enlace dejará de funcionar. No se puede deshacer.')) return;
      api('guest_lists?id=eq.' + l.id, { method: 'DELETE' }).then(function () { lists = lists.filter(function (x) { return x.id !== l.id; }); openLists(); flash('Lista borrada.', 'ok'); }).catch(function (x) { flash(x.message, 'error'); });
    }
    else if (act === 'rm') {
      var en = (l.guest_list_entries || []).filter(function (x) { return x.id === btn.dataset.eid; })[0]; if (!en) return;
      api('guest_list_entries?id=eq.' + en.id, { method: 'DELETE' }).then(function () { l.guest_list_entries = l.guest_list_entries.filter(function (x) { return x.id !== en.id; }); renderLists(); }).catch(function (x) { flash(x.message, 'error'); });
    }
    else if (act === 'add') {
      var inp = li.querySelector('.ls-add input'), parts = inp.value.split(',').map(function (x) { return x.trim(); }), name = parts[0] || '', gmail = (parts[1] || '').toLowerCase();
      if (name.length < 2) { flash('Escribe el nombre.', 'error'); return; }
      if (gmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(gmail)) { flash('Ese email no es válido.', 'error'); return; }
      if ((l.guest_list_entries || []).length >= l.max_people) { flash('La lista ya está llena (' + l.max_people + '). Sube el máximo en Editar.', 'error'); return; }
      api('guest_list_entries', { method: 'POST', body: { list_id: l.id, name: name, email: gmail }, prefer: 'return=representation' }).then(function (rows) { (l.guest_list_entries = l.guest_list_entries || []).push(rows[0]); renderLists(); }).catch(function (x) { flash(x.message, 'error'); });
    }
  });
  $('lsList').addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && ev.target.matches('.ls-add input')) { ev.preventDefault(); ev.target.parentNode.querySelector('button').click(); } });

  // ─── Asistencia: marcar quién ha venido ─────────────────────────────
  // Pensado para la puerta del evento: lista grande, un toque por reserva.
  // Se guarda al instante y se refresca solo cada pocos segundos, para que
  // varias personas puedan marcar a la vez.
  var ckFilter = 'all', ckTimer = null, ckBusy = {};
  function ckEvents() {
    var now = Date.now();
    return events.filter(function (e) { return bookings.some(function (b) { return b.event_id === e.id; }) || lists.some(function (l) { return l.event_id === e.id; }) || new Date(e.starts_at).getTime() + e.duration_h * 3600000 > now - 86400000; })
      .sort(function (a, b) { return new Date(b.starts_at) - new Date(a.starts_at); });
  }
  function ckDefaultEvent(list) {
    // El que está en marcha; si no, el próximo; si no, el más reciente.
    var now = Date.now(), live = null, next = null;
    list.forEach(function (e) {
      var st = new Date(e.starts_at).getTime(), en = st + e.duration_h * 3600000;
      if (now >= st && now < en) live = live || e;
      else if (st > now && (!next || st < new Date(next.starts_at).getTime())) next = e;
    });
    return live || next || list[0];
  }
  function openCheckin() {
    var list = ckEvents(), keep = $('ckEvent').value;
    $('ckEvent').innerHTML = list.map(function (e) {
      return '<option value="' + esc(e.id) + '">' + esc(fmtDate(e.starts_at, { day: 'numeric', month: 'short' })) + ' · ' + esc(e.title_es) + '</option>';
    }).join('');
    var pick = (keep && list.some(function (e) { return e.id === keep; })) ? keep : (ckDefaultEvent(list) || {}).id;
    if (pick) $('ckEvent').value = pick;
    renderCheckin();
    clearInterval(ckTimer);
    ckTimer = setInterval(function () { if ($('tabCheckin').hidden) { clearInterval(ckTimer); return; } if (!(window.ROCE_ADMIN && window.ROCE_ADMIN.live && window.ROCE_ADMIN.live.covers('bookings'))) refreshCheckin(); }, 15000);   // con el canal en directo ya llega al instante
  }
  function refreshCheckin() {
    var id = $('ckEvent').value; if (!id) return Promise.resolve();
    return Promise.all([
      api('bookings?select=*,invoices(number,kind,doc_type,drive_url)&event_id=eq.' + encodeURIComponent(id)),
      api('guest_lists?select=*,guest_list_entries(*)&event_id=eq.' + encodeURIComponent(id))
    ]).then(function (r) {
      bookings = bookings.filter(function (b) { return b.event_id !== id; }).concat(r[0] || []);
      lists = lists.filter(function (l) { return l.event_id !== id; }).concat(r[1] || []);
      renderCheckin();
    }).catch(function () {});
  }
  function ckRows() {
    var id = $('ckEvent').value, q = $('ckSearch').value.trim().toLowerCase();
    return bookings.filter(function (b) { return b.event_id === id && b.status === 'confirmed' && (!q || (b.name + ' ' + b.ref + ' ' + b.email).toLowerCase().indexOf(q) !== -1); })
      .sort(function (a, b) { return a.name.localeCompare(b.name, 'es'); });
  }
  function ckEntries() {
    var id = $('ckEvent').value, out = [];
    lists.forEach(function (l) { if (l.event_id === id) (l.guest_list_entries || []).forEach(function (en) { out.push({ en: en, list: l }); }); });
    return out;
  }
  function renderCheckin() {
    var id = $('ckEvent').value, ev = eventById(id), q = $('ckSearch').value.trim().toLowerCase();
    var all = bookings.filter(function (b) { return b.event_id === id && b.status === 'confirmed'; });
    var entries = ckEntries();
    var total = all.reduce(function (n, b) { return n + b.qty; }, 0) + entries.length;
    var came = all.reduce(function (n, b) { return n + b.checked_in; }, 0) + entries.filter(function (x) { return x.en.checked_in; }).length;
    var ended = ev && new Date(ev.starts_at).getTime() + ev.duration_h * 3600000 <= Date.now();
    $('ckSummary').innerHTML = '<b>' + came + ' / ' + total + '</b><span>personas han venido' + (total - came > 0 ? ' · ' + (total - came) + (ended ? ' no han venido' : ' por llegar') : '') + (entries.length ? ' · ' + entries.length + ' en listas' : '') + '</span>' +
      '<div class="ck-bar"><i style="width:' + (total ? Math.round(came * 100 / total) : 0) + '%"></i></div>';
    var rows = ckRows().filter(function (b) { return ckFilter === 'all' || (ckFilter === 'in' ? b.checked_in > 0 : b.checked_in < b.qty); }).map(function (b) { return { kind: 'b', name: b.name, b: b }; });
    entries.filter(function (x) {
      return (!q || (x.en.name + ' ' + x.list.label + ' ' + x.list.host_name).toLowerCase().indexOf(q) !== -1) &&
        (ckFilter === 'all' || (ckFilter === 'in' ? x.en.checked_in : !x.en.checked_in));
    }).forEach(function (x) { rows.push({ kind: 'e', name: x.en.name, en: x.en, list: x.list }); });
    rows.sort(function (a, b) { return a.name.localeCompare(b.name, 'es'); });
    $('ckEmpty').textContent = (all.length || entries.length) ? 'Nadie coincide con ese filtro.' : 'No hay reservas ni listas para este evento.';
    $('ckEmpty').hidden = rows.length > 0;
    $('ckList').innerHTML = rows.map(function (r) {
      if (r.kind === 'e') {
        var inn = r.en.checked_in;
        return '<li class="ck-row' + (inn ? ' is-in' : '') + (!inn && ended ? ' is-late' : '') + '">' +
          '<div><div class="ck-name">' + esc(r.en.name) + '</div><div class="ck-meta"><span class="ck-tag">Lista</span>' + esc(r.list.label) + (r.list.host_name ? ' · ' + esc(r.list.host_name) : '') + (r.en.dni ? ' · DNI ' + esc(r.en.dni) : '') + ' · ' + (inn ? 'Ha venido' : (ended ? 'No ha venido' : 'Sin llegar')) + '</div></div>' +
          '<div class="ck-controls"><button class="ck-main' + (inn ? ' is-done' : '') + '" data-eid="' + r.en.id + '" data-act="etoggle" type="button">' + (inn ? '✓ Ha venido' : 'Ha venido') + '</button></div></li>';
      }
      var b = r.b;
      var done = b.checked_in === b.qty, some = b.checked_in > 0 && !done;
      var pay = b.total_cents > 0 ? (b.payment_status === 'paid' ? 'Pagado' : '<b style="color:var(--red)">Por cobrar ' + esc(money(b.total_cents)) + '</b>') : 'Gratis';
      var state = done ? (b.qty > 1 ? 'Han venido todos' : 'Ha venido') : some ? 'Faltan ' + (b.qty - b.checked_in) : (ended ? 'No ha venido' : 'Sin llegar');
      var controls = b.qty === 1
        ? '<button class="ck-main' + (done ? ' is-done' : '') + '" data-id="' + b.id + '" data-act="toggle" type="button">' + (done ? '✓ Ha venido' : 'Ha venido') + '</button>'
        : '<button class="ck-step" data-id="' + b.id + '" data-act="minus" type="button" aria-label="Uno menos"' + (b.checked_in <= 0 ? ' disabled' : '') + '>−</button>' +
          '<span class="ck-count">' + b.checked_in + '/' + b.qty + '</span>' +
          '<button class="ck-step" data-id="' + b.id + '" data-act="plus" type="button" aria-label="Uno más"' + (b.checked_in >= b.qty ? ' disabled' : '') + '>+</button>' +
          '<button class="ck-main' + (done ? ' is-done' : '') + '" data-id="' + b.id + '" data-act="all" type="button">' + (done ? '✓ Todos' : 'Todos') + '</button>';
      return '<li class="ck-row' + (done ? ' is-in' : '') + (!done && !some && ended ? ' is-late' : '') + '">' +
        '<div><div class="ck-name">' + esc(b.name) + '</div><div class="ck-meta">' + esc(b.ref) + (b.dni ? ' · DNI ' + esc(b.dni) : '') + ' · ' + b.qty + (b.qty === 1 ? ' entrada' : ' entradas') + ' · ' + pay + ' · ' + esc(state) +
          (b.notes ? '<br>' + esc(b.notes) : '') + '</div></div>' +
        '<div class="ck-controls">' + controls + '</div></li>';
    }).join('');
  }
  function ckSetEntry(en, val) {
    if (ckBusy[en.id] || !!val === !!en.checked_in) return;
    ckBusy[en.id] = true;
    var prev = { checked_in: en.checked_in, checked_in_at: en.checked_in_at };
    var patch = { checked_in: !!val, checked_in_at: val ? new Date().toISOString() : null };
    Object.assign(en, patch); renderCheckin();
    api('guest_list_entries?id=eq.' + en.id, { method: 'PATCH', body: patch }).catch(function (x) { Object.assign(en, prev); renderCheckin(); flash('No se ha podido guardar: ' + x.message, 'error'); })
      .then(function () { delete ckBusy[en.id]; });
  }
  function ckSet(b, n) {
    n = Math.max(0, Math.min(b.qty, n));
    if (ckBusy[b.id] || n === b.checked_in) return;
    ckBusy[b.id] = true;
    var prev = { checked_in: b.checked_in, checked_in_at: b.checked_in_at };
    var patch = { checked_in: n, checked_in_at: n > 0 ? new Date().toISOString() : null };
    Object.assign(b, patch); renderCheckin();
    api('bookings?id=eq.' + b.id, { method: 'PATCH', body: patch }).catch(function (x) { Object.assign(b, prev); renderCheckin(); flash('No se ha podido guardar: ' + x.message, 'error'); })
      .then(function () { delete ckBusy[b.id]; });
  }
  $('ckList').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-act]'); if (!btn) return;
    if (btn.dataset.act === 'etoggle') {
      var ent = null; lists.forEach(function (l) { (l.guest_list_entries || []).forEach(function (x) { if (x.id === btn.dataset.eid) ent = x; }); });
      if (ent) ckSetEntry(ent, !ent.checked_in);
      return;
    }
    var b = bookings.filter(function (x) { return x.id === btn.dataset.id; })[0]; if (!b) return;
    var act = btn.dataset.act;
    if (act === 'toggle') ckSet(b, b.checked_in ? 0 : b.qty);
    else if (act === 'all') ckSet(b, b.checked_in === b.qty ? 0 : b.qty);
    else if (act === 'plus') ckSet(b, b.checked_in + 1);
    else if (act === 'minus') ckSet(b, b.checked_in - 1);
  });
  $('ckEvent').addEventListener('change', function () { renderCheckin(); refreshCheckin(); });
  $('ckSearch').addEventListener('input', renderCheckin);
  document.querySelectorAll('.ck-chip').forEach(function (c) {
    c.addEventListener('click', function () {
      ckFilter = c.dataset.f;
      document.querySelectorAll('.ck-chip').forEach(function (x) { x.setAttribute('aria-pressed', x === c ? 'true' : 'false'); });
      renderCheckin();
    });
  });

  // ─── Escáner de entradas (QR) ───────────────────────────────────────
  // Lee el QR con la cámara (BarcodeDetector si el navegador lo tiene; si no, jsQR) y llama a la
  // función scan_ticket de la base de datos, que consulta y admite de forma atómica.
  var sc = { stream: null, timer: 0, det: null, canvas: null, busy: false, lastCode: '', lastAt: 0, audio: null };
  function scBeep(ok) {
    try { if (navigator.vibrate) navigator.vibrate(ok ? 90 : [140, 60, 140]); } catch (e) {}
    try {
      sc.audio = sc.audio || new (window.AudioContext || window.webkitAudioContext)();
      var t0 = sc.audio.currentTime;
      (ok ? [880, 1320] : [200, 160]).forEach(function (f, i) {
        var o = sc.audio.createOscillator(), g = sc.audio.createGain();
        o.frequency.value = f; g.gain.value = 0.18; o.connect(g); g.connect(sc.audio.destination);
        o.start(t0 + i * 0.13); o.stop(t0 + i * 0.13 + 0.11);
      });
    } catch (e) {}
  }
  function scShow(kind, title, sub, buttons) {
    var r = $('scResult'); r.className = 'sc-result' + (kind ? ' is-' + kind : '');
    r.innerHTML = '<div class="sc-t">' + esc(title) + '</div>' + (sub ? '<div class="sc-s">' + sub + '</div>' : '');
    var a = $('scActions'); a.innerHTML = '';
    (buttons || []).forEach(function (b) {
      var el = document.createElement('button'); el.type = 'button'; el.textContent = b.label; if (b.ghost) el.className = 'is-ghost';
      el.addEventListener('click', b.fn); a.appendChild(el);
    });
    if (kind === 'ok') scBeep(true); else if (kind === 'bad' || kind === 'warn') scBeep(false);
  }
  function scToken(raw) {
    raw = String(raw || '').trim();
    var m = raw.match(/[?&]t=([a-f0-9]{32})/i); if (m) return m[1].toLowerCase();
    return /^[a-f0-9]{32}$/i.test(raw) ? raw.toLowerCase() : '';
  }
  function scCall(token, n) {
    return api('rpc/scan_ticket', { method: 'POST', body: { p_token: token, p_count: n } }).then(function (r) { return Array.isArray(r) ? r[0] : r; });
  }
  function scResume(ms) { setTimeout(function () { sc.busy = false; }, ms || 1200); }
  function scCounter() { var b = $('ckSummary').querySelector('b'); $('scCount').textContent = b ? ' · ' + b.textContent + ' han venido' : ''; }
  function scAdmit(tok, n) {
    scShow('', 'Admitiendo…', '');
    return scCall(tok, n).then(function (r) {
      if (r.result === 'admitted') {
        scShow('ok', 'Admitida', esc(r.name) + ' · ' + n + (n === 1 ? ' persona' : ' personas') + (r.qty > 1 ? ' (' + r.checked_in + ' de ' + r.qty + ')' : ''));
        refreshCheckin().then(scCounter);
      } else if (r.result === 'already') scShow('bad', 'Ya admitida', esc(r.name) + ' · ya han entrado todos');
      else scShow('bad', 'No se ha podido admitir', esc(r.result));
      scResume(1500);
    }).catch(function (x) { scShow('bad', 'Error', esc(x.message)); scResume(1500); });
  }
  function scHandle(raw) {
    if (sc.busy) return;
    var now = Date.now();
    if (raw === sc.lastCode && now - sc.lastAt < 4000) return;
    sc.lastCode = raw; sc.lastAt = now;
    var tok = scToken(raw);
    if (!tok) { scShow('bad', 'QR no válido', 'Este QR no es una entrada de ROCE.'); scResume(1500); return; }
    sc.busy = true; scShow('', 'Comprobando…', '');
    scCall(tok, 0).then(function (r) {
      if (!r || r.result === 'unknown') { scShow('bad', 'QR desconocido', 'No existe ninguna entrada con este código.'); return scResume(1800); }
      var who = esc(r.name) + ' · ' + esc(r.ref);
      if (r.result === 'cancelled') { scShow('bad', 'Entrada anulada', who + '<br>Reserva cancelada o devuelta.'); return scResume(2000); }
      if (r.result === 'unpaid') { scShow('bad', 'Sin pagar', who + '<br>El pago online no se ha completado.'); return scResume(2000); }
      var sel = $('ckEvent').value;
      if (r.event_id !== sel) {
        var oe = eventById(r.event_id);
        scShow('warn', 'Otro evento', who + '<br>Es para «' + esc(oe ? oe.title_es : r.event_id) + '», no para el evento seleccionado. No se admite.');
        return scResume(2200);
      }
      if (r.result === 'already') {
        var when = r.checked_in_at ? ' a las ' + new Date(r.checked_in_at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' }) : '';
        scShow('bad', 'Ya admitida', who + '<br>Ya han entrado ' + r.checked_in + ' de ' + r.qty + when + '.');
        return scResume(2200);
      }
      var left = r.qty - r.checked_in, toPay = r.result === 'topay';
      if (left === 1 && !toPay) return scAdmit(tok, 1);
      var btns = [];
      if (left > 1) btns.push({ label: 'Admitir 1', fn: function () { scAdmit(tok, 1); } });
      btns.push({ label: left > 1 ? 'Admitir ' + left : 'Admitir', fn: function () { scAdmit(tok, left); } });
      btns.push({ label: 'No admitir', ghost: true, fn: function () { scShow('', 'Apunta al QR', 'Coloca el QR de la entrada dentro del cuadro'); sc.busy = false; } });
      scShow(toPay ? 'warn' : '', toPay ? 'Por cobrar ' + money(r.total_cents) : 'Entrada válida', who + '<br>' + left + (left === 1 ? ' persona por entrar' : ' personas por entrar') + (r.qty > 1 ? ' (de ' + r.qty + ')' : ''), btns);
    }).catch(function (x) { scShow('bad', 'Error', esc(x.message)); scResume(1800); });
  }
  function scLoadJsQR() {
    if (window.jsQR) return Promise.resolve();
    return new Promise(function (res, rej) { var el = document.createElement('script'); el.src = '/assets/js/jsQR.js?v=1'; el.onload = res; el.onerror = rej; document.head.appendChild(el); });
  }
  function scTick() {
    if (!sc.stream) return;
    var v = $('scVideo');
    function next() { sc.timer = setTimeout(scTick, 140); }
    if (v.readyState < 2 || !v.videoWidth) return next();
    if (sc.det) { sc.det.detect(v).then(function (codes) { if (codes && codes[0]) scHandle(codes[0].rawValue); }).catch(function () {}).then(next); return; }
    var w = 480, h = Math.max(1, Math.round(v.videoHeight * w / v.videoWidth));
    sc.canvas = sc.canvas || document.createElement('canvas'); sc.canvas.width = w; sc.canvas.height = h;
    var cx = sc.canvas.getContext('2d', { willReadFrequently: true }); cx.drawImage(v, 0, 0, w, h);
    var c = window.jsQR(cx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
    if (c && c.data) scHandle(c.data);
    next();
  }
  function scStop() {
    clearTimeout(sc.timer); sc.timer = 0;
    if (sc.stream) sc.stream.getTracks().forEach(function (t) { t.stop(); });
    sc.stream = null; $('scVideo').srcObject = null;
  }
  function scOpen() {
    var ev = eventById($('ckEvent').value);
    if (!ev) { flash('Elige primero un evento.', 'error'); return; }
    $('scEvent').textContent = ev.title_es; scCounter();
    scShow('', 'Apunta al QR', 'Coloca el QR de la entrada dentro del cuadro');
    sc.busy = false; sc.lastCode = ''; $('scModal').hidden = false; document.documentElement.style.overflow = 'hidden';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { scShow('warn', 'Sin cámara', 'Este navegador no permite usar la cámara. Usa el cuadro de abajo o la lista.'); $('scModal').querySelector('details').open = true; return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }).then(function (stream) {
      sc.stream = stream; var v = $('scVideo'); v.srcObject = stream;
      return v.play().catch(function () {});
    }).then(function () {
      var useNative = window.BarcodeDetector && (!BarcodeDetector.getSupportedFormats ? true : BarcodeDetector.getSupportedFormats().then(function (f) { return f.indexOf('qr_code') !== -1; }));
      return Promise.resolve(useNative).then(function (ok) {
        if (ok) { try { sc.det = new BarcodeDetector({ formats: ['qr_code'] }); return; } catch (e) {} }
        sc.det = null; return scLoadJsQR();
      });
    }).then(function () { if (sc.stream) scTick(); })
      .catch(function (x) {
        scShow('warn', 'No se puede usar la cámara', (x && x.name === 'NotAllowedError' ? 'Has bloqueado el permiso de cámara. Actívalo en los ajustes del navegador para roce.es.' : 'Prueba con el cuadro de abajo.'));
        $('scModal').querySelector('details').open = true;
      });
  }
  function scClose() { scStop(); $('scModal').hidden = true; document.documentElement.style.overflow = ''; refreshCheckin(); }
  $('ckScan').addEventListener('click', scOpen);
  $('scClose').addEventListener('click', scClose);
  $('scGo').addEventListener('click', function () { var v = $('scCode').value; $('scCode').value = ''; sc.lastCode = ''; if (v.trim()) scHandle(v); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('scModal').hidden) scClose(); });

  // ─── Equipo ─────────────────────────────────────────────────────────
  // Crear cuentas y cambiar contraseñas ajenas lo hace la función admin-team (servidor).
  function teamCall(action, email, password, role) {
    var pre = session && session.expires_at < Date.now() ? refresh() : Promise.resolve();
    return pre.then(function () {
      return fetch(cfg.url + '/functions/v1/admin-team', { method: 'POST', headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: action, email: email, password: password, role: role }) });
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error(d.error || ('Error ' + r.status)); e.code = d.error; throw e; } return d; }); });
  }
  var myRole = 'staff';
  var TEAM_ERR = { weak_password: 'La contraseña debe tener al menos 10 caracteres.', bad_email: 'Ese email no es válido.', create_failed: 'No se ha podido crear la cuenta.', no_account: 'Esa persona no tiene cuenta todavía.', self: 'No puedes quitarte a ti mismo.', forbidden: 'No tienes permiso.' };
  function genPass() {
    var chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', a = new Uint32Array(14), o = '';
    crypto.getRandomValues(a); for (var i = 0; i < a.length; i++) o += chars[a[i] % chars.length];
    return o;
  }
  // ─── Avisos por email de cada persona (los envía booking-email; columna admins.notify) ───
  var NOTIFY = [['table_new', 'Reservas de mesa nuevas'], ['table_cancelled', 'Reservas de mesa anuladas'], ['table_changed', 'Cambios en una reserva (día, hora o personas)'], ['table_noshow', 'Clientes que no vienen (no show)'], ['table_charged', 'Penalizaciones cobradas'], ['event_paid', 'Entradas de eventos pagadas']];
  function notifyBoxes(sel) {
    return NOTIFY.map(function (n) { return '<label><input type="checkbox" data-nk="' + n[0] + '"' + (sel.indexOf(n[0]) !== -1 ? ' checked' : '') + '> ' + esc(n[1]) + '</label>'; }).join('');
  }
  function notifyPicked(wrap) { return [].map.call(wrap.querySelectorAll('input[data-nk]:checked'), function (i) { return i.dataset.nk; }); }
  var NOTIFY_SQL = 'Para activar los avisos ejecuta antes equipo_avisos.sql en Supabase.';
  function loadMyNotify() {
    return api('admins?select=email,notify&email=eq.' + encodeURIComponent(String(session.email).toLowerCase())).then(function (rows) {
      var me = (rows || [])[0] || {}; $('myNotifyBoxes').innerHTML = notifyBoxes(Array.isArray(me.notify) ? me.notify : []); $('myNotifySave').disabled = false;
    }).catch(function () { $('myNotifyBoxes').innerHTML = '<p class="ad-meta">' + esc(NOTIFY_SQL) + '</p>'; $('myNotifySave').disabled = true; });
  }
  $('myNotify').addEventListener('submit', function (e) {
    e.preventDefault(); var keys = notifyPicked($('myNotifyBoxes')); $('myNotifySave').disabled = true;
    api('rpc/admin_set_my_notify', { method: 'POST', body: { p_keys: keys } })
      .then(function () { flash(keys.length ? 'Avisos guardados: recibirás ' + keys.length + ' tipo(s) de aviso en tu correo.' : 'Avisos guardados: no recibirás ninguno en tu correo.', 'ok'); })
      .catch(function (x) { flash('No se han podido guardar los avisos: ' + x.message, 'error'); })
      .then(function () { $('myNotifySave').disabled = false; });
  });
  function permsGrid(cur) {
    return PERMS.map(function (g) {
      return '<div class="ad-permgroup"><b>' + esc(g.group) + '</b>' + g.items.map(function (i) {
        return '<label' + (i[2] ? ' class="is-sub"' : '') + '><input type="checkbox" data-tab="' + i[0] + '"' + (cur.indexOf(i[0]) !== -1 ? ' checked' : '') + '> ' + esc(i[1]) + (SENS[i[0]] ? ' <span class="ad-tag is-red">Sensible</span>' : '') + '</label>';
      }).join('') + '</div>';
    }).join('');
  }
  // Un permiso de detalle necesita su pestaña: marcarlo marca la pestaña; quitar la pestaña quita sus detalles.
  function fixDeps(wrap, box) {
    var k = box.dataset.tab;
    PERMS.forEach(function (g) { g.items.forEach(function (i) {
      var inp = wrap.querySelector('input[data-tab="' + i[0] + '"]');
      var pb = box.checked && i[0] === k && i[2] ? wrap.querySelector('input[data-tab="' + i[2] + '"]') : null;
      if (pb && !pb.checked) { pb.checked = true; fixDeps(wrap, pb); }   // el permiso del que depende (y el de ese, si lo tiene)
      if (!box.checked && i[2] === k && inp && inp.checked) { inp.checked = false; fixDeps(wrap, inp); }
    }); });
  }
  function permsHtml(p) {
    if (p.role === 'admin') return '<div class="ad-meta">Acceso a todo, incluido Equipo.</div>';
    var cur = Array.isArray(p.tabs) ? p.tabs : DEFAULT_TABS, rl = p.role_id ? roleOf(p.role_id) : null;
    var n = cur.filter(function (t) { return ALL_PERMS.indexOf(t) !== -1; });
    return '<details class="ad-permbox"><summary>Permisos (' + n.length + ' de ' + ALL_PERMS.length + ')</summary>' + (rl ? '<p class="ad-meta">Además tiene los permisos de su rol «' + esc(rl.name) + '» (' + (rl.tabs || []).length + '). Se cambian en «Roles».</p>' : '') + permTools(p.email) + '<div class="ad-perms is-grid" data-email="' + esc(p.email) + '" data-saved="' + esc(JSON.stringify(n)) + '" aria-label="Permisos de ' + esc(p.email) + '">' + permsGrid(cur) + '</div>' +
      '<div class="ad-permbar" hidden><span>Cambios sin guardar</span><button class="ad-btn is-small" type="button" data-act="saveperms" data-email="' + esc(p.email) + '">Guardar permisos</button><button class="ad-btn is-small is-ghost" type="button" data-act="resetperms" data-email="' + esc(p.email) + '">Descartar</button></div></details>';
  }
  function presetOpts() { return '<option value="">Aplicar plantilla…</option>' + PRESETS.map(function (x, i) { return '<option value="' + i + '">' + esc(x[0]) + '</option>'; }).join(''); }
  function permTools(email) {
    var others = (teamRows || []).filter(function (r) { return r.email.toLowerCase() !== String(email).toLowerCase() && r.role !== 'admin'; });
    return '<div class="ad-permtools"><select data-tpl aria-label="Aplicar plantilla">' + presetOpts() + '</select>' +
      (others.length ? '<select data-copy aria-label="Copiar permisos de otra persona"><option value="">Copiar de…</option>' + others.map(function (r) { return '<option value="' + esc(r.email) + '">' + esc(((r.first_name || '') + ' ' + (r.last_name || '')).trim() || r.email) + '</option>'; }).join('') + '</select>' : '') +
      '<span class="ad-meta" style="display:inline">Se marcan las casillas; no se guarda hasta pulsar «Guardar permisos».</span></div>';
  }
  function setPerms(wrap, list) {
    var set = list.slice(); for (var pass = 0; pass < 2; pass++) PERMS.forEach(function (g) { g.items.forEach(function (i) { if (i[2] && set.indexOf(i[0]) !== -1 && set.indexOf(i[2]) === -1) set.push(i[2]); }); });
    [].forEach.call(wrap.querySelectorAll('input[data-tab]'), function (i) { i.checked = set.indexOf(i.dataset.tab) !== -1; });
  }
  function chipsHtml(p) {
    if (p.role === 'admin') return '<div class="ad-chips"><span class="ad-chip is-red">Acceso total · incluye sueldos y datos personales</span></div>';
    var cur = effTabs(p), rl = p.role_id ? roleOf(p.role_id) : null;
    var out = (rl ? '<span class="ad-chip is-role">Rol: ' + esc(rl.name) + '</span>' : '') + PERMS.map(function (g) {
      var have = g.items.filter(function (i) { return cur.indexOf(i[0]) !== -1; });
      return have.length ? '<span class="ad-chip">' + esc(g.group) + ' ' + have.length + '/' + g.items.length + '</span>' : '';
    }).join('');
    var sens = Object.keys(SENS).filter(function (k) { return cur.indexOf(k) !== -1; }).map(function (k) { return '<span class="ad-chip is-red">' + esc(SENS[k]) + '</span>'; }).join('');
    return '<div class="ad-chips">' + (out || '<span class="ad-chip is-off">Sin acceso a ninguna pestaña</span>') + sens + '</div>';
  }
  function sensOverview(rows) {
    var admins = rows.filter(function (r) { return r.role === 'admin'; });
    var nm = function (r) { return esc(((r.first_name || '') + ' ' + (r.last_name || '')).trim() || r.email); };
    return '<details class="ad-permbox" id="teamSensBox"><summary>Quién ve la información sensible</summary><div class="ad-sens">' + Object.keys(SENS).map(function (k) {
      var who = rows.filter(function (r) { return r.role !== 'admin' && effTabs(r).indexOf(k) !== -1; });
      return '<div><b>' + esc(SENS[k]) + '</b><br>' + (admins.map(function (r) { return '<span class="ad-chip is-red">' + nm(r) + ' · admin</span>'; }).join('') + who.map(function (r) { return '<span class="ad-chip">' + nm(r) + '</span>'; }).join('') || '<span class="ad-meta" style="display:inline">Nadie</span>') + '</div>';
    }).join('') + '<p class="ad-meta">Los administradores ven todo. Mantén pocos administradores: para el resto, da solo el permiso concreto.</p></div></details>';
  }
  // ─── Roles: paquetes de permisos con nombre (p. ej. «Manager de Cocina») ───
  function renderRoles(ok) {
    var box = $('teamRoles'); if (!box) return;
    if (!ok) { box.innerHTML = '<p class="ad-meta">Para crear roles ejecuta antes supabase/hr.sql en Supabase.</p>'; return; }
    box.innerHTML = (teamRoles.length ? '<ul class="ad-list">' + teamRoles.map(function (r) {
      var members = teamRows.filter(function (p) { return p.role_id === r.id; }), sens = Object.keys(SENS).filter(function (k) { return (r.tabs || []).indexOf(k) !== -1; });
      return '<li class="ad-person"><div><b>' + esc(r.name) + '</b> <span class="ad-meta" style="display:inline">' + (r.tabs || []).length + ' permisos · ' + members.length + (members.length === 1 ? ' persona' : ' personas') + '</span>' + (r.description ? '<div class="ad-meta">' + esc(r.description) + '</div>' : '') +
        '<div class="ad-chips">' + (sens.map(function (k) { return '<span class="ad-chip is-red">' + esc(SENS[k]) + '</span>'; }).join('')) + (members.length ? members.map(function (p) { return '<span class="ad-chip">' + esc(((p.first_name || '') + ' ' + (p.last_name || '')).trim() || p.email) + '</span>'; }).join('') : '<span class="ad-chip is-off">Sin nadie</span>') + '</div></div>' +
        '<div class="ad-actions" style="grid-column:auto"><button class="ad-btn is-small is-ghost" type="button" data-role-act="edit" data-id="' + r.id + '">Editar</button> <button class="ad-btn is-small is-danger" type="button" data-role-act="del" data-id="' + r.id + '">Borrar</button></div></li>';
    }).join('') + '</ul>' : '<p class="ad-meta">Aún no hay roles.</p>') + '<div class="ad-bar" style="justify-content:flex-start;margin-top:.6rem"><button class="ad-btn is-small" type="button" data-role-act="new">+ Crear rol</button></div>';
  }
  function roleModal(r) {
    var m = document.createElement('div'); m.className = 'ad-modal';
    m.innerHTML = '<div class="ad-sheet"><h2 class="ad-sub">' + (r ? 'Editar rol' : 'Nuevo rol') + '</h2><div class="ad-grid"><label class="ad-field"><span>Nombre</span><input id="rlName" maxlength="60" value="' + esc(r ? r.name : '') + '" placeholder="p. ej. Manager de Cocina"></label><label class="ad-field"><span>Descripción (opcional)</span><input id="rlDesc" maxlength="200" value="' + esc(r ? r.description : '') + '"></label></div>' +
      '<div class="ad-permtools"><select id="rlTpl">' + presetOpts() + '</select><span class="ad-meta" style="display:inline">Qué puede hacer quien tenga este rol. En Personal, los managers ven solo a su equipo (él y quienes cuelgan de él en el organigrama) salvo que marques «Toda la plantilla».</span></div>' +
      '<div class="ad-perms is-grid" id="rlPerms">' + permsGrid(r ? r.tabs || [] : []) + '</div><div class="ad-bar" style="justify-content:flex-start;margin-top:1rem"><button class="ad-btn" type="button" id="rlSave">Guardar rol</button><button class="ad-btn is-ghost" type="button" data-x>Cancelar</button></div></div>';
    document.body.appendChild(m);
    m.addEventListener('click', function (e) { if (e.target === m || e.target.closest('[data-x]')) m.remove(); });
    var wrap = m.querySelector('#rlPerms');
    wrap.addEventListener('change', function (e) { var b = e.target.closest('input'); if (b) fixDeps(wrap, b); });
    m.querySelector('#rlTpl').addEventListener('change', function (e) { if (e.target.value) { setPerms(wrap, PRESETS[+e.target.value][1]); e.target.value = ''; } });
    m.querySelector('#rlSave').addEventListener('click', function () {
      var name = m.querySelector('#rlName').value.trim(); if (!name) { flash('Pon un nombre al rol.', 'error'); return; }
      var tabs = permsTabs(wrap), was = r ? r.tabs || [] : [], add = Object.keys(SENS).filter(function (k) { return tabs.indexOf(k) !== -1 && was.indexOf(k) === -1; });
      if (add.length && !confirm('Este rol dará acceso a información sensible a quien lo tenga:\n\n• ' + add.map(function (k) { return SENS[k]; }).join('\n• ') + '\n\nQuedará registrado. ¿Continuar?')) return;
      var body = { name: name, description: m.querySelector('#rlDesc').value.trim(), tabs: tabs };
      (r ? api('panel_roles?id=eq.' + r.id, { method: 'PATCH', body: body }) : api('panel_roles', { method: 'POST', body: body })).then(function () { m.remove(); flash('Rol guardado.', 'ok'); return loadTeam(); })
        .catch(function (x) { flash(/duplicate|unique/i.test(x.message) ? 'Ya existe un rol con ese nombre.' : 'No se ha podido guardar el rol: ' + x.message, 'error'); });
    });
  }
  $('teamRoles').addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-role-act]'); if (!b) return; var a = b.dataset.roleAct, r = roleOf(b.dataset.id);
    if (a === 'new') roleModal(null); else if (a === 'edit' && r) roleModal(r);
    else if (a === 'del' && r) {
      var n = teamRows.filter(function (p) { return p.role_id === r.id; }).length;
      if (!confirm('¿Borrar el rol «' + r.name + '»?' + (n ? (n === 1 ? ' 1 persona perderá sus permisos.' : ' ' + n + ' personas perderán sus permisos.') : ''))) return;
      api('panel_roles?id=eq.' + r.id, { method: 'DELETE', prefer: 'return=minimal' }).then(function () { flash('Rol borrado.', 'ok'); return loadTeam(); }).catch(function (x) { flash('No se ha podido borrar: ' + x.message, 'error'); });
    }
  });
  var AUDIT_AREA = { permisos: 'Permisos', acceso: 'Accesos', sueldos: 'Sueldos', nominas: 'Nóminas', personal: 'Personal', fichajes: 'Fichajes' };
  function permName(k) { for (var g = 0; g < PERMS.length; g++) for (var i = 0; i < PERMS[g].items.length; i++) if (PERMS[g].items[i][0] === k) return PERMS[g].items[i][1].split(':')[0].split(' (')[0]; return k; }
  function auditDetail(r) {
    var d = r.detail || {};
    if (r.area === 'permisos' && (r.action === 'cambio' || r.action === 'cambia rol')) {
      var add = (d['añadidos'] || []).map(permName), del = (d.quitados || []).map(permName), t = [];
      if (d.role_antes !== d.role_ahora && d.role_antes != null) t.push('nivel: ' + (d.role_antes === 'admin' ? 'Administrador' : 'Equipo') + ' → ' + (d.role_ahora === 'admin' ? 'Administrador' : 'Equipo'));
      if (d.rol_antes !== d.rol_ahora && (d.rol_antes || d.rol_ahora)) t.push('rol: ' + (d.rol_antes || 'ninguno') + ' → ' + (d.rol_ahora || 'ninguno'));
      if (add.length) t.push('+ ' + add.join(', ')); if (del.length) t.push('− ' + del.join(', '));
      return t.join(' · ');
    }
    if (d.campos) return 'campos: ' + d.campos.join(', ');
    return '';
  }
  function loadAudit() {
    var b = $('teamAuditBody'); b.innerHTML = '<p class="ad-meta">Cargando…</p>';
    api('panel_audit?select=*&order=at.desc&limit=150').then(function (rows) {
      b.innerHTML = (rows || []).length ? '<ul class="ad-audit">' + rows.map(function (r) {
        return '<li><span class="ad-meta" style="display:inline">' + esc(fmtDate(r.at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) + '</span> <b>' + esc(r.actor) + '</b> <span class="ad-tag">' + esc(AUDIT_AREA[r.area] || r.area) + '</span> ' + esc(r.action) + (r.subject && r.area === 'permisos' ? ' · ' + esc(r.subject) : '') + (auditDetail(r) ? '<br><span class="ad-meta" style="display:inline">' + esc(auditDetail(r)) + '</span>' : '') + '</li>';
      }).join('') + '</ul>' : '<p class="ad-meta">Todavía no hay cambios registrados.</p>';
    }).catch(function () { b.innerHTML = '<p class="ad-meta">Para activar el historial ejecuta antes supabase/hr.sql en Supabase.</p>'; });
  }
  function permsTabs(wrap) { return Array.prototype.map.call(wrap.querySelectorAll('input:checked'), function (i) { return i.dataset.tab; }); }
  function permsMark(wrap) {
    var now = permsTabs(wrap).sort(), saved = JSON.parse(wrap.dataset.saved || '[]').sort(), dirty = JSON.stringify(now) !== JSON.stringify(saved);
    var box = wrap.closest('details'); box.querySelector('.ad-permbar').hidden = !dirty;
    box.querySelector('summary').textContent = 'Permisos (' + now.length + ' de ' + ALL_PERMS.length + ')' + (dirty ? ' · sin guardar' : '');
  }
  // Se marcan y desmarcan los permisos sin guardar nada; al terminar, un solo botón "Guardar permisos".
  $('teamList').addEventListener('change', function (ev) {
    var rs = ev.target.closest('select[data-rolesel]');
    if (rs) {
      var rr = rs.value ? roleOf(rs.value) : null, ns = rr ? Object.keys(SENS).filter(function (k) { return (rr.tabs || []).indexOf(k) !== -1; }) : [];
      if (ns.length && !confirm('El rol «' + rr.name + '» da acceso a información sensible a ' + rs.dataset.email + ':\n\n• ' + ns.map(function (k) { return SENS[k]; }).join('\n• ') + '\n\nQuedará registrado. ¿Continuar?')) { return loadTeam(); }
      return void api('admins?email=eq.' + encodeURIComponent(rs.dataset.email), { method: 'PATCH', body: { role_id: rs.value || null } }).then(function () { flash(rr ? rs.dataset.email + ' ahora tiene el rol «' + rr.name + '».' : 'Rol quitado a ' + rs.dataset.email + '.', 'ok'); return loadTeam(); }).catch(function (x) { flash('No se ha podido cambiar el rol: ' + x.message + ' (¿has ejecutado supabase/hr.sql?)', 'error'); loadTeam(); });
    }
    var sel = ev.target.closest('select[data-tpl], select[data-copy]');
    if (sel) {
      var w = sel.closest('details').querySelector('.ad-perms'); if (!sel.value) return;
      if (sel.hasAttribute('data-tpl')) setPerms(w, PRESETS[+sel.value][1]);
      else { var src = (teamRows || []).filter(function (r) { return r.email === sel.value; })[0]; setPerms(w, src && Array.isArray(src.tabs) ? src.tabs : DEFAULT_TABS); }
      sel.value = ''; return permsMark(w);
    }
    var box = ev.target.closest('.ad-perms input'); if (!box || box.dataset.nk) return;   /* los avisos por email no son permisos */
    var wrap = box.closest('.ad-perms'); fixDeps(wrap, box); permsMark(wrap);
  });
  $('teamNewTabs').innerHTML = permsGrid(['checkin']);
  (function () { var s = document.createElement('select'); s.id = 'teamTpl'; s.setAttribute('aria-label', 'Plantilla de permisos'); s.innerHTML = presetOpts(); s.style.margin = '0 0 0.5rem';
    s.addEventListener('change', function () { if (s.value) { setPerms($('teamNewTabs'), PRESETS[+s.value][1]); s.value = ''; } });
    $('teamNewTabs').parentNode.insertBefore(s, $('teamNewTabs')); })();
  $('teamNewTabs').addEventListener('change', function (ev) { var box = ev.target.closest('input'); if (box) fixDeps($('teamNewTabs'), box); });
  $('teamRole').addEventListener('change', function () { $('teamNewTabs').closest('.ad-field').hidden = $('teamRole').value === 'admin'; });
  var teamRows = [];
  function loadTeam() {
    return Promise.all([api('rpc/admin_team', { method: 'POST', body: {} }), api('admins?select=email,notify').catch(function () { return null; }), api('admins?select=email,role_id').catch(function () { return null; }), api('panel_roles?select=*&order=name').catch(function () { return null; })]).then(function (res) {
      var rows = res[0], nmap = {}; teamRoles = res[3] || teamRoles; var rmap = {}; (res[2] || []).forEach(function (r) { rmap[String(r.email).toLowerCase()] = r.role_id; });
      (rows || []).forEach(function (p) { p.role_id = rmap[p.email.toLowerCase()] || null; }); teamRows = rows || []; renderRoles(res[3] !== null);
      if (Array.isArray(res[1])) res[1].forEach(function (r) { nmap[String(r.email).toLowerCase()] = Array.isArray(r.notify) ? r.notify : []; });
      (rows || []).forEach(function (p) { if (nmap[p.email.toLowerCase()]) p.notify = nmap[p.email.toLowerCase()]; else if (Array.isArray(res[1])) p.notify = []; });
      var me = String(session.email).toLowerCase();
      $('teamSens').innerHTML = sensOverview(rows || []); teamFilter();
      $('teamList').innerHTML = (rows || []).map(function (p) {
        var mine = p.email.toLowerCase() === me;
        var full = ((p.first_name || '') + ' ' + (p.last_name || '')).trim();
        return '<li class="ad-person" data-q="' + esc((full + ' ' + p.email).toLowerCase()) + '"><div><b>' + esc(full || p.email) + '</b>' + (full ? ' <span class="ad-meta" style="display:inline">' + esc(p.email) + '</span>' : '') + (mine ? ' <span class="ad-tag">Tú</span>' : '') + ' <span class="ad-tag' + (p.role === 'admin' ? ' is-green' : '') + '">' + (p.role === 'admin' ? 'Administrador' : 'Equipo') + '</span>' + (p.role !== 'admin' && teamRoles.length ? ' <select class="ad-rolesel" data-rolesel data-email="' + esc(p.email) + '" aria-label="Rol de ' + esc(p.email) + '"><option value="">Sin rol</option>' + teamRoles.map(function (r) { return '<option value="' + r.id + '"' + (p.role_id === r.id ? ' selected' : '') + '>' + esc(r.name) + '</option>'; }).join('') + '</select>' : '') +
          (mine || !Array.isArray(p.notify) ? '' : '<details class="ad-permbox"><summary>Avisos por email (' + p.notify.length + ' de ' + NOTIFY.length + ')</summary><div class="ad-perms is-grid is-notify" data-email="' + esc(p.email) + '">' + notifyBoxes(p.notify) + '</div><div class="ad-bar" style="justify-content:flex-start;margin-top:0.4rem"><button class="ad-btn is-small" type="button" data-act="savenotify" data-email="' + esc(p.email) + '">Guardar avisos</button></div></details>') +
          '<div class="ad-meta">' + (p.has_account
            ? (p.last_sign_in ? 'Último acceso: ' + esc(fmtDate(p.last_sign_in, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) : 'Cuenta creada, aún no ha entrado')
            : '<span class="ad-tag is-red">Sin cuenta</span> Créala con “Nueva contraseña”') + '</div>' + chipsHtml(p) + permsHtml(p) + '</div>' +
          '<div class="ad-actions" style="grid-column:auto">' + (mine ? '' : ' <button class="ad-btn is-small is-ghost" data-act="name" data-email="' + esc(p.email) + '" data-name="' + esc(full) + '" type="button">' + (full ? 'Cambiar nombre' : 'Poner nombre') + '</button> <button class="ad-btn is-small is-ghost" data-act="pw" data-email="' + esc(p.email) + '" type="button">' + (p.has_account ? 'Nueva contraseña' : 'Crear cuenta') + '</button> <button class="ad-btn is-small is-ghost" data-act="role" data-role="' + (p.role === 'admin' ? 'staff' : 'admin') + '" data-email="' + esc(p.email) + '" type="button">' + (p.role === 'admin' ? 'Pasar a Equipo' : 'Hacer administrador') + '</button> <button class="ad-btn is-small is-danger" data-act="rm" data-email="' + esc(p.email) + '" type="button">Quitar</button>') + '</div></li>';
      }).join(''); teamFilter();
    }).catch(function (e) { flash('No se ha podido cargar el equipo: ' + e.message, 'error'); });
  }
  function teamFilter() {
    var q = ($('teamQ').value || '').toLowerCase().trim();
    [].forEach.call($('teamList').children, function (li) { li.hidden = !!q && (li.dataset.q || '').indexOf(q) === -1; });
  }
  $('teamQ').addEventListener('input', teamFilter);
  $('teamAudit').addEventListener('toggle', function () { if ($('teamAudit').open) loadAudit(); });
  function showCreds(email, pass, verb) {
    flash(verb + ' ' + email + ' · contraseña: ' + pass + ' (pásasela ahora; no se vuelve a mostrar)', 'ok');
    clearTimeout(msgTimer);
  }
  $('teamGen').addEventListener('click', function () { $('teamPass').value = genPass(); });
  $('teamForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var email = $('teamEmail').value.trim().toLowerCase(), pass = $('teamPass').value;
    var first = $('teamFirst').value.trim(), last = $('teamLast').value.trim();
    $('teamAdd').disabled = true;
    var newTabs = Array.prototype.map.call($('teamNewTabs').querySelectorAll('input:checked'), function (i) { return i.dataset.tab; });
    var asRole = $('teamRole').value;
    teamCall('create', email, pass, asRole).then(function (d) {
      $('teamEmail').value = ''; $('teamPass').value = ''; $('teamFirst').value = ''; $('teamLast').value = '';
      var extra = {}; if (asRole !== 'admin' && !d.existed) extra.tabs = newTabs; if (first) { extra.first_name = first; extra.last_name = last; }
      return (Object.keys(extra).length ? api('admins?email=eq.' + encodeURIComponent(email), { method: 'PATCH', body: extra }).catch(function () { flash('Cuenta creada, pero el nombre no se ha guardado: ejecuta primero equipo_nombres.sql en Supabase.', 'error'); }) : Promise.resolve()).then(function () { return d; });
    }).then(function (d) {
      if (d.existed) flash('Esa persona ya tenía cuenta: ahora tiene acceso al panel con su contraseña de siempre.', 'ok'); else showCreds(email, pass, 'Cuenta creada para');
      return loadTeam();
    }).catch(function (x) { flash(TEAM_ERR[x.code] || ('No se ha podido añadir: ' + x.message), 'error'); })
      .then(function () { $('teamAdd').disabled = false; });
  });
  $('teamList').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-email]'); if (!btn) return;
    var email = btn.dataset.email;
    if (btn.dataset.act === 'savenotify') {
      var nw = btn.closest('details').querySelector('.ad-perms'), nk = notifyPicked(nw); btn.disabled = true;
      return void api('admins?email=eq.' + encodeURIComponent(email), { method: 'PATCH', body: { notify: nk } })
        .then(function () { btn.closest('details').querySelector('summary').textContent = 'Avisos por email (' + nk.length + ' de ' + NOTIFY.length + ')'; flash('Avisos de ' + email + ' guardados (' + nk.length + ' de ' + NOTIFY.length + ').', 'ok'); })
        .catch(function (x) { flash('No se han podido guardar los avisos: ' + x.message, 'error'); })
        .then(function () { btn.disabled = false; });
    }
    if (btn.dataset.act === 'saveperms' || btn.dataset.act === 'resetperms') {
      var box = btn.closest('details'), wrap = box.querySelector('.ad-perms');
      if (btn.dataset.act === 'resetperms') {
        var saved = JSON.parse(wrap.dataset.saved || '[]');
        [].forEach.call(wrap.querySelectorAll('input'), function (i) { i.checked = saved.indexOf(i.dataset.tab) !== -1; });
        return permsMark(wrap);
      }
      var tabs = permsTabs(wrap), was = JSON.parse(wrap.dataset.saved || '[]');
      var newSens = Object.keys(SENS).filter(function (k) { return tabs.indexOf(k) !== -1 && was.indexOf(k) === -1; });
      if (newSens.length && !confirm('Vas a dar acceso a información sensible a ' + email + ':\n\n• ' + newSens.map(function (k) { return SENS[k]; }).join('\n• ') + '\n\nQuedará registrado en el historial. ¿Continuar?')) return;
      btn.disabled = true;
      return void api('admins?email=eq.' + encodeURIComponent(email), { method: 'PATCH', body: { tabs: tabs } })
        .then(function () { wrap.dataset.saved = JSON.stringify(tabs); permsMark(wrap); loadTeam(); flash('Permisos de ' + email + ' guardados (' + tabs.length + ' de ' + ALL_PERMS.length + ').', 'ok'); })
        .catch(function (x) { flash('No se han podido guardar: ' + x.message, 'error'); })
        .then(function () { btn.disabled = false; });
    }
    if (btn.dataset.act === 'name') {
      A_ui.ask('Nombre de ' + email, btn.dataset.name || '', { label: 'Nombre y apellidos' }).then(function (v) {
        if (v == null) return;
        var nm = v.trim().replace(/\s+/g, ' '), sp = nm.indexOf(' ');
        return api('admins?email=eq.' + encodeURIComponent(email), { method: 'PATCH', body: { first_name: sp < 0 ? nm : nm.slice(0, sp), last_name: sp < 0 ? '' : nm.slice(sp + 1) } })
          .then(function () { flash('Nombre guardado.', 'ok'); return loadTeam(); })
          .catch(function () { flash('No se ha podido guardar el nombre: ejecuta primero equipo_nombres.sql en Supabase.', 'error'); });
      });
    } else if (btn.dataset.act === 'role') {
      var toAdmin = btn.dataset.role === 'admin';
      if (!confirm(toAdmin ? '¿Hacer administrador a ' + email + '? Podrá crear y quitar cuentas, cambiar contraseñas del equipo y VERÁ TODO, incluidos sueldos, nóminas y datos personales de la plantilla. Para darle solo una parte, déjala en Equipo y marca sus permisos.' : '¿Pasar a ' + email + ' a Equipo? Perderá la gestión del equipo.')) return;
      teamCall('set_role', email, '', btn.dataset.role).then(function () { flash('Nivel actualizado para ' + email + '.', 'ok'); return loadTeam(); })
        .catch(function (x) { flash(TEAM_ERR[x.code] || x.message, 'error'); });
    } else if (btn.dataset.act === 'rm') {
      if (!confirm('¿Quitar a ' + email + '? Se borra su acceso al panel y su cuenta.')) return;
      teamCall('remove', email).then(function () { flash('Acceso retirado a ' + email + '.', 'ok'); return loadTeam(); })
        .catch(function (x) { flash(TEAM_ERR[x.code] || x.message, 'error'); });
    } else {
      var pass = genPass();
      if (!confirm('¿Generar una contraseña nueva para ' + email + '? La anterior dejará de funcionar.')) return;
      teamCall('create', email, pass).then(function (d) { return d.existed ? teamCall('set_password', email, pass) : d; })
        .then(function () { showCreds(email, pass, 'Contraseña nueva para'); return loadTeam(); })
        .catch(function (x) { flash(TEAM_ERR[x.code] || x.message, 'error'); });
    }
  });
  $('pwForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var pass = $('pwNew').value; $('pwSave').disabled = true;
    fetch(cfg.url + '/auth/v1/user', { method: 'PUT', headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pass }) })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.msg || d.message || d.error_description || 'error'); }); })
      .then(function () { $('pwNew').value = ''; flash('Contraseña cambiada.', 'ok'); })
      .catch(function (x) { flash('No se ha podido cambiar: ' + x.message, 'error'); })
      .then(function () { $('pwSave').disabled = false; });
  });

  // ─── Refresco automático cada 5 minutos ─────────────────────────────
  // Recarga los datos de la pestaña abierta para que todo esté al día. No toca nada si estás escribiendo,
  // hay una ventana abierta o estás editando el plano (para no perder lo que llevas hecho).
  var REFRESH_MS = 5 * 60 * 1000, lastRefresh = Date.now();
  function busyNow() {
    var ae = document.activeElement;
    if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return true;
    if (document.querySelector('.ad-modal:not([hidden])')) return true;
    return !!(window.ROCE_ADMIN && window.ROCE_ADMIN.editing && window.ROCE_ADMIN.editing());
  }
  function autoRefresh() {
    if (document.hidden || !session || !session.access_token || busyNow()) return;
    if (window.ROCE_ADMIN && window.ROCE_ADMIN.live && window.ROCE_ADMIN.live.joined()) { lastRefresh = Date.now(); return; }   // con el canal en directo cada pantalla se actualiza sola (admin/directo.js)
    lastRefresh = Date.now();
    var on = document.querySelector('.ad-tab[aria-pressed="true"]'), tab = on ? on.dataset.tab : 'events', p = [];
    if (tab === 'events' || tab === 'bookings') p.push(loadAll());
    else if (tab === 'checkin') p.push(refreshCheckin());
    else if (tab === 'lists' && !lsEditing) p.push(loadAll().then(openLists));
    else if (tab === 'team' && myRole === 'admin') p.push(loadTeam());
    else if (tab === 'tables' && window.ROCE_ADMIN && window.ROCE_ADMIN.refreshTables) p.push(window.ROCE_ADMIN.refreshTables());
    Promise.all(p).catch(function () { /* se reintenta en 5 min */ });
  }
  setInterval(autoRefresh, REFRESH_MS);
  // Si la pestaña estaba en segundo plano (el móvil la congela), al volver se actualiza en cuanto pasan 5 min.
  document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - lastRefresh >= REFRESH_MS) autoRefresh(); });

  // ─── En directo ─────────────────────────────────────────────────────
  // Lo llama el canal compartido (admin/directo.js) cuando cambia algo en la base de datos. ch = tablas que cambiaron, o null en una puesta al día.
  // Devuelve false si la pantalla está ocupada (ventana abierta, escribiendo…) para que se reintente al liberarse, y no repinta si no cambió nada.
  function hitT(ch, l) { return !ch || l.some(function (t) { return ch[t]; }); }
  function onLiveTabs(ch) {
    if (!session || !session.access_token || $('appView').hidden) return;
    var on = document.querySelector('.ad-tab[aria-pressed="true"]'), tab = on ? on.dataset.tab : 'events';
    if (tab === 'tables' || tab === 'stock' || tab === 'hr' || tab === 'learn') return;   // RoceCover (mesas.js), Trastienda (stock.js) y Personal (hr.js) se gestionan solos
    if (tab === 'checkin') {         // en puerta se actualiza aunque estés buscando a alguien: la búsqueda no se repinta
      if (document.querySelector('.ad-modal:not([hidden])')) return false;
      return hitT(ch, ['bookings', 'invoices', 'guest_lists', 'guest_list_entries']) ? refreshCheckin() : undefined;
    }
    if (busyNow()) return false;
    if (tab === 'events' || tab === 'bookings') return hitT(ch, ['events', 'bookings', 'invoices']) ? loadAll(true) : undefined;
    if (tab === 'lists') {
      if (lsEditing) return false;
      return hitT(ch, ['events', 'guest_lists', 'guest_list_entries']) ? loadAll(true).then(function (changed) { if (changed) openLists(); }) : undefined;
    }
    if (tab === 'team' && myRole === 'admin') {
      if (!hitT(ch, ['admins'])) return;
      if ($('teamList').querySelector('details[open]')) return false;   // no se cierra lo que tienes desplegado
      return loadTeam();
    }
  }

  // ─── Arranque ───────────────────────────────────────────────────────
  var hp = new URLSearchParams((location.hash || '').replace(/^#/, ''));
  if (hp.get('type') === 'recovery' && hp.get('access_token')) {
    resetTok = { access_token: hp.get('access_token'), refresh_token: hp.get('refresh_token') || '', expires_at: Date.now() + ((+hp.get('expires_in') || 3600) - 60) * 1000 };
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    showReset('');
  } else if (hp.get('error_code') || hp.get('error')) {
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    showLogin(hp.get('error_code') === 'otp_expired' ? 'El enlace ha caducado o ya se usó. Pide otro con «He olvidado mi contraseña».' : 'No se ha podido abrir el enlace. Pide otro con «He olvidado mi contraseña».');
  } else if (session && session.access_token) start(); else showLogin('');
  // Accesibilidad: todo campo sin etiqueta recibe una (su texto de ayuda o el encabezado de su columna), para lectores de pantalla y para saber qué es cada hueco.
  function labelFields(scope) {
    scope.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea').forEach(function (e) {
      if (e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.closest('label') || (e.id && document.querySelector('label[for="' + e.id + '"]'))) return;
      var t = e.getAttribute('placeholder') || e.title || '', td, hd, i;
      if (!t && (td = e.closest('td'))) { i = Array.prototype.indexOf.call(td.parentElement.children, td); hd = td.closest('table'); hd = hd && hd.querySelector('thead tr'); if (hd && hd.children[i]) t = hd.children[i].textContent.trim(); }
      if (t) e.setAttribute('aria-label', t);
    });
  }
  var lfTimer = 0;
  new MutationObserver(function () { if (!lfTimer) lfTimer = requestAnimationFrame(function () { lfTimer = 0; labelFields(document.body); }); }).observe(document.body, { childList: true, subtree: true });
  window.ROCE_ADMIN = Object.assign(window.ROCE_ADMIN || {}, { tabsLive: onLiveTabs, isAdmin: function () { return myRole === 'admin'; }, can: can, api: api, flash: flash, esc: esc, $: $, madridToISO: madridToISO, toInputValue: toInputValue, fmtDate: fmtDate, money: money, cfg: cfg, TZ: TZ, session: function () { return session; } });
})();
