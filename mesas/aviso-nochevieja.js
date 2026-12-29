// Franja «Cena de Nochevieja» en la portada y en reservas. Desaparece sola al cerrar las reservas del 31.
(function () {
  if (Date.now() > Date.parse('2026-12-31T22:30:00+01:00')) return;
  var en = false;
  try { en = localStorage.getItem('roce_lang') === 'en'; } catch (e) {}
  var a = document.createElement('a');
  a.href = '/reservas/?d=2026-12-31#restaurant-cocktails';
  a.textContent = en ? 'New Year’s Eve: dinner, grapes, party favours + party from €90 · Book →' : 'Nochevieja: cena, uvas, cotillón y fiesta desde 90 € · Reservar →';
  a.style.cssText = 'display:block;position:relative;z-index:80;background:#ece7dd;color:#0a0a0a;text-align:center;font:700 0.95rem/1.25 var(--display);text-transform:uppercase;letter-spacing:0.04em;padding:0.85rem 0.75rem;text-decoration:none';
  document.body.insertBefore(a, document.body.firstChild);
  // Si ya estás en reservas con el 31, baja a las opciones sin recargar.
  a.addEventListener('click', function (e) {
    var el = document.querySelector('.mz-nye'); if (!el || !el.offsetParent) return;
    e.preventDefault(); window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 80, behavior: 'smooth' });
  });
  document.addEventListener('roce:lang', function () {
    try { en = localStorage.getItem('roce_lang') === 'en'; } catch (e) {}
    a.textContent = en ? 'New Year’s Eve: dinner, grapes, party favours + party from €90 · Book →' : 'Nochevieja: cena, uvas, cotillón y fiesta desde 90 € · Reservar →';
  });
})();
