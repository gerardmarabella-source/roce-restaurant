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

  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // Formulario corto en una ventana propia (sustituye a window.prompt, que muchos navegadores y apps bloquean).
  //   form({ title, text, ok, fields: [{ key, label, value, type: 'text'|'date'|'textarea', placeholder, hint, required, decimal }] })
  //   → Promise con { clave: valor } al confirmar, o null si se cancela (Cancelar, Esc o pulsar fuera).
  function form(o) {
    return new Promise(function (resolve) {
      var done = false;
      var html = '<h2 class="ad-sub">' + esc(o.title) + '</h2>' + (o.text ? '<p class="ad-meta">' + esc(o.text) + '</p>' : '') + '<p class="ad-msg is-error" data-err hidden></p>' +
        '<form data-form novalidate>' + (o.fields || []).map(function (f, i) {
          var id = 'adF' + (++uid), v = f.value == null ? '' : f.value, attrs = ' data-k="' + esc(f.key) + '" id="' + id + '"' + (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '') + (f.decimal ? ' inputmode="decimal"' : '');
          var ctl = f.type === 'textarea' ? '<textarea rows="3"' + attrs + '>' + esc(v) + '</textarea>' : '<input type="' + (f.type || 'text') + '"' + attrs + ' value="' + esc(v) + '">';
          return '<label class="ad-field" for="' + id + '"><span>' + esc(f.label) + (f.required ? ' *' : '') + '</span>' + ctl + (f.hint ? '<small class="ad-meta">' + esc(f.hint) + '</small>' : '') + '</label>';
        }).join('') +
        '<div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:0.8rem"><button type="submit" class="ad-btn">' + esc(o.ok || 'Guardar') + '</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div></form>';
      var m = modal(html, null, { sheet: o.sheet });
      var rm = m.remove;
      m.remove = function () { rm.call(m); if (!done) { done = true; resolve(null); } };
      var fm = m.querySelector('[data-form]'), first = fm.querySelector('input,textarea');
      if (first) first.focus({ preventScroll: true });
      fm.addEventListener('submit', function (e) {
        e.preventDefault();
        var vals = {}, bad = null;
        [].forEach.call(fm.querySelectorAll('[data-k]'), function (el, i) { vals[el.dataset.k] = el.value.trim(); var f = o.fields[i]; if (f.required && !vals[el.dataset.k] && !bad) bad = f.label; });
        if (bad) { var er = m.querySelector('[data-err]'); er.textContent = 'Falta: ' + bad + '.'; er.hidden = false; return; }
        done = true; rm.call(m); resolve(vals);
      });
    });
  }
  // Un solo campo: devuelve el texto o null si se cancela.
  function ask(title, value, opts) {
    opts = opts || {};
    return form({ title: title, text: opts.text, ok: opts.ok, fields: [{ key: 'v', label: opts.label || title, value: value, type: opts.textarea ? 'textarea' : 'text', placeholder: opts.placeholder, hint: opts.hint, required: opts.required !== false, decimal: opts.decimal }] }).then(function (r) { return r ? r.v : null; });
  }

  A.ui = { modal: modal, form: form, ask: ask };
})();
