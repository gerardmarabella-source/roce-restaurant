// Panel · pestaña «Influencers» (solo Admin): un enlace con UTM por persona, sus visitas y el enlace de su propio panel.
// Las visitas las cuenta utm.js en la web (sin cookies ni datos personales) y se leen con la función influencer_overview (supabase/influencers.sql).
(function () {
  'use strict';
  var A = window.ROCE_ADMIN, root = document.getElementById('tabInfl');
  if (!A || !root) return;
  var api = A.api, flash = A.flash, esc = A.esc;
  var ORIGIN = 'https://roce.es';
  var D = null, show = {};   // show: filas con la clave visible

  function n(v) { return Number(v || 0).toLocaleString('es-ES'); }
  function when(s) { return s ? new Intl.DateTimeFormat('es-ES', { timeZone: A.TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(s)) : '—'; }
  function slug(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40); }
  function campaign() { var d = new Date(), m = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][d.getMonth()]; return 'video_' + m; }
  function utmLink(l, camp) { return ORIGIN + '/?utm_source=' + encodeURIComponent(l.utm_source) + '&utm_medium=influencer&utm_campaign=' + encodeURIComponent(camp || campaign()); }
  function panelLink(l) { return ORIGIN + '/influencers/?k=' + l.token; }
  function copy(text, msg) {
    function fb() { var i = document.createElement('input'); i.value = text; document.body.appendChild(i); i.select(); try { document.execCommand('copy'); } catch (e) { /* nada */ } i.remove(); }
    (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text).catch(fb) : Promise.resolve(fb())).then(function () { flash(msg || 'Copiado.', 'ok'); });
  }
  function fail(e) { flash('No se ha podido guardar: ' + (e && e.message || e), 'error'); }

  function render() {
    var rows = D || [];
    root.innerHTML = '<div class="in-wrap"><div class="in-head"><div><h2>Influencers</h2><p>Un enlace por persona. Cuenta las visitas que llegan desde él, sin cookies ni datos personales, y cada influencer ve las suyas en su propio panel.</p></div><button class="ad-btn" type="button" data-in="new">Nuevo enlace</button></div>' +
      (rows.length ? '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Influencer</th><th>Hoy</th><th>7 días</th><th>30 días</th><th>Total</th><th>Última visita</th><th></th></tr></thead><tbody>' + rows.map(function (l) {
        return '<tr' + (l.active ? '' : ' class="in-off"') + '><td><b>' + esc(l.name) + '</b>' + (l.active ? '' : ' <span class="ad-meta">(desactivado)</span>') + '<br><span class="ad-meta">' + esc(l.utm_source) + (l.note ? ' · ' + esc(l.note) : '') + '</span></td><td>' + n(l.today) + '</td><td>' + n(l.last7) + '</td><td>' + n(l.last30) + '</td><td>' + n(l.total) + '</td><td>' + esc(when(l.last_visit)) + '</td>' +
          '<td class="in-act"><button class="ad-btn is-small" type="button" data-in="links" data-id="' + esc(l.id) + '">Enlaces</button></td></tr>';
      }).join('') + '</tbody></table></div>' : '<p class="ad-empty">Todavía no hay ningún enlace. Pulsa «Nuevo enlace» para crear el primero.</p>') +
      '<p class="ad-meta in-foot">Se cuenta una visita cada vez que alguien abre roce.es, reservas o eventos con el enlace; quien recargue la página suma otra. Las visitas hechas desde tu propio móvil con el enlace también cuentan.</p></div>';
  }

  function linksModal(l) {
    var camp = campaign();
    var html = '<h2 class="ad-sub">Enlaces de ' + esc(l.name) + '</h2>' +
      '<p class="ad-meta">Para publicar: el enlace con UTM. Cambia solo la última parte (<code>utm_campaign</code>) si hace otro vídeo.</p>' +
      '<label class="ad-field"><span>Enlace para publicar</span><input readonly data-v="utm" value="' + esc(utmLink(l, camp)) + '"></label>' +
      '<div class="ad-actions" style="display:flex;gap:0.5rem;margin:0.4rem 0 1rem"><button class="ad-btn is-small" type="button" data-c="utm">Copiar</button></div>' +
      '<label class="ad-field"><span>Su panel (se lo pasas a ' + esc(l.name) + ')</span><input readonly data-v="panel" value="' + esc(panelLink(l)) + '"></label>' +
      '<p class="ad-meta">Quien tenga este enlace ve las visitas de ' + esc(l.name) + ' y nada más. No lo publiques; si se filtra, pulsa «Nueva clave».</p>' +
      '<div class="ad-actions" style="display:flex;gap:0.5rem;flex-wrap:wrap;margin:0.4rem 0 1rem"><button class="ad-btn is-small" type="button" data-c="panel">Copiar</button><a class="ad-btn is-small is-ghost" href="' + esc(panelLink(l)) + '" target="_blank" rel="noopener">Abrir su panel</a></div>' +
      '<hr style="border:0;border-top:1px solid var(--line,#ddd);margin:0.8rem 0">' +
      '<div class="ad-actions" style="display:flex;gap:0.5rem;flex-wrap:wrap"><button class="ad-btn is-small is-ghost" type="button" data-c="note">Cambiar nota</button><button class="ad-btn is-small is-ghost" type="button" data-c="key">Nueva clave</button><button class="ad-btn is-small is-ghost" type="button" data-c="active">' + (l.active ? 'Desactivar' : 'Activar') + '</button><button class="ad-btn is-small is-danger" type="button" data-c="del">Borrar…</button><button class="ad-btn is-small is-ghost" type="button" data-close>Cerrar</button></div>';
    var m = A.ui.modal(html);
    m.addEventListener('click', function (e) {
      var b = e.target.closest('[data-c]'); if (!b) return;
      var c = b.dataset.c;
      if (c === 'utm') copy(m.querySelector('[data-v="utm"]').value, 'Enlace copiado.');
      else if (c === 'panel') copy(m.querySelector('[data-v="panel"]').value, 'Enlace de su panel copiado.');
      else if (c === 'note') { m.remove(); A.ui.ask('Nota de ' + l.name, l.note || '', { label: 'Nota (solo la ves tú)', required: false }).then(function (v) { if (v === null) return; patch(l, { note: v }, 'Nota guardada.'); }); }
      else if (c === 'key') { A.ui.ask('Nueva clave para ' + l.name, '', { text: 'La clave actual deja de funcionar y hay que pasarle el panel nuevo. Escribe SI para confirmar.', label: 'Confirmar', required: true }).then(function (v) { if (v && /^s[ií]$/i.test(v.trim())) { m.remove(); patch(l, { token: newToken() }, 'Clave nueva creada: copia su panel desde «Enlaces».'); } else if (v !== null) flash('No se ha cambiado: escribe SI para confirmar.', 'error'); }); }
      else if (c === 'active') { m.remove(); patch(l, { active: !l.active }, l.active ? 'Enlace desactivado: ya no cuenta visitas ni abre su panel.' : 'Enlace activado.'); }
      else if (c === 'del') { A.ui.ask('Borrar a ' + l.name, '', { text: 'Se borran el enlace y todas sus visitas. No se puede deshacer. Escribe BORRAR para confirmar.', label: 'Confirmar', ok: 'Borrar', required: true }).then(function (v) { if (v && v.trim().toUpperCase() === 'BORRAR') { m.remove(); api('influencer_links?id=eq.' + l.id, { method: 'DELETE' }).then(function () { return load('Borrado.'); }).catch(fail); } else if (v !== null) flash('No se ha borrado: escribe BORRAR para confirmar.', 'error'); }); }
    });
  }
  function newToken() { var a = new Uint8Array(32); crypto.getRandomValues(a); return [].map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function patch(l, body, msg) { return api('influencer_links?id=eq.' + l.id, { method: 'PATCH', body: body }).then(function () { return load(msg); }).catch(fail); }

  function createModal() {
    A.ui.form({
      title: 'Nuevo enlace', text: 'Se crea el enlace con UTM y el panel privado de la persona.', ok: 'Crear',
      fields: [
        { key: 'name', label: 'Nombre', placeholder: 'Borja', required: true },
        { key: 'src', label: 'Origen del enlace (utm_source)', placeholder: 'borja', hint: 'Minúsculas, sin espacios ni tildes. Es lo que se cuenta; no se puede repetir.' },
        { key: 'note', label: 'Nota (opcional, solo la ves tú)', placeholder: 'Vídeo de diciembre' }
      ]
    }).then(function (v) {
      if (!v) return;
      var src = slug(v.src || v.name);
      if (src.length < 2) { flash('El origen necesita al menos 2 letras o números.', 'error'); return; }
      api('influencer_links', { method: 'POST', body: { name: v.name, utm_source: src, note: v.note || '' }, prefer: 'return=representation' })
        .then(function (r) { return load('Enlace creado.').then(function () { var l = (D || []).filter(function (x) { return x.utm_source === src; })[0] || (r && r[0]); if (l) linksModal(l); }); })
        .catch(function (e) { if (e && (e.code === '23505' || /duplicate|unique/i.test(e.message || ''))) flash('Ya existe un enlace con el origen «' + src + '».', 'error'); else fail(e); });
    });
  }

  root.addEventListener('click', function (e) {
    var b = e.target.closest('[data-in]'); if (!b) return;
    if (b.dataset.in === 'new') createModal();
    else if (b.dataset.in === 'links') { var l = (D || []).filter(function (x) { return x.id === b.dataset.id; })[0]; if (l) linksModal(l); }
  });

  function load(msg) {
    return api('rpc/influencer_overview', { method: 'POST', body: {} }).then(function (r) { D = r || []; render(); if (msg) flash(msg, 'ok'); }).catch(function (e) {
      root.innerHTML = '<p class="ad-empty">No se puede cargar Influencers: ' + esc(e.message) + (/influencer_overview|function/i.test(e.message || '') ? ' (¿falta ejecutar supabase/influencers.sql?)' : '') + '</p>';
    });
  }
  A.openInfl = function () { if (!D) root.innerHTML = '<p class="ad-empty">Cargando…</p>'; return load(); };
})();
