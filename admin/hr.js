// Panel · pestaña «Personal» (RRHH): personas, contratos, turnos, vacaciones, fichajes, nóminas y coste de personal.
// Datos sensibles: cada parte tiene su permiso (hr, hr_edit, hr_contracts, hr_pay) y además lo impone la base de datos (supabase/hr.sql, RLS).
// Aquí solo se muestra lo que el permiso de la persona deja ver; lo demás ni se pide a la base de datos.
(function () {
  'use strict';
  var A = window.ROCE_ADMIN;
  var root = document.getElementById('tabHr');
  if (!A || !root) return;
  var api = A.api, flash = A.flash, esc = A.esc, TZ = A.TZ;
  var can = function (k) { return A.can ? A.can(k) : true; };
  var DN = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'], MN = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var MFULL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var AREAS = { sala: 'Sala', cocina: 'Cocina', barra: 'Barra', marketing: 'Marketing', direccion: 'Dirección', gestion: 'Gestión', otro: 'Otro' };
  var KINDS = { indefinido: 'Indefinido', temporal: 'Temporal', fijo_discontinuo: 'Fijo discontinuo', practicas: 'Prácticas', formacion: 'Formación', obra: 'Obra o servicio', otro: 'Otro' };
  var AUS = { vacaciones: 'Vacaciones', baja: 'Baja médica', permiso: 'Permiso retribuido', asuntos: 'Asuntos propios', otro: 'Otra' };
  var AUC = { vacaciones: '#3b82c4', baja: '#d23b2f', permiso: '#8a63c8', asuntos: '#d98a0b', otro: '#888' };
  var VIEWS = [['hoy', 'Hoy'], ['eq', 'Personas'], ['tur', 'Turnos'], ['aus', 'Vacaciones y ausencias'], ['fic', 'Fichajes'], ['cos', 'Coste de personal'], ['por', 'Portal del equipo']];
  var H = { view: 'hoy', loaded: false, emp: [], priv: {}, con: [], terms: [], pay: [], ms: [], hol: [], shifts: [], off: [], sends: {}, abs: [], punches: [], pins: {}, wh: {}, set: {}, sec: {}, week: null, month: null, pr: null, fq: '', showOff: false, fArea: '', tArea: '', fEmp: '', logged: {}, q: '' };

  // ─── Utilidades ─────────────────────────────────────────────────────
  function today() { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); }
  function addDays(d, n) { var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function diff(a, b) { return Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000); }
  function dow(d) { var n = new Date(d + 'T12:00:00Z').getUTCDay(); return n === 0 ? 7 : n; }
  function fmtD(d) { var t = new Date(d + 'T12:00:00Z'); return DN[dow(d) - 1] + ' ' + t.getUTCDate() + ' ' + MN[t.getUTCMonth()]; }
  function fmtDY(d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : ''; }
  function monday(d) { return addDays(d, 1 - dow(d)); }
  function monthOf(d) { return d.slice(0, 7); }
  function monthAdd(m, n) { var y = +m.slice(0, 4), k = +m.slice(5, 7) - 1 + n; y += Math.floor(k / 12); k = ((k % 12) + 12) % 12; return y + '-' + ('0' + (k + 1)).slice(-2); }
  function monthDays(m) { var y = +m.slice(0, 4), k = +m.slice(5, 7); return new Date(Date.UTC(y, k, 0)).getUTCDate(); }
  function monthLabel(m) { return MFULL[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4); }
  function isoDay(iso) { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso)); }
  function hm(iso) { return new Intl.DateTimeFormat('es-ES', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)); }
  function nowMin() { var p = hm(new Date().toISOString()).split(':'); return +p[0] * 60 + +p[1]; }
  function mins(m) { var d = m >= 1440; m = m % 1440; return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2) + (d ? '⁺¹' : ''); }
  function hrs(m) { m = Math.round(m); var h = Math.floor(Math.abs(m) / 60), r = Math.abs(m) % 60; return (m < 0 ? '−' : '') + h + ' h' + (r ? ' ' + ('0' + r).slice(-2) + ' min' : ''); }
  function dec(v, d) { return (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function eur(c) { return (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 }); }
  function eur0(c) { return (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }); }
  function pct(v) { return dec(v * 100, 1) + ' %'; }
  function byId(l, id) { for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  function ename(e) { return e ? ((e.first_name || '') + ' ' + (e.last_name || '')).trim() : '—'; }
  function norm(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function tonum(v) { if (typeof v === 'number') return v; var s = String(v == null ? '' : v).replace(/[€\s]/g, ''); if (!s) return 0; if (/,/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); var n = parseFloat(s); return isFinite(n) ? n : 0; }
  function toCents(v) { return Math.round(tonum(v) * 100); }
  function me() { var s = A.session && A.session(); return s && s.email ? String(s.email).toLowerCase() : ''; }
  function inclusiveDays(a, b) { return diff(a, b) + 1; }
  function overlap(a1, a2, b1, b2) { return a1 <= b2 && b1 <= a2; }
  function csv(name, rows) {
    var t = '﻿' + rows.map(function (r) { return r.map(function (c) { c = String(c == null ? '' : c); return /[;"\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(';'); }).join('\r\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/csv;charset=utf-8' })); a.download = name + '-' + today() + '.csv'; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function modal(html, onReady) { return A.ui.modal(html, onReady, { sheet: 'hr-sheet' }); }
  function fail(e) { flash('No se ha podido guardar: ' + (e && e.message || e), 'error'); }
  function logAccess(what) { if (H.logged[what]) return; H.logged[what] = 1; api('rpc/hr_log_access', { method: 'POST', body: { p_what: what } }).catch(function () {}); }
  function randPin() { var a = new Uint32Array(1); crypto.getRandomValues(a); return ('00000' + (a[0] % 100000)).slice(-5); }
  function randKey() { var c = 'abcdefghijkmnpqrstuvwxyz23456789', a = new Uint32Array(28), o = ''; crypto.getRandomValues(a); for (var i = 0; i < a.length; i++) o += c[a[i] % c.length]; return o; }

  // ─── Carga ──────────────────────────────────────────────────────────
  function fetchPunches(from, to) {
    H.pr = { from: from, to: to };
    return api('hr_punches?select=*&at=gte.' + A.madridToISO(from + 'T00:00') + '&at=lt.' + A.madridToISO(addDays(to, 1) + 'T00:00') + '&order=at&limit=6000').then(function (r) { H.punches = r || []; H.wk = null; });
  }
  function load() {
    var t = today(), y = t.slice(0, 4), none = Promise.resolve([]);
    return Promise.all([
      api('hr_employees?select=*&order=first_name,last_name'),
      api('hr_shifts?select=*&day=gte.' + addDays(t, -60) + '&day=lte.' + addDays(t, 120) + '&order=day,start_min'),
      api('hr_absences?select=*&ends_on=gte.' + y + '-01-01&order=starts_on'),
      api('hr_holidays?select=*&order=day'),
      api('hr_settings?select=*').catch(function () { return []; }),
      api('rpc/hr_pin_status', { method: 'POST', body: {} }).catch(function () { return []; }),
      api('rpc/hr_weekly_hours', { method: 'POST', body: {} }).catch(function () { return []; }),
      can('hr_contracts') ? api('hr_private?select=*') : none,
      can('hr_contracts') ? api('hr_contracts?select=*&order=starts_on') : none,
      can('hr_pay') ? api('hr_pay_terms?select=*&order=from_date') : none,
      can('hr_pay') ? api('hr_payroll?select=*&order=period_start.desc&limit=800') : none,
      can('hr_pay') ? api('hr_month_sales?select=*&order=month') : none,
      A.isAdmin && A.isAdmin() ? api('hr_secrets?select=*').catch(function () { return []; }) : none,
      fetchPunches(addDays(t, -45), t),
      api('hr_days_off?select=*&day=gte.' + addDays(t, -60) + '&day=lte.' + addDays(t, 120) + '&order=day').catch(function () { return null; }),
      api('hr_schedule_sends?select=*&week=gte.' + addDays(t, -70)).catch(function () { return null; })
    ]).then(function (r) {
      H.emp = r[0] || []; H.shifts = r[1] || []; H.abs = r[2] || []; H.hol = r[3] || [];
      H.set = {}; (r[4] || []).forEach(function (x) { H.set[x.key] = x.value; });
      H.pins = {}; (r[5] || []).forEach(function (x) { H.pins[x.employee_id] = x; });
      H.wh = {}; (r[6] || []).forEach(function (x) { H.wh[x.employee_id] = x; });
      H.priv = {}; (r[7] || []).forEach(function (x) { H.priv[x.employee_id] = x; });
      H.con = r[8] || []; H.terms = r[9] || []; H.pay = r[10] || []; H.ms = r[11] || [];
      H.sec = {}; (r[12] || []).forEach(function (x) { H.sec[x.key] = x.value; });
      // Días libres y envíos: si todavía no se ha ejecutado hr_horarios.sql, no hay borradores ni días libres (todo se ve como siempre).
      H.hasSched = r[14] !== null && r[15] !== null; H.off = r[14] || [];
      H.sends = {}; (r[15] || []).forEach(function (x) { H.sends[x.week + '|' + x.area] = x; });
      H.loaded = true; H.wk = null;
    });
  }
  function reload(msg) { return load().then(function () { render(); if (msg) flash(msg, 'ok'); }); }

  // ─── Cálculos ───────────────────────────────────────────────────────
  function mineEmp() { var m = me(); return m ? H.emp.filter(function (e) { return e.panel_email && String(e.panel_email).toLowerCase() === m; })[0] || null : null; }
  // Organigrama: cada persona debajo de su responsable (solo entre las que se ven).
  function treeOrder(list) {
    var ids = {}, kids = {}, out = [];
    list.forEach(function (e) { ids[e.id] = 1; });
    list.forEach(function (e) { var k = e.manager_id && ids[e.manager_id] ? e.manager_id : ''; (kids[k] = kids[k] || []).push(e); });
    function walk(k, d, seen) { (kids[k] || []).sort(function (a, b) { return ename(a) < ename(b) ? -1 : 1; }).forEach(function (e) { if (seen[e.id]) return; seen[e.id] = 1; out.push({ e: e, d: d }); walk(e.id, d + 1, seen); }); }
    walk('', 0, {}); list.forEach(function (e) { if (!out.some(function (o) { return o.e.id === e.id; })) out.push({ e: e, d: 0 }); });
    return out;
  }
  function activeEmps(date) { date = date || today(); return H.emp.filter(function (e) { return e.active && (!e.ended_on || e.ended_on >= date); }); }
  function contractAt(id, d) { var c = H.con.filter(function (x) { return x.employee_id === id && x.starts_on <= d && (!x.ends_on || x.ends_on >= d); }); return c.length ? c[c.length - 1] : (H.con.filter(function (x) { return x.employee_id === id; }).pop() || null); }
  // Condiciones de pago vigentes en la fecha. Con soon=true y sin ninguna vigente (alta futura, p. ej. mañana) devuelve las primeras que tenga,
  // para no mostrar «sin sueldo»; los cálculos por mes pasado NO lo usan (no deben contar a quien aún no había entrado).
  function termsAt(id, d, soon) {
    var all = H.terms.filter(function (x) { return x.employee_id === id; }), t = all.filter(function (x) { return x.from_date <= d; });
    if (t.length) return t[t.length - 1];
    return soon && all.length ? all.slice().sort(function (x, y) { return x.from_date < y.from_date ? -1 : 1; })[0] : null;
  }
  function weeklyH(id) { var c = contractAt(id, today()); if (c) return +c.weekly_hours; return H.wh[id] ? +H.wh[id].weekly_hours : null; }
  function vacDays(id) { var c = contractAt(id, today()); if (c) return +c.vacation_days; return H.wh[id] ? +H.wh[id].vacation_days : 30; }
  // Vacaciones generadas en el año: los 30 días del contrato son de un año entero y se van generando con el tiempo trabajado.
  // Quien ya estaba al empezar el año tiene los 30; quien entró después lleva solo los de sus días (hasta hoy, o hasta que se fue).
  function vacYear(e, y) {
    var a = vacDays(e.id), y0 = y + '-01-01', y1 = y + '-12-31', s = e.started_on || '', f = e.ended_on || '', t = today(), to = f && f < y1 ? f : y1;
    if (y === t.slice(0, 4) && t < to) to = t;
    if (s <= y0 && to === y1) return a;
    var from = s > y0 ? s : y0; if (from > to) return 0;
    return Math.round(a * inclusiveDays(from, to) / inclusiveDays(y0, y1) * 10) / 10;
  }
  // Días que se pasaría de lo generado si se aprueba esta petición de vacaciones (0 si no se pasa). Se puede pedir de más; lo decide el responsable.
  function vacOver(a) {
    if (a.kind !== 'vacaciones') return 0; var e = byId(H.emp, a.employee_id); if (!e) return 0;
    var y = a.starts_on.slice(0, 4), s = a.starts_on < y + '-01-01' ? y + '-01-01' : a.starts_on, f = a.ends_on > y + '-12-31' ? y + '-12-31' : a.ends_on; if (f < s) return 0;
    var left = vacYear(e, y) - absDaysIn(e.id, 'vacaciones', y), over = Math.round((inclusiveDays(s, f) - left) * 10) / 10;
    return over > 0 ? over : 0;
  }
  function employerYear(t) { return Math.round(+t.gross_year_cents * (1 + +t.ss_pct / 100) + +t.extra_year_cents); }
  // Horas de trabajo reales al año: semanas del año menos vacaciones (días naturales) y festivos (los dados de alta o 14 por defecto).
  function hoursYear(id, year) {
    var w = weeklyH(id); if (!w) return null;
    var hol = H.hol.filter(function (x) { return x.day.slice(0, 4) === String(year); }).length, est = !hol; if (est) hol = 14;
    return { h: w * (365 - vacDays(id) - hol) / 7, est: est, hol: hol };
  }
  // Coste por hora trabajada = coste anual para la empresa ÷ horas reales al año.
  function costHour(id, d) {
    var t = termsAt(id, d || today(), !d); if (!t) return null;
    var hy = hoursYear(id, (d || today()).slice(0, 4)); if (!hy || hy.h <= 0) return null;
    var ey = employerYear(t); return { perHour: ey / hy.h, year: ey, hours: hy.h, est: hy.est, terms: t };
  }
  // Fichajes → sesiones por persona y día (la sesión cuenta en el día de la entrada). Detecta olvidos y descuadres.
  function worked() {
    if (H.wk) return H.wk;
    var out = {}, by = {}, now = Date.now();
    H.punches.forEach(function (p) { if (!p.voided) (by[p.employee_id] = by[p.employee_id] || []).push(p); });
    Object.keys(by).forEach(function (id) {
      var list = by[id].sort(function (a, b) { return a.at < b.at ? -1 : 1; }), cur = null, days = out[id] = {};
      function D(day) { return days[day] || (days[day] = { min: 0, sess: [], issues: [], manual: false }); }
      list.forEach(function (p) {
        var day = isoDay(p.at);
        if (p.kind === 'in') {
          if (cur) { D(isoDay(cur.at)).issues.push('Entrada sin salida'); D(isoDay(cur.at)).sess.push({ i: cur, o: null }); }
          cur = p;
        } else if (cur) {
          var m = Math.round((new Date(p.at) - new Date(cur.at)) / 60000), dd = D(isoDay(cur.at));
          dd.min += m; dd.sess.push({ i: cur, o: p }); if (cur.source === 'manual' || p.source === 'manual') dd.manual = true; if (m > 16 * 60) dd.issues.push('Jornada de más de 16 h'); cur = null;
        } else { D(day).issues.push('Salida sin entrada'); D(day).sess.push({ i: null, o: p }); }
      });
      if (cur) {
        var dd2 = D(isoDay(cur.at)), live = now - new Date(cur.at) < 16 * 3600000;
        dd2.sess.push({ i: cur, o: null, live: live }); if (live) dd2.min += Math.round((now - new Date(cur.at)) / 60000); else dd2.issues.push('Entrada sin salida');
      }
    });
    return (H.wk = out);
  }
  function inside() {
    var w = worked(), out = [];
    Object.keys(w).forEach(function (id) { Object.keys(w[id]).forEach(function (d) { w[id][d].sess.forEach(function (s) { if (s.live) out.push({ id: id, since: s.i.at }); }); }); });
    return out;
  }
  function shiftMin(s) { return s.end_min - s.start_min; }
  function weekHours(id, wk, skip) { var n = 0; for (var i = 0; i < 7; i++) H.shifts.forEach(function (s) { if (s.employee_id === id && s.day === addDays(wk, i) && s.id !== skip) n += shiftMin(s); }); return n; }
  // Horas por encima del contrato en una semana (lunes–domingo) y lo que cuestan. El coste solo se calcula con permiso de sueldos (hr_pay).
  // Se paga como mínimo igual que la hora normal (Estatuto de los Trabajadores, art. 35); el recargo de la empresa se ajusta en «Recargo».
  function otFactor() { var v = +H.set.overtime_factor; return v >= 1 && v <= 3 ? v : 1; }
  function otInfo(id, wk, plusMin, skip) {
    var w = weeklyH(id); if (!w) return null;
    var wm = weekHours(id, wk, skip) + (plusMin || 0), over = Math.max(0, wm - w * 60), ch = can('hr_pay') ? costHour(id, wk) : null;
    return { w: w, wm: wm, over: over, part: w < 40, per: ch ? ch.perHour * otFactor() : null, cost: ch ? over / 60 * ch.perHour * otFactor() : null };
  }
  function otWord(o) { return o.part ? 'por encima del contrato (horas complementarias)' : 'de horas extra'; }
  function offOn(id, d) { return H.off.filter(function (o) { return o.employee_id === id && o.day === d; })[0] || null; }
  function fmtDT(iso) { var p = new Intl.DateTimeFormat('es-ES', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)); return p.replace(',', ' ·'); }
  function absOn(id, d) { return H.abs.filter(function (a) { return a.employee_id === id && a.status !== 'rechazada' && a.starts_on <= d && a.ends_on >= d; })[0] || null; }
  function absDaysIn(id, kind, y) { var n = 0; H.abs.forEach(function (a) { if (a.employee_id !== id || a.kind !== kind || a.status !== 'aprobada') return; var s = a.starts_on < y + '-01-01' ? y + '-01-01' : a.starts_on, e = a.ends_on > y + '-12-31' ? y + '-12-31' : a.ends_on; if (e >= s) n += inclusiveDays(s, e); }); return n; }
  function payMonth(m) { return H.pay.filter(function (p) { return monthOf(p.period_start) === m; }); }
  function sumP(l, k) { return l.reduce(function (n, p) { return n + (+p[k] || 0); }, 0); }
  function monthCost(m) {
    var P = payMonth(m); if (P.length) return { c: sumP(P, 'employer_cost_cents'), est: false, rows: P };
    var d = m + '-15', c = 0, any = false;
    activeEmps(d).forEach(function (e) { var t = termsAt(e.id, d); if (t) { c += employerYear(t) / 12; any = true; } });
    return { c: Math.round(c), est: true, rows: [], none: !any };
  }
  function monthSales(m) { var r = H.ms.filter(function (x) { return x.month === m + '-01'; })[0]; return r ? +r.sales_cents : null; }
  function targetPct() { var v = +H.set.labor_target_pct; return v > 0 && v < 100 ? v : 32; }
  function badges() {
    var inc = Object.keys(worked()).reduce(function (n, id) { return n + Object.keys(worked()[id]).filter(function (d) { return d < today() && worked()[id][d].issues.length; }).length; }, 0);
    var e = root.querySelector('[data-n="fic"]'); if (e) { e.hidden = !inc; e.textContent = inc; e.className = 'sk-n is-red'; }
  }

  // ─── Estructura ─────────────────────────────────────────────────────
  function shell() {
    var views = VIEWS.filter(function (v) { return v[0] !== 'cos' || can('hr_pay'); });
    if (views.every(function (v) { return v[0] !== H.view; })) H.view = 'hoy';
    root.innerHTML = '<div class="mt-nav sk-nav" role="group" aria-label="Personal">' + views.map(function (v) { return '<button type="button" class="ck-chip" data-hv="' + v[0] + '" aria-pressed="' + (H.view === v[0]) + '"><span>' + v[1] + '</span><em class="sk-n" data-n="' + v[0] + '" hidden></em></button>'; }).join('') + '</div><div id="hrBody"></div>';
  }
  function render() {
    var b = document.getElementById('hrBody'); if (!b) return;
    root.querySelectorAll('[data-hv]').forEach(function (c) { c.setAttribute('aria-pressed', String(c.dataset.hv === H.view)); });
    var ext = (A.hrExt || {})[H.view];
    if (ext) ext(b, { emp: H.emp, reload: reload, modal: modal }); else ({ hoy: vHoy, eq: vEq, tur: vTur, aus: vAus, fic: vFic, cos: vCos })[H.view](b);
    badges();
  }
  function enter() {
    shell(); var b = document.getElementById('hrBody'); if (!H.loaded) b.innerHTML = '<div class="sk-skel" aria-busy="true"><i></i><i></i><i></i></div>';
    return load().then(render).catch(function (e) {
      b.innerHTML = '<p class="ad-empty">' + (/relation|hr_/.test(e.message) ? 'Personal aún no está activado en la base de datos: falta ejecutar supabase/hr.sql.' : 'No se ha podido cargar: ' + esc(e.message)) + '</p>';
    });
  }
  A.openHr = function () { enter(); };
  function kpi(l, v, sub, cls, go) { var inner = '<span>' + l + '</span><b>' + v + '</b><small>' + (sub || '') + '</small>'; return go ? '<button type="button" class="st-kpi is-link ' + (cls || '') + '" data-hv="' + go + '">' + inner + '</button>' : '<div class="st-kpi ' + (cls || '') + '">' + inner + '</div>'; }
  function tag(t, c) { return '<span class="hr-tag ' + (c || '') + '">' + esc(t) + '</span>'; }
  function dot(e) { return '<i class="hr-dot" style="background:' + esc(e && e.color || '#888') + '"></i>'; }
  function none(msg, btn) { return '<div class="sk-none"><p>' + msg + '</p>' + (btn || '') + '</div>'; }
  function addBtn(act, label, cls) { return can('hr_edit') ? '<button type="button" class="ad-btn is-small ' + (cls || '') + '" data-hr="' + act + '">' + label + '</button>' : ''; }

  // ─── Hoy ────────────────────────────────────────────────────────────
  function incidents(days) {
    var w = worked(), out = [], from = addDays(today(), -days);
    Object.keys(w).forEach(function (id) { Object.keys(w[id]).forEach(function (d) { if (d >= from && d < today() && w[id][d].issues.length) out.push({ id: id, day: d, issues: w[id][d].issues }); }); });
    return out.sort(function (a, b) { return a.day < b.day ? 1 : -1; });
  }
  function vHoy(b) {
    var t = today(), E = activeEmps(), nowIn = inside(), shifts = H.shifts.filter(function (s) { return s.day === t; });
    var abs = E.filter(function (e) { return absOn(e.id, t); });
    if (!H.emp.length) { b.innerHTML = none('Todavía no hay nadie en Personal. Añade a tu equipo para gestionar turnos, vacaciones y fichajes.', addBtn('emp-add', '+ Añadir persona')); return; }
    var mins2 = shifts.reduce(function (n, s) { return n + shiftMin(s); }, 0), inc = incidents(14);
    var noPin = E.filter(function (e) { return !H.pins[e.id]; });
    var al = [];
    if (inc.length) al.push('<li>' + inc.length + (inc.length === 1 ? ' día con fichajes sin cuadrar' : ' días con fichajes sin cuadrar') + ' en las últimas 2 semanas. <button class="ad-link" data-hv="fic" type="button">Revisar</button></li>');
    var pendAbs = can('hr_edit') ? H.abs.filter(function (x) { return x.status === 'pendiente' && canResolve(x); }) : [];
    if (pendAbs.length) al.push('<li>' + pendAbs.length + (pendAbs.length === 1 ? ' solicitud de ausencia pendiente de aprobar' : ' solicitudes de ausencia pendientes de aprobar') + '. <button class="ad-link" data-hv="aus" type="button">Revisar</button></li>');
    if (noPin.length && can('hr_edit')) al.push('<li>' + noPin.length + (noPin.length === 1 ? ' persona sin PIN para fichar: ' : ' personas sin PIN para fichar: ') + esc(noPin.slice(0, 4).map(ename).join(', ')) + (noPin.length > 4 ? '…' : '') + '. <button class="ad-link" data-hv="eq" type="button">Poner PIN</button></li>');
    if (can('hr_contracts')) {
      E.forEach(function (e) {
        var c = contractAt(e.id, t);
        if (!c) al.push('<li>' + esc(ename(e)) + ' no tiene contrato registrado.</li>');
        else if (c.ends_on && diff(t, c.ends_on) >= 0 && diff(t, c.ends_on) <= 45) al.push('<li>El contrato de ' + esc(ename(e)) + ' termina el ' + fmtDY(c.ends_on) + ' (en ' + diff(t, c.ends_on) + ' días).</li>');
        else if (c.trial_until && diff(t, c.trial_until) >= 0 && diff(t, c.trial_until) <= 15) al.push('<li>El periodo de prueba de ' + esc(ename(e)) + ' acaba el ' + fmtDY(c.trial_until) + '.</li>');
      });
    }
    var costBlock = '';
    if (can('hr_pay')) {
      var m = monthOf(t), pm = monthAdd(m, -1), mc = monthCost(pm), sl = monthSales(pm);
      costBlock = '<div class="sk-kpis st-kpis">' + kpi('Coste de personal · ' + MFULL[+pm.slice(5, 7) - 1], mc.none ? '—' : eur0(mc.c), mc.est ? 'estimado con los sueldos' : 'según nóminas', '', 'cos') +
        (can('hr_all') ? kpi('Personal sobre ventas', sl && !mc.none ? pct(mc.c / sl) : '—', sl ? 'objetivo ' + targetPct() + ' %' : 'faltan las ventas del mes', sl && !mc.none ? (mc.c / sl * 100 > targetPct() ? 'sk-k-red' : 'sk-k-grn') : '', 'cos') : '') + '</div>';
    }
    b.innerHTML = '<div class="sk-kpis st-kpis">' + kpi('Dentro ahora', nowIn.length, nowIn.length ? esc(nowIn.slice(0, 3).map(function (x) { return (byId(H.emp, x.id) || {}).first_name; }).join(', ')) : 'nadie ha fichado', nowIn.length ? 'sk-k-grn' : '', 'fic') +
      kpi('Turnos de hoy', shifts.length, hrs(mins2) + ' previstas', '', 'tur') + kpi('Ausentes hoy', abs.length, abs.length ? esc(abs.slice(0, 3).map(function (e) { return e.first_name; }).join(', ')) : 'todos disponibles', abs.length ? 'sk-k-amb' : '', 'aus') +
      kpi('Fichajes por revisar', inc.length, 'últimas 2 semanas', inc.length ? 'sk-k-red' : 'sk-k-grn', 'fic') + '</div>' + costBlock +
      '<div class="st-card"><h3>Hoy, ' + fmtD(t) + '</h3>' + (shifts.length ? '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Persona</th><th>Turno</th><th>Estado</th></tr></thead><tbody>' + shifts.map(function (s) {
        var e = byId(H.emp, s.employee_id), w = (worked()[s.employee_id] || {})[t], nm = nowMin(), st;
        if (w && w.sess.some(function (x) { return x.live; })) st = tag('Dentro desde ' + hm(w.sess.filter(function (x) { return x.live; })[0].i.at), 'ok');
        else if (w && w.sess.length) st = tag('Ha fichado · ' + hrs(w.min), 'ok');
        else if (absOn(s.employee_id, t)) st = tag(AUS[absOn(s.employee_id, t).kind], 'amb');
        else if (nm > s.start_min + 15 && nm < s.end_min) st = tag('Sin fichar · ' + (nm - s.start_min) + ' min tarde', 'red');
        else st = tag(nm >= s.end_min ? 'No ha fichado' : 'Pendiente', 'gry');
        return '<tr><td>' + dot(e) + esc(ename(e)) + '</td><td class="nowrap">' + mins(s.start_min) + ' – ' + mins(s.end_min) + (s.area ? ' · ' + esc(s.area) : '') + '</td><td>' + st + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<p class="ad-meta">Hoy no hay turnos puestos.</p>') + '</div>' +
      (al.length ? '<div class="st-card"><h3>Avisos</h3><ul class="sk-list">' + al.join('') + '</ul></div>' : '');
  }

  // ─── Personas ───────────────────────────────────────────────────────
  function vEq(b) {
    var q = norm(H.q), t = today(), flat = !!(q || H.fArea), all = can('hr_all'), mine = mineEmp();
    var L = H.emp.filter(function (e) { return (H.showOff || (e.active && (!e.ended_on || e.ended_on >= t))) && (!H.fArea || e.area === H.fArea) && (!q || norm(ename(e) + ' ' + e.job_title).indexOf(q) !== -1); });
    var rows = flat ? L.map(function (e) { return { e: e, d: 0 }; }) : treeOrder(L), cost = can('hr_pay'), con = can('hr_contracts');
    b.innerHTML = '<div class="ad-bar hr-bar"><input type="search" id="hrQ" placeholder="Buscar persona…" value="' + esc(H.q) + '" aria-label="Buscar persona"><select id="hrArea" aria-label="Equipo"><option value="">Todos los equipos</option>' + Object.keys(AREAS).map(function (k) { return '<option value="' + k + '"' + (H.fArea === k ? ' selected' : '') + '>' + AREAS[k] + '</option>'; }).join('') + '</select><label class="hr-chk"><input type="checkbox" id="hrOff"' + (H.showOff ? ' checked' : '') + '> Ver bajas</label><span class="sk-sp"></span>' + addBtn('emp-add', '+ Añadir persona') + '</div>' +
      (all ? '' : '<p class="sk-note">Estás viendo a tu equipo' + (mine ? ' (tú y quienes te reportan)' : '') + '. ' + (mine ? '' : 'Tu cuenta aún no está vinculada a una ficha de Personal: pide a Dirección que la vincule. ') + 'El resto de la plantilla no es visible para ti.</p>') +
      (rows.length ? '<div class="ad-table-wrap"><table class="ad-table hr-tbl"><thead><tr><th>Persona</th><th>Equipo</th><th>Horas/sem</th><th>Vacaciones ' + t.slice(0, 4) + '</th><th>PIN</th>' + (cost ? '<th>Coste/hora</th>' : '') + '</tr></thead><tbody>' + rows.map(function (r) {
        var e = r.e, w = weeklyH(e.id), used = absDaysIn(e.id, 'vacaciones', t.slice(0, 4)), pin = H.pins[e.id], ch = cost ? costHour(e.id) : null, off = !e.active || (e.ended_on && e.ended_on < t), mg = e.manager_id ? byId(H.emp, e.manager_id) : null;
        return '<tr data-hr="emp-open" data-id="' + e.id + '" class="hr-row' + (off ? ' is-off' : '') + '"><td class="hr-ind" style="--d:' + r.d + '">' + (r.d ? '<span class="hr-br">└</span>' : '') + dot(e) + '<b>' + esc(ename(e)) + '</b>' + (off ? ' ' + tag('Baja', 'gry') : '') + (e.panel_email ? ' <span class="hr-tag gry" title="Tiene cuenta en el panel">cuenta</span>' : '') + '<br><small>' + esc(e.job_title || '') + '</small></td><td>' + esc(AREAS[e.area] || '') + (mg ? '<br><small>reporta a ' + esc(ename(mg)) + '</small>' : '') + '</td><td>' + (w ? dec(w, 1) : '<span class="ad-meta">—</span>') + '</td><td>' + used + ' / ' + dec(vacYear(e, t.slice(0, 4)), 1).replace(',0', '') + ' días</td><td>' +
          (pin ? (pin.locked ? tag('Bloqueado', 'red') + (can('hr_edit') ? ' <button class="ad-link" data-hr="unlock" data-id="' + e.id + '" type="button">Desbloquear</button>' : '') : tag('Sí', 'ok')) : tag('Sin PIN', 'amb')) + '</td>' +
          (cost ? '<td>' + (ch ? dec(ch.perHour / 100, 2) + ' €/h' + (ch.est ? '<br><small>festivos estimados</small>' : '') : '<span class="ad-meta">sin sueldo</span>') + '</td>' : '') + '</tr>';
      }).join('') + '</tbody></table></div>' : none('No hay nadie con ese filtro.')) +
      (con ? '' : '<p class="ad-meta hr-note">Los datos personales, los contratos y los sueldos solo los ve quien tiene ese permiso en Equipo.</p>');
  }
  function mgrField(e, isNew) {
    var all = can('hr_all'), cur = e.manager_id || (isNew && !all && mineEmp() ? mineEmp().id : '');
    return '<label class="ad-field"><span>Reporta a</span><select id="fMgr">' + (all ? '<option value="">Nadie (Dirección)</option>' : '') + H.emp.filter(function (x) { return x.id !== e.id && (x.active || x.id === cur); }).map(function (x) { return '<option value="' + x.id + '"' + (x.id === cur ? ' selected' : '') + '>' + esc(ename(x)) + (x.job_title ? ' · ' + esc(x.job_title) : '') + '</option>'; }).join('') + '</select></label>';
  }
  function empForm(e) {
    var p = e && H.priv[e.id] || {}, c = e && contractAt(e.id, today()) || {}, t = e && termsAt(e.id, today(), true) || {}, isNew = !e; e = e || { active: true, area: 'sala', color: '#' + ('00000' + Math.floor(Math.random() * 0xcccccc).toString(16)).slice(-6), started_on: today() };
    function f(id, label, val, type, extra) { return '<label class="ad-field"><span>' + label + '</span><input id="' + id + '" type="' + (type || 'text') + '" value="' + esc(val == null ? '' : val) + '" ' + (extra || '') + '></label>'; }
    function sel(id, label, opts, val) { return '<label class="ad-field"><span>' + label + '</span><select id="' + id + '">' + Object.keys(opts).map(function (k) { return '<option value="' + k + '"' + (k === val ? ' selected' : '') + '>' + esc(opts[k]) + '</option>'; }).join('') + '</select></label>'; }
    var h = '<h2 class="ad-sub">' + (isNew ? 'Nueva persona' : esc(ename(e))) + '</h2><div class="ad-grid">' +
      f('fFirst', 'Nombre', e.first_name, 'text', 'maxlength="60" required') + f('fLast', 'Apellidos', e.last_name, 'text', 'maxlength="80"') + f('fJob', 'Puesto', e.job_title, 'text', 'placeholder="p. ej. Camarero/a"') + sel('fArea', 'Área', AREAS, e.area) +
      mgrField(e, isNew) + (can('hr_all') ? '<label class="ad-field"><span>Cuenta del panel (email)</span><input id="fPanel" type="email" value="' + esc(e.panel_email || '') + '" placeholder="si tiene acceso al panel" autocomplete="off"></label>' : '') + f('fStart', 'Alta', e.started_on, 'date') + f('fEnd', 'Baja (si se va)', e.ended_on, 'date') + f('fColor', 'Color en el cuadrante', e.color, 'color') +
      '<label class="ad-field"><span>Activo</span><select id="fActive"><option value="1"' + (e.active ? ' selected' : '') + '>Sí</option><option value="0"' + (e.active ? '' : ' selected') + '>No (baja)</option></select></label></div>';
    if (can('hr_contracts')) {
      h += '<h3 class="hr-h3">Datos personales <span class="hr-tag red">Sensible</span></h3><div class="ad-grid">' + f('pNif', 'NIF / NIE', p.nif) + f('pSs', 'Nº Seguridad Social', p.ss_number) + f('pBirth', 'Nacimiento', p.birth_date, 'date') + f('pPhone', 'Teléfono', p.phone, 'tel') + f('pMail', 'Email', p.email, 'email') + f('pIban', 'IBAN', p.iban, 'text', 'autocomplete="off" spellcheck="false"') +
        '<label class="ad-field full"><span>Dirección</span><input id="pAddr" value="' + esc(p.address || '') + '"></label><label class="ad-field full"><span>Contacto de emergencia</span><input id="pEmer" value="' + esc(p.emergency || '') + '"></label><label class="ad-field full"><span>Notas</span><input id="pNotes" value="' + esc(p.notes || '') + '"></label></div>' +
        '<h3 class="hr-h3">Contrato <span class="hr-tag red">Sensible</span></h3><div class="ad-grid">' + sel('cKind', 'Tipo', KINDS, c.kind || 'indefinido') + f('cFrom', 'Desde', c.starts_on || e.started_on, 'date') + f('cTo', 'Hasta (si acaba)', c.ends_on, 'date') + f('cHours', 'Horas a la semana', c.weekly_hours || 40, 'number', 'min="1" max="60" step="0.5"') +
        f('cCat', 'Categoría / grupo', c.category) + f('cVac', 'Vacaciones (días naturales/año)', c.vacation_days == null ? 30 : c.vacation_days, 'number', 'min="0" max="60"') + f('cTrial', 'Fin del periodo de prueba', c.trial_until, 'date') + '</div>';
    }
    if (can('hr_pay')) {
      h += '<h3 class="hr-h3">Sueldo <span class="hr-tag red">Sensible</span></h3><div class="ad-grid">' + f('sGross', 'Bruto anual (€)', t.gross_year_cents ? (t.gross_year_cents / 100) : '', 'number', 'min="0" step="0.01"') + sel('sPays', 'Pagas', { 12: '12 pagas', 14: '14 pagas', 15: '15 pagas' }, String(t.payments || 14)) +
        f('sSs', 'Seguridad Social empresa (%)', t.ss_pct == null ? 31.5 : t.ss_pct, 'number', 'min="0" max="60" step="0.1"') + f('sExtra', 'Otros costes al año (€)', t.extra_year_cents ? t.extra_year_cents / 100 : 0, 'number', 'min="0" step="0.01"') + f('sFrom', 'Vale desde', t.id ? today() : (e.started_on || today()), 'date') + '</div><p class="ad-meta">Con esto se calcula el coste por hora. Si cambias algo, se guarda como un sueldo nuevo desde esa fecha y se conserva el anterior (si la fecha es la misma que la del sueldo actual, se corrige ese).</p>';
    }
    return h + '<div class="sk-act"><button type="button" class="ad-btn" data-save>Guardar</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button>' +
      (!isNew && can('hr_edit') ? '<button type="button" class="ad-btn is-ghost" data-pin>' + (H.pins[e.id] ? 'Cambiar PIN' : 'Poner PIN') + '</button>' : '') + '</div>';
  }
  function openEmp(id) {
    var e = id ? byId(H.emp, id) : null; if (!can('hr_edit') && !can('hr_contracts') && !can('hr_pay')) return;
    if (e && can('hr_contracts')) logAccess('datos');
    var m = modal(empForm(e), function (m) {
      var v = function (k) { var el = m.querySelector('#' + k); return el ? el.value : null; };
      m.querySelector('[data-pin]') && m.querySelector('[data-pin]').addEventListener('click', function () { setPin(e); });
      m.querySelector('[data-save]').addEventListener('click', function () {
        if (!v('fFirst').trim()) { flash('Falta el nombre.', 'error'); return; }
        var body = { first_name: v('fFirst').trim(), last_name: v('fLast').trim(), job_title: v('fJob').trim(), area: v('fArea'), started_on: v('fStart') || null, ended_on: v('fEnd') || null, color: v('fColor'), active: v('fActive') === '1', manager_id: v('fMgr') || null };
        if (v('fPanel') != null) body.panel_email = v('fPanel').trim().toLowerCase() || null;
        var btn = m.querySelector('[data-save]'); btn.disabled = true;
        // El id de un alta se genera aquí y no se pide la fila de vuelta: al insertarla un manager todavía no la «ve» (hr_scope_ids no incluye filas de la misma consulta) y la base rechazaba el alta.
        var nid = e ? null : crypto.randomUUID();
        var p0 = can('hr_edit') ? (e ? api('hr_employees?id=eq.' + e.id, { method: 'PATCH', body: body, prefer: 'return=minimal' }).then(function () { return e.id; }) : api('hr_employees', { method: 'POST', body: Object.assign({ id: nid }, body), prefer: 'return=minimal' }).then(function () { return nid; })) : Promise.resolve(e.id);
        p0.then(function (eid) {
          var job = [];
          if (can('hr_contracts')) {
            job.push(api('hr_private?on_conflict=employee_id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: { employee_id: eid, nif: v('pNif').trim().toUpperCase(), ss_number: v('pSs').trim(), birth_date: v('pBirth') || null, phone: v('pPhone').trim(), email: v('pMail').trim(), address: v('pAddr').trim(), iban: v('pIban').replace(/\s/g, '').toUpperCase(), emergency: v('pEmer').trim(), notes: v('pNotes').trim(), updated_at: new Date().toISOString() } }));
            var cur = e && contractAt(eid, today()), cb = { kind: v('cKind'), starts_on: v('cFrom') || today(), ends_on: v('cTo') || null, weekly_hours: +v('cHours') || 40, category: v('cCat').trim(), vacation_days: +v('cVac') >= 0 ? +v('cVac') : 30, trial_until: v('cTrial') || null };
            job.push(cur && cur.id ? api('hr_contracts?id=eq.' + cur.id, { method: 'PATCH', body: cb, prefer: 'return=minimal' }) : api('hr_contracts', { method: 'POST', body: Object.assign({ employee_id: eid }, cb), prefer: 'return=minimal' }));
          }
          if (can('hr_pay') && v('sGross') !== '' && v('sGross') != null) {
            var tb = { employee_id: eid, from_date: v('sFrom') || today(), gross_year_cents: toCents(v('sGross')), payments: +v('sPays'), ss_pct: +v('sSs') || 0, extra_year_cents: toCents(v('sExtra')) }, cu = e && termsAt(eid, today());
            if (!cu || cu.gross_year_cents !== tb.gross_year_cents || cu.payments !== tb.payments || +cu.ss_pct !== tb.ss_pct || +cu.extra_year_cents !== tb.extra_year_cents) {
              job.push(cu && cu.from_date === tb.from_date ? api('hr_pay_terms?id=eq.' + cu.id, { method: 'PATCH', body: tb, prefer: 'return=minimal' }) : api('hr_pay_terms', { method: 'POST', body: tb, prefer: 'return=minimal' }));
            }
          }
          return Promise.all(job);
        }).then(function () { m.remove(); return reload('Guardado.'); }).catch(function (x) { btn.disabled = false; fail(x); });
      });
    });
    return m;
  }
  function setPin(e) {
    var had = !!H.pins[e.id];
    A.ui.form({ title: (had ? 'Cambiar' : 'Poner') + ' el PIN de ' + ename(e), text: 'Se genera uno nuevo de 5 cifras y solo se muestra ahora' + (had ? '; el anterior deja de valer' : '') + '.', ok: had ? 'Cambiar PIN' : 'Poner PIN', fields: [] }).then(function (ok) {
      if (!ok) return;
      var pin = randPin();
      return api('rpc/hr_set_pin', { method: 'POST', body: { p_employee: e.id, p_pin: pin } }).then(function () {
        var mail = e.crew_email || e.panel_email || (H.priv[e.id] || {}).email || '';
        modal('<h2 class="ad-sub">PIN de ' + esc(ename(e)) + '</h2><p class="hr-pin">' + pin + '</p><p class="ad-meta">Díselo en persona y que lo memorice, o mándaselo por email aquí abajo. No se vuelve a mostrar (en el sistema solo queda cifrado). Con 5 fallos seguidos se bloquea unos minutos.</p>' +
          '<div class="hr-pinmail"><label class="ad-field"><span>Enviárselo por email (opcional)</span><input type="email" id="pnMail" autocomplete="off" placeholder="email de la persona" value="' + esc(mail) + '"></label>' +
          '<div class="sk-act"><button type="button" class="ad-btn is-small" id="pnSend">Enviar por email</button><span class="ad-meta" id="pnMsg" role="status"></span></div></div>' +
          '<div class="sk-act" style="margin-top:0.8rem"><button type="button" class="ad-btn" data-close>Entendido</button></div>', function (m) {
          var btn = m.querySelector('#pnSend'), msg = m.querySelector('#pnMsg');
          btn.addEventListener('click', function () {
            var to = m.querySelector('#pnMail').value.trim();
            if (to && !/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(to)) { msg.textContent = 'Ese email no es válido.'; return; }
            btn.disabled = true; msg.textContent = 'Enviando…';
            api('hr_settings?select=key&limit=1').catch(function () { /* solo refresca la sesión */ }).then(function () {
              var ses = A.session() || {};
              return fetch(A.cfg.url + '/functions/v1/hr-pin-email', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: A.cfg.anonKey, Authorization: 'Bearer ' + ses.access_token }, body: JSON.stringify({ employee_id: e.id, pin: pin, to: to }) });
            }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok && d.ok, d: d }; }); }).catch(function () { return { ok: false, d: {} }; }).then(function (r) {
              if (r.ok) { msg.textContent = 'Enviado a ' + (r.d.to || to) + '.'; btn.textContent = 'Enviado'; return; }
              btn.disabled = false;
              var er = r.d && r.d.error;
              msg.textContent = er === 'no_email' ? 'No hay email: escríbelo arriba.' : er === 'not_configured' ? 'El envío de emails no está configurado.' : er === 'too_old' || er === 'pin_mismatch' ? 'Este PIN ya no es el vigente: crea uno nuevo.' : 'No se ha podido enviar. Díselo en persona.';
            });
          });
        });
        return reload();
      });
    }).catch(fail);
  }

  // ─── Turnos ─────────────────────────────────────────────────────────
  function vTur(b) {
    var wk = H.week || (H.week = monday(today())), E0 = activeEmps(wk), days = [], i;
    for (i = 0; i < 7; i++) days.push(addDays(wk, i));
    var cost = can('hr_pay'), edit = can('hr_edit');
    if (H.tArea && !E0.some(function (e) { return e.area === H.tArea; })) H.tArea = '';
    var E = H.tArea ? E0.filter(function (e) { return e.area === H.tArea; }) : E0, ids = {};
    E.forEach(function (e) { ids[e.id] = 1; });
    var tot = days.map(function (d) { var s = H.shifts.filter(function (x) { return x.day === d && ids[x.employee_id]; }); return { n: s.length, m: s.reduce(function (n, x) { return n + shiftMin(x); }, 0), c: s.reduce(function (n, x) { var ch = cost ? costHour(x.employee_id, d) : null; return n + (ch ? shiftMin(x) / 60 * ch.perHour : 0); }, 0) }; });
    var head = '<div class="ad-bar hr-bar"><button class="ad-btn is-small is-ghost" data-hr="wk" data-n="-1" type="button">←</button><b class="hr-wk">' + fmtD(wk) + ' – ' + fmtD(addDays(wk, 6)) + '</b><button class="ad-btn is-small is-ghost" data-hr="wk" data-n="1" type="button">→</button><button class="ad-btn is-small is-ghost" data-hr="wk" data-n="0" type="button">Hoy</button>' +
      '<select id="hrTArea" aria-label="Filtrar por equipo"><option value="">Todos los equipos</option>' + Object.keys(AREAS).filter(function (k) { return E0.some(function (e) { return e.area === k; }); }).map(function (k) { return '<option value="' + k + '"' + (H.tArea === k ? ' selected' : '') + '>' + AREAS[k] + ' (' + E0.filter(function (e) { return e.area === k; }).length + ')</option>'; }).join('') + '</select><span class="sk-sp"></span>' +
      (edit ? '<button class="ad-btn is-small is-ghost" data-hr="wk-copy" type="button">Copiar semana anterior</button>' : '') + '<button class="ad-btn is-small is-ghost" data-hr="print" type="button">Imprimir</button></div>';
    if (!E0.length) { b.innerHTML = head + none('No hay personas activas. Añádelas en «Personas».'); return; }
    var ots = E.map(function (e) { var o = otInfo(e.id, wk); return o && o.over > 0 ? { e: e, o: o } : null; }).filter(Boolean), otTot = ots.reduce(function (n, x) { return n + x.o.over; }, 0), otCost = ots.reduce(function (n, x) { return n + (x.o.cost || 0); }, 0);
    var otBox = ots.length ? '<div class="hr-ot"><b>' + hrs(otTot) + ' de horas extra esta semana' + (cost && otCost ? ' · ≈ ' + eur0(Math.round(otCost)) + ' de coste' : '') + '</b><span>' + ots.map(function (x) { return esc(x.e.first_name) + ' +' + hrs(x.o.over) + (cost && x.o.cost ? ' (≈ ' + eur0(Math.round(x.o.cost)) + ')' : ''); }).join(' · ') + '</span>' +
      (cost ? '<small>Se valora a ' + (otFactor() === 1 ? 'lo que cuesta la hora normal' : 'la hora normal × ' + dec(otFactor(), 2).replace(',00', '')) + '.' + (can('hr_edit') ? ' <button type="button" class="ad-btn is-small is-ghost" data-hr="ot-factor">Cambiar recargo</button>' : '') + '</small>' : '') + '</div>' : '';
    b.innerHTML = head + schedBar(wk, E) + otBox + '<div class="ad-table-wrap"><table class="ad-table hr-grid"><thead><tr><th>Persona</th>' + days.map(function (d) { return '<th class="' + (d === today() ? 'is-today' : '') + '">' + fmtD(d) + '</th>'; }).join('') + '<th>Total</th></tr></thead><tbody>' +
      E.map(function (e) {
        var wm = weekHours(e.id, wk), w = weeklyH(e.id);
        return '<tr><th class="hr-who">' + dot(e) + esc(ename(e)) + '</th>' + days.map(function (d) {
          var S = H.shifts.filter(function (s) { return s.employee_id === e.id && s.day === d; }), a = absOn(e.id, d), of = offOn(e.id, d);
          return '<td class="hr-cell' + (a ? ' is-abs' : '') + '"' + (edit ? ' data-hr="shift-add" data-emp="' + e.id + '" data-day="' + d + '"' : '') + '>' + (a ? '<span class="hr-abs" style="background:' + AUC[a.kind] + '">' + esc(AUS[a.kind]) + '</span>' : '') + (of ? '<button type="button" class="hr-off" data-hr="off-edit" data-id="' + of.id + '">Libre' + (of.note ? '<small>' + esc(of.note) + '</small>' : '') + '</button>' : '') + S.map(function (s) {
            return '<button type="button" class="hr-shift" data-hr="shift-edit" data-id="' + s.id + '">' + mins(s.start_min) + '–' + mins(s.end_min) + (s.area ? '<small>' + esc(s.area) + '</small>' : '') + '</button>';
          }).join('') + '</td>';
        }).join('') + '<td class="nowrap"><b>' + hrs(wm) + '</b>' + (w ? '<br><small class="' + (wm / 60 > w + 0.01 ? 'hr-over' : '') + '">de ' + dec(w, 1) + ' h' + (wm / 60 > w + 0.01 ? ' · +' + hrs(wm - w * 60) : '') + '</small>' : '') + '</td></tr>';
      }).join('') + '</tbody><tfoot><tr><th>Total</th>' + tot.map(function (x) { return '<td><b>' + hrs(x.m) + '</b><br><small>' + x.n + (x.n === 1 ? ' turno' : ' turnos') + '</small>' + (cost && x.c ? '<br><small>' + eur0(Math.round(x.c)) + '</small>' : '') + '</td>'; }).join('') + '<td><b>' + hrs(tot.reduce(function (n, x) { return n + x.m; }, 0)) + '</b>' + (cost ? '<br><small>' + eur0(Math.round(tot.reduce(function (n, x) { return n + x.c; }, 0))) + '</small>' : '') + '</td></tr></tfoot></table></div>' +
      '<p class="ad-meta hr-note">' + (edit ? 'Pulsa en un día para añadir un turno o ponerle día libre, o en un turno para cambiarlo. ' : '') + 'El aviso en rojo marca más horas de las del contrato.' + (cost ? ' Bajo los totales se ve el coste previsto de personal.' : '') + '</p>';
  }
  // ─── Borrador / enviado ─────────────────────────────────────────────
  // Un horario (semana + equipo) es borrador hasta que se envía: mientras tanto el equipo no lo ve en su portal. Tras el envío, si se toca algo, avisa de los cambios sin comunicar.
  function schedStatus(wk, E) {
    var all = {}, st = { all: all, draft: [], sent: [], changed: [] }, end = addDays(wk, 6);
    E.forEach(function (e) {
      if (H.shifts.some(function (s) { return s.employee_id === e.id && s.day >= wk && s.day <= end; }) || H.off.some(function (o) { return o.employee_id === e.id && o.day >= wk && o.day <= end; })) all[e.area] = (all[e.area] || 0) + 1;
    });
    Object.keys(all).forEach(function (k) { var x = H.sends[wk + '|' + k]; (!x ? st.draft : x.changed_at ? st.changed : st.sent).push(k); });
    return st;
  }
  function areaNames(l) { return l.map(function (k) { return AREAS[k] || k; }).join(', '); }
  function schedBar(wk, E) {
    if (!H.hasSched) return '';
    var st = schedStatus(wk, E), n = Object.keys(st.all).length, edit = can('hr_edit');
    if (!n) return '<div class="hr-sched"><span class="hr-tag gry">Sin horario</span><span class="ad-meta">Todavía no hay turnos ni días libres esta semana.</span></div>';
    var chips = '';
    if (st.draft.length) chips += tag('Borrador', 'amb') + ' <span class="ad-meta">el equipo aún no lo ve: ' + esc(areaNames(st.draft)) + '</span> ';
    if (st.changed.length) chips += tag('Cambios sin avisar', 'red') + ' <span class="ad-meta">' + esc(areaNames(st.changed)) + '</span> ';
    if (st.sent.length) chips += tag('Enviado', 'ok') + ' <span class="ad-meta">' + st.sent.map(function (k) { return esc(AREAS[k] || k) + ' (' + fmtDT(H.sends[wk + '|' + k].sent_at) + ')'; }).join(' · ') + '</span>';
    var pend = st.draft.length + st.changed.length;
    return '<div class="hr-sched">' + chips + '<span class="sk-sp"></span>' + (edit ? '<button type="button" class="ad-btn is-small' + (pend ? '' : ' is-ghost') + '" data-hr="sched-send">' + (pend ? 'Enviar horarios…' : 'Reenviar…') + '</button>' : '') + '</div>' +
      (st.draft.length && edit ? '<p class="ad-meta hr-note">Es un borrador: puedes ir poniendo turnos y días libres con calma. Cuando esté todo bien, pulsa «Enviar horarios» y cada persona recibirá el suyo por email y lo verá en el portal del equipo.</p>' : '');
  }
  function callSched(week, area, notify) {
    return api('hr_settings?select=key&limit=1').catch(function () { /* solo refresca la sesión */ }).then(function () {
      var ses = A.session() || {};
      return fetch(A.cfg.url + '/functions/v1/hr-schedule-email', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: A.cfg.anonKey, Authorization: 'Bearer ' + ses.access_token }, body: JSON.stringify({ week: week, area: area, notify: notify }) });
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok && d.ok, d: d }; }); }).catch(function () { return { ok: false, d: {} }; });
  }
  function sendSched() {
    var wk = H.week, E0 = activeEmps(wk), E = H.tArea ? E0.filter(function (e) { return e.area === H.tArea; }) : E0, st = schedStatus(wk, E), keys = Object.keys(st.all);
    if (!keys.length) { flash('No hay nada que enviar: esta semana no tiene turnos ni días libres.', 'error'); return; }
    var end = addDays(wk, 6), canMail = can('hr_contracts');
    function withSched(e) { return H.shifts.some(function (s) { return s.employee_id === e.id && s.day >= wk && s.day <= end; }) || H.off.some(function (o) { return o.employee_id === e.id && o.day >= wk && o.day <= end; }); }
    var rows = keys.map(function (k) {
      var P = E.filter(function (e) { return e.area === k && withSched(e); }), pend = st.draft.indexOf(k) >= 0 || st.changed.indexOf(k) >= 0;
      var miss = canMail ? P.filter(function (e) { return !(e.crew_email || e.panel_email || (H.priv[e.id] || {}).email); }) : [];
      return '<label class="hr-sendrow"><input type="checkbox" data-area="' + k + '"' + (pend ? ' checked' : '') + '><span><b>' + esc(AREAS[k] || k) + '</b> · ' + P.length + (P.length === 1 ? ' persona' : ' personas') + ' con horario' +
        (st.changed.indexOf(k) >= 0 ? ' <em>(cambios sin avisar)</em>' : st.sent.indexOf(k) >= 0 ? ' <em>(ya enviado: se vuelve a avisar a todos)</em>' : '') +
        (miss.length ? '<small>Sin email, no recibirán el aviso: ' + esc(miss.map(function (e) { return e.first_name; }).join(', ')) + '. Lo verán igualmente en el portal.</small>' : '') + '</span></label>';
    }).join('');
    modal('<h2 class="ad-sub">Enviar horarios de ' + esc(fmtD(wk)) + ' – ' + esc(fmtD(end)) + '</h2><p class="ad-meta">Cada persona recibe por email solo su semana, y a partir de ahora la ve en el portal del equipo.</p>' + rows +
      '<label class="hr-sendrow"><input type="checkbox" id="scMail" checked><span><b>Avisar por email</b><small>Si lo quitas, el horario se publica en el portal pero nadie recibe email.</small></span></label>' +
      '<p class="ad-meta" id="scMsg" role="status"></p><div class="sk-act"><button type="button" class="ad-btn" data-save>Enviar</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div>', function (m) {
      var btn = m.querySelector('[data-save]'), msg = m.querySelector('#scMsg');
      btn.addEventListener('click', function () {
        var sel = [].slice.call(m.querySelectorAll('input[data-area]')).filter(function (i) { return i.checked; }).map(function (i) { return i.dataset.area; }), mail = m.querySelector('#scMail').checked;
        if (!sel.length) { msg.textContent = 'Marca al menos un equipo.'; return; }
        btn.disabled = true; msg.textContent = 'Enviando…';
        var sent = 0, noMail = [], bad = [], first = Promise.resolve();
        sel.forEach(function (k) {
          first = first.then(function () { return callSched(wk, k, mail); }).then(function (r) {
            if (r.ok) { sent += r.d.sent || 0; noMail = noMail.concat(r.d.no_email || []); bad = bad.concat(r.d.failed || []); }
            else bad.push(AREAS[k] || k);
          });
        });
        first.then(function () {
          m.remove();
          var t = (mail ? 'Enviado a ' + sent + (sent === 1 ? ' persona' : ' personas') + '. ' : 'Publicado en el portal del equipo. ') + (noMail.length ? 'Sin email: ' + noMail.join(', ') + '. ' : '') + (bad.length ? 'No se ha podido enviar a: ' + bad.join(', ') + '.' : '');
          return reload().then(function () { flash(t.trim(), bad.length ? 'error' : 'ok'); });
        }).catch(function (x) { btn.disabled = false; msg.textContent = ''; fail(x); });
      });
    });
  }
  // Día libre: una persona un día (o varios seguidos) sin turno. No cuenta horas ni coste.
  function openOff(id, emp, day) {
    var o = id ? byId(H.off, id) : null, d0 = o ? o.day : day, E = activeEmps(d0 || today());
    modal('<h2 class="ad-sub">' + (o ? 'Día libre' : 'Poner día libre') + '</h2><div class="ad-grid"><label class="ad-field"><span>Persona</span><select id="ofEmp">' + E.map(function (e) { return '<option value="' + e.id + '"' + (e.id === (o ? o.employee_id : emp) ? ' selected' : '') + '>' + esc(ename(e)) + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>' + (o ? 'Día' : 'Desde el día') + '</span><input id="ofDay" type="date" value="' + d0 + '"></label>' + (o ? '' : '<label class="ad-field"><span>Hasta el día (opcional)</span><input id="ofTo" type="date" value=""></label>') +
      '<label class="ad-field"><span>Nota (opcional)</span><input id="ofNote" value="' + esc(o ? o.note : '') + '" placeholder="p. ej. Descanso semanal"></label></div>' +
      '<p class="ad-meta">Marca que ese día no trabaja. Sale como «Libre» en el horario y en el portal del equipo.</p>' +
      '<div class="sk-act"><button type="button" class="ad-btn" data-save>Guardar</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button>' + (o ? '<button type="button" class="ad-btn is-danger" data-del>Quitar</button>' : '') + '</div>', function (m) {
      var g = function (k) { var el = m.querySelector('#' + k); return el ? el.value : ''; };
      if (o) m.querySelector('[data-del]').addEventListener('click', function () { api('hr_days_off?id=eq.' + o.id, { method: 'DELETE', prefer: 'return=minimal' }).then(function () { m.remove(); return reload('Día libre quitado.'); }).catch(fail); });
      m.querySelector('[data-save]').addEventListener('click', function () {
        var emp2 = g('ofEmp'), from = g('ofDay'), to = g('ofTo') || from, note = g('ofNote').trim(); if (!emp2 || !from) { flash('Elige la persona y el día.', 'error'); return; }
        if (to < from) { flash('El último día no puede ser anterior al primero.', 'error'); return; }
        if (diff(from, to) > 30) { flash('Como mucho 31 días seguidos de una vez.', 'error'); return; }
        var days = [], i; for (i = 0; i <= diff(from, to); i++) days.push(addDays(from, i));
        var clash = days.filter(function (d) { return H.shifts.some(function (s) { return s.employee_id === emp2 && s.day === d; }); });
        if (clash.length) { flash('Ya tiene turno el ' + fmtD(clash[0]) + (clash.length > 1 ? ' y ' + (clash.length - 1) + ' día(s) más' : '') + ': quítalo antes de ponerle día libre.', 'error'); return; }
        var req = o ? api('hr_days_off?id=eq.' + o.id, { method: 'PATCH', body: { employee_id: emp2, day: from, note: note }, prefer: 'return=minimal' })
          : api('hr_days_off?on_conflict=employee_id,day', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: days.map(function (d) { return { employee_id: emp2, day: d, note: note, created_by: me() }; }) });
        req.then(function () { m.remove(); return reload(days.length > 1 && !o ? days.length + ' días libres puestos.' : 'Día libre guardado.'); }).catch(fail);
      });
    });
  }
  function shiftWarnings(emp, day, s, e, skipId) {
    var w = [], same = H.shifts.filter(function (x) { return x.employee_id === emp && x.day === day && x.id !== skipId; });
    same.forEach(function (x) { if (s < x.end_min && e > x.start_min) w.push('Se solapa con otro turno ese día (' + mins(x.start_min) + '–' + mins(x.end_min) + ').'); });
    var prev = H.shifts.filter(function (x) { return x.employee_id === emp && x.day === addDays(day, -1) && x.id !== skipId; }).reduce(function (n, x) { return Math.max(n, x.end_min - 1440); }, -9999);
    if (prev > -9999 && s - prev < 720) w.push('Descansa menos de 12 horas desde el turno del día anterior.');
    var next = H.shifts.filter(function (x) { return x.employee_id === emp && x.day === addDays(day, 1) && x.id !== skipId; }).reduce(function (n, x) { return Math.min(n, x.start_min + 1440); }, 99999);
    if (next < 99999 && next - e < 720) w.push('Descansa menos de 12 horas hasta el turno del día siguiente.');
    var a = absOn(emp, day); if (a) w.push('Está de ' + AUS[a.kind].toLowerCase() + ' ese día.');
    if (offOn(emp, day)) w.push('Lo tiene marcado como día libre ese día.');
    var dayMin = same.reduce(function (n, x) { return n + shiftMin(x); }, 0) + (e - s);
    if (dayMin > 540) w.push('Trabajaría ' + hrs(dayMin) + ' ese día: el máximo de jornada diaria es de 9 horas (salvo lo que diga el convenio).');
    var o = otInfo(emp, monday(day), e - s, skipId);
    if (o && o.over > 0) w.push('Con este turno llegaría a ' + hrs(o.wm) + ' esta semana (contrato: ' + dec(o.w, 1) + ' h): ' + hrs(o.over) + ' ' + otWord(o) + (o.cost != null ? ', ≈ ' + eur(Math.round(o.cost)) + ' de coste' : '') + '.');
    return w;
  }
  function openShift(id, emp, day) {
    var s = id ? byId(H.shifts, id) : null, E = activeEmps(day || (s && s.day) || today());
    var st = s ? s.start_min : 600, en = s ? s.end_min : 1080;
    function tm(m) { m = m % 1440; return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); }
    modal('<h2 class="ad-sub">' + (s ? 'Cambiar turno' : 'Nuevo turno') + '</h2><div class="ad-grid"><label class="ad-field"><span>Persona</span><select id="shEmp">' + E.map(function (e) { return '<option value="' + e.id + '"' + (e.id === (s ? s.employee_id : emp) ? ' selected' : '') + '>' + esc(ename(e)) + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Día</span><input id="shDay" type="date" value="' + (s ? s.day : day) + '"></label><label class="ad-field"><span>Entrada</span><input id="shS" type="time" value="' + tm(st) + '"></label><label class="ad-field"><span>Salida</span><input id="shE" type="time" value="' + tm(en) + '"></label>' +
      '<label class="ad-field"><span>Zona / función</span><input id="shArea" value="' + esc(s ? s.area : '') + '" placeholder="p. ej. Terraza, Barra"></label><label class="ad-field"><span>Nota</span><input id="shNote" value="' + esc(s ? s.note : '') + '"></label></div><p class="ad-meta">Si la salida es antes que la entrada, el turno acaba al día siguiente.</p><div id="shOt" class="hr-ot" hidden></div>' +
      '<div class="sk-act"><button type="button" class="ad-btn" data-save>Guardar</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button>' + (s ? '<button type="button" class="ad-btn is-danger" data-del>Quitar turno</button>' : '<button type="button" class="ad-btn is-ghost" data-off>Poner día libre</button>') + '</div>', function (m) {
      var g = function (k) { return m.querySelector('#' + k).value; }, toM = function (v) { var p = v.split(':'); return +p[0] * 60 + +p[1]; };
      function liveOt() {
        var box = m.querySelector('#shOt'), a = toM(g('shS')), z = toM(g('shE')), d = g('shDay'); if (isNaN(a) || isNaN(z) || !d) { box.hidden = true; return; } if (z <= a) z += 1440;
        var o = otInfo(g('shEmp'), monday(d), z - a, s && s.id); if (!o) { box.hidden = true; return; }
        box.hidden = false; box.className = 'hr-ot' + (o.over > 0 ? '' : ' is-ok');
        box.innerHTML = o.over > 0 ? '<b>' + hrs(o.over) + ' ' + esc(otWord(o)) + ' esta semana</b><span>Con este turno llegaría a ' + hrs(o.wm) + ' (contrato: ' + dec(o.w, 1) + ' h)' + (o.cost != null ? ' · coste ≈ ' + eur(Math.round(o.cost)) + ' (' + eur(Math.round(o.per)) + ' por hora)' : '') + '.</span>' : '<span>Esta semana: ' + hrs(o.wm) + ' de ' + dec(o.w, 1) + ' h de contrato.</span>';
      }
      ['shEmp', 'shDay', 'shS', 'shE'].forEach(function (k) { m.querySelector('#' + k).addEventListener('input', liveOt); m.querySelector('#' + k).addEventListener('change', liveOt); }); liveOt();
      if (!s) m.querySelector('[data-off]').addEventListener('click', function () { var e0 = g('shEmp'), d0 = g('shDay'); m.remove(); openOff(null, e0, d0); });
      if (s) m.querySelector('[data-del]').addEventListener('click', function () { api('hr_shifts?id=eq.' + s.id, { method: 'DELETE', prefer: 'return=minimal' }).then(function () { m.remove(); return reload('Turno quitado.'); }).catch(fail); });
      m.querySelector('[data-save]').addEventListener('click', function () {
        var a = toM(g('shS')), z = toM(g('shE')); if (isNaN(a) || isNaN(z) || !g('shDay')) { flash('Revisa las horas.', 'error'); return; } if (z <= a) z += 1440;
        var w = shiftWarnings(g('shEmp'), g('shDay'), a, z, s && s.id);
        if (w.length && !confirm('Atención:\n\n• ' + w.join('\n• ') + '\n\n¿Guardar el turno igualmente?')) return;
        var body = { employee_id: g('shEmp'), day: g('shDay'), start_min: a, end_min: z, area: g('shArea').trim(), note: g('shNote').trim() };
        (s ? api('hr_shifts?id=eq.' + s.id, { method: 'PATCH', body: body, prefer: 'return=minimal' }) : api('hr_shifts', { method: 'POST', body: Object.assign({ created_by: me() }, body), prefer: 'return=minimal' })).then(function () { m.remove(); return reload(); }).catch(fail);
      });
    });
  }
  function copyWeek() {
    var wk = H.week, from = addDays(wk, -7), made = [], madeOff = [];
    activeEmps(wk).filter(function (e) { return !H.tArea || e.area === H.tArea; }).forEach(function (e) {
      if (H.shifts.some(function (s) { return s.employee_id === e.id && s.day >= wk && s.day <= addDays(wk, 6); }) || H.off.some(function (o) { return o.employee_id === e.id && o.day >= wk && o.day <= addDays(wk, 6); })) return;
      H.shifts.filter(function (s) { return s.employee_id === e.id && s.day >= from && s.day <= addDays(from, 6); }).forEach(function (s) {
        var d = addDays(wk, diff(from, s.day)); if (absOn(e.id, d)) return;
        made.push({ employee_id: e.id, day: d, start_min: s.start_min, end_min: s.end_min, area: s.area, note: s.note, created_by: me() });
      });
      H.off.filter(function (o) { return o.employee_id === e.id && o.day >= from && o.day <= addDays(from, 6); }).forEach(function (o) {
        var d = addDays(wk, diff(from, o.day)); if (absOn(e.id, d)) return;
        madeOff.push({ employee_id: e.id, day: d, note: o.note, created_by: me() });
      });
    });
    var n = made.length + madeOff.length;
    if (!n) { flash('No hay nada que copiar: o la semana anterior está vacía o las personas ya tienen turnos esta semana.', 'error'); return; }
    var what = made.length + (made.length === 1 ? ' turno' : ' turnos') + (madeOff.length ? ' y ' + madeOff.length + (madeOff.length === 1 ? ' día libre' : ' días libres') : '');
    if (!confirm('Se copian ' + what + ' de la semana anterior' + (H.tArea ? ' (solo ' + AREAS[H.tArea] + ')' : '') + ' (solo a quien no tiene turnos esta semana y no está ausente). Quedan como borrador hasta que los envíes. ¿Seguir?')) return;
    (made.length ? api('hr_shifts', { method: 'POST', body: made, prefer: 'return=minimal' }) : Promise.resolve())
      .then(function () { return madeOff.length ? api('hr_days_off?on_conflict=employee_id,day', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: madeOff }) : null; })
      .then(function () { return reload(what + ' copiados.'); }).catch(fail);
  }

  // ─── Vacaciones y ausencias ─────────────────────────────────────────
  function vAus(b) {
    var m = H.month || (H.month = monthOf(today())), E = activeEmps(m + '-15'), y = today().slice(0, 4), n = monthDays(m), days = [], i;
    for (i = 1; i <= n; i++) days.push(m + '-' + ('0' + i).slice(-2));
    var list = H.abs.filter(function (a) { return a.ends_on >= today() || a.starts_on.slice(0, 4) === y; }).sort(function (a, c) { return a.starts_on < c.starts_on ? -1 : 1; });
    b.innerHTML = '<div class="ad-bar hr-bar"><button class="ad-btn is-small is-ghost" data-hr="mo" data-n="-1" type="button">←</button><b class="hr-wk">' + esc(monthLabel(m)) + '</b><button class="ad-btn is-small is-ghost" data-hr="mo" data-n="1" type="button">→</button><span class="sk-sp"></span>' + addBtn('abs-add', '+ Añadir ausencia') + (!can('hr_edit') && mineEmp() ? '<button type="button" class="ad-btn is-small" data-hr="abs-req">Solicitar ausencia</button>' : '') + '</div>' +
      '<div class="ad-table-wrap"><table class="ad-table hr-cal"><thead><tr><th></th>' + days.map(function (d) { var w = dow(d); return '<th class="' + (w > 5 ? 'is-we' : '') + (H.hol.some(function (h) { return h.day === d; }) ? ' is-hol' : '') + '">' + (+d.slice(8)) + '<br><small>' + DN[w - 1].charAt(0) + '</small></th>'; }).join('') + '</tr></thead><tbody>' +
      E.map(function (e) { return '<tr><th class="hr-who">' + dot(e) + esc(e.first_name) + '</th>' + days.map(function (d) { var a = absOn(e.id, d); return '<td class="hr-d' + (dow(d) > 5 ? ' is-we' : '') + '"' + (a ? ' style="background:' + AUC[a.kind] + (a.status === 'pendiente' ? ';opacity:.5' : '') + '" title="' + esc(AUS[a.kind]) + '"' : '') + '></td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table></div><div class="hr-legend">' + Object.keys(AUS).map(function (k) { return '<span><i style="background:' + AUC[k] + '"></i>' + AUS[k] + '</span>'; }).join('') + '</div>' +
      '<div class="st-card"><h3>Vacaciones de ' + y + '</h3><div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Persona</th><th>Cogidas</th><th>Generadas</th><th>Quedan</th><th>Bajas médicas</th></tr></thead><tbody>' + activeEmps().map(function (e) {
        var u = absDaysIn(e.id, 'vacaciones', y), d = vacYear(e, y), pend = H.abs.filter(function (a) { return a.employee_id === e.id && a.kind === 'vacaciones' && a.status === 'pendiente'; }).length;
        return '<tr><td>' + dot(e) + esc(ename(e)) + '</td><td>' + u + ' días</td><td>' + dec(d, 1).replace(',0', '') + ' días</td><td class="' + (d - u < 0 ? 'hr-over' : '') + '"><b>' + dec(d - u, 1).replace(',0', '') + '</b>' + (pend ? ' <small>(+' + pend + ' pendiente)</small>' : '') + '</td><td>' + absDaysIn(e.id, 'baja', y) + ' días</td></tr>';
      }).join('') + '</tbody></table></div></div>' +
      '<div class="st-card"><h3>Ausencias y vacaciones</h3>' + (list.length ? '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Persona</th><th>Tipo</th><th>Del</th><th>Al</th><th>Días</th><th>Estado</th><th></th></tr></thead><tbody>' + list.map(function (a) {
        var e = byId(H.emp, a.employee_id); return '<tr><td>' + dot(e) + esc(ename(e)) + '</td><td>' + esc(AUS[a.kind]) + (a.note ? '<br><small>' + esc(a.note) + '</small>' : '') + '</td><td class="nowrap">' + fmtDY(a.starts_on) + '</td><td class="nowrap">' + fmtDY(a.ends_on) + '</td><td>' + inclusiveDays(a.starts_on, a.ends_on) + '</td><td>' + tag(a.status === 'aprobada' ? 'Aprobada' : a.status === 'pendiente' ? 'Pendiente' : 'Rechazada', a.status === 'aprobada' ? 'ok' : a.status === 'pendiente' ? 'amb' : 'gry') + (a.status === 'pendiente' && vacOver(a) ? ' ' + tag('En negativo −' + dec(vacOver(a), 1).replace(',0', ''), 'red') : '') + '</td><td class="nowrap">' + (can('hr_edit') && a.status === 'pendiente' && canResolve(a) ? '<button class="ad-btn is-small" data-hr="abs-ok" data-id="' + a.id + '" type="button">Aprobar</button> <button class="ad-btn is-small is-ghost" data-hr="abs-no" data-id="' + a.id + '" type="button">Rechazar</button> ' : '') + (can('hr_edit') ? '<button class="ad-btn is-small is-ghost" data-hr="abs-edit" data-id="' + a.id + '" type="button">Editar</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<p class="ad-meta">No hay ausencias registradas.</p>') + '</div>' +
      '<div class="st-card"><h3>Festivos</h3><p class="ad-meta">Se usan para calcular las horas reales del año y el coste por hora (si no hay ninguno se estiman 14).</p>' + (H.hol.length ? '<p>' + H.hol.filter(function (h) { return h.day.slice(0, 4) === y; }).map(function (h) { return '<span class="hr-tag gry">' + fmtDY(h.day).slice(0, 5) + ' ' + esc(h.name) + (can('hr_edit') ? ' <button class="ad-link" data-hr="hol-del" data-id="' + h.day + '" type="button" aria-label="Quitar festivo">×</button>' : '') + '</span> '; }).join('') + '</p>' : '') + addBtn('hol-add', '+ Añadir festivo', 'is-ghost') + '</div>';
  }
  // Nadie resuelve su propia solicitud (salvo quien ve a toda la plantilla): lo hace su responsable.
  function canResolve(a) { var m = mineEmp(); return can('hr_all') || !m || m.id !== a.employee_id; }
  // Avisa por email al responsable de la persona (función hr-absence-email; el destinatario lo decide el servidor).
  function sendAbs(id) {
    return api('hr_settings?select=key&limit=1').catch(function () { /* solo refresca la sesión */ }).then(function () {
      var ses = A.session() || {};
      return fetch(A.cfg.url + '/functions/v1/hr-absence-email', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: A.cfg.anonKey, Authorization: 'Bearer ' + ses.access_token }, body: JSON.stringify({ absence_id: id }) });
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return r.ok && d.ok ? d : null; }); }).catch(function () { return null; })
      .then(function (d) {
        if (d && d.sent) flash('Guardada. Se ha avisado por email a quien tiene que aprobarla.', 'ok');
        else if (d && d.reason === 'no_approver') flash('Guardada. No hay nadie por encima a quien avisar.', 'ok');
        else flash('Guardada, pero no se ha podido avisar por email: díselo a tu responsable.', 'error');
      });
  }
  function resolveAbs(id, status) {
    api('hr_absences?id=eq.' + id, { method: 'PATCH', body: { status: status }, prefer: 'return=minimal' }).then(function () { return reload(status === 'aprobada' ? 'Aprobada.' : 'Rechazada.'); }).catch(fail);
  }
  function openRequest() {
    var mine = mineEmp(); if (!mine) { flash('Tu cuenta no está enlazada a una ficha de Personal.', 'error'); return; }
    modal('<h2 class="ad-sub">Solicitar ausencia</h2><p class="ad-meta">Se avisa por email a tu responsable para que la apruebe o la rechace.</p><div class="ad-grid">' +
      '<label class="ad-field"><span>Tipo</span><select id="aKind">' + Object.keys(AUS).map(function (k) { return '<option value="' + k + '">' + AUS[k] + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Del</span><input id="aFrom" type="date" value="' + today() + '"></label><label class="ad-field"><span>Al</span><input id="aTo" type="date" value="' + today() + '"></label>' +
      '<label class="ad-field"><span>Nota (opcional)</span><input id="aNote"></label></div>' +
      '<div class="sk-act"><button type="button" class="ad-btn" data-save>Enviar solicitud</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div>', function (m) {
      var g = function (k) { return m.querySelector('#' + k).value; };
      m.querySelector('[data-save]').addEventListener('click', function () {
        if (!g('aFrom') || !g('aTo') || g('aTo') < g('aFrom')) { flash('Revisa las fechas.', 'error'); return; }
        var clash = H.abs.filter(function (x) { return x.employee_id === mine.id && x.status !== 'rechazada' && overlap(x.starts_on, x.ends_on, g('aFrom'), g('aTo')); });
        if (clash.length && !confirm('Ya tienes otra ausencia que coincide con esas fechas. ¿Pedirla igualmente?')) return;
        api('hr_absences', { method: 'POST', body: { employee_id: mine.id, kind: g('aKind'), starts_on: g('aFrom'), ends_on: g('aTo'), status: 'pendiente', note: g('aNote').trim(), created_by: me() }, prefer: 'return=representation' }).then(function (r) {
          m.remove(); var nid = r && r[0] && r[0].id;
          return reload().then(function () { return nid ? sendAbs(nid) : null; });
        }).catch(fail);
      });
    });
  }
  function openAbs(id) {
    var a = id ? byId(H.abs, id) : null, E = activeEmps();
    modal('<h2 class="ad-sub">' + (a ? 'Cambiar ausencia' : 'Nueva ausencia') + '</h2><div class="ad-grid"><label class="ad-field"><span>Persona</span><select id="aEmp">' + E.map(function (e) { return '<option value="' + e.id + '"' + (a && a.employee_id === e.id ? ' selected' : '') + '>' + esc(ename(e)) + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Tipo</span><select id="aKind">' + Object.keys(AUS).map(function (k) { return '<option value="' + k + '"' + (a && a.kind === k ? ' selected' : '') + '>' + AUS[k] + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Del</span><input id="aFrom" type="date" value="' + (a ? a.starts_on : today()) + '"></label><label class="ad-field"><span>Al</span><input id="aTo" type="date" value="' + (a ? a.ends_on : today()) + '"></label>' +
      '<label class="ad-field"><span>Estado</span><select id="aSt"><option value="aprobada"' + (a && a.status === 'aprobada' || !a ? ' selected' : '') + '>Aprobada</option><option value="pendiente"' + (a && a.status === 'pendiente' ? ' selected' : '') + '>Pendiente</option><option value="rechazada"' + (a && a.status === 'rechazada' ? ' selected' : '') + '>Rechazada</option></select></label><label class="ad-field"><span>Nota</span><input id="aNote" value="' + esc(a ? a.note : '') + '"></label></div>' +
      '<div class="sk-act"><button type="button" class="ad-btn" data-save>Guardar</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button>' + (a ? '<button type="button" class="ad-btn is-danger" data-del>Borrar</button>' : '') + '</div>', function (m) {
      var g = function (k) { return m.querySelector('#' + k).value; };
      if (a) m.querySelector('[data-del]').addEventListener('click', function () { if (confirm('¿Borrar esta ausencia?')) api('hr_absences?id=eq.' + a.id, { method: 'DELETE', prefer: 'return=minimal' }).then(function () { m.remove(); return reload('Borrada.'); }).catch(fail); });
      m.querySelector('[data-save]').addEventListener('click', function () {
        if (!g('aFrom') || !g('aTo') || g('aTo') < g('aFrom')) { flash('Revisa las fechas.', 'error'); return; }
        var clash = H.abs.filter(function (x) { return x.employee_id === g('aEmp') && x.id !== (a && a.id) && x.status !== 'rechazada' && overlap(x.starts_on, x.ends_on, g('aFrom'), g('aTo')); });
        var sh = H.shifts.filter(function (x) { return x.employee_id === g('aEmp') && x.day >= g('aFrom') && x.day <= g('aTo'); }), w = [];
        if (clash.length) w.push('Ya tiene otra ausencia que coincide con esas fechas.'); if (sh.length) w.push((sh.length === 1 ? 'Tiene 1 turno puesto en esos días: habrá que cambiarlo.' : 'Tiene ' + sh.length + ' turnos puestos en esos días: habrá que cambiarlos.'));
        if (w.length && !confirm('Atención:\n\n• ' + w.join('\n• ') + '\n\n¿Guardar igualmente?')) return;
        var body = { employee_id: g('aEmp'), kind: g('aKind'), starts_on: g('aFrom'), ends_on: g('aTo'), status: g('aSt'), note: g('aNote').trim() };
        (a ? api('hr_absences?id=eq.' + a.id, { method: 'PATCH', body: body, prefer: 'return=minimal' }) : api('hr_absences', { method: 'POST', body: Object.assign({ created_by: me() }, body), prefer: 'return=representation' })).then(function (r) {
          m.remove(); var nid = !a && body.status === 'pendiente' && r && r[0] && r[0].id;
          return reload().then(function () { return nid ? sendAbs(nid) : null; });
        }).catch(fail);
      });
    });
  }

  // ─── Fichajes ───────────────────────────────────────────────────────
  function vFic(b) {
    var t = today(), R = H.pr || { from: addDays(t, -7), to: t }, w = worked(), E = H.emp.filter(function (e) { return !H.fEmp || e.id === H.fEmp; }), rows = [], tot = {}, d;
    E.forEach(function (e) { var W = w[e.id] || {}; Object.keys(W).forEach(function (day) { if (day >= R.from && day <= R.to) { rows.push({ e: e, day: day, w: W[day] }); tot[e.id] = (tot[e.id] || 0) + W[day].min; } }); });
    rows.sort(function (a, c) { return a.day < c.day ? 1 : a.day > c.day ? -1 : ename(a.e) < ename(c.e) ? -1 : 1; });
    b.innerHTML = '<div class="ad-bar hr-bar"><label class="hr-f">Del <input type="date" id="fFrom" value="' + R.from + '"></label><label class="hr-f">al <input type="date" id="fTo" value="' + R.to + '"></label><select id="fEmpSel" aria-label="Persona"><option value="">Toda la plantilla</option>' + H.emp.map(function (e) { return '<option value="' + e.id + '"' + (H.fEmp === e.id ? ' selected' : '') + '>' + esc(ename(e)) + '</option>'; }).join('') + '</select><span class="sk-sp"></span>' +
      addBtn('punch-add', '+ Corregir / añadir fichaje') + '<button class="ad-btn is-small is-ghost" data-hr="fic-csv" type="button">Descargar registro (CSV)</button></div>' +
      (rows.length ? '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Día</th><th>Persona</th><th>Fichajes</th><th>Horas</th><th>Turno</th><th></th></tr></thead><tbody>' + rows.map(function (r) {
        var sh = H.shifts.filter(function (s) { return s.employee_id === r.e.id && s.day === r.day; }), pl = sh.reduce(function (n, s) { return n + shiftMin(s); }, 0), df = r.w.min - pl;
        return '<tr><td class="nowrap">' + fmtD(r.day) + '</td><td>' + dot(r.e) + esc(ename(r.e)) + '</td><td>' + r.w.sess.map(function (s) {
          return '<span class="hr-sess' + (s.live ? ' is-live' : '') + '">' + (s.i ? hm(s.i.at) + (s.i.source === 'manual' ? '*' : '') : '?') + ' → ' + (s.o ? hm(s.o.at) + (s.o.source === 'manual' ? '*' : '') : (s.live ? 'dentro' : '?')) + (can('hr_edit') ? ' <button class="ad-link" data-hr="punch-void" data-ids="' + [s.i && s.i.id, s.o && s.o.id].filter(Boolean).join(',') + '" type="button" title="Anular este fichaje">anular</button>' : '') + '</span>';
        }).join('<br>') + (r.w.issues.length ? '<br>' + r.w.issues.map(function (x) { return tag(x, 'red'); }).join(' ') : '') + '</td><td class="nowrap"><b>' + hrs(r.w.min) + '</b></td><td class="nowrap">' + (sh.length ? sh.map(function (s) { return mins(s.start_min) + '–' + mins(s.end_min); }).join('<br>') + '<br><small class="' + (Math.abs(df) > 20 && !r.w.sess.some(function (s) { return s.live; }) ? 'hr-over' : '') + '">' + (df >= 0 ? '+' : '') + hrs(df) + '</small>' : '<span class="ad-meta">sin turno</span>') + '</td><td>' + (r.w.manual ? tag('Corregido', 'amb') : '') + '</td></tr>';
      }).join('') + '</tbody></table></div><p class="ad-meta hr-note">* fichaje puesto a mano. Los fichajes no se borran: se anulan con un motivo y queda constancia. Total del periodo: ' + E.filter(function (e) { return tot[e.id]; }).map(function (e) { return esc(e.first_name) + ' ' + hrs(tot[e.id]); }).join(' · ') + '</p>' : none('No hay fichajes en estas fechas.')) +
      kioskCard();
    var f = function () { var a = b.querySelector('#fFrom').value, c = b.querySelector('#fTo').value; if (a && c && a <= c) fetchPunches(a, c).then(render).catch(fail); };
    b.querySelector('#fFrom').addEventListener('change', f); b.querySelector('#fTo').addEventListener('change', f);
    b.querySelector('#fEmpSel').addEventListener('change', function (e) { H.fEmp = e.target.value; render(); });
  }
  function kioskUrl() { return H.sec.kiosk_key ? location.origin + '/fichar/?k=' + H.sec.kiosk_key : ''; }
  function kioskCard() {
    var isA = A.isAdmin && A.isAdmin(), ips = Array.isArray(H.set.allowed_ips) ? H.set.allowed_ips : [];
    if (!isA) return '<div class="st-card"><h3>Dispositivo para fichar</h3><p class="ad-meta">El enlace del dispositivo de fichaje lo gestiona un administrador desde esta misma pantalla.</p></div>';
    return '<div class="st-card"><h3>Dispositivo para fichar</h3>' + (H.sec.kiosk_key ? '<p class="ad-meta">Abre este enlace una vez en la tablet o el móvil del local y déjalo guardado. Cada persona ficha con su nombre y su PIN. Quien no tenga el enlace no puede fichar.</p><p><input class="hr-url" readonly value="' + esc(kioskUrl()) + '" onclick="this.select()" aria-label="Enlace del dispositivo"></p><div class="sk-act"><button class="ad-btn is-small" data-hr="k-copy" type="button">Copiar enlace</button><a class="ad-btn is-small is-ghost" href="' + esc(kioskUrl()) + '" target="_blank" rel="noopener">Abrir</a><button class="ad-btn is-small is-danger" data-hr="k-new" type="button">Cambiar clave (anula el enlace actual)</button></div>' :
      '<p class="ad-meta">Aún no hay dispositivo de fichaje. Al activarlo se crea un enlace privado para la tablet del local.</p><div class="sk-act"><button class="ad-btn" data-hr="k-new" type="button">Activar fichaje</button></div>') +
      '<h3 class="hr-h3">Solo desde el wifi del local (opcional)</h3><p class="ad-meta">Si pones aquí la IP pública del local, fuera de esa red no se podrá fichar aunque tengan el enlace y el PIN. Varias IP, separadas por comas. Vacío = desde cualquier sitio.</p><p><input id="kIps" class="hr-url" value="' + esc(ips.join(', ')) + '" placeholder="p. ej. 88.12.34.56" aria-label="IP permitidas"> <button class="ad-btn is-small is-ghost" data-hr="k-ips" type="button">Guardar</button></p></div>';
  }
  function openPunch() {
    var E = activeEmps();
    modal('<h2 class="ad-sub">Añadir fichaje a mano</h2><p class="ad-meta">Para cuando alguien olvida fichar. Queda marcado como corregido, con tu nombre y el motivo.</p><div class="ad-grid"><label class="ad-field"><span>Persona</span><select id="pEmp">' + E.map(function (e) { return '<option value="' + e.id + '">' + esc(ename(e)) + '</option>'; }).join('') + '</select></label><label class="ad-field"><span>Tipo</span><select id="pKind"><option value="in">Entrada</option><option value="out">Salida</option></select></label>' +
      '<label class="ad-field"><span>Día</span><input id="pDay" type="date" value="' + today() + '"></label><label class="ad-field"><span>Hora</span><input id="pTime" type="time"></label><label class="ad-field full"><span>Motivo (obligatorio)</span><input id="pWhy" placeholder="p. ej. Olvidó fichar la salida"></label></div>' +
      '<div class="sk-act"><button type="button" class="ad-btn" data-save>Añadir</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div>', function (m) {
      var g = function (k) { return m.querySelector('#' + k).value; };
      m.querySelector('[data-save]').addEventListener('click', function () {
        if (!g('pDay') || !g('pTime') || !g('pWhy').trim()) { flash('Faltan el día, la hora o el motivo.', 'error'); return; }
        api('hr_punches', { method: 'POST', prefer: 'return=minimal', body: { employee_id: g('pEmp'), kind: g('pKind'), at: A.madridToISO(g('pDay') + 'T' + g('pTime')), source: 'manual', note: g('pWhy').trim(), created_by: me() } }).then(function () { m.remove(); return fetchPunches(H.pr.from, H.pr.to).then(function () { render(); flash('Fichaje añadido.', 'ok'); }); }).catch(fail);
      });
    });
  }
  function voidPunches(ids) {
    A.ui.ask('Anular fichaje', '', { label: 'Motivo de la anulación', text: 'Los fichajes no se borran: quedan anulados y consta quién y por qué.', textarea: true, ok: 'Anular' }).then(function (why) {
    if (!why) return;
    return Promise.all(ids.map(function (id) { return api('hr_punches?id=eq.' + id, { method: 'PATCH', body: { voided: true, void_reason: why }, prefer: 'return=minimal' }); })).then(function () { return fetchPunches(H.pr.from, H.pr.to).then(function () { render(); flash('Fichaje anulado.', 'ok'); }); }).catch(fail);
    });
  }
  function csvFic() {
    var R = H.pr, w = worked(), rows = [['Persona', 'Fecha', 'Entradas', 'Salidas', 'Horas trabajadas', 'Corregido a mano', 'Incidencias']];
    H.emp.filter(function (e) { return !H.fEmp || e.id === H.fEmp; }).forEach(function (e) {
      var W = w[e.id] || {}; Object.keys(W).sort().forEach(function (d) { if (d < R.from || d > R.to) return; var x = W[d];
        rows.push([ename(e), fmtDY(d), x.sess.map(function (s) { return s.i ? hm(s.i.at) : ''; }).join(' / '), x.sess.map(function (s) { return s.o ? hm(s.o.at) : ''; }).join(' / '), dec(x.min / 60, 2), x.manual ? 'Sí' : 'No', x.issues.join('; ')]); });
    });
    csv('registro-jornada', rows);
  }

  // ─── Coste de personal ──────────────────────────────────────────────
  function vCos(b) {
    logAccess('sueldos');
    var m = H.cmonth || (H.cmonth = (function () { var p = H.pay[0]; return p ? monthOf(p.period_start) : monthAdd(monthOf(today()), -1); })()), mc = monthCost(m), all = can('hr_all'), sl = all ? monthSales(m) : null, E = activeEmps(m + '-15');
    var hoursOf = function (id) { var W = worked()[id] || {}, n = 0, any = false; Object.keys(W).forEach(function (d) { if (monthOf(d) === m) { n += W[d].min; any = true; } }); return any ? n : null; };
    var trend = []; for (var i = 5; i >= 0; i--) { var mm = monthAdd(m, -i), c = monthCost(mm), s = monthSales(mm); trend.push({ m: mm, c: c, s: s }); }
    var mx = Math.max.apply(null, trend.map(function (x) { return x.c.c; }).concat([1]));
    b.innerHTML = '<div class="ad-bar hr-bar"><button class="ad-btn is-small is-ghost" data-hr="cm" data-n="-1" type="button">←</button><b class="hr-wk">' + esc(monthLabel(m)) + '</b><button class="ad-btn is-small is-ghost" data-hr="cm" data-n="1" type="button">→</button><span class="sk-sp"></span>' + (all ? '<button class="ad-btn is-small" data-hr="imp" type="button">Importar nóminas (Excel)</button>' : '') + '</div>' +
      '<div class="sk-kpis st-kpis">' + kpi(all ? 'Coste de personal' : 'Coste de tu equipo', mc.none ? '—' : eur0(mc.c), mc.est ? 'estimado con los sueldos' : 'según nóminas importadas', mc.est ? 'sk-k-amb' : '') + (!all ? '' : kpi('Ventas netas del mes', sl ? eur0(sl) : '—', '<button class="ad-link" data-hr="ms-edit" type="button">' + (sl ? 'Cambiar' : 'Introducir') + '</button>') +
      kpi('Personal sobre ventas', sl && !mc.none ? pct(mc.c / sl) : '—', 'objetivo ' + targetPct() + ' % · <button class="ad-link" data-hr="tg-edit" type="button">cambiar</button>', sl && !mc.none ? (mc.c / sl * 100 > targetPct() ? 'sk-k-red' : 'sk-k-grn') : '') +
      kpi('Margen que consume', sl && !mc.none ? eur0(sl - mc.c) : '—', 'ventas menos personal')) + '</div>' +
      (!all ? '<p class="sk-note">Aquí ves el coste de tu equipo. El % sobre ventas de todo el negocio lo ve quien tiene acceso a toda la plantilla.</p>' : sl && !mc.none ? '<p class="sk-note">' + (mc.c / sl * 100 > targetPct() ? 'El personal se lleva el ' + pct(mc.c / sl) + ' de las ventas, ' + dec(mc.c / sl * 100 - targetPct(), 1) + ' puntos por encima del objetivo: son ' + eur0(Math.round(mc.c - sl * targetPct() / 100)) + ' de más este mes.' : 'El personal está dentro del objetivo (' + pct(mc.c / sl) + ' de las ventas).') + (mc.est ? ' Es una estimación: importa la nómina del mes para el dato real.' : '') + '</p>' : '<p class="sk-note">Introduce las ventas netas (sin IVA) del mes para ver qué parte se lleva el personal.' + (mc.est ? ' Importa también la nómina del mes para tener el coste real.' : '') + '</p>') +
      '<div class="st-card"><h3>Por persona</h3>' + ((mc.rows.length || E.length) ? '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Persona</th><th>Bruto</th><th>Líquido</th><th>Coste empresa</th><th>Horas fichadas</th><th>Coste/hora real</th><th>Coste/hora (sueldo)</th></tr></thead><tbody>' + (mc.rows.length ? mc.rows.map(function (p) {
        var e = byId(H.emp, p.employee_id), h = e ? hoursOf(e.id) : null, ch = e ? costHour(e.id, m + '-15') : null;
        return '<tr><td>' + (e ? dot(e) + esc(ename(e)) : esc(p.worker_name) + ' ' + tag('Sin ficha', 'amb')) + '</td><td>' + eur(p.gross_cents) + '</td><td>' + eur(p.net_cents) + '</td><td><b>' + eur(p.employer_cost_cents) + '</b></td><td>' + (h ? hrs(h) : '—') + '</td><td>' + (h ? dec(p.employer_cost_cents / 100 / (h / 60), 2) + ' €/h' : '—') + '</td><td>' + (ch ? dec(ch.perHour / 100, 2) + ' €/h' : '—') + '</td></tr>';
      }).join('') + '<tr class="hr-tot"><td>Total</td><td>' + eur(sumP(mc.rows, 'gross_cents')) + '</td><td>' + eur(sumP(mc.rows, 'net_cents')) + '</td><td><b>' + eur(mc.c) + '</b></td><td></td><td></td><td></td></tr>' :
        E.map(function (e) { var ch = costHour(e.id, m + '-15'), t = termsAt(e.id, m + '-15'); return '<tr><td>' + dot(e) + esc(ename(e)) + '</td><td>' + (t ? eur(Math.round(t.gross_year_cents / 12)) : '—') + '</td><td>—</td><td>' + (t ? eur(Math.round(employerYear(t) / 12)) : '—') + '</td><td>' + (hoursOf(e.id) ? hrs(hoursOf(e.id)) : '—') + '</td><td>—</td><td>' + (ch ? dec(ch.perHour / 100, 2) + ' €/h' : '—') + '</td></tr>'; }).join('')) + '</tbody></table></div>' : '<p class="ad-meta">Aún no hay sueldos ni nóminas.</p>') + '</div>' +
      (!all ? '' : '<div class="st-card"><h3>Últimos 6 meses</h3><div class="hr-trend">' + trend.map(function (x) {
        var p = x.s && !x.c.none ? x.c.c / x.s * 100 : null;
        return '<div class="hr-tr' + (x.m === m ? ' is-on' : '') + '"><span class="hr-bar-c" style="height:' + Math.round(x.c.c / mx * 90) + 'px" title="' + eur0(x.c.c) + '"></span><b>' + (p == null ? '—' : dec(p, 1) + ' %') + '</b><small>' + MN[+x.m.slice(5, 7) - 1] + (x.c.est && !x.c.none ? ' (est.)' : '') + '</small></div>';
      }).join('') + '</div></div>') +
      '<p class="ad-meta hr-note">Coste por hora real = coste de empresa de la nómina ÷ horas fichadas del mes. Coste por hora (sueldo) = coste anual con Seguridad Social ÷ horas reales al año (descontadas vacaciones y festivos).</p>';
  }
  function editMonthSales() {
    var m = H.cmonth, cur = monthSales(m);
    A.ui.ask('Ventas de ' + monthLabel(m), cur ? (cur / 100).toString().replace('.', ',') : '', { label: 'Ventas netas (sin IVA), en €', decimal: true }).then(function (v) {
      if (v == null) return; var c = toCents(v); if (!(c >= 0)) { flash('Indica un importe válido.', 'error'); return; }
      return api('hr_month_sales?on_conflict=month', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: { month: m + '-01', sales_cents: c, updated_at: new Date().toISOString() } }).then(function () { return reload('Ventas guardadas.'); });
    }).catch(fail);
  }
  function editOtFactor() {
    A.ui.ask('Recargo de las horas extra', String(otFactor()).replace('.', ','), { label: 'Recargo', text: '1 = se pagan igual que la hora normal (mínimo legal); 1,25 = un 25 % más.', decimal: true }).then(function (v) {
      if (v == null) return; var n = tonum(v); if (!(n >= 1 && n <= 3)) { flash('Indica un número entre 1 y 3.', 'error'); return; }
      return api('hr_settings?on_conflict=key', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: { key: 'overtime_factor', value: n } }).then(function () { return reload('Recargo guardado.'); });
    }).catch(fail);
  }
  function editTarget() {
    A.ui.ask('Objetivo de personal sobre ventas', String(targetPct()), { label: 'Porcentaje (%)', decimal: true }).then(function (v) {
      if (v == null) return; var n = tonum(v); if (!(n > 0 && n < 100)) { flash('Indica un porcentaje entre 0 y 100.', 'error'); return; }
      return api('hr_settings?on_conflict=key', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: { key: 'labor_target_pct', value: n } }).then(function () { return reload('Objetivo guardado.'); });
    }).catch(fail);
  }

  // ─── Importar nóminas (Excel de la gestoría) ────────────────────────
  function parsePayroll(aoa) {
    var hi = -1, col = {}, r, c;
    for (r = 0; r < Math.min(aoa.length, 40) && hi < 0; r++) {
      var cells = aoa[r].map(norm);
      if (cells.some(function (x) { return x === 'trabajador' || x === 'nombre'; }) && cells.some(function (x) { return x.indexOf('coste') === 0 || x === 'bruto'; })) {
        hi = r; cells.forEach(function (x, i) {
          if ((x === 'trabajador' || x === 'nombre') && col.name == null) col.name = i; else if (/^(n i f|nif|dni|nif nie)$/.test(x)) col.nif = i; else if (x === 'bruto') col.gross = i; else if (x === 'liquido' || x === 'neto') col.net = i;
          else if (x.indexOf('coste') === 0) col.cost = i; else if (/tc1/.test(x)) col.ss = i; else if (/^irpf/.test(x)) col.irpf = i; else if (x.indexOf('tipo') === 0) col.kind = i;
        });
      }
    }
    if (hi < 0 || col.name == null || col.cost == null) return { error: 'No encuentro las columnas TRABAJADOR y COSTE EMPRESA. ¿Es el listado de coste de personal de la gestoría?' };
    var txt = aoa.slice(0, hi).map(function (x) { return x.join(' '); }).join(' | '), per = txt.match(/(\d{2})\/(\d{2})\/(\d{4})\s*(?:AL|A|-)\s*(\d{2})\/(\d{2})\/(\d{4})/i), kind = /extra/i.test(txt) ? 'extra' : 'mensual';
    if (!per) return { error: 'No encuentro el periodo («DEL 01/11/2026 AL 30/11/2026») sobre la tabla.' };
    var company = ''; aoa.slice(0, hi).some(function (x) { var s = x.join(' ').trim(); if (/^\d{3,6}\s*-\s*\S/.test(s)) { company = s; return true; } return false; });
    var rows = [];
    for (r = hi + 1; r < aoa.length; r++) {
      var nm = String(aoa[r][col.name] == null ? '' : aoa[r][col.name]).trim(); if (!nm) { if (rows.length) break; else continue; }
      rows.push({ worker_name: nm, nif: col.nif != null ? String(aoa[r][col.nif] || '').trim().toUpperCase() : '', gross_cents: toCents(aoa[r][col.gross]), net_cents: toCents(aoa[r][col.net]), employer_cost_cents: toCents(aoa[r][col.cost]), ss_company_cents: col.ss != null ? toCents(aoa[r][col.ss]) : 0, irpf_cents: col.irpf != null ? Math.abs(toCents(aoa[r][col.irpf])) : 0 });
    }
    if (!rows.length) return { error: 'La tabla no tiene filas de trabajadores.' };
    return { start: per[3] + '-' + per[2] + '-' + per[1], end: per[6] + '-' + per[5] + '-' + per[4], kind: kind, company: company, rows: rows };
  }
  function matchEmp(row) {
    var nif = row.nif && H.emp.filter(function (e) { return H.priv[e.id] && H.priv[e.id].nif && H.priv[e.id].nif.toUpperCase() === row.nif; })[0]; if (nif) return nif;
    var parts = row.worker_name.split(','), full = parts.length > 1 ? parts[1] + ' ' + parts[0] : row.worker_name, key = norm(full).split(' ').sort().join(' ');
    return H.emp.filter(function (e) { return norm(ename(e)).split(' ').sort().join(' ') === key; })[0] || null;
  }
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    return new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = '/admin/vendor/xlsx.full.min.js?v=1'; s.onload = ok; s.onerror = function () { ko(new Error('No se ha podido cargar el lector de Excel.')); }; document.head.appendChild(s); });
  }
  function startImport() {
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.xls,.xlsx,.csv'; inp.style.display = 'none'; document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var f = inp.files[0]; inp.remove(); if (!f) return;
      loadXlsx().then(function () { return f.arrayBuffer(); }).then(function (buf) {
        var wb = window.XLSX.read(buf, { type: 'array' }), ws = wb.Sheets[wb.SheetNames[0]], aoa = window.XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
        previewImport(parsePayroll(aoa), f.name);
      }).catch(function (e) { flash('No se ha podido leer el archivo: ' + e.message, 'error'); });
    });
    inp.click();
  }
  function previewImport(P, fname) {
    if (P.error) { flash(P.error, 'error'); return; }
    var rows = P.rows.map(function (r) { r.emp = matchEmp(r); return r; }), exists = H.pay.filter(function (p) { return p.period_start === P.start && p.kind === P.kind; }).length;
    modal('<h2 class="ad-sub">Importar nóminas · ' + esc(monthLabel(monthOf(P.start))) + (P.kind === 'extra' ? ' (paga extra)' : '') + '</h2><p class="ad-meta">' + esc(P.company || '') + ' · del ' + fmtDY(P.start) + ' al ' + fmtDY(P.end) + ' · ' + rows.length + ' personas</p>' + (exists ? '<p class="sk-note">Ya hay nóminas de este periodo: se actualizan con las de este archivo.</p>' : '') +
      '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Trabajador</th><th>Bruto</th><th>Líquido</th><th>Coste empresa</th><th>Ficha</th></tr></thead><tbody>' + rows.map(function (r) {
        return '<tr><td>' + esc(r.worker_name) + '</td><td>' + eur(r.gross_cents) + '</td><td>' + eur(r.net_cents) + '</td><td><b>' + eur(r.employer_cost_cents) + '</b></td><td>' + (r.emp ? tag(ename(r.emp), 'ok') : tag('Sin ficha', 'amb')) + '</td></tr>';
      }).join('') + '<tr class="hr-tot"><td>Total</td><td>' + eur(sumP(rows, 'gross_cents')) + '</td><td>' + eur(sumP(rows, 'net_cents')) + '</td><td><b>' + eur(sumP(rows, 'employer_cost_cents')) + '</b></td><td></td></tr></tbody></table></div>' +
      (rows.some(function (r) { return !r.emp; }) && can('hr_edit') ? '<label class="hr-chk"><input type="checkbox" id="impNew" checked> Crear la ficha de quien aún no la tiene</label>' : '') +
      (A.hrExt && A.hrExt.payslipsFrom ? '<div class="st-card"><label class="ad-field"><span>PDF con las nóminas de ' + esc(monthLabel(monthOf(P.start))) + ' (opcional)</span><input type="file" id="impPdf" accept="application/pdf"></label><p class="ad-meta">Si lo subes aquí, se reparte una nómina a cada persona (lo compruebas antes de publicar), la ve en su portal de ROCE Crew y recibe un email: «Ya tienes disponible tu nómina de ' + esc(monthLabel(monthOf(P.start))) + '». El PDF original se borra al publicar.</p></div>' : '') +
      '<p class="ad-meta">Se guarda en la base de datos solo lo necesario para el coste. Queda registrado quién importa y cuándo.</p><div class="sk-act"><button type="button" class="ad-btn" data-save>Importar</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div>', function (m) {
      m.querySelector('[data-save]').addEventListener('click', function () {
        var btn = m.querySelector('[data-save]'); btn.disabled = true; var mk = m.querySelector('#impNew') && m.querySelector('#impNew').checked, pdf = m.querySelector('#impPdf') && m.querySelector('#impPdf').files[0];
        if (pdf && ((pdf.type && pdf.type !== 'application/pdf') || pdf.size > 40 * 1024 * 1024)) { btn.disabled = false; flash(pdf.size > 40 * 1024 * 1024 ? 'El PDF de nóminas pasa de 40 MB.' : 'Las nóminas tienen que ser un PDF.', 'error'); return; }
        var fresh = rows.filter(function (r) { return !r.emp; }), make = mk ? api('hr_employees', { method: 'POST', prefer: 'return=representation', body: fresh.map(function (r) { var p = r.worker_name.split(','), ln = (p[0] || '').trim(), fn = (p[1] || '').trim() || ln; return { first_name: titleCase(fn), last_name: p[1] ? titleCase(ln) : '', started_on: P.start, color: '#' + ('00000' + Math.floor(Math.random() * 0xcccccc).toString(16)).slice(-6) }; }) }).then(function (res) { fresh.forEach(function (r, i) { r.emp = res[i]; }); }) : Promise.resolve();
        (fresh.length ? make : Promise.resolve()).then(function () {
          return api('hr_payroll?on_conflict=period_start,kind,nif,worker_name', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: rows.map(function (r) { return { period_start: P.start, period_end: P.end, kind: P.kind, worker_name: r.worker_name, nif: r.nif, employee_id: r.emp ? r.emp.id : null, gross_cents: r.gross_cents, net_cents: r.net_cents, employer_cost_cents: r.employer_cost_cents, ss_company_cents: r.ss_company_cents, irpf_cents: r.irpf_cents, company: P.company, source: fname, imported_by: me() }; }) });
        }).then(function () {
          m.remove(); H.cmonth = monthOf(P.start);
          if (pdf && can('hr_pay')) { A.hrExt.payslipsFrom(pdf, monthOf(P.start), P.kind === 'extra' ? 'extra' : 'mensual'); H.view = 'por'; }   // pasa al reparto de las nóminas por persona
          return reload('Costes importados: ' + rows.length + ' personas.' + (pdf ? ' Ahora se reparten las nóminas.' : ''));
        }).catch(function (x) { btn.disabled = false; fail(x); });
      });
    });
  }
  function titleCase(s) { return String(s).toLowerCase().replace(/(^|[\s.-])(\S)/g, function (a, b, c) { return b + c.toUpperCase(); }); }

  // ─── Eventos ────────────────────────────────────────────────────────
  root.addEventListener('click', function (e) {
    var v = e.target.closest('[data-hv]'); if (v) { H.view = v.dataset.hv; render(); return; }
    var x = e.target.closest('[data-hr]'); if (!x) return; var a = x.dataset.hr;
    if (a === 'unlock') { e.stopPropagation(); api('rpc/hr_unlock_pin', { method: 'POST', body: { p_employee: x.dataset.id } }).then(function () { return reload('PIN desbloqueado.'); }).catch(fail); }
    else if (a === 'emp-open') openEmp(x.dataset.id);
    else if (a === 'emp-add') openEmp(null);
    else if (a === 'wk') { H.week = +x.dataset.n === 0 ? monday(today()) : addDays(H.week, 7 * +x.dataset.n); render(); }
    else if (a === 'wk-copy') copyWeek();
    else if (a === 'print') window.print();
    else if (a === 'ot-factor') editOtFactor();
    else if (a === 'shift-edit') { e.stopPropagation(); openShift(x.dataset.id); }
    else if (a === 'shift-add') openShift(null, x.dataset.emp, x.dataset.day);
    else if (a === 'off-edit') { e.stopPropagation(); openOff(x.dataset.id); }
    else if (a === 'sched-send') sendSched();
    else if (a === 'mo') { H.month = monthAdd(H.month, +x.dataset.n); render(); }
    else if (a === 'abs-add') openAbs(null);
    else if (a === 'abs-edit') openAbs(x.dataset.id);
    else if (a === 'abs-req') openRequest();
    else if (a === 'abs-ok') { var ab = byId(H.abs, x.dataset.id), ov = ab ? vacOver(ab) : 0; if (ov && !confirm('Esta persona entraría en negativo: pide ' + dec(ov, 1).replace(',0', '') + (ov === 1 ? ' día' : ' días') + ' más de los que lleva generados.\n\n¿Aprobar igualmente?')) return; resolveAbs(x.dataset.id, 'aprobada'); }
    else if (a === 'abs-no') { if (confirm('¿Rechazar esta solicitud?')) resolveAbs(x.dataset.id, 'rechazada'); }
    else if (a === 'hol-add') {
      A.ui.form({ title: 'Añadir festivo', ok: 'Añadir', fields: [{ key: 'day', label: 'Día', type: 'date', value: today(), required: true }, { key: 'name', label: 'Nombre', placeholder: 'Navidad, San Vicente…' }] }).then(function (v) {
        if (!v) return;
        return api('hr_holidays?on_conflict=day', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: { day: v.day, name: v.name } }).then(function () { return reload('Festivo añadido.'); });
      }).catch(fail);
    }
    else if (a === 'hol-del') api('hr_holidays?day=eq.' + x.dataset.id, { method: 'DELETE', prefer: 'return=minimal' }).then(function () { return reload(); }).catch(fail);
    else if (a === 'punch-add') openPunch();
    else if (a === 'punch-void') voidPunches(x.dataset.ids.split(','));
    else if (a === 'fic-csv') csvFic();
    else if (a === 'cm') { H.cmonth = monthAdd(H.cmonth, +x.dataset.n); render(); }
    else if (a === 'imp') startImport();
    else if (a === 'ms-edit') editMonthSales();
    else if (a === 'tg-edit') editTarget();
    else if (a === 'k-copy') { var u = kioskUrl(); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { flash('Enlace copiado.', 'ok'); }).catch(function () { var i = root.querySelector('.hr-url'); if (i) { i.select(); flash('Selecciónalo y cópialo.', ''); } }); }
    else if (a === 'k-new') {
      if (H.sec.kiosk_key && !confirm('Se crea una clave nueva y el enlace actual deja de funcionar: tendrás que abrir el nuevo en el dispositivo del local. ¿Seguir?')) return;
      api('hr_secrets?on_conflict=key', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: { key: 'kiosk_key', value: randKey() } }).then(function () { return reload('Enlace de fichaje creado.'); }).catch(fail);
    } else if (a === 'k-ips') {
      var ips = (root.querySelector('#kIps').value || '').split(/[,\s]+/).map(function (s) { return s.trim(); }).filter(Boolean);
      if (ips.some(function (s) { return !/^[0-9a-fA-F:.]{3,45}$/.test(s); })) { flash('Alguna IP no parece válida.', 'error'); return; }
      api('hr_settings?on_conflict=key', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: { key: 'allowed_ips', value: ips } }).then(function () { return reload(ips.length ? 'Solo se podrá fichar desde ' + ips.join(', ') + '.' : 'Se puede fichar desde cualquier red.'); }).catch(fail);
    }
  });
  root.addEventListener('input', function (e) { if (e.target.id === 'hrQ') { H.q = e.target.value; var p = e.target.selectionStart; vEq(document.getElementById('hrBody')); var q = document.getElementById('hrQ'); q.focus(); q.setSelectionRange(p, p); } });
  root.addEventListener('change', function (e) { if (e.target.id === 'hrArea') { H.fArea = e.target.value; render(); } if (e.target.id === 'hrTArea') { H.tArea = e.target.value; render(); } if (e.target.id === 'hrOff') { H.showOff = e.target.checked; render(); } });
})();
