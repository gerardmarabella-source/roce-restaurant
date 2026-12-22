/* ROCE · medición de acciones (reservar, carta, cómo llegar…) para Google Tag Manager.
   Solo anota eventos si la persona ha aceptado las cookies; nunca envía datos personales. */
(function () {
  function allowed() { try { return localStorage.getItem('roce_cookie_consent_v3') === 'accepted'; } catch (e) { return false; } }
  function track(name, extra) {
    if (!allowed()) return;
    var data = { event: name, page_path: location.pathname };
    for (var k in extra || {}) data[k] = extra[k];
    (window.dataLayer = window.dataLayer || []).push(data);
  }
  window.roceTrack = track;
  function fromHref(h) {
    if (!h) return '';
    if (h.indexOf('tel:') === 0) return 'click_phone';
    if (/wa\.me|whatsapp\.com/.test(h)) return 'click_whatsapp';
    if (/g\.page\/r\/|\/resena\/?$/.test(h)) return 'click_google_review';
    if (/google\.[a-z.]+\/maps\/dir/.test(h)) return 'click_directions';
    if (/maps\.google\.|google\.[a-z.]+\/maps/.test(h)) return 'click_google_maps';
    if (/instagram\.com/.test(h)) return 'click_instagram';
    if (/\/reservas\//.test(h)) return 'click_reservation';
    if (h.indexOf('mailto:') === 0) return 'click_email';
    return '';
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href], [data-carta]');
    if (!a) return;
    if (a.hasAttribute('data-carta')) { track('view_menu'); return; }
    var name = fromHref(a.getAttribute('href'));
    if (!name) return;
    track(name);
    var here = document.body.getAttribute('data-track');
    if (here === 'view_event' && (name === 'click_whatsapp' || name === 'click_email')) track('event_contact');
  }, true);
  function seen() { var v = document.body.getAttribute('data-track'); if (v) { track(v); if (/^view_.*menu$/.test(v)) track('view_menu'); } }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', seen); else seen();
})();
