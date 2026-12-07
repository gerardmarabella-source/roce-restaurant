// Panel · pestaña «Aprende»: guía por temas, en palabras sencillas y con capturas.
// El texto vive en admin/learn-content.js (ahí se actualiza). Aquí solo se pinta.
// Cada tema se muestra solo si la persona tiene el permiso de esa parte del panel; con «Ver también lo que no tengo» se ven todos.
(function () {
  'use strict';
  var A = window.ROCE_ADMIN, L = window.ROCE_LEARN;
  var root = document.getElementById('tabLearn');
  if (!A || !L || !root) return;
  var esc = A.esc;
  var S = { id: null, q: '', all: false };
  var IMG = '/admin/learn/img/';

  function allowed(b) {
    if (!b.perm) return true;
    if (b.perm === 'admin') return A.isAdmin ? A.isAdmin() : false;
    return A.can ? A.can(b.perm) : true;
  }
  // **negrita** y [[Botón]] sobre texto ya escapado.
  function fmt(t) {
    return esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\[\[(.+?)\]\]/g, '<span class="ln-btn">$1</span>');
  }
  function plain(b) {
    var out = [b.t, b.s, b.lead, b.at];
    b.parts.forEach(function (p) {
      var x = p[1]; if (p[0] === 'img') return;
      if (typeof x === 'string') out.push(x);
      else if (Array.isArray(x)) x.forEach(function (i) { out.push(Array.isArray(i) ? i.join(' ') : i); });
    });
    return out.join(' ').replace(/\*\*|\[\[|\]\]/g, '').toLowerCase();
  }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  var INDEX = L.blocks.map(function (b) { return norm(plain(b)); });

  function renderPart(p) {
    var k = p[0], x = p[1];
    if (k === 'p') return '<p>' + fmt(x) + '</p>';
    if (k === 'h') return '<h3>' + fmt(x) + '</h3>';
    if (k === 'steps') return '<ol>' + x.map(function (i) { return '<li>' + fmt(i) + '</li>'; }).join('') + '</ol>';
    if (k === 'list') return '<ul>' + x.map(function (i) { return '<li>' + fmt(i) + '</li>'; }).join('') + '</ul>';
    if (k === 'tip') return '<div class="ln-box is-tip"><b>Truco</b>' + fmt(x) + '</div>';
    if (k === 'warn') return '<div class="ln-box is-warn"><b>Ojo</b>' + fmt(x) + '</div>';
    if (k === 'red') return '<div class="ln-box is-red"><b>Importante</b>' + fmt(x) + '</div>';
    if (k === 'img') return '<figure class="ln-fig"><img src="' + IMG + esc(x) + '.jpg" alt="' + esc(p[2] || '') + '" loading="lazy" onerror="this.parentNode.hidden=true">' + (p[2] ? '<figcaption>' + esc(p[2]) + '</figcaption>' : '') + '</figure>';
    if (k === 'fix') return '<h3>¿Algo va mal?</h3><table class="ln-fix"><tbody>' + x.map(function (r) { return '<tr><th scope="row">' + fmt(r[0]) + '</th><td>' + fmt(r[1]) + '</td></tr>'; }).join('') + '</tbody></table>';
    if (k === 'words') return '<dl class="ln-words">' + x.map(function (r) { return '<dt>' + fmt(r[0]) + '</dt><dd>' + fmt(r[1]) + '</dd>'; }).join('') + '</dl>';
    return '';
  }

  function visibleBlocks() {
    var q = norm(S.q).trim();
    return L.blocks.filter(function (b, i) { return (S.all || allowed(b)) && (!q || q.split(/\s+/).every(function (w) { return INDEX[i].indexOf(w) !== -1; })); });
  }

  function renderIndex() {
    var list = visibleBlocks(), q = S.q.trim();
    var html = '<div class="ln-top"><h2>Aprende</h2><p>Cómo funciona cada parte del panel, explicado paso a paso. Pulsa un tema para leerlo.</p></div>' +
      '<div class="ln-bar"><input type="search" id="lnQ" placeholder="Busca lo que quieres hacer (por ejemplo: devolver, turno, albarán)" value="' + esc(S.q) + '" aria-label="Buscar en la guía" autocomplete="off">' +
      '<label class="ln-chk"><input type="checkbox" id="lnAll"' + (S.all ? ' checked' : '') + '> Ver también lo que no tengo</label></div>';
    if (!list.length) html += '<p class="ln-empty">No hay ningún tema con «' + esc(q) + '». Prueba con otra palabra.</p>';
    L.groups.forEach(function (g) {
      var bs = list.filter(function (b) { return b.g === g[0]; });
      if (!bs.length) return;
      html += '<section class="ln-grp"><h3>' + esc(g[1]) + '</h3><div class="ln-cards">' + bs.map(function (b) {
        var lock = !allowed(b);
        return '<button type="button" class="ln-card' + (lock ? ' is-lock' : '') + '" data-id="' + esc(b.id) + '"><b>' + esc(b.t) + '</b><span>' + esc(b.s) + '</span>' + (lock ? '<em class="ln-lock">No tienes este permiso</em>' : '') + '</button>';
      }).join('') + '</div></section>';
    });
    html += '<p class="ln-upd">Guía actualizada el ' + esc(fmtDate(L.updated)) + '.</p>';
    root.innerHTML = html;
    var qi = document.getElementById('lnQ');
    if (qi && S._focus) { qi.focus(); try { qi.setSelectionRange(qi.value.length, qi.value.length); } catch (e) { /* tipo search */ } }
  }

  function fmtDate(iso) {
    var d = new Date(iso + 'T12:00:00');
    return isNaN(d) ? iso : d.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function renderBlock(id) {
    var i = L.blocks.map(function (b) { return b.id; }).indexOf(id);
    if (i < 0) { S.id = null; return renderIndex(); }
    var b = L.blocks[i];
    var pool = L.blocks.filter(function (x) { return S.all || allowed(x); }), pi = pool.indexOf(b);
    var prev = pi > 0 ? pool[pi - 1] : null, next = pi >= 0 && pi < pool.length - 1 ? pool[pi + 1] : null;
    root.innerHTML = '<div class="ln-nav"><button type="button" class="ad-btn is-ghost is-small" data-back="1">← Todos los temas</button></div>' +
      '<article class="ln-doc"><h2>' + esc(b.t) + '</h2><p class="ln-where">Dónde está: <b>' + esc(b.at) + '</b></p>' +
      (allowed(b) ? '' : '<div class="ln-box is-warn"><b>Ojo</b>Tu cuenta no tiene este permiso, así que esta parte no te sale en el panel. Pídeselo a un administrador si lo necesitas.</div>') +
      '<p class="ln-lead">' + fmt(b.lead) + '</p>' + b.parts.map(renderPart).join('') +
      '<div class="ln-foot">' + (prev ? '<button type="button" class="ad-btn is-ghost is-small" data-id="' + esc(prev.id) + '">← ' + esc(prev.t) + '</button>' : '<span></span>') +
      (next ? '<button type="button" class="ad-btn is-ghost is-small" data-id="' + esc(next.id) + '">' + esc(next.t) + ' →</button>' : '') + '</div>' +
      '<p class="ln-upd">Guía actualizada el ' + esc(fmtDate(L.updated)) + '.</p></article>';
    window.scrollTo(0, 0);
  }

  function show() { S._focus = false; if (S.id) renderBlock(S.id); else renderIndex(); }

  root.addEventListener('click', function (e) {
    var c = e.target.closest('[data-id]'); if (c) { S.id = c.dataset.id; renderBlock(S.id); return; }
    if (e.target.closest('[data-back]')) { S.id = null; show(); }
  });
  root.addEventListener('input', function (e) {
    if (e.target.id === 'lnQ') { S.q = e.target.value; S._focus = true; renderIndex(); }
  });
  root.addEventListener('change', function (e) {
    if (e.target.id === 'lnAll') { S.all = e.target.checked; S._focus = false; renderIndex(); }
  });

  A.openLearn = function () { show(); };
})();
