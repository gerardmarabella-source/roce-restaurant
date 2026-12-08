/* DEMO · base de datos falsa en memoria para enseñar Trastienda y Personal sin tocar la real.
   Imita la API REST de Supabase que usa el panel (filtros, orden, relaciones, upsert, disparadores y funciones).
   Nada se guarda: al recargar la página vuelve todo al estado inicial. */
(function () {
  'use strict';
  var DEMO_EMAIL = 'demo@roce.es';
  var URL_BASE = 'https://demo.roce.invalid';
  window.ROCE_BACKEND = { url: URL_BASE, anonKey: 'demo-anon-key' };
  // Almacenamiento propio en memoria: la demo NUNCA toca el del navegador, que en roce.es comparte con el panel real (su sesión, sus ajustes).
  (function () {
    var mem = {};
    var store = { getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; }, setItem: function (k, v) { mem[k] = String(v); }, removeItem: function (k) { delete mem[k]; }, clear: function () { mem = {}; }, key: function (i) { return Object.keys(mem)[i] || null; } };
    Object.defineProperty(store, 'length', { get: function () { return Object.keys(mem).length; } });
    try { Object.defineProperty(window, 'localStorage', { value: store, configurable: true }); Object.defineProperty(window, 'sessionStorage', { value: store, configurable: true }); } catch (e) { /* si no se puede, no se guarda nada igualmente */ }
    store.setItem('roce_admin_session', JSON.stringify({ access_token: 'demo', refresh_token: 'demo', expires_at: Date.now() + 8 * 3600 * 1000, email: DEMO_EMAIL }));
  })();

  // ── Utilidades ──
  var seed = 20261208;
  function rnd() { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  function uuid() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return ymd(new Date()); }
  function addDays(s, n) { var d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d); }
  function iso(s, h, m) { var d = new Date(s + 'T00:00:00'); d.setHours(h || 12, m || 0, 0, 0); return d.toISOString(); }
  function nowIso() { return new Date().toISOString(); }
  function isodow(s) { var d = new Date(s + 'T12:00:00').getDay(); return d === 0 ? 7 : d; }
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }
  function round(n, k) { var p = Math.pow(10, k || 0); return Math.round(n * p) / p; }

  var DB = {};
  var H = { rnd: rnd, uuid: uuid, ymd: ymd, today: today, addDays: addDays, iso: iso, isodow: isodow, pick: pick, round: round, DB: DB, email: DEMO_EMAIL, applyMove: null };
  window.ROCE_DEMO = H;

  var SEQ = { order_no: 1000, waste_no: 0 };

  // ── Relaciones para select=*,tabla(*) ──
  var REL = {
    stock_orders: { stock_order_lines: { many: true, table: 'stock_order_lines', fk: 'order_id' } },
    stock_sales: { stock_recipes: { many: false, table: 'stock_recipes', fk: 'recipe_id' } },
    stock_movements: { stock_items: { many: false, table: 'stock_items', fk: 'item_id' } }
  };
  // Borrado en cascada: tabla → [tabla hija, columna].
  var CASCADE = {
    stock_items: [['stock_offers', 'item_id'], ['stock_recipe_lines', 'item_id'], ['stock_order_lines', 'item_id'], ['stock_movements', 'item_id'], ['stock_uplifts', 'item_id'], ['stock_price_log', 'item_id']],
    stock_suppliers: [['stock_offers', 'supplier_id'], ['stock_orders', 'supplier_id'], ['stock_closures', 'supplier_id']],
    stock_orders: [['stock_order_lines', 'order_id']],
    stock_recipes: [['stock_recipe_lines', 'recipe_id'], ['stock_sales', 'recipe_id']],
    stock_sales: [['stock_movements', 'sale_id']],
    hr_employees: [['hr_contracts', 'employee_id'], ['hr_pay_terms', 'employee_id'], ['hr_shifts', 'employee_id'], ['hr_absences', 'employee_id'], ['hr_punches', 'employee_id'], ['hr_private', 'employee_id']]
  };

  function tbl(n) { return DB[n] || (DB[n] = []); }

  // ── Disparadores ──
  function applyMove(m) {
    var it = tbl('stock_items').filter(function (x) { return x.id === m.item_id; })[0]; if (!it) return;
    if (m.kind === 'entrada' && m.unit_cost != null && m.qty > 0) {
      it.cost = it.stock > 0 ? round(((it.stock * it.cost) + (m.qty * m.unit_cost)) / (it.stock + m.qty), 4) : m.unit_cost;
    }
    it.stock = round(+it.stock + +m.qty, 4);
  }
  H.applyMove = applyMove;
  function unapplyMove(m) { var it = tbl('stock_items').filter(function (x) { return x.id === m.item_id; })[0]; if (it) it.stock = round(+it.stock - +m.qty, 4); }
  function logPrice(o, src) {
    if (!(o.price_cents > 0 && o.pack_qty > 0)) return;
    tbl('stock_price_log').push({ id: uuid(), item_id: o.item_id, offer_id: o.id, supplier_id: o.supplier_id, unit_cost: round(o.price_cents / 100 / o.pack_qty, 4), pack_cents: o.price_cents, source: src, noted_at: nowIso() });
  }
  H.logPrice = logPrice;

  var DEFAULTS = {
    stock_suppliers: function () { return { email: '', phone: '', contact: '', order_days: [1, 2, 3, 4, 5], cutoff_min: 1080, lead_days: 1, delivery_days: [1, 2, 3, 4, 5, 6], closed_dates: [], payment_days: 0, min_order_cents: 0, fill_sum: 0, fill_n: 0, notes: '', active: true, demo: false, bank_alias: '', created_at: nowIso() }; },
    stock_items: function () { return { category: '', unit: 'kg', location: 'almacen', stock: 0, safety: 0, shelf_life_days: null, daily_use: 0, dow: [1, 1, 1, 1, 1, 1, 1], cost: 0, active: true, demo: false, season: null, ai_dow: null, ai_note: '', ai_at: null, shelf_ai: false, alt_unit: null, alt_factor: null, created_at: nowIso() }; },
    stock_offers: function () { return { format: '', min_packs: 1, active: true, supplier_ref: '', rrp_cents: null }; },
    stock_recipes: function () { return { agora_id: '', agora_format: '', price_cents: 0, active: true, demo: false, created_at: nowIso() }; },
    stock_orders: function () { return { status: 'aprobado', ordered_on: today(), expected_on: null, total_cents: 0, due_on: null, paid_at: null, note: '', approved_by: '', received_at: null, sent_at: null, sent_to: '', albaran_ref: '', albaran_cents: null, paid_ref: '', order_no: ++SEQ.order_no, created_at: nowIso() }; },
    stock_order_lines: function () { return { rec_packs: null, received_packs: null }; },
    stock_sales: function () { return { day: today(), extra: false, note: '', created_at: nowIso() }; },
    stock_movements: function () { return { unit_cost: null, extra: false, ref: '', note: '', order_id: null, sale_id: null, moved_at: nowIso(), created_by: DEMO_EMAIL, notified_at: null, sheet_id: null, input_qty: null, input_unit: null, expires_on: null }; },
    stock_uplifts: function () { return { name: '', scope: 'family', family: '', item_id: null, active: true, source: '', note: '', created_at: nowIso() }; },
    stock_closures: function () { return { supplier_id: null, reason: '', created_at: nowIso() }; },
    stock_waste_sheets: function () { return { waste_no: ++SEQ.waste_no, reason: 'otro', note: '', created_by: DEMO_EMAIL, created_at: nowIso(), notified_at: null }; },
    hr_employees: function () { return { last_name: '', job_title: '', area: 'sala', manager_id: null, started_on: null, ended_on: null, active: true, color: '#888888', panel_email: null, created_at: nowIso() }; },
    hr_contracts: function () { return { kind: 'indefinido', ends_on: null, weekly_hours: 40, category: '', vacation_days: 30, trial_until: null, notes: '', created_at: nowIso() }; },
    hr_pay_terms: function () { return { payments: 14, ss_pct: 31.5, extra_year_cents: 0, note: '', created_at: nowIso() }; },
    hr_shifts: function () { return { area: '', note: '', created_by: DEMO_EMAIL, created_at: nowIso() }; },
    hr_absences: function () { return { kind: 'vacaciones', status: 'aprobada', note: '', created_by: DEMO_EMAIL, created_at: nowIso(), notified_at: null }; },
    hr_punches: function () { return { at: nowIso(), source: 'quiosco', ip: '', note: '', created_by: '', voided: false, voided_by: '', voided_at: null, void_reason: '' }; },
    hr_payroll: function () { return { kind: 'mensual', nif: '', employee_id: null, gross_cents: 0, net_cents: 0, employer_cost_cents: 0, ss_company_cents: 0, irpf_cents: 0, company: '', source: '', imported_at: nowIso(), imported_by: DEMO_EMAIL }; }
  };
  var PK = { stock_settings: 'key', hr_settings: 'key', hr_secrets: 'key', hr_holidays: 'day', hr_month_sales: 'month', hr_private: 'employee_id', stock_agora_families: 'id', stock_agora_products: 'id' };

  function insertRow(t, body) {
    var row = Object.assign({}, (DEFAULTS[t] ? DEFAULTS[t]() : {}), body);
    if (!PK[t] && row.id == null) row.id = uuid();
    tbl(t).push(row);
    if (t === 'stock_movements') {
      if (row.kind === 'entrada' && !row.expires_on && row.qty > 0) {
        var it = tbl('stock_items').filter(function (x) { return x.id === row.item_id; })[0];
        if (it && it.shelf_life_days) row.expires_on = addDays(row.moved_at.slice(0, 10), +it.shelf_life_days);
      }
      applyMove(row);
    }
    if (t === 'stock_offers') logPrice(row, 'alta');
    return row;
  }
  H.insertRow = insertRow;
  function removeRows(t, rows) {
    rows.forEach(function (r) {
      var i = tbl(t).indexOf(r); if (i < 0) return; tbl(t).splice(i, 1);
      if (t === 'stock_movements') unapplyMove(r);
      var pk = PK[t] || 'id';
      (CASCADE[t] || []).forEach(function (c) { removeRows(c[0], tbl(c[0]).filter(function (x) { return x[c[1]] === r[pk]; })); });
      // «on delete set null»
      if (t === 'stock_offers') tbl('stock_order_lines').forEach(function (l) { if (l.offer_id === r.id) l.offer_id = null; });
      if (t === 'stock_waste_sheets') tbl('stock_movements').forEach(function (m) { if (m.sheet_id === r.id) m.sheet_id = null; });
      if (t === 'hr_employees') { tbl('hr_employees').forEach(function (e) { if (e.manager_id === r.id) e.manager_id = null; }); tbl('hr_payroll').forEach(function (p) { if (p.employee_id === r.id) p.employee_id = null; }); }
    });
  }

  // ── Filtros ──
  function cmpVal(v, x) {
    if (typeof v === 'number') return [v, parseFloat(x)];
    if (typeof v === 'boolean') return [String(v), x];
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) && /^\d{4}-\d{2}-\d{2}T/.test(x)) return [Date.parse(v), Date.parse(x)];
    return [v, x];
  }
  function test(row, col, expr) {
    var neg = false, v = row[col];
    if (expr.indexOf('not.') === 0) { neg = true; expr = expr.slice(4); }
    var i = expr.indexOf('.'), op = expr.slice(0, i), x = expr.slice(i + 1), r;
    if (op === 'is') r = x === 'null' ? v == null : x === 'true' ? v === true : x === 'false' ? v === false : false;
    else if (op === 'in') { var list = x.replace(/^\(|\)$/g, '').split(',').map(function (s) { return s.replace(/^"|"$/g, ''); }); r = v != null && list.indexOf(String(v)) !== -1; }
    else if (v == null) r = false;
    else if (op === 'like' || op === 'ilike') { var rx = new RegExp('^' + x.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', op === 'ilike' ? 'i' : ''); r = rx.test(String(v)); }
    else { var c = cmpVal(v, x), a = c[0], b = c[1]; r = op === 'eq' ? a === b : op === 'neq' ? a !== b : op === 'gt' ? a > b : op === 'gte' ? a >= b : op === 'lt' ? a < b : op === 'lte' ? a <= b : false; }
    return neg ? !r : r;
  }
  function parseQuery(q) {
    var out = [];
    (q || '').split('&').forEach(function (kv) { if (!kv) return; var i = kv.indexOf('='); var k = decodeURIComponent(i < 0 ? kv : kv.slice(0, i)), v = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1).replace(/\+/g, '%2B')); out.push([k, v]); });
    return out;
  }
  function splitTop(s) { var out = [], d = 0, cur = ''; for (var i = 0; i < s.length; i++) { var c = s[i]; if (c === '(') d++; if (c === ')') d--; if (c === ',' && d === 0) { out.push(cur); cur = ''; } else cur += c; } if (cur) out.push(cur); return out; }
  function embed(t, rows, sel) {
    var rel = REL[t]; if (!rel || !sel) return rows;
    var parts = splitTop(sel).filter(function (p) { return /\(/.test(p); });
    if (!parts.length) return rows;
    return rows.map(function (r) {
      var o = Object.assign({}, r);
      parts.forEach(function (p) {
        var name = p.slice(0, p.indexOf('(')), def = rel[name]; if (!def) return;
        var kids = tbl(def.table).filter(function (k) { return def.many ? k[def.fk] === r.id : k.id === r[def.fk]; });
        o[name] = def.many ? kids.map(function (k) { return Object.assign({}, k); }) : (kids[0] ? Object.assign({}, kids[0]) : null);
      });
      return o;
    });
  }
  function sortRows(rows, order) {
    if (!order) return rows;
    var keys = order.split(',').map(function (s) { var p = s.split('.'); return { c: p[0], d: p[1] === 'desc' ? -1 : 1 }; });
    return rows.slice().sort(function (a, b) {
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i], x = a[k.c], y = b[k.c];
        if (x == null && y == null) continue; if (x == null) return 1; if (y == null) return -1;
        if (x < y) return -k.d; if (x > y) return k.d;
      }
      return 0;
    });
  }

  function select(t, qs) {
    var sel = null, order = null, limit = null, filters = [];
    qs.forEach(function (p) { if (p[0] === 'select') sel = p[1]; else if (p[0] === 'order') order = p[1]; else if (p[0] === 'limit') limit = +p[1]; else if (p[0] !== 'on_conflict' && p[0] !== 'offset') filters.push(p); });
    var rows = tbl(t).filter(function (r) { return filters.every(function (f) { return test(r, f[0], f[1]); }); });
    return { rows: rows, sel: sel, order: order, limit: limit };
  }
  function shape(t, s) {
    var rows = sortRows(s.rows, s.order); if (s.limit != null) rows = rows.slice(0, s.limit);
    return embed(t, rows.map(function (r) { return Object.assign({}, r); }), s.sel);
  }

  // ── Funciones (rpc) ──
  var RPC = {
    stock_consumption: function (a) {
      var days = +(a && a.p_days) || 56, t0 = today(), from = Date.now() - days * 86400000, m = {};
      tbl('stock_movements').forEach(function (x) {
        if (x.kind !== 'consumo' || x.extra || Date.parse(x.moved_at) < from) return;
        var d = ymd(new Date(x.moved_at)); if (d >= t0) return;
        (m[x.item_id] = m[x.item_id] || {})[d] = ((m[x.item_id] || {})[d] || 0) - x.qty;
      });
      var out = {};
      Object.keys(m).forEach(function (id) {
        var ds = Object.keys(m[id]).sort(), d0 = ds[0], o = {}, cnt = {}, tot = {};
        for (var d = d0; d < t0; d = addDays(d, 1)) { var w = isodow(d); cnt[w] = (cnt[w] || 0) + 1; }
        ds.forEach(function (d) { var w = isodow(d); tot[w] = (tot[w] || 0) + m[id][d]; });
        Object.keys(cnt).forEach(function (w) { o[w] = { s: tot[w] || 0, n: cnt[w] }; });
        out[id] = o;
      });
      return out;
    },
    stock_register_sale: function (a) {
      var rec = tbl('stock_recipes').filter(function (r) { return r.id === a.p_recipe; })[0];
      if (!rec) throw new Error('no_recipe'); if (!(a.p_qty > 0)) throw new Error('bad_qty');
      var day = a.p_day || today(), sale = insertRow('stock_sales', { recipe_id: rec.id, qty: a.p_qty, day: day, extra: !!a.p_extra, note: a.p_note || '' });
      tbl('stock_recipe_lines').filter(function (l) { return l.recipe_id === rec.id; }).forEach(function (l) {
        insertRow('stock_movements', { item_id: l.item_id, kind: 'consumo', qty: -(l.qty * a.p_qty), extra: !!a.p_extra, ref: 'venta · ' + rec.name, sale_id: sale.id, moved_at: iso(day, 12, 0) });
      });
      return sale.id;
    },
    stock_receive_order: function (a) {
      var o = tbl('stock_orders').filter(function (x) { return x.id === a.p_order; })[0];
      if (!o) throw new Error('no_order'); if (o.status === 'recibido' || o.status === 'cancelado') throw new Error('order_closed');
      var ord = 0, got = 0, total = 0, given = a.p_lines || [];
      tbl('stock_order_lines').filter(function (l) { return l.order_id === o.id; }).forEach(function (l) {
        var g = given.filter(function (x) { return x.id === l.id; })[0], r = g ? +g.packs : +l.packs; if (r < 0) r = 0;
        l.received_packs = r;
        if (r > 0) insertRow('stock_movements', { item_id: l.item_id, kind: 'entrada', qty: r * l.pack_qty, unit_cost: (l.price_cents / 100) / l.pack_qty, ref: 'pedido', order_id: o.id });
        ord += l.packs * l.price_cents; got += Math.min(r, l.packs) * l.price_cents; total += Math.round(r * l.price_cents);
      });
      var s = tbl('stock_suppliers').filter(function (x) { return x.id === o.supplier_id; })[0];
      o.status = 'recibido'; o.received_at = nowIso(); o.total_cents = total; o.due_on = addDays(today(), s ? s.payment_days || 0 : 0);
      if (s && ord > 0) { s.fill_sum = round(+s.fill_sum + got / ord, 4); s.fill_n = +s.fill_n + 1; }
      return null;
    },
    hr_weekly_hours: function () {
      var t = today(), seen = {}, out = [];
      tbl('hr_contracts').slice().sort(function (a, b) { return a.starts_on < b.starts_on ? 1 : -1; }).forEach(function (c) {
        if (seen[c.employee_id] || c.starts_on > t || (c.ends_on && c.ends_on < t)) return; seen[c.employee_id] = 1;
        out.push({ employee_id: c.employee_id, weekly_hours: c.weekly_hours, vacation_days: c.vacation_days });
      });
      return out;
    },
    hr_pin_status: function () { return tbl('hr_pins').map(function (p) { return { employee_id: p.employee_id, locked: !!p.locked, fails: p.fails || 0, updated_at: p.updated_at }; }); },
    hr_set_pin: function (a) { var p = tbl('hr_pins').filter(function (x) { return x.employee_id === a.p_employee; })[0]; if (p) { p.fails = 0; p.locked = false; p.updated_at = nowIso(); } else tbl('hr_pins').push({ employee_id: a.p_employee, fails: 0, locked: false, updated_at: nowIso() }); return null; },
    hr_unlock_pin: function (a) { var p = tbl('hr_pins').filter(function (x) { return x.employee_id === a.p_employee; })[0]; if (p) { p.fails = 0; p.locked = false; } return null; },
    hr_log_access: function () { return null; },
    stock_load_demo: function () { return null; },
    stock_clear_demo: function () { return null; }
  };

  // ── Funciones externas (IA, Ágora, correo…) simuladas ──
  var FN = {
    'stock-order-email': function (b) { var o = tbl('stock_orders').filter(function (x) { return x.id === (b && b.order_id); })[0]; if (o) { o.sent_at = nowIso(); } return { ok: true, sent: true, demo: true }; },
    'stock-count-email': function () { return { ok: true, demo: true }; },
    'hr-absence-email': function () { return { ok: true, demo: true }; },
    'stock-agora': function () { return { ok: true, demo: true, families: tbl('stock_agora_families').length, products: tbl('stock_agora_products').length }; },
    'stock-forecast-ai': function (b) { return H.forecastAi ? H.forecastAi(b) : { ok: false, error: 'demo' }; },
    'stock-albaran': function (b) { return H.albaranAi ? H.albaranAi(b) : { ok: false, error: 'demo' }; },
    'stock-extracto': function () { return { ok: false, error: 'demo' }; }
  };

  // ── Respuesta HTTP ──
  function resp(status, data) { return new Response(data == null ? null : JSON.stringify(data), { status: status, headers: { 'Content-Type': 'application/json' } }); }
  function err(msg, code) { return resp(400, { message: msg, code: code || 'P0001' }); }

  var ADMINS = [{ email: DEMO_EMAIL, role: 'staff', role_id: null, notify: [], tabs: ['stock', 'stock_edit', 'stock_count', 'hr', 'hr_all', 'hr_edit', 'hr_pay', 'hr_contracts'] }];

  function handleRest(method, path, qstr, body, prefer) {
    prefer = prefer || '';
    var qs = parseQuery(qstr);
    if (path.indexOf('rpc/') === 0) {
      var f = RPC[path.slice(4)];
      try { return resp(200, f ? f(body || {}) : null); } catch (e) { return err(e.message); }
    }
    if (path === 'admins') return resp(200, ADMINS);
    if (path === 'panel_roles') return resp(200, []);
    var t = path, wantRep = /return=representation/.test(prefer);
    try {
      if (method === 'GET') { var s = select(t, qs); return resp(200, shape(t, s)); }
      if (method === 'POST') {
        var arr = Array.isArray(body) ? body : [body], out = [], oc = null;
        qs.forEach(function (p) { if (p[0] === 'on_conflict') oc = p[1].split(','); });
        arr.forEach(function (b) {
          var ex = null;
          if (oc) ex = tbl(t).filter(function (r) { return oc.every(function (c) { return String(r[c]) === String(b[c]); }); })[0];
          if (ex) { Object.assign(ex, b); out.push(ex); } else out.push(insertRow(t, b));
        });
        return wantRep ? resp(201, out.map(function (r) { return Object.assign({}, r); })) : resp(204);
      }
      if (method === 'PATCH') {
        var rows = select(t, qs).rows;
        rows.forEach(function (r) {
          var old = Object.assign({}, r);
          Object.assign(r, body);
          if (t === 'stock_offers' && (r.price_cents !== old.price_cents || r.pack_qty !== old.pack_qty)) logPrice(r, 'cambio');
          if (t === 'hr_punches' && body.voided) { r.voided_by = DEMO_EMAIL; r.voided_at = nowIso(); }
        });
        return wantRep ? resp(200, rows.map(function (r) { return Object.assign({}, r); })) : resp(204);
      }
      if (method === 'DELETE') { removeRows(t, select(t, qs).rows); return resp(204); }
    } catch (e) { return err(e.message); }
    return resp(204);
  }

  var realFetch = window.fetch.bind(window);
  window.fetch = function (url, opt) {
    url = typeof url === 'string' ? url : (url && url.url) || '';
    if (url.indexOf(URL_BASE) !== 0) return realFetch.apply(null, arguments);
    opt = opt || {};
    var rest = url.slice(URL_BASE.length), method = (opt.method || 'GET').toUpperCase(), h = opt.headers || {};
    var body = null; try { body = opt.body ? JSON.parse(opt.body) : null; } catch (e) { body = null; }
    return new Promise(function (ok) {
      setTimeout(function () {
        if (rest.indexOf('/rest/v1/') === 0) {
          var p = rest.slice(9), i = p.indexOf('?');
          ok(handleRest(method, i < 0 ? p : p.slice(0, i), i < 0 ? '' : p.slice(i + 1), body, h.Prefer || h.prefer));
        } else if (rest.indexOf('/functions/v1/') === 0) {
          var name = rest.slice(14).split('?')[0], fn = FN[name];
          try { ok(fn ? resp(200, fn(body || {})) : resp(503, { error: 'demo' })); } catch (e) { ok(resp(500, { error: String(e.message || e) })); }
        } else if (rest.indexOf('/auth/v1/') === 0) {
          ok(resp(200, { access_token: 'demo', refresh_token: 'demo', expires_in: 28800, user: { email: DEMO_EMAIL } }));
        } else ok(resp(404, { message: 'demo: no disponible' }));
      }, 25 + Math.random() * 40);
    });
  };

  // Sin conexión en directo (no hay servidor): el panel sigue con su refresco normal.
  function FakeWS() { this.readyState = 0; }
  FakeWS.prototype.send = function () {}; FakeWS.prototype.close = function () {};
  FakeWS.CONNECTING = 0; FakeWS.OPEN = 1; FakeWS.CLOSING = 2; FakeWS.CLOSED = 3;
  window.WebSocket = FakeWS;
})();
