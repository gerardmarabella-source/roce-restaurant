(function () {
  // v3: el aviso ahora también cubre Google Tag Manager (además del Meta Pixel),
  // así que se vuelve a pedir a quien aceptó o rechazó con el aviso anterior.
  var KEY = 'roce_cookie_consent_v3';
  var OLD_KEYS = ['roce_cookie_consent', 'roce_cookie_consent_v2'];
  var GTM_ID = 'GTM-KGMC2VF4';

  function loadGoogleTagManager() {
    if (window.__roceGtmLoaded) return;
    window.__roceGtmLoaded = true;
    (function (w, d, s, l, i) {
      w[l] = w[l] || [];
      w[l].push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
      var f = d.getElementsByTagName(s)[0], j = d.createElement(s), dl = l != 'dataLayer' ? '&l=' + l : '';
      j.async = true; j.src = 'https://www.googletagmanager.com/gtm.js?id=' + i + dl;
      f.parentNode.insertBefore(j, f);
    })(window, document, 'script', 'dataLayer', GTM_ID);
  }
  var PIXEL_ID = '1122900673669175';

  function loadMetaPixel() {
    if (window.fbq) return;
    !function (f, b, e, v, n, t, s) {
      if (f.fbq) return; n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = [];
      t = b.createElement(e); t.async = !0; t.src = v;
      s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
    }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    fbq('init', PIXEL_ID);
    fbq('track', 'PageView');
  }

  // Medición de las reservas. Solo sale algo si se han aceptado las cookies: lo que ocurre antes de
  // contestar al aviso espera en memoria y se descarta si se rechazan. Sin datos personales.
  var EVENTS = {
    view: ['track', 'ViewContent', 'reservation_view'],
    date: ['trackCustom', 'ReservationDate', 'reservation_date'],
    time: ['trackCustom', 'ReservationTime', 'reservation_time'],
    form: ['track', 'InitiateCheckout', 'reservation_form_start'],
    done: ['track', 'Schedule', 'reservation_completed']
  };
  var queue = [], sent = {}, accepted = false;

  function send(q) {
    var ev = EVENTS[q.name], data = q.data || {};
    fbq(ev[0], ev[1], data, q.id ? { eventID: q.id } : {});
    var row = { event: ev[2], event_id: q.id || undefined, party_size: data.party_size };
    (window.dataLayer = window.dataLayer || []).push(row);
  }

  // Cada paso cuenta una vez por página.
  window.roceTrack = function (name, data, id) {
    if (!EVENTS[name] || sent[name]) return;
    sent[name] = true;
    if (accepted) send({ name: name, data: data, id: id });
    else queue.push({ name: name, data: data, id: id });
  };

  function startMeasuring() {
    loadMetaPixel(); loadGoogleTagManager();
    accepted = true;
    queue.splice(0).forEach(send);
  }

  var banner = document.getElementById('cookieBanner');
  if (!banner) return;

  try { OLD_KEYS.forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {}

  var saved = localStorage.getItem(KEY);
  if (saved) {
    banner.classList.add('is-hidden');
    if (saved === 'accepted') startMeasuring();
    return;
  }

  // Estructura: [título] [texto] [botones] dentro de una tarjeta. Se monta aquí para no
  // repetir el marcado en cada página.
  if (!banner.querySelector('.cookie-card')) {
    var card = document.createElement('div'); card.className = 'cookie-card';
    var title = document.createElement('p'); title.className = 'cookie-title';
    title.setAttribute('data-i18n', 'cookie_title'); title.textContent = 'Cookies';
    card.appendChild(title);
    while (banner.firstChild) card.appendChild(banner.firstChild);
    banner.appendChild(card);
    card.insertBefore(title, card.firstChild);
  }
  // En las páginas legales no se bloquea la pantalla, para poder leer la política.
  // Barra compacta abajo en todas las páginas: no tapa la portada ni bloquea la pantalla (no se carga nada de medición hasta aceptar).
  banner.classList.add('is-compact');
  banner.setAttribute('role', 'dialog'); banner.setAttribute('aria-modal', 'false');

  var acceptBtn = document.getElementById('cookieAccept');
  var rejectBtn = document.getElementById('cookieReject');

  function setConsent(value) {
    localStorage.setItem(KEY, value);
    banner.classList.add('is-hidden');
    document.documentElement.classList.remove('cookie-open');
    if (value === 'accepted') startMeasuring();
    else queue = [];
  }

  acceptBtn.addEventListener('click', function () { setConsent('accepted'); });
  rejectBtn.addEventListener('click', function () { setConsent('rejected'); });
})();
