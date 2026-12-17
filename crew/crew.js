// ROCE Crew · portal del equipo (roce.es/crew). Cada persona entra con su email y su contraseña y ve SOLO lo suyo:
// turnos, vacaciones y ausencias (con solicitud), documentos y nóminas. Todo llega por funciones de la base de datos (crew_*)
// que devuelven únicamente las filas de la ficha de quien está conectado; los archivos, por enlaces temporales de un almacén privado.
(function () {
  'use strict';
  var cfg = window.ROCE_BACKEND || {}, app = document.getElementById('app'), nav = document.getElementById('cwNav'), outBtn = document.getElementById('cwOut');
  var TZ = 'Europe/Madrid', SKEY = 'roce_crew_session';
  var session = null, P = null, S = { view: 'inicio', week: null, shifts: {}, off: {}, sent: {}, abs: null, docs: null, pays: null, upcoming: null };
  var DN = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'], MN = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var MF = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var KIND = { vacaciones: 'Vacaciones', asuntos: 'Asuntos propios', permiso: 'Permiso retribuido', baja: 'Baja médica', otro: 'Otra ausencia' };
  var DKIND = { contrato: 'Contrato', certificado: 'Certificado', normativa: 'Normativa', formacion: 'Formación', otro: 'Documento' };

  // ─── Utilidades ─────────────────────────────────────────────────────
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function today() { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); }
  function addDays(d, n) { var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function dow(d) { var n = new Date(d + 'T12:00:00Z').getUTCDay(); return n === 0 ? 7 : n; }
  function monday(d) { return addDays(d, 1 - dow(d)); }
  function diff(a, b) { return Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000); }
  function fmtD(d) { var t = new Date(d + 'T12:00:00Z'); return DN[dow(d) - 1] + ' ' + t.getUTCDate() + ' ' + MN[t.getUTCMonth()]; }
  function fmtDY(d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : ''; }
  function hhmm(m) { var n = m >= 1440; m = m % 1440; return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2) + (n ? ' (+1)' : ''); }
  function hrs(m) { var h = Math.floor(m / 60), r = Math.round(m % 60); return h + ' h' + (r ? ' ' + ('0' + r).slice(-2) + ' min' : ''); }
  function days(a, b) { return diff(a, b) + 1; }
  function $(id) { return document.getElementById(id); }

  // ─── Sesión ─────────────────────────────────────────────────────────
  try { session = JSON.parse(localStorage.getItem(SKEY) || 'null'); } catch (e) { session = null; }
  function save(s) { session = s; try { s ? localStorage.setItem(SKEY, JSON.stringify(s)) : localStorage.removeItem(SKEY); } catch (e) { /* sin almacenamiento */ } }
  function toSession(d) { return { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + ((d.expires_in || 3600) - 60) * 1000, email: (d.user && d.user.email) || (session && session.email) || '' }; }
  function authPost(path, body) {
    return fetch(cfg.url + '/auth/v1/' + path, { method: 'POST', headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error(d.msg || d.error_description || d.message || 'error'); e.code = d.error_code || d.error || ''; throw e; } return d; }); });
  }
  var refreshing = null;
  function fresh() {
    if (!session) return Promise.reject(new Error('sin sesión'));
    if (session.expires_at > Date.now()) return Promise.resolve();
    if (!session.refresh_token) { save(null); return Promise.reject(new Error('sin sesión')); }
    if (!refreshing) refreshing = authPost('token?grant_type=refresh_token', { refresh_token: session.refresh_token }).then(function (d) { save(toSession(d)); }).catch(function (e) { save(null); throw e; }).then(function (v) { refreshing = null; return v; }, function (e) { refreshing = null; throw e; });
    return refreshing;
  }
  function headers(extra) { var h = { apikey: cfg.anonKey, Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }; for (var k in (extra || {})) h[k] = extra[k]; return h; }
  var ERR = { bad_dates: 'Las fechas no son correctas.', too_long: 'Una solicitud no puede pasar de 60 días: divídela en dos.', too_old: 'No se pueden pedir fechas de hace más de 30 días.', overlap: 'Ya tienes una ausencia pedida o aprobada en esas fechas.', too_many: 'Tienes demasiadas solicitudes pendientes. Espera a que se resuelvan.', bad_kind: 'Tipo de ausencia no válido.', not_pending: 'Esa solicitud ya no está pendiente.', no_access: 'Tu cuenta no tiene acceso a Crew.' };
  function rpc(fn, body) {
    return fresh().then(function () { return fetch(cfg.url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: headers(), body: JSON.stringify(body || {}) }); })
      .then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { if (!r.ok) { var m = String((d && d.message) || ''); var e = new Error(ERR[m] || m || 'No se ha podido completar.'); e.code = m; throw e; } return d; }); });
  }
  function signed(path) {
    return fresh().then(function () { return fetch(cfg.url + '/storage/v1/object/sign/crew-docs/' + path.split('/').map(encodeURIComponent).join('/'), { method: 'POST', headers: headers(), body: JSON.stringify({ expiresIn: 300 }) }); })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok || !d.signedURL) throw new Error('No se ha podido abrir el archivo.'); return cfg.url + '/storage/v1' + d.signedURL; }); });
  }
  function openFile(path, btn) {
    var w = null; try { w = window.open('', '_blank'); } catch (e) { w = null; }
    if (btn) btn.disabled = true;
    signed(path).then(function (u) { if (w) w.location.href = u; else location.href = u; }).catch(function (e) { if (w) w.close(); toast(e.message, true); }).then(function () { if (btn) btn.disabled = false; });
  }
  function toast(msg, bad) {
    var o = $('cwToast'); if (!o) { o = document.createElement('div'); o.id = 'cwToast'; o.setAttribute('role', 'status'); o.style.cssText = 'position:fixed;left:1rem;right:1rem;bottom:5rem;z-index:20;max-width:560px;margin:0 auto'; document.body.appendChild(o); }
    o.innerHTML = '<div class="cw-msg' + (bad ? '' : ' is-ok') + '" style="background:#0a0a0a">' + esc(msg) + '</div>';
    clearTimeout(toast.t); toast.t = setTimeout(function () { o.innerHTML = ''; }, 4500);
  }

  // ─── Entrada ────────────────────────────────────────────────────────
  function showLogin(msg, ok) {
    nav.hidden = true; outBtn.hidden = true; P = null;
    app.innerHTML = '<div class="cw-login"><h1 class="cw-h">Tu espacio<br>de equipo</h1><p class="cw-muted">Turnos, vacaciones, nóminas y documentos. Entra con tu email y tu contraseña.</p>' +
      (msg ? '<p class="cw-msg' + (ok ? ' is-ok' : '') + '" role="alert">' + esc(msg) + '</p>' : '') +
      '<form id="fLogin" autocomplete="on"><label class="cw-field"><span>Email</span><input id="lEmail" type="email" autocomplete="username" inputmode="email" required></label>' +
      '<label class="cw-field"><span>Contraseña</span><input id="lPass" type="password" autocomplete="current-password" required></label>' +
      '<button class="cw-btn is-block" type="submit" id="lGo">Entrar</button></form>' +
      '<p style="margin-top:1rem"><button type="button" class="cw-link" id="lForgot">He olvidado mi contraseña</button></p>' +
      '<p class="cw-muted">¿Es tu primera vez? Mira el email de invitación que te hemos enviado. Si no lo encuentras, pídele a tu responsable que te lo reenvíe.</p></div>';
    $('fLogin').addEventListener('submit', function (e) {
      e.preventDefault(); var b = $('lGo'); b.disabled = true;
      authPost('token?grant_type=password', { email: $('lEmail').value.trim(), password: $('lPass').value })
        .then(function (d) { save(toSession(d)); start(); })
        .catch(function (x) { b.disabled = false; showLogin(/invalid|credentials/i.test(x.message + x.code) ? 'Email o contraseña incorrectos.' : 'No se ha podido entrar: ' + x.message); });
    });
    $('lForgot').addEventListener('click', function () {
      var em = $('lEmail').value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { showLogin('Escribe tu email arriba y pulsa de nuevo «He olvidado mi contraseña».'); return; }
      fetch(cfg.url + '/functions/v1/crew-invite', { method: 'POST', headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + cfg.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'forgot', email: em }) })
        .then(function () { showLogin('Si ese email tiene acceso a Crew, te hemos enviado un enlace para elegir una contraseña nueva. Revisa también el correo no deseado.', true); })
        .catch(function () { showLogin('No se ha podido enviar ahora. Inténtalo de nuevo en un rato.'); });
    });
  }
  // Enlace de invitación o de «contraseña olvidada»: ?t=<código de un solo uso>
  function showSetPassword(token, invite) {
    nav.hidden = true; outBtn.hidden = true;
    app.innerHTML = '<div class="cw-login"><h1 class="cw-h">Elige tu<br>contraseña</h1><p class="cw-muted">Mínimo 10 caracteres. Con ella (y tu email) entrarás siempre a Crew.</p><p class="cw-msg" id="spMsg" hidden role="alert"></p>' +
      '<form id="fSet"><label class="cw-field"><span>Contraseña nueva</span><input id="sp1" type="password" autocomplete="new-password" minlength="10" required></label>' +
      '<label class="cw-field"><span>Repítela</span><input id="sp2" type="password" autocomplete="new-password" minlength="10" required></label>' +
      '<button class="cw-btn is-block" type="submit" id="spGo">Guardar y entrar</button></form></div>';
    var tmp = null;
    var ready = authPost('verify', { type: 'recovery', token_hash: token }).then(function (d) { tmp = d; }).catch(function (x) { tmp = null; var m = $('spMsg'); m.hidden = false; m.textContent = 'El enlace ha caducado o ya se usó. Pide otro con «He olvidado mi contraseña».'; $('spGo').disabled = true; });
    $('fSet').addEventListener('submit', function (e) {
      e.preventDefault(); var m = $('spMsg'), a = $('sp1').value, b = $('sp2').value; m.hidden = true;
      if (a.length < 10) { m.hidden = false; m.textContent = 'La contraseña necesita al menos 10 caracteres.'; return; }
      if (a !== b) { m.hidden = false; m.textContent = 'Las dos contraseñas no coinciden.'; return; }
      $('spGo').disabled = true;
      ready.then(function () {
        if (!tmp) return;
        return fetch(cfg.url + '/auth/v1/user', { method: 'PUT', headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + tmp.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ password: a }) })
          .then(function (r) { return r.json().catch(function () { return {}; }).then(function (u) { if (!r.ok) throw new Error(u.msg || u.message || 'No se ha podido guardar la contraseña.'); save(toSession(tmp)); history.replaceState(null, '', location.pathname); if (invite) rpc('crew_setup_done').catch(function () { /* no es grave */ }); start(); }); });
      }).catch(function (x) { $('spGo').disabled = false; m.hidden = false; m.textContent = /weak|short|strength/i.test(x.message) ? 'Esa contraseña es demasiado fácil de adivinar. Prueba con otra más larga.' : x.message; });
    });
  }

  // ─── Arranque ───────────────────────────────────────────────────────
  function start() {
    app.innerHTML = '<p class="cw-muted">Cargando…</p>';
    rpc('crew_profile').then(function (p) {
      if (!p || !p.id) { showNoAccess(); return; }
      P = p; outBtn.hidden = false; nav.hidden = false; S.week = monday(today()); S.shifts = {}; S.abs = S.docs = S.pays = S.upcoming = null; drawNav(); go(S.view || 'inicio');
    }).catch(function (e) { if (/sin sesión|JWT|expired/i.test(e.message)) showLogin('Vuelve a entrar.'); else { app.innerHTML = '<p class="cw-msg">No se ha podido cargar: ' + esc(e.message) + '</p><p><button class="cw-btn is-ghost" id="rt">Reintentar</button></p>'; $('rt').addEventListener('click', start); } });
  }
  function showNoAccess() {
    nav.hidden = true; outBtn.hidden = false;
    app.innerHTML = '<h1 class="cw-h">Sin acceso</h1><p class="cw-muted">Tu cuenta no está asociada a ninguna ficha de personal en activo. Habla con tu responsable para que te dé acceso.</p>';
  }
  var VIEWS = [['inicio', 'Inicio'], ['turnos', 'Turnos'], ['ausencias', 'Ausencias'], ['nominas', 'Nóminas'], ['docs', 'Docs']];
  function drawNav() { nav.innerHTML = VIEWS.map(function (v) { return '<button type="button" data-v="' + v[0] + '"' + (S.view === v[0] ? ' aria-current="page"' : '') + '>' + v[1] + '</button>'; }).join(''); }
  nav.addEventListener('click', function (e) { var b = e.target.closest('[data-v]'); if (b) go(b.dataset.v); });
  outBtn.addEventListener('click', function () {
    var rt = session && session.refresh_token, tok = session && session.access_token; save(null);
    if (tok) fetch(cfg.url + '/auth/v1/logout', { method: 'POST', headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + tok } }).catch(function () { /* ya está fuera */ });
    showLogin('Has salido.', true);
  });
  function go(v) { S.view = v; drawNav(); window.scrollTo(0, 0); ({ inicio: vInicio, turnos: vTurnos, ausencias: vAus, nominas: vNom, docs: vDocs })[v](); }
  function failView(e) { app.innerHTML = '<p class="cw-msg">' + esc(e.message || e) + '</p>'; }

  // ─── Datos ──────────────────────────────────────────────────────────
  function getAbs() { return S.abs ? Promise.resolve(S.abs) : rpc('crew_absences').then(function (r) { S.abs = r || []; return S.abs; }); }
  function getShifts(from, to) { var k = from + '|' + to; return S.shifts[k] ? Promise.resolve(S.shifts[k]) : rpc('crew_shifts', { p_from: from, p_to: to }).then(function (r) { S.shifts[k] = r || []; return S.shifts[k]; }); }
  // Días libres y «¿está enviado el horario de esa semana?». Si todavía no existe la función en la base de datos, se ve como siempre.
  function getOff(from, to) { var k = from + '|' + to; return S.off[k] ? Promise.resolve(S.off[k]) : rpc('crew_days_off', { p_from: from, p_to: to }).then(function (r) { S.off[k] = r || []; return S.off[k]; }, function () { S.off[k] = []; return S.off[k]; }); }
  function weekSent(wk) { return wk in S.sent ? Promise.resolve(S.sent[wk]) : rpc('crew_week_sent', { p_week: wk }).then(function (r) { S.sent[wk] = r !== false; return S.sent[wk]; }, function () { S.sent[wk] = true; return true; }); }
  function n1(x) { return String(Math.round(x * 10) / 10).replace('.', ','); }
  function vacation() {
    var y = today().slice(0, 4), used = 0, pend = 0;
    (S.abs || []).forEach(function (a) {
      if (a.kind !== 'vacaciones' || a.status === 'rechazada') return;
      var s = a.starts_on < y + '-01-01' ? y + '-01-01' : a.starts_on, e = a.ends_on > y + '-12-31' ? y + '-12-31' : a.ends_on;
      if (e < s) return; var n = days(s, e); if (a.status === 'aprobada') used += n; else pend += n;
    });
    // Los 30 días son de un año entero y se van generando con el tiempo trabajado: quien entró este año lleva generados solo los de sus días.
    // Se puede pedir más de lo generado (lo decide su responsable): entonces «left» sale negativo y se avisa.
    var ann = +P.vacation_days || 30, y0 = y + '-01-01', y1 = y + '-12-31', st = P.started_on || '', tt = today(), tot = ann;
    if (st > y0 && st <= y1) tot = Math.round(ann * days(st, tt > y1 ? y1 : tt) / days(y0, y1) * 10) / 10;
    return { ann: ann, tot: tot, used: used, pend: pend, left: Math.round((tot - used - pend) * 10) / 10 };
  }
  function shiftRow(s, withDay) {
    var t = today(), mins = s.end_min - s.start_min;
    return '<div class="cw-day' + (s.day === t ? ' is-today' : '') + '">' + (withDay ? '<b>' + esc(fmtD(s.day)) + '</b>' : '') + '<div>' + hhmm(s.start_min) + ' – ' + hhmm(s.end_min) + ' <span class="cw-muted">· ' + hrs(mins) + '</span>' + (s.area || s.note ? '<small>' + esc([s.area, s.note].filter(Boolean).join(' · ')) + '</small>' : '') + '</div></div>';
  }

  // ─── Inicio ─────────────────────────────────────────────────────────
  function vInicio() {
    app.innerHTML = '<h1 class="cw-h">Hola, ' + esc(P.first_name) + '</h1><p class="cw-muted">' + esc([P.job_title, P.manager ? 'Responsable: ' + P.manager : ''].filter(Boolean).join(' · ')) + '</p><div id="inBody"><p class="cw-muted">Cargando…</p></div>';
    var t = today();
    Promise.all([getShifts(t, addDays(t, 20)), getAbs(), S.pays ? Promise.resolve(S.pays) : rpc('crew_payslips').then(function (r) { S.pays = r || []; return S.pays; })]).then(function (r) {
      var sh = r[0], v = vacation(), nextAbs = (S.abs || []).filter(function (a) { return a.status === 'aprobada' && a.ends_on >= t; }).sort(function (a, b) { return a.starts_on < b.starts_on ? -1 : 1; })[0];
      var pend = (S.abs || []).filter(function (a) { return a.status === 'pendiente'; });
      var h = '<h2 class="cw-h2">Próximos turnos</h2>' + (sh.length ? '<div class="cw-card">' + sh.slice(0, 4).map(function (s) { return shiftRow(s, true); }).join('') + '</div>' + '<p><button type="button" class="cw-link" data-go="turnos">Ver todos mis turnos</button></p>' : '<div class="cw-card is-soft"><p class="cw-muted" style="margin:0">No tienes turnos asignados en los próximos días.</p></div>');
      h += '<h2 class="cw-h2">Vacaciones ' + t.slice(0, 4) + '</h2><div class="cw-card"><div class="cw-big">' + n1(v.left) + ' <span style="font-size:1rem">' + (v.left < 0 ? 'días en negativo' : 'días libres') + '</span></div><div class="cw-bar"><i style="width:' + Math.min(100, v.tot ? Math.round((v.used + v.pend) / v.tot * 100) : 100) + '%"></i></div><p class="cw-muted" style="margin:0">' + v.used + ' disfrutados o aprobados' + (v.pend ? ' · ' + v.pend + ' pendientes de aprobar' : '') + ' · ' + n1(v.tot) + ' generados hasta hoy' + (v.tot < v.ann ? ' (' + v.ann + ' al año: los vas generando con los días que trabajas)' : ' (' + v.ann + ' al año, días naturales)') + '</p>' + (nextAbs ? '<p class="cw-muted" style="margin:0.5rem 0 0">Próxima: ' + esc(KIND[nextAbs.kind]) + ' del ' + fmtDY(nextAbs.starts_on) + ' al ' + fmtDY(nextAbs.ends_on) + '</p>' : '') + '</div>' +
        '<p><button type="button" class="cw-btn" data-go="ausencias">Pedir ausencia</button></p>';
      if (pend.length) h += '<p class="cw-muted">Tienes ' + pend.length + (pend.length === 1 ? ' solicitud' : ' solicitudes') + ' pendiente' + (pend.length === 1 ? '' : 's') + ' de aprobar.</p>';
      var last = (S.pays || [])[0];
      if (last) h += '<h2 class="cw-h2">Última nómina</h2><div class="cw-card"><div class="cw-row"><div><b>' + esc(MF[+last.period.slice(5, 7) - 1]) + ' ' + last.period.slice(0, 4) + '</b><small>' + (last.kind === 'extra' ? 'Paga extra' : 'Nómina') + '</small></div><button type="button" class="cw-btn is-small is-ghost" data-open="' + esc(last.path) + '">Ver</button></div></div>';
      $('inBody').innerHTML = h;
    }).catch(failView);
  }
  app.addEventListener('click', function (e) {
    var g = e.target.closest('[data-go]'); if (g) { go(g.dataset.go); return; }
    var o = e.target.closest('[data-open]'); if (o) { openFile(o.dataset.open, o); return; }
  });

  // ─── Turnos ─────────────────────────────────────────────────────────
  function vTurnos() {
    var from = S.week, to = addDays(from, 6), t = today();
    app.innerHTML = '<h1 class="cw-h">Mis turnos</h1><div class="cw-week"><button type="button" class="cw-btn is-small is-ghost" id="wp" aria-label="Semana anterior">←</button><b>' + esc(fmtD(from)) + ' – ' + esc(fmtD(to)) + '</b><button type="button" class="cw-btn is-small is-ghost" id="wn" aria-label="Semana siguiente">→</button></div><div id="tuBody"><p class="cw-muted">Cargando…</p></div>' +
      (from !== monday(t) ? '<p><button type="button" class="cw-link" id="wt">Ir a esta semana</button></p>' : '');
    $('wp').addEventListener('click', function () { S.week = addDays(S.week, -7); vTurnos(); });
    $('wn').addEventListener('click', function () { S.week = addDays(S.week, 7); vTurnos(); });
    var wt = $('wt'); if (wt) wt.addEventListener('click', function () { S.week = monday(today()); vTurnos(); });
    Promise.all([getShifts(from, to), getAbs(), getOff(from, to), weekSent(from)]).then(function (r) {
      var sh = r[0], off = r[2], sent = r[3], out = '', tot = 0;
      if (!sent) { $('tuBody').innerHTML = '<div class="cw-card"><p style="margin:0">Todavía no hay horario publicado para esta semana.</p><p class="cw-muted" style="margin:0.4rem 0 0">Cuando tu responsable lo envíe, te llegará un email y lo verás aquí.</p></div>'; return; }
      for (var i = 0; i < 7; i++) {
        var d = addDays(from, i), ds = sh.filter(function (s) { return s.day === d; }), ab = (S.abs || []).filter(function (a) { return a.status === 'aprobada' && a.starts_on <= d && a.ends_on >= d; })[0];
        if (ds.length) {
          ds.forEach(function (s) { tot += s.end_min - s.start_min; });
          out += '<div class="cw-day' + (d === t ? ' is-today' : '') + '"><b>' + esc(fmtD(d)) + '</b><div>' + ds.map(function (s) { return '<div>' + hhmm(s.start_min) + ' – ' + hhmm(s.end_min) + ' <span class="cw-muted">· ' + hrs(s.end_min - s.start_min) + '</span>' + (s.area || s.note ? '<small>' + esc([s.area, s.note].filter(Boolean).join(' · ')) + '</small>' : '') + '</div>'; }).join('') + '</div></div>';
        }
        else out += '<div class="cw-day' + (d === t ? ' is-today' : '') + '"><b>' + esc(fmtD(d)) + '</b><div class="cw-muted">' + (ab ? esc(KIND[ab.kind]) : off.some(function (o) { return o.day === d; }) ? '<b style="color:inherit">Día libre</b>' : '—') + '</div></div>';
      }
      $('tuBody').innerHTML = '<div class="cw-card" style="padding-top:0.3rem;padding-bottom:0.3rem">' + out + '</div><p class="cw-muted">Total de la semana: <b>' + hrs(tot) + '</b>. Si algo no cuadra con lo que te han dicho, habla con tu responsable.</p>';
    }).catch(failView);
  }

  // ─── Ausencias ──────────────────────────────────────────────────────
  var ST = { pendiente: ['Pendiente', 'is-amb'], aprobada: ['Aprobada', 'is-ok'], rechazada: ['Rechazada', 'is-red'] };
  function vAus() {
    app.innerHTML = '<h1 class="cw-h">Ausencias</h1><div id="auBody"><p class="cw-muted">Cargando…</p></div>';
    getAbs().then(function (list) {
      var v = vacation(), t = today();
      var h = '<div class="cw-card"><div class="cw-big">' + n1(v.left) + ' <span style="font-size:1rem">' + (v.left < 0 ? 'días de vacaciones en negativo' : 'días de vacaciones libres') + '</span></div><div class="cw-bar"><i style="width:' + Math.min(100, v.tot ? Math.round((v.used + v.pend) / v.tot * 100) : 100) + '%"></i></div><p class="cw-muted" style="margin:0">' + v.used + ' aprobados · ' + v.pend + ' pendientes · ' + n1(v.tot) + ' generados hasta hoy (' + v.ann + ' al año, días naturales)</p></div>' +
        '<p><button type="button" class="cw-btn" id="auNew">Pedir ausencia</button></p><h2 class="cw-h2">Mis solicitudes</h2>';
      h += list.length ? '<div class="cw-card">' + list.map(function (a) {
        var st = ST[a.status] || [a.status, ''], n = days(a.starts_on, a.ends_on);
        return '<div class="cw-row"><div><b>' + esc(KIND[a.kind] || a.kind) + '</b><small>' + (a.starts_on === a.ends_on ? fmtDY(a.starts_on) : fmtDY(a.starts_on) + ' → ' + fmtDY(a.ends_on)) + ' · ' + n + (n === 1 ? ' día' : ' días') + '</small></div><div style="text-align:right"><span class="cw-tag ' + st[1] + '">' + esc(st[0]) + '</span>' + (a.status === 'pendiente' ? '<br><button type="button" class="cw-link" style="font-size:0.8rem" data-cancel="' + a.id + '">Retirar</button>' : '') + '</div></div>';
      }).join('') + '</div>' : '<p class="cw-muted">Aún no has pedido ninguna.</p>';
      $('auBody').innerHTML = h;
      $('auNew').addEventListener('click', openRequest);
    }).catch(failView);
  }
  app.addEventListener('click', function (e) {
    var c = e.target.closest('[data-cancel]'); if (!c) return;
    c.disabled = true;
    rpc('crew_cancel_absence', { p_id: c.dataset.cancel }).then(function () { S.abs = null; toast('Solicitud retirada.'); vAus(); }).catch(function (x) { c.disabled = false; toast(x.message, true); });
  });
  function openRequest() {
    var t = today(), sh = document.createElement('div'); sh.className = 'cw-sheet';
    sh.innerHTML = '<div role="dialog" aria-modal="true" aria-label="Pedir ausencia"><h2 class="cw-h" style="font-size:1.6rem">Pedir ausencia</h2><p class="cw-msg" id="rqMsg" hidden role="alert"></p>' +
      '<label class="cw-field"><span>Qué necesitas</span><select id="rqKind">' + Object.keys(KIND).map(function (k) { return '<option value="' + k + '">' + KIND[k] + '</option>'; }).join('') + '</select></label>' +
      '<label class="cw-field"><span>Desde</span><input id="rqFrom" type="date" value="' + t + '"></label><label class="cw-field"><span>Hasta (incluido)</span><input id="rqTo" type="date" value="' + t + '"></label>' +
      '<p class="cw-muted" id="rqN"></p><p class="cw-msg" id="rqNeg" hidden></p><label class="cw-field"><span id="rqNoteL">Nota para tu responsable (opcional)</span><textarea id="rqNote" rows="2" maxlength="300"></textarea></label>' +
      '<p class="cw-muted">Tu responsable recibirá un aviso por email y la aprobará o la rechazará. Hasta entonces queda «pendiente» y puedes retirarla.</p>' +
      '<button type="button" class="cw-btn is-block" id="rqGo">Enviar solicitud</button><p style="text-align:center"><button type="button" class="cw-link" id="rqX">Cancelar</button></p></div>';
    document.body.appendChild(sh);
    function upd() {
      var a = $('rqFrom').value, b = $('rqTo').value; if (a && (!b || b < a)) { $('rqTo').value = b = a; }
      $('rqN').textContent = a && b ? days(a, b) + (days(a, b) === 1 ? ' día' : ' días') + ' (naturales)' : '';
      var neg = $('rqNeg'), vv = vacation(), y = t.slice(0, 4), s0 = a < y + '-01-01' ? y + '-01-01' : a, e0 = b > y + '-12-31' ? y + '-12-31' : b, nn = a && b && e0 >= s0 ? days(s0, e0) : 0;
      if ($('rqKind').value === 'vacaciones' && nn > vv.left) { var gen = Math.max(0, vv.left); neg.textContent = 'Ojo: ahora mismo te quedan ' + n1(gen) + (gen === 1 ? ' día generado' : ' días generados') + (vv.left < 0 ? ' (ya estás en negativo)' : '') + ' y pides ' + nn + '. Entrarías en negativo (' + n1(vv.left - nn) + ' días). Puedes pedirlo igualmente: tu responsable decidirá si lo aprueba.'; neg.hidden = false; } else neg.hidden = true;
      var baja = $('rqKind').value === 'baja'; $('rqNoteL').textContent = baja ? 'Nota (no hace falta explicar el motivo médico)' : 'Nota para tu responsable (opcional)';
    }
    ['rqKind', 'rqFrom', 'rqTo'].forEach(function (i) { $(i).addEventListener('change', upd); }); upd();
    function close() { sh.remove(); }
    $('rqX').addEventListener('click', close); sh.addEventListener('click', function (e) { if (e.target === sh) close(); });
    $('rqGo').addEventListener('click', function () {
      var m = $('rqMsg'), b = this; m.hidden = true; b.disabled = true;
      rpc('crew_request_absence', { p_kind: $('rqKind').value, p_from: $('rqFrom').value, p_to: $('rqTo').value, p_note: $('rqNote').value.trim() }).then(function (id) {
        close(); S.abs = null; toast('Solicitud enviada. Tu responsable recibirá un aviso.');
        fresh().then(function () { return fetch(cfg.url + '/functions/v1/hr-absence-email', { method: 'POST', headers: headers(), body: JSON.stringify({ absence_id: id }) }); }).catch(function () { /* el aviso es de cortesía: la solicitud ya está guardada */ });
        vAus();
      }).catch(function (x) { b.disabled = false; m.hidden = false; m.textContent = x.message; });
    });
  }

  // ─── Nóminas ────────────────────────────────────────────────────────
  function vNom() {
    app.innerHTML = '<h1 class="cw-h">Mis nóminas</h1><p class="cw-muted">Solo tú puedes verlas. Se publican a final de cada mes; te avisamos por email.</p><div id="noBody"><p class="cw-muted">Cargando…</p></div>';
    (S.pays ? Promise.resolve(S.pays) : rpc('crew_payslips').then(function (r) { S.pays = r || []; return S.pays; })).then(function (list) {
      if (!list.length) { $('noBody').innerHTML = '<div class="cw-card is-soft"><p class="cw-muted" style="margin:0">Todavía no hay nóminas publicadas.</p></div>'; return; }
      var years = {}; list.forEach(function (p) { (years[p.period.slice(0, 4)] = years[p.period.slice(0, 4)] || []).push(p); });
      $('noBody').innerHTML = Object.keys(years).sort().reverse().map(function (y) {
        return '<h2 class="cw-h2">' + y + '</h2><div class="cw-card">' + years[y].map(function (p) {
          return '<div class="cw-row"><div><b>' + esc(MF[+p.period.slice(5, 7) - 1]) + '</b><small>' + (p.kind === 'extra' ? 'Paga extra' : p.kind === 'otra' ? 'Otra' : 'Nómina mensual') + '</small></div><button type="button" class="cw-btn is-small is-ghost" data-open="' + esc(p.path) + '">Ver PDF</button></div>';
        }).join('') + '</div>';
      }).join('');
    }).catch(failView);
  }

  // ─── Documentos ─────────────────────────────────────────────────────
  function vDocs() {
    app.innerHTML = '<h1 class="cw-h">Documentos</h1><div id="dcBody"><p class="cw-muted">Cargando…</p></div>' +
      '<h2 class="cw-h2">Mi cuenta</h2><div class="cw-card"><p class="cw-muted" style="margin-top:0">' + esc(session && session.email || '') + '</p><button type="button" class="cw-btn is-small is-ghost" id="pwOpen">Cambiar contraseña</button><div id="pwBox"></div></div>';
    $('pwOpen').addEventListener('click', function () {
      $('pwBox').innerHTML = '<form id="pwF" style="margin-top:1rem"><p class="cw-msg" id="pwMsg" hidden role="alert"></p><label class="cw-field"><span>Contraseña nueva (mínimo 10 caracteres)</span><input id="pw1" type="password" autocomplete="new-password" minlength="10" required></label><button class="cw-btn is-small" type="submit">Guardar</button></form>';
      $('pwF').addEventListener('submit', function (e) {
        e.preventDefault(); var m = $('pwMsg'); m.hidden = true; if ($('pw1').value.length < 10) { m.hidden = false; m.textContent = 'Necesita al menos 10 caracteres.'; return; }
        fresh().then(function () { return fetch(cfg.url + '/auth/v1/user', { method: 'PUT', headers: headers(), body: JSON.stringify({ password: $('pw1').value }) }); })
          .then(function (r) { return r.json().catch(function () { return {}; }).then(function (u) { if (!r.ok) throw new Error(/weak|short|strength/i.test(u.msg || u.message || '') ? 'Esa contraseña es demasiado fácil de adivinar.' : (u.msg || u.message || 'No se ha podido guardar.')); $('pwBox').innerHTML = ''; toast('Contraseña cambiada.'); }); })
          .catch(function (x) { m.hidden = false; m.textContent = x.message; });
      });
    });
    (S.docs ? Promise.resolve(S.docs) : rpc('crew_docs').then(function (r) { S.docs = r || []; return S.docs; })).then(function (list) {
      if (!list.length) { $('dcBody').innerHTML = '<div class="cw-card is-soft"><p class="cw-muted" style="margin:0">Todavía no hay documentos.</p></div>'; return; }
      var mine = list.filter(function (d) { return !d.shared; }), all = list.filter(function (d) { return d.shared; });
      function rows(a) { return '<div class="cw-card">' + a.map(function (d) { return '<div class="cw-row"><div><b>' + esc(d.title) + '</b><small>' + esc(DKIND[d.kind] || 'Documento') + ' · ' + fmtDY(String(d.created_at).slice(0, 10)) + '</small></div><button type="button" class="cw-btn is-small is-ghost" data-open="' + esc(d.path) + '">Abrir</button></div>'; }).join('') + '</div>'; }
      $('dcBody').innerHTML = (mine.length ? '<h2 class="cw-h2">Mis documentos</h2>' + rows(mine) : '') + (all.length ? '<h2 class="cw-h2">Para todo el equipo</h2>' + rows(all) : '');
    }).catch(failView);
  }

  // ─── Inicio de la página ────────────────────────────────────────────
  if (!cfg.url || !cfg.anonKey) { app.innerHTML = '<p class="cw-msg">Falta conectar la base de datos.</p>'; return; }
  var q = new URLSearchParams(location.search), tok = q.get('t'), inv = q.get('i');
  if (inv) {   // enlace de invitación: no caduca; se canjea ahora por un código de un solo uso nuevo
    history.replaceState(null, '', location.pathname);
    app.innerHTML = '<p class="cw-muted">Preparando tu acceso…</p>';
    fetch(cfg.url + '/functions/v1/crew-invite', { method: 'POST', headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + cfg.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'redeem', code: inv }) })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (d) {
        if (d && d.t) showSetPassword(d.t, true);
        else showLogin(d && d.error === 'done' ? 'Ya elegiste tu contraseña. Entra con ella o pulsa «He olvidado mi contraseña».' : 'Este enlace no es válido. Pide a tu responsable que te reenvíe la invitación.');
      }).catch(function () { showLogin('No se ha podido abrir el enlace ahora. Inténtalo de nuevo en un rato.'); });
  }
  else if (tok) { history.replaceState(null, '', location.pathname); showSetPassword(tok); }
  else if (session && session.access_token) start(); else showLogin('');
})();
