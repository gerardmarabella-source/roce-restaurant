/* Panel · Dirección: el plan de negocio frente a lo real. Solo nivel Admin.
   Las cifras del plan viven en la base de datos (bp_plan), nunca en este archivo: el repositorio es público. */
(function () {
  var A = window.ROCE_ADMIN; if (!A) return;
  var root = document.getElementById('tabBp'); if (!root) return;
  var esc = A.esc;
  var OPENING = '2026-12-11';        // primer día con ventas
  var D = null, month = null, busy = false;

  var OTHER = [
    ['rent', 'Alquiler'], ['maint', 'Mantenimiento y limpieza'], ['prof', 'Servicios profesionales'], ['appfee', 'Comisiones de delivery'],
    ['insurance', 'Seguros'], ['bank', 'TPV y banco'], ['ads', 'Publicidad y RRPP'], ['supplies', 'Suministros y teléfono'],
    ['other', 'Otros servicios'], ['taxes', 'Tributos']
  ];
  var COST_KEYS = [['cogs', 'Mercancía'], ['staff', 'Personal (sueldos + SS)']].concat(OTHER);
  var AREAS = { sala: 'Sala', cocina: 'Cocina', barra: 'Barra', marketing: 'Marketing', direccion: 'Dirección', otros: 'Otros' };
  var MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var WD = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

  function num(v) { return Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function eur(c) { if (c == null || isNaN(c)) return '—'; var v = Math.round(c / 100); return (v < 0 ? '−' : '') + num(Math.abs(v)) + ' €'; }
  function pct(a, b) { return b ? Math.round(a / b * 100) + ' %' : '—'; }
  function dayLabel(s) { var d = new Date(s + 'T12:00:00Z'); return WD[d.getUTCDay()] + ' ' + d.getUTCDate() + '/' + (d.getUTCMonth() + 1); }
  function monthLabel(m) { return MONTHS[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4); }
  function sum(list, f) { return list.reduce(function (n, x) { return n + (+f(x) || 0); }, 0); }
  function find(list, f) { return (list || []).filter(f)[0]; }
  function daySales(s) { return +s.lunch_cents + +s.dinner_cents + +s.delivery_cents; }

  // ─── Plan ───────────────────────────────────────────────────────────
  function planYear(y) {
    var o = {}; D.plan.forEach(function (p) { if (+p.year === y) o[p.key] = +p.value; });
    if (o.rev_brunch == null) return null;
    o.rev = o.rev_brunch + o.rev_cenas + o.rev_delivery;
    o.staff = o.sal + o.ss;
    o.fixed = sum(OTHER, function (k) { return o[k[0]]; });
    return o;
  }
  // Año de referencia: el primero completo del plan (12 meses).
  function steady() {
    var years = D.plan.filter(function (p) { return p.key === 'months' && +p.value === 12; }).map(function (p) { return +p.year; }).sort();
    return years.length ? years[0] : null;
  }
  // Parte del plan que toca a un mes. El primer año solo cubre sus últimos «months» meses.
  function planMonth(m, key) {
    var p = planYear(+m.slice(0, 4)); if (!p || !p.months) return null;
    if (+m.slice(5, 7) <= 12 - p.months) return null;
    return p[key] == null ? null : p[key] / p.months;
  }
  function planDay(day) { var p = planYear(+day.slice(0, 4)) || planYear(steady()); return p && p.open_days ? p.rev / p.open_days : null; }

  // ─── Cálculos ───────────────────────────────────────────────────────
  function base() {
    var S = planYear(steady());
    var sales = D.sales.filter(function (s) { return s.day >= OPENING && daySales(s) > 0; });
    var avg = sales.length ? sum(sales, daySales) / sales.length : 0;
    var staffYear = sum(D.staff, function (s) { return s.cost_cents; });
    var people = sum(D.staff, function (s) { return s.n; });
    var cogsPct = S ? S.cogs / S.rev : 0;
    var breakDay = S && S.open_days ? (staffYear + S.fixed) / (1 - cogsPct) / S.open_days : null;
    return { S: S, sales: sales, avg: avg, staffYear: staffYear, people: people, cogsPct: cogsPct, breakDay: breakDay, planDayNow: planDay(D.today) };
  }

  function tile(label, value, sub, state) {
    return '<div class="bp-tile"><span class="bp-tile-l">' + label + '</span><b class="bp-tile-v">' + value + '</b><span class="bp-tile-s' + (state ? ' is-' + state : '') + '">' + sub + '</span></div>';
  }

  function tiles(b) {
    if (!b.S) return '<p class="bp-empty">Falta cargar las cifras del plan (tabla bp_plan).</p>';
    var real = b.avg * b.S.open_days;
    return '<div class="bp-tiles">' +
      tile('Venta media por día abierto', b.sales.length ? eur(b.avg) : '—',
        b.sales.length ? (b.avg >= b.planDayNow ? '▲ ' : '▼ ') + pct(b.avg, b.planDayNow) + ' del plan (' + eur(b.planDayNow) + ') · ' + b.sales.length + (b.sales.length === 1 ? ' día' : ' días') : 'Sin ventas apuntadas',
        b.sales.length ? (b.avg >= b.planDayNow ? 'good' : 'bad') : '') +
      tile('Venta diaria para no perder', eur(b.breakDay),
        b.sales.length ? 'Ahora se hace el ' + pct(b.avg, b.breakDay) : 'Con la plantilla actual', b.sales.length && b.avg < b.breakDay ? 'bad' : '') +
      tile('Personal al año', eur(b.staffYear),
        (b.staffYear > b.S.staff ? '▲ ' : '▼ ') + eur(Math.abs(b.staffYear - b.S.staff)) + (b.staffYear > b.S.staff ? ' más' : ' menos') + ' que el plan (' + eur(b.S.staff) + ') · ' + b.people + ' personas',
        b.staffYear > b.S.staff ? 'bad' : 'good') +
      tile('Personal sobre ventas', pct(b.staffYear, real), 'Plan: ' + pct(b.S.staff, b.S.rev) + ' · al ritmo de ' + b.sales.length + ' días', real && b.staffYear / real > b.S.staff / b.S.rev ? 'bad' : '') +
      '</div>';
  }

  function scenarios(b) {
    var S = b.S; if (!S) return '';
    var real = b.avg * S.open_days;
    var cols = [
      { t: 'Plan ' + steady(), rev: S.rev, staff: S.staff },
      { t: 'Ventas del plan con la plantilla actual', rev: S.rev, staff: b.staffYear },
      { t: 'Al ritmo de los días registrados', rev: real, staff: b.staffYear }
    ];
    cols.forEach(function (c) {
      c.cogs = c.rev * b.cogsPct; c.fixed = S.fixed; c.ebitda = c.rev - c.cogs - c.staff - c.fixed; c.debt = S.debt || 0; c.left = c.ebitda - c.debt;
    });
    function row(label, key, strong, sign) {
      return '<tr' + (strong ? ' class="bp-strong"' : '') + '><th scope="row">' + label + '</th>' + cols.map(function (c) {
        var v = c[key] * (sign || 1);
        return '<td class="' + (strong && v < 0 ? 'bp-neg' : '') + '">' + eur(v) + '</td>';
      }).join('') + '</tr>';
    }
    return '<section class="bp-card"><h3>Un año entero, de tres maneras</h3>' +
      '<div class="bp-scroll"><table class="bp-table"><thead><tr><th></th>' + cols.map(function (c) { return '<th scope="col">' + esc(c.t) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      row('Ventas', 'rev') + row('Mercancía', 'cogs', false, -1) + row('Personal', 'staff', false, -1) + row('Resto de gastos', 'fixed', false, -1) +
      row('EBITDA', 'ebitda', true) + row('Cuotas del préstamo', 'debt', false, -1) + row('Queda', 'left', true) +
      '</tbody></table></div><p class="bp-note">Mercancía al ' + Math.round(b.cogsPct * 100) + ' % y resto de gastos como en el plan. La tercera columna sale de muy pocos días: es una alarma, no una previsión.</p></section>';
  }

  // ─── Caja ───────────────────────────────────────────────────────────
  var VAT = 1.1;
  function cash(b) {
    var acc = D.accounts || [], pays = D.payments || [];
    var free = sum(acc.filter(function (a) { return a.free; }), function (a) { return a.cents; });
    var held = sum(acc.filter(function (a) { return !a.free; }), function (a) { return a.cents; });
    var from = acc.filter(function (a) { return a.free; }).map(function (a) { return a.as_of; }).sort().pop() || D.today;
    // Lo que deja cada día: la venta con IVA menos la mercancía que hay que reponer.
    var perNow = b.avg * VAT * (1 - b.cogsPct), perPlan = (b.planDayNow || 0) * VAT * (1 - b.cogsPct), acum = 0;
    var rows = pays.map(function (p) {
      acum += +p.cents;
      var days = Math.max(0, Math.round((Date.parse(p.due) - Date.parse(from)) / 864e5));
      function left(per) { var v = free + per * days - acum; return '<td class="' + (v < 0 ? 'bp-neg' : '') + '">' + eur(v) + '</td>'; }
      return '<tr><th scope="row">' + dayLabel(p.due) + '</th><td class="bp-src">' + esc(p.body) + '</td><td>' + eur(p.cents) + '</td>' + left(perNow) + left(perPlan) +
        '<td><button type="button" class="ad-btn is-small is-ghost" data-paid="' + p.id + '">Pagado</button></td></tr>';
    }).join('');
    var P = {}; D.plan.forEach(function (p) { if (+p.year === 0) P[p.key] = +p.value; });
    var deal = '';
    if (P.beer_advance && P.beer_per_litre) {
      var total = P.beer_advance / P.beer_per_litre, used = +D.litres || 0;
      deal = '<p class="bp-note">Adelanto del distribuidor de cerveza: ' + eur(P.beer_advance) + ', que se devuelve comprando ' + num(total) + ' litros. Gastados según ventas: ' + num(used) + ' litros (' + pct(used, total) + ').</p>';
    }
    return '<section class="bp-card"><h3>Caja</h3>' +
      '<div class="bp-tiles">' + tile('Disponible', eur(free), 'Saldo a ' + dayLabel(from), '') + tile('En garantía, no se puede usar', eur(held), acum ? 'Pagos apuntados: ' + eur(acum) : '', '') + '</div>' +
      '<div class="bp-scroll"><table class="bp-table"><thead><tr><th scope="col">Cuenta o fondo</th><th scope="col">Saldo</th><th scope="col">A fecha</th><th scope="col" class="bp-left">Nota</th></tr></thead><tbody>' +
      (acc.map(function (a) { return '<tr><th scope="row">' + esc(a.name) + (a.free ? '' : ' <span class="bp-muted">(en garantía)</span>') + '</th><td>' + eur(a.cents) + '</td><td>' + dayLabel(a.as_of) + '</td><td class="bp-src">' + esc(a.note) + '</td></tr>'; }).join('') || '<tr><td colspan="4">Sin cuentas apuntadas.</td></tr>') +
      '</tbody></table></div>' +
      '<div class="bp-scroll"><table class="bp-table"><thead><tr><th scope="col">Vence</th><th scope="col" class="bp-left">Pago</th><th scope="col">Importe</th><th scope="col">Quedaría al ritmo de hoy</th><th scope="col">Quedaría vendiendo como el plan</th><th></th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="6">Sin pagos apuntados.</td></tr>') + '</tbody></table></div>' +
      '<p class="bp-note">«Quedaría» parte del saldo disponible, suma lo que dejan las ventas de cada día (con IVA y quitando la mercancía) y resta los pagos de la lista. No cuenta gastos que no estén apuntados.</p>' + deal +
      '<div class="bp-cols bp-forms"><form id="bpPay" class="bp-form"><label>Vence<input type="date" name="due" required></label><label class="bp-wide">Pago<input name="body" required maxlength="160"></label><label>Importe (€)<input name="eur" inputmode="decimal" required></label><button class="ad-btn is-small" type="submit">Añadir pago</button></form>' +
      '<form id="bpAcc" class="bp-form"><label class="bp-wide">Cuenta o fondo<select name="name">' + acc.map(function (a) { return '<option>' + esc(a.name) + '</option>'; }).join('') + '</select></label><label>Saldo hoy (€)<input name="eur" inputmode="decimal" required></label><button class="ad-btn is-small" type="submit">Actualizar saldo</button></form></div></section>';
  }

  // ─── Gráfico: ventas por día ────────────────────────────────────────
  function chartSvg(b, W) {
    var list = b.sales.slice(-31), H = 250, L = 52, R = 8, T = 18, Btm = 28;
    var max = Math.max.apply(null, list.map(daySales).concat([b.breakDay || 0, b.planDayNow || 0])) * 1.08 || 1;
    var step = Math.pow(10, Math.floor(Math.log(max / 100) / Math.LN10)) * 100;
    while (max / step > 5) step *= 2;
    var y = function (v) { return T + (H - T - Btm) * (1 - v / max); };
    var slot = (W - L - R) / Math.max(list.length, 7), bw = Math.min(24, slot - 2);
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Ventas sin IVA por día frente al plan">';
    for (var v = 0; v <= max; v += step) s += '<line class="bp-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="bp-axis" x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + num(v / 100) + '</text>';
    list.forEach(function (d, i) {
      var val = daySales(d), x = L + slot * i + (slot - bw) / 2, top = y(val), h = y(0) - top, r = Math.min(4, h, bw / 2);
      s += '<path class="bp-bar" d="M' + x + ' ' + y(0) + 'V' + (top + r) + 'Q' + x + ' ' + top + ' ' + (x + r) + ' ' + top + 'H' + (x + bw - r) + 'Q' + (x + bw) + ' ' + top + ' ' + (x + bw) + ' ' + (top + r) + 'V' + y(0) + 'Z"/>';
      if (list.length <= 10) s += '<text class="bp-val" x="' + (x + bw / 2) + '" y="' + (top - 5) + '" text-anchor="middle">' + num(val / 100) + '</text>';
      if (list.length <= 12 || i % Math.ceil(list.length / 10) === 0) s += '<text class="bp-axis" x="' + (x + bw / 2) + '" y="' + (H - 8) + '" text-anchor="middle">' + dayLabel(d.day) + '</text>';
      s += '<rect class="bp-hit" x="' + (L + slot * i) + '" y="' + T + '" width="' + slot + '" height="' + (H - T - Btm) + '" data-tip="' + esc(dayLabel(d.day) + ' · ' + eur(val) + ' · ' + pct(val, planDay(d.day)) + ' del plan') + '"/>';
    });
    [[b.planDayNow, 'Plan', 'bp-ref'], [b.breakDay, 'Para no perder', 'bp-ref2']].forEach(function (r) {
      if (!r[0]) return;
      s += '<line class="' + r[2] + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(r[0]) + '" y2="' + y(r[0]) + '"/><text class="bp-val" x="' + (W - R) + '" y="' + (y(r[0]) - 5) + '" text-anchor="end">' + r[1] + ' ' + eur(r[0]) + '</text>';
    });
    return s + '</svg>';
  }
  function drawChart(b) {
    var box = root.querySelector('#bpChart'); if (!box) return;
    if (!b.sales.length) { box.innerHTML = '<p class="bp-empty">Todavía no hay ventas apuntadas.</p>'; return; }
    box.innerHTML = chartSvg(b, Math.max(box.clientWidth || 640, 300)) + '<div class="bp-tip" hidden></div>';
    var tip = box.querySelector('.bp-tip');
    box.querySelectorAll('.bp-hit').forEach(function (r) {
      function show() { tip.textContent = r.getAttribute('data-tip'); tip.hidden = false; tip.style.left = Math.min(Math.max(+r.getAttribute('x') + (+r.getAttribute('width') / 2), 90), box.clientWidth - 90) + 'px'; }
      r.addEventListener('pointerenter', show); r.addEventListener('pointerdown', show);
      r.addEventListener('pointerleave', function () { tip.hidden = true; });
    });
  }

  // ─── Mes a mes ──────────────────────────────────────────────────────
  function months() {
    var set = {};
    D.staff_months.forEach(function (x) { set[x.month.slice(0, 7)] = 1; });
    D.sales.forEach(function (x) { set[x.day.slice(0, 7)] = 1; });
    set[D.today.slice(0, 7)] = 1;
    return Object.keys(set).sort().reverse();
  }
  function monthData(m) {
    var key = m + '-01', current = m === D.today.slice(0, 7);
    var days = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
    var elapsed = current ? +D.today.slice(8, 10) / days : 1;
    var sales = D.sales.filter(function (s) { return s.day.slice(0, 7) === m; });
    var ev = find(D.events, function (x) { return x.month === key; }), app = find(D.app, function (x) { return x.month === key; });
    var sm = find(D.staff_months, function (x) { return x.month === key; }), cg = find(D.cogs, function (x) { return x.month === key; });
    var manual = {}; D.costs.forEach(function (c) { if (c.month === key) manual[c.key] = c; });
    var real = {
      rev_brunch: { v: sum(sales, function (s) { return s.lunch_cents; }), src: sales.length + (sales.length === 1 ? ' día apuntado' : ' días apuntados') },
      rev_cenas: { v: sum(sales, function (s) { return s.dinner_cents; }), src: '' },
      rev_delivery: { v: sum(sales, function (s) { return s.delivery_cents; }), src: '' },
      rev_extra: { v: (ev ? +ev.base_cents : 0) + (app ? +app.base_cents : 0), src: 'entradas facturadas y app' }
    };
    if (manual.cogs) real.cogs = { v: +manual.cogs.cents, src: 'apuntado a mano' };
    else if (cg) real.cogs = { v: +cg.cents, src: 'consumo teórico, incompleto: con precio ' + pct(cg.lines_costed, cg.lines), partial: true };
    if (manual.staff) real.staff = { v: +manual.staff.cents, src: 'apuntado a mano' };
    else if (sm && sm.payroll_cents != null) real.staff = { v: +sm.payroll_cents, src: 'nóminas importadas (' + sm.payroll_n + ' de ' + sm.n + ' personas)' };
    else if (sm) real.staff = { v: +sm.accrued_cents, src: 'según fichas, ' + sm.n + ' personas' + (current ? ', hasta hoy; un mes completo ronda ' + eur(sum(D.staff, function (s) { return s.cost_cents; }) / 12) : '') };
    OTHER.forEach(function (k) { if (manual[k[0]]) real[k[0]] = { v: +manual[k[0]].cents, src: manual[k[0]].note || 'apuntado a mano' }; });

    var revReal = real.rev_brunch.v + real.rev_cenas.v + real.rev_delivery.v + real.rev_extra.v;
    var S = planYear(steady()), cogsPct = S ? S.cogs / S.rev : 0;
    var cogsEst = manual.cogs ? +manual.cogs.cents : revReal * cogsPct;
    var fixedEst = sum(OTHER, function (k) { return real[k[0]] ? real[k[0]].v : (planMonth(key, k[0]) || 0) * elapsed; });
    var ebitda = revReal - cogsEst - (real.staff ? real.staff.v : 0) - fixedEst;
    return { key: key, current: current, real: real, rev: revReal, ebitda: ebitda };
  }
  function monthTable() {
    var M = monthData(month);
    function row(label, k, isCost, strong) {
      var plan = planMonth(M.key, k), r = M.real[k];
      var diff = plan != null && r ? r.v - plan : null;
      var bad = diff != null && (isCost ? diff > 0 : diff < 0);
      // Con el mes a medias una resta engaña (todo sale «por debajo»): se enseña cuánto del mes se lleva.
      var cmp = diff == null ? '—' : M.current ? pct(r.v, plan) : (diff > 0 ? '+' : '') + eur(diff);
      return '<tr' + (strong ? ' class="bp-strong"' : '') + '><th scope="row">' + label + '</th><td>' + (plan == null ? '—' : eur(plan)) + '</td><td>' + (r ? eur(r.v) : '<span class="bp-muted">sin apuntar</span>') + '</td>' +
        '<td class="' + (diff == null || M.current ? '' : bad ? 'bp-neg' : 'bp-pos') + '">' + cmp + '</td><td class="bp-src">' + (r ? esc(r.src) : '') + '</td></tr>';
    }
    var planRev = planMonth(M.key, 'rev');
    var planE = planRev == null ? null : planRev - planMonth(M.key, 'cogs') - planMonth(M.key, 'staff') - planMonth(M.key, 'fixed');
    var h = '<div class="bp-scroll"><table class="bp-table"><thead><tr><th></th><th scope="col">Plan del mes</th><th scope="col">Real' + (M.current ? ' hasta hoy' : '') + '</th><th scope="col">' + (M.current ? 'Llevas' : 'Diferencia') + '</th><th scope="col">De dónde sale</th></tr></thead><tbody>' +
      row('Comida y brunch', 'rev_brunch') + row('Cenas y copas', 'rev_cenas') + row('Delivery', 'rev_delivery') + row('Entradas y app', 'rev_extra') +
      '<tr class="bp-strong"><th scope="row">Ventas</th><td>' + (planRev == null ? '—' : eur(planRev)) + '</td><td>' + eur(M.rev) + '</td><td class="' + (planRev == null || M.current ? '' : M.rev < planRev ? 'bp-neg' : 'bp-pos') + '">' + (planRev == null ? '—' : M.current ? pct(M.rev, planRev) : (M.rev > planRev ? '+' : '') + eur(M.rev - planRev)) + '</td><td class="bp-src">sin IVA</td></tr>' +
      COST_KEYS.map(function (k) { return row(k[1], k[0], true); }).join('') +
      '<tr class="bp-strong"><th scope="row">EBITDA</th><td>' + (planE == null ? '—' : eur(planE)) + '</td><td class="' + (M.ebitda < 0 ? 'bp-neg' : '') + '">' + eur(M.ebitda) + '</td><td>—</td><td class="bp-src">estimado: lo sin apuntar se toma del plan y la mercancía a su porcentaje</td></tr>' +
      '</tbody></table></div>';
    if (M.current) h += '<p class="bp-note">Mes sin cerrar: el plan es el mes completo y lo real llega solo hasta hoy.</p>';
    return h;
  }

  function team(b) {
    var S = b.S;
    var hist = D.staff_months.slice().reverse().map(function (m) {
      return '<tr><th scope="row">' + monthLabel(m.month) + '</th><td>' + m.n + '</td><td>' + eur(m.accrued_cents) + '</td><td>' + (m.payroll_cents == null ? '<span class="bp-muted">sin importar</span>' : eur(m.payroll_cents) + ' <span class="bp-muted">(' + m.payroll_n + ')</span>') + '</td></tr>';
    }).join('');
    var before = D.staff_months.filter(function (m) { return m.month < OPENING.slice(0, 8) + '01'; });
    return '<section class="bp-card"><h3>Personal</h3><div class="bp-cols"><div class="bp-scroll"><table class="bp-table"><thead><tr><th scope="col">Área</th><th scope="col">Personas</th><th scope="col">Bruto al año</th><th scope="col">Coste empresa</th></tr></thead><tbody>' +
      D.staff.map(function (s) { return '<tr><th scope="row">' + esc(AREAS[s.area] || s.area) + '</th><td>' + s.n + '</td><td>' + eur(s.gross_cents) + '</td><td>' + eur(s.cost_cents) + '</td></tr>'; }).join('') +
      '<tr class="bp-strong"><th scope="row">Total</th><td>' + b.people + '</td><td>' + eur(sum(D.staff, function (s) { return s.gross_cents; })) + '</td><td>' + eur(b.staffYear) + '</td></tr>' +
      (S ? '<tr><th scope="row">Plan ' + steady() + '</th><td>—</td><td>' + eur(S.sal) + '</td><td>' + eur(S.staff) + '</td></tr>' : '') +
      '</tbody></table></div><div class="bp-scroll"><table class="bp-table"><thead><tr><th scope="col">Mes</th><th scope="col">Personas</th><th scope="col">Según fichas</th><th scope="col">Nóminas</th></tr></thead><tbody>' + hist + '</tbody></table></div></div>' +
      (before.length ? '<p class="bp-note">Antes del mes de apertura: ' + eur(sum(before, function (m) { return m.payroll_cents != null ? m.payroll_cents : m.accrued_cents; })) + ' de personal.</p>' : '') + '</section>';
  }

  function demand() {
    var days = {};
    D.sales.forEach(function (s) { if (s.day >= OPENING) days[s.day] = 1; });
    D.bookings.forEach(function (x) { if (x.day >= OPENING) days[x.day] = 1; });
    var rows = Object.keys(days).sort().reverse().slice(0, 31).map(function (d) {
      var s = find(D.sales, function (x) { return x.day === d; }), k = find(D.bookings, function (x) { return x.day === d; }), v = s ? daySales(s) : null;
      return '<tr><th scope="row">' + dayLabel(d) + '</th><td>' + (s ? eur(v) : '<span class="bp-muted">sin apuntar</span>') + '</td><td>' + (s ? pct(v, planDay(d)) : '—') + '</td><td>' + (s && s.tickets != null ? s.tickets : '—') + '</td><td>' + (k ? k.pax : 0) + '</td><td>' + (s && k && +k.pax ? eur(v / k.pax) : '—') + '</td><td>' + (k ? k.cancelled : 0) + '</td><td>' + (k ? k.noshow : 0) + '</td></tr>' +
        (s && s.note ? '<tr class="bp-sub"><td colspan="8">' + esc(s.note) + '</td></tr>' : '');
    }).join('');
    return '<section class="bp-card"><h3>Día a día</h3><div class="bp-scroll"><table class="bp-table"><thead><tr><th scope="col">Día</th><th scope="col">Ventas</th><th scope="col">% plan</th><th scope="col">Tickets</th><th scope="col">Comensales con reserva</th><th scope="col">Venta por comensal</th><th scope="col">Canceladas</th><th scope="col">No vinieron</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="8">Sin datos todavía.</td></tr>') + '</tbody></table></div></section>';
  }

  function purchases() {
    var rows = D.purchases.slice().reverse().map(function (p) {
      var c = find(D.cogs, function (x) { return x.month === p.month; });
      return '<tr><th scope="row">' + monthLabel(p.month) + '</th><td>' + eur(p.received_cents) + '</td><td>' + eur(p.pending_cents) + '</td><td>' + eur(p.invoiced_cents) + '</td><td>' + (c ? eur(c.cents) : '—') + '</td></tr>';
    }).join('');
    var pend = D.pending || {};
    return '<section class="bp-card"><h3>Compras y mercancía</h3><div class="bp-scroll"><table class="bp-table"><thead><tr><th scope="col">Mes</th><th scope="col">Pedidos recibidos</th><th scope="col">Pedidos por llegar</th><th scope="col">Facturas (sin IVA)</th><th scope="col">Consumido (teórico)</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="5">Sin compras todavía.</td></tr>') + '</tbody></table></div>' +
      (+pend.units ? '<p class="bp-note">' + num(pend.units) + ' de ' + num(pend.total) + ' unidades vendidas no tienen escandallo: el consumo real es mayor que el que se ve.</p>' : '') + '</section>';
  }

  function notes() {
    return '<section class="bp-card bp-notes"><h3>Pendiente</h3><ul>' +
      D.notes.map(function (n) {
        var late = n.due && n.due < D.today;
        return '<li><span>' + esc(n.body) + (n.due ? ' <em class="' + (late ? 'bp-neg' : 'bp-muted') + '">' + (late ? '⚠ venció el ' : 'antes del ') + dayLabel(n.due) + '</em>' : '') + '</span><button type="button" class="ad-btn is-small is-ghost" data-done="' + n.id + '">Hecho</button></li>';
      }).join('') + (D.notes.length ? '' : '<li><span class="bp-muted">Nada pendiente.</span></li>') +
      '</ul><form id="bpNote" class="bp-form"><label>Apuntar otra cosa<input name="body" required maxlength="200"></label><label>Para cuándo<input type="date" name="due"></label><button class="ad-btn is-small" type="submit">Añadir</button></form></section>';
  }

  function forms() {
    return '<section class="bp-card"><h3>Apuntar ventas de un día</h3><form id="bpSale" class="bp-form">' +
      '<label>Día<input type="date" name="day" required max="' + D.today + '" value="' + D.today + '"></label>' +
      '<label>Comida y brunch (€)<input name="lunch" inputmode="decimal"></label><label>Cenas y copas (€)<input name="dinner" inputmode="decimal"></label>' +
      '<label>Delivery (€)<input name="delivery" inputmode="decimal"></label><label>Tickets<input name="tickets" inputmode="numeric"></label>' +
      '<label class="bp-wide">Nota<input name="note" maxlength="200"></label>' +
      '<label class="ad-check bp-wide"><input type="checkbox" name="vat" checked> Los importes llevan el IVA (10 %), como salen en la caja</label>' +
      '<button class="ad-btn is-small" type="submit">Guardar el día</button></form></section>' +
      '<section class="bp-card"><h3>Apuntar un gasto del mes</h3><form id="bpCost" class="bp-form">' +
      '<label>Mes<input type="month" name="month" required value="' + D.today.slice(0, 7) + '"></label>' +
      '<label>Concepto<select name="key">' + COST_KEYS.map(function (k) { return '<option value="' + k[0] + '">' + k[1] + '</option>'; }).join('') + '</select></label>' +
      '<label>Total del mes sin IVA (€)<input name="eur" inputmode="decimal" required></label><label class="bp-wide">Nota<input name="note" maxlength="200"></label>' +
      '<button class="ad-btn is-small" type="submit">Guardar el gasto</button></form><p class="bp-note">Es el total del mes para ese concepto: si lo vuelves a guardar, sustituye al anterior.</p></section>';
  }

  // ─── Pintar y guardar ───────────────────────────────────────────────
  function render() {
    var b = base();
    if (!month) month = D.today.slice(0, 7);
    root.innerHTML = '<div class="bp"><header class="bp-head"><h2>Dirección</h2><p>Lo real frente al plan de negocio. Todo sin IVA. Solo lo ve el nivel Admin.</p></header>' +
      tiles(b) + cash(b) + notes() +
      '<section class="bp-card"><h3>Ventas por día</h3><div id="bpChart" class="bp-chart"></div></section>' +
      scenarios(b) +
      '<section class="bp-card"><h3>Mes a mes</h3><label class="bp-select">Mes <select id="bpMonth">' + months().map(function (m) { return '<option value="' + m + '"' + (m === month ? ' selected' : '') + '>' + monthLabel(m) + '</option>'; }).join('') + '</select></label><div id="bpMonthBox">' + monthTable() + '</div></section>' +
      team(b) + demand() + purchases() + forms() + '</div>';
    drawChart(b);
    wire();
  }

  function cents(v, vat) {
    var t = String(v || '').trim().replace(/\s|€/g, '');
    if (t.indexOf(',') !== -1) t = t.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    if (t === '') return 0;
    var n = Number(t); if (!isFinite(n) || n < 0) return null;
    return Math.round(n * 100 / (vat ? 1.1 : 1));
  }
  function save(path, opt, ok) {
    if (busy) return; busy = true;
    A.api(path, opt).then(function () { A.flash(ok, 'ok'); return load(); })
      .catch(function (e) { A.flash('No se ha podido guardar: ' + e.message, 'error'); })
      .then(function () { busy = false; });
  }
  function wire() {
    var sel = root.querySelector('#bpMonth');
    sel.addEventListener('change', function () { month = sel.value; root.querySelector('#bpMonthBox').innerHTML = monthTable(); });
    root.querySelectorAll('[data-done]').forEach(function (btn) {
      btn.addEventListener('click', function () { save('bp_notes?id=eq.' + btn.dataset.done, { method: 'PATCH', body: { done_at: new Date().toISOString() }, prefer: 'return=minimal' }, 'Hecho.'); });
    });
    root.querySelector('#bpNote').addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target.elements;
      save('bp_notes', { method: 'POST', body: { body: f.body.value.trim(), due: f.due.value || null }, prefer: 'return=minimal' }, 'Apuntado.');
    });
    root.querySelectorAll('[data-paid]').forEach(function (btn) {
      btn.addEventListener('click', function () { save('bp_payments?id=eq.' + btn.dataset.paid, { method: 'PATCH', body: { paid_at: new Date().toISOString() }, prefer: 'return=minimal' }, 'Pagado. Actualiza también el saldo de la cuenta.'); });
    });
    root.querySelector('#bpPay').addEventListener('submit', function (e) {
      e.preventDefault(); var g = e.target.elements, c = cents(g.eur.value, false);
      if (c === null) { A.flash('Revisa el importe: solo números.', 'error'); return; }
      save('bp_payments', { method: 'POST', body: { due: g.due.value, body: g.body.value.trim(), cents: c }, prefer: 'return=minimal' }, 'Pago apuntado.');
    });
    root.querySelector('#bpAcc').addEventListener('submit', function (e) {
      e.preventDefault(); var g = e.target.elements, c = cents(g.eur.value, false);
      if (c === null || !g.name.value) { A.flash('Revisa el saldo: solo números.', 'error'); return; }
      save('bp_accounts?name=eq.' + encodeURIComponent(g.name.value), { method: 'PATCH', body: { cents: c, as_of: D.today }, prefer: 'return=minimal' }, 'Saldo actualizado.');
    });
    var sale = root.querySelector('#bpSale'), f = sale.elements;
    function prefill() {
      var s = find(D.sales, function (x) { return x.day === f.day.value; });
      [['lunch', 'lunch_cents'], ['dinner', 'dinner_cents'], ['delivery', 'delivery_cents']].forEach(function (k) { f[k[0]].value = s ? (s[k[1]] / 100).toFixed(2).replace('.', ',') : ''; });
      f.tickets.value = s && s.tickets != null ? s.tickets : ''; f.note.value = s ? s.note : '';
      f.vat.checked = !s;          // lo guardado ya está sin IVA
    }
    f.day.addEventListener('change', prefill); prefill();
    sale.addEventListener('submit', function (e) {
      e.preventDefault();
      var l = cents(f.lunch.value, f.vat.checked), d = cents(f.dinner.value, f.vat.checked), v = cents(f.delivery.value, f.vat.checked);
      var t = f.tickets.value.trim();
      if (l === null || d === null || v === null || (t && !/^\d+$/.test(t))) { A.flash('Revisa los importes: solo números.', 'error'); return; }
      save('bp_sales_day?on_conflict=day', { method: 'POST', body: { day: f.day.value, lunch_cents: l, dinner_cents: d, delivery_cents: v, tickets: t ? +t : null, note: f.note.value.trim(), updated_at: new Date().toISOString() }, prefer: 'resolution=merge-duplicates,return=minimal' }, 'Ventas guardadas.');
    });
    root.querySelector('#bpCost').addEventListener('submit', function (e) {
      e.preventDefault(); var g = e.target.elements, c = cents(g.eur.value, false);
      if (c === null) { A.flash('Revisa el importe: solo números.', 'error'); return; }
      month = g.month.value;
      save('bp_cost_month?on_conflict=month,key', { method: 'POST', body: { month: g.month.value + '-01', key: g.key.value, cents: c, note: g.note.value.trim() }, prefer: 'resolution=merge-duplicates,return=minimal' }, 'Gasto guardado.');
    });
  }

  function load() {
    return A.api('rpc/bp_summary', { method: 'POST', body: {} }).then(function (d) { D = d; render(); }).catch(function (e) {
      root.innerHTML = '<p class="bp-empty">No se puede cargar Dirección: ' + esc(e.message) + '</p>';
    });
  }
  var rz;
  window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { if (D && !root.hidden) drawChart(base()); }, 150); });
  A.openBp = function () { if (!D) root.innerHTML = '<p class="bp-empty">Cargando…</p>'; return load(); };
})();
