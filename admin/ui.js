/* Panel ROCE · piezas de interfaz compartidas (se carga antes que el resto).
   ROCE_ADMIN.ui.modal(html, onReady, { sheet: 'clase-extra' })  → ventana emergente accesible:
   rol de diálogo, foco dentro (Tab no se escapa), Esc la cierra y el foco vuelve a donde estaba.
   Cada módulo (RoceCover, Trastienda, Personal) usaba su propia copia sin nada de esto. */
(function () {
  'use strict';
  var A = window.ROCE_ADMIN = window.ROCE_ADMIN || {};
  var FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  var uid = 0;

  function visible(e) { return !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length); }

  function modal(html, onReady, opts) {
    opts = opts || {};
    var prev = document.activeElement;
    var m = document.createElement('div');
    m.className = 'ad-modal';
    m.innerHTML = '<div class="ad-sheet' + (opts.sheet ? ' ' + opts.sheet : '') + '" role="dialog" aria-modal="true" tabindex="-1">' + html + '</div>';
    var sheet = m.firstChild, h = sheet.querySelector('h1,h2,h3');
    if (h) { if (!h.id) h.id = 'adDlg' + (++uid); sheet.setAttribute('aria-labelledby', h.id); }
    document.body.appendChild(m);

    var rm = m.remove;
    m.remove = function () {
      rm.call(m);
      if (prev && prev !== document.body && document.contains(prev)) { try { prev.focus({ preventScroll: true }); } catch (e) { /* el foco ya no existe */ } }
    };
    m.addEventListener('click', function (e) { if (e.target === m || e.target.closest('[data-close]')) m.remove(); });
    m.addEventListener('keydown', function (e) {
      if (e.key !== 'Tab') return;
      var f = [].filter.call(sheet.querySelectorAll(FOCUSABLE), visible);
      if (!f.length) { e.preventDefault(); sheet.focus(); return; }
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === sheet)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    if (onReady) onReady(m);
    if (!sheet.contains(document.activeElement)) sheet.focus({ preventScroll: true });
    return m;
  }

  // Esc cierra la ventana de arriba. Los formularios largos con campos escritos (evento, lista) no se cierran así, para no perder lo tecleado.
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    var open = [].filter.call(document.querySelectorAll('.ad-modal:not([hidden])'), function (m) { return m.id !== 'evModal' && m.id !== 'lsModal' && m.id !== 'scModal'; });
    if (!open.length) return;
    open.sort(function (a, b) { return (parseInt(getComputedStyle(a).zIndex, 10) || 0) - (parseInt(getComputedStyle(b).zIndex, 10) || 0); });
    var top = open[open.length - 1], x = top.querySelector('[data-close],[data-x],#ieCancel');
    if (x) x.click(); else if (!top.id) top.remove();
  });

  A.ui = { modal: modal };
})();
