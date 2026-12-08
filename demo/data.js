/* DEMO · datos inventados (ni una persona, empresa ni precio es real). Se generan al abrir la página, relativos al día de hoy. */
(function () {
  'use strict';
  var H = window.ROCE_DEMO, DB = H.DB, rnd = H.rnd, today = H.today, addDays = H.addDays, iso = H.iso, isodow = H.isodow, round = H.round, ins = H.insertRow;
  var T = today();
  function put(t, rows) { DB[t] = rows; return rows; }

  // ══════════ TRASTIENDA ══════════
  var SUP = [
    // nombre, email, contacto, días de pedido, hora límite (min), plazo (días), reparte, pago (días), mínimo (cént.)
    ['Distribuciones Turia', 'pedidos@turia-bebidas.example', 'Andrés', [1, 2, 3, 4, 5], 1020, 1, [2, 3, 4, 5, 6], 30, 15000],
    ['Lácteos La Huerta', 'comercial@lahuerta.example', 'Rosa', [1, 2, 3, 4, 5, 6], 1140, 1, [1, 2, 3, 4, 5, 6], 15, 6000],
    ['Frutas Hermanos Ribera', 'pedidos@frutasribera.example', 'Manolo', [1, 2, 3, 4, 5, 6], 840, 1, [1, 2, 3, 4, 5, 6], 0, 4000],
    ['Café Mar Tostadores', 'tienda@cafemar.example', 'Beatriz', [1, 2, 3, 4, 5], 1020, 2, [2, 3, 4, 5], 30, 10000],
    ['Obrador Sol', 'obrador@obradorsol.example', 'Tomás', [1, 2, 3, 4, 5, 6, 7], 1260, 1, [1, 2, 3, 4, 5, 6, 7], 7, 3000],
    ['Carnes y Embutidos Cabanyal', 'pedidos@cabanyal-carnes.example', 'Sonia', [1, 2, 3, 4, 5], 1020, 1, [1, 2, 3, 4, 5, 6], 15, 8000],
    ['Despensa Mediterránea', 'ventas@despensamed.example', 'Víctor', [1, 2, 3, 4], 960, 2, [2, 3, 4, 5], 60, 12000],
    ['Pescados Albufera', 'lonja@pescadosalbufera.example', 'Nuria', [1, 2, 3, 4, 5], 900, 1, [2, 3, 4, 5, 6], 0, 5000],
    ['Vinos del Túria', 'pedidos@vinosturia.example', 'Gonzalo', [1, 2, 3, 4, 5], 1020, 3, [2, 3, 4, 5], 30, 20000]
  ];
  var sup = put('stock_suppliers', SUP.map(function (s) {
    return { id: H.uuid(), name: s[0], email: s[1], phone: '96 000 00 0' + Math.floor(rnd() * 90 + 10), contact: s[2], order_days: s[3], cutoff_min: s[4], lead_days: s[5], delivery_days: s[6], closed_dates: [], payment_days: s[7], min_order_cents: s[8], fill_sum: round(8 + rnd() * 2, 2), fill_n: 10, notes: '', active: true, demo: false, bank_alias: s[0].split(' ')[0].toUpperCase(), created_at: iso(addDays(T, -120)) };
  }));

  // nombre, familia, unidad, ubicación, seguridad, vida útil (días), consumo diario, ofertas [proveedor, formato, uds por envase, precio envase (cént.), mínimo]
  var IT = [
    ['Café en grano', 'Cafés y tés', 'kg', 'almacen', 4, 120, 2.2, [[3, 'bolsa 1 kg', 1, 1650, 1], [3, 'saco 5 kg', 5, 7600, 1]]],
    ['Café descafeinado', 'Cafés y tés', 'kg', 'almacen', 1, 120, 0.3, [[3, 'bolsa 1 kg', 1, 1750, 1]]],
    ['Matcha', 'Cafés y tés', 'kg', 'almacen', 0.2, 180, 0.05, [[6, 'bote 250 g', 0.25, 1450, 1]]],
    ['Chocolate en polvo', 'Cafés y tés', 'kg', 'almacen', 0.5, 240, 0.3, [[6, 'bote 1 kg', 1, 980, 1]]],
    ['Leche entera', 'Lácteos', 'l', 'camara', 12, 7, 14, [[1, 'caja 6 l', 6, 690, 1], [0, 'caja 6 l', 6, 780, 1]]],
    ['Leche de avena', 'Lácteos', 'l', 'almacen', 6, 180, 4, [[1, 'caja 6 l', 6, 1080, 1], [6, 'caja 6 l', 6, 1140, 1]]],
    ['Nata para montar', 'Lácteos', 'l', 'camara', 2, 10, 0.8, [[1, 'brik 1 l', 1, 420, 2]]],
    ['Mantequilla', 'Lácteos', 'kg', 'camara', 2, 30, 1.2, [[1, 'bloque 1 kg', 1, 980, 1]]],
    ['Queso crema', 'Lácteos', 'kg', 'camara', 1.5, 21, 0.9, [[1, 'tarrina 1,5 kg', 1.5, 1290, 1]]],
    ['Yogur griego', 'Lácteos', 'kg', 'camara', 3, 14, 2.4, [[1, 'cubo 5 kg', 5, 1450, 1]]],
    ['Huevos', 'Lácteos', 'ud', 'camara', 120, 21, 95, [[2, 'caja 180 ud', 180, 3150, 1], [6, 'caja 30 ud', 30, 600, 2]]],
    ['Aguacate', 'Frutas y verduras', 'kg', 'camara', 4, 5, 3.4, [[2, 'caja 4 kg', 4, 2600, 1]]],
    ['Tomate', 'Frutas y verduras', 'kg', 'camara', 3, 5, 2, [[2, 'caja 6 kg', 6, 1500, 1]]],
    ['Naranjas para zumo', 'Frutas y verduras', 'kg', 'camara', 15, 7, 19, [[2, 'saco 15 kg', 15, 1800, 1]]],
    ['Plátano', 'Frutas y verduras', 'kg', 'cocina', 2, 5, 1.3, [[2, 'caja 10 kg', 10, 1600, 1]]],
    ['Frutos rojos', 'Frutas y verduras', 'kg', 'camara', 1, 4, 0.9, [[2, 'bandeja 1 kg', 1, 1390, 2]]],
    ['Lechuga', 'Frutas y verduras', 'ud', 'camara', 4, 5, 3.5, [[2, 'caja 12 ud', 12, 1500, 1]]],
    ['Limones', 'Frutas y verduras', 'kg', 'camara', 2, 10, 1.1, [[2, 'caja 5 kg', 5, 1100, 1]]],
    ['Salmón ahumado', 'Carnes y pescados', 'kg', 'camara', 1, 20, 0.9, [[7, 'paquete 1 kg', 1, 3400, 1]]],
    ['Jamón ibérico loncheado', 'Carnes y pescados', 'kg', 'camara', 0.5, 30, 0.6, [[5, 'paquete 500 g', 0.5, 2400, 2]]],
    ['Bacon', 'Carnes y pescados', 'kg', 'camara', 1, 30, 0.7, [[5, 'bandeja 1 kg', 1, 1250, 1]]],
    ['Pechuga de pollo', 'Carnes y pescados', 'kg', 'camara', 2, 4, 1.1, [[5, 'caja 5 kg', 5, 3250, 1]]],
    ['Hamburguesa de ternera', 'Carnes y pescados', 'ud', 'camara', 12, 7, 9, [[5, 'caja 40 ud', 40, 5600, 1]]],
    ['Pan de masa madre', 'Panadería y bollería', 'ud', 'cocina', 6, 2, 5.5, [[4, 'caja 10 ud', 10, 1900, 1]]],
    ['Croissant', 'Panadería y bollería', 'ud', 'cocina', 20, 2, 26, [[4, 'caja 24 ud', 24, 2640, 1]]],
    ['Pan brioche', 'Panadería y bollería', 'ud', 'cocina', 12, 3, 30, [[4, 'bolsa 12 ud', 12, 1500, 1]]],
    ['Harina de trigo', 'Despensa', 'kg', 'almacen', 10, 180, 2.4, [[6, 'saco 25 kg', 25, 2100, 1]]],
    ['Azúcar', 'Despensa', 'kg', 'almacen', 5, 365, 1.6, [[6, 'saco 10 kg', 10, 1250, 1]]],
    ['Aceite de oliva virgen extra', 'Despensa', 'l', 'almacen', 5, 365, 1.5, [[6, 'garrafa 5 l', 5, 4400, 1]]],
    ['Sirope de arce', 'Despensa', 'l', 'almacen', 0.5, 365, 0.4, [[6, 'botella 1 l', 1, 1450, 1]]],
    ['Granola', 'Despensa', 'kg', 'almacen', 1, 120, 0.7, [[6, 'saco 5 kg', 5, 2200, 1]]],
    ['Agua mineral 50 cl', 'Bebidas', 'ud', 'almacen', 48, 365, 32, [[0, 'pack 24 ud', 24, 1100, 1]]],
    ['Refresco de cola', 'Bebidas', 'ud', 'barra', 24, 270, 12, [[0, 'caja 24 ud', 24, 1680, 1]]],
    ['Tónica', 'Bebidas', 'ud', 'barra', 24, 270, 10, [[0, 'caja 24 ud', 24, 1920, 1]]],
    ['Cerveza 33 cl', 'Bebidas', 'ud', 'barra', 48, 270, 38, [[0, 'caja 24 ud', 24, 2160, 1]]],
    ['Cerveza sin alcohol 33 cl', 'Bebidas', 'ud', 'barra', 24, 270, 8, [[0, 'caja 24 ud', 24, 2280, 1]]],
    ['Vino blanco verdejo (botella)', 'Vinos y licores', 'ud', 'barra', 12, 365, 4.2, [[8, 'caja 6 botellas', 6, 2700, 1]]],
    ['Vino tinto crianza (botella)', 'Vinos y licores', 'ud', 'barra', 12, 365, 3, [[8, 'caja 6 botellas', 6, 3300, 1]]],
    ['Cava brut (botella)', 'Vinos y licores', 'ud', 'barra', 6, 365, 2, [[8, 'caja 6 botellas', 6, 3000, 1]]],
    ['Vermut rojo', 'Vinos y licores', 'l', 'barra', 6, 365, 1.4, [[8, 'caja 6 l', 6, 2800, 1]]],
    ['Ginebra', 'Vinos y licores', 'l', 'barra', 3, 365, 0.6, [[8, 'caja 6 botellas 70 cl', 4.2, 7800, 1]]]
  ];
  var items = put('stock_items', IT.map(function (x) {
    return { id: H.uuid(), name: x[0], category: x[1], unit: x[2], location: x[3], stock: 0, safety: x[4], shelf_life_days: x[5], daily_use: x[6], dow: [1, 1, 1, 1, 1.1, 1.5, 1.5], cost: 0, yurest_id: null, active: true, demo: false, season: null, ai_dow: null, ai_note: '', ai_at: null, shelf_ai: false, alt_unit: null, alt_factor: null, created_at: iso(addDays(T, -120)) };
  }));
  var itemByName = {}; items.forEach(function (i) { itemByName[i.name] = i; });
  put('stock_offers', []); put('stock_price_log', []);
  IT.forEach(function (x, n) {
    x[7].forEach(function (o, k) {
      var of = { id: H.uuid(), item_id: items[n].id, supplier_id: sup[o[0]].id, format: o[1], pack_qty: o[2], price_cents: o[3], min_packs: o[4], active: true, supplier_ref: 'REF-' + (100 + n) + (k ? 'B' : ''), rrp_cents: null };
      DB.stock_offers.push(of);
      // histórico de tarifas: antes y ahora (algunas subidas para enseñar los avisos)
      var rise = (n % 7 === 3 || n % 11 === 5) ? 0.82 + rnd() * 0.06 : 0.97 + rnd() * 0.05;
      DB.stock_price_log.push({ id: H.uuid(), item_id: of.item_id, offer_id: of.id, supplier_id: of.supplier_id, unit_cost: round(o[3] / 100 / o[2] * rise, 4), pack_cents: Math.round(o[3] * rise), source: 'inicial', noted_at: iso(addDays(T, -95)) });
      DB.stock_price_log.push({ id: H.uuid(), item_id: of.item_id, offer_id: of.id, supplier_id: of.supplier_id, unit_cost: round(o[3] / 100 / o[2], 4), pack_cents: o[3], source: 'cambio', noted_at: iso(addDays(T, -20 - Math.floor(rnd() * 25))) });
    });
    var best = Math.min.apply(null, x[7].map(function (o) { return o[3] / 100 / o[2]; }));
    items[n].cost = round(best, 4);
  });

  // Carta de Ágora (inventada) y escandallos
  var AGF = [[1, 'BRUNCH'], [2, 'BOLLERÍA'], [3, 'CAFÉS'], [4, 'ZUMOS'], [5, 'CERVEZAS'], [6, 'VINOS'], [7, 'VERMUTS'], [8, 'COCKTAILS'], [9, 'POSTRES'], [10, 'REFRESCOS Y AGUAS']];
  put('stock_agora_families', AGF.map(function (f) { return { id: f[0], name: f[1], synced_at: iso(T, 8) }; }));
  // nombre, familia, precio IVA incl. (cént.), IVA, ventas/día, [[ingrediente, cantidad por ración]]
  var RC = [
    ['Tostada de aguacate y huevo', 1, 1250, 10, 24, [['Pan de masa madre', 0.2], ['Aguacate', 0.12], ['Huevos', 1], ['Tomate', 0.05], ['Aceite de oliva virgen extra', 0.01]]],
    ['Huevos benedictinos con salmón', 1, 1490, 10, 12, [['Pan brioche', 1], ['Huevos', 2], ['Salmón ahumado', 0.06], ['Mantequilla', 0.03], ['Limones', 0.01]]],
    ['Bowl de yogur y granola', 1, 990, 10, 14, [['Yogur griego', 0.2], ['Granola', 0.05], ['Frutos rojos', 0.06], ['Plátano', 0.05], ['Sirope de arce', 0.01]]],
    ['Croissant de jamón y queso', 2, 790, 10, 18, [['Croissant', 1], ['Jamón ibérico loncheado', 0.04], ['Queso crema', 0.03]]],
    ['Pancakes con frutos rojos', 1, 1150, 10, 11, [['Harina de trigo', 0.1], ['Huevos', 1], ['Leche entera', 0.12], ['Mantequilla', 0.02], ['Frutos rojos', 0.06], ['Sirope de arce', 0.03], ['Azúcar', 0.02]]],
    ['Sándwich club', 1, 1350, 10, 10, [['Pan brioche', 2], ['Pechuga de pollo', 0.1], ['Bacon', 0.04], ['Lechuga', 0.08], ['Tomate', 0.06], ['Huevos', 1]]],
    ['Hamburguesa brunch', 1, 1550, 10, 9, [['Hamburguesa de ternera', 1], ['Pan brioche', 1], ['Queso crema', 0.02], ['Tomate', 0.05], ['Lechuga', 0.04], ['Bacon', 0.03]]],
    ['Tarta de zanahoria (ración)', 9, 480, 10, 12, [['Harina de trigo', 0.04], ['Azúcar', 0.04], ['Huevos', 0.5], ['Mantequilla', 0.02], ['Queso crema', 0.04]]],
    ['Café con leche', 3, 240, 10, 70, [['Café en grano', 0.009], ['Leche entera', 0.15]]],
    ['Cappuccino', 3, 270, 10, 38, [['Café en grano', 0.009], ['Leche entera', 0.12]]],
    ['Café solo', 3, 180, 10, 30, [['Café en grano', 0.008]]],
    ['Latte de avena', 3, 320, 10, 12, [['Café en grano', 0.009], ['Leche de avena', 0.2]]],
    ['Zumo de naranja natural', 4, 380, 10, 34, [['Naranjas para zumo', 0.55]]],
    ['Cerveza 33 cl', 5, 330, 21, 36, [['Cerveza 33 cl', 1]]],
    ['Copa de vino blanco', 6, 420, 21, 14, [['Vino blanco verdejo (botella)', 0.2]]],
    ['Vermut con soda', 7, 450, 21, 16, [['Vermut rojo', 0.07]]],
    ['Gin-tonic', 8, 950, 21, 10, [['Ginebra', 0.05], ['Tónica', 1], ['Limones', 0.01]]],
    ['Mimosa', 8, 650, 21, 8, [['Cava brut (botella)', 0.2], ['Naranjas para zumo', 0.2]]]
  ];
  // Productos de Ágora: los que tienen escandallo y otros sin enlazar (para enseñar lo pendiente)
  var EXTRA = [['Tostada de salmón', 1, 1390, 10], ['Gazpacho', 1, 690, 10], ['Cheesecake', 9, 520, 10], ['Café bombón', 3, 260, 10], ['Agua mineral 50 cl', 10, 200, 10], ['Refresco', 10, 280, 10], ['Spritz', 8, 890, 21], ['Copa de vino tinto', 6, 420, 21]];
  var agp = [], pid = 100;
  var recipes = put('stock_recipes', []), lines = put('stock_recipe_lines', []);
  RC.forEach(function (r) {
    var p = { id: pid++, name: r[0], family_id: r[1], price_cents: r[2], vat_rate: r[3], formats: [], active: true, synced_at: iso(T, 8) }; agp.push(p);
    var rec = { id: H.uuid(), name: r[0], agora_id: String(p.id), agora_format: '', price_cents: r[2], active: true, demo: false, created_at: iso(addDays(T, -100)) };
    recipes.push(rec);
    r[5].forEach(function (l) { lines.push({ id: H.uuid(), recipe_id: rec.id, item_id: itemByName[l[0]].id, qty: l[1] }); });
  });
  EXTRA.forEach(function (e) { agp.push({ id: pid++, name: e[0], family_id: e[1], price_cents: e[2], vat_rate: e[3], formats: [], active: true, synced_at: iso(T, 8) }); });
  put('stock_agora_products', agp);

  // Ventas y consumo de las últimas 5 semanas (con altibajos por día de la semana)
  put('stock_sales', []); put('stock_movements', []);
  var DOWF = [0.8, 0.85, 0.9, 0.95, 1.1, 1.45, 1.4];
  for (var back = 35; back >= 1; back--) {
    var day = addDays(T, -back), w = isodow(day);
    RC.forEach(function (r, ri) {
      var q = Math.max(0, Math.round(r[4] * DOWF[w - 1] * (0.82 + rnd() * 0.36)));
      if (!q) return;
      var rec = recipes[ri], sale = ins('stock_sales', { recipe_id: rec.id, qty: q, day: day, created_at: iso(day, 21) });
      r[5].forEach(function (l) { ins('stock_movements', { item_id: itemByName[l[0]].id, kind: 'consumo', qty: -round(l[1] * q, 4), ref: 'venta · ' + r[0], sale_id: sale.id, moved_at: iso(day, 12), created_by: '' }); });
    });
  }
  // Recepciones de pedidos de las últimas semanas
  put('stock_orders', []); put('stock_order_lines', []);
  function mkOrder(si, status, ordered, expected, itemNames, extra) {
    var s = sup[si], lines2 = [], total = 0;
    var o = ins('stock_orders', Object.assign({ supplier_id: s.id, status: status, ordered_on: ordered, expected_on: expected, approved_by: H.email, created_at: iso(ordered, 10), note: '' }, extra || {}));
    itemNames.forEach(function (n) {
      var it = itemByName[n[0]], off = DB.stock_offers.filter(function (x) { return x.item_id === it.id && x.supplier_id === s.id; })[0]; if (!off) return;
      var l = ins('stock_order_lines', { order_id: o.id, item_id: it.id, offer_id: off.id, packs: n[1], rec_packs: n[1], pack_qty: off.pack_qty, price_cents: off.price_cents });
      total += n[1] * off.price_cents;
      if (status === 'recibido') { l.received_packs = n[1]; ins('stock_movements', { item_id: it.id, kind: 'entrada', qty: n[1] * off.pack_qty, unit_cost: off.price_cents / 100 / off.pack_qty, ref: 'pedido', order_id: o.id, moved_at: iso(expected, 9), created_by: H.email }); }
    });
    o.total_cents = total;
    return o;
  }
  [[0, [['Cerveza 33 cl', 4], ['Refresco de cola', 1], ['Tónica', 1], ['Agua mineral 50 cl', 4]]], [1, [['Leche entera', 6], ['Mantequilla', 3], ['Yogur griego', 1], ['Queso crema', 2]]], [2, [['Aguacate', 3], ['Tomate', 2], ['Naranjas para zumo', 4], ['Plátano', 1]]], [3, [['Café en grano', 2]]], [4, [['Croissant', 4], ['Pan de masa madre', 3], ['Pan brioche', 4]]], [5, [['Bacon', 2], ['Pechuga de pollo', 1]]]].forEach(function (g) {
    [21, 14, 7].forEach(function (d, k) {
      var s = sup[g[0]], ord = addDays(T, -d - 1), exp = addDays(T, -d), paidOk = s.payment_days <= 15 && k < 2;
      mkOrder(g[0], 'recibido', ord, exp, g[1], { received_at: iso(exp, 9), due_on: addDays(exp, s.payment_days), paid_at: paidOk || (s.payment_days === 0) ? iso(addDays(exp, Math.min(s.payment_days, 3)), 12) : null, order_no: 900 + DB.stock_orders.length, albaran_ref: 'ALB-' + (4000 + DB.stock_orders.length) });
    });
  });
  // Pedidos en curso
  mkOrder(2, 'enviado', addDays(T, -1), addDays(T, 0), [['Aguacate', 3], ['Tomate', 2], ['Limones', 1], ['Frutos rojos', 3]], { sent_at: iso(addDays(T, -1), 16), sent_to: sup[2].email, order_no: 990 });
  mkOrder(0, 'enviado', addDays(T, -1), addDays(T, 1), [['Cerveza 33 cl', 5], ['Tónica', 2], ['Agua mineral 50 cl', 3]], { sent_at: iso(addDays(T, -1), 17), sent_to: sup[0].email, order_no: 991 });
  mkOrder(4, 'aprobado', T, addDays(T, 1), [['Croissant', 4], ['Pan brioche', 3], ['Pan de masa madre', 3]], { order_no: 992 });
  mkOrder(1, 'borrador', T, addDays(T, 1), [['Leche entera', 5], ['Nata para montar', 4]], { order_no: 993 });
  mkOrder(5, 'cancelado', addDays(T, -9), addDays(T, -8), [['Hamburguesa de ternera', 2]], { order_no: 880, note: 'Cancelado: cambio de proveedor' });
  DB.stock_orders.forEach(function (o, i) { o.created_at = iso(o.ordered_on, 10, i % 50); });

  // Mermas (fichas) y un recuento
  put('stock_waste_sheets', []);
  [['caducado', 'Revisión de cámara', 2, [['Aguacate', 0.8], ['Frutos rojos', 0.4], ['Lechuga', 2]]], ['rotura', 'Se cayó una caja', 6, [['Cerveza 33 cl', 6], ['Vino blanco verdejo (botella)', 1]]], ['sobreproduccion', 'Pan del día anterior', 9, [['Pan de masa madre', 2], ['Croissant', 4]]]].forEach(function (w) {
    var sh = ins('stock_waste_sheets', { reason: w[0], note: w[1], created_by: H.email, created_at: iso(addDays(T, -w[2]), 18), notified_at: iso(addDays(T, -w[2]), 18) });
    w[3].forEach(function (l) { ins('stock_movements', { item_id: itemByName[l[0]].id, kind: 'merma', qty: -l[1], sheet_id: sh.id, ref: w[0], note: w[1], moved_at: iso(addDays(T, -w[2]), 18), created_by: H.email, notified_at: iso(addDays(T, -w[2]), 18) }); });
  });
  ins('stock_movements', { item_id: itemByName['Café en grano'].id, kind: 'recuento', qty: -0.6, ref: 'recuento', note: 'Recuento semanal', moved_at: iso(addDays(T, -4), 19), created_by: H.email, notified_at: iso(addDays(T, -4), 19) });
  ins('stock_movements', { item_id: itemByName['Ginebra'].id, kind: 'ajuste', qty: 0.7, ref: 'ajuste', note: 'Botella encontrada en el almacén', moved_at: iso(addDays(T, -2), 19), created_by: H.email, notified_at: iso(addDays(T, -2), 19) });
  // Stock actual: cada producto queda en un nivel creíble (algunos justos, para que salgan pedidos recomendados), con un lote reciente
  items.forEach(function (it, n) {
    var target = round(it.safety * ([0.5, 0.8, 1.2, 1.8, 2.6, 3.5][n % 6]) + it.daily_use * 0.5, 3), before = it.stock;
    var base = { id: H.uuid(), item_id: it.id, kind: 'entrada', qty: round(-before, 4), unit_cost: null, extra: false, ref: 'inventario inicial', note: 'Existencias iniciales', order_id: null, sale_id: null, sheet_id: null, moved_at: iso(addDays(T, -36), 9), created_by: H.email, notified_at: iso(addDays(T, -36), 9), expires_on: null };
    var fresh = { id: H.uuid(), item_id: it.id, kind: 'entrada', qty: target, unit_cost: it.cost, extra: false, ref: 'inventario inicial', note: 'Existencias iniciales', order_id: null, sale_id: null, sheet_id: null, moved_at: iso(addDays(T, -1), 9), created_by: H.email, notified_at: iso(addDays(T, -1), 9), expires_on: addDays(T, n % 7 === 0 ? 1 : 4 + (n % 9)) };
    DB.stock_movements.push(base, fresh); it.stock = target;
  });
  // Lotes con caducidad próxima en las entradas más recientes
  DB.stock_movements.filter(function (m) { return m.kind === 'entrada' && m.order_id; }).forEach(function (m, i) { if (!m.expires_on) { var it = items.filter(function (x) { return x.id === m.item_id; })[0]; if (it && it.shelf_life_days) m.expires_on = addDays(m.moved_at.slice(0, 10), it.shelf_life_days); } });

  // Calendario de demanda y cierres
  put('stock_uplifts', [
    { id: H.uuid(), name: 'Puente de la Constitución', scope: 'all', family: '', item_id: null, starts_on: addDays(T, -4), ends_on: addDays(T, 1), pct: 20, active: true, source: '', note: '', created_at: iso(addDays(T, -20)) },
    { id: H.uuid(), name: 'Navidad: vinos y espumosos', scope: 'family', family: 'Vinos y licores', item_id: null, starts_on: '2026-12-20', ends_on: '2027-01-06', pct: 60, active: true, source: 'ia', note: 'Comidas y cenas de empresa y familiares', created_at: iso(addDays(T, -10)) },
    { id: H.uuid(), name: 'Fallas', scope: 'family', family: 'Bebidas', item_id: null, starts_on: '2027-03-15', ends_on: '2027-03-19', pct: 40, active: true, source: 'ia', note: 'Mucha afluencia en la ciudad', created_at: iso(addDays(T, -10)) },
    { id: H.uuid(), name: 'Cierre por vacaciones del local', scope: 'all', family: '', item_id: null, starts_on: '2027-01-11', ends_on: '2027-01-13', pct: -70, active: true, source: '', note: '', created_at: iso(addDays(T, -5)) }
  ]);
  put('stock_closures', [
    { id: H.uuid(), supplier_id: null, starts_on: '2026-12-25', ends_on: '2026-12-25', reason: 'Navidad', created_at: iso(addDays(T, -30)) },
    { id: H.uuid(), supplier_id: null, starts_on: '2027-01-01', ends_on: '2027-01-01', reason: 'Año Nuevo', created_at: iso(addDays(T, -30)) },
    { id: H.uuid(), supplier_id: null, starts_on: '2027-01-06', ends_on: '2027-01-06', reason: 'Reyes', created_at: iso(addDays(T, -30)) },
    { id: H.uuid(), supplier_id: sup[4].id, starts_on: '2027-01-10', ends_on: '2027-01-17', reason: 'Vacaciones del obrador', created_at: iso(addDays(T, -12)) }
  ]);
  put('stock_settings', [
    { key: 'target_margin', value: 70 }, { key: 'margin_targets', value: { BRUNCH: 72, 'BOLLERÍA': 68, 'CAFÉS': 82, ZUMOS: 75, CERVEZAS: 65, VINOS: 70, VERMUTS: 68, COCKTAILS: 78, POSTRES: 74 } },
    { key: 'sales_daily_cents', value: 380000 }, { key: 'vat_est_pct', value: 12 }, { key: 'sales_from', value: addDays(T, -35) }, { key: 'cash_balance_cents', value: 1850000 },
    { key: 'fixed_costs', value: [{ n: 'Alquiler del local', c: 320000, d: 1 }, { n: 'Suministros', c: 95000, d: 5 }, { n: 'Gestoría', c: 18000, d: 10 }, { n: 'Seguros y licencias', c: 42000, d: 15 }] },
    { key: 'agora_synced_at', value: iso(T, 8) }, { key: 'expiry_days', value: 3 }
  ]);

  // ══════════ PERSONAL ══════════
  var EM = [
    // nombre, apellidos, puesto, área, jefe (índice), alta, horas/sem, bruto anual (€), contrato, color
    ['Marta', 'Ruiz', 'Gerente', 'direccion', null, '2022-03-01', 40, 38000, 'indefinido', '#c0392b'],
    ['Lucía', 'Herrero', 'Encargada de sala', 'sala', 0, '2022-05-02', 40, 26500, 'indefinido', '#2980b9'],
    ['Pablo', 'Ortega', 'Jefe de cocina', 'cocina', 0, '2022-04-18', 40, 28500, 'indefinido', '#d35400'],
    ['Sergio', 'Navarro', 'Responsable de barra', 'barra', 0, '2022-06-01', 40, 24500, 'indefinido', '#8e44ad'],
    ['Carla', 'Peña', 'Camarera', 'sala', 1, '2023-02-13', 40, 19200, 'indefinido', '#16a085'],
    ['Iván', 'Soler', 'Camarero', 'sala', 1, '2023-09-04', 40, 19200, 'indefinido', '#27ae60'],
    ['Noa', 'Campos', 'Camarera', 'sala', 1, '2024-05-20', 20, 10200, 'indefinido', '#f39c12'],
    ['Diego', 'Marín', 'Cocinero', 'cocina', 2, '2023-01-09', 40, 21500, 'indefinido', '#e67e22'],
    ['Alba', 'Vidal', 'Cocinera', 'cocina', 2, '2024-01-15', 40, 21500, 'indefinido', '#e74c3c'],
    ['Hugo', 'Llopis', 'Ayudante de cocina', 'cocina', 2, '2026-06-01', 30, 15300, 'temporal', '#7f8c8d'],
    ['Irene', 'Gil', 'Barista', 'barra', 3, '2023-10-02', 40, 18800, 'indefinido', '#2c3e50'],
    ['Raúl', 'Costa', 'Barista', 'barra', 3, '2025-03-10', 25, 12000, 'fijo_discontinuo', '#1abc9c'],
    ['Paula', 'Serra', 'Marketing y redes', 'marketing', 0, '2024-09-02', 20, 11000, 'indefinido', '#9b59b6'],
    ['Javier', 'Mora', 'Administración', 'gestion', 0, '2023-06-01', 20, 8800, 'indefinido', '#34495e'],
    ['Elena', 'Ferrer', 'Camarera', 'sala', 1, '2023-04-17', 40, 19200, 'indefinido', '#95a5a6']
  ];
  var emps = put('hr_employees', EM.map(function (e, i) {
    return { id: H.uuid(), first_name: e[0], last_name: e[1], job_title: e[2], area: e[3], manager_id: null, started_on: e[5], ended_on: null, active: true, color: e[9], panel_email: i === 0 ? H.email : (i < 4 ? e[0].toLowerCase().replace('í', 'i').replace('é', 'e') + '@ejemplo.es' : null), created_at: iso(e[5]) };
  }));
  EM.forEach(function (e, i) { if (e[4] != null) emps[i].manager_id = emps[e[4]].id; });
  put('hr_contracts', EM.map(function (e, i) { return { id: H.uuid(), employee_id: emps[i].id, kind: e[8], starts_on: e[5], ends_on: e[8] === 'temporal' ? '2026-12-31' : null, weekly_hours: e[6], category: i < 4 ? 'Grupo 2' : 'Grupo 3', vacation_days: 30, trial_until: null, notes: '', created_at: iso(e[5]) }; }));
  put('hr_pay_terms', EM.map(function (e, i) { return { id: H.uuid(), employee_id: emps[i].id, from_date: e[5] > '2026-01-01' ? e[5] : '2026-01-01', gross_year_cents: e[7] * 100, payments: 14, ss_pct: 31.5, extra_year_cents: 30000, note: '', created_at: iso(e[5]) }; }));
  put('hr_private', EM.map(function (e, i) { var n = String(70000000 + i * 1111); return { employee_id: emps[i].id, nif: n + 'ABCDEFGHJKLMNPQ'.charAt(i), ss_number: '00 0000000' + pad2(i), birth_date: (1985 + (i * 3) % 18) + '-0' + (1 + i % 9) + '-1' + (i % 9), phone: '600 000 0' + pad2(i + 10), email: e[0].toLowerCase().replace(/[íé]/g, 'e') + '@ejemplo.es', address: 'Calle Ejemplo ' + (i + 1) + ', Valencia', iban: 'ES00 0000 0000 00 000000' + pad2(i), emergency: 'Contacto de ejemplo · 600 000 000', notes: '', updated_at: iso(addDays(T, -30)) }; }));
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  // Nóminas de los últimos 5 meses y ventas netas
  put('hr_payroll', []); put('hr_month_sales', []);
  var d0 = new Date(T + 'T12:00:00');
  for (var mo = 5; mo >= 1; mo--) {
    var dm = new Date(d0.getFullYear(), d0.getMonth() - mo, 1), ms = dm.getFullYear() + '-' + pad2(dm.getMonth() + 1) + '-01', me = new Date(dm.getFullYear(), dm.getMonth() + 1, 0), mEnd = me.getFullYear() + '-' + pad2(me.getMonth() + 1) + '-' + pad2(me.getDate());
    var totCost = 0;
    EM.forEach(function (e, i) {
      if (e[5] > mEnd) return;
      var g = Math.round(e[7] * 100 / 12), emp = Math.round(g * 1.315); totCost += emp;
      DB.hr_payroll.push({ id: H.uuid(), period_start: ms, period_end: mEnd, kind: 'mensual', worker_name: e[1] + ' ' + e[0], nif: DB.hr_private[i].nif, employee_id: emps[i].id, gross_cents: g, net_cents: Math.round(g * 0.84), employer_cost_cents: emp, ss_company_cents: emp - g, irpf_cents: Math.round(g * 0.1), company: 'Empresa de ejemplo S.L.', source: 'demo', imported_at: iso(addDays(T, -mo * 30 + 25)), imported_by: H.email });
    });
    DB.hr_month_sales.push({ month: ms, sales_cents: Math.round(totCost / (0.26 + rnd() * 0.07)), note: '', updated_at: iso(addDays(T, -mo * 30 + 28)) });
  }
  put('hr_holidays', [['2026-01-01', 'Año Nuevo'], ['2026-01-06', 'Reyes'], ['2026-03-19', 'San José (Fallas)'], ['2026-04-03', 'Viernes Santo'], ['2026-04-06', 'Lunes de Pascua'], ['2026-05-01', 'Día del Trabajo'], ['2026-06-24', 'San Juan'], ['2026-08-15', 'Asunción'], ['2026-10-09', 'Día de la Comunitat Valenciana'], ['2026-10-12', 'Fiesta Nacional'], ['2026-12-08', 'Inmaculada'], ['2026-12-25', 'Navidad'], ['2027-01-01', 'Año Nuevo'], ['2027-01-06', 'Reyes'], ['2027-03-19', 'San José (Fallas)'], ['2027-03-26', 'Viernes Santo'], ['2027-03-29', 'Lunes de Pascua'], ['2027-05-01', 'Día del Trabajo'], ['2027-06-24', 'San Juan'], ['2027-08-15', 'Asunción']].map(function (h) { return { day: h[0], name: h[1] }; }));
  put('hr_settings', [{ key: 'labor_target_pct', value: 28 }, { key: 'allowed_ips', value: [] }]);
  put('hr_secrets', [{ key: 'kiosk_key', value: 'demo-quiosco-0000' }]);
  put('hr_pins', []);

  // Turnos de ±3 semanas: 5 días a la semana, escalonados; Elena está de baja
  put('hr_shifts', []); put('hr_absences', []); put('hr_punches', []);
  var START = { sala: [[480, 960], [720, 1200]], cocina: [[450, 930], [510, 990]], barra: [[480, 960], [720, 1200]], marketing: [[600, 840]], gestion: [[600, 840]], direccion: [[540, 1020]] };
  for (var k = -21; k <= 20; k++) {
    var dy = addDays(T, k), wd = isodow(dy);
    emps.forEach(function (e, i) {
      if (i === 14) return;   // de baja
      var hrs = EM[i][6], days = hrs >= 40 ? 5 : hrs >= 30 ? 4 : hrs >= 25 ? 4 : 3;
      var off = [(i % 7) + 1, ((i + 3) % 7) + 1]; if (days <= 4) off.push(((i + 5) % 7) + 1); if (days <= 3) off.push(((i + 1) % 7) + 1);
      if (off.indexOf(wd) !== -1 && !(wd >= 6 && EM[i][3] !== 'direccion' && EM[i][3] !== 'gestion' && EM[i][3] !== 'marketing' && i % 3 === 0 && false)) return;
      if ((EM[i][3] === 'marketing' || EM[i][3] === 'gestion') && wd >= 6) return;
      var opts = START[EM[i][3]], pk = opts[(i + k + 70) % opts.length], len = Math.round(hrs / days * 60), s = pk[0], en = s + Math.min(len, 600);
      DB.hr_shifts.push({ id: H.uuid(), employee_id: e.id, day: dy, start_min: s, end_min: en, area: EM[i][3], note: '', created_by: H.email, created_at: iso(addDays(T, -25)) });
    });
  }
  function ab(i, kind, a, b, status, note, by) { DB.hr_absences.push({ id: H.uuid(), employee_id: emps[i].id, kind: kind, starts_on: a, ends_on: b, status: status, note: note || '', created_by: by || H.email, created_at: iso(addDays(T, -15)), notified_at: status === 'pendiente' ? iso(addDays(T, -2)) : null }); }
  ab(14, 'baja', addDays(T, -19), addDays(T, 12), 'aprobada', 'Baja médica', H.email);
  ab(7, 'vacaciones', addDays(T, 13), addDays(T, 26), 'aprobada', 'Navidades');
  ab(4, 'vacaciones', '2027-01-11', '2027-01-17', 'pendiente', 'Escapada de enero', 'carla@ejemplo.es');
  ab(5, 'asuntos', addDays(T, 6), addDays(T, 6), 'pendiente', 'Gestión personal', 'ivan@ejemplo.es');
  ab(6, 'permiso', addDays(T, 9), addDays(T, 10), 'pendiente', 'Examen en la universidad', 'noa@ejemplo.es');
  ab(10, 'vacaciones', '2026-08-03', '2026-08-23', 'aprobada', 'Verano');
  ab(1, 'vacaciones', '2026-08-17', '2026-08-30', 'aprobada', 'Verano');
  ab(8, 'vacaciones', '2026-09-07', '2026-09-20', 'aprobada', '');
  ab(9, 'permiso', '2026-10-14', '2026-10-14', 'rechazada', 'Mejor otro día: evento ese día');
  // Fichajes de los últimos 8 días (hoy, solo lo que ya ha ocurrido)
  var nowMs = Date.now();
  DB.hr_shifts.forEach(function (s) {
    if (s.day > T || s.day < addDays(T, -8)) return;
    var base = new Date(s.day + 'T00:00:00').getTime(), a = base + (s.start_min + Math.round((rnd() - 0.4) * 8)) * 60000, z = base + (s.end_min + Math.round((rnd() - 0.3) * 12)) * 60000;
    if (a < nowMs) DB.hr_punches.push({ id: H.uuid(), employee_id: s.employee_id, kind: 'in', at: new Date(a).toISOString(), source: 'quiosco', ip: '', note: '', created_by: '', voided: false, voided_by: '', voided_at: null, void_reason: '' });
    if (z < nowMs) DB.hr_punches.push({ id: H.uuid(), employee_id: s.employee_id, kind: 'out', at: new Date(z).toISOString(), source: 'quiosco', ip: '', note: '', created_by: '', voided: false, voided_by: '', voided_at: null, void_reason: '' });
  });
  // un olvido corregido a mano, para enseñar el aviso
  var one = DB.hr_punches.filter(function (p) { return p.kind === 'out'; })[3]; if (one) { one.source = 'manual'; one.note = 'Se olvidó de fichar la salida'; one.created_by = H.email; }

  // ══════════ IA y albaranes simulados ══════════
  H.forecastAi = function (b) {
    if (b.mode === 'events') {
      var fams = (b.families || []), has = function (f) { return !f || fams.indexOf(f) !== -1; };
      var ev = [['Navidad', '2026-12-21', '2026-12-26', 'Vinos y licores', 55, 'Comidas y cenas de empresa y de familia'], ['Nochevieja', '2026-12-30', '2026-12-31', 'Vinos y licores', 80, 'Brindis y cenas'], ['Reyes', '2027-01-05', '2027-01-06', 'Panadería y bollería', 60, 'Roscón y desayunos de Reyes'], ['Fallas', '2027-03-15', '2027-03-19', 'Bebidas', 45, 'Fiesta grande de Valencia'], ['Semana Santa', '2027-03-25', '2027-03-29', '', 20, 'Más turismo y festivos'], ['Verano de turismo alto', '2027-07-15', '2027-08-31', 'Bebidas', 35, 'Calor y visitantes'], ['9 d’Octubre', '2027-10-08', '2027-10-10', '', 25, 'Puente y fiesta autonómica']];
      return { ok: true, events: ev.filter(function (e) { return has(e[3]); }).map(function (e) { return { name: e[0], starts_on: e[1], ends_on: e[2], family: e[3], pct: e[4], why: e[5] }; }) };
    }
    var summer = /cerveza|tónica|agua|refresco|naranja|zumo|limones|yogur|frutos|plátano|vermut|ginebra|lechuga|tomate|aguacate/i, winter = /chocolate|café|matcha|leche|mantequilla|harina|nata/i;
    return { ok: true, items: (b.items || []).map(function (it) {
      var s = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], note = 'Consumo estable durante el año.';
      if (summer.test(it.name)) { s = [0.7, 0.75, 0.85, 0.95, 1.1, 1.3, 1.5, 1.5, 1.15, 0.9, 0.75, 0.8]; note = 'Sube con el calor y el turismo de verano.'; }
      else if (winter.test(it.name)) { s = [1.25, 1.2, 1.1, 1, 0.9, 0.75, 0.7, 0.7, 0.9, 1.05, 1.2, 1.3]; note = 'Se consume más en los meses fríos.'; }
      var tot = s.reduce(function (a, x) { return a + x; }, 0) / 12; s = s.map(function (x) { return round(x / tot, 2); });
      var brunch = /huevo|aguacate|pan|croissant|yogur|granola|frutos|salmón|jamón|sirope|mimosa|cava/i.test(it.name);
      var dow = brunch ? [0.8, 0.85, 0.9, 0.95, 1.1, 1.7, 1.7] : [0.95, 0.95, 1, 1, 1.1, 1.0, 1.0]; var dt = dow.reduce(function (a, x) { return a + x; }, 0) / 7; dow = dow.map(function (x) { return round(x / dt, 2); });
      return { id: it.id, season: s, dow: dow, shelf_life_days: it.shelf_life_days || null, note: note + (brunch ? ' Más fuerte en fin de semana.' : '') };
    }) };
  };
  H.albaranAi = function () {
    var o = DB.stock_orders.filter(function (x) { return x.status === 'enviado'; })[0] || DB.stock_orders.filter(function (x) { return x.status === 'aprobado'; })[0];
    if (!o) return { ok: false, error: 'unreadable' };
    var s = DB.stock_suppliers.filter(function (x) { return x.id === o.supplier_id; })[0], ls = DB.stock_order_lines.filter(function (l) { return l.order_id === o.id; });
    var out = ls.map(function (l, i) {
      var it = DB.stock_items.filter(function (x) { return x.id === l.item_id; })[0], of = DB.stock_offers.filter(function (x) { return x.id === l.offer_id; })[0];
      var q = i === 1 ? Math.max(1, l.packs - 1) : l.packs, up = round(l.price_cents / 100 * (i === 2 ? 1.09 : 1), 2);
      return { description: it.name + (of ? ' ' + of.format : ''), qty: q, unit: 'caja', unit_price: up, total: round(q * up, 2) };
    });
    return { ok: true, supplier: s ? s.name : '', number: 'ALB-' + (5000 + Math.floor(rnd() * 900)), date: T, total: round(out.reduce(function (a, l) { return a + l.total; }, 0), 2), notes: 'Una caja menos de lo pedido y un precio más alto (ejemplo de la demo).', lines: out };
  };
})();
