// Panel · Personal → «Portal del equipo»: da acceso a ROCE Crew (roce.es/crew) a cada persona, sube sus documentos y reparte las nóminas del mes.
//  · Acceso (permiso hr / hr_edit): invitar por email, reenviar, quitar acceso.
//  · Documentos (hr_contracts): contratos, certificados, normativa… de una persona o de todo el equipo.
//  · Nóminas (hr_pay): se sube UN PDF con todas las nóminas del mes y se reparte por personas (con ayuda de IA opcional).
// Se engancha en hr.js a través de A.hrExt.por (hr.js le pasa la plantilla y funciones comunes).
(function () {
  'use strict';
  var A = window.ROCE_ADMIN; if (!A) return;
  var api = A.api, flash = A.flash, esc = A.esc, TZ = A.TZ;
  var can = function (k) { return A.can ? A.can(k) : true; };
  var MFULL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var DK = { contrato: 'Contrato', certificado: 'Certificado', normativa: 'Normativa', formacion: 'Formación', otro: 'Otro' };
  var C = { sec: '', ctx: null, b: null, acc: {}, docs: [], pays: [], docEmp: null, an: null, miss: '' };

  function today() { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); }
  function fmtDY(d) { return d ? String(d).slice(8, 10) + '/' + String(d).slice(5, 7) + '/' + String(d).slice(0, 4) : ''; }
  function ename(e) { return e ? ((e.first_name || '') + ' ' + (e.last_name || '')).trim() : '—'; }
  function me() { var s = A.session && A.session(); return s && s.email ? String(s.email).toLowerCase() : ''; }
  function team() { return (C.ctx.emp || []).filter(function (e) { return e.active && !(e.ended_on && e.ended_on < today()); }).sort(function (a, b) { return ename(a).localeCompare(ename(b), 'es'); }); }
  function byId(l, id) { for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  function sections() { var s = []; if (can('hr')) s.push(['acceso', 'Acceso']); if (can('hr_contracts')) s.push(['docs', 'Documentos']); if (can('hr_pay')) s.push(['nom', 'Nóminas']); return s; }

  // ─── Red: funciones y archivos con la sesión del panel ───
  function fresh() { return api('hr_settings?select=key&limit=1').catch(function () { /* solo refresca la sesión */ }); }
  function hdr(extra) { var ses = A.session() || {}, h = { apikey: A.cfg.anonKey, Authorization: 'Bearer ' + ses.access_token }; for (var k in (extra || {})) h[k] = extra[k]; return h; }
  var FERR = { forbidden: 'No tienes permiso para esto.', bad_email: 'El email no es válido.', email_in_use: 'Ese email ya lo usa otra persona.', create_failed: 'No se ha podido crear la cuenta.', link_failed: 'No se ha podido crear el enlace de acceso.', not_configured: 'Falta configurar el servicio (clave de correo o de IA).', bad_pdf: 'No se ha podido abrir el PDF (¿está protegido con contraseña?).', bad_pages: 'El PDF tiene demasiadas páginas o ninguna.', no_file: 'No se encuentra el archivo subido. Súbelo de nuevo.', bad_assignment: 'El reparto no es válido (una página repetida o fuera de rango).', bad_period: 'Elige el mes.', nothing: 'No hay ninguna página asignada.' };
  function callFn(name, body) {
    return fresh().then(function () { return fetch(A.cfg.url + '/functions/v1/' + name, { method: 'POST', headers: hdr({ 'Content-Type': 'application/json' }), body: JSON.stringify(body || {}) }); })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok && !(d && d.published != null)) { var e = new Error(FERR[d.error] || ('Error ' + r.status + (d.error ? ' (' + d.error + ')' : ''))); e.code = d.error; throw e; } return d; }); });
  }
  function enc(path) { return path.split('/').map(encodeURIComponent).join('/'); }
  function upload(path, file) {
    return fresh().then(function () { return fetch(A.cfg.url + '/storage/v1/object/crew-docs/' + enc(path), { method: 'POST', headers: hdr({ 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'false' }), body: file }); })
      .then(function (r) { if (!r.ok) return r.json().catch(function () { return {}; }).then(function (d) { throw new Error(/exceeds|too large|size/i.test(d.message || '') ? 'El archivo es demasiado grande (máximo 50 MB).' : /mime|type/i.test(d.message || '') ? 'Solo se admiten PDF, JPG o PNG.' : 'No se ha podido subir el archivo.' + (d.message ? ' (' + d.message + ')' : '')); }); });
  }
  function removeFile(path) { return fresh().then(function () { return fetch(A.cfg.url + '/storage/v1/object/crew-docs/' + enc(path), { method: 'DELETE', headers: hdr() }); }).catch(function () { /* se ignora: el archivo huérfano es inofensivo */ }); }
  function openFile(path, page) {
    var w = null; try { w = window.open('', '_blank'); } catch (e) { w = null; }
    fresh().then(function () { return fetch(A.cfg.url + '/storage/v1/object/sign/crew-docs/' + enc(path), { method: 'POST', headers: hdr({ 'Content-Type': 'application/json' }), body: JSON.stringify({ expiresIn: 300 }) }); })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok || !d.signedURL) throw new Error('No se ha podido abrir el archivo.'); var u = A.cfg.url + '/storage/v1' + d.signedURL + (page ? '#page=' + page : ''); if (w) w.location.href = u; else location.href = u; }); })
      .catch(function (e) { if (w) w.close(); flash(e.message, 'error'); });
  }

  // ─── Carga ───
  function loadAll() {
    return Promise.all([
      can('hr') ? api('rpc/crew_access_status', { method: 'POST', body: {} }).catch(function (e) { C.missing = /crew_access_status|PGRST202|404/.test(e.message || ''); return []; }) : [],
      can('hr_contracts') ? api('hr_documents?select=*&order=created_at.desc&limit=500').catch(function () { return []; }) : [],
      can('hr_pay') ? api('hr_payslips?select=*&order=period.desc&limit=600').catch(function () { return []; }) : []
    ]).then(function (r) { C.acc = {}; (r[0] || []).forEach(function (x) { C.acc[x.employee_id] = x; }); C.docs = r[1] || []; C.pays = r[2] || []; });
  }
  function refresh() { return loadAll().then(draw); }
  A.hrExt = A.hrExt || {};
  A.hrExt.por = function (b, ctx) {
    C.ctx = ctx; C.b = b; var s = sections(); if (!s.length) { b.innerHTML = '<p class="ad-empty">No tienes permiso para esta sección.</p>'; return; }
    if (!C.sec || s.every(function (x) { return x[0] !== C.sec; })) C.sec = s[0][0];
    b.innerHTML = '<div class="sk-skel" aria-busy="true"><i></i><i></i></div>';
    loadAll().then(draw).then(function () { var p = C.pending; if (p) { C.pending = null; return analyzePdf(p.f, p.period, p.kind, true, null); } }).catch(function (e) { b.innerHTML = '<p class="ad-empty">No se ha podido cargar: ' + esc(e.message) + '</p>'; });
  };

  function draw() {
    var b = C.b; if (!b || !document.body.contains(b)) return;
    var s = sections();
    var h = '<p class="ad-meta">ROCE Crew (<b>roce.es/crew</b>) es el portal donde cada persona del equipo ve <b>solo lo suyo</b>: turnos, vacaciones, nóminas y documentos, y pide ausencias.</p>' +
      '<div class="pd-per" role="group" aria-label="Portal del equipo" style="margin:0.4rem 0 0.8rem">' + s.map(function (x) { return '<button type="button" class="pd-chip" data-pc="sec" data-s="' + x[0] + '" aria-pressed="' + (C.sec === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>';
    if (C.missing) h += '<p class="ad-msg is-error">Falta ejecutar <b>supabase/crew.sql</b> en Supabase para activar el portal.</p>';
    b.innerHTML = h + '<div id="pcBody"></div>';
    ({ acceso: secAcceso, docs: secDocs, nom: secNom })[C.sec](document.getElementById('pcBody'));
  }

  // ─── Acceso ───
  function secAcceso(b) {
    var E = team(), edit = can('hr_edit');
    var n = E.filter(function (e) { return e.crew_email; }).length;
    b.innerHTML = '<p class="ad-meta"><b>' + n + '</b> de ' + E.length + ' personas tienen acceso. Al invitar, recibe un email con un enlace para <b>crear su contraseña</b>; después entra siempre con su email y esa contraseña.</p>' +
      '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Persona</th><th>Email de acceso</th><th>Estado</th><th></th></tr></thead><tbody>' + E.map(function (e) {
        var a = C.acc[e.id], mail = e.crew_email || '', st;
        if (!mail && e.panel_email) st = '<span class="hr-tag ok">Entra con su cuenta del panel</span>';
        else if (!mail) st = '<span class="hr-tag gry">Sin acceso</span>';
        else if (a && a.last_sign_in) st = '<span class="hr-tag ok">Último acceso ' + fmtDY(String(a.last_sign_in).slice(0, 10)) + '</span>';
        else st = '<span class="hr-tag amb">Invitado' + (e.crew_invited_at ? ' el ' + fmtDY(String(e.crew_invited_at).slice(0, 10)) : '') + ', aún no ha entrado</span>';
        return '<tr><td><b>' + esc(ename(e)) + '</b><br><span class="ad-meta">' + esc(e.job_title || '') + '</span></td><td><input type="email" class="sk-in w pc-mail" data-id="' + e.id + '" value="' + esc(mail || e.panel_email || '') + '" placeholder="nombre@email.com" style="width:15rem"' + (edit ? '' : ' disabled') + '></td><td>' + st + '</td><td>' +
          (edit ? '<button type="button" class="ad-btn is-small" data-pc="invite" data-id="' + e.id + '">' + (mail ? 'Reenviar invitación' : 'Invitar') + '</button>' + (mail ? ' <button type="button" class="ad-btn is-small is-ghost is-danger" data-pc="revoke" data-id="' + e.id + '">Quitar acceso</button>' : '') : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' + (E.length ? '' : '<p class="ad-empty">No hay personas en activo.</p>');
  }

  // ─── Documentos ───
  function secDocs(b) {
    var E = team(), all = can('hr_all');
    if (C.docEmp == null) C.docEmp = all ? '_all' : (E[0] ? E[0].id : '');
    var list = C.docs.filter(function (d) { return C.docEmp === '_all' ? !d.employee_id : d.employee_id === C.docEmp; });
    var edit = can('hr_contracts');
    b.innerHTML = '<div class="st-card"><h3>Subir un documento</h3><div class="ad-grid">' +
      '<label class="ad-field"><span>Para</span><select id="pdEmp">' + (all ? '<option value="_all"' + (C.docEmp === '_all' ? ' selected' : '') + '>Todo el equipo (manual, protocolos…)</option>' : '') + E.map(function (e) { return '<option value="' + e.id + '"' + (C.docEmp === e.id ? ' selected' : '') + '>' + esc(ename(e)) + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Título</span><input id="pdTitle" maxlength="120" placeholder="Contrato de trabajo"></label>' +
      '<label class="ad-field"><span>Tipo</span><select id="pdKind">' + Object.keys(DK).map(function (k) { return '<option value="' + k + '">' + DK[k] + '</option>'; }).join('') + '</select></label>' +
      '<label class="ad-field"><span>Archivo (PDF, JPG o PNG, máx. 50 MB)</span><input id="pdFile" type="file" accept="application/pdf,image/jpeg,image/png"></label></div>' +
      '<button type="button" class="ad-btn is-small" data-pc="docUp">Subir</button></div>' +
      '<h3 class="ad-sub">Documentos de ' + (C.docEmp === '_all' ? 'todo el equipo' : esc(ename(byId(E, C.docEmp)))) + '</h3>' +
      (list.length ? '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Título</th><th>Tipo</th><th>Subido</th><th></th></tr></thead><tbody>' + list.map(function (d) {
        return '<tr><td><b>' + esc(d.title) + '</b></td><td>' + esc(DK[d.kind] || '') + '</td><td class="nowrap">' + fmtDY(String(d.created_at).slice(0, 10)) + '</td><td><button type="button" class="ad-btn is-small is-ghost" data-pc="docOpen" data-id="' + d.id + '">Abrir</button>' + (edit ? ' <button type="button" class="ad-btn is-small is-ghost is-danger" data-pc="docDel" data-id="' + d.id + '">Borrar</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<p class="ad-empty">Aún no hay documentos.</p>') +
      '<p class="ad-meta">Cada persona ve en Crew solo sus documentos y los de todo el equipo. Los contratos y datos personales exigen el permiso «contratos y datos personales».</p>';
  }

  // ─── Nóminas ───
  function defaultMonth() { var t = today(), y = +t.slice(0, 4), m = +t.slice(5, 7); if (+t.slice(8, 10) < 20) { m--; if (m < 1) { m = 12; y--; } } return y + '-' + ('0' + m).slice(-2); }
  function secNom(b) {
    var E = team(), an = C.an;
    var up = '<div class="st-card"><h3>1 · Subir el PDF del mes</h3><p class="ad-meta">Un solo PDF con las nóminas de todo el equipo (una o varias páginas por persona). El PDF se guarda de forma privada hasta que lo repartas y <b>se borra al publicar</b>.</p><div class="ad-grid">' +
      '<label class="ad-field"><span>Mes</span><input id="pnPeriod" type="month" value="' + esc(an ? an.period : defaultMonth()) + '"></label>' +
      '<label class="ad-field"><span>Tipo</span><select id="pnKind"><option value="mensual">Nómina mensual</option><option value="extra">Paga extra</option><option value="otra">Otra</option></select></label>' +
      '<label class="ad-field"><span>PDF</span><input id="pnFile" type="file" accept="application/pdf"></label></div>' +
      '<label class="ad-meta" style="display:flex;gap:0.4rem;align-items:flex-start;margin:0.3rem 0"><input type="checkbox" id="pnAi" checked style="margin-top:0.2rem"> <span>Detectar con IA a quién corresponde cada página. <b>El PDF se envía al servicio de IA solo para leer nombres y NIF</b> (no se guarda allí). Si lo desmarcas, asignas las páginas a mano.</span></label>' +
      '<button type="button" class="ad-btn is-small" data-pc="pnUp">Subir y analizar</button></div>';
    var step2 = '';
    if (an) {
      var asg = an.pages.filter(function (p) { return p.emp; }), none = an.total - asg.length, people = {}; asg.forEach(function (p) { people[p.emp] = 1; });
      step2 = '<div class="st-card"><h3>2 · Comprobar el reparto</h3><p class="ad-meta"><b>' + an.total + ' páginas</b> · ' + Object.keys(people).length + ' personas · ' + (none ? '<b style="color:#c4281c">' + none + ' sin asignar</b>' : 'todas asignadas') + (an.ai === 'ok' ? ' · leído con IA, revísalo' : an.ai === 'off' ? ' · asignación manual' : an.ai === 'not_configured' ? ' · la IA no está configurada: asigna a mano' : an.ai === 'failed' || an.ai === 'unreadable' ? ' · la IA no ha podido leerlo: asigna a mano' : '') + '. <button type="button" class="ad-link" data-pc="pnView">Ver el PDF</button></p>' +
        '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Pág.</th><th>Leído</th><th>Persona</th><th></th></tr></thead><tbody>' + an.pages.map(function (p, i) {
          return '<tr><td><b>' + p.page + '</b> <button type="button" class="ad-link" data-pc="pnPage" data-n="' + p.page + '" title="Ver esta página">ver</button></td><td class="ad-meta">' + esc([p.read_name, p.read_nif].filter(Boolean).join(' · ')) + (p.how ? ' <span class="hr-tag gry">' + esc(p.how) + '</span>' : '') + '</td><td><select class="pn-emp" data-i="' + i + '"><option value="">— sin asignar —</option>' + E.map(function (e) { return '<option value="' + e.id + '"' + (p.emp === e.id ? ' selected' : '') + '>' + esc(ename(e)) + '</option>'; }).join('') + '</select></td><td>' + (i ? '<button type="button" class="ad-btn is-small is-ghost" data-pc="pnSame" data-i="' + i + '" title="Misma persona que la página anterior">↑ igual</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<label class="ad-meta" style="display:flex;gap:0.4rem;align-items:center;margin:0.6rem 0"><input type="checkbox" id="pnNotify" checked> Avisar por email a cada persona (si tiene acceso al portal)</label>' +
        '<div class="sk-act"><button type="button" class="ad-btn" data-pc="pnPub"' + (asg.length ? '' : ' disabled') + '>Publicar ' + asg.length + (asg.length === 1 ? ' página' : ' páginas') + '</button><button type="button" class="ad-btn is-ghost" data-pc="pnCancel">Descartar y borrar el PDF</button></div></div>';
    }
    // Publicadas
    var months = {}; C.pays.forEach(function (p) { var k = String(p.period).slice(0, 7); (months[k] = months[k] || []).push(p); });
    var keys = Object.keys(months).sort().reverse().slice(0, 6);
    var pub = '<h3 class="ad-sub">Publicadas en Crew</h3>' + (keys.length ? keys.map(function (k) {
      var ps = months[k], have = {}; ps.forEach(function (p) { have[p.employee_id] = 1; });
      var miss = team().filter(function (e) { return (e.crew_email || e.panel_email) && !have[e.id]; });
      return '<details class="st-card"><summary><b>' + MFULL[+k.slice(5, 7) - 1] + ' ' + k.slice(0, 4) + '</b> · ' + ps.length + (ps.length === 1 ? ' nómina' : ' nóminas') + (miss.length ? ' · <span class="ad-meta">sin nómina: ' + miss.length + '</span>' : '') + '</summary>' +
        '<table class="ad-table"><tbody>' + ps.map(function (p) { var e = byId(C.ctx.emp, p.employee_id); return '<tr><td>' + esc(ename(e)) + (p.kind !== 'mensual' ? ' <span class="hr-tag gry">' + esc(p.kind) + '</span>' : '') + '</td><td>' + (p.notified_at ? '<span class="hr-tag ok">avisado</span>' : '<span class="hr-tag gry">sin aviso</span>') + '</td><td><button type="button" class="ad-btn is-small is-ghost" data-pc="payOpen" data-id="' + p.id + '">Abrir</button> <button type="button" class="ad-btn is-small is-ghost is-danger" data-pc="payDel" data-id="' + p.id + '">Retirar</button></td></tr>'; }).join('') + '</tbody></table>' +
        (miss.length ? '<p class="ad-meta">Sin nómina este mes (con acceso a Crew): ' + miss.map(function (e) { return esc(ename(e)); }).join(', ') + '.</p>' : '') + '</details>';
    }).join('') : '<p class="ad-empty">Aún no se ha publicado ninguna nómina.</p>');
    b.innerHTML = up + step2 + pub + '<p class="ad-meta">Cada persona solo ve su nómina, con su email y su contraseña. Todo lo que se sube, publica o retira queda en el registro de cambios.</p>';
  }

  // ─── Acciones ───
  function uid() { var a = new Uint32Array(2); crypto.getRandomValues(a); return a[0].toString(36) + a[1].toString(36); }
  function safe(n) { return String(n || 'archivo').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(-60) || 'archivo'; }
  function busyBtn(el, on) { if (el) el.disabled = !!on; }
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-pc]'); if (!el || !C.b || !C.b.contains(el)) return;
    var a = el.dataset.pc, id = el.dataset.id;
    if (a === 'sec') { C.sec = el.dataset.s; draw(); }
    else if (a === 'invite') {
      var inp = C.b.querySelector('.pc-mail[data-id="' + id + '"]'), mail = inp ? inp.value.trim().toLowerCase() : '';
      if (!/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(mail)) { flash('Escribe un email válido.', 'error'); return; }
      busyBtn(el, true);
      callFn('crew-invite', { action: 'invite', employee_id: id, email: mail }).then(function (d) {
        flash(d.sent ? 'Invitación enviada a ' + mail + '.' : 'Acceso creado, pero NO se ha podido enviar el email. Prueba «Reenviar invitación» más tarde.', d.sent ? 'ok' : 'error');
        return C.ctx.reload();
      }).catch(function (x) { busyBtn(el, false); flash(x.message, 'error'); });
    }
    else if (a === 'revoke') {
      var p = byId(C.ctx.emp, id);
      C.ctx.modal('<h2>Quitar acceso</h2><p>' + esc(ename(p)) + ' dejará de poder entrar a ROCE Crew. Sus nóminas y documentos siguen guardados.</p><div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:1rem"><button type="button" class="ad-btn is-danger" id="pcOk">Quitar acceso</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div>', function (m) {
        m.querySelector('#pcOk').addEventListener('click', function () { this.disabled = true; callFn('crew-invite', { action: 'revoke', employee_id: id }).then(function () { m.remove(); return C.ctx.reload('Acceso quitado.'); }).catch(function (x) { flash(x.message, 'error'); m.remove(); }); });
      });
    }
    else if (a === 'docUp') {
      var emp = document.getElementById('pdEmp').value, title = document.getElementById('pdTitle').value.trim(), file = document.getElementById('pdFile').files[0], kind = document.getElementById('pdKind').value;
      if (!title) { flash('Pon un título al documento.', 'error'); return; }
      if (!file) { flash('Elige el archivo.', 'error'); return; }
      if (file.size > 50 * 1024 * 1024) { flash('El archivo pasa de 50 MB.', 'error'); return; }
      C.docEmp = emp; busyBtn(el, true);
      var path = (emp === '_all' ? '_all' : emp) + '/docs/' + uid() + '-' + safe(file.name);
      upload(path, file).then(function () {
        return api('hr_documents', { method: 'POST', body: { employee_id: emp === '_all' ? null : emp, title: title, kind: kind, path: path, size_bytes: file.size, uploaded_by: me() }, prefer: 'return=minimal' }).catch(function (x) { removeFile(path); throw x; });
      }).then(function () { flash('Documento subido.', 'ok'); return refresh(); }).catch(function (x) { busyBtn(el, false); flash(x.message, 'error'); });
    }
    else if (a === 'docOpen') { var d = byId(C.docs, id); if (d) openFile(d.path); }
    else if (a === 'docDel') {
      var dd = byId(C.docs, id); if (!dd) return;
      C.ctx.modal('<h2>Borrar documento</h2><p>«' + esc(dd.title) + '» dejará de verse en Crew y se borra el archivo. No se puede deshacer.</p><div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:1rem"><button type="button" class="ad-btn is-danger" id="pcOk">Borrar</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div>', function (m) {
        m.querySelector('#pcOk').addEventListener('click', function () { this.disabled = true; api('hr_documents?id=eq.' + dd.id, { method: 'DELETE', prefer: 'return=minimal' }).then(function () { return removeFile(dd.path); }).then(function () { m.remove(); flash('Documento borrado.', 'ok'); return refresh(); }).catch(function (x) { m.remove(); flash(x.message, 'error'); }); });
      });
    }
    else if (a === 'pnUp') {
      var period = document.getElementById('pnPeriod').value, f = document.getElementById('pnFile').files[0], ai = document.getElementById('pnAi').checked, kd = document.getElementById('pnKind').value;
      if (!/^\d{4}-\d{2}$/.test(period)) { flash('Elige el mes.', 'error'); return; }
      if (!f) { flash('Elige el PDF.', 'error'); return; }
      analyzePdf(f, period, kd, ai, el);
    }
    else if (a === 'pnView') { if (C.an) openFile(C.an.path); }
    else if (a === 'pnPage') { if (C.an) openFile(C.an.path, el.dataset.n); }
    else if (a === 'pnSame') { var i = +el.dataset.i; if (C.an && i > 0) { C.an.pages[i].emp = C.an.pages[i - 1].emp; C.an.pages[i].how = 'a mano'; keepScroll(); } }
    else if (a === 'pnCancel') { if (C.an) { removeFile(C.an.path); C.an = null; draw(); flash('Descartado: el PDF se ha borrado.', 'ok'); } }
    else if (a === 'pnPub') {
      var an = C.an; if (!an) return;
      var by = {}; an.pages.forEach(function (p) { if (p.emp) (by[p.emp] = by[p.emp] || []).push(p.page); });
      var ids = Object.keys(by), none = an.pages.filter(function (p) { return !p.emp; }).length, notify = document.getElementById('pnNotify').checked;
      C.ctx.modal('<h2>Publicar nóminas</h2><p>Se publicarán las nóminas de <b>' + MFULL[+an.period.slice(5, 7) - 1] + ' ' + an.period.slice(0, 4) + '</b> de <b>' + ids.length + ' personas</b>: cada una verá la suya en Crew' + (notify ? ' y recibirá un email' : '') + '.</p>' + (none ? '<p class="ad-msg is-error">' + none + (none === 1 ? ' página queda sin asignar y NO se publicará.' : ' páginas quedan sin asignar y NO se publicarán.') + '</p>' : '') +
        '<p class="ad-meta">Si ya había una nómina de ese mes para alguna persona, se sustituye. El PDF original con todas las nóminas se borra al terminar.</p><div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:1rem"><button type="button" class="ad-btn" id="pcOk">Publicar</button><button type="button" class="ad-btn is-ghost" data-close>Volver</button></div>', function (m) {
        m.querySelector('#pcOk').addEventListener('click', function () {
          this.disabled = true; this.textContent = 'Publicando…';
          callFn('crew-payslips', { action: 'publish', path: an.path, period: an.period, kind: an.kind, notify: notify, assignments: ids.map(function (k) { return { employee_id: k, pages: by[k] }; }) }).then(function (r) {
            m.remove();
            if (r.ok) { C.an = null; flash('Publicadas ' + r.published + ' nóminas' + (r.mails ? ' · ' + r.mails + ' avisos enviados' : '') + '.', 'ok'); }
            else flash('Se han publicado ' + r.published + ' y han fallado ' + (r.failed || []).length + '. Puedes volver a pulsar Publicar para reintentar.', 'error');
            return refresh();
          }).catch(function (x) { m.remove(); flash(x.message, 'error'); });
        });
      });
    }
    else if (a === 'payOpen') { var pp = byId(C.pays, id); if (pp) openFile(pp.path); }
    else if (a === 'payDel') {
      var py = byId(C.pays, id); if (!py) return;
      C.ctx.modal('<h2>Retirar nómina</h2><p>La nómina de <b>' + esc(ename(byId(C.ctx.emp, py.employee_id))) + '</b> de ' + MFULL[+String(py.period).slice(5, 7) - 1] + ' dejará de verse en Crew y se borra el archivo.</p><div class="ad-actions" style="display:flex;gap:0.5rem;margin-top:1rem"><button type="button" class="ad-btn is-danger" id="pcOk">Retirar</button><button type="button" class="ad-btn is-ghost" data-close>Cancelar</button></div>', function (m) {
        m.querySelector('#pcOk').addEventListener('click', function () { this.disabled = true; callFn('crew-payslips', { action: 'remove', payslip_id: py.id }).then(function () { m.remove(); flash('Nómina retirada.', 'ok'); return refresh(); }).catch(function (x) { m.remove(); flash(x.message, 'error'); }); });
      });
    }
  });
  // Sube el PDF con todas las nóminas, lo lee (con IA) y propone el reparto por personas. Lo usa «Subir y analizar» y la importación de costes de personal.
  function analyzePdf(f, period, kd, ai, el) {
    if (f.type && f.type !== 'application/pdf') { flash('Tiene que ser un PDF.', 'error'); return; }
    if (f.size > 40 * 1024 * 1024) { flash('El PDF pasa de 40 MB.', 'error'); return; }
    var label = el ? el.textContent : '';
    if (el) { busyBtn(el, true); el.textContent = ai ? 'Subiendo y leyendo… (puede tardar un minuto)' : 'Subiendo…'; } else flash('Subiendo y leyendo las nóminas… (puede tardar un minuto)', 'ok');
    var path2 = '_inbox/' + period + '-' + uid() + '.pdf', old = C.an && C.an.path;
    return upload(path2, f).then(function () { return callFn('crew-payslips', { action: 'analyze', path: path2, ai: ai }); }).then(function (r) {
      if (old) removeFile(old);
      C.an = { path: path2, period: period, kind: kd, total: r.total, ai: r.ai, pages: r.pages.map(function (p) { return { page: p.page, read_name: p.read_name, read_nif: p.read_nif, how: p.how, emp: p.employee_id || '' }; }) };
      draw();
    }).catch(function (x) { removeFile(path2); if (el) { busyBtn(el, false); el.textContent = label || 'Subir y analizar'; } flash(x.message, 'error'); });
  }
  // La importación de costes de personal (hr.js) deja aquí el PDF de nóminas: al abrirse «Portal del equipo» se sube y se analiza solo.
  A.hrExt.payslipsFrom = function (f, period, kind) { C.pending = { f: f, period: period, kind: kind || 'mensual' }; C.sec = 'nom'; };
  function keepScroll() { var y = window.scrollY; draw(); window.scrollTo(0, y); }
  document.addEventListener('change', function (e) {
    var t = e.target; if (!C.b || !C.b.contains(t)) return;
    if (t.id === 'pdEmp') { C.docEmp = t.value; draw(); }
    else if (t.classList.contains('pn-emp') && C.an) { var p = C.an.pages[+t.dataset.i]; p.emp = t.value; p.how = t.value ? 'a mano' : ''; keepScroll(); }
  });
})();
