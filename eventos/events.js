// Agenda de eventos de ROCE: una sola fuente para la lista (/eventos/) y para
// la compra de entradas (/eventos/entradas/).
//
// Los eventos salen de la base de datos (conexión en eventos/config.js); sin
// conexión la lista queda vacía. Las páginas esperan a ROCE_EVENTS_READY (una
// promesa con la lista) antes de pintar.
//
// Forma de cada evento:
//   id, env ('day'|'night'), date (AAAA-MM-DD) y time (HH:MM) en hora de Valencia,
//   duration_h, price_cents (0 = gratis), left (plazas libres), max_per_order,
//   place/title/desc/price → { es, en }
(function () {
  var TZ = 'Europe/Madrid';
  var cfg = window.ROCE_BACKEND || {};
  var backend = !!(cfg.url && cfg.anonKey);

  function money(cents, lang) {
    return (cents / 100).toLocaleString(lang === 'en' ? 'en-GB' : 'es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: cents % 100 ? 2 : 0 });
  }

  // Fila de la vista events_public → evento de la web.
  function fromRow(r) {
    var d = new Date(r.starts_at);
    var parts = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d).forEach(function (p) { parts[p.type] = p.value; });
    function label(es, en) {
      if (es || en) return { es: es || en, en: en || es };
      if (r.price_cents === 0) return { es: 'Entrada libre', en: 'Free entry' };
      return { es: money(r.price_cents, 'es') + ' por persona', en: money(r.price_cents, 'en') + ' per person' };
    }
    return {
      // "Solo con enlace" en el texto del precio: no sale en la web; solo lo abre quien recibe el enlace.
      unlisted: /solo con enlace/i.test(r.price_label_es || ''),
      id: r.id, env: r.env, starts_at: r.starts_at, image: r.image_url || '',
      date: parts.year + '-' + parts.month + '-' + parts.day, time: parts.hour + ':' + parts.minute,
      duration_h: Number(r.duration_h), price_cents: r.price_cents, left: r.spots_left, low: !!r.low_stock, max_per_order: r.max_per_order,
      place: { es: r.place_es, en: r.place_en || r.place_es },
      title: { es: r.title_es, en: r.title_en || r.title_es },
      desc: { es: r.desc_es, en: r.desc_en || r.desc_es },
      price: label(r.price_label_es, r.price_label_en),
      // Reservar cena regala la entrada: on = sí; times = horas de reserva que la regalan (null = todas las de cena); drink = la entrada suelta lleva copa.
      // Mientras la base de datos no tenga las columnas nuevas (supabase/eventos_acceso_cena.sql) se mantiene lo de siempre: todo evento de noche de pago.
      dinner: {
        on: r.dinner_access === undefined ? (r.env === 'night' && r.price_cents > 0) : !!r.dinner_access,
        times: Array.isArray(r.dinner_times) && r.dinner_times.length ? r.dinner_times.map(function (x) { return String(x).slice(0, 5); }) : null,
        drink: r.drink_included === undefined ? !!(((window.ROCE_DINNER_ACCESS || {})[r.id]) || {}).drink : !!r.drink_included
      }
    };
  }

  var list = [];
  var ready;
  // Lo que ven los listados (portada, agenda, reservas). find() sigue buscando en la lista completa.
  function listed(l) { return l.filter(function (e) { return !e.unlisted; }); }
  // Última lista recibida (hasta 7 días): la portada pinta ya la franja del próximo evento sin esperar a la red y luego se refresca.
  var CK = 'roce_events_cache', cached = [];
  try {
    var c = JSON.parse(localStorage.getItem(CK) || 'null');
    if (c && Array.isArray(c.rows) && Date.now() - c.t < 7 * 864e5) cached = c.rows.map(fromRow);
  } catch (e) {}
  window.ROCE_EVENTS_CACHED = listed(cached);
  if (backend) {
    ready = fetch(cfg.url + '/rest/v1/events_public?select=*&order=starts_at.asc', {
      headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + cfg.anonKey }
    }).then(function (r) { if (!r.ok) throw new Error('events ' + r.status); return r.json(); })
      .then(function (rows) { list = rows.map(fromRow); try { localStorage.setItem(CK, JSON.stringify({ t: Date.now(), rows: rows })); } catch (e) {} return listed(list); })
      .catch(function () { list = cached.slice(); window.ROCE_EVENTS_ERROR = true; return listed(list); });
  } else {
    list = [];
    ready = Promise.resolve(list);
  }

  window.ROCE_EVENTS_READY = ready;
  window.ROCE_EVENT_UTIL = {
    backend: backend,
    find: function (id) { return list.filter(function (e) { return e.id === id; })[0] || null; },
    today: function () { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); },
    // Mediodía de Valencia de la fecha del evento (solo para formatear el día).
    day: function (e) { return new Date(e.date + 'T12:00:00+01:00'); },
    fmt: function (e, lang, opts) { return new Intl.DateTimeFormat(lang, Object.assign({ timeZone: TZ }, opts)).format(this.day(e)); },
    money: money,

    // Texto que no cabe: circula en bucle, siempre en el mismo sentido, con un punto
    // entre una vuelta y la siguiente. Si cabe, queda quieto. Respeta "reducir movimiento".
    setMarquee: function (box, text) {
      if (!document.getElementById('roceMarqueeCss')) {
        var st = document.createElement('style'); st.id = 'roceMarqueeCss';
        st.textContent = '.mq{display:inline-block;white-space:nowrap}.mq-on{text-overflow:clip!important}.mq-on .mq{animation:mqLoop var(--mq-dur,10s) linear infinite}@keyframes mqLoop{from{transform:translateX(0)}to{transform:translateX(calc(-1*var(--mq-cycle)))}}';
        document.head.appendChild(st);
      }
      var inner = box.querySelector('.mq');
      if (!inner) { inner = document.createElement('span'); inner.className = 'mq'; box.textContent = ''; box.appendChild(inner); }
      function measure() {
        box.classList.remove('mq-on'); inner.style.removeProperty('--mq-cycle');
        inner.textContent = text;
        var over = inner.offsetWidth - box.clientWidth;
        if (over <= 4 || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
        // Dos copias seguidas: al desplazar exactamente una vuelta, la segunda ocupa el sitio de la primera.
        inner.textContent = '';
        var one = document.createElement('span'); one.textContent = text + '\u00A0\u00A0\u00A0·\u00A0\u00A0\u00A0';
        inner.appendChild(one);
        var cycle = one.offsetWidth;
        inner.appendChild(one.cloneNode(true));
        inner.style.setProperty('--mq-cycle', cycle + 'px');
        inner.style.setProperty('--mq-dur', Math.max(6, cycle / 38).toFixed(1) + 's'); // ~38 px/s
        box.classList.add('mq-on');
      }
      box.__mqMeasure = measure;
      requestAnimationFrame(measure);
      if (!window.__mqResize) {
        window.__mqResize = true;
        window.addEventListener('resize', function () { document.querySelectorAll('[data-mq]').forEach(function (b) { if (b.__mqMeasure) b.__mqMeasure(); }); });
      }
      box.setAttribute('data-mq', '');
    },

    // Cartel del evento a pantalla completa (se cierra tocando o con Esc).
    poster: function (src) {
      if (!src) return;
      if (!document.getElementById('rocePosterCss')) {
        var st = document.createElement('style'); st.id = 'rocePosterCss';
        st.textContent = '.roce-lightbox{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.88);cursor:zoom-out;padding:1rem}.roce-lightbox img{max-width:min(94vw,900px);max-height:92vh;object-fit:contain;box-shadow:0 0 0 1px rgba(255,255,255,.2)}';
        document.head.appendChild(st);
      }
      var box = document.createElement('div'); box.className = 'roce-lightbox'; box.setAttribute('role', 'dialog');
      var img = document.createElement('img'); img.src = src; img.alt = '';
      box.appendChild(img);
      function close() { box.remove(); document.removeEventListener('keydown', onKey); }
      function onKey(e) { if (e.key === 'Escape') close(); }
      box.addEventListener('click', close); document.addEventListener('keydown', onKey);
      document.body.appendChild(box);
    },

    // Planta del evento con el texto de siempre, aunque en la base de datos se
    // escribiera de otra forma ("Main floor", "primera planta"…). Vacío si no hay.
    floor: function (e, lang) {
      var raw = (e.place && (e.place.es || e.place.en)) || '';
      if (!raw) return '';
      var first = /primera|first|alta|upper/i.test(raw);
      return lang === 'en' ? (first ? 'First floor' : 'Ground floor') : (first ? 'Primera planta' : 'Planta baja');
    },

    // 'baja' | 'alta' según la planta del evento (si no se indica, los de noche van arriba).
    floorKey: function (e) {
      var raw = (e.place && (e.place.es || e.place.en)) || '';
      if (!raw) return e.env === 'night' ? 'alta' : 'baja';
      return /primera|first|alta|upper/i.test(raw) ? 'alta' : 'baja';
    },

    // Inicio y fin del evento (ms).
    bounds: function (e) {
      var s = Date.parse(e.starts_at);
      return [s, s + e.duration_h * 3600000];
    },
    // "09:00 – 11:00" (hora de Valencia), a partir del inicio y la duración.
    range: function (e) {
      var b = this.bounds(e), f = new Intl.DateTimeFormat('es-ES', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
      return f.format(b[0]) + ' – ' + f.format(b[1]);
    },
    // ¿Está en marcha ahora mismo?
    isLive: function (e) {
      var b = this.bounds(e), now = Date.now();
      return now >= b[0] && now < b[1];
    },

    // Estado de pago de una reserva (free | pending | paid | …) para la vuelta del banco.
    paymentStatus: function (ref) {
      return fetch(cfg.url + '/rest/v1/rpc/booking_status', {
        method: 'POST',
        headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + cfg.anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_ref: ref })
      }).then(function (r) { return r.json(); }).catch(function () { return 'unknown'; });
    },

    // Reserva real en la base de datos (función book_event). Devuelve la
    // referencia, las plazas que quedan y el total, o rechaza con un código:
    // sold_out, event_past, event_not_found, bad_qty, bad_data o network.
    book: function (ev, o) {
      return fetch(cfg.url + '/rest/v1/rpc/book_event', {
        method: 'POST',
        headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + cfg.anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_event: ev.id, p_qty: o.qty, p_name: o.name, p_email: o.email, p_phone: o.phone, p_dni: o.dni || '', p_notes: o.notes || '', p_lang: o.lang, p_marketing: !!o.marketing, p_invoice_name: o.invoiceName || '', p_invoice_tax_id: o.invoiceTaxId || '', p_invoice_address: o.invoiceAddress || '', p_online: !!o.online })
      }).then(function (r) {
        return r.json().then(function (body) {
          if (!r.ok) {
            var m = (body && (body.message || body.hint || '')) + '';
            var code = ['sold_out', 'event_past', 'event_not_found', 'bad_qty', 'bad_data'].filter(function (c) { return m.indexOf(c) !== -1; })[0];
            throw new Error(code || 'network');
          }
          var row = Array.isArray(body) ? body[0] : body;
          return { ref: row.o_ref, left: row.o_spots_left, total_cents: row.o_total_cents, token: row.o_token || '' };
        });
      }, function () { throw new Error('network'); });
    }
  };
})();
