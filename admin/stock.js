// Panel · pestaña «Trastienda» (ROCE STOCK): inventario, proveedores, pedidos recomendados, escandallos, previsión y finanzas.
// Todo el cálculo (cobertura día a día, calendario de reparto de cada proveedor, optimización de la cesta y coste financiero) se hace aquí
// con los datos de las tablas stock_* de Supabase (supabase/stock.sql). El motor PROPONE; la persona responsable aprueba cada pedido.
(function () {
  'use strict';
  var A = window.ROCE_ADMIN;
  var root = document.getElementById('tabStock');
  if (!A || !root) return;
  var api = A.api, flash = A.flash, esc = A.esc, TZ = A.TZ;
  var can = function (k) { return A.can ? A.can(k) : true; };
  var DN = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'], DL = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  var UN = { kg: 'kg', l: 'L', ud: 'ud' }, LOC = { almacen: 'Almacén', camara: 'Cámara', cocina: 'Cocina', barra: 'Barra', planta1: 'Planta 1' };
  // Un producto puede estar en varias ubicaciones: stock_items.location es la habitual (la que se propone) y S.locs guarda cuánto hay en cada una.
  function locOpts(sel) { return Object.keys(LOC).map(function (k) { return '<option value="' + k + '"' + (sel === k ? ' selected' : '') + '>' + LOC[k] + '</option>'; }).join(''); }
  function locsOf(it) {
    var o = {}, tot = 0; (S.locs || []).forEach(function (x) { if (x.item_id === it.id) { o[x.location] = (o[x.location] || 0) + (+x.stock || 0); tot += +x.stock || 0; } });
    var gap = (+it.stock || 0) - tot; if (Math.abs(gap) > 1e-6) o[it.location] = (o[it.location] || 0) + gap;   // lo que no esté repartido cuenta en la habitual
    return Object.keys(LOC).filter(function (k) { return Math.abs(o[k] || 0) > 1e-6; }).map(function (k) { return { loc: k, stock: o[k] }; });
  }
  function inLoc(it, k) { return it.location === k || locsOf(it).some(function (x) { return x.loc === k && x.stock > 0; }); }
  var ST = { borrador: 'Borrador', aprobado: 'Aprobado', enviado: 'Enviado', recibido: 'Recibido', cancelado: 'Cancelado' };
  var HORIZON = 45;   // días que se proyectan hacia delante
  var S = { view: 'panel', loaded: false, clos: [], sup: [], items: [], offers: [], recipes: [], lines: [], orders: [], sales: [], locs: [], upl: [], agF: [], agP: [], agOpen: {}, agQ: '', agNo: false, moves: [], cons: {}, set: {}, q: '', loc: '', risk: false, cat: '', stf: '', sst: '', fsup: '', sort: '', count: false, drop: {}, edit: {}, force: {}, fsel: '', fcSel: '', ordG: '' };

  // ─── Utilidades ─────────────────────────────────────────────────────
  function today() { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); }
  function addDays(d, n) { var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function diff(a, b) { return Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000); }
  function dow(d) { var n = new Date(d + 'T12:00:00Z').getUTCDay(); return n === 0 ? 7 : n; }
  function nowMin() { var p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).split(':'); return +p[0] * 60 + +p[1]; }
  function fmtD(d) { var t = new Date(d + 'T12:00:00Z'); return DN[dow(d) - 1] + ' ' + t.getUTCDate() + ' ' + ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][t.getUTCMonth()]; }
  function num(n, dec) { if (n === Infinity) return '—'; var d = dec == null ? (Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2) : dec; return (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toLocaleString('es-ES', { maximumFractionDigits: d }); }
  function eur(c) { return (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 }); }
  function eurN(v) { return eur(Math.round(v * 100)); }
  function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function mins(m) { return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); }
  function unit(it) { return UN[it.unit] || it.unit; }
  // Doble unidad de medida: un producto puede contarse también en otra unidad (1 ud = 0,15 kg). Todo se guarda en la unidad base.
  function altU(it) { return it && it.alt_unit && +it.alt_factor > 0 && it.alt_unit !== it.unit ? it.alt_unit : null; }
  function toBase(it, v, u) { return u && altU(it) && u === it.alt_unit ? v * +it.alt_factor : v; }
  function unitOpts(it, sel) { var a = altU(it); return '<option value="' + it.unit + '">' + UN[it.unit] + '</option>' + (a ? '<option value="' + a + '"' + (sel === a ? ' selected' : '') + '>' + UN[a] + '</option>' : ''); }
  function altNote(it, v, u) { return altU(it) && u === it.alt_unit ? ' (= ' + num(v * +it.alt_factor, 3) + ' ' + unit(it) + ')' : ''; }
  // Caducidades: cada entrada guarda su fecha de caducidad (día de entrada + vida útil). Se asume que se gasta primero lo más antiguo,
  // así que el stock actual se reparte entre los lotes más recientes y lo que sobra de lotes vencidos es lo que ha caducado.
  function soonDays() { var v = +S.set.expiry_days; return v >= 0 && v <= 14 ? v : 2; }
  function expiry() {
    if (S.exp) return S.exp;
    var t = today(), lim = addDays(t, soonDays()), by = {}, out = { expired: [], soon: [], byItem: {} };
    (S.lots || []).forEach(function (l) { (by[l.item_id] = by[l.item_id] || []).push(l); });
    Object.keys(by).forEach(function (id) {
      var it = byId(S.items, id); if (!it || !it.active) return;
      var remain = Math.max(0, +it.stock);
      by[id].sort(function (a, b2) { return String(b2.moved_at).localeCompare(String(a.moved_at)); }).forEach(function (l) {
        var q = Math.min(+l.qty, remain); remain -= q; if (q <= 1e-9) return;
        var k = l.expires_on < t ? 'expired' : l.expires_on <= lim ? 'soon' : null; if (!k) return;
        var e = { it: it, qty: q, on: l.expires_on, value: q * +it.cost };
        out[k].push(e); out.byItem[id] = out.byItem[id] === 'expired' ? 'expired' : k;
      });
    });
    ['expired', 'soon'].forEach(function (k) { out[k].sort(function (a, b2) { return a.on.localeCompare(b2.on); }); });
    return (S.exp = out);
  }
  var WR = { caducado: 'Caducado', rotura: 'Rotura o accidente', calidad: 'Mala calidad / devuelto', sobreproduccion: 'Sobreproducción', error: 'Error de preparación o pedido', otro: 'Otro' };
  function wno(sh) { return 'M-' + String(sh.created_at).slice(0, 4) + '-' + ('000' + sh.waste_no).slice(-4); }
  function dias(c) { var r = Math.round(c * 10) / 10; return num(c, 1) + (r === 1 ? ' día' : ' días'); }
  function dedupe(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }

  // ─── Carga ──────────────────────────────────────────────────────────
  function load() {
    return Promise.all([
      api('stock_suppliers?select=*&order=name'), api('stock_items?select=*&order=name'), api('stock_offers?select=*'),
      api('stock_recipes?select=*&order=name'), api('stock_recipe_lines?select=*'),
      api('stock_orders?select=*,stock_order_lines(*)&order=created_at.desc&limit=150'),
      api('stock_sales?select=*,stock_recipes(name)&order=created_at.desc&limit=25'),
      A.api('rpc/stock_consumption', { method: 'POST', body: { p_days: 56 } }).catch(function () { return {}; }),
      api('stock_settings?select=*').catch(function () { return []; }),
      api('stock_movements?select=*,stock_items(*)&kind=in.(merma,recuento,ajuste)&order=moved_at.desc&limit=120').catch(function () { return []; }),
      api('stock_uplifts?select=*&order=starts_on').catch(function () { return []; }),
      api('stock_agora_families?select=*&order=name').catch(function () { return []; }),
      api('stock_agora_products?select=*&order=name&limit=1000').catch(function () { return []; }),
      api('stock_closures?select=*&order=starts_on').catch(function () { return []; }),
      api('stock_movements?select=item_id,qty,moved_at,expires_on&kind=eq.entrada&expires_on=not.is.null&order=moved_at.desc&limit=1500').catch(function () { return []; }),
      api('stock_waste_sheets?select=*&order=created_at.desc&limit=30').catch(function () { return []; }),
      api('stock_movements?select=*,stock_items(*)&sheet_id=not.is.null&order=moved_at.desc&limit=400').catch(function () { return []; }),
      api('stock_price_log?select=item_id,offer_id,supplier_id,unit_cost,noted_at&order=noted_at.desc&limit=1000').catch(function () { return []; }),
      api('stock_item_locs?select=*').catch(function () { return []; }),
      api('stock_invoices?select=*&order=created_at.desc&limit=400').catch(function () { return []; }),
      api('stock_invoice_orders?select=*&limit=1500').catch(function () { return []; })
    ]).then(function (r) {
      S.sup = r[0] || []; S.items = r[1] || []; S.offers = r[2] || []; S.recipes = r[3] || []; S.lines = r[4] || []; S.orders = r[5] || []; S.sales = r[6] || [];
      S.cons = r[7] || {}; S.set = {}; (r[8] || []).forEach(function (x) { S.set[x.key] = x.value; }); S.moves = r[9] || []; S.upl = r[10] || []; S.agF = r[11] || []; S.agP = r[12] || []; S.clos = r[13] || []; S.lots = r[14] || []; S.sheets = r[15] || []; S.sheetLines = r[16] || []; S.plog = r[17] || []; S.locs = r[18] || []; S.inv = r[19] || []; S.invOrd = r[20] || []; S.pl = null; S.mg = null; S.exp = null; S.agU = null; S.loaded = true; S.dm = {}; S.pr = {};
    });
  }
  // Coste del dinero: fijo en un 10 % anual. Sirve para valorar cuánto «vale» pagar más tarde a un proveedor (un pago a 30 o 60 días se descuenta con este porcentaje).
  var COST_OF_MONEY = 0.10;
  function rate() { return COST_OF_MONEY; }
  // Calendario de demanda: factor que multiplica el consumo de un producto en una fecha (varios periodos a la vez se multiplican).
  function upliftFor(it, date) {
    var f = 1, cat = String(it.category || '').trim().toLowerCase();
    S.upl.forEach(function (u) {
      if (!u.active || date < u.starts_on || date > u.ends_on) return;
      if (u.scope === 'all' || (u.scope === 'family' && u.family && String(u.family).trim().toLowerCase() === cat) || (u.scope === 'item' && u.item_id === it.id)) f *= 1 + +u.pct / 100;
    });
    return f;
  }
  function upliftMax(it, a, b) { var m = 1, d = a; for (var i = 0; i < 60 && d < b; i++, d = addDays(d, 1)) { var f = upliftFor(it, d); if (Math.abs(f - 1) > Math.abs(m - 1)) m = f; } return m; }

  // ─── Motor: demanda, proyección, cobertura ─────────────────────────
  // Factor estacional del mes (12 valores, media 1), suavizado entre meses para que no haya saltos el día 1.
  function seasonAt(it, date) {
    var q = it.season; if (!Array.isArray(q) || q.length !== 12) return 1;
    var m = +date.slice(5, 7) - 1, x = (+date.slice(8, 10) - 15) / 30, a = +q[m] || 1, b = +q[x >= 0 ? (m + 1) % 12 : (m + 11) % 12] || 1, w = Math.min(1, Math.abs(x));
    return a * (1 - w) + b * w;
  }
  function meanOne(a) { var m = a.reduce(function (n, x) { return n + (+x || 0); }, 0) / a.length; return m > 0 ? a.map(function (x) { return (+x || 0) / m; }) : a.map(function () { return 1; }); }
  // Perfil semanal de partida: el tuyo si lo has tocado; si no, el propuesto por la IA; si no, plano.
  function dowPrior(it) {
    var f = Array.isArray(it.dow) && it.dow.length === 7 ? it.dow.map(function (x) { return +x; }) : [1, 1, 1, 1, 1, 1, 1], manual = f.some(function (x) { return Math.abs(x - 1) > 1e-9; });
    if (manual) return { f: meanOne(f), src: 'manual' };
    if (Array.isArray(it.ai_dow) && it.ai_dow.length === 7) return { f: meanOne(it.ai_dow.map(Number)), src: 'ia' };
    return { f: f, src: 'plano' };
  }
  // Demanda diaria = nivel (tu estimación → consumo real según haya datos) × día de la semana (prior suavizado con lo observado) × estación × calendario de demanda.
  // El consumo real ya lleva dentro la estación en que se midió, así que se «desestaciona» antes de proyectarlo.
  function model(it) {
    if (S.dm[it.id]) return S.dm[it.id];
    var o = S.cons[it.id] || {}, nd = 0, tot = 0, k, t = today(), K = 3;
    for (k in o) { nd += o[k].n; tot += +o[k].s; }
    var w = Math.min(1, nd / 28), avg = nd ? tot / nd : 0, pr = dowPrior(it), sNow = seasonAt(it, t), sObs = seasonAt(it, addDays(t, -Math.round(Math.min(nd, 56) / 2) - 1)), R = [];
    for (var d = 1; d <= 7; d++) { var od = o[d], n = od ? od.n : 0, ratio = od && n >= 1 && avg > 0 ? (+od.s / n) / avg : pr.f[d - 1]; R.push((ratio * n + pr.f[d - 1] * K) / (n + K)); }
    R = meanOne(R);
    // Nivel observado: lo consumido entre el peso de los días en que se midió. Así, si solo hay datos de fin de semana, no se toman como días normales.
    var weight = 0; for (var e = 1; e <= 7; e++) if (o[e]) weight += o[e].n * R[e - 1];
    var level = weight > 0 ? tot / weight : 0, own = (+it.daily_use || 0) > 0;
    var fn = function (date) {
      var d2 = dow(date), sf = seasonAt(it, date), manual = (+it.daily_use || 0) * pr.f[d2 - 1] * sf / sNow, obs = level * R[d2 - 1] * sf / sObs;
      // Sin estimación tuya, mandan las ventas; con ella, van ganando peso según hay días.
      return Math.max(0, (own ? manual * (1 - w) + obs * w : obs) * upliftFor(it, date));
    };
    fn.w = w; fn.days = nd; fn.prior = pr.src; fn.rel = function (date) { return seasonAt(it, date) / sNow; };
    return (S.dm[it.id] = fn);
  }
  function incoming(it) {
    var m = {}, t = today();
    S.orders.forEach(function (o) {
      if (o.status !== 'aprobado' && o.status !== 'enviado') return;
      (o.stock_order_lines || []).forEach(function (l) {
        if (l.item_id !== it.id) return;
        var d = o.expected_on && o.expected_on >= t ? o.expected_on : t;
        m[d] = (m[d] || 0) + l.packs * l.pack_qty;
      });
    });
    return m;
  }
  function project(it) {
    if (S.pr[it.id]) return S.pr[it.id];
    var dm = model(it), inc = incoming(it), t = today(), st = +it.stock, p = { dates: [], start: [], end: [], dem: [], inc: [] };
    for (var i = 0; i < HORIZON; i++) {
      // Un stock en negativo es algo ya gastado sin apuntar la entrada: no está en el almacén ni hay que volver a comprarlo.
      var d = addDays(t, i), add = inc[d] || 0; st = Math.max(st, 0) + add;
      var q = dm(d); p.dates.push(d); p.inc.push(add); p.start.push(st); p.dem.push(q); st -= q; p.end.push(st);
    }
    return (S.pr[it.id] = p);
  }
  // Cobertura en días (fraccionaria) hasta la primera rotura; Infinity si no se agota dentro del horizonte.
  function coverage(it) {
    var p = project(it);
    for (var i = 0; i < HORIZON; i++) if (p.end[i] < -1e-9) return p.dem[i] > 0 ? i + Math.max(0, p.start[i]) / p.dem[i] : i;
    return Infinity;
  }
  function ruptureDate(it) { var p = project(it); for (var i = 0; i < HORIZON; i++) if (p.end[i] < -1e-9) return p.dates[i]; return null; }
  function hasDemand(it) { var p = project(it); return p.dem.some(function (x) { return x > 0; }); }
  function status(it) {
    if (!hasDemand(it)) return it.stock < it.safety - 1e-9 ? 'bajo' : 'sin';
    var c = coverage(it);
    if (c < 2) return 'critico'; if (c < 5) return 'reponer'; if (+it.stock < +it.safety - 1e-9) return 'bajo'; return 'ok';
  }
  var STL = { critico: ['Rotura próxima', 'sk-red'], reponer: ['Reponer', 'sk-amb'], bajo: ['Bajo mínimo', 'sk-amb'], ok: ['Cubierto', 'sk-grn'], sin: ['Sin consumo', 'sk-gry'] };
  function activeItems() { return S.items.filter(function (i) { return i.active; }); }

  // ─── Motor: proveedores ────────────────────────────────────────────
  function supRel(s) { return (+s.fill_sum + 2) / (+s.fill_n + 2); }   // fiabilidad aprendida de las recepciones (empieza en 100 %)
  // Próximas entregas: cuándo se puede pedir (día, hora límite, cierres) y cuándo llega (plazo + días de reparto).
  // ¿Está el proveedor cerrado ese día? Cierres del calendario (generales o suyos) y fechas antiguas de su ficha.
  function closedOn(s, d) {
    if ((s.closed_dates || []).indexOf(d) !== -1) return true;
    return S.clos.some(function (c) { return (!c.supplier_id || c.supplier_id === s.id) && d >= c.starts_on && d <= c.ends_on; });
  }
  function closureOn(s, d) {   // el cierre concreto (para explicarlo), o null
    for (var i = 0; i < S.clos.length; i++) { var c = S.clos[i]; if ((!c.supplier_id || c.supplier_id === s.id) && d >= c.starts_on && d <= c.ends_on) return c; }
    return null;
  }
  function deliveries(s, n) {
    var t = today(), nm = nowMin(), out = [];
    for (var i = 0; i < 45 && out.length < n; i++) {
      var o = addDays(t, i);
      if ((s.order_days || []).indexOf(dow(o)) < 0 || closedOn(s, o)) continue;
      if (i === 0 && nm > s.cutoff_min) continue;
      var del = addDays(o, +s.lead_days || 0);
      for (var j = 0; j < 60; j++) { if ((s.delivery_days || []).indexOf(dow(del)) >= 0 && !closedOn(s, del)) break; del = addDays(del, 1); }
      if (!out.some(function (x) { return x.deliver === del; })) out.push({ order: o, deliver: del });
    }
    return out;
  }
  function sumDem(p, a, b) { var s = 0; for (var i = Math.max(0, a); i < Math.min(HORIZON, b); i++) s += p.dem[i]; return s; }
  // ¿Qué hay que pedir de este producto a este proveedor, para que llegue a tiempo y cubra hasta la siguiente entrega?
  function need(it, s, of) {
    var del = deliveries(s, 2); if (!del.length) return null;
    var t = today(), i1 = Math.min(HORIZON - 1, diff(t, del[0].deliver)), i2 = del[1] ? Math.min(HORIZON, diff(t, del[1].deliver)) : Math.min(HORIZON, i1 + 7);
    var p = project(it), later = 0; for (var k = i1 + 1; k < Math.max(i2, i1 + 1); k++) later += p.inc[k] || 0;
    var start = p.start[i1] + later, dem = sumDem(p, i1, Math.max(i2, i1 + 1)), req = dem + +it.safety, q = req - start, capped = false;
    var short = 0; for (var i = 0; i < i1; i++) if (p.end[i] < -1e-9) short++;
    if (q <= 1e-9) return null;
    if (it.shelf_life_days) { var cap = sumDem(p, i1, i1 + +it.shelf_life_days) + +it.safety - Math.max(start, 0); if (cap < q) { q = Math.max(cap, 0); capped = true; } }
    if (q <= 1e-9) return null;
    var packs = Math.max(of.min_packs, Math.ceil(q / of.pack_qty - 1e-9)), trimmed = 0, skip = false;
    // Perecederos: si el último envase va a caducar, se pide menos y se repone en el siguiente reparto.
    var sr = it.shelf_life_days ? shelfRisk(it, del[0].deliver, packs * of.pack_qty) : null;
    if (sr && sr.bad) {
      var least = Math.max(1, +of.min_packs || 1);
      while (packs > least && (sr.usable - (packs - 1) * of.pack_qty) / of.pack_qty < 0.5) { packs--; trimmed++; }
      // Ni el envase más pequeño se llega a gastar: no entra solo en el pedido, se pregunta.
      skip = +it.shelf_life_days <= 10 && sr.usable < 0.35 * packs * of.pack_qty && !(S.force && S.force[it.id + '|' + s.id]);
    }
    var cash = packs * of.price_cents;
    var pv = cash / Math.pow(1 + rate(), (+s.payment_days || 0) / 365);
    return { item: it, sup: s, offer: of, deliver: del[0].deliver, order: del[0].order, next: del[1] || null, packs: packs, q: q, demand: dem, cash: cash, pv: pv, eff: pv * (1 + (1 - supRel(s)) * 0.5),
      upl: upliftMax(it, del[0].deliver, del[1] ? del[1].deliver : addDays(del[0].deliver, 7)), short: short, start: start, afterD2: start - dem, capped: capped, trimmed: trimmed, skip: skip, waste: skip ? sr : null, rupt: ruptureDate(it) };
  }
  // Días que cubre un pedido: stock al llegar + lo que se pide, consumido según la demanda prevista desde el día de entrega.
  function coverFrom(it, deliver, addQty) {
    var p = project(it), i0 = p.dates.indexOf(deliver); if (i0 < 0) return null;
    var st = Math.max(0, p.start[i0]) + addQty;
    for (var i = i0; i < HORIZON; i++) { var q = p.dem[i]; if (st - q < -1e-9) return { days: i - i0 + (q > 0 ? Math.max(0, st) / q : 0), until: p.dates[i], open: false }; st -= q; }
    return { days: HORIZON - i0, until: p.dates[HORIZON - 1], open: true };
  }
  // Cuánto de lo que se pide no se llegaría a usar antes de caducar (primero se gasta lo que ya hay: lo viejo sale antes).
  function shelfRisk(it, deliver, qty) {
    var life = +it.shelf_life_days; if (!life) return null;
    var p = project(it), i0 = p.dates.indexOf(deliver); if (i0 < 0) return null;
    var end = Math.min(HORIZON, i0 + life), used = 0; for (var i = i0; i < end; i++) used += p.dem[i];
    if (i0 + life > HORIZON && end > i0) used += used / (end - i0) * (i0 + life - HORIZON);   // dura más que la previsión: se prolonga el ritmo medio
    var old = Math.max(0, p.start[i0]), usable = Math.max(0, used - old), waste = Math.max(0, qty - usable);
    var bad = waste > Math.max(0.05 * qty, 1e-6) && waste > 1e-6;
    return { life: life, waste: waste, usable: usable, bad: bad, heavy: bad && waste > 0.5 * qty };
  }
  function lineInfo(l) {
    var qty = l.packs * l.offer.pack_qty, cv = coverFrom(l.item, l.deliver, qty), sr = shelfRisk(l.item, l.deliver, qty), packQ = +l.offer.pack_qty || 1;
    var fit = sr && sr.bad ? Math.max(1, Math.floor((sr.usable + 1e-9) / packQ)) : null, price = l.offer.price_cents;
    return { cv: cv, sr: sr, qty: qty, fit: fit && fit < l.packs ? Math.max(fit, +l.offer.min_packs || 1) : null, lost: sr && sr.bad ? Math.round(sr.waste / packQ * price) : 0 };
  }
  function lineText(c) {
    var u = unit(c.item), t = [];
    if (c.short > 0 || c.start < 0) t.push('Se agota el ' + fmtD(c.rupt || c.deliver) + ' antes de que llegue (' + fmtD(c.deliver) + ')');
    else t.push('Llega el ' + fmtD(c.deliver) + ' y cubre hasta ' + (c.next ? fmtD(c.next.deliver) : '7 días') + ': ' + num(c.demand) + ' ' + u + ' previstos' + (+c.item.safety ? ' + ' + num(+c.item.safety) + ' de seguridad' : ''));
    if (Math.abs(c.upl - 1) > 0.005) t.push('incluye ' + (c.upl > 1 ? '+' : '') + num((c.upl - 1) * 100, 0) + ' % del calendario de demanda');
    if (c.capped) t.push('limitado por caducidad (' + c.item.shelf_life_days + ' días)');
    if (c.trimmed) {
      var cv = coverFrom(c.item, c.deliver, c.packs * c.offer.pack_qty), gap = cv && !cv.open && c.next && cv.until < c.next.deliver;
      t.push('se pide ' + (c.trimmed === 1 ? 'un envase' : c.trimmed + ' envases') + ' menos para que no caduque' + (gap ? ': puede faltar hacia el ' + fmtD(cv.until) + ' y el siguiente reparto es el ' + fmtD(c.next.deliver) : ''));
    }
    if (c.topup) t.push('+' + c.topup + ' envase' + (c.topup > 1 ? 's' : '') + ' para llegar al mínimo del proveedor');
    if (c.moved) t.push('pasado a este proveedor para alcanzar el mínimo');
    return t.join(' · ');
  }
  // Optimizador de la cesta completa: cada producto al proveedor de menor coste efectivo (precio con aplazamiento y fiabilidad) entre los que
  // llegan a tiempo; después se revisan los proveedores que no alcanzan su pedido mínimo: aplazar (si no hay riesgo), pasar los productos a otro o completar con stock duradero.
  function recommend() {
    var sel = [], noOffer = [], deferred = [], waste = [];
    activeItems().forEach(function (it) {
      var cands = [], offers = S.offers.filter(function (o) { return o.item_id === it.id && o.active; });
      offers.forEach(function (of) { var s = byId(S.sup, of.supplier_id); if (s && s.active) { var n = need(it, s, of); if (n) cands.push(n); } });
      if (!cands.length) { if (!offers.length && hasDemand(it) && coverage(it) < 7) noOffer.push(it); return; }
      var fit = cands.filter(function (c) { return !c.skip; }); if (fit.length) cands = fit;
      var m = Math.min.apply(null, cands.map(function (c) { return c.short; }));
      cands = cands.filter(function (c) { return c.short === m; }).sort(function (a, b) { return a.eff - b.eff; });
      if (cands[0].skip) { waste.push(cands[0]); return; }
      sel.push({ it: it, cands: cands, cur: cands[0] });
    });
    function baskets() { var m = {}; sel.forEach(function (x) { if (x.deferred) return; var id = x.cur.sup.id; (m[id] = m[id] || { sup: x.cur.sup, lines: [], total: 0 }); m[id].lines.push(x); m[id].total += x.cur.cash; }); return m; }
    for (var loop = 0; loop < 8; loop++) {
      var changed = false, bs = baskets();
      Object.keys(bs).forEach(function (id) {
        var b = bs[id], min = +b.sup.min_order_cents || 0, tot = b.lines.reduce(function (n, x) { return n + x.cur.cash; }, 0);
        if (!min || tot >= min || b.lines.some(function (x) { return !x.cur; })) return;
        var opts = [];
        if (b.lines.every(function (x) { return x.cur.short === 0 && x.cur.afterD2 >= 0; })) opts.push({ k: 'defer', cost: 0 });
        var alts = b.lines.map(function (x) { return x.cands.filter(function (c) { return c.sup.id !== id; })[0]; });
        if (alts.every(Boolean)) opts.push({ k: 'move', cost: b.lines.reduce(function (n, x, i) { return n + alts[i].eff - x.cur.eff; }, 0), alts: alts });
        var dur = b.lines.filter(function (x) { return !x.it.shelf_life_days || x.it.shelf_life_days >= 14; }).sort(function (a, b2) { return (b2.it.shelf_life_days || 9999) - (a.it.shelf_life_days || 9999); })[0];
        if (dur) { var packs = Math.ceil((min - tot) / dur.cur.offer.price_cents); opts.push({ k: 'top', cost: packs * dur.cur.offer.price_cents * 0.5 + 1, packs: packs, line: dur }); }
        if (!opts.length) { b.lines.forEach(function (x) { x.cur.minGap = min - tot; }); return; }
        opts.sort(function (a, b2) { return a.cost - b2.cost; });
        var o = opts[0];
        if (o.k === 'defer') { b.lines.forEach(function (x) { x.deferred = true; var nx = deliveries(x.cur.sup, 2)[1]; deferred.push({ it: x.it, sup: x.cur.sup, on: nx ? nx.order : null }); }); }
        else if (o.k === 'move') { b.lines.forEach(function (x, i) { alts[i].moved = true; x.cur = alts[i]; }); }
        else { o.line.cur.packs += o.packs; o.line.cur.cash = o.line.cur.packs * o.line.cur.offer.price_cents; o.line.cur.topup = (o.line.cur.topup || 0) + o.packs; o.line.cur.pv = o.line.cur.cash / Math.pow(1 + rate(), (+o.line.cur.sup.payment_days || 0) / 365); }
        changed = true;
      });
      if (!changed) break;
    }
    var groups = {};
    sel.forEach(function (x) {
      if (x.deferred) return;
      var c = x.cur, key = c.sup.id + '|' + c.deliver;
      var g = groups[key] = groups[key] || { sup: c.sup, deliver: c.deliver, order: c.order, lines: [], total: 0, pv: 0 };
      var ed = S.edit[c.item.id + '|' + c.sup.id]; c = Object.assign({}, c, { recPacks: c.packs }); if (ed != null) c = Object.assign(c, { packs: ed, cash: ed * c.offer.price_cents, edited: true });
      if (S.drop[c.item.id + '|' + c.sup.id]) return;
      g.lines.push(c); g.total += c.cash; g.pv += c.cash / Math.pow(1 + rate(), (+c.sup.payment_days || 0) / 365);
    });
    var out = Object.keys(groups).map(function (k) { return groups[k]; }).filter(function (g) { return g.lines.length; });
    out.forEach(function (g) { g.due = addDays(g.deliver, +g.sup.payment_days || 0); g.minOk = !(+g.sup.min_order_cents) || g.total >= +g.sup.min_order_cents; g.urgent = g.lines.some(function (l) { return l.short > 0 || l.start < 0; }); });
    out.sort(function (a, b) { return (b.urgent - a.urgent) || a.deliver.localeCompare(b.deliver); });
    waste.sort(function (a, b) { return ((+a.item.stock > 0) - (+b.item.stock > 0)) || a.item.name.localeCompare(b.item.name); });
    return { groups: out, deferred: deferred, noOffer: noOffer, waste: waste };
  }
  function reco() { if (!S.rec) S.rec = recommend(); return S.rec; }

  // ─── Interfaz ───────────────────────────────────────────────────────
  var IC = {
    panel: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10', buy: 'M3 4h2l2.4 11h10.2L20 7H6M9 20a1 1 0 100-2 1 1 0 000 2zm9 0a1 1 0 100-2 1 1 0 000 2z',
    inv: 'M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7M12 11v10', sup: 'M3 17h2m0 0a2 2 0 104 0m-4 0a2 2 0 114 0m0 0h6m0 0a2 2 0 104 0m-4 0a2 2 0 114 0m0 0h2V9l-3-4h-4v12M3 6h10v11',
    rec: 'M6 3h9l4 4v14H6V3zM14 3v5h5M9 13h7M9 17h7', ag: 'M4 5h16M4 12h16M4 19h10', fc: 'M3 20h18M6 16v-5m4 5V6m4 10v-8m4 8v-3', fin: 'M12 3v18M16 7.5c0-1.7-1.8-3-4-3s-4 1.1-4 2.8 1.6 2.4 4 3 4 1.2 4 3-1.8 2.8-4 2.8-4-1.3-4-3',
    fac: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6M9 12h6',
    ent: 'M4 8l8-4 8 4v10l-8 4-8-4V8zM4 8l8 4 8-4M12 12v10M8 15l3 2 5-4',
    cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 14l2 2 4-4', mar: 'M19 5L5 19M7.5 9a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM16.5 18a1.5 1.5 0 100-3 1.5 1.5 0 000 3z',
  };
  function ico(k) { return '<svg class="sk-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="' + IC[k] + '"/></svg>'; }
  var VIEWS = [['panel', 'Hoy'], ['buy', 'Compras'], ['ent', 'Entradas'], ['fac', 'Facturas'], ['inv', 'Inventario'], ['mar', 'Márgenes'], ['fin', 'Caja'], ['sup', 'Proveedores'], ['cal', 'Calendario'], ['rec', 'Escandallos'], ['ag', 'Carta Ágora'], ['fc', 'Previsión']], SEP = { inv: 1, fin: 1, cal: 1, fc: 1 };
  function shell() {
    root.innerHTML = '<div class="mt-nav sk-nav" role="group" aria-label="Trastienda">' + VIEWS.map(function (v) { return '<button type="button" class="ck-chip" data-sk="' + v[0] + '" aria-pressed="' + (S.view === v[0]) + '">' + ico(v[0]) + '<span>' + v[1] + '</span><em class="sk-n" data-n="' + v[0] + '" hidden></em></button>' + (SEP[v[0]] ? '<i class="sk-sep" aria-hidden="true"></i>' : ''); }).join('') + '</div><div id="skBody"></div>';
  }
  // Contadores en las pestañas: pedidos por hacer (Compras) y productos en riesgo (Inventario).
  function badges() {
    var buy = 0, risk = 0, ma = 0, mred = false, cn = 0, fp = 0;
    if (S.loaded && !noData()) { buy = reco().groups.length; risk = activeItems().filter(function (i) { var t = status(i); return t === 'critico' || t === 'reponer'; }).length; var M = mgn(), cp = cashPlan(8); ma = M.acts.length; mred = M.acts.some(function (x) { return x.st === 'bad'; }); cn = (cp.overdue > 0 ? 1 : 0) + (cp.hasBal && cp.minBal < 0 ? 1 : 0); }
    if (S.loaded) fp = (S.inv || []).filter(function (f) { return f.status === 'sin_entrada'; }).length;
    [['buy', buy, ''], ['fac', fp, 'is-red'], ['inv', risk, 'is-red'], ['mar', ma, mred ? 'is-red' : ''], ['fin', cn, 'is-red']].forEach(function (x) { var e = root.querySelector('[data-n="' + x[0] + '"]'); if (e) { e.hidden = !x[1]; e.textContent = x[1]; e.className = 'sk-n ' + x[2]; } });
  }
  function render() {
    var b = document.getElementById('skBody'); if (!b) return;
    S.dm = {}; S.pr = {}; S.rec = null; S.exp = null; S.mg = null;
    root.querySelectorAll('[data-sk]').forEach(function (c) { c.setAttribute('aria-pressed', String(c.dataset.sk === S.view)); });
    ({ panel: vPanel, inv: vInv, buy: vBuy, ent: vEnt, fac: vFac, mar: vMar, sup: vSup, cal: vCal, ag: vAg, rec: vRec, fc: vFc, fin: vFin })[S.view](b);
    badges();
  }
  function enter() {
    if (!document.getElementById('skBody')) shell();
    var b = document.getElementById('skBody'); if (b && !S.loaded) b.innerHTML = '<div class="sk-skel" aria-busy="true"><i></i><i></i><i></i><i></i></div>';
    return load().then(render).catch(function (e) { flash('No se ha podido cargar Trastienda: ' + (/relation|stock_/.test(e.message) ? 'falta ejecutar supabase/stock.sql.' : e.message), 'error'); if (b) b.innerHTML = '<p class="ad-empty">Trastienda aún no está activado en la base de datos.</p>'; });
  }
  A.openStock = function () { shell(); enter(); };
  root.addEventListener('click', function (e) { var c = e.target.closest('[data-sk]'); if (c) { S.view = c.dataset.sk; S.count = false; render(); } });

  function modal(html, onReady) { return A.ui.modal(html, onReady, { sheet: 'sk-sheet' }); }
  // Puntos que se mueven y segundos transcurridos mientras la IA lee: así se ve que no se ha colgado.
  var WAIT_HTML = '<p class="sk-wait" role="status"><span class="sk-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="sk-sec">Leyendo… 0 s</span></p>';
  function waitTick(root, label) {
    var t0 = Date.now(), el = root && root.querySelector ? root.querySelector('.sk-sec') : null; if (!el) return;
    var iv = setInterval(function () { if (!el.isConnected) { clearInterval(iv); return; } el.textContent = (label || 'Leyendo') + '… ' + Math.round((Date.now() - t0) / 1000) + ' s'; }, 1000);
  }
  // ── Ayuda tras un icono ⓘ ──
  // Los textos explicativos no se muestran: van dentro de un globito que se abre al pulsar el icono.
  // Cualquier <p class="st-help"> que se pinte (vista o ventana) se pliega solo junto al título anterior.
  var IC_I = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';
  function info(html, label) { return '<button type="button" class="st-i" data-tip="' + esc(html) + '" aria-label="' + esc(label || 'Más información') + '">' + IC_I + '</button>'; }
  function foldHelp(scope) {
    [].forEach.call(scope.querySelectorAll('.st-help'), function (p) {
      var host = null, n = p, k = 0;
      while (n && !host && k++ < 3) {
        n = n.previousElementSibling; if (!n) break;
        if (/^(H[1-4]|SUMMARY|LEGEND)$/.test(n.tagName)) host = n;
        else if (n.matches('.sk-head, .sk-guide-h')) host = n.querySelector('h1,h2,h3,h4');
        else if (n.matches('.ad-field, .sk-dow, .ad-grid, .ad-table-wrap, table')) break;
      }
      if (!host && p.parentNode && /^(DIV|DETAILS)$/.test(p.parentNode.tagName)) { var f = p.parentNode.firstElementChild; if (f && f !== p && /^(H[1-4]|SUMMARY)$/.test(f.tagName)) host = f; }
      var cur = host && host.querySelector('.st-i');
      if (cur) cur.setAttribute('data-tip', cur.getAttribute('data-tip') + '<br><br>' + p.innerHTML);
      else if (host) host.insertAdjacentHTML('beforeend', info(p.innerHTML));
      else { p.insertAdjacentHTML('afterend', '<div class="st-infoline">' + info(p.innerHTML) + '</div>'); }
      p.remove();
    });
  }
  new MutationObserver(function (ms) {
    ms.forEach(function (m) { [].forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1 && (n.matches('.st-help') || n.querySelector('.st-help'))) foldHelp(n.matches('.st-help') && n.parentNode ? n.parentNode : n); }); });
  }).observe(document.body, { childList: true, subtree: true });
  var pop = null;
  function popClose() { if (pop) { pop.remove(); pop = null; } }
  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('.st-i') : null;
    if (!t) { if (pop && !e.target.closest('.st-pop')) popClose(); return; }
    e.preventDefault(); e.stopPropagation();
    var same = pop && pop._src === t; popClose(); if (same) return;
    pop = document.createElement('div'); pop.className = 'st-pop'; pop.setAttribute('role', 'tooltip'); pop._src = t; pop.innerHTML = t.getAttribute('data-tip');
    document.body.appendChild(pop);
    var r = t.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8)) + 'px';
    pop.style.top = (r.bottom + 8 + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 8) : r.bottom + 8) + 'px';
  }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') popClose(); });
  window.addEventListener('scroll', popClose, true);
  // Ventana de confirmación propia (en lugar del confirm() del navegador). El texto debe venir ya escapado.
  function ask(msg, okLabel, danger) {
    return new Promise(function (res) {
      var m = document.createElement('div'); m.className = 'ad-modal'; m.setAttribute('role', 'alertdialog');
      m.innerHTML = '<div class="ad-sheet sk-sheet sk-ask"><p>' + msg + '</p><div class="sk-act"><button type="button" class="ad-btn' + (danger ? ' is-danger' : '') + '" data-y>' + (okLabel || 'Aceptar') + '</button><button type="button" class="ad-btn is-ghost" data-n>Cancelar</button></div></div>';
      document.body.appendChild(m);
      function end(v) { document.removeEventListener('keydown', key); m.remove(); res(v); }
      function key(e) { if (e.key === 'Escape') end(false); }
      document.addEventListener('keydown', key);
      m.addEventListener('click', function (e) { if (e.target === m || e.target.closest('[data-n]')) end(false); else if (e.target.closest('[data-y]')) end(true); });
      m.querySelector('[data-y]').focus();
    });
  }
  function btnC(attr, label, cls) { return can('stock_count') ? '<button type="button" class="ad-btn is-small ' + (cls || '') + '" ' + attr + '>' + label + '</button>' : ''; }
  function btn(attr, label, cls) { return can('stock_edit') ? '<button type="button" class="ad-btn is-small ' + (cls || '') + '" ' + attr + '>' + label + '</button>' : ''; }
  function reload(msg) { return load().then(function () { render(); if (msg) flash(msg, 'ok'); }); }
  function fail(e) { flash('No se ha podido guardar: ' + (e && e.message || e), 'error'); }
  function noData() { return !S.items.length && !S.sup.length; }
  function demoBar() {
    if (!can('stock_edit')) return '';
    if (S.items.some(function (i) { return i.demo; })) return '<p class="sk-demo">Estás viendo <b>datos de ejemplo</b> (proveedores, productos y ventas simuladas). <button type="button" class="ad-btn is-small is-ghost" data-act="clearDemo">Borrar datos de ejemplo</button></p>';
    return '';
  }
  // Guía de primeros pasos: se muestra mientras falte algo por configurar.
  function steps() {
    var withOffer = S.items.some(function (i) { return S.offers.some(function (o) { return o.item_id === i.id; }); });
    return [
      ['Trae tu carta de Ágora', 'Familias y productos que ya vendes, para saber qué se consume.', S.agP.length > 0, 'ag', 'Sincronizar'],
      ['Da de alta a tus proveedores', 'Días de pedido y reparto, hora límite, pago, mínimo y email.', S.sup.length > 0, 'sup', 'Proveedores'],
      ['Añade tus productos con precio', 'Stock, consumo estimado y qué proveedor lo vende y a cuánto.', S.items.length > 0 && withOffer, 'inv', 'Inventario'],
      ['Crea los escandallos', 'Ingredientes de cada plato o bebida, para descontar al vender.', S.recipes.length > 0, 'rec', 'Escandallos'],
      ['Crea el perfil de demanda con IA', 'Estacionalidad y días fuertes de cada producto, para prever bien aunque aún no haya ventas.', S.items.length > 0 && S.items.filter(function (i) { return i.active; }).every(function (i) { return Array.isArray(i.season); }), 'fc', 'Previsión'],
      ['Aprueba tu primer pedido', 'El motor propone; tú revisas y envías.', S.orders.length > 0, 'buy', 'Compras']
    ];
  }
  function checklist() {
    var st = steps(), done = st.filter(function (x) { return x[2]; }).length;
    if (done === st.length) return '';
    return '<div class="st-card sk-guide"><div class="sk-guide-h"><h3>Puesta en marcha</h3><span class="sk-tag sk-gry">' + done + ' de ' + st.length + '</span></div><div class="sk-prog"><i style="width:' + Math.round(done * 100 / st.length) + '%"></i></div><ol class="sk-steps">' +
      st.map(function (x, n) { return '<li class="' + (x[2] ? 'is-done' : '') + '"><span class="sk-dot">' + (x[2] ? '✓' : n + 1) + '</span><div><b>' + x[0] + '</b><small>' + x[1] + '</small></div>' + (x[2] ? '' : '<button type="button" class="ad-btn is-small is-ghost" data-sk="' + x[3] + '">' + x[4] + '</button>') + '</li>'; }).join('') + '</ol></div>';
  }
  function emptyState() {
    return checklist() + '<div class="st-card"><h3>¿Quieres probarlo antes?</h3><p class="ad-meta st-help">Carga datos de ejemplo (5 proveedores, 20 productos, 8 escandallos y 4 semanas de ventas simuladas) para ver cómo funciona el motor. Se borran con un clic y no tocan lo que crees tú.</p><div class="sk-act">' + btn('data-act="loadDemo"', 'Cargar datos de ejemplo') + btn('data-act="newItem"', '+ Producto', 'is-ghost') + btn('data-act="newSup"', '+ Proveedor', 'is-ghost') + '</div></div>';
  }
  function kpi(l, v, sub, cls, go) { var inner = '<span>' + l + '</span><b>' + v + '</b><small>' + (sub || '') + '</small>'; return go ? '<button type="button" class="st-kpi is-link ' + (cls || '') + '" data-sk="' + go + '">' + inner + '</button>' : '<div class="st-kpi ' + (cls || '') + '">' + inner + '</div>'; }
  function tag(st) { var s = STL[st]; return '<span class="sk-tag ' + s[1] + '">' + s[0] + '</span>'; }
  // Barra de cobertura: cuántos días aguanta el stock (verde > 5, ámbar 2-5, rojo < 2).
  function covBar(i) {
    if (!hasDemand(i)) return '<span class="ad-meta">sin consumo</span>';
    var c = coverage(i), cls = c < 2 ? 'sk-red' : c < 5 ? 'sk-amb' : 'sk-grn', pct = c === Infinity ? 100 : Math.max(4, Math.min(100, c / 14 * 100));
    return '<div class="sk-cov"><div class="sk-bar2"><i class="' + cls + '" style="width:' + pct.toFixed(0) + '%"></i></div><span>' + (c === Infinity ? '+' + HORIZON + ' días' : dias(c)) + '</span></div>';
  }
  // Hora límite de un pedido que hay que hacer hoy.
  function deadline(g) {
    if (g.order !== today()) return null;
    var c = +g.sup.cutoff_min; if (!c) return { txt: 'hoy', cls: '' };
    var left = c - nowMin(); if (left <= 0) return { txt: 'hoy · la hora límite (' + mins(c) + ') ya ha pasado', cls: 'sk-red' };
    return { txt: 'hoy antes de las ' + mins(c) + ' · quedan ' + (left >= 60 ? Math.floor(left / 60) + ' h ' : '') + (left % 60) + ' min', cls: left < 60 ? 'sk-amb' : '' };
  }
  function phoneWa(ph) { var d = String(ph || '').replace(/[^\d]/g, ''); if (d.length === 9) d = '34' + d; return d.length >= 11 ? d : ''; }
  function waLink(sup, text) { var n = phoneWa(sup && sup.phone); return n ? '<a class="ad-btn is-small is-ghost" target="_blank" rel="noopener" href="https://wa.me/' + n + '?text=' + encodeURIComponent(text) + '">WhatsApp</a>' : ''; }
  function csv(name, rows) {
    var t = '﻿' + rows.map(function (r) { return r.map(function (c) { c = String(c == null ? '' : c); return /[;"\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(';'); }).join('\r\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/csv;charset=utf-8' })); a.download = name + '-' + today() + '.csv'; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ── Panel ──
  function vPanel(b) {
    if (noData()) { b.innerHTML = emptyState(); return; }
    var items = activeItems(), val = items.reduce(function (n, i) { return n + Math.max(0, +i.stock) * +i.cost; }, 0);
    var R = reco(), buy = R.groups.reduce(function (n, g) { return n + g.total; }, 0), td = today();
    var crit = items.filter(function (i) { return status(i) === 'critico'; });
    var wd = items.filter(hasDemand), safe7 = wd.filter(function (i) { var p = project(i); return p.end.slice(0, 7).every(function (x) { return x >= -1e-9; }); }).length;
    var risk = items.filter(function (i) { var s = status(i); return s === 'critico' || s === 'reponer' || s === 'bajo'; }).sort(function (a, b2) { return coverage(a) - coverage(b2); }).slice(0, 8);
    var open = S.orders.filter(function (o) { return o.status === 'aprobado' || o.status === 'enviado'; }).sort(function (a, b2) { return String(a.expected_on || '9').localeCompare(String(b2.expected_on || '9')); });
    var warn = [];
    R.noOffer.forEach(function (i) { warn.push('«' + esc(i.name) + '» se agota en menos de 7 días y no tiene proveedor con precio.'); });
    S.sup.filter(function (s) { return s.active && !s.email && !s.phone; }).forEach(function (s) { warn.push('«' + esc(s.name) + '» no tiene email ni teléfono.'); });
    S.recipes.filter(function (r) { return r.active; }).forEach(function (r) { var ls = S.lines.filter(function (l) { return l.recipe_id === r.id; }); if (!ls.length) warn.push('El escandallo «' + esc(r.name) + '» no tiene ingredientes.'); else if (ls.some(function (l) { var it = byId(S.items, l.item_id); return it && !+it.cost; })) warn.push('El escandallo «' + esc(r.name) + '» tiene ingredientes sin coste (se calcula con la primera entrada).'); });
    // Qué hay que hacer hoy
    var todo = [];
    R.groups.filter(function (g) { return g.order === td; }).forEach(function (g) {
      var d = deadline(g);
      todo.push('<div class="sk-todo ' + (g.urgent || (d && d.cls === 'sk-red') ? 'is-red' : d && d.cls ? 'is-amb' : '') + '"><div class="sk-todo-t"><b>Pedir a ' + esc(g.sup.name) + '</b><span>' + g.lines.length + ' ' + (g.lines.length === 1 ? 'línea' : 'líneas') + ' · ' + eur(g.total) + ' · llega ' + fmtD(g.deliver) + (g.urgent ? ' · <b>urgente</b>' : '') + '</span><small>' + (d ? d.txt : '') + '</small></div><button type="button" class="ad-btn is-small" data-sk="buy">Revisar pedido</button></div>');
    });
    open.filter(function (o) { return o.expected_on && o.expected_on <= td; }).forEach(function (o) {
      var sp = byId(S.sup, o.supplier_id), late = o.expected_on < td;
      todo.push('<div class="sk-todo ' + (late ? 'is-red' : 'is-grn') + '"><div class="sk-todo-t"><b>' + (late ? 'Retrasado: ' : 'Llega hoy: ') + esc(sp ? sp.name : '—') + '</b><span>' + eur(o.total_cents) + ' · esperado ' + fmtD(o.expected_on) + '</span><small>' + (late ? 'Revisa con el proveedor.' : 'Cuando llegue, escanea el albarán: se comprueba contra el pedido.') + '</small></div>' + btn('data-act="scanFor" data-id="' + o.id + '"', 'Escanear albarán') + '</div>');
    });
    var ex = expiry();
    if (ex.expired.length) {
      var exv = ex.expired.reduce(function (n, e) { return n + e.value; }, 0);
      todo.unshift('<div class="sk-todo is-red"><div class="sk-todo-t"><b>Caducado: ' + ex.expired.length + (ex.expired.length === 1 ? ' producto' : ' productos') + ' · ' + eurN(exv) + '</b><span>' + ex.expired.slice(0, 5).map(function (e) { return esc(e.it.name) + ' ' + num(e.qty, 2) + ' ' + unit(e.it) + ' (' + fmtD(e.on) + ')'; }).join(' · ') + (ex.expired.length > 5 ? ' · y ' + (ex.expired.length - 5) + ' más' : '') + '</span><small>Retíralo y regístralo en una ficha de merma: se descuenta del stock y se avisa a ' + COUNT_TO + '.</small></div>' + btnC('data-act="wasteExpired"', 'Ficha de merma') + '</div>');
    }
    if (ex.soon.length) {
      todo.push('<div class="sk-todo is-amb"><div class="sk-todo-t"><b>Caduca pronto: ' + ex.soon.length + (ex.soon.length === 1 ? ' producto' : ' productos') + '</b><span>' + ex.soon.slice(0, 6).map(function (e) { return esc(e.it.name) + ' ' + num(e.qty, 2) + ' ' + unit(e.it) + ' (' + (e.on === td ? 'hoy' : relDay(e.on)) + ')'; }).join(' · ') + (ex.soon.length > 6 ? ' · y ' + (ex.soon.length - 6) + ' más' : '') + '</span><small>Dales salida primero o prepara la merma.</small></div><button type="button" class="ad-btn is-small is-ghost" data-sk="inv">Ver inventario</button></div>');
    }
    var M = mgn(), CP = cashPlan(8), riseUp = M.rises.filter(function (r) { return r.p > 0; });
    if (CP.hasBal && CP.minBal < 0) todo.unshift('<div class="sk-todo is-red"><div class="sk-todo-t"><b>Caja: te quedas sin saldo ' + minWhen(CP) + '</b><span>Punto más bajo previsto: ' + eurN(CP.minBal / 100) + '.</span><small>Revisa pagos y pedidos antes de aprobar más compras.</small></div><button type="button" class="ad-btn is-small" data-sk="fin">Ver caja</button></div>');
    if (CP.overdue > 0) todo.push('<div class="sk-todo is-red"><div class="sk-todo-t"><b>Pagos vencidos: ' + eur(CP.overdue) + '</b><span>Pedidos recibidos cuyo vencimiento ya pasó.</span><small>Sube el extracto del banco para comprobar cuáles ya se pagaron.</small></div><button type="button" class="ad-btn is-small is-ghost" data-sk="fin">Ver pagos</button></div>');
    if (M.acts.length) todo.push('<div class="sk-todo ' + (M.acts.some(function (x) { return x.st === 'bad'; }) ? 'is-red' : 'is-amb') + '"><div class="sk-todo-t"><b>Revisa ' + M.acts.length + (M.acts.length === 1 ? ' precio' : ' precios') + ' en Ágora</b><span>' + M.acts.slice(0, 3).map(function (x) { return esc(x.name) + ' ' + eur(x.price) + ' → ' + eur(x.act); }).join(' · ') + (M.acts.length > 3 ? ' · y ' + (M.acts.length - 3) + ' más' : '') + '</span><small>El margen está por debajo del objetivo o ha caído por subidas de proveedores.</small></div><button type="button" class="ad-btn is-small is-ghost" data-sk="mar">Ver márgenes</button></div>');
    else if (riseUp.length) todo.push('<div class="sk-todo is-amb"><div class="sk-todo-t"><b>Proveedores: ' + riseUp.length + (riseUp.length === 1 ? ' subida de precio' : ' subidas de precio') + '</b><span>' + riseUp.slice(0, 3).map(function (r) { return esc(r.it.name) + ' +' + num(r.p, 0) + ' %'; }).join(' · ') + '</span><small>De momento los márgenes aguantan.</small></div><button type="button" class="ad-btn is-small is-ghost" data-sk="mar">Ver detalle</button></div>');
    var later = R.groups.filter(function (g) { return g.order !== td; });
    var soon = closuresSoon(7), clos = '';
    if (soon.length) clos = '<div class="sk-closed"><div><b>Cierres en los próximos días</b><ul>' + soon.slice(0, 5).map(function (c) { return '<li>' + (c.starts_on <= td ? 'Hasta ' + fmtD(c.ends_on) : relDay(c.starts_on) + (c.ends_on !== c.starts_on ? ' → ' + fmtD(c.ends_on) : '')) + ' · ' + cloWho(c) + (c.reason ? ' · ' + esc(c.reason) : '') + '</li>'; }).join('') + '</ul></div><button type="button" class="ad-btn is-small is-ghost" data-sk="cal">Ver calendario</button></div>';
    else if (can('stock_edit') && !S.clos.some(function (c) { return !c.supplier_id; })) clos = '<div class="sk-closed is-hint"><div><b>Festivos sin cargar</b><span>Carga los festivos nacionales para que los pedidos no caigan en días sin reparto.</span></div>' + btn('data-act="seedHol"', 'Cargar festivos', 'is-ghost') + '</div>';
    b.innerHTML = demoBar() + checklist() + clos +
      '<div class="sk-hoy"><h2 class="ad-sub">' + (todo.length ? 'Hoy toca' : 'Hoy') + ' <span class="ad-meta">· ' + fmtD(td) + '</span></h2>' + (todo.length ? '<div class="sk-todos">' + todo.join('') + '</div>' : '<div class="sk-todo is-grn"><div class="sk-todo-t"><b>Nada urgente hoy</b><span>No hay pedidos que hacer ni entregas pendientes.</span>' + (later.length ? '<small>Próximo pedido: ' + esc(later[0].sup.name) + ' el ' + fmtD(later[0].order) + '.</small>' : '') + '</div></div>') + '</div>' +
      '<div class="st-kpis sk-kpis">' + kpi('Valor del inventario', eur(Math.round(val * 100)), items.length + ' productos', '', 'inv') + kpi('Compra recomendada', eur(buy), R.groups.length + ' pedido' + (R.groups.length === 1 ? '' : 's'), R.groups.length ? 'sk-k-amb' : '', 'buy') +
      kpi('Productos críticos', String(crit.length), 'se agotan en menos de 2 días', crit.length ? 'sk-k-red' : 'sk-k-grn', 'inv') + kpi('Disponibilidad prevista', wd.length ? num(safe7 * 100 / wd.length, 1) + ' %' : '—', 'sin rotura en 7 días', wd.length && safe7 === wd.length ? 'sk-k-grn' : '', 'fc') + '</div>' + moneyCards() +
      '<div class="st-grid"><div class="st-card"><h3>Productos con riesgo</h3>' + (risk.length ? '<table class="ad-table sk-t2"><tbody>' + risk.map(function (i) { return '<tr><td><b>' + esc(i.name) + '</b><br><span class="ad-meta">' + num(+i.stock) + ' ' + unit(i) + '</span> ' + tag(status(i)) + '</td><td>' + covBar(i) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="ad-meta">Nada en riesgo con la previsión actual.</p>') + '</div>' +
      '<div class="st-card"><h3>Pedidos recomendados</h3>' + (R.groups.length ? R.groups.map(function (g) { return '<div class="sk-row"><div><b>' + esc(g.sup.name) + '</b><br><span class="ad-meta">' + g.lines.length + ' ' + (g.lines.length === 1 ? 'línea' : 'líneas') + ' · llega ' + fmtD(g.deliver) + (g.urgent ? ' · <b>urgente</b>' : '') + (g.minOk ? '' : ' · no alcanza el mínimo') + '</span></div><b class="nowrap">' + eur(g.total) + '</b></div>'; }).join('') + '<button type="button" class="ad-btn is-small" data-sk="buy">Revisar y aprobar</button>' : '<p class="ad-meta">No hace falta pedir nada ahora.</p>') +
      (R.deferred.length ? '<p class="ad-meta" style="margin-top:0.7rem">Pospuestos para agrupar (sin riesgo): ' + R.deferred.map(function (d) { return esc(d.it.name) + (d.on ? ' → ' + fmtD(d.on) : ''); }).join(', ') + '.</p>' : '') + '</div></div>' +
      '<div class="st-grid"><div class="st-card"><h3>Pedidos por recibir</h3>' + (open.length ? '<table class="ad-table sk-t2"><tbody>' + open.map(function (o) { var sp = byId(S.sup, o.supplier_id); return '<tr><td><b>' + esc(sp ? sp.name : '—') + '</b><br><span class="ad-meta">' + ST[o.status] + '</span></td><td class="nowrap">' + (o.expected_on ? fmtD(o.expected_on) + (o.expected_on < td ? ' <span class="sk-tag sk-red">retrasado</span>' : '') : '—') + '</td><td class="nowrap">' + eur(o.total_cents) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="ad-meta">No hay pedidos pendientes de recibir.</p>') + '</div>' +
      '<div class="st-card"><h3>Avisos</h3>' + (warn.length ? '<ul class="sk-list">' + warn.slice(0, 8).map(function (w) { return '<li>' + w + '</li>'; }).join('') + '</ul>' + (warn.length > 8 ? '<p class="ad-meta">y ' + (warn.length - 8) + ' más…</p>' : '') : '<p class="ad-meta">Todo en orden.</p>') + '</div></div>';
  }

  // Tarjetas de «Hoy»: cómo van los márgenes y la caja de un vistazo.
  function moneyCards() {
    var M = mgn(), P = cashPlan(8), mc, cc;
    if (M.rows.length) {
      var tgt = mgSet('target_margin', 70);
      mc = '<div class="st-card"><div class="sk-guide-h"><h3>Márgenes</h3><button type="button" class="ad-btn is-small is-ghost" data-sk="mar">Ver márgenes</button></div><div class="hy-big"><b class="' + (M.avg * 100 >= tgt ? 'mg-up' : 'mg-dn') + '">' + pct1(M.avg) + '</b><span>margen medio · objetivo ' + num(tgt, 0) + ' %</span></div>' +
        (M.acts.length ? M.acts.slice(0, 3).map(function (x) { return '<div class="sk-row"><div><b>' + esc(x.name) + '</b><br><span class="ad-meta">margen ' + pct1(x.m) + (x.falling ? ' · ▼ ' + num(x.drop, 1) + ' pts' : '') + '</span></div><span class="nowrap">' + eur(x.price) + ' → <b>' + eur(x.act) + '</b></span></div>'; }).join('') : '<p class="ad-meta">Todos los precios con escandallo cumplen el objetivo.</p>') + '</div>';
    } else {
      mc = '<div class="st-card"><div class="sk-guide-h"><h3>Márgenes</h3><button type="button" class="ad-btn is-small is-ghost" data-sk="mar">Empezar</button></div><p class="ad-meta st-help">Crea los escandallos de lo que vendes y verás el margen de cada producto, qué precios subir en Ágora y cuándo una subida de proveedor te come el margen.</p></div>';
    }
        cc = '<div class="st-card"><div class="sk-guide-h"><h3>Caja</h3><button type="button" class="ad-btn is-small is-ghost" data-sk="fin">Ver caja</button></div>' +
      (P.hasBal ? '<div class="hy-big"><b class="' + (P.minBal < 0 ? 'mg-dn' : '') + '">' + eurN(P.bal0 / 100) + '</b><span>saldo hoy · mínimo previsto ' + eurN(P.minBal / 100) + (P.minWk ? ' (sem. ' + fmtD(P.minWk.a) + ')' : '') + '</span></div>' : '<p class="ad-meta">Indica el saldo del banco y las ventas diarias estimadas para ver cuánta caja te queda cada semana.</p>') +
      cashChart(P) + '<p class="ad-meta">Pagos a proveedores en 7 días: <b>' + eur(P.next7) + '</b>' + (P.overdue ? ' · vencidos ' + eur(P.overdue) : '') + '</p></div>';
    return '<div class="st-grid">' + mc + cc + '</div>';
  }

  // ── Inventario ──
  function wasteSheets() {
    if (!(S.sheets || []).length) return '';
    var rows = S.sheets.slice(0, 15).map(function (h) {
      var ls = (S.sheetLines || []).filter(function (m) { return m.sheet_id === h.id; }), val = ls.reduce(function (n, m) { return n + Math.abs(m.qty) * (m.stock_items ? +m.stock_items.cost : 0); }, 0);
      return '<tr><td class="nowrap"><b>' + wno(h) + '</b><br><span class="ad-meta">' + fmtD(String(h.created_at).slice(0, 10)) + ' · ' + esc(String(h.created_by || '').split('@')[0]) + '</span></td><td>' + (WR[h.reason] || h.reason) + (h.note ? '<br><span class="ad-meta">' + esc(h.note) + '</span>' : '') + '</td><td class="ad-meta">' + ls.map(function (m) { var it = m.stock_items || {}, u = m.input_unit && m.input_unit !== it.unit ? m.input_unit : it.unit; return esc(it.name || '') + ' · ' + num(m.input_unit && m.input_qty ? Math.abs(m.input_qty) : Math.abs(m.qty), 3) + ' ' + (UN[u] || ''); }).join('<br>') + '</td><td class="nowrap">−' + eurN(val) + '</td><td>' + ('notified_at' in h ? (h.notified_at ? '<span class="sk-tag sk-grn" title="Avisado a ' + COUNT_TO + '">avisado</span>' : '<span class="sk-tag sk-amb">sin avisar</span>') : '') + '</td></tr>';
    }).join('');
    return '<details class="st-card"><summary>Fichas de merma (' + S.sheets.length + ')</summary>' + pendingNotice() + '<table class="ad-table"><tbody>' + rows + '</tbody></table></details>';
  }
  function vInv(b) {
    if (noData()) { b.innerHTML = emptyState(); return; }
    var q = S.q.toLowerCase(), inSup = {}; if (S.fsup) S.offers.forEach(function (o) { if (o.supplier_id === S.fsup && o.active) inSup[o.item_id] = true; });
    var list = S.items.filter(function (i) {
      return (!q || (i.name + ' ' + i.category).toLowerCase().indexOf(q) !== -1) && (!S.loc || inLoc(i, S.loc)) && (!S.risk || ['critico', 'reponer', 'bajo'].indexOf(status(i)) !== -1) &&
        (!S.cat || i.category === S.cat) && (!S.stf || (S.stf === 'con' ? +i.stock > 0 : !(+i.stock > 0))) && (!S.sst || status(i) === S.sst) && (!S.fsup || inSup[i.id]);
    });
    // Orden: el elegido (también pinchando las cabeceras Producto, Stock, Cobertura y Valor); si no, por riesgo cuando «En riesgo» está activo, y si no, como vienen.
    var sk = S.sort || (S.risk ? 'cover' : ''), sd = /_desc$/.test(sk) ? -1 : 1, base = sk.replace(/_desc$/, ''), cmpN = function (x, y) { return x === y ? 0 : x - y; };
    var key = { name: function (i) { return i.name.toLowerCase(); }, cat: function (i) { return (i.category || '').toLowerCase() + '|' + i.name.toLowerCase(); }, stock: function (i) { return +i.stock; }, value: function (i) { return Math.max(0, +i.stock) * +i.cost; }, cover: function (i) { return coverage(i); } }[base];
    if (key) list.sort(function (a, b2) { var x = key(a), y = key(b2); return sd * (typeof x === 'string' ? (x < y ? -1 : x > y ? 1 : 0) : cmpN(x, y)); });
    var cats = []; S.items.forEach(function (i) { if (i.category && cats.indexOf(i.category) < 0) cats.push(i.category); }); cats.sort(function (x, y) { return x.localeCompare(y, 'es'); });
    var hasF = !!(S.q || S.loc || S.risk || S.cat || S.stf || S.sst || S.fsup);
    var th = function (k, label) { var on = base === k, arrow = on ? (sd === 1 ? ' ▲' : ' ▼') : ''; return '<th><button type="button" class="sk-th' + (on ? ' is-on' : '') + '" data-act="sortBy" data-k="' + k + '" title="Ordenar por ' + label.toLowerCase() + '">' + label + arrow + '</button></th>'; };
    var tot = list.reduce(function (n, i) { return n + Math.max(0, +i.stock) * +i.cost; }, 0);
    var nr = activeItems().filter(function (i) { return ['critico', 'reponer', 'bajo'].indexOf(status(i)) !== -1; }).length;
    b.innerHTML = demoBar() + '<div class="ad-bar sk-bar"><input type="search" id="skQ" placeholder="Buscar producto o categoría" value="' + esc(S.q) + '"><select id="skLoc" aria-label="Filtrar por ubicación"><option value="">Todas las ubicaciones</option>' + Object.keys(LOC).map(function (k) { return '<option value="' + k + '"' + (S.loc === k ? ' selected' : '') + '>' + LOC[k] + '</option>'; }).join('') + '</select>' +
      '<label class="sk-pill' + (S.risk ? ' is-on' : '') + '"><input type="checkbox" id="skRisk"' + (S.risk ? ' checked' : '') + '> En riesgo' + (nr ? ' <b>' + nr + '</b>' : '') + '</label>' +
      '<select id="skCat" aria-label="Categoría"><option value="">Todas las categorías</option>' + cats.map(function (c) { return '<option value="' + esc(c) + '"' + (S.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
      '<select id="skStf" aria-label="Stock"><option value="">Con y sin stock</option><option value="con"' + (S.stf === 'con' ? ' selected' : '') + '>Solo con stock</option><option value="sin"' + (S.stf === 'sin' ? ' selected' : '') + '>Solo sin stock</option></select>' +
      '<select id="skSst" aria-label="Estado"><option value="">Todos los estados</option>' + Object.keys(STL).map(function (k) { return '<option value="' + k + '"' + (S.sst === k ? ' selected' : '') + '>' + STL[k][0] + '</option>'; }).join('') + '</select>' +
      '<select id="skSup" aria-label="Proveedor"><option value="">Todos los proveedores</option>' + S.sup.filter(function (x) { return x.active; }).sort(function (x, y) { return x.name.localeCompare(y.name, 'es'); }).map(function (x) { return '<option value="' + x.id + '"' + (S.fsup === x.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select>' +
      '<select id="skSort" aria-label="Ordenar por"><option value="">Ordenar: como vienen</option><option value="stock_desc"' + (sk === 'stock_desc' ? ' selected' : '') + '>Más stock primero</option><option value="stock"' + (sk === 'stock' ? ' selected' : '') + '>Menos stock primero</option><option value="value_desc"' + (sk === 'value_desc' ? ' selected' : '') + '>Más valor primero</option><option value="cover"' + (sk === 'cover' ? ' selected' : '') + '>Menos cobertura primero</option><option value="name"' + (sk === 'name' ? ' selected' : '') + '>Nombre A–Z</option><option value="cat"' + (sk === 'cat' ? ' selected' : '') + '>Categoría</option></select>' +
      '<span class="sk-sp"></span>' + (S.count ? '<button type="button" class="ad-btn is-small" data-act="saveCount">Guardar recuento</button><button type="button" class="ad-btn is-small is-ghost" data-act="cancelCount">Cancelar</button>' : btnC('data-act="startCount"', 'Recuento', 'is-ghost') + btnC('data-act="waste"', 'Ficha de merma', 'is-ghost') + btnC('data-act="move"', 'Entrada / ajuste', 'is-ghost') + '<button type="button" class="ad-btn is-small is-ghost" data-act="csvInv">Exportar CSV</button>' + btn('data-act="newItem"', '+ Producto')) + '</div>' +
      (!can('stock_count') && can('stock_edit') ? '<p class="sk-note">Los recuentos, mermas y ajustes de stock requieren un permiso propio («Recuento y ajustes»). Pídeselo a quien administra el equipo.</p>' : '') +
      (S.count ? '<p class="sk-note">Escribe lo que hay <b>de verdad</b> en cada producto (deja en blanco lo que no hayas contado). La diferencia con el stock teórico se guarda como ajuste y <b>se avisa por email a ' + COUNT_TO + '</b> con quién lo ha hecho y cuánto vale la diferencia.</p>' : '') +
      (list.length ? '<div class="ad-table-wrap"><table class="ad-table sk-rt sk-inv"><thead><tr>' + th('name', 'Producto') + th('stock', 'Stock') + th('cover', 'Cobertura') + '<th>Mínimo</th>' + th('value', 'Valor') + '<th>Estado</th><th></th></tr></thead><tbody>' +
      list.map(function (i) {
        var st = status(i);
        return '<tr class="sk-st-' + st + (i.active ? '' : ' is-cancelled') + '"><td data-l="Producto"><button type="button" class="sk-plink" data-act="prod" data-id="' + i.id + '" title="Ver ficha: previsión, consumo y artículos"><b>' + esc(i.name) + '</b></button><br><span class="ad-meta">' + esc(i.category) + (i.category ? ' · ' : '') + LOC[i.location] + '</span></td><td data-l="Stock" class="nowrap">' + (S.count ? '<input type="number" step="any" min="0" class="sk-in" data-count="' + i.id + '" placeholder="' + num(+i.stock) + '"> ' + (altU(i) ? '<select class="sk-cu" data-cu="' + i.id + '">' + unitOpts(i) + '</select>' : unit(i)) : '<b>' + num(+i.stock) + '</b> ' + unit(i)) + '</td>' +
          '<td data-l="Cobertura">' + covBar(i) + '</td><td data-l="Mínimo">' + num(+i.safety) + ' ' + unit(i) + '</td><td data-l="Valor" class="nowrap">' + eurN(Math.max(0, +i.stock) * +i.cost) + (curCost(i) ? '<br><span class="ad-meta" title="Precio de compra actual (la tarifa activa más barata)">' + eurN(curCost(i)) + '/' + unit(i) + '</span>' : '') + '</td><td data-l="Estado">' + tag(st) + (expiry().byItem[i.id] === 'expired' ? ' <span class="sk-tag sk-red">caducado</span>' : expiry().byItem[i.id] === 'soon' ? ' <span class="sk-tag sk-amb">caduca pronto</span>' : '') + '</td><td class="nowrap sk-end">' + btn('data-act="editItem" data-id="' + i.id + '"', 'Editar', 'is-ghost') + '</td></tr>';
      }).join('') + '</tbody></table></div><p class="ad-meta">' + list.length + ' productos · valor ' + eurN(tot) + '</p>' : '<div class="sk-none"><b>' + (hasF ? 'Ningún producto coincide con el filtro.' : 'Aún no hay productos.') + '</b>' + (hasF ? '<button type="button" class="ad-btn is-small is-ghost" data-act="clearFilters">Quitar filtros</button>' : btn('data-act="newItem"', '+ Producto')) + '</div>') +
      wasteSheets() + (S.moves.length ? '<details class="st-card"><summary>Últimos ajustes y recuentos</summary>' + (S.sheets && S.sheets.length ? '' : pendingNotice()) + '<table class="ad-table"><tbody>' + S.moves.filter(function (m) { return !m.sheet_id; }).slice(0, 20).map(function (m) { return '<tr><td class="nowrap">' + fmtD(m.moved_at.slice(0, 10)) + '</td><td>' + esc(m.stock_items ? m.stock_items.name : '') + '</td><td>' + (MV[m.kind] || m.kind) + '</td><td class="nowrap">' + (m.qty > 0 ? '+' : '') + num(+m.qty) + ' ' + esc(m.stock_items ? UN[m.stock_items.unit] : '') + (m.stock_items && +m.stock_items.cost ? '<br><span class="ad-meta">' + (m.qty > 0 ? '+' : '−') + eurN(Math.abs(m.qty * m.stock_items.cost)) + '</span>' : '') + '</td><td class="ad-meta">' + esc(String(m.created_by || '').split('@')[0]) + (m.note ? ' · ' + esc(m.note) : '') + '</td><td>' + ('notified_at' in m ? (m.notified_at ? '<span class="sk-tag sk-grn" title="Avisado a ' + COUNT_TO + '">avisado</span>' : '<span class="sk-tag sk-amb">sin avisar</span>') : '') + '</td></tr>'; }).join('') + '</tbody></table></details>' : '');
  }
  root.addEventListener('input', function (e) { if (e.target.id === 'skQ') { S.q = e.target.value; var pos = e.target.selectionStart; vInv(document.getElementById('skBody')); var q = document.getElementById('skQ'); q.focus(); q.setSelectionRange(pos, pos); } });
  root.addEventListener('change', function (e) {
    if (e.target.id === 'skLoc') { S.loc = e.target.value; render(); }
    if (e.target.id === 'skRisk') { S.risk = e.target.checked; render(); }
    if (e.target.id === 'skCat') { S.cat = e.target.value; render(); }
    if (e.target.id === 'skStf') { S.stf = e.target.value; render(); }
    if (e.target.id === 'skSst') { S.sst = e.target.value; render(); }
    if (e.target.id === 'skSup') { S.fsup = e.target.value; render(); }
    if (e.target.id === 'skSort') { S.sort = e.target.value; render(); }
    if (e.target.id === 'fcSel') { S.fcSel = e.target.value; render(); }
    if (e.target.dataset && e.target.dataset.pk) { var k = e.target.dataset.pk, v = parseFloat(e.target.value); if (v > 0) S.edit[k] = v; render(); }
  });

  // ── Compras: recomendaciones, pedidos y recepciones ──
  function vBuy(b) {
    if (noData()) { b.innerHTML = emptyState(); return; }
    var R = reco();
    var late = S.orders.filter(function (o) { return (o.status === 'aprobado' || o.status === 'enviado') && o.expected_on && o.expected_on < today(); });
    var lateBox = late.length ? '<div class="sk-expire is-top"><b>Hay pedidos que ya deberían haber llegado y no están recibidos:</b> ' + late.map(function (o) { var sp = byId(S.sup, o.supplier_id); return esc(sp ? sp.name : 'proveedor') + ' (' + fmtD(o.expected_on) + ')'; }).join(', ') + '. La previsión los cuenta como si llegaran hoy. Recíbelos abajo, en Pedidos, o cancélalos.</div>' : '';
    b.innerHTML = demoBar() + lateBox + '<div class="sk-head"><div><h2 class="ad-sub">Pedidos recomendados</h2><p class="ad-meta st-help">El motor elige a quién pedir cada cosa para que llegue a tiempo al menor coste real (precio, plazo de pago, fiabilidad y mínimo). Cambia cantidades si quieres y aprueba.</p></div></div>' +
      (R.groups.length ? R.groups.map(function (g, gi) {
        var d = deadline(g), minPct = +g.sup.min_order_cents ? Math.min(100, Math.round(g.total * 100 / g.sup.min_order_cents)) : 100;
        return '<section class="st-card sk-po' + (g.urgent ? ' is-urgent' : '') + '"><header class="sk-po-h"><div><h3>' + esc(g.sup.name) + (g.urgent ? ' <span class="sk-tag sk-red">urgente</span>' : '') + '</h3>' +
          '<div class="sk-chips"><span class="sk-chip">Llega <b>' + fmtD(g.deliver) + '</b></span><span class="sk-chip ' + (d ? d.cls : '') + '">Pedir ' + (d ? d.txt : 'el <b>' + fmtD(g.order) + '</b>' + (g.sup.cutoff_min ? ' antes de las ' + mins(g.sup.cutoff_min) : '')) + '</span><span class="sk-chip">' + (+g.sup.payment_days ? 'Pago a ' + g.sup.payment_days + ' días · vence ' + fmtD(g.due) : 'Pago al contado') + '</span><span class="sk-chip">Fiabilidad ' + num(supRel(g.sup) * 100, 0) + ' %</span>' +
          (g.lines[0].next ? '<span class="sk-chip">Siguiente: pedir el ' + fmtD(g.lines[0].next.order) + ', llega el ' + fmtD(g.lines[0].next.deliver) + '</span>' : '') + '</div></div>' +
          '<div class="sk-po-t"><b>' + eur(g.total) + '</b>' + (+g.sup.payment_days ? '<small>valor actual ' + eurN(g.pv / 100) + '</small>' : '') + '</div></header>' +
          (function () { var bad = g.lines.filter(function (l) { var x = lineInfo(l).sr; return x && x.heavy; }), lost = bad.reduce(function (n, l) { return n + lineInfo(l).lost; }, 0); return bad.length ? '<div class="sk-expire is-top"><b>' + bad.length + ' producto' + (bad.length === 1 ? ' de este pedido caducaría' : 's de este pedido caducarían') + ' en su mayor parte</b> (≈ ' + eur(lost) + ' tirados). Revisa las líneas marcadas.</div>' : ''; })() +
          (+g.sup.min_order_cents ? '<div class="sk-min ' + (g.minOk ? 'is-ok' : 'is-no') + '"><div class="sk-prog"><i style="width:' + minPct + '%"></i></div><span>' + (g.minOk ? 'Cumple el mínimo de ' + eur(g.sup.min_order_cents) : 'Faltan ' + eur(g.sup.min_order_cents - g.total) + ' para el mínimo de ' + eur(g.sup.min_order_cents)) + '</span></div>' : '') +
          '<div class="sk-lns">' + g.lines.map(function (l) {
            var key = l.item.id + '|' + l.sup.id, inf = lineInfo(l), u = unit(l.item);
            var chips = (inf.cv ? '<span class="sk-chip' + (+l.item.shelf_life_days && inf.cv.days > +l.item.shelf_life_days + 0.5 ? ' sk-amb' : '') + '">Cubre ' + (inf.cv.open ? '+' + dias(inf.cv.days) : dias(inf.cv.days)) + (inf.cv.open ? '' : ' · hasta ' + fmtD(inf.cv.until)) + '</span>' : '') + (+l.item.shelf_life_days ? '<span class="sk-chip">Dura ' + l.item.shelf_life_days + ' día' + (+l.item.shelf_life_days === 1 ? '' : 's') + (l.item.shelf_ai ? ' (IA)' : '') + '</span>' : '<span class="sk-chip sk-gry">Sin vida útil</span>');
            var warnL = inf.sr && inf.sr.bad && !inf.sr.heavy ? '<small class="sk-why">Sobrarán unas ' + num(inf.sr.waste) + ' ' + u + ' (≈ ' + eur(inf.lost) + ') porque el envase no se parte.</small>'
              : inf.sr && inf.sr.heavy ? '<div class="sk-expire"><b>Caducaría antes de usarse:</b> con la demanda prevista solo se gastan ' + num(inf.sr.usable) + ' ' + u + ' de los ' + num(inf.qty) + ' ' + u + ' en ' + inf.sr.life + ' día' + (inf.sr.life === 1 ? '' : 's') + '; unas ' + num(inf.sr.waste) + ' ' + u + ' (≈ ' + eur(inf.lost) + ') se perderían.' + (inf.fit ? ' <button type="button" class="ad-btn is-small" data-act="fitShelf" data-key="' + key + '" data-n="' + inf.fit + '">Ajustar a ' + inf.fit + ' envase' + (inf.fit === 1 ? '' : 's') + '</button>' : ' Es el envase mínimo del proveedor: considera otro formato o proveedor.') + '</div>' : '';
            return '<div class="sk-ln"><div class="sk-ln-n"><b>' + esc(l.item.name) + '</b><small>' + esc(l.offer.format) + ' · ' + eur(l.offer.price_cents) + '</small><div class="sk-chips sk-lc">' + chips + '</div><small class="sk-why">' + esc(lineText(l)) + (l.edited ? ' · <b>cambiado (recomendado: ' + num(l.recPacks) + ')</b>' : '') + '</small>' + warnL + '</div>' +
              '<div class="sk-step" role="group" aria-label="Envases de ' + esc(l.item.name) + '"><button type="button" data-act="step" data-key="' + key + '" data-n="' + l.packs + '" data-d="-1" aria-label="Menos"' + (l.packs <= 1 ? ' disabled' : '') + '>−</button><input type="number" min="1" step="1" value="' + l.packs + '" data-pk="' + key + '" aria-label="Envases"><button type="button" data-act="step" data-key="' + key + '" data-n="' + l.packs + '" data-d="1" aria-label="Más">+</button></div>' +
              '<div class="sk-ln-q"><b>' + eur(l.cash) + '</b><small>' + num(l.packs * l.offer.pack_qty) + ' ' + unit(l.item) + '</small></div><button type="button" class="sk-x" data-act="dropLine" data-key="' + key + '" aria-label="Quitar ' + esc(l.item.name) + '" title="Quitar de este pedido">×</button></div>';
          }).join('') + '</div>' +
          '<footer class="sk-act">' + btn('data-act="approve" data-g="' + gi + '"', 'Aprobar pedido', validMail(g.sup.email) ? 'is-ghost' : '') + (validMail(g.sup.email) ? btn('data-act="approve" data-send="1" data-g="' + gi + '"', 'Aprobar y enviar por email', '') : '') + waLink(g.sup, orderText(g)) +
          '<button type="button" class="ad-btn is-small is-ghost" data-act="copyOrder" data-g="' + gi + '">Copiar texto</button>' + (validMail(g.sup.email) ? '' : '<span class="ad-meta">Añade el email del proveedor en su ficha para enviarle el pedido directamente.</span>') + '</footer></section>';
      }).join('') : '<div class="sk-todo is-grn"><div class="sk-todo-t"><b>No hace falta pedir nada ahora</b><span>La previsión está cubierta hasta las próximas entregas.</span></div></div>') +
      (R.waste.length ? '<div class="st-card"><h3>Fuera del pedido porque caducaría (' + R.waste.length + ')</h3><p class="ad-meta st-help">Ni el envase más pequeño se gasta a tiempo. Si el proveedor lo vende en menos cantidad, cambia el formato en su ficha. Ojo: solo cuenta lo que se vende con escandallo, así que si en cocina hace falta, añádelo.</p><ul class="sk-list">' +
        R.waste.map(function (c) { var u = unit(c.item); return '<li><b>' + esc(c.item.name) + '</b>' + (+c.item.stock > 0 ? '' : ' <span class="sk-tag sk-amb">sin stock</span>') + ' · ' + esc(c.sup.name) + ': se gastarían ' + num(c.waste.usable) + ' ' + u + ' de ' + num(c.packs * c.offer.pack_qty) + ' ' + u + ' antes de caducar (' + c.waste.life + ' días) <button type="button" class="ad-btn is-small is-ghost" data-act="forceWaste" data-key="' + c.item.id + '|' + c.sup.id + '">Añadir al pedido</button></li>'; }).join('') + '</ul></div>' : '') +
      (R.deferred.length ? '<div class="st-card"><h3>Pospuestos para agrupar</h3><p class="ad-meta st-help">No hay riesgo de rotura ni caducidad si esperan; se pedirán junto con otros productos para alcanzar el mínimo del proveedor.</p><ul class="sk-list">' + R.deferred.map(function (d) { return '<li><b>' + esc(d.it.name) + '</b> · ' + esc(d.sup.name) + (d.on ? ' → pedir el ' + fmtD(d.on) : '') + '</li>'; }).join('') + '</ul></div>' : '') +
      (R.noOffer.length ? '<div class="st-card"><h3>Sin proveedor</h3><ul class="sk-list">' + R.noOffer.map(function (i) { return '<li><b>' + esc(i.name) + '</b> se agota en ' + num(coverage(i), 1) + ' días y no tiene precio de ningún proveedor.</li>'; }).join('') + '</ul></div>' : '') +
      '<div class="sk-head sk-gap"><h2 class="ad-sub">Pedidos</h2><span class="sk-sp"></span>' + (S.orders.length ? '<button type="button" class="ad-btn is-small is-ghost" data-act="csvOrd">Exportar CSV</button>' : '') + btn('data-act="scan"', 'Escanear albarán', '') + btn('data-act="manualIn"', 'Entrada sin pedido', 'is-ghost') + '</div>' + ordersTable();
  }
  // Familias grandes para filtrar pedidos: bebidas, alimentación y menaje/limpieza (sala y cocina). Salen de la categoría del producto.
  var OGR = [['bebidas', 'Bebidas'], ['alimentacion', 'Alimentación'], ['menaje', 'Menaje y limpieza']];
  function groupOf(it) {
    var c = norm((it && it.category) || '');
    if (/limpieza|higiene|menaje|equipamiento|desechable|utensilio|papel|bolsa/.test(c)) return 'menaje';
    if (/lacteo|despensa|carne|pescado|fruta|verdura|huevo|pan |bakery|seco|congelad|conserva|especia|aceite/.test(c)) return 'alimentacion';
    if (/ginebra|vodka|whisky|ron\b|licor|tequila|brandy|vino|espumos|cerveza|refresc|agua|zumo|vermut|cava|champ|sidra|bebida|envase|tonica/.test(c) || (it && it.location === 'barra')) return 'bebidas';
    return 'alimentacion';
  }
  function orderGroups(o) { var g = {}; (o.stock_order_lines || []).forEach(function (l) { g[groupOf(byId(S.items, l.item_id))] = 1; }); return g; }
  function ordersTable() {
    if (!S.orders.length) return '<div class="sk-none"><b>Aún no hay pedidos.</b><span class="ad-meta">Cuando apruebes uno aparecerá aquí con su seguimiento.</span></div>';
    var OT = { borrador: 'sk-gry', aprobado: 'sk-amb', enviado: 'sk-amb', recibido: 'sk-grn', cancelado: 'sk-gry' };
    var cnt = {}; S.orders.forEach(function (o) { var g = orderGroups(o); Object.keys(g).forEach(function (k) { cnt[k] = (cnt[k] || 0) + 1; }); });
    var chips = '<div class="pd-per" role="group" aria-label="Filtrar pedidos por familia"><button type="button" class="pd-chip" data-act="ordG" data-g="" aria-pressed="' + (S.ordG ? 'false' : 'true') + '">Todos (' + S.orders.length + ')</button>' + OGR.filter(function (g) { return cnt[g[0]]; }).map(function (g) { return '<button type="button" class="pd-chip" data-act="ordG" data-g="' + g[0] + '" aria-pressed="' + (S.ordG === g[0] ? 'true' : 'false') + '">' + g[1] + ' (' + cnt[g[0]] + ')</button>'; }).join('') + '</div>';
    var shown = S.ordG ? S.orders.filter(function (o) { return orderGroups(o)[S.ordG]; }) : S.orders;
    if (!shown.length) return chips + '<div class="sk-none"><b>No hay pedidos de esta familia.</b></div>';
    return chips + '<div class="ad-table-wrap"><table class="ad-table sk-rt"><thead><tr><th>Proveedor</th><th>Pedido</th><th>Entrega</th><th>Líneas</th><th>Importe</th><th>Pago</th><th>Estado</th><th></th></tr></thead><tbody>' + shown.map(function (o) {
      var s = byId(S.sup, o.supplier_id), ls = o.stock_order_lines || [], pending = o.status === 'aprobado' || o.status === 'enviado';
      return '<tr' + (o.status === 'cancelado' ? ' class="is-cancelled"' : '') + '><td data-l="Proveedor"><b>' + esc(s ? s.name : '—') + '</b>' + (o.order_no ? '<br><span class="ad-meta">' + ordNo(o) + '</span>' : '') + (/^ENTRADA SIN PEDIDO/.test(o.note || '') ? '<br><span class="sk-tag sk-amb">sin pedido previo</span>' : '') + '</td><td data-l="Pedido" class="nowrap">' + fmtD(o.ordered_on) + '</td><td data-l="Entrega" class="nowrap">' + (o.expected_on ? fmtD(o.expected_on) + (pending && o.expected_on < today() ? ' <span class="sk-tag sk-red">retrasado</span>' : '') : '—') + '</td><td data-l="Líneas">' + ls.map(function (l) { var it = byId(S.items, l.item_id); var dv = l.rec_packs != null && +l.rec_packs !== +l.packs ? ' <span class="ad-meta">(rec. ' + num(+l.rec_packs) + ')</span>' : ''; return esc(it ? it.name : '?') + ' × ' + num(+l.packs) + dv; }).join('<br>') + '</td><td data-l="Importe" class="nowrap"><b>' + eur(o.total_cents) + '</b></td><td data-l="Pago" class="nowrap">' + (o.due_on ? (o.paid_at ? '<span class="sk-tag sk-grn" title="' + esc(o.paid_ref || 'Comprobado en el extracto') + '">Pagado</span>' : 'vence ' + fmtD(o.due_on) + (o.status === 'recibido' && o.due_on <= today() ? '<br><span class="sk-tag sk-amb">falta comprobar en extracto</span>' : '')) : '—') + '</td><td data-l="Estado"><span class="sk-tag ' + OT[o.status] + '">' + ST[o.status] + '</span>' + (o.sent_to ? '<br><span class="ad-meta">enviado a ' + esc(o.sent_to) + '</span>' : '') + '</td><td class="sk-end"><div class="sk-acts">' +
        (pending ? btn('data-act="scanFor" data-id="' + o.id + '"', 'Escanear albarán') + (validMail(s && s.email) ? btn('data-act="mail" data-id="' + o.id + '"', o.sent_to ? 'Reenviar email' : 'Enviar email', 'is-ghost') : '') + waLink(s, orderTextO(o)) + (o.status === 'aprobado' ? btn('data-act="sent" data-id="' + o.id + '"', 'Marcar enviado', 'is-ghost') : '') + btn('data-act="cancelOrder" data-id="' + o.id + '"', 'Cancelar', 'is-ghost is-danger') : '') + '</div></td></tr>';
    }).join('') + '</tbody></table></div>';
  }
  function ordNo(o) { return 'P-' + String(o.ordered_on).slice(0, 4) + '-' + ('000' + o.order_no).slice(-4); }
  function validMail(e) { return /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(String(e || '').trim()); }
  function orderTextO(o) {
    return 'Pedido ROCE' + (o.expected_on ? ' para ' + fmtD(o.expected_on) : '') + '\n' + (o.stock_order_lines || []).map(function (l) { var it = byId(S.items, l.item_id), of = byId(S.offers, l.offer_id); return '- ' + num(+l.packs) + ' × ' + (of ? of.format + ' ' : '') + (it ? it.name : ''); }).join('\n') + '\nGracias.';
  }
  function orderText(g) {
    return 'Pedido ROCE para ' + fmtD(g.deliver) + '\n' + g.lines.map(function (l) { return '- ' + l.packs + ' × ' + l.offer.format + ' ' + l.item.name; }).join('\n') + '\nGracias.';
  }

  // ── Proveedores ──
  function vSup(b) {
    function week(a) { return '<span class="sk-wk">' + DL.map(function (l, n) { return '<i class="' + ((a || []).indexOf(n + 1) !== -1 ? 'on' : '') + '">' + l + '</i>'; }).join('') + '</span>'; }
    b.innerHTML = demoBar() + '<div class="ad-bar sk-bar"><span class="ad-meta">' + S.sup.length + ' proveedor' + (S.sup.length === 1 ? '' : 'es') + '</span><span class="sk-sp"></span>' + btn('data-act="newSup"', '+ Proveedor') + '</div>' + (S.sup.length ? '<div class="sk-cards">' + S.sup.map(function (s) {
      var del = deliveries(s, 1)[0], offers = S.offers.filter(function (o) { return o.supplier_id === s.id && o.active; }), rel = supRel(s) * 100, contact = [s.contact, s.email, s.phone].filter(Boolean);
      return '<article class="st-card sk-sup' + (s.active ? '' : ' is-off') + '"><header><div><h3>' + esc(s.name) + (s.active ? '' : ' <span class="sk-tag sk-gry">Inactivo</span>') + '</h3>' +
        '<p class="ad-meta">' + (contact.length ? esc(contact.join(' · ')) : '<b class="sk-warn">Sin datos de contacto</b>') + (s.email && !validMail(s.email) ? ' · <b class="sk-warn">email no válido</b>' : '') + '</p></div>' + btn('data-act="editSup" data-id="' + s.id + '"', 'Editar', 'is-ghost') + '</header>' +
        '<dl class="sk-dl"><div><dt>Pides</dt><dd>' + week(s.order_days) + '<small>hasta las ' + mins(s.cutoff_min) + '</small></dd></div><div><dt>Reparte</dt><dd>' + week(s.delivery_days) + '<small>plazo ' + s.lead_days + ' día' + (s.lead_days === 1 ? '' : 's') + '</small></dd></div>' +
        '<div><dt>Pago</dt><dd>' + (+s.payment_days ? 'a ' + s.payment_days + ' días' : 'al contado') + '</dd></div><div><dt>Mínimo</dt><dd>' + (+s.min_order_cents ? eur(s.min_order_cents) : 'sin mínimo') + '</dd></div>' +
        '<div><dt>Fiabilidad</dt><dd><span class="sk-tag ' + (rel >= 90 ? 'sk-grn' : rel >= 75 ? 'sk-amb' : 'sk-red') + '">' + num(rel, 0) + ' %</span><small>' + s.fill_n + ' recepciones</small></dd></div><div><dt>Productos</dt><dd>' + offers.length + '<small>con precio</small></dd></div></dl>' +
        '<footer>' + (del ? 'Si pides ' + (del.order === today() ? '<b>hoy</b>' : 'el <b>' + fmtD(del.order) + '</b>') + ', llega <b>' + fmtD(del.deliver) + '</b>' : '<span class="sk-warn">Sin días de pedido válidos</span>') + '</footer></article>';
    }).join('') + '</div>' : emptyState());
  }

  // ── Calendario de cierres: festivos generales y cierres de cada proveedor ──
  var MN = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var HOLIDAYS = [['2026-12-08', 'Inmaculada Concepción'], ['2026-12-25', 'Navidad'], ['2027-01-01', 'Año Nuevo'], ['2027-01-06', 'Reyes'], ['2027-03-26', 'Viernes Santo'], ['2027-05-01', 'Fiesta del Trabajo'], ['2027-08-15', 'Asunción'], ['2027-10-12', 'Fiesta Nacional'], ['2027-11-01', 'Todos los Santos'], ['2027-12-06', 'Día de la Constitución'], ['2027-12-08', 'Inmaculada Concepción'], ['2027-12-25', 'Navidad']];
  function fy(d) { return fmtD(d) + (d.slice(0, 4) !== today().slice(0, 4) ? ' ' + d.slice(0, 4) : ''); }
  function rango(a, b) { return a === b ? fy(a) : fy(a) + ' → ' + fy(b); }
  function genOn(day) { for (var i = 0; i < S.clos.length; i++) { var c = S.clos[i]; if (!c.supplier_id && day >= c.starts_on && day <= c.ends_on) return c; } return null; }
  function supsClosedOn(day) { return S.sup.filter(function (x) { return x.active && !genOn(day) && closedOn(x, day); }); }
  function cloWho(c) { var x = c.supplier_id && byId(S.sup, c.supplier_id); return c.supplier_id ? (x ? esc(x.name) : '—') : '<b>Todos los proveedores</b>'; }
  function relDay(d) { var t = today(); return d === t ? 'hoy' : d === addDays(t, 1) ? 'mañana' : fmtD(d); }
  function vCal(b) {
    var t = today(), edit = can('stock_edit'), y = +t.slice(0, 4), m0 = +t.slice(5, 7) - 1, pad = function (n) { return ('0' + n).slice(-2); };
    var months = [0, 1, 2, 3].map(function (k) {
      var mm = (m0 + k) % 12, yy = y + Math.floor((m0 + k) / 12), first = yy + '-' + pad(mm + 1) + '-01', n = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate(), cells = '';
      for (var i = 1; i < dow(first); i++) cells += '<i class="sk-cd is-blank"></i>';
      for (var d = 1; d <= n; d++) {
        var day = yy + '-' + pad(mm + 1) + '-' + pad(d), g = genOn(day), sp = g ? [] : supsClosedOn(day), cls = 'sk-cd' + (day === t ? ' is-today' : '') + (day < t ? ' is-past' : '') + (g ? ' is-gen' : sp.length ? ' is-sup' : '') + (dow(day) >= 6 ? ' is-we' : '');
        var title = g ? (g.reason || 'Cierre general') + ' · cierran todos' : sp.length ? 'Cierran: ' + sp.map(function (x) { return x.name; }).join(', ') : '';
        cells += (edit ? '<button type="button" data-act="newClo" data-day="' + day + '"' : '<span') + ' class="' + cls + '"' + (title ? ' title="' + esc(title) + '"' : '') + '><span>' + d + '</span>' + (sp.length ? '<em>' + sp.length + '</em>' : '') + (edit ? '</button>' : '</span>');
      }
      return '<div class="st-card sk-month"><h3>' + MN[mm] + ' ' + yy + '</h3><div class="sk-cal">' + DL.map(function (l) { return '<b>' + l + '</b>'; }).join('') + cells + '</div></div>';
    }).join('');
    var up = S.clos.filter(function (c) { return c.ends_on >= t; }), past = S.clos.filter(function (c) { return c.ends_on < t; }).reverse();
    var legacy = []; S.sup.forEach(function (x) { (x.closed_dates || []).filter(function (d) { return d >= t; }).forEach(function (d) { legacy.push(esc(x.name) + ': ' + fmtD(d)); }); });
    function row(c) { return '<tr><td data-l="Cuándo" class="nowrap"><b>' + rango(c.starts_on, c.ends_on) + '</b></td><td data-l="Afecta a">' + cloWho(c) + '</td><td data-l="Motivo">' + esc(c.reason || '—') + '</td><td class="sk-end">' + btn('data-act="editClo" data-id="' + c.id + '"', 'Editar', 'is-ghost') + '</td></tr>'; }
    var noGen = !S.clos.some(function (c) { return !c.supplier_id; });
    b.innerHTML = demoBar() + '<div class="sk-head"><div><h2 class="ad-sub">Calendario de cierres</h2><p class="ad-meta st-help">Los días de cierre se tienen en cuenta al calcular cuándo pedir y cuándo llega cada pedido: ni se pide ni se recibe en esas fechas. Pulsa un día para añadir un cierre.</p></div><span class="sk-sp"></span>' + btn('data-act="seedHol"', 'Cargar festivos nacionales', 'is-ghost') + btn('data-act="newClo"', '+ Cierre') + '</div>' +
      (noGen ? '<p class="sk-note">Aún no hay festivos generales. Con «Cargar festivos nacionales» se añaden los de España hasta diciembre de 2027; los autonómicos y locales (por ejemplo las Fallas o el 9 d\'Octubre) los añades tú como cierre general.</p>' : '') +
      '<div class="sk-legend"><span><i class="sk-cd is-gen"></i> cierre general (todos)</span><span><i class="sk-cd is-sup"></i> cierra algún proveedor (el número dice cuántos)</span><span><i class="sk-cd is-today"></i> hoy</span></div>' +
      '<div class="sk-months">' + months + '</div>' +
      '<div class="st-card"><h3>Próximos cierres</h3>' + (up.length ? '<table class="ad-table sk-rt"><thead><tr><th>Cuándo</th><th>Afecta a</th><th>Motivo</th><th></th></tr></thead><tbody>' + up.map(row).join('') + '</tbody></table>' : '<p class="ad-meta">No hay cierres próximos.</p>') + (legacy.length ? '<p class="ad-meta">Fechas antiguas guardadas en fichas de proveedor (se respetan): ' + legacy.join(' · ') + '.</p>' : '') +
      (past.length ? '<details style="margin-top:0.8rem"><summary class="ad-meta">Cierres pasados (' + past.length + ')</summary><table class="ad-table sk-rt"><tbody>' + past.slice(0, 40).map(row).join('') + '</tbody></table></details>' : '') + '</div>' +
      '<div class="st-card"><h3>Próxima entrega de cada proveedor</h3><table class="ad-table sk-t2"><tbody>' + S.sup.filter(function (x) { return x.active; }).map(function (x) { var d = deliveries(x, 1)[0]; return '<tr><td><b>' + esc(x.name) + '</b></td><td>' + (d ? 'si pides ' + relDay(d.order) + ' llega <b>' + fmtD(d.deliver) + '</b>' : '<span class="sk-warn">sin fechas válidas en 6 semanas</span>') + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }
  function openClosure(c, day) {
    var sups = S.sup.filter(function (x) { return x.active; }), all = !c || !c.supplier_id;
    var m = modal('<h2>' + (c ? 'Editar cierre' : 'Nuevo cierre') + '</h2><p class="ad-msg is-error" id="clMsg" hidden></p>' +
      (c ? '<p>Afecta a: ' + cloWho(c) + '</p>' : '<div class="ad-field"><span>Afecta a</span><div class="sk-days"><label><input type="radio" name="clw" value="all" checked> Todos los proveedores (festivo)</label><label><input type="radio" name="clw" value="some"> Solo algunos</label></div><div class="sk-days" id="clSups" hidden>' + sups.map(function (x) { return '<label><input type="checkbox" name="cls" value="' + x.id + '">' + esc(x.name) + '</label>'; }).join('') + '</div></div>') +
      '<div class="ad-grid"><label class="ad-field"><span>Desde</span><input type="date" id="clFrom" value="' + (c ? c.starts_on : day || today()) + '"></label><label class="ad-field"><span>Hasta (inclusive)</span><input type="date" id="clTo" value="' + (c ? c.ends_on : day || today()) + '"></label></div>' +
      '<label class="ad-field"><span>Motivo</span><input id="clWhy" list="clWhyL" value="' + esc(c ? c.reason : '') + '" placeholder="Festivo, inventario, vacaciones…"><datalist id="clWhyL"><option value="Festivo nacional"><option value="Festivo local"><option value="Cierra por inventario"><option value="Vacaciones"><option value="Avería o imprevisto"></datalist></label>' +
      '<p class="ad-meta st-help">En esas fechas el proveedor ni sirve ni recoge pedidos: el motor adelanta o retrasa los pedidos y avisa si algún producto se queda sin cobertura.</p>' +
      '<div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:0.8rem"><button type="button" class="ad-btn" id="clSave">Guardar</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button>' + (c ? '<button type="button" class="ad-btn is-ghost is-danger" id="clDel">Borrar</button>' : '') + '</div>', function (m) {
      var q = function (x) { return m.querySelector(x); };
      [].forEach.call(m.querySelectorAll('input[name="clw"]'), function (r) { r.addEventListener('change', function () { q('#clSups').hidden = q('input[name="clw"]:checked').value !== 'some'; }); });
      q('#clFrom').addEventListener('change', function () { if (q('#clTo').value < this.value) q('#clTo').value = this.value; });
      var del = q('#clDel'); if (del) del.addEventListener('click', function () { ask('¿Borrar este cierre?', 'Borrar', true).then(function (ok) { if (ok) api('stock_closures?id=eq.' + c.id, { method: 'DELETE', prefer: 'return=minimal' }).then(function () { m.remove(); return reload('Cierre borrado.'); }).catch(fail); }); });
      q('#clSave').addEventListener('click', function () {
        var msg = q('#clMsg'), a = q('#clFrom').value, z = q('#clTo').value, why = q('#clWhy').value.trim();
        function bad(t) { msg.textContent = t; msg.hidden = false; }
        if (!a || !z) return bad('Indica las fechas.'); if (z < a) return bad('La fecha final no puede ser anterior a la inicial.');
        var ids = [null]; if (!c && q('input[name="clw"]:checked').value === 'some') { ids = [].map.call(m.querySelectorAll('input[name="cls"]:checked'), function (x) { return x.value; }); if (!ids.length) return bad('Marca al menos un proveedor.'); }
        this.disabled = true; var self = this;
        (c ? api('stock_closures?id=eq.' + c.id, { method: 'PATCH', body: { starts_on: a, ends_on: z, reason: why }, prefer: 'return=minimal' }) : api('stock_closures', { method: 'POST', body: ids.map(function (id) { return { supplier_id: id, starts_on: a, ends_on: z, reason: why }; }), prefer: 'return=minimal' })).then(function () { m.remove(); return reload('Cierre guardado: el calendario de pedidos se ha recalculado.'); }).catch(function (x) { self.disabled = false; bad(x.message); });
      });
    });
    return m;
  }
  function seedHolidays() {
    var have = {}; S.clos.forEach(function (c) { if (!c.supplier_id) have[c.starts_on] = 1; });
    var add = HOLIDAYS.filter(function (h) { return !have[h[0]] && h[0] >= today(); }).map(function (h) { return { supplier_id: null, starts_on: h[0], ends_on: h[0], reason: 'Festivo nacional · ' + h[1] }; });
    if (!add.length) { flash('Los festivos nacionales ya están cargados.', 'ok'); return; }
    api('stock_closures', { method: 'POST', body: add, prefer: 'return=minimal' }).then(function () { return reload(add.length + ' festivos nacionales añadidos. Revisa los autonómicos y locales.'); }).catch(fail);
  }
  function closuresSoon(n) { var t = today(), end = addDays(t, n); return S.clos.filter(function (c) { return c.ends_on >= t && c.starts_on <= end; }).sort(function (a, b2) { return a.starts_on.localeCompare(b2.starts_on); }); }

  // ── Carta de Ágora: lo que vendemos ──
  function callFn(name, body) {
    return A.api('stock_settings?select=key&limit=1').catch(function () { /* solo refresca la sesión */ }).then(function () {
      var ses = A.session() || {};
      return fetch(A.cfg.url + '/functions/v1/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: A.cfg.anonKey, Authorization: 'Bearer ' + ses.access_token }, body: JSON.stringify(body || {}) });
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok && d.ok, status: r.status, d: d }; }); });
  }
  // ── Aviso de recuentos y ajustes por email (bill@roce.es) ──
  var COUNT_TO = 'bill@roce.es', MV = { merma: 'Merma', ajuste: 'Ajuste', recuento: 'Recuento', entrada: 'Entrada' };
  function notifyMoves(ids) {
    if (!ids || !ids.length) return Promise.resolve({ ok: true, none: true });
    return callFn('stock-count-email', { ids: ids }).catch(function () { return { ok: false, d: {} }; });
  }
  // Texto para el aviso en pantalla según el resultado de notifyMoves.
  function notifyText(n) { return n.ok ? ' Aviso enviado a ' + COUNT_TO + '.' : ' ⚠ NO se pudo avisar a ' + COUNT_TO + ' (' + (n.d && n.d.error === 'not_configured' ? 'el correo no está configurado' : 'error de envío') + '): aparece como «sin avisar» en Inventario → últimas mermas, ajustes y recuentos, con un botón para reenviarlo.'; }
  function notifySheet(id) { return callFn('stock-count-email', { sheet_id: id }).catch(function () { return { ok: false, d: {} }; }); }
  function me() { return String((A.session() || {}).email || '').toLowerCase(); }
  function pendingMoves() { return S.moves.filter(function (m) { return 'notified_at' in m && !m.notified_at && !m.sheet_id && String(m.created_by || '').toLowerCase() === me(); }); }
  function pendingSheets() { return (S.sheets || []).filter(function (h) { return 'notified_at' in h && !h.notified_at && String(h.created_by || '').toLowerCase() === me(); }); }
  function pendingNotice() { var n = pendingMoves().length + pendingSheets().length; return n && can('stock_count') ? '<p class="ad-msg">' + n + (n === 1 ? ' movimiento tuyo está' : ' movimientos tuyos están') + ' sin avisar a ' + COUNT_TO + '. <button type="button" class="ad-btn is-small" data-act="renotify">Reenviar aviso</button></p>' : ''; }
  // Unidades vendibles: cada producto (formato base) y cada uno de sus formatos (copa, botella, chupito…), con su familia.
  function agUnits() {
    if (S.agU) return S.agU;
    var fam = {}; S.agF.forEach(function (f) { fam[f.id] = f.name; });
    var list = [], map = {};
    S.agP.filter(function (p) { return p.active; }).forEach(function (p) {
      var fm = Array.isArray(p.formats) ? p.formats : [], base = { pid: String(p.id), fmt: '', name: p.name, label: p.name, price: p.price_cents, ratio: 1, fid: p.family_id, fam: fam[p.family_id] || 'Sin familia', vat: p.vat_rate };
      if (p.price_cents > 0 || !fm.length) { list.push(base); }
      fm.forEach(function (f) { if (f.price_cents > 0) list.push({ pid: String(p.id), fmt: f.name, name: p.name, label: p.name + ' · ' + f.name, price: f.price_cents, ratio: +f.ratio > 0 ? +f.ratio : 1, fid: p.family_id, fam: base.fam, vat: p.vat_rate }); });
    });
    list.forEach(function (u) { map[u.pid + '|' + u.fmt] = u; });
    S.agU = { list: list, map: map }; return S.agU;
  }
  function agLink(r) { return r && r.agora_id ? agUnits().map[r.agora_id + '|' + (r.agora_format || '')] || null : null; }
  function recipePrice(r) { var u = agLink(r); return u ? u.price : r.price_cents; }
  function vatOf(u) { var v = u && u.vat != null ? +u.vat : 10; return 1 + (v > 1 ? v / 100 : v); }
  function recipesOf(u) { return S.recipes.filter(function (r) { return String(r.agora_id) === u.pid && (r.agora_format || '') === u.fmt; }); }
  function vAg(b) {
    var U = agUnits().list, edit = can('stock_edit'), synced = S.set.agora_synced_at;
    if (!U.length) {
      b.innerHTML = '<div class="st-card"><h3>Carta de Ágora</h3><p>Todavía no se ha traído nada de Ágora. Al sincronizar se copian las <b>familias y productos que ya tienes creados en el TPV</b> (solo se leen; no se toca nada en Ágora), para saber qué vendemos y colgarle un escandallo a cada producto.</p>' + (edit ? '<button type="button" class="ad-btn" data-act="agSync">Sincronizar con Ágora</button>' : '') + '</div>';
      return;
    }
    var q = norm(S.agQ), withR = 0; U.forEach(function (u) { if (recipesOf(u).length) withR++; });
    var rows = U.filter(function (u) { return (!q || norm(u.label + ' ' + u.fam).indexOf(q) !== -1) && (!S.agNo || !recipesOf(u).length); });
    var fams = {}; rows.forEach(function (u) { (fams[u.fam] = fams[u.fam] || []).push(u); });
    var allByFam = {}; U.forEach(function (u) { (allByFam[u.fam] = allByFam[u.fam] || []).push(u); });
    b.innerHTML = '<div class="st-kpis">' + kpi('Familias', String(Object.keys(allByFam).length), 'en Ágora') + kpi('Productos vendibles', String(U.length), 'con sus formatos') + kpi('Con escandallo', String(withR), num(withR * 100 / U.length, 0) + ' %') + kpi('Sin escandallo', String(U.length - withR), 'pendientes') + '</div>' +
      '<div class="ad-bar sk-bar"><input type="search" id="agQ" placeholder="Buscar producto o familia" value="' + esc(S.agQ) + '"><label class="sk-chk"><input type="checkbox" id="agNo"' + (S.agNo ? ' checked' : '') + '> Solo sin escandallo</label><span class="sk-sp"></span><span class="ad-meta">' + (synced ? 'Sincronizado ' + new Intl.DateTimeFormat('es-ES', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(synced)) : '') + '</span>' + (edit ? '<button type="button" class="ad-btn is-small" data-act="agSync">Sincronizar con Ágora</button>' : '') + '</div>' +
      (Object.keys(fams).length ? Object.keys(fams).sort().map(function (f) {
        var list = fams[f], done = allByFam[f].filter(function (u) { return recipesOf(u).length; }).length, open = !!q || S.agNo || S.agOpen[f];
        return '<details class="st-card sk-fam" data-fam="' + esc(f) + '"' + (open ? ' open' : '') + '><summary>' + esc(f) + ' <span class="ad-meta">· ' + allByFam[f].length + ' productos · ' + done + ' con escandallo</span></summary><table class="ad-table"><tbody>' + list.map(function (u) {
          var rs = recipesOf(u), r = rs[0], c = r ? recipeCost(r) : 0, net = u.price / 100 / vatOf(u);
          return '<tr><td><b>' + esc(u.label) + '</b></td><td class="nowrap">' + (u.price ? eur(u.price) : '—') + '</td><td>' + (r ? '<span class="sk-tag sk-grn">Escandallo</span> <span class="ad-meta">' + (c && net ? 'coste ' + eurN(c) + ' · margen ' + num((net - c) / net * 100, 0) + ' %' : 'sin costes aún') + '</span>' : '<span class="sk-tag sk-gry">Sin escandallo</span>') + '</td><td class="nowrap">' + (r ? btn('data-act="editRecipe" data-id="' + r.id + '"', 'Editar', 'is-ghost') : btn('data-act="recipeFor" data-key="' + esc(u.pid + '|' + u.fmt) + '"', 'Crear escandallo')) + '</td></tr>';
        }).join('') + '</tbody></table></details>';
      }).join('') : '<p class="ad-empty">Nada coincide con la búsqueda.</p>');
  }
  root.addEventListener('toggle', function (e) { var d = e.target; if (d.classList && d.classList.contains('sk-fam')) S.agOpen[d.dataset.fam] = d.open; }, true);
  root.addEventListener('input', function (e) { if (e.target.id === 'agQ') { S.agQ = e.target.value; var pos = e.target.selectionStart; vAg(document.getElementById('skBody')); var q = document.getElementById('agQ'); q.focus(); q.setSelectionRange(pos, pos); } });
  root.addEventListener('change', function (e) { if (e.target.id === 'agNo') { S.agNo = e.target.checked; render(); } });
  function agSync(el) {
    el.disabled = true; el.textContent = 'Sincronizando…';
    callFn('stock-agora').then(function (r) {
      if (r.ok) return reload('Ágora sincronizado: ' + r.d.families + ' familias y ' + r.d.products + ' productos.');
      el.disabled = false; el.textContent = 'Sincronizar con Ágora';
      var d = r.d || {}; flash(d.error === 'not_configured' ? 'Falta el token de Ágora en el servidor.' : d.error === 'agora_unreachable' ? 'Ágora no responde (¿PC del TPV apagado?). Inténtalo en un rato.' : d.error === 'forbidden' ? 'No tienes permiso para sincronizar.' : r.status === 404 ? 'La sincronización con Ágora aún no está instalada en el servidor.' : 'No se ha podido sincronizar con Ágora (' + r.status + ').', 'error');
    }).catch(function () { el.disabled = false; el.textContent = 'Sincronizar con Ágora'; flash('No se ha podido contactar con el servidor.', 'error'); });
  }

  // ── Escandallos y ventas ──
  function recipeCost(r) { return S.lines.filter(function (l) { return l.recipe_id === r.id; }).reduce(function (n, l) { var it = byId(S.items, l.item_id); return n + (it ? +l.qty * curCost(it) : 0); }, 0); }
  function vRec(b) {
    b.innerHTML = demoBar() + '<div class="ad-bar sk-bar"><span class="sk-sp"></span>' + btn('data-act="newRecipe"', '+ Escandallo') + '</div>' +
      (S.recipes.length ? '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Plato</th><th>Ingredientes</th><th>Coste</th><th>Precio (IVA incl.)</th><th>Margen s/ precio sin IVA</th><th></th></tr></thead><tbody>' + S.recipes.map(function (r) {
        var ls = S.lines.filter(function (l) { return l.recipe_id === r.id; }), c = recipeCost(r), lk = agLink(r), pr = recipePrice(r), net = pr / 100 / vatOf(lk);
        return '<tr' + (r.active ? '' : ' class="is-cancelled"') + '><td><b>' + esc(r.name) + '</b>' + (r.agora_id ? '<br><span class="ad-meta">Ágora: ' + esc(lk ? lk.label : r.agora_id + (r.agora_format ? ' · ' + r.agora_format : '') + ' (no está en el catálogo)') + '</span>' : '') + '</td><td class="ad-meta">' + ls.map(function (l) { var it = byId(S.items, l.item_id); return esc(it ? it.name : '?') + ' ' + num(+l.qty * (it && it.unit !== 'ud' ? 1000 : 1), 0) + (it && it.unit === 'kg' ? ' g' : it && it.unit === 'l' ? ' ml' : ' ud'); }).join(', ') + '</td><td class="nowrap">' + (c ? eurN(c) : '—') + '</td><td class="nowrap">' + (pr ? eur(pr) : '—') + '</td><td class="nowrap">' + (c && net ? num((net - c) / net * 100, 0) + ' %' : '—') + '</td><td class="nowrap">' + btn('data-act="editRecipe" data-id="' + r.id + '"', 'Editar', 'is-ghost') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : emptyState()) +
      (S.recipes.length && can('stock_edit') ? '<div class="st-card"><h3>Registrar ventas (descuenta los ingredientes)</h3><p class="ad-meta st-help">Mientras Ágora no envíe las ventas solas, apunta aquí lo vendido. Cada venta descuenta del almacén todos los ingredientes del escandallo. «Extraordinaria» no cuenta para la previsión (Navidad, eventos privados…).</p>' +
        '<div class="ad-grid"><label class="ad-field"><span>Plato</span><select id="rsRecipe">' + S.recipes.filter(function (r) { return r.active; }).map(function (r) { return '<option value="' + r.id + '">' + esc(r.name) + '</option>'; }).join('') + '</select></label>' +
        '<label class="ad-field"><span>Raciones</span><input type="number" id="rsQty" min="1" step="1" value="1"></label><label class="ad-field"><span>Día</span><input type="date" id="rsDay" value="' + today() + '"></label>' +
        '<label class="ad-field"><span>Extraordinaria</span><select id="rsExtra"><option value="0">No</option><option value="1">Sí</option></select></label></div><button type="button" class="ad-btn is-small" data-act="sale">Registrar venta</button>' +
        (S.sales.length ? '<table class="ad-table" style="margin-top:0.8rem"><tbody>' + S.sales.slice(0, 8).map(function (s) { return '<tr><td class="nowrap">' + fmtD(s.day) + '</td><td>' + esc(s.stock_recipes ? s.stock_recipes.name : '?') + ' × ' + num(+s.qty, 0) + (s.extra ? ' <span class="ad-tag">extra</span>' : '') + '</td><td class="ad-meta">' + esc(s.note) + '</td><td><button type="button" class="ad-btn is-small is-ghost is-danger" data-act="delSale" data-id="' + s.id + '">Anular</button></td></tr>'; }).join('') + '</tbody></table>' : '') + '</div>' : '');
  }

  // ── Previsión ──
  function vFc(b) {
    if (noData()) { b.innerHTML = emptyState(); return; }
    var items = activeItems().filter(hasDemand).sort(function (a, b2) { return coverage(a) - coverage(b2); }), N = 14, t = today();
    var sel = byId(S.items, S.fcSel) || items[0];
    var head = '<tr><th>Producto</th>' + Array.apply(null, Array(N)).map(function (_, i) { var d = addDays(t, i); return '<th class="sk-c' + (dow(d) >= 5 ? ' sk-we' : '') + '">' + DL[dow(d) - 1] + '<br><small>' + d.slice(8) + '</small></th>'; }).join('') + '</tr>';
    b.innerHTML = demoBar() + modelCard() + upliftCard() + '<div class="sk-head"><h2 class="ad-sub">Previsión de stock · 14 días</h2></div><p class="ad-meta st-help">Stock previsto al <b>final de cada día</b> con la demanda esperada (estación del año, día de la semana y calendario, mezclados con tu estimación hasta que haya 4 semanas de ventas) y los pedidos ya aprobados. Rojo = rotura; ámbar = por debajo del stock de seguridad; ▲ = llega un pedido.</p>' +
      '<div class="ad-table-wrap"><table class="ad-table sk-mx"><thead>' + head + '</thead><tbody>' + items.map(function (i) {
        var p = project(i);
        return '<tr class="' + (sel && sel.id === i.id ? 'is-sel' : '') + '" data-fc="' + i.id + '"><td><b>' + esc(i.name) + '</b> <span class="ad-meta">' + unit(i) + '</span></td>' + p.end.slice(0, N).map(function (v, k) { return '<td class="sk-c ' + (v < -1e-9 ? 'sk-neg' : v < +i.safety ? 'sk-low' : '') + '">' + (p.inc[k] ? '▲' : '') + num(v, Math.abs(v) >= 10 ? 0 : 1) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>' +
      (sel ? fcDetail(sel) : '');
  }
  function fcDetail(it) {
    var m = model(it), p = project(it), t = today();
    return '<div class="st-card"><h3>Detalle · ' + esc(it.name) + '</h3><p class="ad-meta st-help">Mezcla de previsión: ' + num((1 - m.w) * 100, 0) + ' % estimación (' + (m.prior === 'ia' ? 'perfil semanal propuesto por IA' : m.prior === 'manual' ? 'tu perfil semanal' : 'sin perfil semanal') + (Array.isArray(it.season) ? ' y estacionalidad anual' : '') + ') · ' + num(m.w * 100, 0) + ' % consumo observado (' + m.days + ' días con datos). Para cambiar la estimación, edita el producto.' + (it.ai_note ? '<br><b>IA:</b> ' + esc(it.ai_note) : '') + '</p>' + seasonBars(it) +
      '<table class="ad-table"><thead><tr><th>Día</th><th>Demanda prevista</th><th>Estación</th><th>Calendario</th><th>Stock al empezar</th><th>Stock al acabar</th></tr></thead><tbody>' + p.dates.slice(0, 14).map(function (d, i) { return '<tr><td>' + fmtD(d) + (p.inc[i] ? ' <span class="ad-tag">llega ' + num(p.inc[i]) + ' ' + unit(it) + '</span>' : '') + '</td><td>' + num(p.dem[i]) + ' ' + unit(it) + '</td><td>' + (Math.abs(m.rel(d) - 1) > 0.01 ? (m.rel(d) > 1 ? '+' : '') + num((m.rel(d) - 1) * 100, 0) + ' %' : '—') + '</td><td>' + (Math.abs(upliftFor(it, d) - 1) > 0.005 ? '<b>' + (upliftFor(it, d) > 1 ? '+' : '') + num((upliftFor(it, d) - 1) * 100, 0) + ' %</b>' : '—') + '</td><td>' + num(p.start[i]) + '</td><td class="' + (p.end[i] < -1e-9 ? 'sk-neg' : '') + '">' + num(p.end[i]) + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }
  root.addEventListener('click', function (e) { var r = e.target.closest('tr[data-fc]'); if (r) { S.fcSel = r.dataset.fc; render(); } });

  // ── Modelo de demanda con IA: perfiles de estacionalidad y calendario de eventos ──
  var MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function seasonBars(it) {
    if (!Array.isArray(it.season) || it.season.length !== 12) return '';
    var cm = +today().slice(5, 7) - 1, mx = Math.max.apply(null, it.season.map(Number).concat([1.2]));
    return '<div class="sk-sea" aria-label="Estacionalidad anual">' + it.season.map(function (v, i) { return '<div class="' + (i === cm ? 'is-now' : '') + '" title="' + MES[i] + ': ×' + num(+v, 2) + '"><i style="height:' + Math.round(+v / mx * 100) + '%"></i><span>' + MES[i] + '</span></div>'; }).join('') + '</div>';
  }
  function modelCard() {
    var act = activeItems(), done = act.filter(function (i) { return Array.isArray(i.season); }).length, days = Math.max.apply(null, [0].concat(act.map(function (i) { return model(i).days; })));
    var edit = can('stock_edit'), conf = Math.min(100, Math.round(days / 28 * 100));
    return '<div class="st-card sk-ai"><div class="sk-guide-h"><h3>Modelo de demanda</h3><span class="sk-tag ' + (days >= 28 ? 'sk-grn' : 'sk-amb') + '">' + (days >= 28 ? 'ya aprende de tus ventas' : days ? days + ' días de ventas' : 'sin ventas aún') + '</span></div>' +
      '<p class="ad-meta st-help">Con pocos datos, la previsión parte de un <b>perfil propuesto por IA</b> para cada producto: cómo cambia el consumo a lo largo del año (helados en verano, caldos en invierno…) y qué días de la semana se consume más. Según entran ventas, el consumo real va ganando peso hasta mandar (' + conf + ' % de confianza en datos propios). Todo es editable en la ficha del producto.</p>' +
      '<div class="sk-prog"><i style="width:' + conf + '%"></i></div>' +
      '<p class="ad-meta" style="margin-top:0.6rem">Perfiles creados: <b>' + done + ' de ' + act.length + '</b> productos.</p>' +
      (edit ? '<div class="sk-act">' + (done < act.length ? '<button type="button" class="ad-btn is-small" data-act="aiProfiles" data-all="0">Crear perfiles con IA (' + (act.length - done) + ')</button>' : '') + (done ? '<button type="button" class="ad-btn is-small is-ghost" data-act="aiProfiles" data-all="1">Rehacer todos</button>' : '') + '<button type="button" class="ad-btn is-small is-ghost" data-act="aiEvents">Sugerir eventos y festivos de Valencia</button></div>' : '') + '</div>';
  }
  function aiErr(r) {
    var d = r.d || {}; return d.error === 'not_configured' ? 'La IA aún no está activada en el servidor (falta la clave).' : d.error === 'forbidden' ? 'No tienes permiso para esto.' : d.error === 'unreadable' || d.error === 'read_failed' ? 'La IA no ha podido responder ahora. Inténtalo de nuevo en un rato.' : r.status === 404 ? 'La función de IA de previsión aún no está instalada en el servidor.' : 'No se ha podido completar (' + r.status + ').';
  }
  function aiProfiles(all, el) {
    var list = activeItems().filter(function (i) { return all || !Array.isArray(i.season); }); if (!list.length) { flash('Todos los productos ya tienen perfil.', 'ok'); return; }
    var chunks = []; for (var k = 0; k < list.length; k += 25) chunks.push(list.slice(k, k + 25));
    var wait = modal('<h2>Creando perfiles de demanda…</h2><p class="ad-meta" id="aiProg">0 de ' + list.length + ' productos</p><div class="sk-prog"><i id="aiBar" style="width:0%"></i></div><p class="ad-meta">La IA propone la estacionalidad y los días fuertes de cada producto. Puede tardar un minuto.</p>'), done = 0, failed = null;
    function step(n) {
      if (n >= chunks.length) return Promise.resolve();
      return callFn('stock-forecast-ai', { mode: 'profiles', today: today(), items: chunks[n].map(function (i) { return { id: i.id, name: i.name, category: i.category, unit: i.unit, location: i.location, shelf_life_days: i.shelf_life_days || null }; }) }).then(function (r) {
        if (!r.ok) { failed = aiErr(r); return; }
        return Promise.all((r.d.items || []).map(function (x) {
          var it = byId(S.items, x.id), body = { season: x.season, ai_dow: x.dow, ai_note: x.note || '', ai_at: new Date().toISOString() };
          if (it && !it.shelf_life_days && x.shelf_life_days) { body.shelf_life_days = x.shelf_life_days; body.shelf_ai = true; }
          return api('stock_items?id=eq.' + x.id, { method: 'PATCH', body: body, prefer: 'return=minimal' });
        })).then(function () {
          done += chunks[n].length; var pr = document.getElementById('aiProg'); if (pr) pr.textContent = done + ' de ' + list.length + ' productos'; var br = document.getElementById('aiBar'); if (br) br.style.width = Math.round(done * 100 / list.length) + '%';
          return step(n + 1);
        });
      });
    }
    step(0).then(function () { wait.remove(); return reload(failed ? 'Se han creado ' + done + ' perfiles. ' + failed : 'Perfiles creados para ' + done + ' productos. Revísalos en la ficha de cada uno.'); }).catch(function (x) { wait.remove(); fail(x); });
  }
  function aiEvents() {
    var wait = modal('<h2>Buscando eventos de los próximos 12 meses…</h2><p class="ad-meta">Fallas, Navidad, puentes, verano… Puede tardar un minuto.</p>');
    callFn('stock-forecast-ai', { mode: 'events', today: today(), families: families() }).then(function (r) {
      wait.remove(); if (!r.ok) { flash(aiErr(r), 'error'); return; }
      var ev = (r.d.events || []).filter(function (e) { return !S.upl.some(function (u) { return u.starts_on === e.starts_on && String(u.family || '').toLowerCase() === String(e.family || '').toLowerCase() && (u.name || '').replace(/^IA · /, '') === e.name; }); });
      if (!ev.length) { flash('La IA no propone nada nuevo: ya tienes cubiertos los eventos.', 'ok'); return; }
      modal('<h2>Eventos propuestos por la IA</h2><p class="ad-meta st-help">Son estimaciones: desmarca lo que no te cuadre. Se añaden al calendario de demanda y los puedes editar después. Cuando haya ventas reales, el modelo las irá contrastando.</p><table class="ad-table sk-rt"><thead><tr><th></th><th>Cuándo</th><th>Evento</th><th>Afecta a</th><th>Efecto</th></tr></thead><tbody>' + ev.map(function (e, i) { return '<tr><td data-l="Añadir"><input type="checkbox" class="evK" data-i="' + i + '" checked></td><td data-l="Cuándo" class="nowrap">' + rango(e.starts_on, e.ends_on) + '</td><td data-l="Evento"><b>' + esc(e.name) + '</b><br><span class="ad-meta">' + esc(e.why) + '</span></td><td data-l="Afecta a">' + (e.family ? esc(e.family) : 'Toda la actividad') + '</td><td data-l="Efecto" class="nowrap"><b>' + (e.pct > 0 ? '+' : '') + e.pct + ' %</b></td></tr>'; }).join('') + '</tbody></table><div class="sk-act"><button type="button" class="ad-btn" id="evGo">Añadir los marcados</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div>', function (m) {
        m.querySelector('#evGo').addEventListener('click', function () {
          var pick = [].filter.call(m.querySelectorAll('.evK'), function (c) { return c.checked; }).map(function (c) { return ev[+c.dataset.i]; }); if (!pick.length) { m.remove(); return; }
          this.disabled = true; var self = this;
          api('stock_uplifts', { method: 'POST', body: pick.map(function (e) { return { name: 'IA · ' + e.name, scope: e.family ? 'family' : 'all', family: e.family || '', starts_on: e.starts_on, ends_on: e.ends_on, pct: e.pct, active: true, source: 'ia', note: e.why }; }), prefer: 'return=minimal' }).then(function () { m.remove(); return reload(pick.length + ' periodos añadidos al calendario de demanda.'); }).catch(function (x) { self.disabled = false; fail(x); });
        });
      });
    }).catch(function (x) { wait.remove(); fail(x); });
  }

  // ── Calendario de demanda: aumentos y bajadas por periodo ──
  var SCOPE = { all: 'Toda la actividad', family: 'Familia', item: 'Producto' };
  function families() { return dedupe(S.items.map(function (i) { return String(i.category || '').trim(); }).filter(Boolean)).sort(); }
  function uplWho(u) { if (u.scope === 'all') return 'Toda la actividad'; if (u.scope === 'family') return 'Familia «' + esc(u.family) + '»'; var it = byId(S.items, u.item_id); return esc(it ? it.name : '—'); }
  function upliftCard() {
    var t = today(), list = S.upl.slice().sort(function (a, b) { return a.starts_on.localeCompare(b.starts_on); });
    return '<div class="st-card"><h3>Calendario de demanda</h3><p class="ad-meta st-help">Sube o baja el consumo previsto en un periodo: por ejemplo cerveza +40 % en Fallas, o −30 % en un cierre. Se aplica a una familia (la categoría del producto), a un producto o a toda la actividad, y el motor lo tiene en cuenta al calcular coberturas y pedidos. Si coinciden varios periodos, se multiplican.</p>' +
      (list.length ? '<table class="ad-table"><tbody>' + list.map(function (u) {
        var st = !u.active ? 'Desactivado' : u.ends_on < t ? 'Pasado' : u.starts_on <= t ? 'En curso' : 'Próximo';
        return '<tr' + (u.active && u.ends_on >= t ? '' : ' class="is-cancelled"') + '><td><b>' + esc(u.name || 'Periodo') + '</b>' + (u.source === 'ia' ? ' <span class="sk-tag sk-gry" title="' + esc(u.note || '') + '">IA</span>' : '') + '<br><span class="ad-meta">' + uplWho(u) + '</span></td><td class="nowrap">' + fmtD(u.starts_on) + ' → ' + fmtD(u.ends_on) + '</td><td class="nowrap"><b>' + (+u.pct > 0 ? '+' : '') + num(+u.pct, 1) + ' %</b></td><td>' + st + '</td><td>' + btn('data-act="editUpl" data-id="' + u.id + '"', 'Editar', 'is-ghost') + '</td></tr>';
      }).join('') + '</tbody></table>' : '<p class="ad-meta">Todavía no hay periodos.</p>') + '<div style="margin-top:0.6rem">' + btn('data-act="newUpl"', '+ Periodo') + '</div></div>';
  }
  function openUplift(u) {
    var fams = families(), today0 = today();
    modal('<h2>' + (u ? 'Editar periodo' : 'Nuevo periodo de demanda') + '</h2><p class="ad-msg is-error" id="upMsg" hidden></p><div class="ad-grid">' +
      '<label class="ad-field"><span>Nombre</span><input id="upName" value="' + esc(u ? u.name : '') + '" placeholder="Fallas, Navidad, cierre…"></label>' +
      '<label class="ad-field"><span>A qué afecta</span><select id="upScope">' + Object.keys(SCOPE).map(function (k) { return '<option value="' + k + '"' + ((u ? u.scope : 'family') === k ? ' selected' : '') + '>' + SCOPE[k] + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field" id="upFamW"><span>Familia (categoría)</span><select id="upFam">' + fams.map(function (f) { return '<option' + (u && u.family === f ? ' selected' : '') + '>' + esc(f) + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field" id="upItemW"><span>Producto</span><select id="upItem">' + activeItems().map(function (i) { return '<option value="' + i.id + '"' + (u && u.item_id === i.id ? ' selected' : '') + '>' + esc(i.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Desde</span><input type="date" id="upFrom" value="' + (u ? u.starts_on : today0) + '"></label><label class="ad-field"><span>Hasta (incluido)</span><input type="date" id="upTo" value="' + (u ? u.ends_on : addDays(today0, 6)) + '"></label>' +
      '<label class="ad-field"><span>Variación del consumo (%)' + info('+40 sube el consumo un 40 %; −30 lo baja un 30 %.') + '</span><input type="number" step="1" id="upPct" value="' + (u ? u.pct : 40) + '"></label></div>' +
      '<div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:1rem"><button type="button" class="ad-btn" id="upSave">Guardar</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button>' + (u ? '<button type="button" class="ad-btn is-ghost is-danger" id="upDel">Borrar</button>' : '') + '</div>', function (m) {
      var q = function (x) { return m.querySelector(x); };
      function sync() { var sc = q('#upScope').value; q('#upFamW').hidden = sc !== 'family'; q('#upItemW').hidden = sc !== 'item'; }
      q('#upScope').addEventListener('change', sync); sync();
      var del = q('#upDel'); if (del) del.addEventListener('click', function () { ask('¿Borrar este periodo?', 'Borrar', true).then(function (ok) { if (ok) api('stock_uplifts?id=eq.' + u.id, { method: 'DELETE', prefer: 'return=minimal' }).then(function () { m.remove(); return reload('Periodo borrado.'); }).catch(fail); }); });
      q('#upSave').addEventListener('click', function () {
        var msg = q('#upMsg'), sc = q('#upScope').value, pct = parseFloat(q('#upPct').value), a = q('#upFrom').value, z = q('#upTo').value;
        function bad(t) { msg.textContent = t; msg.hidden = false; }
        if (!a || !z || z < a) return bad('Revisa las fechas: «Hasta» no puede ser anterior a «Desde».');
        if (isNaN(pct) || pct <= -100) return bad('Indica el porcentaje (por ejemplo 40 o −30).');
        if (sc === 'family' && !q('#upFam').value) return bad('No hay familias: ponles categoría a los productos.');
        if (sc === 'item' && !q('#upItem').value) return bad('Elige un producto.');
        var body = { name: q('#upName').value.trim(), scope: sc, family: sc === 'family' ? q('#upFam').value : '', item_id: sc === 'item' ? q('#upItem').value : null, starts_on: a, ends_on: z, pct: pct };
        this.disabled = true; var self = this;
        (u ? api('stock_uplifts?id=eq.' + u.id, { method: 'PATCH', body: body, prefer: 'return=minimal' }) : api('stock_uplifts', { method: 'POST', body: body, prefer: 'return=minimal' })).then(function () { m.remove(); return reload('Periodo guardado: las previsiones se han recalculado.'); }).catch(function (x) { self.disabled = false; bad(x.message); });
      });
    });
  }

  // ── Finanzas ──
  function vFin(b) {
    var R = reco(), t = today(), r = rate();
    var pay = [];
    S.orders.forEach(function (o) { if ((o.status === 'aprobado' || o.status === 'enviado' || o.status === 'recibido') && !o.paid_at && o.status !== 'cancelado') { var s = byId(S.sup, o.supplier_id); pay.push({ on: o.due_on || addDays(o.expected_on || o.ordered_on, s ? +s.payment_days : 0), cents: o.total_cents, name: s ? s.name : '—', id: o.id, st: o.status }); } });
    R.groups.forEach(function (g) { pay.push({ on: g.due, cents: g.total, name: g.sup.name, rec: true }); });
    pay.sort(function (a, b2) { return a.on.localeCompare(b2.on); });
    var weeks = {}; pay.forEach(function (p) { var d = p.on < t ? t : p.on, off = (dow(d) - 1), mon = addDays(d, -off); weeks[mon] = (weeks[mon] || 0) + p.cents; });
    var open = pay.filter(function (p) { return !p.rec; }).reduce(function (n, p) { return n + p.cents; }, 0), recT = R.groups.reduce(function (n, g) { return n + g.total; }, 0);
    var val = activeItems().reduce(function (n, i) { return n + Math.max(0, +i.stock) * +i.cost; }, 0), sales30 = 0;
    b.innerHTML = demoBar() + cashCard() + '<div class="st-kpis">' + kpi('Pagos comprometidos', eur(open), 'pedidos sin pagar') + kpi('Compra recomendada', eur(recT), 'si apruebas hoy todo') + kpi('Capital en inventario', eurN(val), 'a coste medio') + kpi('Coste del dinero', num(r * 100, 1) + ' %', 'anual · fijo') + '</div>' +
      '<div class="st-grid"><div class="st-card"><h3>Calendario de pagos</h3>' + (pay.length ? '<table class="ad-table"><tbody>' + pay.slice(0, 14).map(function (p) { return '<tr><td class="nowrap">' + (p.on < t ? '<span class="sk-tag sk-red">vencido</span> ' : '') + fmtD(p.on) + '</td><td>' + esc(p.name) + (p.rec ? ' <span class="ad-tag">recomendado</span>' : '') + '</td><td class="nowrap">' + eur(p.cents) + '</td><td>' + (p.id && p.on < t && p.st === 'recibido' ? '<span class="sk-tag sk-amb">falta comprobar</span>' : '') + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="ad-meta">No hay pagos pendientes.</p>') + '</div>' +
      '<div class="st-card"><h3>Salida de caja por semana</h3>' + (Object.keys(weeks).length ? '<table class="ad-table"><tbody>' + Object.keys(weeks).sort().map(function (w) { return '<tr><td>Semana del ' + fmtD(w) + '</td><td class="nowrap"><b>' + eur(weeks[w]) + '</b></td></tr>'; }).join('') + '</tbody></table>' : '<p class="ad-meta">Sin salidas previstas.</p>') + '</div></div>' +
      stmtCard() + (SHOW_SIM ? simulator(r) : '');
    if (SHOW_SIM) simCalc();
  }
  // El simulador «¿compensa aplazar el pago?» está oculto a propósito (revisar antes de volver a mostrarlo).
  var SHOW_SIM = false;
  function simulator(r) {
    var ex = S.sim || { rate: r * 100, pa: 0, pb: 30, ma: 100, mb: 40, rows: [['Tomate (kg)', 30, 1.8, 2.0], ['Patata (kg)', 20, 1.2, 1.1]] };
    S.sim = ex;
    return '<div class="st-card" id="skSim"><h3>Simulador: ¿compensa aplazar el pago?</h3><p class="ad-meta st-help">Ejemplo editable: dos proveedores para la misma cesta. Sin IVA, transporte ni descuentos, con tasa anual efectiva. El coste del dinero está fijado en un ' + num(r * 100, 0) + ' % anual.</p>' +
      '<table class="ad-table"><thead><tr><th>Producto</th><th>Cantidad</th><th>Prov. A €/u</th><th>Prov. B €/u</th></tr></thead><tbody>' + ex.rows.map(function (rw, i) { return '<tr><td><input class="sk-in w" data-sim="r' + i + '0" value="' + esc(rw[0]) + '"></td><td><input class="sk-in" type="number" step="any" data-sim="r' + i + '1" value="' + rw[1] + '"></td><td><input class="sk-in" type="number" step="any" data-sim="r' + i + '2" value="' + rw[2] + '"></td><td><input class="sk-in" type="number" step="any" data-sim="r' + i + '3" value="' + rw[3] + '"></td></tr>'; }).join('') + '</tbody></table>' +
      '<div class="ad-grid" style="margin-top:0.6rem"><label class="ad-field"><span>Pago A (días)</span><input type="number" data-sim="pa" value="' + ex.pa + '"></label><label class="ad-field"><span>Pago B (días)</span><input type="number" data-sim="pb" value="' + ex.pb + '"></label><label class="ad-field"><span>Mínimo A (€)</span><input type="number" data-sim="ma" value="' + ex.ma + '"></label><label class="ad-field"><span>Mínimo B (€)</span><input type="number" data-sim="mb" value="' + ex.mb + '"></label><label class="ad-field"><span>Coste capital anual (%)</span><input type="number" step="0.5" data-sim="rate" value="' + ex.rate + '"></label></div><div id="skSimOut"></div></div>';
  }
  function simCalc() {
    var ex = S.sim, ta = 0, tb = 0; ex.rows.forEach(function (rw) { ta += rw[1] * rw[2]; tb += rw[1] * rw[3]; });
    var k = ex.rate / 100, pv = function (v, d) { return v / Math.pow(1 + k, d / 365); }, pa = pv(ta, ex.pa), pb = pv(tb, ex.pb), okA = ta >= ex.ma, okB = tb >= ex.mb;
    var best = (okA ? pa : Infinity) <= (okB ? pb : Infinity) ? 'A' : 'B';
    var out = document.getElementById('skSimOut'); if (!out) return;
    out.innerHTML = '<table class="ad-table"><tbody><tr><td><b>Proveedor A</b></td><td>' + eurN(ta) + ' · valor actual ' + eurN(pa) + '</td><td>' + (okA ? 'cumple el mínimo' : '<span class="sk-tag sk-red">no alcanza el mínimo</span>') + '</td></tr><tr><td><b>Proveedor B</b></td><td>' + eurN(tb) + ' · valor actual ' + eurN(pb) + '</td><td>' + (okB ? 'cumple el mínimo' : '<span class="sk-tag sk-red">no alcanza el mínimo</span>') + '</td></tr></tbody></table><p><b>Mejor opción: proveedor ' + best + '.</b> Valor del aplazamiento de B: ' + eurN(tb - pb) + '. Es un valor financiero estimado, no un ahorro contable.</p>';
  }
  root.addEventListener('input', function (e) {
    var k = e.target.dataset && e.target.dataset.sim; if (!k || !S.sim) return;
    var m = /^r(\d)(\d)$/.exec(k); if (m) S.sim.rows[+m[1]][+m[2]] = +m[2] === 0 ? e.target.value : (parseFloat(e.target.value) || 0); else S.sim[k] = parseFloat(e.target.value) || 0;
    simCalc();
  });

  // ── Pagos: se dan por pagados solo cuando el recibo aparece en el extracto del banco ──
  function oCents(o) { return o.albaran_cents != null ? +o.albaran_cents : +o.total_cents; }
  function supByName(n) { var k = norm(n).trim(); if (!k) return null; for (var i = 0; i < S.sup.length; i++) if (norm(S.sup[i].name).trim() === k) return S.sup[i]; return null; }
  function supByConcept(c) {
    var k = ' ' + norm(c) + ' ', best = null, bs = 0, tie = false;
    S.sup.forEach(function (x) {
      var al = norm(x.bank_alias).trim(), sc = al && k.indexOf(al) !== -1 ? 10 : toks(x.name).filter(function (w) { return w.length >= 5 && !/^(distribuciones|alimentacion|suministros|frutas|carnicas|pescados|bebidas|valencia)$/.test(w) && k.indexOf(' ' + w) !== -1; }).length;
      if (sc > bs) { bs = sc; best = x; tie = false; } else if (sc === bs && sc > 0) tie = true;
    });
    return tie ? null : best;
  }
  // Busca qué pedidos suman el importe del cargo (con o sin IVA). Devuelve el grupo más pequeño que cuadra.
  function exactSubset(cand, cents) {
    var c = cand.slice(0, 12), best = null;
    [1, 1.04, 1.1, 1.21].forEach(function (rate) {
      for (var mask = 1; mask < (1 << c.length); mask++) {
        var sum = 0, n = 0, pick = [];
        for (var i = 0; i < c.length; i++) if (mask & (1 << i)) { sum += oCents(c[i]); n++; pick.push(c[i]); }
        if (n > 6 || Math.abs(Math.round(sum * rate) - cents) > 2 + n) continue;
        if (!best || n < best.orders.length || (n === best.orders.length && rate < best.rate)) best = { orders: pick, rate: rate };
      }
    });
    return best;
  }
  function matchStatement(res) {
    var unpaid = S.orders.filter(function (o) { return o.status === 'recibido' && !o.paid_at; }), used = {}, out = [];
    (res.lines || []).slice().sort(function (a, b2) { return a.date.localeCompare(b2.date); }).forEach(function (ln) {
      var sup = supByName(ln.supplier) || supByConcept(ln.concept), cents = Math.round(ln.amount * 100);
      var cand = sup ? unpaid.filter(function (o) { return o.supplier_id === sup.id && !used[o.id]; }).sort(function (a, b2) { return String(a.due_on || a.ordered_on).localeCompare(String(b2.due_on || b2.ordered_on)); }) : [];
      var hit = sup && cand.length ? exactSubset(cand, cents) : null;
      if (hit) { hit.orders.forEach(function (o) { used[o.id] = true; }); out.push({ ln: ln, sup: sup, orders: hit.orders, rate: hit.rate, cand: cand }); }
      else out.push({ ln: ln, sup: sup, orders: [], cand: cand });
    });
    out.missing = unpaid.filter(function (o) { return !used[o.id] && o.due_on && o.due_on <= (res.period_to && res.period_to < today() ? res.period_to : today()); });
    return out;
  }
  function pickStatement() {
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.pdf,.csv,.txt,.tsv,.n43,.q43,application/pdf,text/*,image/*';
    inp.addEventListener('change', function () { var f = inp.files && inp.files[0]; if (f) runStatement(f); });
    inp.click();
  }
  // BBVA (banca de empresas) descarga a veces el PDF metido en un envoltorio «multipart», y así no se puede leer.
  // Devuelve dónde empieza y acaba el PDF de dentro, o null si el archivo ya está limpio (o no lleva ningún PDF).
  function findPdf(b) {
    function at(i, t) { for (var k = 0; k < t.length; k++) if (b[i + k] !== t.charCodeAt(k)) return false; return true; }
    var start = -1, i, end = b.length;
    for (i = 0; i < Math.min(b.length, 4096); i++) if (at(i, '%PDF-')) { start = i; break; }
    if (start <= 0) return null;
    for (i = b.length - 5; i > start; i--) if (at(i, '%%EOF')) { end = i + 5; break; }
    return [start, end];
  }
  function cleanPdf(f) {
    return f.arrayBuffer().then(function (buf) {
      var b = new Uint8Array(buf), r = findPdf(b);
      return r ? new Blob([b.subarray(r[0], r[1])], { type: 'application/pdf' }) : f;
    });
  }
  function runStatement(f) {
    var ext = (f.name.split('.').pop() || '').toLowerCase();
    if (/^(xls|xlsx|ods|numbers)$/.test(ext)) { flash('Ese formato no lo leo: descarga el extracto del banco en PDF o CSV.', 'error'); return; }
    if (!S.orders.some(function (o) { return o.status === 'recibido' && !o.paid_at; })) { flash('No hay pedidos recibidos pendientes de pago con los que comparar el extracto.', 'error'); return; }
    var wait = modal('<h2>Leyendo extracto…</h2><p class="ad-meta">Puede tardar hasta un minuto. El archivo solo se usa para leerlo y no se guarda.</p>' + WAIT_HTML); waitTick(wait);
    var asText = /^(csv|txt|tsv|n43|q43)$/.test(ext) || /^text\//.test(f.type);
    var get = asText ? f.text().then(function (t) { return { kind: 'text', data: t }; }) : cleanPdf(f).then(function (clean) { return new Promise(function (ok, ko) { var r = new FileReader(); r.onload = function () { ok({ kind: 'file', data: String(r.result).split(',')[1], media_type: ext === 'pdf' || f.type === 'application/pdf' ? 'application/pdf' : (f.type || 'image/jpeg') }); }; r.onerror = function () { ko(new Error('No se ha podido abrir el archivo.')); }; r.readAsDataURL(clean); }); });
    var names = S.sup.filter(function (x) { return x.active; }).map(function (x) { return { name: x.name, alias: x.bank_alias || '' }; });
    get.then(function (pl) { return callFn('stock-extracto', Object.assign({ suppliers: names }, pl)); }).then(function (r) {
      wait.remove();
      if (r.ok) { openStatementReview(f.name, r.d); return; }
      var d = r.d || {}; flash(d.error === 'not_configured' ? 'La lectura de extractos aún no está activada en el servidor.' : d.error === 'too_big' ? 'El archivo es demasiado grande: sube el extracto de un solo mes, o un CSV.' : d.error === 'unreadable' || d.error === 'read_failed' ? 'No he podido leer el extracto. Prueba con el PDF o el CSV que descarga el banco.' : r.status === 404 ? 'La lectura de extractos aún no está instalada en el servidor.' : d.error === 'forbidden' ? 'No tienes permiso para subir extractos.' : 'No se ha podido leer el extracto (' + r.status + ').', 'error');
    }).catch(function (x) { wait.remove(); flash(x.message || 'No se ha podido leer el extracto.', 'error'); });
  }
  function openStatementReview(name, res) {
    var M = matchStatement(res), ok = M.filter(function (x) { return x.orders.length; }), no = M.filter(function (x) { return !x.orders.length; });
    function ordLabel(o) { return fmtD(o.ordered_on) + ' · ' + eur(oCents(o)) + (o.albaran_ref ? ' · albarán ' + esc(o.albaran_ref) : ''); }
    var missing = M.missing.filter(function (o) { return !res.period_from || o.due_on >= addDays(res.period_from, -45); });
    var html = '<h2>Extracto: ' + M.length + ' cargo' + (M.length === 1 ? '' : 's') + ' de proveedores</h2><p class="ad-meta">' + esc(name) + (res.period_from ? ' · del ' + fmtD(res.period_from) + ' al ' + fmtD(res.period_to || res.period_from) : '') + (res.account ? ' · ' + esc(res.account) : '') + '. Lo leído es una propuesta: marca solo lo que veas correcto.</p>' + (res.truncated ? '<p class="ad-msg is-error">El extracto es muy largo y se ha leído solo una parte. Sube uno más corto (por semanas) para comprobar el resto.</p>' : '') +
      '<h3>Pagos que cuadran (' + ok.length + ')</h3>' + (ok.length ? '<table class="ad-table sk-rt"><tbody>' + ok.map(function (x) { var i = M.indexOf(x); return '<tr><td data-l="Marcar"><input type="checkbox" class="stP" data-li="' + i + '" data-oids="' + x.orders.map(function (o) { return o.id; }).join(',') + '" checked></td><td data-l="Fecha" class="nowrap">' + fmtD(x.ln.date) + '</td><td data-l="Concepto">' + esc(x.ln.concept) + '</td><td data-l="Importe" class="nowrap"><b>' + eurN(x.ln.amount) + '</b></td><td data-l="Pedidos"><b>' + esc(x.sup.name) + '</b>' + (x.rate > 1 ? ' <span class="ad-meta">(con IVA ' + Math.round((x.rate - 1) * 100) + ' %)</span>' : '') + '<br><span class="ad-meta">' + x.orders.map(ordLabel).join(' + ') + '</span></td></tr>'; }).join('') + '</tbody></table>' : '<p class="ad-meta">Ningún cargo coincide exactamente con pedidos recibidos.</p>') +
      (no.length ? '<h3>Cargos que no cuadran con ningún pedido (' + no.length + ')</h3><p class="ad-meta st-help">Pueden ser de otro proveedor o de varios pedidos con IVA mixto. Si corresponde a pedidos recibidos, márcalos.</p>' + no.map(function (x) { var i = M.indexOf(x); return '<div class="sk-row sk-stl"><div><b>' + fmtD(x.ln.date) + ' · ' + eurN(x.ln.amount) + '</b><br><span class="ad-meta">' + esc(x.ln.concept) + (x.sup ? ' · ' + esc(x.sup.name) : ' · proveedor sin identificar') + '</span>' + (x.cand.length ? x.cand.slice(0, 10).map(function (o) { return '<label class="sk-chk2"><input type="checkbox" class="stC" data-li="' + i + '" data-oid="' + o.id + '"> ' + ordLabel(o) + '</label>'; }).join('') : '') + '</div></div>'; }).join('') : '') +
      '<h3>Recibos vencidos que no aparecen (' + missing.length + ')</h3>' + (missing.length ? '<p class="ad-meta st-help">Deberían haberse cobrado ya y no los veo en este extracto. Revisa si faltan o si el proveedor aún no los ha pasado.</p><table class="ad-table"><tbody>' + missing.map(function (o) { var sp = byId(S.sup, o.supplier_id); return '<tr><td><b>' + esc(sp ? sp.name : '—') + '</b><br><span class="ad-meta">vencía ' + fmtD(o.due_on) + '</span></td><td class="nowrap">' + eur(oCents(o)) + '</td><td><span class="sk-tag sk-red">no aparece</span></td></tr>'; }).join('') + '</tbody></table>' : '<p class="ad-meta">Todo lo vencido aparece en el extracto.</p>') +
      '<div class="sk-act"><button type="button" class="ad-btn" id="stGo">Marcar como pagados los seleccionados</button><button type="button" class="ad-btn is-ghost" data-close>Cerrar</button></div>';
    modal(html, function (m) {
      var go = m.querySelector('#stGo');
      function count() { var n = 0; [].forEach.call(m.querySelectorAll('.stP:checked'), function (c) { n += c.dataset.oids.split(',').length; }); n += m.querySelectorAll('.stC:checked').length; go.textContent = n ? 'Marcar ' + n + ' pedido' + (n === 1 ? '' : 's') + ' como pagado' + (n === 1 ? '' : 's') : 'Guardar la revisión'; return n; }
      m.addEventListener('change', count); count();
      go.addEventListener('click', function () {
        var jobs = [];
        [].forEach.call(m.querySelectorAll('.stP:checked'), function (c) { c.dataset.oids.split(',').forEach(function (id) { jobs.push([id, M[+c.dataset.li].ln]); }); });
        [].forEach.call(m.querySelectorAll('.stC:checked'), function (c) { jobs.push([c.dataset.oid, M[+c.dataset.li].ln]); });
        go.disabled = true;
        Promise.all(jobs.map(function (j) { return api('stock_orders?id=eq.' + j[0], { method: 'PATCH', body: { paid_at: new Date(j[1].date + 'T12:00:00Z').toISOString(), paid_ref: (j[1].concept + ' · ' + eurN(j[1].amount)).slice(0, 200) }, prefer: 'return=minimal' }); }))
          .then(function () { return api('stock_settings?on_conflict=key', { method: 'POST', body: [{ key: 'last_statement', value: { name: name, from: res.period_from || '', to: res.period_to || '', at: today(), paid: jobs.length } }], prefer: 'resolution=merge-duplicates,return=minimal' }).catch(function () { /* solo informativo */ }); })
          .then(function () { m.remove(); return reload(jobs.length ? jobs.length + ' pedido' + (jobs.length === 1 ? '' : 's') + ' comprobado' + (jobs.length === 1 ? '' : 's') + ' en el extracto y marcado' + (jobs.length === 1 ? '' : 's') + ' como pagado' + (jobs.length === 1 ? '' : 's') + '.' : 'Revisión guardada.'); })
          .catch(function (x) { go.disabled = false; fail(x); });
      });
    });
  }
  function stmtCard() {
    var t = today(), due = S.orders.filter(function (o) { return o.status === 'recibido' && !o.paid_at && o.due_on && o.due_on <= t; }).sort(function (a, b2) { return a.due_on.localeCompare(b2.due_on); });
    var paid = S.orders.filter(function (o) { return o.paid_at; }).sort(function (a, b2) { return b2.paid_at.localeCompare(a.paid_at); }).slice(0, 8), ls = S.set.last_statement;
    return '<div class="st-card"><div class="sk-guide-h"><h3>Pagos comprobados con el extracto</h3>' + btn('data-act="stmt"', 'Subir extracto bancario') + '</div>' +
      '<p class="ad-meta st-help">Un pedido solo se marca como pagado cuando su recibo aparece en el extracto del banco. Sube el PDF o CSV del banco a final de mes, o cuando quieras comprobar vencimientos.' + (ls && ls.at ? ' Último extracto revisado: <b>' + esc(ls.name || '') + '</b>' + (ls.from ? ' (' + fmtD(ls.from) + ' → ' + fmtD(ls.to || ls.from) + ')' : '') + ', el ' + fmtD(ls.at) + '.' : ' Aún no has subido ninguno.') + '</p>' +
      (due.length ? '<h4>Vencidos pendientes de comprobar (' + due.length + ')</h4><table class="ad-table sk-t2"><tbody>' + due.map(function (o) { var sp = byId(S.sup, o.supplier_id); return '<tr><td><b>' + esc(sp ? sp.name : '—') + '</b><br><span class="ad-meta">vencía ' + fmtD(o.due_on) + '</span></td><td class="nowrap">' + eur(oCents(o)) + '</td><td><span class="sk-tag sk-amb">falta comprobar</span></td></tr>'; }).join('') + '</tbody></table>' : '<p class="ad-meta">No hay vencimientos pendientes de comprobar.</p>') +
      (paid.length ? '<details style="margin-top:0.6rem"><summary class="ad-meta">Últimos pagos comprobados</summary><table class="ad-table sk-t2"><tbody>' + paid.map(function (o) { var sp = byId(S.sup, o.supplier_id); return '<tr><td><b>' + esc(sp ? sp.name : '—') + '</b><br><span class="ad-meta">' + esc(o.paid_ref || '') + '</span></td><td class="nowrap">' + fmtD(o.paid_at.slice(0, 10)) + '</td><td class="nowrap">' + eur(oCents(o)) + '</td></tr>'; }).join('') + '</tbody></table></details>' : '') + '</div>';
  }

  // ─── Ficha de producto: previsión, consumo y ventas reales, en qué artículos se usa y de quién se compra ───
  function fq(it, q) {
    var u = it.unit;
    if (u === 'kg') return q > 0 && q < 1 ? num(q * 1000, 0) + ' g' : num(q, 2) + ' kg';
    if (u === 'l') return q > 0 && q < 1 ? num(q * 100, 0) + ' cl' : num(q, 2) + ' L';
    return num(q, 2) + ' ud';
  }
  // Periodo de la ficha: 1 día, 1 semana, 1 mes o personalizado. Lo pasado se muestra con datos reales; lo que va de hoy en adelante, con la previsión.
  var PD_K = [['1', '1 día'], ['7', '1 semana'], ['30', '1 mes'], ['c', 'Personalizado']];
  function pdRange() {
    var P = S.pdP || (S.pdP = { k: '7', from: '', to: '' }), t = today(), past, fut, f, e, tmp;
    if (P.k === 'c') {
      f = P.from || addDays(t, -7); e = P.to || addDays(t, 7); if (e < f) { tmp = f; f = e; e = tmp; }
      past = f < t ? [f, e < t ? e : addDays(t, -1)] : null; fut = e >= t ? [f > t ? f : t, e] : null;
    } else { var n = +P.k; past = [addDays(t, -n), addDays(t, -1)]; fut = [t, addDays(t, n - 1)]; }
    var lim = addDays(t, HORIZON - 1), clamped = false;
    if (fut && fut[1] > lim) { clamped = true; fut = fut[0] > lim ? null : [fut[0], lim]; }
    if (past && diff(past[0], past[1]) > 364) past = [addDays(past[1], -364), past[1]];
    return { past: past, fut: fut, clamped: clamped, from: P.from || addDays(t, -7), to: P.to || addDays(t, 7) };
  }
  function locBox(it) {
    var ls = locsOf(it); if (ls.length < 2 && !can('stock_count')) return '';
    return '<p class="ad-meta pd-locs"><b>Dónde está:</b> ' + (ls.length ? ls.map(function (x) { return LOC[x.loc] + ' ' + num(x.stock) + ' ' + unit(it); }).join(' · ') : 'sin stock') + (can('stock_count') && ls.length ? ' <button type="button" class="ad-btn is-small is-ghost" data-mvloc>Mover de ubicación</button>' : '') + '</p>';
  }
  function openMoveLoc(it) {
    var ls = locsOf(it).filter(function (x) { return x.stock > 0; }); if (!ls.length) { flash('Este producto no tiene stock que mover.', 'error'); return; }
    modal('<h2>Mover de ubicación · ' + esc(it.name) + '</h2><p class="ad-msg is-error" id="mlMsg" hidden></p><p class="ad-meta">El total no cambia: solo se reparte de otra forma entre ubicaciones.</p>' +
      '<div class="ad-grid"><label class="ad-field"><span>De</span><select id="mlFrom">' + ls.map(function (x) { return '<option value="' + x.loc + '">' + LOC[x.loc] + ' (' + num(x.stock) + ' ' + unit(it) + ')</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>A</span><select id="mlTo"></select></label>' +
      '<label class="ad-field"><span>Cantidad (' + unit(it) + ')</span><input id="mlQty" type="number" step="any" min="0"></label></div>' +
      '<div class="ad-actions" style="display:flex;gap:0.5rem"><button type="button" class="ad-btn" id="mlSave">Mover</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div>', function (m) {
      function sync() { var f = m.querySelector('#mlFrom').value, t = m.querySelector('#mlTo'), cur = t.value; t.innerHTML = Object.keys(LOC).filter(function (k) { return k !== f; }).map(function (k) { return '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + LOC[k] + '</option>'; }).join(''); var x = ls.filter(function (z) { return z.loc === f; })[0]; if (x && !m.querySelector('#mlQty').value) m.querySelector('#mlQty').value = Math.round(x.stock * 10000) / 10000; }
      m.querySelector('#mlFrom').addEventListener('change', function () { m.querySelector('#mlQty').value = ''; sync(); }); sync();
      m.querySelector('#mlSave').addEventListener('click', function () {
        var q = parseFloat(m.querySelector('#mlQty').value), f = m.querySelector('#mlFrom').value, x = ls.filter(function (z) { return z.loc === f; })[0], msg = m.querySelector('#mlMsg');
        if (!(q > 0)) { msg.textContent = 'Indica la cantidad.'; msg.hidden = false; return; }
        if (x && q > x.stock + 1e-9) { msg.textContent = 'En ' + LOC[f] + ' solo hay ' + num(x.stock) + ' ' + unit(it) + '.'; msg.hidden = false; return; }
        var self = this; self.disabled = true;
        api('rpc/stock_move_location', { method: 'POST', body: { p_item: it.id, p_from: f, p_to: m.querySelector('#mlTo').value, p_qty: q } }).then(function () { m.remove(); return reload('Stock movido de ' + LOC[f] + ' a ' + LOC[m.querySelector('#mlTo').value] + '.'); }).catch(function (e) { self.disabled = false; msg.textContent = 'No se ha podido mover: ' + (e && e.message || e); msg.hidden = false; });
      });
    });
  }
  function openProduct(it) {
    if (!it) return;
    var st = status(it), cov = coverage(it), rd = ruptureDate(it), cost = curCost(it), t = today(), sup = {}, mvFrom = null, mvData = [], salesData = [];
    S.sup.forEach(function (s) { sup[s.id] = s; });
    var uses = S.lines.filter(function (l) { return l.item_id === it.id; }).map(function (l) {
      var r = byId(S.recipes, l.recipe_id); if (!r || r.active === false) return null;
      var lk = agLink(r), price = recipePrice(r), net = price / 100 / vatOf(lk), rc = recipeCost(r), part = +l.qty * cost;
      return { r: r, lk: lk, q: +l.qty, part: part, share: rc > 0 ? part / rc : 0, price: price, margin: net > 0 && rc > 0 ? (net - rc) / net : null };
    }).filter(Boolean).sort(function (a, b2) { return b2.share - a.share; });
    var dem7 = [], dd; for (dd = 1; dd <= 7; dd++) { var o = S.cons[it.id] && S.cons[it.id][dd]; dem7.push(o && o.n ? +o.s / o.n : 0); }
    var mx7 = Math.max.apply(null, dem7.concat([0.0001]));
    var offs = S.offers.filter(function (o) { return o.item_id === it.id && o.active !== false; }).sort(function (a, b2) { return offCost(a) - offCost(b2); });
    var lg = plog()[it.id] || {}, hist = []; Object.keys(lg).forEach(function (k) { lg[k].forEach(function (e, i) { if (i > 0 || lg[k].length === 1) hist.push(e); }); }); hist.sort(function (a, b2) { return a.t < b2.t ? 1 : -1; });
    var ex = expiry().byItem[it.id], dm = model(it);
    var src = dm.days >= 1 ? 'Aprendida de <b>' + dm.days + '</b> ' + (dm.days === 1 ? 'día' : 'días') + ' de consumo real (pesa un ' + Math.round(dm.w * 100) + ' % en el cálculo; el resto es tu estimación de ' + num(+it.daily_use) + ' ' + unit(it) + '/día).' : 'Todavía no hay consumo real: se usa tu estimación de <b>' + num(+it.daily_use) + ' ' + unit(it) + '/día</b>' + (dm.prior === 'ia' ? ' con el reparto semanal aprendido por la IA.' : dm.prior === 'manual' ? ' con tu reparto por días.' : '.');
    function perBar() {
      var P = S.pdP || (S.pdP = { k: '7', from: '', to: '' }), R = pdRange();
      return '<div class="pd-per" role="group" aria-label="Periodo">' + PD_K.map(function (k) { return '<button type="button" class="pd-chip" data-pdk="' + k[0] + '" aria-pressed="' + (P.k === k[0]) + '">' + k[1] + '</button>'; }).join('') +
        (P.k === 'c' ? '<span class="pd-cu"><label>Del <input type="date" data-pdd="from" value="' + R.from + '"></label><label>al <input type="date" data-pdd="to" value="' + R.to + '"></label></span>' : '') + '</div>';
    }
    function fcHtml(R) {
      if (!R.fut) return '<p class="ad-meta">Este periodo es todo pasado: mira abajo el consumo real. La previsión va de hoy hacia delante.</p>';
      var p = project(it), i0 = diff(t, R.fut[0]), n = diff(R.fut[0], R.fut[1]) + 1, i1 = i0 + n - 1, tot = 0, inc = 0, i, bad = null;
      for (i = i0; i <= i1; i++) { tot += p.dem[i]; inc += p.inc[i]; if (bad === null && p.end[i] < -1e-9) bad = p.dates[i]; }
      var hi = Math.max.apply(null, p.start.slice(i0, i1 + 1).map(function (x) { return Math.max(x, 0); }).concat([+it.safety, 0.0001])), many = n > 21;
      return '<div class="pd-tot"><span>Consumo previsto <b>' + fq(it, tot) + '</b>' + (n > 1 ? ' · media ' + fq(it, tot / n) + '/día' : '') + '</span><span>Entregas en camino <b>' + fq(it, inc) + '</b></span><span>Stock al final <b>' + fq(it, p.end[i1]) + '</b></span>' + (bad ? '<span class="sk-warn">Se agota el <b>' + fmtD(bad) + '</b></span>' : '<span>Sin rotura prevista</span>') + '</div>' +
        '<div class="pd-days" style="grid-template-columns:repeat(' + n + ',minmax(0,1fr))">' + p.dates.slice(i0, i1 + 1).map(function (d, j) {
          var k = i0 + j, e = p.end[k], h = Math.max(2, Math.round(Math.max(p.start[k], 0) / hi * 56)), cls = e < -1e-9 ? 'is-neg' : e < +it.safety ? 'is-low' : '';
          return '<div class="pd-d' + (dow(d) > 5 ? ' is-we' : '') + '" title="' + fmtD(d) + ': demanda ' + fq(it, p.dem[k]) + ', stock al cierre ' + fq(it, e) + '">' + (many ? '' : '<span class="pd-v">' + (p.dem[k] ? num(p.dem[k], p.dem[k] < 10 ? 1 : 0) : '·') + '</span>') + '<i class="' + cls + '" style="height:' + h + 'px"></i>' + (p.inc[k] && !many ? '<em>+' + num(p.inc[k], 0) + '</em>' : '') + '<small>' + (many ? (j % 5 === 0 ? d.slice(8) : '') : DL[dow(d) - 1] + '<br>' + d.slice(8)) + '</small></div>';
        }).join('') + '</div><p class="ad-meta">' + (R.clamped ? 'La previsión llega hasta ' + HORIZON + ' días. ' : '') + 'Barras = stock al empezar el día' + (many ? '' : ' · número = consumo previsto (' + unit(it) + ') · <b>+n</b> = entrega de un pedido en camino') + '.</p>';
    }
    function realHtml(R) {
      if (!R.past) return '<p class="ad-meta">Este periodo es todo futuro: aún no hay consumo real que mostrar.</p>';
      var from = R.past[0], to = R.past[1], by = {}, cons = 0, waste = 0, ent = 0, k, days = [], d;
      mvData.forEach(function (x) { var dy = isoLocal(x.moved_at); if (dy < from || dy > to) return; if (x.kind === 'consumo') { by[dy] = (by[dy] || 0) - +x.qty; cons -= +x.qty; } if (x.kind === 'merma') waste -= +x.qty; if (x.kind === 'entrada') ent += +x.qty; });
      for (d = from; d <= to; d = addDays(d, 1)) days.push(d);
      var mxd = Math.max.apply(null, days.map(function (x) { return by[x] || 0; }).concat([0.0001])), sq = {}, nd = days.length;
      salesData.forEach(function (s) { if (s.day >= from && s.day <= to) sq[s.recipe_id] = (sq[s.recipe_id] || 0) + +s.qty; });
      return '<div class="pd-hist">' + days.map(function (x) { return '<i class="' + (dow(x) > 5 ? 'is-we' : '') + '" style="height:' + Math.max(2, Math.round((by[x] || 0) / mxd * 44)) + 'px" title="' + fmtD(x) + ': ' + fq(it, by[x] || 0) + '"></i>'; }).join('') + '</div><p class="ad-meta">Consumo del ' + fmtD(from) + ' al ' + fmtD(to) + ' (' + nd + ' día' + (nd === 1 ? '' : 's') + ').</p>' +
        '<div class="pd-tot"><span>Consumido <b>' + fq(it, cons) + '</b>' + (nd > 1 ? ' · media ' + fq(it, cons / nd) + '/día' : '') + '</span><span>Entradas <b>' + fq(it, ent) + '</b></span><span>Mermas <b>' + fq(it, waste) + '</b>' + (cons > 0 && waste > 0 ? ' (' + Math.round(waste / (cons + waste) * 100) + ' %)' : '') + '</span></div>' +
        (uses.length ? '<p class="ad-meta" style="margin-top:.5rem">' + (Object.keys(sq).length ? '<b>Ventas registradas:</b> ' + uses.filter(function (x) { return sq[x.r.id]; }).map(function (x) { return esc(x.r.name) + ' ' + num(sq[x.r.id], 0) + ' ud'; }).join(' · ') : 'No hay ventas registradas de estos artículos en el periodo.') + '</p>' : '') +
        (mvData.length ? '<details style="margin-top:.5rem"><summary class="ad-meta">Últimos movimientos</summary><table class="ad-table"><tbody>' + mvData.filter(function (x) { var dy = isoLocal(x.moved_at); return x.kind !== 'consumo' && dy >= from && dy <= to; }).slice(0, 8).map(function (x) { return '<tr><td class="nowrap">' + fmtD(isoLocal(x.moved_at)) + '</td><td>' + esc(x.kind) + '</td><td class="nowrap">' + (+x.qty > 0 ? '+' : '') + fq(it, +x.qty) + '</td><td>' + esc(x.note || x.ref || '') + '</td></tr>'; }).join('') + '</tbody></table></details>' : '');
    }
    var m = modal('<h2 class="ad-sub">' + esc(it.name) + '</h2><p class="ad-meta">' + esc(it.category || 'Sin categoría') + ' · ' + LOC[it.location] + (locsOf(it).length > 1 ? ' (habitual)' : '') + '</p>' + locBox(it) + '<div class="pd-tags">' + tag(st) + (ex ? ' <span class="sk-tag ' + (ex === 'expired' ? 'sk-red' : 'sk-amb') + '">' + (ex === 'expired' ? 'Caducado' : 'Caduca pronto') + '</span>' : '') + '</div>' +
      '<div class="sk-kpis st-kpis pd-kpis">' + kpi('Stock', num(+it.stock) + ' ' + unit(it), 'mínimo ' + num(+it.safety) + ' ' + unit(it)) + kpi('Cobertura', cov === Infinity ? '+' + HORIZON + ' d' : dias(cov), rd ? 'se agota el ' + fmtD(rd) : 'sin rotura prevista', st === 'critico' ? 'sk-k-red' : st === 'reponer' || st === 'bajo' ? 'sk-k-amb' : 'sk-k-grn') +
      kpi('Coste actual', cost ? eurU(cost) + '/' + unit(it) : '—', cost ? 'valor en stock ' + eurN(Math.max(0, +it.stock) * cost) : 'sin tarifa') + kpi('Se usa en', uses.length + ' artículo' + (uses.length === 1 ? '' : 's'), uses.length ? 'ver abajo' : 'sin escandallo') + '</div>' +
      '<div id="pdBar">' + perBar() + '</div>' +
      '<div class="st-card"><h3>Previsión</h3><p class="ad-meta">' + src + '</p><div id="pdFc"></div></div>' +
      '<div class="st-card"><h3>Consumo y ventas reales</h3><div class="pd-wk">' + dem7.map(function (v, i) { return '<div><i style="height:' + Math.max(2, Math.round(v / mx7 * 44)) + 'px"></i><b>' + (v ? num(v, v < 10 ? 1 : 0) : '·') + '</b><small>' + DL[i] + '</small></div>'; }).join('') + '</div><p class="ad-meta">Media de consumo por día de la semana (' + unit(it) + '), de las últimas semanas.</p><div id="pdReal"><p class="ad-meta">Cargando movimientos y ventas…</p></div></div>' +
      '<div class="st-card"><h3>En qué artículos se usa</h3>' + (uses.length ? '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Artículo</th><th>Cantidad</th><th>Coste aquí</th><th>% del coste</th><th>PVP</th><th>Margen</th></tr></thead><tbody>' + uses.map(function (x) {
        return '<tr><td><b>' + esc(x.r.name) + '</b>' + (x.lk ? ' <span class="sk-tag sk-gry">Ágora</span>' : '') + '</td><td class="nowrap"><b>' + fq(it, x.q) + '</b></td><td class="nowrap">' + eurU(x.part) + '</td><td>' + Math.round(x.share * 100) + ' %</td><td class="nowrap">' + (x.price ? eur(x.price) : '—') + '</td><td>' + (x.margin == null ? '—' : pct1(x.margin)) + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<p class="ad-meta">Este producto aún no está en ningún escandallo. Añádelo en «Escandallos» indicando cuánto lleva cada artículo (p. ej. 10 g en la tostada de aguacate, 5 cl en un gin-tonic).</p>') + '</div>' +
      '<div class="st-card"><h3>Proveedores y precios</h3>' + (offs.length ? '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Proveedor</th><th>Formato</th><th>Precio</th><th>Por ' + unit(it) + '</th><th>PVP rec.</th></tr></thead><tbody>' + offs.map(function (o, i) {
        var s = sup[o.supplier_id];
        return '<tr><td>' + esc(s ? s.name : '—') + (i === 0 && offs.length > 1 ? ' <span class="sk-tag sk-grn">más barato</span>' : '') + '</td><td>' + esc(o.format || '') + '</td><td class="nowrap">' + eur(+o.price_cents) + '</td><td class="nowrap">' + eurU(offCost(o)) + '</td><td>' + (+o.rrp_cents ? eur(+o.rrp_cents) : '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<p class="ad-meta">Sin tarifa de ningún proveedor.</p>') + (hist.length ? '<p class="ad-meta" style="margin-top:.6rem"><b>Cambios de precio:</b> ' + hist.slice(0, 6).map(function (e) { return fmtD(e.d) + ' ' + eurU(e.c) + '/' + unit(it) + (sup[e.sup] ? ' (' + esc(sup[e.sup].name) + ')' : ''); }).join(' · ') + '</p>' : '') + '</div>' +
      '<div class="sk-act">' + (can('stock_edit') ? '<button type="button" class="ad-btn is-small" data-edit>Editar producto</button>' : '') + (can('stock_edit') && agUnits().list.length ? '<button type="button" class="ad-btn is-small is-ghost" data-agsc>Crear escandallo Ágora</button>' : '') + '<button type="button" class="ad-btn is-small is-ghost" data-close>Cerrar</button></div>', function (m) {
      var ed = m.querySelector('[data-edit]'); if (ed) ed.addEventListener('click', function () { m.remove(); openItem(it); });
      var ml = m.querySelector('[data-mvloc]'); if (ml) ml.addEventListener('click', function () { m.remove(); openMoveLoc(it); });
      var ags = m.querySelector('[data-agsc]'); if (ags) ags.addEventListener('click', function () { m.remove(); openAgPick(it); });
    });
    var rids = dedupe(uses.map(function (x) { return x.r.id; }));
    // Los movimientos y las ventas se piden para el tramo pasado que haga falta; solo se vuelve a pedir si se amplía hacia atrás.
    function paint() {
      var R = pdRange(), fc = m.querySelector('#pdFc'), re = m.querySelector('#pdReal'); if (!fc || !document.body.contains(m)) return;
      fc.innerHTML = fcHtml(R);
      if (!R.past) { re.innerHTML = realHtml(R); return; }
      if (mvFrom !== null && mvFrom <= R.past[0]) { re.innerHTML = realHtml(R); return; }
      re.innerHTML = '<p class="ad-meta">Cargando movimientos y ventas…</p>';
      var want = R.past[0] < addDays(t, -60) ? R.past[0] : addDays(t, -60);
      Promise.all([
        api('stock_movements?select=kind,qty,extra,moved_at,note,ref&item_id=eq.' + it.id + '&moved_at=gte.' + want + 'T00:00:00Z&order=moved_at.desc&limit=5000').catch(function () { return []; }),
        rids.length ? api('stock_sales?select=recipe_id,qty,day,extra&recipe_id=in.(' + rids.join(',') + ')&day=gte.' + want).catch(function () { return []; }) : Promise.resolve([])
      ]).then(function (r) { mvData = r[0] || []; salesData = r[1] || []; mvFrom = want; var R2 = pdRange(); var re2 = m.querySelector('#pdReal'); if (re2 && document.body.contains(m)) re2.innerHTML = realHtml(R2); });
    }
    m.addEventListener('click', function (e) { var c = e.target.closest('[data-pdk]'); if (!c) return; S.pdP.k = c.dataset.pdk; m.querySelector('#pdBar').innerHTML = perBar(); paint(); });
    m.addEventListener('change', function (e) { var c = e.target.closest('[data-pdd]'); if (!c) return; S.pdP[c.dataset.pdd] = c.value; paint(); });
    paint();
  }
  function isoLocal(iso) { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso)); }

  // ─── Márgenes y precios ─────────────────────────────────────────────
  // Coste de reposición de un producto (€ por unidad base): la tarifa activa más barata; sin tarifa, el coste medio.
  function offCost(o) { return +o.price_cents / 100 / +o.pack_qty; }
  function curCost(it) {
    var best = null;
    S.offers.forEach(function (o) { if (o.item_id === it.id && o.active !== false && +o.price_cents > 0 && +o.pack_qty > 0) { var c = offCost(o); if (best === null || c < best) best = c; } });
    return best !== null ? best : (+it.cost || 0);
  }
  // Histórico de tarifas (lo escribe la base cada vez que cambia el precio de una oferta): item → oferta → [{d, c}] por fecha.
  function plog() {
    if (S.pl) return S.pl;
    var by = {};
    (S.plog || []).forEach(function (e) { var g = by[e.item_id] = by[e.item_id] || {}, k = e.offer_id || 'x'; (g[k] = g[k] || []).push({ d: String(e.noted_at).slice(0, 10), c: +e.unit_cost, t: String(e.noted_at), sup: e.supplier_id }); });
    Object.keys(by).forEach(function (k) { Object.keys(by[k]).forEach(function (o) { by[k][o].sort(function (a, b) { return a.t < b.t ? -1 : a.t > b.t ? 1 : 0; }); }); });
    S.pl = by; return by;
  }
  // Coste de reposición que tenía el producto en una fecha. Antes del primer registro se toma el primero que hay.
  function costAt(it, date) {
    var g = plog()[it.id]; if (!g) return curCost(it);
    var best = null;
    Object.keys(g).forEach(function (o) {
      var a = g[o], c = a[0].c;
      for (var i = 0; i < a.length; i++) { if (a[i].d <= date) c = a[i].c; else break; }
      if (best === null || c < best) best = c;
    });
    return best === null ? curCost(it) : best;
  }
  function mgSet(k, d) { var v = S.set[k]; return v != null && v !== '' && !isNaN(+v) ? +v : d; }
  function mgTarget(fam) { var t = S.set.margin_targets; if (t && typeof t === 'object' && t[fam] != null && t[fam] !== '' && !isNaN(+t[fam])) return +t[fam]; return mgSet('target_margin', 70); }
  // Precio de venta (céntimos, IVA incl.) que da el margen m (0-1) sobre el precio sin IVA; sube al siguiente 0,10 € (hasta 10 €) o 0,50 €.
  function pvpFor(cost, vat, m) { if (!(cost > 0) || m >= 0.99) return 0; var c = cost / (1 - m) * vat * 100, step = c < 1000 ? 10 : 50; return Math.ceil(c / step - 1e-9) * step; }
  function eurU(v) { return v.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: v < 1 ? 3 : 2 }); }
  function pct1(v) { return num(v * 100, 1) + ' %'; }

  // Margen de cada producto de la carta con escandallo, comparado con el de hace unas semanas, y subidas de los proveedores.
  function mgn() {
    if (S.mg) return S.mg;
    var t = today(), win = mgSet('margin_window', 60), first = null, rows = [], rises = [], dropPts = mgSet('margin_drop_pts', 3), riseP = mgSet('price_alert_pct', 5);
    (S.plog || []).forEach(function (e) { var d = String(e.noted_at).slice(0, 10); if (first === null || d < first) first = d; });
    var refD = addDays(t, -win); if (first && first > refD) refD = first;
    S.recipes.forEach(function (r) {
      if (!r.active) return;
      var ls = S.lines.filter(function (l) { return l.recipe_id === r.id; }); if (!ls.length) return;
      var lk = agLink(r), price = recipePrice(r), vat = vatOf(lk), net = price / 100 / vat, cost = 0, ref = 0, parts = [];
      ls.forEach(function (l) {
        var it = byId(S.items, l.item_id); if (!it) return;
        var c = curCost(it), c0 = costAt(it, refD);
        cost += +l.qty * c; ref += +l.qty * c0; parts.push({ it: it, qty: +l.qty, c: c, c0: c0, v: +l.qty * c });
      });
      var fam = lk ? lk.fam : (parts[0] && parts[0].it.category) || 'Sin familia';
      var x = { r: r, id: r.id, name: r.name, fam: fam, price: price, net: net, vat: vat, cost: cost, ref: ref, parts: parts, target: mgTarget(fam), linked: !!lk };
      x.m = net > 0 && cost > 0 ? (net - cost) / net : null;
      x.mRef = net > 0 && ref > 0 ? (net - ref) / net : null;
      x.drop = x.m != null && x.mRef != null ? (x.mRef - x.m) * 100 : 0;
      x.gap = x.m != null ? x.target - x.m * 100 : 0;
      x.st = !price ? 'noprice' : !cost ? 'nocost' : x.gap > 5 ? 'bad' : x.gap > 0 ? 'low' : 'ok';
      x.falling = x.drop >= dropPts - 1e-9;
      x.sug = x.gap > 0 ? pvpFor(cost, vat, x.target / 100) : 0;
      x.keep = x.falling && x.mRef != null ? pvpFor(cost, vat, x.mRef) : 0;
      x.act = Math.max(x.sug, x.keep);
      // «Margen aceptado»: lo da por bueno una persona (p. ej. un extra de Red Bull que se suma a un cubata que ya lleva refresco). No genera avisos ni cuenta en la media.
      var okMap = S.set.margin_ok && typeof S.set.margin_ok === 'object' ? S.set.margin_ok : {};
      x.ok = !!okMap[x.id];
      if (x.ok) { if (x.st === 'bad' || x.st === 'low') x.st = 'acc'; x.falling = false; x.sug = 0; x.keep = 0; x.act = 0; }
      if (parts.length === 1 && parts[0].it.unit === 'ud' && Math.abs(parts[0].qty - 1) < 1e-9) {
        var rr = 0; S.offers.forEach(function (o) { if (o.item_id === parts[0].it.id && +o.rrp_cents > 0) rr = Math.max(rr, +o.rrp_cents); });
        if (rr) x.rrp = rr;
      }
      rows.push(x);
    });
    activeItems().forEach(function (it) {
      var c = curCost(it), c0 = costAt(it, refD); if (!(c > 0 && c0 > 0)) return;
      var p = (c / c0 - 1) * 100; if (Math.abs(p) < riseP) return;
      var best = null, bc = null; S.offers.forEach(function (o) { if (o.item_id === it.id && o.active !== false && +o.price_cents > 0) { var oc = offCost(o); if (bc === null || oc < bc) { bc = oc; best = o; } } });
      var sp = best ? byId(S.sup, best.supplier_id) : null;
      rises.push({ it: it, c: c, c0: c0, p: p, sup: sp ? sp.name : '', recipes: rows.filter(function (x) { return x.parts.some(function (q) { return q.it.id === it.id; }); }) });
    });
    rises.sort(function (a, b) { return b.p - a.p; });
    var okRows = rows.filter(function (x) { return x.m != null && !x.ok; }), avg = okRows.length ? okRows.reduce(function (n, x) { return n + x.m; }, 0) / okRows.length : null;
    var acts = rows.filter(function (x) { return x.price > 0 && x.act > x.price; }).sort(function (a, b) { return (b.st === 'bad') - (a.st === 'bad') || b.gap - a.gap || b.drop - a.drop; });
    S.mg = { rows: rows, rises: rises, acts: acts, avg: avg, refD: refD, since: first, dropPts: dropPts, riseP: riseP, falling: rows.filter(function (x) { return x.falling; }), noCost: rows.filter(function (x) { return x.st === 'nocost' || x.st === 'noprice'; }) };
    return S.mg;
  }
  function mbar(x) {
    if (x.m == null) return '<span class="ad-meta">—</span>';
    return '<span class="mg-bar is-' + (x.st === 'bad' ? 'bad' : x.st === 'low' ? 'low' : 'ok') + '" title="Objetivo ' + num(x.target, 0) + ' %"><i style="width:' + Math.max(0, Math.min(100, x.m * 100)) + '%"></i><u style="left:' + Math.min(100, x.target) + '%"></u></span>';
  }
  function trend(x) {
    if (x.m == null || x.mRef == null || Math.abs(x.drop) < 0.5) return '<span class="ad-meta">' + (x.m == null ? '—' : '=') + '</span>';
    return '<span class="' + (x.drop > 0 ? 'mg-dn' : 'mg-up') + '">' + (x.drop > 0 ? '▼ −' : '▲ +') + num(Math.abs(x.drop), 1) + ' pts</span>';
  }
  function whyText(x) {
    var bits = [];
    if (x.gap > 0) bits.push('margen ' + pct1(x.m) + ' · objetivo ' + num(x.target, 0) + ' %');
    if (x.falling) {
      var top = x.parts.slice().sort(function (a, b) { return (b.v - b.qty * b.c0) - (a.v - a.qty * a.c0); })[0];
      bits.push('cayó ' + num(x.drop, 1) + ' pts' + (top && top.c > top.c0 * 1.01 ? ' por ' + esc(top.it.name) + ' (+' + num((top.c / top.c0 - 1) * 100, 0) + ' %)' : ''));
    }
    return bits.join(' · ');
  }
  function mAfter(x, cents) { var n = cents / 100 / x.vat; return n > 0 ? (n - x.cost) / n : null; }
  function mgRiseNote(M) { return M.since ? 'frente a los precios del ' + fmtD(M.refD) + (M.refD.slice(0, 4) !== today().slice(0, 4) ? ' ' + M.refD.slice(0, 4) : '') : ''; }

  var MGF = [['all', 'Todos'], ['bad', 'Bajo objetivo'], ['fall', 'Cayendo'], ['nocost', 'Sin coste'], ['acc', 'Aceptados']];
  function vMar(b) {
    var M = mgn(), edit = can('stock_edit'), U = agUnits().list, q = norm(S.mgQ), f = S.mgF || 'all';
    var unlinked = U.filter(function (u) { return u.price > 0 && !recipesOf(u).length; });
    var tgt = mgSet('target_margin', 70);
    var head = '<div class="sk-head"><div><h2 class="ad-sub">Márgenes y precios</h2><p class="ad-meta st-help">Margen = precio de venta sin IVA menos el coste de reposición (la tarifa más barata de cada ingrediente). Aquí ves qué precios conviene tocar en Ágora y qué subidas de proveedores te están comiendo el margen.</p></div></div>';
    if (!M.rows.length && !M.rises.length) {
      b.innerHTML = demoBar() + head + '<div class="st-card"><h3>Todavía no hay márgenes que calcular</h3><p>Para calcular el margen de cada plato o bebida necesito saber <b>qué lleva</b> (escandallo) y <b>a cuánto se vende</b> (precio de Ágora).</p><ol class="sk-list"><li>' + (U.length ? 'Ágora ya está sincronizado (' + U.length + ' productos vendibles).' : 'Sincroniza la carta de Ágora (pestaña Carta Ágora).') + '</li><li>Crea el escandallo de cada producto' + (unlinked.length ? ' o deja que lo proponga para las bebidas que se venden tal cual.' : '.') + '</li></ol>' +
        (edit && unlinked.length ? btn('data-act="resale"', 'Proponer escandallos de bebidas') : '') + '</div>';
      return;
    }
    var avg = M.avg, cls = avg == null ? '' : avg * 100 >= tgt ? 'sk-k-grn' : avg * 100 >= tgt - 5 ? 'sk-k-amb' : 'sk-k-red';
    var kp = '<div class="st-kpis">' + kpi('Margen medio', avg == null ? '—' : pct1(avg), 'objetivo ' + num(tgt, 0) + ' % · ' + M.rows.length + ' productos', cls, 'mar') +
      kpi('Subir en Ágora', String(M.acts.length), M.acts.length ? 'precios por debajo del objetivo' : 'ninguno ahora mismo', M.acts.some(function (x) { return x.st === 'bad'; }) ? 'sk-k-red' : M.acts.length ? 'sk-k-amb' : 'sk-k-grn', 'mar') +
      kpi('Márgenes cayendo', String(M.falling.length), 'más de ' + num(M.dropPts, 0) + ' pts ' + mgRiseNote(M), M.falling.length ? 'sk-k-amb' : 'sk-k-grn', 'mar') +
      kpi('Subidas de proveedor', String(M.rises.filter(function (r) { return r.p > 0; }).length), 'desde ' + num(M.riseP, 0) + ' % ' + mgRiseNote(M), M.rises.some(function (r) { return r.p > 0; }) ? 'sk-k-amb' : 'sk-k-grn', 'mar') + '</div>';
    // Qué hacer en Ágora
    var shown = S.mgAll ? M.acts : M.acts.slice(0, 8);
    var actCard = '<div class="st-card"><div class="sk-guide-h"><h3>Qué precios revisar en Ágora</h3>' + (M.acts.length ? '<button type="button" class="ad-btn is-small is-ghost" data-act="csvMg">Descargar lista (CSV)</button>' : '') + '</div>' +
      (M.acts.length ? '<p class="ad-meta st-help">El precio sugerido es el primero (de 0,10 € en 0,10 €, o de 0,50 € en 0,50 € desde 10 €) que alcanza el margen objetivo con el coste de hoy. Ágora solo se lee: el cambio se hace en el TPV.</p>' + shown.map(function (x) {
        var after = mAfter(x, x.act);
        return '<div class="mg-act' + (x.st === 'bad' ? ' is-bad' : '') + '"><div class="mg-act-t"><b>' + esc(x.name) + '</b><small>' + esc(x.fam) + ' · ' + whyText(x) + (x.gap <= 0 ? ' · <i>opcional: recupera el margen de antes</i>' : '') + '</small></div><div class="mg-act-p"><span class="mg-old">' + eur(x.price) + '</span> → <b class="mg-new">' + eur(x.act) + '</b><small>margen ' + pct1(x.m) + ' → ' + (after == null ? '—' : pct1(after)) + '</small></div><div class="mg-act-b"><button type="button" class="ad-btn is-small is-ghost" data-act="mgDetail" data-id="' + x.id + '" title="Ver de dónde sale el coste y cómo se calcula el precio sugerido">Ver cálculo</button>' + (edit ? '<button type="button" class="ad-btn is-small is-ghost" data-act="mgAcc" data-id="' + x.id + '" title="No cambiar el precio: este margen está bien y deja de avisar de este producto">Mantener precio actual</button>' : '') + '</div></div>';
      }).join('') + (M.acts.length > 8 ? '<button type="button" class="ad-btn is-small is-ghost" data-act="mgAll">' + (S.mgAll ? 'Ver solo los 8 primeros' : 'Ver los ' + M.acts.length) + '</button>' : '') :
        '<p class="ad-meta">Todos los precios con escandallo cumplen el objetivo de margen. ' + (M.rows.length < 5 ? 'Cuantos más escandallos crees, más completo será este control.' : '') + '</p>') + '</div>';
    // Subidas de proveedores
    var riseCard = '<div class="st-card"><h3>Cambios de precio de proveedores</h3>' + (M.rises.length ? '<p class="ad-meta st-help">Coste por unidad ' + mgRiseNote(M) + '. Se registra cada vez que cambia una tarifa (a mano o al actualizarla desde un albarán).</p><div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Producto</th><th>Antes</th><th>Ahora</th><th>Cambio</th><th>Afecta a</th></tr></thead><tbody>' +
      M.rises.slice(0, 12).map(function (r) {
        var worst = r.recipes.slice().sort(function (a, b) { return b.drop - a.drop; })[0];
        return '<tr><td data-l="Producto"><b>' + esc(r.it.name) + '</b>' + (r.sup ? '<br><span class="ad-meta">' + esc(r.sup) + '</span>' : '') + '</td><td data-l="Antes" class="nowrap">' + eurU(r.c0) + ' / ' + unit(r.it) + '</td><td data-l="Ahora" class="nowrap">' + eurU(r.c) + ' / ' + unit(r.it) + '</td><td data-l="Cambio" class="nowrap"><span class="' + (r.p > 0 ? 'mg-dn' : 'mg-up') + '">' + (r.p > 0 ? '▲ +' : '▼ ') + num(r.p, 1) + ' %</span></td><td data-l="Afecta a">' + (r.recipes.length ? r.recipes.length + (r.recipes.length === 1 ? ' producto' : ' productos') + (worst && worst.drop >= 0.5 ? '<br><span class="ad-meta">peor: ' + esc(worst.name) + ' (−' + num(worst.drop, 1) + ' pts)</span>' : '') : '<span class="ad-meta">sin escandallo</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div>' + (M.rises.length > 12 ? '<p class="ad-meta">y ' + (M.rises.length - 12) + ' más…</p>' : '') : '<p class="ad-meta">' + (M.since ? 'Ningún ingrediente ha cambiado de precio más de un ' + num(M.riseP, 0) + ' % desde el ' + fmtD(M.since) + '.' : 'Aún no hay histórico de precios: se empieza a guardar con las tarifas actuales y, desde hoy, cada cambio queda registrado.') + '</p>') + '</div>';
    // Resumen por producto
    var list = M.rows.filter(function (x) {
      if (q && norm(x.name + ' ' + x.fam).indexOf(q) === -1) return false;
      return f === 'all' || (f === 'bad' && (x.st === 'bad' || x.st === 'low')) || (f === 'fall' && x.falling) || (f === 'nocost' && (x.st === 'nocost' || x.st === 'noprice')) || (f === 'acc' && x.ok);
    });
    var fams = {}; list.forEach(function (x) { (fams[x.fam] = fams[x.fam] || []).push(x); });
    var tbl = '<div class="st-card"><div class="sk-guide-h"><h3>Todos los productos con escandallo</h3></div><div class="ad-bar sk-bar"><input type="search" id="mgQ" placeholder="Buscar producto o familia" value="' + esc(S.mgQ || '') + '">' + MGF.map(function (c) { return '<button type="button" class="ck-chip" data-mgf="' + c[0] + '" aria-pressed="' + (f === c[0]) + '">' + c[1] + '</button>'; }).join('') + '</div>' +
      (Object.keys(fams).length ? Object.keys(fams).sort().map(function (fm) {
        var arr = fams[fm].slice().sort(function (a, b2) { return (b2.gap - a.gap); }), bad = arr.filter(function (x) { return x.st === 'bad' || x.st === 'low'; }).length, open = !!q || f !== 'all' || M.rows.length <= 15 || S.agOpen['mg:' + fm];
        return '<details class="sk-fam" data-fam="mg:' + esc(fm) + '"' + (open ? ' open' : '') + '><summary>' + esc(fm) + ' <span class="ad-meta">· ' + arr.length + ' · objetivo ' + num(arr[0].target, 0) + ' %' + (bad ? ' · <b class="mg-dn">' + bad + ' bajo objetivo</b>' : '') + '</span></summary><div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Producto</th><th>Precio</th><th>Coste</th><th>Margen</th><th></th><th>Tendencia</th><th></th></tr></thead><tbody>' + arr.map(function (x) {
          return '<tr><td data-l="Producto"><b>' + esc(x.name) + '</b>' + (x.rrp && x.price > 0 && x.price < x.rrp ? '<br><span class="sk-tag sk-amb">PVP rec. ' + eur(x.rrp) + '</span>' : '') + (x.ok ? '<br><span class="sk-tag sk-gry" title="Alguien lo ha dado por bueno: no genera avisos">Margen aceptado</span>' : '') + '</td><td data-l="Precio" class="nowrap">' + (x.price ? eur(x.price) : '—') + '</td><td data-l="Coste" class="nowrap">' + (x.cost ? eurU(x.cost) : '—') + '</td><td data-l="Margen" class="nowrap"><b>' + (x.m == null ? '—' : pct1(x.m)) + '</b></td><td>' + mbar(x) + '</td><td data-l="Tendencia" class="nowrap">' + trend(x) + '</td><td class="nowrap"><button type="button" class="ad-btn is-small is-ghost" data-act="mgDetail" data-id="' + x.id + '">Detalle</button>' + (edit && (x.ok || x.st === 'bad' || x.st === 'low' || x.falling) ? ' <button type="button" class="ad-btn is-small is-ghost" data-act="mgAcc" data-id="' + x.id + '">' + (x.ok ? 'Volver a avisar' : 'Mantener precio actual') + '</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div></details>';
      }).join('') : '<p class="ad-empty">Nada coincide con el filtro.</p>') + '</div>';
    var resaleCard = edit && unlinked.length ? '<div class="st-card"><h3>Productos de Ágora sin coste (' + unlinked.length + ')</h3><p class="ad-meta st-help">Si se venden tal cual (botellas, latas, copas de una botella…) puedo proponer el escandallo emparejando el nombre con tu producto de compra. Tú revisas y confirmas.</p>' + btn('data-act="resale"', 'Proponer escandallos de bebidas') + '</div>' : '';
    // Objetivos
    var fl = dedupe(M.rows.map(function (x) { return x.fam; })).sort(), tg = S.set.margin_targets && typeof S.set.margin_targets === 'object' ? S.set.margin_targets : {};
    var adm = !!(A.isAdmin && A.isAdmin()), goal = '<details class="st-card"><summary><b>Objetivos y alertas</b> <span class="ad-meta">· margen objetivo ' + num(tgt, 0) + ' % · avisar a partir de ' + num(M.riseP, 0) + ' % de subida / ' + num(M.dropPts, 0) + ' pts de caída</span></summary>' +
      '<div class="ad-grid" style="margin-top:0.7rem"><label class="ad-field"><span>Margen objetivo general (%)</span><input type="number" id="mgT" step="1" min="0" max="95" value="' + tgt + '"' + (adm ? '' : ' disabled') + '></label><label class="ad-field"><span>Avisar si un proveedor sube más de (%)</span><input type="number" id="mgRise" step="0.5" min="0" value="' + M.riseP + '"' + (adm ? '' : ' disabled') + '></label><label class="ad-field"><span>Avisar si el margen cae más de (puntos)</span><input type="number" id="mgDrop" step="0.5" min="0" value="' + M.dropPts + '"' + (adm ? '' : ' disabled') + '></label><label class="ad-field"><span>Comparar con hace (días)</span><input type="number" id="mgWin" step="5" min="7" value="' + mgSet('margin_window', 60) + '"' + (adm ? '' : ' disabled') + '></label></div>' +
      (fl.length ? '<p class="ad-meta st-help">Objetivo por familia (vacío = el general). Una carta de vinos suele tolerar menos margen porcentual que un brunch.</p><div class="ad-grid">' + fl.map(function (fm) { return '<label class="ad-field"><span>' + esc(fm) + '</span><input type="number" class="mg-t" data-fam="' + esc(fm) + '" step="1" min="0" max="95" placeholder="' + num(tgt, 0) + '" value="' + (tg[fm] != null && tg[fm] !== '' ? tg[fm] : '') + '"' + (adm ? '' : ' disabled') + '></label>'; }).join('') + '</div>' : '') + (adm ? btn('data-act="saveMg"', 'Guardar objetivos') : '<p class="ad-meta st-help">Los objetivos de margen y las alertas solo los puede cambiar la administración.</p>') + '</details>';
    b.innerHTML = demoBar() + head + kp + actCard + riseCard + resaleCard + tbl + goal;
  }
  root.addEventListener('input', function (e) { if (e.target.id === 'mgQ') { S.mgQ = e.target.value; var pos = e.target.selectionStart; vMar(document.getElementById('skBody')); var q = document.getElementById('mgQ'); q.focus(); q.setSelectionRange(pos, pos); } });
  root.addEventListener('click', function (e) { var c = e.target.closest('[data-mgf]'); if (c) { S.mgF = c.dataset.mgf; render(); } });
  function saveMg() {
    if (!(A.isAdmin && A.isAdmin())) { flash('Solo la administración puede cambiar los objetivos de margen.', 'error'); return; }
    var g = function (id) { return parseFloat(document.getElementById(id).value); }, t = g('mgT'), r = g('mgRise'), d = g('mgDrop'), w = g('mgWin');
    if (!(t >= 0 && t < 96)) { flash('Indica un margen objetivo entre 0 y 95.', 'error'); return; }
    var tg = {}; [].forEach.call(document.querySelectorAll('.mg-t'), function (i) { var v = parseFloat(i.value); if (v >= 0 && v < 96) tg[i.dataset.fam] = v; });
    saveSettings([{ key: 'target_margin', value: t }, { key: 'price_alert_pct', value: r >= 0 ? r : 5 }, { key: 'margin_drop_pts', value: d >= 0 ? d : 3 }, { key: 'margin_window', value: w >= 7 ? w : 60 }, { key: 'margin_targets', value: tg }], 'Objetivos guardados.');
  }
  function saveSettings(arr, msg) { return api('stock_settings?on_conflict=key', { method: 'POST', body: arr, prefer: 'resolution=merge-duplicates,return=minimal' }).then(function () { return reload(msg); }).catch(fail); }
  function csvMg() {
    var M = mgn();
    csv('precios-a-revisar-agora', [['Producto', 'Familia', 'Precio actual (IVA incl.)', 'Precio sugerido (IVA incl.)', 'Coste (€)', 'Margen actual (%)', 'Margen con el sugerido (%)', 'Objetivo (%)', 'Motivo']].concat(M.acts.map(function (x) {
      var a = mAfter(x, x.act); return [x.name, x.fam, (x.price / 100).toFixed(2).replace('.', ','), (x.act / 100).toFixed(2).replace('.', ','), x.cost.toFixed(3).replace('.', ','), x.m == null ? '' : (x.m * 100).toFixed(1).replace('.', ','), a == null ? '' : (a * 100).toFixed(1).replace('.', ','), x.target, whyText(x).replace(/<[^>]+>/g, '')];
    })));
  }
  // Detalle de un producto: de qué se compone el coste, qué ha cambiado y qué pasa si cambias el precio.
  function openMargin(x) {
    var parts = x.parts.slice().sort(function (a, b) { return b.v - a.v; });
    var rowsH = parts.map(function (p) {
      var ch = p.c0 > 0 ? (p.c / p.c0 - 1) * 100 : 0, u = p.it.unit === 'kg' ? 'g' : p.it.unit === 'l' ? 'ml' : 'ud', k = p.it.unit === 'ud' ? 1 : 1000;
      return '<tr><td><b>' + esc(p.it.name) + '</b></td><td class="nowrap">' + num(p.qty * k, 1) + ' ' + u + '</td><td class="nowrap">' + eurU(p.c) + ' / ' + unit(p.it) + '</td><td class="nowrap">' + eurU(p.v) + '</td><td class="nowrap">' + (x.cost ? num(p.v / x.cost * 100, 0) + ' %' : '—') + '</td><td class="nowrap">' + (Math.abs(ch) >= 0.5 ? '<span class="' + (ch > 0 ? 'mg-dn' : 'mg-up') + '">' + (ch > 0 ? '▲ +' : '▼ ') + num(ch, 1) + ' %</span>' : '<span class="ad-meta">=</span>') + '</td></tr>';
    }).join('');
    var hist = ''; parts.forEach(function (p) {
      var g = plog()[p.it.id]; if (!g) return; var all = []; Object.keys(g).forEach(function (o) { g[o].forEach(function (e) { all.push(e); }); }); all.sort(function (a, b) { return a.t < b.t ? -1 : 1; });
      if (all.length < 2) return; hist += '<li><b>' + esc(p.it.name) + '</b>: ' + all.slice(-6).map(function (e) { var sp = byId(S.sup, e.sup); return fmtD(e.d) + ' ' + eurU(e.c) + (sp ? ' <span class="ad-meta">(' + esc(sp.name.split(' ')[0]) + ')</span>' : ''); }).join(' → ') + '</li>';
    });
    var start = x.act > x.price ? x.act : x.price;
    var m = modal('<h2>' + esc(x.name) + '</h2><p class="ad-meta">' + esc(x.fam) + (x.linked ? '' : ' · sin enlazar con Ágora (precio del escandallo)') + '</p>' +
      '<div class="st-kpis"><div class="st-kpi"><span>Precio actual</span><b>' + (x.price ? eur(x.price) : '—') + '</b><small>sin IVA ' + eurN(x.net) + '</small></div><div class="st-kpi"><span>Coste hoy</span><b>' + eurU(x.cost) + '</b><small>' + (x.ref && Math.abs(x.cost - x.ref) > 0.0005 ? 'antes ' + eurU(x.ref) : 'sin cambios') + '</small></div><div class="st-kpi ' + (x.st === 'bad' ? 'sk-k-red' : x.st === 'low' ? 'sk-k-amb' : 'sk-k-grn') + '"><span>Margen</span><b>' + (x.m == null ? '—' : pct1(x.m)) + '</b><small>objetivo ' + num(x.target, 0) + ' %' + (x.mRef != null && Math.abs(x.drop) >= 0.5 ? ' · antes ' + pct1(x.mRef) : '') + '</small></div></div>' +
      '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Ingrediente</th><th>Cantidad</th><th>Coste unidad</th><th>En el plato</th><th>% del coste</th><th>Cambio</th></tr></thead><tbody>' + rowsH + '</tbody></table></div>' +
      (hist ? '<h4>Histórico de tarifas</h4><ul class="sk-list">' + hist + '</ul>' : '') +
      (x.rrp ? '<p class="ad-meta">PVP recomendado por el proveedor: <b>' + eur(x.rrp) + '</b>' + (x.price > 0 && x.price < x.rrp ? ' · estás <b class="mg-dn">por debajo</b>.' : '.') + '</p>' : '') +
      '<h4>Probar un precio</h4><div class="ad-grid"><label class="ad-field"><span>Precio de venta (€, IVA incl.)</span><input id="mgP" type="number" step="0.05" min="0" value="' + (start / 100).toFixed(2) + '"></label><div class="ad-field"><span>Margen con ese precio</span><b style="font-size:1.4rem" id="mgPm">—</b><small class="ad-meta" id="mgPs"></small></div></div>' +
      '<p class="ad-meta">' + (x.sug ? 'Para llegar al ' + num(x.target, 0) + ' % hace falta <b>' + eur(x.sug) + '</b>.' : x.gap > 0 ? '' : 'Cumple el objetivo.') + (x.keep && x.keep > x.price ? ' Para recuperar el margen de antes (' + pct1(x.mRef) + '): <b>' + eur(x.keep) + '</b>.' : '') + ' El precio se cambia en Ágora (aquí solo se lee).</p>' +
      '<div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:1rem">' + (can('stock_edit') && x.r ? '<button type="button" class="ad-btn is-ghost" id="mgEdit">Editar escandallo</button>' : '') + '<button type="button" class="ad-btn is-ghost" data-close>Cerrar</button></div>', function (m) {
      var q = function (s) { return m.querySelector(s); };
      function calc() { var p = Math.round((parseFloat(q('#mgP').value) || 0) * 100), a = mAfter(x, p); q('#mgPm').textContent = a == null ? '—' : pct1(a); q('#mgPs').textContent = a == null ? '' : 'beneficio ' + eurN(p / 100 / x.vat - x.cost) + ' por unidad · ' + (a * 100 >= x.target ? 'cumple el objetivo' : 'por debajo del objetivo'); }
      q('#mgP').addEventListener('input', calc); calc();
      var ed = q('#mgEdit'); if (ed) ed.addEventListener('click', function () { m.remove(); openRecipe(x.r); });
    });
  }
  // Bebidas y productos que se venden tal cual: propone el escandallo emparejando el nombre de Ágora con el producto de compra.
  function fuzzy(a, b) { if (a === b) return true; var n = Math.min(a.length, b.length); if (n < 4) return false; var i = 0; while (i < n && a.charAt(i) === b.charAt(i)) i++; return i >= Math.max(4, Math.ceil(n * 0.78)); }
  // Emparejado Ágora ↔ producto de compra. Se quitan palabras genéricas (gin, vodka, whisky…), medidas y pesos de caja, y se traducen
  // las variantes de nombre («sin azúcar» = Zero, «sandía» = Watermelon, «JW Red Label» = Johnnie Walker Red…). Deben aparecer TODAS las palabras
  // de Ágora en el producto de compra; cada palabra de más en el producto resta un poco.
  var RS_SYN = [[/\bsin azucar\b/g, ' zero '], [/\bmax\b/g, ' zero '], [/\bsandia\b/g, ' watermelon '], [/\bcoco\b/g, ' coconut '],
    [/\bnarj\b/g, ' naranja '], [/\bpineaple\b/g, ' pineapple '], [/\b7up\b/g, ' seven up '], [/\bjw\b/g, ' johnnie walker '], [/\b(red|black) label\b/g, ' $1 '], [/\bsin gluten\b/g, ' singluten ']];
  var RS_GEN = /^(gin|ginebra|vodka|whisky|whiskey|licor|tequila|brandy|ret|retornable|botella|copa|chupito|extra|the|con|los|las|del|para|por|caja|pack|ud|uds|anos|ano|yo)$/;
  function ptoks(t) {
    var s = String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    s = s.replace(/\b0[.,]0\b/g, ' cerocero ').replace(/\b0[.,]\d+\s*(l|lt|cl)?\b/g, ' ');   // «0,0» sí distingue (Tanqueray 0,0); «0,70 L» es solo el tamaño
    s = norm(s);
    RS_SYN.forEach(function (r) { s = s.replace(r[0], r[1]); });
    return dedupe(s.split(/\s+/).filter(function (w) { return w && (w.length > 1 || /\d/.test(w)) && !RS_GEN.test(w); }));
  }
  function sizeLike(w) { return /^\d{3,}$/.test(w) || /^0\d+$/.test(w) || /^\d+(ud|u|ml|cl|l|g|kg|x\d+)$/.test(w); }
  function tokEq(w, x) { return w === x || (Math.min(w.length, x.length) >= 6 && (fuzzy(w, x) || x.indexOf(w) === 0 || w.indexOf(x) === 0)); }   // «negro» ≠ «negrita», «limón» ≠ «limoncello»
  function nameScore(a, it) {
    var A = ptoks(a).filter(function (w) { return !sizeLike(w); }), B = ptoks(it.name).filter(function (w) { return !sizeLike(w); });
    if (!A.length || !B.length) return 0;
    var found = A.filter(function (w) { return B.some(function (x) { return tokEq(w, x); }); }).length;
    if (found < A.length) return 0.5 * found / A.length;                        // faltan palabras: como mucho «revisar»
    var extra = B.filter(function (x) { return !A.some(function (w) { return tokEq(w, x); }); }).length;
    return Math.max(0.55, 1 - 0.15 * extra);
  }
  // Lo que se vende por copa, chupito, combinado o aperitivo no gasta una botella entera: la cantidad por venta no se puede suponer.
  function perServe(u) { return /copa|chupito|ginebra|vodka|licor|whisky|ron\b|tequila|vermut|cocktail|combinad|aperit/i.test(u.fam + ' ' + u.name) && !/cerveza|refresco|agua|zumo|cafe|te\b/i.test(u.fam); }
  function resaleProposals() {
    var items = activeItems().filter(function (i) { return i.unit === 'ud' && !/envase/i.test(i.category || '') && !/^(caja|envase)\b/i.test(i.name); }), out = [];   // sin cajas vacías de envase retornable
    agUnits().list.forEach(function (u) {
      if (!(u.price > 0) || recipesOf(u).length) return;
      if (/\+| y /.test(u.name.toLowerCase()) || /cocktail|menu|consumo|salsa/i.test(u.fam)) return;   // mezclas (Jäger + Red Bull…), cócteles, menús: llevan varios ingredientes
      var sc = items.map(function (i) { return { it: i, s: nameScore(u.name, i) }; }).sort(function (a, b) { return b.s - a.s; });
      if (!sc.length || sc[0].s < 0.5) return;
      var tie = sc[1] && sc[1].s >= sc[0].s - 0.1 && sc[1].s >= 0.5;                      // empate: que lo decida una persona
      var qty = u.fmt ? (+u.ratio > 0 ? +u.ratio : 1) : (perServe(u) ? 0 : 1);
      out.push({ u: u, it: sc[0].it, s: sc[0].s, qty: qty, sure: sc[0].s >= 0.7 && !tie && qty > 0 });
    });
    out.sort(function (a, b) { return (b.sure ? 1 : 0) - (a.sure ? 1 : 0) || String(a.u.fam).localeCompare(String(b.u.fam)); });
    return out;
  }
  function openResale() {
    var P = resaleProposals(), all = activeItems().filter(function (i) { return i.unit === 'ud' && !/envase/i.test(i.category || '') && !/^(caja|envase)\b/i.test(i.name); });
    if (!P.length) { flash('No he encontrado emparejamientos claros: crea los escandallos desde «Carta Ágora».', 'error'); return; }
    function mgOf(u, it, qty) { var c = curCost(it) * qty, n = u.price / 100 / vatOf(u); return n > 0 && c > 0 ? (n - c) / n : null; }
    modal('<h2>Escandallos de bebidas propuestos</h2><p class="ad-msg is-error" id="rsMsg" hidden></p><p class="ad-meta st-help">He emparejado ' + P.length + ' productos de Ágora con productos de compra por el nombre. Vienen <b>marcados</b> los que están claros (nombre igual y cantidad conocida). Los demás vienen <b>sin marcar</b>: o hay dudas con el producto (lo ves en gris) o falta decir <b>cuánto gasta cada venta</b> (una copa de una botella de 0,70 L con 7 copas = 0,14; un refresco = 1). «Cantidad» son botellas/unidades que gasta cada venta.</p>' +
      '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th></th><th>En Ágora</th><th>Producto de compra</th><th>Cantidad</th><th>Margen</th></tr></thead><tbody id="rsRows">' + P.map(function (p, i) {
        return '<tr data-i="' + i + '"><td><input type="checkbox" class="rs-on"' + (p.sure ? ' checked' : '') + '></td><td><b>' + esc(p.u.label) + '</b><br><span class="ad-meta">' + eur(p.u.price) + ' · ' + esc(p.u.fam) + (p.sure ? '' : ' · <b>' + (p.qty > 0 ? 'revisa el producto' : 'indica la cantidad') + '</b>') + '</span></td><td><select class="rs-it">' + all.map(function (it) { return '<option value="' + it.id + '"' + (it.id === p.it.id ? ' selected' : '') + '>' + esc(it.name) + '</option>'; }).join('') + '</select></td><td><input class="rs-q sk-in" type="number" step="any" min="0" placeholder="¿cuánto?" value="' + (p.qty > 0 ? String(+p.qty.toFixed(4)).replace(',', '.') : '') + '"></td><td class="rs-m nowrap">' + (function () { var m = mgOf(p.u, p.it, p.qty); return m == null ? '—' : pct1(m); })() + '</td></tr>';
      }).join('') + '</tbody></table></div><div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:1rem"><button type="button" class="ad-btn" id="rsSave">Crear escandallos</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div>', function (m) {
      function upd(tr) { var p = P[+tr.dataset.i], it = byId(S.items, tr.querySelector('.rs-it').value), q = parseFloat(tr.querySelector('.rs-q').value) || 0, g = it && q > 0 ? mgOf(p.u, it, q) : null; tr.querySelector('.rs-m').textContent = g == null ? '—' : pct1(g); }
      m.addEventListener('input', function (e) { var tr = e.target.closest('tr[data-i]'); if (tr) { if (e.target.classList.contains('rs-q') && parseFloat(e.target.value) > 0) tr.querySelector('.rs-on').checked = true; upd(tr); } }); m.addEventListener('change', function (e) { var tr = e.target.closest('tr[data-i]'); if (tr) upd(tr); });
      m.querySelector('#rsSave').addEventListener('click', function () {
        var pick = [].map.call(m.querySelectorAll('#rsRows tr'), function (tr) { return tr.querySelector('.rs-on').checked ? { p: P[+tr.dataset.i], item: tr.querySelector('.rs-it').value, qty: parseFloat(tr.querySelector('.rs-q').value) } : null; }).filter(function (x) { return x && x.qty > 0; });
        if (!pick.length) { var mm = m.querySelector('#rsMsg'); mm.textContent = 'No hay ninguna fila marcada con cantidad.'; mm.hidden = false; return; }
        this.disabled = true; var self = this;
        api('stock_recipes', { method: 'POST', body: pick.map(function (x) { return { name: x.p.u.label, price_cents: x.p.u.price, agora_id: x.p.u.pid, agora_format: x.p.u.fmt }; }), prefer: 'return=representation' }).then(function (rr) {
          var by = {}; rr.forEach(function (r) { by[r.agora_id + '|' + (r.agora_format || '')] = r.id; });
          return api('stock_recipe_lines', { method: 'POST', body: pick.map(function (x) { return { recipe_id: by[x.p.u.pid + '|' + x.p.u.fmt], item_id: x.item, qty: x.qty }; }), prefer: 'return=minimal' });
        }).then(function () { m.remove(); return reload(pick.length + (pick.length === 1 ? ' escandallo creado' : ' escandallos creados') + '. Ya aparecen en Márgenes.'); }).catch(function (x) { self.disabled = false; var mm = m.querySelector('#rsMsg'); mm.textContent = 'No se ha podido crear: ' + x.message; mm.hidden = false; });
      });
    });
  }

  // ─── Flujo de caja ──────────────────────────────────────────────────
  function vatEst() { return 1 + mgSet('vat_est_pct', 15) / 100; }
  function payCents(o) { return o.albaran_cents != null ? +o.albaran_cents : Math.round(+o.total_cents * vatEst()); }
  function monthDays(d) { return new Date(+d.slice(0, 4), +d.slice(5, 7), 0).getDate(); }
  // Plan de caja semana a semana: cobros estimados (ventas), pagos a proveedores (pedidos con su vencimiento y, si se quiere, los recomendados) y gastos fijos.
  function cashPlan(N) {
    var t = today(), mon = addDays(t, -(dow(t) - 1)), wk = [], i, inclRec = S.cashRec !== false;
    for (i = 0; i < N; i++) wk.push({ a: addDays(mon, 7 * i), b: addDays(mon, 7 * i + 6), inc: 0, sup: 0, rec: 0, fix: 0, pays: [], fixes: [] });
    var slot = function (d) { if (d < t) d = t; for (var k = 0; k < N; k++) if (d >= wk[k].a && d <= wk[k].b) return wk[k]; return null; }, overdue = 0;
    S.orders.forEach(function (o) {
      if (o.paid_at || !(o.status === 'aprobado' || o.status === 'enviado' || o.status === 'recibido')) return;
      var s = byId(S.sup, o.supplier_id), on = o.due_on || addDays(o.expected_on || o.ordered_on, s ? +s.payment_days : 0), w = slot(on), c = payCents(o);
      if (on < t) overdue += c;
      if (w) { w.sup += c; w.pays.push({ on: on, name: s ? s.name : '—', c: c, late: on < t }); }
    });
    reco().groups.forEach(function (g) { var w = slot(g.due), c = Math.round(g.total * vatEst()); if (w) { w.rec += c; w.pays.push({ on: g.due, name: g.sup.name, c: c, rec: true }); } });
    var daily = mgSet('sales_daily_cents', 0), prof = S.set.sales_dow;
    prof = Array.isArray(prof) && prof.length === 7 ? prof.map(Number) : [0.85, 0.85, 0.9, 0.95, 1.2, 1.45, 1.3];
    var pm = prof.reduce(function (n, x) { return n + x; }, 0) / 7, from = S.set.sales_from && /^\d{4}-\d{2}-\d{2}$/.test(S.set.sales_from) ? S.set.sales_from : t, fx = Array.isArray(S.set.fixed_costs) ? S.set.fixed_costs : [];
    for (var d = t, end = wk[N - 1].b, k = 0; d <= end && k < 400; d = addDays(d, 1), k++) {
      var w2 = slot(d); if (!w2) continue;
      if (daily > 0 && d >= from) w2.inc += daily * prof[dow(d) - 1] / pm;
      fx.forEach(function (f) { if (+f.d >= 1 && +f.c > 0 && Math.min(+f.d, monthDays(d)) === +d.slice(8)) { w2.fix += +f.c; w2.fixes.push({ on: d, name: f.n || 'Gasto fijo', c: +f.c }); } });
    }
    var hasBal = S.set.cash_balance_cents != null && S.set.cash_balance_cents !== '' && !isNaN(+S.set.cash_balance_cents), bal = hasBal ? +S.set.cash_balance_cents : 0, minB = hasBal ? bal : null, minW = null;
    wk.forEach(function (w) { w.out = w.sup + w.fix + (inclRec ? w.rec : 0); w.net = w.inc - w.out; bal += w.net; w.bal = bal; if (hasBal && bal < minB) { minB = bal; minW = w; } });
    return { wk: wk, hasBal: hasBal, bal0: hasBal ? +S.set.cash_balance_cents : 0, minBal: minB, minWk: minW, overdue: overdue, daily: daily, inclRec: inclRec, next7: wk[0].pays.concat(wk[1] ? wk[1].pays : []).filter(function (p) { return p.on <= addDays(t, 7) && !p.rec; }).reduce(function (n, p) { return n + p.c; }, 0) };
  }
  function minWhen(P) { return P.minWk ? 'la semana del ' + fmtD(P.minWk.a) : 'hoy'; }
  function cashChart(P) {
    var W = 640, H = 210, pl = 6, pr = 6, pt = 16, pb = 26, n = P.wk.length, gw = (W - pl - pr) / n, vals = [0];
    P.wk.forEach(function (w) { vals.push(w.inc, w.out); if (P.hasBal) vals.push(w.bal); });
    var mx = Math.max.apply(null, vals), mn = Math.min.apply(null, vals), span = (mx - mn) || 1, y = function (v) { return pt + (mx - v) / span * (H - pt - pb); }, y0 = y(0), s = '';
    s += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y0 + '" y2="' + y0 + '" class="cj-axis"/>';
    P.wk.forEach(function (w, i) {
      var x = pl + i * gw, bw = gw * 0.3, xi = x + gw * 0.16, xo = x + gw * 0.54;
      if (w.inc > 0) s += '<rect x="' + xi + '" y="' + y(w.inc) + '" width="' + bw + '" height="' + Math.max(1, y0 - y(w.inc)) + '" class="cj-in" rx="2"/>';
      if (w.out > 0) s += '<rect x="' + xo + '" y="' + y(w.out) + '" width="' + bw + '" height="' + Math.max(1, y0 - y(w.out)) + '" class="cj-out" rx="2"/>';
      s += '<text x="' + (x + gw / 2) + '" y="' + (H - 8) + '" text-anchor="middle" class="cj-lbl">' + w.a.slice(8) + '/' + w.a.slice(5, 7) + '</text>';
    });
    if (P.hasBal) {
      s += '<polyline class="cj-bal" fill="none" points="' + P.wk.map(function (w, i) { return (pl + i * gw + gw / 2) + ',' + y(w.bal); }).join(' ') + '"/>';
      P.wk.forEach(function (w, i) { s += '<circle cx="' + (pl + i * gw + gw / 2) + '" cy="' + y(w.bal) + '" r="3.5" class="' + (w.bal < 0 ? 'cj-dot is-neg' : 'cj-dot') + '"/>'; });
    }
    return '<svg class="cj-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Cobros, pagos y saldo previstos por semana">' + s + '</svg>';
  }
  function cashCard() {
    var P = cashPlan(8), edit = can('stock_edit'), t = today();
    var alert = '';
    if (!P.hasBal) alert = '<div class="sk-closed is-hint"><div><b>Indica el saldo del banco</b><span>Sin él solo puedo mostrarte entradas y salidas, no cuánta caja te queda. Rellénalo abajo en «Datos de caja».</span></div></div>';
    else if (P.minBal < 0) alert = '<div class="sk-todo is-red"><div class="sk-todo-t"><b>Te quedarías sin caja ' + minWhen(P) + '</b><span>El saldo bajaría hasta ' + eurN(P.minBal / 100) + '.</span><small>Retrasa un pedido (o págalo a más días), revisa los gastos fijos o adelanta cobros.</small></div></div>';
    else alert = '<div class="sk-todo is-grn"><div class="sk-todo-t"><b>Caja cubierta las próximas 8 semanas</b><span>El punto más bajo es ' + eurN(P.minBal / 100) + ' (' + minWhen(P) + ').</span></div></div>';
    var legend = '<p class="cj-leg"><span><i class="cj-in"></i> Cobros estimados</span><span><i class="cj-out"></i> Pagos</span>' + (P.hasBal ? '<span><i class="cj-line"></i> Saldo</span>' : '') + '</p>';
    var rows = P.wk.map(function (w) {
      return '<tr><td data-l="Semana"><b>' + fmtD(w.a) + '</b></td><td data-l="Cobros" class="nowrap">' + (w.inc ? eur(Math.round(w.inc)) : '—') + '</td><td data-l="Proveedores" class="nowrap">' + (w.sup ? eur(w.sup) : '—') + (P.inclRec && w.rec ? '<br><span class="ad-meta">+ ' + eur(w.rec) + ' recomendado</span>' : '') + '</td><td data-l="Gastos fijos" class="nowrap">' + (w.fix ? eur(w.fix) : '—') + '</td><td data-l="Neto" class="nowrap ' + (w.net < 0 ? 'mg-dn' : '') + '">' + eur(Math.round(w.net)) + '</td><td data-l="Saldo" class="nowrap">' + (P.hasBal ? '<b class="' + (w.bal < 0 ? 'mg-dn' : '') + '">' + eur(Math.round(w.bal)) + '</b>' : '—') + '</td></tr>';
    }).join('');
    var fx = Array.isArray(S.set.fixed_costs) ? S.set.fixed_costs : [];
    function fxRow(f) { f = f || {}; return '<tr><td><input class="fx-n" value="' + esc(f.n || '') + '" placeholder="Alquiler, nóminas…"' + (edit ? '' : ' disabled') + '></td><td><input class="fx-c sk-in" type="number" step="1" min="0" value="' + (f.c ? f.c / 100 : '') + '"' + (edit ? '' : ' disabled') + '></td><td><input class="fx-d sk-in" type="number" min="1" max="31" value="' + (f.d || '') + '"' + (edit ? '' : ' disabled') + '></td><td>' + (edit ? '<button type="button" class="sk-x" data-act="fxDel" aria-label="Quitar">×</button>' : '') + '</td></tr>'; }
    S.fxRow = fxRow;
    var cfg = '<details class="st-card"><summary><b>Datos de caja</b> <span class="ad-meta">· saldo, ventas diarias estimadas y gastos fijos</span></summary><p class="ad-meta st-help" style="margin-top:0.6rem">Con estos tres datos el plan de caja sale completo. Los cobros se estiman con la media diaria que indiques (más fuerte en viernes y fin de semana) hasta que Ágora envíe las ventas reales. El IVA (repercutido y soportado) se liquida aparte cada trimestre y no está aquí.</p>' +
      '<div class="ad-grid"><label class="ad-field"><span>Saldo actual del banco (€)</span><input id="cjBal" type="number" step="1" value="' + (P.hasBal ? P.bal0 / 100 : '') + '"' + (edit ? '' : ' disabled') + '></label><label class="ad-field"><span>Ventas medias por día (€, IVA incl.)</span><input id="cjSales" type="number" step="10" min="0" value="' + (P.daily ? P.daily / 100 : '') + '"' + (edit ? '' : ' disabled') + '></label><label class="ad-field"><span>Primer día de ventas</span><input id="cjFrom" type="date" value="' + esc(S.set.sales_from || '') + '"' + (edit ? '' : ' disabled') + '></label><label class="ad-field"><span>IVA medio de las compras (%)</span><input id="cjVat" type="number" step="1" min="0" max="25" value="' + mgSet('vat_est_pct', 15) + '"' + (edit ? '' : ' disabled') + '></label></div>' +
      '<h4>Gastos fijos mensuales</h4><table class="ad-table"><thead><tr><th>Concepto</th><th>Importe (€)</th><th>Día del mes</th><th></th></tr></thead><tbody id="cjFx">' + fx.map(fxRow).join('') + '</tbody></table>' + (edit ? '<button type="button" class="ad-btn is-small is-ghost" data-act="fxAdd">+ Gasto fijo</button> ' + btn('data-act="saveCash"', 'Guardar datos de caja') : '') + '</details>';
    return '<div class="st-card cj-card"><div class="sk-guide-h"><h3>Flujo de caja · próximas 8 semanas</h3><label class="sk-chk"><input type="checkbox" id="cjRec"' + (P.inclRec ? ' checked' : '') + '> Incluir compras recomendadas</label></div>' + alert + legend + cashChart(P) +
      '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Semana</th><th>Cobros</th><th>Proveedores</th><th>Gastos fijos</th><th>Neto</th><th>Saldo</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      (P.overdue ? '<p class="ad-meta"><span class="sk-tag sk-red">vencido</span> ' + eur(P.overdue) + ' de pagos ya vencidos entran en la primera semana.</p>' : '') + '</div>' + cfg;
  }
  root.addEventListener('change', function (e) { if (e.target.id === 'cjRec') { S.cashRec = e.target.checked; render(); } });
  function saveCash() {
    var v = function (id) { return document.getElementById(id).value; }, bal = v('cjBal'), sales = parseFloat(v('cjSales')), vat = parseFloat(v('cjVat'));
    var fx = [].map.call(document.querySelectorAll('#cjFx tr'), function (tr) { return { n: tr.querySelector('.fx-n').value.trim(), c: Math.round((parseFloat(tr.querySelector('.fx-c').value) || 0) * 100), d: parseInt(tr.querySelector('.fx-d').value, 10) || 0 }; }).filter(function (f) { return f.c > 0 && f.d >= 1 && f.d <= 31; });
    var arr = [{ key: 'sales_daily_cents', value: sales > 0 ? Math.round(sales * 100) : 0 }, { key: 'vat_est_pct', value: vat >= 0 ? vat : 15 }, { key: 'fixed_costs', value: fx }, { key: 'sales_from', value: v('cjFrom') }];
    if (bal !== '' && !isNaN(parseFloat(bal))) arr.push({ key: 'cash_balance_cents', value: Math.round(parseFloat(bal) * 100) });
    saveSettings(arr, 'Datos de caja guardados.');
  }

  // ─── Acciones ───────────────────────────────────────────────────────
  root.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]'); if (!el) return;
    var act = el.dataset.act, id = el.dataset.id;
    if (act === 'loadDemo') { el.disabled = true; api('rpc/stock_load_demo', { method: 'POST', body: {} }).then(function () { return reload('Datos de ejemplo cargados.'); }).catch(function (x) { el.disabled = false; fail(x); }); }
    else if (act === 'clearDemo') { ask('¿Borrar los datos de ejemplo (proveedores, productos, escandallos, ventas y pedidos de ejemplo)? Lo que hayas creado tú no se toca.', 'Borrar ejemplos', true).then(function (ok) { if (ok) api('rpc/stock_clear_demo', { method: 'POST', body: {} }).then(function () { return reload('Datos de ejemplo borrados.'); }).catch(fail); }); }
    else if (act === 'scan') scanAlbaran(null);
    else if (act === 'manualIn') {
      var mm = modal('<h2>Entrada sin pedido</h2><p class="ad-meta">Para un albarán que no estaba pedido. Haz una o varias fotos, o sube el PDF (también vale una factura), y el panel rellena proveedor, productos, envases y precios; tú solo validas.</p><div class="ad-actions" style="display:flex;flex-wrap:wrap;gap:0.5rem;margin-top:1rem"><button type="button" class="ad-btn" id="niScan">Escanear albarán (fotos o PDF)</button><button type="button" class="ad-btn is-ghost" id="niMan">Escribirla a mano</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div>');
      mm.querySelector('#niScan').addEventListener('click', function () { scanAlbaran(null, mm, true); });
      mm.querySelector('#niMan').addEventListener('click', function () { mm.remove(); openUnplanned(null); });
    }
    else if (act === 'entOpen') openEntry(byId(S.orders, id));
    else if (act === 'facG') { S.facG = el.dataset.g; render(); }
    else if (act === 'facPdf') facPdf(byId(S.inv, id));
    else if (act === 'facEdit') facEdit(byId(S.inv, id));
    else if (act === 'facSetup') facSetup();
    else if (act === 'facApprove') { var fx = byId(S.inv, id); ask('¿Aprobar la factura ' + (fx && fx.number ? esc(fx.number) + ' ' : '') + 'de ' + (fx ? esc(facSup(fx)) : '') + (fx && fx.status === 'sin_entrada' ? ' aunque no tiene albarán ni entrada?' : '?') + ' Se subirá a la carpeta de la gestoría.', 'Aprobar', false).then(function (ok) { if (ok) facAct(id, "approve", {}, 'Factura aprobada: se subirá a la gestoría.'); }); }
    else if (act === 'facReopen') facAct(id, 'reopen', {}, 'Factura reabierta.');
    else if (act === 'facRestore') facAct(id, 'restore', {}, 'Factura recuperada.');
    else if (act === 'entVoid') voidEntry(byId(S.orders, id));
    else if (act === 'entAnul') { S.entAnul = !S.entAnul; render(); }
    else if (act === 'ordG') { S.ordG = el.dataset.g || ''; render(); }
    else if (act === 'agSync') agSync(el);
    else if (act === 'recipeFor') { var uu = agUnits().map[el.dataset.key]; if (uu) openRecipe(null, uu); }
    else if (act === 'newUpl') openUplift(null);
    else if (act === 'editUpl') openUplift(byId(S.upl, id));
    else if (act === 'mgDetail') { var mx = byId(mgn().rows, id); if (mx) openMargin(mx); }
    else if (act === 'mgAll') { S.mgAll = !S.mgAll; render(); }
    else if (act === 'mgAcc') {   // dar por bueno (o quitar) el margen de un producto: se guarda en los ajustes y deja de avisar
      var ax = byId(mgn().rows, id); if (!ax || !can('stock_edit')) return;
      var cur = S.set.margin_ok && typeof S.set.margin_ok === 'object' ? S.set.margin_ok : {}, nx = {}; Object.keys(cur).forEach(function (k) { if (cur[k]) nx[k] = cur[k]; });
      if (nx[ax.id]) delete nx[ax.id]; else nx[ax.id] = { by: (A.session() || {}).email || '', at: today() };
      saveSettings([{ key: 'margin_ok', value: nx }], nx[ax.id] ? '«' + ax.name + '»: precio actual mantenido. Ya no avisa de este producto.' : '«' + ax.name + '»: vuelve a contar en los avisos.');
    }
    else if (act === 'saveMg') saveMg();
    else if (act === 'csvMg') csvMg();
    else if (act === 'resale') openResale();
    else if (act === 'fxAdd') { document.getElementById('cjFx').insertAdjacentHTML('beforeend', S.fxRow()); }
    else if (act === 'fxDel') { el.closest('tr').remove(); }
    else if (act === 'saveCash') saveCash();
    else if (act === 'prod') openProduct(byId(S.items, id));
    else if (act === 'newItem') openItem(null);
    else if (act === 'editItem') openItem(byId(S.items, id));
    else if (act === 'newSup') openSup(null);
    else if (act === 'editSup') openSup(byId(S.sup, id));
    else if (act === 'newRecipe') openRecipe(null);
    else if (act === 'editRecipe') openRecipe(byId(S.recipes, id));
    else if (act === 'move') openMove();
    else if (act === 'waste') openWaste();
    else if (act === 'wasteExpired') openWaste({ reason: 'caducado', lines: expiry().expired.map(function (e) { return { item_id: e.it.id, qty: e.qty }; }) });
    else if (act === 'startCount') { S.count = true; render(); }
    else if (act === 'cancelCount') { S.count = false; render(); }
    else if (act === 'renotify') { Promise.all(pendingSheets().map(function (h) { return notifySheet(h.id); }).concat([notifyMoves(pendingMoves().map(function (m) { return m.id; }))])).then(function (rs) { var n = { ok: rs.every(function (x) { return x.ok; }), d: (rs.filter(function (x) { return !x.ok; })[0] || {}).d }; return n; }).then(function (n) { return reload(n.ok ? 'Aviso enviado a ' + COUNT_TO + '.' : null).then(function () { if (!n.ok) flash(notifyText(n).trim(), 'error'); }); }); }
    else if (act === 'saveCount') saveCount();
    else if (act === 'step') { var k2 = el.dataset.key, n2 = Math.max(1, (+el.dataset.n || 1) + (+el.dataset.d || 0)); S.edit[k2] = n2; render(); }
    else if (act === 'clearFilters') { S.q = ''; S.loc = ''; S.risk = false; S.cat = ''; S.stf = ''; S.sst = ''; S.fsup = ''; S.sort = ''; render(); }
    else if (act === 'sortBy') {   // 1.er clic: el orden natural de esa columna (stock y valor: de más a menos); 2.º clic: al revés
      var k = el.dataset.k, cur = S.sort || (S.risk ? 'cover' : ''), first = (k === 'stock' || k === 'value') ? k + '_desc' : k, second = first === k ? k + '_desc' : k;
      S.sort = cur === first ? second : first; render();
    }
    else if (act === 'csvInv') csv('inventario', [['Producto', 'Categoría', 'Ubicación', 'Unidad', 'Stock', 'Mínimo', 'Coste unitario (€)', 'Valor (€)', 'Cobertura (días)', 'Estado']].concat(S.items.filter(function (i) { return i.active; }).map(function (i) { var c = coverage(i); return [i.name, i.category, LOC[i.location], unit(i), num(+i.stock, 2), num(+i.safety, 2), num(+i.cost, 2), num(Math.max(0, +i.stock) * +i.cost, 2), hasDemand(i) ? (c === Infinity ? '+' + HORIZON : num(c, 1)) : '', STL[status(i)][0]]; })));
    else if (act === 'csvOrd') csv('pedidos', [['Proveedor', 'Pedido', 'Entrega', 'Estado', 'Importe (€)', 'Vence', 'Pagado', 'Líneas']].concat(S.orders.map(function (o) { var sp = byId(S.sup, o.supplier_id); return [sp ? sp.name : '', o.ordered_on, o.expected_on || '', ST[o.status], num(o.total_cents / 100, 2), o.due_on || '', o.paid_at ? 'sí' : '', (o.stock_order_lines || []).map(function (l) { var it = byId(S.items, l.item_id); return (it ? it.name : '?') + ' x' + num(+l.packs); }).join(' | ')]; })));
    else if (act === 'newClo') openClosure(null, el.dataset.day);
    else if (act === 'editClo') openClosure(byId(S.clos, id));
    else if (act === 'seedHol') seedHolidays();
    else if (act === 'scanFor' || act === 'receive') scanAlbaran(byId(S.orders, id));
    else if (act === 'stmt') pickStatement();
    else if (act === 'fitShelf') { S.edit[el.dataset.key] = +el.dataset.n; render(); }
    else if (act === 'aiProfiles') aiProfiles(el.dataset.all === '1', el);
    else if (act === 'aiEvents') aiEvents(el);
    else if (act === 'dropLine') { S.drop[el.dataset.key] = true; render(); }
    else if (act === 'forceWaste') { S.force[el.dataset.key] = true; render(); }
    else if (act === 'approve') approve(+el.dataset.g, el, !!el.dataset.send);
    else if (act === 'mail') sendOrder(id, el);
    else if (act === 'copyOrder') { var g = reco().groups[+el.dataset.g]; if (g && navigator.clipboard) navigator.clipboard.writeText(orderText(g)).then(function () { flash('Pedido copiado: pégalo en WhatsApp o en el email.', 'ok'); }); }
    else if (act === 'sent') api('stock_orders?id=eq.' + id, { method: 'PATCH', body: { status: 'enviado' }, prefer: 'return=minimal' }).then(function () { return reload('Pedido marcado como enviado.'); }).catch(fail);
    else if (act === 'cancelOrder') { ask('¿Cancelar este pedido?', 'Cancelar pedido', true).then(function (ok) { if (ok) api('stock_orders?id=eq.' + id, { method: 'PATCH', body: { status: 'cancelado' }, prefer: 'return=minimal' }).then(function () { return reload('Pedido cancelado.'); }).catch(fail); }); }
    else if (act === 'sale') {
      var qty = parseFloat(document.getElementById('rsQty').value); if (!(qty > 0)) return;
      api('rpc/stock_register_sale', { method: 'POST', body: { p_recipe: document.getElementById('rsRecipe').value, p_qty: qty, p_day: document.getElementById('rsDay').value, p_extra: document.getElementById('rsExtra').value === '1', p_note: '' } }).then(function () { return reload('Venta registrada: ingredientes descontados.'); }).catch(fail);
    }
    else if (act === 'delSale') { ask('¿Anular esta venta? Los ingredientes vuelven al almacén.', 'Anular venta', true).then(function (ok) { if (ok) api('stock_sales?id=eq.' + id, { method: 'DELETE', prefer: 'return=minimal' }).then(function () { return reload('Venta anulada.'); }).catch(fail); }); }
  });

  // Envía el pedido al email de la ficha del proveedor (función stock-order-email, que pone el pedido en «enviado»).
  function sendOrder(id, el, noAsk) {
    var o = byId(S.orders, id), s = o && byId(S.sup, o.supplier_id);
    if (!o || !s || !validMail(s.email)) { flash('Este proveedor no tiene un email válido en su ficha.', 'error'); return Promise.resolve(false); }
    return (noAsk ? Promise.resolve(true) : ask('¿Enviar este pedido a <b>' + esc(s.name) + '</b> (' + esc(s.email.trim()) + ')? Recibirás copia y sus respuestas te llegarán a ti.', 'Enviar pedido')).then(function (ok) {
      if (!ok) return false;
      if (el) el.disabled = true;
      return callFn('stock-order-email', { order_id: id }).then(function (r) {
      if (r.ok) return reload('Pedido enviado a ' + r.d.to + '.').then(function () { return true; });
      if (el) el.disabled = false;
      var d = r.d || {}; flash(d.error === 'not_configured' ? 'El envío de emails aún no está activado en el servidor.' : d.error === 'no_email' ? 'El proveedor no tiene un email válido.' : d.error === 'bad_status' ? 'Este pedido ya no se puede enviar (recibido o cancelado).' : d.error === 'send_failed' ? 'El servicio de correo ha rechazado el envío. Inténtalo de nuevo o envíalo a mano.' : r.status === 404 ? 'El envío de pedidos por email aún no está instalado en el servidor.' : 'No se ha podido enviar el pedido (' + r.status + ').', 'error');
      return false;
      }).catch(function () { if (el) el.disabled = false; flash('No se ha podido contactar con el servidor.', 'error'); return false; });
    });
  }
  function approve(gi, el, send) {
    var g = reco().groups[gi]; if (!g) return;
    var bad = g.lines.filter(function (l) { var i = lineInfo(l); return i.sr && i.sr.heavy; });
    var q0 = bad.length ? ask('<b>' + bad.map(function (l) { return esc(l.item.name); }).join(', ') + '</b> caducaría' + (bad.length === 1 ? '' : 'n') + ' antes de usarse (≈ ' + eur(bad.reduce(function (n, l) { return n + lineInfo(l).lost; }, 0)) + ' tirados). ¿Aprobar el pedido igualmente?', 'Aprobar igualmente') : Promise.resolve(true);
    var q1 = q0.then(function (ok) { return ok ? (!g.minOk ? ask('Este pedido no alcanza el mínimo de <b>' + esc(g.sup.name) + '</b> (' + eur(g.sup.min_order_cents) + '). ¿Aprobarlo igualmente?', 'Aprobar igualmente') : true) : false; });
    q1.then(function (ok) { return ok && send ? ask('Se aprobará el pedido y se enviará a <b>' + esc(g.sup.name) + '</b> (' + esc(g.sup.email.trim()) + '). Recibirás copia. ¿Continuar?', 'Aprobar y enviar') : ok; }).then(function (ok) { if (ok) doApprove(g, el, send); });
  }
  function doApprove(g, el, send) {
    el.disabled = true; var newId = null;
    var email = (A.session() || {}).email || '';
    api('stock_orders', { method: 'POST', body: { supplier_id: g.sup.id, status: 'aprobado', ordered_on: today(), expected_on: g.deliver, total_cents: g.total, due_on: g.due, approved_by: email }, prefer: 'return=representation' }).then(function (r) {
      var oid = newId = r[0].id;
      return api('stock_order_lines', { method: 'POST', body: g.lines.map(function (l) { return { order_id: oid, item_id: l.item.id, offer_id: l.offer.id, packs: l.packs, rec_packs: l.recPacks, pack_qty: l.offer.pack_qty, price_cents: l.offer.price_cents }; }), prefer: 'return=minimal' });
    }).then(function () { S.edit = {}; S.drop = {}; return load(); }).then(function () {
      if (!send) { render(); flash('Pedido aprobado. Envíalo al proveedor (por email desde «Pedidos» o copiando el texto); cuando llegue, escanea su albarán en «Pedidos» para dar la recepción por buena.', 'ok'); return; }
      render(); return sendOrder(newId, null, true);
    }).catch(function (x) { el.disabled = false; fail(x); });
  }

  // ── Producto ──
  function openItem(it) {
    var offs = it ? S.offers.filter(function (o) { return o.item_id === it.id; }) : [], f = it && Array.isArray(it.dow) ? it.dow : [1, 1, 1, 1, 1, 1, 1];
    function offRow(o) {
      o = o || {};
      return '<tr data-oid="' + (o.id || '') + '"><td><select class="of-sup">' + S.sup.map(function (s) { return '<option value="' + s.id + '"' + (o.supplier_id === s.id ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select></td><td><input class="of-r" value="' + esc(o.supplier_ref || '') + '" placeholder="código" size="8"></td><td><input class="of-f" value="' + esc(o.format || '') + '" placeholder="caja 6 kg"></td><td><input class="of-q sk-in" type="number" step="any" min="0" value="' + (o.pack_qty || '') + '"></td><td><input class="of-p sk-in" type="number" step="0.01" min="0" value="' + (o.price_cents != null ? o.price_cents / 100 : '') + '"></td><td><input class="of-m sk-in" type="number" min="1" step="1" value="' + (o.min_packs || 1) + '"></td><td><button type="button" class="ad-btn is-small is-ghost is-danger" data-delrow>×</button></td></tr>';
    }
    var m = modal('<h2>' + (it ? 'Editar producto' : 'Nuevo producto') + '</h2><p class="ad-msg is-error" id="itMsg" hidden></p><div class="ad-grid">' +
      '<label class="ad-field"><span>Nombre</span><input id="itName" value="' + esc(it ? it.name : '') + '"></label><label class="ad-field"><span>Categoría</span><input id="itCat" value="' + esc(it ? it.category : '') + '" placeholder="Lácteos, Verdura…"></label>' +
      '<label class="ad-field"><span>Unidad</span><select id="itUnit">' + Object.keys(UN).map(function (k) { return '<option value="' + k + '"' + (it && it.unit === k ? ' selected' : '') + '>' + UN[k] + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>También se mide en</span><select id="itAlt"><option value="">— solo en su unidad —</option>' + Object.keys(UN).map(function (k) { return '<option value="' + k + '"' + (it && it.alt_unit === k ? ' selected' : '') + '>' + UN[k] + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field" id="itAltW"' + (it && it.alt_unit ? '' : ' hidden') + '><span>Equivalencia' + info('Cuánto vale <b>1</b> de la otra unidad expresado en la unidad principal. Por ejemplo, si el producto va en kg y también en unidades, y 1 ud pesa 150 g, pon 0,15.') + '</span><input id="itAltF" type="number" step="any" min="0" value="' + (it && it.alt_factor ? it.alt_factor : '') + '" placeholder="p. ej. 0,15"></label>' +
      '<label class="ad-field"><span>Ubicación</span><select id="itLoc">' + Object.keys(LOC).map(function (k) { return '<option value="' + k + '"' + (it && it.location === k ? ' selected' : '') + '>' + LOC[k] + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Stock de seguridad</span><input id="itSafe" type="number" step="any" min="0" value="' + (it ? it.safety : 0) + '"></label><label class="ad-field"><span>Vida útil (días)' + info('Cuántos días dura desde que llega (tomate 1–3, pescado fresco 2, leche 5). Si pides más de lo que se gasta en ese tiempo, Compras te avisa de que caducaría.' + (it && it.shelf_ai ? ' <b>La vida útil actual la estimó la IA</b>: corrígela si no es la tuya.' : '')) + '</span><input id="itShelf" type="number" min="1" value="' + (it && it.shelf_life_days || '') + '" placeholder="no caduca pronto"></label>' +
      '<label class="ad-field"><span>Consumo diario estimado</span><input id="itUse" type="number" step="any" min="0" value="' + (it ? it.daily_use : 0) + '"></label>' + (it || !can('stock_count') ? '' : '<label class="ad-field"><span>Stock actual</span><input id="itStock" type="number" step="any" min="0" value="0"></label>') + '</div>' +
      '<h4 class="sk-sub">Consumo por día de la semana' + info('Factor sobre el consumo diario (1 = normal; 1,6 = un 60 % más). Si lo dejas todo en 1, se usa el perfil de la IA' + (it && Array.isArray(it.ai_dow) ? ' (' + DN.map(function (d, i) { return d + ' ' + num(+it.ai_dow[i], 1); }).join(' · ') + ')' : '') + '; cuando haya ventas, se usa el consumo real.') + '</h4><div class="sk-dow">' + DN.map(function (d, i) { return '<label>' + d + '<input class="sk-in dw" type="number" step="0.1" min="0" value="' + f[i] + '"></label>'; }).join('') + '</div>' +
      '<details class="sk-ses"><summary>Estacionalidad anual' + (it && Array.isArray(it.season) ? ' <span class="sk-tag sk-gry">propuesta por IA</span>' : '') + info('Factor por mes sobre el consumo medio del año (1 = normal; 2 = el doble; 0,5 = la mitad). ' + (it && it.ai_note ? '<b>IA:</b> ' + esc(it.ai_note) : 'Déjalo en blanco o todo en 1 si no hay estación.')) + '</summary><div class="sk-dow sk-mes">' + MES.map(function (d, i) { return '<label>' + d + '<input class="sk-in sea" type="number" step="0.1" min="0" value="' + (it && Array.isArray(it.season) ? num(+it.season[i], 2).replace(',', '.') : 1) + '"></label>'; }).join('') + '</div></details>' +
      '<h4 class="sk-sub">Proveedores y precios</h4><div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Proveedor</th><th>Ref. proveedor</th><th>Formato</th><th>Uds. por envase</th><th>Precio envase (€, sin IVA)</th><th>Mín. envases</th><th></th></tr></thead><tbody id="itOffers">' + (offs.length ? offs.map(offRow).join('') : '') + '</tbody></table></div>' + (S.sup.length ? '<button type="button" class="ad-btn is-small is-ghost" id="itAddOffer">+ Proveedor</button>' : '<span class="ad-meta">Crea primero algún proveedor.</span>') +
      '<div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:1rem"><button type="button" class="ad-btn" id="itSave">Guardar</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button>' + (it ? '<button type="button" class="ad-btn is-ghost is-danger" id="itDel">Archivar</button>' : '') + '</div>', function (m) {
      var altS = m.querySelector('#itAlt'); altS.addEventListener('change', function () { m.querySelector('#itAltW').hidden = !altS.value; });
      var add = m.querySelector('#itAddOffer'); if (add) add.addEventListener('click', function () { m.querySelector('#itOffers').insertAdjacentHTML('beforeend', offRow()); });
      m.addEventListener('click', function (e) { var d = e.target.closest('[data-delrow]'); if (d) d.closest('tr').remove(); });
      var del = m.querySelector('#itDel'); if (del) del.addEventListener('click', function () { ask('¿Archivar este producto? Deja de aparecer en recomendaciones; el historial se conserva.', 'Archivar', true).then(function (ok) { if (ok) api('stock_items?id=eq.' + it.id, { method: 'PATCH', body: { active: false }, prefer: 'return=minimal' }).then(function () { m.remove(); return reload('Producto archivado.'); }).catch(fail); }); });
      m.querySelector('#itSave').addEventListener('click', function () {
        var q = function (s) { return m.querySelector(s); }, msg = q('#itMsg'), name = q('#itName').value.trim();
        if (!name) { msg.textContent = 'Pon un nombre.'; msg.hidden = false; return; }
        var dw = [].map.call(m.querySelectorAll('.dw'), function (x) { return parseFloat(x.value) >= 0 ? parseFloat(x.value) : 1; });
        var rows = [].map.call(m.querySelectorAll('#itOffers tr'), function (tr) { return { id: tr.dataset.oid, supplier_id: tr.querySelector('.of-sup').value, supplier_ref: tr.querySelector('.of-r').value.trim(), format: tr.querySelector('.of-f').value.trim(), pack_qty: parseFloat(tr.querySelector('.of-q').value), price_cents: Math.round((parseFloat(tr.querySelector('.of-p').value) || 0) * 100), min_packs: parseInt(tr.querySelector('.of-m').value, 10) || 1 }; });
        if (rows.some(function (r) { return !(r.pack_qty > 0); })) { msg.textContent = 'Cada proveedor necesita las unidades que trae el envase.'; msg.hidden = false; return; }
        var body = { name: name, category: q('#itCat').value.trim(), unit: q('#itUnit').value, location: q('#itLoc').value, safety: parseFloat(q('#itSafe').value) || 0, shelf_life_days: parseInt(q('#itShelf').value, 10) || null, shelf_ai: it && it.shelf_ai && (parseInt(q('#itShelf').value, 10) || null) === it.shelf_life_days, season: (function () { var v = [].map.call(m.querySelectorAll('.sea'), function (x) { return parseFloat(x.value) >= 0 ? parseFloat(x.value) : 1; }); return v.some(function (x) { return Math.abs(x - 1) > 1e-9; }) ? v : null; })(), daily_use: parseFloat(q('#itUse').value) || 0, dow: dw };
        if (!(it && 'season' in it) && body.season === null) delete body.season;   // columnas nuevas: solo si ya existen en la base o hay valor
        if (!(it && 'shelf_ai' in it)) delete body.shelf_ai;
        var altV = q('#itAlt').value, altF = parseFloat(q('#itAltF').value);
        if (altV && !(altF > 0)) { msg.textContent = 'Indica a cuántas unidades equivale 1 de la otra unidad (p. ej. 1 ud = 0,15 kg).'; msg.hidden = false; return; }
        if (altV && altV === q('#itUnit').value) { msg.textContent = 'La otra unidad debe ser distinta de la principal.'; msg.hidden = false; return; }
        if (altV || (it && it.alt_unit)) { body.alt_unit = altV || null; body.alt_factor = altV ? altF : null; }
        // Sin stock, el coste del producto es el de su tarifa más barata (con stock se mantiene el coste medio ponderado de las entradas).
        var bestC = rows.reduce(function (b, r) { var c = r.price_cents > 0 && r.pack_qty > 0 ? r.price_cents / 100 / r.pack_qty : 0; return c > 0 && (b === 0 || c < b) ? c : b; }, 0);
        if (bestC > 0 && !(it && +it.stock > 0)) body.cost = Math.round(bestC * 10000) / 10000;
        this.disabled = true; var self = this;
        (it ? api('stock_items?id=eq.' + it.id, { method: 'PATCH', body: body, prefer: 'return=representation' }) : api('stock_items', { method: 'POST', body: body, prefer: 'return=representation' })).then(function (r) {
          if (!r || !r[0]) throw new Error('No se ha guardado: tu usuario no puede editar productos (hace falta el permiso de editar Trastienda).');
          var iid = r[0].id, keep = rows.filter(function (x) { return x.id; }).map(function (x) { return x.id; }), jobs = [];
          offs.forEach(function (o) { if (keep.indexOf(o.id) === -1) jobs.push(api('stock_offers?id=eq.' + o.id, { method: 'DELETE', prefer: 'return=minimal' })); });
          rows.forEach(function (x) { var b2 = { item_id: iid, supplier_id: x.supplier_id, format: x.format, pack_qty: x.pack_qty, price_cents: x.price_cents, min_packs: x.min_packs }; var old = byId(offs, x.id); if (x.supplier_ref || (old && 'supplier_ref' in old && old.supplier_ref)) b2.supplier_ref = x.supplier_ref; jobs.push(x.id ? api('stock_offers?id=eq.' + x.id, { method: 'PATCH', body: b2, prefer: 'return=representation' }).then(function (u) { if (!u || !u.length) throw new Error('No se ha guardado el precio: tu usuario no puede cambiar tarifas.'); }) : api('stock_offers', { method: 'POST', body: b2, prefer: 'return=minimal' })); });
          var st = !it && q('#itStock') && parseFloat(q('#itStock').value) > 0 ? api('stock_movements?select=id', { method: 'POST', body: { item_id: iid, kind: 'ajuste', qty: parseFloat(q('#itStock').value), note: 'stock inicial', ref: 'alta', created_by: (A.session() || {}).email || '' }, prefer: 'return=representation' }).then(function (res) { return notifyMoves((res || []).map(function (x) { return x.id; })); }) : null;
          return Promise.all(jobs.concat(st ? [st] : []));
        }).then(function () { m.remove(); return reload('Producto guardado.'); }).catch(function (x) { self.disabled = false; msg.textContent = 'No se ha podido guardar: ' + (/duplicate|unique/.test(x.message) ? 'ese proveedor ya tiene ese formato.' : x.message); msg.hidden = false; });
      });
    });
  }

  // ── Proveedor ──
  function openSup(s) {
    function days(name, sel) { return '<div class="sk-days">' + DL.map(function (d, i) { return '<label><input type="checkbox" name="' + name + '" value="' + (i + 1) + '"' + (sel.indexOf(i + 1) !== -1 ? ' checked' : '') + '>' + d + '</label>'; }).join('') + '</div>'; }
    modal('<h2>' + (s ? 'Editar proveedor' : 'Nuevo proveedor') + '</h2><p class="ad-msg is-error" id="spMsg" hidden></p><div class="ad-grid">' +
      '<label class="ad-field"><span>Nombre</span><input id="spName" value="' + esc(s ? s.name : '') + '"></label><label class="ad-field"><span>Persona de contacto</span><input id="spContact" value="' + esc(s ? s.contact : '') + '"></label>' +
      '<label class="ad-field"><span>Email para enviarle los pedidos' + info('Con el email, desde Compras puedes enviarle cada pedido con un clic (te llega copia y sus respuestas te llegan a ti).') + '</span><input id="spEmail" type="email" inputmode="email" autocomplete="off" placeholder="pedidos@proveedor.com" value="' + esc(s ? s.email : '') + '"></label><label class="ad-field"><span>Teléfono / WhatsApp</span><input id="spPhone" value="' + esc(s ? s.phone : '') + '"></label></div>' +
      '<div class="ad-field"><span>Días en que se puede pedir</span>' + days('od', s ? s.order_days : [1, 2, 3, 4, 5]) + '</div><div class="ad-grid"><label class="ad-field"><span>Hora límite del pedido</span><input id="spCut" type="time" value="' + mins(s ? s.cutoff_min : 1080) + '"></label><label class="ad-field"><span>Plazo de entrega (días tras el pedido)</span><input id="spLead" type="number" min="0" max="30" value="' + (s ? s.lead_days : 1) + '"></label></div>' +
      '<div class="ad-field"><span>Días en que reparte</span>' + days('dd', s ? s.delivery_days : [1, 2, 3, 4, 5, 6]) + '</div>' +
      '<label class="ad-field"><span>Cómo sale en el extracto del banco' + info('Ayuda a comprobar sus recibos en el extracto. Sus festivos y cierres se gestionan en <b>Calendario</b>' + (s && (s.closed_dates || []).length ? ' (fechas antiguas de esta ficha que se siguen respetando: ' + esc(s.closed_dates.join(', ')) + ')' : '') + '.') + '</span><input id="spAlias" value="' + esc(s ? s.bank_alias || '' : '') + '" placeholder="p. ej. DISTR LEVANTE SL"></label>' +
      '<div class="ad-grid"><label class="ad-field"><span>Pago</span><select id="spPay">' + [0, 7, 15, 30, 60, 90].map(function (d) { return '<option value="' + d + '"' + (s && +s.payment_days === d ? ' selected' : '') + '>' + (d ? 'a ' + d + ' días' : 'contado') + '</option>'; }).join('') + '</select></label><label class="ad-field"><span>Pedido mínimo (€, sin IVA)</span><input id="spMin" type="number" step="1" min="0" value="' + (s ? s.min_order_cents / 100 : 0) + '"></label></div>' +
      '<label class="ad-field"><span>Notas</span><textarea id="spNotes">' + esc(s ? s.notes : '') + '</textarea></label>' +
      '<div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:0.5rem"><button type="button" class="ad-btn" id="spSave">Guardar</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button>' + (s ? '<button type="button" class="ad-btn is-ghost is-danger" id="spOff">' + (s.active ? 'Desactivar' : 'Activar') + '</button>' : '') + '</div>', function (m) {
      var q = function (x) { return m.querySelector(x); }, chk = function (n) { return [].map.call(m.querySelectorAll('input[name="' + n + '"]:checked'), function (c) { return +c.value; }); };
      var off = q('#spOff'); if (off) off.addEventListener('click', function () { api('stock_suppliers?id=eq.' + s.id, { method: 'PATCH', body: { active: !s.active }, prefer: 'return=minimal' }).then(function () { m.remove(); return reload('Proveedor actualizado.'); }).catch(fail); });
      q('#spSave').addEventListener('click', function () {
        var msg = q('#spMsg'), name = q('#spName').value.trim(); if (!name) { msg.textContent = 'Pon un nombre.'; msg.hidden = false; return; }
        var od = chk('od'), dd = chk('dd'); if (!od.length || !dd.length) { msg.textContent = 'Marca al menos un día de pedido y uno de reparto.'; msg.hidden = false; return; }
        if (q('#spEmail').value.trim() && !validMail(q('#spEmail').value)) { msg.textContent = 'El email no parece válido (una sola dirección, por ejemplo pedidos@proveedor.com).'; msg.hidden = false; return; }
        var cut = q('#spCut').value.split(':'), body = { name: name, contact: q('#spContact').value.trim(), email: q('#spEmail').value.trim(), phone: q('#spPhone').value.trim(), order_days: od, delivery_days: dd, cutoff_min: (+cut[0] || 0) * 60 + (+cut[1] || 0), lead_days: parseInt(q('#spLead').value, 10) || 0, bank_alias: q('#spAlias').value.trim(), payment_days: +q('#spPay').value, min_order_cents: Math.round((parseFloat(q('#spMin').value) || 0) * 100), notes: q('#spNotes').value.trim() };
        this.disabled = true; var self = this;
        (s ? api('stock_suppliers?id=eq.' + s.id, { method: 'PATCH', body: body, prefer: 'return=minimal' }) : api('stock_suppliers', { method: 'POST', body: body, prefer: 'return=minimal' })).then(function () { m.remove(); return reload('Proveedor guardado.'); }).catch(function (x) { self.disabled = false; msg.textContent = x.message; msg.hidden = false; });
      });
    });
  }

  // ── Escandallo ──
  // Desplegable «Producto de Ágora» agrupado por familia (si ya se ha sincronizado la carta).
  function agPick(r, pre) {
    var U = agUnits().list, cur = r ? r.agora_id + '|' + (r.agora_format || '') : pre ? pre.pid + '|' + pre.fmt : '|';
    if (!U.length) return r && r.agora_id ? '<label class="ad-field"><span>Producto de Ágora</span><input value="' + esc(r.agora_id) + '" disabled></label>' : '';
    var by = {}; U.forEach(function (u) { (by[u.fam] = by[u.fam] || []).push(u); });
    var known = !!agUnits().map[cur] || cur === '|';
    return '<label class="ad-field"><span>Producto de Ágora (enlaza el precio)</span><select id="rcAg"><option value="|">Sin enlazar</option>' + (known ? '' : '<option value="' + esc(cur) + '" selected>Código ' + esc(cur.replace(/\|$/, '')) + ' (ya no está en el catálogo)</option>') +
      Object.keys(by).sort().map(function (f) { return '<optgroup label="' + esc(f) + '">' + by[f].map(function (u) { var k = u.pid + '|' + u.fmt; return '<option value="' + esc(k) + '" data-p="' + u.price + '" data-l="' + esc(u.label) + '"' + (k === cur ? ' selected' : '') + '>' + esc(u.label) + ' · ' + eur(u.price) + '</option>'; }).join('') + '</optgroup>'; }).join('') + '</select></label>';
  }
  // Desde la ficha de un producto: «Crear escandallo Ágora». Se proponen los productos de Ágora que parecen ser este (por el nombre) con el
  // escandallo ya montado (este producto como ingrediente, la cantidad según el formato: una copa = 0,1 botella…); si ninguno sirve, se busca a mano.
  function openAgPick(it) {
    var U = agUnits().list;
    function toks(t) { return norm(t).replace(/[^a-z0-9ñ ]/g, ' ').split(/\s+/).filter(function (w) { return w.length >= 3 && !/^\d/.test(w) && !/^(los|las|del|con|sin|para|por|cl|ml|ltr|lt)$/.test(w); }); }
    function lineFor(u) {   // cantidad del producto en una venta de esta unidad (en la unidad base del producto)
      var q = +u.ratio > 0 ? +u.ratio : 1;
      if (it.unit === 'ud') return { item_id: it.id, qty: q };
      var m = /(\d+(?:[.,]\d+)?)\s*(cl|ml|l|lt|litros?)\b/i.exec(it.name || '');   // «70 cl» → litros del envase
      if (m && it.unit === 'l') { var v = parseFloat(m[1].replace(',', '.')), k = m[2].toLowerCase(); return { item_id: it.id, qty: q * (k === 'cl' ? v / 100 : k === 'ml' ? v / 1000 : v) }; }
      return { item_id: it.id, qty: '' };
    }
    var pt = toks(it.name), df = {};
    pt.forEach(function (w) { df[w] = U.filter(function (u) { return toks(u.label + ' ' + u.fam).indexOf(w) !== -1; }).length; });
    var tot = pt.reduce(function (n, w) { return n + (df[w] ? 1 / df[w] : 0); }, 0);
    var sug = U.map(function (u) { var ut = toks(u.label + ' ' + u.fam), sc = 0; pt.forEach(function (w) { if (ut.indexOf(w) !== -1) sc += 1 / df[w]; }); return { u: u, sc: sc }; })
      .filter(function (x) { return x.sc > 0; }).sort(function (a, b2) { return b2.sc - a.sc; }).slice(0, 6);
    var mine = {}; S.lines.forEach(function (l) { if (l.item_id === it.id) mine[l.recipe_id] = 1; });
    function rowH(u, top) {
      var rs = recipesOf(u), has = rs.length, withMe = rs.some(function (r) { return mine[r.id]; });
      return '<tr><td><b>' + esc(u.label) + '</b><br><span class="ad-meta">' + esc(u.fam) + '</span></td><td class="nowrap">' + (u.price ? eur(u.price) : '—') + '</td><td>' + (top ? '<span class="sk-tag sk-grn">Sugerido</span> ' : '') + (has ? '<span class="sk-tag sk-gry">' + (withMe ? 'Ya lleva este producto' : 'Ya tiene escandallo') + '</span>' : '') + '</td><td class="nowrap">' +
        (has ? btn('data-ap="edit" data-key="' + esc(u.pid + '|' + u.fmt) + '"', 'Editar el existente', 'is-ghost') : btn('data-ap="new" data-key="' + esc(u.pid + '|' + u.fmt) + '"', 'Crear escandallo')) + '</td></tr>';
    }
    var m = modal('<h2 class="ad-sub">Crear escandallo en Ágora</h2><p class="ad-meta">Producto: <b>' + esc(it.name) + '</b>. Elige a qué producto de Ágora corresponde; el escandallo se monta con este producto como ingrediente y tú lo revisas antes de guardar.</p>' +
      '<div class="st-card"><h3>Propuestos</h3>' + (sug.length ? '<div class="ad-table-wrap"><table class="ad-table"><tbody>' + sug.map(function (x, i) { return rowH(x.u, i === 0 && tot > 0 && x.sc >= tot / 2); }).join('') + '</tbody></table></div>' : '<p class="ad-meta">No hay ningún producto de Ágora que se parezca por el nombre. Búscalo a mano aquí abajo.</p>') + '</div>' +
      '<div class="st-card"><h3>Buscar a mano</h3><input type="search" id="apQ" class="sk-in" style="width:100%" placeholder="Nombre del producto o la familia en Ágora…" autocomplete="off"><div id="apRes" class="ad-table-wrap"></div></div>' +
      '<div class="sk-act"><button type="button" class="ad-btn is-small is-ghost" data-close>Cerrar</button></div>', function (m) {
      var res = m.querySelector('#apRes');
      m.querySelector('#apQ').addEventListener('input', function () {
        var w = norm(this.value).trim().split(/\s+/).filter(Boolean);
        if (!w.length) { res.innerHTML = ''; return; }
        var hit = U.filter(function (u) { var k = norm(u.label + ' ' + u.fam); return w.every(function (x) { return k.indexOf(x) !== -1; }); });
        res.innerHTML = hit.length ? '<table class="ad-table"><tbody>' + hit.slice(0, 15).map(function (u) { return rowH(u, false); }).join('') + '</tbody></table>' + (hit.length > 15 ? '<p class="ad-meta">Hay ' + hit.length + ' resultados; escribe más para afinar.</p>' : '') : '<p class="ad-empty">Nada coincide.</p>';
      });
      m.addEventListener('click', function (e) {
        var b = e.target.closest('[data-ap]'); if (!b) return;
        var u = agUnits().map[b.dataset.key]; if (!u) return;
        m.remove();
        if (b.dataset.ap === 'edit') { var r = recipesOf(u)[0]; if (r) openRecipe(r); return; }
        var pre = {}; Object.keys(u).forEach(function (k) { pre[k] = u[k]; }); pre.line = lineFor(u); openRecipe(null, pre);
      });
    });
  }
  function openRecipe(r, pre) {
    var ls = r ? S.lines.filter(function (l) { return l.recipe_id === r.id; }) : pre && pre.line ? [pre.line] : [];
    function row(l) {
      l = l || {}; var it = byId(S.items, l.item_id), mult = it && it.unit !== 'ud' ? 1000 : 1;
      return '<tr><td><select class="rl-it">' + activeItems().map(function (i) { return '<option value="' + i.id + '" data-u="' + i.unit + '"' + (l.item_id === i.id ? ' selected' : '') + '>' + esc(i.name) + ' (' + unit(i) + ')</option>'; }).join('') + '</select></td><td><input class="rl-q sk-in" type="number" step="any" value="' + (l.qty ? +l.qty * mult : '') + '"> <span class="rl-u ad-meta">' + (it ? (it.unit === 'kg' ? 'g' : it.unit === 'l' ? 'ml' : 'ud') : 'g/ml/ud') + '</span></td><td><button type="button" class="ad-btn is-small is-ghost is-danger" data-delrow>×</button></td></tr>';
    }
    modal('<h2>' + (r ? 'Editar escandallo' : 'Nuevo escandallo') + '</h2><p class="ad-msg is-error" id="rcMsg" hidden></p><div class="ad-grid"><label class="ad-field"><span>Plato</span><input id="rcName" value="' + esc(r ? r.name : pre ? pre.label : '') + '"></label><label class="ad-field"><span>Precio de venta (€, IVA incl.)</span><input id="rcPrice" type="number" step="0.05" min="0" value="' + (r ? r.price_cents / 100 : pre ? pre.price / 100 : '') + '"></label>' + agPick(r, pre) + '</div>' +
      '<p class="ad-meta st-help">Cantidad por ración: en gramos o mililitros para los productos en kg o L, y en unidades para los de unidades. Un número <b>negativo resta</b>: sirve para suplementos que sustituyen a otro producto (p. ej. el extra de Red Bull lleva 1 Red Bull y −1 botellín de refresco, y su coste es la diferencia).</p><table class="ad-table"><thead><tr><th>Ingrediente</th><th>Cantidad por ración</th><th></th></tr></thead><tbody id="rcLines">' + ls.map(row).join('') + '</tbody></table><button type="button" class="ad-btn is-small is-ghost" id="rcAdd">+ Ingrediente</button>' +
      '<div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:1rem"><button type="button" class="ad-btn" id="rcSave">Guardar</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button>' + (r ? '<button type="button" class="ad-btn is-ghost is-danger" id="rcDel">Borrar</button>' : '') + '</div>', function (m) {
      var q = function (x) { return m.querySelector(x); };
      var ag = q('#rcAg'); function agSync2() { if (!ag) return; var o = ag.selectedOptions[0], has = !!ag.value, pr = q('#rcPrice'); pr.disabled = has && o && o.dataset.p != null; if (has && o && o.dataset.p != null) { pr.value = (+o.dataset.p / 100).toFixed(2); if (!q('#rcName').value.trim()) q('#rcName').value = o.dataset.l; } }
      if (ag) { ag.addEventListener('change', agSync2); agSync2(); }
      q('#rcAdd').addEventListener('click', function () { q('#rcLines').insertAdjacentHTML('beforeend', row()); });
      m.addEventListener('click', function (e) { var d = e.target.closest('[data-delrow]'); if (d) d.closest('tr').remove(); });
      m.addEventListener('change', function (e) { if (e.target.classList.contains('rl-it')) { var u = e.target.selectedOptions[0].dataset.u; e.target.closest('tr').querySelector('.rl-u').textContent = u === 'kg' ? 'g' : u === 'l' ? 'ml' : 'ud'; } });
      var del = q('#rcDel'); if (del) del.addEventListener('click', function () { ask('¿Borrar este escandallo? Las ventas registradas con él también se borran del historial.', 'Borrar', true).then(function (ok) { if (ok) api('stock_recipes?id=eq.' + r.id, { method: 'DELETE', prefer: 'return=minimal' }).then(function () { m.remove(); return reload('Escandallo borrado.'); }).catch(fail); }); });
      q('#rcSave').addEventListener('click', function () {
        var msg = q('#rcMsg'), name = q('#rcName').value.trim(); if (!name) { msg.textContent = 'Pon el nombre del plato.'; msg.hidden = false; return; }
        var lines = [].map.call(m.querySelectorAll('#rcLines tr'), function (tr) { var sel = tr.querySelector('.rl-it'), u = sel.selectedOptions[0].dataset.u, v = parseFloat(tr.querySelector('.rl-q').value); return { item_id: sel.value, qty: v / (u === 'ud' ? 1 : 1000) }; }).filter(function (l) { return isFinite(l.qty) && l.qty !== 0; });
        if (!lines.length) { msg.textContent = 'Añade al menos un ingrediente con cantidad.'; msg.hidden = false; return; }
        var agv = q('#rcAg') ? q('#rcAg').value.split('|') : [r ? r.agora_id : '', r ? r.agora_format : ''], body = { name: name, price_cents: Math.round((parseFloat(q('#rcPrice').value) || 0) * 100), agora_id: agv[0] || '', agora_format: agv.slice(1).join('|') }; this.disabled = true; var self = this;
        (r ? api('stock_recipes?id=eq.' + r.id, { method: 'PATCH', body: body, prefer: 'return=representation' }) : api('stock_recipes', { method: 'POST', body: body, prefer: 'return=representation' })).then(function (rr) {
          var rid = rr[0].id; return (r ? api('stock_recipe_lines?recipe_id=eq.' + rid, { method: 'DELETE', prefer: 'return=minimal' }) : Promise.resolve()).then(function () { return api('stock_recipe_lines', { method: 'POST', body: lines.map(function (l) { return { recipe_id: rid, item_id: l.item_id, qty: l.qty }; }), prefer: 'return=minimal' }); });
        }).then(function () { m.remove(); return reload('Escandallo guardado.'); }).catch(function (x) { self.disabled = false; msg.textContent = x.message; msg.hidden = false; });
      });
    });
  }

  // ── Entrada / merma / ajuste manual ──
  function openMove() {
    var its = activeItems();
    modal('<h2>Entrada o ajuste</h2><p class="ad-msg is-error" id="mvMsg" hidden></p><div class="ad-grid"><label class="ad-field"><span>Producto</span><select id="mvItem">' + its.map(function (i) { return '<option value="' + i.id + '">' + esc(i.name) + ' (' + unit(i) + (altU(i) ? ' / ' + UN[altU(i)] : '') + ')</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Qué ha pasado</span><select id="mvKind"><option value="entrada">Entrada de mercancía (suma)</option><option value="ajuste">Ajuste (puede ser + o −)</option></select></label><label class="ad-field"><span>Cantidad</span><span style="display:flex;gap:0.4rem"><input id="mvQty" type="number" step="any" style="flex:1"><select id="mvUnit"></select></span></label><label class="ad-field"><span>Nota</span><input id="mvNote" placeholder="regalo, error de recuento…"></label>' +
      '<label class="ad-field"><span>Ubicación</span><select id="mvLoc"></select></label><label class="ad-field" id="mvExpW"><span>Caduca el (opcional)</span><input id="mvExp" type="date"></label></div><p class="ad-meta st-help">Las mermas y los caducados se registran en una <b>ficha de merma</b> (botón «Ficha de merma»).</p>' +
      '<div class="ad-actions" style="display:flex;gap:0.5rem"><button type="button" class="ad-btn" id="mvSave">Guardar</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div>', function (m) {
      function sync() { var it = byId(S.items, m.querySelector('#mvItem').value); m.querySelector('#mvUnit').innerHTML = it ? unitOpts(it) : ''; m.querySelector('#mvLoc').innerHTML = locOpts(it ? it.location : 'almacen'); m.querySelector('#mvExpW').style.display = m.querySelector('#mvKind').value !== 'entrada' ? 'none' : ''; }
      m.querySelector('#mvItem').addEventListener('change', sync); m.querySelector('#mvKind').addEventListener('change', sync); sync();
      m.querySelector('#mvSave').addEventListener('click', function () {
        var kind = m.querySelector('#mvKind').value, v = parseFloat(m.querySelector('#mvQty').value), msg = m.querySelector('#mvMsg'), it = byId(S.items, m.querySelector('#mvItem').value), u = m.querySelector('#mvUnit').value;
        if (!v || isNaN(v) || !it) { msg.textContent = 'Indica la cantidad.'; msg.hidden = false; return; }
        var base = toBase(it, v, u), qty = kind === 'entrada' ? Math.abs(base) : base; this.disabled = true; var self = this;
        var body = { item_id: it.id, kind: kind, qty: qty, location: m.querySelector('#mvLoc').value || it.location, note: m.querySelector('#mvNote').value.trim(), created_by: (A.session() || {}).email || '' };
        if (u !== it.unit) { body.input_qty = v; body.input_unit = u; }
        if (kind === 'entrada' && m.querySelector('#mvExp').value) body.expires_on = m.querySelector('#mvExp').value;
        api('stock_movements?select=id', { method: 'POST', body: body, prefer: 'return=representation' }).then(function (res) { m.remove(); return notifyMoves((res || []).map(function (x) { return x.id; })).then(function (n) { return reload(n.ok ? 'Movimiento guardado.' + notifyText(n) : null).then(function () { if (!n.ok) flash('Movimiento guardado.' + notifyText(n), 'error'); }); }); }).catch(function (x) { self.disabled = false; msg.textContent = x.message; msg.hidden = false; });
      });
    });
  }
  // ── Fichas de merma: motivo + líneas por unidades o por peso; se avisa por email a bill@roce.es ──
  function openWaste(pre) {
    pre = pre || {}; var its = activeItems();
    if (!its.length) { flash('Aún no hay productos.', 'error'); return; }
    function row(l) {
      l = l || {}; var it = byId(S.items, l.item_id) || its[0];
      return '<tr><td><select class="wl-i">' + its.map(function (i) { return '<option value="' + i.id + '"' + (i.id === it.id ? ' selected' : '') + '>' + esc(i.name) + '</option>'; }).join('') + '</select></td><td><input class="wl-q sk-in" type="number" step="any" min="0" value="' + (l.qty ? Math.round(l.qty * 1000) / 1000 : '') + '"></td><td><select class="wl-u">' + unitOpts(it) + '</select></td><td class="wl-v nowrap"></td><td><button type="button" class="ad-btn is-small is-ghost is-danger" data-delrow>×</button></td></tr>';
    }
    modal('<h2>Ficha de merma</h2><p class="ad-msg is-error" id="wMsg" hidden></p><div class="ad-grid"><label class="ad-field"><span>Motivo</span><select id="wReason">' + Object.keys(WR).map(function (k) { return '<option value="' + k + '"' + (pre.reason === k ? ' selected' : '') + '>' + WR[k] + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Observaciones</span><input id="wNote" placeholder="qué pasó, dónde, quién lo detectó…" value="' + esc(pre.note || '') + '"></label></div>' +
      '<table class="ad-table"><thead><tr><th>Producto</th><th>Cantidad</th><th>Unidad</th><th>Valor</th><th></th></tr></thead><tbody id="wRows">' + (pre.lines && pre.lines.length ? pre.lines.map(row).join('') : row()) + '</tbody><tfoot><tr><td colspan="3" style="text-align:right"><b>Valor total</b></td><td class="nowrap"><b id="wTot">0,00 €</b></td><td></td></tr></tfoot></table>' +
      '<button type="button" class="ad-btn is-small is-ghost" id="wAdd">+ Producto</button><p class="ad-meta st-help">Puedes indicar la cantidad en unidades o en peso/volumen si el producto tiene las dos. Al guardar se descuenta del stock y se envía la ficha por email a ' + COUNT_TO + '.</p>' +
      '<div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:0.6rem"><button type="button" class="ad-btn" id="wSave">Guardar ficha</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div>', function (m) {
      var tb = m.querySelector('#wRows');
      function calc() { var tot = 0; [].forEach.call(tb.querySelectorAll('tr'), function (tr) { var it = byId(S.items, tr.querySelector('.wl-i').value), v = parseFloat(tr.querySelector('.wl-q').value), u = tr.querySelector('.wl-u').value, c = tr.querySelector('.wl-v'); if (!it || !(v > 0)) { c.textContent = ''; return; } var b = toBase(it, v, u), val = b * +it.cost; tot += val; c.innerHTML = eurN(val) + (altNote(it, v, u) ? '<br><span class="ad-meta">' + altNote(it, v, u).replace(/[()]/g, '').trim() + '</span>' : ''); }); m.querySelector('#wTot').textContent = eurN(tot); }
      m.addEventListener('input', calc); m.addEventListener('change', function (e) { if (e.target.classList.contains('wl-i')) { var it = byId(S.items, e.target.value); e.target.closest('tr').querySelector('.wl-u').innerHTML = it ? unitOpts(it) : ''; } calc(); });
      m.addEventListener('click', function (e) { var d = e.target.closest('[data-delrow]'); if (d && tb.querySelectorAll('tr').length > 1) { d.closest('tr').remove(); calc(); } });
      m.querySelector('#wAdd').addEventListener('click', function () { tb.insertAdjacentHTML('beforeend', row()); calc(); }); calc();
      m.querySelector('#wSave').addEventListener('click', function () {
        var msg = m.querySelector('#wMsg'), lines = [].map.call(tb.querySelectorAll('tr'), function (tr) { return { it: byId(S.items, tr.querySelector('.wl-i').value), v: parseFloat(tr.querySelector('.wl-q').value), u: tr.querySelector('.wl-u').value }; }).filter(function (l) { return l.it && l.v > 0; });
        if (!lines.length) { msg.textContent = 'Añade al menos un producto con su cantidad.'; msg.hidden = false; return; }
        var reason = m.querySelector('#wReason').value, who = (A.session() || {}).email || '', self = this, total = lines.reduce(function (n, l) { return n + toBase(l.it, l.v, l.u) * +l.it.cost; }, 0);
        self.disabled = true;
        api('stock_waste_sheets?select=*', { method: 'POST', body: { reason: reason, note: m.querySelector('#wNote').value.trim(), created_by: who }, prefer: 'return=representation' }).then(function (sh) {
          var sid = sh[0].id, rows = lines.map(function (l) { var r1 = { item_id: l.it.id, kind: 'merma', qty: -Math.round(toBase(l.it, l.v, l.u) * 10000) / 10000, ref: 'merma', note: WR[reason], sheet_id: sid, created_by: who }; if (l.u !== l.it.unit) { r1.input_qty = l.v; r1.input_unit = l.u; } return r1; });
          return api('stock_movements?select=id', { method: 'POST', body: rows, prefer: 'return=minimal' }).catch(function (x) { return api('stock_waste_sheets?id=eq.' + sid, { method: 'DELETE', prefer: 'return=minimal' }).catch(function () { }).then(function () { throw x; }); }).then(function () { return notifySheet(sid); });
        }).then(function (n) {
          m.remove(); var msg2 = 'Ficha de merma guardada: ' + lines.length + (lines.length === 1 ? ' producto' : ' productos') + ' · ' + eurN(total) + '.';
          return reload(n.ok ? msg2 + notifyText(n) : null).then(function () { if (!n.ok) flash(msg2 + notifyText(n), 'error'); });
        }).catch(function (x) { self.disabled = false; msg.textContent = 'No se ha podido guardar: ' + x.message; msg.hidden = false; });
      });
    });
  }
  function saveCount() {
    var inputs = [].filter.call(root.querySelectorAll('[data-count]'), function (i) { return i.value !== ''; }), rows = [], diffV = 0;
    inputs.forEach(function (i) { var it = byId(S.items, i.dataset.count), typed = parseFloat(i.value); if (!it || isNaN(typed)) return; var cu = root.querySelector('[data-cu="' + it.id + '"]'), u = cu ? cu.value : it.unit, real = toBase(it, typed, u); var d = real - +it.stock; if (Math.abs(d) > 1e-9) { var r1 = { item_id: it.id, kind: 'recuento', qty: Math.round(d * 10000) / 10000, ref: 'recuento', note: 'teórico ' + num(+it.stock) + ' → real ' + num(real) + (u !== it.unit ? ' (contado ' + num(typed) + ' ' + UN[u] + ')' : ''), created_by: (A.session() || {}).email || '' }; if (u !== it.unit) { r1.input_qty = typed; r1.input_unit = u; } rows.push(r1); diffV += Math.abs(d) * +it.cost; } });
    if (!rows.length) { S.count = false; render(); flash('Sin diferencias: el stock teórico coincide con lo contado.', 'ok'); return; }
    var msg = rows.length + (rows.length === 1 ? ' producto ajustado' : ' productos ajustados') + ' · diferencia valorada en ' + eurN(diffV) + '.';
    api('stock_movements?select=id', { method: 'POST', body: rows, prefer: 'return=representation' }).then(function (res) {
      S.count = false;
      return notifyMoves((res || []).map(function (x) { return x.id; })).then(function (n) { return reload(n.ok ? msg + notifyText(n) : null).then(function () { if (!n.ok) flash(msg + notifyText(n), 'error'); }); });
    }).catch(fail);
  }
  // ── Albaranes: foto → lectura → recepción precargada ──
  var SCAN_URL = A.cfg.url + '/functions/v1/stock-albaran';
  function norm(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' '); }
  function toks(t) { return dedupe(norm(t).split(/\s+/).filter(function (w) { return w.length > 2 && !/^(los|las|del|con|sin|para|por|caja|saco|bolsa|pack|ud|uds|kg|gr|ml)$/.test(w); })); }
  function similarity(desc, it) {   // parte del nombre del producto que aparece en la descripción del albarán (0 a 1)
    var d = toks(desc), n = toks(it.name); if (!n.length) return 0;
    var hit = n.filter(function (w) { return d.some(function (x) { return x === w || (w.length > 4 && (x.indexOf(w) === 0 || w.indexOf(x) === 0)); }); }).length;
    return hit / n.length;
  }
  // Empareja las líneas del albarán con las del pedido y deduce los envases recibidos (la cantidad puede venir en envases o en unidades base).
  function matchAlbaran(res, o) {
    var used = {}, out = { lines: {}, extra: [], flags: {} }, al = (res.lines || []).map(function (l, i) { return { i: i, l: l }; });
    (o.stock_order_lines || []).forEach(function (ol) {
      var it = byId(S.items, ol.item_id), best = null, bs = 0;
      if (!it) return;
      al.forEach(function (a) { if (used[a.i]) return; var sc = similarity(a.l.description, it); if (sc > bs) { bs = sc; best = a; } });
      if (!best || bs < 0.5) return;
      used[best.i] = true;
      var q = +best.l.qty || 0, packs = q, how = 'envases', u = norm(best.l.unit);
      if (/(^| )(kg|l|lt|litro|litros|ud|uds|unidad|unidades|botella|botellas)( |$)/.test(u) && ol.pack_qty > 1 && Math.abs(q - ol.packs) > 0.01) { packs = q / ol.pack_qty; how = 'unidades (' + num(q) + ' ' + (best.l.unit || '') + ' ÷ ' + num(+ol.pack_qty) + ' por envase)'; }
      else if (ol.pack_qty > 1 && Math.abs(q - ol.packs) > 0.01 && Math.abs(q - ol.packs * ol.pack_qty) < 0.01 * ol.packs * ol.pack_qty) { packs = q / ol.pack_qty; how = 'unidades (' + num(q) + ' ÷ ' + num(+ol.pack_qty) + ' por envase)'; }
      packs = Math.round(packs * 1000) / 1000;
      var price = best.l.unit_price, flag = '';
      if (price != null && +price > 0) {
        var pk = ol.price_cents / 100, un = pk / ol.pack_qty, near = function (a, b) { return Math.abs(a - b) <= 0.03 * b; };
        if (!near(+price, pk) && !near(+price, un)) flag = 'Precio del albarán ' + eurN(+price) + ' (esperado ' + eurN(pk) + ' por envase o ' + eurN(un) + ' por ' + unit(it) + ')';
      }
      var newPack = 0;
      if (flag && ol.offer_id && pk > 0) { var c1 = +price, c2 = +price * ol.pack_qty; newPack = Math.round((Math.abs(Math.log(c1 / pk)) <= Math.abs(Math.log(c2 / pk)) ? c1 : c2) * 100); }
      out.lines[ol.id] = { packs: packs, desc: best.l.description, qty: q, unit: best.l.unit || '', how: how, flag: flag, newPack: newPack };
    });
    al.forEach(function (a) { if (!used[a.i]) out.extra.push(a.l); });
    return out;
  }
  // Un pedido pendiente solo se propone si de verdad es de ese albarán: mismo proveedor, o la mayoría de las líneas coinciden. Si no, es una entrada sin pedido.
  function orderScore(res, o) {
    var sup = resolveSupplier(res), same = !!(sup && sup.id === o.supplier_id), n = Object.keys(matchAlbaran(res, o).lines).length, tot = (res.lines || []).length;
    if (sup && !same) return 0;                                   // el albarán es de otro proveedor
    if (same) return 2 + n;
    return n >= 2 && n >= Math.ceil(tot / 2) ? n : 0;             // sin proveedor claro: hacen falta varias líneas que encajen
  }
  function shrink(file, n) {   // reduce la foto del móvil (menos datos, lectura igual de buena); con muchas fotos se reduce más para que el envío no pese demasiado
    return new Promise(function (ok, ko) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var k = Math.min(1, (n > 15 ? 1100 : n > 6 ? 1400 : 1800) / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        ok(c.toDataURL('image/jpeg', n > 15 ? 0.72 : 0.8).split(',')[1]);
      };
      img.onerror = function () { URL.revokeObjectURL(url); ko(new Error('No se ha podido abrir la foto. Usa una imagen JPG o PNG.')); };
      img.src = url;
    });
  }
  // Lo que ya existe, para que la lectura diga si cada línea es un producto conocido o hay que crearlo.
  function catalogFor() {
    var cats = dedupe(S.items.map(function (i) { return String(i.category || '').trim(); }).filter(Boolean)).sort();
    return { suppliers: S.sup.filter(function (x) { return x.active; }).map(function (x) { return x.name; }), items: activeItems().map(function (i) { return i.name; }), categories: cats };
  }
  // Proveedor del albarán entre los existentes: primero lo que dice la lectura, luego un cotejo estricto (todas las palabras distintivas de uno están en el otro). Sin acierto claro → nuevo.
  function supWords(t) { return toks(t).filter(function (w) { return !/^(slu|sociedad|limitada|anonima|distribuciones|distribuidora|distribuidores|bebidas|alimentacion|alimentos|comercial|grupo|valencia|espana|hosteleria|suministros|servicios|industrias)$/.test(w); }); }
  function resolveSupplier(res) {
    if (!res) return null;
    var act = S.sup.filter(function (x) { return x.active; });
    if (res.supplier_match) { var k = norm(res.supplier_match).trim(), hit = act.filter(function (x) { return norm(x.name).trim() === k; })[0]; if (hit) return hit; }
    var names = [res.supplier, res.supplier_info && res.supplier_info.name, res.supplier_info && res.supplier_info.legal_name].filter(Boolean);
    for (var n = 0; n < names.length; n++) {
      var same = function (a, b) { return a.length && a.length === b.length && a.every(function (w) { return b.indexOf(w) !== -1; }); };   // mismas palabras: ni más ni menos
      var hits = act.filter(function (x) { var sw = supWords(names[n]), bw = supWords(x.name); return sw.length && bw.length ? same(sw, bw) : same(toks(names[n]), toks(x.name)); });
      if (hits.length === 1) return hits[0];
    }
    return null;
  }
  // Un PDF (albarán o factura del proveedor) se envía tal cual; una foto se reduce antes.
  function isPdf(f) { return f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''); }
  function prepDoc(file, n) {
    if (!isPdf(file)) return shrink(file, n).then(function (b) { return { media_type: 'image/jpeg', data: b }; });
    if (file.size > 5 * 1024 * 1024) return Promise.reject(new Error('El PDF «' + file.name + '» pasa de 5 MB. Prueba a exportarlo con menos calidad o hazle una foto.'));
    return new Promise(function (ok, ko) { var r = new FileReader(); r.onload = function () { ok({ media_type: 'application/pdf', data: String(r.result).split(',')[1] }); }; r.onerror = function () { ko(new Error('No se ha podido abrir el PDF.')); }; r.readAsDataURL(file); });
  }
  var MAX_PHOTOS = 40;   // en la práctica sin límite: un albarán no pasa de unas pocas hojas
  function readAlbaran(files, hint, extra) {   // una foto/PDF o varios (páginas o fotos del MISMO albarán o factura)
    files = (Array.isArray(files) ? files : [files]).slice(0, MAX_PHOTOS);
    var docs0 = [];   // de una en una: con muchas fotos, procesarlas a la vez llenaría la memoria del móvil
    return files.reduce(function (p, f) { return p.then(function () { return prepDoc(f, files.length).then(function (d) { docs0.push(d); }); }); }, Promise.resolve()).then(function () { return docs0; }).then(function (docs) {
      function send(more) {
        return A.api('stock_settings?select=key&limit=1').catch(function () { /* solo refresca la sesión */ }).then(function () {
          var ses = A.session() || {}, ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 120000);
          return fetch(SCAN_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: A.cfg.anonKey, Authorization: 'Bearer ' + ses.access_token }, body: JSON.stringify(Object.assign({ docs: docs, hint: hint || '', catalog: catalogFor() }, extra || {}, more || {})), signal: ctl.signal }).then(function (r) { clearTimeout(tm); return r; }, function (e) { clearTimeout(tm); throw new Error(e && e.name === 'AbortError' ? 'La lectura ha tardado demasiado (más de 2 minutos). Prueba otra vez o con una foto más pequeña.' : 'No hay conexión con el servidor de lectura (' + ((e && e.message) || 'red') + ').'); });
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) {
            if (r.ok && d.ok) return d;
            if (d.error === 'too_long') { var te = new Error('El albarán es larguísimo y no se ha podido leer ni por partes.'); te.tooLong = true; throw te; }
            var m = d.error === 'not_configured' ? 'El escáner de albaranes aún no está activado (falta la clave del servicio de lectura).' : d.error === 'forbidden' ? 'No tienes permiso para escanear albaranes.' : d.error === 'too_big' ? 'El archivo es demasiado grande.' : d.error === 'unreadable' || d.error === 'read_failed' ? 'No se ha podido leer el albarán. Prueba con otra foto, más recta y con buena luz.' : r.status === 404 ? 'El escáner de albaranes aún no está instalado en el servidor.' : 'No se ha podido leer el albarán (' + r.status + ').';
            throw new Error(m);
          });
        });
      }
      // Un albarán largo no cabe en una sola respuesta: se lee en trozos de 30 líneas y se juntan (la cabecera es la del primero).
      var PART = 30;
      function parts(i, acc) {
        return send({ part: { from: i * PART + 1, to: (i + 1) * PART } }).then(function (d) {
          var ls = d.lines || [];
          if (!acc) acc = d; else { acc.lines = (acc.lines || []).concat(ls); if (d.notes && String(acc.notes || '').indexOf(d.notes) < 0) acc.notes = ((acc.notes || '') + ' ' + d.notes).trim(); if (acc.total == null && d.total != null) acc.total = d.total; if (!acc.number && d.number) acc.number = d.number; if (!acc.date && d.date) acc.date = d.date; }
          return ls.length >= PART - 2 && i < 7 ? parts(i + 1, acc) : acc;
        });
      }
      return send().catch(function (e) { if (e && e.tooLong && !(extra && extra.mode === 'index')) return parts(0, null); throw e; });
    });
  }
  // Abre la cámara o el selector de fotos. Con un pedido concreto lo precarga; sin él, busca el pedido pendiente que encaje.
  // Si la lectura falla se dice con una ventana (antes solo salía un aviso breve y parecía que el escáner «se cerraba sin más»).
  function scanFail(msg) { modal('<h2>No se ha podido leer el albarán</h2><p class="ad-msg is-error">' + esc(msg) + '</p><div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:1rem"><button type="button" class="ad-btn" data-close>Entendido</button></div>'); }
  // ¿Ese albarán o factura ya está registrado? Mismo número y mismo proveedor en una entrada que no esté anulada.
  function dupEntry(res, selfId) {
    var no = res && res.number ? String(res.number).trim().toLowerCase() : ''; if (!no) return null;
    var sup = resolveSupplier(res);
    return S.orders.filter(function (x) { return x.id !== selfId && x.status !== 'cancelado' && x.albaran_ref && String(x.albaran_ref).trim().toLowerCase() === no && (!sup || x.supplier_id === sup.id); })[0] || null;
  }
  function alreadyUploaded(res, d) {
    var s = byId(S.sup, d.supplier_id);
    modal('<h2>Ya está subido</h2><p class="ad-msg is-error"><b>La factura o albarán que intentas subir ya ha sido subido previamente.</b></p><p class="ad-meta">Nº ' + esc(res.number) + (s ? ' · ' + esc(s.name) : '') + ' · entrada del ' + fmtD(entDay(d)) + (d.albaran_cents != null ? ' · ' + eur(d.albaran_cents) : '') + '. No se ha registrado otra vez para no duplicar el stock. Si es otra entrega distinta con el mismo número, créala a mano con «Entrada sin pedido».</p><div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:1rem"><button type="button" class="ad-btn" data-close>Entendido</button></div>');
  }
  function scanAlbaran(order, fromModal, noOrder) {
    gatherPhotos(function (f) {
      var open = noOrder ? [] : S.orders.filter(function (o) { return o.status === 'aprobado' || o.status === 'enviado'; });
      var wait = modal('<h2>Leyendo albarán…</h2><p class="ad-meta">Puede tardar hasta un minuto' + (f.length > 1 ? ' (' + f.length + ' archivos, se leen como un solo albarán)' : '') + '. Las fotos y los PDF solo se usan para leerlos y no se guardan.</p>' + WAIT_HTML); waitTick(wait);
      var hint = (order ? [order] : open).slice(0, 6).map(function (o) { var s = byId(S.sup, o.supplier_id); return (s ? s.name : '') + ': ' + (o.stock_order_lines || []).map(function (l) { var it = byId(S.items, l.item_id); return it ? it.name : ''; }).join(', '); }).join('\n');
      // Un PDF puede traer varios albaranes: se detectan y se leen todos a la vez, pero se abren de uno en uno para aprobarlos.
      var multi = !order && f.length === 1 && isPdf(f[0]);
      var found = multi ? readAlbaran(f, '', { mode: 'index' }).then(function (ix) { return (ix.docs || []).filter(function (d) { return d && d.number; }).slice(0, 8); }).catch(function () { return []; }) : Promise.resolve([]);
      found.then(function (docs) {
        var jobs = docs.length > 1 ? docs : [null], N = jobs.length, used = {}, stopped = false;
        if (N > 1) {
          var hh = wait.querySelector('h2'), pp = wait.querySelector('.ad-meta');
          if (hh) hh.textContent = 'Este PDF trae ' + N + ' albaranes';
          if (pp) pp.innerHTML = jobs.map(function (d, k) { return (k + 1) + '. nº ' + esc(d.number) + (d.supplier ? ' · ' + esc(d.supplier) : '') + (d.date ? ' · ' + esc(d.date) : ''); }).join('<br>') + '<br>Se leen todos y los apruebas <b>uno a uno</b>. Los PDF solo se usan para leerlos y no se guardan.';
        }
        var reads = jobs.map(function (d) {
          return readAlbaran(f, hint, d ? { only: { number: d.number, pages: d.pages || '', supplier: d.supplier || '' } } : null).then(function (r) { return { res: r }; }, function (e) { return { err: e }; });
        });
        function step(i) {
          if (stopped || i >= N) return;
          var ready = false, w = null;
          reads[i].then(function () { ready = true; });
          if (i > 0) setTimeout(function () { if (!ready) { w = modal('<h2>Leyendo albarán ' + (i + 1) + ' de ' + N + '…</h2><p class="ad-meta">Puede tardar hasta un minuto.</p>' + WAIT_HTML); waitTick(w); } }, 150);
          reads[i].then(function (rr) {
            if (i === 0) wait.remove();
            if (w) w.remove();
            if (rr.err) { scanFail((N > 1 ? 'Albarán ' + (i + 1) + ' de ' + N + ': ' : '') + rr.err.message); step(i + 1); return; }
            var res = rr.res, o = order;
            var dupO = dupEntry(res, order && order.id);
            if (dupO) { alreadyUploaded(res, dupO); step(i + 1); return; }
            if (!o) {
              var best = null, bs = 0, open = noOrder ? [] : S.orders.filter(function (x) { return (x.status === 'aprobado' || x.status === 'enviado') && !used[x.id]; });
              open.forEach(function (x) { var sc = orderScore(res, x); if (sc > bs) { bs = sc; best = x; } }); o = best;
            }
            if (o) used[o.id] = 1;
            if (i === 0 && fromModal) fromModal.remove();
            var before = [].slice.call(document.querySelectorAll('.ad-modal'));
            if (!o) openUnplanned(res); else openReceive(o, res);   // sin pedido: entrada sin pedido ya rellenada con lo leído; solo falta validarla
            var mm = [].slice.call(document.querySelectorAll('.ad-modal')).filter(function (x) { return before.indexOf(x) < 0; }).pop();
            if (!mm) { step(i + 1); return; }
            if (N > 1) {
              var h = mm.querySelector('h2');
              if (h) h.insertAdjacentHTML('afterend', '<p class="ad-msg sk-chain"><b>Albarán ' + (i + 1) + ' de ' + N + '</b>' + (i + 1 < N ? ' · al terminar con este se abre el siguiente. ' : ' · es el último. ') + (i + 1 < N ? '<button type="button" class="ad-btn is-small is-ghost" data-chainstop>Dejar los demás</button>' : '') + '</p>');
              mm.addEventListener('click', function (e) { var b = e.target.closest('[data-chainstop]'); if (b) { stopped = true; b.disabled = true; b.textContent = 'No se abrirán los demás'; } });
            }
            var iv = setInterval(function () { if (!mm.isConnected) { clearInterval(iv); setTimeout(function () { step(i + 1); }, 400); } }, 400);
          }).catch(function (e) { wait.remove(); if (w) w.remove(); scanFail('Se leyó el albarán pero no se ha podido abrir: ' + ((e && e.message) || e)); });
        }
        step(0);
      }).catch(function (e) { wait.remove(); scanFail((e && e.message) || 'Error desconocido'); });
    });
  }
  // ── Entradas de mercancía: historial de lo recibido, con corrección, anulación y escáner de albarán ──
  var ENT_NOTE_VOID = /^ENTRADA ANULADA/;
  function entries() {
    return S.orders.filter(function (o) { return o.status === 'recibido' || (S.entAnul && o.status === 'cancelado' && ENT_NOTE_VOID.test(o.note || '')); });
  }
  function entDay(o) { return o.received_at ? isoLocal(o.received_at) : o.ordered_on; }
  function vEnt(b) {
    if (noData()) { b.innerHTML = emptyState(); return; }
    var all = entries(), q = norm(S.entQ || ''), sup = S.entSup || '', per = S.entPer || '30', t = today(), from = per === 'all' ? '' : addDays(t, -(+per));
    var shown = all.filter(function (o) {
      if (sup && o.supplier_id !== sup) return false;
      if (from && entDay(o) < from) return false;
      if (!q) return true;
      var sp = byId(S.sup, o.supplier_id), hay = norm([sp ? sp.name : '', o.albaran_ref, o.note].concat((o.stock_order_lines || []).map(function (l) { var it = byId(S.items, l.item_id); return it ? it.name : ''; })).join(' '));
      return q.split(/\s+/).every(function (w) { return hay.indexOf(w) !== -1; });
    }).sort(function (a, c) { return entDay(c).localeCompare(entDay(a)) || String(c.received_at || '').localeCompare(String(a.received_at || '')); });
    var tot = shown.reduce(function (n, o) { return n + (o.status === 'recibido' ? (o.total_cents || 0) : 0); }, 0);
    var supIds = {}; all.forEach(function (o) { supIds[o.supplier_id] = 1; });
    b.innerHTML = demoBar() + '<div class="sk-head"><h2 class="ad-sub">Entradas de mercancía</h2></div>' +
      '<p class="ad-meta st-help">Todo lo que ha entrado al almacén. Pulsa <b>Ver / corregir</b> para cambiar envases, precios, caducidades o el albarán; el stock y el coste se rehacen solos. Un pedido que aún no ha llegado se recibe en <b>Compras</b>.</p>' +
      '<div class="sk-ent-acts">' + btn('data-act="scan"', 'Escanear albarán', 'sk-big') + btn('data-act="manualIn"', 'Entrada sin pedido', 'is-ghost sk-big') + '</div>' +
      '<div class="sk-ent-filters"><input type="search" id="entQ" class="sk-in" placeholder="Buscar producto, proveedor, albarán…" value="' + esc(S.entQ || '') + '" aria-label="Buscar entradas">' +
      '<select id="entSup" class="sk-in" aria-label="Proveedor"><option value="">Proveedor: todos</option>' + S.sup.filter(function (x) { return supIds[x.id]; }).map(function (x) { return '<option value="' + x.id + '"' + (sup === x.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select>' +
      '<select id="entPer" class="sk-in" aria-label="Periodo">' + [['7', 'Últimos 7 días'], ['30', 'Últimos 30 días'], ['90', 'Últimos 90 días'], ['all', 'Todo']].map(function (x) { return '<option value="' + x[0] + '"' + (per === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>' +
      '<label class="sk-ent-chk"><input type="checkbox" data-act="entAnul"' + (S.entAnul ? ' checked' : '') + '> Ver anuladas</label></div>' +
      (shown.length ? '<div class="sk-ent-sum"><span class="sk-pill"><b>' + shown.length + '</b> ' + (shown.length === 1 ? 'entrada' : 'entradas') + '</span><span class="sk-pill"><b>' + eur(tot) + '</b> sin IVA</span></div>' : '') +
      (shown.length ? '<div class="ad-table-wrap"><table class="ad-table sk-rt sk-ent"><thead><tr><th>Recibida</th><th>Proveedor</th><th>Albarán</th><th>Productos</th><th>Importe</th><th></th></tr></thead><tbody>' + shown.map(function (o) {
        var sp = byId(S.sup, o.supplier_id), ls = (o.stock_order_lines || []).filter(function (l) { return +l.received_packs > 0 || o.status === 'cancelado'; }), void_ = o.status === 'cancelado';
        var names = ls.slice(0, 3).map(function (l) { var it = byId(S.items, l.item_id); return esc(it ? it.name : '?'); }).join(', ') + (ls.length > 3 ? ' y ' + (ls.length - 3) + ' más' : '');
        var diff = o.albaran_cents != null && o.total_cents ? o.albaran_cents - o.total_cents : null;
        return '<tr' + (void_ ? ' class="is-cancelled"' : '') + '><td data-l="Recibida" class="nowrap e-date">' + fmtD(entDay(o)) + '</td><td data-l="Proveedor" class="e-sup"><b>' + esc(sp ? sp.name : '—') + '</b>' + (/^ENTRADA SIN PEDIDO/.test(o.note || '') ? '<br><span class="sk-tag sk-amb">sin pedido previo</span>' : '') + (void_ ? '<br><span class="sk-tag sk-gry">anulada</span>' : '') + '</td>' +
          '<td data-l="Albarán" class="e-alb">' + (o.albaran_ref ? '<span class="e-no">' + esc(o.albaran_ref) + '</span>' : '<span class="ad-meta">sin nº</span>') + (o.albaran_cents != null ? '<br><span class="ad-meta">' + eur(o.albaran_cents) + ' con IVA</span>' : '') + '</td>' +
          '<td data-l="Productos" class="e-prod">' + (names || '<span class="ad-meta">—</span>') + '<br><span class="ad-meta">' + ls.length + (ls.length === 1 ? ' línea' : ' líneas') + '</span></td>' +
          '<td data-l="Importe" class="nowrap e-imp">' + (void_ ? '—' : eur(o.total_cents || 0)) + '</td>' +
          '<td data-l="" class="e-act"><div class="sk-act">' + '<button type="button" class="ad-btn is-small is-ghost" data-act="entOpen" data-id="' + o.id + '">' + (void_ || !can('stock_edit') ? 'Ver' : 'Ver / corregir') + '</button>' + (void_ ? '' : btn('data-act="entVoid" data-id="' + o.id + '"', 'Anular', 'is-ghost is-danger')) + '</div></td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="sk-none"><b>No hay entradas con estos filtros.</b><span class="ad-meta">' + (all.length ? 'Prueba con otro periodo o quita la búsqueda.' : 'Cuando recibas un pedido o registres una entrada aparecerá aquí.') + '</span></div>');
    var qi = b.querySelector('#entQ');
    if (qi) qi.addEventListener('input', function () { S.entQ = this.value; clearTimeout(S._eqT); S._eqT = setTimeout(function () { render(); var n = document.getElementById('entQ'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); });
    var es = b.querySelector('#entSup'); if (es) es.addEventListener('change', function () { S.entSup = this.value; render(); });
    var ep = b.querySelector('#entPer'); if (ep) ep.addEventListener('change', function () { S.entPer = this.value; render(); });
  }
  // ─── Facturas del buzón (bill@roce.es) ───────────────────────────────
  // Un script de Google que corre como bill@ manda cada PDF a la función stock-facturas, que lo lee y lo coteja con las entradas.
  var FST = { sin_entrada: ['Sin albarán ni entrada', 'sk-amb'], con_entrada: ['Con entrada', 'sk-grn'], aprobada: ['Aprobada · falta subir', 'sk-amb'], subida: ['En la gestoría', 'sk-grn'], descartada: ['Descartada', 'sk-gry'] };
  var FGROUPS = [['pend', 'Pendientes', ['sin_entrada']], ['ok', 'Con entrada', ['con_entrada']], ['apr', 'Aprobadas', ['aprobada']], ['sub', 'En la gestoría', ['subida']], ['desc', 'Descartadas', ['descartada']]];
  function facMonth(d) { var m = String(d || '').slice(0, 7); if (!m) return 'Sin fecha'; var x = m.split('-'); return ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][+x[1] - 1] + ' ' + x[0]; }
  function facSup(f) { var sp = byId(S.sup, f.supplier_id); return sp ? sp.name : (f.supplier_name || 'Proveedor sin identificar'); }
  function facErr(x) {
    var m = String((x && x.message) || x || '');
    return /forbidden/.test(m) ? 'No tienes permiso para esto.' : /Solo la administración/.test(m) ? m : /bad_state|ya está aprobada/.test(m) ? 'La factura ya ha cambiado de estado. Recarga la pantalla.' : /bad_order/.test(m) ? 'Esa entrada no está recibida.' : m;
  }
  function facAct(id, action, extra, msg) {
    var body = { p_id: id, p_action: action }; Object.keys(extra || {}).forEach(function (k) { body[k] = extra[k]; });
    return api('rpc/stock_invoice_action', { method: 'POST', body: body }).then(function () { return reload(msg); }).catch(function (x) { flash(facErr(x), 'error'); });
  }
  function facPdf(f) {
    var w = window.open('', '_blank'), ses = A.session() || {};
    return api('stock_settings?select=key&limit=1').catch(function () {}).then(function () { ses = A.session() || {}; return fetch(A.cfg.url + '/storage/v1/object/authenticated/stock-facturas/' + f.file_path, { headers: { apikey: A.cfg.anonKey, Authorization: 'Bearer ' + ses.access_token } }); })
      .then(function (r) { if (!r.ok) throw new Error('No se ha podido abrir el PDF.'); return r.blob(); })
      .then(function (b) { var u = URL.createObjectURL(b); if (w) w.location = u; else { var a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.download = f.file_name || 'factura.pdf'; document.body.appendChild(a); a.click(); a.remove(); } setTimeout(function () { URL.revokeObjectURL(u); }, 120000); })
      .catch(function (x) { if (w) w.close(); flash(x.message, 'error'); });
  }
  function vFac(b) {
    var all = S.inv || [], q = norm(S.facQ || ''), g = S.facG || 'pend', t = today();
    var cnt = {}; FGROUPS.forEach(function (x) { cnt[x[0]] = all.filter(function (f) { return x[2].indexOf(f.status) !== -1; }).length; });
    var grp = FGROUPS.filter(function (x) { return x[0] === g; })[0] || FGROUPS[0];
    var shown = all.filter(function (f) { return grp[2].indexOf(f.status) !== -1 && (!q || q.split(/\s+/).every(function (w) { return norm([facSup(f), f.number, f.file_name, f.subject].join(' ')).indexOf(w) !== -1; })); });
    var adm = !!(A.isAdmin && A.isAdmin()), apv = adm || can('stock_approve'), by = {}, order = [];   // aprobar y reabrir: administración o permiso «Aprobar facturas»
    shown.sort(function (a, c) { return String(c.invoice_date || c.created_at).localeCompare(String(a.invoice_date || a.created_at)); });
    shown.forEach(function (f) { var k = facSup(f); if (!by[k]) { by[k] = []; order.push(k); } by[k].push(f); });
    order.sort(function (a, c) { return a.localeCompare(c, 'es'); });
    var drive = (S.set && S.set.invoice_drive && S.set.invoice_drive.folder_id) || '';
    b.innerHTML = '<div class="sk-head"><h2 class="ad-sub">Facturas de proveedores</h2></div>' +
      '<p class="ad-meta st-help">Las facturas en PDF que llegan a <b>bill@roce.es</b> se leen solas y se cotejan con los albaranes y las entradas de mercancía. Las que <b>no tienen albarán ni entrada</b> quedan como pendientes para comprobarlas. Cuando la administración aprueba una, se sube sola a la carpeta de la gestoría.</p>' +
      '<div class="ad-bar sk-bar">' + FGROUPS.map(function (x) { return '<button type="button" class="ck-chip" data-act="facG" data-g="' + x[0] + '" aria-pressed="' + (x[0] === g) + '"><span>' + x[1] + '</span>' + (cnt[x[0]] ? '<em class="sk-n' + (x[0] === 'pend' ? ' is-red' : '') + '">' + cnt[x[0]] + '</em>' : '') + '</button>'; }).join('') +
      '<input type="search" id="facQ" class="sk-in w" style="width:13rem" placeholder="Buscar proveedor o nº…" value="' + esc(S.facQ || '') + '" aria-label="Buscar facturas"><span class="sk-sp"></span>' +
      (adm ? '<button type="button" class="ad-btn is-small is-ghost" data-act="facSetup">Conectar buzón y gestoría</button>' : '') + '</div>' +
      (adm && !drive ? '<p class="ad-meta">⚠ Falta la carpeta de Drive de la gestoría: las facturas aprobadas se quedarán esperando hasta que la pongas en «Conectar buzón y gestoría».</p>' : '') +
      (order.length ? order.map(function (k) {
        var rows = by[k], tot = rows.reduce(function (n, f) { return n + (f.total_cents || 0); }, 0), lastM = '';
        return '<div class="st-card"><h3>' + esc(k) + ' <span class="ad-meta">· ' + rows.length + (rows.length === 1 ? ' factura' : ' facturas') + ' · ' + eur(tot) + ' con IVA</span></h3><div class="ad-table-wrap"><table class="ad-table sk-rt"><thead><tr><th>Fecha</th><th>Nº</th><th>Base</th><th>Total</th><th>Estado</th><th></th></tr></thead><tbody>' + rows.map(function (f) {
          var m = facMonth(f.invoice_date), head = m !== lastM ? '<tr class="sk-subhead"><td colspan="6"><b>' + m + '</b></td></tr>' : ''; lastM = m;
          var st = FST[f.status] || FST.sin_entrada, ords = (S.invOrd || []).filter(function (o) { return o.invoice_id === f.id; });
          var late = f.status === 'sin_entrada' && f.created_at && diff(String(f.created_at).slice(0, 10), t) >= 7;
          return head + '<tr><td data-l="Fecha" class="nowrap">' + (f.invoice_date ? fmtD(f.invoice_date) : '—') + '</td><td data-l="Nº">' + (f.number ? esc(f.number) : '<span class="ad-meta">—</span>') + '</td>' +
            '<td data-l="Base" class="nowrap">' + (f.base_cents != null ? eur(f.base_cents) : '—') + '</td><td data-l="Total" class="nowrap">' + (f.total_cents != null ? eur(f.total_cents) : '—') + '</td>' +
            '<td data-l="Estado"><span class="sk-tag ' + st[1] + '">' + st[0] + '</span>' + (late ? ' <span class="sk-tag sk-red">+7 días</span>' : '') + (f.match_note ? '<br><span class="ad-meta">' + esc(f.match_note) + '</span>' : '') + (ords.length ? '<br><span class="ad-meta">' + ords.length + (ords.length === 1 ? ' entrada vinculada' : ' entradas vinculadas') + '</span>' : '') + (f.status === 'subida' && f.drive_url ? '<br><a class="ad-meta" href="' + esc(f.drive_url) + '" target="_blank" rel="noopener">Abrir en Drive</a>' : '') + '</td>' +
            '<td data-l=""><div class="sk-act"><button type="button" class="ad-btn is-small is-ghost" data-act="facPdf" data-id="' + f.id + '">Ver PDF</button>' +
            (can('stock_edit') && (f.status === 'sin_entrada' || f.status === 'con_entrada') ? '<button type="button" class="ad-btn is-small is-ghost" data-act="facEdit" data-id="' + f.id + '">Corregir</button>' : '') +
            (apv && (f.status === 'sin_entrada' || f.status === 'con_entrada') ? '<button type="button" class="ad-btn is-small" data-act="facApprove" data-id="' + f.id + '">Aprobar</button>' : '') +
            (apv && f.status === 'aprobada' ? '<button type="button" class="ad-btn is-small is-ghost" data-act="facReopen" data-id="' + f.id + '">Reabrir</button>' : '') +
            (can('stock_edit') && f.status === 'descartada' ? '<button type="button" class="ad-btn is-small is-ghost" data-act="facRestore" data-id="' + f.id + '">Recuperar</button>' : '') + '</div></td></tr>';
        }).join('') + '</tbody></table></div></div>';
      }).join('') : '<div class="sk-none"><b>' + (all.length ? 'No hay facturas en este grupo.' : 'Aún no ha llegado ninguna factura.') + '</b><span class="ad-meta">' + (all.length ? '' : (adm ? 'Conecta el buzón desde «Conectar buzón y gestoría».' : 'Cuando la administración conecte el buzón, aparecerán aquí.')) + '</span></div>');
    var qi = b.querySelector('#facQ');
    if (qi) qi.addEventListener('input', function () { S.facQ = this.value; clearTimeout(S._fqT); S._fqT = setTimeout(function () { render(); var n = document.getElementById('facQ'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); });
  }
  function facEdit(f) {
    if (!f) return;
    var cand = S.orders.filter(function (o) { return o.status === 'recibido' && f.supplier_id && o.supplier_id === f.supplier_id; }).sort(function (a, c) { return entDay(c).localeCompare(entDay(a)); }).slice(0, 40);
    var linked = (S.invOrd || []).filter(function (o) { return o.invoice_id === f.id; }).map(function (o) { return o.order_id; });
    var m = modal('<h2>Corregir factura</h2><p class="ad-meta">' + esc(f.file_name) + ' · ' + esc(f.from_email || '') + '</p>' +
      '<div class="ad-field"><label for="fcSup">Proveedor</label><select id="fcSup" class="sk-in w"><option value="">— Sin identificar —</option>' + S.sup.filter(function (x) { return x.active; }).map(function (x) { return '<option value="' + x.id + '"' + (f.supplier_id === x.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select></div>' +
      '<div class="ad-field"><label for="fcNum">Nº de factura</label><input id="fcNum" class="sk-in w" value="' + esc(f.number || '') + '"></div>' +
      '<div class="ad-field"><label for="fcDate">Fecha</label><input id="fcDate" type="date" class="sk-in w" value="' + esc(f.invoice_date || '') + '"></div>' +
      '<div class="ad-field"><label for="fcBase">Base sin IVA (€)</label><input id="fcBase" class="sk-in w" inputmode="decimal" value="' + (f.base_cents != null ? (f.base_cents / 100).toFixed(2) : '') + '"></div>' +
      '<div class="ad-field"><label for="fcTot">Total con IVA (€)</label><input id="fcTot" class="sk-in w" inputmode="decimal" value="' + (f.total_cents != null ? (f.total_cents / 100).toFixed(2) : '') + '"></div>' +
      '<p><button type="button" class="ad-btn" id="fcSave">Guardar y volver a cotejar</button></p>' +
      (cand.length ? '<h3>Vincular a una entrada</h3><p class="ad-meta">Si el cotejo automático no la encuentra, elige a mano la entrada que cubre esta factura.</p><div class="ad-table-wrap"><table class="ad-table"><tbody>' + cand.map(function (o) { return '<tr><td>' + fmtD(entDay(o)) + '</td><td>' + (o.albaran_ref ? esc(o.albaran_ref) : '—') + '</td><td class="nowrap">' + eur(o.albaran_cents != null ? o.albaran_cents : (o.total_cents || 0)) + '</td><td>' + (linked.indexOf(o.id) !== -1 ? '<span class="sk-tag sk-grn">Vinculada</span>' : '<button type="button" class="ad-btn is-small is-ghost" data-link="' + o.id + '">Vincular</button>') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="ad-meta">Elige el proveedor y guarda para ver sus entradas.</p>') +
      (linked.length ? '<p><button type="button" class="ad-btn is-small is-ghost" id="fcUnlink">Quitar vínculos</button></p>' : '') +
      '<h3>No es una factura que haya que llevar</h3><div class="ad-field"><label for="fcWhy">Motivo (opcional)</label><input id="fcWhy" class="sk-in w" placeholder="Duplicada, de otra empresa…"></div><p><button type="button" class="ad-btn is-small is-ghost" id="fcDisc">Descartar factura</button></p>');
    function num2(v) { v = String(v || '').trim().replace(/\s/g, '').replace(',', '.'); return v === '' ? '' : Math.round(parseFloat(v) * 100); }
    m.querySelector('#fcSave').addEventListener('click', function () {
      var sup = m.querySelector('#fcSup').value, fields = { number: m.querySelector('#fcNum').value, invoice_date: m.querySelector('#fcDate').value, base_cents: String(num2(m.querySelector('#fcBase').value)), total_cents: String(num2(m.querySelector('#fcTot').value)) };
      if (/NaN/.test(fields.base_cents + fields.total_cents)) { flash('Revisa los importes.', 'error'); return; }
      m.remove();
      (sup !== (f.supplier_id || '') ? api('rpc/stock_invoice_action', { method: 'POST', body: { p_id: f.id, p_action: 'supplier', p_supplier: sup || null } }) : Promise.resolve())
        .then(function () { return facAct(f.id, 'edit', { p_fields: fields }, 'Factura guardada y cotejada.'); }).catch(function (x) { flash(facErr(x), 'error'); });
    });
    [].forEach.call(m.querySelectorAll('[data-link]'), function (x) { x.addEventListener('click', function () { m.remove(); facAct(f.id, 'link', { p_order: x.dataset.link }, 'Factura vinculada a la entrada.'); }); });
    var un = m.querySelector('#fcUnlink'); if (un) un.addEventListener('click', function () { m.remove(); facAct(f.id, 'unlink', {}, 'Vínculos quitados.'); });
    m.querySelector('#fcDisc').addEventListener('click', function () { var why = m.querySelector('#fcWhy').value; m.remove(); facAct(f.id, 'discard', { p_note: why }, 'Factura descartada.'); });
  }
  var FAC_SCRIPT = String.raw`/** ROCE · facturas de bill@roce.es → Trastienda + Drive de la gestoría.
 *  Pégalo en script.google.com (con la sesión de bill@roce.es), pon la CLAVE y ejecuta una vez «instalar». */
var URL = 'https://lhwmtknmjmhktpkcngyz.supabase.co/functions/v1/stock-facturas';
var CLAVE = 'PEGA_AQUI_LA_CLAVE';
var ETIQUETA = 'trastienda';           // etiqueta que se pone a lo ya procesado

function instalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('ciclo').timeBased().everyMinutes(15).create();
  ciclo();
}
function llamar(cuerpo) {
  var r = UrlFetchApp.fetch(URL, { method: 'post', contentType: 'application/json', headers: { 'x-ingest-token': CLAVE }, payload: JSON.stringify(cuerpo), muteHttpExceptions: true });
  return { code: r.getResponseCode(), json: (function () { try { return JSON.parse(r.getContentText()); } catch (e) { return {}; } })() };
}
function ciclo() { entrada(); subida(); }

// 1) Correos con PDF → Trastienda (se ignoran los de no-reply@roce.es y los ya procesados)
function entrada() {
  var etiqueta = GmailApp.getUserLabelByName(ETIQUETA) || GmailApp.createLabel(ETIQUETA);
  var hilos = GmailApp.search('has:attachment filename:pdf -label:' + ETIQUETA + ' -from:no-reply@roce.es newer_than:60d', 0, 25);
  hilos.forEach(function (h) {
    var ok = true;
    h.getMessages().forEach(function (m) {
      if (m.getFrom().indexOf('no-reply@roce.es') !== -1) return;
      m.getAttachments().forEach(function (a) {
        if (!/pdf/i.test(a.getContentType()) && !/\.pdf$/i.test(a.getName())) return;
        if (a.getSize() > 6500000) return;
        var r = llamar({ action: 'ingest', message_id: m.getId(), from: m.getFrom(), subject: m.getSubject(), mail_at: m.getDate().toISOString(), file_name: a.getName(), pdf_b64: Utilities.base64Encode(a.getBytes()) });
        if (r.code >= 500 || r.code === 403) ok = false;       // se reintenta en el siguiente ciclo
      });
    });
    if (ok) h.addLabel(etiqueta);
  });
}

// 2) Facturas aprobadas en el panel → carpeta de la gestoría (año / mes / proveedor)
function subida() {
  var q = llamar({ action: 'queue' });
  if (q.code !== 200 || !q.json.config || !q.json.config.folder_id) return;
  var raiz = DriveApp.getFolderById(q.json.config.folder_id);
  (q.json.items || []).forEach(function (f) {
    var d = f.date || Utilities.formatDate(new Date(), 'Europe/Madrid', 'yyyy-MM-dd');
    var carpeta = sub(sub(sub(raiz, d.slice(0, 4)), d.slice(0, 7)), f.supplier.replace(/[\\/]/g, '-'));
    var pdf = UrlFetchApp.fetch(f.url).getBlob().setName(d + ' ' + f.supplier + (f.number ? ' ' + f.number : '') + '.pdf');
    var arch = carpeta.createFile(pdf);
    llamar({ action: 'done', id: f.id, drive_file_id: arch.getId(), drive_url: arch.getUrl() });
  });
}
function sub(padre, nombre) { var it = padre.getFoldersByName(nombre); return it.hasNext() ? it.next() : padre.createFolder(nombre); }
`;
  function facSetup() {
    var drive = (S.set && S.set.invoice_drive && S.set.invoice_drive.folder_id) || '';
    var m = modal('<h2>Conectar buzón y gestoría</h2>' +
      '<h3>1 · Carpeta de la gestoría en Drive</h3><p class="ad-meta">Abre la carpeta en Drive (compartida con bill@roce.es con permiso de editar) y pega aquí su enlace.</p>' +
      '<div class="ad-field"><label for="fsDrive">Enlace de la carpeta</label><input id="fsDrive" class="sk-in w" placeholder="https://drive.google.com/drive/folders/…" value="' + (drive ? 'https://drive.google.com/drive/folders/' + esc(drive) : '') + '"></div><p><button type="button" class="ad-btn is-small" id="fsSave">Guardar carpeta</button></p>' +
      '<h3>2 · Script del buzón</h3><ol class="ad-meta"><li>Entra en <b>script.google.com</b> con la sesión de <b>bill@roce.es</b> → <b>Nuevo proyecto</b>.</li><li>Pulsa <b>Copiar clave</b> y <b>Copiar script</b>; pega el script y sustituye <code>PEGA_AQUI_LA_CLAVE</code> por la clave.</li><li>En el menú de funciones elige <b>instalar</b> y pulsa <b>Ejecutar</b>; acepta los permisos de Gmail y Drive (una sola vez).</li></ol>' +
      '<p class="sk-act"><button type="button" class="ad-btn is-small" id="fsKey">Copiar clave</button><button type="button" class="ad-btn is-small is-ghost" id="fsScript">Copiar script</button><button type="button" class="ad-btn is-small is-ghost" id="fsReset">Cambiar la clave</button></p>' +
      '<p class="ad-meta">Cada 15 minutos el script lee los correos nuevos con PDF, ignora los de no-reply@roce.es, y sube a la carpeta las facturas que apruebes aquí. Cambiar la clave desconecta el script hasta que pegues la nueva.</p>');
    function copy(txt, ok) { (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { flash(ok, 'ok'); }).catch(function () { window.prompt('Copia con Cmd/Ctrl+C', txt); }); }
    function tok(reset) { return api('rpc/stock_invoice_token', { method: 'POST', body: { p_reset: !!reset } }); }
    m.querySelector('#fsKey').addEventListener('click', function () { tok(false).then(function (t) { copy(t, 'Clave copiada.'); }).catch(fail); });
    m.querySelector('#fsScript').addEventListener('click', function () { copy(FAC_SCRIPT, 'Script copiado.'); });
    m.querySelector('#fsReset').addEventListener('click', function () { ask('¿Cambiar la clave? El script actual dejará de funcionar hasta que pegues la nueva.', 'Cambiar clave', true).then(function (ok) { if (ok) tok(true).then(function () { flash('Clave nueva creada. Pulsa «Copiar clave».', 'ok'); }).catch(fail); }); });
    m.querySelector('#fsSave').addEventListener('click', function () {
      var v = m.querySelector('#fsDrive').value.trim(), id = (v.match(/folders\/([A-Za-z0-9_-]{10,})/) || v.match(/^([A-Za-z0-9_-]{15,})$/) || [])[1];
      if (!id) { flash('No reconozco ese enlace de carpeta de Drive.', 'error'); return; }
      m.remove(); saveSettings([{ key: 'invoice_drive', value: { folder_id: id } }], 'Carpeta de la gestoría guardada.');
    });
  }
  // Un solo selector de archivos, dentro de la página y siempre el mismo: en el móvil, al volver de la cámara, un input creado al vuelo y
  // fuera de la página podía perderse y no llegaba ninguna foto («no hace nada»).
  var photoIn = null, photoCb = null;
  function photoInput() {
    if (photoIn && photoIn.isConnected) return photoIn;
    photoIn = document.createElement('input'); photoIn.type = 'file'; photoIn.accept = 'image/*,application/pdf,.pdf'; photoIn.multiple = true; photoIn.setAttribute('aria-hidden', 'true'); photoIn.tabIndex = -1;
    photoIn.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none';
    photoIn.addEventListener('change', function () {
      var f = photoIn.files && photoIn.files.length ? Array.prototype.slice.call(photoIn.files) : [], cb = photoCb;
      photoIn.value = '';   // permite elegir otra vez la misma foto
      if (f.length && cb) { photoCb = null; cb(f); }
    });
    document.body.appendChild(photoIn);
    return photoIn;
  }
  // Selector de fotos del albarán. La cámara del móvil hace una foto por vez: tras cada una se pregunta si añadir otra (sin límite práctico, se leen como un solo albarán).
  function gatherPhotos(cb) {
    var all = [], dlg = null;
    function draw() {
      var n = all.length, p = dlg.querySelector('#phN'); p.textContent = n + (n === 1 ? ' foto' : ' fotos') + ' del albarán. Haz las que necesites, una por cada hoja o parte; se leen todas como un solo albarán.';
      dlg.querySelector('[data-ph="more"]').hidden = n >= MAX_PHOTOS;
    }
    function pick() {
      photoCb = function (f) {
        all = all.concat(f).slice(0, MAX_PHOTOS);
        if (all.some(isPdf)) { if (dlg) dlg.remove(); cb(all); return; }   // un PDF se lee tal cual
        if (!dlg) {
          dlg = modal('<h2>Fotos del albarán</h2><p class="ad-meta" id="phN"></p><div class="ad-actions" style="display:flex;flex-wrap:wrap;gap:0.5rem;margin-top:1rem"><button type="button" class="ad-btn" data-ph="go">Leer albarán</button><button type="button" class="ad-btn is-ghost" data-ph="more">Añadir otra foto</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div>');
          dlg.addEventListener('click', function (e) {
            var b = e.target.closest('[data-ph]'); if (!b) return;
            if (b.dataset.ph === 'more') pick(); else { dlg.remove(); cb(all); }
          });
        }
        draw();
      };
      photoInput().click();
    }
    pick();
  }
  function pickPhoto(cb) { gatherPhotos(cb); }
  function entErr(x) {
    var m = String((x && x.message) || x || '');
    return /forbidden/.test(m) ? 'No tienes permiso para corregir entradas.' : /not_received/.test(m) ? 'Esta entrada ya no está recibida (¿la han anulado?). Recarga la pantalla.' : /future_date/.test(m) ? 'La fecha de recepción no puede ser futura.' : /bad_pack/.test(m) ? 'Cada línea necesita las unidades por envase (1 si se vende suelto).' : /bad_item/.test(m) ? 'Hay una línea sin producto.' : /bad_line/.test(m) ? 'Hay una línea con valores no válidos.' : /stock_entry_edit|stock_entry_void|PGRST202/.test(m) ? 'Falta ejecutar supabase/stock_entradas.sql en Supabase.' : m;
  }
  function openEntry(o) {
    if (!o) return;
    var wait = modal('<h2>Cargando entrada…</h2><p class="ad-meta">Un momento.</p>');
    api('stock_movements?select=item_id,expires_on&kind=eq.entrada&order_id=eq.' + o.id).catch(function () { return []; }).then(function (mv) {
      wait.remove();
      var exp = {}; (mv || []).forEach(function (x) { if (x.expires_on) exp[x.item_id] = x.expires_on; });
      var s = byId(S.sup, o.supplier_id), edit = can('stock_edit') && o.status === 'recibido', dis = edit ? '' : ' disabled';
      var unplanned = /^ENTRADA SIN PEDIDO/.test(o.note || '');
      var L = (o.stock_order_lines || []).map(function (l) { return { id: l.id, item: l.item_id, ordered: +l.packs, packs: l.received_packs == null ? +l.packs : +l.received_packs, pack: +l.pack_qty, price: l.price_cents / 100, exp: exp[l.item_id] || '', loc: l.location || '' }; });
      var its = activeItems();
      function itOpts(sel) { return '<option value="">— elige producto —</option>' + its.map(function (i) { return '<option value="' + i.id + '"' + (i.id === sel ? ' selected' : '') + '>' + esc(i.name) + '</option>'; }).join(''); }
      function rowH(l, i) {
        var it = byId(S.items, l.item); if (l.gone) return '';
        return '<tr data-i="' + i + '"><td data-l="Producto">' + (l.id || l.item ? '<b>' + esc(it ? it.name : '?') + '</b>' + (it ? '<br><span class="ad-meta">' + unit(it) + '</span>' : '') + (l.id && !unplanned ? '<br><span class="ad-meta">pedido: ' + num(l.ordered) + ' envases</span>' : '') : '<select class="en-it">' + itOpts('') + '</select>') + '</td>' +
          '<td data-l="Envases"><input class="sk-in en-packs" type="number" step="any" min="0" value="' + num(l.packs, 4).replace(',', '.') + '"' + dis + '></td>' +
          '<td data-l="Uds/envase"><input class="sk-in en-pack" type="number" step="any" min="0" value="' + num(l.pack, 4).replace(',', '.') + '"' + dis + '></td>' +
          '<td data-l="€/envase"><input class="sk-in en-price" type="number" step="0.01" min="0" value="' + (Math.round(l.price * 100) / 100).toFixed(2) + '"' + dis + '></td>' +
          '<td data-l="Se guarda en"><select class="sk-in en-loc"' + dis + '>' + locOpts(l.loc || (it ? it.location : 'almacen')) + '</select></td>' +
          '<td data-l="Caduca"><input class="sk-in w en-exp" type="date" value="' + esc(l.exp) + '"' + dis + '></td>' +
          '<td data-l="Importe" class="nowrap en-sum"></td>' + (edit ? '<td><button type="button" class="ad-btn is-small is-ghost is-danger" data-en="del" title="Quitar la línea (el stock de este producto vuelve a como estaba)">✕</button></td>' : '') + '</tr>';
      }
      var m = modal('<h2>' + (edit ? 'Corregir entrada' : 'Entrada') + ' · ' + esc(s ? s.name : '') + '</h2><p class="ad-msg is-error" id="enMsg" hidden></p>' +
        (o.status === 'cancelado' ? '<p class="ad-msg is-error">Esta entrada está <b>anulada</b>: no suma stock.</p>' : '') +
        '<div class="ad-grid"><label class="ad-field"><span>Fecha de recepción</span><input type="date" id="enDay" max="' + today() + '" value="' + esc(entDay(o)) + '"' + dis + '></label>' +
        '<label class="ad-field"><span>Nº de albarán</span><input id="enRef" maxlength="60" value="' + esc(o.albaran_ref || '') + '"' + dis + '></label>' +
        '<label class="ad-field"><span>Total del albarán con IVA (€)</span><input id="enTot" type="number" step="0.01" min="0" value="' + (o.albaran_cents != null ? (o.albaran_cents / 100).toFixed(2) : '') + '"' + dis + '></label></div>' +
        '<label class="ad-field"><span>Nota</span><input id="enNote" maxlength="500" value="' + esc(o.note || '') + '"' + dis + '></label>' +
        (edit ? '<div class="sk-act" style="margin:0.4rem 0"><button type="button" class="ad-btn is-small is-ghost" data-en="scan">Leer un albarán para rellenar las cantidades</button><span class="ad-meta" id="enScanMsg"></span></div>' : '') +
        '<div class="ad-table-wrap"><table class="ad-table sk-rt"><thead><tr><th>Producto</th><th>Envases recibidos</th><th>Uds. por envase</th><th>Precio por envase (sin IVA)</th><th>Se guarda en</th><th>Caduca</th><th>Importe</th>' + (edit ? '<th></th>' : '') + '</tr></thead><tbody id="enRows"></tbody></table></div>' +
        '<div class="sk-act" style="margin:0.4rem 0">' + (edit ? '<button type="button" class="ad-btn is-small is-ghost" data-en="add">+ Añadir producto</button>' : '') + '<span class="sk-sp"></span><b id="enTotal"></b></div>' +
        (edit ? '<p class="ad-meta st-help">Al guardar, el stock y el coste medio de cada producto se rehacen con estos datos. Queda apuntado quién lo ha cambiado. Si cambias solo la caducidad, el stock no varía.</p>' : '') +
        '<div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:0.6rem">' + (edit ? '<button type="button" class="ad-btn" id="enSave">Guardar cambios</button>' : '') + '<button type="button" class="ad-btn is-ghost" data-close>' + (edit ? 'Cancelar' : 'Cerrar') + '</button></div>', function (m) {
        var box = m.querySelector('#enRows');
        function read() {
          [].forEach.call(box.querySelectorAll('tr'), function (tr) {
            var l = L[+tr.dataset.i], q = function (c) { var e = tr.querySelector(c); return e ? e.value : ''; };
            l.packs = parseFloat(q('.en-packs')) || 0; l.pack = parseFloat(q('.en-pack')) || 0; l.price = parseFloat(q('.en-price')) || 0; l.exp = q('.en-exp'); if (tr.querySelector('.en-loc')) l.loc = q('.en-loc');
            if (tr.querySelector('.en-it')) l.item = q('.en-it');
          });
        }
        function sums() {
          var t = 0; L.forEach(function (l, i) { var c = Math.round(l.packs * Math.round(l.price * 100)); t += c; var e = box.querySelector('tr[data-i="' + i + '"] .en-sum'); if (e) e.textContent = eur(c); });
          m.querySelector('#enTotal').textContent = 'Total sin IVA: ' + eur(t);
        }
        function draw() { box.innerHTML = L.map(rowH).join(''); sums(); }
        box.addEventListener('input', function () { read(); sums(); });
        box.addEventListener('change', function (e) {
          if (!e.target.classList.contains('en-it')) return; read();
          var tr = e.target.closest('tr'), l = L[+tr.dataset.i], of = S.offers.filter(function (x) { return x.item_id === l.item && x.supplier_id === o.supplier_id && x.active !== false; })[0] || S.offers.filter(function (x) { return x.item_id === l.item && x.active !== false; })[0];
          if (of) { l.pack = +of.pack_qty; l.price = of.price_cents / 100; } else { l.pack = 1; }
          l.loc = '';
          draw();
        });
        m.addEventListener('click', function (e) {
          var bt = e.target.closest('[data-en]'); if (!bt) return; var k = bt.dataset.en;
          if (k === 'add') { read(); L.push({ id: null, item: '', ordered: 0, packs: 1, pack: 1, price: 0, exp: '', loc: '' }); draw(); }
          else if (k === 'del') { read(); var i = +bt.closest('tr').dataset.i; var l = L[i]; if (l.id) { l.packs = 0; l.gone = true; } else L.splice(i, 1); draw(); }
          else if (k === 'scan') {
            pickPhoto(function (f) {
              var sm = m.querySelector('#enScanMsg'); sm.innerHTML = WAIT_HTML; waitTick(sm); read();
              var hint = (s ? s.name : '') + ': ' + L.map(function (x) { var it = byId(S.items, x.item); return it ? it.name : ''; }).join(', ');
              readAlbaran(f, hint).then(function (res) {
                var fake = { stock_order_lines: L.filter(function (x) { return x.id; }).map(function (x) { return { id: x.id, item_id: x.item, packs: x.ordered || x.packs || 1, pack_qty: x.pack || 1, price_cents: Math.round(x.price * 100), offer_id: null }; }) };
                var mt = matchAlbaran(res, fake), n = 0;
                L.forEach(function (x) { var r = x.id && mt.lines[x.id]; if (r) { x.packs = r.packs; n++; } });
                if (res.number) m.querySelector('#enRef').value = String(res.number).slice(0, 60);
                if (res.total != null && +res.total > 0) m.querySelector('#enTot').value = (+res.total).toFixed(2);
                if (res.date && /^\d{4}-\d{2}-\d{2}$/.test(res.date) && res.date <= today()) m.querySelector('#enDay').value = res.date;
                draw();
                sm.textContent = 'Rellenadas ' + n + ' de ' + L.length + ' líneas' + (mt.extra.length ? ' · en el albarán y no aquí: ' + mt.extra.map(function (z) { return z.description; }).slice(0, 4).join(', ') : '') + '. Revísalas antes de guardar.';
              }).catch(function (x) { sm.textContent = ''; flash(x.message, 'error'); });
            });
          }
        });
        draw();
        var sv = m.querySelector('#enSave');
        if (sv) sv.addEventListener('click', function () {
          read();
          var err = function (t) { var mm = m.querySelector('#enMsg'); mm.textContent = t; mm.hidden = false; mm.scrollIntoView({ block: 'center' }); };
          var live = L.filter(function (l) { return l.id || l.packs > 0; });
          if (live.some(function (l) { return !l.item; })) { err('Hay una línea sin producto: elígelo o quítala.'); return; }
          if (live.some(function (l) { return l.packs > 0 && !(l.pack > 0); })) { err('Cada línea necesita las unidades por envase (1 si es suelto).'); return; }
          if (!live.some(function (l) { return l.packs > 0; })) { err('Todas las líneas están a 0. Si no entró nada, usa «Anular» en vez de corregir.'); return; }
          var day = m.querySelector('#enDay').value, tot = m.querySelector('#enTot').value;
          var head = { albaran_ref: m.querySelector('#enRef').value.trim(), albaran_cents: tot === '' ? null : Math.round(parseFloat(tot) * 100), note: m.querySelector('#enNote').value.trim() };
          if (day && day !== entDay(o)) head.received_on = day;
          var body = { p_order: o.id, p_lines: live.map(function (l) { return { id: l.id, item_id: l.item, packs: l.packs, pack_qty: l.pack || 1, price_cents: Math.round(l.price * 100), expires_on: l.exp || null, location: l.loc || null }; }), p_head: head };
          var self = this; self.disabled = true;
          api('rpc/stock_entry_edit', { method: 'POST', body: body }).then(function () { m.remove(); return reload('Entrada corregida: stock y coste actualizados.'); }).catch(function (x) { self.disabled = false; err(entErr(x)); });
        });
      });
    });
  }
  function voidEntry(o) {
    if (!o) return;
    var s = byId(S.sup, o.supplier_id), ls = (o.stock_order_lines || []).filter(function (l) { return +l.received_packs > 0; });
    var m = modal('<h2>Anular entrada</h2><p>' + esc(s ? s.name : '') + ' · recibida el ' + fmtD(entDay(o)) + (o.albaran_ref ? ' · albarán ' + esc(o.albaran_ref) : '') + '.</p>' +
      '<p class="ad-meta">Se <b>resta del stock</b> todo lo que entró (' + ls.length + (ls.length === 1 ? ' producto' : ' productos') + ') y el coste medio vuelve a como estaba. El pedido queda como «anulada» y deja de contar como pago pendiente. Úsalo si se registró dos veces o por error; si solo hay un dato mal, corrígelo.</p>' +
      '<p class="ad-msg is-error" id="vdMsg" hidden></p><label class="ad-field"><span>Motivo (opcional)</span><input id="vdWhy" maxlength="120" placeholder="Registrada dos veces, albarán de otro local…"></label>' +
      '<div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:0.8rem"><button type="button" class="ad-btn is-danger" id="vdOk">Anular entrada</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div>', function (m) {
      m.querySelector('#vdOk').addEventListener('click', function () {
        var self = this; self.disabled = true;
        api('rpc/stock_entry_void', { method: 'POST', body: { p_order: o.id, p_reason: m.querySelector('#vdWhy').value.trim() } }).then(function () { m.remove(); return reload('Entrada anulada: el stock vuelve a como estaba.'); }).catch(function (x) { self.disabled = false; var mm = m.querySelector('#vdMsg'); mm.textContent = entErr(x); mm.hidden = false; });
      });
    });
  }

  // ── Entrada sin pedido: el albarán llega sin que nadie lo pidiera (o se escribe a mano). Se avisa, se empareja cada línea con su ficha
  // y cada producto nuevo lo aprueba una persona, con unos valores propuestos que puede corregir. ──
  function cleanDesc(d) {
    return String(d || '').replace(/\b(promoci[oó]n|regalo|gratis|obsequio|bonificaci[oó]n)\b/ig, ' ').replace(/\b\d+\s*\+\s*\d+\b/g, ' ').replace(/\b3\/4\b/g, ' ').replace(/\bC\/\s*\d+\b/ig, ' ').replace(/\bd\.?\s*perignon\b/ig, 'Dom Perignon').replace(/\s+/g, ' ').trim();
  }
  function niceName(d) {
    var t = cleanDesc(d).toLowerCase().replace(/(^|[\s(\-])([a-zà-ú])/g, function (m, a, b) { return a + b.toUpperCase(); }).replace(/\b(De|Del|La|El|Y|Con)\b/g, function (w) { return w.toLowerCase(); });
    t = t.replace(/Perignon/g, 'Pérignon').replace(/\bRose\b/, 'Rosé');
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function guessCat(d) {
    var k = norm(d);
    if (/perignon|brut|champ|cava|cuvee|moet|espum|goulart/.test(k)) return ['Espumosos', 'almacen'];
    if (/tokaji|vino|tinto|blanco|rosado|crianza|rioja|ribera|verdejo|oremus/.test(k)) return ['Vinos', 'almacen'];
    if (/\bgin\b|ginebra|vodka|whisky|\bron\b|licor|tequila|brandy/.test(k)) return ['Licores', 'barra'];
    if (/agua|cola|tonica|refresc|zumo|cerveza|fanta|sprite|kas\b/.test(k)) return ['Refrescos', 'barra'];
    return ['', 'almacen'];
  }
  function packGuess(d) { var m = String(d || '').match(/\bC\/\s*(\d+)\b/i); return m ? +m[1] : 1; }
  function openUnplanned(res) {
    var edit = can('stock_edit'); if (!edit) { flash('No tienes permiso para registrar entradas.', 'error'); return; }
    var rl = res && res.lines ? res.lines : [], supGuess = null;
    supGuess = resolveSupplier(res);
    var sinfo = (res && res.supplier_info) || {}, supNewName = String(sinfo.name || (res && res.supplier) || '').trim();
    var dup = res && res.number ? S.orders.filter(function (o) { return o.albaran_ref && String(o.albaran_ref) === String(res.number) && (!supGuess || o.supplier_id === supGuess.id); })[0] : null;
    var allItems = activeItems();
    var L = rl.map(function (l) {
      var q = +l.qty || 0, total = l.total != null ? +l.total : null, up = l.unit_price != null ? +l.unit_price : null;
      var net = q > 0 && total != null ? total / q : (up != null ? up : 0);   // precio neto por unidad (ya con el descuento)
      var cd = cleanDesc(l.description), sc = allItems.map(function (i) { return { it: i, s: nameScore(cd, i) }; }).sort(function (a, b) { return b.s - a.s; });
      // Coincidencia: la que dice la lectura (nombre exacto de una ficha) o, si no, una muy clara y única. Ante la duda se crea la ficha nueva.
      var aiM = l.match ? allItems.filter(function (i) { return norm(i.name).trim() === norm(l.match).trim(); })[0] : null;
      var match = aiM || (sc.length && sc[0].s >= 0.9 && !(sc[1] && sc[1].s >= sc[0].s - 0.1) ? sc[0].it : null), g = guessCat(l.description), pk = packGuess(l.description);
      var ag = null, ab = 0; S.agP.forEach(function (p) { var v = nameScore(cd, { name: p.name }); if (v > ab) { ab = v; ag = p; } });
      var ap = l.product && l.product.name ? l.product : null, apk = +l.units_per_pack > 0 ? +l.units_per_pack : 0, npk = +l.packs > 0 ? +l.packs : 0;
      var lineTot = total != null ? total : (up != null ? up * q : null), packs = npk || q, pack = apk || 1, price = npk && lineTot != null ? lineTot / npk : net;
      var unit = ap && /^(ud|kg|l)$/.test(ap.base_unit) ? ap.base_unit : 'ud', loc = ap && LOC[ap.location] ? ap.location : g[1];
      return { desc: l.description, qty: q, unit: l.unit || '', up: up, total: total, net: net, gift: l.gift === true || !(net > 0), item: match ? match.id : '', packs: packs, pack: pack, price: price, ag: ab >= 0.7 ? ag : null, hintPack: pk,
        ai: !!ap,   // la ficha nueva la propone la lectura del albarán: se crea sin pedir aprobación una a una (se puede corregir antes de confirmar)
        p: ap ? { name: String(ap.name).trim(), cat: String(ap.category || '').trim(), unit: unit, loc: loc, fmt: String(ap.format || '').trim() || 'ud', approved: true }
              : { name: niceName(l.description), cat: g[0], unit: 'ud', loc: g[1], fmt: /\b3\/4\b|0[.,]75/.test(l.description) ? 'botella' : 'ud', approved: false } };
    });
    if (!L.length) L.push({ desc: '', qty: 1, unit: '', up: null, total: null, net: 0, gift: false, item: '', packs: 1, pack: 1, price: 0, ag: null, hintPack: 1, p: { name: '', cat: '', unit: 'ud', loc: 'almacen', fmt: 'ud', approved: false }, manual: true });
    function key(l) { return norm(l.p.name).trim(); }
    function firstNew(i) { for (var j = 0; j < i; j++) if (!L[j].item && key(L[j]) && key(L[j]) === key(L[i])) return j; return -1; }
    var cats = dedupe(S.items.map(function (i) { return String(i.category || '').trim(); }).filter(Boolean)).sort();
    var HEAD = '<h2>Entrada sin pedido' + (res && res.supplier ? ' · ' + esc(res.supplier) : '') + '</h2><p class="ad-msg is-error" id="unMsg" hidden></p>' +
      '<div class="ad-msg is-error"><b>Este albarán no estaba pedido.</b> No encaja con ningún pedido pendiente, así que se registra como entrada sin pedido (quedará marcada en Pedidos). El proveedor y los productos que no existen se crean con lo que dice el albarán: revísalo y corrige lo que no sea.</div>' +
      (dup ? '<div class="ad-msg is-error"><b>Ojo: este albarán ya está registrado</b> (nº ' + esc(res.number) + ', pedido del ' + fmtD(dup.ordered_on) + '). Si es la misma entrega, cancela para no duplicarla.</div>' : '') +
      (res ? '<p class="ad-meta"><b>Albarán leído</b>' + (res.number ? ' nº ' + esc(res.number) : '') + (res.date ? ' · ' + esc(res.date) : '') + (res.total != null ? ' · total ' + eurN(+res.total) : '') + '. Lo leído es una propuesta: tú confirmas.</p>' + (res.notes ? '<p class="ad-msg">Anotación en el albarán: ' + esc(res.notes) + '</p>' : '') : '<p class="ad-meta">Entrada manual: añade cada producto que ha llegado.</p>') +
      '<div class="ad-grid"><label class="ad-field"><span>Proveedor</span><select id="unSup">' + S.sup.filter(function (x) { return x.active; }).map(function (x) { return '<option value="' + x.id + '"' + (supGuess && supGuess.id === x.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '<option value=""' + (supGuess ? '' : ' selected') + '>➕ Proveedor nuevo' + (!supGuess && supNewName ? ' (' + esc(supNewName) + ')' : '…') + '</option></select></label>' +
      '<label class="ad-field" id="unSupNewW"' + (supGuess ? ' hidden' : '') + '><span>Nombre del proveedor nuevo</span><input id="unSupNew" value="' + esc(supGuess ? '' : supNewName) + '"></label>' +
      '<label class="ad-field"><span>Fecha</span><input id="unDate" type="date" value="' + esc(res && /^\d{4}-\d{2}-\d{2}$/.test(res.date || '') ? res.date : today()) + '"></label>' +
      '<label class="ad-field"><span>Nº de albarán</span><input id="unNo" value="' + esc((res && res.number) || '') + '"></label></div>';
    function lineH(l, i) {
      var it = l.item ? byId(S.items, l.item) : null, fn = firstNew(i), isNew = !it;
      var top = '<div class="sk-ul-h"><b>' + esc(l.manual ? 'Producto ' + (i + 1) : l.desc) + '</b>' + (l.manual ? '' : '<span class="ad-meta"> · albarán: ' + num(l.qty) + ' ' + esc(l.unit) + (l.up != null ? ' × ' + eurN(l.up) : '') + (l.total != null ? ' = ' + eurN(l.total) : '') + '</span>') + (l.gift && !l.manual ? ' <span class="sk-tag sk-amb">sin cargo / promoción</span>' : '') + '</div>';
      var selH = '<label class="ad-field"><span>Producto del almacén</span><input type="search" class="ul-find sk-in" placeholder="Buscar por nombre o categoría…" autocomplete="off" aria-label="Buscar producto del almacén"><small class="ad-meta ul-hint" hidden></small><select class="ul-it"><option value="">➕ Producto nuevo (sin ficha)</option>' + allItems.map(function (x) { return '<option value="' + x.id + '"' + (x.id === l.item ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select></label>';
      var agH = l.ag ? '<p class="ad-meta">En la carta de Ágora: <b>' + esc(l.ag.name) + '</b> (' + eur(l.ag.price_cents) + '). Cuando esté en el almacén podrás hacerle su escandallo.</p>' : '';
      var nums = '<div class="ad-grid"><label class="ad-field"><span>Envases recibidos</span><input class="ul-packs sk-in" type="number" step="any" min="0" value="' + (l.packs || '') + '"></label>' +
        '<label class="ad-field"><span>Unidades por envase</span><input class="ul-pack sk-in" type="number" step="any" min="0" value="' + (l.pack || '') + '"></label>' +
        '<label class="ad-field"><span>Precio por envase (€, sin IVA, con descuento)</span><input class="ul-price sk-in" type="number" step="0.01" min="0" value="' + (l.price ? l.price.toFixed(2) : '0') + '"></label>' +
        (it ? '<label class="ad-field"><span>Se guarda en</span><select class="ul-where sk-in">' + locOpts(l.where || it.location) + '</select></label>' : '') + '</div>' +
        (l.hintPack > 1 ? '<p class="ad-meta">El albarán dice «C/' + l.hintPack + '» (caja de ' + l.hintPack + '). Si el precio es por caja, pon ' + l.hintPack + ' en «Unidades por envase».</p>' : '');
      if (!isNew) {
        var of = S.offers.filter(function (o) { return o.item_id === it.id && o.active !== false; })[0];
        return '<div class="sk-ul is-ok" data-i="' + i + '">' + top + selH + '<p class="ad-meta">Ya tiene ficha: <b>' + esc(it.name) + '</b> (' + esc(it.category || 'sin categoría') + ')' + (of ? ' · tarifa actual ' + eur(of.price_cents) + ' por ' + esc(of.format) : ' · sin tarifa de este proveedor: se crea') + '.</p>' + agH + nums + '</div>';
      }
      if (fn >= 0) return '<div class="sk-ul is-ok" data-i="' + i + '">' + top + selH + '<p class="ad-meta">Es el mismo producto nuevo que la línea ' + (fn + 1) + ' (' + esc(L[fn].p.name) + '): se aprueba allí.</p>' + nums + '</div>';
      var p = l.p;
      return '<div class="sk-ul ' + (p.approved ? 'is-ok' : 'is-new') + '" data-i="' + i + '">' + top + selH + '<p class="ad-msg ' + (p.approved ? '' : 'is-error') + '">' + (p.approved ? (l.ai ? '✔ Producto nuevo: se creará con lo que dice el albarán. Corrígelo aquí si algo no es.' : '✔ Producto nuevo aprobado.') : 'Producto nuevo: no hay ficha. Revisa lo propuesto, corrige lo que haga falta y pulsa «Aprobar producto».') + '</p>' + agH +
        '<div class="ad-grid"><label class="ad-field"><span>Nombre</span><input class="ul-name" value="' + esc(p.name) + '"></label>' +
        '<label class="ad-field"><span>Categoría</span><input class="ul-cat" list="unCats" value="' + esc(p.cat) + '" placeholder="Vinos, Espumosos…"></label>' +
        '<label class="ad-field"><span>Se cuenta en</span><select class="ul-unit"><option value="ud"' + (p.unit === 'ud' ? ' selected' : '') + '>unidades</option><option value="kg"' + (p.unit === 'kg' ? ' selected' : '') + '>kg</option><option value="l"' + (p.unit === 'l' ? ' selected' : '') + '>L</option></select></label>' +
        '<label class="ad-field"><span>Dónde se guarda</span><select class="ul-loc">' + Object.keys(LOC).map(function (k) { return '<option value="' + k + '"' + (p.loc === k ? ' selected' : '') + '>' + LOC[k] + '</option>'; }).join('') + '</select></label>' +
        '<label class="ad-field"><span>Formato del envase</span><input class="ul-fmt" value="' + esc(p.fmt) + '" placeholder="botella, caja 6…"></label></div>' + nums +
        '<div class="ad-actions" style="display:flex;gap:0.5rem;margin:0.4rem 0"><button type="button" class="ad-btn is-small' + (p.approved ? ' is-ghost' : '') + '" data-ul="ok">' + (p.approved ? 'Editar de nuevo' : 'Aprobar producto') + '</button></div></div>';
    }
    modal(HEAD + '<datalist id="unCats">' + cats.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist><div id="unLines"></div>' +
      '<div class="ad-actions" style="display:flex;flex-wrap:wrap;gap:0.5rem;margin-top:0.6rem"><button type="button" class="ad-btn is-small is-ghost" id="unAdd">+ Añadir línea</button><span class="ad-meta" id="unTodo"></span></div>' +
      '<div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:1rem"><button type="button" class="ad-btn" id="unSave">Confirmar entrada</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div>', function (m) {
      var box = m.querySelector('#unLines');
      function pending() { var n = 0; L.forEach(function (l, i) { if (!l.item && firstNew(i) < 0 && !l.p.approved) n++; }); return n; }
      function status() { var n = pending(); m.querySelector('#unTodo').textContent = n ? 'Faltan ' + n + (n === 1 ? ' producto nuevo' : ' productos nuevos') + ' por aprobar.' : 'Todo revisado.'; m.querySelector('#unSave').disabled = n > 0; }
      function draw() { box.innerHTML = L.map(lineH).join(''); status(); }
      function readCard(card) {
        var i = +card.dataset.i, l = L[i], q = function (c) { var e = card.querySelector(c); return e ? e.value : null; };
        l.packs = parseFloat(q('.ul-packs')) || 0; l.pack = parseFloat(q('.ul-pack')) || 0; l.price = parseFloat(q('.ul-price')) || 0; if (card.querySelector('.ul-where')) l.where = q('.ul-where');
        if (card.querySelector('.ul-name')) { l.p.name = q('.ul-name').trim(); l.p.cat = q('.ul-cat').trim(); l.p.unit = q('.ul-unit'); l.p.loc = q('.ul-loc'); l.p.fmt = q('.ul-fmt').trim(); }
      }
      m.querySelector('#unSup').addEventListener('change', function () { m.querySelector('#unSupNewW').hidden = !!this.value; });
      box.addEventListener('input', function (e) { var c = e.target.closest('.sk-ul'); if (!c) return; readCard(c); if (e.target.classList.contains('ul-name') || e.target.classList.contains('ul-cat') || e.target.classList.contains('ul-unit') || e.target.classList.contains('ul-loc') || e.target.classList.contains('ul-fmt')) { if (L[+c.dataset.i].p.approved) { L[+c.dataset.i].p.approved = false; draw(); } } });
      // Buscador del producto del almacén: filtra la lista mientras escribes (sin volver a pintar la tarjeta). Enter elige la primera coincidencia.
      function findItems(c) {
        var inp = c.querySelector('.ul-find'), sel = c.querySelector('.ul-it'), hint = c.querySelector('.ul-hint'), w = norm(inp.value).trim().split(/\s+/).filter(Boolean), cur = sel.value;
        var hit = allItems.filter(function (x) { var n = norm(x.name + ' ' + (x.category || '')); return w.every(function (t) { return n.indexOf(t) !== -1; }); });
        var show = hit.slice(); if (cur && !show.some(function (x) { return x.id === cur; })) { var it0 = byId(S.items, cur); if (it0) show.unshift(it0); }
        sel.innerHTML = '<option value="">➕ Producto nuevo (sin ficha)</option>' + show.map(function (x) { return '<option value="' + x.id + '"' + (x.id === cur ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('');
        sel.size = w.length ? Math.min(7, show.length + 1) : 1;
        hint.hidden = !w.length; hint.textContent = hit.length ? hit.length + (hit.length === 1 ? ' coincidencia' : ' coincidencias') + ' · pincha el producto' : 'Ningún producto coincide: deja «Producto nuevo» para crearlo.';
        return hit;
      }
      box.addEventListener('input', function (e) { if (e.target.classList.contains('ul-find')) findItems(e.target.closest('.sk-ul')); });
      box.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' || !e.target.classList.contains('ul-find')) return; e.preventDefault();
        var c = e.target.closest('.sk-ul'), hit = findItems(c); if (!hit.length) return;
        var sel = c.querySelector('.ul-it'); sel.value = hit[0].id; sel.dispatchEvent(new Event('change', { bubbles: true }));
      });
      box.addEventListener('change', function (e) {
        var c = e.target.closest('.sk-ul'); if (!c) return; readCard(c); var l = L[+c.dataset.i];
        if (e.target.classList.contains('ul-it')) { l.item = e.target.value; l.where = ''; if (l.item) { var it2 = byId(S.items, l.item), of2 = S.offers.filter(function (o) { return o.item_id === l.item && o.active !== false; })[0]; l.pack = of2 ? +of2.pack_qty : 1; if (l.net > 0) l.price = l.net * l.pack; } draw(); }
      });
      box.addEventListener('click', function (e) {
        var b = e.target.closest('[data-ul]'); if (!b) return; var c = b.closest('.sk-ul'), l = L[+c.dataset.i]; readCard(c);
        if (l.p.approved) { l.p.approved = false; draw(); return; }
        if (!l.p.name) { flash('El producto nuevo necesita un nombre.', 'error'); return; }
        if (!(l.pack > 0)) { flash('Pon cuántas unidades trae cada envase (1 si se vende suelto).', 'error'); return; }
        l.p.approved = true; draw();
      });
      m.querySelector('#unAdd').addEventListener('click', function () { L.push({ desc: '', qty: 1, unit: '', up: null, total: null, net: 0, gift: false, item: '', packs: 1, pack: 1, price: 0, ag: null, hintPack: 1, p: { name: '', cat: '', unit: 'ud', loc: 'almacen', fmt: 'ud', approved: false }, manual: true }); draw(); });
      draw();
      m.querySelector('#unSave').addEventListener('click', function () {
        var self = this, err = function (t) { var mm = m.querySelector('#unMsg'); mm.textContent = t; mm.hidden = false; mm.scrollIntoView({ block: 'center' }); };
        var supId = m.querySelector('#unSup').value, supName = m.querySelector('#unSupNew').value.trim(), date = m.querySelector('#unDate').value || today(), no = m.querySelector('#unNo').value.trim();
        if (!supId && !supName) { err('Elige un proveedor o escribe el nombre del nuevo.'); return; }
        var lines = L.filter(function (l) { return l.packs > 0; });
        if (!lines.length) { err('No hay ninguna línea con envases recibidos.'); return; }
        if (lines.some(function (l) { return !l.item && !l.p.name; })) { err('Hay un producto nuevo sin nombre.'); return; }
        if (lines.some(function (l) { return !(l.pack > 0); })) { err('Cada línea necesita las unidades por envase (1 si es suelto).'); return; }
        self.disabled = true;
        var supP = supId ? Promise.resolve(supId) : api('stock_suppliers', { method: 'POST', body: { name: supName, email: validMail(sinfo.email) ? String(sinfo.email).trim() : '', phone: String(sinfo.phone || '').trim().slice(0, 40), notes: ('Creado al registrar una entrada sin pedido a partir del albarán' + (sinfo.legal_name ? ' · ' + sinfo.legal_name : '') + (sinfo.tax_id ? ' · CIF ' + sinfo.tax_id : '') + (sinfo.address ? ' · ' + sinfo.address : '') + '. Revisa los días de reparto y el plazo de pago.').slice(0, 500) }, prefer: 'return=representation' }).then(function (r) { return r[0].id; });
        supP.then(function (sid) {
          // productos nuevos (uno por nombre) y sus tarifas; el precio de la tarifa es el de la línea con cargo
          var news = {}, order = [];
          lines.forEach(function (l, i) { if (l.item) return; var k = key(l); if (!news[k]) { news[k] = { l: l, price: 0, pack: l.pack }; order.push(k); } if (l.price > news[k].price) { news[k].price = l.price; news[k].pack = l.pack; } });
          var mk = order.length ? api('stock_items', { method: 'POST', body: order.map(function (k) { var n = news[k], p = n.l.p; return { name: p.name, category: p.cat, unit: p.unit, location: p.loc, cost: n.pack > 0 ? Math.round(n.price / n.pack * 10000) / 10000 : 0 }; }), prefer: 'return=representation' }) : Promise.resolve([]);
          return mk.then(function (created) {
            var byKey = {}; created.forEach(function (c, n) { byKey[order[n]] = c.id; });
            lines.forEach(function (l) { if (!l.item) l.item = byKey[key(l)]; });
            var offBody = [], seen = {};
            lines.forEach(function (l) {
              var exists = S.offers.some(function (o) { return o.item_id === l.item && o.supplier_id === sid && o.active !== false; }), k = l.item + '|' + sid;
              if (exists || seen[k]) return; seen[k] = 1;
              var nk = key(l), best = news[nk] && !byId(S.items, l.item) ? news[nk] : null;
              offBody.push({ item_id: l.item, supplier_id: sid, format: (l.p && l.p.fmt) || 'envase', pack_qty: best ? best.pack : l.pack, price_cents: Math.round((best ? best.price : l.price) * 100) });
            });
            return (offBody.length ? api('stock_offers', { method: 'POST', body: offBody, prefer: 'return=representation' }) : Promise.resolve([])).then(function () { return api('stock_offers?select=*&supplier_id=eq.' + sid); });
          }).then(function (offs) {
            var total = lines.reduce(function (n, l) { return n + Math.round(l.packs * Math.round(l.price * 100)); }, 0);
            var note = 'ENTRADA SIN PEDIDO PREVIO' + (no ? ' · albarán nº ' + no : '') + (res && res.notes ? ' · ' + res.notes : '');
            return api('stock_orders', { method: 'POST', body: { supplier_id: sid, status: 'enviado', ordered_on: date, expected_on: date, total_cents: total, approved_by: me(), note: note.slice(0, 500) }, prefer: 'return=representation' }).then(function (ord) {
              var oid = ord[0].id;
              return api('stock_order_lines', { method: 'POST', body: lines.map(function (l) { var of = (offs || []).filter(function (o) { return o.item_id === l.item; })[0]; var ix = byId(S.items, l.item); return { order_id: oid, item_id: l.item, offer_id: of ? of.id : null, packs: l.packs, pack_qty: l.pack, price_cents: Math.round(l.price * 100), location: ix ? (l.where || ix.location) : (news[key(l)] ? news[key(l)].l.p.loc : l.p.loc) }; }), prefer: 'return=minimal' })
                .then(function () { return api('rpc/stock_receive_order', { method: 'POST', body: { p_order: oid, p_lines: [] } }); })
                .then(function () {
                  var patch = { note: note.slice(0, 500), albaran_cents: res && res.total != null && +res.total > 0 ? Math.round(+res.total * 100) : Math.round(total * vatEst()) };
                  if (no) patch.albaran_ref = no.slice(0, 60);
                  return api('stock_orders?id=eq.' + oid, { method: 'PATCH', body: patch, prefer: 'return=minimal' }).catch(function () { /* la entrada ya está hecha */ });
                });
            });
          });
        }).then(function () { m.remove(); var nn = Object.keys(L.reduce(function (a, l) { if (l.p && l.p.approved) a[key(l)] = 1; return a; }, {})).length; return reload('Entrada registrada: stock actualizado' + (nn ? ' y ' + nn + (nn === 1 ? ' producto nuevo creado' : ' productos nuevos creados') : '') + '. Queda marcada como «sin pedido previo».'); })
          .catch(function (x) { self.disabled = false; err('No se ha podido guardar: ' + (x && x.message || x)); });
      });
    });
  }
  function openReceive(o, res) {
    var s = byId(S.sup, o.supplier_id), ls = o.stock_order_lines || [], m0 = res ? matchAlbaran(res, o) : null;
    var head = res ? '<p class="ad-meta"><b>Albarán leído</b>' + (res.number ? ' nº ' + esc(res.number) : '') + (res.date ? ' · ' + esc(res.date) : '') + (res.supplier ? ' · ' + esc(res.supplier) : '') + (res.total != null ? ' · total ' + eurN(+res.total) : '') + '. Revisa cada línea: lo leído es una propuesta, tú confirmas.</p>' + (res.notes ? '<p class="ad-msg">Anotación en el albarán: ' + esc(res.notes) + '</p>' : '') : '';
    modal('<h2>Comprobar recepción · ' + esc(s ? s.name : '') + '</h2><p class="ad-msg is-error" id="rvMsg" hidden></p>' + head + '<p class="ad-meta st-help">Los envases de abajo salen de lo que dice el albarán; corrige solo si la lectura falla. Al confirmar entra el stock, se actualiza el coste y se aprende la fiabilidad del proveedor.</p>' +
      (can('stock_edit') ? '<button type="button" class="ad-btn is-small is-ghost" id="rvScan">Escanear otro albarán</button>' : '') +
      '<table class="ad-table"><thead><tr><th>Producto</th><th>Pedido</th><th>Recibido (envases)</th><th>Se guarda en</th></tr></thead><tbody>' + ls.map(function (l) {
        var it = byId(S.items, l.item_id), m = m0 && m0.lines[l.id], val = m ? m.packs : +l.packs, note = '';
        if (m0) note = m ? '<br><span class="ad-meta">Albarán: «' + esc(m.desc) + '» ' + num(m.qty) + ' ' + esc(m.unit) + ' → ' + num(m.packs) + ' envases, leído como ' + esc(m.how) + '</span>' + (m.flag ? '<br><span class="sk-tag sk-amb">' + esc(m.flag) + '</span>' : '') + (m.newPack && can('stock_edit') ? '<br><label class="sk-chk"><input type="checkbox" class="rv-upd" data-lid="' + l.id + '" data-pack="' + m.newPack + '"> Actualizar la tarifa a ' + eur(m.newPack) + ' por envase (antes ' + eur(l.price_cents) + ', ' + (m.newPack > l.price_cents ? '+' : '') + num((m.newPack / l.price_cents - 1) * 100, 1) + ' %)</label>' : '') : '<br><span class="sk-tag sk-amb">No aparece en el albarán: ¿llegó?</span>';
        if (m0 && !m) val = 0;
        return '<tr><td><b>' + esc(it ? it.name : '?') + '</b>' + note + '</td><td>' + num(+l.packs) + ' envases (' + num(l.packs * l.pack_qty) + ' ' + (it ? unit(it) : '') + ')</td><td><input class="sk-in rv" type="number" step="any" min="0" data-lid="' + l.id + '" value="' + num(val, 4).replace(',', '.') + '"></td><td><select class="sk-in rv-loc" data-lid="' + l.id + '">' + locOpts(l.location || (it ? it.location : 'almacen')) + '</select></td></tr>';
      }).join('') + '</tbody></table>' +
      (m0 && m0.extra.length ? '<p class="ad-meta"><b>En el albarán pero no en el pedido:</b> ' + m0.extra.map(function (l) { return esc(l.description) + ' × ' + num(+l.qty) + ' ' + esc(l.unit || ''); }).join(' · ') + '. No entran solas: si es una compra extra, regístrala como entrada en Inventario.</p>' : '') +
      '<div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:1rem"><button type="button" class="ad-btn" id="rvSave">Confirmar recepción</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div>', function (m) {
      var sc = m.querySelector('#rvScan'); if (sc) sc.addEventListener('click', function () { scanAlbaran(o, m); });
      m.querySelector('#rvSave').addEventListener('click', function () {
        var body = { p_order: o.id, p_lines: [].map.call(m.querySelectorAll('.rv'), function (i) { var lc = m.querySelector('.rv-loc[data-lid="' + i.dataset.lid + '"]'); return { id: i.dataset.lid, packs: parseFloat(i.value) || 0, location: lc ? lc.value : null }; }) }; this.disabled = true; var self = this;
        var upd = [].filter.call(m.querySelectorAll('.rv-upd:checked'), function (c) { return +c.dataset.pack > 0; }).map(function (c) { var l = byId(ls, c.dataset.lid); return l && l.offer_id ? { l: l, cents: +c.dataset.pack } : null; }).filter(Boolean);
        Promise.all(upd.reduce(function (a, u) { return a.concat([api('stock_offers?id=eq.' + u.l.offer_id, { method: 'PATCH', body: { price_cents: u.cents }, prefer: 'return=minimal' }), api('stock_order_lines?id=eq.' + u.l.id, { method: 'PATCH', body: { price_cents: u.cents }, prefer: 'return=minimal' })]); }, [])).then(function () { upd.forEach(function (u) { u.l.price_cents = u.cents; }); return api('rpc/stock_receive_order', { method: 'POST', body: body }); }).then(function () {
          var tx = res && (res.number || res.notes) ? 'Albarán' + (res.number ? ' nº ' + res.number : '') + (res.date ? ' del ' + res.date : '') + (res.notes ? ' · ' + res.notes : '') : '';
          var got = body.p_lines.reduce(function (n, x) { var l = byId(ls, x.id); return n + (l ? x.packs * l.price_cents : 0); }, 0);
          var patch = { albaran_cents: res && res.total != null && +res.total > 0 ? Math.round(+res.total * 100) : Math.round(got) };
          if (res && res.number) patch.albaran_ref = String(res.number).slice(0, 60);
          if (tx) patch.note = tx.slice(0, 500);
          return api('stock_orders?id=eq.' + o.id, { method: 'PATCH', body: patch, prefer: 'return=minimal' }).catch(function () { /* la recepción ya está hecha */ });
        }).then(function () { m.remove(); return reload('Pedido recibido: stock actualizado.'); }).catch(function (x) { self.disabled = false; var mm = m.querySelector('#rvMsg'); mm.textContent = x.message; mm.hidden = false; });
      });
    });
  }

  // ─── En directo ─────────────────────────────────────────────────────
  var LIVE_T = ['stock_suppliers', 'stock_items', 'stock_offers', 'stock_recipes', 'stock_recipe_lines', 'stock_orders', 'stock_order_lines', 'stock_sales', 'stock_movements', 'stock_uplifts', 'stock_agora_families', 'stock_agora_products', 'stock_settings', 'stock_closures', 'stock_price_log'];
  function busy() {
    if (document.hidden || !root.offsetParent) return true;
    if (document.querySelector('.ad-modal:not([hidden])') || S.count) return true;
    var ae = document.activeElement; return !!(ae && root.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName));
  }
  if (A.live) A.live.on(LIVE_T, function () {
    if (!S.loaded || !document.getElementById('skBody') || !root.offsetParent) return;
    if (busy()) return false;
    var before = JSON.stringify([S.sup, S.items, S.offers, S.recipes, S.lines, S.orders, S.sales, S.upl, S.set, S.agP, S.cons, S.clos, S.plog, S.inv]);
    return load().then(function () { if (busy()) return false; if (JSON.stringify([S.sup, S.items, S.offers, S.recipes, S.lines, S.orders, S.sales, S.upl, S.set, S.agP, S.cons, S.clos, S.plog, S.inv]) !== before) render(); });
  }, { poll: 30000 });
  A.stockEngine = { runStatement: runStatement, readAlbaran: readAlbaran, matchAlbaran: matchAlbaran, openReceive: openReceive, openUnplanned: openUnplanned, upliftFor: upliftFor, rate: rate, recommend: recommend, state: function () { return S; }, deliveries: deliveries, coverage: coverage };
})();
