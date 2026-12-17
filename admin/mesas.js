// Panel · pestaña "Mesas": reservas de mesa del día, mapa de mesas, bloqueos y configuración.
// Usa las funciones del panel (window.ROCE_ADMIN) y la base de datos de Supabase (tablas dining_* y table_bookings).
(function () {
  'use strict';
  var A = window.ROCE_ADMIN;
  var root = document.getElementById('tabTables');
  if (!A || !root) return;
  var api = A.api, flash = A.flash, esc = A.esc, TZ = A.TZ;
  var can = function (k) { return A.can ? A.can(k) : true; };

  var ST = { pending: 'Pendiente de pago', confirmed: 'Confirmada', seated: 'En mesa', completed: 'Completada', cancelled: 'Anulada', no_show: 'No vino' };
  var SHAPE = { bench: [2.1, 2.3], square: [4.4, 4.4], rect: [6.2, 4.4], long: [10, 4.4], bar: [8, 3.2], sofa: [7, 5], round: [5.4, 5.4], balda: [7, 2.2] };

  // Elementos fijos del local (barras, cocina, escaleras, aseos, columnas…) en gris claro, solo para situarse.
  // Coordenadas en el mismo plano de referencia que las mesas (1660 × 1175).
  var CTX_ALTA = [
    { k: 'room', x0: 255, y0: 250, x1: 1500, y1: 740, l: 'Comedor', dash: 1 },
    { k: 'room', x0: 740, y0: 250, x1: 1015, y1: 400, l: 'Cocina' },
    { k: 'room', x0: 1045, y0: 455, x1: 1290, y1: 545, l: 'Barra', round: 1 },
    { k: 'room', x0: 630, y0: 545, x1: 830, y1: 670, l: 'Aseos' },
    { k: 'room', x0: 915, y0: 565, x1: 1100, y1: 640, l: 'Escalera', hatch: 1 },
    { k: 'room', x0: 255, y0: 735, x1: 470, y1: 800, l: 'Office' },
    { k: 'room', x0: 255, y0: 850, x1: 545, y1: 960, l: 'Almacén' },
    { k: 'room', x0: 15, y0: 185, x1: 225, y1: 720, l: 'Terraza cubierta', dash: 1 },
    { k: 'room', x0: 40, y0: 800, x1: 215, y1: 945, l: 'Sala privé', dash: 1 },
    { k: 'col', x: 448, y: 488, s: 30 }, { k: 'col', x: 710, y: 488, s: 30 }, { k: 'col', x: 1030, y: 488, s: 30 }
  ];
  var CTX = {
    baja: [
      { k: 'room', x0: 300, y0: 60, x1: 1510, y1: 470, l: 'Comedor', dash: 1 },
      { k: 'room', x0: 155, y0: 55, x1: 300, y1: 655, l: 'Cocina' },
      { k: 'room', x0: 310, y0: 110, x1: 500, y1: 345, l: 'Barra', round: 1 },
      { k: 'room', x0: 735, y0: 345, x1: 990, y1: 380, l: 'Barra público' },
      { k: 'room', x0: 735, y0: 425, x1: 850, y1: 465, l: 'Barra' },
      { k: 'room', x0: 1075, y0: 400, x1: 1255, y1: 470, l: 'Escalera', hatch: 1 },
      { k: 'room', x0: 1350, y0: 140, x1: 1500, y1: 300, l: 'Acceso' },
      { k: 'room', x0: 1360, y0: 330, x1: 1500, y1: 430, l: 'Salida emergencia' },
      { k: 'room', x0: 1375, y0: 440, x1: 1500, y1: 570, l: 'Bollería' },
      { k: 'room', x0: 465, y0: 440, x1: 590, y1: 620, l: 'Aseos' },
      { k: 'room', x0: 790, y0: 480, x1: 980, y1: 830, l: 'Patio', hatch: 1 },
      { k: 'col', x: 480, y: 340, s: 34 }, { k: 'col', x: 725, y: 335, s: 34 }, { k: 'col', x: 1000, y: 335, s: 34 }, { k: 'col', x: 1260, y: 335, s: 34 }
    ],
    alta: CTX_ALTA,
    prive: CTX_ALTA.filter(function (c) { return c.l === 'Terraza cubierta' || c.l === 'Sala privé' || c.l === 'Office' || c.l === 'Almacén'; })
  };

  // Elementos del local (barras, cocina, escaleras…): los guardados desde «Editar plano» o, si no hay, los de base.
  function ctxList(z) {
    if (S.edit && S.edit.ctx && S.edit.ctx[z]) return S.edit.ctx[z];
    var sv = S.planCtx && S.planCtx[z]; if (Array.isArray(sv)) return sv;
    return (CTX[z] || []).map(function (c, i) { return Object.assign({ id: z + '-' + i }, c); });
  }
  function ctxMut(z) {
    if (!S.edit.ctx) S.edit.ctx = {};
    if (!S.edit.ctx[z]) S.edit.ctx[z] = JSON.parse(JSON.stringify(ctxList(z)));
    return S.edit.ctx[z];
  }
  var ZONE_NAME = { baja: 'Planta baja', alta: 'Planta alta', prive: 'Sala privé' };

  var S = { view: 'day', date: '', zone: 'baja', time: '', zones: [], tables: [], services: [], loadedCfg: false, bookings: [], blocks: [], closures: [], busy: false, join: false, sel: [], zoom: 1, px: 0, py: 0, justMoved: false, mode: 'list', dayF: 'all', dayS: 'all', week: [], drawer: null, joinTime: '', prescribers: [], notes: {}, waitlist: [], crm: [], crmQ: '', crmSort: 'last', crmType: '', crmMap: {}, loyalty: null, edit: null, planCtx: null };

  function today() { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); }
  function addDays(d, n) { var x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function hm(iso) { return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)); }
  function dayLabel(d) { return new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(d + 'T12:00:00Z')); }
  function eur(c) { return (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: c % 100 ? 2 : 0 }); }
  // Fecha del servicio + hora "HH:MM" → ISO. De madrugada (antes de las 06:00) es ya el día siguiente.
  function at(date, time) { var h = +time.slice(0, 2), d = h < 6 ? addDays(date, 1) : date; return A.madridToISO(d + 'T' + time); }
  function zoneName(id) { var z = S.zones.filter(function (x) { return x.id === id; })[0]; return z ? z.name_es : (ZONE_NAME[id] || id || ''); }
  function holds(b) { return b.status === 'confirmed' || b.status === 'seated' || (b.status === 'pending' && new Date(b.hold_until).getTime() > Date.now()); }
  function errText(e) {
    var m = String((e && e.message) || e);
    var map = { table_busy: 'Alguna de esas mesas ya está ocupada a esa hora.', reason_required: 'Para liberar la tarjeta hay que escribir el motivo de la excepción.', no_table: 'No hay mesa libre para ese grupo a esa hora en esa zona.', bad_data: 'Revisa los datos (nombre y personas).', email_required: 'Para pedir la fianza hace falta el email del cliente.', forbidden: 'No tienes permiso.', zone_not_found: 'Zona no válida.', not_editable: 'Esa reserva ya no se puede editar.', customer_blocked: 'Este cliente está bloqueado. Quita el bloqueo en Clientes si quieres reservarle.', amount_required: 'Pon el importe a cobrar.', service_not_found: 'Turno no válido.' };
    var k = Object.keys(map).filter(function (x) { return m.indexOf(x) !== -1; })[0];
    return k ? map[k] : m;
  }

  // ─── Carga ──────────────────────────────────────────────────────────
  function loadConfig(force) {
    if (S.loadedCfg && !force) return Promise.resolve();
    return Promise.all([
      api('dining_zones?select=*&order=sort,id'),
      api('dining_tables?select=*&order=zone_id,sort,name'),
      api('dining_services?select=*&order=start_min'),
      api('dining_prescribers?select=*&order=name').catch(function () { return []; }),
      api('rpc/dining_team_people', { method: 'POST', body: {} }).catch(function () { return []; }),
      api('dining_tags?select=*&order=name').catch(function () { return []; }),
      api('dining_openings?select=*&date_to=gte.' + today() + '&order=date_from').catch(function () { return []; }),
      api('dining_accounts?select=*&order=name').catch(function () { return []; }),
      api('dining_account_moves?select=*&order=created_at.desc&limit=2000').catch(function () { return []; }),
      api('dining_settings?select=*').catch(function () { return []; })
    ]).then(function (r) { (r[9] || []).forEach(function (x) { if (x.key === 'loyalty') S.loyalty = x.value; if (x.key === 'plan_ctx') S.planCtx = x.value; if (x.key === 'map_bands') S.bandsCfg = x.value; }); S.tags = r[5] || []; S.openings = r[6] || []; S.accounts = r[7] || []; S.accMoves = r[8] || []; S.zones = r[0] || []; S.tables = r[1] || []; S.services = r[2] || []; S.prescribers = r[3] || []; S.team = r[4] || []; S.loadedCfg = true; });
  }
  // Tira de 7 días: desde hoy; si el día elegido queda fuera, centrada en él.
  function weekFrom() { var t = today(); return S.date >= t && S.date <= addDays(t, 6) ? t : addDays(S.date, -3); }
  function loadDay() {
    var from = A.madridToISO(S.date + 'T05:00'), to = A.madridToISO(addDays(S.date, 1) + 'T05:00');
    return Promise.all([
      api('table_bookings?select=*,table_booking_tables(table_id)&starts_at=gte.' + encodeURIComponent(from) + '&starts_at=lt.' + encodeURIComponent(to) + '&order=starts_at'),
      api('dining_blocks?select=*&starts_at=lt.' + encodeURIComponent(to) + '&ends_at=gt.' + encodeURIComponent(from) + '&order=starts_at'),
      api('dining_customer_notes?select=*').catch(function () { return []; }),
      A.api('rpc/dining_crm', { method: 'POST', body: {} }).catch(function () { return []; }),
      api('table_bookings?select=starts_at,party,status,hold_until&starts_at=gte.' + encodeURIComponent(A.madridToISO(weekFrom() + 'T05:00')) + '&starts_at=lt.' + encodeURIComponent(A.madridToISO(addDays(weekFrom(), 7) + 'T05:00'))).catch(function () { return []; })
    ]).then(function (r) { S.week = r[4] || []; S.appDayRows = null; S.bookings = r[0] || []; S.blocks = r[1] || []; S.notes = {}; (r[2] || []).forEach(function (n) { S.notes[n.customer_key] = n; }); S.crmMap = {}; (r[3] || []).forEach(function (c) { S.crmMap[c.customer_key] = c; }); });
  }
  function tableById(id) { return S.tables.filter(function (t) { return t.id === id; })[0]; }
  // Clave del cliente (la misma que usa el CRM): su email o, si no tiene, su teléfono.
  function ckey(b) { var e = String(b.email || '').trim().toLowerCase(); return e || String(b.phone || '').replace(/\D/g, ''); }
  function noteOf(b) { return S.notes[ckey(b)] || null; }
  function personName(p) { return ((p.first_name || '') + ' ' + (p.last_name || '')).trim() || p.email; }
  function slugCode(nm) { return nm.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 26); }
  // Gente del equipo que todavía no es prescriptor.
  function teamFree() { return (S.team || []).filter(function (m) { return !S.prescribers.some(function (x) { return (x.email || '').toLowerCase() === String(m.email).toLowerCase(); }); }); }
  // Opciones del desplegable de prescriptor: los de la lista, la gente del equipo y crear uno nuevo a mano.
  function presOptions(sel, empty) {
    var h = '<option value="">' + (empty || '—') + '</option>' + S.prescribers.filter(function (x) { return x.active || x.code === sel; }).map(function (x) { return '<option value="' + esc(x.code) + '"' + (x.code === sel ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('');
    var tf = teamFree();
    if (tf.length) h += '<optgroup label="Equipo ROCE">' + tf.map(function (m) { return '<option value="team:' + esc(m.email) + '">' + esc(personName(m)) + '</option>'; }).join('') + '</optgroup>';
    return h + '<option value="__new">＋ Crear prescriptor a mano…</option>';
  }
  // Crea el prescriptor (del equipo o a mano) y devuelve su código.
  function addPrescriber(name, email) {
    var base = slugCode(name); if (base.length < 2) return Promise.reject(new Error('bad_name'));
    var code = base, n = 2; while (S.prescribers.some(function (x) { return x.code === code; })) code = base + '-' + (n++);
    var body = { code: code, name: name }; if (email) body.email = email.toLowerCase();
    return api('dining_prescribers', { method: 'POST', body: body, prefer: 'return=minimal' }).then(function () { return loadConfig(true); }).then(function () { return code; });
  }
  document.addEventListener('change', function (e) {
    var el = e.target; if (!el || (el.id !== 'nwPres' && el.id !== 'edPres')) return;
    var v = el.value; if (v !== '__new' && v.indexOf('team:') !== 0) return;
    var job;
    if (v === '__new') {
      job = A.ui.ask('Nuevo prescriptor', '', { label: 'Nombre (persona, hotel, agencia…)' }).then(function (nm) { if (!nm) { el.value = ''; return null; } return addPrescriber(nm, ''); });
    } else {
      var email = v.slice(5), m = (S.team || []).filter(function (x) { return String(x.email).toLowerCase() === email.toLowerCase(); })[0];
      job = addPrescriber(m ? personName(m) : email, email);
    }
    job.then(function (code) { if (!code) return; el.innerHTML = presOptions(code); el.value = code; flash('Prescriptor añadido.', 'ok'); }).catch(function () { el.value = ''; flash('No se ha podido crear el prescriptor (¿ya existe?).', 'error'); });
  });
  // "＋ Nueva etiqueta" en cualquier lista de etiquetas: se crea al momento y queda marcada.
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-newtag]'); if (!b) return;
    e.preventDefault();
    A.ui.ask('Nueva etiqueta', '', { label: 'Nombre', placeholder: 'VIP, Prensa, Amigo de la casa…' }).then(function (nm) {
    if (!nm) return;
    var base = slugCode(nm); if (base.length < 2) return flash('Ese nombre no es válido.', 'error');
    var existing = (S.tags || []).filter(function (t) { return t.code === base; })[0];
    var code = base, name = nm, job = Promise.resolve();
    if (!existing && !AL[base] && !LB[base]) job = api('dining_tags', { method: 'POST', body: { code: code, name: name }, prefer: 'return=minimal' }).then(function () { return loadConfig(true); });
    job.then(function () {
      var list = b.closest('.mt-al-list'), nameAttr = b.dataset.newtag;
      var on = [].map.call(list.querySelectorAll('input:checked'), function (i) { return i.value; });
      if (on.indexOf(code) === -1) on.push(code);
      var tmp = document.createElement('div'); tmp.innerHTML = chips(nameAttr, on); list.replaceWith(tmp.firstChild);
    }).catch(function () { flash('No se ha podido crear la etiqueta: ejecuta primero mesas_etiquetas.sql en Supabase.', 'error'); });
    });
  });
  // ─── Cuentas de empresa / grupo (saldo) ───
  // El saldo solo cuenta lo validado: un ingreso «pendiente» (esperando que la propietaria valide el justificante) o «rechazado» no suma.
  function accBal(id) { return (S.accMoves || []).reduce(function (n, m) { return m.account_id === id && (m.status || 'validated') === 'validated' ? n + m.amount_cents : n; }, 0); }
  function accPending(id) { return (S.accMoves || []).reduce(function (n, m) { return m.account_id === id && m.status === 'pending' ? n + m.amount_cents : n; }, 0); }
  function accOptions(sel) {
    var act = (S.accounts || []).filter(function (a) { return a.active || a.id === sel; });
    return '<option value="">Sin cuenta</option>' + act.map(function (a) { return '<option value="' + a.id + '"' + (a.id === sel ? ' selected' : '') + '>' + esc(a.name) + (a.kind === 'contado' ? ' · pago contado' : ' · ' + eur(accBal(a.id))) + '</option>'; }).join('');
  }
  var AK = { grupo: 'Grupo · bote prepagado', empresa: 'Empresa · factura final de mes', contado: 'Pago contado' };
  function accAddr(a) { return [a.address, [a.postal_code, a.city].filter(Boolean).join(' '), a.region, a.country].filter(Boolean).join(', '); }
  // Campos de datos fiscales (se usan al crear y al editar).
  function accFields(a, pre) {
    a = a || {};
    return '<label class="ad-field"><span>Nombre comercial / grupo</span><input id="' + pre + 'Name" maxlength="80" required value="' + esc(a.name || '') + '" placeholder="p. ej. Grupo Marqués"></label>' +
      '<label class="ad-field"><span>Tipo / forma de pago</span><select id="' + pre + 'Kind">' + Object.keys(AK).map(function (k) { return '<option value="' + k + '"' + ((a.kind || 'grupo') === k ? ' selected' : '') + '>' + AK[k] + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Razón social</span><input id="' + pre + 'Legal" maxlength="120" value="' + esc(a.legal_name || '') + '"></label>' +
      '<label class="ad-field"><span>CIF / NIF</span><input id="' + pre + 'Tax" maxlength="20" value="' + esc(a.tax_id || '') + '"></label>' +
      '<label class="ad-field full"><span>Dirección fiscal</span><input id="' + pre + 'Addr" maxlength="160" value="' + esc(a.address || '') + '" placeholder="Calle, número, piso"></label>' +
      '<label class="ad-field"><span>Código postal</span><input id="' + pre + 'Zip" maxlength="10" inputmode="numeric" value="' + esc(a.postal_code || '') + '"></label>' +
      '<label class="ad-field"><span>Ciudad</span><input id="' + pre + 'City" maxlength="80" value="' + esc(a.city || '') + '"></label>' +
      '<label class="ad-field"><span>Provincia / región</span><input id="' + pre + 'Region" maxlength="80" value="' + esc(a.region || '') + '"></label>' +
      '<label class="ad-field"><span>País</span><input id="' + pre + 'Country" maxlength="60" value="' + esc(a.country || 'España') + '"></label>';
  }
  function accRead(root_, pre) {
    var v = function (id) { return root_.querySelector('#' + pre + id).value.trim(); };
    return { name: v('Name'), kind: root_.querySelector('#' + pre + 'Kind').value, legal_name: v('Legal'), tax_id: v('Tax'), address: v('Addr'), postal_code: v('Zip'), city: v('City'), region: v('Region'), country: v('Country') || 'España' };
  }
  function accVal(el) { return el && !el.disabled ? (el.value || null) : undefined; }   // sin permiso o sin cuentas: no se toca
  function accField(id, sel) {
    var none = !(S.accounts || []).length;
    return '<label class="ad-field"><span>Cuenta de empresa / grupo (saldo)</span><select id="' + id + '"' + (none ? ' disabled' : '') + '>' + (none ? '<option value="">Sin cuentas: créalas en RoceCover → Cuentas</option>' : accOptions(sel)) + '</select></label>';
  }
  // Nivel del cliente por visitas o gasto acumulado (umbrales en Configuración → Fidelización).
  function loyaltyCfg() { var d = { silver: { visits: 3, spend: 150 }, gold: { visits: 8, spend: 500 } }, v = S.loyalty || {}; return { silver: Object.assign({}, d.silver, v.silver), gold: Object.assign({}, d.gold, v.gold) }; }
  function tierOf(visits, spendCents) {
    var c = loyaltyCfg(), v = Number(visits || 0), sp = Number(spendCents || 0) / 100;
    if (!v) return '';
    if (v >= c.gold.visits || sp >= c.gold.spend) return 'oro';
    if (v >= c.silver.visits || sp >= c.silver.spend) return 'plata';
    return 'bronce';
  }
  function tierTag(t) { return t ? '<span class="ad-tag mt-tier is-' + t + '">' + ({ oro: 'Oro', plata: 'Plata', bronce: 'Bronce' })[t] + '</span>' : ''; }
  var BK_KIND = { normal: 'Reserva normal', walkin: 'Walk-in', group: 'Grupo', private: 'Comida / evento privado' };
  // Historial: traduce cada cambio a una frase corta.
  var LOGK = { tables: 'Mesa', status: 'Estado', starts_at: 'Hora', ends_at: 'Fin', party: 'Personas', name: 'Nombre', phone: 'Teléfono', email: 'Email', notes: 'Notas', zone_id: 'Zona', payment_status: 'Pago', prescriber: 'Prescriptor', kind: 'Tipo',
    arrived_at: 'Llegada', bar_at: 'Barra', dessert_at: 'Postre', bill_at: 'Cuenta pedida', finished_at: 'Terminada', cleaned_at: 'Mesa limpia', reconfirmed_at: 'Reconfirmada', spend_cents: 'Gasto', deposit_cents: 'Garantía', late_cancel: 'Anulación tardía', waive_reason: 'Excepción sin coste' };
  function logVal(k, v) {
    if (v == null || v === '') return '—';
    if (/_at$/.test(k) && v) return hm(v);
    if (/_cents$/.test(k)) return eur(Number(v));
    if (k === 'status') return ST[v] || v;
    if (k === 'kind') return BK_KIND[v] || v;
    if (typeof v === 'boolean') return v ? 'sí' : 'no';
    return String(v);
  }
  function logHtml(rows, withBooking) {
    if (!rows.length) return '<p class="ad-meta">Sin cambios registrados.</p>';
    return '<ul class="mt-loglist">' + rows.map(function (r) {
      var when = new Intl.DateTimeFormat('es-ES', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(r.at));
      var what = r.action === 'created' ? 'creó la reserva (' + (r.detail.party || '?') + ' pers., ' + (r.detail.source === 'admin' ? 'desde el panel' : 'desde la web') + ')'
        : Object.keys(r.detail || {}).map(function (k) { var d = r.detail[k]; return (LOGK[k] || k) + ': ' + (d.from == null && /_at$/.test(k) ? 'anotada ' + logVal(k, d.to) : logVal(k, d.from) + ' → ' + logVal(k, d.to)); }).join(' · ');
      var bk = withBooking && r.table_bookings ? '<b>' + esc(r.table_bookings.ref || '') + '</b> ' + esc(r.table_bookings.name || '') + ' · ' : '';
      return '<li><span class="ad-meta">' + esc(when) + '</span> ' + bk + '<b>' + esc(r.who || 'sistema') + '</b> ' + esc(what) + '</li>';
    }).join('') + '</ul>';
  }
  A.logHtml = logHtml;
  function dayTimeLabel(iso) { return new Intl.DateTimeFormat('es-ES', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso)) + ' a las ' + hm(iso); }
  function presName(code) { var p = S.prescribers.filter(function (x) { return x.code === code; })[0]; return p ? p.name : code; }
  var AL = { gluten: 'Gluten / celiaquía', lactosa: 'Lácteos / lactosa', 'frutos-secos': 'Frutos secos', cacahuetes: 'Cacahuetes', huevo: 'Huevo', pescado: 'Pescado', marisco: 'Crustáceos / marisco', moluscos: 'Moluscos', soja: 'Soja', sesamo: 'Sésamo', apio: 'Apio', mostaza: 'Mostaza', altramuz: 'Altramuz', sulfitos: 'Sulfitos', vegetariano: 'Vegetariano', vegano: 'Vegano', otras: 'Otras alergias' };
  var LB = { transferencia: 'Pago por transferencia' };   // etiquetas que no son alergias
  // Etiquetas que no son alergias: las de siempre más las que crea el equipo (VIP…).
  function LBL() { var o = Object.assign({}, LB); (S.tags || []).forEach(function (t) { o[t.code] = t.name; }); return o; }
  var CT = { particular: 'Particular', empresa: 'Empresa', grupo: 'Grupo empresarial (consumo interno)' };
  function chips(name, sel) {
    var one = function (k, txt, cls) { return '<label class="mt-al' + (cls ? ' ' + cls : '') + '"><input type="checkbox" name="' + name + '" value="' + k + '"' + ((sel || []).indexOf(k) !== -1 ? ' checked' : '') + '><span>' + esc(txt) + '</span></label>'; };
    return '<div class="mt-al-list">' + Object.keys(AL).map(function (k) { return one(k, AL[k]); }).join('') + Object.keys(LBL()).map(function (k) { return one(k, LBL()[k], 'is-label'); }).join('') + '<button type="button" class="mt-al-new" data-newtag="' + name + '">＋ Nueva etiqueta</button></div>';
  }
  function picked(root_, name) { return [].map.call(root_.querySelectorAll('input[name="' + name + '"]:checked'), function (i) { return i.value; }); }
  function tagsOf(b) { var set = {}; (b.allergy_tags || []).concat((noteOf(b) || {}).tags || []).forEach(function (k) { set[k] = 1; }); return Object.keys(set); }
  function allergiesOf(b) { return tagsOf(b).filter(function (k) { return AL[k]; }); }
  function labelsOf(b) { return tagsOf(b).filter(function (k) { return LBL()[k]; }); }
  function alText(b) { return allergiesOf(b).map(function (k) { return AL[k]; }).join(', '); }
  function tagHtml(k) { return AL[k] ? '<span class="ad-tag is-red">⚠ ' + esc(AL[k]) + '</span>' : '<span class="ad-tag">' + esc(LBL()[k] || k) + '</span>'; }
  function saveCust(key, o) {
    if (!key) return Promise.resolve();
    var cur = S.notes[key] || { note: '', blocked: false, blocked_reason: '', tags: [], customer_type: 'particular', company: '', tax_id: '', balance_cents: 0 };
    var n = Object.assign({}, cur, o, { customer_key: key });
    if (!n.blocked) n.blocked_reason = '';
    var body = { customer_key: key, note: n.note || '', blocked: !!n.blocked, blocked_reason: n.blocked_reason || '', tags: n.tags || [], customer_type: n.customer_type || 'particular', company: n.company || '', tax_id: n.tax_id || '', balance_cents: n.balance_cents || 0, updated_by: A.session().email || '', updated_at: new Date().toISOString() };
    if (n.account_id !== undefined) body.account_id = n.account_id || null;   // solo si la columna existe (mesas_cuentas.sql)
    return api('dining_customer_notes?on_conflict=customer_key', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: body })
      .then(function () { S.notes[key] = n; });
  }
  function seatsOf(b) { return bookingTables(b).reduce(function (n, t) { return n + t.seats_max; }, 0); }
  function bookingTables(b) { return (b.table_booking_tables || []).map(function (x) { return tableById(x.table_id); }).filter(Boolean); }

  // ─── Estructura ─────────────────────────────────────────────────────
  function shell() {
    root.innerHTML =
      '<div class="mt-nav" role="group" aria-label="Mesas">' +
      [['day', 'Día', 'tables'], ['month', 'Mes', 'tables'], ['orders', 'Pedidos app', 'tables'], ['wait', 'Lista de espera', 'tables_wait'], ['crm', 'Clientes', 'tables_crm'], ['accounts', 'Cuentas empresa', 'tables_accounts'], ['stats', 'Estadísticas', 'tables_stats'], ['blocks', 'Bloqueos', 'tables_blocks'], ['config', 'Configuración', 'tables_config']].filter(function (v) { return can(v[2]); }).map(function (v) { return '<button type="button" class="ck-chip" data-view="' + v[0] + '" aria-pressed="' + (S.view === v[0]) + '">' + v[1] + '</button>'; }).join('') +
      '</div><div id="mtBody"></div>';
  }
  // Tamaño de cada mesa: el de su forma × un factor de ancho y de alto (guardado en plan_ctx._tsize).
  function tscale(id) { var m = (S.edit && S.edit.tsize && S.edit.tsize[id]) || (S.planCtx && S.planCtx._tsize && S.planCtx._tsize[id]); return { w: m && m.w > 0 ? m.w : 1, h: m && m.h > 0 ? m.h : 1 }; }
  function tsize(t) { var b = SHAPE[t.shape] || SHAPE.square, k = tscale(t.id); return [b[0] * k.w, b[1] * k.h]; }
  // Las mesas nuevas (sin posición en el plano) se colocan solas en una fila bajo las demás y se guardan.
  function placeLoose() {
    var PW = 1660, PH = 1175;
    S.zones.forEach(function (z) {
      var loose = S.tables.filter(function (t) { return t.zone_id === z.id && t.pos_x == null; });
      if (!loose.length) return;
      var placed = S.tables.filter(function (t) { return t.zone_id === z.id && t.pos_x != null; });
      var left = 12, bottom = 8;   // % del plano
      if (placed.length) {
        left = Math.min.apply(null, placed.map(function (t) { return t.pos_x - tsize(t)[0] / 2; }));
        bottom = Math.max.apply(null, placed.map(function (t) { return t.pos_y + tsize(t)[1] * PW / PH / 2; }));
      }
      var x = left, rowTop = bottom + 1.5, rowH = 0;
      loose.forEach(function (t) {
        var sz = tsize(t), w = sz[0], h = sz[1] * PW / PH;
        if (x + w > 96 && x > left) { x = left; rowTop += rowH + 1.5; rowH = 0; }
        t.pos_x = Math.round((x + w / 2) * 100) / 100; t.pos_y = Math.min(97, Math.round((rowTop + h / 2) * 100) / 100); t.rot = t.rot || 0;
        x += w + 1.2; rowH = Math.max(rowH, h);
        if (can('tables_config') && !t._placed) { t._placed = true; api('dining_tables?id=eq.' + t.id, { method: 'PATCH', body: { pos_x: t.pos_x, pos_y: t.pos_y }, prefer: 'return=minimal' }).catch(function () { /* se recoloca al recargar */ }); }
      });
    });
  }
  // ─── Editar el plano: mover y girar mesas ─────────────────────────
  function tcur(id) { var t = tableById(id), c = S.edit && S.edit.ch[id]; return { pos_x: c ? c.pos_x : t.pos_x, pos_y: c ? c.pos_y : t.pos_y, rot: c && c.rot != null ? c.rot : (t.rot || 0) }; }
  function setCh(id, patch) { S.edit.ch[id] = Object.assign(tcur(id), patch); }
  function changedIds() {
    if (!S.edit) return [];
    return Object.keys(S.edit.ch).filter(function (id) { var t = tableById(id), c = S.edit.ch[id]; return t && (Math.abs(c.pos_x - t.pos_x) > 0.005 || Math.abs(c.pos_y - t.pos_y) > 0.005 || (c.rot || 0) !== (t.rot || 0)); });
  }
  function editBar(E) {
    if (S.mode !== 'map' || !can('tables_config')) return '';
    if (!E) return '<div class="mt-edit"><button type="button" class="ad-btn is-small is-ghost" id="mtEdit">Editar plano</button></div>';
    var sel = E.sel && tableById(E.sel), n = changedIds().length + (E.ctxDirty ? 1 : 0), r = sel ? Math.round(tcur(E.sel).rot) : 0, dis = sel ? '' : ' disabled';
    return '<div class="mt-edit is-on"><p class="ad-meta">Arrastra las mesas para moverlas. Toca una para girarla o cambiarle el tamaño. Toca el nombre de una barra, zona o columna para moverla, cambiarle el tamaño o borrarla. Los cambios no se guardan hasta que pulses «Guardar plano».</p>' +
      '<div class="mt-edit-row"><b class="mt-edit-sel">' + (sel ? 'Mesa ' + esc(sel.name) + ' · ' + r + '°' : 'Ninguna mesa seleccionada') + '</b>' +
      '<button type="button" class="ad-btn is-small is-ghost" data-rot="-15"' + dis + '>⟲ 15°</button><button type="button" class="ad-btn is-small is-ghost" data-rot="15"' + dis + '>⟳ 15°</button>' +
      '<button type="button" class="ad-btn is-small is-ghost" data-rot="90"' + dis + '>Girar 90°</button><button type="button" class="ad-btn is-small is-ghost" data-rot="0"' + dis + '>Recta</button></div>' +
      '<div class="mt-edit-row"><b class="mt-edit-sel">Tamaño' + (sel ? ' · ' + Math.round(tscale(E.sel).w * 100) + '% × ' + Math.round(tscale(E.sel).h * 100) + '%' : '') + '</b>' +
      '<button type="button" class="ad-btn is-small is-ghost" data-tsz="w-"' + dis + '>Ancho −</button><button type="button" class="ad-btn is-small is-ghost" data-tsz="w+"' + dis + '>Ancho +</button>' +
      '<button type="button" class="ad-btn is-small is-ghost" data-tsz="h-"' + dis + '>Alto −</button><button type="button" class="ad-btn is-small is-ghost" data-tsz="h+"' + dis + '>Alto +</button>' +
      '<button type="button" class="ad-btn is-small is-ghost" data-tsz="all-"' + dis + '>Más pequeña</button><button type="button" class="ad-btn is-small is-ghost" data-tsz="all+"' + dis + '>Más grande</button>' +
      '<button type="button" class="ad-btn is-small is-ghost" data-tsz="0"' + dis + '>Tamaño original</button></div>' +
      ctxBar(E) + '<div class="mt-edit-row"><button type="button" class="ad-btn" id="mtEditSave">Guardar plano' + (n ? ' (' + n + ' cambio' + (n === 1 ? '' : 's') + ')' : '') + '</button><button type="button" class="ad-btn is-ghost" id="mtEditCancel">' + (n ? 'Descartar cambios' : 'Salir') + '</button></div></div>';
  }
  function ctxBar(E) {
    var c = E.csel && ctxList(S.zone).filter(function (x) { return x.id === E.csel; })[0], h = '<div class="mt-edit-row"><b class="mt-edit-sel">Elementos</b><button type="button" class="ad-btn is-small is-ghost" data-cadd="barra">+ Barra</button><button type="button" class="ad-btn is-small is-ghost" data-cadd="zona">+ Zona</button><button type="button" class="ad-btn is-small is-ghost" data-cadd="col">+ Columna</button><button type="button" class="ad-btn is-small is-ghost" data-cadd="reset">Restaurar los de base</button></div>';
    if (!c) return h;
    h += '<div class="mt-edit-row"><b class="mt-edit-sel">' + (c.k === 'col' ? 'Columna' : 'Elemento') + ' seleccionado</b>';
    if (c.k !== 'col') h += '<input type="text" id="mtCtxName" value="' + esc(c.l || '') + '" maxlength="30" aria-label="Nombre">' +
      '<button type="button" class="ad-btn is-small ' + (c.dash ? '' : 'is-ghost') + '" data-cact="dash">Borde discontinuo</button><button type="button" class="ad-btn is-small ' + (c.hatch ? '' : 'is-ghost') + '" data-cact="hatch">Rayado</button><button type="button" class="ad-btn is-small ' + (c.round ? '' : 'is-ghost') + '" data-cact="round">Redondeado</button>';
    else h += '<button type="button" class="ad-btn is-small is-ghost" data-cact="bigger">Más grande</button><button type="button" class="ad-btn is-small is-ghost" data-cact="smaller">Más pequeña</button>';
    return h + '<button type="button" class="ad-btn is-small is-danger" data-cact="del">Eliminar</button></div>';
  }
  function saveEdit(btn) {
    if (!can('tables_config')) { S.edit = null; return render(); }
    var ids = changedIds(); if (!ids.length && !S.edit.ctxDirty) { S.edit = null; return render(); }
    btn.disabled = true;
    var jobs = ids.map(function (id) {
      var t = tableById(id), c = S.edit.ch[id], body = { pos_x: Math.round(c.pos_x * 100) / 100, pos_y: Math.round(c.pos_y * 100) / 100 };
      if ((c.rot || 0) !== (t.rot || 0)) body.rot = c.rot;
      return api('dining_tables?id=eq.' + id, { method: 'PATCH', body: body, prefer: 'return=minimal' });
    });
    var val = null;
    if (S.edit.ctxDirty) {
      val = Object.assign({}, S.planCtx || {});
      if (S.edit.tsize) { val._tsize = Object.assign({}, val._tsize || {}); Object.keys(S.edit.tsize).forEach(function (id) { var k = S.edit.tsize[id]; if (k.w === 1 && k.h === 1) delete val._tsize[id]; else val._tsize[id] = { w: k.w, h: k.h }; }); }
      Object.keys(S.edit.ctx || {}).forEach(function (z) { val[z] = S.edit.ctx[z].map(function (c) { var o = {}; Object.keys(c).forEach(function (k) { o[k] = typeof c[k] === 'number' ? Math.round(c[k] * 10) / 10 : c[k]; }); return o; }); });
      jobs.push(api('dining_settings?on_conflict=key', { method: 'POST', body: { key: 'plan_ctx', value: val }, prefer: 'resolution=merge-duplicates,return=minimal' }));
    }
    var ctxSaved = S.edit.ctxDirty ? val : null;
    return Promise.all(jobs).then(function () { if (ctxSaved) S.planCtx = ctxSaved; return loadConfig(true); }).then(function () { if (ctxSaved) S.planCtx = ctxSaved; }).then(function () { S.edit = null; render(); flash('Plano guardado.', 'ok'); })
      .catch(function (x) { btn.disabled = false; var s = String((x && x.message) || x); flash(/rot/i.test(s) ? 'Falta ejecutar mesas_plano_editor.sql en Supabase (crea la columna del giro).' : 'No se ha podido guardar el plano: ' + s, 'error'); });
  }
  // Arrastrar una mesa (solo en modo edición)
  var tdrag = null;
  root.addEventListener('pointerdown', function (e) {
    if (!S.edit || !can('tables_config')) return;
    var tb = e.target.closest && e.target.closest('.mt-t'), mp = root.querySelector('.mt-map'); if (!tb || !mp) return;
    var r = mp.getBoundingClientRect(), L = parseFloat(tb.style.left), T = parseFloat(tb.style.top);
    tdrag = { id: tb.dataset.table, el: tb, pid: e.pointerId, r: r, gx: (e.clientX - r.left) / r.width * 100 - L, gy: (e.clientY - r.top) / r.height * 100 - T, moved: false, sx: e.clientX, sy: e.clientY, l: L, t: T };
    try { tb.setPointerCapture(e.pointerId); } catch (x) { /* sin captura */ }
    e.stopPropagation();
  }, true);
  document.addEventListener('pointermove', function (e) {
    if (!tdrag || e.pointerId !== tdrag.pid) return;
    if (!tdrag.moved && Math.hypot(e.clientX - tdrag.sx, e.clientY - tdrag.sy) < 4) return;
    tdrag.moved = true; S.justMoved = true;
    tdrag.l = Math.min(100, Math.max(0, (e.clientX - tdrag.r.left) / tdrag.r.width * 100 - tdrag.gx));
    tdrag.t = Math.min(100, Math.max(0, (e.clientY - tdrag.r.top) / tdrag.r.height * 100 - tdrag.gy));
    tdrag.el.style.left = tdrag.l.toFixed(2) + '%'; tdrag.el.style.top = tdrag.t.toFixed(2) + '%';
  });
  function endTdrag(e) {
    if (!tdrag || e.pointerId !== tdrag.pid) return;
    var d = tdrag; tdrag = null;
    if (S.edit) {
      S.edit.sel = d.id;
      if (d.moved) { var b = S.edit.boxes[S.zone]; setCh(d.id, { pos_x: (d.l / 100 * b.bw + b.minx - b.PAD) / 1660 * 100, pos_y: (d.t / 100 * b.bh + b.oy) / 1175 * 100 }); }
      render();
    }
    setTimeout(function () { S.justMoved = false; }, 80);
  }
  document.addEventListener('pointerup', endTdrag); document.addEventListener('pointercancel', endTdrag);
  // Arrastrar / cambiar de tamaño elementos del local (se agarran por su nombre; el primer toque solo los selecciona)
  var cdrag = null;
  root.addEventListener('pointerdown', function (e) {
    if (!S.edit || !e.target.closest) return;
    if (e.target.closest('.mt-t')) return;
    var rz = e.target.closest('.mt-rz'), el = rz ? rz.parentNode : e.target.closest('.mt-ctx[data-ctx]'), mp = root.querySelector('.mt-map'); if (!el || !mp) return;
    var id = el.dataset.ctx;
    if (S.edit.csel !== id) { S.edit.csel = id; S.edit.sel = ''; render(); e.stopPropagation(); return; }
    cdrag = { id: id, el: el, rz: !!rz, pid: e.pointerId, r: mp.getBoundingClientRect(), sx: e.clientX, sy: e.clientY, l: parseFloat(el.style.left), t: parseFloat(el.style.top), w: parseFloat(el.style.width), h: parseFloat(el.style.height), moved: false, dx: 0, dy: 0 };
    try { (rz || el).setPointerCapture(e.pointerId); } catch (x) { /* sin captura */ }
    e.stopPropagation();
  }, true);
  document.addEventListener('pointermove', function (e) {
    if (!cdrag || e.pointerId !== cdrag.pid) return;
    if (!cdrag.moved && Math.hypot(e.clientX - cdrag.sx, e.clientY - cdrag.sy) < 4) return;
    cdrag.moved = true; S.justMoved = true;
    cdrag.dx = (e.clientX - cdrag.sx) / cdrag.r.width * 100; cdrag.dy = (e.clientY - cdrag.sy) / cdrag.r.height * 100;
    if (cdrag.rz) { cdrag.el.style.width = Math.max(1, cdrag.w + cdrag.dx) + '%'; cdrag.el.style.height = Math.max(1, cdrag.h + cdrag.dy) + '%'; }
    else { cdrag.el.style.left = (cdrag.l + cdrag.dx) + '%'; cdrag.el.style.top = (cdrag.t + cdrag.dy) + '%'; }
  });
  function endCdrag(e) {
    if (!cdrag || e.pointerId !== cdrag.pid) return;
    var d = cdrag; cdrag = null;
    if (S.edit && d.moved) {
      var b = S.edit.boxes[S.zone], du = d.dx / 100 * b.bw, dv = d.dy / 100 * b.bh, c = ctxMut(S.zone).filter(function (x) { return x.id === d.id; })[0];
      if (c) {
        if (c.k === 'col') { c.x += du; c.y += dv; }
        else if (d.rz) { c.x1 = Math.max(c.x0 + 20, c.x1 + du); c.y1 = Math.max(c.y0 + 20, c.y1 + dv); }
        else { c.x0 += du; c.x1 += du; c.y0 += dv; c.y1 += dv; }
        S.edit.ctxDirty = true;
      }
      render();
    }
    setTimeout(function () { S.justMoved = false; }, 80);
  }
  document.addEventListener('pointerup', endCdrag); document.addEventListener('pointercancel', endCdrag);
  root.addEventListener('input', function (e) {
    if (e.target.id !== 'mtCtxName' || !S.edit) return;
    var c = ctxMut(S.zone).filter(function (x) { return x.id === S.edit.csel; })[0];
    if (c) { c.l = e.target.value; S.edit.ctxDirty = true; var sp = root.querySelector('.mt-ctx.is-csel span'); if (sp) sp.textContent = c.l; }
  });
  function ctxAction(t) {
    var list = ctxMut(S.zone), E = S.edit, b = E.boxes[S.zone];
    if (t.dataset.cadd) {
      if (t.dataset.cadd === 'reset') { E.ctx[S.zone] = (CTX[S.zone] || []).map(function (c, i) { return Object.assign({ id: S.zone + '-' + i }, JSON.parse(JSON.stringify(c))); }); E.csel = ''; }
      else {
        var cx = b.minx - b.PAD + b.bw / 2, cy = b.oy + b.bh / 2, id = 'n' + Date.now().toString(36), n;
        if (t.dataset.cadd === 'col') n = { id: id, k: 'col', x: cx, y: cy, s: 34 };
        else if (t.dataset.cadd === 'barra') n = { id: id, k: 'room', x0: cx - 110, y0: cy - 40, x1: cx + 110, y1: cy + 40, l: 'Barra', round: 1 };
        else n = { id: id, k: 'room', x0: cx - 150, y0: cy - 100, x1: cx + 150, y1: cy + 100, l: 'Zona', dash: 1 };
        list.push(n); E.csel = id; E.sel = '';
      }
      E.ctxDirty = true; return render();
    }
    var c = list.filter(function (x) { return x.id === E.csel; })[0]; if (!c) return;
    var a = t.dataset.cact;
    if (a === 'del') { E.ctx[S.zone] = list.filter(function (x) { return x.id !== E.csel; }); E.csel = ''; }
    else if (a === 'bigger') c.s = Math.min(120, c.s * 1.25);
    else if (a === 'smaller') c.s = Math.max(14, c.s / 1.25);
    else c[a] = c[a] ? 0 : 1;
    E.ctxDirty = true; render();
  }
  A.editing = function () { return !!S.edit; };

  function render() {
    if (!document.getElementById('mtBody')) shell();
    [].forEach.call(root.querySelectorAll('[data-view]'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.view === S.view)); });
    var body = document.getElementById('mtBody');
    if (S.view === 'day') { renderDay(body); applyView(); } else if (S.view === 'month') { if (A.renderMonth) A.renderMonth(body); else body.innerHTML = '<p class="ad-empty">No se ha cargado la pantalla del mes.</p>'; } else if (S.view === 'orders') renderOrdersView(body); else if (S.view === 'wait') renderWait(body); else if (S.view === 'crm') renderCrm(body); else if (S.view === 'accounts') renderAccounts(body); else if (S.view === 'stats') { if (A.renderStats) A.renderStats(body); else body.innerHTML = '<p class="ad-empty">No se ha cargado la pantalla de estadísticas.</p>'; } else if (S.view === 'blocks') renderBlocks(body); else renderConfig(body);
  }
  root.addEventListener('click', function (e) {
    var v = e.target.closest('[data-view]');
    if (v) { S.view = v.dataset.view; enter(); }
  });

  // Datos de la pantalla abierta (sin la configuración general).
  function loadView() {
    if (S.view === 'day') return loadDay();
    if (S.view === 'orders') return loadOrdersView();
    if (S.view === 'wait') return api('dining_waitlist?select=*&status=in.(waiting,notified)&want_date=gte.' + today() + '&order=want_date,created_at').then(function (r) { S.waitlist = r || []; });
    if (S.view === 'crm') return Promise.all([A.api('rpc/dining_crm', { method: 'POST', body: {} }), api('dining_customer_notes?select=*').catch(function () { return []; }), api('app_customers?select=email,phone,avatar&avatar=not.is.null&limit=500').catch(function () { return []; })]).then(function (r) { S.crm = r[0] || []; (r[1] || []).forEach(function (n) { S.notes[n.customer_key] = n; }); S.crmAv = {}; (r[2] || []).forEach(function (a) { var em = String(a.email || '').trim().toLowerCase(), ph = String(a.phone || '').replace(/\D/g, ''); if (em) S.crmAv[em] = a.avatar; if (ph) S.crmAv[ph] = a.avatar; }); });
    if (S.view === 'accounts') return loadAccounts();
    if (S.view === 'stats' || S.view === 'month') return Promise.resolve();
    if (S.view === 'blocks') return api('dining_blocks?select=*&ends_at=gt.' + encodeURIComponent(new Date().toISOString()) + '&order=starts_at').then(function (r) { S.blocks = r || []; });
    return api('dining_closures?select=*&date_to=gte.' + today() + '&order=date_from').then(function (r) { S.closures = r || []; });
  }
  function loadAccounts() {
    return Promise.all([api('dining_accounts?select=*&order=name').catch(function () { return S.accounts || []; }), api('dining_account_moves?select=*&order=created_at.desc&limit=2000').catch(function () { return S.accMoves || []; })]).then(function (r) { S.accounts = r[0] || []; S.accMoves = r[1] || []; });
  }
  function enter(quiet) {
    if (!S.date) S.date = today();
    var b = document.getElementById('mtBody'); if (b && !quiet) b.innerHTML = '<p class="ad-empty">Cargando…</p>';
    return loadConfig(quiet === true).then(loadView).then(render).catch(function (e) { flash('No se han podido cargar las mesas: ' + e.message, 'error'); });
  }
  A.openTables = function () { shell(); enter(); };
  A.refreshTables = function () { if (S.edit || !document.getElementById('mtBody')) return Promise.resolve(); return enter(true); };
  A.mesasState = function () { return S; };
  A.mesasGoDay = function (d) { S.date = d; S.view = 'day'; enter(); };   // desde la pantalla Mes: abrir ese día
  A.mesasHelpers = { eur: eur, hm: hm, tierOf: tierOf, ckey: ckey, AL: AL, LBL: LBL, BK_KIND: BK_KIND, zoneName: function (id) { return zoneName(id); }, ST: ST };

  // ─── Día ────────────────────────────────────────────────────────────
  function timeOptions() {
    var set = {};
    S.services.filter(function (s) { return s.active; }).forEach(function (s) {
      for (var m = s.start_min; m <= s.last_min; m += s.slot_min) { var h = Math.floor(m / 60) % 24; set[('0' + h).slice(-2) + ':' + ('0' + (m % 60)).slice(-2)] = m; }
    });
    return Object.keys(set).sort(function (a, b) { return set[a] - set[b]; });
  }
  // Mesas juntas en el plano: las mesas de una misma reserva (a esta hora) se unen con una barra del color de su estado.
  // Las barras se trazan entre mesas vecinas (árbol de distancia mínima), así que valen para dos mesas o para un grupo de cuatro.
  function joinLinks(boxes, iso, minx, PAD, oy, bw, bh) {
    var groups = {}, byId = {};
    boxes.forEach(function (b) {
      var o = occupancy(b.t, iso);
      if (!o.booking || (o.booking.table_booking_tables || []).length < 2) return;
      var g = groups[o.booking.id] || (groups[o.booking.id] = { st: o.state, bs: [] });
      g.bs.push(b);
    });
    var svg = '';
    Object.keys(groups).forEach(function (id) {
      var g = groups[id], bs = g.bs; if (bs.length < 2) return;
      var inT = [bs[0]], rest = bs.slice(1);
      while (rest.length) {
        var best = null;
        inT.forEach(function (a) { rest.forEach(function (c) { var d = Math.hypot(a.cx - c.cx, a.cy - c.cy); if (!best || d < best.d) best = { a: a, c: c, d: d }; }); });
        var th = Math.max(14, Math.min(best.a.h, best.a.w, best.c.h, best.c.w) * 0.55);
        svg += '<line class="mt-link is-' + g.st + '" x1="' + (best.a.cx - minx + PAD).toFixed(1) + '" y1="' + (best.a.cy - oy).toFixed(1) + '" x2="' + (best.c.cx - minx + PAD).toFixed(1) + '" y2="' + (best.c.cy - oy).toFixed(1) + '" stroke-width="' + th.toFixed(1) + '" stroke-linecap="round"/>';
        inT.push(best.c); rest.splice(rest.indexOf(best.c), 1);
      }
    });
    return svg ? '<svg class="mt-links" viewBox="0 0 ' + bw.toFixed(1) + ' ' + bh.toFixed(1) + '" preserveAspectRatio="none" aria-hidden="true">' + svg + '</svg>' : '';
  }
  // El mapa se mira por franjas: una mesa cuenta como ocupada si algo la ocupa en cualquier momento de la franja elegida.
  // Dos reservas en la misma mesa dentro de la franja: la mesa se parte con una diagonal y cada mitad lleva una (color de su estado, nombre y hora).
  function splitHalves(list) {
    var st = function (x) { return x.status === 'seated' ? (x.bill_at ? 'bill' : x.dessert_at ? 'dessert' : 'seated') : x.status === 'pending' ? 'pending' : x.status === 'confirmed' && (x.arrived_at || x.bar_at) ? 'arrived' : 'booked'; };
    var one = function (x, k) { return '<s class="mt-h mt-h' + k + ' is-' + st(x) + '"><i>' + esc(String(x.name || 'Sin nombre').split(' ')[0]) + '</i><i class="mt-th">' + hm(x.starts_at) + '</i></s>'; };
    return one(list[0], 1) + one(list[1], 2) + (list.length > 2 ? '<em class="mt-more-n">+' + (list.length - 2) + '</em>' : '');
  }
  function occupancy(t, iso) {
    var from = new Date(iso).getTime(), to = from + (S.bandLen || 60) * 60000, r = { state: 'free', booking: null, block: null, list: [] };
    var hits = function (x) { return new Date(x.starts_at).getTime() < to && new Date(x.ends_at).getTime() > from; };
    r.list = S.bookings.filter(function (b) { return holds(b) && (b.table_booking_tables || []).some(function (x) { return x.table_id === t.id; }) && hits(b); })
      .sort(function (a, b) { return new Date(a.starts_at) - new Date(b.starts_at); });
    var b = r.list.filter(function (x) { return x.status === 'seated'; })[0] || r.list[0];
    if (b) { r.state = b.status === 'seated' ? (b.bill_at ? 'bill' : b.dessert_at ? 'dessert' : 'seated') : b.status === 'pending' ? 'pending' : b.status === 'confirmed' && (b.arrived_at || b.bar_at) ? 'arrived' : 'booked'; r.booking = b; }
    else S.blocks.forEach(function (k) {
      if (k.zone_id === t.zone_id && (!k.table_ids || k.table_ids.indexOf(t.id) !== -1) && hits(k)) { r.state = 'blocked'; r.block = k; }
    });
    return r;
  }
  // Franjas de la zona elegida: las que haya definido el equipo («Personalizar franjas») o, si no, una por hora
  // en la que algún turno tiene mesas (más las de reservas fuera de turno). a y b son minutos desde las 00:00 del día.
  function customBands() { return ((S.bandsCfg || {})[S.zone] || []).slice().sort(function (x, y) { return x.a - y.a || x.b - y.b; }); }
  function zoneServices() { return S.services.filter(function (s) { return s.active && (!s.zone_ids || s.zone_ids.indexOf(S.zone) !== -1); }); }
  function bandList() {
    var custom = customBands(); if (custom.length) return custom;
    var base = new Date(A.madridToISO(S.date + 'T00:00')).getTime();
    var out = zoneServices().slice().sort(function (a, b) { return a.start_min - b.start_min; }).map(function (s) { return { n: s.name_es, a: s.start_min, b: s.last_min + s.duration_min }; });
    // Reservas fuera de cualquier turno: se les abre su propio tramo para que no desaparezcan del mapa.
    S.bookings.forEach(function (b) {
      if (b.zone_id !== S.zone || !holds(b)) return;
      var a = Math.round((new Date(b.starts_at).getTime() - base) / 60000), z = Math.round((new Date(b.ends_at).getTime() - base) / 60000);
      if (!out.some(function (x) { return a >= x.a && a < x.b; })) out.push({ a: Math.floor(a / 60) * 60, b: Math.ceil(z / 60) * 60 });
    });
    out.sort(function (a, b) { return a.a - b.a; });
    return out.length ? out : [{ a: 780, b: 960 }];
  }
  function bandKey(x) { return x.a + '-' + x.b; }
  function bandText(x) { return (x.n ? x.n + ' · ' : '') + hhmm(x.a) + ' – ' + hhmm(x.b); }
  function bandStart(x) { return new Date(A.madridToISO(S.date + 'T00:00')).getTime() + x.a * 60000; }
  // La franja elegida; si no hay (o es otro día), la de ahora si es hoy y, si no, la primera de la noche.
  function curBand() {
    var list = bandList(), found = list.filter(function (x) { return bandKey(x) === S.band; })[0];
    if (found && S.bandDate === S.date) return found;
    var now = Date.now(), pick = S.date === today() ? list.filter(function (x) { return bandStart(x) + (x.b - x.a) * 60000 > now; })[0] : null;
    return pick || found || list.filter(function (x) { return x.a >= 1200; })[0] || list[0];
  }
  function useBand(x) { S.band = bandKey(x); S.bandDate = S.date; S.time = hhmm(x.a); S.bandLen = x.b - x.a; }
  // Hora que se propone al reservar: la primera hora de llegada de la franja (si es hoy, que no haya pasado).
  function formTime() {
    if (!S.time) return '';
    var from = new Date(at(S.date, S.time)).getTime(), to = from + (S.bandLen || 60) * 60000, min = S.date === today() ? Math.max(from, Date.now()) : from;
    return timeOptions().filter(function (t) { var x = new Date(at(S.date, t)).getTime(); return x >= min && x < to; })[0] || S.time;
  }
  function editBands() {
    var zone = S.zone, own = customBands();
    var start = own.length ? own : zoneServices().sort(function (a, b) { return a.start_min - b.start_min; }).map(function (s) { return { n: s.name_es, a: s.start_min, b: s.last_min + s.duration_min }; });
    var row = function (x) {
      return '<div class="mt-band"><label class="ad-field"><span>Nombre (opcional)</span><input class="bdN" maxlength="40" value="' + esc(x.n || '') + '" placeholder="p. ej. Primer turno"></label>' +
        '<label class="ad-field"><span>Desde</span><input type="time" class="bdA" step="300" value="' + (x.a == null ? '' : hhmm(x.a)) + '"></label>' +
        '<label class="ad-field"><span>Hasta</span><input type="time" class="bdB" step="300" value="' + (x.b == null ? '' : hhmm(x.b)) + '"></label>' +
        '<button type="button" class="ad-btn is-small is-danger" data-bddel aria-label="Quitar franja">Quitar</button></div>';
    };
    modal('<h2>Franjas del mapa · ' + esc(zoneName(zone)) + '</h2><p class="ad-meta">Define los tramos que quieres ver en el mapa. Se guardan para todo el equipo.</p><p class="ad-msg is-error" id="bdMsg" hidden></p>' +
      '<div id="bdList">' + (start.length ? start : [{}]).map(row).join('') + '</div>' +
      '<button type="button" class="ad-btn is-small is-ghost" id="bdAdd">+ Añadir franja</button>' +
      '<div class="mt-foot"><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button>' + (own.length ? '<button type="button" class="ad-btn is-ghost" id="bdAuto">Volver a una franja por turno</button>' : '') + '<button type="button" class="ad-btn" id="bdSave">Guardar franjas</button></div>', function (m) {
      var msg = m.querySelector('#bdMsg'), fail = function (t) { msg.textContent = t; msg.hidden = false; };
      var save = function (rows) {
        var all = Object.assign({}, S.bandsCfg || {}); if (rows.length) all[zone] = rows; else delete all[zone];
        api('dining_settings?on_conflict=key', { method: 'POST', body: { key: 'map_bands', value: all }, prefer: 'resolution=merge-duplicates,return=minimal' })
          .then(function () { S.bandsCfg = all; S.band = ''; m.remove(); render(); flash(rows.length ? 'Franjas guardadas.' : 'El mapa vuelve a una franja por turno.', 'ok'); })
          .catch(function (x) { fail('No se han podido guardar: ' + errText(x)); });
      };
      m.addEventListener('click', function (e) {
        if (e.target.closest('[data-bddel]')) return void e.target.closest('.mt-band').remove();
        if (e.target.closest('#bdAdd')) return void m.querySelector('#bdList').insertAdjacentHTML('beforeend', row({}));
        if (e.target.closest('#bdAuto')) return void save([]);
        if (!e.target.closest('#bdSave')) return;
        msg.hidden = true;
        var mins = function (v) { return +v.slice(0, 2) * 60 + +v.slice(3, 5); }, rows = [], bad = false;
        [].forEach.call(m.querySelectorAll('.mt-band'), function (el) {
          var n = el.querySelector('.bdN').value.trim(), va = el.querySelector('.bdA').value, vb = el.querySelector('.bdB').value;
          if (!va && !vb && !n) return;
          if (!va || !vb) { bad = true; return; }
          var a = mins(va), b = mins(vb); if (a < 360) a += 1440;   // antes de las 6:00 es la madrugada de esa noche
          while (b <= a) b += 1440;
          rows.push(n ? { n: n, a: a, b: b } : { a: a, b: b });
        });
        if (bad) return void fail('Cada franja necesita la hora de inicio y la de fin.');
        if (!rows.length) return void fail('Añade al menos una franja.');
        save(rows);
      });
    });
  }
  // Elegir mesas en el plano: tocar una mesa marca/desmarca su casilla en picksEl (la lista sigue ahí, plegada). Amarillo = elegida; negro = ocupada a esa hora (se puede elegir y avisa).
  function pickMapDraw(mapEl, picksEl, zone, selfId, range, rows) {
    var all = rows || S.bookings, r = range(), from = new Date(r[0]).getTime(), to = new Date(r[1]).getTime();
    var sel = [].map.call(picksEl.querySelectorAll('input:checked'), function (i) { return i.value; });
    mapEl.innerHTML = zoneMapHtml(zone, function (t) {
      var oc = all.filter(function (o) { return o.id !== selfId && holds(o) && new Date(o.starts_at).getTime() < to && new Date(o.ends_at).getTime() > from && (o.table_booking_tables || []).some(function (x) { return x.table_id === t.id; }); });
      var who = oc.map(function (x) { return (x.name || 'Sin nombre') + ' ' + hm(x.starts_at) + ' (' + x.party + ' p.)'; }).join(' · ');
      if (sel.indexOf(t.id) !== -1) return { cls: 'is-sel', sub: oc.length ? '⚠ ocupada' : t.seats_max + ' p.', title: t.name + ' · elegida' + (oc.length ? ' · ⚠ ocupada: ' + who : '') };
      if (oc.length) return { cls: 'is-booked', sub: String(oc[0].name || '').split(' ')[0], title: t.name + ' · ocupada: ' + who };
      return { cls: 'is-free', sub: t.seats_max + ' p.', title: t.name + ' · libre · ' + t.seats_max + ' p.' };
    });
  }
  function pickMapWire(mapEl, picksEl, redraw) {
    mapEl.addEventListener('click', function (e) {
      var tb = e.target.closest('[data-mvt]'); if (!tb) return;
      var cb = picksEl.querySelector('input[value="' + tb.dataset.mvt + '"]'); if (cb) { cb.click(); redraw(); }
    });
    picksEl.addEventListener('change', redraw);
  }
  // Plano de una zona dentro de una ventana (sin zoom ni edición): cell(t) devuelve { cls, label, sub, title } de cada mesa.
  function zoneMapHtml(zone, cell) {
    var PW = 1660, PH = 1175, PAD = ctxList(zone).length ? 110 : 45;
    placeLoose();
    var boxes = S.tables.filter(function (t) { return t.zone_id === zone && t.active && t.pos_x != null; }).map(function (t) { var sz = tsize(t); return { t: t, cx: t.pos_x / 100 * PW, cy: t.pos_y / 100 * PH, w: sz[0] / 100 * PW, h: sz[1] / 100 * PW, r: t.rot || 0 }; });
    if (!boxes.length) return '';
    var minx = Math.min.apply(null, boxes.map(function (x) { return x.cx - x.w / 2; })), maxx = Math.max.apply(null, boxes.map(function (x) { return x.cx + x.w / 2; }));
    var miny = Math.min.apply(null, boxes.map(function (x) { return x.cy - x.h / 2; })), maxy = Math.max.apply(null, boxes.map(function (x) { return x.cy + x.h / 2; }));
    var bw = maxx - minx + 2 * PAD, bh = Math.max(maxy - miny + 2 * PAD, bw / 2.4), oy = miny - PAD - (bh - (maxy - miny + 2 * PAD)) / 2;
    return '<div class="mt-map-wrap mt-mvmap"><div class="mt-viewport" style="aspect-ratio:' + (bw / bh).toFixed(3) + '"><div class="mt-map">' +
      ctxList(zone).map(function (c) {
        if (c.k === 'col') return '<i class="mt-ctx is-col" style="left:' + ((c.x - c.s / 2 - minx + PAD) / bw * 100).toFixed(2) + '%;top:' + ((c.y - c.s / 2 - oy) / bh * 100).toFixed(2) + '%;width:' + (c.s / bw * 100).toFixed(2) + '%;height:' + (c.s / bh * 100).toFixed(2) + '%"></i>';
        return '<div class="mt-ctx' + (c.dash ? ' is-dash' : '') + (c.hatch ? ' is-hatch' : '') + (c.round ? ' is-round' : '') + '" style="left:' + ((c.x0 - minx + PAD) / bw * 100).toFixed(2) + '%;top:' + ((c.y0 - oy) / bh * 100).toFixed(2) + '%;width:' + ((c.x1 - c.x0) / bw * 100).toFixed(2) + '%;height:' + ((c.y1 - c.y0) / bh * 100).toFixed(2) + '%"><span>' + esc(c.l) + '</span></div>';
      }).join('') +
      boxes.map(function (x) {
        var t = x.t, c = cell(t);
        return '<button type="button" class="mt-t ' + c.cls + ' sh-' + esc(t.shape) + '" data-mvt="' + t.id + '" title="' + esc(c.title || t.name) + '" style="--rot:' + x.r + 'deg;left:' + ((x.cx - minx + PAD) / bw * 100).toFixed(2) + '%;top:' + ((x.cy - oy) / bh * 100).toFixed(2) + '%;width:' + (x.w / bw * 100).toFixed(2) + '%;height:' + (x.h / bh * 100).toFixed(2) + '%"><b>' + esc(t.name) + '</b>' + (c.sub ? '<i>' + esc(c.sub) + '</i>' : '') + '</button>';
      }).join('') + '</div></div></div>';
  }
  // Cambiar de mesa: se ve el plano de la sala. Tocas una mesa libre y se mueven; tocas una ocupada por otra reserva y se intercambian las mesas de ambas.
  function openMove(b) {
    var cur = (b.table_booking_tables || []).map(function (x) { return x.table_id; });
    var curNames = cur.map(function (i) { return (tableById(i) || {}).name; }).filter(Boolean).join(' + ') || '—';
    var occOf = function (t) { return S.bookings.filter(function (o) { return o.id !== b.id && holds(o) && o.starts_at < b.ends_at && o.ends_at > b.starts_at && (o.table_booking_tables || []).some(function (x) { return x.table_id === t.id; }); }); };
    var blockOf = function (t) { return S.blocks.filter(function (k) { return k.zone_id === t.zone_id && (!k.table_ids || k.table_ids.indexOf(t.id) !== -1) && new Date(k.starts_at).getTime() < new Date(b.ends_at).getTime() && new Date(k.ends_at).getTime() > new Date(b.starts_at).getTime(); })[0]; };
    var mapOf = function (zone) { return zoneMapHtml(zone, function (t) {
      if (cur.indexOf(t.id) !== -1) return { cls: 'is-sel', sub: 'esta', title: t.name + ' · mesa actual' };
      var oc = occOf(t);
      if (!oc.length) return blockOf(t) ? { cls: 'is-blocked', title: t.name + ' · bloqueada' } : { cls: 'is-free', title: t.name + ' · libre · ' + t.seats_max + ' p.' };
      var o = oc[0], st = o.status === 'seated' ? (o.bill_at ? 'bill' : o.dessert_at ? 'dessert' : 'seated') : o.status === 'pending' ? 'pending' : o.status === 'confirmed' && (o.arrived_at || o.bar_at) ? 'arrived' : 'booked';
      return { cls: 'is-' + st, sub: String(o.name || '').split(' ')[0] + (oc.length > 1 ? ' +' + (oc.length - 1) : ''), title: t.name + ' · ' + oc.map(function (x) { return (x.name || 'Sin nombre') + ' ' + hm(x.starts_at) + ' (' + x.party + ' p.)'; }).join(' · ') };
    }); };
    var zones = S.zones.filter(function (z) { return S.tables.some(function (t) { return t.zone_id === z.id && t.active; }); });
    var zsel = b.zone_id;
    var picks = [];   // mesas elegidas en el plano (varias a la vez)
    modal('<h2>Cambiar de mesa</h2><p class="ad-meta">' + esc(b.name || 'Sin nombre') + ' · ' + b.party + ' p. · ' + hm(b.starts_at) + '–' + hm(b.ends_at) + ' · ahora en mesa <b>' + esc(curNames) + '</b> de ' + esc(zoneName(b.zone_id)) + ' (amarilla)</p><p class="ad-msg is-error" id="mvMsg" hidden></p>' +
      (zones.length > 1 ? '<div class="mt-zones" role="group" id="mvZones">' + zones.map(function (z) { return '<button type="button" class="ck-chip" data-mvz="' + z.id + '" aria-pressed="' + (z.id === zsel) + '">' + esc(z.name_es) + (z.id === b.zone_id ? ' (actual)' : '') + '</button>'; }).join('') + '</div>' : '') +
      '<div id="mvMap">' + (mapOf(zsel) || '<p class="ad-empty">Esta zona no tiene el plano colocado.</p>') + '</div>' +
      '<p class="ad-meta mt-legend"><span class="mt-dot is-free"></span>Libre <span class="mt-dot is-booked"></span>Reservada <span class="mt-dot is-seated"></span>En mesa <span class="mt-dot is-blocked"></span>Bloqueada · toca una o varias mesas (otra vez para quitarla). Si eliges la mesa de otra reserva puedes <b>intercambiarlas</b> o moverla igualmente (avisa del solape).</p>' +
      '<p class="mt-mvinfo" id="mvInfo">Toca las mesas a las que quieres pasarlos (puedes elegir varias).</p>' +
      '<div class="mt-foot"><button type="button" class="ad-btn is-ghost" data-close>Cerrar</button><button type="button" class="ad-btn is-ghost" id="mvSw" hidden>Intercambiar</button><button type="button" class="ad-btn" id="mvGo" disabled>Mover</button></div>', function (m) {
      var info = m.querySelector('#mvInfo'), go = m.querySelector('#mvGo'), sw = m.querySelector('#mvSw'), em = m.querySelector('#mvMsg');
      var swapWith = null;   // reserva con la que se puede intercambiar (todas las mesas elegidas son suyas)
      function refresh() {
        em.hidden = true; swapWith = null; sw.hidden = true; go.disabled = true;
        [].forEach.call(m.querySelectorAll('.mt-t'), function (x) { x.classList.toggle('is-esel', picks.indexOf(x.dataset.mvt) !== -1); });
        if (!picks.length) { info.textContent = 'Toca las mesas a las que quieres pasarlos (puedes elegir varias)' + (zsel !== b.zone_id ? ' de ' + zoneName(zsel) + ': la reserva pasará a esa planta' : '') + '.'; return; }
        var ts = picks.map(tableById).filter(Boolean), names = ts.map(function (t) { return t.name; }).join(' + '), seats = ts.reduce(function (n, t) { return n + t.seats_max; }, 0);
        var occ = []; ts.forEach(function (t) { occOf(t).forEach(function (o) { if (cur.indexOf(t.id) === -1 && occ.indexOf(o) === -1) occ.push(o); }); });
        var same = picks.length === cur.length && picks.every(function (i) { return cur.indexOf(i) !== -1; });
        var txt = 'Mover a ' + (b.name || 'esta reserva') + ' de la mesa ' + curNames + ' a ' + (ts.length > 1 ? 'las mesas ' : 'la mesa ') + names + (zsel !== b.zone_id ? ' (' + zoneName(zsel) + ')' : '') + ' · ' + seats + ' plazas' + (b.party > seats ? ' ⚠ son ' + b.party + ': faltan ' + (b.party - seats) : '') + '.';
        if (occ.length) txt += ' ⚠ Se solapa con ' + occ.slice(0, 3).map(function (o) { return (o.name || 'Sin nombre') + ' (' + hm(o.starts_at) + ', mesa ' + (bookingTables(o).map(function (x) { return x.name; }).join('+') || '—') + ')'; }).join(', ') + (occ.length > 3 ? ' y ' + (occ.length - 3) + ' más' : '') + '.';
        // Intercambio: solo si todas las mesas elegidas son de una misma reserva ajena.
        var owners = []; ts.forEach(function (t) { var oc = occOf(t); if (cur.indexOf(t.id) !== -1 || oc.length !== 1) owners.push(null); else owners.push(oc[0]); });
        if (owners.length && owners.every(function (o) { return o && o === owners[0]; })) {
          swapWith = owners[0]; sw.hidden = false; sw.textContent = 'Intercambiar con ' + (swapWith.name || 'Sin nombre');
          txt += ' O intercambiar: ' + (b.name || 'esta reserva') + ' pasa a la mesa ' + (bookingTables(swapWith).map(function (x) { return x.name; }).join(' + ') || '—') + ' y ' + (swapWith.name || 'Sin nombre') + ' a la mesa ' + curNames + '.';
        }
        info.textContent = txt;
        go.textContent = occ.length ? 'Mover igualmente' : 'Mover'; go.disabled = same;
        if (same) info.textContent = 'Esas son ya sus mesas actuales.';
      }
      m.addEventListener('click', function (e) {
        var zb = e.target.closest('[data-mvz]');
        if (zb) {
          zsel = zb.dataset.mvz; picks = [];
          [].forEach.call(m.querySelectorAll('[data-mvz]'), function (x) { x.setAttribute('aria-pressed', String(x === zb)); });
          m.querySelector('#mvMap').innerHTML = mapOf(zsel) || '<p class="ad-empty">Esta zona no tiene el plano colocado.</p>'; refresh(); return;
        }
        var tb = e.target.closest('[data-mvt]'); if (!tb) return;
        var i = picks.indexOf(tb.dataset.mvt); if (i === -1) picks.push(tb.dataset.mvt); else picks.splice(i, 1);
        refresh();
      });
      var run = function (swap) {
        var call = function (force) { var body = { p_booking: b.id, p_tables: swap ? null : picks.slice(), p_swap_with: swap ? swap.id : null }; if (force) body.p_force = true; return api('rpc/dining_move_tables', { method: 'POST', body: body }); };
        var lock = function (v) { [].forEach.call(m.querySelectorAll('button'), function (x) { x.disabled = v; }); if (!v) refresh(); };
        lock(true);
        // Un solape no bloquea: se avisa y, si se confirma, se hace igualmente.
        call(false).catch(function (x) {
          if (!/table_busy/.test(String((x && x.message) || x))) throw x;
          if (!confirm('⚠ ' + (swap ? 'El intercambio deja a otra reserva pisada en esas mesas.' : 'Alguna de esas mesas ya está ocupada a esa hora.') + '\n\n¿Hacerlo igualmente?')) { var e0 = new Error('cancelled'); e0.silent = true; throw e0; }
          return call(true);
        })
          .then(function () { var nm = picks.map(function (i) { return (tableById(i) || {}).name; }).join(' + '); m.remove(); return done(swap ? 'Mesas intercambiadas.' : 'Reserva movida a ' + (picks.length > 1 ? 'las mesas ' : 'la mesa ') + nm + '.'); })
          .catch(function (x) { lock(false); if (x && x.silent) return; em.textContent = /function .*does not exist|PGRST202/.test(String((x && x.message) || x)) ? 'Falta activar esta función: hay que ejecutar mesas_cambiar_mesa.sql y mesas_solapes.sql en Supabase.' : errText(x); em.hidden = false; });
      };
      go.addEventListener('click', function () { if (picks.length) run(null); });
      sw.addEventListener('click', function () { if (swapWith) run(swapWith); });
    });
  }
  function chooseBooking(tb, o) {
    modal('<h2>Mesa ' + esc(tb.name) + ' · ' + esc(bandText(curBand())) + '</h2><ul class="ad-list">' + o.list.map(function (b) {
      return '<li class="ad-card"><div class="ad-date"><b>' + hm(b.starts_at) + '</b><span>' + b.party + ' p.</span></div><div><div class="ad-name">' + (b.name ? esc(b.name) : '<i>Sin nombre</i>') + '</div><div class="ad-meta">hasta ' + hm(b.ends_at) + '</div></div><div class="ad-actions"><button type="button" class="ad-btn is-small" data-pickbk="' + b.id + '">Abrir</button></div></li>';
    }).join('') + '</ul><div class="mt-foot"><button type="button" class="ad-btn is-ghost" data-close>Cerrar</button></div>', function (m) {
      m.addEventListener('click', function (e) { var p = e.target.closest('[data-pickbk]'); if (!p) return; var b = bk(p.dataset.pickbk); m.remove(); openDetail(b); });
    });
  }

  // ─── Línea de tiempo: una fila por mesa, las horas en columnas ──────
  var PXMIN = 1.7; // píxeles por minuto (≈ 100 px por hora)
  function hhmm(min) { var h = Math.floor(min / 60) % 24; return ('0' + h).slice(-2) + ':' + ('0' + (min % 60)).slice(-2); }
  function timeline() {
    var base = new Date(A.madridToISO(S.date + 'T00:00')).getTime();
    var svcs = S.services.filter(function (x) { return x.active && (!x.zone_ids || x.zone_ids.indexOf(S.zone) !== -1); });
    var t0 = svcs.length ? Math.min.apply(null, svcs.map(function (x) { return x.start_min; })) : 540;
    var t1 = svcs.length ? Math.max.apply(null, svcs.map(function (x) { return x.last_min + x.duration_min; })) : 1560;
    var rows = S.tables.filter(function (t) { return t.zone_id === S.zone && t.active; });
    var mins = function (iso) { return (new Date(iso).getTime() - base) / 60000; };
    S.bookings.forEach(function (b) { if (b.zone_id === S.zone && b.status !== 'cancelled') { t0 = Math.min(t0, Math.floor(mins(b.starts_at) / 60) * 60); t1 = Math.max(t1, Math.ceil(mins(b.ends_at) / 60) * 60); } });
    t0 = Math.floor(t0 / 60) * 60; t1 = Math.ceil(t1 / 60) * 60;
    var W = Math.round((t1 - t0) * PXMIN);
    var ticks = '';
    for (var m = t0; m < t1; m += 60) ticks += '<span class="mt-tick" style="left:' + Math.round((m - t0) * PXMIN) + 'px">' + hhmm(m) + '</span>';
    var nowMin = S.date === today() ? mins(new Date().toISOString()) : null;
    var nowLine = nowMin != null && nowMin >= t0 && nowMin <= t1 ? '<i class="mt-now" style="left:' + Math.round((nowMin - t0) * PXMIN) + 'px"></i>' : '';
    // Etiqueta con la hora actual en la cabecera (se mueve sola cada medio minuto).
    var nowLbl = nowLine ? '<span class="mt-now-lbl" style="left:' + Math.round((nowMin - t0) * PXMIN) + 'px">' + hhmm(Math.floor(nowMin) % 1440) + '</span>' : '';
    var rowsHtml = rows.map(function (t) {
      var bars = '';
      S.bookings.forEach(function (b) {
        if (b.status === 'cancelled' || !(b.table_booking_tables || []).some(function (x) { return x.table_id === t.id; })) return;
        var l = Math.round((mins(b.starts_at) - t0) * PXMIN), w = Math.max(24, Math.round((mins(b.ends_at) - mins(b.starts_at)) * PXMIN)) - 2;
        var st = b.status === 'no_show' ? 'noshow' : b.status === 'seated' ? (b.bill_at ? 'bill' : b.dessert_at ? 'dessert' : 'seated') : b.status === 'completed' ? 'done' : b.status === 'pending' ? 'pending' : b.status === 'confirmed' && (b.arrived_at || b.bar_at) ? 'arrived' : 'booked';
        var many = (b.table_booking_tables || []).length > 1, seats = seatsOf(b), over = b.party > seats;
        var arrived = b.status === 'confirmed' && !!b.arrived_at;
        var late = b.status === 'confirmed' && !b.arrived_at && S.date === today() && Date.now() - Date.parse(b.starts_at) > 15 * 60000;
        var al = allergiesOf(b).length ? ' ⚠' : '', lb = labelsOf(b).length ? ' · ' + labelsOf(b).map(function (k) { return LBL()[k]; }).join(', ') : '';
        var flags = al + lb + (arrived ? ' · llegó ' + hm(b.arrived_at) : '') + (b.status === 'seated' && b.bill_at ? ' · cuenta pedida' : b.status === 'seated' && b.dessert_at ? ' · postre' : '') + (late ? ' · ¿llega?' : '') + (b.status === 'no_show' ? ' · no vino' : '');
        bars += '<button type="button" class="mt-bar is-' + st + (arrived ? ' is-arrived' : '') + (late ? ' is-late' : '') + (over ? ' is-over' : '') + '" data-bid="' + b.id + '" style="left:' + l + 'px;width:' + w + 'px" title="' + esc((b.name || 'Sin nombre') + ' · ' + b.party + ' personas en ' + seats + ' plazas · ' + hm(b.starts_at) + '–' + hm(b.ends_at) + flags + (alText(b) ? ' · ALERGIAS: ' + alText(b) : '') + (b.notes ? ' · ' + b.notes : '')) + '"><b>' + esc(b.name || 'Sin nombre') + '</b> <span>' + b.party + '/' + seats + (many ? ' · juntas' : '') + flags + '</span></button>';
      });
      S.blocks.forEach(function (k) {
        if (k.zone_id !== t.zone_id || (k.table_ids && k.table_ids.indexOf(t.id) === -1)) return;
        var l = Math.max(0, Math.round((mins(k.starts_at) - t0) * PXMIN)), r = Math.min(W, Math.round((mins(k.ends_at) - t0) * PXMIN));
        if (r > l) bars += '<span class="mt-bar is-blocked" style="left:' + l + 'px;width:' + (r - l) + 'px" title="' + esc('Bloqueada' + (k.note ? ': ' + k.note : '')) + '"><b>' + esc(k.note || 'Bloqueada') + '</b></span>';
      });
      return '<div class="mt-row"><button type="button" class="mt-rl' + (S.sel.indexOf(t.id) !== -1 ? ' is-sel' : '') + '" data-rowtable="' + t.id + '"><b>' + esc(t.name) + '</b><small>' + t.seats_max + ' plazas</small></button>' +
        '<div class="mt-track" data-track="' + t.id + '" data-t0="' + t0 + '" style="width:' + W + 'px">' + bars + '</div></div>';
    }).join('');
    if (!rows.length) return '<p class="ad-empty">Esta zona no tiene mesas activas.</p>';
    return '<div class="mt-tl"><div class="mt-tl-in" style="min-width:' + (W + 78) + 'px"><div class="mt-row mt-head"><span class="mt-rl"></span><div class="mt-ticks" style="width:' + W + 'px" data-t0="' + t0 + '">' + ticks + nowLbl + '</div></div>' +
      '<div class="mt-body" style="--w:' + W + 'px">' + nowLine + rowsHtml + '</div></div></div>' +
      '<p class="ad-meta mt-legend"><span class="mt-dot is-booked"></span>Reservada <span class="mt-dot is-arrived"></span>Ha llegado <span class="mt-dot is-pending"></span>Pendiente <span class="mt-dot is-seated"></span>En mesa <span class="mt-dot is-dessert"></span>Postre <span class="mt-dot is-bill"></span>Cuenta pedida <span class="mt-dot is-blocked"></span>Bloqueada · en cada barra: personas/plazas de la mesa. Toca un hueco para reservar, una barra para editarla.</p>';
  }

  // ─── Lista y ficha de la reserva ────────────────────────────────────
  var PSL = { paid: 'pagada', pending: 'sin pagar', refunded: 'devuelta', retained: 'retenida', guaranteed: 'tarjeta guardada', charging: 'cobrando…', charged: 'cobrada', released: 'tarjeta liberada' };
  function dayMin(iso) { return Math.round((new Date(iso).getTime() - new Date(A.madridToISO(S.date + 'T00:00')).getTime()) / 60000); }
  function svcOf(b) { return dayMin(b.starts_at) < 17 * 60 ? 'lunch' : 'dinner'; }
  function tableNames(b) { return bookingTables(b).map(function (t) { return t.name; }).join(' + '); }
  // Estado visible: clave (color), texto y grupo para los filtros (todo = por llegar, in = en el local, done = terminada, cx = anulada).
  function stateOf(b) {
    if (b.status === 'cancelled') return { k: 'cx', t: 'Anulada', g: 'cx' };
    if (b.status === 'no_show') return { k: 'cx', t: 'No vino', g: 'cx' };
    if (b.status === 'completed') return b.cleaned_at ? { k: 'done', t: 'Terminada', g: 'done' } : { k: 'clean', t: 'Por limpiar', g: 'done' };
    if (b.status === 'seated') return b.bill_at ? { k: 'bill', t: 'Cuenta pedida', g: 'in' } : b.dessert_at ? { k: 'dessert', t: 'Postre', g: 'in' } : { k: 'seated', t: 'En mesa', g: 'in' };
    if (b.status === 'pending') return holds(b) ? { k: 'pending', t: b.deposit_cents > 0 ? 'Falta tarjeta / pago' : 'Pendiente', g: 'todo' } : { k: 'cx', t: 'Caducada', g: 'cx' };
    if (b.arrived_at || b.bar_at) return { k: 'arrived', t: b.bar_at ? 'En la barra' : 'Ha llegado', g: 'in' };
    if (S.date === today() && Date.now() - Date.parse(b.starts_at) > 15 * 60000) return { k: 'late', t: '¿Llega?', g: 'todo' };
    return { k: 'booked', t: 'Confirmada', g: 'todo' };
  }
  // El siguiente paso del servicio: es el único botón que se ve en la fila.
  function nextAct(b) {
    if (b.status === 'confirmed' && !b.arrived_at) return S.date <= today() ? ['arrive', 'Ha llegado'] : null;
    if (b.status === 'confirmed') return ['seat', 'Sentar'];
    if (b.status === 'seated') return b.bill_at ? ['done', 'Terminada'] : ['bill', 'Cuenta pedida'];
    if (b.status === 'completed' && !b.cleaned_at) return ['clean', 'Mesa limpia'];
    return null;
  }
  function payTags(b) {
    var pay = b.card_last4 && b.payment_status === 'guaranteed' ? '<span class="ad-tag is-green">Tarjeta ' + esc(b.card_brand || '') + ' ····' + esc(b.card_last4) + ' · garantía ' + eur(b.deposit_cents) + '</span>' :
      b.deposit_cents > 0 && b.payment_status !== 'free' ? '<span class="ad-tag ' + (b.payment_status === 'paid' || b.payment_status === 'charged' ? 'is-green' : b.payment_status === 'pending' ? 'is-red' : '') + '">' + eur(b.deposit_cents) + ' · ' + (PSL[b.payment_status] || b.payment_status) + (b.late_cancel && b.payment_status === 'guaranteed' ? ' · anulada tarde' : '') + '</span>' : '';
    pay += b.cancelled_by === 'restaurant' && b.status === 'cancelled' ? '<span class="ad-tag">Anulada por el restaurante</span>' : '';
    pay += b.waive_reason ? '<span class="ad-tag is-green" title="' + esc(b.waive_reason) + '">Sin coste (excepción): ' + esc(b.waive_reason.length > 60 ? b.waive_reason.slice(0, 57) + '…' : b.waive_reason) + '</span>' : '';
    return pay + trTag(b);
  }
  function custTags(b, noAlerts) {   // noAlerts: la ficha ya enseña alergias y bloqueo en sus propios avisos
    var n = noteOf(b) || {}, c = S.crmMap[ckey(b)] || {};
    return (n.blocked && !noAlerts ? '<span class="ad-tag is-red">Cliente bloqueado</span>' : '') + (noAlerts ? labelsOf(b) : tagsOf(b)).map(tagHtml).join('') + tierTag(tierOf(c.visits, c.spend_cents)) +
      (b.kind && b.kind !== 'normal' ? '<span class="ad-tag">' + esc(BK_KIND[b.kind] || b.kind) + '</span>' : '') +
      (n.customer_type === 'empresa' ? '<span class="ad-tag">Empresa' + (n.company ? ': ' + esc(n.company) : '') + (n.balance_cents ? ' · saldo ' + eur(n.balance_cents) : '') + '</span>' : '') +
      (n.customer_type === 'grupo' ? '<span class="ad-tag">Consumo interno</span>' : '');
  }
  function rowHtml(b) {
    var st = stateOf(b), tn = tableNames(b), nx = nextAct(b), cnote = String((noteOf(b) || {}).note || '').trim(), rnote = String(b.notes || '').trim();
    // Las dos notas a la vista: la de esta reserva y el comentario sobre el cliente (antes solo salía una y la de la reserva tapaba a la otra).
    var note = rnote && cnote && rnote !== cnote ? rnote + '” · Cliente: “' + cnote : (rnote || cnote);
    var over = tn && b.party > seatsOf(b);
    var badges = custTags(b) + (b.payment_status === 'pending' && b.deposit_cents > 0 ? '<span class="ad-tag is-red">' + eur(b.deposit_cents) + ' sin pagar</span>' : '') + (b.grow_party && b.status === 'confirmed' ? '<span class="ad-tag is-red">Ampliación a ' + b.grow_party + ' sin aceptar</span>' : '');
    return '<li class="rc-row is-' + st.k + '" data-svc="' + svcOf(b) + '" data-st="' + st.g + '"' + (st.g === 'cx' ? ' data-cx="1"' : '') + ' data-q="' + esc(plainText([b.name, b.email, b.ref, b.phone, tn].join(' ')) + ' ' + String(b.phone || '').replace(/\D/g, '')) + '">' +
      '<button type="button" class="rc-open" data-open="' + b.id + '">' +
      '<span class="rc-time">' + hm(b.starts_at) + '</span><span class="rc-pax"><b>' + b.party + '</b><small>pax</small></span>' +
      '<span class="rc-who"><span class="rc-name">' + (b.name ? esc(b.name) : '<i>Sin nombre</i>') + '</span>' +
      (badges ? '<span class="rc-tags">' + badges + '</span>' : '') +
      '<span class="rc-sub"><b class="rc-tbl' + (over ? ' is-over' : '') + '">' + (tn ? 'Mesa ' + esc(tn) : 'Sin mesa') + (over ? ' · faltan ' + (b.party - seatsOf(b)) : '') + '</b> · ' + esc(zoneName(b.zone_id)) + (note ? ' · “' + esc(note) + '”' : '') + '</span></span></button>' +
      '<span class="rc-st">' + st.t + '</span>' +
      '<span class="rc-act">' + (nx ? '<button type="button" class="ad-btn is-small" data-act="' + nx[0] + '" data-id="' + b.id + '">' + nx[1] + '</button>' : '') + '</span></li>';
  }
  function listHtml() {
    if (!S.bookings.length) return '<div class="rc-none"><p>No hay reservas este día.</p><button type="button" class="ad-btn" data-newbk="1">+ Nueva reserva</button></div>';
    var out = '', cur = '';
    S.bookings.forEach(function (b) {
      var g = svcOf(b);
      if (g !== cur) { cur = g; out += '<li class="rc-group" data-group="' + g + '">' + (g === 'lunch' ? 'Comida' : 'Cena') + '</li>'; }
      out += rowHtml(b);
    });
    return out;
  }
  // Resumen del día: comida y cena (con lo que ocupa cada planta), quién falta por llegar y quién está dentro.
  function summaryHtml() {
    var live = S.bookings.filter(function (b) { return holds(b) || b.status === 'completed'; });
    var sum = function (l) { return l.reduce(function (n, b) { return n + b.party; }, 0); };
    var tile = function (kind, val, title, list, sub) {
      var on = (kind === 's' ? S.dayS : S.dayF) === val;
      return '<button type="button" class="rc-tile" data-' + (kind === 's' ? 'svc' : 'flt') + 'btn="' + val + '" aria-pressed="' + on + '"><span>' + title + '</span><b>' + sum(list) + '<small> pax</small></b><em>' + (sub || (list.length + (list.length === 1 ? ' reserva' : ' reservas'))) + '</em></button>';
    };
    var byZone = function (l) {
      return S.zones.map(function (z) {
        var p = sum(l.filter(function (b) { return b.zone_id === z.id; })); if (!p) return '';
        var seats = S.tables.filter(function (t) { return t.zone_id === z.id && t.active; }).reduce(function (n, t) { return n + t.seats_max; }, 0);
        return esc(z.name_es) + ' ' + p + (seats ? '/' + seats : '');
      }).filter(Boolean).join(' · ');
    };
    var lunch = live.filter(function (b) { return svcOf(b) === 'lunch'; }), dinner = live.filter(function (b) { return svcOf(b) === 'dinner'; });
    var todo = S.bookings.filter(function (b) { return holds(b) && stateOf(b).g === 'todo'; }), inside = S.bookings.filter(function (b) { return holds(b) && stateOf(b).g === 'in'; });
    var deposits = S.bookings.filter(function (b) { return b.payment_status === 'paid'; }).reduce(function (n, b) { return n + b.deposit_cents; }, 0);
    return '<div class="rc-tiles">' + tile('s', 'lunch', 'Comida', lunch, byZone(lunch)) + tile('s', 'dinner', 'Cena', dinner, byZone(dinner)) + tile('f', 'todo', 'Por llegar', todo) + tile('f', 'in', 'En el local', inside) + '</div>' +
      (deposits ? '<p class="ad-meta">Fianzas cobradas: <b>' + eur(deposits) + '</b></p>' : '');
  }
  function weekHtml() {
    var from = weekFrom(), out = '';
    for (var i = 0; i < 7; i++) {
      var d = addDays(from, i), dt = new Date(d + 'T12:00:00Z');
      var rows = (S.week || []).filter(function (b) { return holds(b) || b.status === 'completed'; }).filter(function (b) { var t = new Date(b.starts_at).getTime(); return t >= new Date(A.madridToISO(d + 'T05:00')).getTime() && t < new Date(A.madridToISO(addDays(d, 1) + 'T05:00')).getTime(); });
      var pax = rows.reduce(function (n, b) { return n + b.party; }, 0);
      out += '<button type="button" class="rc-day' + (d === today() ? ' is-today' : '') + '" data-goday="' + d + '" aria-pressed="' + (d === S.date) + '"><span>' + (d === today() ? 'hoy' : new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'short' }).format(dt)) + '</span><b>' + dt.getUTCDate() + '</b><em>' + (pax ? pax + ' pax' : '—') + '</em></button>';
    }
    return '<div class="rc-week">' + out + '</div>';
  }
  function filtersHtml() {
    var cxN = S.bookings.filter(function (b) { return stateOf(b).g === 'cx'; }).length;
    return '<div class="rc-filters" role="group">' + [['all', 'Todas'], ['todo', 'Por llegar'], ['in', 'En el local'], ['done', 'Terminadas'], ['cx', 'Anuladas' + (cxN ? ' (' + cxN + ')' : '')]].map(function (f) {
      return '<button type="button" class="ck-chip" data-fltbtn="' + f[0] + '" aria-pressed="' + (S.dayF === f[0]) + '">' + f[1] + '</button>';
    }).join('') + '</div>';
  }
  // Todo lo que se puede hacer con una reserva. Se usa en la ficha lateral.
  function actionsOf(b) {
    var a = {}, cancelled = b.status === 'cancelled' || b.status === 'no_show';
    var add = function (g, act, label, cls, title) { (a[g] = a[g] || []).push('<button type="button" class="ad-btn' + (cls ? ' ' + cls : '') + '" data-act="' + act + '" data-id="' + b.id + '"' + (title ? ' title="' + title + '"' : '') + '>' + label + '</button>'); };
    if (b.status === 'confirmed' && !b.arrived_at) add('go', 'arrive', 'Ha llegado');
    if (b.status === 'confirmed' && !b.arrived_at && !b.bar_at) add('go', 'arrivebar', 'En la barra', 'is-ghost');
    if (b.status === 'confirmed' || b.status === 'pending') add('go', 'seat', 'Sentar', b.arrived_at ? '' : 'is-ghost');
    if (b.status === 'seated' && !b.dessert_at) add('go', 'dessert', 'Postre', 'is-ghost');
    if (b.status === 'seated' && !b.bill_at) add('go', 'bill', 'Cuenta pedida');
    if (b.status === 'seated') add('go', 'done', 'Terminada', b.bill_at ? '' : 'is-ghost');
    if (b.status === 'completed' && !b.cleaned_at) add('go', 'clean', 'Mesa limpia');
    if (!cancelled && b.status !== 'completed') { add('manage', 'edit', 'Editar / ampliar', 'is-ghost'); add('manage', 'move', 'Cambiar de mesa', 'is-ghost'); }
    else add('manage', 'edit', 'Abrir completa', 'is-ghost');
    if (b.status === 'seated') add('manage', 'unseat', 'Deshacer sentado', 'is-ghost', 'Si la sentaste sin querer: vuelve a Confirmada');
    if (b.status === 'completed') add('manage', 'reseat', 'Volver a sentada', 'is-ghost', 'Si la liberaste sin querer');
    if (b.grow_party && b.status === 'confirmed') add('manage', 'growcancel', 'Retirar ampliación', 'is-ghost');
    if (b.status === 'confirmed') add('out', 'noshow', 'No vino', 'is-ghost');
    // Con tarjeta de garantía, «No vino» cobra la penalización. Estas dos opciones sirven para cuando se acepta su excusa: no se cobra nada y la tarjeta queda liberada.
    if (b.status === 'confirmed' && b.payment_status === 'guaranteed' && can('tables_charge')) add('out', 'noshowfree', 'No vino · sin cobrar', 'is-ghost');
    if (b.payment_status === 'guaranteed' && can('tables_charge') && (b.status === 'no_show' || (b.status === 'cancelled' && b.late_cancel))) add('out', 'forgive', 'Perdonar: no cobrar', 'is-ghost');
    if (!cancelled && b.status !== 'completed') { add('out', 'cancel', 'Anular', 'is-danger'); add('out', 'cancelrest', 'Anular por el restaurante', 'is-ghost', 'La anulamos nosotros: no se cobra nada ni cuenta como anulación del cliente'); }
    if (can('tables_charge') && b.payment_status === 'guaranteed' && (b.status === 'no_show' || b.late_cancel || (b.status === 'confirmed' && new Date(b.starts_at).getTime() < Date.now()))) add('out', 'charge', 'Cobrar ' + eur(b.deposit_cents) + ' a la tarjeta', 'is-danger');
    if ((b.payment_status === 'paid' || b.payment_status === 'retained' || b.payment_status === 'charged') && b.deposit_cents > 0) add('out', 'refund', 'Devolver fianza', 'is-ghost');
    return a;
  }
  function contactLinks(b) {
    var tel = String(b.phone || '').replace(/[^0-9+]/g, ''), wa = tel.replace(/\D/g, ''), out = '';
    if (wa.length === 9 && /^[67]/.test(wa)) wa = '34' + wa;
    if (tel) out += '<a class="ad-btn is-ghost" href="tel:' + esc(tel) + '">Llamar</a><a class="ad-btn is-ghost" href="https://wa.me/' + esc(wa) + '" target="_blank" rel="noopener">WhatsApp</a>';
    if (b.email) out += '<a class="ad-btn is-ghost" href="mailto:' + esc(b.email) + '?subject=' + encodeURIComponent('Tu reserva en ROCE · ' + b.ref) + '&body=' + encodeURIComponent('Hola ' + String(b.name || '').split(' ')[0] + ',\n\nSobre tu reserva ' + b.ref + ' (' + dayTimeLabel(b.starts_at) + ', ' + b.party + ' personas):\n\n') + '">Email</a>';
    return out;
  }
  function detailHtml(b) {
    var st = stateOf(b), a = actionsOf(b), n = noteOf(b) || {}, c = S.crmMap[ckey(b)] || {}, tn = tableNames(b), links = contactLinks(b), al = alText(b), tags = custTags(b, true), pay = payTags(b);
    var fact = function (k, v) { return '<div><span>' + k + '</span><b>' + v + '</b></div>'; };
    var hist = [c.visits ? c.visits + (c.visits === 1 ? ' visita' : ' visitas') : 'Primera vez', c.last_visit ? 'última ' + new Date(c.last_visit).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : '', c.no_shows ? c.no_shows + ' no-show' : '', c.spend_cents ? 'gasto ' + eur(c.spend_cents) : ''].filter(Boolean).join(' · ');
    return '<header class="rc-dh is-' + st.k + '"><div class="rc-dh-top"><span class="rc-st">' + st.t + '</span><button type="button" class="rc-x" data-close aria-label="Cerrar">✕</button></div>' +
      '<h2>' + (b.name ? esc(b.name) : 'Sin nombre') + '</h2><p>' + esc(dayTimeLabel(b.starts_at)) + ' · hasta las ' + hm(b.ends_at) + '</p></header>' +
      '<div class="rc-facts">' + fact('Hora', hm(b.starts_at)) + fact('Personas', b.party) + fact('Mesa', tn ? esc(tn) : '—') + fact('Planta', esc(zoneName(b.zone_id))) + '</div>' +
      (a.go ? '<div class="rc-go">' + a.go.join('') + '</div>' : '') +
      (al ? '<p class="rc-alert">⚠ Alergias: ' + esc(al) + '</p>' : '') +
      (n.blocked ? '<p class="rc-alert">⛔ Cliente bloqueado' + (n.blocked_reason ? ': ' + esc(n.blocked_reason) : '') + '</p>' : '') +
      (b.grow_party && b.status === 'confirmed' ? '<p class="rc-alert">Ampliación a ' + b.grow_party + ' personas sin aceptar (garantía ' + eur(b.grow_deposit_cents) + '). Sigue contando ' + b.party + '.</p>' : '') +
      (b.notes ? '<div class="rc-sec"><h3>Notas de la reserva</h3><p>' + esc(b.notes) + '</p></div>' : '') +
      (n.note ? '<div class="rc-sec"><h3>Nota del cliente</h3><p>' + esc(n.note) + '</p></div>' : '') +
      '<div class="rc-sec"><h3>Cliente</h3>' + (tags ? '<p class="rc-tags">' + tags + '</p>' : '') + '<p>' + esc([b.phone, b.email].filter(Boolean).join(' · ') || 'Sin datos de contacto') + '</p>' + (ckey(b) ? '<p class="ad-meta">' + hist + '</p>' : '') + (links ? '<div class="rc-btns">' + links + '</div>' : '') + '</div>' +
      (pay ? '<div class="rc-sec"><h3>Pago y garantía</h3><p class="rc-tags">' + pay + '</p></div>' : '') +
      (a.manage ? '<div class="rc-sec"><h3>Gestionar</h3><div class="rc-btns">' + a.manage.join('') + '</div></div>' : '') +
      (a.out ? '<div class="rc-sec"><h3>No viene / anular</h3><div class="rc-btns">' + a.out.join('') + '</div></div>' : '') +
      '<p class="rc-foot-ref">' + esc(b.ref) + (b.source === 'admin' ? ' · creada en el panel' : ' · reserva web') + (b.prescriber ? ' · prescriptor: ' + esc(presName(b.prescriber)) : '') + (b.reconfirmed_at ? ' · reconfirmada' : '') + '</p>';
  }
  function paintDetail() {
    var d = S.drawer; if (!d) return;
    if (!document.body.contains(d.el)) { S.drawer = null; return; }
    var b = bk(d.id); if (!b) { S.drawer = null; d.el.remove(); return; }
    var sheet = d.el.firstChild, top = sheet.scrollTop;
    sheet.innerHTML = detailHtml(b); sheet.setAttribute('aria-label', 'Reserva de ' + (b.name || 'sin nombre')); sheet.scrollTop = top;
  }
  function openDetail(b) {
    if (!b) return;
    var m = A.ui.modal('', null, { sheet: 'rc-drawer' });
    m.classList.add('rc-side');
    S.drawer = { id: b.id, el: m };
    paintDetail();
    m.addEventListener('click', function (e) {
      var t = e.target.closest('button[data-act]'); if (!t) return;
      var cur = bk(t.dataset.id); if (!cur) return;
      if (t.dataset.act === 'edit' || t.dataset.act === 'move') { m.remove(); S.drawer = null; }
      runAct(cur, t.dataset.act, t);
    });
  }

  function plainText(x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(); }
  // Filtra la lista sin volver a pintar la pantalla (así no se pierde el foco al escribir).
  function applySearch() {
    var list = document.getElementById('mtList'), none = document.getElementById('mtQNone'); if (!list || !none) return;
    var q = plainText(S.dayQ), words = q.split(/\s+/).filter(Boolean), shown = 0, rows = list.querySelectorAll('li[data-q]');
    [].forEach.call(rows, function (li) {
      var ok = words.length ? words.every(function (w) { return li.dataset.q.indexOf(w) !== -1; })
        : (S.dayS === 'all' || li.dataset.svc === S.dayS) && (S.dayF === 'all' ? !li.dataset.cx : li.dataset.st === S.dayF);
      li.hidden = !ok; if (ok) shown++;
    });
    // La cabecera de comida / cena solo sale si debajo queda alguna reserva, con su recuento.
    [].forEach.call(list.querySelectorAll('li.rc-group'), function (h) {
      var vis = [].filter.call(list.querySelectorAll('li[data-svc="' + h.dataset.group + '"]'), function (li) { return !li.hidden; });
      h.hidden = !vis.length;
      h.textContent = (h.dataset.group === 'lunch' ? 'Comida' : 'Cena') + ' · ' + vis.length + (vis.length === 1 ? ' reserva' : ' reservas');
    });
    none.hidden = !(rows.length && !shown);
    none.textContent = words.length ? 'Ninguna reserva de este día coincide con «' + S.dayQ.trim() + '».' : 'No hay reservas con este filtro.';
  }
  root.addEventListener('input', function (e) { if (e.target.id === 'mtQ') { S.dayQ = e.target.value; applySearch(); } });

  // Personas que llegan en cada hora de la zona (para no cargar un turno). En rojo si pasa el límite «por hora de llegada» del servicio.
  function arrivalsStrip() {
    var zb = S.bookings.filter(function (b) { return b.zone_id === S.zone && holds(b); }); if (!zb.length) return '';
    var base = new Date(A.madridToISO(S.date + 'T00:00')).getTime(), hours = {}, quarters = {};
    zb.forEach(function (b) {
      var m = Math.round((new Date(b.starts_at).getTime() - base) / 60000), h = Math.floor(m / 60) * 60, q = Math.floor(m / 15) * 15;
      hours[h] = (hours[h] || 0) + b.party; quarters[q] = (quarters[q] || 0) + b.party;
    });
    var lim = zoneServices().reduce(function (n, x) { var v = +x.pace_covers || 0; return v && (!n || v < n) ? v : n; }, 0);
    var chips = Object.keys(hours).map(Number).sort(function (a, b) { return a - b; }).map(function (h) {
      var det = [0, 15, 30, 45].map(function (d) { return quarters[h + d] ? hhmm(h + d) + ': ' + quarters[h + d] : ''; }).filter(Boolean).join(' · '), over = lim && hours[h] > lim;
      return '<span class="mt-arr' + (over ? ' is-over' : '') + '" title="' + esc(det + (over ? ' · pasa de ' + lim + ' por hora' : '')) + '"><b>' + hhmm(h) + '</b> ' + hours[h] + ' p.' + (over ? ' ⚠' : '') + '</span>';
    }).join('');
    return '<div class="mt-arrs"><span class="ad-meta">Llegadas por hora:</span>' + chips + (lim ? '<span class="ad-meta">límite ' + lim + ' por hora</span>' : '') + '</div>';
  }
  // Lo que hay en la franja elegida, legible sin entrar en la lista (en el mapa los nombres no siempre caben).
  function bandBookings(iso) {
    var from = new Date(iso).getTime(), to = from + (S.bandLen || 60) * 60000;
    var rows = S.bookings.filter(function (b) { return b.zone_id === S.zone && holds(b) && new Date(b.starts_at).getTime() < to && new Date(b.ends_at).getTime() > from; })
      .sort(function (a, b) { return new Date(a.starts_at) - new Date(b.starts_at); });
    if (!rows.length) return '';
    return '<div class="mt-bandlist"><span class="ad-meta">En esta franja:</span><ul>' + rows.map(function (b) {
      var tn = bookingTables(b).map(function (t) { return t.name; }).join('+'), fl = b.status === 'seated' ? (b.bill_at ? ' · cuenta' : b.dessert_at ? ' · postre' : ' · en mesa') : b.status === 'confirmed' && b.arrived_at ? ' · llegó' : '';
      return '<li><button type="button" data-bid="' + b.id + '"><b>' + hm(b.starts_at) + '</b> ' + esc(b.name || 'Sin nombre') + ' · ' + b.party + ' p. · mesa ' + esc(tn || '—') + esc(fl) + '</button></li>';
    }).join('') + '</ul></div>';
  }
  // Cuánta gente llega a cada hora (las dos plantas): «13:00 · 2p 5p 3p 4p · 4 reservas, 14 personas».
  function hoursView() {
    var by = {}, order = [];
    S.bookings.filter(function (b) { return holds(b) || b.status === 'completed'; }).sort(function (a, b) { return new Date(a.starts_at) - new Date(b.starts_at); }).forEach(function (b) {
      var k = hm(b.starts_at); if (!by[k]) { by[k] = []; order.push(k); } by[k].push(b);
    });
    if (!order.length) return '<p class="ad-empty">No hay reservas este día.</p>';
    var totR = 0, totP = 0;
    var rows = order.map(function (k) {
      var list = by[k], p = list.reduce(function (n, b) { return n + b.party; }, 0); totR += list.length; totP += p;
      return '<li><b class="mt-hh">' + k + '</b><span class="mt-hchips">' + list.map(function (b) {
        var tn = bookingTables(b).map(function (t) { return t.name; }).join('+');
        return '<button type="button" data-bid="' + b.id + '"><b>' + b.party + 'p</b> ' + esc(b.name || 'Sin nombre') + (tn ? ' · mesa ' + esc(tn) : '') + (b.zone_id !== 'alta' ? ' · ' + esc(zoneName(b.zone_id)) : '') + '</button>';
      }).join('') + '</span><span class="mt-htot">' + list.length + (list.length === 1 ? ' reserva' : ' reservas') + ' · <b>' + p + ' p.</b></span></li>';
    }).join('');
    return '<ul class="mt-hours">' + rows + '</ul><p class="ad-meta"><b>Total del día:</b> ' + totR + ' reservas · ' + totP + ' personas.</p>';
  }
  function renderDay(body) {
    var prevEl = root.querySelector('.mt-tl'), prevScroll = prevEl ? prevEl.scrollLeft : null;
    var prevMap = root.querySelector('.mt-scroll'), prevMapX = prevMap ? prevMap.scrollLeft : 0, prevMapKey = S.mapKey;
    var ae = document.activeElement, qSel = ae && ae.id === 'mtQ' ? [ae.selectionStart, ae.selectionEnd] : null;
    if (S.dayQDate !== S.date) { S.dayQ = ''; S.dayF = 'all'; S.dayS = 'all'; S.dayQDate = S.date; qSel = null; }
    var bands = bandList(), band = curBand(); useBand(band);
    var iso = at(S.date, S.time);
    var plan = S.mode === 'map' || S.mode === 'timeline';

    var zones = S.zones.filter(function (z) { return S.tables.some(function (t) { return t.zone_id === z.id; }); });
    // El plano se recorta a donde hay mesas (con un margen) para que se vean grandes.
    var PW = 1660, PH = 1175, PAD = ctxList(S.zone).length ? 110 : 45;
    placeLoose();
    var zt = S.tables.filter(function (t) { return t.zone_id === S.zone && t.pos_x != null; });
    var E = S.edit && S.mode === 'map' ? S.edit : null;   // modo "Editar plano"
    var boxes = zt.map(function (t) { var sz = tsize(t), c = E && E.ch[t.id], px = c ? c.pos_x : t.pos_x, py = c ? c.pos_y : t.pos_y; return { t: t, cx: px / 100 * PW, cy: py / 100 * PH, w: sz[0] / 100 * PW, h: sz[1] / 100 * PW, r: c && c.rot != null ? c.rot : (t.rot || 0) }; });
    var minx = Math.min.apply(null, boxes.map(function (b) { return b.cx - b.w / 2; })), maxx = Math.max.apply(null, boxes.map(function (b) { return b.cx + b.w / 2; }));
    var miny = Math.min.apply(null, boxes.map(function (b) { return b.cy - b.h / 2; })), maxy = Math.max.apply(null, boxes.map(function (b) { return b.cy + b.h / 2; }));
    if (!boxes.length) { minx = 0; maxx = PW; miny = 0; maxy = PH; }
    var bw = maxx - minx + 2 * PAD, bh = Math.max(maxy - miny + 2 * PAD, bw / 2.4), oy = miny - PAD - (bh - (maxy - miny + 2 * PAD)) / 2;
    if (E) {
      // Al editar, el encuadre queda fijo (sin saltos al mover) e incluye también los elementos del local.
      if (!E.boxes[S.zone]) {
        var ex = [minx, maxx], ey = [miny, maxy];
        ctxList(S.zone).forEach(function (c) { if (c.k === 'col') { ex.push(c.x - c.s / 2, c.x + c.s / 2); ey.push(c.y - c.s / 2, c.y + c.s / 2); } else { ex.push(c.x0, c.x1); ey.push(c.y0, c.y1); } });
        var ax = Math.min.apply(null, ex), bx = Math.max.apply(null, ex), ay = Math.min.apply(null, ey), by = Math.max.apply(null, ey), p2 = 70;
        var w2 = bx - ax + 2 * p2, h2 = Math.max(by - ay + 2 * p2, w2 / 2.4);
        E.boxes[S.zone] = { minx: ax, PAD: p2, bw: w2, bh: h2, oy: ay - p2 - (h2 - (by - ay + 2 * p2)) / 2 };
      }
      var eb = E.boxes[S.zone]; minx = eb.minx; PAD = eb.PAD; bw = eb.bw; bh = eb.bh; oy = eb.oy;
    }
    var minTable = boxes.length ? Math.min.apply(null, boxes.map(function (b) { return Math.min(b.w, b.h); })) : 0;
    // Ancho mínimo del plano para que se lean los nombres: antes pedía hasta 1700 px (en el móvil, casi cinco pantallas). Ahora se ve casi entero; con +, − o pellizcando se acerca.
    var mapCap = window.innerWidth < 700 ? Math.round(window.innerWidth * 1.5) : 1200;
    var mapMin = !E && minTable ? Math.round(Math.min(mapCap, 38 * bw / minTable)) : 0;
    var map = '<div class="mt-map-wrap is-names"><div class="mt-scroll"><div class="mt-viewport" style="aspect-ratio:' + (bw / bh).toFixed(3) + (mapMin ? ';min-width:' + mapMin + 'px' : '') + '"><div class="mt-zoom"><button type="button" data-zoom="1" aria-label="Acercar">+</button><button type="button" data-zoom="-1" aria-label="Alejar">−</button><button type="button" data-zoom="0" aria-label="Ver todo">⤢</button></div><div class="mt-map' + (E ? ' is-edit' : '') + '">' +
      ctxList(S.zone).map(function (c) {
        var cs = E && E.csel === c.id ? ' is-csel' : '', da = E ? ' data-ctx="' + esc(c.id) + '"' : '';
        if (c.k === 'col') { var cl = ((c.x - c.s / 2 - minx + PAD) / bw * 100).toFixed(2), ct = ((c.y - c.s / 2 - oy) / bh * 100).toFixed(2); return '<i class="mt-ctx is-col' + cs + '"' + da + ' style="left:' + cl + '%;top:' + ct + '%;width:' + (c.s / bw * 100).toFixed(2) + '%;height:' + (c.s / bh * 100).toFixed(2) + '%"></i>'; }
        return '<div class="mt-ctx' + (c.dash ? ' is-dash' : '') + (c.hatch ? ' is-hatch' : '') + (c.round ? ' is-round' : '') + cs + '"' + da + ' style="left:' + ((c.x0 - minx + PAD) / bw * 100).toFixed(2) + '%;top:' + ((c.y0 - oy) / bh * 100).toFixed(2) + '%;width:' + ((c.x1 - c.x0) / bw * 100).toFixed(2) + '%;height:' + ((c.y1 - c.y0) / bh * 100).toFixed(2) + '%"><span>' + esc(c.l) + '</span>' + (cs ? '<b class="mt-rz" aria-label="Cambiar tamaño"></b>' : '') + '</div>';
      }).join('') +
      joinLinks(boxes, iso, minx, PAD, oy, bw, bh) +
      boxes.map(function (b) {
        var t = b.t, o = occupancy(t, iso);
        var tip = t.name + ' · ' + t.seats_max + ' p.' + (o.booking ? o.list.map(function (x) { return ' · ' + hm(x.starts_at) + ' ' + (x.name || 'Sin nombre') + ' (' + x.party + ')'; }).join('') + (o.state === 'dessert' ? ' · postre' : o.state === 'bill' ? ' · cuenta pedida' : '') : o.block ? ' · bloqueada' + (o.block.note ? ': ' + o.block.note : '') : '');
        return '<button type="button" class="mt-t is-' + (o.list.length > 1 ? 'split' : o.state) + (S.sel.indexOf(t.id) !== -1 ? ' is-sel' : '') + (E && E.sel === t.id ? ' is-esel' : '') + ' sh-' + esc(t.shape) + '" data-table="' + t.id + '" title="' + esc(tip) + '" style="--rot:' + b.r + 'deg;left:' + ((b.cx - minx + PAD) / bw * 100).toFixed(2) + '%;top:' + ((b.cy - oy) / bh * 100).toFixed(2) + '%;width:' + (b.w / bw * 100).toFixed(2) + '%;height:' + (b.h / bh * 100).toFixed(2) + '%">' +
          (o.list.length > 1 ? splitHalves(o.list) : '') + '<b>' + esc(t.name) + '</b>' + (o.list.length > 1 ? '' : o.booking ? '<i class="mt-nm">' + esc(o.booking.name || 'Sin nombre') + '</i><i class="mt-th">' + hm(o.booking.starts_at) + '</i>' : '<i class="mt-cap">(' + t.seats_max + 'p)</i>') + '</button>';
      }).join('') + '</div></div></div>' +
      editBar(E) +
      '<p class="ad-meta mt-legend"><span class="mt-dot is-free"></span>Libre <span class="mt-dot is-booked"></span>Reservada <span class="mt-dot is-arrived"></span>Ha llegado <span class="mt-dot is-pending"></span>Pendiente de pago <span class="mt-dot is-seated"></span>En mesa <span class="mt-dot is-dessert"></span>Postre <span class="mt-dot is-bill"></span>Cuenta pedida <span class="mt-dot is-blocked"></span>Bloqueada · cada mesa muestra lo que la ocupa en algún momento de la franja. Si hay dos reservas en la misma mesa, sale partida en diagonal: una mitad para cada una.</p></div>';

    var listBlock = '<div class="rc-listhead">' + (S.mode === 'list' ? '' : '<h2 class="ad-sub">Reservas del día</h2>') +
      '<input type="search" id="mtQ" class="mt-q" placeholder="Buscar por nombre, teléfono, email o mesa" aria-label="Buscar en las reservas del día" autocomplete="off" value="' + esc(S.dayQ || '') + '">' + filtersHtml() + '</div>' +
      '<p class="ad-empty" id="mtQNone" hidden></p><ul class="rc-list" id="mtList">' + listHtml() + '</ul>';
    var planBar = '<div class="ad-bar mt-mapbar"><div class="mt-zones" role="group">' + zones.map(function (z) { return '<button type="button" class="ck-chip" data-zone="' + z.id + '" aria-pressed="' + (z.id === S.zone) + '">' + esc(z.name_es) + '</button>'; }).join('') + '</div>' +
      '<button type="button" class="ad-btn is-small ' + (S.join ? '' : 'is-ghost') + '" id="mtJoin">' + (S.join ? 'Terminar de juntar' : 'Juntar mesas') + '</button>' +
      (S.mode === 'map' ? '<span class="mt-time"><button type="button" class="ad-btn is-ghost is-small" data-tstep="-1" aria-label="Franja anterior">‹</button><label>Franja <select id="mtTime">' + bands.map(function (x) { return '<option value="' + bandKey(x) + '"' + (bandKey(x) === S.band ? ' selected' : '') + '>' + esc(bandText(x)) + '</option>'; }).join('') + '</select></label><button type="button" class="ad-btn is-ghost is-small" data-tstep="1" aria-label="Franja siguiente">›</button>' + (can('tables_config') ? '<button type="button" class="ad-btn is-ghost is-small" id="mtBands">Personalizar franjas</button>' : '') + '</span>' : '') + '</div>';

    body.innerHTML =
      '<div class="rc-top"><div class="rc-title"><h2 class="mt-date">' + esc(dayLabel(S.date)) + '</h2><div class="mt-day"><button class="ad-btn is-ghost is-small" data-dayn="-1" aria-label="Día anterior">←</button>' +
      '<input type="date" id="mtDate" aria-label="Día" value="' + S.date + '"><button class="ad-btn is-ghost is-small" data-dayn="1" aria-label="Día siguiente">→</button>' +
      '<button class="ad-btn is-ghost is-small" data-dayn="0">Hoy</button></div></div>' +
      '<span class="mt-topbtns">' + (can('tables_blocks') ? '<button class="ad-btn is-ghost" id="mtHold" type="button">Bloquear mesa</button>' : '') + '<button class="ad-btn is-ghost" id="mtPrint" type="button">Imprimir día</button><button class="ad-btn rc-new-btn" id="mtNew" type="button">+ Nueva reserva</button></span></div>' +
      weekHtml() + summaryHtml() +
      '<div class="mt-vtoggle" role="group">' + [['list', 'Lista'], ['map', 'Mapa'], ['timeline', 'Línea de tiempo'], ['hours', 'Por horas']].map(function (v) { return '<button type="button" class="ck-chip" data-mode="' + v[0] + '" aria-pressed="' + (S.mode === v[0]) + '">' + v[1] + '</button>'; }).join('') + '</div>' +
      (plan ? planBar + (S.join ? joinBar() : '') + arrivalsStrip() + (S.mode === 'map' ? map + bandBookings(iso) : timeline()) : S.mode === 'hours' ? hoursView() : '') +
      listBlock + appDayBox() + '<button type="button" class="ad-btn rc-fab" data-newbk="1">+ Nueva reserva</button>';
    applySearch();
    var sc = body.querySelector('.mt-scroll'); S.mapKey = S.date + S.zone; if (sc && prevMapKey === S.mapKey) sc.scrollLeft = prevMapX;
    if (qSel) { var qi = document.getElementById('mtQ'); qi.focus({ preventScroll: true }); try { qi.setSelectionRange(qSel[0], qSel[1]); } catch (x) { /* sin selección */ } }
    var tlEl = body.querySelector('.mt-tl');
    if (tlEl) {
      var key = S.date + S.zone;
      if (prevScroll != null && S.tlKey === key) tlEl.scrollLeft = prevScroll;
      else {
        // Al abrir el día: se centra en la hora actual (si es hoy) o en la primera reserva.
        var anchor = tlEl.querySelector('.mt-now'), first = [].slice.call(tlEl.querySelectorAll('.mt-bar:not(.is-blocked)')).sort(function (a, b) { return a.offsetLeft - b.offsetLeft; })[0];
        var target = anchor ? parseFloat(anchor.style.left) : first ? first.offsetLeft : 0;
        tlEl.scrollLeft = Math.max(0, target - 60); S.tlKey = key;
      }
    }
    var strip = body.querySelector('.rc-week'), sel = strip && strip.querySelector('[aria-pressed="true"]');
    if (sel) strip.scrollLeft = Math.max(0, sel.offsetLeft - strip.offsetLeft - (strip.clientWidth - sel.offsetWidth) / 2);
    paintDetail();
  }

  // La marca de "ahora" avanza sola mientras el panel está abierto.
  setInterval(function () {
    var tk = root.querySelector('.mt-ticks[data-t0]'), line = root.querySelector('.mt-now'), lbl = root.querySelector('.mt-now-lbl');
    if (!tk || !line || !lbl || S.view !== 'day' || S.date !== today()) return;
    var base = new Date(A.madridToISO(S.date + 'T00:00')).getTime(), nowMin = (Date.now() - base) / 60000, left = Math.round((nowMin - +tk.dataset.t0) * PXMIN);
    line.style.left = left + 'px'; lbl.style.left = left + 'px'; lbl.textContent = hhmm(Math.floor(nowMin) % 1440);
  }, 30000);

  function joinBar() {
    var ts = S.sel.map(tableById).filter(Boolean), seats = ts.reduce(function (n, t) { return n + t.seats_max; }, 0);
    return '<div class="mt-joinbar"><span>' + (ts.length ? '<b>' + ts.map(function (t) { return esc(t.name); }).join(' + ') + '</b> · ' + seats + ' plazas' : 'Toca las mesas que quieras juntar (las filas o los huecos de la línea de tiempo; pueden ser cualquiera de la misma planta).') + '</span>' +
      '<button type="button" class="ad-btn is-small" id="mtJoinGo"' + (ts.length < 1 ? ' disabled' : '') + '>Reservar ' + (ts.length > 1 ? 'estas mesas juntas' : 'esta mesa') + '</button>' +
      (ts.length ? '<button type="button" class="ad-btn is-small is-ghost" id="mtJoinClear">Vaciar</button>' : '') + '</div>';
  }
  root.addEventListener('change', function (e) {
    if (e.target.id === 'mtDate' && e.target.value) { S.date = e.target.value; S.time = ''; enter(); }
    else if (e.target.id === 'mtTime') { var pickB = bandList().filter(function (x) { return bandKey(x) === e.target.value; })[0]; if (pickB) { useBand(pickB); render(); } }
  });


  // ─── Navegar el mapa: acercar, alejar y arrastrar ──────────────────
  // Rueda con Ctrl/⌘ (o pellizco en el trackpad), botones + − ⤢, arrastrar para moverse y pellizcar en el móvil.
  function viewport() { return root.querySelector('.mt-viewport'); }
  function clampView() {
    var v = viewport(); if (!v) return;
    var w = v.clientWidth, h = v.clientHeight;
    S.zoom = Math.min(4, Math.max(1, S.zoom));
    S.px = Math.min(0, Math.max(w - w * S.zoom, S.px)); S.py = Math.min(0, Math.max(h - h * S.zoom, S.py));
  }
  function applyView() {
    clampView();
    var m = root.querySelector('.mt-map'); if (m) m.style.transform = 'translate(' + S.px + 'px,' + S.py + 'px) scale(' + S.zoom + ')';
    var v = viewport(); if (v) v.classList.toggle('is-zoomed', S.zoom > 1.01);
  }
  function zoomAt(cx, cy, nz) {
    var old = S.zoom; nz = Math.min(4, Math.max(1, nz));
    S.px = cx - (cx - S.px) * nz / old; S.py = cy - (cy - S.py) * nz / old; S.zoom = nz; applyView();
  }
  function localPt(v, e) { var r = v.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  root.addEventListener('wheel', function (e) {
    var v = e.target.closest && e.target.closest('.mt-viewport'); if (!v || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault(); var p = localPt(v, e); zoomAt(p[0], p[1], S.zoom * Math.exp(-e.deltaY * 0.01));
  }, { passive: false });
  var pts = {}, drag = null, pinch = null;
  root.addEventListener('pointerdown', function (e) {
    var v = e.target.closest && e.target.closest('.mt-viewport'); if (!v || e.target.closest('.mt-zoom') || v.closest('.mt-mvmap')) return;
    pts[e.pointerId] = [e.clientX, e.clientY];
    var ids = Object.keys(pts);
    if (ids.length === 2) { var a = pts[ids[0]], b = pts[ids[1]]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: S.zoom }; drag = null; }
    else drag = { x: e.clientX, y: e.clientY, px: S.px, py: S.py, moved: false };
  });
  document.addEventListener('pointermove', function (e) {
    if (!pts[e.pointerId]) return;
    pts[e.pointerId] = [e.clientX, e.clientY];
    var v = viewport(); if (!v) return;
    var ids = Object.keys(pts);
    if (pinch && ids.length === 2) {
      var a = pts[ids[0]], b = pts[ids[1]], r = v.getBoundingClientRect();
      S.justMoved = true; zoomAt((a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top, pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d);
    } else if (drag) {
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 6) drag.moved = true;
      if (drag.moved && S.zoom > 1) { S.justMoved = true; S.px = drag.px + dx; S.py = drag.py + dy; applyView(); }
    }
  });
  function endPtr(e) {
    delete pts[e.pointerId]; if (Object.keys(pts).length < 2) pinch = null; if (!Object.keys(pts).length) drag = null;
    if (S.justMoved) setTimeout(function () { S.justMoved = false; }, 60);
  }
  document.addEventListener('pointerup', endPtr); document.addEventListener('pointercancel', endPtr);
  root.addEventListener('click', function (e) {
    var z = e.target.closest('[data-zoom]');
    if (z) {
      var v = viewport(), k = +z.dataset.zoom;
      if (k === 0) { S.zoom = 1; S.px = 0; S.py = 0; applyView(); }
      else zoomAt(v.clientWidth / 2, v.clientHeight / 2, S.zoom * (k > 0 ? 1.5 : 1 / 1.5));
      return;
    }
    var st = e.target.closest('[data-tstep]');
    if (st) { var o = bandList(), i = o.map(bandKey).indexOf(S.band) + (+st.dataset.tstep); if (i >= 0 && i < o.length) { useBand(o[i]); render(); } }
  });

  // Acciones sobre las reservas
  function patch(id, body) { return api('table_bookings?id=eq.' + id, { method: 'PATCH', body: body, prefer: 'return=minimal' }); }
  function bk(id) { return S.bookings.filter(function (b) { return b.id === id; })[0]; }
  function refund(id, manual) {
    var s = A.session();
    return fetch(A.cfg.url + '/functions/v1/redsys', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: A.cfg.anonKey, Authorization: 'Bearer ' + s.access_token }, body: JSON.stringify({ action: 'table_refund', booking_id: id, manual: !!manual }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error(d.detail || d.error || ('Error ' + r.status)); throw e; } return d; }); });
  }
  function chargeFee(b, btn) {
    var s = A.session();
    if (btn) btn.disabled = true;
    return fetch(A.cfg.url + '/functions/v1/redsys', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: A.cfg.anonKey, Authorization: 'Bearer ' + s.access_token }, body: JSON.stringify({ action: 'table_charge', booking_id: b.id, no_show: true }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error((d.detail || d.error || ('Error ' + r.status)) + (d.code ? ' (código ' + d.code + ')' : '')); return d; }); })
      .then(function () { return done('Cobrados ' + eur(b.deposit_cents) + ' a la tarjeta.'); })
      .catch(function (x) { if (btn) btn.disabled = false; flash('No se ha podido cobrar: ' + x.message, 'error'); return loadDay().then(render); });
  }
  // ─── Pedidos de la app del día: cobros y devoluciones (total o parcial) ───────────
  function appDayBox() {
    if (S.appDayOpen && !S.appDayRows && !S.appDayLoading) { S.appDayLoading = true; setTimeout(function () { loadAppDay().then(function () { S.appDayLoading = false; }); }, 0); }
    var n = S.appDayRows ? S.appDayRows.length : null;
    return '<details class="mt-more" id="appDayBox"' + (S.appDayOpen ? ' open' : '') + '><summary>Pedidos de la app de hoy' + (n != null ? ' · ' + n : '') + ' (cobros y devoluciones)</summary>' +
      '<div id="appDay">' + (S.appDayRows ? appDayHtml(S.appDayRows, '', false, A.madridToISO(S.date + 'T05:00')) : '<p class="ad-meta">Cargando…</p>') + '</div></details>';
  }
  /* Pedidos de un periodo: los cobrados en él y los programados para recoger en él (aunque se pagaran antes). */
  function appRange(from, to) {
    var q = function (c) { return 'and(' + c + '.gte."' + from + '",' + c + '.lt."' + to + '")'; };
    return '&paid_at=not.is.null&or=' + encodeURIComponent('(' + q('paid_at') + ',' + q('pickup_at') + ')');
  }
  function dayShort(iso) { return new Intl.DateTimeFormat('es-ES', { timeZone: TZ, weekday: 'short', day: 'numeric' }).format(new Date(iso)); }
  function appDayHtml(rows, label, showDate, from) {
    if (S.appDayErr) return '<p class="ad-meta">' + esc(S.appDayErr) + '</p>';
    if (!rows.length) return '<p class="ad-meta">Hoy no hay pedidos cobrados por la app.</p>';
    var tot = 0, ret = 0, pend = 0;
    var h = rows.map(function (o) {
      var rf = Number(o.refunded_cents || 0), open = o.total_cents - rf;
      if (!from || new Date(o.paid_at) >= new Date(from)) { if (o.payment_status === 'table') pend += o.total_cents; else tot += o.total_cents; ret += rf; }   /* lo cobrado en el periodo */
      var items = (o.app_order_items || []).map(function (l) { return l.qty + '× ' + esc(l.name) + (l.variant ? ' (' + esc(l.variant) + ')' : ''); }).join(', ');
      var otherDay = o.pickup_at && o.paid_at && dayShort(o.pickup_at) !== dayShort(o.paid_at);
      var where = o.mode === 'mesa' ? 'Mesa ' + esc(o.table_name || '') : 'Recoger ' + (o.pickup_at ? (otherDay ? 'el ' + dayShort(o.pickup_at) + ' ' : '') + 'a las ' + hm(o.pickup_at) : 'cuanto antes');
      var waiting = o.agora_status === 'pending' && o.pickup_at && new Date(o.pickup_at) - Date.now() > 30 * 60000;
      var st = o.payment_status === 'table' ? '<span class="ad-tag is-red" title="El cliente eligió pagar en mesa: cóbrale en el TPV al servirle">A cobrar en mesa</span>' : o.payment_status === 'refunded' ? '<span class="ad-tag is-red">Devuelto</span>' : rf > 0 ? '<span class="ad-tag">Devuelto ' + eur(rf) + '</span>' : '';
      var ag = !o.agora_status || (o.payment_status !== 'paid' && o.payment_status !== 'table' && o.payment_status !== 'refunded') ? '' :
        waiting ? ' <span class="ad-tag" title="Entra en Ágora 30 minutos antes de la recogida">Programado · a Ágora a las ' + hm(new Date(new Date(o.pickup_at) - 30 * 60000)) + '</span>' :
        o.agora_status === 'sent' ? ' <span class="ad-tag is-green" title="El pedido ya está en Ágora">En Ágora</span>' :
        o.agora_status === 'error' ? ' <span class="ad-tag is-red" title="' + esc(o.agora_error || '') + '">Error al enviar a Ágora</span>' :
        o.agora_status === 'skipped' ? ' <span class="ad-tag" title="Pedido anterior a la conexión con Ágora">Sin enviar a Ágora</span>' :
        ' <span class="ad-tag">Enviando a Ágora…</span>';
      if (o.agora_refund_status === 'sent') ag += ' <span class="ad-tag is-green" title="' + esc(o.agora_refund_note || '') + '">Anulado en Ágora</span>';
      else if (o.agora_refund_status === 'manual') ag += ' <span class="ad-tag is-red" title="' + esc(o.agora_refund_note || '') + '">Abono pendiente en Ágora</span>';
      else if (o.agora_refund_status === 'error') ag += ' <span class="ad-tag is-red" title="' + esc(o.agora_refund_note || '') + '">Error al anular en Ágora</span>';
      var agnote = o.agora_refund_status === 'manual' || o.agora_refund_status === 'error' ? '<div class="ad-meta" style="margin:0.2rem 0 0.4rem">' + esc(o.agora_refund_note || '') + '</div>' : '';
      var agbtn = agnote + ((o.payment_status === 'paid' || o.payment_status === 'table') && o.agora_status === 'error'
        ? '<div style="margin:0.3rem 0 0.4rem"><span class="ad-meta">' + esc(o.agora_error || '') + '</span> <button type="button" class="ad-btn is-small" data-agoraretry="' + o.id + '" data-ref="' + esc(o.ref) + '">Reenviar a Ágora</button></div>' : '');
      var btns = o.payment_status === 'paid' && open > 0
        ? '<div style="display:flex;flex-wrap:wrap;gap:0.5rem;margin:0.3rem 0 0.9rem"><button type="button" class="ad-btn is-small is-ghost" data-apprefund="full" data-id="' + o.id + '" data-open="' + open + '" data-ref="' + esc(o.ref) + '">Devolver ' + eur(open) + '</button>' +
          '<button type="button" class="ad-btn is-small is-ghost" data-apprefund="part" data-id="' + o.id + '" data-open="' + open + '" data-ref="' + esc(o.ref) + '">Devolver una parte</button></div>' : '';
      /* Para recoger: «Listo» avisa al cliente por email y en «Mis pedidos»; después, «Entregado». */
      var pk = '';
      if (o.mode === 'recoger' && o.payment_status === 'paid') {
        if (o.status === 'ready') pk = '<div style="margin:0.3rem 0 0.4rem"><span class="ad-tag is-green">Listo · cliente avisado</span> <button type="button" class="ad-btn is-small is-ghost" data-appst="served" data-id="' + o.id + '" data-ref="' + esc(o.ref) + '">Entregado</button></div>';
        else if (o.status === 'served') pk = '<div style="margin:0.3rem 0 0.4rem"><span class="ad-tag">Entregado</span></div>';
        else if (o.status === 'paid' || o.status === 'preparing') pk = '<div style="margin:0.3rem 0 0.4rem"><button type="button" class="ad-btn is-small" data-appst="ready" data-id="' + o.id + '" data-ref="' + esc(o.ref) + '">Listo para recoger · avisar</button></div>';
      }
      var when = showDate && o.paid_at ? new Intl.DateTimeFormat('es-ES', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(o.paid_at)) + ' · ' : '';
      return '<p><b>' + esc(o.ref) + '</b> · ' + when + where + ' · ' + esc(o.name || '') + ' · ' + eur(o.total_cents) + ' ' + st + ag + '<br><span class="ad-meta">' + items + '</span></p>' + pk + agbtn + btns;
    }).join('');
    return h + '<p class="ad-meta"><b>Cobrado por la app ' + (label || 'hoy') + ': ' + eur(tot) + (ret ? ' · devuelto ' + eur(ret) : '') + '</b>' + (pend ? ' · <b>A cobrar en mesa (no incluido): ' + eur(pend) + '</b>' : '') + '</p>';
  }
  function loadAppDay() {
    var from = A.madridToISO(S.date + 'T05:00'), to = A.madridToISO(addDays(S.date, 1) + 'T05:00');
    var base = 'app_orders?select=id,ref,mode,table_name,pickup_at,name,total_cents,status,payment_status,paid_at,app_order_items(name,qty,variant)' + appRange(from, to) + '&order=paid_at.desc';
    // Con app_devoluciones.sql ejecutado también llega lo ya devuelto; sin él, la lista sale igual y los botones no funcionan todavía.
    return api(base.replace('select=id,', 'select=id,refunded_cents,agora_status,agora_error,agora_refund_status,agora_refund_note,')).catch(function () { return api(base.replace('select=id,', 'select=id,refunded_cents,')); }).catch(function () { return api(base); })
      .then(function (rows) { S.appDayRows = rows || []; S.appDayErr = ''; })
      .catch(function () { S.appDayRows = []; S.appDayErr = 'Los pedidos de la app se activan al ejecutar app_rocecover.sql.'; })
      .then(function () { var el = document.getElementById('appDay'); if (el) el.innerHTML = appDayHtml(S.appDayRows, '', false, from); var sm = document.querySelector('#appDayBox summary'); if (sm) sm.textContent = 'Pedidos de la app de hoy · ' + S.appDayRows.length + ' (cobros y devoluciones)'; });
  }
  // ─── Pestaña «Pedidos app»: todos los pedidos cobrados (hoy, ayer, última semana o mes) con sus botones de devolución ───
  var ORD_RANGES = { today: ['Hoy', 0, 'hoy'], yesterday: ['Ayer', 1, 'ayer'], week: ['Últimos 7 días', 6, 'en los últimos 7 días'], month: ['Últimos 30 días', 29, 'en los últimos 30 días'] };
  function loadOrdersView() {
    var key = S.ordRange || 'today', n = ORD_RANGES[key][1], t0 = today();
    var from = A.madridToISO(addDays(t0, -n) + 'T05:00'), to = A.madridToISO(addDays(t0, key === 'yesterday' ? 0 : 1) + 'T05:00');
    S.ordFrom = from;
    var base = 'app_orders?select=id,ref,mode,table_name,pickup_at,name,total_cents,status,payment_status,paid_at,app_order_items(name,qty,variant)' + appRange(from, to) + '&order=paid_at.desc';
    return api(base.replace('select=id,', 'select=id,refunded_cents,agora_status,agora_error,agora_refund_status,agora_refund_note,')).catch(function () { return api(base.replace('select=id,', 'select=id,refunded_cents,')); }).catch(function () { return api(base); })
      .then(function (rows) { S.ordRows = rows || []; S.ordErr = ''; })
      .catch(function () { S.ordRows = []; S.ordErr = 'Los pedidos de la app se activan al ejecutar app_rocecover.sql.'; });
  }
  function renderOrdersView(body) {
    var key = S.ordRange || 'today';
    var h = '<h2 class="ad-sub">Pedidos de la app</h2><p class="ad-meta">Aquí están los pedidos cobrados con tarjeta y los que el cliente paga en mesa (marcados «A cobrar en mesa»: se cobran en el TPV, no se devuelven desde aquí). Para devolver el dinero, pulsa «Devolver» (todo) o «Devolver una parte» en el pedido.</p>' +
      '<label class="ad-field" style="max-width:16rem"><span>Periodo</span><select id="ordRange">' + Object.keys(ORD_RANGES).map(function (k) { return '<option value="' + k + '"' + (k === key ? ' selected' : '') + '>' + ORD_RANGES[k][0] + '</option>'; }).join('') + '</select></label>' +
      '<div id="appDay">' + (S.ordErr ? '<p class="ad-meta">' + esc(S.ordErr) + '</p>' : appDayHtml(S.ordRows || [], ORD_RANGES[key][2], key !== 'today' && key !== 'yesterday', S.ordFrom)) + '</div>';
    body.innerHTML = h;
  }
  root.addEventListener('change', function (e) { if (e.target && e.target.id === 'ordRange') { S.ordRange = e.target.value; loadOrdersView().then(function () { if (S.view === 'orders') render(); }); } });
  function refundApp(id, amount, manual, reason) {
    var s = A.session();
    return fetch(A.cfg.url + '/functions/v1/redsys', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: A.cfg.anonKey, Authorization: 'Bearer ' + s.access_token }, body: JSON.stringify({ action: 'app_refund', order_id: id, amount_cents: amount, manual: !!manual, reason: reason || '' }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var m = { forbidden: 'No tienes permiso para devolver.', not_found: 'No encuentro ese pedido.', already_refunded: 'Ya está devuelto del todo.', not_refundable: 'Este pedido no se puede devolver (no está cobrado).', bad_amount: 'El importe no es válido o es mayor que lo que queda por devolver.', refund_in_progress: 'Ya hay una devolución en curso de este pedido; espera unos segundos.', no_online_payment: 'No consta un cobro online de este pedido.' }; var e = new Error((m[d.error] || d.detail || d.error || ('Error ' + r.status)) + (d.code ? ' (código ' + d.code + ')' : '')); e.code = d.error; throw e; } return d; }); });
  }
  root.addEventListener('toggle', function (e) { if (e.target && e.target.id === 'appDayBox') { S.appDayOpen = e.target.open; if (e.target.open) loadAppDay(); } }, true);
  root.addEventListener('click', function (e) {
    var rb = e.target.closest && e.target.closest('[data-agoraretry]');
    if (rb) {
      rb.disabled = true;
      api('rpc/app_agora_retry', { method: 'POST', body: { p_order: rb.dataset.agoraretry } })
        .then(function () { flash('Pedido ' + rb.dataset.ref + ' marcado para reenviar a Ágora. Entra en menos de un minuto.', 'ok'); S.appDayRows = null; return (S.view === 'orders' ? loadOrdersView() : loadDay()).then(function () { render(); }); })
        .catch(function (x) { rb.disabled = false; flash(/forbidden/.test(x && x.message) ? 'No tienes permiso para reenviar pedidos.' : 'No se ha podido reenviar: ' + (x && x.message || x), 'error'); });
      return;
    }
    var st = e.target.closest && e.target.closest('[data-appst]');
    if (st) {
      st.disabled = true;
      api('rpc/app_order_set_status', { method: 'POST', body: { p_id: st.dataset.id, p_status: st.dataset.appst } })
        .then(function () { flash(st.dataset.appst === 'ready' ? 'Pedido ' + st.dataset.ref + ' listo: se avisa al cliente.' : 'Pedido ' + st.dataset.ref + ' entregado.', 'ok'); S.appDayRows = null; return (S.view === 'orders' ? loadOrdersView() : loadDay()).then(function () { render(); }); })
        .catch(function (x) { st.disabled = false; flash(/forbidden/.test(x && x.message) ? 'No tienes permiso para cambiar pedidos.' : 'No se ha podido cambiar: ' + (x && x.message || x), 'error'); });
      return;
    }
    var b = e.target.closest && e.target.closest('[data-apprefund]'); if (!b) return;
    var id = b.dataset.id, open = +b.dataset.open, ref = b.dataset.ref, amount = open;
    if (b.dataset.apprefund === 'part') {
      A.ui.ask('Devolución parcial · pedido ' + ref, '', { label: 'Euros a devolver', text: 'Máximo ' + (open / 100).toFixed(2).replace('.', ',') + ' €.', decimal: true, ok: 'Continuar' }).then(function (v) {
        if (v == null) return;
        var n = Math.round(parseFloat(String(v).replace(',', '.')) * 100);
        if (!n || n < 1 || n > open) { flash('El importe no es válido.', 'error'); return; }
        doAppRefund(b, id, n, ref);
      });
      return;
    }
    doAppRefund(b, id, amount, ref);
  });
  function doAppRefund(b, id, amount, ref) {
    if (!confirm('¿Devolver ' + eur(amount) + ' del pedido ' + ref + ' a la tarjeta del cliente? Se hace por Redsys y no se puede deshacer.')) return;
    b.disabled = true;
    refundApp(id, amount, false).then(function () { flash('Devuelto ' + eur(amount) + ' del pedido ' + ref + '.', 'ok'); S.appDayRows = null; return (S.view === 'orders' ? loadOrdersView() : loadDay()).then(function () { render(); }); })
      .catch(function (x) {
        b.disabled = false;
        if (x.code === 'bank_refused' || /código|banco|Pasarela|contactar/i.test(x.message)) {
          if (confirm('El banco no ha podido devolverlo: ' + x.message + '\n\n¿Lo has devuelto ya a mano en el portal del banco? Acepta para registrarlo como devuelto.')) {
            refundApp(id, amount, true).then(function () { flash('Registrada la devolución de ' + eur(amount) + '.', 'ok'); S.appDayRows = null; return (S.view === 'orders' ? loadOrdersView() : loadDay()).then(function () { render(); }); }).catch(function (y) { flash('No se ha podido registrar: ' + y.message, 'error'); });
          }
        } else flash('No se ha podido devolver: ' + x.message, 'error');
      });
  }
  // ─── En directo: cada pantalla se actualiza sola al instante, con el canal compartido (admin/directo.js) ─────────
  // El canal avisa de cada cambio; aquí solo se pide lo que cambió para la pantalla abierta, y no se repinta si no hay diferencias.
  // No toca nada si estás editando (plano, ventana abierta, escribiendo en un campo, arrastrando) ni si la pestaña no se ve:
  // en ese caso queda anotado y se actualiza en cuanto se libere.
  var CFG_T = ['dining_zones', 'dining_tables', 'dining_services', 'dining_prescribers', 'dining_tags', 'dining_openings', 'dining_settings'];
  var LIVE_T = ['table_bookings', 'table_booking_tables', 'dining_blocks', 'app_orders', 'dining_waitlist', 'dining_accounts', 'dining_account_moves', 'dining_customer_notes', 'dining_closures'].concat(CFG_T);
  function liveBusy() {
    if (document.hidden || S.busy || S.edit || !root.offsetParent) return true;
    if (document.querySelector('.ad-modal:not([hidden]):not(.rc-side)')) return true;   // la ficha lateral sí se actualiza en directo   // (las ventanas fijas de index.html están siempre en la página, ocultas con [hidden])
    if (typeof tdrag !== 'undefined' && tdrag) return true;
    var ae = document.activeElement; if (ae && ae.id !== 'mtQ' && root.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return true;
    return false;
  }
  function hit(ch, list) { return !ch || list.some(function (t) { return ch[t]; }); }
  var liveAt = {};   // última vez que se pidió algo pesado (clientes, estadísticas): máximo una vez cada tantos segundos
  function slow(key, ms) { var n = Date.now(); if (liveAt[key] && n - liveAt[key] < ms) return false; liveAt[key] = n; return true; }
  function sig() { return JSON.stringify([S.bookings, S.blocks, S.waitlist, S.closures, S.accounts, S.accMoves, S.crm, S.ordRows, S.zones, S.tables, S.services, S.prescribers, S.tags, S.openings, S.loyalty, S.planCtx, S.bandsCfg]); }
  function repaint(before) { if (sig() !== before && !liveBusy()) { var rows = S.appDayRows; render(); S.appDayRows = rows; } }
  function onLive(ch) {
    // ch = qué tablas han cambiado ({tabla: true}), o null si es una comprobación periódica / puesta al día.
    if (!S.date || !document.getElementById('mtBody') || !root.offsetParent) return;   // sin sesión o sin esta pestaña a la vista: nada que refrescar (al abrirla se carga)
    if (liveBusy()) return false;                                                       // ocupado: se reintenta al liberarse
    var v = S.view, before = sig(), cfgHit = !!ch && hit(ch, CFG_T), ms = ch ? 15000 : 60000, job;
    if (v === 'day') {
      var bk = hit(ch, ['table_bookings', 'table_booking_tables', 'dining_blocks']), nt = !!ch && hit(ch, ['dining_customer_notes']);
      if (!bk && !nt && !cfgHit && !hit(ch, ['app_orders'])) return;
      var day = S.date, from = A.madridToISO(day + 'T05:00'), to = A.madridToISO(addDays(day, 1) + 'T05:00');
      return Promise.all([
        cfgHit ? loadConfig(true) : null,
        bk ? api('table_bookings?select=*,table_booking_tables(table_id)&starts_at=gte.' + encodeURIComponent(from) + '&starts_at=lt.' + encodeURIComponent(to) + '&order=starts_at') : null,
        bk ? api('dining_blocks?select=*&starts_at=lt.' + encodeURIComponent(to) + '&ends_at=gt.' + encodeURIComponent(from) + '&order=starts_at') : null,
        nt ? api('dining_customer_notes?select=*').catch(function () { return null; }) : null
      ]).then(function (r) {
        if (day !== S.date || liveBusy()) return false;   // cambiaste de día o empezaste a editar mientras llegaba: se reintenta
        if (r[1]) S.bookings = r[1]; if (r[2]) S.blocks = r[2];
        if (r[3]) { S.notes = {}; r[3].forEach(function (n) { S.notes[n.customer_key] = n; }); }
        var rows = S.appDayRows;
        if (sig() !== before) { render(); S.appDayRows = rows; }
        if (S.appDayOpen && hit(ch, ['app_orders', 'table_bookings'])) return loadAppDay();
      });
    }
    if (v === 'orders') { if (!hit(ch, ['app_orders'])) return; job = loadOrdersView(); }
    else if (v === 'wait') { if (!hit(ch, ['dining_waitlist'])) return; job = loadView(); }
    else if (v === 'accounts') { if (!hit(ch, ['dining_accounts', 'dining_account_moves'])) return; job = loadAccounts(); }
    else if (v === 'blocks') { if (!hit(ch, ['dining_blocks'])) return; job = loadView(); }
    else if (v === 'crm') { if (!hit(ch, ['table_bookings', 'dining_customer_notes', 'dining_accounts'])) return; if (!slow('crm', ms)) return false; job = loadView(); }
    else if (v === 'month') { if (!hit(ch, ['table_bookings'])) return; if (!slow('month', ms * 2)) return false; return A.reloadMonth ? A.reloadMonth() : undefined; }
    else if (v === 'stats') { if (!hit(ch, ['table_bookings', 'dining_waitlist'])) return; if (!slow('stats', ms * 2)) return false; return A.reloadStats ? A.reloadStats() : undefined; }
    else if (v === 'config') {
      if (!ch || !hit(ch, ['dining_closures'].concat(CFG_T))) return;   // los ajustes no se recargan sin motivo
      if (pendCount()) return false;                                     // ni se pisa lo que llevas sin guardar
      job = (cfgHit ? loadConfig(true) : Promise.resolve()).then(loadView);
    } else return;
    return job.then(function () { if (v !== S.view) return; if (liveBusy()) return false; repaint(before); });
  }
  // Mesas: reservas y bloqueos del día, pedidos de la app, lista de espera, cuentas, clientes, ajustes… (la conexión es única para todo el panel)
  A.live.on(LIVE_T, onLive, { poll: 8000 });
  /* Deshacer «sentar» (por pulsarlo sin querer): vuelve a Confirmada y quita las marcas de mesa (postre, cuenta). La hora de llegada solo se quita si es reciente (de hace menos de 15 min) o no tiene sentido con la hora de la reserva. */
  function unseatBody(b) {
    var body = { status: 'confirmed', dessert_at: null, bill_at: null }, ar = b.arrived_at ? new Date(b.arrived_at).getTime() : 0;
    if (ar && (Date.now() - ar < 15 * 60000 || Math.abs(ar - new Date(b.starts_at).getTime()) > 12 * 3600000)) body.arrived_at = null;
    return body;
  }
  function done(msg) { return loadDay().then(function () { render(); if (msg) flash(msg, 'ok'); }); }

  root.addEventListener('click', function (e) {
    var tr = e.target.closest('.mt-track');
    if (tr && !e.target.closest('.mt-bar')) {
      var x = e.clientX - tr.getBoundingClientRect().left, mm0 = +tr.dataset.t0 + Math.round(x / PXMIN / 15) * 15, tv = hhmm(mm0);
      if (S.join) {
        var id0 = tr.dataset.track, i0 = S.sel.indexOf(id0); if (i0 === -1) S.sel.push(id0); else S.sel.splice(i0, 1);
        S.joinTime = tv; return void render();
      }
      return void openNew({ table: tableById(tr.dataset.track), time: tv });
    }
    var t = e.target.closest('button'); if (!t) return;
    if (S.justMoved && t.dataset.table) return;
    if (t.dataset.dayn != null) { S.date = t.dataset.dayn === '0' ? today() : addDays(S.date, +t.dataset.dayn); S.time = ''; return void enter(); }
    if (t.dataset.zone) { S.zone = t.dataset.zone; S.sel = []; return void render(); }
    if (t.dataset.mode) { S.mode = t.dataset.mode; return void render(); }
    if (t.dataset.bid) { if (S.justMoved) return; return void openDetail(bk(t.dataset.bid)); }
    if (t.dataset.open) return void openDetail(bk(t.dataset.open));
    if (t.dataset.newbk) return void openNew({});
    if (t.dataset.goday) { S.date = t.dataset.goday; S.time = ''; return void enter(); }
    if (t.dataset.fltbtn) { S.dayF = S.dayF === t.dataset.fltbtn && t.classList.contains('rc-tile') ? 'all' : t.dataset.fltbtn; return void render(); }
    if (t.dataset.svcbtn) { S.dayS = S.dayS === t.dataset.svcbtn ? 'all' : t.dataset.svcbtn; return void render(); }
    if (t.dataset.rowtable) {
      if (!S.join) return;
      var rid = t.dataset.rowtable, ri = S.sel.indexOf(rid); if (ri === -1) S.sel.push(rid); else S.sel.splice(ri, 1);
      return void render();
    }
    if (t.id === 'mtJoin') { if (S.edit) return void flash('Termina de editar el plano antes de juntar mesas.', 'error'); S.join = !S.join; S.sel = []; return void render(); }
    if (t.id === 'mtJoinClear') { S.sel = []; return void render(); }
    if (t.id === 'mtJoinGo') { var picked = S.sel.map(tableById).filter(Boolean), jt = S.joinTime; S.join = false; S.sel = []; S.joinTime = ''; render(); return void openNew({ tables: picked, time: jt }); }
    if ((t.dataset.cadd || t.dataset.cact) && S.edit) return void ctxAction(t);
    if (t.id === 'mtEdit') { if (!can('tables_config')) return void flash('No tienes permiso para editar el plano.', 'error'); S.edit = { ch: {}, sel: '', boxes: {} }; S.join = false; S.sel = []; return void render(); }
    if (t.id === 'mtEditCancel') { S.edit = null; return void render(); }
    if (t.id === 'mtEditSave') return void saveEdit(t);
    if (t.dataset.tsz != null && S.edit && S.edit.sel) {
      var k0 = tscale(S.edit.sel), k1 = { w: k0.w, h: k0.h }, a0 = t.dataset.tsz, st = 0.1, cl = function (v) { return Math.min(4, Math.max(0.3, Math.round(v * 100) / 100)); };
      if (a0 === '0') { k1 = { w: 1, h: 1 }; }
      else if (a0 === 'w+') k1.w = cl(k0.w + st); else if (a0 === 'w-') k1.w = cl(k0.w - st);
      else if (a0 === 'h+') k1.h = cl(k0.h + st); else if (a0 === 'h-') k1.h = cl(k0.h - st);
      else if (a0 === 'all+') { k1.w = cl(k0.w + st); k1.h = cl(k0.h + st); } else if (a0 === 'all-') { k1.w = cl(k0.w - st); k1.h = cl(k0.h - st); }
      S.edit.tsize = S.edit.tsize || {}; S.edit.tsize[S.edit.sel] = k1; S.edit.ctxDirty = true; return void render();
    }
    if (t.dataset.rot != null && S.edit && S.edit.sel) { var cr = tcur(S.edit.sel).rot, dd = +t.dataset.rot, nr = t.dataset.rot === '0' ? 0 : (((cr + dd) % 360) + 360) % 360; setCh(S.edit.sel, { rot: nr }); return void render(); }
    if (t.id === 'mtHold') return void openHold({});
    if (t.id === 'mtBands') return void editBands();
    if (t.id === 'mtNew') return void openNew({});
    if (t.id === 'mtPrint') return void printDay();
    if (t.dataset.table && S.edit) { S.edit.sel = t.dataset.table; S.edit.csel = ''; return void render(); }
    if (t.dataset.table) {
      var tb = tableById(t.dataset.table), o = occupancy(tb, at(S.date, S.time));
      if (S.join) {
        if (o.state !== 'free') return void flash('Esa mesa no está libre en esa franja.', 'error');
        var ix = S.sel.indexOf(tb.id); if (ix === -1) S.sel.push(tb.id); else S.sel.splice(ix, 1);
        return void render();
      }
      if (o.state === 'free') return void openNew({ table: tb });
      if (o.list.length > 1) return void chooseBooking(tb, o);
      if (o.booking) return void openDetail(o.booking);
      if (o.block) {
        if (can('tables_blocks') && o.block.id) { if (confirm('Mesa bloqueada: ' + (o.block.note || 'sin motivo') + '.\n\n¿Quitar el bloqueo? Volverá a poder reservarse.')) api('dining_blocks?id=eq.' + o.block.id, { method: 'DELETE', prefer: 'return=minimal' }).then(function () { return done('Bloqueo quitado.'); }).catch(fail); return; }
        flash('Mesa bloqueada: ' + (o.block.note || 'sin motivo') + '.', 'error');
      }
      return;
    }
    var act = t.dataset.act; if (!act) return;
    var bAct = bk(t.dataset.id); if (bAct) runAct(bAct, act, t);
  });
  // Acciones de servicio sobre una reserva (desde la lista o desde la ficha lateral).
  function runAct(b, act, t) {
    var id = b.id;
    if (act === 'seat') {
      if (b.status === 'pending' && b.deposit_cents > 0 && !confirm('La fianza de ' + eur(b.deposit_cents) + ' no está pagada. ¿Sentarlos igualmente? Se confirma la reserva sin fianza.')) return;
      patch(id, { status: 'seated', arrived_at: b.arrived_at || new Date().toISOString(), hold_until: new Date(Date.now() + 864e5).toISOString() }).then(function () { return done(); }).catch(fail);
    }
    else if (act === 'arrive') patch(id, { arrived_at: new Date().toISOString() }).then(function () { return done('Llegada anotada.'); }).catch(fail);
    else if (act === 'arrivebar') patch(id, { bar_at: new Date().toISOString(), arrived_at: new Date().toISOString() }).then(function () { return done('Anotado: están en la barra.'); }).catch(fail);
    else if (act === 'bill') patch(id, { bill_at: new Date().toISOString() }).then(function () { return done('Anotado: han pedido la cuenta.'); }).catch(fail);
    else if (act === 'clean') patch(id, { cleaned_at: new Date().toISOString() }).then(function () { return done('Mesa limpia.'); }).catch(fail);
    else if (act === 'dessert') patch(id, { dessert_at: new Date().toISOString() }).then(function () { return done('Anotado: van por el postre.'); }).catch(fail);
    else if (act === 'move') openMove(b);
    else if (act === 'reseat') { var _cl = tableClash(b); if (_cl.length && !confirm('Ya hay otra reserva en esa mesa (' + _cl.slice(0, 2).map(function (x) { return (x.name || 'Sin nombre') + ' ' + hm(x.starts_at); }).join(', ') + '). ¿Volver a sentarla igualmente?')) return; patch(id, { status: 'seated', cleaned_at: null, finished_at: null, hold_until: new Date(Date.now() + 864e5).toISOString() }).then(function () { return done('Vuelve a estar sentada.'); }).catch(fail); }
    else if (act === 'unseat') patch(id, unseatBody(b)).then(function () { return done('Vuelve a Confirmada: ya no está sentada.'); }).catch(fail);
    else if (act === 'edit') openEdit(b);
    else if (act === 'growcancel') api('rpc/dining_grow_cancel', { method: 'POST', body: { p_booking: b.id } }).then(function () { return done('Ampliación retirada: la reserva sigue como estaba.'); }).catch(fail);
    else if (act === 'done') patch(id, { status: 'completed' }).then(function () { return done(); }).catch(fail);
    else if (act === 'noshow') {
      if (b.payment_status === 'guaranteed' && !can('tables_charge')) {
        if (confirm('¿Marcar como "no vino"? No tienes permiso para cobrar tarjetas: el cobro de la penalización lo hará alguien con ese permiso.')) patch(id, { status: 'no_show' }).then(function () { return done(); }).catch(fail);
        return;
      }
      if (b.payment_status === 'guaranteed') {
        // "No vino" con tarjeta de garantía: se cobra la penalización automáticamente.
        if (!confirm('Marcar como "no vino" y cobrar ' + eur(b.deposit_cents) + ' a la tarjeta ' + (b.card_brand || '') + ' ····' + (b.card_last4 || '') + ' automáticamente. ¿Continuar?')) return;
        return void chargeFee(b, t);
      }
      if (confirm('¿Marcar como "no vino"?' + (b.payment_status === 'paid' ? ' La fianza se queda retenida.' : ''))) patch(id, { status: 'no_show', payment_status: b.payment_status === 'paid' ? 'retained' : b.payment_status }).then(function () { return done(); }).catch(fail);
    }
    else if (act === 'noshowfree') {
      askWaive('No vino · sin cobrar', 'Se marca como "no vino" SIN cobrar nada a ' + (b.name || 'esta reserva') + '. La tarjeta queda liberada y la penalización de ' + eur(b.deposit_cents) + ' ya no se podrá cobrar.', 'Marcar sin cobrar').then(function (why) {
        if (!why) return;
        return patch(id, { status: 'no_show', payment_status: 'released', waive_reason: why }).then(function () { return done('Marcada como "no vino". No se ha cobrado nada y la tarjeta queda liberada. Excepción anotada.'); }).catch(function (x) { fail(/waive_reason|PGRST204|column/.test(String((x && x.message) || x)) ? new Error('Falta activar las excepciones: hay que ejecutar anulacion_gratis.sql en Supabase.') : x); });
      });
    }
    else if (act === 'forgive') {
      askWaive('Perdonar la penalización', 'No se cobrarán ' + eur(b.deposit_cents) + ' a ' + (b.name || 'esta reserva') + '. La tarjeta queda liberada y ya no se podrá cobrar.', 'Perdonar').then(function (why) {
        if (!why) return;
        return patch(id, { payment_status: 'released', waive_reason: why }).then(function () { return done('Penalización perdonada. No se ha cobrado nada y la tarjeta queda liberada. Excepción anotada.'); }).catch(function (x) { fail(/waive_reason|PGRST204|column/.test(String((x && x.message) || x)) ? new Error('Falta activar las excepciones: hay que ejecutar anulacion_gratis.sql en Supabase.') : x); });
      });
    }
    else if (act === 'charge') {
      if (!confirm('¿Cobrar ' + eur(b.deposit_cents) + ' a la tarjeta ' + (b.card_brand || '') + ' ····' + (b.card_last4 || '') + ' de ' + (b.name || 'esta reserva') + '? Es un cobro real.')) return;
      chargeFee(b, t);
    }
    else if (act === 'cancel') cancelBooking(b);
    else if (act === 'cancelrest') cancelByRestaurant(b);
    else if (act === 'refund') {
      if (!confirm('¿Devolver la fianza de ' + eur(b.deposit_cents) + ' a ' + b.name + '? Se devuelve a su tarjeta por Redsys.')) return;
      t.disabled = true;
      refund(id, false).then(function () { return done('Fianza devuelta.'); }).catch(function (x) {
        t.disabled = false;
        if (confirm('El banco no ha podido devolverla: ' + x.message + '\n\n¿La has devuelto ya a mano en el portal del banco? Acepta para registrarla como devuelta.')) refund(id, true).then(function () { return done('Registrada como devuelta.'); }).catch(fail);
      });
    }
  }
  function fail(e) { flash(errText(e), 'error'); }
  // Excepción sin coste: siempre con el porqué escrito (queda en la reserva y en el historial).
  function askWaive(title, text, ok, again) {
    return A.ui.ask(title, '', { text: (again ? 'Escribe el motivo con algo más de detalle (mínimo 5 letras). ' : '') + text, ok: ok, label: '¿Por qué se hace esta excepción?', textarea: true, required: true, placeholder: 'Ej.: avisó por teléfono, enfermedad, error nuestro, cliente habitual…' })
      .then(function (v) { if (v == null) return null; v = String(v).trim(); return v.length >= 5 ? v : askWaive(title, text, ok, true); });
  }
  // Anulación fuera de plazo: o se cobra / retiene, o se hace gratis como excepción y entonces el motivo es obligatorio.
  function askLate(b, o) {
    return new Promise(function (resolve) {
      var fin = false;
      var m = modal('<h2>Anulación fuera de plazo</h2><p class="ad-meta">' + esc(b.name || 'Sin nombre') + ' · ' + b.party + ' p. · ' + hm(b.starts_at) + '. ' + o.lead + '</p>' +
        '<label class="ad-field full"><span>Motivo de la excepción (obligatorio si la anulas sin coste)</span><textarea id="lwWhy" rows="3" maxlength="300" placeholder="Ej.: avisó por teléfono, enfermedad, error nuestro, cliente habitual…"></textarea></label><p class="ad-msg is-error" id="lwMsg" hidden></p>' +
        '<div class="mt-foot"><button type="button" class="ad-btn is-ghost" data-close>Volver</button><button type="button" class="ad-btn is-danger" id="lwCost">' + esc(o.cost) + '</button><button type="button" class="ad-btn" id="lwFree">' + esc(o.free) + '</button></div>', function (mm) {
        mm.querySelector('#lwCost').addEventListener('click', function () { fin = true; mm.remove(); resolve({ free: false }); });
        mm.querySelector('#lwFree').addEventListener('click', function () {
          var why = mm.querySelector('#lwWhy').value.trim(), em = mm.querySelector('#lwMsg');
          if (why.length < 5) { em.textContent = 'Para anular sin coste tienes que escribir el motivo de la excepción.'; em.hidden = false; mm.querySelector('#lwWhy').focus(); return; }
          fin = true; mm.remove(); resolve({ free: true, reason: why });
        });
      });
      var rm = m.remove; m.remove = function () { rm.call(m); if (!fin) { fin = true; resolve(null); } };
    });
  }
  // Anulación nuestra: sin cobro, sin contar como anulación del cliente y sin tener que sentar ni liberar la mesa.
  function cancelByRestaurant(b) {
    var paid = b.payment_status === 'paid' && b.deposit_cents > 0;
    if (!confirm('¿Anular POR EL RESTAURANTE la reserva de ' + (b.name || 'esta reserva') + ' (' + b.party + ' p., ' + hm(b.starts_at) + ')?\n\nNo se le cobra nada' + (paid ? ' y se le devuelve la fianza de ' + eur(b.deposit_cents) : '') + '. No cuenta como anulación del cliente.')) return Promise.resolve(false);
    var body = { cancelled_by: 'restaurant', late_cancel: false };
    if (!paid) { body.status = 'cancelled'; body.cancelled_at = new Date().toISOString(); }
    return patch(b.id, body).then(function () { return paid ? refund(b.id, false) : null; })
      .then(function () { return done(paid ? 'Anulada por el restaurante y fianza devuelta.' : 'Anulada por el restaurante: no se cobra nada.'); }).then(function () { return true; })
      .catch(function (x) { if (paid) patch(b.id, { cancelled_by: '' }).catch(function () {});   // la devolución ha fallado: la reserva sigue viva y sin marcar
        fail(/cancelled_by|PGRST204/.test(String((x && x.message) || x)) ? new Error('Falta activar esta función: hay que ejecutar mesas_mejoras.sql en Supabase.') : x); return false; });
  }
  function cancelBooking(b) {
    if (b.payment_status === 'guaranteed') {
      if (!confirm('¿Anular la reserva de ' + (b.name || 'esta reserva') + ' (' + b.party + ' p., ' + hm(b.starts_at) + ')?')) return;
      var fh = ((S.zones.filter(function (z) { return z.id === b.zone_id; })[0]) || {}).free_cancel_hours || 12;
      var inTime = new Date(b.starts_at).getTime() - fh * 3600000 >= Date.now();
      var go = function (late, reason) {
        var body = { status: 'cancelled', cancelled_at: new Date().toISOString(), late_cancel: late };
        if (reason) body.waive_reason = reason;
        return patch(b.id, body).then(function () { return late && can('tables_charge') ? chargeFee(b, null) : done(late ? 'Reserva anulada con poca antelación: queda pendiente de cobro (lo hace alguien con permiso de cobro).' : reason ? 'Reserva anulada sin coste (excepción anotada). Tarjeta liberada: no se cobra nada.' : 'Reserva anulada. Tarjeta liberada: no se cobra nada.'); }).catch(function (x) { fail(/waive_reason|PGRST204|column/.test(String((x && x.message) || x)) ? new Error('Falta activar las excepciones: hay que ejecutar anulacion_gratis.sql en Supabase.') : x); });
      };
      if (inTime) return void go(false, '');   // dentro de plazo es gratis por norma: no hace falta justificarlo
      return void askLate(b, { lead: 'Se anula con menos de ' + fh + ' h de antelación: por norma se cobran ' + eur(b.deposit_cents) + ' a su tarjeta.', cost: 'Cobrar ' + eur(b.deposit_cents), free: 'Anular SIN coste (excepción)' }).then(function (r) { if (r) return go(!r.free, r.free ? r.reason : ''); });
    }
    var paid = b.payment_status === 'paid' && b.deposit_cents > 0;
    if (!confirm('¿Anular la reserva de ' + b.name + ' (' + b.party + ' p., ' + hm(b.starts_at) + ')?' + (paid ? '\n\nPaga ' + eur(b.deposit_cents) + ' de fianza: a continuación te pregunto si se la devuelves.' : ''))) return;
    if (!paid) return void patch(b.id, { status: 'cancelled', cancelled_at: new Date().toISOString() }).then(function () { return done('Reserva anulada.'); }).catch(fail);
    var fh2 = ((S.zones.filter(function (z) { return z.id === b.zone_id; })[0]) || {}).free_cancel_hours || 12;
    var inTime2 = new Date(b.starts_at).getTime() - fh2 * 3600000 >= Date.now();
    var doRefund = function (reason) {
      return (reason ? patch(b.id, { waive_reason: reason }) : Promise.resolve()).then(function () { return refund(b.id, false); }).then(function () { return done('Reserva anulada y fianza devuelta.'); }).catch(function (x) { flash('No se ha podido devolver la fianza: ' + x.message, 'error'); });
    };
    var doKeep = function () { return patch(b.id, { status: 'cancelled', cancelled_at: new Date().toISOString(), payment_status: 'retained' }).then(function () { return done('Reserva anulada. La fianza queda retenida.'); }).catch(fail); };
    if (inTime2) { if (confirm('¿Devolverle la fianza de ' + eur(b.deposit_cents) + '? Aceptar = se devuelve a su tarjeta. Cancelar = la fianza se retiene.')) doRefund(''); else doKeep(); return; }
    askLate(b, { lead: 'Se anula con menos de ' + fh2 + ' h de antelación: por norma la fianza de ' + eur(b.deposit_cents) + ' se retiene.', cost: 'Retener la fianza', free: 'Devolver la fianza (excepción)' }).then(function (r) { if (!r) return; if (r.free) doRefund(r.reason); else doKeep(); });
  }

  // ─── Modales ────────────────────────────────────────────────────────
  // ─── Pago por transferencia bancaria (con comprobante obligatorio al marcarla como pagada) ───
  var TR_ST = { pending: 'pendiente', paid: 'pagada' };
  function trTag(b) {
    if (b.pay_method !== 'transfer') return '';
    return '<span class="ad-tag ' + (b.transfer_status === 'paid' ? 'is-green' : 'is-red') + '">Transferencia' + (b.transfer_cents ? ' ' + eur(b.transfer_cents) : '') + ' · ' + TR_ST[b.transfer_status || 'pending'] + '</span>';
  }
  function trAuth() { var s = A.session(); return { apikey: A.cfg.anonKey, Authorization: 'Bearer ' + s.access_token }; }
  function trUpload(file, id) {
    var name = id + '/' + Date.now() + '-' + String(file.name || 'comprobante').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(-60), h = trAuth();
    h['Content-Type'] = file.type || 'application/octet-stream';
    return fetch(A.cfg.url + '/storage/v1/object/booking-proofs/' + name, { method: 'POST', headers: h, body: file })
      .then(function (r) { if (!r.ok) return r.json().catch(function () { return {}; }).then(function (d) { throw new Error('No se ha podido subir el comprobante' + (d.message ? ': ' + d.message : '') + '. Admite JPG, PNG, WebP o PDF de hasta 10 MB.'); }); return name; });
  }
  // Justificantes de ingresos a cuentas: bucket privado account-proofs (mismo método que los de transferencias de reservas).
  function acUpload(file, accId) {
    var name = accId + '/' + Date.now() + '-' + String(file.name || 'justificante').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(-60), h = trAuth();
    h['Content-Type'] = file.type || 'application/octet-stream';
    return fetch(A.cfg.url + '/storage/v1/object/account-proofs/' + name, { method: 'POST', headers: h, body: file })
      .then(function (r) { if (!r.ok) return r.json().catch(function () { return {}; }).then(function (d) { throw new Error('No se ha podido subir el justificante' + (d.message ? ': ' + d.message : '') + '. Admite JPG, PNG, WebP o PDF de hasta 10 MB.'); }); return name; });
  }
  function trOpen(path, bucket) {
    return fetch(A.cfg.url + '/storage/v1/object/sign/' + (bucket || 'booking-proofs') + '/' + path, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, trAuth()), body: JSON.stringify({ expiresIn: 300 }) })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok || !d.signedURL) throw new Error('No se ha podido abrir el comprobante.'); window.open(A.cfg.url + '/storage/v1' + d.signedURL, '_blank', 'noopener'); }); });
  }
  // Bloque de formulario (edición de reserva): método de pago, importe, estado y comprobante.
  function trBlock(b) {
    var on = b.pay_method === 'transfer', paid = b.transfer_status === 'paid';
    return '<details class="mt-more"' + (on ? ' open' : '') + '><summary>Pago por transferencia bancaria' + (on ? ' · ' + TR_ST[b.transfer_status || 'pending'] : '') + '</summary><div class="ad-grid">' +
      '<label class="ad-field"><span>Método de pago</span><select id="edPm"><option value="">Sin transferencia</option><option value="transfer"' + (on ? ' selected' : '') + '>Transferencia bancaria</option></select></label>' +
      '<label class="ad-field" data-tr><span>Importe (€)</span><input type="number" id="edTrAmt" min="0" step="0.5" value="' + (b.transfer_cents != null ? b.transfer_cents / 100 : '') + '"></label>' +
      '<label class="ad-field" data-tr><span>Estado</span><select id="edTrSt"><option value="pending"' + (!paid ? ' selected' : '') + '>Pendiente</option><option value="paid"' + (paid ? ' selected' : '') + '>Pagado</option></select></label>' +
      '<div class="ad-field full" data-tr><span>Comprobante de pago <b id="edTrReq" style="color:var(--red)">(obligatorio para marcar como pagado)</b></span>' +
      (b.transfer_proof ? '<p class="ad-meta" style="margin:0 0 0.4rem"><button type="button" class="ad-btn is-small is-ghost" id="edTrView">Ver comprobante guardado</button> Sube otro si quieres sustituirlo.</p>' : '') +
      '<input type="file" id="edTrFile" accept="image/jpeg,image/png,image/webp,application/pdf"></div></div></details>';
  }
  function trWire(m, b) {
    var q = function (id) { return m.querySelector('#' + id); };
    function ui() { var on = q('edPm').value === 'transfer'; [].forEach.call(m.querySelectorAll('[data-tr]'), function (e) { e.hidden = !on; }); q('edTrReq').hidden = !(on && q('edTrSt').value === 'paid'); }
    q('edPm').addEventListener('change', ui); q('edTrSt').addEventListener('change', ui); ui();
    if (q('edTrView')) q('edTrView').addEventListener('click', function () { trOpen(b.transfer_proof).catch(function (x) { var e = m.querySelector('#edMsg'); if (e) { e.textContent = x.message; e.hidden = false; } }); });
  }
  // Valida y guarda; devuelve una promesa (o null si no hay cambios). Lanza un error con mensaje si falta el comprobante.
  function trSave(m, b) {
    var q = function (id) { return m.querySelector('#' + id); }, pm = q('edPm').value;
    if (pm !== 'transfer') return b.pay_method === 'transfer' ? patch(b.id, { pay_method: '', transfer_status: 'pending', transfer_cents: null, transfer_proof: '', transfer_paid_at: null }) : null;
    var st = q('edTrSt').value, file = q('edTrFile').files[0], amt = q('edTrAmt').value;
    if (amt === '' || !(+amt >= 0)) throw new Error('Indica el importe de la transferencia.');
    if (st === 'paid' && !file && !b.transfer_proof) throw new Error('Para marcar la transferencia como pagada hay que adjuntar el comprobante de pago.');
    return (file ? trUpload(file, b.id) : Promise.resolve(b.transfer_proof)).then(function (path) {
      return patch(b.id, { pay_method: 'transfer', transfer_status: st, transfer_cents: Math.round(+amt * 100), transfer_proof: path || '', transfer_paid_at: st === 'paid' ? (b.transfer_paid_at || new Date().toISOString()) : null });
    });
  }
  function modal(html, onReady) { return A.ui.modal(html, onReady); }
  function tablesPicker(zone, selected, busyIds) {
    var ts = S.tables.filter(function (t) { return t.zone_id === zone && t.active; });
    return ts.map(function (t) {
      var busy = busyIds && busyIds.indexOf(t.id) !== -1;
      return '<label class="mt-pick' + (busy ? ' is-busy' : '') + '"><input type="checkbox" value="' + t.id + '"' + (selected && selected.indexOf(t.id) !== -1 ? ' checked' : '') + '> ' + esc(t.name) + ' <small>' + t.seats_max + 'p' + (busy ? ' · ocupada' : '') + '</small></label>';
    }).join('');
  }

  /* Bloquear una mesa a mano (retenerla mientras se espera una reserva). Solo con el permiso «Bloqueos de mesas» (se da desde Equipo). */
  function openHold(pre) {
    var zone = pre.zone || (pre.table ? pre.table.zone_id : S.zone), preIds = pre.tables || (pre.table ? [pre.table.id] : []);
    var html = '<h2>Bloquear mesa</h2><p class="ad-meta">Retén una mesa mientras esperas a que se confirme una reserva: nadie podrá reservarla (tampoco desde la web) hasta que pase el tiempo o quites el bloqueo.</p><p class="ad-msg is-error" id="hdMsg" hidden></p><form id="hdForm"><div class="ad-grid">' +
      '<label class="ad-field"><span>Día</span><input type="date" id="hdDate" value="' + (pre.date || S.date) + '" required></label>' +
      '<label class="ad-field"><span>Desde</span><input type="time" id="hdTime" step="300" value="' + esc(pre.time || formTime() || timeOptions()[0] || '13:00') + '" required></label>' +
      '<label class="ad-field"><span>Durante</span><select id="hdDur"><option value="60">1 hora</option><option value="90">1 h 30</option><option value="120" selected>2 horas</option><option value="180">3 horas</option><option value="240">4 horas</option></select></label>' +
      '<label class="ad-field"><span>Zona</span><select id="hdZone">' + S.zones.map(function (z) { return '<option value="' + z.id + '"' + (z.id === zone ? ' selected' : '') + '>' + esc(z.name_es) + '</option>'; }).join('') + '</select></label></div>' +
      '<div class="ad-field"><span>Mesas · toca en el plano las que quieras bloquear</span><div id="hdMap"></div><details class="mt-more"><summary>Elegir de la lista</summary><div class="mt-picks" id="hdPicks"></div></details></div>' +
      '<label class="ad-field"><span>Nota (para qué se retiene)</span><input type="text" id="hdNote" maxlength="120" value="Esperando reserva" placeholder="Esperando reserva de…"></label>' +
      '<div class="mt-foot"><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button><button type="submit" class="ad-btn" id="hdGo">Bloquear</button></div></form>';
    modal(html, function (m) {
      var q = function (id) { return m.querySelector('#' + id); };
      function draw() { pickMapDraw(q('hdMap'), q('hdPicks'), q('hdZone').value, null, function () { var st = at(q('hdDate').value, q('hdTime').value); return [st, new Date(new Date(st).getTime() + (+q('hdDur').value) * 60000).toISOString()]; }); }
      function picks(keep) { q('hdPicks').innerHTML = tablesPicker(q('hdZone').value, keep || [], []); draw(); }
      picks(preIds); pickMapWire(q('hdMap'), q('hdPicks'), draw);
      q('hdZone').addEventListener('change', function () { picks([]); });
      ['hdDate', 'hdTime', 'hdDur'].forEach(function (id) { q(id).addEventListener('change', draw); });
      q('hdForm').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var msg = q('hdMsg'); msg.hidden = true;
        var ids = [].map.call(q('hdPicks').querySelectorAll('input:checked'), function (i) { return i.value; });
        if (!ids.length) { msg.textContent = 'Elige al menos una mesa.'; msg.hidden = false; return; }
        var date = q('hdDate').value, starts = at(date, q('hdTime').value), ends = new Date(new Date(starts).getTime() + (+q('hdDur').value) * 60000).toISOString();
        var clash = date === S.date ? S.bookings.filter(function (b) { return holds(b) && (b.table_booking_tables || []).some(function (x) { return ids.indexOf(x.table_id) !== -1; }) && b.starts_at < ends && b.ends_at > starts; }) : [];
        if (clash.length && !confirm('Ya hay ' + clash.length + ' reserva(s) en esa franja (' + clash.slice(0, 3).map(function (b) { return b.name + ' ' + hm(b.starts_at); }).join(', ') + '). El bloqueo no las anula. ¿Bloquear igualmente?')) return;
        q('hdGo').disabled = true;
        api('dining_blocks', { method: 'POST', body: { zone_id: q('hdZone').value, table_ids: ids, starts_at: starts, ends_at: ends, note: q('hdNote').value.trim(), created_by: A.session().email || '' }, prefer: 'return=minimal' })
          .then(function () { m.remove(); S.date = date; return enter().then(function () { flash('Mesa bloqueada hasta las ' + hm(ends) + '. Para quitarla, toca la mesa bloqueada en el mapa.', 'ok'); }); })
          .catch(function (x) { q('hdGo').disabled = false; msg.textContent = errText(x); msg.hidden = false; });
      });
    });
  }
  /* Clientes ya guardados: al escribir nombre, teléfono o email se ofrecen sugerencias y, al elegir una, se rellenan los datos
     (y las alergias/etiquetas de su ficha). px es el prefijo de los campos: <px>Name, <px>Phone, <px>Email, <px>Sugg, <px>Known. */
  function attachSuggest(m, px, onPick) {
    var q = function (id) { return m.querySelector('#' + px + id); };
    var plain = function (x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(); };
    var crmReady = S.crmMap && Object.keys(S.crmMap).length ? Promise.resolve() : A.api('rpc/dining_crm', { method: 'POST', body: {} }).then(function (r) { S.crmMap = S.crmMap || {}; (r || []).forEach(function (c) { S.crmMap[c.customer_key] = c; }); }).catch(function () {});
    function suggest(field) {
      var box = q('Sugg'), v = q(field).value, nv = plain(v), dv = v.replace(/\D/g, '');
      var ok = field === 'Name' ? nv.length >= 2 : field === 'Phone' ? dv.length >= 3 : nv.length >= 3;
      if (!ok) { box.hidden = true; box.innerHTML = ''; return; }
      var list = Object.keys(S.crmMap || {}).map(function (k) { return S.crmMap[k]; }).filter(function (c) {
        if (!c.name && !c.phone && !c.email) return false;
        if (field === 'Name') return nv.split(/\s+/).every(function (w) { return plain(c.name).indexOf(w) !== -1; });
        if (field === 'Phone') return String(c.phone || '').replace(/\D/g, '').indexOf(dv) !== -1;
        return plain(c.email).indexOf(nv) !== -1;
      }).sort(function (a, b) {
        var sa = field === 'Name' && plain(a.name).indexOf(nv) === 0 ? 1 : 0, sb = field === 'Name' && plain(b.name).indexOf(nv) === 0 ? 1 : 0;
        return sb - sa || (b.visits || 0) - (a.visits || 0) || String(a.name).localeCompare(String(b.name));
      }).slice(0, 5);
      box.innerHTML = list.map(function (c) {
        return '<button type="button" class="mt-sg" data-ck="' + esc(c.customer_key) + '" role="option"><b>' + esc(c.name || 'Sin nombre') + '</b><span>' + esc([c.phone, c.email].filter(Boolean).join(' · ')) + '</span>' +
          ((c.visits || c.blocked || c.no_shows) ? '<em>' + (c.blocked ? '⛔ bloqueado · ' : '') + (c.visits ? c.visits + (c.visits === 1 ? ' visita' : ' visitas') : '') + (c.no_shows ? (c.visits ? ' · ' : '') + c.no_shows + ' no-show' : '') + '</em>' : '') + '</button>';
      }).join('');
      box.hidden = !list.length;
    }
    function pickCustomer(c) {
      // Al cambiar de cliente se ponen SUS datos, también los que tenga vacíos (no se quedan los del anterior).
      q('Name').value = c.name || ''; q('Phone').value = c.phone || ''; q('Email').value = c.email || '';
      [].forEach.call(m.querySelectorAll('input[name="' + px + 'Al"]'), function (i) { if ((c.tags || []).indexOf(i.value) !== -1) i.checked = true; });
      q('Sugg').hidden = true; q('Sugg').innerHTML = '';
      var kn = q('Known'), bits = [];
      if (c.visits) bits.push(c.visits + (c.visits === 1 ? ' visita' : ' visitas')); if (c.last_visit) bits.push('última ' + new Date(c.last_visit).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }));
      if (c.no_shows) bits.push(c.no_shows + ' no-show'); if ((c.tags || []).length) bits.push('con etiquetas/alergias de su ficha');
      kn.className = 'mt-known' + (c.blocked ? ' is-blocked' : ''); kn.hidden = false;
      kn.textContent = (c.blocked ? '⛔ Cliente bloqueado' + (c.blocked_reason ? ': ' + c.blocked_reason : '') + '. ' : '✓ Cliente guardado: datos rellenados. ') + bits.join(' · ') + (c.note ? ' — Nota: ' + c.note : '');
      if (onPick) onPick(c);
    }
    ['Name', 'Phone', 'Email'].forEach(function (id) { q(id).addEventListener('input', function () { q('Known').hidden = true; crmReady.then(function () { suggest(id); }); }); });
    q('Sugg').addEventListener('click', function (e) { var b = e.target.closest('.mt-sg'); if (b && S.crmMap[b.dataset.ck]) pickCustomer(S.crmMap[b.dataset.ck]); });
    m.addEventListener('click', function (e) { if (!e.target.closest('#' + px + 'Sugg') && [px + 'Name', px + 'Phone', px + 'Email'].indexOf(e.target.id) === -1) q('Sugg').hidden = true; });
  }
  function openNew(pre) {
    if (pre.tables && pre.tables.length) pre.table = pre.tables[0];
    var preIds = pre.tables && pre.tables.length ? pre.tables.map(function (t) { return t.id; }) : (pre.table ? [pre.table.id] : []);
    var svc = S.services.filter(function (s) { return s.active; });
    // Desde la lista se propone el restaurante; desde el plano o la línea de tiempo, la planta que se está viendo.
    var onPlan = S.mode === 'map' || S.mode === 'timeline';
    var zone = pre.table ? pre.table.zone_id : onPlan ? S.zone : (S.zones.filter(function (z) { return z.id === 'alta'; })[0] ? 'alta' : S.zone);
    var optsT = timeOptions();
    var party0 = pre.tables && pre.tables.length > 1 ? pre.tables.reduce(function (n, t) { return n + t.seats_max; }, 0) : pre.table ? Math.min(pre.table.seats_max, 2) : 2;
    var zonesNw = S.zones.filter(function (z) { return z.id === zone || S.tables.some(function (t) { return t.zone_id === z.id && t.active; }); });
    var dayChips = '';
    for (var di = 0; di < 7; di++) {
      var dd = addDays(today(), di), dt = new Date(dd + 'T12:00:00Z');
      dayChips += '<button type="button" class="rc-day" data-nwday="' + dd + '" aria-pressed="false"><span>' + (di === 0 ? 'hoy' : di === 1 ? 'mañana' : new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'short' }).format(dt)) + '</span><b>' + dt.getUTCDate() + '</b></button>';
    }
    var html = '<header class="rc-nh"><h2>Nueva reserva</h2><button type="button" class="rc-x" data-close aria-label="Cerrar">✕</button></header><p class="ad-msg is-error" id="nwMsg" hidden></p><form id="nwForm">' +
      '<div class="rc-cols"><section class="rc-col"><h3>Cuándo y cuántos</h3>' +
      '<div class="rc-week is-form">' + dayChips + '</div>' +
      '<label class="rc-otherday">Otra fecha <input type="date" id="nwDate" value="' + S.date + '" required></label>' +
      '<div class="rc-lbl">Personas</div><div class="rc-stepper"><button type="button" data-step="-1" aria-label="Una persona menos">−</button><input type="number" id="nwParty" min="1" max="60" inputmode="numeric" value="' + party0 + '" required aria-label="Personas"><button type="button" data-step="1" aria-label="Una persona más">+</button></div>' +
      '<div class="rc-quick">' + [2, 3, 4, 5, 6, 8].map(function (n) { return '<button type="button" data-party="' + n + '">' + n + '</button>'; }).join('') + '</div>' +
      '<div class="rc-lbl">Planta</div><div class="rc-seg" id="nwZoneSeg">' + zonesNw.map(function (z) { return '<button type="button" data-nwzone="' + z.id + '" aria-pressed="false">' + esc(z.name_es) + '</button>'; }).join('') + '</div>' +
      '<select id="nwZone" hidden>' + S.zones.map(function (z) { return '<option value="' + z.id + '"' + (z.id === zone ? ' selected' : '') + '>' + esc(z.name_es) + '</option>'; }).join('') + '</select>' +
      '<div class="rc-lbl">Hora <small>plazas libres a cada hora</small></div><div id="nwSlots"></div><div id="nwTimeBox"></div><label class="mt-check mt-free"><input type="checkbox" id="nwFree"> Otra hora (fuera del horario de la web)</label>' +
      '<div id="nwSvcName" hidden></div><input type="hidden" id="nwSvc">' +
      '<label class="rc-dur">Duración <input type="number" id="nwDur" min="15" max="600" step="5"> min</label><p class="ad-hint mt-durhint" id="nwDurHint"></p>' +
      '</section>' +
      '<section class="rc-col"><h3>Quién</h3>' +
      '<label class="ad-field"><span>Nombre</span><input type="text" id="nwName" maxlength="80" placeholder="Escribe para buscar un cliente" autocomplete="off"></label>' +
      '<div class="mt-sugg-wrap"><div class="mt-sugg" id="nwSugg" role="listbox" hidden></div><p class="mt-known" id="nwKnown" hidden></p></div>' +
      '<label class="ad-field"><span>Teléfono</span><input type="tel" id="nwPhone" autocomplete="off"></label>' +
      '<label class="ad-field"><span>Email</span><input type="email" id="nwEmail" placeholder="para enviarle la confirmación" autocomplete="off"></label>' +
      '<label class="ad-field"><span>Prescriptor <b style="color:var(--red)">(obligatorio)</b></span><select id="nwPres" required>' + presOptions('', 'Elige prescriptor…') + '</select></label>' +
      '<label class="ad-field"><span>Notas</span><textarea id="nwNotes" maxlength="500" placeholder="Ocasión, detalles…"></textarea></label>' +
      '<label class="mt-check rc-seated"><input type="checkbox" id="nwSeated"> Ya está aquí: sentar ahora</label>' +
      '</section></div>' +
      '<details class="mt-more"' + (pre.table ? ' open' : '') + '><summary>Mesas <em id="nwMesaSum"></em></summary><div class="ad-field"><div class="rc-seg is-radio"><label><input type="radio" name="nwAuto" value="auto"' + (pre.table ? '' : ' checked') + '><span>Automática</span></label>' +
      '<label><input type="radio" name="nwAuto" value="manual"' + (pre.table ? ' checked' : '') + '><span>Elegir en el plano</span></label></div><div id="nwMap"></div><details class="mt-more" id="nwPicksBox"><summary>Elegir de la lista</summary><div class="mt-picks" id="nwPicks"></div></details></div></details>' +
      '<details class="mt-more"><summary>Cobro y tipo de reserva <em id="nwPaySum"></em></summary><div class="ad-grid">' +
      '<label class="ad-field"><span>Tipo de reserva</span><select id="nwKind"><option value="normal">Reserva normal</option><option value="walkin">Walk-in (sin reserva previa)</option><option value="group">Grupo</option><option value="private">Comida / evento privado</option></select></label>' +
      '<label class="ad-field"><span>Garantía / cobro</span><select id="nwType"><option value="free">Gratuita (queda confirmada al momento)</option><option value="card">Con tarjeta de garantía (no se cobra; se le envía un email)</option><option value="deposit">Con cobro / fianza (se le envía un email para pagar)</option><option value="transfer">Transferencia bancaria (queda confirmada; el pago se marca aparte)</option></select></label>' +
      '<label class="ad-field" id="nwAmtRow"><span>Importe total (€)</span><input type="number" id="nwAmt" min="1" step="0.5" value="20"></label>' +
      '<label class="ad-field" id="nwTrStRow" hidden><span>Estado de la transferencia</span><select id="nwTrSt"><option value="pending">Pendiente</option><option value="paid">Pagado</option></select></label>' +
      '<div class="ad-field full" id="nwTrFileRow" hidden><span>Comprobante de pago <b style="color:var(--red)">(obligatorio para marcar como pagado)</b></span><input type="file" id="nwTrFile" accept="image/jpeg,image/png,image/webp,application/pdf"></div>' +
      '</div><p class="ad-hint" id="nwTypeNote" style="margin:0.2rem 0 0.8rem"></p></details>' +
      '<details class="mt-more"><summary>Alergias y etiquetas</summary><div class="ad-field">' + chips('nwAl', []) + '</div></details>' +
      '<div class="rc-sum"><div><b id="nwSum1"></b><span id="nwSum2"></span></div><div class="rc-sum-btns">' + (can('tables_blocks') ? '<button type="button" class="ad-btn is-ghost" id="nwHold" title="Retener la mesa sin crear la reserva">Bloquear mesa</button>' : '') + '<button type="submit" class="ad-btn" id="nwGo">Crear reserva</button></div></div></form>';

    // Reservas y bloqueos del día que se está eligiendo (para las plazas libres y las mesas ocupadas).
    var days = {};
    days[S.date] = { rows: S.bookings, blocks: S.blocks };
    function loadOther(date, done) {
      if (days[date]) return;
      days[date] = { rows: [], blocks: [], loading: true };
      var from = A.madridToISO(date + 'T05:00'), to = A.madridToISO(addDays(date, 1) + 'T05:00');
      Promise.all([
        api('table_bookings?select=*,table_booking_tables(table_id)&starts_at=gte.' + encodeURIComponent(from) + '&starts_at=lt.' + encodeURIComponent(to) + '&order=starts_at'),
        api('dining_blocks?select=*&starts_at=lt.' + encodeURIComponent(to) + '&ends_at=gt.' + encodeURIComponent(from) + '&order=starts_at')
      ]).then(function (r) { days[date] = { rows: r[0] || [], blocks: r[1] || [] }; done(); }).catch(function () { delete days[date]; });
    }
    function freeSeats(date, zid, time, durMin) {
      var d = days[date]; if (!d || d.loading) return null;
      var st = new Date(at(date, time)).getTime(), en = st + durMin * 60000;
      var hits = function (x) { return new Date(x.starts_at).getTime() < en && new Date(x.ends_at).getTime() > st; };
      var busy = {};
      d.rows.forEach(function (b) { if (holds(b) && hits(b)) (b.table_booking_tables || []).forEach(function (x) { busy[x.table_id] = 1; }); });
      var zoneBlocked = false;
      d.blocks.forEach(function (k) { if (k.zone_id === zid && hits(k)) { if (!k.table_ids) zoneBlocked = true; else k.table_ids.forEach(function (id) { busy[id] = 1; }); } });
      if (zoneBlocked) return 0;
      return S.tables.filter(function (t) { return t.zone_id === zid && t.active && !busy[t.id]; }).reduce(function (n, t) { return n + t.seats_max; }, 0);
    }
    A.ui.modal(html, function (m) {
      var q = function (id) { return m.querySelector('#' + id); };
      function pickSvc() {
        // El turno viene dado: la zona decide el espacio (alta = Restaurant & Cocktails, baja = Coffee, Bakery & Kitchen)
        // y la hora el servicio (mediodía = comida, el resto = cena).
        var zid = q('nwZone').value, tv = q('nwTime').value, mn = +tv.slice(0, 2) * 60 + +tv.slice(3, 5); if (+tv.slice(0, 2) < 6) mn += 1440;
        var ofZone = svc.filter(function (x) { return !x.zone_ids || x.zone_ids.indexOf(zid) !== -1; }).sort(function (a, b) { return a.start_min - b.start_min; });
        var s = !ofZone.length ? svc[0] : mn < 17 * 60 ? ofZone[0] : ofZone[ofZone.length - 1];
        q('nwSvc').value = s ? s.id : ''; q('nwSvcName').textContent = s ? s.name_es : '—';
        if (!durTouched) q('nwDur').value = defDur(s);
        durHint();
      }
      var durTouched = false;
      // Duración por defecto: la del turno, más el tiempo extra de los grupos grandes (Configuración → Turnos) si hay tantas personas o más.
      function defDur(s) { var n = +q('nwParty').value || 0; return s ? s.duration_min + (s.big_party_from > 0 && n >= s.big_party_from ? (s.big_party_extra_min || 0) : 0) : 90; }
      function durHint() { q('nwDurHint').textContent = durText(q('nwTime').value, +q('nwDur').value); }
      function depRow() {
        var z = S.zones.filter(function (x) { return x.id === q('nwZone').value; })[0] || {};
        // Quien llega sin reserva (walk-in) o se sienta ya no necesita tarjeta de garantía: se crea gratuita.
        amtTouched = false; defType(z); defAmt(z); typeUi();
      }
      // Importe por defecto = el de la zona; si la zona cobra por persona, se multiplica por las personas de la reserva (antes salía solo el de una persona).
      var amtTouched = false, typeTouched = false;
      // Una reserva creada a mano sale siempre GRATUITA de partida (queda confirmada al momento); quien la crea elige tarjeta, cobro o transferencia si lo necesita.
      function defType() { q('nwType').value = 'free'; }
      function defAmt(z) {
        z = z || S.zones.filter(function (x) { return x.id === q('nwZone').value; })[0] || {};
        var n = Math.max(1, +q('nwParty').value || 1);
        q('nwAmt').value = z.deposit_cents > 0 ? (z.deposit_per_person ? z.deposit_cents * n : z.deposit_cents) / 100 : 20;
      }
      function typeUi() {
        var ty = q('nwType').value; q('nwAmtRow').hidden = ty === 'free'; q('nwTrStRow').hidden = ty !== 'transfer'; q('nwTrFileRow').hidden = !(ty === 'transfer' && q('nwTrSt').value === 'paid');
        q('nwTypeNote').textContent = ty === 'card' ? 'Se enviará un email al cliente (obligatorio) con un enlace para dar los datos de su tarjeta como garantía. No se cobra nada salvo no show o anulación tardía. La mesa se le guarda 24 h.'
          : ty === 'transfer' ? 'La reserva queda confirmada. El cliente paga por transferencia: márcala como pendiente y, cuando llegue, cámbiala a pagada adjuntando el comprobante.'
          : ty === 'deposit' ? 'Se enviará un email al cliente (obligatorio) con un enlace para pagar el importe con tarjeta y confirmar la reserva. La mesa se le guarda 24 h.' : (q('nwKind').value === 'walkin' || q('nwSeated').checked ? 'Cliente que ya está aquí: no necesita tarjeta de garantía. Queda confirmada al momento.' : 'Queda confirmada ya; si pones email, se le envía la confirmación.');
      }
      function refreshPicks() {
        var auto = m.querySelector('input[name="nwAuto"]:checked').value === 'auto';
        q('nwPicksBox').hidden = auto; q('nwMap').hidden = auto; if (auto) return;
        var starts = at(q('nwDate').value, q('nwTime').value), sv = S.services.filter(function (x) { return x.id === q('nwSvc').value; })[0], ends = new Date(new Date(starts).getTime() + (+q('nwDur').value || (sv ? sv.duration_min : 90)) * 60000).toISOString();
        // Ocupadas: según las reservas del día elegido (el servidor lo vuelve a comprobar al crear).
        var dayRows = (days[q('nwDate').value] || { rows: [] }).rows;
        var busy = S.tables.filter(function (t) { return dayRows.some(function (b) { return holds(b) && (b.table_booking_tables || []).some(function (x) { return x.table_id === t.id; }) && b.starts_at < ends && b.ends_at > starts; }); }).map(function (t) { return t.id; });
        var keep = [].map.call(q('nwPicks').querySelectorAll('input:checked'), function (i) { return i.value; });
        if (!keep.length) keep = preIds;
        q('nwPicks').innerHTML = tablesPicker(q('nwZone').value, keep, busy);
        drawNw();
      }
      function drawNw() { pickMapDraw(q('nwMap'), q('nwPicks'), q('nwZone').value, null, function () { var st = at(q('nwDate').value, q('nwTime').value), sv = S.services.filter(function (x) { return x.id === q('nwSvc').value; })[0]; return [st, new Date(new Date(st).getTime() + (+q('nwDur').value || (sv ? sv.duration_min : 90)) * 60000).toISOString()]; }, (days[q('nwDate').value] || { rows: [] }).rows); }
      pickMapWire(q('nwMap'), q('nwPicks'), drawNw);
      // Sin hora elegida: la de la franja del plano; si es hoy, la siguiente; otro día, las 21:00.
      var want = pre.time || (onPlan ? formTime() : '') || (S.date === today() ? hm(new Date().toISOString()) : '21:00') || optsT[0] || '13:00';
      var slotsNow = webSlots(q('nwZone').value);
      timeField(m, 'nwTime', q('nwZone').value, toSlot(slotsNow, want), false);
      pickSvc(); depRow(); refreshPicks();
      if (pre.prefill) { q('nwName').value = pre.prefill.name || ''; q('nwEmail').value = pre.prefill.email || ''; q('nwPhone').value = pre.prefill.phone || ''; q('nwParty').value = pre.prefill.party || 2; pickSvc(); defType(); typeUi(); defAmt(); refreshPicks(); }
      attachSuggest(m, 'nw');
      m.addEventListener('change', function (e) { if (e.target.id === 'nwTime' || e.target.id === 'nwDate') { pickSvc(); refreshPicks(); } });
      q('nwFree').addEventListener('change', function () { var v = q('nwTime').value; timeField(m, 'nwTime', q('nwZone').value, q('nwFree').checked ? v : toSlot(webSlots(q('nwZone').value), v), q('nwFree').checked); pickSvc(); refreshPicks(); });
      q('nwDur').addEventListener('input', function () { durTouched = true; durHint(); refreshPicks(); });
      q('nwZone').addEventListener('change', function () { var v = q('nwTime').value; timeField(m, 'nwTime', q('nwZone').value, q('nwFree').checked ? v : toSlot(webSlots(q('nwZone').value), v), q('nwFree').checked); pickSvc(); depRow(); q('nwPicks').innerHTML = ''; refreshPicks(); });
      q('nwType').addEventListener('change', typeUi); q('nwTrSt').addEventListener('change', typeUi);
      q('nwAmt').addEventListener('input', function () { amtTouched = true; });
      q('nwType').addEventListener('change', function () { typeTouched = true; });
      q('nwParty').addEventListener('input', function () { if (!durTouched) { q('nwDur').value = defDur(S.services.filter(function (x) { return x.id === q('nwSvc').value; })[0]); durHint(); refreshPicks(); } if (!typeTouched) { defType(); typeUi(); } if (!amtTouched) defAmt(); });   // al cambiar las personas se recalcula, salvo que ya hayas escrito tú el importe
      q('nwKind').addEventListener('change', function () { if (q('nwKind').value === 'walkin') q('nwSeated').checked = true; depRow(); });
      q('nwSeated').addEventListener('change', depRow);
      [].forEach.call(m.querySelectorAll('input[name="nwAuto"]'), function (r) { r.addEventListener('change', refreshPicks); });
      function paint() {
        var date = q('nwDate').value, zid = q('nwZone').value, time = q('nwTime').value, party = +q('nwParty').value || 0, dur = +q('nwDur').value || 90, free = q('nwFree').checked;
        if (date) loadOther(date, function () { if (document.body.contains(m)) { refreshPicks(); paint(); } });
        [].forEach.call(m.querySelectorAll('[data-nwday]'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.nwday === date)); });
        [].forEach.call(m.querySelectorAll('[data-nwzone]'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.nwzone === zid)); });
        [].forEach.call(m.querySelectorAll('[data-party]'), function (b) { b.setAttribute('aria-pressed', String(+b.dataset.party === party)); });
        var list = webSlots(zid), showGrid = !free && list.length > 0;
        q('nwTimeBox').hidden = showGrid; q('nwSlots').hidden = !showGrid;
        var groups = [], by = {};
        list.forEach(function (t) {
          var mn = +t.slice(0, 2) * 60 + +t.slice(3, 5); if (+t.slice(0, 2) < 6) mn += 1440;
          var g = mn < 720 ? 'Mañana' : mn < 1020 ? 'Mediodía' : 'Tarde y noche';
          if (!by[g]) { by[g] = []; groups.push(g); } by[g].push(t);
        });
        q('nwSlots').innerHTML = groups.map(function (g) {
          return '<div class="rc-slotg"><span>' + g + '</span><div class="rc-slots">' + by[g].map(function (t) {
            var n = date ? freeSeats(date, zid, t, dur) : null;
            return '<button type="button" data-slot="' + t + '" aria-pressed="' + (t === time) + '" class="' + (n == null ? '' : n < party ? 'is-full' : n < party + 8 ? 'is-low' : '') + '"><b>' + t + '</b><small>' + (n == null ? '…' : n < party ? 'sin sitio' : n + ' libres') + '</small></button>';
          }).join('') + '</div></div>';
        }).join('');
        var z = S.zones.filter(function (x) { return x.id === zid; })[0] || {}, ty = q('nwType').value, amt = Math.round((+q('nwAmt').value || 0) * 100);
        var manual = m.querySelector('input[name="nwAuto"]:checked').value === 'manual';
        var names = manual ? [].map.call(q('nwPicks').querySelectorAll('input:checked'), function (i) { return (tableById(i.value) || {}).name; }).filter(Boolean).join(' + ') : '';
        var payTxt = ty === 'card' ? 'Tarjeta de garantía ' + eur(amt) + ' (se le envía email)' : ty === 'deposit' ? 'Cobro ' + eur(amt) + ' (se le envía email)' : ty === 'transfer' ? 'Transferencia ' + eur(amt) : 'Sin tarjeta: se confirma al momento';
        q('nwMesaSum').textContent = manual ? names || 'sin elegir' : 'automática';
        q('nwPaySum').textContent = ty === 'free' ? 'sin tarjeta' : eur(amt);
        q('nwSum1').textContent = (date ? dayLabel(date) : '') + ' · ' + time + ' · ' + party + (party === 1 ? ' persona' : ' personas');
        var n0 = date && time ? freeSeats(date, zid, time, dur) : null;
        q('nwSum2').textContent = (z.name_es || '') + (names ? ' · mesa ' + names : '') + ' · ' + payTxt + (n0 != null && n0 < party ? ' · ⚠ no hay sitio libre a esa hora' : '');
        q('nwSum2').className = n0 != null && n0 < party ? 'is-warn' : '';
      }
      var fire = function (el, type) { el.dispatchEvent(new Event(type, { bubbles: true })); };
      m.addEventListener('click', function (e) {
        var t = e.target.closest('button'); if (!t) return;
        var d = t.dataset;
        if (d.nwday) { q('nwDate').value = d.nwday; fire(q('nwDate'), 'change'); }
        else if (d.step) { q('nwParty').value = Math.min(60, Math.max(1, (+q('nwParty').value || 1) + +d.step)); fire(q('nwParty'), 'input'); }
        else if (d.party) { q('nwParty').value = d.party; fire(q('nwParty'), 'input'); }
        else if (d.nwzone) { q('nwZone').value = d.nwzone; fire(q('nwZone'), 'change'); }
        else if (d.slot) { q('nwTime').value = d.slot; fire(q('nwTime'), 'change'); }
      });
      m.addEventListener('change', paint); m.addEventListener('input', paint);
      paint();
      if (q('nwHold')) q('nwHold').addEventListener('click', function () { var ids = [].map.call(q('nwPicks').querySelectorAll('input:checked'), function (i) { return i.value; }); m.remove(); openHold({ date: q('nwDate').value, time: q('nwTime').value, zone: q('nwZone').value, tables: ids.length ? ids : preIds }); });
      q('nwForm').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var zoneRow = S.zones.filter(function (x) { return x.id === q('nwZone').value; })[0];
        var manual = m.querySelector('input[name="nwAuto"]:checked').value === 'manual';
        var tables = manual ? [].map.call(q('nwPicks').querySelectorAll('input:checked'), function (i) { return i.value; }) : null;
        var msg = q('nwMsg'); msg.hidden = true;
        if (manual && !tables.length) { msg.textContent = 'Elige al menos una mesa o deja la asignación automática.'; msg.hidden = false; return; }
        if (!slotOk(q('nwTime').value)) { msg.textContent = SLOT_MSG; msg.hidden = false; q('nwTime').focus(); return; }
        var pres = q('nwPres').value;
        if (!pres || pres === '__new' || pres.indexOf('team:') === 0) { msg.textContent = 'Elige el prescriptor para crear la reserva.'; msg.hidden = false; q('nwPres').focus(); return; }
        var ty = q('nwType').value;
        if (ty === 'card' && (q('nwSeated').checked || q('nwKind').value === 'walkin')) ty = 'free';   // ya está aquí: sin tarjeta de garantía
        var wantPay = ty !== 'free' && ty !== 'transfer', isTr = ty === 'transfer';
        if (isTr) { var _a = q('nwAmt').value; if (_a === '' || !(+_a >= 0)) { msg.textContent = 'Indica el importe de la transferencia.'; msg.hidden = false; return; } if (q('nwTrSt').value === 'paid' && !q('nwTrFile').files[0]) { msg.textContent = 'Para marcar la transferencia como pagada hay que adjuntar el comprobante de pago.'; msg.hidden = false; return; } }
        if (wantPay && !q('nwEmail').value.trim()) { msg.textContent = 'Para pedir la tarjeta o el cobro hace falta el email del cliente.'; msg.hidden = false; return; }
        q('nwGo').disabled = true;
        api('rpc/dining_admin_create', { method: 'POST', body: {
          p_service: q('nwSvc').value, p_starts: at(q('nwDate').value, q('nwTime').value), p_zone: q('nwZone').value, p_party: +q('nwParty').value,
          p_name: q('nwName').value.trim(), p_email: q('nwEmail').value.trim(), p_phone: q('nwPhone').value.trim(), p_notes: q('nwNotes').value.trim(),
          p_tables: tables, p_seated: q('nwSeated').checked, p_request_payment: wantPay, p_hold_hours: 24,
          p_mode: isTr ? 'free' : ty, p_amount_cents: wantPay ? Math.round((+q('nwAmt').value || 0) * 100) : null, p_duration: durTouched ? +q('nwDur').value || null : null, p_prescriber: q('nwPres').value
        } }).then(function (r) {
          var als = picked(m, 'nwAl'), extra = {}, kd = q('nwKind').value;
          if (als.length) extra.allergy_tags = als; if (kd !== 'normal') extra.kind = kd;
          var after = Object.keys(extra).length ? patch(r.id, extra).then(function () { return r; }, function () { return r; }) : Promise.resolve(r);
          if (!isTr) return after;
          var file = q('nwTrFile').files[0], st = q('nwTrSt').value;
          return after.then(function () { return file ? trUpload(file, r.id) : ''; }).then(function (path) {
            return patch(r.id, { pay_method: 'transfer', transfer_status: st, transfer_cents: Math.round((+q('nwAmt').value || 0) * 100), transfer_proof: path || '', transfer_paid_at: st === 'paid' ? new Date().toISOString() : null });
          }).then(function () { return r; });
        }).then(function (r) {
          m.remove(); S.date = q('nwDate').value; S.time = '';
          var word = r.status === 'pending' ? 'Reserva creada. Hemos enviado un email a ' + q('nwEmail').value.trim() + ' para que confirme la reserva con su tarjeta (' + eur(r.deposit_cents) + ').' :
            q('nwEmail').value.trim() ? 'Reserva creada y confirmación enviada por email.' : 'Reserva creada.';
          enter().then(function () { flash(word, 'ok'); });
        }).catch(function (x) { q('nwGo').disabled = false; msg.textContent = errText(x); msg.hidden = false; });
        void zoneRow;
      });
    }, { sheet: 'rc-new' });
  }


  // Estado de la reserva en vivo (al pinchar la mesa): Ha llegado · Sentado · Postre · Cuenta pedida · Liberar mesa. Se aplica al elegirlo.
  function stateOpts(b) {
    var o = [], st = b.status;
    if (st === 'confirmed' && !b.arrived_at) o.push(['arrived', 'Ha llegado']);
    if (st === 'confirmed' && b.arrived_at) o.push(['unarrive', 'Quitar «ha llegado»']);
    if (st === 'confirmed' || st === 'pending') o.push(['seated', 'Sentado']);
    if (st === 'completed') o.push(['reseat', 'Volver a sentada (la liberé sin querer)']);
    if (st === 'seated' && (b.dessert_at || b.bill_at)) o.push(['seated_clean', 'Sentada (quitar postre y cuenta)']);
    if (st === 'seated' && !b.dessert_at) o.push(['dessert', 'Postre']);
    if (st === 'seated' && b.dessert_at && !b.bill_at) o.push(['undessert', 'Quitar «postre»']);
    if (st === 'seated' && !b.bill_at) o.push(['bill', 'Cuenta pedida']);
    if (st === 'seated' && b.bill_at) o.push(['unbill', 'Quitar «cuenta pedida»']);
    if (st === 'seated') o.push(['unseat', 'Volver a Confirmada (no están sentados)']);
    if (st === 'seated' || (st === 'confirmed' && b.arrived_at)) o.push(['release', 'Liberar mesa (se van o ya se han ido)']);
    return o;
  }
  function stateField(b) {
    var o = stateOpts(b); if (!o.length) return '';
    var cur = ST[b.status] || b.status, fl = b.status === 'seated' ? (b.bill_at ? ' · cuenta pedida' : b.dessert_at ? ' · postre' : '') : (b.status === 'confirmed' && b.arrived_at ? ' · ha llegado' : '');
    return '<label class="ad-field full mt-state"><span>Estado de la reserva</span><select id="edState"><option value="">' + esc(cur + fl) + ' (actual)</option>' +
      o.map(function (x) { return '<option value="' + x[0] + '">' + x[1] + '</option>'; }).join('') + '</select></label>';
  }
  // ¿Hay otra reserva viva en alguna de las mesas de esta, a la vez? (al devolverla a «sentada» no debe pisar a otra)
  function tableClash(b) {
    var ids = (b.table_booking_tables || []).map(function (x) { return x.table_id; });
    return S.bookings.filter(function (o) {
      return o.id !== b.id && holds(o) && o.starts_at < b.ends_at && o.ends_at > b.starts_at && (o.table_booking_tables || []).some(function (x) { return ids.indexOf(x.table_id) !== -1; });
    });
  }
  function applyState(b, v, m) {
    var now = new Date().toISOString(), body = null, msg = '';
    if (v === 'arrived') { body = { arrived_at: now }; msg = 'Llegada anotada.'; }
    else if (v === 'unarrive') { body = { arrived_at: null, bar_at: null }; msg = 'Quitada la llegada.'; }
    else if (v === 'seated') {
      if (b.status === 'pending' && b.deposit_cents > 0 && !confirm('La fianza de ' + eur(b.deposit_cents) + ' no está pagada. ¿Sentarlos igualmente? Se confirma la reserva sin fianza.')) return Promise.resolve(false);
      body = { status: 'seated', arrived_at: b.arrived_at || now, hold_until: new Date(Date.now() + 864e5).toISOString() }; msg = 'Sentados.';
    }
    else if (v === 'reseat') {
      var cl = tableClash(b);
      if (cl.length && !confirm('Ya hay otra reserva en esa mesa (' + cl.slice(0, 2).map(function (x) { return (x.name || 'Sin nombre') + ' ' + hm(x.starts_at); }).join(', ') + '). ¿Volver a sentarla igualmente?')) return Promise.resolve(false);
      body = { status: 'seated', cleaned_at: null, finished_at: null, hold_until: new Date(Date.now() + 864e5).toISOString() }; msg = 'Vuelve a estar sentada.';
    }
    else if (v === 'seated_clean') { body = { dessert_at: null, bill_at: null }; msg = 'Sentada otra vez (sin postre ni cuenta).'; }
    else if (v === 'dessert') { body = { dessert_at: now }; msg = 'Anotado: van por el postre.'; }
    else if (v === 'undessert') { body = { dessert_at: null }; msg = 'Quitado «postre».'; }
    else if (v === 'bill') { body = { bill_at: now }; msg = 'Anotado: han pedido la cuenta.'; }
    else if (v === 'unbill') { body = { bill_at: null }; msg = 'Quitada «cuenta pedida».'; }
    else if (v === 'unseat') { body = unseatBody(b); msg = 'Vuelve a Confirmada: ya no está sentada.'; }
    else if (v === 'release') {
      if (!confirm('¿Liberar la mesa? La reserva se marca como terminada y la mesa queda libre al momento. Si te equivocas, puedes volver a sentarla desde su estado.')) return Promise.resolve(false);
      body = { status: 'completed', cleaned_at: now }; msg = 'Mesa liberada.';
    }
    if (!body) return Promise.resolve(false);
    return patch(b.id, body).then(function () { m.remove(); return done(msg); }).then(function () { return true; });
  }
  // Las reservas solo se piden en punto, y cuarto, y media y menos cuarto (19:00, 19:15, 19:30…).
  var SLOT_MIN = 15;
  // Horas que ofrece la web en esa zona (según sus turnos). Fuera de ellas solo con «Otra hora».
  function webSlots(zoneId) {
    var set = {};
    S.services.filter(function (s) { return s.active && (!s.zone_ids || s.zone_ids.indexOf(zoneId) !== -1); }).forEach(function (s) {
      for (var m = s.start_min; m <= s.last_min; m += s.slot_min) set[hhmm(m)] = m;
    });
    return Object.keys(set).sort(function (a, b) { return set[a] - set[b]; });
  }
  function toSlot(list, v) {
    if (!list.length || list.indexOf(v) !== -1) return v;
    var min = function (x) { var n = +x.slice(0, 2) * 60 + +x.slice(3, 5); return +x.slice(0, 2) < 6 ? n + 1440 : n; };
    return list.filter(function (x) { return min(x) >= min(v); })[0] || list[list.length - 1];
  }
  // Campo de hora: desplegable con las horas de la web o, marcando «Otra hora», un campo libre.
  function timeField(m, id, zoneId, value, free) {
    var box = m.querySelector('#' + id + 'Box'), list = webSlots(zoneId);
    if (free || !list.length) box.innerHTML = '<input type="time" id="' + id + '" step="900" value="' + esc(value) + '">';
    else box.innerHTML = '<select id="' + id + '">' + list.map(function (t) { return '<option' + (t === value ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select>';
  }
  function durText(start, min) {
    if (!start || !min) return '';
    var a = +start.slice(0, 2) * 60 + +start.slice(3, 5), h = Math.floor(min / 60), r = min % 60;
    return 'Mesa ocupada de ' + start + ' a ' + hhmm(a + min) + ' (' + (h ? h + ' h' : '') + (h && r ? ' ' : '') + (r ? r + ' min' : '') + ').';
  }
  function slotOk(hhmmStr) { var m = /^(\d{1,2}):(\d{2})/.exec(hhmmStr || ''); return !!m && (+m[2]) % SLOT_MIN === 0; }
  var SLOT_MSG = 'La hora tiene que ser en punto, y cuarto, y media o menos cuarto (por ejemplo 19:00, 19:15, 19:30 o 19:45).';
  // Correos que la web ha mandado a esta reserva (registro email_log) y, si se pide, su estado de entrega según Brevo.
  var MAIL_ST = { sent: 'Enviado a Brevo', delivered: 'Entregado', opened: 'Entregado y abierto', delayed: 'Retrasado', failed: 'No entregado', unknown: 'Sin confirmación' };
  function mailRows(rows, st) {
    return '<ul class="mt-loglist">' + rows.map(function (r) {
      var when = new Intl.DateTimeFormat('es-ES', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(r.at));
      var x = st && r.message_id ? st[r.message_id] : null;
      var lbl = !r.ok ? '<span class="ad-tag is-red">No salió: ' + esc(String(r.error || 'error de envío').slice(0, 120)) + '</span>'
        : x ? '<span class="ad-tag ' + (x.status === 'delivered' || x.status === 'opened' ? 'is-green' : x.status === 'failed' ? 'is-red' : '') + '">' + esc(MAIL_ST[x.status] || x.status) + (x.detail && x.status === 'failed' ? ' (' + esc(x.detail) + ')' : '') + '</span>' + (x.status === 'unknown' && x.detail ? ' <span class="ad-meta">' + esc(x.detail) + '</span>' : '')
        : '<span class="ad-tag">Enviado</span>';
      return '<li><span class="ad-meta">' + esc(when) + '</span> ' + esc(r.subject || '(sin asunto)') + ' ' + lbl + '</li>';
    }).join('') + '</ul>';
  }
  function loadMails(box, b) {
    var to = String(b.email || '').trim().toLowerCase();
    if (!to) { box.innerHTML = '<p class="ad-meta">Esta reserva no tiene email: no se le envía ningún correo.</p>'; return; }
    api('email_log?to_email=eq.' + encodeURIComponent(to) + '&select=*&order=at.desc&limit=30').then(function (rows) {
      rows = rows || [];
      if (!rows.length) { box.innerHTML = '<p class="ad-meta">No hay correos registrados para ' + esc(to) + '. El registro empieza el día que se activó: los anteriores no constan.</p>'; return; }
      var ids = rows.filter(function (r) { return r.ok && r.message_id; }).slice(0, 15).map(function (r) { return r.message_id; });
      box.innerHTML = '<p class="ad-meta">A ' + esc(to) + ' (solo los enviados desde que se activó el registro)</p>' + mailRows(rows) +
        (ids.length ? '<button type="button" class="ad-btn is-small is-ghost" id="mailCheck">Comprobar entrega</button> <span class="ad-meta" id="mailCheckMsg"></span>' : '');
      var btn = box.querySelector('#mailCheck'); if (!btn) return;
      btn.addEventListener('click', function () {
        btn.disabled = true; var msg = box.querySelector('#mailCheckMsg'); msg.textContent = 'Preguntando a Brevo…';
        var h = trAuth(); h['Content-Type'] = 'application/json';
        fetch(A.cfg.url + '/functions/v1/booking-email', { method: 'POST', headers: h, body: JSON.stringify({ action: 'email_status', message_ids: ids }) })
          .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.ok) throw new Error('no disponible'); return j; }); })
          .then(function (j) { box.querySelector('ul').outerHTML = mailRows(rows, j.status); msg.textContent = 'Estado según Brevo (solo guarda unos 30 días).'; btn.disabled = false; })
          .catch(function () { btn.disabled = false; msg.textContent = 'No se ha podido comprobar ahora. Prueba de nuevo en un momento.'; });
      });
    }).catch(function () { box.innerHTML = '<p class="ad-meta">El registro de correos aún no está activado (falta ejecutar mesas_correos.sql y publicar la función de correo).</p>'; });
  }
  function openEdit(b) {
    var cur = (b.table_booking_tables || []).map(function (x) { return x.table_id; });
    var busyFor = function (starts, ends) {
      return S.tables.filter(function (t) { return S.bookings.some(function (o) { return o.id !== b.id && holds(o) && (o.table_booking_tables || []).some(function (x) { return x.table_id === t.id; }) && o.starts_at < ends && o.ends_at > starts; }); }).map(function (t) { return t.id; });
    };
    var dur = new Date(b.ends_at).getTime() - new Date(b.starts_at).getTime();
    var dateV = S.date, timeV = hm(b.starts_at);
    var canSeat = b.status !== 'seated';
    modal('<h2>Editar reserva</h2><p class="ad-meta">' + esc(b.ref) + ' · ' + esc(zoneName(b.zone_id)) + ' · ' + esc(ST[b.status] || b.status) + '</p><p class="ad-msg is-error" id="edMsg" hidden></p>' + stateField(b) +
      '<div class="ad-grid">' +
      '<label class="ad-field"><span>Día</span><input type="date" id="edDate" value="' + dateV + '"></label>' +
      '<div class="ad-field"><span>Hora</span><div id="edTimeBox"></div><label class="mt-check mt-free"><input type="checkbox" id="edFree"> Otra hora (fuera del horario de la web)</label></div>' +
      '<label class="ad-field"><span>Personas</span><input type="number" id="edParty" min="1" max="60" value="' + b.party + '"></label>' +
      '<label class="ad-field"><span>Nombre</span><input type="text" id="edName" value="' + esc(b.name) + '" maxlength="80"></label>' +
      '<label class="ad-field"><span>Teléfono</span><input type="tel" id="edPhone" value="' + esc(b.phone) + '"></label>' +
      '<label class="ad-field"><span>Email</span><input type="email" id="edEmail" value="' + esc(b.email) + '"></label>' +
      '<div class="ad-field full mt-sugg-wrap"><div class="mt-sugg" id="edSugg" role="listbox" hidden></div><p class="mt-known" id="edKnown" hidden></p></div>' +
      '<label class="ad-field"><span>Duración de la mesa (min)</span><input type="number" id="edDur" min="15" max="600" step="5" value="' + Math.round(dur / 60000) + '"></label>' +
      '<p class="ad-hint full mt-durhint" id="edDurHint"></p>' +
      (b.email && b.status === 'confirmed' ? '<p class="ad-hint full">Si cambias el día, la hora o las personas, el cliente recibe un email de «Reserva modificada» con el antes y el ahora.</p>' : '') +
      '<label class="ad-field full"><span>Notas de la reserva (internas: el cliente no las ve)</span><textarea id="edNotes" maxlength="500">' + esc(b.notes) + '</textarea></label>' +
      '</div>' +
      '<div class="ad-field"><span>Mesas · <b id="edCap"></b></span><div id="edMap"></div><details class="mt-more"><summary>Elegir de la lista</summary><div class="mt-picks" id="edPicks"></div></details><p class="ad-meta">Toca las mesas en el plano (amarillo = elegidas, negro = ocupadas a esa hora).</p></div>' +
      '<details class="mt-more"><summary>Alergias y etiquetas</summary>' +
      '<div class="ad-field"><span>Alergias, intolerancias y etiquetas de esta reserva</span>' + chips('edAl', b.allergy_tags) + (can('tables_crm') ? '<label class="mt-check"><input type="checkbox" id="edAlKeep"> Guardarlas también en la ficha del cliente (para próximas reservas)</label>' : '') + '</div>' +
      '</details>' +
      (can('tables_crm') ? '<details class="mt-more"><summary>Ficha del cliente (empresa, cuenta, bloqueo)</summary>' +
      '<div class="ad-field mt-cust"><span>Ficha del cliente' + (ckey(b) ? '' : ' (sin email ni teléfono: no se puede guardar)') + '</span>' +
      '<div class="mt-two"><select id="edType">' + Object.keys(CT).map(function (k) { return '<option value="' + k + '"' + (((noteOf(b) || {}).customer_type || 'particular') === k ? ' selected' : '') + '>' + esc(CT[k]) + '</option>'; }).join('') + '</select>' +
      '<input type="text" id="edCompany" maxlength="80" placeholder="Empresa / grupo" value="' + esc((noteOf(b) || {}).company || '') + '"></div>' +
      '<div class="mt-two"><input type="text" id="edTax" maxlength="20" placeholder="CIF (para facturar)" value="' + esc((noteOf(b) || {}).tax_id || '') + '">' + (can('tables_accounts') ? accField('edAcc', (noteOf(b) || {}).account_id) : '<div></div>') + '</div>' +
      '<div class="mt-accrow" id="edAccRow"></div>' +
      '<textarea id="edCNote" maxlength="500" placeholder="Comentarios sobre este cliente (alergias, trato, preferencias…)">' + esc((noteOf(b) || {}).note || '') + '</textarea>' +
      '<label class="mt-check"><input type="checkbox" id="edBlock"' + ((noteOf(b) || {}).blocked ? ' checked' : '') + '> Bloquear: que no pueda volver a reservar</label>' +
      '<input type="text" id="edBlockWhy" maxlength="200" placeholder="Motivo del bloqueo (solo lo ve el equipo)" value="' + esc((noteOf(b) || {}).blocked_reason || '') + '"></div>' +
      '</details>' : '') +
      '<details class="mt-more" id="edAppBox"><summary>Pedidos de la app</summary><div id="edApp" class="mt-log"><p class="ad-meta">Se carga al abrir.</p></div></details>' +
      '<details class="mt-more" id="edMailBox"><summary>Correos enviados al cliente</summary><div id="edMail" class="mt-log"><p class="ad-meta">Se carga al abrir.</p></div></details>' +
      '<details class="mt-more" id="edLogBox"><summary>Historial de cambios</summary><div id="edLog" class="mt-log"><p class="ad-meta">Se carga al abrir.</p></div></details>' +
      trBlock(b) +
      '<details class="mt-more"><summary>Tipo, prescriptor y gasto</summary><div class="ad-grid">' +
      '<label class="ad-field"><span>Tipo de reserva</span><select id="edKind">' + Object.keys(BK_KIND).map(function (k) { return '<option value="' + k + '"' + ((b.kind || 'normal') === k ? ' selected' : '') + '>' + BK_KIND[k] + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Prescriptor</span><select id="edPres">' + presOptions(b.prescriber) + '</select></label>' +
      '<label class="ad-field"><span>Gasto de la visita (€)</span><input type="number" id="edSpend" min="0" step="0.01" value="' + (b.spend_cents != null ? b.spend_cents / 100 : '') + '" placeholder="se rellenará con el TPV"></label></div></details>' +
      '<div class="mt-foot"><button type="button" class="ad-btn is-ghost" data-close>Cerrar</button>' +
      (b.status === 'completed' ? '' : '<button type="button" class="ad-btn is-ghost" id="edMove">Cambiar de mesa</button>') +
      (['confirmed', 'pending', 'seated'].indexOf(b.status) !== -1 ? '<button type="button" class="ad-btn is-ghost" id="edCxRest">Anular por el restaurante</button>' : '') +
      (b.email && (b.status === 'confirmed' || b.status === 'pending') ? '<button type="button" class="ad-btn is-ghost" id="edResend">Reenviar email</button>' : '') +
      '<button type="button" class="ad-btn" id="edSave">Guardar</button>' + (canSeat ? '<button type="button" class="ad-btn is-ghost" id="edSeat">Guardar y sentar</button>' : '<button type="button" class="ad-btn is-ghost" id="edUnseat" title="Si la sentaste sin querer">Deshacer sentado</button>') + '</div>',
      function (m) {
        var q = function (id) { return m.querySelector('#' + id); };
        timeField(m, 'edTime', b.zone_id, timeV, webSlots(b.zone_id).indexOf(timeV) === -1);
        q('edFree').checked = webSlots(b.zone_id).indexOf(timeV) === -1;
        function starts() { return at(q('edDate').value, q('edTime').value); }
        function durMs() { return (+q('edDur').value || dur / 60000) * 60000; }
        function durHint() { q('edDurHint').textContent = durText(q('edTime').value, durMs() / 60000); }
        function picks(keepSel) {
          var st = starts(), en = new Date(new Date(st).getTime() + durMs()).toISOString();
          var sel = keepSel ? [].map.call(q('edPicks').querySelectorAll('input:checked'), function (i) { return i.value; }) : cur;
          q('edPicks').innerHTML = tablesPicker(b.zone_id, sel, busyFor(st, en));
          cap(); drawEd();
        }
        function drawEd() { pickMapDraw(q('edMap'), q('edPicks'), b.zone_id, b.id, function () { var st = starts(); return [st, new Date(new Date(st).getTime() + durMs()).toISOString()]; }); }
        function cap() {
          var ids = [].map.call(q('edPicks').querySelectorAll('input:checked'), function (i) { return i.value; });
          var seats = ids.map(tableById).filter(Boolean).reduce(function (n, t) { return n + t.seats_max; }, 0), party = +q('edParty').value || 0;
          q('edCap').textContent = ids.length ? ids.map(function (i) { return tableById(i).name; }).join(' + ') + ' · ' + seats + ' plazas' + (party > seats ? ' · faltan ' + (party - seats) + ': junta otra mesa' : '') : 'ninguna elegida';
          q('edCap').style.color = party > seats && ids.length ? 'var(--red)' : '';
        }
        picks(false); pickMapWire(q('edMap'), q('edPicks'), drawEd); durHint();
        // Ficha del cliente: si la reserva pasa a otra persona, se muestran los datos de ESA persona (no se copian los del anterior).
        var fichaKey = ckey(b);
        function fillFicha() {
          var key = ckey({ email: q('edEmail').value, phone: q('edPhone').value }); if (key === fichaKey) return; fichaKey = key;
          if (!q('edType')) return;
          var n = S.notes[key] || {};
          q('edType').value = n.customer_type || 'particular'; q('edCompany').value = n.company || ''; q('edTax').value = n.tax_id || ''; q('edCNote').value = n.note || '';
          q('edBlock').checked = !!n.blocked; q('edBlockWhy').value = n.blocked_reason || '';
          if (q('edAcc') && !q('edAcc').disabled) q('edAcc').value = n.account_id || '';
        }
        attachSuggest(m, 'ed', fillFicha);
        ['edEmail', 'edPhone'].forEach(function (id) { q(id).addEventListener('change', fillFicha); });
        if (q('edCxRest')) q('edCxRest').addEventListener('click', function () { m.remove(); cancelByRestaurant(b); });
        if (q('edResend')) q('edResend').addEventListener('click', function () {
          var btn = q('edResend'), em = q('edMsg'); em.hidden = true;
          if (q('edEmail').value.trim().toLowerCase() !== String(b.email).toLowerCase()) { em.textContent = 'Has cambiado el email: pulsa «Guardar» y el correo sale solo a la dirección nueva.'; em.hidden = false; return; }
          btn.disabled = true;
          var h = trAuth(); h['Content-Type'] = 'application/json';
          fetch(A.cfg.url + '/functions/v1/booking-email', { method: 'POST', headers: h, body: JSON.stringify({ action: 'table_resend', booking_id: b.id }) })
            .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || 'error'); }); })
            .then(function () { flash('Email reenviado a ' + b.email + '.', 'ok'); btn.textContent = 'Enviado'; })
            .catch(function () { btn.disabled = false; em.textContent = 'No se ha podido reenviar el email. Inténtalo en un momento.'; em.hidden = false; });
        });
        q('edLogBox').addEventListener('toggle', function () {
          if (!q('edLogBox').open || q('edLog').dataset.loaded) return; q('edLog').dataset.loaded = '1';
          api('dining_booking_log?booking_id=eq.' + b.id + '&select=*&order=at.desc&limit=100').then(function (rows) { q('edLog').innerHTML = logHtml(rows || [], false); })
            .catch(function () { q('edLog').innerHTML = '<p class="ad-meta">El historial se activa al ejecutar mesas_servicio2.sql.</p>'; });
        });
        q('edMailBox').addEventListener('toggle', function () {
          if (!q('edMailBox').open || q('edMail').dataset.loaded) return; q('edMail').dataset.loaded = '1'; loadMails(q('edMail'), b);
        });
        q('edAppBox').addEventListener('toggle', function () {
          if (!q('edAppBox').open || q('edApp').dataset.loaded) return; q('edApp').dataset.loaded = '1';
          api('app_orders?table_booking_id=eq.' + b.id + '&select=ref,mode,table_name,total_cents,status,payment_status,paid_at,app_order_items(name,qty,variant)&order=paid_at.asc').then(function (rows) { q('edApp').innerHTML = appOrdersHtml(rows || []); })
            .catch(function () { q('edApp').innerHTML = '<p class="ad-meta">Los pedidos de la app se activan al ejecutar app_rocecover.sql.</p>'; });
        });
        // Cargar el gasto de la visita al saldo de la cuenta de empresa / grupo.
        var charged = null;
        function accRow() {
          var sel = q('edAcc'), row = q('edAccRow'); if (!sel || sel.disabled || !sel.value) { row.innerHTML = ''; return; }
          var a = (S.accounts || []).filter(function (x) { return x.id === sel.value; })[0]; if (!a) { row.innerHTML = ''; return; }
          var sp = Math.round((+q('edSpend').value || 0) * 100);
          if (a.kind === 'contado') { row.innerHTML = '<p class="ad-meta">' + esc(a.name) + ' paga al contado: no usa saldo.</p>'; return; }
          row.innerHTML = charged ? '<p class="ad-meta">✓ Ya cargado a ' + esc(a.name) + ': ' + eur(-charged.amount_cents) + ' (' + esc(fmtShort(charged.created_at)) + '). Saldo: ' + eur(accBal(a.id)) + '.</p>'
            : sp > 0 ? '<button type="button" class="ad-btn is-small" id="edCharge">Cargar ' + eur(sp) + ' al saldo de ' + esc(a.name) + ' (' + eur(accBal(a.id)) + ')</button>'
            : '<p class="ad-meta">Saldo de ' + esc(a.name) + ': ' + eur(accBal(a.id)) + '. Anota el gasto de la visita (abajo) para cargarlo al saldo.</p>';
        }
        if (q('edAcc')) {
          api('dining_account_moves?booking_id=eq.' + b.id + '&kind=eq.spend&select=*&limit=1').then(function (r) { charged = (r || [])[0] || null; accRow(); }).catch(function () {});
          q('edAcc').addEventListener('change', accRow); q('edSpend').addEventListener('input', accRow); accRow();
          q('edAccRow').addEventListener('click', function (ev) {
            var btn = ev.target.closest('#edCharge'); if (!btn) return;
            var a = (S.accounts || []).filter(function (x) { return x.id === q('edAcc').value; })[0], sp = Math.round((+q('edSpend').value || 0) * 100); if (!a || sp <= 0) return;
            var after = accBal(a.id) - sp;
            if (!confirm('¿Cargar ' + eur(sp) + ' al saldo de ' + a.name + '? Quedará en ' + eur(after) + (after < 0 ? ' (por encima del saldo: pendiente de facturar)' : '') + '.')) return;
            btn.disabled = true;
            addMove(a.id, -sp, 'spend', 'Reserva ' + b.ref + (b.name ? ' · ' + b.name : ''), b.id, ckey(b))
              .then(function () { return b.spend_cents !== sp ? patch(b.id, { spend_cents: sp }) : null; })
              .then(function () { b.spend_cents = sp; return loadConfig(true); })
              .then(function () { return api('dining_account_moves?booking_id=eq.' + b.id + '&kind=eq.spend&select=*&limit=1'); })
              .then(function (r) { charged = (r || [])[0] || null; flash('Cargado al saldo de ' + a.name + '. Saldo ahora: ' + eur(accBal(a.id)) + '.', 'ok'); accRow(); })
              .catch(function (x) { btn.disabled = false; fail(x); });
          });
        }
        q('edPicks').addEventListener('change', cap); q('edParty').addEventListener('input', cap);
        m.addEventListener('change', function (e) { if (e.target.id === 'edTime' || e.target.id === 'edDate' || e.target.id === 'edDur') { picks(true); durHint(); } });
        q('edFree').addEventListener('change', function () { var v = q('edTime').value; timeField(m, 'edTime', b.zone_id, q('edFree').checked ? v : toSlot(webSlots(b.zone_id), v), q('edFree').checked); picks(true); durHint(); });
        function save(seat) {
          var msg = q('edMsg'); msg.hidden = true;
          var ids = [].map.call(q('edPicks').querySelectorAll('input:checked'), function (i) { return i.value; });
          if (!ids.length) { msg.textContent = 'Elige al menos una mesa.'; msg.hidden = false; return; }
          if (q('edPm').value === 'transfer') { var _tf = q('edTrFile').files[0], _ta = q('edTrAmt').value; if (_ta === '' || !(+_ta >= 0)) { msg.textContent = 'Indica el importe de la transferencia.'; msg.hidden = false; return; } if (q('edTrSt').value === 'paid' && !_tf && !b.transfer_proof) { msg.textContent = 'Para marcar la transferencia como pagada hay que adjuntar el comprobante de pago.'; msg.hidden = false; return; } }
          var newStart = starts(), same = new Date(newStart).getTime() === new Date(b.starts_at).getTime();
          if (!same && !slotOk(q('edTime').value)) { msg.textContent = SLOT_MSG; msg.hidden = false; return; }
          [q('edSave'), q('edSeat')].forEach(function (x) { if (x) x.disabled = true; });
          var upd = function (force) {
            var body = { p_booking: b.id, p_party: +q('edParty').value, p_starts: same ? null : newStart, p_name: q('edName').value.trim(), p_phone: q('edPhone').value.trim(), p_email: q('edEmail').value.trim(), p_notes: q('edNotes').value.trim(), p_tables: ids, p_duration: +q('edDur').value || null, p_prescriber: q('edPres').value };
            if (force) body.p_force = true;
            return api('rpc/dining_admin_update', { method: 'POST', body: body });
          };
          // Un solape no bloquea: se avisa de con quién y, si se confirma, se guarda igualmente.
          upd(false).catch(function (x) {
            if (!/table_busy/.test(String((x && x.message) || x))) throw x;
            var st0 = new Date(newStart).getTime(), en0 = st0 + (+q('edDur').value || (dur / 60000)) * 60000;
            var cl = S.bookings.filter(function (o) { return o.id !== b.id && holds(o) && new Date(o.starts_at).getTime() < en0 && new Date(o.ends_at).getTime() > st0 && (o.table_booking_tables || []).some(function (y) { return ids.indexOf(y.table_id) !== -1; }); });
            var who = cl.length ? ' con ' + cl.slice(0, 3).map(function (o) { return (o.name || 'Sin nombre') + ' (' + hm(o.starts_at) + '–' + hm(o.ends_at) + ', mesa ' + (bookingTables(o).map(function (t) { return t.name; }).join('+') || '—') + ')'; }).join(', ') + (cl.length > 3 ? ' y ' + (cl.length - 3) + ' más' : '') : ' con otra reserva';
            if (!confirm('⚠ Esta reserva se solapa' + who + '.\n\n¿Guardarla igualmente?')) { var e0 = new Error('cancelled'); e0.silent = true; throw e0; }
            return upd(true);
          })
            .then(function () { var sp = q('edSpend').value; var cents = sp === '' ? null : Math.round(+sp * 100); return cents !== b.spend_cents ? patch(b.id, { spend_cents: cents }) : null; })
            .then(function () { return patch(b.id, { allergy_tags: picked(m, 'edAl'), kind: q('edKind').value }); })
            .then(function () { return trSave(m, b); })
            .then(function () {
              if (!can('tables_crm')) return null;   // sin permiso de clientes no se toca la ficha
              var key = ckey({ email: q('edEmail').value, phone: q('edPhone').value }), cur = S.notes[key] || {}, tags = (cur.tags || []).slice();
              if (q('edAlKeep').checked) picked(m, 'edAl').forEach(function (k) { if (tags.indexOf(k) === -1) tags.push(k); });
              return saveCust(key, { note: q('edCNote').value.trim(), blocked: q('edBlock').checked, blocked_reason: q('edBlockWhy').value.trim(), customer_type: q('edType').value, company: q('edCompany').value.trim(), tax_id: q('edTax').value.trim(), account_id: accVal(q('edAcc')), tags: tags });
            })
            .then(function () { return seat ? patch(b.id, { status: 'seated', hold_until: new Date(Date.now() + 864e5).toISOString() }) : null; })
            .then(function () { var waits = !seat && 'grow_party' in b && b.status === 'confirmed' && b.payment_status === 'guaranteed' && +q('edParty').value > b.party && !!q('edEmail').value.trim(); var day = q('edDate').value; m.remove(); S.date = day; return enter().then(function () { flash(seat ? 'Reserva guardada y sentada.' : waits ? 'Guardado. La ampliación queda pendiente: se le pide al cliente por email que acepte la nueva garantía.' : 'Reserva guardada.', 'ok'); }); })
            .catch(function (x) { [q('edSave'), q('edSeat')].forEach(function (y) { if (y) y.disabled = false; }); if (x && x.silent) return; msg.textContent = /PGRST202|function .*does not exist/.test(String((x && x.message) || x)) ? 'Falta activar el aviso de solapes: hay que ejecutar mesas_solapes.sql en Supabase.' : errText(x); msg.hidden = false; });
        }
        trWire(m, b);
        if (q('edState')) q('edState').addEventListener('change', function () {
          var sel = q('edState'), v = sel.value; if (!v) return; sel.disabled = true;
          applyState(b, v, m).then(function (ok) { if (!ok) { sel.disabled = false; sel.value = ''; } }).catch(function (x) { sel.disabled = false; sel.value = ''; var em = q('edMsg'); em.textContent = errText(x); em.hidden = false; });
        });
        if (q('edUnseat')) q('edUnseat').addEventListener('click', function () {
          q('edUnseat').disabled = true;
          patch(b.id, unseatBody(b)).then(function () { m.remove(); return enter().then(function () { flash('Vuelve a Confirmada: ya no está sentada.', 'ok'); }); })
            .catch(function (x) { q('edUnseat').disabled = false; var em = q('edMsg'); em.textContent = errText(x); em.hidden = false; });
        });
        if (q('edMove')) q('edMove').addEventListener('click', function () { m.remove(); openMove(b); });
        q('edSave').addEventListener('click', function () { save(false); });
        if (q('edSeat')) q('edSeat').addEventListener('click', function () { save(true); });
      });
  }




  // ─── Imprimir el día ────────────────────────────────────────────────
  // Hoja para llevar al servicio: reservas del día por espacio y hora, con mesa, contacto, notas, garantía y una casilla para marcar la llegada.
  function printDay() {
    var live = S.bookings.filter(function (b) { return b.status !== 'cancelled'; }).sort(function (a, b) { return new Date(a.starts_at) - new Date(b.starts_at); });
    var gone = S.bookings.filter(function (b) { return b.status === 'cancelled'; });
    var amb = { day: 'Coffee, Bakery & Kitchen', night: 'Restaurant & Cocktails' };
    var payTxt = function (b) {
      if (b.payment_status === 'guaranteed') return 'Tarjeta ' + (b.card_brand || '') + ' ····' + (b.card_last4 || '') + ' · garantía ' + eur(b.deposit_cents);
      if (b.payment_status === 'paid') return 'Fianza ' + eur(b.deposit_cents) + ' pagada';
      if (b.payment_status === 'pending' && b.deposit_cents > 0) return 'PENDIENTE de pago (' + eur(b.deposit_cents) + ')';
      if (b.payment_status === 'charged') return 'Penalización cobrada ' + eur(b.deposit_cents);
      return '';
    };
    var sections = ['day', 'night'].map(function (a) {
      var rows = live.filter(function (b) { return b.ambience === a; }); if (!rows.length) return '';
      var cov = rows.reduce(function (n, b) { return n + b.party; }, 0);
      return '<h2>' + esc(amb[a]) + ' <small>' + rows.length + ' reservas · ' + cov + ' comensales</small></h2><table><thead><tr><th>Hora</th><th>Mesa</th><th>Pers.</th><th>Nombre</th><th>Teléfono</th><th>Notas / alergias</th><th>Garantía / pago</th><th>Prescriptor</th><th>Llegó</th></tr></thead><tbody>' + rows.map(function (b) {
        var cn = noteOf(b), tn = bookingTables(b).map(function (t) { return t.name; }).join(' + ');
        var notes = [alText(b) ? '⚠ ALERGIAS/INTOLERANCIAS: ' + alText(b).toUpperCase() : '', labelsOf(b).map(function (k) { return LBL()[k]; }).join(', '), b.notes, cn && cn.note ? 'Cliente: ' + cn.note : '', cn && cn.customer_type === 'empresa' ? 'EMPRESA' + (cn.company ? ': ' + cn.company : '') + (cn.balance_cents ? ' (saldo pendiente ' + eur(cn.balance_cents) + ')' : '') : '', cn && cn.customer_type === 'grupo' ? 'CONSUMO INTERNO' : '', cn && cn.blocked ? 'CLIENTE BLOQUEADO' : '', b.status === 'pending' ? 'Reserva pendiente de confirmar' : ''].filter(Boolean).join(' · ');
        return '<tr><td><b>' + esc(hm(b.starts_at)) + '</b><br><small>hasta ' + esc(hm(b.ends_at)) + '</small></td><td><b>' + esc(tn) + '</b><br><small>' + esc(zoneName(b.zone_id)) + ' · ' + seatsOf(b) + ' plazas</small></td><td class="c"><b>' + b.party + '</b></td><td>' + esc(b.name || '—') + '</td><td>' + esc(b.phone || '') + (b.email ? '<br><small>' + esc(b.email) + '</small>' : '') + '</td><td>' + esc(notes) + '</td><td>' + esc(payTxt(b)) + '</td><td>' + esc(b.prescriber ? presName(b.prescriber) : '') + '</td><td class="c"><span class="box">' + (b.arrived_at || b.status === 'seated' || b.status === 'completed' ? '✓' : '') + '</span></td></tr>';
      }).join('') + '</tbody></table>';
    }).join('');
    var total = live.reduce(function (n, b) { return n + b.party; }, 0);
    var html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Reservas · ' + esc(dayLabel(S.date)) + '</title><style>' +
      '@page{size:A4 landscape;margin:10mm}*{box-sizing:border-box}body{font:11px/1.35 Helvetica,Arial,sans-serif;color:#000;margin:0}' +
      'h1{font-size:18px;margin:0 0 2px;text-transform:uppercase}h1 small{font-size:12px;font-weight:400;text-transform:none;margin-left:8px}h2{font-size:14px;margin:14px 0 6px;text-transform:uppercase}h2 small{font-size:11px;font-weight:400;text-transform:none;margin-left:6px}' +
      'table{width:100%;border-collapse:collapse}th{text-align:left;font-size:9px;text-transform:uppercase;letter-spacing:.05em;border-bottom:2px solid #000;padding:3px 5px}td{border-bottom:1px solid #999;padding:4px 5px;vertical-align:top}tr{page-break-inside:avoid}td.c,th.c{text-align:center}small{color:#444;font-size:9px}' +
      '.box{display:inline-block;width:16px;height:16px;border:1.5px solid #000;line-height:13px;text-align:center;font-size:13px}.gone{margin-top:14px;font-size:10px;color:#444}' +
      '</style></head><body><h1>ROCE · Reservas del día<small>' + esc(dayLabel(S.date)) + ' · ' + live.length + ' reservas · ' + total + ' comensales · impreso ' + esc(fmtShort(new Date().toISOString())) + ' ' + esc(hm(new Date().toISOString())) + '</small></h1>' +
      (sections || '<p>No hay reservas este día.</p>') +
      (gone.length ? '<p class="gone"><b>Anuladas:</b> ' + gone.map(function (b) { return esc(hm(b.starts_at) + ' ' + (b.name || 'sin nombre') + ' (' + b.party + ')'); }).join(' · ') + '</p>' : '') + '</body></html>';
    var w = window.open('', '_blank');
    if (!w) return flash('El navegador ha bloqueado la ventana de impresión: permítela y vuelve a pulsar.', 'error');
    w.document.open(); w.document.write(html); w.document.close(); w.focus(); setTimeout(function () { try { w.print(); } catch (x) {} }, 350);
  }

  // ─── Lista de espera ────────────────────────────────────────────────
  function renderWait(body) {
    var rows = S.waitlist;
    body.innerHTML = '<p class="ad-meta" style="margin-bottom:0.9rem">Personas que han pedido que se les avise si se libera una mesa. Cuando se anula una reserva se avisa solo a las primeras que ya tengan sitio; también puedes avisarlas tú.</p><p><button type="button" class="ad-btn" id="wlNew">+ Apuntar a la lista de espera</button></p><ul class="ad-list">' + (rows.length ? rows.map(function (w) {
      var amb = w.ambience === 'night' ? 'Restaurant & Cocktails' : w.ambience === 'day' ? 'Coffee, Bakery & Kitchen' : 'Cualquier espacio';
      return '<li class="ad-card"><div class="ad-date"><b>' + esc(w.want_date.slice(8, 10)) + '/' + esc(w.want_date.slice(5, 7)) + '</b><span>' + w.party + ' p.</span></div><div><div class="ad-name">' + (w.name ? esc(w.name) : '<i>Sin nombre</i>') + ' <span class="ad-tag ' + (w.status === 'notified' ? 'is-green' : '') + '">' + (w.status === 'notified' ? 'Avisado ' + hm(w.notified_at) : 'En espera') + '</span></div>' +
        '<div class="ad-meta">' + esc(amb) + ' · ' + (w.want_time ? 'hora preferida ' + esc(w.want_time) : 'cualquier hora') + '</div><div class="ad-meta">' + esc(w.email) + (w.phone ? ' · ' + esc(w.phone) : '') + '</div></div>' +
        '<div class="ad-actions"><button class="ad-btn is-small" data-wl-book="' + w.id + '">Reservar</button>' + (w.status === 'waiting' && w.email ? '<button class="ad-btn is-small is-ghost" data-wl-notify="' + w.id + '">Avisar ya</button>' : '') + (w.phone ? '<a class="ad-btn is-small is-ghost" href="tel:' + esc(String(w.phone).replace(/[^0-9+]/g, '')) + '">Llamar</a>' : '') + '<button class="ad-btn is-small is-ghost" data-wl-done="' + w.id + '">Quitar</button></div></li>';
    }).join('') : '<li class="ad-empty">No hay nadie en lista de espera.</li>') + '</ul>';
  }
  function openWaitAdd() {
    var times = timeOptions();
    modal('<h2>Apuntar a la lista de espera</h2><p class="ad-msg is-error" id="waMsg" hidden></p><form id="waForm"><div class="ad-grid">' +
      '<label class="ad-field"><span>Día</span><input type="date" id="waDate" value="' + esc(S.date || today()) + '" min="' + today() + '" required></label>' +
      '<label class="ad-field"><span>Personas</span><input type="number" id="waParty" min="1" max="60" value="2" required></label>' +
      '<label class="ad-field"><span>Espacio</span><select id="waAmb"><option value="night">Restaurant &amp; Cocktails</option><option value="day">Coffee, Bakery &amp; Kitchen</option><option value="">Cualquiera</option></select></label>' +
      '<label class="ad-field"><span>Hora preferida</span><select id="waTime"><option value="">Cualquier hora</option>' + times.map(function (t) { return '<option>' + t + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Nombre</span><input type="text" id="waName" maxlength="80" required></label>' +
      '<label class="ad-field"><span>Teléfono</span><input type="tel" id="waPhone"></label>' +
      '<label class="ad-field full"><span>Email (opcional: si lo pones, le llegan los avisos)</span><input type="email" id="waEmail"></label>' +
      '<div class="ad-field full mt-sugg-wrap"><div class="mt-sugg" id="waSugg" role="listbox" hidden></div><p class="mt-known" id="waKnown" hidden></p></div>' +
      '</div><div class="mt-foot"><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button><button type="submit" class="ad-btn" id="waGo">Apuntar</button></div></form>', function (m) {
      var q = function (id) { return m.querySelector('#' + id); };
      attachSuggest(m, 'wa');
      q('waForm').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var msg = q('waMsg'); msg.hidden = true;
        var name = q('waName').value.trim(), phone = q('waPhone').value.trim(), email = q('waEmail').value.trim().toLowerCase();
        if (!name || (!phone && !email)) { msg.textContent = 'Pon el nombre y al menos un teléfono o un email.'; msg.hidden = false; return; }
        q('waGo').disabled = true;
        api('dining_waitlist', { method: 'POST', prefer: 'return=minimal', body: { want_date: q('waDate').value, ambience: q('waAmb').value || null, want_time: q('waTime').value, party: +q('waParty').value, name: name, email: email, phone: phone } })
          .then(function () { m.remove(); return enter(); }).then(function () { flash('Apuntado en la lista de espera.' + (email ? ' Le hemos enviado un email.' : ''), 'ok'); })
          .catch(function (x) { q('waGo').disabled = false; msg.textContent = errText(x); msg.hidden = false; });
      });
    });
  }
  root.addEventListener('click', function (e) { if (e.target.closest('#wlNew')) openWaitAdd(); });
  root.addEventListener('click', function (e) {
    var bt = e.target.closest('[data-wl-book],[data-wl-notify],[data-wl-done]'); if (!bt) return;
    var id = bt.dataset.wlBook || bt.dataset.wlNotify || bt.dataset.wlDone, w = S.waitlist.filter(function (x) { return x.id === id; })[0]; if (!w) return;
    var upd = function (body, msg) { return api('dining_waitlist?id=eq.' + id, { method: 'PATCH', body: body, prefer: 'return=minimal' }).then(enter).then(function () { if (msg) flash(msg, 'ok'); }).catch(fail); };
    if (bt.dataset.wlNotify) { if (confirm('¿Avisar ahora a ' + (w.name || w.email) + ' de que hay mesa?')) upd({ status: 'notified', notified_at: new Date().toISOString() }, 'Aviso enviado por email.'); }
    else if (bt.dataset.wlDone) { if (confirm('¿Quitar de la lista de espera?')) upd({ status: 'removed' }); }
    else {
      S.date = w.want_date; S.view = 'day'; S.time = '';
      enter().then(function () {
        openNew({ time: w.want_time || '', prefill: { name: w.name, email: w.email, phone: w.phone, party: w.party } });
        api('dining_waitlist?id=eq.' + id, { method: 'PATCH', body: { status: 'booked' }, prefer: 'return=minimal' }).catch(function () {});
      });
    }
  });

  // ─── Clientes (CRM) ─────────────────────────────────────────────────
  function renderCrm(body) {
    var q = S.crmQ.toLowerCase(), ty = S.crmType, rows = S.crm.filter(function (c) { var tg = c.tags || []; if (['oro', 'plata', 'bronce'].indexOf(ty) !== -1 && tierOf(c.visits, c.spend_cents) !== ty) return false; if (ty === 'empresa' && c.customer_type !== 'empresa') return false; if (ty === 'grupo' && c.customer_type !== 'grupo') return false; if (ty === 'alergias' && !tg.some(function (k) { return AL[k]; })) return false; if (ty === 'transferencia' && tg.indexOf('transferencia') === -1) return false; if (ty === 'saldo' && !c.balance_cents) return false; if (ty === 'bloqueados' && !c.blocked) return false; return !q || ((c.name || '') + ' ' + (c.email || '') + ' ' + (c.phone || '') + ' ' + (c.note || '')).toLowerCase().indexOf(q) !== -1; });
    var by = { last: function (a, b) { return String(b.last_visit || '').localeCompare(String(a.last_visit || '')); }, visits: function (a, b) { return b.visits - a.visits; }, spend: function (a, b) { return b.spend_cents - a.spend_cents; }, noshows: function (a, b) { return b.no_shows - a.no_shows; } };
    rows = rows.slice().sort(by[S.crmSort] || by.last);
    var tot = rows.reduce(function (n, c) { return n + Number(c.spend_cents || 0); }, 0);
    body.innerHTML = '<div class="ad-bar"><input type="search" id="crmQ" placeholder="Buscar nombre, email, teléfono o nota" value="' + esc(S.crmQ) + '" style="flex:1 1 16rem">' +
      '<select id="crmType" aria-label="Filtrar por nivel"><option value="">Todos</option><option value="oro"' + (S.crmType === 'oro' ? ' selected' : '') + '>Nivel Oro</option><option value="plata"' + (S.crmType === 'plata' ? ' selected' : '') + '>Nivel Plata</option><option value="bronce"' + (S.crmType === 'bronce' ? ' selected' : '') + '>Nivel Bronce</option><option value="empresa"' + (S.crmType === 'empresa' ? ' selected' : '') + '>Empresas</option><option value="grupo"' + (S.crmType === 'grupo' ? ' selected' : '') + '>Grupo / consumo interno</option><option value="alergias"' + (S.crmType === 'alergias' ? ' selected' : '') + '>Con alergias</option><option value="transferencia"' + (S.crmType === 'transferencia' ? ' selected' : '') + '>Pagan por transferencia</option><option value="saldo"' + (S.crmType === 'saldo' ? ' selected' : '') + '>Con saldo pendiente</option><option value="bloqueados"' + (S.crmType === 'bloqueados' ? ' selected' : '') + '>Bloqueados</option></select>' +
      '<select id="crmSort" aria-label="Ordenar clientes"><option value="last"' + (S.crmSort === 'last' ? ' selected' : '') + '>Última visita</option><option value="visits"' + (S.crmSort === 'visits' ? ' selected' : '') + '>Más visitas</option><option value="spend"' + (S.crmSort === 'spend' ? ' selected' : '') + '>Más gasto</option><option value="noshows"' + (S.crmSort === 'noshows' ? ' selected' : '') + '>Más no shows</option></select>' +
      '<button class="ad-btn is-ghost is-small" id="crmCsv" type="button">Descargar CSV</button></div>' +
      '<p class="ad-meta" style="margin-bottom:0.7rem">' + rows.length + ' clientes · gasto total anotado ' + eur(tot) + '. El gasto de cada visita se anota en la ficha de la reserva; cuando se conecte el TPV (Ágora) se rellenará solo.</p>' +
      '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Cliente</th><th>Visitas</th><th>No shows</th><th>Gasto</th><th>Última visita</th><th>Próximas</th><th>Eventos</th><th></th></tr></thead><tbody>' + rows.map(function (c) {
        return '<tr' + (c.blocked ? ' class="is-cancelled"' : '') + '><td>' + avatarOf(c) + '<b>' + esc(c.name || 'Sin nombre') + '</b> ' + tierTag(tierOf(c.visits, c.spend_cents)) + (c.app_user ? ' <span class="ad-tag">App</span>' : '') + (c.blocked ? ' <span class="ad-tag is-red">bloqueado</span>' : '') + (c.customer_type === 'empresa' ? ' <span class="ad-tag">Empresa' + (c.company ? ': ' + esc(c.company) : '') + '</span>' : '') + (c.customer_type === 'grupo' ? ' <span class="ad-tag">Consumo interno' + (c.company ? ': ' + esc(c.company) : '') + '</span>' : '') + (c.balance_cents ? ' <span class="ad-tag is-red">Saldo ' + eur(c.balance_cents) + '</span>' : '') + (c.tags || []).map(function (k) { return ' ' + tagHtml(k); }).join('') + '<br><span class="ad-meta">' + esc(c.email || '') + (c.phone ? ' · ' + esc(c.phone) : '') + '</span>' + (c.note ? '<br><span class="ad-meta">“' + esc(c.note) + '”</span>' : '') + '</td>' +
          '<td>' + c.visits + '</td><td>' + (c.no_shows ? '<b style="color:var(--red)">' + c.no_shows + '</b>' : '0') + '</td><td class="nowrap">' + eur(Number(c.spend_cents || 0)) + (c.visits && Number(c.spend_cents) ? '<br><span class="ad-meta">' + eur(Math.round(Number(c.spend_cents) / c.visits)) + ' / visita</span>' : '') + '</td>' +
          '<td class="nowrap">' + (c.last_visit ? esc(fmtShort(c.last_visit)) : '—') + '</td><td>' + c.upcoming + '</td><td>' + (c.event_visits || 0) + (Number(c.tickets_cents) ? '<br><span class="ad-meta">' + eur(Number(c.tickets_cents)) + '</span>' : '') + '</td>' +
          '<td><button class="ad-btn is-small is-ghost" data-crm="' + esc(c.customer_key) + '">Ficha</button></td></tr>';
      }).join('') + '</tbody></table></div>' + (rows.length ? '' : '<p class="ad-empty">Todavía no hay clientes con reservas.</p>');
  }
  var APP_ALLERGENS = ['Gluten', 'Crustáceos', 'Huevo', 'Pescado', 'Cacahuete', 'Soja', 'Leche', 'Frutos de cáscara', 'Apio', 'Mostaza', 'Sésamo', 'Sulfitos', 'Altramuces', 'Moluscos'];
  var APP_DIETS = { vegetariana: 'Vegetariana', vegana: 'Vegana', pescetariana: 'Pescetariana', sin_gluten: 'Sin gluten', sin_lactosa: 'Sin lactosa', keto: 'Keto' };
  var APP_GENDER = { masculino: 'Masculino', femenino: 'Femenino', otro: 'Otro', no_decir: 'Prefiere no decirlo' };
  var APP_HEARD = { instagram: 'Instagram', google: 'Google', amigo: 'Un amigo', puerta: 'Pasaba por la puerta', evento: 'Un evento de ROCE', otro: 'Otro' };
  // Foto de perfil de la app (o la inicial si no tiene) para los clientes con cuenta.
  function avatarOf(c, big) {
    if (!c || !c.app_user) return '';
    var src = (S.crmAv || {})[c.customer_key], ini = String(c.name || '?').trim().charAt(0).toUpperCase() || '?';
    return '<span class="ad-av' + (big ? ' is-big' : '') + '">' + (src ? '<img src="' + esc(src) + '" alt="">' : esc(ini)) + '</span>';
  }
  var APP_ST = { pending_payment: 'Sin pagar', paid: 'Pagado', preparing: 'En preparación', ready: 'Listo', served: 'Servido', cancelled: 'Anulado' };
  // Ficha del cliente de la app (perfil + pedidos): lo que alimenta el CRM de forma automática.
  function appBlock(c) {
    if (!c.app_user && !c.app_orders) return '';
    var al = (c.allergies || []).map(function (n) { return n + ' ' + APP_ALLERGENS[n - 1]; });
    var ln = function (k, v) { return v ? '<p class="ad-meta"><b>' + k + ':</b> ' + esc(v) + '</p>' : ''; };
    return '<div class="ad-field"><span>Cliente de la app</span>' +
      (c.app_user ? ln('Cumpleaños', c.birthday ? new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(c.birthday + 'T12:00:00')) : '') + ln('Género', APP_GENDER[c.gender] || '') + ln('Código postal', c.postal_code) +
        ln('Dieta', APP_DIETS[c.diet] || c.diet) + (al.length ? '<p class="ad-meta"><b>Alergias:</b> <b style="color:var(--red)">' + esc(al.join(', ')) + '</b></p>' : '') +
        ln('Comunicaciones', 'email ' + (c.marketing_optin ? 'sí' : 'no') + ' · WhatsApp ' + (c.marketing_whatsapp ? 'sí' : 'no')) + ln('Nos conoció por', APP_HEARD[c.heard_from] || c.heard_from) : '<p class="ad-meta">Ha pedido por la app sin perfil completo.</p>') +
      ln('Pedidos en la app', (c.app_orders || 0) + ' · ' + eur(Number(c.app_spend_cents || 0)) + (c.app_last ? ' · último ' + fmtShort(c.app_last) : '')) + '</div>';
  }
  function appOrdersHtml(rows) {
    if (!rows.length) return '<p class="ad-meta">Esta visita no tiene pedidos de la app.</p>';
    var tot = rows.reduce(function (n, o) { return n + (o.payment_status === 'paid' ? o.total_cents : 0); }, 0);
    return rows.map(function (o) {
      var items = (o.app_order_items || []).map(function (l) { return l.qty + '× ' + esc(l.name) + (l.variant ? ' (' + esc(l.variant) + ')' : ''); }).join(', ');
      return '<p><b>' + esc(o.ref) + '</b> · ' + eur(o.total_cents) + ' · ' + esc(APP_ST[o.status] || o.status) + (o.payment_status === 'table' ? ' · <b>a cobrar en mesa</b>' : '') + (o.paid_at ? ' · ' + esc(new Intl.DateTimeFormat('es-ES', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(o.paid_at))) : '') + '<br><span class="ad-meta">' + items + '</span></p>';
    }).join('') + '<p class="ad-meta"><b>Cobrado por la app en esta visita: ' + eur(tot) + '</b></p>';
  }
  function fmtShort(iso) { return new Intl.DateTimeFormat('es-ES', { timeZone: TZ, day: '2-digit', month: '2-digit', year: '2-digit' }).format(new Date(iso)); }
  root.addEventListener('input', function (e) { if (e.target.id === 'crmQ') { S.crmQ = e.target.value; var pos = e.target.selectionStart; render(); var el = document.getElementById('crmQ'); if (el) { el.focus(); el.setSelectionRange(pos, pos); } } });
  root.addEventListener('change', function (e) { if (e.target.id === 'crmSort') { S.crmSort = e.target.value; render(); } if (e.target.id === 'crmType') { S.crmType = e.target.value; render(); } });
  root.addEventListener('click', function (e) {
    if (e.target.closest('#crmCsv')) {
      var head = ['Cliente', 'Email', 'Teléfono', 'Visitas', 'No shows', 'Anulaciones', 'Gasto (€)', 'Última visita', 'Próximas', 'Visitas a eventos', 'Prescriptores', 'Bloqueado', 'Nota'];
      var lines = [head].concat(S.crm.map(function (c) { return [c.name, c.email, c.phone, c.visits, c.no_shows, c.cancellations, (Number(c.spend_cents || 0) / 100).toFixed(2).replace('.', ','), c.last_visit ? fmtShort(c.last_visit) : '', c.upcoming, c.event_visits, c.prescribers || '', c.blocked ? 'sí' : '', c.note || '']; }))
        .map(function (r) { return r.map(function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }).join(';'); }).join('\r\n');
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines], { type: 'text/csv;charset=utf-8' })); a.download = 'clientes-roce.csv'; document.body.appendChild(a); a.click(); a.remove(); return;
    }
    var f = e.target.closest('[data-crm]'); if (!f) return;
    var c = S.crm.filter(function (x) { return x.customer_key === f.dataset.crm; })[0]; if (!c) return;
    modal('<h2>' + avatarOf(c, true) + esc(c.name || 'Cliente') + '</h2><p class="ad-meta">' + esc(c.email || '') + (c.phone ? ' · ' + esc(c.phone) : '') + '</p>' +
      '<div class="mt-crmstats"><div><b>' + c.visits + '</b><span>visitas</span></div><div><b>' + c.no_shows + '</b><span>no shows</span></div><div><b>' + c.cancellations + '</b><span>anulaciones</span></div><div><b>' + eur(Number(c.spend_cents || 0)) + '</b><span>gasto</span></div></div>' +
      '<div class="ad-field"><span>Reservas y visitas</span><div id="cuHist" class="mt-hist"><p class="ad-meta">Cargando…</p></div></div>' +
      appBlock(c) + '<p class="ad-msg is-error" id="cuMsg" hidden></p>' +
      '<div class="mt-two"><label class="ad-field"><span>Tipo de cliente</span><select id="cuType">' + Object.keys(CT).map(function (k) { return '<option value="' + k + '"' + (c.customer_type === k ? ' selected' : '') + '>' + esc(CT[k]) + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Empresa / grupo</span><input type="text" id="cuCompany" maxlength="80" value="' + esc(c.company || '') + '"></label></div>' +
      '<div class="mt-two"><label class="ad-field"><span>CIF (para facturar)</span><input type="text" id="cuTax" maxlength="20" value="' + esc(c.tax_id || '') + '"></label>' +
      ''+ accField('cuAcc', (S.notes[c.customer_key] || {}).account_id) + '</div>' +
      '<div class="ad-field"><span>Alergias, intolerancias y etiquetas</span>' + chips('cuAl', c.tags) + '</div>' +
      '<div class="ad-field"><span>Comentarios sobre el cliente</span><textarea id="cuNote" maxlength="500">' + esc(c.note || '') + '</textarea></div>' +
      '<label class="mt-check"><input type="checkbox" id="cuBlock"' + (c.blocked ? ' checked' : '') + '> Bloquear: que no pueda volver a reservar (web ni lista de espera)</label>' +
      '<div class="ad-field"><span>Motivo del bloqueo</span><input type="text" id="cuWhy" maxlength="200" value="' + esc(c.blocked_reason || '') + '"></div>' +
      '<div class="mt-foot"><button type="button" class="ad-btn is-ghost" data-close>Cerrar</button><button type="button" class="ad-btn" id="cuSave">Guardar</button></div>', function (m) {
        loadHistory(m, c);
        m.querySelector('#cuSave').addEventListener('click', function () {
          saveCust(c.customer_key, { note: m.querySelector('#cuNote').value.trim(), blocked: m.querySelector('#cuBlock').checked, blocked_reason: m.querySelector('#cuWhy').value.trim(), customer_type: m.querySelector('#cuType').value, company: m.querySelector('#cuCompany').value.trim(), tax_id: m.querySelector('#cuTax').value.trim(), account_id: accVal(m.querySelector('#cuAcc')), tags: picked(m, 'cuAl') })
            .then(function () { m.remove(); return enter(); }).then(function () { flash('Ficha del cliente guardada.', 'ok'); })
            .catch(function (x) { var el = m.querySelector('#cuMsg'); el.textContent = errText(x); el.hidden = false; });
        });
      });
  });

  function loadHistory(m, c) {
    var box = m.querySelector('#cuHist'), key = String(c.customer_key || '');
    var cond = key.indexOf('@') !== -1 ? 'email=ilike.' + encodeURIComponent(key.replace(/[\\%_]/g, '\\$&')) : 'phone=eq.' + encodeURIComponent(c.phone || key);
    api('table_bookings?' + cond + '&select=id,ref,starts_at,party,status,zone_id&order=starts_at.desc&limit=200').then(function (rows) {
      rows = rows || [];
      var live = function (r) { return ['confirmed', 'pending', 'seated'].indexOf(r.status) !== -1 && new Date(r.starts_at).getTime() > Date.now() - 6 * 3600000; };
      var next = rows.filter(live).reverse(), past = rows.filter(function (r) { return !live(r); });
      var li = function (r) { return '<li><button type="button" data-hist="' + r.id + '" data-at="' + esc(r.starts_at) + '" data-z="' + esc(r.zone_id || '') + '"><b>' + esc(fmtShort(r.starts_at)) + ' · ' + hm(r.starts_at) + '</b> · ' + r.party + ' p. · ' + esc(r.status === 'completed' ? 'Vino' : ST[r.status] || r.status) + '<span>Abrir →</span></button></li>'; };
      box.innerHTML = (next.length ? '<p class="ad-meta"><b>Próximas (' + next.length + ')</b></p><ul>' + next.map(li).join('') + '</ul>' : '<p class="ad-meta">Sin reservas futuras.</p>') +
        (past.length ? '<p class="ad-meta"><b>Anteriores (' + past.length + ')</b></p><ul>' + past.map(li).join('') + '</ul>' : '');
    }).catch(function () { box.innerHTML = '<p class="ad-meta">No se han podido cargar las reservas.</p>'; });
    box.addEventListener('click', function (e) {
      var bt = e.target.closest('[data-hist]'); if (!bt) return;
      var id = bt.dataset.hist, iso = bt.dataset.at, day = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso));
      if (+hm(iso).slice(0, 2) < 6) day = addDays(day, -1);
      m.remove(); S.view = 'day'; S.date = day; S.time = ''; if (bt.dataset.z) S.zone = bt.dataset.z;
      enter().then(function () { openDetail(bk(id)); });
    });
  }

  // ─── Cuentas de empresa / grupo ─────────────────────────────────────
  function cents(str) { var v = Math.round(parseFloat(String(str).replace(',', '.')) * 100); return isFinite(v) ? v : 0; }
  function addMove(accId, amount, kind, note, bookingId, ckeyV) {
    return api('dining_account_moves', { method: 'POST', prefer: 'return=minimal', body: { account_id: accId, amount_cents: amount, kind: kind, note: note || '', booking_id: bookingId || null, customer_key: ckeyV || '', created_by: A.session().email || '' } });
  }
  // Ingreso a un bote: justificante obligatorio; queda «pendiente» hasta que la propietaria lo valida con el enlace del email.
  function addTopup(accId, amount, note, file) {
    return acUpload(file, accId).then(function (path) {
      return api('dining_account_moves', { method: 'POST', prefer: 'return=representation', body: { account_id: accId, amount_cents: amount, kind: 'topup', note: note || '', proof_path: path, created_by: A.session().email || '' } });
    }).then(function (r) { var row = Array.isArray(r) ? r[0] : r; return notifyTopup(row.id).then(function (sent) { return { id: row.id, sent: sent }; }); });
  }
  // Pide a la función de email que envíe (o reenvíe) el aviso de validación. Si falla, el ingreso queda pendiente y se puede reenviar.
  function notifyTopup(id) {
    var h = trAuth(); h['Content-Type'] = 'application/json';
    return fetch(A.cfg.url + '/functions/v1/booking-email', { method: 'POST', headers: h, body: JSON.stringify({ action: 'topup_notify', move_id: id }) })
      .then(function (r) { return r.ok; }).catch(function () { return false; });
  }
  var TOPUP_NEED = 'Ingresar saldo exige el justificante de la transferencia. ';
  function topupModal(a) {
    modal('<h2>Ingresar saldo en ' + esc(a.name) + '</h2><p class="ad-meta">Adjunta el justificante de la transferencia. El ingreso quedará <b>pendiente</b> y no sumará al saldo hasta que lo valides con el enlace que te llega por email.</p><p class="ad-msg is-error" id="tuMsg" hidden></p><div class="ad-grid">' +
      '<label class="ad-field"><span>Importe entregado (€)</span><input type="number" id="tuAmt" min="0.01" step="0.01" required></label>' +
      '<label class="ad-field"><span>Concepto</span><input type="text" id="tuNote" maxlength="120" placeholder="p. ej. Transferencia del 12/11"></label>' +
      '<div class="ad-field full"><span>Justificante de la transferencia <b style="color:var(--red)">(obligatorio)</b></span><input type="file" id="tuFile" accept="image/jpeg,image/png,image/webp,application/pdf"></div></div>' +
      '<div class="mt-foot"><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button><button type="button" class="ad-btn" id="tuSave">Enviar para validar</button></div>', function (m) {
      m.querySelector('#tuSave').addEventListener('click', function () {
        var msg = m.querySelector('#tuMsg'), btn = m.querySelector('#tuSave'), c = cents(m.querySelector('#tuAmt').value), file = m.querySelector('#tuFile').files[0];
        msg.hidden = true;
        if (c <= 0) { msg.textContent = 'Indica un importe válido.'; msg.hidden = false; return; }
        if (!file) { msg.textContent = 'Adjunta el justificante de la transferencia: sin él no se puede registrar el ingreso.'; msg.hidden = false; return; }
        btn.disabled = true; btn.textContent = 'Enviando…';
        addTopup(a.id, c, m.querySelector('#tuNote').value.trim(), file).then(function (r) {
          m.remove(); return loadConfig(true).then(function () { flash(r.sent ? 'Ingreso de ' + eur(c) + ' registrado. Pendiente de que lo valides con el email que te hemos enviado.' : 'Ingreso registrado, pero el aviso por email no se ha podido enviar. Pulsa «Reenviar aviso» en sus movimientos.', r.sent ? 'ok' : 'error'); S.accOpen = a.id; render(); });
        }).catch(function (x) { btn.disabled = false; btn.textContent = 'Enviar para validar'; msg.textContent = errText(x); msg.hidden = false; });
      });
    });
  }
  function renderAccounts(body) {
    var accs = S.accounts || [];
    body.innerHTML = '<p class="ad-meta" style="margin-bottom:0.9rem">Una cuenta guarda el dinero que una empresa o grupo ha entregado a cuenta (<b>bote</b>) para que sus clientes consuman contra él, o lo que se les ha consumido y toca <b>facturar</b>. Vincula a cada cliente a su cuenta en su ficha, y al editar una reserva con gasto puedes cargarlo al saldo. Saldo positivo = a favor del grupo; negativo = pendiente de facturar.</p>' +
      '<form class="ad-sheet-inline" id="acForm"><h2 class="ad-sub">Nueva cuenta</h2><p class="ad-msg is-error" id="acMsg" hidden></p><div class="ad-grid">' + accFields(null, 'ac') +
      '<label class="ad-field"><span>Saldo inicial entregado (€, opcional)</span><input type="number" id="acInit" min="0" step="0.01"></label>' +
      '<div class="ad-field"><span>Justificante de la transferencia <b style="color:var(--red)">(obligatorio si hay saldo inicial)</b></span><input type="file" id="acFile" aria-label="Justificante de la transferencia" accept="image/jpeg,image/png,image/webp,application/pdf"></div></div>' +
      '<button class="ad-btn" type="submit">Crear cuenta</button></form>' +
      '<h2 class="ad-sub" style="margin-top:1.75rem">Cuentas empresa</h2><ul class="ad-list">' + (accs.length ? accs.map(function (a) {
        var bal = accBal(a.id), mv = (S.accMoves || []).filter(function (m) { return m.account_id === a.id; }), open = S.accOpen === a.id;
        var linked = Object.keys(S.notes || {}).filter(function (k) { return (S.notes[k] || {}).account_id === a.id; }).length;
        return '<li class="ad-card mt-acc' + (a.active ? '' : ' is-past') + '"><div class="mt-acc-main"><div class="ad-name">' + esc(a.name) + ' <span class="ad-tag">' + esc(AK[a.kind] || a.kind) + '</span>' + (a.active ? '' : ' <span class="ad-tag is-red">cerrada</span>') + '</div>' +
          '<div class="ad-meta">' + (a.legal_name ? esc(a.legal_name) + ' · ' : '') + (a.tax_id ? 'CIF ' + esc(a.tax_id) + ' · ' : '') + linked + ' cliente' + (linked === 1 ? '' : 's') + ' vinculado' + (linked === 1 ? '' : 's') + ' · ' + mv.length + ' movimiento' + (mv.length === 1 ? '' : 's') + '</div>' + (accAddr(a) ? '<div class="ad-meta">Dirección fiscal: ' + esc(accAddr(a)) + '</div>' : '') + '</div>' +
          (a.kind === 'contado' ? '<div class="mt-acc-bal"><b>Contado</b><span>sin saldo</span></div>' : '<div class="mt-acc-bal ' + (bal < 0 ? 'is-neg' : 'is-pos') + '"><b>' + eur(bal) + '</b><span>' + (bal < 0 ? (a.kind === 'empresa' ? 'a facturar a fin de mes' : 'por encima del saldo') : 'saldo a favor') + '</span>' + (accPending(a.id) ? '<span style="color:var(--red)">+ ' + eur(accPending(a.id)) + ' pendiente de validar</span>' : '') + '</div>') +
          '<div class="ad-actions">' + (a.kind === 'contado' ? '' : '<button class="ad-btn is-small" data-acc-top="' + a.id + '">Ingresar saldo</button> <button class="ad-btn is-small is-ghost" data-acc-adj="' + a.id + '">Ajuste</button> ') + '<button class="ad-btn is-small is-ghost" data-acc-edit="' + a.id + '">Datos fiscales</button> <button class="ad-btn is-small is-ghost" data-acc-open="' + a.id + '">' + (open ? 'Ocultar movimientos' : 'Movimientos') + '</button> <button class="ad-btn is-small is-ghost" data-acc-toggle="' + a.id + '">' + (a.active ? 'Cerrar' : 'Reabrir') + '</button></div>' +
          (open ? '<div class="mt-acc-ledger">' + (mv.length ? '<table class="ad-table"><thead><tr><th>Fecha</th><th>Concepto</th><th>Importe</th></tr></thead><tbody>' + mv.map(function (m) {
          var st = m.status || 'validated', off = st !== 'validated';
          var tag = st === 'pending' ? ' <span class="ad-tag is-red">pendiente de validar</span>' : st === 'rejected' ? ' <span class="ad-tag is-red">rechazado</span>' : (m.kind === 'topup' && m.proof_path ? ' <span class="ad-tag is-green">validado</span>' : '');
          var acts = (m.proof_path ? ' <button type="button" class="ad-btn is-small is-ghost" data-acc-proof="' + esc(m.proof_path) + '">Ver justificante</button>' : '') + (st === 'pending' ? ' <button type="button" class="ad-btn is-small is-ghost" data-acc-resend="' + m.id + '">Reenviar aviso</button>' : '');
          return '<tr' + (off ? ' style="opacity:.6"' : '') + '><td class="nowrap">' + esc(fmtShort(m.created_at)) + '</td><td>' + esc(({ topup: 'Ingreso', spend: 'Consumo', adjust: 'Ajuste' })[m.kind] || m.kind) + (m.note ? ' · ' + esc(m.note) : '') + tag + (st === 'rejected' && m.reject_reason ? '<br><small>Motivo: ' + esc(m.reject_reason) + '</small>' : '') + '<br><small>' + esc(m.created_by || '') + '</small>' + acts + '</td><td class="nowrap"><b style="color:' + (off ? 'inherit' : m.amount_cents < 0 ? 'var(--red)' : 'var(--ok)') + (st === 'rejected' ? ';text-decoration:line-through' : '') + '">' + (m.amount_cents > 0 ? '+' : '') + eur(m.amount_cents) + '</b></td></tr>';
        }).join('') + '</tbody></table>' : '<p class="ad-meta">Sin movimientos todavía.</p>') + '</div>' : '') + '</li>';
      }).join('') : '<li class="ad-empty">Todavía no hay cuentas. Crea la primera arriba.</li>') + '</ul>';
    var f = document.getElementById('acForm');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var init = cents(document.getElementById('acInit').value || 0), file = document.getElementById('acFile').files[0], msg = document.getElementById('acMsg'), sent = true; msg.hidden = true;
      if (init > 0 && !file) { msg.textContent = 'Para ingresar un saldo inicial hay que adjuntar el justificante de la transferencia.'; msg.hidden = false; return; }
      api('dining_accounts', { method: 'POST', prefer: 'return=representation', body: accRead(document, 'ac') })
        .then(function (r) { var id = (Array.isArray(r) ? r[0] : r).id; return init > 0 ? addTopup(id, init, 'Saldo inicial', file).then(function (t) { sent = t.sent; }) : null; })
        .then(function () { return loadConfig(true); }).then(function () { flash(init > 0 ? (sent ? 'Cuenta creada. El saldo inicial queda pendiente de que lo valides con el email.' : 'Cuenta creada, pero el aviso de validación no se ha podido enviar: reenvíalo desde sus movimientos.') : 'Cuenta creada.', sent ? 'ok' : 'error'); render(); })
        .catch(function (x) { msg.textContent = 'No se ha podido crear la cuenta' + (/relation|dining_accounts/.test(String(x && x.message)) ? ': ejecuta primero mesas_cuentas.sql en Supabase.' : '.'); msg.hidden = false; });
    });
  }
  root.addEventListener('click', function (e) {
    var pf = e.target.closest('[data-acc-proof]');
    if (pf) return void trOpen(pf.dataset.accProof, 'account-proofs').catch(fail);
    var rs = e.target.closest('[data-acc-resend]');
    if (rs) { rs.disabled = true; return void notifyTopup(rs.dataset.accResend).then(function (ok) { rs.disabled = false; flash(ok ? 'Aviso reenviado. El enlace anterior deja de valer.' : 'No se ha podido reenviar el aviso. Inténtalo de nuevo.', ok ? 'ok' : 'error'); }); }
    var t = e.target.closest('[data-acc-top],[data-acc-adj],[data-acc-open],[data-acc-toggle],[data-acc-edit]'); if (!t) return;
    var id = t.dataset.accTop || t.dataset.accAdj || t.dataset.accOpen || t.dataset.accToggle || t.dataset.accEdit, a = (S.accounts || []).filter(function (x) { return x.id === id; })[0]; if (!a) return;
    if (t.dataset.accEdit) {
      return void modal('<h2>Datos de ' + esc(a.name) + '</h2><p class="ad-msg is-error" id="aeMsg" hidden></p><div class="ad-grid">' + accFields(a, 'ae') + '</div><div class="mt-foot"><button type="button" class="ad-btn is-ghost" data-close>Cerrar</button><button type="button" class="ad-btn" id="aeSave">Guardar</button></div>', function (m) {
        m.querySelector('#aeSave').addEventListener('click', function () {
          var body = accRead(m, 'ae'); if (!body.name) return;
          api('dining_accounts?id=eq.' + id, { method: 'PATCH', body: body, prefer: 'return=minimal' }).then(function () { m.remove(); return loadConfig(true); }).then(function () { flash('Datos guardados.', 'ok'); render(); })
            .catch(function (x) { var el = m.querySelector('#aeMsg'); el.textContent = errText(x); el.hidden = false; });
        });
      });
    }
    if (t.dataset.accOpen) { S.accOpen = S.accOpen === id ? '' : id; return render(); }
    if (t.dataset.accToggle) return void api('dining_accounts?id=eq.' + id, { method: 'PATCH', body: { active: !a.active }, prefer: 'return=minimal' }).then(function () { return loadConfig(true); }).then(render).catch(fail);
    if (t.dataset.accTop) return void topupModal(a);
    // Un ajuste solo puede restar: sumar saldo es «Ingresar saldo», con el justificante (también lo exige la base de datos).
    A.ui.form({ title: 'Ajuste de saldo · ' + a.name, text: 'Solo puede restar saldo (importe negativo). Para sumar usa «Ingresar saldo» con el justificante.', ok: 'Aplicar ajuste', fields: [
      { key: 'amt', label: 'Importe en € (negativo)', placeholder: '-25,00', required: true, decimal: true }, { key: 'note', label: 'Motivo del ajuste' }] }).then(function (v) {
      if (!v) return;
      var c = cents(v.amt); if (!c) return flash('Importe no válido.', 'error');
      if (c > 0) return flash(TOPUP_NEED + 'Un ajuste solo puede restar saldo.', 'error');
      return addMove(id, c, 'adjust', v.note).then(function () { return loadConfig(true); }).then(function () { flash('Ajuste aplicado: ' + eur(c) + '. Saldo ahora: ' + eur(accBal(id)) + '.', 'ok'); render(); });
    }).catch(fail);
  });

  // ─── Bloqueos ───────────────────────────────────────────────────────
  function renderBlocks(body) {
    body.innerHTML =
      '<p class="ad-meta" style="margin-bottom:0.9rem">Un bloqueo cierra una planta (o solo algunas mesas) en una franja horaria: la web no ofrece esas mesas. Úsalo para comidas privadas, eventos o mesas fuera de servicio. No anula reservas que ya existan.</p>' +
      '<form class="ad-sheet-inline mt-blockform" id="bkForm"><h2 class="ad-sub">Nuevo bloqueo</h2><p class="ad-msg is-error" id="bkMsg" hidden></p><div class="ad-grid">' +
      '<label class="ad-field"><span>Zona</span><select id="bkZone">' + S.zones.map(function (z) { return '<option value="' + z.id + '">' + esc(z.name_es) + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Día</span><input type="date" id="bkDate" value="' + (S.date || today()) + '" required></label>' +
      '<label class="ad-field"><span>Desde</span><input type="time" id="bkFrom" value="12:00" required></label>' +
      '<label class="ad-field"><span>Hasta</span><input type="time" id="bkTo" value="17:00" required></label>' +
      '<label class="ad-field full"><span>Motivo</span><input type="text" id="bkNote" maxlength="120" placeholder="p. ej. Comida privada empresa"></label></div>' +
      '<div class="ad-field"><span>Mesas</span><label class="mt-pick"><input type="radio" name="bkAll" value="all" checked> Toda la zona</label><label class="mt-pick"><input type="radio" name="bkAll" value="some"> Solo algunas mesas</label><div id="bkSome" hidden><p class="ad-meta">Toca en el plano las mesas que quieras bloquear.</p><div id="bkMap"></div><details class="mt-more"><summary>Elegir de la lista</summary><div class="mt-picks" id="bkPicks"></div></details></div></div>' +
      '<button class="ad-btn" type="submit" id="bkGo">Bloquear</button></form>' +
      '<h2 class="ad-sub" style="margin-top:1.75rem">Bloqueos activos y próximos</h2><ul class="ad-list" id="bkList">' + (S.blocks.length ? S.blocks.map(function (k) {
        var n = k.table_ids ? k.table_ids.map(function (id) { var t = tableById(id); return t ? t.name : ''; }).join(', ') : 'toda la zona';
        return '<li class="ad-card"><div class="ad-date"><b>' + hm(k.starts_at) + '</b><span>' + hm(k.ends_at) + '</span></div><div><div class="ad-name">' + esc(zoneName(k.zone_id)) + ' · ' + esc(n) + '</div><div class="ad-meta">' +
          esc(new Intl.DateTimeFormat('es-ES', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(k.starts_at))) + (k.note ? ' · ' + esc(k.note) : '') + '</div></div><div class="ad-actions"><button class="ad-btn is-small is-danger" data-delblock="' + k.id + '">Quitar</button></div></li>';
      }).join('') : '<li class="ad-empty">No hay bloqueos.</li>') + '</ul>';
    var f = document.getElementById('bkForm');
    function picks() {
      var some = f.querySelector('input[name="bkAll"]:checked').value === 'some', box = document.getElementById('bkPicks');
      document.getElementById('bkSome').hidden = !some; if (some) { box.innerHTML = tablesPicker(document.getElementById('bkZone').value, [], []); draw(); }
    }
    function draw() {
      pickMapDraw(document.getElementById('bkMap'), document.getElementById('bkPicks'), document.getElementById('bkZone').value, null, function () {
        var d = document.getElementById('bkDate').value, st = at(d, document.getElementById('bkFrom').value || '00:00'), en = at(d, document.getElementById('bkTo').value || '23:59');
        return [st, new Date(en) > new Date(st) ? en : new Date(new Date(st).getTime() + 3600000).toISOString()];
      });
    }
    pickMapWire(document.getElementById('bkMap'), document.getElementById('bkPicks'), draw);
    ['bkDate', 'bkFrom', 'bkTo'].forEach(function (id) { document.getElementById(id).addEventListener('change', function () { if (!document.getElementById('bkSome').hidden) draw(); }); });
    f.querySelectorAll('input[name="bkAll"]').forEach(function (r) { r.addEventListener('change', picks); });
    document.getElementById('bkZone').addEventListener('change', picks);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var date = document.getElementById('bkDate').value, from = document.getElementById('bkFrom').value, to = document.getElementById('bkTo').value;
      var starts = at(date, from), ends = at(to <= from && +to.slice(0, 2) >= 6 ? addDays(date, 1) : date, to);
      if (new Date(ends) <= new Date(starts)) ends = A.madridToISO(addDays(date, 1) + 'T' + to);
      var some = f.querySelector('input[name="bkAll"]:checked').value === 'some';
      var ids = some ? [].map.call(document.querySelectorAll('#bkPicks input:checked'), function (i) { return i.value; }) : null;
      var msg = document.getElementById('bkMsg'); msg.hidden = true;
      if (some && !ids.length) { msg.textContent = 'Elige al menos una mesa o bloquea toda la zona.'; msg.hidden = false; return; }
      document.getElementById('bkGo').disabled = true;
      // Aviso si ya hay reservas en esa franja (no se anulan solas).
      api('table_bookings?select=id,name,party,starts_at,status,hold_until&starts_at=lt.' + encodeURIComponent(ends) + '&ends_at=gt.' + encodeURIComponent(starts) + '&zone_id=eq.' + document.getElementById('bkZone').value + '&status=in.(confirmed,seated,pending)')
        .then(function (rows) {
          var live = (rows || []).filter(holds);
          if (live.length && !confirm('Ya hay ' + live.length + ' reserva(s) en esa franja (' + live.slice(0, 4).map(function (b) { return b.name + ' ' + hm(b.starts_at); }).join(', ') + '). El bloqueo no las anula. ¿Bloquear igualmente?')) { document.getElementById('bkGo').disabled = false; return null; }
          return api('dining_blocks', { method: 'POST', body: { zone_id: document.getElementById('bkZone').value, table_ids: ids, starts_at: starts, ends_at: ends, note: document.getElementById('bkNote').value.trim(), created_by: A.session().email || '' }, prefer: 'return=minimal' })
            .then(function () { flash('Bloqueo creado.', 'ok'); return enter(); });
        }).catch(function (x) { document.getElementById('bkGo').disabled = false; msg.textContent = errText(x); msg.hidden = false; });
    });
  }
  root.addEventListener('click', function (e) {
    var d = e.target.closest('[data-delblock]'); if (!d) return;
    if (!confirm('¿Quitar este bloqueo? Esas mesas volverán a poder reservarse.')) return;
    api('dining_blocks?id=eq.' + d.dataset.delblock, { method: 'DELETE', prefer: 'return=minimal' }).then(function () { flash('Bloqueo quitado.', 'ok'); return enter(); }).catch(fail);
  });

  // ─── Configuración ──────────────────────────────────────────────────
  var DOW = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  function mm(min) { var h = Math.floor(min / 60) % 24; return ('0' + h).slice(-2) + ':' + ('0' + (min % 60)).slice(-2); }
  function toMin(v, ref) { var m = +v.slice(0, 2) * 60 + +v.slice(3, 5); return m < (ref || 0) && +v.slice(0, 2) < 6 ? m + 1440 : m; }
  /* Piezas del panel de ajustes: cada ajuste es una fila (qué es y para qué a la izquierda, el control a la derecha). */
  function cfgRow(title, control, help, stack) { var tag = stack ? 'div' : 'label'; return '<' + tag + ' class="cfg-row' + (stack ? ' is-stack' : '') + '"><span class="cfg-l"><b>' + title + '</b>' + (help ? '<small>' + help + '</small>' : '') + '</span><span class="cfg-c">' + control + '</span></' + tag + '>'; }
  function cfgNum(f, v, attrs, unit) { return '<input data-f="' + f + '" type="number" inputmode="numeric" value="' + (v == null ? '' : v) + '" ' + (attrs || '') + '>' + (unit ? '<i>' + unit + '</i>' : ''); }
  function cfgSwitch(attrs, on) { return '<input type="checkbox" class="cfg-sw" role="switch" ' + attrs + (on ? ' checked' : '') + '>'; }
  function cfgPills(list) { return '<span class="cfg-pills">' + list.map(function (x) { return '<label><input type="checkbox" ' + x.attrs + (x.on ? ' checked' : '') + '><span>' + x.text + '</span></label>'; }).join('') + '</span>'; }
  function cfgGroup(title, rows) { return '<h4 class="cfg-gh">' + title + '</h4><div class="cfg-group">' + rows.join('') + '</div>'; }
  var DOW_LONG = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  function daysText(days) {
    var d = days.slice().sort(function (a, b) { return a - b; });
    if (!d.length) return 'ningún día'; if (d.length === 7) return 'todos los días';
    var run = d.every(function (x, i) { return !i || x === d[i - 1] + 1; });
    return run && d.length > 2 ? DOW_LONG[d[0] - 1] + ' a ' + DOW_LONG[d[d.length - 1] - 1] : d.map(function (x) { return DOW_LONG[x - 1]; }).join(', ');
  }
  // Resumen en una frase de lo que hace el turno, con lo que hay escrito ahora mismo en la tarjeta.
  function svcSummary(card) {
    var v = function (f) { var el = card.querySelector('[data-f="' + f + '"]'); return el ? el.value : ''; };
    var days = [].map.call(card.querySelectorAll('[data-day]:checked'), function (i) { return +i.dataset.day; });
    var txt = daysText(days) + ' · ' + v('start') + '–' + v('last') + ' · cada ' + v('slot_min') + ' min';
    if (+v('pace_covers')) txt += ' · ' + v('pace_covers') + ' por hora de llegada';
    if (+v('max_covers')) txt += ' · ' + v('max_covers') + ' por turno';
    var on = card.querySelector('[data-f="active"]');
    card.querySelector('.cfg-sum').textContent = (on && !on.checked ? 'Sin reservas web · ' : '') + txt.charAt(0).toUpperCase() + txt.slice(1);
    card.classList.toggle('is-off', !!(on && !on.checked));
  }
  var CFG_SECS = [['svc', 'Turnos y aforo'], ['zones', 'Zonas y fianzas'], ['tables', 'Mesas'], ['dates', 'Cierres y aperturas'], ['pres', 'Prescriptores'], ['clients', 'Clientes']];

  function renderConfig(body) {
    S.pend = {};
    var zones = S.zones.map(function (z) {
      return '<section class="cfg-card" data-zone-row="' + z.id + '"><header class="cfg-head"><div><h3>' + esc(z.name_es) + '</h3></div><label class="cfg-on">Visible en la web ' + cfgSwitch('data-f="active"', z.active) + '</label></header><div class="cfg-group">' +
        cfgRow('Nombre', '<input data-f="name_es" value="' + esc(z.name_es) + '">') +
        cfgRow('Cómo se garantiza', '<select data-f="payment_mode"><option value="none"' + (z.payment_mode === 'none' ? ' selected' : '') + '>Sin pago</option><option value="card"' + (z.payment_mode === 'card' ? ' selected' : '') + '>Tarjeta de garantía</option><option value="deposit"' + (z.payment_mode === 'deposit' ? ' selected' : '') + '>Fianza cobrada al reservar</option></select>', 'La tarjeta de garantía no cobra nada salvo que no vengan.') +
        cfgRow('Importe', '<input data-f="deposit" type="number" min="0" step="0.5" value="' + z.deposit_cents / 100 + '"><i>€</i>') +
        cfgRow('Importe por persona', cfgSwitch('data-f="deposit_per_person"', z.deposit_per_person)) +
        cfgRow('Anulación sin coste hasta', cfgNum('free_cancel_hours', z.free_cancel_hours, 'min="0"', 'h antes')) +
        '</div></section>';
    }).join('');
    var services = S.services.map(function (s) {
      return '<section class="cfg-card" data-svc-row="' + s.id + '"><header class="cfg-head"><div><h3>' + esc(s.name_es) + '</h3><p class="cfg-sum"></p></div><label class="cfg-on">Reservas web ' + cfgSwitch('data-f="active"', s.active) + '</label></header>' +
        cfgGroup('Horario', [
          cfgRow('Días', cfgPills(DOW.map(function (d, i) { return { text: d, attrs: 'data-day="' + (i + 1) + '" aria-label="' + DOW_LONG[i] + '"', on: s.days.indexOf(i + 1) !== -1 }; })), '', true),
          cfgRow('Primera llegada', '<input data-f="start" type="time" value="' + mm(s.start_min) + '">'),
          cfgRow('Última llegada', '<input data-f="last" type="time" value="' + mm(s.last_min) + '">'),
          cfgRow('Horas de llegada cada', cfgNum('slot_min', s.slot_min, 'min="5" step="5"', 'min'), 'Con 10 se ofrece 20:00, 20:10, 20:20…')
        ]) +
        cfgGroup('Aforo', [].concat(
          'pace_covers' in s ? cfgRow('Comensales por hora de llegada', cfgNum('pace_covers', s.pace_covers, 'min="1" max="500" placeholder="Sin límite"'), 'Si metéis a mano más de este número, lo que sobra se resta a la hora siguiente.') : [],
          'max_covers' in s ? cfgRow('Comensales en todo el turno', cfgNum('max_covers', s.max_covers, 'min="1" max="2000" placeholder="Sin límite"'), 'Al llegar a esta cifra, la web marca el turno como completo.') : [],
          cfgRow('Personas máximas por reserva', cfgNum('max_party', s.max_party, 'min="1"'), 'Por la web. Los grupos mayores os escriben.'),
          cfgRow('La mesa se ocupa', cfgNum('duration_min', s.duration_min, 'min="15" step="5"', 'min')),
          cfgRow('Grupos grandes desde', cfgNum('big_party_from', s.big_party_from, 'min="0"', 'pers.'), '0 = no distinguir.'),
          cfgRow('Tiempo extra para grupos grandes', cfgNum('big_party_extra_min', s.big_party_extra_min, 'min="0" step="5"', 'min'))
        )) +
        cfgGroup('Reserva por la web', [
          cfgRow('Antelación mínima', cfgNum('notice_min', s.notice_min, 'min="0" step="15"', 'min')),
          cfgRow('Se puede reservar con', cfgNum('days_ahead', s.days_ahead, 'min="1"', 'días vista')),
          cfgRow('Cortesía de llegada', cfgNum('grace_min', s.grace_min, 'min="0" step="5"', 'min'), 'Cuánto se guarda la mesa si llegan tarde.'),
          cfgRow('Zonas que usa', cfgPills(S.zones.map(function (z) { return { text: esc(z.name_es), attrs: 'data-szone="' + z.id + '"', on: !s.zone_ids || s.zone_ids.indexOf(z.id) !== -1 }; })), '', true)
        ]) +
        cfgGroup('Aviso al final del email', [
          cfgRow('En español', '<input data-f="end_note_es" maxlength="200" value="' + esc(s.end_note_es) + '" placeholder="p. ej. A las 00:30 te invitamos a bajar a la planta baja…">', '', true),
          cfgRow('En inglés', '<input data-f="end_note_en" maxlength="200" value="' + esc(s.end_note_en) + '">', '', true)
        ]) + '</section>';
    }).join('');
    var tables = S.zones.map(function (z) {
      var ts = S.tables.filter(function (t) { return t.zone_id === z.id; });
      return '<h3 class="mt-h3">' + esc(z.name_es) + ' · ' + ts.filter(function (t) { return t.active; }).reduce(function (n, t) { return n + t.seats_max; }, 0) + ' plazas</h3><div class="ad-table-wrap"><table class="ad-table mt-tbl"><thead><tr><th>Mesa</th><th>Mín</th><th>Máx</th><th>Grupo de unión</th><th>Activa</th><th></th></tr></thead><tbody>' +
        ts.map(function (t) {
          return '<tr data-table-row="' + t.id + '"><td><input data-f="name" value="' + esc(t.name) + '" size="6"></td><td><input data-f="seats_min" type="number" min="1" value="' + t.seats_min + '"></td><td><input data-f="seats_max" type="number" min="1" value="' + t.seats_max + '"></td>' +
            '<td><input data-f="combine_group" value="' + esc(t.combine_group) + '" placeholder="vacío = no se une"></td><td><input data-f="active" type="checkbox"' + (t.active ? ' checked' : '') + '></td><td><button class="ad-btn is-small is-danger" data-deltable="' + t.id + '">Borrar</button></td></tr>';
        }).join('') + '</tbody></table></div><button class="ad-btn is-small is-ghost" data-addtable="' + z.id + '" style="margin-top:0.5rem">+ Añadir mesa a ' + esc(z.name_es) + '</button>';
    }).join('');
    var closures = '<p class="ad-meta" style="margin-bottom:0.7rem">Aquí cierras el restaurante entero o lo marcas <b>completo</b> en la web: el calendario de reservas lo refleja (día tachado = cerrado o completo; punto = algún turno completo). Desde este panel seguís pudiendo reservar a mano.</p><ul class="ad-list">' + (S.closures.length ? S.closures.map(function (c) {
      var hours = c.start_min == null && c.end_min == null ? 'todo el día' : mm(c.start_min || 0) + '–' + mm(c.end_min || 1440);
      return '<li class="ad-card"><div><div class="ad-name">' + esc(c.date_from === c.date_to ? c.date_from : c.date_from + ' → ' + c.date_to) + ' · ' + esc(hours) + (c.kind === 'full' ? ' <span class="ad-tag">Completo</span>' : ' <span class="ad-tag is-red">Cerrado</span>') + '</div><div class="ad-meta">' + esc(c.service_id ? (S.services.filter(function (s) { return s.id === c.service_id; })[0] || {}).name_es || c.service_id : 'Todos los turnos') + ' · ' + esc(c.zone_id ? zoneName(c.zone_id) : 'Todas las zonas') + (c.note ? ' · ' + esc(c.note) : '') + '</div>' + (c.message_es ? '<div class="ad-meta">Aviso en la web: “' + esc(c.message_es) + '”</div>' : '') + '</div><div class="ad-actions"><button class="ad-btn is-small is-danger" data-delclosure="' + c.id + '">Quitar</button></div></li>';
    }).join('') : '<li class="ad-empty">Sin cierres programados.</li>') + '</ul>' +
      '<form class="ad-sheet-inline" id="clForm"><h3 class="mt-h3">Cerrar el restaurante o marcarlo completo</h3><div class="ad-grid">' +
      '<label class="ad-field full"><span>Qué quieres hacer</span><select id="clKind"><option value="closed">Cerrar el restaurante entero (no abrimos)</option><option value="full">Marcar como completo (no se admiten más reservas web)</option></select></label>' +
      '<label class="ad-field"><span>Desde el día</span><input type="date" id="clFrom" required></label><label class="ad-field"><span>Hasta el día (incluido)</span><input type="date" id="clTo" required></label>' +
      '<label class="ad-field full"><span>Aviso para el público (opcional)</span><input id="clMsg" maxlength="200" placeholder="p. ej. Por Fallas las reservas son solo por WhatsApp: 614 07 31 63"></label>' +
      '<label class="ad-field full"><span>Motivo interno (opcional)</span><input id="clNote" maxlength="120" placeholder="p. ej. Fallas"></label></div>' +
      '<details class="mt-more"><summary>Solo un turno, una planta o unas horas (opcional)</summary><div class="ad-grid">' +
      '<label class="ad-field"><span>Turno</span><select id="clSvc"><option value="">Todos</option>' + S.services.map(function (s) { return '<option value="' + s.id + '">' + esc(s.name_es) + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Zona</span><select id="clZone"><option value="">Todas</option>' + S.zones.map(function (z) { return '<option value="' + z.id + '">' + esc(z.name_es) + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Desde las</span><input type="time" id="clT0"></label><label class="ad-field"><span>Hasta las</span><input type="time" id="clT1"></label></div></details>' +
      '<button class="ad-btn" type="submit">Aplicar en la web</button></form>';
    if (!CFG_SECS.some(function (x) { return x[0] === S.cfgSec; })) S.cfgSec = 'svc';
    var intro = {
      svc: 'Cuándo se reserva y cuánta gente entra en cada turno.', zones: 'Qué se pide para garantizar la mesa en cada planta.',
      tables: 'Las mesas con el mismo «grupo de unión», en la misma zona, se pueden juntar para grupos grandes.', dates: 'Días que cambian respecto al horario normal.',
      pres: 'Quién trae o recomienda reservas.', clients: 'Etiquetas y niveles de fidelización.'
    };
    var content = {
      svc: services, zones: zones, tables: '<section class="cfg-card">' + tables + '</section>',
      dates: '<section class="cfg-card">' + closures + '</section><section class="cfg-card"><header class="cfg-head"><div><h3>Abrir un día normalmente cerrado</h3></div></header>' + openingsHtml() + '</section>',
      pres: '<section class="cfg-card">' + prescribersHtml() + '</section>',
      clients: '<section class="cfg-card"><header class="cfg-head"><div><h3>Etiquetas de cliente</h3></div></header>' + tagsCfgHtml() + '</section><section class="cfg-card"><header class="cfg-head"><div><h3>Fidelización</h3></div></header>' + loyaltyCfgHtml() + '</section>'
    };
    body.innerHTML = '<div class="cfg"><nav class="cfg-nav" aria-label="Apartados de configuración">' + CFG_SECS.map(function (x) { return '<button type="button" data-cfgsec="' + x[0] + '" aria-current="' + (x[0] === S.cfgSec) + '">' + x[1] + '</button>'; }).join('') + '</nav><div class="cfg-main">' +
      CFG_SECS.map(function (x) { return '<div class="cfg-sec" data-sec="' + x[0] + '"' + (x[0] === S.cfgSec ? '' : ' hidden') + '><h2 class="cfg-title">' + x[1] + '</h2><p class="cfg-intro">' + intro[x[0]] + '</p>' + content[x[0]] + '</div>'; }).join('') +
      '</div></div><div class="ad-permbar cfg-bar" id="cfgBar" hidden><span id="cfgCount">Cambios sin guardar</span><button class="ad-btn is-ghost" type="button" id="cfgReset">Descartar</button><button class="ad-btn" type="button" id="cfgSave">Guardar</button></div>';
    [].forEach.call(body.querySelectorAll('[data-svc-row]'), function (card) { svcSummary(card); card.addEventListener('input', function () { svcSummary(card); }); card.addEventListener('change', function () { svcSummary(card); }); });
    // Cambiar de apartado no repinta: así no se pierde lo que aún no se ha guardado.
    body.querySelector('.cfg-nav').addEventListener('click', function (e) {
      var b = e.target.closest('[data-cfgsec]'); if (!b) return; S.cfgSec = b.dataset.cfgsec;
      [].forEach.call(body.querySelectorAll('[data-cfgsec]'), function (x) { x.setAttribute('aria-current', String(x === b)); });
      [].forEach.call(body.querySelectorAll('.cfg-sec'), function (x) { x.hidden = x.dataset.sec !== S.cfgSec; });
      b.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
    var pf = document.getElementById('prForm');
    if (pf) pf.addEventListener('submit', function (e) {
      e.preventDefault();
      addPrescriber(document.getElementById('prName').value.trim(), '').then(function () { flash('Prescriptor añadido.', 'ok'); render(); }).catch(function () { flash('No se ha podido añadir (¿nombre no válido o ya existe?).', 'error'); });
    });
    var ptf = document.getElementById('prTeamForm');
    if (ptf) ptf.addEventListener('submit', function (e) {
      e.preventDefault();
      var em = document.getElementById('prTeam').value; if (!em) return;
      var m = (S.team || []).filter(function (x) { return String(x.email).toLowerCase() === em.toLowerCase(); })[0];
      addPrescriber(m ? personName(m) : em, em).then(function () { flash('Prescriptor añadido.', 'ok'); render(); }).catch(function () { flash('No se ha podido añadir (¿ya existe?).', 'error'); });
    });
    var of = document.getElementById('opForm');
    if (of) of.addEventListener('submit', function (e) {
      e.preventDefault();
      var msg = document.getElementById('opMsg'); msg.hidden = true;
      var from = document.getElementById('opFrom').value, to = document.getElementById('opTo').value;
      if (!from || !to || to < from) { msg.textContent = 'Revisa las fechas.'; msg.hidden = false; return; }
      api('dining_openings', { method: 'POST', body: { date_from: from, date_to: to, service_id: document.getElementById('opSvc').value || null, note: document.getElementById('opNote').value.trim() }, prefer: 'return=minimal' })
        .then(function () { return loadConfig(true); }).then(function () { flash('Apertura añadida.', 'ok'); render(); })
        .catch(function (x) { msg.textContent = /dining_openings/.test(String(x && x.message)) ? 'Falta ejecutar mesas_aperturas.sql en Supabase.' : errText(x); msg.hidden = false; });
    });
    var cf = document.getElementById('clForm');
    if (cf) cf.addEventListener('submit', function (e) {
      e.preventDefault();
      api('dining_closures', { method: 'POST', body: closureBody(), prefer: 'return=minimal' })
        .then(function () { flash('Cierre añadido.', 'ok'); return enter(); }).catch(fail);
    });
  }
  // Aperturas especiales: un turno (o todos) funciona un día que por su horario normal estaría cerrado (p. ej. un lunes).
  function loyaltyCfgHtml() {
    var c = loyaltyCfg();
    return '<p class="ad-meta" style="margin-bottom:0.7rem">El nivel de cada cliente sale de sus visitas y de lo que ha gastado. <b>Bronce</b> desde la primera visita; <b>Plata</b> y <b>Oro</b> cuando cumple las visitas <u>o</u> el gasto acumulado. Con un ticket medio de unos 22 € en Coffee, Bakery & Kitchen y 50 € en Restaurant & Cocktails, los valores de partida son 3 visitas o 150 € para Plata y 8 visitas o 500 € para Oro. El gasto sale de lo que se anota en cada reserva.</p>' +
      '<div class="ad-grid" data-loyalty>' +
      '<label class="ad-field"><span>Plata: visitas desde</span><input type="number" min="1" data-loy="sv" value="' + c.silver.visits + '"></label><label class="ad-field"><span>Plata: gasto desde (€)</span><input type="number" min="1" data-loy="ss" value="' + c.silver.spend + '"></label>' +
      '<label class="ad-field"><span>Oro: visitas desde</span><input type="number" min="1" data-loy="gv" value="' + c.gold.visits + '"></label><label class="ad-field"><span>Oro: gasto desde (€)</span><input type="number" min="1" data-loy="gs" value="' + c.gold.spend + '"></label></div>';
  }
  function openingsHtml() {
    var list = (S.openings || []).map(function (o) {
      var sv = o.service_id ? ((S.services.filter(function (x) { return x.id === o.service_id; })[0] || {}).name_es || o.service_id) : 'Todos los turnos';
      return '<li class="ad-card"><div><div class="ad-name">' + esc(o.date_from === o.date_to ? o.date_from : o.date_from + ' → ' + o.date_to) + ' <span class="ad-tag is-green">Abierto</span></div><div class="ad-meta">' + esc(sv) + (o.note ? ' · ' + esc(o.note) : '') + '</div></div><div class="ad-actions"><button class="ad-btn is-small is-danger" data-delopening="' + o.id + '" type="button">Quitar</button></div></li>';
    }).join('');
    return '<p class="ad-meta" style="margin-bottom:0.7rem">Abre en la web un día (o varios) que por su horario normal estaría cerrado. Se ofrecen las horas habituales del turno; si ese día además hay un cierre, el cierre manda.</p><ul class="ad-list">' + (list || '<li class="ad-empty">Sin aperturas especiales.</li>') + '</ul>' +
      '<form class="ad-sheet-inline" id="opForm"><h3 class="mt-h3">Nueva apertura especial</h3><p class="ad-msg is-error" id="opMsg" hidden></p><div class="ad-grid">' +
      '<label class="ad-field"><span>Desde el día</span><input type="date" id="opFrom" required></label><label class="ad-field"><span>Hasta el día (incluido)</span><input type="date" id="opTo" required></label>' +
      '<label class="ad-field"><span>Turno</span><select id="opSvc"><option value="">Todos los turnos</option>' + S.services.map(function (x) { return '<option value="' + x.id + '">' + esc(x.name_es) + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Motivo interno (opcional)</span><input id="opNote" maxlength="120" placeholder="p. ej. Puente, evento privado"></label></div>' +
      '<button class="ad-btn" type="submit">Abrir esos días</button></form>';
  }
  function tagsCfgHtml() {
    return '<p class="ad-meta" style="margin-bottom:0.6rem">Alergias y “Pago por transferencia” vienen de serie. Aquí están las que has creado tú (VIP, prensa…); también puedes crearlas con “＋ Nueva etiqueta” al editar una reserva o un cliente.</p><div class="mt-al-list">' +
      ((S.tags || []).length ? S.tags.map(function (t) { return '<span class="mt-tagcfg">' + esc(t.name) + ' <button type="button" class="mt-x" data-deltag="' + esc(t.code) + '" aria-label="Quitar etiqueta ' + esc(t.name) + '">×</button></span>'; }).join('') : '<span class="ad-meta">Todavía no has creado ninguna.</span>') + '</div>';
  }
  function prescribersHtml() {
    var base = location.origin + "/reservas/";
    return '<p class="ad-meta" style="margin-bottom:0.6rem">Un prescriptor es quien trae o recomienda reservas (RR. PP., conserjes, agencias). Cada uno tiene su enlace: las reservas que entren por él quedan marcadas con su nombre.</p><ul class="ad-list">' +
      (S.prescribers.length ? S.prescribers.map(function (p) {
        return '<li class="ad-card mt-cfg" data-pres-row="' + esc(p.code) + '"><div><div class="ad-name">' + esc(p.name) + (p.email ? ' <span class="ad-tag">Equipo</span>' : '') + (p.active ? '' : ' <span class="ad-tag is-red">inactivo</span>') + '</div><div class="ad-meta">Enlace: <input class="mt-linkin" readonly value="' + esc(base + '?pr=' + p.code) + '" onclick="this.select()"></div></div>' +
          '<div class="ad-actions"><button class="ad-btn is-small is-ghost" data-pres-toggle="' + esc(p.code) + '">' + (p.active ? 'Desactivar' : 'Activar') + '</button></div></li>';
      }).join('') : '<li class="ad-empty">Todavía no hay prescriptores.</li>') + '</ul>' +
      '<form class="ad-sheet-inline" id="prTeamForm"><div class="ad-grid"><label class="ad-field"><span>Añadir a alguien del equipo</span><select id="prTeam"><option value="">' + (teamFree().length ? 'Elige una persona…' : (S.team && S.team.length ? 'Todo el equipo ya está en la lista' : 'Sin equipo (ejecuta equipo_nombres.sql)')) + '</option>' + teamFree().map(function (m) { return '<option value="' + esc(m.email) + '">' + esc(personName(m)) + '</option>'; }).join('') + '</select></label></div><button class="ad-btn" type="submit">Añadir del equipo</button></form>' +
      '<form class="ad-sheet-inline" id="prForm"><div class="ad-grid"><label class="ad-field"><span>O crear a mano (quien no tiene cuenta)</span><input id="prName" maxlength="60" required placeholder="Nombre y apellidos, o hotel / agencia"></label></div><button class="ad-btn" type="submit">Crear prescriptor</button></form>';
  }
  function closureBody() {
    var v = function (id) { return document.getElementById(id).value; };
    var t0 = v('clT0'), t1 = v('clT1');
    var m0 = t0 ? toMin(t0) : null, m1 = t1 ? toMin(t1, m0 || 0) : null;
    if (m0 != null && m1 == null) m1 = 2880;
    if (m1 != null && m0 == null) m0 = 0;
    return Object.assign({ date_from: v('clFrom'), date_to: v('clTo'), service_id: v('clSvc') || null, zone_id: v('clZone') || null, start_min: m0, end_min: m1, message_es: v('clMsg').trim(), note: v('clNote').trim() }, v('clKind') === 'full' ? { kind: 'full' } : {});
  }
  function saved() { flash('Guardado.', 'ok'); }
  // Configuración: los cambios se acumulan y se guardan todos juntos con un botón.
  function pendCount() { return S.view === 'config' ? Object.keys(S.pend || {}).length : 0; }
  function queue(path, body) {
    S.pend = S.pend || {};
    S.pend[path] = Object.assign({}, S.pend[path], body);
    var bar = document.getElementById('cfgBar'), n = pendCount();
    if (bar) { bar.hidden = !n; document.getElementById('cfgCount').textContent = n + (n === 1 ? ' elemento con cambios sin guardar' : ' elementos con cambios sin guardar'); }
  }
  // Acciones inmediatas (borrar, desactivar, añadir…) recargan la pantalla: avisa antes de perder cambios sin guardar.
  root.addEventListener('click', function (e) {
    if (pendCount() && e.target.closest('[data-deltag],[data-delopening],[data-pres-toggle],[data-addtable],[data-deltable],[data-delclosure]') && !confirm('Tienes cambios sin guardar en la configuración; si sigues se perderán. ¿Continuar?')) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  root.addEventListener('submit', function (e) {
    if (pendCount() && !confirm('Tienes cambios sin guardar en la configuración; si sigues se perderán. ¿Continuar?')) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  root.addEventListener('click', function (e) {
    var sv = e.target.closest('#cfgSave'), rs = e.target.closest('#cfgReset');
    if (rs) { S.pend = {}; return render(); }
    if (!sv) return;
    var items = Object.keys(S.pend || {}); if (!items.length) return;
    sv.disabled = true;
    items.reduce(function (p, path) { return p.then(function () { return api(path, { method: 'PATCH', body: S.pend[path], prefer: 'return=minimal' }); }); }, Promise.resolve())
      .then(function () { S.pend = {}; return loadConfig(true); }).then(function () { render(); flash('Configuración guardada (' + items.length + (items.length === 1 ? ' elemento' : ' elementos') + ').', 'ok'); })
      .catch(function (x) { sv.disabled = false; fail(x); });
  });
  root.addEventListener('change', function (e) {
    if (e.target.dataset && e.target.dataset.loy) {
      var box = e.target.closest('[data-loyalty]'), g = function (k) { return Math.max(1, +box.querySelector('[data-loy="' + k + '"]').value || 1); };
      queue('dining_settings?key=eq.loyalty', { value: { silver: { visits: g('sv'), spend: g('ss') }, gold: { visits: g('gv'), spend: g('gs') } } });
      return;
    }
    var el = e.target, f = el.dataset.f;
    var zr = el.closest('[data-zone-row]'), sr = el.closest('[data-svc-row]'), tr = el.closest('[data-table-row]');
    if (zr && f) {
      var row = zr.dataset.zoneRow, body = {};
      if (f === 'deposit') body.deposit_cents = Math.round(+el.value * 100); else if (el.type === 'checkbox') body[f] = el.checked; else if (f === 'free_cancel_hours') body[f] = +el.value; else body[f] = el.value;
      queue('dining_zones?id=eq.' + row, body);
    } else if (sr && (f || el.dataset.day || el.dataset.szone)) {
      var sid = sr.dataset.svcRow, b = {};
      if (el.dataset.day) b.days = [].map.call(sr.querySelectorAll('[data-day]:checked'), function (i) { return +i.dataset.day; });
      else if (el.dataset.szone) { var zs = [].map.call(sr.querySelectorAll('[data-szone]:checked'), function (i) { return i.dataset.szone; }); b.zone_ids = zs.length === S.zones.length ? null : zs; }
      else if (f === 'start') b.start_min = toMin(el.value);
      else if (f === 'last') b.last_min = toMin(el.value, +sr.querySelector('[data-f="start"]').value.slice(0, 2) * 60 + 1);
      else if (el.type === 'checkbox') b[f] = el.checked; else if (f === 'end_note_es' || f === 'end_note_en') b[f] = el.value.trim(); else if (f === 'pace_covers' || f === 'max_covers') b[f] = +el.value >= 1 ? Math.min(f === 'pace_covers' ? 500 : 2000, Math.round(+el.value)) : null; else b[f] = +el.value;
      if (b.last_min != null && sr.querySelector('[data-f="start"]')) { var st = toMin(sr.querySelector('[data-f="start"]').value); if (b.last_min < st) b.last_min += 1440; }
      queue('dining_services?id=eq.' + sid, b);
    } else if (tr && f) {
      var tb = {};
      if (el.type === 'checkbox') tb[f] = el.checked; else if (f === 'seats_min' || f === 'seats_max') tb[f] = +el.value; else tb[f] = el.value.trim();
      queue('dining_tables?id=eq.' + tr.dataset.tableRow, tb);
    }
  });
  root.addEventListener('click', function (e) {
    var dop = e.target.closest('[data-delopening]');
    if (dop) {
      if (!confirm('¿Quitar esta apertura especial? Esos días volverán a su horario normal.')) return;
      return void api('dining_openings?id=eq.' + dop.dataset.delopening, { method: 'DELETE', prefer: 'return=minimal' }).then(function () { return loadConfig(true); }).then(render).catch(fail);
    }
    var dt = e.target.closest('[data-deltag]');
    if (dt) {
      if (!confirm('¿Quitar la etiqueta “' + dt.dataset.deltag + '”? Dejará de poder elegirse (las reservas que ya la tienen no se tocan).')) return;
      return void api('dining_tags?code=eq.' + encodeURIComponent(dt.dataset.deltag), { method: 'DELETE', prefer: 'return=minimal' }).then(function () { return loadConfig(true); }).then(render).catch(fail);
    }
    var pt = e.target.closest('[data-pres-toggle]');
    if (pt) {
      var pr = S.prescribers.filter(function (x) { return x.code === pt.dataset.presToggle; })[0];
      return void api('dining_prescribers?code=eq.' + encodeURIComponent(pt.dataset.presToggle), { method: 'PATCH', body: { active: !(pr && pr.active) }, prefer: 'return=minimal' }).then(function () { return loadConfig(true); }).then(render).catch(fail);
    }
    var a = e.target.closest('[data-addtable]'), d = e.target.closest('[data-deltable]'), c = e.target.closest('[data-delclosure]');
    if (a) {
      A.ui.form({ title: 'Mesa nueva', ok: 'Crear mesa', fields: [{ key: 'name', label: 'Nombre', placeholder: 'M9', required: true }, { key: 'seats', label: 'Personas que caben como máximo', value: '4', required: true }] }).then(function (v) {
      if (!v) return; var seats = parseInt(v.seats, 10); if (!(seats > 0)) { flash('Indica cuántas personas caben.', 'error'); return; }
      return api('dining_tables', { method: 'POST', body: { zone_id: a.dataset.addtable, name: v.name, seats_max: seats, sort: 100 }, prefer: 'return=minimal' }).then(function () { return loadConfig(true); }).then(render).catch(fail);
      });
    } else if (d) {
      if (!confirm('¿Borrar esta mesa? Si tiene reservas, mejor desactívala.')) return;
      api('dining_tables?id=eq.' + d.dataset.deltable, { method: 'DELETE', prefer: 'return=minimal' }).then(function () { return loadConfig(true); }).then(render).catch(function () { flash('No se puede borrar: tiene reservas. Desactívala con la casilla “Activa”.', 'error'); });
    } else if (c) {
      api('dining_closures?id=eq.' + c.dataset.delclosure, { method: 'DELETE', prefer: 'return=minimal' }).then(function () { return enter(); }).catch(fail);
    }
  });
})();
