// Menú desplegable, méritos, PDF al lado y edición de texto y PDF. Todo se guarda de verdad.
(async function () {
  const INICIAL = window.ARBOL.menu;
  const APD = (c) => window.ARBOL.flatMap((g) => g.aps).find((a) => a.cod === c) || {};
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const copia = (x) => JSON.parse(JSON.stringify(x));
  // Con window.api es la aplicación de trabajo; sin ella, una versión generada: solo consulta.
  const CONSULTA = !window.api;
  const ABIERTA = CONSULTA && !!(window.EXPEDIENTE || {}).abierta; // v0.21: el currículum sin clave
  const CONCURSO = ABIERTA ? 'Curriculum Vitae' : 'Concurso de acceso a Catedrático de Universidad';
  let P = CONSULTA ? window.EXPEDIENTE : await window.api.leer();
  let MENU = P.menu || copia(INICIAL);
  { const aj = MENU.find((x) => x[0] === 'Ajustes'), base = (INICIAL.find((x) => x[0] === 'Ajustes') || [])[1] || []; if (aj) aj[1] = base.map((o) => o.slice()); } // v0.19: Ajustes siempre con sus 6 grupos
  let quitando = false, generando = false, trabajo = !CONSULTA, filtroDocs = '', grupoDocs = '', suelto = null, actual = null, sel = null, selSha = null, editando = false, abiertoB = 3, pilaMenu = [];
  const urlDe = (r) => (/^(data|blob|https?):/.test(r) ? r : /^[A-Za-z]:\//.test(r) ? 'file:///' + r.split('/').map((x, i) => (i ? encodeURIComponent(x) : x)).join('/') : (P.baseUrl || '') + r.split('/').map(encodeURIComponent).join('/'));
  const buscar = (id) => P.datos.meritos.find((m) => m.id === id);
  const nombreDe = (c) => { for (const [t, l, cd] of MENU) { if (cd === c) return t; for (const [k, n] of l || []) if (k === c) return n; } const v = String(c || '').startsWith('v:') && (window.ARBOL.vistas || {})[String(c).slice(2)]; return c === 'SC' ? 'Sin clasificar' : v ? v.nom : APD(c).nom || c; };

  function aviso(t, o = {}) {
    const e = $('#toast');
    e.innerHTML = `<span>${esc(t)}</span>${o.des ? '<button id="tD">Deshacer</button>' : ''}`;
    e.classList.toggle('mal', !!o.mal);
    e.classList.add('ver');
    const b = $('#tD'); if (b) b.onclick = deshacer;
    clearTimeout(aviso.t); aviso.t = setTimeout(() => e.classList.remove('ver'), o.mal ? 7000 : 4000);
  }
  // Las operaciones van siempre en orden: guardar un texto al salir y pulsar Deshacer no se cruzan.
  let cola = Promise.resolve();
  const enCola = (fn) => { const p = cola.then(fn, fn); cola = p.catch(() => {}); return p; };
  const op = (nombre, datos, texto) => enCola(() => opAhora(nombre, datos, texto));
  async function opAhora(nombre, datos, texto) {
    const docs = new Map(P.datos.meritos.map((m) => [m.id, m.doc]));
    const r = await window.api.operar(nombre, datos);
    if (r.error) { aviso(r.error, { mal: true }); pintarLista(); return null; }
    if (r.cancelado) return null;
    P = r.paquete;
    pintarCab(); pintarMenu(); marcarActivo(); pintarLista(); pintarVisor();
    P.datos.meritos.filter((m) => m.doc && docs.has(m.id) && docs.get(m.id) !== m.doc).forEach((m) => { const c = $(`.merito[data-id="${m.id}"] .doc`); if (c) c.classList.add('cambio'); });
    if (texto) aviso(texto, { des: true });
    return r;
  }
  const deshacer = () => enCola(async () => {
    const r = await window.api.operar('deshacer', {});
    if (r.error) { aviso(r.error, { mal: true }); return; }
    P = r.paquete;
    if (sel && !buscar(sel)) { sel = null; selSha = null; }
    pintarCab(); pintarMenu(); marcarActivo(); pintarLista(); pintarVisor();
    aviso('Deshecho');
  });
  // Los enlaces se pulsan directamente dentro del texto.
  const URLRE = /https?:\/\/[^\s<>"')]+/g;
  const limpiaUrl = (u) => u.replace(/[.,;:]+$/, '');
  function conEnlaces(t) {
    let h = '', i = 0;
    for (const x of String(t).matchAll(URLRE)) {
      const u = limpiaUrl(x[0]);
      h += esc(t.slice(i, x.index)) + `<a href="#" data-url="${esc(u)}" title="Abrir enlace">${esc(u)}</a>`;
      i = x.index + u.length;
    }
    return h + esc(t.slice(i));
  }
  const tel = (p) => /^Teléfono/i.test(p.e);
  const ligaDe = (p) => {
    if (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(p.v || '').trim())) return 'mailto:' + String(p.v).trim();
    if (p.e === 'DOI' && p.v && !/^https?:/.test(p.v)) return `https://doi.org/${p.v.trim()}`;
    if (p.e === 'ORCID' && /^\d{4}-/.test(p.v)) return `https://orcid.org/${p.v.trim()}`;
    return null;
  };
  const valorHtml = (p) => { const u = ligaDe(p); return u ? `<a href="#" data-url="${esc(u)}" title="Abrir enlace">${esc(p.v)}</a>` : conEnlaces(p.v); };
  const publico = (m) => !m.nota && !m.privado && m.cod !== 'SC';
  // Un apartado del CVN muestra solo lo que no se ha llevado a una opción del menú (v0.17).
  const entradas = (c) => P.datos.meritos.filter((m) => m.cod === c && !m.vista && (trabajo || publico(m)));
  // v0.17: opciones del menú según las carpetas de E: («v:tesis», «v:ponencias»…). Agrupan méritos por su «vista».
  const VISTAS = window.ARBOL.vistas || {};
  const vistaDeCod = (c) => (String(c || '').startsWith('v:') ? String(c).slice(2) : null);
  const todasDe = (c) => P.datos.meritos.filter((m) => m.cod === c && (trabajo || publico(m))); // el apartado del CVN entero
  const deVista6_2 = () => (actual && actual.vista ? entradasMenu(actual.cm) : todasDe('6.2')); // Artículos, o Libros y capítulos
  const entradasMenu = (c) => {
    const v = vistaDeCod(c), ambito = (VISTAS[v] || {}).coleccion;
    if (ambito) {
      const ids = new Set(((P.datos.publicaciones_profesionales || {}).registros || []).filter((r) => ambito === 'todas' || r.ambito === ambito).map((r) => r.merito_id));
      return P.datos.meritos.filter((m) => ids.has(m.id) && (trabajo || publico(m)));
    }
    return v ? P.datos.meritos.filter((m) => m.vista === v && (trabajo || publico(m))) : entradas(c);
  };
  const marcarActivo = () => { if (!actual) return; const it = items.find((x) => x.firstElementChild.textContent === actual.bloque); if (it) it.classList.add('activo'); };



  let pubprofAmbito = 'nacionales';
  function htmlPublicacionesProfesionales() {
    const coleccion = P.datos.publicaciones_profesionales || {}, registros = coleccion.registros || [];
    const ambito = actual.vista === 'pubprof_int' ? 'internacionales' : actual.vista === 'pubprof_nac' ? 'nacionales' : pubprofAmbito;
    const listado = registros.filter((r) => r.ambito === ambito);
    const tabs = ['nacionales', 'internacionales'].map((a) => '<button type="button" role="tab" aria-selected="' + (a === ambito) + '" class="pubprof-tab pf' + (a === ambito ? ' on' : '') + '" data-pubprof-tab="' + a + '">' + (a === 'nacionales' ? 'Nacionales' : 'Internacionales') + ' (' + registros.filter((r) => r.ambito === a).length + ')</button>').join('');
    return '<section class="pubprof"><div class="pubprof-tabs" role="tablist" aria-label="Ámbito de las publicaciones">' + tabs + '</div><p class="cuenta">' + listado.length + ' entradas</p><div class="pubprof-list" role="tabpanel">' + listado.map((r, index) => {
      const m = P.datos.meritos.find((x) => x.id === r.merito_id && (trabajo || publico(x)));
      const campos = r.referencia.split(/(?=(?:REVISTA|EDITORIAL|ISSN|ISNN|ISBN|FECHA DE PUBLICACIÓN|VOLUMEN|PÁGINAS|PAGINAS|CIUDAD|PAÍS DE PUBLICACIÓN|AUTOR\/ES|URL|AÑO):)/).slice(1);
      const campo = (etiqueta) => { const f = campos.find((c) => c.startsWith(etiqueta + ':')); return f ? f.slice(etiqueta.length + 1).trim().replace(/[.\s]+$/, '') : ''; };
      const autores = campo('AUTOR/ES'), revista = campo('REVISTA');
      const fecha = campo('FECHA DE PUBLICACIÓN') || campo('AÑO'), anio = (fecha.match(/\b(?:19|20)\d{2}\b/) || [])[0] || '';
      const autoresHtml = esc(autores).replace(/\b(Pino(?:[-‐ ]Ortega)?\s*,\s*J(?:osé)?\.?)/gi, '<b>$1</b>');
      const bibliografia = campos.length ? campos.map((f) => '<p>' + esc(f.trim()) + '</p>').join('') : '<p>' + esc(r.referencia) + '</p>';
      const pdfs = m && pdfsVisibles() ? (m.pdfs || []).filter((p) => p.nivel === 'alta' && (coleccion.documentos_comprobados || {})[p.archivo] === p.sha) : [];
      const acciones = pdfs.map((p, i) => '<button type="button" class="bs pch doi" data-pubprof-pdf="' + esc(p.archivo) + '" data-pubprof-title="' + esc(r.titulo) + '">PDF' + (pdfs.length > 1 ? ' ' + (i + 1) : '') + '</button>').join('');
      const ficha = '<details class="pubprof-detail"><summary class="pmas">Ficha completa</summary><div class="pubprof-biblio">' + bibliografia + (m ? '<p><b>Ficha del expediente:</b> ' + esc(m.doc || '') + '</p>' : '<p>Correspondencia con el expediente pendiente de revisión.</p>') + (!pdfs.length ? '<p>Sin PDF comprobado asociado a esta referencia.</p>' : '') + '</div></details>';
      return '<article class="merito pub pubprof-entry"><div class="doc">' + (index + 1) + '</div><div class="tx"><p class="pt">' + esc(r.titulo) + '</p>' + (autores ? '<p class="pa">' + autoresHtml + '</p>' : '') + (revista ? '<p class="pr">' + esc(revista) + '</p>' : '') + (anio ? '<div class="pcs"><span class="pch">' + anio + '</span></div>' : '') + (acciones ? '<div class="pdfs"><div class="pdf">' + acciones + '</div></div>' : '') + ficha + '</div></article>';
    }).join('') + '</div></section>';
  }
  function ligarPublicacionesProfesionales(caja) {
    $$('[data-pubprof-tab]', caja).forEach((b) => { b.onclick = () => { pubprofAmbito = b.dataset.pubprofTab; if (actual.vista !== 'pubprof') { actual.vista = 'pubprof'; actual.cm = 'v:pubprof'; } pintarLista(); $('#lista').scrollTop = 0; }; });
    $$('[data-pubprof-pdf]', caja).forEach((b) => { b.onclick = async () => {
      const rel = b.dataset.pubprofPdf, col = P.datos.publicaciones_profesionales || {};
      if (!(col.documentos_comprobados || {})[rel]) { aviso('Este documento no tiene una ruta comprobada.', { mal: true }); return; }
      try {
        if (window.api) { const error = await window.api.abrir(rel); if (error) aviso('No se pudo abrir el PDF: ' + error, { mal: true }); }
        else if (!abrirVentana(rel, b.dataset.pubprofTitle)) aviso('El navegador ha bloqueado la apertura del PDF.', { mal: true });
      } catch (e) { aviso('No se pudo abrir el documento comprobado.', { mal: true }); }
    }; });
  }

  const pdfsVisibles = () => trabajo || P.ajustes.mostrarPdfs !== false;
  function controlesFila(m, f) {
    if (!trabajo || m.filas.length < 2) return '';
    return `<span class="fila-acciones"><button data-mf="${f}" data-dir="-1" ${f === 0 ? 'disabled' : ''} title="Subir esta fila" aria-label="Subir esta fila">↑</button><button data-mf="${f}" data-dir="1" ${f === m.filas.length - 1 ? 'disabled' : ''} title="Bajar esta fila" aria-label="Bajar esta fila">↓</button><button data-xf="${f}" title="Quitar esta fila" aria-label="Quitar esta fila">×</button></span>`;
  }
  function confirmarEliminacion(id) {
    const m = buscar(id);
    if (window.confirm('¿Eliminar esta ficha del currículum?\n\n' + m.t + '\n\nSus PDF no se borran: pasan a Sin clasificar si no los usa otra ficha. Puedes recuperar la ficha con Deshacer.')) op('eliminar', { id }, 'Ficha eliminada. Sus PDF se conservan.');
  }
  function pintarBuscador() {
    let caja = $('#buscadorCV');
    if (!caja) {
      caja = document.createElement('section'); caja.id = 'buscadorCV'; caja.setAttribute('aria-label', 'Buscar en el currículum');
      caja.innerHTML = '<label for="buscarCV">Buscar en el CV</label><input type="search" id="buscarCV" placeholder="Título, entidad, año…"><button class="bs" id="limpiarCV">Limpiar</button><div id="resultadosCV" role="region" aria-live="polite" hidden></div>';
      $('#main').before(caja);
      $('#buscarCV').oninput = resultadosBusqueda;
      $('#limpiarCV').onclick = () => { $('#buscarCV').value = ''; resultadosBusqueda(); $('#buscarCV').focus(); };
    }
    caja.hidden = !trabajo && P.ajustes.mostrarBuscador === false;
    $('#buscarCV').value = ''; $('#resultadosCV').innerHTML = ''; $('#resultadosCV').hidden = true;
  }
  function resultadosBusqueda() {
    const normal = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const q = normal($('#buscarCV').value).trim().split(/\s+/).filter(Boolean), caja = $('#resultadosCV');
    caja.hidden = !q.length; if (!q.length) { caja.innerHTML = ''; return; }
    const lista = P.datos.meritos.filter(m => (trabajo || publico(m)) && !(P.datos.ocultos || []).includes(m.cod) && q.every(p => normal([m.t, m.anio, ...m.filas.flat().map(c => c.e + ' ' + c.v)].join(' ')).includes(p)));
    caja.innerHTML = '<p>' + lista.length + ' resultados' + (lista.length > 80 ? ' · se muestran los primeros 80' : '') + '</p>' + lista.slice(0, 80).map(m => '<button class="resultado-cv" data-resultado="' + m.id + '"><b>' + esc(m.t) + '</b><small>' + esc(m.anio || '') + ' · ' + esc(nombreDe(m.vista ? 'v:' + m.vista : m.cod)) + (m.privado ? ' · Oculto al tribunal' : '') + '</small></button>').join('');
    $$('[data-resultado]', caja).forEach(b => { b.onclick = () => { const m = buscar(+b.dataset.resultado); caja.hidden = true; salirEditor(); irA(m.vista ? 'v:' + m.vista : m.cod); if (m.cod === '1') { actual.ficha = true; pintarLista(); } const e = $(`.merito[data-id="${m.id}"],.merito-dato[data-id="${m.id}"]`); if (e) { e.scrollIntoView({ block: 'center' }); e.classList.add('destaca'); } }; });
  }

  function pintarCab() {
    pintarBuscador();
    { let b = $('#bDescCV'); if (!b) { b = document.createElement('button'); b.id = 'bDescCV'; b.className = 'bcab desc'; b.textContent = '⇩ Descargar CV'; b.title = 'Descargar el currículum en Word o PDF'; b.onclick = () => abrirDescargas(); $('.cabder').prepend(b); } b.hidden = !verDescargas() || (!CONSULTA && trabajo); }
    document.body.classList.toggle('vert', (P.ajustes.menu || 'horizontal') === 'vertical');
    if (CONSULTA) { $('.modo').hidden = true; $('#bDes').hidden = true; $('#bEd').hidden = true; $('#bSC').hidden = true; document.body.classList.add('tribunal'); return; }
    const n = P.datos.meritos.filter((m) => m.cod === 'SC').length + P.datos.sin_merito.length;
    pintarAvisoNuevos();
    $('#bSC').hidden = !n || !trabajo;
    $('#bDes').hidden = !trabajo;
    $('#bEd').hidden = !trabajo;
    $('#mT').classList.toggle('on', trabajo);
    $('#mV').classList.toggle('on', !trabajo);
    $('#bSC').textContent = `Sin clasificar (${n})`;
    const npv = P.datos.meritos.filter((m) => m.nuevo).length;
    $('#bPV').hidden = !npv || !trabajo;
    $('#bPV').textContent = `Por verificar (${npv})`;
    $('#bDes').disabled = !P.deshacer;
  }
  // ---------- Menú ----------
  let items = [], panelT = null;
  // Con el menú horizontal y pantalla ancha, las opciones salen siempre en un panel fijo a la derecha.
  const enPanel = () => false; // v0.11: vuelven los desplegables; la navegación se completa con la línea de abajo
  const LARGO = {};
  Object.entries(window.ARBOL.corto || {}).forEach(([l, c]) => { if (!LARGO[c]) LARGO[c] = l; }); // Investigación: «Experiencia científica…» (el bloque 6 va dentro)
  const itemDe = (t) => items.find((x) => x.firstElementChild.textContent === t);
  function pintarPanel() {
    const pn = $('#panelMenu');
    const it = panelT != null ? itemDe(panelT) : null;
    const d = it && $('.desp', it);
    items.forEach((x) => x.classList.toggle('enpanel', !!it && x === it));
    if (!enPanel() || !d) { pn.hidden = true; pn.innerHTML = ''; return; }
    pn.hidden = false;
    pn.innerHTML = `<h2 class="pm-t">${esc(panelT)}</h2><div class="pm-l">${d.innerHTML}</div>`;
    $$('.pm-l button', pn).forEach((o) => {
      o.classList.toggle('on', !!actual && actual.bloque === panelT && actual.opcion === o.dataset.n);
      o.onclick = (e) => { e.stopPropagation(); salirEditor(); elegir(itemDe(panelT), o.dataset.c, o.dataset.n); };
    });
  }
  window.addEventListener('resize', () => pintarPanel());
  const cerrar = () => { items.forEach((x) => { x.classList.remove('abierto'); x.firstElementChild.setAttribute('aria-expanded', 'false'); }); const p = $('#lnPop'); if (p) p.hidden = true; };
  function elegir(bloque, c, n) {
    const cm = c, vista = vistaDeCod(c);
    if (vista) c = (VISTAS[vista] || {}).cod || c;
    items.forEach((x) => x.classList.remove('activo'));
    if (bloque) bloque.classList.add('activo');
    const tb = bloque ? bloque.firstElementChild.textContent : '';
    const sub = APD(c).sub;
    const gr = window.ARBOL.find((g) => !g.fuera && g.aps.some((a) => a.cod === c));
    const tl = gr && tb === 'Investigación' ? gr.gr : LARGO[tb] || tb;
    $('#sel1').textContent = !bloque ? 'Por decidir' : vista ? tb : tb === n ? 'Currículum vitae normalizado' : sub ? `${tl} › ${sub}` : tl;
    $('#sel2').textContent = tb === 'Ajustes' ? 'Ajustes' : n;
    quitando = false;
    actual = { c, cm, vista, opcion: n, bloque: tb, ficha: c === '1', inicio: tb === 'Inicio', tray: c === 'T' };
    if (c === '6.2') bibAnimar = true;
    if (c === 'T') trAnimar = true;
    if (c === 'g:tfe') { tfeAnimar = true; tfeCurso = null; }
    if (c === 'g:cur') { curAnimar = true; curEpoca = null; }
    if (c === 'g:cmi') { cmiAnimar = true; cmiAnio = null; }
    if (c === 'g:dtd') dtdAnimar = true;
    if (c === 'g:pc') { pcAnimar = true; pcAnio = null; }
    if (c === 'g:dt') { dtAnimar = true; dtLinea = null; }
    if (c === 'g:oat') { oatAnimar = true; oatCat = null; }
    clearTimeout(hT);
    $('#lista').classList.toggle('esinicio', !!actual.inicio);
    panelT = bloque && bloque.classList.contains('tiene') ? tb : null;
    pintarPanel();
    sel = null; selSha = null; suelto = null; filtroDocs = '';
    $('#lista').scrollTop = 0;
    pintarLista(); pintarVisor(); pintarLinea();
  }
  function pintarMenu() {
    const nav = $('#menu');
    const oc = P.datos.ocultos || [];
    const hay = (c) => (c === 'v:declaracion' && !!P.datos.declaracion_veracidad) || !(VISTAS[vistaDeCod(c)] || {}).trabajo && entradasMenu(c).some(publico);
    // Un título intermedio solo se muestra si queda algo debajo.
    const sinTitulosVacios = (l) => l.filter((o, i) => o[2] !== 'h' || (l[i + 1] && l[i + 1][2] !== 'h'));
    const SINOC = MENU.map(([t, l, cd]) => [t, l && sinTitulosVacios(l.filter(([c]) => !c || !oc.includes(c))), cd]).filter(([, l]) => l === null || l.length || !oc.length);
    // En la aplicación, Ajustes se ve siempre, también en la vista Tribunal. En la versión del tribunal, nunca.
    const AJ = CONSULTA ? null : SINOC.find(([t]) => t === 'Ajustes');
    const VIS = trabajo ? SINOC : [...SINOC.map(([t, l, cd]) => [t, l && sinTitulosVacios(l.filter((o) => o[2] === 'h' || hay(o[0]))), cd]).filter(([t, l, cd]) => t !== 'Ajustes' && (l ? l.length : !cd || cd === 'T' || hay(cd))), ...(AJ ? [AJ] : [])];
    nav.innerHTML = VIS.map(([t, l, cd], i) => {
      const con = l && l.length && t !== 'Ajustes'; // v0.20: Ajustes abre su página directamente (menú a la izquierda)
      return `<div class="item ${con ? 'tiene' : ''} ${i >= VIS.length - 3 ? 'dcha' : ''}" data-i="${i}" data-cd="${esc(cd || '')}"><button aria-haspopup="${con ? 'true' : 'false'}" aria-expanded="false">${esc(t)}</button>${con ? `<div class="desp sinc">${l.map((o) => (o[2] === 'h' ? (o[0] ? `<button class="dh dhb" data-c="${esc(o[0])}" data-n="${esc(o[1])}"><span>${esc(o[1])}</span></button>` : `<div class="dh">${esc(o[1])}</div>`) : `<button class="${APD(o[0]).sub ? 'dentro' : ''}" data-c="${esc(o[0])}" data-n="${esc(o[1])}"><span>${esc(o[1])}</span></button>`)).join('')}</div>` : ''}</div>`;
    }).join('');
    items = $$('.item', nav);
    items.forEach((it) => {
      const b = it.firstElementChild;
      it.addEventListener('mouseenter', () => { if (!it.classList.contains('abierto')) cerrar(); });
      it.addEventListener('mouseleave', () => { if (matchMedia('(hover:hover)').matches) { cerrar(); b.blur(); } });
      b.onclick = (e) => {
        e.stopPropagation();
        if (!it.classList.contains('tiene')) { cerrar(); salirEditor(); elegir(it, it.dataset.cd, b.textContent); return; }
        if (enPanel()) { cerrar(); panelT = b.textContent; pintarPanel(); return; }
        if (matchMedia('(hover:hover)').matches) return;
        const on = it.classList.contains('abierto');
        cerrar();
        if (!on) { it.classList.add('abierto'); b.setAttribute('aria-expanded', 'true'); }
      };
      $$('.desp button', it).forEach((o) => {
        o.onclick = (e) => { e.stopPropagation(); cerrar(); o.blur(); b.blur(); salirEditor(); elegir(it, o.dataset.c, o.dataset.n); };
      });
    });
    pintarPanel();
    pintarLinea();
  }
  // ---------- Línea de secciones (abajo) ----------
  // Va sincronizada con el menú: los dos marcan dónde estás y desde los dos se elige.
  function pintarLinea() {
    const L = $('#linea');
    if (!L) return;
    const pts = items.filter((it) => it.firstElementChild.textContent !== 'Ajustes');
    const cuenta = (it) => {
      const cods = $$('.desp button[data-c]', it).map((b) => b.dataset.c);
      if (!cods.length && it.dataset.cd && it.dataset.cd !== 'T') cods.push(it.dataset.cd); // opción directa (Gestión)
      return cods.reduce((s, c) => s + entradasMenu(c).length, 0);
    };
    const k0 = pts.findIndex((it) => actual && actual.bloque === it.firstElementChild.textContent);
    L.innerHTML = `<div class="ln-r">${pts.map((it, k) => {
      const t = it.firstElementChild.textContent, n = cuenta(it);
      return `<button class="ln-p ${k === k0 ? 'on' : ''} ${k0 >= 0 && k < k0 ? 'pas' : ''}" data-k="${k}" aria-current="${k === k0 ? 'true' : 'false'}"><i></i><b>${esc(t)}</b><small>${n ? n.toLocaleString('es-ES') + ' méritos' : t === 'Trayectoria' ? 'año a año' : t === 'Inicio' ? 'portada' : ''}</small></button>`;
    }).join('')}</div><div class="ln-pop" id="lnPop" hidden></div>`;
    const pop = $('#lnPop');
    pop.onclick = (e) => e.stopPropagation();
    $$('.ln-p', L).forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        const it = pts[+b.dataset.k], d = $('.desp', it);
        items.forEach((x) => x.classList.remove('abierto'));
        if (!d) { pop.hidden = true; salirEditor(); elegir(it, it.dataset.cd, it.firstElementChild.textContent); return; }
        if (!pop.hidden && pop.dataset.k === b.dataset.k) { pop.hidden = true; return; }
        pop.dataset.k = b.dataset.k;
        pop.innerHTML = `<h3>${esc(LARGO[it.firstElementChild.textContent] || it.firstElementChild.textContent)}</h3><div class="ln-ops">${d.innerHTML}</div>`;
        pop.hidden = false;
        const x = b.offsetLeft + b.offsetWidth / 2 - pop.offsetWidth / 2;
        pop.style.left = Math.max(8, Math.min(x, L.clientWidth - pop.offsetWidth - 8)) + 'px';
        $$('button[data-c]', pop).forEach((o) => {
          o.classList.toggle('on', !!actual && (actual.cm || actual.c) === o.dataset.c && actual.opcion === o.dataset.n);
          o.onclick = (ev) => { ev.stopPropagation(); pop.hidden = true; salirEditor(); elegir(it, o.dataset.c, o.dataset.n); };
        });
      };
    });
  }
  // ---------- Méritos ----------
  function htmlPdfs(m) {
    if (m.nota || m.dato) return '';
    const lista = trabajo ? m.pdfs : pdfsVisibles() ? m.pdfs.filter((p) => p.nivel === 'alta') : [];
    const f = lista.map((p, k) => {
      const rev = p.nivel !== 'alta';
      const nom = rev ? 'Propuesto' : lista.length > 1 ? `PDF ${k + 1}` : 'PDF';
      const on = sel === m.id && selSha === p.sha ? 'on' : '';
      return `<span class="chip ${rev ? 'rev' : ''} ${on}"><button class="abre" data-ver="${esc(p.sha)}" title="Ver este PDF">${nom}</button>${trabajo ? `${rev ? `<button class="acep" data-ok="${esc(p.sha)}" title="Sí, es su justificante">Aceptar</button><button class="rech" data-qui="${esc(p.sha)}" title="No es su justificante">Rechazar</button>` : `<button class="ex" data-cam="${esc(p.sha)}" title="Cambiar por otro PDF">Cambiar</button><button class="ex" data-qui="${esc(p.sha)}" title="Quitar este PDF">Quitar</button>`}` : ''}</span>`;
    }).join('');
    const mas = trabajo ? `<button class="chip busj" data-busj>Buscar justificante</button><button class="chip nuevo" data-ana>${m.pdfs.length ? '+ PDF' : '+ Añadir PDF'}</button>` : '';
    const spiM = actual && LIBROS_OTROS.has(actual.vista) ? (() => { const q = spiDe(m); return `<span class="pch spi ${q ? 'q' + q.q : 'no'}" title="${q ? esc(q.nom) + ' · ICEE ' + q.icee + ' · SPI 2022' : 'SPI 2022'}">${q ? spiTexto(q) : 'Editorial no incluida en SPI'}</span>`; })() : '';
    const tesM = htmlTesisExtra(m) + htmlRelacionados(m);
    return f || mas || spiM || tesM ? `${tesM}${spiM ? `<div class="pcs">${spiM}</div>` : ''}<div class="pdfs">${f}${mas}</div>` : '';
  }
  // Cada entrada se escribe como en el CVN: número y filas «Etiqueta: valor», a una o dos columnas.
  function htmlCelda(p, f, c) {
    const ed = trabajo ? 'ed' : '';
    return `<span class="cel">${p.e ? `<b class="${ed}" data-f="${f}" data-c="${c}" data-k="e">${esc(p.e)}</b><i>:</i> ` : ''}<span class="${ed} val" data-f="${f}" data-c="${c}" data-k="v">${valorHtml(p)}</span></span>`;
  }
  function htmlFilas(m) {
    return m.filas.map((r, f) => {
      const vis = r.map((p, c) => [p, c]).filter(([p]) => trabajo || (String(p.v || '').trim() && !tel(p) && !/x{3,}/i.test(p.v)));
      if (!vis.length) return '';
      // Si un texto es largo, cada dato ocupa todo el ancho de la ficha en vez de ir a dos columnas.
      if (vis.length > 1 && vis.some(([p]) => String(p.v || '').length > 90)) {
        return vis.map(([p, c], k) => `<div class="fc">${htmlCelda(p, f, c)}${k === 0 ? controlesFila(m, f) : ''}</div>`).join('');
      }
      return `<div class="fc ${vis.length > 1 ? 'par' : ''} ${vis[0][0].e ? '' : 'parr'}">${vis.map(([p, c]) => htmlCelda(p, f, c)).join('')}${controlesFila(m, f)}</div>`;
    }).join('');
  }
  function htmlMerito(m) {
    const a = APD(m.cod);
    const dc = m.nota ? 'Nota' : m.cod === 'SC' ? '' : a.sinNum ? '' : (numVista && numVista.get(m.id)) || m.n;
    const herr = trabajo ? `<div class="hm">
        ${m.cod !== 'SC' && !m.nota ? '<button data-sube title="Subir">↑</button><button data-baja title="Bajar">↓</button>' : ''}
        <button data-fila title="Añadir una fila">+ Fila</button><button data-nnota title="Añadir una nota interna (solo se ve en modo Trabajo)">+ Nota</button><button data-duplicar title="Copiar el texto en una nueva ficha, sin PDF y oculta al tribunal">Duplicar</button>
        <select data-mov aria-label="Mover a otro apartado"><option value="">Mover a…</option>${opcionesAp()}</select>
        ${m.nuevo ? '<button class="verif" data-verif title="Dar por revisada la ficha. Su visibilidad se mantiene.">Marcar como revisado</button>' : ''}<button data-priv>${m.privado ? 'Mostrar al tribunal' : 'Ocultar al tribunal'}</button>
        <button class="b" data-del>Eliminar</button></div>` : '';
    return `<article class="merito ${m.nota ? 'esnota' : ''} ${dc === '' ? 'sinn' : ''} ${m.privado ? 'oculto' : ''} ${sel === m.id ? 'on' : ''}" data-id="${m.id}">${dc === '' ? '' : `<div class="doc">${esc(dc)}</div>`}<div class="tx">
      ${htmlFilas(m)}
      ${m.privado && trabajo ? '<span class="tag">Oculto al tribunal</span>' : ''}
      ${m.nuevo && trabajo ? '<span class="tag tnu">Por verificar</span>' : ''}
      ${trabajo && m.notas && m.notas.length ? `<div class="notas">${m.notas.map((t, k) => `<div class="nota"><span class="nt">Nota interna:</span> <span class="ntx" data-nk="${k}" title="Pulsa para cambiar el texto">${esc(t)}</span><button class="nbt" data-nbor="${k}" title="Borrar esta nota">Borrar</button></div>`).join('')}</div>` : ''}
      ${htmlPdfs(m)}${m.cod === 'SC' && trabajo ? '<div class="fil"><button class="bs" data-busca>Buscar su documento</button></div>' : ''}
      ${herr}
    </div></article>`;
  }
  // Tabla del principio de «Cargos y actividades», igual que en el CVN. Sale de las propias entradas.
  function htmlTabla(l) {
    const val = (m, ...et) => { for (const e of et) { const p = m.filas.flat().find((x) => x.e === e); if (p) return p.v; } return ''; };
    return `<table class="tcv"><thead><tr><th></th><th>Entidad empleadora</th><th>Categoría profesional</th><th>Fecha de inicio</th></tr></thead><tbody>${l.map((m) => `<tr data-ir="${m.id}"><td>${(repartido() ? l.indexOf(m) + 1 : m.n) || ''}</td><td>${esc(val(m, 'Entidad empleadora'))}</td><td>${esc(val(m, 'Categoría profesional'))}</td><td>${esc((val(m, 'Fecha de inicio', 'Fecha de inicio-fin').match(/\d\d\/\d\d\/\d{4}/) || [''])[0])}</td></tr>`).join('')}</tbody></table>`;
  }
  // ---------- Identificación ----------
  const nombrePersona = () => {
    const v = (e) => { const m = P.datos.meritos.find((x) => x.cod === '1' && x.filas[0] && x.filas[0][0].e === e); return m ? m.filas[0][0].v : ''; };
    return `${v('Nombre')} ${v('Apellidos')}`.trim() || 'José Pino Ortega';
  };
  function htmlFoto() {
    const foto = P.datos.foto;
    return `<figure class="foto ${foto ? '' : 'sinfoto'}">${foto ? `<img src="${esc(urlDe(foto))}" alt="${esc(nombrePersona())}">` : (trabajo ? '<span>Tu foto irá aquí</span>' : '')}${trabajo ? `<figcaption><button class="bs" id="bFoto">${foto ? 'Cambiar foto' : 'Poner foto'}</button>${foto ? '<button class="bs" id="qFoto">Quitar</button>' : ''}</figcaption>` : ''}</figure>`;
  }
  function ligarFoto() {
    const bF = $('#bFoto'); if (bF) bF.onclick = () => op('foto', {}, 'Foto puesta.');
    const qF = $('#qFoto'); if (qF) qF.onclick = () => op('quitarFoto', {}, 'Foto quitada.');
  }
  // Franja de indicadores: logo, cifras, enlaces y fuente. Se edita aquí y se guarda en el expediente.
  let editInd = false;
  const IND = () => P.datos.indicadores || { cargo: '', cifras: [], enlaces: [], fuente: '' };
  // «Publicaciones» se cuenta sola con las del CV (las mismas que en Investigación > Artículos), para que no haya dos cifras distintas
  // Publicaciones, artículos en Q1, citas e índice h salen de la misma fuente que Investigación > Artículos
  function cifraViva(e, v) {
    if (ABIERTA) return v; // ya llegan contadas con el currículum entero
    const t = String(e).trim(), pubs = () => P.datos.meritos.filter((m) => m.cod === '6.2' && publico(m)), B = BIB();
    const fnum = (n) => Number(n).toLocaleString('es-ES', { useGrouping: 'always', maximumFractionDigits: 0 }); // 5.295, como el resto de la portada
    try {
      if (/^publicaciones$/i.test(t)) { const n = pubs().length; if (n) return fnum(n); }
      if (/q1/i.test(t)) { const n = pubs().filter((m) => cuartilDe(m).c === 'Q1').length; if (n) return fnum(n); }
      if (/^citas/i.test(t) && B && B.citas) return fnum(B.citas);
      if (/^índice h/i.test(t) && B && B.h) return fnum(B.h);
    } catch (er) { /* si falla, queda la cifra escrita */ }
    return v;
  }
  function htmlIndicadores() {
    const I = IND();
    if (!trabajo && !I.cifras.length && !I.enlaces.length) return '';
    if (editInd) {
      const filaC = ([e, v]) => `<div class="inf"><input data-ie value="${esc(e)}" placeholder="Nombre, p. ej. Índice h" aria-label="Nombre del indicador"><input data-iv value="${esc(v)}" placeholder="Cifra" aria-label="Cifra"></div>`;
      const filaE = ([t, u]) => `<div class="inf"><input data-it value="${esc(t)}" placeholder="Texto del botón" aria-label="Texto del enlace"><input data-iu value="${esc(u)}" placeholder="https://…" aria-label="Dirección del enlace"></div>`;
      return `<section class="ind ined"><h2>Editar indicadores</h2>
        <label class="inl"><span>Debajo del nombre</span><input id="inCargo" value="${esc(I.cargo || '')}"></label>
        <h3>Cifras</h3><p class="cuenta">Deja vacía una fila para quitarla.</p><div id="inC">${[...I.cifras, ['', '']].map(filaC).join('')}</div><button class="bs" id="inMasC">+ Cifra</button>
        <h3>Enlaces</h3><div id="inE">${[...I.enlaces, ['', '']].map(filaE).join('')}</div><button class="bs" id="inMasE">+ Enlace</button>
        <label class="inl"><span>Fuente y fecha</span><input id="inF" value="${esc(I.fuente || '')}"></label>
        <div class="fil"><button class="bs prim" id="inOk">Guardar</button><button class="bs" id="inNo">Cancelar</button></div></section>`;
    }
    return `<section class="ind"><div class="ind-c"><img src="marca/Logosimbolo-negativo.png" alt="Universidad de Murcia"><div class="ind-p"><b>${esc(nombrePersona())}</b>${I.cargo ? `<span>${esc(I.cargo)}</span>` : ''}</div>${trabajo ? '<button class="ind-ed" id="inEd">Editar indicadores</button>' : ''}</div>
      ${I.cifras.length ? `<div class="ind-n">${I.cifras.map(([e, v]) => `<div><strong>${esc(cifraViva(e, v))}</strong><span>${esc(e)}</span></div>`).join('')}</div>` : ''}
      ${I.enlaces.length ? `<div class="ind-e">${I.enlaces.map(([t, u]) => `<a href="#" data-url="${esc(u)}" title="${esc(u)}">${esc(t)}</a>`).join('')}</div>` : ''}
      ${I.fuente ? `<p class="ind-f">${esc(I.fuente)}</p>` : ''}</section>`;
  }
  function ligarIndicadores() {
    const ed = $('#inEd'); if (ed) ed.onclick = () => { editInd = true; pintarLista(); };
    const no = $('#inNo'); if (no) no.onclick = () => { editInd = false; pintarLista(); };
    const mc = $('#inMasC'); if (mc) mc.onclick = () => $('#inC').insertAdjacentHTML('beforeend', '<div class="inf"><input data-ie placeholder="Nombre" aria-label="Nombre del indicador"><input data-iv placeholder="Cifra" aria-label="Cifra"></div>');
    const me = $('#inMasE'); if (me) me.onclick = () => $('#inE').insertAdjacentHTML('beforeend', '<div class="inf"><input data-it placeholder="Texto del botón" aria-label="Texto del enlace"><input data-iu placeholder="https://…" aria-label="Dirección del enlace"></div>');
    const ok = $('#inOk');
    if (ok) ok.onclick = async () => {
      const par = (a, b) => $$('.inf', $(a)).map((f) => [$(b[0], f).value.trim(), $(b[1], f).value.trim()]).filter(([x, y]) => x || y);
      const enl = par('#inE', ['[data-it]', '[data-iu]']);
      const malo = enl.find(([, u]) => !/^https?:\/\/\S+$/i.test(u));
      if (malo) { aviso(`El enlace «${malo[0] || malo[1]}» debe empezar por https://`, { mal: true }); return; }
      const ind = { cargo: $('#inCargo').value.trim(), cifras: par('#inC', ['[data-ie]', '[data-iv]']), enlaces: enl, fuente: $('#inF').value.trim() };
      editInd = false;
      await op('indicadores', { ind }, 'Indicadores guardados.');
    };
  }
  function pintarFicha() {
    const l = entradas('1');
    $('#sel1').textContent = 'Currículum vitae normalizado';
    $('#sel2').textContent = nombrePersona();
    $('#meritos').innerHTML = `<div class="ficha"><div class="fdatos">
        ${l.map((m) => { const p = m.filas[0][0]; return `<article class="dato merito-dato ${m.privado ? 'oculto' : ''}" data-id="${m.id}"><span class="ve"><b class="et ${trabajo ? 'ed' : ''}" data-f="0" data-c="0" data-k="e">${esc(p.e)}</b><span class="${trabajo ? 'ed' : ''}" data-f="0" data-c="0" data-k="v">${valorHtml(p)}</span>${m.privado && trabajo ? '<span class="tag">Oculto al tribunal</span>' : ''}</span>${trabajo ? `<span class="herr"><button data-priv>${m.privado ? 'Mostrar' : 'Ocultar'}</button><button class="b" data-del>Eliminar</button></span>` : ''}</article>`; }).join('')}
        ${trabajo ? '<button class="add" id="aDato">Añadir dato</button>' : ''}
      </div>${htmlFoto()}</div>`;
    $$('.merito-dato').forEach((e) => {
      const id = +e.dataset.id;
      const bo = (s, fn) => { const b = $(s, e); if (b) b.onclick = (ev) => { ev.stopPropagation(); fn(); }; };
      bo('[data-priv]', () => op('privado', { id }, buscar(id).privado ? 'Visible para el tribunal.' : 'Oculto al tribunal.'));
      bo('[data-del]', () => confirmarEliminacion(id));
      ligarEdicion(e, id);
    });
    const aD = $('#aDato'); if (aD) aD.onclick = () => op('nuevo', { cod: '1', dato: true }, 'Dato añadido.');
    ligarFoto();
  }
  // ---------- Méritos nuevos ----------
  let avisoCerrado = false, analisis = null, verNuevo = null;
  const pdfsNuevos = () => (P.nuevos || []).filter((n) => n.esPdf);
  function pintarAvisoNuevos() {
    const n = pdfsNuevos().length;
    const b = $('#bNu');
    b.hidden = !n || !trabajo;
    b.textContent = `Méritos nuevos (${n})`;
    const a = $('#avNu');
    a.hidden = !n || !trabajo || avisoCerrado || (actual && actual.nuevos);
    $('#avTx').textContent = n === 1 ? 'Tienes un mérito nuevo para incorporar.' : `Tienes ${n} méritos nuevos para incorporar.`;
  }
  async function irNuevos() {
    salirEditor();
    items.forEach((x) => x.classList.remove('activo'));
    avisoCerrado = true;
    actual = { c: '', opcion: '', bloque: '', nuevos: true };
    sel = null; selSha = null; suelto = null; verNuevo = null; analisis = null;
    $('#sel1').textContent = 'Incorporar méritos nuevos';
    $('#sel2').textContent = 'Méritos nuevos';
    pintarAvisoNuevos(); pintarVisor(); pintarLista();
    const r = await window.api.analizarNuevos();
    if (actual && actual.nuevos) { analisis = r.map((x) => ({ ...x, incluir: false, destino: x.entrada ? `id:${x.entrada.id}` : (opcionesDisponibles().has(x.cod) ? x.cod : 'SC') })); analisis.forEach((x) => { if (x.esPdf) x.filas = filasPropuestas(x); }); pintarLista(); }
  }
  function opcionesDisponibles() { return new Set(['SC', ...MENU.flatMap(([, l, cd]) => cd ? [cd] : (l || []).filter(o => o[2] !== 'h').map(o => o[0])).filter(Boolean)]); }
  function opcionesDestino(x) {
    const ap = MENU.flatMap(([t, l, cd]) => (cd ? [[cd, t]] : l || [])).filter((o) => o[0] && o[0] !== 'T' && o[2] !== 'h' && o[0] !== '1' && !(P.datos.ocultos || []).includes(o[0]));
    const una = x.entrada ? `<option value="id:${x.entrada.id}" ${x.destino === `id:${x.entrada.id}` ? 'selected' : ''}>Unir a la entrada nº ${x.entrada.n} de «${esc(nombreDe(x.entrada.cod))}»</option>` : '';
    const lista = ap.map((o) => `<option value="${esc(o[0])}" ${x.destino === o[0] ? 'selected' : ''}>${esc(o[1])}</option>`).join('');
    return `${una}${lista}<option value="SC" ${x.destino === 'SC' ? 'selected' : ''}>Sin clasificar: lo decido después</option>`;
  }
  async function pintarCarpetaNuevos(accion) {
    const caja = $('#nuCaja');
    if (!caja || CONSULTA) return;
    const r = await window.api.carpetaNuevos(accion || 'ver');
    if (r.cancelado) return;
    P.nuevos = r.nuevos;
    pintarAvisoNuevos();
    const n = r.nuevos.filter((x) => x.esPdf).length;
    caja.innerHTML = `<div class="nu-c"><span class="nu-r" title="${esc(r.carpeta)}">${esc(r.carpeta)}</span><button class="bs" data-nc="elegir">Cambiar carpeta…</button>${r.externa ? '<button class="bs" data-nc="propia">Usar 05_Meritos_nuevos</button>' : ''}<button class="bs" data-nc="abrir">Abrir carpeta</button></div>
      <p class="cuenta">${r.externa ? 'Es una carpeta tuya: los PDF se copian al expediente y los originales no se tocan.' : 'Es la carpeta del expediente: al incorporar un PDF, sale de aquí y pasa a su apartado.'}</p>
      <button class="bs prim" id="nuRev" ${n ? '' : 'disabled'}>${n ? `Revisar ${n === 1 ? 'el mérito nuevo' : `los ${n} méritos nuevos`}` : 'No hay PDF nuevos en la carpeta'}</button>`;
    $$('[data-nc]', caja).forEach((b) => { b.onclick = () => pintarCarpetaNuevos(b.dataset.nc); });
    $('#nuRev').onclick = irNuevos;
  }
  // Texto propuesto para un mérito nuevo, con las etiquetas del apartado de destino. La persona lo revisa.
  // v0.18: un mérito nuevo lleva los mismos campos que las fichas que ya hay en su apartado (los que usan al menos
  // un tercio de ellas), rellenos con lo leído del justificante; los que no se leen quedan vacíos para completarlos.
  function camposDelApartado(destino) {
    const v = vistaDeCod(destino), l = P.datos.meritos.filter((m) => (v ? m.vista === v : m.cod === destino && !m.vista) && !m.dato && !m.nota && !m.nuevo && !m.privado && m.filas.length);
    const n = new Map();
    l.forEach((m) => new Set(m.filas.flat().map((p) => p.e).filter(Boolean)).forEach((e) => n.set(e, (n.get(e) || 0) + 1)));
    return [...n].filter(([, k]) => k * 3 >= l.length).map(([e]) => e);
  }
  function completarCampos(x, r) {
    const ya = (e) => r.some(([q]) => q === e || (q.startsWith('Valoración global') && e.startsWith('Valoración global')));
    camposDelApartado(x.destino).forEach((e) => { if (!ya(e)) r.push([e, '']); });
    return r;
  }
  function filasPropuestas(x) { return completarCampos(x, filasPropuestas0(x)); }
  function filasPropuestas0(x) {
    // v0.18: si el documento es de un tipo conocido y va a su sitio, se propone su ficha completa.
    // Se mantienen todos los campos que usa ese apartado (los de sus fichas) y se rellenan con lo leído del justificante.
    if (x.plantilla && x.destino === x.plantilla.cod) {
      return x.plantilla.filas.map(([e, val]) => [e, val]);
    }
    const cod = (VISTAS[vistaDeCod(x.destino)] || {}).cod || x.destino;
    const modelo = P.datos.meritos.find((m) => m.cod === cod && !m.dato && !m.nota && m.filas.length);
    const ets = modelo ? [...new Set(modelo.filas.flat().map((p) => p.e).filter(Boolean))] : [];
    const et = (re, def) => ets.find((e) => re.test(e)) || def;
    const f = x.ficha;
    if (cod === '6.2' || cod === '4.5') {
      if (f && f.titulo) {
        const pag = f.paginas ? `, pp. ${f.paginas.replace('-', ' - ')}` : '';
        const vol = [f.volumen, f.numero].filter(Boolean).join(' - ');
        const cita = `${f.autores.join('; ')}. ${f.titulo}. ${f.revista}${vol ? `. ${vol}` : ''}${pag}. ${f.editorial ? `${f.editorial}, ` : ''}${f.fecha}.${f.issn ? ` ISSN ${f.issn}` : ''}${f.isbn ? ` ISBN ${f.isbn}` : ''}`.replace(/\.\./g, '.').trim();
        const yo = f.autores.findIndex((a) => /pino/i.test(a) && /ortega/i.test(a));
        const r = [['', cita], ['DOI', x.doi]];
        r.push(['Tipo de producción', /book/.test(f.tipo) ? (/chapter/.test(f.tipo) ? 'Capítulo de libro' : 'Libro o monografía científica') : 'Artículo científico']);
        r.push(['Tipo de soporte', /book/.test(f.tipo) ? 'Libro' : 'Revista']);
        if (yo >= 0) r.push(['Posición de firma', String(yo + 1)]);
        if (f.autores.length) r.push(['Nº total de autores', String(f.autores.length)]);
        return r;
      }
      return [['', x.titulo || ''], ...(x.doi ? [['DOI', x.doi]] : []), ...(x.issn ? [['ISSN', x.issn]] : []), ...(x.isbn ? [['ISBN', x.isbn]] : []), ...(x.fecha ? [['Fecha', x.fecha]] : [])];
    }
    const r = [[et(/^Título/i, '') || et(/^(Nombre|Denominación) del (proyecto|evento|curso|congreso|grupo|trabajo|programa|comité|premio)/i, '') || et(/^(Nombre|Denominación)/i, ets[0] || ''), (f && f.titulo) || x.titulo || '']];
    if (x.doi) r.push(['DOI', x.doi]);
    if (x.fecha) r.push([et(/^(Fecha|Año)/i, 'Fecha'), x.fecha]);
    if (x.horas) r.push([et(/horas/i, 'Duración en horas'), x.horas]);
    if (x.issn) r.push([et(/ISSN/i, 'ISSN'), x.issn]);
    if (x.isbn) r.push([et(/ISBN/i, 'ISBN'), x.isbn]);
    return r;
  }
  function ligarArch(caja) {
    const re = $('#bArchRe', caja); if (re) re.onclick = async () => { const r = await op('archivarReintentar', {}); if (r) aviso(`${r.archivados} copiado${r.archivados === 1 ? '' : 's'} al disco del currículum.`, { des: true }); };
    $$('[data-arch]', caja).forEach((b) => { b.onclick = async () => { const c = b.dataset.arch; const r = await op('archivarCarpeta', { clave: c, nombre: nombreDe(VISTAS[c] ? 'v:' + c : c) }); if (r) aviso(`${r.archivados} copiado${r.archivados === 1 ? '' : 's'} a su carpeta de E:.`, { des: true }); }; });
  }
  function pintarNuevos() {
    const caja = $('#meritos');
    // v0.18: justificantes ya incorporados que faltan por copiar a su carpeta de E:.
    const pend = Object.entries(P.archivoPendiente || {});
    const npend = pend.reduce((a, [, n]) => a + n, 0);
    const htmlPend = !pend.length ? '' : !P.discoConectado
      ? `<div class="pj-ban"><div><b>${esc(P.avisoDisco || 'Inserta el disco del currículum.')}</b><span>${npend} justificante${npend === 1 ? '' : 's'} pendiente${npend === 1 ? '' : 's'}. Da igual la letra de la unidad.</span></div><button class="bs prim" id="bArchRe">Ya está conectado</button></div>`
      : `<div class="pj-ban"><div><b>${npend} justificantes incorporados sin copiar al disco del currículum</b><span>Elige la carpeta de cada apartado una vez; el programa la recuerda y copia allí los siguientes.</span></div><div>${pend.map(([c, n]) => `<button class="bs" data-arch="${esc(c)}">${esc(nombreDe(VISTAS[c] ? 'v:' + c : c))} (${n})…</button>`).join(' ')}</div></div>`;
    if (!analisis) { caja.innerHTML = '<p class="cuenta">Leyendo los documentos…</p>'; return; }
    if (!analisis.length) { caja.innerHTML = htmlPend + '<p class="vacio">La carpeta está vacía: no hay méritos nuevos. Deja aquí los PDF y el programa te avisará.</p>'; ligarArch(caja); return; }
    // v0.18: los PDF que ya están en el expediente van aparte, con un botón para apartarlos todos de una vez.
    const pdf = analisis.filter((x) => x.esPdf && !x.yaEsta), repes = analisis.filter((x) => x.esPdf && x.yaEsta), otros = analisis.filter((x) => !x.esPdf);
    const elegidos = pdf.filter((x) => x.incluir).length;
    caja.innerHTML = htmlPend + `<p class="cuenta">Revisa cada mérito: <b>dónde va</b> y <b>el texto que se escribirá</b>. Marca «Confirmo» solo en los que estén bien. Al incorporar, cada PDF pasa a su apartado con su número.</p>
      ${pdf.map((x) => `<article class="nuevo ${verNuevo === x.rel ? 'on' : ''}" data-i="${analisis.indexOf(x)}">
        <div class="nmed"><div class="nfila"><b>${esc(x.nombre)}</b><button class="bs rojo" data-ver>Ver</button></div>
          ${x.yaEsta ? '<p class="nav">Este PDF ya está en el expediente. No se añade otra vez: se aparta como repetido.</p>' : ''}
          ${x.sinTexto ? '<p class="nav">Lectura insuficiente. Si es un escaneo, utiliza una copia con OCR. No se propone una ubicación basándose solo en el nombre del archivo.</p>' : ''}
          <p class="cuenta"><b>Propuesta de ubicación:</b> ${esc(x.confianza || 'pendiente')} · ${esc(x.motivo || 'Revisa el documento y elige su destino.')}</p>${x.evidencia ? `<details><summary>Texto leído (${x.caracteres || 0} caracteres)</summary><p>${esc(x.evidencia)}</p><p class="cuenta">Fragmento del documento; no se incorpora a la ficha.</p></details>` : ''}
          <label class="ncam"><span>Sugerencia</span><select data-dest>${opcionesDestino(x)}</select></label>
          ${x.destino && x.destino.startsWith('id:') ? '<p class="cuenta">Se añade como documento de esa entrada; su texto no cambia.</p>' : `<div class="ntx"><span class="ntx-t">Texto que se escribirá en «${esc(nombreDe(x.destino))}»${x.ficha ? ' <i>(datos del DOI)</i>' : ''}</span>${(x.filas || []).map(([e, v], k) => `<div class="ntf"><input data-fe="${k}" value="${esc(e)}" placeholder="Etiqueta" aria-label="Etiqueta"><textarea data-fv="${k}" rows="${Math.min(5, Math.max(1, Math.ceil(String(v).length / 70)))}" aria-label="Valor">${esc(v)}</textarea><button class="mini mal" data-fx="${k}" aria-label="Quitar esta fila">×</button></div>`).join('')}<button class="mini" data-fa>+ Fila</button></div>`}
          <label class="nconf"><input type="checkbox" data-inc ${x.incluir ? 'checked' : ''}> Confirmo que este mérito está bien ubicado y su texto es correcto</label>
        </div></article>`).join('')}
      ${repes.length ? `<h2 class="fh">Ya están en el expediente (${repes.length})</h2><p class="cuenta">Son copias exactas de documentos que ya tienes. No se añaden otra vez. Al apartarlos pasan a <b>_Revisar/Nuevos_repetidos</b> (no se borran) y dejan de salir aquí.</p>${repes.map((x) => `<div class="docsuelto"><span class="dn">${esc(x.nombre)}${x.donde ? `<small> → ya está en ${esc(x.donde)}</small>` : ''}</span></div>`).join('')}<div class="nfin"><button class="bs" id="nRep">Apartar ${repes.length === 1 ? 'el repetido' : `los ${repes.length} repetidos`}</button></div>` : ''}
      ${otros.length ? `<h2 class="fh">No se pueden colocar</h2><p class="cuenta">Por ahora solo se colocan PDF. Estos se quedan en la carpeta:</p>${otros.map((x) => `<div class="docsuelto"><span class="dn">${esc(x.nombre)}</span></div>`).join('')}` : ''}
      ${pdf.length ? `<div class="nfin"><button class="bs prim" id="nAct" ${elegidos ? '' : 'disabled'}>Incorporar los confirmados (${elegidos})</button><button class="bs" id="nRe">Volver a revisar la carpeta</button></div>` : ''}`;
    $$('.nuevo', caja).forEach((e) => {
      const x = analisis[+e.dataset.i];
      $('[data-inc]', e).onchange = (ev) => { x.incluir = ev.target.checked; pintarNuevos(); };
      $('[data-dest]', e).onchange = (ev) => { x.destino = ev.target.value; x.incluir = false; if (!x.destino.startsWith('id:')) x.filas = filasPropuestas(x); pintarNuevos(); };
      $$('[data-fe]', e).forEach((i) => { i.oninput = () => { x.filas[+i.dataset.fe][0] = i.value; }; });
      $$('[data-fv]', e).forEach((i) => { i.oninput = () => { x.filas[+i.dataset.fv][1] = i.value; }; });
      $$('[data-fx]', e).forEach((b) => { b.onclick = () => { x.filas.splice(+b.dataset.fx, 1); pintarNuevos(); }; });
      const fa = $('[data-fa]', e); if (fa) fa.onclick = () => { x.filas.push(['', '']); pintarNuevos(); };
      $('[data-ver]', e).onclick = () => { verNuevo = x.rel; $$('.nuevo', caja).forEach((o) => o.classList.toggle('on', o === e)); pintarVisor(); };
    });
    ligarArch(caja);
    const nR = $('#nRe'); if (nR) nR.onclick = irNuevos;
    const nRp = $('#nRep');
    if (nRp) nRp.onclick = async () => {
      nRp.disabled = true;
      const r = await op('incorporar', { lista: repes.map((x) => ({ rel: x.rel, cod: 'SC' })) });
      if (!r) { nRp.disabled = false; return; }
      aviso(`${r.repetidos || 0} repetido${r.repetidos === 1 ? '' : 's'} apartado${r.repetidos === 1 ? '' : 's'} en _Revisar/Nuevos_repetidos.`, { des: true });
      await irNuevos();
    };
    const nA = $('#nAct');
    if (nA) nA.onclick = async () => {
      nA.disabled = true;
      const lista = analisis.filter((x) => x.esPdf && x.incluir).map((x) => {
        const d = x.destino || 'SC';
        return d.startsWith('id:') ? { rel: x.rel, id: +d.slice(3), cod: x.entrada.cod } : { rel: x.rel, cod: d, titulo: x.titulo, doi: x.doi, anio: x.plantilla && x.plantilla.cod === d ? x.plantilla.anio : '', filas: (x.filas || []).filter(([e, v]) => String(v).trim() || String(e).trim()).map(([e, v]) => [{ e, v }]) };
      });
      verNuevo = null;
      const r = await op('incorporar', { lista });
      if (!r) { nA.disabled = false; return; }
      analisis = null;
      const partes = [];
      if (r.colocados) partes.push(r.colocados === 1 ? '1 mérito colocado' : `${r.colocados} méritos colocados`);
      if (r.sinClasificar) partes.push(`${r.sinClasificar} en Sin clasificar`);
      if (r.repetidos) partes.push(`${r.repetidos} repetido${r.repetidos > 1 ? 's' : ''} apartado${r.repetidos > 1 ? 's' : ''}`);
      if (r.archivados) partes.push(`${r.archivados} copiado${r.archivados > 1 ? 's' : ''} al disco del currículum`);
      if (r.sinDisco) aviso(P.avisoDisco || 'Inserta el disco del currículum.', { mal: true });
      if (r.sinArchivar && r.sinArchivar.length) partes.push(`${r.sinArchivar.length} sin copiar a E: (${r.sinArchivar[0]}${r.sinArchivar.length > 1 ? '…' : ''}; se reintenta al abrir)`);
      aviso(`Actualizado: ${partes.join(', ') || 'nada que colocar'}.`, { des: true });
      await irNuevos();
    };
  }
  // ---------- Inicio ----------
  // ---------- Portada: la historia, las cifras y la trayectoria ----------
  let hT = null, histVista = false, anioSel = null;
  const POR = () => P.datos.portada || { historia: [], hitos: [] };
  function htmlHistoria() {
    const H = POR().historia || [];
    if (!H.length || (POR().oculta && !trabajo)) return '';
    return `<section class="hist ${POR().oculta ? 'apagada' : ''}" id="hist" aria-label="Mi historia">
      ${H.map((h, i) => `<figure class="hf" data-i="${i}"><img src="${esc(urlDe(h.img))}" alt=""></figure>`).join('')}
      <div class="hvelo"></div>
      <div class="hcap" aria-live="polite"><span class="hanio" id="hAnio"></span><p class="hfr" id="hFr"></p><p class="hsub" id="hSub"></p></div>
      <div class="hfin" id="hFin" hidden><p class="hpre">${CONCURSO}</p><p class="hn">${esc(nombrePersona())}</p><p class="hc">${esc(IND().cargo || '')}</p><div class="hbot"><button class="hgo" id="hGo">Conocer mi trayectoria ↓</button><button class="hre" id="hRe">Volver a ver la historia</button></div></div>
      <div class="hctl"><span class="hdots">${H.map((_, i) => `<button data-d="${i}" aria-label="Momento ${i + 1}"></button>`).join('')}</span><button class="hb" id="hPau" aria-label="Pausar">Pausa</button><button class="hb" id="hSal">Saltar al currículum ›</button></div>
      ${trabajo ? `<label class="hed"><input type="checkbox" id="hOc" ${POR().oculta ? '' : 'checked'}> Mostrar esta historia al tribunal</label>` : ''}
    </section>`;
  }
  function arrancarHistoria() {
    const s = $('#hist');
    clearTimeout(hT);
    if (!s) return;
    const H = POR().historia;
    const figs = $$('.hf', s), dots = $$('.hdots button', s);
    let i = 0, pausa = false;
    const fin = () => {
      clearTimeout(hT);
      figs.forEach((f, k) => f.classList.toggle('on', k === H.length - 1));
      dots.forEach((d) => d.classList.add('on'));
      $('.hcap', s).hidden = true; $('#hFin').hidden = false; s.classList.add('acabada');
    };
    const ver = (k) => {
      i = k;
      if (i >= H.length) { fin(); return; }
      const h = H[i];
      s.classList.remove('acabada'); $('#hFin').hidden = true; $('.hcap', s).hidden = false;
      figs.forEach((f, j) => f.classList.toggle('on', j === i));
      dots.forEach((d, j) => d.classList.toggle('on', j <= i));
      $('#hAnio').textContent = h.anio || ''; $('#hFr').textContent = h.frase || ''; $('#hSub').textContent = h.sub || '';
      const cap = $('.hcap', s); cap.classList.remove('in'); void cap.offsetWidth; cap.classList.add('in');
      clearTimeout(hT);
      if (!pausa) hT = setTimeout(() => { if (document.body.contains(s)) ver(i + 1); }, (h.dur || 5) * 1000);
    };
    if (histVista || matchMedia('(prefers-reduced-motion: reduce)').matches) fin(); else ver(0);
    histVista = true;
    const aCifras = () => { const c = $('#cifras'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    $('#hSal').onclick = () => { fin(); aCifras(); };
    $('#hGo').onclick = aCifras;
    $('#hRe').onclick = () => { pausa = false; $('#hPau').textContent = 'Pausa'; ver(0); };
    $('#hPau').onclick = () => { pausa = !pausa; $('#hPau').textContent = pausa ? 'Seguir' : 'Pausa'; if (pausa) clearTimeout(hT); else ver(i + 1); };
    dots.forEach((d, k) => { d.onclick = () => { pausa = false; $('#hPau').textContent = 'Pausa'; ver(k); }; });
    const recuperar = $('#hRestaurar'); if (recuperar) recuperar.onclick = () => { histVista = false; op('portada', { oculta: !POR().oculta }, POR().oculta ? 'Historia de inicio activada.' : 'Historia de inicio oculta al tribunal.'); };
    const oc = $('#hOc'); if (oc) oc.onchange = () => op('portada', { oculta: !oc.checked }, oc.checked ? 'La historia se verá en la web del tribunal.' : 'La historia ya no se verá en la web del tribunal.');
  }
  function htmlHitos() {
    const H = POR().hitos || [];
    if (!H.length) return '';
    return `<section class="hit"><h2>Mi trayectoria</h2><div class="hit-l" style="grid-template-columns:repeat(${H.length},minmax(0,1fr))">${H.map(([a, t]) => `<button class="hit-p" data-a="${esc(a)}" title="Ver lo que hice en ${esc(a)}"><i></i><b>${esc(a)}</b><span>${esc(t)}</span></button>`).join('')}</div></section>`;
  }
  function htmlSobreMi() {
    const l = entradas('R');
    if (!l.length) return '';
    return `<details class="sobre"><summary>Sobre mí</summary><div class="sobre-t">${l.flatMap((m) => m.filas.flat()).filter((p) => p.v && (trabajo || !/x{3,}/i.test(p.v))).map((p) => `<p>${p.e ? `<b>${esc(p.e)}:</b> ` : ''}${conEnlaces(p.v)}</p>`).join('')}</div></details>`;
  }
  function irTrayectoria(a) {
    anioSel = +a || null;
    const it = items.find((x) => x.dataset.cd === 'T');
    elegir(it || null, 'T', 'Trayectoria');
  }
  function pintarInicio() {
    $('#sel1').textContent = CONCURSO;
    $('#sel2').textContent = nombrePersona();
    const oc = P.datos.ocultos || [];
    const lin = (a) => {
      const l = todasDe(a.cod), n = l.length;
      if (oc.includes(a.cod) || (!trabajo && !n)) return '';
      const ok = l.filter((m) => m.pdfs.some((p) => p.nivel === 'alta')).length;
      const sinPdf = a.sinNum && a.cod !== '3.2' && a.cod !== '3.3' && a.cod !== '3.4';
      return `<button class="ilin" data-ic="${esc(a.cod)}"><span class="inom">${esc(nombreDe(a.cod))}</span><span class="icu">${trabajo && !sinPdf && n ? `${ok} de ${n} con PDF confirmado` : (a.sinNum ? '' : n)}</span>${trabajo && !sinPdf && n ? `<span class="ibar"><span style="width:${Math.round(ok / n * 100)}%"></span></span>` : ''}</button>`;
    };
    const grupos = window.ARBOL.filter((g) => g.gr !== 'Por decidir' && !g.directo).map((g) => {
      const h = g.aps.map(lin).join('');
      return h ? `<section class="ig"><h2>${esc(g.gr)}</h2>${h}</section>` : '';
    }).join('');
    $('#meritos').innerHTML = bandaDescargas() + (trabajo ? `<div class="fil historia-preferencias"><button class="bs" id="hRestaurar">${POR().oculta ? 'Activar vídeo / historia de inicio' : 'Ocultar vídeo / historia al tribunal'}</button><span class="cuenta">${POR().oculta ? 'Actualmente oculto al tribunal' : 'Visible al tribunal'}</span></div>` : '') + htmlHistoria() + `<div id="cifras">${htmlIndicadores()}</div>` + htmlHitos() + htmlSobreMi() + `<h2 class="indt">Índice del currículum</h2><div class="portada"><div><p class="pcvn">Currículum vitae normalizado (CVN)</p><p class="pdet">Cada apartado sigue los títulos, epígrafes y orden del CVN. Pulsa uno para verlo con sus documentos.</p></div>${htmlFoto()}</div><div class="indice">${grupos}</div>`;
    $$('[data-ic]').forEach((b) => { b.onclick = () => irA(b.dataset.ic); });
    { const bd = $('#dcvAbrirBanda'); if (bd) bd.onclick = abrirDescargas; }
    $$('.hit-p').forEach((b) => { b.onclick = () => irTrayectoria(b.dataset.a); });
    ligarFoto();
    ligarIndicadores();
    ligarEnlaces($('#meritos'));
    arrancarHistoria();
  }
  // ---------- Trayectoria (v0.17): río de méritos por bloque, etapas e hitos ----------
  // Sin listas largas: el año se abre con un botón por bloque y la lista solo sale si se pide.
  const BLQ_COL = { Perfil: '#8A8F98', Formación: '#BA7517', Docencia: '#1D9E75', Investigación: '#2F6FB0', Transferencia: '#D85A30', Gestión: '#4E6A8E', 'Otros méritos': '#9B6BB3', Complementos: '#B4B2A9' };
  let trOcultos = new Set(), trAbierto = null, trAnimar = true;
  function bloqueDe(m) {
    const c = m.vista ? 'v:' + m.vista : m.cod;
    for (const [t, l, cd] of MENU) { if (cd === c) return t; if ((l || []).some((o) => o[0] === c)) return t; }
    const g = window.ARBOL.find((x) => x.aps.some((a) => a.cod === m.cod));
    return g ? window.ARBOL.corto[g.gr] || g.gr : 'Otros méritos';
  }
  // Etapas: salen de los hitos de la portada (universidad en la que empieza cada etapa).
  function etapas(a0, a1) {
    const H = (POR().hitos || []).map(([a, t]) => [+a, t]);
    const ini = [['Almería', /almer/i], ['Extremadura', /extremadura/i], ['Murcia', /murcia/i]].map(([n, re]) => { const h = H.find(([, t]) => re.test(t)); return h ? [h[0], n] : null; }).filter(Boolean).sort((x, y) => x[0] - y[0]);
    if (!ini.length) return [];
    const e = [[a0, ini[0][0], 'Formación']];
    ini.forEach(([a, n], i) => e.push([a, i + 1 < ini.length ? ini[i + 1][0] : a1 + 1, `Universidad de ${n}`]));
    return e.filter(([x, y]) => y > x);
  }
  // Colores oficiales (manuales de identidad): UAL Pantone 653 C, UEx Pantone 339, UM Pantone 187.
  const UNI_COL = { Almería: '#316094', Extremadura: '#00B28C', Murcia: '#BD2A33' };
  const colEt = (n) => { const k = Object.keys(UNI_COL).find((u) => String(n).includes(u)); return k ? UNI_COL[k] : null; };
  // Atributos del fondo de una etapa y de su rótulo: color de la universidad o el gris de siempre.
  const etRect = (n, i) => { const c = colEt(n); return c ? `class="rio-et uni" style="--c:${c}"` : `class="rio-et ${i % 2 ? 'par' : ''}"`; };
  const etTxt = (n) => { const c = colEt(n); return c ? `class="rio-etn uni" style="--c:${c}"` : 'class="rio-etn"'; };
  // Mezcla un color con blanco (f = parte de blanco): fondo claro para letras negras.
  const claro = (hex, f) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - f) + 255 * f).toString(16).padStart(2, '0')).join('');
  function pintarTrayectoria() {
    $('#sel1').textContent = 'Trayectoria';
    $('#sel2').textContent = 'Mi carrera, año a año';
    const oc = P.datos.ocultos || [];
    const ms = P.datos.meritos.filter((m) => publico(m) && !m.dato && m.cod !== 'R' && !oc.includes(m.cod) && (trabajo || m.vista !== 'sinubicar') && /^(19|20)\d\d$/.test(m.anio));
    if (!ms.length) { $('#meritos').innerHTML = '<p class="vacio">Aún no hay méritos con año.</p>'; return; }
    const blq = new Map(ms.map((m) => [m.id, bloqueDe(m)]));
    const bloques = Object.keys(BLQ_COL).filter((b) => ms.some((m) => blq.get(m.id) === b));
    const a0 = Math.min(...ms.map((m) => +m.anio)), a1 = Math.max(...ms.map((m) => +m.anio));
    const anios = []; for (let a = a0; a <= a1; a++) anios.push(a);
    const cuenta = new Map(anios.map((a) => [a, Object.fromEntries(bloques.map((b) => [b, 0]))]));
    ms.forEach((m) => { cuenta.get(+m.anio)[blq.get(m.id)]++; });
    const vis = bloques.filter((b) => !trOcultos.has(b));
    const totA = (a) => vis.reduce((s, b) => s + cuenta.get(a)[b], 0);
    const max = Math.max(1, ...anios.map(totA));
    const hitos = new Map((POR().hitos || []).map(([a, t]) => [+a, t]));
    if (!anioSel || anioSel < a0 || anioSel > a1) anioSel = [...hitos.keys()].filter((a) => a >= a0 && a <= a1).pop() || a1;
    // Geometría. Los hitos se reparten en filas para que sus textos no se pisen.
    // v0.17: el dibujo usa el ancho real de la pantalla (escala 1:1), así no se agranda y cabe entero.
    const W = Math.max(900, Math.round(($('#meritos').clientWidth || 1022) - 22)), X = (a) => 30 + ((a - a0) * (W - 60)) / Math.max(1, a1 - a0);
    const filasH = [], posH = [...hitos].filter(([a]) => a >= a0 && a <= a1).sort((p, q) => p[0] - q[0]).map(([a, t]) => {
      const x = X(a), txt = t.length > 60 ? t.slice(0, 59) + '…' : t, w = txt.length * 6.9 + 30, izq = x + w > W - 4;
      const [i0, i1] = izq ? [x - w, x] : [x, x + w];
      let f = filasH.findIndex((fin) => i0 > fin + 6); if (f < 0) { f = filasH.length; filasH.push(-1e9); }
      filasH[f] = i1;
      return { a, t, txt, x, f, izq };
    });
    const top = 52 + filasH.length * 24, Hr = 170, bot = top + Hr, Y = (v) => bot - (v / max) * (Hr - 6);
    const curva = (pts) => { let d = `M${pts[0][0]},${pts[0][1]}`; for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], mx = (x0 + x1) / 2; d += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`; } return d; };
    let base = anios.map(() => 0), capas = '';
    vis.forEach((b) => {
      const sup = anios.map((a, i) => base[i] + cuenta.get(a)[b]);
      const arriba = anios.map((a, i) => [X(a), Y(sup[i])]), abajo = anios.map((a, i) => [X(a), Y(base[i])]).reverse();
      capas += `<path class="rio-c" data-b="${esc(b)}" d="${curva(arriba)} L${abajo[0][0]},${abajo[0][1]} ${curva(abajo).slice(1).replace(/^[^C]*/, '')} Z" fill="${BLQ_COL[b]}"/>`;
      base = sup;
    });
    const et = etapas(a0, a1);
    // Etapas al fondo; el nombre solo se escribe si cabe (si no, sale al pasar el ratón).
    const fondo = et.map(([x, y, n], i) => {
      const x1 = X(x) - (x === a0 ? 30 : 0), w = X(Math.min(y, a1 + 0.5)) - X(x) + (x === a0 ? 30 : 0), corto = n.replace('Universidad de ', '');
      const cab = n.length * 7.6 + 12 < w ? n : corto.length * 7.6 + 12 < w ? corto : '';
      return `<g><rect x="${x1}" y="18" width="${w}" height="${bot - 18}" ${etRect(n, i)}/><title>${esc(n)} (${x}–${Math.min(y, a1 + 1) - 1})</title>${cab ? `<rect class="rio-etp" x="${X(x) + 2}" y="22" width="${cab.length * 7.6 + 16}" height="20" rx="10" fill="${colEt(n) ? claro(colEt(n), 0.55) : '#e4e2dc'}"/><text x="${X(x) + 10}" y="36" ${etTxt(n)}>${esc(cab)}</text>` : ''}</g>`;
    }).join('');
    // Hitos: punto y etiqueta con el color de la universidad de ese año, letras negras (el ancho de la etiqueta se ajusta al texto al pintar).
    const flags = posH.map(({ a, t, txt, x, f, izq }) => {
      const y = 58 + f * 24, e = et.find(([p, q]) => a >= p && a < q), c = e && colEt(e[2]);
      return `<g class="rio-h" data-a="${a}" data-izq="${izq ? 1 : 0}" style="--c:${c || '#8A8F98'};--cl:${c ? claro(c, 0.55) : '#e4e2dc'}"><line x1="${x}" x2="${x}" y1="${y}" y2="${bot}" /><rect x="${izq ? x - 12 - txt.length * 6.9 - 16 : x + 9}" y="${y - 10}" width="${txt.length * 6.9 + 16}" height="20" rx="10"/><circle cx="${x}" cy="${y}" r="5"/><text x="${izq ? x - 20 : x + 17}" y="${y + 4}" text-anchor="${izq ? 'end' : 'start'}">${esc(txt)}</text><title>${a} · ${esc(t)}</title></g>`;
    }).join('');
    const ejes = anios.filter((a) => a % 5 === 0).map((a) => `<text x="${X(a)}" y="${bot + 18}" text-anchor="middle" class="lt-txt">${a}</text>`).join('');
    const zonas = anios.map((a) => `<rect class="rio-z" data-a="${a}" x="${X(a) - (W - 60) / Math.max(1, a1 - a0) / 2}" y="18" width="${(W - 60) / Math.max(1, a1 - a0)}" height="${bot - 18 + 20}"/>`).join('');
    const sel = `<line class="rio-sel" x1="${X(anioSel)}" x2="${X(anioSel)}" y1="18" y2="${bot}"/>`;
    const ley = bloques.map((b) => `<button class="rio-b ${trOcultos.has(b) ? 'off' : ''}" data-rb="${esc(b)}" style="--c:${BLQ_COL[b]}"><i></i>${esc(b)} <small>${ms.filter((m) => blq.get(m.id) === b).length}</small></button>`).join('');
    // Panel del año: un botón por bloque; la lista solo si se abre
    const delAnio = ms.filter((m) => +m.anio === anioSel);
    const porB = bloques.map((b) => [b, delAnio.filter((m) => blq.get(m.id) === b)]).filter(([, l]) => l.length);
    const panel = `<div class="rio-p"><div class="tr-cab"><button class="bs" id="trAnt" ${anioSel > a0 ? '' : 'disabled'} aria-label="Año anterior">‹</button><h2>${anioSel}<small>${delAnio.length} ${delAnio.length === 1 ? 'mérito' : 'méritos'}</small></h2><button class="bs" id="trSig" ${anioSel < a1 ? '' : 'disabled'} aria-label="Año siguiente">›</button>${hitos.has(anioSel) ? `<span class="tr-hito">${esc(hitos.get(anioSel))}</span>` : ''}</div>
      <div class="rio-bq">${porB.map(([b, l]) => `<button class="rio-k ${trAbierto === b ? 'on' : ''}" data-rk="${esc(b)}" style="--c:${BLQ_COL[b]}"><b>${l.length}</b><span>${esc(b)}</span></button>`).join('')}</div>
      ${trAbierto && porB.some(([b]) => b === trAbierto) ? `<div class="rio-l">${(() => { const l = porB.find(([b]) => b === trAbierto)[1], g = new Map(); l.forEach((m) => { const k = m.vista ? 'v:' + m.vista : m.cod; if (!g.has(k)) g.set(k, []); g.get(k).push(m); }); return [...g].map(([k, l2]) => `<div class="tr-ap"><span class="tr-apn">${esc(nombreDe(k))}</span>${l2.map((m) => `<button class="tr-m" data-cod="${esc(k)}" data-id="${m.id}">${esc(m.t)}</button>`).join('')}</div>`).join(''); })()}</div>` : ''}</div>`;
    $('#meritos').innerHTML = `<div class="rio-cab"><p class="rio-t">${ms.length.toLocaleString('es-ES', { useGrouping: 'always' })} méritos de ${a0} a ${a1}</p><div class="rio-ley">${ley}</div></div>
      <div class="rio ${trAnimar ? 'entra' : ''}"><svg viewBox="0 0 ${W} ${bot + 26}" role="img" aria-label="Méritos por año y bloque, con los hitos de la carrera">${fondo}<g class="rio-capas">${capas}</g>${ejes}${flags}${sel}${zonas}</svg><div class="rio-tip" hidden></div></div>${panel}`;
    trAnimar = false;
    $$('.rio-etp').forEach((r) => { const t = r.nextElementSibling; try { const w = t.getComputedTextLength(); if (w) r.setAttribute('width', w + 16); } catch { /* sin medida */ } });
    // Ajusta cada etiqueta de hito al ancho real de su texto.
    $$('.rio-h').forEach((g) => {
      const t = $('text', g), r = $('rect', g), x = +$('circle', g).getAttribute('cx');
      let w; try { w = t.getComputedTextLength() + 18; } catch { return; }
      if (!w || w < 20) return;
      r.setAttribute('width', w);
      r.setAttribute('x', g.dataset.izq === '1' ? x - 11 - w : x + 8);
    });
    // Interacción
    const ir = (a) => { anioSel = a; pintarTrayectoria(); };
    const tip = $('.rio-tip'), caja = $('.rio');
    $$('.rio-z').forEach((z) => {
      const a = +z.dataset.a;
      z.onclick = () => ir(a);
      z.onmousemove = (e) => {
        const c = cuenta.get(a), n = Object.values(c).reduce((s, v) => s + v, 0), r = caja.getBoundingClientRect();
        tip.innerHTML = `<b>${a}</b>${hitos.has(a) ? `<em>${esc(hitos.get(a))}</em>` : ''}<span>${n} ${n === 1 ? 'mérito' : 'méritos'}</span>${bloques.filter((b) => c[b]).map((b) => `<span><i style="background:${BLQ_COL[b]}"></i>${esc(b)} · ${c[b]}</span>`).join('')}`;
        tip.hidden = false;
        tip.style.left = Math.min(r.width - 200, Math.max(0, e.clientX - r.left + 14)) + 'px';
        tip.style.top = Math.max(0, e.clientY - r.top - 20) + 'px';
      };
      z.onmouseleave = () => { tip.hidden = true; };
    });
    $$('[data-rb]').forEach((b) => { b.onclick = () => { const k = b.dataset.rb; if (trOcultos.has(k)) trOcultos.delete(k); else if (vis.length > 1) trOcultos.add(k); pintarTrayectoria(); }; });
    $$('[data-rk]').forEach((b) => { b.onclick = () => { trAbierto = trAbierto === b.dataset.rk ? null : b.dataset.rk; pintarTrayectoria(); }; });
    const prev = anios.filter((a) => a < anioSel && ms.some((m) => +m.anio === a)).pop(), next = anios.find((a) => a > anioSel && ms.some((m) => +m.anio === a));
    $('#trAnt').onclick = () => prev && ir(prev);
    $('#trSig').onclick = () => next && ir(next);
    $$('.tr-m').forEach((b) => {
      b.onclick = () => {
        irA(b.dataset.cod);
        setTimeout(() => { const e = $(`.merito[data-id="${b.dataset.id}"]`); if (e) { e.scrollIntoView({ block: 'center' }); e.classList.add('destaca'); setTimeout(() => e.classList.remove('destaca'), 2200); } }, 60);
      };
    });
  }
  function irA(c) {
    const it = items.find((x) => x.dataset.cd === c || $(`[data-c="${c}"]`, x));
    elegir(it || null, c, nombreDe(c));
    // v0.17: un apartado del CVN repartido en opciones del menú se ve entero desde el índice.
    if (!it && actual && !actual.vista) { actual.cvn = true; pintarLista(); }
  }
  function pintarDeclaracion() {
    const d = P.datos.declaracion_veracidad, caja = $('#meritos');
    if (!d) { caja.innerHTML = '<p>Declaración pendiente de incorporar.</p>'; return; }
    caja.innerHTML = '<section class="aj"><p class="cuenta">Documento independiente del listado de méritos. ' + esc(d.estado) + '.</p>' + d.parrafos.map(p => '<p style="max-width:900px;line-height:1.8;margin:20px 0">' + esc(p) + '</p>').join('') + '<p style="margin-top:32px">En ________________________, a ____ de __________________ de ________.</p><p style="margin-top:48px">Firma: __________________________________</p><p>José Pino Ortega</p>' + (pdfsVisibles() && d.archivo ? '<button class="bs prim" id="abrirDeclaracion">Abrir PDF para fechar y firmar</button>' : '') + '</section>';
    const b = $('#abrirDeclaracion'); if (b) b.onclick = () => { if (window.api) window.api.abrir(d.archivo); else abrirVentana(d.archivo, d.titulo); };
  }

  function pintarLista() {
    const caja = $('#meritos');
    if (!actual) { caja.innerHTML = ''; return; }
    const y = $('#lista').scrollTop;
    if (actual.nuevos) { pintarNuevos(); $('#lista').scrollTop = y; return; }
    if (actual.clasif) { pintarClasif(); $('#lista').scrollTop = y; return; }
    if (actual.inicio) { pintarInicio(); $('#lista').scrollTop = y; return; }
    if (actual.tray) { pintarTrayectoria(); $('#lista').scrollTop = y; return; }
    if (actual.vista === 'declaracion') { pintarDeclaracion(); $('#lista').scrollTop = y; return; }
    if (actual.ficha) { pintarFicha(); $('#lista').scrollTop = y; ligarEnlaces(caja); return; }
    if (actual.bloque === 'Ajustes') { pintarAjustes(); return; }
    if (actual.c === 'g:oat') { caja.innerHTML = htmlOat(); ligarOat(caja); $$('.merito', caja).forEach(ligarMerito); ligarEnlaces(caja); $('#lista').scrollTop = y; return; }
    if (actual.c === 'g:dt') { caja.innerHTML = htmlDt(); ligarDt(caja); $$('.merito', caja).forEach(ligarMerito); ligarEnlaces(caja); $('#lista').scrollTop = y; return; }
    if (actual.c === 'g:pc') { caja.innerHTML = htmlPc(); ligarPc(caja); $$('.merito', caja).forEach(ligarMerito); ligarEnlaces(caja); $('#lista').scrollTop = y; return; }
    if (actual.c === 'g:dtd') { caja.innerHTML = htmlDtd(); ligarDtd(caja); $$('.merito', caja).forEach(ligarMerito); ligarEnlaces(caja); $('#lista').scrollTop = y; return; }
    if (actual.c === 'g:cmi') { caja.innerHTML = htmlCmi(); ligarCmi(caja); $$('.merito', caja).forEach(ligarMerito); ligarEnlaces(caja); $('#lista').scrollTop = y; return; }
    if (actual.c === 'g:cur') { caja.innerHTML = htmlCur(); ligarCur(caja); $$('.merito', caja).forEach(ligarMerito); ligarEnlaces(caja); $('#lista').scrollTop = y; return; }
    if (actual.c === 'g:tfe') { caja.innerHTML = htmlTFE(); ligarTFE(caja); $$('.merito', caja).forEach(ligarMerito); ligarEnlaces(caja); $('#lista').scrollTop = y; return; }
    if (actual.vista === 'internacional') { caja.innerHTML = htmlInternacional(); ligarInternacional(caja); $('#lista').scrollTop = y; return; }
    if ((VISTAS[actual.vista] || {}).coleccion) {
      caja.innerHTML = htmlPublicacionesProfesionales();
      ligarPublicacionesProfesionales(caja); $('#lista').scrollTop = y; return;
    }
    const esPub = actual.c === '6.2';
    const deAqui = () => (actual.vista ? entradasMenu(actual.cm) : actual.cvn ? todasDe(actual.c) : entradas(actual.c));
    if (actual.vista !== 'digitum') dgFiltro = null;
    let l = actual.c === 'PV' ? P.datos.meritos.filter((m) => m.nuevo) : esPub ? filtrarPubs(deAqui()) : deAqui();
    if (actual.vista === 'digitum' && dgFiltro) { const G = datosDigitum().grupos.find((g) => g.n === dgFiltro); if (G) { const ids = new Set(G.l.map((m) => m.id)); l = l.filter((m) => ids.has(m.id)); } else dgFiltro = null; }
    const herrAp = trabajo && actual.c && actual.c !== 'SC' && actual.c !== 'PV' ? `<div class="fil"><button class="bs prim" id="bNE">+ Añadir entrada</button>${actual.vista ? '' : '<button class="bs mal" id="bQA">Eliminar este apartado</button>'}</div>${actual.vista === 'sinubicar' ? '<p class="cuenta">Aquí están las entradas cuya carpeta de E: no dice dónde van, o que no tienen PDF. El tribunal no ve esta opción: usa «Mover a…» para llevar cada una a su sitio.</p>' : ''}${quitando ? `<div class="quita"><b>${l.length ? `Tiene ${l.length} ${l.length === 1 ? 'entrada' : 'entradas'}. ¿Qué hago con ${l.length === 1 ? 'ella' : 'ellas'}?` : '¿Eliminar este apartado?'}</b>${l.length ? `<select class="bs" id="qD" aria-label="Mover a">${opcionesAp()}</select><button class="bs" id="qM">Mover y eliminar</button>` : ''}<button class="bs mal" id="qB">${l.length ? 'Eliminar todo' : 'Eliminar'}</button><button class="bs" id="qN">Cancelar</button></div>` : ''}` : '';
    const avisoC0 = actual.c === 'C.0' && trabajo ? '<p class="cuenta">Estaban en el Word y no se han encontrado en el CVN. El tribunal no las ve, salvo las que marques «Mostrar al tribunal».</p>' : '';
    const verCuenta = trabajo && !APD(actual.c).sinNum;
    const avisoSC = actual.c === 'SC' && trabajo ? `<div class="clas-ban"><div><b>Clasificación automática</b><span>El programa lee cada documento, propone dónde va y tú confirmas.</span></div><button class="bs prim" id="bClasSC">Clasificar automáticamente</button></div>` : '';
    // v0.17: justificantes automáticos. El programa busca en E: el PDF de cada entrada sin justificante y tú solo validas.
    const clave = actual.cm || actual.c, sinJust = trabajo && actual.c !== 'SC' && actual.c !== 'PV' ? l.filter((m) => !m.nota && !m.dato && !m.pdfs.length) : [];
    if (propJ && propJ.k !== clave) propJ = null;
    const htmlPJ = !sinJust.length && !propJ ? '' : propJ ? htmlPropJ() : `<div class="pj-ban"><div><b>${sinJust.length} ${sinJust.length === 1 ? 'entrada sin justificante' : 'entradas sin justificante'}</b><span>El programa busca en E: el documento de cada una y te lo propone. Tú solo validas.</span></div><button class="bs prim" id="bPJ">Buscar justificantes automáticamente</button></div>`;
    caja.innerHTML = (esPub ? (LIBROS_V.has(actual.vista) ? htmlResumenLibros(l) : htmlBiblio()) + htmlFiltroPubs() : '') + (LIBROS_OTROS.has(actual.vista) ? htmlResumenLibros(l) : '') + (actual.vista === 'indicadores' ? htmlIndicadoresCalidad(l) + htmlBiblio() : '') + (TESIS_V.has(actual.vista) ? htmlResumenTesis(l) : '') + (actual.vista === 'grupos' ? htmlLiderazgo() : '') + (actual.vista === 'software' ? htmlDesarrollo() : '') + (actual.vista === 'catedras' ? htmlCatedra() : '') + (actual.vista === 'digitum' ? htmlDigitum() + (dgFiltro ? `<div class="dg-fil" id="dgLista"><span>Mostrando solo la colección <b>${esc(dgFiltro)}</b> · ${l.length} documentos</span><button class="bs" id="dgTodas">Ver todas ×</button></div>` : '<div id="dgLista"></div>') : '') + avisoSC + herrAp + htmlPJ + avisoC0 + (l.length ? (verCuenta ? `<p class="cuenta">${l.length} ${l.length === 1 ? 'entrada' : 'entradas'}${esPub && l.length !== deAqui().length ? ` de ${deAqui().length}` : ''}</p>` : '') + (actual.c === '4.1' && !actual.vista && P.datos.docencia_horas ? htmlHoras() : LINEA[actual.c] && actual.vista !== 'sinubicar' && actual.vista !== 'digitum' && actual.vista !== 'hoja_servicios' ? htmlLinea(actual.c, l) : '') + (APD(actual.c).tabla && actual.vista !== 'hoja_servicios' ? htmlTabla(l) : '') + (actual.vista === 'premios' ? htmlPremiosDistinciones(l) : actual.vista === 'experiencia_deportiva' ? htmlExperienciaDeportiva(l) : actual.c === '4.2' && !actual.vista ? htmlGruposTFE(l) : conNumVista(l, () => l.map(esPub ? htmlPub : htmlMerito).join(''))) : actual.c === 'SC' && trabajo && P.datos.sin_merito.length ? '' : '<p class="vacio">Este apartado no tiene entradas.</p>');
    const bN = $('#bNE'); if (bN) bN.onclick = async () => { const r = await op('nuevo', { cod: actual.vista ? actual.cm : actual.c }, 'Entrada añadida.'); if (r) { const e = $(`.merito[data-id="${r.id}"]`); if (e) { e.scrollIntoView({ block: 'center' }); const c = $('.val.ed', e); if (c) c.click(); } } };
    $$('[data-ir]', caja).forEach((t) => { t.onclick = () => { const e = $(`.merito[data-id="${t.dataset.ir}"]`); if (e) e.scrollIntoView({ block: 'start', behavior: 'smooth' }); }; });
    const bQ = $('#bQA'); if (bQ) bQ.onclick = () => { quitando = !quitando; pintarLista(); };
    const qN = $('#qN'); if (qN) qN.onclick = () => { quitando = false; pintarLista(); };
    const fin = async (destino) => { const c = actual.c; quitando = false; const r = await op('eliminarApartado', { cod: c, destino }, destino ? `Apartado eliminado. Sus entradas están en ${nombreDe(destino)}.` : 'Apartado eliminado. Sus PDF siguen en Sin clasificar.'); if (r) { actual = null; irInicio(); } };
    const qB = $('#qB'); if (qB) qB.onclick = () => fin(null);
    const qM = $('#qM'); if (qM) qM.onclick = () => fin($('#qD').value);
    $('#lista').scrollTop = y;
    $$('.merito', caja).forEach(ligarMerito);
    ligarEnlaces(caja);
    if (esPub || actual.vista === 'indicadores') ligarPubs(caja);
    ligarLinea(caja);
    ligarHoras(caja);
    $$('[data-tfe]', caja).forEach((b) => { b.onclick = () => { const g = $(`#tfe-${b.dataset.tfe}`, caja); if (g) g.scrollIntoView({ block: 'start', behavior: 'smooth' }); }; });
    const bCS = $('#bClasSC'); if (bCS) bCS.onclick = () => irClasificar('sueltos');
    ligarPropJ(caja, sinJust, clave);
    if (actual.vista === 'software') ligarDesarrollo(caja);
    if (actual.vista === 'catedras') ligarCatedra(caja);
    if (actual.vista === 'digitum') ligarDigitum(caja);
    $$('[data-irrel]', caja).forEach((b) => { b.onclick = () => { const m = P.datos.meritos.find((x) => String(x.id) === b.dataset.irrel); if (!m) return; const c = m.vista ? 'v:' + m.vista : m.cod; if (c !== actual.c) { irA(c); setTimeout(() => irMerito(String(m.id)), 150); } else irMerito(String(m.id)); }; });
    $$('[data-irart]', caja).forEach((b) => { b.onclick = () => { const id = b.dataset.irart; irA('v:articulos'); setTimeout(() => { const e = $(`[data-id="${id}"]`); if (e) { e.scrollIntoView({ block: 'center' }); e.classList.add('destaca'); setTimeout(() => e.classList.remove('destaca'), 2200); } }, 120); }; });
    if (actual.c === 'SC' && trabajo) pintarDocs();
  }
  // ---------- Línea temporal arriba del apartado: se construye con las fechas de cada mérito ----------
  // «cursos»: una columna por curso académico. «anual»: una columna por año. «barras»: una barra por entrada, de inicio a fin.
  // El color sale de la universidad («uni»), del papel en el proyecto («rol») o es uno solo («uno»).
  const LINEA = {
    '2.2': { modo: 'barras', color: 'uni' },
    // v0.17: 3.4 sin gráfico (casi todo es de dos años). Línea de puntos con las etapas al fondo.
    '3.5': { modo: 'anual', color: 'uni', que: 'cursos' },
    '4.4': { modo: 'anual', color: 'uni', que: 'cursos y seminarios' },
    '4.5': { modo: 'anual', color: 'mat', que: 'materiales' },
    '4.6': { modo: 'barras', color: 'uni' },
    '6.4': { modo: 'anual', color: 'uno', que: 'trabajos' },
    '4.1': { modo: 'cursos', color: 'uni' },
    '4.2': { modo: 'anual', color: 'tipo', que: 'trabajos dirigidos' }, // v0.17: tesis, TFM y TFG por separado
    '5.2': { modo: 'barras', color: 'rol' },
    '5.3': { modo: 'barras', color: 'rol' },
    '6.3': { modo: 'anual', color: 'uno', que: 'trabajos' },
  };
  const COLORES = {
    uni: [['A', /almer/i, 'Almería', '#316094'], ['E', /extremadura/i, 'Extremadura', '#00B28C'], ['M', /murcia/i, 'Murcia', '#BD2A33'], ['O', /./, 'Otras entidades', '#888780']],
    rol: [['IP', null, 'Investigador principal', '#D85A30'], ['IN', null, 'Investigador', '#7F77DD']],
    uno: [['T', null, 'Trabajos presentados', '#1D9E75']],
    mat: [['LI', null, 'Libros', '#2F6FB0'], ['CA', null, 'Capítulos', '#7F77DD'], ['VI', null, 'Vídeos y materiales en DIGITUM', '#1D9E75'], ['OT', null, 'Otros materiales', '#888780']],
    tipo: [['TD', null, 'Tesis doctorales', '#D85A30'], ['TM', null, 'Trabajos fin de máster', '#7F77DD'], ['TG', null, 'Trabajos fin de grado', '#1D9E75'], ['X', null, 'Otros trabajos dirigidos', '#888780']],
  };
  // ---------- 4.2: tesis, TFM y TFG, cada uno en su bloque (v0.17) ----------
  const TIPOS_TFE = [['TD', 'Tesis doctorales', 'tesis'], ['TM', 'Trabajos fin de máster', 'TFM'], ['TG', 'Trabajos fin de grado', 'TFG'], ['X', 'Sin tipo indicado', 'sin tipo']];
  const tipoTFE = (m) => {
    const t = celdaDe(m, /^Tipo de proyecto$/i);
    return /tesis/i.test(t) ? 'TD' : /m[áa]ster/i.test(t) ? 'TM' : /grado/i.test(t) ? 'TG' : 'X';
  };
  const resumenTFE = (l) => TIPOS_TFE.map(([k, , c]) => [l.filter((m) => tipoTFE(m) === k).length, c]).filter(([n, c]) => n && (c !== 'sin tipo' || trabajo)).map(([n, c]) => `${n} ${c}`).join(' · ');
  // ---------- Internacionalización (v0.17): panel calculado con OpenAlex y con los méritos ----------
  const PAISES = { CR: 'Costa Rica', PT: 'Portugal', BR: 'Brasil', CO: 'Colombia', CL: 'Chile', EC: 'Ecuador', US: 'Estados Unidos', IT: 'Italia', AU: 'Australia', TR: 'Turquía', GB: 'Reino Unido', AR: 'Argentina', PL: 'Polonia', RO: 'Rumanía', NO: 'Noruega', MX: 'México', FR: 'Francia', AD: 'Andorra', AT: 'Austria', PE: 'Perú', NI: 'Nicaragua', MY: 'Malasia', DE: 'Alemania', NL: 'Países Bajos', CH: 'Suiza', CA: 'Canadá', VE: 'Venezuela', UY: 'Uruguay', CN: 'China', JP: 'Japón' };
  const PAIS_RE = { CR: /costa\s*rica|heredia|san ram[oó]n/i, PT: /portugal|lisboa|oporto|\bporto\b|castelo branco|tr[aá]s[- ]os[- ]montes|portuguesa/i, BR: /brasil|brazil|pernambuco|para[ií]ba|florian[oó]polis|jo[aã]o pessoa|santa catarina/i, CO: /colombia|bogot[aá]|antioquia/i, CL: /\bchile\b/i, EC: /ecuador/i, US: /estados unidos|\busa\b|ee\.?\s*uu|acsm annual/i, IT: /italia|bolonia|bologna|sinut/i, PE: /per[uú]\b|los andes \(per/i, MX: /m[eé]xico/i, AR: /argentina|buenos aires/i, MY: /malasia|malaysia|terengganu/i, GB: /reino unido|united kingdom/i, FR: /francia|france/i, PL: /polonia|poland/i };
  const INT_V = { estancias: 'Estancias', estancias_t: 'Estancias de transferencia', plenarias: 'Ponencias plenarias', ponencias: 'Ponencias invitadas', comunicaciones: 'Comunicaciones', jornadas: 'Jornadas y seminarios', trib_tesis: 'Tribunales de tesis', tesis: 'Tesis dirigidas', proyectos: 'Proyectos de I+D+i', redes: 'Redes', cursos_inv: 'Cursos impartidos', comite_cientifico: 'Comité científico', comite_organizador: 'Comité organizador', dir_congresos: 'Dirección de congresos', evaluacion: 'Evaluación', ayudas: 'Ayudas y becas', creacion: 'Creación de titulación' };
  let interAbierto = null;
  function datosInternacional() {
    const B = BIB(), obras = (B && B.obras) || [];
    const coaut = {}; let conPais = 0, inter = 0;
    obras.forEach((o) => { const p = new Set(o.paises || []); if (p.size) conPais++; if ([...p].some((x) => x !== 'ES')) inter++; p.forEach((x) => { if (x !== 'ES') coaut[x] = (coaut[x] || 0) + 1; }); });
    const art = obras.filter((o) => /article|review/.test(o.tipo)), ai = art.filter((o) => (o.paises || []).some((x) => x !== 'ES')), an = art.filter((o) => !ai.includes(o));
    const media = (l) => (l.length ? l.reduce((t, o) => t + (o.citas || 0), 0) / l.length : 0);
    const mer = {};
    P.datos.meritos.forEach((m) => {
      if (!INT_V[m.vista] || !(trabajo || publico(m))) return;
      const t = m.t + ' ' + m.filas.flat().map((p) => p.v).join(' ');
      for (const [k, re] of Object.entries(PAIS_RE)) if (re.test(t)) (mer[k] = mer[k] || []).push(m);
    });
    const paises = [...new Set([...Object.keys(coaut), ...Object.keys(mer)])].sort((a, b) => ((mer[b] || []).length * 3 + (coaut[b] || 0)) - ((mer[a] || []).length * 3 + (coaut[a] || 0)));
    return { obras: obras.length, conPais, inter, coaut, mer, paises, citasInt: media(ai), citasNac: media(an) };
  }
  function htmlInternacional() {
    const D = datosInternacional();
    const cuenta = (v) => new Set(Object.values(D.mer).flat().filter((m) => m.vista === v).map((m) => m.id)).size;
    const pctTot = D.obras ? Math.round((D.inter / D.obras) * 100) : 0, pctPais = D.conPais ? Math.round((D.inter / D.conPais) * 100) : 0;
    const caja = (n, t, s) => (n ? `<div class="rl-k"><b>${n}</b><span>${t}</span>${s ? `<small>${s}</small>` : ''}</div>` : '');
    const ks = `<div class="rl-ks">${caja(D.paises.length, 'países con colaboración', 'coautoría o actividad')}${caja(fnum(D.inter), 'trabajos con coautores de otros países', `${pctTot} % del total · ${pctPais} % de los que tienen país`)}${D.citasInt ? caja(fnum(D.citasInt, 1), 'citas medias de esos artículos', `frente a ${fnum(D.citasNac, 1)} de los demás`) : ''}${caja(cuenta('estancias') + cuenta('estancias_t'), 'estancias en el extranjero')}${caja(cuenta('trib_tesis'), 'tribunales de tesis internacionales')}${caja(cuenta('tesis'), 'tesis dirigidas en el extranjero')}${caja(cuenta('plenarias') + cuenta('ponencias'), 'ponencias en el extranjero')}${caja(cuenta('proyectos') + cuenta('redes'), 'proyectos y redes con socios extranjeros')}</div>`;
    const max = Math.max(1, ...D.paises.map((k) => (D.coaut[k] || 0))), maxM = Math.max(1, ...D.paises.map((k) => (D.mer[k] || []).length));
    const filas = D.paises.map((k) => {
      const c = D.coaut[k] || 0, l = D.mer[k] || [], abierto = interAbierto === k;
      const porV = {}; l.forEach((m) => { (porV[m.vista] = porV[m.vista] || []).push(m); });
      const det = abierto ? `<div class="int-det">${Object.entries(porV).map(([v, ms]) => `<div class="int-g"><b>${esc(INT_V[v])}</b>${ms.map((m) => `<button class="tr-m" data-cod="v:${esc(v)}" data-id="${m.id}">${esc((m.anio ? m.anio + ' · ' : '') + m.t.slice(0, 140))}</button>`).join('')}</div>`).join('') || '<p class="cuenta">Solo coautorías en artículos.</p>'}</div>` : '';
      return `<div class="int-f ${abierto ? 'on' : ''}"><button class="int-p" data-pais="${k}"><span class="int-n">${esc(PAISES[k] || k)}</span><span class="int-b"><i style="width:${(c / max) * 100}%"></i></span><span class="int-c">${c ? `${c} ${c === 1 ? 'trabajo' : 'trabajos'}` : ''}</span><span class="int-b m"><i style="width:${(l.length / maxM) * 100}%"></i></span><span class="int-c">${l.length ? `${l.length} ${l.length === 1 ? 'mérito' : 'méritos'}` : ''}</span></button>${det}</div>`;
    }).join('');
    return `<div class="rl">${ks}<p class="rl-f">Coautoría: OpenAlex (países de las instituciones de los coautores). Méritos: estancias, ponencias, tribunales, tesis, proyectos y redes que mencionan el país.</p></div>
      <section class="int"><div class="int-cab"><span>País</span><span>Coautorías (trabajos)</span><span></span><span>Méritos en el expediente</span><span></span></div>${filas}<p class="cuenta">Pulsa un país para ver sus méritos; pulsa un mérito para ir a su ficha.</p></section>`;
  }
  function ligarInternacional(caja) {
    $$('[data-pais]', caja).forEach((b) => { b.onclick = () => { interAbierto = interAbierto === b.dataset.pais ? null : b.dataset.pais; pintarLista(); }; });
    $$('.int .tr-m', caja).forEach((b) => { b.onclick = () => { irA(b.dataset.cod); setTimeout(() => { const e = $(`[data-id="${b.dataset.id}"]`); if (e) { e.scrollIntoView({ block: 'center' }); e.classList.add('destaca'); setTimeout(() => e.classList.remove('destaca'), 2200); } }, 120); }; });
  }
  // ---------- Desarrollo tecnológico (v0.17): «Del conocimiento a la herramienta», arriba de «Software científico» ----------
  // Líneas de investigación: se cuentan los trabajos de OpenAlex por palabras del título. Las herramientas salen de las fichas.
  const DT_L = [
    { n: 'Carga externa y tecnología inercial', re: /inertial|accelerom|gnss|gps|wimu|load|tracking|wearable|device|technolog/i, c: '#1D9E75' },
    { n: 'Fútbol y rendimiento', re: /soccer|football|futsal/i, c: '#378ADD' },
    { n: 'Arbitraje en rugby 7', re: /rugby|referee/i, c: '#7F77DD' },
    { n: 'Carga interna y salud cardiovascular', re: /heart rate|hrv|blood pressure|cardiovascular|physiolog|internal load|lactate/i, c: '#D4537E' },
    { n: 'Ejercicio y cáncer', re: /cancer|oncolog|breast/i, c: '#EF9F27' },
  ];
  const DT_V = ['software', 'datos_abiertos', 'plataformas_web', 'apps_moviles'];
  let dtDatos = null;
  function datosDesarrollo() {
    const B = BIB(), obras = (B && B.obras) || [];
    const campo = (m, e) => { const p = m.filas.flat().find((x) => x.e === e); return p ? p.v : ''; };
    const lineas = DT_L.map((l) => { const s = obras.filter((o) => l.re.test(o.titulo || '')); const ys = s.map((o) => +o.anio).filter(Boolean); return { ...l, t: s.length, d: ys.length ? Math.min(...ys) : null, p: [] }; });
    const prods = [];
    P.datos.meritos.filter((m) => DT_V.includes(m.vista) && (trabajo || publico(m))).forEach((m) => {
      const ln = campo(m, 'Línea de investigación');
      let i = lineas.findIndex((l) => l.n === ln);
      if (i < 0) { lineas.push({ n: ln || 'Otras', re: null, c: '#888780', t: 0, d: null, p: [] }); i = lineas.length - 1; }
      prods.push({ m, i, nom: m.t.replace(/^SportsLabResearch\s+/i, ''), doi: campo(m, 'DOI'), tipo: campo(m, 'Tipo'), ver: campo(m, 'Versión'), lic: campo(m, 'Licencia') });
    });
    prods.sort((a, b) => a.i - b.i);
    prods.forEach((p, k) => lineas[p.i].p.push(k));
    const L = lineas.filter((l) => l.p.length);
    const porAnio = {}; obras.forEach((o) => { if (o.anio) porAnio[o.anio] = (porAnio[o.anio] || 0) + 1; });
    const ys = Object.keys(porAnio).map(Number), a0 = ys.length ? Math.min(...ys) : new Date().getFullYear(), a1 = new Date().getFullYear();
    return { L, prods, obras: obras.length, citas: obras.reduce((t, o) => t + (o.citas || 0), 0), a0, a1, porAnio, conDoi: prods.filter((p) => p.doi).length };
  }
  function htmlDesarrollo() {
    const D = (dtDatos = datosDesarrollo());
    if (!D.prods.length) return '';
    const py = (k) => 30 + k * 33, ly = (l) => (py(l.p[0]) + py(l.p[l.p.length - 1])) / 2, H = py(D.prods.length - 1) + 30;
    const corta = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
    let flujos = '', lins = '', pros = '';
    D.L.forEach((l, i) => {
      const y1 = ly(l);
      l.p.forEach((k) => { const y2 = py(k); flujos += `<path class="dt-fl" data-l="${i}" d="M282 ${y1} C370 ${y1} 355 ${y2} 438 ${y2}" stroke="${l.c}" stroke-width="${Math.max(2, Math.sqrt(l.t) * 1.1).toFixed(1)}" style="animation-delay:${(0.2 + i * 0.15).toFixed(2)}s"/>`; });
      lins += `<g class="dt-ln" data-l="${i}"><rect x="20" y="${y1 - 26}" width="262" height="52" rx="8" fill="${l.c}" fill-opacity=".13" stroke="${l.c}" stroke-width=".8"/><rect x="20" y="${y1 - 26}" width="5" height="52" rx="2" fill="${l.c}"/><text x="34" y="${y1 - 6}" class="dt-t1">${esc(corta(l.n, 38))}</text><text x="34" y="${y1 + 13}" class="dt-t2">${l.t ? `${fnum(l.t)} trabajos${l.d ? ` · desde ${l.d}` : ''}` : ''}</text></g>`;
    });
    D.prods.forEach((p, k) => {
      const y = py(p.i >= 0 ? k : k), c = D.L.find((l) => l.p.includes(k)).c, li = D.L.findIndex((l) => l.p.includes(k));
      pros += `<g class="dt-pn" data-k="${k}" data-l="${li}" style="animation-delay:${(1 + k * 0.08).toFixed(2)}s"><rect x="438" y="${y - 14}" width="222" height="28" rx="14" fill="#fff" stroke="${c}" stroke-width="1.2"/><circle cx="454" cy="${y}" r="5" fill="${c}"/><text x="466" y="${y}" class="dt-t3">${esc(corta(p.nom, p.doi ? 23 : 28))}</text>${p.doi ? `<text x="648" y="${y}" class="dt-doi">DOI</text>` : ''}</g>`;
    });
    const max = Math.max(1, ...Object.values(D.porAnio));
    let barras = '';
    for (let a = D.a0; a <= D.a1; a++) { const n = D.porAnio[a] || 0; barras += `<i data-a="${a}" title="${a}: ${n} ${n === 1 ? 'trabajo' : 'trabajos'}" style="height:${Math.max(2, (n / max) * 46)}px"></i>`; }
    const anios = D.a1 - D.a0;
    const k = (n, t, rojo) => `<div class="dt-k${rojo ? ' r' : ''}"><b data-n="${n}">${fnum(n)}</b><span>${t}</span></div>`;
    return `<section class="dt">
      <div class="dt-ks">${anios ? k(anios, 'años investigando') : ''}${D.obras ? `<em>·</em>${k(D.obras, 'trabajos publicados')}<em>·</em>${k(D.citas, 'citas')}` : ''}<em class="fl">→</em>${k(D.prods.length, D.prods.length === 1 ? 'herramienta propia' : 'herramientas propias', 1)}</div>
      <p class="dt-lema">Del conocimiento a la herramienta</p>
      <p class="dt-txt">El conocimiento acumulado en ${anios ? `${anios} años` : 'años'} de investigación sobre tecnología aplicada al deporte y la salud ha desembocado en el desarrollo de herramientas propias de software científico y datos abiertos, publicadas en acceso abierto${D.conDoi ? ` y, en ${D.conDoi} casos, con identificador persistente (DOI) en Zenodo` : ''}.</p>
      <svg class="dt-sv" viewBox="0 0 680 ${H}" role="img" aria-label="Líneas de investigación unidas con las herramientas que nacieron de ellas">${flujos}${lins}${pros}</svg>
      <div class="dt-h">${barras}</div><div class="dt-he"><span>${D.a0}</span><span>Trabajos publicados por año</span><span>${D.a1}</span></div>
      <div class="dt-info" id="dtInfo">Pasa por una línea para ver qué herramientas nacieron de ella; pulsa una herramienta para ir a su ficha.</div>
    </section>`;
  }
  function ligarDesarrollo(caja) {
    const sec = $('.dt', caja); if (!sec || !dtDatos) return;
    const D = dtDatos, info = $('#dtInfo', sec), base = info.innerHTML;
    setTimeout(() => sec.classList.add('listo'), 1000 + D.prods.length * 80 + 600);
    const hi = (i) => {
      $$('[data-l]', sec).forEach((e) => e.classList.toggle('dim', i >= 0 && +e.dataset.l !== i));
      $$('.dt-h i', sec).forEach((b) => { b.style.background = i >= 0 && D.L[i].d && +b.dataset.a >= D.L[i].d ? D.L[i].c : ''; });
    };
    const verL = (i) => { const l = D.L[i]; hi(i); info.innerHTML = `<b>${esc(l.n)}</b><br>${l.t ? `${fnum(l.t)} trabajos publicados${l.d ? ` desde ${l.d}` : ''} → ` : ''}${l.p.length} ${l.p.length === 1 ? 'herramienta' : 'herramientas'}: ${l.p.map((k) => esc(D.prods[k].nom)).join(', ')}.`; };
    const verP = (k) => { const p = D.prods[k], li = D.L.findIndex((l) => l.p.includes(k)); hi(li); info.innerHTML = `<b>${esc(p.nom)}</b> · ${esc(p.tipo)}${p.ver ? ' · ' + esc(p.ver) : ''}${p.lic ? ' · licencia ' + esc(p.lic) : ''}<br>${p.doi ? `DOI ${esc(p.doi)} · Zenodo, acceso abierto` : 'Repositorio público en GitHub'} · pulsa para ver la ficha`; };
    const fuera = () => { hi(-1); info.innerHTML = base; };
    $$('.dt-ln', sec).forEach((g) => { g.onmouseenter = () => verL(+g.dataset.l); g.onmouseleave = fuera; });
    $$('.dt-pn', sec).forEach((g) => { g.onmouseenter = () => verP(+g.dataset.k); g.onmouseleave = fuera; g.onclick = () => { const m = D.prods[+g.dataset.k].m; if (m.vista !== actual.vista) { irA('v:' + m.vista); setTimeout(() => irMerito(String(m.id)), 150); } else irMerito(String(m.id)); }; });
    // Las cifras cuentan desde cero al entrar.
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) $$('[data-n]', sec).forEach((e) => { const n = +e.dataset.n, t0 = performance.now(); const paso = (t) => { const q = Math.min(1, (t - t0) / 1400); e.textContent = fnum(Math.round(n * (1 - Math.pow(1 - q, 3)))); if (q < 1) requestAnimationFrame(paso); }; requestAnimationFrame(paso); });
  }

  // ---------- Cátedra (v0.17): línea de tiempo de sus actividades (m.hitos en la ficha de la cátedra) ----------
  const CAT_COL = { Institucional: '#0D2A33', Divulgación: '#378ADD', Formación: '#1D9E75', Reconocimiento: '#D4537E', 'Desarrollo tecnológico': '#BD2A33', Investigación: '#EF9F27', Evento: '#7F77DD' };
  const MESES = ['ene.', 'feb.', 'mar.', 'abr.', 'may.', 'jun.', 'jul.', 'ago.', 'sep.', 'oct.', 'nov.', 'dic.'];
  function htmlCatedra() {
    const cat = P.datos.meritos.find((m) => m.vista === 'catedras' && m.hitos && (trabajo || publico(m)));
    if (!cat) return '';
    const hs = cat.hitos.map((h) => ({ ...h, m: P.datos.meritos.find((x) => x.id === h.id) })).filter((h) => h.m && (trabajo || publico(h.m))).sort((a, b) => a.f.localeCompare(b.f));
    if (!hs.length) return '';
    const fecha = (f) => { const [a, m, d] = f.split('-'); return d ? `${+d} ${MESES[+m - 1]} ${a}` : m ? `${MESES[+m - 1]} ${a}` : a; };
    const mes = (f) => { const [a, m] = f.split('-'); return +a * 12 + (m ? +m - 1 : 6) + (f.split('-')[2] ? (+f.split('-')[2] - 1) / 31 : 0.5); };
    const m0 = Math.floor(mes(hs[0].f)), m1 = Math.ceil(mes(hs[hs.length - 1].f)) + 1, X = (f) => 30 + ((mes(f) - m0) / (m1 - m0)) * 620;
    const tipos = [...new Set(hs.map((h) => h.tipo))];
    let eje = `<line x1="30" y1="40" x2="650" y2="40" stroke="#c9c6bd" stroke-width="2"/>`;
    for (let k = m0; k <= m1; k++) { const x = 30 + ((k - m0) / (m1 - m0)) * 620; if (k % 12 === 0) eje += `<line x1="${x}" y1="30" x2="${x}" y2="50" stroke="#9aa5a8"/><text x="${x}" y="68" class="ct-a">${k / 12}</text>`; else if ((k % 12) % 3 === 0) eje += `<text x="${x}" y="68" class="ct-m">${MESES[k % 12]}</text>`; }
    const puntos = hs.map((h, i) => `<circle class="ct-p" data-i="${i}" cx="${X(h.f).toFixed(1)}" cy="40" r="8" fill="${CAT_COL[h.tipo] || '#888'}" stroke="#fff" stroke-width="2.5" style="animation-delay:${(0.15 + i * 0.12).toFixed(2)}s"/>`).join('');
    const tarjetas = hs.map((h, i) => `<button class="ct-c" data-i="${i}" style="--c:${CAT_COL[h.tipo] || '#888'};animation-delay:${(0.3 + i * 0.1).toFixed(2)}s"><small>${esc(fecha(h.f))} · ${esc(h.tipo)}</small><b>${esc(h.txt)}</b><em>${esc(nombreDe('v:' + h.m.vista))}</em></button>`).join('');
    const cuenta = (t) => hs.filter((h) => h.tipo === t).length;
    const B = BIB(), art = B ? (B.obras || []).filter((o) => /cancer|oncolog|breast/i.test(o.titulo || '')).length : 0;
    const k = (n, t) => (n ? `<div class="dt-k"><b>${n}</b><span>${t}</span></div>` : '');
    return `<section class="dt ct">
      <p class="ct-sup">Cátedra universitaria · Universidad de Murcia</p>
      <h2 class="ct-h">Cátedra Ejercicio, Educación y Cáncer</h2>
      <p class="dt-txt">Codirector desde su creación (convenio de 21 de enero de 2025 con la Asociación de Ayuda a Mujeres con Cáncer de Mama y seis empresas). La Cátedra une investigación, formación y divulgación sobre el ejercicio físico en la prevención y el tratamiento del cáncer.</p>
      <div class="dt-ks">${k(hs.length - 1, 'actividades de la Cátedra')}${k(cuenta('Reconocimiento'), cuenta('Reconocimiento') === 1 ? 'reconocimiento' : 'reconocimientos')}${k(cuenta('Desarrollo tecnológico'), 'herramientas desarrolladas')}${k(art, 'trabajos científicos sobre ejercicio y cáncer')}</div>
      <svg class="ct-sv" viewBox="0 0 680 80" role="img" aria-label="Línea de tiempo de la Cátedra">${eje}${puntos}</svg>
      <div class="ct-ley">${tipos.map((t) => `<span><i style="background:${CAT_COL[t] || '#888'}"></i>${esc(t)}</span>`).join('')}</div>
      <div class="ct-g">${tarjetas}</div>
      <p class="cuenta">Pulsa una actividad para ir a su ficha.</p>
    </section>`;
  }
  function ligarCatedra(caja) {
    const sec = $('.ct', caja); if (!sec) return;
    const cat = P.datos.meritos.find((m) => m.vista === 'catedras' && m.hitos);
    const hs = cat.hitos.map((h) => ({ ...h, m: P.datos.meritos.find((x) => x.id === h.id) })).filter((h) => h.m && (trabajo || publico(h.m))).sort((a, b) => a.f.localeCompare(b.f));
    const marca = (i) => { $$('[data-i]', sec).forEach((e) => e.classList.toggle('on', i >= 0 && +e.dataset.i === i)); };
    const ir = (i) => { const m = hs[i].m, c = 'v:' + m.vista; if (c !== actual.c) { irA(c); setTimeout(() => irMerito(String(m.id)), 150); } else irMerito(String(m.id)); };
    $$('[data-i]', sec).forEach((e) => { e.onmouseenter = () => marca(+e.dataset.i); e.onmouseleave = () => marca(-1); e.onclick = () => ir(+e.dataset.i); });
  }

  // ---------- Digitum (v0.17): burbujas por colección; cada punto es un documento (m.dg = {h, col}) ----------
  const DG_C = [['tec', 'Tecnología aplicada al deporte', '#4B9BE8'], ['cancer', 'Ejercicio y cáncer de mama', '#E0668F'], ['futbol', 'Fútbol, actividad física y salud', '#2BB38A'], ['trabajo', 'Documentos de trabajo', '#F2A93B'], ['datos', 'Datos abiertos', '#9C8FEA']];
  let dgDatos = null, dgFiltro = null; // v0.18: colección elegida en el panel de Digitum (filtra la lista de abajo)
  function datosDigitum() {
    const docs = P.datos.meritos.filter((m) => m.dg && (trabajo || publico(m)));
    const grupos = DG_C.map(([g, n, c]) => ({ g, n, c, l: docs.filter((m) => m.dg.col === g).sort((a, b) => String(a.anio).localeCompare(String(b.anio))) })).filter((x) => x.l.length);
    // Dentro de cada colección, los puntos van en espiral (girasol); las colecciones se colocan sin solaparse.
    const r0 = 5.2, paso = r0 * 2.05;
    grupos.forEach((G) => { G.R = paso * Math.sqrt(G.l.length) * 0.92 + r0 + 7; G.p = G.l.map((m, i) => { const a = i * 2.39996, r = paso * 0.92 * Math.sqrt(i + 0.5); return [Math.cos(a) * r, Math.sin(a) * r]; }); });
    const orden = [...grupos].sort((a, b) => b.R - a.R), puestos = [];
    orden.forEach((G, k) => {
      if (!k) { G.x = 0; G.y = 0; puestos.push(G); return; }
      let mejor = null;
      for (const B of puestos) for (let t = 0; t < 72; t++) {
        const a = (t / 72) * Math.PI * 2, x = B.x + Math.cos(a) * (B.R + G.R + 6), y = B.y + Math.sin(a) * (B.R + G.R + 6);
        if (puestos.some((O) => Math.hypot(O.x - x, O.y - y) < O.R + G.R + 5)) continue;
        const dist = Math.hypot(x, y * 1.15); if (!mejor || dist < mejor.d) mejor = { x, y, d: dist };
      }
      G.x = mejor.x; G.y = mejor.y; puestos.push(G);
    });
    const x0 = Math.min(...grupos.map((G) => G.x - G.R)), x1 = Math.max(...grupos.map((G) => G.x + G.R)), y0 = Math.min(...grupos.map((G) => G.y - G.R)), y1 = Math.max(...grupos.map((G) => G.y + G.R));
    const anios = docs.map((m) => +m.anio).filter(Boolean);
    return { grupos, docs, caja: [x0 - 4, y0 - 4, x1 - x0 + 8, y1 - y0 + 8], a0: Math.min(...anios), a1: Math.max(...anios) };
  }
  function htmlDigitum() {
    const D = (dgDatos = datosDigitum());
    if (!D.docs.length) return '';
    let k = 0;
    const svg = D.grupos.map((G, gi) => `<circle cx="${G.x.toFixed(1)}" cy="${G.y.toFixed(1)}" r="${G.R.toFixed(1)}" fill="${G.c}" fill-opacity=".13" stroke="${G.c}" stroke-opacity=".55" data-dgg="${gi}"/>` + G.p.map(([px, py], i) => `<circle class="dg-p" data-dgg="${gi}" data-dgi="${i}" cx="${(G.x + px).toFixed(1)}" cy="${(G.y + py).toFixed(1)}" r="5.2" fill="${G.c}" style="animation-delay:${(0.1 + k++ * 0.012).toFixed(2)}s"/>`).join('')).join('');
    const ley = D.grupos.map((G, gi) => `<button data-dgl="${gi}"><i style="background:${G.c}"></i>${esc(G.n)} <em>${G.l.length}</em></button>`).join('');
    const kp = (n, t) => `<div><b>${n}</b><span>${t}</span></div>`;
    return `<section class="dgx">
      <div class="dgx-iz"><svg viewBox="${D.caja.map((v) => v.toFixed(1)).join(' ')}" role="img" aria-label="Documentos de Digitum agrupados por colección">${svg}</svg><div class="dgx-ley">${ley}</div></div>
      <div class="dgx-de">
        <p class="dgx-sup">DIGITUM · REPOSITORIO INSTITUCIONAL DE LA UNIVERSIDAD DE MURCIA</p>
        <h3>Material en acceso abierto</h3>
        <div class="dgx-ks">${kp(D.docs.length, 'documentos')}${kp(D.grupos.length, 'colecciones')}${kp(D.a1 - D.a0 + 1, `años publicando (${D.a0}–${D.a1})`)}</div>
        <p class="dgx-txt">Material docente, documentos de trabajo y datos depositados en abierto en el repositorio de la Universidad de Murcia. Cada punto es un documento.</p>
        <div class="dgx-inf" id="dgInf">Pasa por una colección o por un punto para ver el documento; púlsalo para ir a su ficha.</div>
      </div>
    </section>`;
  }
  function ligarDigitum(caja) {
    const sec = $('.dgx', caja); if (!sec || !dgDatos) return;
    const D = dgDatos, inf = $('#dgInf', sec), base = inf.innerHTML;
    setTimeout(() => sec.classList.add('listo'), 600 + D.docs.length * 12);
    const hi = (gi) => { $$('[data-dgg]', sec).forEach((e) => e.classList.toggle('dim', gi >= 0 && +e.dataset.dgg !== gi)); $$('[data-dgl]', sec).forEach((b) => b.classList.toggle('on', +b.dataset.dgl === gi)); };
    const verG = (gi) => { const G = D.grupos[gi], ys = G.l.map((m) => +m.anio).filter(Boolean); hi(gi); inf.innerHTML = `<b>${esc(G.n)}</b><br>${G.l.length} documentos · ${Math.min(...ys)}${Math.max(...ys) !== Math.min(...ys) ? '–' + Math.max(...ys) : ''} · ${esc(nombreDe(G.l[0].vista ? 'v:' + G.l[0].vista : G.l[0].cod))}`; };
    const fija = D.grupos.findIndex((G) => G.n === dgFiltro);
    const fuera = () => { if (fija >= 0) verG(fija); else { hi(-1); inf.innerHTML = base; } };
    // Pulsar una colección la activa: abajo solo salen sus documentos. Pulsarla otra vez (o «Ver todas») lo quita.
    const elegir = (gi) => { dgFiltro = gi >= 0 && D.grupos[gi].n !== dgFiltro ? D.grupos[gi].n : null; pintarLista(); const t = $('#dgLista'); if (dgFiltro && t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    $$('[data-dgl]', sec).forEach((b) => { b.onmouseenter = () => verG(+b.dataset.dgl); b.onmouseleave = fuera; b.onclick = () => elegir(+b.dataset.dgl); });
    $$('circle[data-dgg]:not(.dg-p)', sec).forEach((c) => { c.style.cursor = 'pointer'; c.onmouseenter = () => verG(+c.dataset.dgg); c.onmouseleave = fuera; c.onclick = () => elegir(+c.dataset.dgg); });
    const todas = $('#dgTodas', caja); if (todas) todas.onclick = () => elegir(-1);
    if (fija >= 0) verG(fija);
    $$('.dg-p', sec).forEach((c) => {
      const m = D.grupos[+c.dataset.dgg].l[+c.dataset.dgi];
      c.onmouseenter = () => { hi(+c.dataset.dgg); const tit = m.dg.col === 'futbol' ? ((m.t.match(/Nombre del material:\s*(.+)$/) || [])[1] || m.t) : m.t; inf.innerHTML = `<b>${esc(tit.slice(0, 150))}</b><br>${esc(m.anio || '')} · ${esc(D.grupos[+c.dataset.dgg].n)} · acceso abierto`; };
      c.onmouseleave = fuera;
      c.onclick = () => { const cod = m.vista ? 'v:' + m.vista : m.cod; if (cod !== actual.c) { irA(cod); setTimeout(() => irMerito(String(m.id)), 150); } else irMerito(String(m.id)); };
    });
  }

  // ---------- Liderazgo (v0.17): resumen arriba de «Grupos de investigación», calculado con lo que ya hay ----------
  function htmlLiderazgo() {
    const vis = (v) => P.datos.meritos.filter((m) => m.vista === v && (trabajo || publico(m)));
    const txt = (m) => m.t + ' ' + m.filas.flat().map((p) => p.e + ' ' + p.v).join(' ');
    const ipGrupo = vis('grupos').filter((m) => /investigador principal|\(IP\)|responsable/i.test(txt(m))).length;
    const coordGid = vis('gid').filter((m) => /coordinador/i.test(txt(m)) && !/ayuda/i.test(m.t)).length;
    const ipProy = [...vis('proyectos'), ...vis('contratos')].filter((m) => { const c = {}; m.filas.flat().forEach((p) => { c[p.e] = c[p.e] || p.v; }); return /principal|coordinador|responsable/i.test(c['Grado de contribución'] || c['Función'] || '') || /pino/i.test(c['Nombres investigadores principales (IP, Co-IP,...)'] || c['Investigador/a responsable'] || ''); }).length;
    const tesis = vis('tesis').length, dir = vis('dir_congresos').length;
    const editor = vis('editor').filter((m) => /associate|guest|topic/i.test(txt(m))).length;
    const caja = (n, t) => (n ? `<div class="rl-k"><b>${n}</b><span>${t}</span></div>` : '');
    return `<div class="rl"><div class="rl-ks">${caja(ipGrupo, ipGrupo === 1 ? 'grupo de investigación como IP' : 'grupos de investigación como IP')}${caja(coordGid, 'grupo de innovación docente como coordinador')}${caja(ipProy, 'proyectos y contratos como IP o responsable')}${caja(tesis, 'tesis doctorales dirigidas')}${caja(dir, 'congresos dirigidos')}${caja(editor, 'cargos de editor en revistas')}</div><p class="rl-f">Resumen de liderazgo científico: se calcula con las entradas de cada apartado.</p></div>`;
  }
  // ---------- Dirección de tesis (v0.17): resumen, etiquetas y trabajos científicos derivados ----------
  const TESIS_V = new Set(['tesis', 'tesis_curso']);
  const derivadosDe = (m) => (m.derivados || []).map((id) => buscar(id)).filter(Boolean).filter((a) => trabajo || publico(a));
  function htmlResumenTesis(l) {
    const vis = l.filter((m) => trabajo || publico(m));
    const der = [...new Map(vis.flatMap(derivadosDe).map((a) => [a.id, a])).values()];
    const q1 = der.filter((a) => cuartilDe(a).c === 'Q1').length, q12 = der.filter((a) => /Q[12]/.test(cuartilDe(a).c)).length;
    const citas = der.reduce((t, a) => t + ((obraDe(a) || {}).citas || 0), 0);
    const et = (e) => vis.filter((m) => (m.etiquetas || []).includes(e)).length;
    const anios = vis.map((m) => +m.anio).filter(Boolean);
    const caja = (n, t, s) => `<div class="rl-k"><b>${n}</b><span>${t}</span>${s ? `<small>${s}</small>` : ''}</div>`;
    const cum = et('Sobresaliente cum laude'), men = et('Mención de calidad') + et('Mención internacional');
    const rango = anios.length ? `${Math.min(...anios)}–${Math.max(...anios)}` : '';
    return `<div class="rl"><div class="rl-ks">${caja(vis.length, actual.vista === 'tesis' ? 'tesis dirigidas' : 'tesis en dirección', rango)}${cum ? caja(cum, 'sobresaliente cum laude') : ''}${men ? caja(men, 'con mención') : ''}${ABIERTA && !der.length ? '' : caja(der.length, ABIERTA ? 'artículos derivados en esta página' : 'artículos derivados', `${q1} en Q1 · ${q12} en Q1–Q2`)}${citas ? caja(fnum(citas), 'citas de esos artículos', 'OpenAlex') : ''}</div>${ABIERTA && !der.length ? '' : '<p class="rl-f">Los artículos derivados son los publicados a partir de cada tesis; pulsa uno para ir a su ficha en Artículos.</p>'}</div>`;
  }
  function htmlTesisExtra(m) {
    if (!actual || !TESIS_V.has(actual.vista)) return '';
    const et = (m.etiquetas || []).map((e) => `<span class="pch tes-et">${esc(e)}</span>`).join('');
    const der = derivadosDe(m);
    const li = der.map((a) => {
      const Q = cuartilDe(a), o = obraDe(a);
      const tit = (o && o.titulo) || (a.filas.flat().find((p) => /^t[ií]tulo/i.test(p.e)) || {}).v || a.t;
      const meta = [(o && o.revista) || Q.rev || '', a.anio || ''].filter(Boolean).map(esc).join(' · ');
      const q = /^Q/.test(Q.c) ? ` · <b style="color:${colorCu(Q.c)}">${Q.c}</b>` : '';
      const ci = o ? ` · ${fnum(o.citas)} citas` : '';
      return `<li><button class="tes-a" data-irart="${a.id}">${esc(String(tit).slice(0, 160))}</button><span class="tes-m">${meta}${q}${ci}</span></li>`;
    }).join('');
    const titulo = `Trabajos científicos derivados${der.length ? ` (${der.length})` : ''}`;
    const blq = m.derivados ? `<div class="tes-d"><b>${titulo}</b>${der.length ? `<ol>${li}</ol>` : '<p>No consta ningún artículo publicado a partir de esta tesis.</p>'}</div>` : '';
    return (et ? `<div class="pcs">${et}</div>` : '') + blq;
  }
  // ---------- Méritos relacionados (v0.17): enlaces entre fichas de apartados distintos (m.rel = [ids]) ----------
  function htmlRelacionados(m) {
    const l = (m.rel || []).map((id) => P.datos.meritos.find((x) => x.id === id)).filter((x) => x && (trabajo || publico(x)));
    if (!l.length) return '';
    return `<div class="rel-m"><b>Relacionado</b>${l.map((x) => `<button data-irrel="${x.id}"><span>${esc(nombreDe(x.vista ? 'v:' + x.vista : x.cod))}</span>${esc(x.t.slice(0, 120))}</button>`).join('')}</div>`;
  }
  // ---------- Indicadores de calidad (v0.17): índice h en cada base de datos ----------
  function htmlIndicadoresCalidad(l) {
    const B = BIB();
    const val = (m, re) => { for (const p of m.filas.flat()) if (re.test(p.e)) return p.v; return ''; };
    const fuentes = l.map((m) => ({ f: val(m, /fuente/i), h: +val(m, /^índice h$/i), d: val(m, /fecha/i) })).filter((x) => x.h);
    if (B) fuentes.push({ f: 'OpenAlex', h: B.h, d: new Date(B.fecha).toLocaleDateString('es-ES'), i10: B.i10, citas: B.citas });
    const orden = ['WOS', 'SCOPUS', 'OpenAlex', 'GOOGLE SCHOLAR'], nom = { WOS: 'Web of Science', SCOPUS: 'Scopus', 'GOOGLE SCHOLAR': 'Google Scholar', OpenAlex: 'OpenAlex' };
    fuentes.sort((a, b) => orden.indexOf(a.f.toUpperCase() === 'OPENALEX' ? 'OpenAlex' : a.f.toUpperCase()) - orden.indexOf(b.f.toUpperCase() === 'OPENALEX' ? 'OpenAlex' : b.f.toUpperCase()));
    if (!fuentes.length) return '';
    return `<section class="ih"><h3>Índice h según la base de datos</h3><div class="ih-t">${fuentes.map((x) => `<div class="ih-k"><span class="ih-f">${esc(nom[x.f.toUpperCase()] || nom[x.f] || x.f)}</span><b>${x.h}</b><small>${x.citas ? `${fnum(x.citas)} citas · i10: ${fnum(x.i10)} · ` : ''}${esc(x.d)}</small></div>`).join('')}</div><p class="ih-n">Cada base de datos indexa revistas y libros distintos, por eso el índice h cambia de una a otra. OpenAlex se actualiza desde Ajustes; las demás, con la fecha de la ficha.</p></section>`;
  }
  // ---------- Libros (v0.17): resumen de cada subapartado (cuántos, editoriales, citas, justificantes) ----------
  const LIBROS_V = new Set(['libros', 'libros_editor', 'libros_autor', 'capitulos', 'capitulos_actas']);
  const LIBROS_OTROS = new Set(['libros_doc', 'libros_transf']);
  const EDITORIALES = [['Routledge', /routledge|taylor\s*&?\s*francis/i], ['IntechOpen', /intechopen/i], ['Springer', /springer/i], ['Wanceulen', /wanceulen/i], ['Amazon (autoedición)', /amazon|kindle|independently/i], ['Universidades', /universidad|servicio de publicaciones/i]];
  // SPI 2022 (Scholarly Publishers Indicators, CSIC; última edición: dejó de actualizarse en 2025).
  // Clasificación general por prestigio (ICEE). [posición, editorial, ICEE]. Copia en _datos/fuentes_externas/spi2022_general.json
  const SPI = {"españolas":[[1,"Tirant lo Blanch (Grupo editorial Tirant lo Blanch)",1096],[2,"Aranzadi (Aranzadi LA LEY / Karnov Group)",760],[3,"Dykinson",758],[4,"McGraw Hill",541],[5,"Alianza (Grupo Anaya, Hachette Livre)",530],[5,"Pirámide (Grupo Anaya, Hachette Livre)",530],[6,"Cátedra (Grupo Anaya, Hachette Livre)",525],[6,"Comares",525],[7,"Marcial Pons",521],[8,"Síntesis",487],[9,"Akal (Grupo Akal)",442],[10,"Consejo Superior de Investigaciones Científicas (CSIC)",411],[11,"Tecnos (Grupo Anaya, Hachette Livre)",390],[12,"Ariel (Grupo Planeta)",379],[13,"Civitas (Aranzadi LA LEY / Karnov Group)",274],[14,"Pearson Educación",204],[15,"ESIC Editorial",192],[16,"Iberoamericana Vervuert",182],[17,"La Ley (Aranzadi LA LEY / Karnov Group)",174],[18,"Elsevier España",167],[19,"Editorial Universidad de Granada",165],[19,"Octaedro",165],[20,"Gredos (Grupo RBA)",164],[20,"Publicacions de la Universitat de València – PUV",164],[21,"Crítica (Grupo Planeta)",163],[22,"Prentice Hall Iberia",156],[23,"Arco Libros – La Muralla",142],[24,"Atelier",138],[25,"Paidós (Grupo Planeta)",137],[26,"Iustel",132],[27,"Graó Editorial",126],[28,"Siglo XXI de España Editores (Grupo Akal)",124],[29,"Trea",123],[30,"Gedisa",122],[31,"Sílex Ediciones",115],[32,"Los Libros de la Catarata",112],[33,"Centro de Investigaciones Sociológicas (CIS)",106],[33,"Ediciones Universidad de Salamanca",106],[34,"Editorial UOC",104],[35,"Trotta",101],[36,"Editorial Universidad de Sevilla",96],[37,"Ediciones Complutense",93],[38,"Bellaterra Edicions",89],[39,"Instituto de Estudios Fiscales (IEF)",86],[40,"Visor Libros",83],[41,"Ediciones Paraninfo",80],[42,"Abada Editores",78],[43,"Morata",77],[44,"Bosch (Aranzadi LA LEY / Karnov Group)",76],[45,"Narcea",74],[46,"Anthropos Editorial",72],[47,"Icaria Editorial",70],[48,"EUNSA. Ediciones Universidad de Navarra",68],[48,"Laborum Ediciones",68],[49,"Fundación BBVA",67],[50,"Edicions de la Universitat de Barcelona",65],[51,"Asociación Española de Geografía",64],[52,"Fondo de Cultura Económica de España",63],[52,"Fundación de las Cajas de Ahorros (FUNCAS)",63],[53,"Anagrama",61],[53,"Editorial Reus",61],[54,"Espasa (Grupo Planeta)",60],[55,"Antoni Bosch Editor",59],[56,"Prensas de la Universidad de Zaragoza (PUZ)",57],[57,"Taurus (Penguin Random House Grupo Editorial)",56],[58,"Bomarzo",54],[59,"Real Academia Española (RAE)",53],[60,"Fundación Ramón Areces",50],[60,"Herder Editorial",50],[61,"Editorial Sindéresis",48],[61,"Traficantes de sueños",48],[62,"Boletín Oficial del Estado (BOE)",46],[63,"Centro de Estudios Políticos y Constitucionales (CEPC)",43],[64,"Casa de Velázquez",40],[65,"Comunicación Social Ediciones y Publicaciones",39],[65,"Fragua",39],[65,"Paidotribo",39],[66,"Guillermo Escolar Editor",38],[66,"Renacimiento Editorial",38],[66,"USC, editora (Universidade Santiago de Compostela)",38],[67,"Plaza y Valdés Editores",37],[68,"EDITUM. Ediciones de la Universidad de Murcia",33],[68,"Gustavo Gili",33],[68,"Pre-textos",33],[68,"Servicio Editorial de la UPV/EHU",33],[69,"Galaxia Gutenberg",32],[70,"Castalia",31],[70,"INDE Editorial",31],[71,"Shangrila ediciones",30],[72,"Sanz y Torres",29],[73,"Verbum",28],[73,"Wanceulen Editorial",28],[74,"Asunivep",27],[74,"Turner",27],[74,"UAM Ediciones",27],[75,"Biblioteca Nueva",26],[75,"Ediciones Universidad de Valladolid",26],[75,"Editorial UNED",26],[76,"Almuzara",25],[76,"Anaya Multimedia (Grupo Anaya)",25],[76,"Consejo Económico y Social (CES)",25],[76,"Egregius Editorial",25],[76,"Pasado & Presente",25],[77,"Editorial Universitaria Ramón Areces",23],[77,"Museo Nacional Centro de Arte Reina Sofia (MNCARS)",23],[77,"Nau Llibres (Edicions Culturals Valencianes)",23],[78,"Ediciones Aljibe",22],[78,"Ediciones Museo del Prado",22],[78,"Edicions Universitat Autònoma de Barcelona",22],[78,"Planeta (Grup 62. Grupo Planeta)",22],[79,"Institución Fernando el Católico",21],[80,"Acantilado",20],[80,"Publicacions URV",20],[80,"Siruela",20],[80,"UCOPress. Editorial Universidad de Córdoba",20],[81,"Publicacions de l’Abadia de Montserrat",19],[81,"Springer Verlag Ibérica",19],[82,"Capitán Swing",18],[82,"Ediciones Cinca",18],[83,"Universidad de Extremadura. Servicio de Publicaciones",17],[84,"Asociación Española de Contabilidad y Administración (AECA)",16],[84,"Deusto (Grupo Planeta)",16],[84,"Ediciones Encuentro",16],[84,"Editorial Colex",16],[84,"Lunwerg Editores  (Grupo Planeta)",16],[84,"Sociedad Española de Musicología (SEdeM)",16],[85,"Alfaguara",15],[85,"Editorial Nerea",15],[85,"Filmoteca Valenciana",15],[86,"Cilengua",14],[86,"Editorial Fundamentos",14],[86,"Editorial Universidad de Alcalá",14],[86,"Laertes",14],[86,"Virus Editorial",14],[87,"Alpuerto",13],[87,"Díada Editora",13],[87,"Ediciones de la Universidad de Castilla-La Mancha",13],[87,"Edicions 62 (Grup62. Grupo Planeta)",13],[87,"Editorial Reverté",13],[87,"Publicaciones de la Universidad de Huelva",13],[87,"Sociedad Española de Estudios Medievales (SEEM)",13],[87,"Universitat Jaume I. Publicacions",13],[88,"Academia del Hispanismo",12],[88,"CIRIEC",12],[88,"Delta Publicaciones",12],[88,"Editorial Médica Panamericana",12],[88,"Publicacions Universitat d’Alacant",12],[89,"Desclée de Brouwer",11],[89,"Doce Calles",11],[89,"Ediuno. Ediciones de la Universidad de Oviedo",11],[89,"Libros Pórtico",11],[89,"TEA Ediciones",11],[90,"Alfar",10],[90,"Destino (Grupo Planeta)",10],[90,"Ediciones El Viso",10],[90,"Editorial Universitas",10],[90,"Fundación Santa Maria la Real",10],[90,"Fundación Universitaria Española",10],[90,"ICEX",10],[90,"Ministerio de Empleo y Seguridad Social (Ministerio de Inclusión, Seguridad Social y Migraciones)",10],[90,"Servicio de Publicaciones de la Universidad Pontificia de Salamanca",10],[90,"Sígueme",10],[91,"Artium",9],[91,"Consello da Cultura Galega",9],[91,"Ediciones Clásicas",9],[91,"Ediciones Rialp",9],[91,"Editorial Actas",9],[91,"Fundación FOESSA",9],[91,"Horsori Editorial",9],[91,"Institut Català d’Arqueologia Clàssica (ICAC)",9],[91,"Instituto de Estudios Humanísticos",9],[91,"Instituto Valenciano de Arte Moderno (IVAM)",9],[91,"J.M. Bosch, Editor",9],[91,"La Esfera de los Libros",9],[91,"Septem Ediciones",9],[92,"Adesiara Editorial",8],[92,"Advook Editorial",8],[92,"Albatros Ediciones",8],[92,"Ampersand",8],[92,"Anaya Multimedia",8],[92,"Cendeac",8],[92,"Centro de Estudios Registrales",8],[92,"Consonni",8],[92,"Edelsa",8],[92,"Ediciones Asimétricas",8],[92,"Editorial AC",8],[92,"Editorial Afers",8],[92,"Instituto Nacional de Estadística (INE)",8],[92,"KRK Ediciones",8],[92,"Lefebvre",8],[92,"Los Libros de la Frontera",8],[92,"Ministerio de Educación, Cultura y Deporte (Ministerio de Cultura y Deporte / Ministerio de Educación y Formación Profesional)",8],[92,"Netbiblo",8],[92,"Publicaciones DYNA",8],[92,"Real Academia Galega (RAG)",8],[92,"Sendema",8],[92,"Tórculo Ediciones",8],[93,"Arcibel Editores",7],[93,"Athenaica Ediciones",7],[93,"Civitas (Aranzadi LA LEY / Karnov Group)",7],[93,"Colegio de Registradores",7],[93,"Díaz de Santos",7],[93,"Ediciones del Oriente y del Mediterráneo",7],[93,"Edicions UIB – Universitat de les Illes Balears",7],[93,"Editorial Aula Magna (McGraw Hill)",7],[93,"Editorial Barcino",7],[93,"Editorial Delirio",7],[93,"Fundación Notariado",7],[93,"Instituto de Estadística y Cartografía de Andalucía",7],[93,"Istmo (Grupo Akal)",7],[93,"Junta de Andalucía",7],[93,"La Oveja Roja",7],[93,"Pagès Editors",7],[93,"Sans Soleil Ediciones",7],[93,"Semana Internacional de Cine de Valladolid (SEMINCI)",7],[93,"Sociedad de Estudios Latinos (SELat)",7],[93,"Trabe",7],[93,"Umaeditorial. Universidad de Málaga",7],[94,"Andavira Editora",6],[94,"Ánfora Nova",6],[94,"Antonio Machado Libros",6],[94,"CISS (Aranzadi LA LEY / Karnov Group)",6],[94,"Comunidad de Madrid",6],[94,"Festival de Cine Español de Málaga",6],[94,"GEU Editorial",6],[94,"Hiperión",6],[94,"Institución Alfons el Magnànim",6],[94,"Instituto de Estudios Almerienses",6],[94,"La Ergástula",6],[94,"Museo Arqueologico Regional. Alcalá de Henares.",6],[94,"Museo Nacional Centro de Arte Reina Sofía",6],[94,"Pepitas de calabaza",6],[94,"Sepín",6],[94,"Westlaw (Aranzadi LA LEY / Karnov Group)",6],[95,"Centro de Estudios Andaluces",5],[95,"Clave Intelectual",5],[95,"Deusto Publicaciones",5],[95,"Ediciones del Serbal",5],[95,"Idea Editorial",5],[95,"Instituto Complutense de Ciencias Musicales",5],[95,"Instituto Geográfico Nacional",5],[95,"Sociedad Española de Investigación en Educación Matemática",5],[96,"Centro de Estudios Ramón Areces (CEURA)",4],[96,"Edicions Tres i Quatre",4],[96,"Editorial UCA. Servicio de Publicaciones de la Universidad de Cádiz",4],[96,"El Derecho (Lefebvre)",4],[96,"Garceta Grupo Editorial",4],[96,"Instituto de Estudios Riojanos",4],[96,"Museo Picasso Málaga",4],[96,"Museu Nacional d’Art de Catalunya",4],[96,"Polifemo",4],[96,"Real Academia de la Historia (RAH)",4],[96,"Servicio de Publicaciones de la Universidad de León",4],[96,"Universidad de La Rioja. Servicio de Publicaciones",4],[97,"Aconcagua Libros",3],[97,"Anaya (Grupo Anaya, Hachette Livre)",3],[97,"Davinci Continental",3],[97,"Edisofer",3],[97,"Editorial San Esteban",3],[97,"Editorial Universidad de Cantabria",3],[97,"edUPV. Universitadt Politècnica de València",3],[97,"Festival Internacional de Cine de San Sebastián",3],[97,"Instituto Nacional de Administración Pública (INAP)",3],[97,"Museo Picasso Barcelona",3],[98,"Biblioteca Castro",2],[98,"Calambur Editorial",2],[98,"Centro de Ediciones de la Diputación de Málaga (CEDMA)",2],[98,"Consejo General del Poder Judicial (CGPJ)",2],[98,"Debate (Penguin Random House Grupo Editorial)",2],[98,"Devenir",2],[98,"Diputación de Sevilla",2],[98,"Ediciones del Prado",2],[98,"Ediciones JC",2],[98,"Ediciones jurídicas Castillo de luna",2],[98,"Editorial Universidad de Almería",2],[98,"Eumo Editorial",2],[98,"Filmoteca de Catalunya",2],[98,"Gobierno de Navarra",2],[98,"Instituto Andaluz de Administración Pública",2],[98,"Ministerio de Trabajo y Economía Social",2],[98,"Promolibro Editorial",2],[98,"Real Academia Nacional de Farmacia",2],[98,"Sociedad Latina de Comunicación Social",2],[99,"Academia de las Artes y las Ciencias Cinematográficas de España",1],[99,"Centro de Estudios Municipales y Cooperación Internacional (CEMCI)",1],[99,"Colección Mundo Digital (Universitat d’Alacant)",1],[99,"Ediciones Martínez Roca (Grupo Planeta)",1],[99,"Eolas Ediciones",1],[99,"EOS Psicología (Giunti Psyschometrics)",1],[99,"Fundación de Investigaciones Marxistas",1],[99,"Fundación Ibn Tufayl",1],[99,"Fundación Telefónica",1],[99,"Kronos",1],[99,"Lex Nova",1]],"extranjeras":[[1,"Oxford University Press",1243],[2,"Routledge (Taylor & Francis Group)",1126],[3,"Cambridge University Press",1099],[4,"Springer",950],[5,"Elsevier",497],[6,"McGraw Hill",416],[6,"Wiley-Blackwell",416],[7,"Peter Lang Publishing Group",350],[8,"Brill",324],[9,"Thomson Reuters",313],[10,"Palgrave Macmillan",305],[10,"Sage Publications",305],[11,"Taylor & Francis (Taylor & Francis Group)",255],[12,"Brepols Publishers",239],[13,"De Gruyter",235],[14,"Harvard University Press",230],[15,"Emerald",200],[16,"Giuffrè",183],[17,"Prentice Hall",168],[18,"John Benjamins Publishing Company",141],[19,"MIT Press",132],[20,"Universidad Nacional Autónoma de México (UNAM)",128],[21,"Fondo de Cultura Económica (México)",119],[22,"Iberoamericana Vervuert",118],[23,"Chicago University Press",109],[24,"Pearson Publishing",102],[25,"Presses Universitaires de France (PUF)",98],[26,"Wolters Kluwer International",93],[27,"IGI Global",90],[28,"Dalloz",89],[29,"Edward Elgar Publishing",81],[30,"Kluwer Academic Publishers (Wolters Kluwer)",80],[31,"L´Harmattan",74],[32,"Academic Press (Elsevier)",72],[33,"C. H. Beck",67],[34,"Princeton University Press",65],[35,"California University Press",62],[36,"Yale University Press",60],[37,"Gallimard",59],[38,"Reichenberger",57],[39,"Bloomsbury",55],[40,"Cedam (Wolters Kluwer)",53],[41,"Porrúa",48],[42,"Clarendon Press (Oxford University Press)",46],[43,"Nova Science Publishers",39],[44,"Columbia University Press",38],[44,"HumanKinetics",38],[45,"Giapicchelli",36],[46,"Il Mulino",33],[47,"Electa (Mondadori)",31],[48,"Colegio de México",30],[48,"Edinburgh University Press",30],[48,"Stanford University Press",30],[48,"Viella",30],[49,"Presses de l’université Paris-Sorbonne",28],[50,"Duke University Press",27],[50,"Le Seuil",27],[50,"Librairie Générale De Droit Et De Jurisprudence (LGDJ)",27],[51,"American Psychological Association (APA)",26],[51,"J. Vrin",26],[51,"Oxbow Books",26],[52,"Hogrefe",25],[53,"Centre National de la Recherche Scientifique (CNRS)",24],[53,"Pennsylvania University Press",24],[54,"Georg Olms Verlag",23],[54,"Peeters (Leuven)",23],[55,"Armand Colin (Hachette Livre)",22],[55,"Juruá",22],[55,"Macmillan",22],[56,"Ashgate Publishing (Ashgate Publishing Group)",21],[56,"Bulzoni Editore",21],[56,"Presses Universitaires de Rennes",21],[56,"Sweet & Maxwell",21],[57,"Caja Negra Editores",20],[57,"Duncker & Humblot",20],[57,"Hart Publishing",20],[57,"New York University Press",20],[57,"Rodopi",20],[57,"Tamesis (Boydell & Brewer)",20],[58,"Mohr Siebeck",19],[58,"Olejnik (Argentina)",19],[58,"Taschen",19],[59,"American Library Association",18],[59,"Lawrence Erlbaum Associates",18],[59,"Manchester University Press",18],[59,"Multilingual Matters",18],[59,"Teachers College Press",18],[59,"Thames & Hudson",18],[59,"Tirant lo Blanch México (Grupo editorial Tirant lo Blanch)",18],[59,"Verso Books",18],[60,"Association for Information Management (ASLIB)",17],[60,"C.F. Müller",17],[60,"Oikos-Tau",17],[60,"Polity Books",17],[60,"University College London Press (UCL Press)",17],[61,"Almedina",16],[61,"Intellect Books",16],[61,"Orbis Tertius",16],[62,"Franz Steiner Verlag",15],[62,"Jossey-Bass",15],[62,"Miño y Dávila",15],[62,"Mondadori (Penguin Random House)",15],[62,"Palestra",15],[62,"UTET (Unione Tipografico-Editrice Torinese)",15],[63,"Abya Yala",14],[63,"CABI International",14],[63,"Editions de L’Ecole des Hautes Études en Sciences Sociales [Editions Ehess]",14],[63,"Garnier",14],[63,"Pergamon Press (Elsevier)",14],[64,"Boydell Press",13],[64,"Cahiers du Cinéma",13],[64,"European Law Publishers",13],[64,"Gunter Narr Verlag",13],[64,"Imprensa da Universidade de Coimbra",13],[64,"Interamericana",13],[64,"Max Niemeyer",13],[64,"Pedone",13],[65,"Abeledo Perrot",12],[65,"Carl Heymanns Verlag",12],[65,"Georgetown University Press",12],[65,"International Labour Organisation (ILO)",12],[65,"Kluwer International Law (Wolters Kluwer)",12],[65,"Reichert Verlag",12],[65,"Siglo del Hombre",12],[65,"Toronto University Press",12],[66,"Addison-Wesley (Pearson)",11],[66,"Bristol University Press",11],[66,"Franco Angeli",11],[66,"Giulio Einaudi Editore",11],[67,"Adriana Hidalgo Editora",10],[67,"Amsterdam University Press",10],[67,"Cacucci editore",10],[67,"Centro de Documentación de Arquitectura Latinoamericana (CEDODAL)",10],[67,"CRC Press (Francis & Taylor Group)",10],[67,"Droz",10],[67,"Éditions Odile Jacob",10],[67,"EU publications",10],[67,"Feltrinelli",10],[67,"Lexington Books (Rowman & Littlefield)",10],[67,"OECD",10],[67,"Open Book Publishers",10],[67,"Phaidon Press",10],[67,"Trillas",10],[67,"W. W. Norton & Company",10],[67,"World Scientific Publishing",10],[68,"Alberta University Press",9],[68,"Amorrortu",9],[68,"Bibliothèque de l’École des Chartes",9],[68,"Carocci",9],[68,"De Luca Editori",9],[68,"Edizioni del’Orso",9],[68,"Guilford Press",9],[68,"Harvey Miller Publishers",9],[68,"Information Age Publishing Inc.",9],[68,"Institute of Historical Research",9],[68,"Laterza",9],[68,"Lincom",9],[68,"Lit Verlag",9],[68,"Picard",9],[68,"Pluto Press",9],[68,"RM Editores",9],[68,"Sismel. Edizioni Del Galluzzo",9],[68,"Suhrkamp Verlag",9],[69,"Alan C. Hood & Company, Inc.",8],[69,"Archaeopress",8],[69,"Baar-Verlag",8],[69,"Berkeley University Press",8],[69,"Bruylant (Larcier Group)",8],[69,"Buske",8],[69,"Editorial Médica Panamericana",8],[69,"Eric Schmidt Verlag (ESV)",8],[69,"Il Cigno GG Edizioni",8],[69,"John Libbey Publishing",8],[69,"Kapelutz",8],[69,"Lunwerg",8],[69,"Magnes Press",8],[69,"Modern Language Association of America (MLA)",8],[69,"Noveduc Libros",8],[69,"Philip Von Zabern",8],[69,"Prohistoria Ediciones",8],[69,"Rowman & Littlefield (Rowman & Littlefield Publishing Group)",8],[69,"Sense Publishers",8],[69,"Skira",8],[69,"Warburg Institute, London University",8],[69,"Wilfrid Laurier University Press",8],[70,"American Mathematical Society",7],[70,"Aracne Editrice",7],[70,"Arcadia Publishing",7],[70,"Berghahn Books",7],[70,"Cornell University Press",7],[70,"Deutsches Archäologisches Institut",7],[70,"Ergon Verlag",7],[70,"Focal Press (Routledge)",7],[70,"Guernica Editions",7],[70,"Hachette (Hachette Livre)",7],[70,"IBFD Tax Research Series",7],[70,"Instituto Caro y Cuervo (Colombia)",7],[70,"McFarland Books",7],[70,"Mimesis International",7],[70,"Musée Picasso Paris",7],[70,"Nodus Publikationen",7],[70,"Penguin Books",7],[70,"Quasar Publishing",7],[70,"Siglo XXI (Argentina)",7],[70,"Sussex Academic Press",7],[70,"Universidade de Lisboa Press (Ulisboa)",7],[70,"Vandenhoeck & Ruprecht",7],[70,"Zeitschrift für vergleichende Rechtswissenschaft : Archiv für internationales Wirtschaftsrecht",7],[71,"Berg Publishers",6],[71,"Editions Meridiennes, Universite Toulouse Le Mirail",6],[71,"Editoriale Scientifica",6],[71,"Frontiers",6],[71,"Heidelberg University Press",6],[71,"Hermann Publisher",6],[71,"Hollitzer Verlag",6],[71,"Il Castoro Cinema",6],[71,"Les Belles Lettres",6],[71,"Marsilio Editori",6],[71,"Martinus Nijhoff Publishers",6],[71,"Monthly Review Press",6],[71,"MPDI",6],[71,"Omega Publishing",6],[71,"Open University Press (McGraw-Hill Education)",6],[71,"Presses Universitaires de la Mediterranée",6],[71,"Römisch Germanisches Zentralmuseum Mainz Vrlg.",6],[71,"Simon & Schuster",6],[71,"Turner Publishing",6],[71,"University of British Columbia Press",6],[72,"Ann Arbor",5],[72,"Arsenal Pulp Press",5],[72,"B De F",5],[72,"Bärenreiter Verlag",5],[72,"Bonilla Artigas Editores",5],[72,"Chapman & Hall",5],[72,"Editorial Jurídica Continental",5],[72,"Firenze University Press (FUP)",5],[72,"Flammarion",5],[72,"Frontiers in Psychology",5],[72,"HarperCollins Publishers",5],[72,"Inderscience Publishers",5],[72,"Indiana University Press",5],[72,"Intersentia",5],[72,"Jovene",5],[72,"Katz Editores",5],[72,"Librería Musicale Italiana (LIM)",5],[72,"National Council of Teachers of Mathematics (NCTM)",5],[73,"American Institute Of Musicology",4],[73,"Basic Books",4],[73,"Cogent",4],[73,"Falmer Press",4],[73,"Göttingen University Press (Universitätsverlag Göttingen)",4],[73,"Institut National d’Histoire de l’Art (INHA)",4],[73,"Leo S. Olschki Editore",4],[73,"L’Erma di Bretscheneider",4],[73,"McGill-Queen’s University Press",4],[73,"Michigan University Press",4],[73,"Paidós Argentina",4],[73,"Pàtron Editore (Italia)",4],[73,"UNESCO",4],[74,"Arizona Center for Medieval and Renaissance Studies Press (ACMR S)",3],[74,"Black Dome Press",3],[74,"Corwin (SAGE Publications)",3],[74,"Dar Al Maarif",3],[74,"De Boeck",3],[74,"Editions du Cerf",3],[74,"Editorial Losada",3],[74,"Felix Meiner",3],[74,"Institute of Mediaeval Music",3],[74,"La Crujía",3],[74,"Lawrence & Wishart",3],[74,"Marketing Science Institute (MSI)",3],[74,"Medieval & Renaissance Text & Studies",3],[74,"Montchrestien",3],[74,"Prometeo",3],[74,"Università di Trento",3],[75,"Asser Press",2],[75,"Besançon (Franche-Comté)",2],[75,"Contexto",2],[75,"Continuum",2],[75,"CSLI Publications",2],[75,"Errance",2],[75,"Eterna Cadencia Editora",2],[75,"Hampton Press",2],[75,"International Bureau Of Fiscal Documentation",2],[75,"Leuven University Press – KU Leuven",2],[75,"Markus Wiener Publisher",2],[75,"Medieval Institute Publications (Western Michigan University)",2],[75,"Peniope",2],[75,"Universidad del Externado de Colombia",2],[76,"Brazilian Journals Publicações de Periódicos e Editora Ltda",1],[76,"Coimbra Editora",1],[76,"Duckworth Books",1],[76,"Edizioni Universitarie di Lettere Economia Diritto (LED)",1],[76,"Illinois University Press",1],[76,"Larousse",1],[76,"Universidad Autonoma del Estado de México",1],[76,"Universidad Diego Portales",1],[76,"Université Bordeaux Montaigne",1],[76,"Verlag der Österreichischen Akademie der Wissenschaften",1],[76,"Vita e Pensiero",1]]};
  // Editorial del libro → fila de SPI. Primero alias conocidos; si no, una palabra distintiva del nombre de SPI.
  const SPI_ALIAS = [[/routledge/i, 'Routledge (Taylor & Francis Group)'], [/\bspringer\b(?!.*ib[ée]rica)/i, 'Springer'], [/taylor\s*&\s*francis/i, 'Taylor & Francis (Taylor & Francis Group)'], [/wanceulen/i, 'Wanceulen Editorial'], [/publicaciones de la universidad de extremadura|universidad de extremadura\.\s*servicio de publicaciones/i, 'Universidad de Extremadura. Servicio de Publicaciones'], [/\beditum\b/i, 'EDITUM. Ediciones de la Universidad de Murcia'], [/paidotribo/i, 'Paidotribo'], [/\binde\s+(editorial|publicaciones)\b/i, 'INDE Editorial'], [/human\s*kinetics/i, 'HumanKinetics'], [/crc press/i, 'CRC Press (Francis & Taylor Group)']];
  function spiDe(m) {
    const t = m.t + ' ' + m.filas.flat().map((p) => p.v).join(' ');
    const a = SPI_ALIAS.find(([re]) => re.test(t));
    if (!a) return null;
    for (const sec of ['extranjeras', 'españolas']) {
      const L = SPI[sec], f = L.find((x) => x[1] === a[1]);
      if (!f) continue;
      // Cuartil calculado con el porcentaje de editoriales que quedan por delante en su lista.
      const delante = L.filter((x) => x[0] < f[0]).length, q = Math.min(4, Math.floor((delante / L.length) * 4) + 1);
      return { nom: f[1], pos: f[0], max: L[L.length - 1][0], icee: f[2], sec, q };
    }
    return null;
  }
  const spiTexto = (s) => `SPI ${s.pos}.ª de ${s.max} (${s.sec === 'españolas' ? 'esp.' : 'extr.'}) · Q${s.q}`;
  function htmlResumenLibros(l) {
    const txt = (m) => m.t + ' ' + m.filas.flat().map((p) => p.v).join(' ');
    const ed = new Map();
    const spiEd = new Map();
    l.forEach((m) => { const e = (EDITORIALES.find(([, re]) => re.test(txt(m))) || ['Otras'])[0]; ed.set(e, (ed.get(e) || 0) + 1); const q = spiDe(m); if (q && !spiEd.has(e)) spiEd.set(e, q); });
    const anios = l.map((m) => +m.anio).filter(Boolean), conPdf = l.filter((m) => m.pdfs.length).length;
    const caja = (n, t) => `<div class="rl-k"><b>${n}</b><span>${t}</span></div>`;
    return `<div class="rl"><div class="rl-ks">${caja(l.length, l.length === 1 ? 'entrada' : 'entradas')}${anios.length ? caja(`${Math.min(...anios)}–${Math.max(...anios)}`, 'años') : ''}${trabajo ? caja(`${conPdf} de ${l.length}`, 'con justificante') : ''}</div><div class="rl-ed"><span class="rl-et">Editoriales</span>${[...ed].sort((a, b) => b[1] - a[1]).map(([e, n]) => `<span class="rl-c">${esc(e)} <b>${n}</b>${spiEd.has(e) ? `<i class="rl-q q${spiEd.get(e).q}" title="${esc(spiEd.get(e).nom)} · ICEE ${spiEd.get(e).icee}">${spiTexto(spiEd.get(e))}</i>` : /Amazon|IntechOpen|Otras/.test(e) ? '<i class="rl-q no">no está en SPI</i>' : ''}</span>`).join('')}</div><p class="rl-f">Calidad de la editorial: Scholarly Publishers Indicators (SPI 2022, CSIC), clasificación general por prestigio. Es la última edición publicada.</p></div>`;
  }
  // ---------- Justificantes automáticos (v0.17) ----------
  // propJ = { k: apartado, lista: [{ id, t, anio, cand: [...] }], marca: Set de ids, elegido: { id: índice } }
  let propJ = null;
  function htmlPropJ() {
    const L = propJ.lista, con = L.filter((x) => x.cand.length), sin = L.length - con.length;
    const fila = (x) => {
      const k = propJ.elegido[x.id] || 0, c = x.cand[k];
      return `<div class="pj-f ${propJ.marca.has(x.id) ? 'on' : ''}"><label class="pj-ck"><input type="checkbox" data-pjm="${x.id}" ${propJ.marca.has(x.id) ? 'checked' : ''}></label>
        <div class="pj-m"><b>${esc(x.t)}</b><small>${esc(x.anio || '')}</small></div>
        <div class="pj-d"><span class="bjn" style="--n:${c.nota}%">${c.nota}</span>${x.cand.length > 1 ? `<select class="bs" data-pjs="${x.id}">${x.cand.map((d, i) => `<option value="${i}" ${i === k ? 'selected' : ''}>${esc(d.nombre)} (${d.nota})</option>`).join('')}</select>` : `<span class="pj-n">${esc(c.nombre)}</span>`}<small>${esc(c.carpeta)}</small></div>
        <button class="bs" data-pjv="${x.id}">Ver</button></div>`;
    };
    return `<div class="pj"><div class="pj-cab"><b>Justificantes propuestos</b><span>${con.length} con propuesta${sin ? ` · ${sin} sin documento parecido en E:` : ''}${propJ.disco ? '' : ' · el disco E: no está conectado'}. Marca los correctos y pulsa «Aceptar».</span></div>
      ${con.map(fila).join('') || '<p class="cuenta">No he encontrado documentos parecidos.</p>'}
      <div class="pj-pie"><button class="bs prim" id="pjOk" ${propJ.marca.size ? '' : 'disabled'}>Aceptar ${propJ.marca.size} ${propJ.marca.size === 1 ? 'justificante' : 'justificantes'}</button><button class="bs" id="pjTodo">Marcar todos</button><button class="bs" id="pjNada">Desmarcar</button><button class="bs" id="pjX">Cerrar</button></div></div>`;
  }
  function ligarPropJ(caja, sinJust, clave) {
    const b = $('#bPJ', caja);
    if (b) b.onclick = async () => {
      b.textContent = 'Buscando en E:…'; b.disabled = true;
      const r = await window.api.proponerJust(sinJust.map((m) => m.id));
      if (r.error) { b.textContent = 'Buscar justificantes automáticamente'; b.disabled = false; return; }
      // Nada sale marcado: cada justificante lo valida el usuario (puede usar «Marcar todos»).
      propJ = { k: clave, lista: r.lista, disco: r.disco, elegido: {}, marca: new Set() };
      pintarLista();
    };
    if (!propJ) return;
    const cand = (id) => { const x = propJ.lista.find((z) => z.id === id); return x.cand[propJ.elegido[id] || 0]; };
    $$('[data-pjm]', caja).forEach((c) => { c.onchange = () => { const id = +c.dataset.pjm; if (c.checked) propJ.marca.add(id); else propJ.marca.delete(id); pintarLista(); }; });
    $$('[data-pjs]', caja).forEach((s) => { s.onchange = () => { propJ.elegido[+s.dataset.pjs] = +s.value; pintarLista(); }; });
    $$('[data-pjv]', caja).forEach((v) => { v.onclick = () => { const d = cand(+v.dataset.pjv); verNuevo = d.origen === 'suelto' ? d.archivo : d.ruta; verLibre = true; pintarVisor(); }; });
    const t = $('#pjTodo', caja); if (t) t.onclick = () => { propJ.lista.forEach((x) => { if (x.cand.length) propJ.marca.add(x.id); }); pintarLista(); };
    const n = $('#pjNada', caja); if (n) n.onclick = () => { propJ.marca.clear(); pintarLista(); };
    const x = $('#pjX', caja); if (x) x.onclick = () => { propJ = null; pintarLista(); };
    const ok = $('#pjOk', caja);
    if (ok) ok.onclick = async () => {
      const lista = [...propJ.marca].map((id) => { const d = cand(id); return d.origen === 'suelto' ? { origen: 'suelto', archivo: d.archivo, id } : { origen: 'disco', ruta: d.ruta, pista: d.carpeta + '/' + d.nombre, id }; });
      const nOk = lista.length;
      verLibre = false; verNuevo = null; propJ = null;
      await op('colocarLista', { lista }, `${nOk} ${nOk === 1 ? 'justificante añadido' : 'justificantes añadidos'}.`);
    };
  }
  let numVista = null; // numeración propia dentro de cada bloque
  // En una opción del menú (v0.17) las entradas se numeran 1, 2, 3… dentro de esa opción.
  // v0.17: también cuando el apartado del CVN está repartido en varias opciones del menú (cada opción numera desde 1).
  const repartido = () => actual && !actual.vista && !actual.cvn && P.datos.meritos.some((m) => m.cod === actual.c && m.vista);
  const conNumVista = (l, pintar) => { if (!actual || (!actual.vista && !repartido())) return pintar(); numVista = new Map(l.map((m, i) => [m.id, i + 1])); try { return pintar(); } finally { numVista = null; } };

  function htmlPremiosDistinciones(l) {
    const grupos = ['Premios personales y a trabajos en equipo', 'Premios de tesis doctorales codirigidas', 'Reconocimientos vinculados a la Cátedra'];
    return conNumVista(l, () => grupos.map((g, i) => {
      const ms = l.filter((m) => { const c = m.filas.flat().find((c) => c.e === 'Ámbito del reconocimiento'); return (c ? c.v : grupos[0]) === g; });
      return ms.length ? '<h3 class="tfe-gr">' + esc(g) + ' <span>' + ms.length + '</span></h3>' + ms.map(htmlMerito).join('') : '';
    }).join(''));
  }

  function htmlExperienciaDeportiva(l) {
    const grupos = ['Selecciones nacionales y deporte adaptado', 'Clubes deportivos', 'Escuelas y categorías de formación'];
    const texto = trabajo ? '<p class="cuenta">Cargos técnicos y dirección deportiva. Entradas existentes reorganizadas, sin duplicar méritos. Las temporadas indicadas como 1 o 2 están pendientes de concretar. Se conserva la visibilidad original de cada ficha y la documentación pendiente.</p>' : '';
    return texto + conNumVista(l, () => grupos.map((g) => {
      const ms = l.filter((m) => m.filas.flat().some((c) => c.e === 'Ámbito' && c.v === g));
      return ms.length ? '<h3 class="tfe-gr">' + esc(g) + ' <span>' + ms.length + '</span></h3>' + ms.map(htmlMerito).join('') : '';
    }).join(''));
  }

  function htmlGruposTFE(l) {
    const grupos = TIPOS_TFE.map(([k, nom]) => [k, k === 'X' && !trabajo ? 'Otros trabajos dirigidos' : nom, l.filter((m) => tipoTFE(m) === k)]).filter(([, , v]) => v.length);
    numVista = new Map(grupos.flatMap(([, , v]) => v.map((m, i) => [m.id, i + 1])));
    const nav = `<div class="tfe-nav">${grupos.map(([k, nom, v]) => `<button class="bs" data-tfe="${k}">${esc(nom)} <b>${v.length}</b></button>`).join('')}</div>`;
    const h = nav + grupos.map(([k, nom, v]) => `<h3 class="tfe-gr" id="tfe-${k}">${esc(nom)} <span>${v.length}</span></h3>${k === 'X' && trabajo ? '<p class="cuenta">Estas entradas no dicen si son tesis, TFM o TFG. Revísalas: alguna puede no ser un trabajo dirigido.</p>' : ''}${v.map(htmlMerito).join('')}`).join('');
    numVista = null;
    return h;
  }
  // ---------- Trabajos fin de estudios (14/11/2026): TFG y TFM dirigidos y tribunales, juntos en una página ----------
  // Se abre al pulsar el título «Trabajos fin de estudios» del menú de Docencia (código g:tfe).
  const TFE_B = [
    ['tfg', 'Trabajos fin de grado dirigidos', 'TFG dirigidos', '#5DCAA5'],
    ['tfm', 'Trabajos fin de máster dirigidos', 'TFM dirigidos', '#F0997B'],
    ['trib_tfg', 'Tribunales de TFG', 'tribunales de TFG', '#85B7EB'],
    ['trib_tfm', 'Tribunales de TFM', 'tribunales de TFM', '#FAC775'],
  ];
  let tfeAb = new Set(), tfeCurso = null, tfeAnimar = true, tfeD = null;
  const campoTFE = (m, e) => { for (const p of m.filas.flat()) if (p.e === e && p.v) return p.v; return ''; };
  const cursoTFE = (m) => { const c = campoTFE(m, 'Curso académico'); if (/^\d{4}\/\d{4}$/.test(c)) return c; const a = +m.anio; return a ? `${a - 1}/${a}` : ''; };
  const cursoC = (c) => (c ? `${c.slice(2, 4)}/${c.slice(7, 9)}` : '');
  function datosTFE() {
    const B = TFE_B.map(([v, nom, corto, col]) => ({ v, nom, corto, col, l: entradasMenu('v:' + v) }));
    const cursos = [...new Set(B.flatMap((b) => b.l.map(cursoTFE)).filter(Boolean))].sort();
    const por = cursos.map((c) => B.map((b) => b.l.filter((m) => cursoTFE(m) === c).length));
    const dir = [...B[0].l, ...B[1].l];
    const cal = { mh: 0, sb: 0, nt: 0, ap: 0 }, notas = [];
    for (const m of dir) {
      const q = campoTFE(m, 'Calificación obtenida'); if (!q) continue;
      const n = parseFloat(q.replace(',', '.')); if (!isNaN(n)) notas.push(n);
      if (/honor/i.test(q)) cal.mh++; else if (/sobresaliente/i.test(q)) cal.sb++; else if (/notable/i.test(q)) cal.nt++; else if (/aprobado/i.test(q)) cal.ap++;
    }
    const media = notas.length ? notas.reduce((a, b) => a + b, 0) / notas.length : null;
    return { B, cursos, por, cal, media, nCal: notas.length };
  }
  const fdec = (n) => n.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  function htmlTFE() {
    const D = (tfeD = datosTFE());
    const { B, cursos, por } = D;
    const nDir = B[0].l.length + B[1].l.length, nTri = B[2].l.length + B[3].l.length;
    const rango = cursos.length ? `${cursoC(cursos[0])} – ${cursoC(cursos[cursos.length - 1])}` : '';
    const an = tfeAnimar ? ' anima' : '';
    // Tarjetas
    const ks = B.map((b, i) => `<button class="tfx-k" data-tfk="${b.v}" style="--c:${b.col}"><i></i><b data-cuenta="${b.l.length}">${tfeAnimar ? 0 : b.l.length}</b><span>${esc(b.corto)}</span></button>`).join('');
    // Columnas apiladas por curso
    const W = 660, H = 190, top = 18, bot = 26, iz = 6;
    const max = Math.max(1, ...por.map((p) => p.reduce((a, b) => a + b, 0)));
    const paso = cursos.length ? (W - iz * 2) / cursos.length : 0, ancho = Math.min(30, paso * 0.58);
    const cols = cursos.map((c, k) => {
      let y = H - bot; const x = iz + paso * k + (paso - ancho) / 2;
      const tot = por[k].reduce((a, b) => a + b, 0);
      const seg = por[k].map((n, i) => { if (!n) return ''; const h = (n / max) * (H - top - bot); y -= h; return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${ancho.toFixed(1)}" height="${Math.max(0, h - 1.5).toFixed(1)}" rx="2.5" fill="${B[i].col}"/>`; }).join('');
      return `<g class="tfx-col ${tfeCurso === c ? 'on' : ''} ${tfeCurso && tfeCurso !== c ? 'dim' : ''}" data-tfc="${c}" style="--d:${(k * 0.05).toFixed(2)}s"><rect class="tfx-hit" x="${(iz + paso * k).toFixed(1)}" y="0" width="${paso.toFixed(1)}" height="${H}" fill="transparent"/><g class="tfx-bar">${seg}</g><text x="${(x + ancho / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" class="tfx-tot">${tot}</text><text x="${(x + ancho / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="tfx-ax">${cursoC(c)}</text></g>`;
    }).join('');
    // Calificaciones de los trabajos dirigidos
    const C = D.cal, tc = C.mh + C.sb + C.nt + C.ap;
    const tramo = (n, t, col) => (n ? `<span style="flex:${n};background:${col}" title="${t}: ${n}"></span>` : '');
    const ley = (n, t, col) => (n ? `<em><i style="background:${col}"></i>${t} <b>${n}</b></em>` : '');
    const notas = tc ? `<div class="tfx-cal"><div class="tfx-cal-c"><span>Calificaciones de los ${tc} trabajos dirigidos</span>${D.media ? `<b>${fdec(D.media)}</b><small>nota media</small>` : ''}</div><div class="tfx-cal-b${an}">${tramo(C.mh, 'Matrícula de Honor', '#F4C0D1')}${tramo(C.sb, 'Sobresaliente', '#5DCAA5')}${tramo(C.nt, 'Notable', '#85B7EB')}${tramo(C.ap, 'Aprobado', '#B4B2A9')}</div><div class="tfx-cal-l">${ley(C.mh, 'Matrícula de Honor', '#F4C0D1')}${ley(C.sb, 'Sobresaliente', '#5DCAA5')}${ley(C.nt, 'Notable', '#85B7EB')}${ley(C.ap, 'Aprobado', '#B4B2A9')}</div></div>` : '';
    const panel = `<section class="tfx${an}">
      <div class="tfx-iz">
        <p class="tfx-sup">DIRECCIÓN Y EVALUACIÓN · UNIVERSIDAD DE MURCIA</p>
        <h3>${nDir} trabajos dirigidos y ${nTri} tribunales</h3>
        <p class="tfx-txt">${cursos.length} cursos académicos (${rango}) en el Grado en Ciencias de la Actividad Física y del Deporte y en el Máster en Investigación en Ciencias de la Actividad Física y del Deporte.</p>
        <div class="tfx-ks">${ks}</div>
        ${notas}
      </div>
      <div class="tfx-de">
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Trabajos y tribunales por curso académico">${cols}</svg>
        <div class="tfx-inf" id="tfxInf">${tfeCurso ? infoCurso(tfeCurso) : 'Pasa por un curso para ver su detalle; púlsalo para ver solo ese curso.'}</div>
      </div>
    </section>`;
    const filtro = tfeCurso ? `<div class="tfx-fil">Curso ${esc(tfeCurso)} <button id="tfxQ" aria-label="Ver todos los cursos">Ver todos ×</button></div>` : '';
    const bloques = B.map((b) => {
      const l = tfeCurso ? b.l.filter((m) => cursoTFE(m) === tfeCurso) : b.l;
      const cs = [...new Set(b.l.map(cursoTFE).filter(Boolean))].sort();
      const r = cs.length ? (cs.length > 1 ? `${cursoC(cs[0])} – ${cursoC(cs[cs.length - 1])}` : cursoC(cs[0])) : '';
      const abierto = l.length && (tfeAb.has(b.v) || (tfeCurso && l.length));
      numVista = new Map(l.map((m, i) => [m.id, i + 1]));
      const html = abierto ? l.map(htmlMerito).join('') : '';
      numVista = null;
      return `<details class="tfb ${l.length ? '' : 'vacio'}" data-tfb="${b.v}" style="--c:${b.col}" ${abierto ? 'open' : ''}><summary><i></i><span class="tfb-t">${esc(b.nom)}</span><span class="tfb-r">${tfeCurso ? (l.length ? 'en este curso' : 'ninguno en este curso') : r}</span><b>${l.length}</b><span class="tfb-fl" aria-hidden="true"></span></summary><div class="tfb-l">${html}</div></details>`;
    }).join('');
    return panel + filtro + `<div class="tfb-s">${bloques}</div>`;
  }
  function infoCurso(c) {
    const D = tfeD, k = D.cursos.indexOf(c); if (k < 0) return '';
    const p = D.por[k], tot = p.reduce((a, b) => a + b, 0);
    return `<b>Curso ${esc(c)}</b> · ${tot} en total<br>${D.B.map((b, i) => `<span class="tfx-pt"><i style="background:${b.col}"></i>${p[i]} ${esc(b.corto)}</span>`).join('')}`;
  }
  function ligarTFE(caja) {
    const sec = $('.tfx', caja); if (!sec) return;
    const inf = $('#tfxInf', sec), base = inf.innerHTML;
    if (tfeAnimar) {
      tfeAnimar = false;
      $$('[data-cuenta]', sec).forEach((e) => {
        const fin = +e.dataset.cuenta, t0 = performance.now(), dur = 900;
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) { e.textContent = fin; return; }
        const paso = (t) => { const x = Math.min(1, (t - t0) / dur); e.textContent = Math.round(fin * (1 - Math.pow(1 - x, 3))); if (x < 1) requestAnimationFrame(paso); };
        requestAnimationFrame(paso);
      });
      setTimeout(() => sec.classList.remove('anima'), 1600);
    }
    $$('.tfx-col', sec).forEach((g) => {
      g.onmouseenter = () => { inf.innerHTML = infoCurso(g.dataset.tfc); $$('.tfx-col', sec).forEach((x) => x.classList.toggle('hov', x === g)); };
      g.onmouseleave = () => { inf.innerHTML = base; $$('.tfx-col', sec).forEach((x) => x.classList.remove('hov')); };
      g.onclick = () => { tfeCurso = tfeCurso === g.dataset.tfc ? null : g.dataset.tfc; pintarLista(); };
    });
    $$('[data-tfk]', sec).forEach((b) => {
      b.onclick = () => { tfeAb.add(b.dataset.tfk); pintarLista(); const d = $(`[data-tfb="${b.dataset.tfk}"]`, caja); if (d) d.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
    });
    const q = $('#tfxQ', caja); if (q) q.onclick = () => { tfeCurso = null; pintarLista(); };
    $$('.tfb', caja).forEach((d) => {
      $('summary', d).onclick = (e) => {
        e.preventDefault();
        if (d.classList.contains('vacio')) return;
        const v = d.dataset.tfb, y = $('#lista').scrollTop;
        if (d.open) tfeAb.delete(v); else tfeAb.add(v);
        if (tfeCurso && d.open) { d.open = false; return; }
        pintarLista(); $('#lista').scrollTop = y;
      };
    });
  }
  // ---------- Cursos y seminarios recibidos (14/11/2026): resumen de toda la formación recibida ----------
  // Se abre al pulsar el título «Cursos y seminarios recibidos» del menú de Formación (código g:cur).
  // Los bloques son las opciones que van debajo de ese título en el menú, en su orden.
  const CUR_COL = ['#F0997B', '#5DCAA5', '#FAC775', '#85B7EB', '#AFA9EC', '#ED93B1'];
  let curAb = new Set(), curEpoca = null, curAnimar = true, curD = null;
  const horasDe = (m) => { const v = campoTFE(m, 'Duración en horas'); const x = String(v).match(/\d+(?:[.,]\d+)?/); return x ? parseFloat(x[0].replace(',', '.')) : 0; };
  const tituloCur = (m) => campoTFE(m, 'Título del curso/seminario') || campoTFE(m, 'Título de la formación') || m.t || '';
  const entidadCur = (m) => campoTFE(m, 'Entidad organizadora') || campoTFE(m, 'Entidad de titulación') || '';
  const anioCur = (m) => { const a = parseInt(m.anio, 10); return a > 1900 ? a : null; };
  const fhC = (n) => n.toLocaleString('es-ES', { maximumFractionDigits: 1, useGrouping: 'always' });
  const epocaDe = (a) => (a < 2000 ? '1990' : a < 2010 ? '2000' : a < 2020 ? '2010' : '2020');
  const nomEpoca = { 1990: 'Años 90', 2000: '2000 – 2009', 2010: '2010 – 2019', 2020: 'Desde 2020' };
  function bloquesCur() {
    const f = MENU.find((x) => x[1] && x[1].some((o) => o[0] === 'g:cur'));
    if (!f) return [];
    const ops = f[1], i = ops.findIndex((o) => o[0] === 'g:cur'), out = [];
    for (let k = i + 1; k < ops.length && ops[k][2] !== 'h'; k++) out.push({ c: ops[k][0], nom: ops[k][1], col: CUR_COL[out.length % CUR_COL.length] });
    return out;
  }
  function datosCur() {
    const B = bloquesCur().map((b) => { const l = entradasMenu(b.c); return { ...b, l, h: l.reduce((s, m) => s + horasDe(m), 0) }; });
    const todos = B.flatMap((b, i) => b.l.map((m) => ({ m, i, a: anioCur(m), h: horasDe(m) })));
    const anios = todos.map((x) => x.a).filter(Boolean);
    const ent = new Map();
    for (const x of todos) { const e = entidadCur(x.m).replace(/\s+/g, ' ').trim(); if (!e) continue; const k = e.toLowerCase().replace(/[.,;]+$/, ''); const v = ent.get(k) || { e, n: 0 }; v.n++; ent.set(k, v); }
    const topEnt = [...ent.values()].sort((a, b) => b.n - a.n).filter((x) => x.n > 1).slice(0, 5);
    const epocas = [...new Set(anios.map(epocaDe))].sort();
    return { B, todos, desde: Math.min(...anios), hasta: Math.max(...anios), horas: B.reduce((s, b) => s + b.h, 0), n: todos.length, nEnt: ent.size, topEnt, epocas };
  }
  function htmlCur() {
    const D = (curD = datosCur());
    if (!D.B.length) return '<p class="cuenta">No hay apartados debajo de este título en el menú.</p>';
    const an = curAnimar ? ' anima' : '';
    const maxH = Math.max(1, ...D.B.map((b) => b.h));
    const kp = (n, t, dec) => `<div class="crx-kp"><b data-cuenta="${n}"${dec ? ' data-mil="1"' : ''}>${curAnimar ? 0 : dec ? fhC(n) : n}</b><span>${t}</span></div>`;
    const tipos = D.B.map((b, i) => `<button class="crx-ty" data-crk="${i}" style="--c:${b.col}"><span class="crx-ty-n"><i></i>${esc(b.nom)}</span><b>${b.l.length}</b><em>${fhC(b.h)} h</em><span class="crx-ty-b"><span style="width:${Math.max(2, (b.h / maxH) * 100).toFixed(1)}%"></span></span></button>`).join('');
    const ents = D.topEnt.length ? D.topEnt.map((x) => `<li><span>${esc(x.e)}</span><b>${x.n}</b></li>`).join('') : '<li><span>Sin entidades repetidas</span></li>';
    // Línea del tiempo: un punto por curso, del tamaño de sus horas
    const W = 1200, H = 215, base = 178, iz = 18, de = 18;
    const x = (a) => (D.hasta === D.desde ? W / 2 : iz + ((a - D.desde) / (D.hasta - D.desde)) * (W - iz - de));
    const maxh = Math.max(1, ...D.todos.map((t) => t.h));
    const rad = (h) => 3.4 + 7.6 * Math.sqrt((h || 1) / maxh);
    const porA = new Map(); D.todos.filter((t) => t.a).forEach((t) => { if (!porA.has(t.a)) porA.set(t.a, []); porA.get(t.a).push(t); });
    let puntos = '';
    for (const [a, l] of porA) {
      l.sort((p, q) => q.h - p.h);
      const rm = Math.max(...l.map((t) => rad(t.h))), alto = base - 14, porCol = Math.max(1, Math.floor(alto / (rm * 2 + 1.5)));
      const ncol = Math.ceil(l.length / porCol);
      l.forEach((t, k) => {
        const col = Math.floor(k / porCol), fila = k % porCol;
        const cx = x(a) + (col - (ncol - 1) / 2) * (rm * 2 + 1.5), cy = base - 6 - rm - fila * (rm * 2 + 1.5);
        const fuera = curEpoca && epocaDe(a) !== curEpoca;
        puntos += `<circle class="crx-p${fuera ? ' dim' : ''}" data-crm="${t.m.id}" data-crb="${t.i}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${rad(t.h).toFixed(1)}" fill="${D.B[t.i].col}" style="--d:${((a - D.desde) * 0.025 + fila * 0.02).toFixed(2)}s"/>`;
      });
    }
    const marcas = []; for (let a = Math.ceil(D.desde / 5) * 5; a <= D.hasta; a += 5) marcas.push(a);
    if (!marcas.includes(D.desde)) marcas.unshift(D.desde); if (!marcas.includes(D.hasta)) marcas.push(D.hasta);
    const eje = `<line x1="${iz}" x2="${W - de}" y1="${base}" y2="${base}" class="crx-eje"/>` + marcas.filter((a, i, l) => i === 0 || i === l.length - 1 || (a - l[0] > 2 && l[l.length - 1] - a > 2)).map((a) => `<line x1="${x(a)}" x2="${x(a)}" y1="${base}" y2="${base + 6}" class="crx-eje"/><text x="${x(a)}" y="${base + 26}" text-anchor="middle" class="crx-ax">${a}</text>`).join('');
    const chips = `<div class="crx-ch"><button class="${curEpoca ? '' : 'on'}" data-cre="">Todo</button>${D.epocas.map((e) => `<button class="${curEpoca === e ? 'on' : ''}" data-cre="${e}">${nomEpoca[e]}</button>`).join('')}</div>`;
    const panel = `<section class="crx${an}">
      <div class="crx-cab"><div><p class="tfx-sup">FORMACIÓN RECIBIDA · ${D.desde} – ${D.hasta}</p><h3>${D.n} cursos y seminarios, ${fhC(D.horas)} horas de formación</h3></div>
        <div class="crx-kps">${kp(D.n, 'cursos')}${kp(D.horas, 'horas', true)}${kp(D.hasta - D.desde + 1, 'años')}${kp(D.nEnt, 'entidades')}</div></div>
      <div class="crx-g">
        <div class="crx-box"><p class="crx-lab">Horas por tipo de curso</p>${tipos}</div>
        <div class="crx-box"><p class="crx-lab">Entidades que más se repiten</p><ol class="crx-en">${ents}</ol></div>
      </div>
      <div class="crx-box crx-tl"><div class="crx-tl-c"><p class="crx-lab">Línea del tiempo · cada punto es un curso; cuanto más grande, más horas</p>${chips}</div>
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cursos por año">${eje}${puntos}</svg>
        <div class="crx-inf" id="crxInf">Pasa por un punto para ver el curso; púlsalo para ir a su ficha.</div></div>
    </section>`;
    const bloques = D.B.map((b, i) => {
      const l = curEpoca ? b.l.filter((m) => anioCur(m) && epocaDe(anioCur(m)) === curEpoca) : b.l;
      const as = b.l.map(anioCur).filter(Boolean), r = as.length ? (Math.min(...as) === Math.max(...as) ? `${Math.min(...as)}` : `${Math.min(...as)} – ${Math.max(...as)}`) : '';
      const hl = l.reduce((s, m) => s + horasDe(m), 0);
      const abierto = l.length && (curAb.has(i) || (curEpoca && l.length));
      numVista = new Map(l.map((m, k) => [m.id, k + 1]));
      const html = abierto ? l.map(htmlMerito).join('') : '';
      numVista = null;
      return `<details class="tfb ${l.length ? '' : 'vacio'}" data-crb="${i}" style="--c:${b.col}" ${abierto ? 'open' : ''}><summary><i></i><span class="tfb-t">${esc(b.nom)}</span><span class="tfb-r">${curEpoca ? (l.length ? `${nomEpoca[curEpoca]} · ${fhC(hl)} h` : `ninguno en ${nomEpoca[curEpoca].toLowerCase()}`) : `${r} · ${fhC(hl)} h`}</span><b>${l.length}</b><span class="tfb-fl" aria-hidden="true"></span></summary><div class="tfb-l">${html}</div></details>`;
    }).join('');
    return panel + `<div class="tfb-s">${bloques}</div>`;
  }
  function ligarCur(caja) {
    const sec = $('.crx', caja); if (!sec) return;
    const inf = $('#crxInf', sec), base = inf.innerHTML, D = curD;
    if (curAnimar) {
      curAnimar = false;
      $$('[data-cuenta]', sec).forEach((e) => {
        const fin = +e.dataset.cuenta, mil = e.dataset.mil, t0 = performance.now(), dur = 1000;
        const fmt = (v) => (mil ? fhC(Math.round(v)) : Math.round(v));
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) { e.textContent = mil ? fhC(fin) : fin; return; }
        const paso = (t) => { const p = Math.min(1, (t - t0) / dur); e.textContent = p < 1 ? fmt(fin * (1 - Math.pow(1 - p, 3))) : mil ? fhC(fin) : fin; if (p < 1) requestAnimationFrame(paso); };
        requestAnimationFrame(paso);
      });
      setTimeout(() => sec.classList.remove('anima'), 2000);
    }
    const abrirEn = (i, id) => {
      curAb.add(+i); pintarLista();
      const d = $(`details[data-crb="${i}"]`, caja); if (!d) return;
      const e = id && $(`.merito[data-id="${id}"]`, d);
      (e || d).scrollIntoView({ block: e ? 'center' : 'start', behavior: 'smooth' });
      if (e) { e.classList.add('on'); setTimeout(() => e.classList.remove('on'), 2500); }
    };
    $$('.crx-p', sec).forEach((p) => {
      const t = D.todos.find((x) => String(x.m.id) === p.dataset.crm);
      p.onmouseenter = () => { inf.innerHTML = `<b>${esc(tituloCur(t.m))}</b><br><span class="tfx-pt"><i style="background:${D.B[t.i].col}"></i>${esc(D.B[t.i].nom)}</span>${t.a ? ` · ${t.a}` : ''}${t.h ? ` · ${fhC(t.h)} h` : ''}${entidadCur(t.m) ? ` · ${esc(entidadCur(t.m))}` : ''}`; p.classList.add('hov'); };
      p.onmouseleave = () => { inf.innerHTML = base; p.classList.remove('hov'); };
      p.onclick = () => abrirEn(p.dataset.crb, t.m.id);
    });
    $$('[data-crk]', sec).forEach((b) => (b.onclick = () => abrirEn(b.dataset.crk)));
    $$('[data-cre]', sec).forEach((b) => (b.onclick = () => { curEpoca = b.dataset.cre || null; pintarLista(); }));
    $$('details[data-crb]', caja).forEach((d) => {
      $('summary', d).onclick = (e) => {
        e.preventDefault();
        if (d.classList.contains('vacio')) return;
        const i = +d.dataset.crb, y = $('#lista').scrollTop;
        if (d.open) curAb.delete(i); else curAb.add(i);
        if (curEpoca && d.open) { d.open = false; return; }
        pintarLista(); $('#lista').scrollTop = y;
      };
    });
  }
  // ---------- Cursos, material e innovación (14/11/2026): resumen de la docencia más allá de las clases ----------
  // Se abre al pulsar el título «Cursos, material e innovación» del menú de Docencia (código g:cmi).
  // Los bloques son las opciones de debajo de ese título en el menú; se agrupan en tres ejes.
  const CMI_EJES = [
    { k: 'f', nom: 'Formar', sub: 'Tutorías, cursos y seminarios', col: '#5DCAA5', cods: ['4.3', '4.4'] },
    { k: 'm', nom: 'Crear material', sub: 'Publicaciones, libros y material en abierto', col: '#85B7EB', cods: ['4.5', 'v:libros_doc', 'v:digitum'] },
    { k: 'i', nom: 'Innovar', sub: 'Proyectos, grupo y aportaciones', col: '#F0997B', cods: [] },
  ];
  let cmiAb = new Set(), cmiAnio = null, cmiAnimar = true, cmiD = null;
  function bloquesDeTitulo(cod) {
    const f = MENU.find((x) => x[1] && x[1].some((o) => o[0] === cod)); if (!f) return [];
    const ops = f[1], i = ops.findIndex((o) => o[0] === cod), out = [];
    for (let k = i + 1; k < ops.length && ops[k][2] !== 'h'; k++) out.push({ c: ops[k][0], nom: ops[k][1] });
    return out;
  }
  const anioCmi = (m) => { const a = parseInt(m.anio, 10); if (a > 1900) return a; const f = campoTFE(m, 'Fecha') || campoTFE(m, 'Fecha de inicio-fin') || ''; const y = f.match(/(19|20)\d{2}/); return y ? +y[0] : null; };
  function datosCmi() {
    const B = bloquesDeTitulo('g:cmi').map((b) => {
      const e = CMI_EJES.findIndex((x) => x.cods.includes(b.c)); const ej = e < 0 ? 2 : e;
      return { ...b, ej, col: CMI_EJES[ej].col, l: entradasMenu(b.c) };
    });
    const ejes = CMI_EJES.map((e, i) => ({ ...e, B: B.map((b, k) => ({ ...b, k })).filter((b) => b.ej === i) }));
    ejes.forEach((e) => (e.n = e.B.reduce((s, b) => s + b.l.length, 0)));
    const todos = B.flatMap((b, k) => b.l.map((m) => ({ m, k, ej: b.ej, a: anioCmi(m) })));
    const as = todos.map((t) => t.a).filter(Boolean);
    const desde = Math.min(...as), hasta = Math.max(...as);
    const celda = {}; for (const t of todos) if (t.a) { const c = (celda[t.a] = celda[t.a] || [0, 0, 0]); c[t.ej]++; }
    // Destacados, sacados de las propias fichas
    const de = (c) => (B.find((b) => b.c === c) || { l: [] }).l;
    const dest = [];
    const pr = de('4.6'); if (pr.length) { const ip = pr.filter((m) => /principal|coordinador/i.test(campoTFE(m, 'Tipo de participación'))).length; dest.push([`${ip} de ${pr.length}`, 'proyectos de innovación docente como investigador principal o coordinador']); }
    const gid = de('v:gid'); const coord = gid.find((m) => /coordinador/i.test(campoTFE(m, 'Papel')) || /coordinador/i.test(m.t)); if (coord) { const n = (coord.t.match(/n[ºo°]\s*(\d+)/i) || [])[1]; dest.push(['Coordinador', `del Grupo de Innovación Docente${n ? ` nº ${n}` : ''} de la Universidad de Murcia`]); }
    const dg = de('v:digitum'); if (dg.length) dest.push([String(dg.length), 'materiales docentes en abierto en Digitum']);
    const pub = de('4.5').length + de('v:libros_doc').length; if (pub) dest.push([String(pub), `publicaciones docentes, ${de('v:libros_doc').length} de ellas libros`]);
    const cu = de('4.4'); if (cu.length) { const h = cu.reduce((s, m) => s + (parseFloat(String(campoTFE(m, 'Horas impartidas')).replace(',', '.')) || 0), 0); dest.push([String(cu.length), `cursos y seminarios impartidos${h ? ` (${fhC(h)} h)` : ''}`]); }
    return { B, ejes, todos, desde, hasta, celda, dest, n: todos.length };
  }
  function htmlCmi() {
    const D = (cmiD = datosCmi());
    if (!D.B.length) return '<p class="cuenta">No hay apartados debajo de este título en el menú.</p>';
    const an = cmiAnimar ? ' anima' : '';
    // Tres ejes, cada uno con sus apartados como teselas
    const ejes = D.ejes.map((e, i) => `<div class="cmi-ej" style="--c:${e.col};--d:${(i * 0.1).toFixed(1)}s">
        <div class="cmi-ej-c"><b data-cuenta="${e.n}">${cmiAnimar ? 0 : e.n}</b><div><span>${esc(e.nom)}</span><small>${esc(e.sub)}</small></div></div>
        <div class="cmi-ts">${e.B.map((b) => `<button class="cmi-t ${b.l.length ? '' : 'vacio'}" data-cmk="${b.k}"><b>${b.l.length}</b><span>${esc(b.nom)}</span></button>`).join('')}</div></div>`).join('');
    // Mapa de calor: ejes × años
    const anios = []; for (let a = D.desde; a <= D.hasta; a++) anios.push(a);
    const max = Math.max(1, ...Object.values(D.celda).flat());
    const filas = D.ejes.map((e, i) => `<div class="cmi-fl"><span class="cmi-fl-n" style="--c:${e.col}">${esc(e.nom)}</span><div class="cmi-cs" style="grid-template-columns:repeat(${anios.length},minmax(0,1fr))">${anios.map((a, k) => { const n = (D.celda[a] || [0, 0, 0])[i]; const op = n ? 0.25 + 0.75 * Math.sqrt(n / max) : 0; return `<span class="cmi-c ${n ? 'si' : ''} ${cmiAnio && cmiAnio !== a ? 'dim' : ''} ${cmiAnio === a ? 'on' : ''}" data-cma="${a}" style="--o:${op.toFixed(2)};--c:${e.col};--d:${(k * 0.012 + i * 0.05).toFixed(3)}s">${n > 1 ? n : ''}</span>`; }).join('')}</div></div>`).join('');
    const marcas = `<div class="cmi-fl cmi-ej-x"><span class="cmi-fl-n"></span><div class="cmi-cs" style="grid-template-columns:repeat(${anios.length},minmax(0,1fr))">${anios.map((a) => `<span>${a % 5 === 0 || a === D.desde || a === D.hasta ? a : ''}</span>`).join('')}</div></div>`;
    const dest = D.dest.map(([n, t]) => `<li><b>${esc(n)}</b><span>${esc(t)}</span></li>`).join('');
    const panel = `<section class="crx cmi${an}">
      <div class="crx-cab"><div><p class="tfx-sup">DOCENCIA MÁS ALLÁ DEL AULA · ${D.desde} – ${D.hasta}</p><h3>${D.n} méritos para formar, crear material e innovar</h3></div></div>
      <div class="cmi-ejs">${ejes}</div>
      <div class="cmi-g">
        <div class="crx-box"><div class="crx-tl-c"><p class="crx-lab">Año a año · cuanto más intenso el color, más méritos</p>${cmiAnio ? `<button class="cmi-x" id="cmiQ">Ver todos los años ×</button>` : ''}</div>${filas}${marcas}
          <div class="crx-inf" id="cmiInf">${cmiAnio ? infoCmi(cmiAnio) : 'Pasa por una casilla para ver ese año; púlsala para ver solo sus méritos.'}</div></div>
        <div class="crx-box"><p class="crx-lab">Para destacar</p><ul class="cmi-de">${dest}</ul></div>
      </div>
    </section>`;
    const filtro = cmiAnio ? `<div class="tfx-fil">Año ${cmiAnio} <button id="cmiQ2" aria-label="Ver todos los años">Ver todos ×</button></div>` : '';
    const bloques = D.ejes.map((e) => `<p class="cmi-gt" style="--c:${e.col}"><i></i>${esc(e.nom)}<span>${e.n}</span></p>` + e.B.map((b) => {
      const l = cmiAnio ? b.l.filter((m) => anioCmi(m) === cmiAnio) : b.l;
      const as = b.l.map(anioCmi).filter(Boolean), r = as.length ? (Math.min(...as) === Math.max(...as) ? `${Math.min(...as)}` : `${Math.min(...as)} – ${Math.max(...as)}`) : '';
      const abierto = l.length && (cmiAb.has(b.k) || (cmiAnio && l.length));
      numVista = new Map(l.map((m, k) => [m.id, k + 1]));
      const html = abierto ? l.map(htmlMerito).join('') : '';
      numVista = null;
      return `<details class="tfb ${l.length ? '' : 'vacio'}" data-cmb="${b.k}" style="--c:${b.col}" ${abierto ? 'open' : ''}><summary><i></i><span class="tfb-t">${esc(b.nom)}</span><span class="tfb-r">${cmiAnio ? (l.length ? `en ${cmiAnio}` : `ninguno en ${cmiAnio}`) : r}</span><b>${l.length}</b><span class="tfb-fl" aria-hidden="true"></span></summary><div class="tfb-l">${html}</div></details>`;
    }).join('')).join('');
    return panel + filtro + `<div class="tfb-s">${bloques}</div>`;
  }
  function infoCmi(a) {
    const D = cmiD, l = D.todos.filter((t) => t.a === a); if (!l.length) return `<b>${a}</b> · sin méritos ese año`;
    const por = D.B.map((b, k) => [b, l.filter((t) => t.k === k).length]).filter(([, n]) => n);
    return `<b>${a}</b> · ${l.length} ${l.length === 1 ? 'mérito' : 'méritos'}<br>${por.map(([b, n]) => `<span class="tfx-pt"><i style="background:${b.col}"></i><b>${n}</b>&nbsp;${esc(b.nom)}</span>`).join('')}`;
  }
  function ligarCmi(caja) {
    const sec = $('.cmi', caja); if (!sec) return;
    const inf = $('#cmiInf', sec), base = inf.innerHTML;
    if (cmiAnimar) {
      cmiAnimar = false;
      $$('[data-cuenta]', sec).forEach((e) => {
        const fin = +e.dataset.cuenta, t0 = performance.now(), dur = 900;
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) { e.textContent = fin; return; }
        const paso = (t) => { const p = Math.min(1, (t - t0) / dur); e.textContent = Math.round(fin * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(paso); };
        requestAnimationFrame(paso);
      });
      setTimeout(() => sec.classList.remove('anima'), 1800);
    }
    $$('.cmi-c', sec).forEach((c) => {
      c.onmouseenter = () => { inf.innerHTML = infoCmi(+c.dataset.cma); $$(`.cmi-c[data-cma="${c.dataset.cma}"]`, sec).forEach((x) => x.classList.add('hov')); };
      c.onmouseleave = () => { inf.innerHTML = base; $$('.cmi-c.hov', sec).forEach((x) => x.classList.remove('hov')); };
      c.onclick = () => { const a = +c.dataset.cma; cmiAnio = cmiAnio === a ? null : a; pintarLista(); };
    });
    $$('[data-cmk]', sec).forEach((b) => (b.onclick = () => {
      if (b.classList.contains('vacio')) return;
      cmiAb.add(+b.dataset.cmk); pintarLista();
      const d = $(`details[data-cmb="${b.dataset.cmk}"]`, caja); if (d) d.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }));
    [$('#cmiQ', caja), $('#cmiQ2', caja)].forEach((q) => { if (q) q.onclick = () => { cmiAnio = null; pintarLista(); }; });
    $$('details[data-cmb]', caja).forEach((d) => {
      $('summary', d).onclick = (e) => {
        e.preventDefault();
        if (d.classList.contains('vacio')) return;
        const k = +d.dataset.cmb, y = $('#lista').scrollTop;
        if (d.open) cmiAb.delete(k); else cmiAb.add(k);
        if (cmiAnio && d.open) { d.open = false; return; }
        pintarLista(); $('#lista').scrollTop = y;
      };
    });
  }
  // ---------- Dirección de tesis doctorales (14/11/2026): el abanico de doctores y tribunales ----------
  // Se abre al pulsar el título «Dirección de tesis doctorales» del menú de Investigación (código g:dtd).
  let dtdAb = new Set(), dtdAnimar = true, dtdD = null;
  const libreDtd = (m) => m.filas.flat().filter((p) => !p.e).map((p) => p.v).join(' ');
  function uniDtd(s) {
    s = String(s || '');
    if (/pa[ií]s vasco/i.test(s)) return 'Universidad del País Vasco';
    if (/costa rica/i.test(s)) return 'Universidad Nacional de Costa Rica';
    if (/granada/i.test(s)) return 'Universidad de Granada';
    if (/almer[ií]a/i.test(s)) return 'Universidad de Almería';
    if (/extremadura/i.test(s)) return 'Universidad de Extremadura';
    if (/valencia/i.test(s)) return 'Universitat de València';
    if (/pernambuco|para[ií]ba/i.test(s)) return 'Universidade de Pernambuco (Brasil)';
    if (/murcia/i.test(s)) return 'Universidad de Murcia';
    const u = s.match(/Universi(dad|dade|tat)[^.,;]*/); return u ? u[0].trim() : '';
  }
  function nombreCorto(n) {
    const w = n.trim().split(/\s+/), part = /^(de|del|la|las|los|y)$/i, np = w.filter((x) => !part.test(x)).length;
    let i = 1, nombre = w[0];
    if (np >= 4 && w[1] && !part.test(w[1])) { nombre += ' ' + w[1][0] + '.'; i = 2; }
    let ap = ''; while (i < w.length && part.test(w[i])) ap += w[i++] + ' ';
    return (nombre + ' ' + ap + (w[i] || '')).trim();
  }
  const extranjera = (u) => /costa rica|brasil|pernambuco/i.test(u);
  const enCursoDtd = (m) => m.vista === 'tesis_curso' || (/en direcci[oó]n/i.test(m.t) && !campoTFE(m, 'Fecha de defensa'));
  function datosDtd() {
    const B = bloquesDeTitulo('g:dtd').map((b, k) => ({ ...b, k, l: entradasMenu(b.c) }));
    const esTrib = (b) => /trib/i.test(b.c);
    const tesis = B.filter((b) => !esTrib(b) && /tesis/i.test(b.c)).flatMap((b) => b.l.map((m) => ({ m, k: b.k })));
    const trib = B.filter(esTrib).flatMap((b) => b.l.map((m) => ({ m, k: b.k })));
    for (const t of tesis) {
      const m = t.m;
      t.a = anioCmi(m); t.curso = enCursoDtd(m);
      t.nom = campoTFE(m, 'Alumno/a') || campoTFE(m, 'Doctorando/a') || '';
      t.tit = (campoTFE(m, 'Título del trabajo') || m.t).replace(/^Tesis( en direcci[oó]n)?\s*-\s*/i, '');
      t.uni = uniDtd(campoTFE(m, 'Entidad de realización'));
      t.cum = /cum laude/i.test(campoTFE(m, 'Calificación obtenida'));
      t.cal = campoTFE(m, 'Calificación obtenida');
      t.co = campoTFE(m, 'Codirector/a tesis') || (/co-?direc/i.test(campoTFE(m, 'Explicación narrativa')) ? 'sí' : '');
      t.int = /s[ií]/i.test(campoTFE(m, 'Doctorado Europeo / Internacional'));
    }
    tesis.sort((p, q) => (p.curso - q.curso) || (p.a || 9999) - (q.a || 9999));
    for (const t of trib) {
      const m = t.m, tx = libreDtd(m);
      t.a = anioCmi(m); t.cargo = campoTFE(m, 'Cargo en el tribunal') || '';
      t.nom = (tx.match(/(?:DOCTORANDO|ALUMNO):\s*(?:D\.\s*)?([^.]+(?:\.[^A-Z:]*)?)\./) || [])[1] || '';
      t.tit = (tx.match(/T[ÍI]TULO:\s*[“"]?([^.]+)/) || [])[1] || campoTFE(m, 'Título del trabajo') || (tx.length < 160 ? tx : '') || m.t;
      t.uni = /pernambuco|para[ií]ba|brasil|costa rica/i.test(tx) ? uniDtd(tx) : uniDtd((tx.match(/UNIVERSIDAD:\s*([^.]+)/) || [])[1] || tx);
    }
    trib.sort((p, q) => (p.a || 9999) - (q.a || 9999));
    const def = tesis.filter((t) => !t.curso);
    const unis = new Map(); for (const t of def) { const u = t.uni || 'Sin universidad indicada'; unis.set(u, (unis.get(u) || 0) + 1); }
    const as = [...tesis, ...trib].map((t) => t.a).filter(Boolean);
    return { B, tesis, trib, def, unis: [...unis].sort((a, b) => (a[0].startsWith('Sin') - b[0].startsWith('Sin')) || b[1] - a[1]),
      cum: def.filter((t) => t.cum).length, co: def.filter((t) => t.co).length, ext: def.filter((t) => extranjera(t.uni)).length,
      pres: trib.filter((t) => /presidente/i.test(t.cargo)).length, tribExt: trib.filter((t) => extranjera(t.uni)).length,
      desde: Math.min(...as), hasta: Math.max(...as) };
  }
  const colTesis = (t) => (t.curso ? '#FAC775' : extranjera(t.uni) ? '#F0997B' : t.uni && !/murcia/i.test(t.uni) ? '#85B7EB' : '#5DCAA5');
  function htmlDtd() {
    const D = (dtdD = datosDtd());
    if (!D.B.length) return '<p class="cuenta">No hay apartados debajo de este título en el menú.</p>';
    const an = dtdAnimar ? ' anima' : '';
    const kp = (n, t) => `<div class="crx-kp"><b data-cuenta="${n}">${dtdAnimar ? 0 : n}</b><span>${t}</span></div>`;
    // Abanico: centro abajo; tesis en el arco exterior, tribunales en el interior, de izquierda (antiguo) a derecha (reciente)
    const W = 1200, H = 500, cx = W / 2, cy = 470, R1 = 300, R2 = 175;
    const pos = (i, n, R) => { const ang = Math.PI * (1 - (n === 1 ? 0.5 : 0.06 + (0.88 * i) / (n - 1))); return [cx + R * Math.cos(ang), cy - R * Math.sin(ang), ang]; };
    let lin = '', nod = '';
    D.tesis.forEach((t, i) => {
      const [x, y, ang] = pos(i, D.tesis.length, R1), col = colTesis(t), d = (0.15 + i * 0.05).toFixed(2);
      lin += `<path class="dtd-l" d="M${cx},${cy} Q${(cx + (x - cx) * 0.45).toFixed(1)},${(cy - 40 - (cy - y) * 0.25).toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}" stroke="${col}" style="--d:${d}s"${t.curso ? ' stroke-dasharray="5 5"' : ''}/>`;
      const deg = (ang * 180) / Math.PI, izq = Math.cos(ang) < -0.001, lx = x + Math.cos(ang) * 28, ly = y - Math.sin(ang) * 28;
      const rot = izq ? 180 - deg : -deg;
      nod += `<g class="dtd-n" data-dt="t${i}" style="--d:${d}s" tabindex="0"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="19" fill="${col}"${t.curso ? ' fill-opacity=".25" stroke="' + col + '" stroke-width="2" stroke-dasharray="4 3"' : ''}/>${t.int ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="24" fill="none" stroke="${col}" stroke-width="1.5"/>` : ''}<text x="${x.toFixed(1)}" y="${(y + 4.5).toFixed(1)}" text-anchor="middle" class="dtd-y${t.curso ? ' c' : ''}">${t.a ? "'" + String(t.a).slice(2) : '?'}</text><text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" dy="4.5" text-anchor="${izq ? 'end' : 'start'}" transform="rotate(${rot.toFixed(1)} ${lx.toFixed(1)} ${ly.toFixed(1)})" class="dtd-nm${t.nom ? '' : ' sin'}">${esc(t.nom ? nombreCorto(t.nom) : 'sin nombre en la ficha')}</text></g>`;
    });
    D.trib.forEach((t, i) => {
      const [x, y] = pos(i, D.trib.length, R2), d = (0.4 + i * 0.06).toFixed(2), p = /presidente/i.test(t.cargo);
      lin += `<line class="dtd-l t" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" style="--d:${d}s"/>`;
      nod += `<g class="dtd-n tr" data-dt="r${i}" style="--d:${d}s" tabindex="0"><polygon points="${x.toFixed(1)},${(y - 16).toFixed(1)} ${(x + 16).toFixed(1)},${y.toFixed(1)} ${x.toFixed(1)},${(y + 16).toFixed(1)} ${(x - 16).toFixed(1)},${y.toFixed(1)}" fill="${p ? '#AFA9EC' : '#3d5f8a'}" stroke-linejoin="round"/><text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" class="dtd-y">${t.a ? "'" + String(t.a).slice(2) : '?'}</text></g>`;
    });
    nod += `<g class="dtd-c"><circle cx="${cx}" cy="${cy}" r="34"/><text x="${cx}" y="${cy + 6}" text-anchor="middle">JPO</text></g>`;
    const ley = `<div class="dtd-ley"><span><i style="background:#5DCAA5"></i>Tesis en la Universidad de Murcia</span><span><i style="background:#85B7EB"></i>En otras universidades españolas o sin universidad indicada</span><span><i style="background:#F0997B"></i>En el extranjero</span><span><i class="o" style="border-color:#FAC775"></i>En dirección</span><span><i class="r" style="background:#AFA9EC"></i>Tribunal como presidente</span><span><i class="r" style="background:#3d5f8a"></i>Tribunal como vocal</span></div>`;
    const unis = D.unis.map(([u, n]) => `<li class="${u.startsWith('Sin') ? 'sin' : ''}"><span>${esc(u)}</span><b>${n}</b></li>`).join('');
    const panel = `<section class="crx dtd${an}">
      <div class="crx-cab"><div><p class="tfx-sup">ESCUELA DE DOCTORES · ${D.desde} – ${D.hasta}</p><h3>${D.def.length} tesis doctorales dirigidas${D.tesis.length > D.def.length ? ` y ${D.tesis.length - D.def.length} en dirección` : ''}</h3></div>
        <div class="crx-kps">${kp(D.cum, 'cum laude')}${kp(D.co, 'codirigidas')}${kp(D.unis.filter(([u]) => !u.startsWith('Sin')).length, 'universidades')}${kp(D.trib.length, 'tribunales')}</div></div>
      <div class="crx-box dtd-ab"><div class="crx-tl-c"><p class="crx-lab">Arco exterior: tesis dirigidas · arco interior: tribunales de tesis · de la más antigua (izquierda) a la más reciente</p></div>
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Tesis dirigidas y tribunales de tesis">${lin}${nod}</svg>${ley}
        <div class="crx-inf" id="dtdInf">Pasa por un punto para ver la tesis; púlsalo para ir a su ficha.</div></div>
      <div class="cmi-g">
        <div class="crx-box"><p class="crx-lab">Dónde se defendieron</p><ol class="crx-en dtd-u">${unis}</ol></div>
        <div class="crx-box"><p class="crx-lab">Para destacar</p><ul class="cmi-de">
          <li><b>${D.cum} de ${D.def.length}</b><span>tesis con sobresaliente cum laude</span></li>
          ${D.ext ? `<li><b>${D.ext}</b><span>${D.ext === 1 ? 'tesis dirigida' : 'tesis dirigidas'} en el extranjero</span></li>` : ''}
          ${D.trib.length ? `<li><b>${D.pres}</b><span>${D.pres === 1 ? 'vez' : 'veces'} presidente de tribunal de tesis${D.tribExt ? `; ${D.tribExt} ${D.tribExt === 1 ? 'tribunal' : 'tribunales'} en el extranjero` : ''}</span></li>` : ''}
          <li><b>${D.hasta - Math.min(...D.def.map((t) => t.a).filter(Boolean)) + 1}</b><span>años dirigiendo tesis, desde ${Math.min(...D.def.map((t) => t.a).filter(Boolean))}</span></li>
        </ul></div>
      </div>
    </section>`;
    const bloques = D.B.map((b) => {
      const abierto = b.l.length && dtdAb.has(b.k);
      const as = b.l.map(anioCmi).filter(Boolean), r = as.length ? (Math.min(...as) === Math.max(...as) ? `${Math.min(...as)}` : `${Math.min(...as)} – ${Math.max(...as)}`) : '';
      numVista = new Map(b.l.map((m, k) => [m.id, k + 1]));
      const html = abierto ? b.l.map(htmlMerito).join('') : '';
      numVista = null;
      const col = /trib/i.test(b.c) ? '#AFA9EC' : /curso/i.test(b.c) ? '#FAC775' : /formacion/i.test(b.c) ? '#85B7EB' : '#5DCAA5';
      return `<details class="tfb ${b.l.length ? '' : 'vacio'}" data-dtb="${b.k}" style="--c:${col}" ${abierto ? 'open' : ''}><summary><i></i><span class="tfb-t">${esc(b.nom)}</span><span class="tfb-r">${b.l.length ? r : 'sin entradas'}</span><b>${b.l.length}</b><span class="tfb-fl" aria-hidden="true"></span></summary><div class="tfb-l">${html}</div></details>`;
    }).join('');
    return panel + `<div class="tfb-s">${bloques}</div>`;
  }
  function ligarDtd(caja) {
    const sec = $('.dtd', caja); if (!sec) return;
    const inf = $('#dtdInf', sec), base = inf.innerHTML, D = dtdD;
    if (dtdAnimar) {
      dtdAnimar = false;
      $$('[data-cuenta]', sec).forEach((e) => {
        const fin = +e.dataset.cuenta, t0 = performance.now(), dur = 900;
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) { e.textContent = fin; return; }
        const paso = (t) => { const p = Math.min(1, (t - t0) / dur); e.textContent = Math.round(fin * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(paso); };
        requestAnimationFrame(paso);
      });
      setTimeout(() => sec.classList.remove('anima'), 2400);
    }
    const de = (k) => (k[0] === 't' ? D.tesis : D.trib)[+k.slice(1)];
    const info = (k) => {
      const t = de(k);
      if (k[0] === 't') return `<b>${esc(t.nom || 'Doctorando/a sin nombre en la ficha')}</b> · ${t.curso ? 'en dirección' : t.a || ''}${t.uni ? ` · ${esc(t.uni)}` : ''}<br>${esc(t.tit)}${t.cal ? `<br><span class="tfx-pt">${esc(t.cal)}</span>` : ''}${t.co && t.co !== 'sí' ? `<span class="tfx-pt">Codirección: ${esc(t.co)}</span>` : t.co ? '<span class="tfx-pt">Codirigida</span>' : ''}${t.int ? '<span class="tfx-pt">Mención internacional</span>' : ''}`;
      return `<b>Tribunal de tesis</b> · ${esc(t.cargo || 'miembro')}${t.a ? ` · ${t.a}` : ''}${t.uni ? ` · ${esc(t.uni)}` : ''}<br>${esc(t.tit)}${t.nom ? `<br><span class="tfx-pt">Doctorando/a: ${esc(t.nom)}</span>` : ''}`;
    };
    $$('.dtd-n', sec).forEach((g) => {
      const k = g.dataset.dt;
      g.onmouseenter = g.onfocus = () => { inf.innerHTML = info(k); sec.classList.add('foco'); g.classList.add('hov'); };
      g.onmouseleave = g.onblur = () => { inf.innerHTML = base; sec.classList.remove('foco'); g.classList.remove('hov'); };
      g.onclick = () => {
        const t = de(k); dtdAb.add(t.k); pintarLista();
        const e = $(`.merito[data-id="${t.m.id}"]`, caja); if (!e) return;
        e.scrollIntoView({ block: 'center', behavior: 'smooth' }); e.classList.add('on'); setTimeout(() => e.classList.remove('on'), 2500);
      };
    });
    $$('details[data-dtb]', caja).forEach((d) => {
      $('summary', d).onclick = (e) => {
        e.preventDefault(); if (d.classList.contains('vacio')) return;
        const k = +d.dataset.dtb, y = $('#lista').scrollTop;
        if (d.open) dtdAb.delete(k); else dtdAb.add(k);
        pintarLista(); $('#lista').scrollTop = y;
      };
    });
  }
  // ---------- Producción científica (14/11/2026): ritmo de publicación, impacto y autoría ----------
  // Se abre al pulsar el título «Producción científica» del menú de Investigación (código g:pc).
  // Usa los mismos datos que «Artículos»: OpenAlex (citas, autoría) y SCImago SJR (cuartil en el año de publicación).
  let pcAb = new Set(), pcAnio = null, pcAnimar = true, pcD = null;
  const PC_Q = [['Q1', '#5DCAA5'], ['Q2', '#85B7EB'], ['Q3', '#AFA9EC'], ['Q4', '#ED93B1'], ['sin', '#4f7480']];
  const PC_T = { libros_editor: '#FAC775', libros_autor: '#F7C873', capitulos: '#F0997B', capitulos_actas: '#E8B4A0' };
  const citasPc = (m) => { const o = obraDe(m); if (o && o.citas != null) return +o.citas; const v = celdaDe(m, /^Citas/); return parseInt(v, 10) || 0; };
  const anioPc = (m) => anioDe(m) || anioCmi(m);
  const tituloPc = (m) => { const o = obraDe(m); if (o && o.titulo) return o.titulo; const t = campoTFE(m, 'Título'); if (t) return t; const s = String(m.t).split(/\.\s+/); return s.length > 2 ? s[1] : m.t; };
  function datosPc() {
    const B = bloquesDeTitulo('g:pc').map((b, k) => ({ ...b, k, l: entradasMenu(b.c), art: /articulo/.test(b.c) }));
    B.forEach((b) => (b.col = b.art ? '#5DCAA5' : PC_T[vistaDeCod(b.c)] || '#F0997B'));
    const todos = B.flatMap((b) => b.l.map((m) => {
      const q = b.art ? cuartilDe(m).c : null;
      return { m, b, a: anioPc(m), cit: citasPc(m), q: b.art ? (/^Q[1-4]$/.test(q) ? q : 'sin') : null };
    }));
    const as = todos.map((t) => t.a).filter(Boolean), desde = Math.min(...as), hasta = Math.max(...as);
    const series = [...PC_Q.map(([q, col]) => ({ id: q, nom: q === 'sin' ? 'Artículos sin cuartil SJR' : `Artículos ${q}`, col, f: (t) => t.q === q })), ...B.filter((b) => !b.art).map((b) => ({ id: 'b' + b.k, nom: b.nom, col: b.col, f: (t) => t.b === b }))];
    const porA = {}; for (let a = desde; a <= hasta; a++) porA[a] = series.map((s) => todos.filter((t) => t.a === a && s.f(t)).length);
    const art = todos.filter((t) => t.b.art), q = Object.fromEntries(PC_Q.map(([k]) => [k, art.filter((t) => t.q === k).length]));
    const top = [...todos].sort((x, y) => y.cit - x.cit).slice(0, 5).filter((t) => t.cit > 0);
    const rev = new Map(); for (const t of art) { const c = cuartilDe(t.m); if (!c.rev) continue; const v = rev.get(c.rev) || { n: 0, best: 'sin' }; v.n++; if (/^Q/.test(t.q) && (v.best === 'sin' || t.q < v.best)) v.best = t.q; rev.set(c.rev, v); }
    const revs = [...rev].sort((x, y) => y[1].n - x[1].n).slice(0, 6);
    let primero = 0, ultimo = 0; for (const t of art) { const o = obraDe(t.m); const pos = o ? o.pos : parseInt(celdaDe(t.m, /^Posici/), 10); const n = o ? o.nAut : parseInt(celdaDe(t.m, /^N.*autores/), 10); if (pos === 1) primero++; else if (pos && n && pos === n) ultimo++; }
    const corr = art.filter((t) => esCorr(t.m)).length;
    const B0 = BIB() || {}, citAnio = B0.porAnio || null;
    return { B, todos, desde, hasta, series, porA, art, q, top, revs, primero, ultimo, corr, citas: B0.citas || todos.reduce((s, t) => s + t.cit, 0), h: B0.h || null, citAnio };
  }
  function htmlPc() {
    const D = (pcD = datosPc());
    if (!D.B.length) return '<p class="cuenta">No hay apartados debajo de este título en el menú.</p>';
    const an = pcAnimar ? ' anima' : '';
    const kp = (n, t) => `<div class="crx-kp"><b data-cuenta="${n}" data-mil="1">${pcAnimar ? 0 : fhC(n)}</b><span>${t}</span></div>`;
    // Columnas apiladas por año + línea de citas recibidas
    const anios = Object.keys(D.porA).map(Number), W = 1200, H = 250, top = 22, bot = 28, iz = 8, de = 44;
    const max = Math.max(1, ...anios.map((a) => D.porA[a].reduce((s, n) => s + n, 0)));
    const paso = (W - iz - de) / anios.length, ancho = Math.max(6, paso * 0.66);
    const bars = anios.map((a, k) => {
      let y = H - bot; const x = iz + paso * k + (paso - ancho) / 2, tot = D.porA[a].reduce((s, n) => s + n, 0);
      const seg = D.porA[a].map((n, i) => { if (!n) return ''; const h = (n / max) * (H - top - bot); y -= h; return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${ancho.toFixed(1)}" height="${Math.max(0.5, h - 1).toFixed(1)}" rx="2" fill="${D.series[i].col}"/>`; }).join('');
      const et = a % 5 === 0 || a === anios[0] || a === anios[anios.length - 1] ? `<text x="${(x + ancho / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="tfx-ax">${a}</text>` : '';
      return `<g class="tfx-col pc-col ${pcAnio === a ? 'on' : ''} ${pcAnio && pcAnio !== a ? 'dim' : ''}" data-pca="${a}" style="--d:${(k * 0.025).toFixed(3)}s"><rect class="tfx-hit" x="${(iz + paso * k).toFixed(1)}" y="0" width="${paso.toFixed(1)}" height="${H}" fill="transparent"/><g class="tfx-bar">${seg}</g>${tot && (tot === max || pcAnio === a) ? `<text x="${(x + ancho / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" class="tfx-tot">${tot}</text>` : ''}${et}</g>`;
    }).join('');
    let linea = '';
    if (D.citAnio) {
      const cs = anios.map((a) => (D.citAnio[a] || {}).c || 0), cm = Math.max(1, ...cs);
      const pts = anios.map((a, k) => [iz + paso * k + paso / 2, H - bot - (cs[k] / cm) * (H - top - bot)]);
      const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
      linea = `<path class="pc-ln" d="${d}"/><text x="${W - de + 6}" y="${(pts[pts.length - 1][1] + 4).toFixed(1)}" class="pc-ln-t">${fhC(cs[cs.length - 1])}</text><text x="${W - de + 6}" y="${top - 6}" class="pc-ln-t s">citas/año</text>`;
    }
    const ley = D.series.filter((s, i) => anios.some((a) => D.porA[a][i])).map((s) => `<span><i style="background:${s.col}"></i>${esc(s.nom)}</span>`).join('') + (linea ? '<span><i class="ln"></i>Citas recibidas cada año (OpenAlex)</span>' : '');
    // Cuartiles
    const nq = D.art.length, qb = PC_Q.map(([k, col]) => (D.q[k] ? `<span style="flex:${D.q[k]};background:${col}" title="${k}: ${D.q[k]}"></span>` : '')).join('');
    const ql = PC_Q.map(([k, col]) => (D.q[k] ? `<em><i style="background:${col}"></i>${k === 'sin' ? 'Sin cuartil' : k} <b>${D.q[k]}</b></em>` : '')).join('');
    const topH = D.top.length ? D.top.map((t, i) => `<li data-pcm="${t.m.id}" data-pcb="${t.b.k}"><span class="pc-tt">${esc(tituloPc(t.m))}</span><span class="pc-tm">${t.a || ''}${t.q && t.q !== 'sin' ? ` · ${t.q}` : ''}</span><span class="pc-bar"><span style="width:${((t.cit / D.top[0].cit) * 100).toFixed(1)}%"></span></span><b>${fhC(t.cit)}</b></li>`).join('') : '<li><span class="pc-tt">Sin citas registradas</span></li>';
    const revH = D.revs.map(([r, v]) => `<li><span>${esc(r)}</span>${/^Q/.test(v.best) ? `<i class="pc-q" style="background:${PC_Q.find((x) => x[0] === v.best)[1]}">${v.best}</i>` : ''}<b>${v.n}</b></li>`).join('');
    const panel = `<section class="crx pc${an}">
      <div class="crx-cab"><div><p class="tfx-sup">PRODUCCIÓN CIENTÍFICA · ${D.desde} – ${D.hasta}</p><h3>${fhC(D.todos.length)} publicaciones, ${fhC(D.citas)} citas</h3></div>
        <div class="crx-kps">${kp(D.art.length, 'artículos')}${kp(D.q.Q1, 'en Q1')}${kp(D.citas, 'citas')}${D.h ? kp(D.h, 'índice h') : ''}</div></div>
      <div class="crx-box"><div class="crx-tl-c"><p class="crx-lab">Ritmo de publicación año a año · los artículos, por cuartil de la revista en el año de publicación</p>${pcAnio ? '<button class="cmi-x" id="pcQ">Ver todos los años ×</button>' : ''}</div>
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Publicaciones por año">${bars}${linea}</svg>
        <div class="dtd-ley">${ley}</div>
        <div class="crx-inf" id="pcInf">${pcAnio ? infoPc(pcAnio) : 'Pasa por un año para ver su desglose; púlsalo para ver solo sus publicaciones.'}</div></div>
      <div class="pc-g">
        <div class="crx-box"><p class="crx-lab">Lo más citado</p><ol class="pc-top">${topH}</ol></div>
        <div class="crx-box"><p class="crx-lab">Calidad de las revistas · ${nq} artículos</p><div class="tfx-cal-b${an}">${qb}</div><div class="tfx-cal-l">${ql}</div>
          <p class="crx-lab" style="margin-top:14px">Autoría de los artículos</p><div class="pc-au"><div><b>${D.primero}</b><span>primer autor</span></div><div><b>${D.ultimo}</b><span>último autor</span></div><div><b>${D.corr}</b><span>autor de correspondencia</span></div></div></div>
        <div class="crx-box"><p class="crx-lab">Revistas donde más publica</p><ol class="crx-en pc-rv">${revH}</ol></div>
      </div>
    </section>`;
    const filtro = pcAnio ? `<div class="tfx-fil">Año ${pcAnio} <button id="pcQ2" aria-label="Ver todos los años">Ver todos ×</button></div>` : '';
    const bloques = D.B.map((b) => {
      const l = pcAnio ? b.l.filter((m) => anioPc(m) === pcAnio) : b.l;
      const as = b.l.map(anioPc).filter(Boolean), r = as.length ? (Math.min(...as) === Math.max(...as) ? `${Math.min(...as)}` : `${Math.min(...as)} – ${Math.max(...as)}`) : '';
      const abierto = l.length && (pcAb.has(b.k) || (pcAnio && l.length));
      numVista = new Map(l.map((m, k) => [m.id, k + 1]));
      const html = abierto ? l.map(htmlMerito).join('') : '';
      numVista = null;
      return `<details class="tfb ${l.length ? '' : 'vacio'}" data-pcd="${b.k}" style="--c:${b.col}" ${abierto ? 'open' : ''}><summary><i></i><span class="tfb-t">${esc(b.nom)}</span><span class="tfb-r">${pcAnio ? (l.length ? `en ${pcAnio}` : `ninguno en ${pcAnio}`) : r}</span><b>${l.length}</b><span class="tfb-fl" aria-hidden="true"></span></summary><div class="tfb-l">${html}</div></details>`;
    }).join('');
    return panel + filtro + `<div class="tfb-s">${bloques}</div>`;
  }
  function infoPc(a) {
    const D = pcD, p = D.porA[a] || [], tot = p.reduce((s, n) => s + n, 0), c = D.citAnio && D.citAnio[a] ? D.citAnio[a].c : null;
    return `<b>${a}</b> · ${tot} ${tot === 1 ? 'publicación' : 'publicaciones'}${c != null ? ` · ${fhC(c)} citas recibidas ese año` : ''}<br>${D.series.map((s, i) => (p[i] ? `<span class="tfx-pt"><i style="background:${s.col}"></i><b>${p[i]}</b>&nbsp;${esc(s.nom)}</span>` : '')).join('')}`;
  }
  function ligarPc(caja) {
    const sec = $('.pc', caja); if (!sec) return;
    const inf = $('#pcInf', sec), base = inf.innerHTML;
    if (pcAnimar) {
      pcAnimar = false;
      $$('[data-cuenta]', sec).forEach((e) => {
        const fin = +e.dataset.cuenta, t0 = performance.now(), dur = 1100;
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) { e.textContent = fhC(fin); return; }
        const paso = (t) => { const p = Math.min(1, (t - t0) / dur); e.textContent = fhC(p < 1 ? Math.round(fin * (1 - Math.pow(1 - p, 3))) : fin); if (p < 1) requestAnimationFrame(paso); };
        requestAnimationFrame(paso);
      });
      setTimeout(() => sec.classList.remove('anima'), 2200);
    }
    $$('.pc-col', sec).forEach((g) => {
      g.onmouseenter = () => { inf.innerHTML = infoPc(+g.dataset.pca); g.classList.add('hov'); };
      g.onmouseleave = () => { inf.innerHTML = base; g.classList.remove('hov'); };
      g.onclick = () => { const a = +g.dataset.pca; pcAnio = pcAnio === a ? null : a; pintarLista(); };
    });
    $$('.pc-top li[data-pcm]', sec).forEach((li) => (li.onclick = () => {
      pcAb.add(+li.dataset.pcb); pintarLista();
      const e = $(`.merito[data-id="${li.dataset.pcm}"]`, caja); if (!e) return;
      e.scrollIntoView({ block: 'center', behavior: 'smooth' }); e.classList.add('on'); setTimeout(() => e.classList.remove('on'), 2500);
    }));
    [$('#pcQ', caja), $('#pcQ2', caja)].forEach((q) => { if (q) q.onclick = () => { pcAnio = null; pintarLista(); }; });
    $$('details[data-pcd]', caja).forEach((d) => {
      $('summary', d).onclick = (e) => {
        e.preventDefault(); if (d.classList.contains('vacio')) return;
        const k = +d.dataset.pcd, y = $('#lista').scrollTop;
        if (d.open) pcAb.delete(k); else pcAb.add(k);
        if (pcAnio && d.open) { d.open = false; return; }
        pintarLista(); $('#lista').scrollTop = y;
      };
    });
  }
  // ---------- Desarrollo tecnológico (14/11/2026): software, datos abiertos, plataformas y apps ----------
  // Se abre al pulsar el título «Desarrollo tecnológico» del menú de Transferencia (código g:dt).
  let dtAb = new Set(), dtLinea = null, dtAnimar = true, dtD = null;
  const DT_COL = ['#5DCAA5', '#85B7EB', '#FAC775', '#F0997B', '#AFA9EC', '#ED93B1'];
  const DT_ICO = (c) => (/software/.test(c) ? '</>' : /datos/.test(c) ? '{ }' : /web/.test(c) ? 'www' : /app/.test(c) ? '▢' : '•');
  const fechaDt = (m) => { const f = campoTFE(m, 'Fecha de publicación') || campoTFE(m, 'Fecha') || ''; let x = f.match(/(\d{1,2})\/(\d{1,2})\/((?:19|20)\d{2})/); if (x) return { y: +x[3], mo: +x[2] }; x = f.match(/(\d{1,2})\/((?:19|20)\d{2})/); if (x) return { y: +x[2], mo: +x[1] }; const a = anioCmi(m); return a ? { y: a, mo: null } : null; };
  const nomDt = (m) => String(m.t || '').replace(/^SportsLab ?Research\s+/i, '').replace(/^Dataset used for the study entitled:\s*/i, 'Datos: ');
  function datosDt() {
    const B = bloquesDeTitulo('g:dt').map((b, k) => ({ ...b, k, col: DT_COL[k % DT_COL.length], ico: DT_ICO(b.c), l: entradasMenu(b.c) }));
    const todos = B.flatMap((b) => b.l.map((m) => ({ m, b, f: fechaDt(m), linea: campoTFE(m, 'Línea de investigación') || 'Otras', doi: campoTFE(m, 'DOI'), repo: campoTFE(m, 'Repositorio'), dep: campoTFE(m, 'Depósito'), lic: campoTFE(m, 'Licencia'), ver: (campoTFE(m, 'Versión').match(/v?\d+(\.\d+)*(-\w+)?/) || [''])[0] })));
    const lineas = [...new Set(todos.map((t) => t.linea))].map((l) => ({ l, items: todos.filter((t) => t.linea === l) })).sort((a, b) => b.items.length - a.items.length);
    const cuenta = (f) => { const c = new Map(); todos.forEach((t) => { const k = f(t); if (k) c.set(k, (c.get(k) || 0) + 1); }); return [...c].sort((a, b) => b[1] - a[1]); };
    const deposito = (t) => (/zenodo/i.test(t.dep) ? 'Zenodo (CERN)' : /digitum/i.test(t.dep) ? 'Digitum (UM)' : /github/i.test(t.dep + t.repo) ? 'GitHub' : /netlify|http/i.test(campoTFE(t.m, 'Enlace')) ? 'Web pública' : '');
    return { B, todos, lineas, lic: cuenta((t) => t.lic.replace(/\s*\(.*/, '')), dep: cuenta(deposito), conDoi: todos.filter((t) => t.doi).length, conRepo: todos.filter((t) => /github/i.test(t.repo)).length };
  }
  function htmlDt() {
    const D = (dtD = datosDt());
    if (!D.B.length) return '<p class="cuenta">No hay apartados debajo de este título en el menú.</p>';
    const an = dtAnimar ? ' anima' : '';
    const kp = (n, t) => `<div class="crx-kp"><b data-cuenta="${n}">${dtAnimar ? 0 : n}</b><span>${t}</span></div>`;
    const tipos = D.B.map((b) => `<button class="dt-tp ${b.l.length ? '' : 'vacio'}" data-dtk="${b.k}" style="--c:${b.col}"><span class="dt-ic">${esc(b.ico)}</span><b>${b.l.length}</b><span>${esc(b.nom)}</span></button>`).join('');
    let k = 0;
    const carriles = D.lineas.map((L, li) => `<div class="dt-ca ${dtLinea && dtLinea !== L.l ? 'dim' : ''} ${dtLinea === L.l ? 'on' : ''}"><button class="dt-ca-n" data-dtl="${esc(L.l)}"><b>${L.items.length}</b>${esc(L.l)}</button><div class="dt-ca-l">${L.items.map((t) => `<button class="dt-p" data-dtm="${t.m.id}" data-dtb="${t.b.k}" style="--c:${t.b.col};--d:${(0.05 * k++ + li * 0.04).toFixed(2)}s"><span class="dt-ic">${esc(t.b.ico)}</span><span class="dt-pn">${esc(nomDt(t.m))}</span>${t.ver ? `<em>${esc(t.ver)}</em>` : ''}</button>`).join('')}</div></div>`).join('');
    const lista = (l) => l.map(([n, c]) => `<li><span>${esc(n)}</span><b>${c}</b></li>`).join('');
    const panel = `<section class="crx dt${an}">
      <div class="crx-cab"><div><p class="tfx-sup">CIENCIA ABIERTA · LABORATORIO DIGITAL</p><h3>${D.todos.length} desarrollos tecnológicos publicados en abierto</h3></div>
        <div class="crx-kps">${kp(D.todos.length, 'desarrollos')}${kp(D.conDoi, 'con DOI')}${kp(D.conRepo, 'en GitHub')}${kp(D.lineas.length, 'líneas')}</div></div>
      <div class="dt-tps">${tipos}</div>
      <div class="crx-box"><div class="crx-tl-c"><p class="crx-lab">Por línea de investigación · pulsa una línea para filtrar, o un desarrollo para ir a su ficha</p>${dtLinea ? '<button class="cmi-x" id="dtQ">Ver todas las líneas ×</button>' : ''}</div><div class="dt-cas">${carriles}</div>
        <div class="crx-inf" id="dtInf">Pasa por un desarrollo para ver su versión, licencia, depósito y DOI.</div></div>
      <div class="cmi-g dt-g">
        <div class="crx-box"><p class="crx-lab">Dónde están depositados</p><ol class="crx-en">${lista(D.dep)}</ol></div>
        <div class="crx-box"><p class="crx-lab">Licencias abiertas</p><ol class="crx-en">${lista(D.lic)}</ol></div>
      </div>
    </section>`;
    const filtro = dtLinea ? `<div class="tfx-fil">${esc(dtLinea)} <button id="dtQ2" aria-label="Ver todas las líneas">Ver todas ×</button></div>` : '';
    const bloques = D.B.map((b) => {
      const l = dtLinea ? b.l.filter((m) => (campoTFE(m, 'Línea de investigación') || 'Otras') === dtLinea) : b.l;
      const abierto = l.length && (dtAb.has(b.k) || (dtLinea && l.length));
      numVista = new Map(l.map((m, i) => [m.id, i + 1]));
      const html = abierto ? l.map(htmlMerito).join('') : '';
      numVista = null;
      return `<details class="tfb ${l.length ? '' : 'vacio'}" data-dtd="${b.k}" style="--c:${b.col}" ${abierto ? 'open' : ''}><summary><i></i><span class="tfb-t">${esc(b.nom)}</span><span class="tfb-r">${b.l.length ? (dtLinea ? (l.length ? 'en esta línea' : 'ninguno en esta línea') : '') : 'sin entradas todavía'}</span><b>${l.length}</b><span class="tfb-fl" aria-hidden="true"></span></summary><div class="tfb-l">${html}</div></details>`;
    }).join('');
    return panel + filtro + `<div class="tfb-s">${bloques}</div>`;
  }
  function ligarDt(caja) {
    const sec = $('.dt', caja); if (!sec) return;
    const inf = $('#dtInf', sec), base = inf.innerHTML, D = dtD;
    if (dtAnimar) {
      dtAnimar = false;
      $$('[data-cuenta]', sec).forEach((e) => {
        const fin = +e.dataset.cuenta, t0 = performance.now(), dur = 800;
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) { e.textContent = fin; return; }
        const paso = (t) => { const p = Math.min(1, (t - t0) / dur); e.textContent = Math.round(fin * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(paso); };
        requestAnimationFrame(paso);
      });
      setTimeout(() => sec.classList.remove('anima'), 2200);
    }
    const ir = (k, id) => {
      dtAb.add(+k); pintarLista();
      const d = $(`details[data-dtd="${k}"]`, caja); const e = id && $(`.merito[data-id="${id}"]`, caja);
      (e || d) && (e || d).scrollIntoView({ block: e ? 'center' : 'start', behavior: 'smooth' });
      if (e) { e.classList.add('on'); setTimeout(() => e.classList.remove('on'), 2500); }
    };
    $$('.dt-p', sec).forEach((p) => {
      const t = D.todos.find((x) => String(x.m.id) === p.dataset.dtm);
      p.onmouseenter = p.onfocus = () => {
        const f = t.f ? (t.f.mo ? `${String(t.f.mo).padStart(2, '0')}/${t.f.y}` : t.f.y) : '';
        inf.innerHTML = `<b>${esc(t.m.t)}</b><br>${[t.b.nom, t.ver && `versión ${t.ver}`, f && `publicado ${f}`, t.lic && `licencia ${t.lic}`, t.dep, t.doi && `DOI ${t.doi}`].filter(Boolean).map((x) => `<span class="tfx-pt">${esc(x)}</span>`).join('')}`;
      };
      p.onmouseleave = p.onblur = () => (inf.innerHTML = base);
      p.onclick = () => ir(p.dataset.dtb, t.m.id);
    });
    $$('[data-dtk]', sec).forEach((b) => (b.onclick = () => { if (!b.classList.contains('vacio')) ir(b.dataset.dtk); }));
    $$('[data-dtl]', sec).forEach((b) => (b.onclick = () => { dtLinea = dtLinea === b.dataset.dtl ? null : b.dataset.dtl; pintarLista(); }));
    [$('#dtQ', caja), $('#dtQ2', caja)].forEach((q) => { if (q) q.onclick = () => { dtLinea = null; pintarLista(); }; });
    $$('details[data-dtd]', caja).forEach((d) => {
      $('summary', d).onclick = (e) => {
        e.preventDefault(); if (d.classList.contains('vacio')) return;
        const k = +d.dataset.dtd, y = $('#lista').scrollTop;
        if (d.open) dtAb.delete(k); else dtAb.add(k);
        if (dtLinea && d.open) { d.open = false; return; }
        pintarLista(); $('#lista').scrollTop = y;
      };
    });
  }
  // ---------- Otras actividades de transferencia (14/11/2026): línea de hitos y la Cátedra como foco ----------
  // Se abre al pulsar el título «Otras actividades de transferencia» del menú de Transferencia (código g:oat).
  let oatAb = new Set(), oatCat = null, oatAnimar = true, oatD = null;
  const OAT_COL = ['#5DCAA5', '#F0997B', '#FAC775', '#85B7EB', '#AFA9EC', '#ED93B1', '#97C459', '#F09595', '#9FE1CB', '#B5D4F4'];
  const textoOat = (m) => [m.t, ...m.filas.flat().map((p) => p.v)].join(' ');
  function datosOat() {
    const B = bloquesDeTitulo('g:oat').map((b, k) => ({ ...b, k, col: OAT_COL[k % OAT_COL.length], l: entradasMenu(b.c) }));
    const todos = B.flatMap((b) => b.l.map((m) => ({ m, b, a: anioCmi(m), cat: /catedra/i.test(textoOat(m).normalize('NFD').replace(/[\u0300-\u036f]/g, '')) })));
    const anios = [...new Set(todos.map((t) => t.a).filter(Boolean))].sort((x, y) => y - x);
    const as = todos.map((t) => t.a).filter(Boolean);
    return { B, todos, anios, sinA: todos.filter((t) => !t.a), cat: todos.filter((t) => t.cat), desde: Math.min(...as), hasta: Math.max(...as), tipos: B.filter((b) => b.l.length).length };
  }
  function htmlOat() {
    const D = (oatD = datosOat());
    if (!D.B.length) return '<p class="cuenta">No hay apartados debajo de este título en el menú.</p>';
    const an = oatAnimar ? ' anima' : '';
    const kp = (n, t) => `<div class="crx-kp"><b data-cuenta="${n}">${oatAnimar ? 0 : n}</b><span>${t}</span></div>`;
    const mosaico = D.B.map((b, i) => `<button class="oat-t ${b.l.length ? '' : 'vacio'} ${oatCat === b.k ? 'on' : ''} ${oatCat != null && oatCat !== b.k ? 'dim' : ''}" data-oak="${b.k}" style="--c:${b.col};--d:${(i * 0.04).toFixed(2)}s"><b>${b.l.length}</b><span>${esc(b.nom)}</span></button>`).join('');
    const fila = (t, i) => `<button class="oat-h ${t.cat ? 'ct' : ''}" data-oam="${t.m.id}" data-oab="${t.b.k}" style="--c:${t.b.col};--d:${(0.2 + i * 0.035).toFixed(2)}s"><i></i><span class="oat-ht">${esc(t.m.t)}</span><em>${esc(t.b.nom)}</em></button>`;
    let n = 0; const vis = (t) => oatCat == null || t.b.k === oatCat;
    const linea = D.anios.map((a) => { const l = D.todos.filter((t) => t.a === a && vis(t)); return l.length ? `<div class="oat-y"><div class="oat-yn"><b>${a}</b><span>${l.length}</span></div><div class="oat-yl">${l.map((t) => fila(t, n++)).join('')}</div></div>` : ''; }).join('')
      + (D.sinA.filter(vis).length ? `<div class="oat-y"><div class="oat-yn"><b class="s">Sin fecha</b><span>${D.sinA.filter(vis).length}</span></div><div class="oat-yl">${D.sinA.filter(vis).map((t) => fila(t, n++)).join('')}</div></div>` : '');
    const foco = D.cat.length ? `<div class="crx-box oat-foco"><p class="crx-lab">En el foco</p><div class="oat-fc"><b data-cuenta="${D.cat.length}">${oatAnimar ? 0 : D.cat.length}</b><div><span>actividades de transferencia ligadas a la <strong>Cátedra Ejercicio, Educación y Cáncer</strong></span><small>${[...new Set(D.cat.map((t) => t.b.nom))].map(esc).join(' · ')}</small></div></div>
        <ul class="oat-fl">${D.cat.map((t) => `<li><button data-oam="${t.m.id}" data-oab="${t.b.k}" style="--c:${t.b.col}"><i></i>${esc(t.m.t)}</button></li>`).join('')}</ul></div>` : '';
    const panel = `<section class="crx oat${an}">
      <div class="crx-cab"><div><p class="tfx-sup">TRANSFERENCIA A LA SOCIEDAD · ${D.desde} – ${D.hasta}</p><h3>${D.todos.length} actividades de transferencia en ${D.tipos} ámbitos</h3></div>
        <div class="crx-kps">${kp(D.todos.length, 'actividades')}${kp(D.tipos, 'ámbitos')}${kp(D.hasta - D.desde + 1, 'años')}${D.cat.length ? kp(D.cat.length, 'con la Cátedra') : ''}</div></div>
      <div class="oat-mo">${mosaico}</div>
      <div class="oat-g">
        <div class="crx-box"><div class="crx-tl-c"><p class="crx-lab">Línea de hitos · del más reciente al más antiguo · pulsa uno para ir a su ficha</p>${oatCat != null ? '<button class="cmi-x" id="oatQ">Ver todos los ámbitos ×</button>' : ''}</div><div class="oat-li">${linea}</div></div>
        ${foco}
      </div>
    </section>`;
    const bloques = D.B.map((b) => {
      const abierto = b.l.length && (oatAb.has(b.k) || oatCat === b.k);
      const as = b.l.map(anioCmi).filter(Boolean), r = as.length ? (Math.min(...as) === Math.max(...as) ? `${Math.min(...as)}` : `${Math.min(...as)} – ${Math.max(...as)}`) : '';
      numVista = new Map(b.l.map((m, i) => [m.id, i + 1]));
      const html = abierto ? b.l.map(htmlMerito).join('') : '';
      numVista = null;
      return `<details class="tfb ${b.l.length ? '' : 'vacio'}" data-oad="${b.k}" style="--c:${b.col}" ${abierto ? 'open' : ''}><summary><i></i><span class="tfb-t">${esc(b.nom)}</span><span class="tfb-r">${b.l.length ? r : 'sin entradas visibles'}</span><b>${b.l.length}</b><span class="tfb-fl" aria-hidden="true"></span></summary><div class="tfb-l">${html}</div></details>`;
    }).join('');
    return panel + `<div class="tfb-s">${bloques}</div>`;
  }
  function ligarOat(caja) {
    const sec = $('.oat', caja); if (!sec) return;
    if (oatAnimar) {
      oatAnimar = false;
      $$('[data-cuenta]', sec).forEach((e) => {
        const fin = +e.dataset.cuenta, t0 = performance.now(), dur = 800;
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) { e.textContent = fin; return; }
        const paso = (t) => { const p = Math.min(1, (t - t0) / dur); e.textContent = Math.round(fin * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(paso); };
        requestAnimationFrame(paso);
      });
      setTimeout(() => sec.classList.remove('anima'), 2400);
    }
    $$('[data-oam]', sec).forEach((h) => (h.onclick = () => {
      oatAb.add(+h.dataset.oab); pintarLista();
      const e = $(`.merito[data-id="${h.dataset.oam}"]`, caja); if (!e) return;
      e.scrollIntoView({ block: 'center', behavior: 'smooth' }); e.classList.add('on'); setTimeout(() => e.classList.remove('on'), 2500);
    }));
    $$('[data-oak]', sec).forEach((b) => (b.onclick = () => { if (b.classList.contains('vacio')) return; const k = +b.dataset.oak; oatCat = oatCat === k ? null : k; pintarLista(); }));
    const q = $('#oatQ', caja); if (q) q.onclick = () => { oatCat = null; pintarLista(); };
    $$('details[data-oad]', caja).forEach((d) => {
      $('summary', d).onclick = (e) => {
        e.preventDefault(); if (d.classList.contains('vacio')) return;
        const k = +d.dataset.oad, y = $('#lista').scrollTop;
        if (d.open) { oatAb.delete(k); if (oatCat === k) oatCat = null; } else oatAb.add(k);
        pintarLista(); $('#lista').scrollTop = y;
      };
    });
  }
  const ahoraDec = () => { const d = new Date(); return d.getFullYear() + d.getMonth() / 12 + (d.getDate() - 1) / 365; };
  const decDe = (s) => { const f = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return f ? +f[3] + (+f[2] - 1) / 12 + (+f[1] - 1) / 365 : null; };
  function tramoDe(m, cfg) {
    const c = {};
    m.filas.flat().forEach((p) => { if (p.e && !(p.e in c)) c[p.e] = p.v; });
    const io = String(c['Fecha de inicio-fin'] || '').match(/\d{1,2}\/\d{1,2}\/\d{4}/g) || [];
    const ini = decDe(c['Fecha de inicio']) ?? decDe(io[0]) ?? decDe(c['Fecha de celebración']) ?? decDe(c['Fecha de defensa']) ?? decDe(c['Fecha de obtención']) ?? decDe(c['Fecha de finalización']) ?? (m.anio ? +m.anio : null);
    if (ini == null) return null;
    let fin = decDe(c['Fecha de finalización']) ?? decDe(io[1]), curso = false, sinFin = false;
    if (fin == null) { const t = m.filas.flat().map((p) => p.v).join(' ').match(/cese:\s*(\d{1,2}\/\d{1,2}\/\d{4})/i); if (t) fin = decDe(t[1]); }
    const du = String(c['Duración'] || '');
    if (fin == null && /en curso/i.test(du)) { fin = ahoraDec(); curso = true; }
    if (fin == null && du) {
      const n = (re) => +((du.match(re) || [])[1] || 0);
      const t = n(/(\d+)\s*a/i) + n(/(\d+)\s*mes/i) / 12 + n(/(\d+)\s*d[ií]a/i) / 365;
      if (t) fin = ini + t;
    }
    if (fin == null || fin < ini) { fin = ini + 0.6; sinFin = true; }
    let k;
    if (cfg.color === 'rol') {
      const ip = /principal|coordinador|responsable/i.test(c['Grado de contribución'] || '') || /pino/i.test(c['Nombres investigadores principales (IP, Co-IP,...)'] || '');
      k = ip ? 'IP' : 'IN';
    } else if (cfg.color === 'uno') k = 'T';
    else if (cfg.color === 'tipo') k = tipoTFE(m);
    else if (cfg.color === 'mat') { const t = m.filas.flat().map((p) => p.v).join(' '); k = /cap[ií]tulo/i.test(t) ? 'CA' : /v[ií]deo|digitum/i.test(t) ? 'VI' : /\blibro\b/i.test(t) ? 'LI' : 'OT'; }
    else {
      const ent = c['Entidad de realización'] || c['Entidad empleadora'] || c['Entidad organizadora'] || c['Entidad de titulación'] || c['Entidad financiadora'] || '';
      k = (COLORES.uni.find(([, re]) => re.test(ent)) || COLORES.uni[3])[0];
    }
    const col = COLORES[cfg.color].find(([x]) => x === k);
    const nom = c['Categoría profesional'] || c['Nombre del proyecto'] || c['Nombre de la asignatura/curso'] || c['Titulación universitaria'] || c['Título del trabajo'] || c['Título del curso/seminario'] || c['Título de la formación'] || m.t || '';
    return { id: m.id, ini, fin, curso, sinFin, u: k, color: col[3], nom: String(nom).replace(/\s+/g, ' ').trim() };
  }
  // Línea temporal de puntos (v0.17): un punto por entrada, apilados por año, con las etapas de la carrera al fondo.
  // Pasa el ratón por un punto para ver la entrada; púlsalo para ir a su ficha. Pulsar un año lista sus entradas.
  function htmlPuntos(c, cfg, T, lista, usadas, ley) {
    const W = 1000, hoy = ahoraDec(), por = {};
    T.forEach((t) => { const y = Math.floor(t.ini); (por[y] = por[y] || []).push(t); });
    const ys = Object.keys(por).map(Number), y0 = Math.min(...ys), y1 = Math.max(Math.floor(hoy), ...ys), n = y1 - y0 + 1;
    const max = Math.max(...Object.values(por).map((v) => v.length)), x0 = 8, w = (W - 16) / n, top = 22, H = 128;
    const r = Math.max(2.2, Math.min(7, (H - 6) / (max * 2.35), (w - 3) / 2));
    const orden = usadas.map(([k]) => k);
    let s = etapas(y0, y1).map(([a, b, nom], i) => {
      const xa = x0 + (Math.max(a, y0) - y0) * w, wb = (Math.min(b, y1 + 1) - Math.max(a, y0)) * w, corto = nom.replace('Universidad de ', '');
      if (wb <= 0) return ''; // etapa anterior a la primera entrada: no se dibuja
      const cab = nom.length * 6.3 + 10 < wb ? nom : corto.length * 6.3 + 10 < wb ? corto : '';
      return `<g><rect x="${xa}" y="0" width="${wb}" height="${top + H + 2}" ${etRect(nom, i)}/><title>${esc(nom)}</title>${cab ? `<text x="${xa + 5}" y="13" ${etTxt(nom)}>${esc(cab)}</text>` : ''}</g>`;
    }).join('');
    s += `<line x1="${x0}" x2="${W - 8}" y1="${top + H + 2}" y2="${top + H + 2}" class="lt-eje"/>`;
    for (let y = y0; y <= y1; y++) {
      const xc = x0 + (y - y0) * w, v = (por[y] || []).slice().sort((a, b) => orden.indexOf(a.u) - orden.indexOf(b.u));
      s += `<g class="lt-col" data-lty="${y}"><rect x="${xc}" y="${top}" width="${w}" height="${H + 2}" class="lt-hit"/><title>${y} · ${v.length} ${v.length === 1 ? 'entrada' : 'entradas'}</title>`;
      s += v.map((t, k) => `<circle class="lt-p" data-ltid="${t.id}" cx="${xc + w / 2}" cy="${top + H - r - k * (2 * r + 1.6)}" r="${r}" fill="${t.color}"><title>${y} · ${esc(t.nom)}</title></circle>`).join('');
      s += '</g>';
      if (y % 5 === 0 || (y === y0 && (5 - (y % 5)) % 5 >= 2) || (y === y1 && y % 5 >= 2)) s += `<text x="${xc + w / 2}" y="${top + H + 20}" text-anchor="middle" class="lt-txt">${y}</text>`;
    }
    const datos = Object.fromEntries(Object.entries(por).map(([y, v]) => [y, v.map((t) => [t.id, t.nom.length > 90 ? t.nom.slice(0, 89) + '…' : t.nom])]));
    const total = `<span class="lt-tot">${cfg.color === 'tipo' ? resumenTFE(lista.filter(publico)) : `${T.length} ${cfg.que || 'entradas'}`} · ${Math.min(...ys)}–${Math.max(...ys)}</span>`;
    return `<div class="linea lt-pts" data-lt="${esc(JSON.stringify(datos))}" data-modo="anual">${ley.replace('</div>', total + '</div>')}<svg viewBox="0 0 ${W} ${top + H + 28}" role="img" aria-label="Entradas por año">${s}</svg><p class="lt-det">Pasa el ratón por un punto para ver la entrada y púlsalo para ir a su ficha. Pulsa un año para ver todas las de ese año.</p></div>`;
  }
  function htmlLinea(c, lista) {
    const cfg = LINEA[c];
    if (!cfg) return '';
    const T = lista.filter(publico).map((m) => tramoDe(m, cfg)).filter(Boolean);
    if (T.length < 2) return '';
    const modo = cfg.modo, W = 1000, hoy = ahoraDec();
    const usadas = COLORES[cfg.color].filter(([k]) => T.some((t) => t.u === k));
    const extra = modo === 'cursos' ? '<span class="vac">Sin datos en el CV</span>' : modo === 'barras' && T.some((t) => t.sinFin) ? '<span class="cor">Fecha de fin sin dato</span>' : '';
    const ley = `<div class="lt-ley">${usadas.length > 1 || cfg.color !== 'uno' ? usadas.map(([, , n, col]) => `<span style="--c:${col}">${esc(n)}</span>`).join('') : ''}${extra}</div>`;
    if (modo === 'anual') return htmlPuntos(c, cfg, T, lista, usadas, ley);
    if (modo === 'cursos') {
      const anioDe = (t) => (modo === 'cursos' ? Math.floor(t.ini - 8 / 12) : Math.floor(t.ini));
      const por = {};
      T.forEach((t) => { const y = anioDe(t); (por[y] = por[y] || []).push(t); });
      const y0 = Math.min(...Object.keys(por).map(Number)), y1 = Math.max(Math.floor(modo === 'cursos' ? hoy - 8 / 12 : hoy), ...Object.keys(por).map(Number)), n = y1 - y0 + 1;
      const max = Math.max(...Object.values(por).map((v) => v.length)), H = 120, x0 = 8, w = (W - 16) / n, bloques = max <= 8;
      const bh = Math.min(22, (H - 10) / max - 3);
      const orden = usadas.map(([k]) => k);
      let s = `<line x1="${x0}" x2="${W - 8}" y1="${H + 2}" y2="${H + 2}" class="lt-eje"/>`;
      for (let y = y0; y <= y1; y++) {
        const bw = Math.max(2, Math.min(46, w - 4)), x = x0 + (y - y0) * w + (w - 4 - bw) / 2, xc = x0 + (y - y0) * w, v = (por[y] || []).slice().sort((a, b) => orden.indexOf(a.u) - orden.indexOf(b.u));
        s += `<g class="lt-col" data-lty="${y}"><rect x="${xc}" y="0" width="${w}" height="${H + 2}" class="lt-hit"/>`;
        if (!v.length) { if (modo === 'cursos') s += `<rect x="${x + 2}" y="${H - 40}" width="${bw}" height="40" rx="2" class="lt-vacio"/>`; }
        else if (bloques) s += v.map((t, k) => `<rect x="${x + 2}" y="${H - (k + 1) * (bh + 3)}" width="${bw}" height="${bh}" rx="2" fill="${t.color}"/>`).join('');
        else {
          let yy = H;
          orden.forEach((k) => { const cu = v.filter((t) => t.u === k).length; if (!cu) return; const h = ((H - 16) * cu) / max; yy -= h; s += `<rect x="${x + 2}" y="${yy}" width="${bw}" height="${h}" fill="${COLORES[cfg.color].find(([q]) => q === k)[3]}"/>`; });
          if (w >= 18) s += `<text x="${xc + w / 2}" y="${yy - 4}" text-anchor="middle" class="lt-txt lt-num">${v.length}</text>`;
        }
        s += `<title>${modo === 'cursos' ? `Curso ${y}/${String(y + 1).slice(2)}` : y} · ${v.length} ${v.length === 1 ? 'entrada' : 'entradas'}</title></g>`;
        if (y % 5 === 0 || (y === y0 && (5 - (y % 5)) % 5 >= 2) || (y === y1 && y % 5 >= 2)) s += `<text x="${xc + w / 2}" y="${H + 20}" text-anchor="middle" class="lt-txt">${y}</text>`;
      }
      const datos = Object.fromEntries(Object.entries(por).map(([y, v]) => [y, v.map((t) => [t.id, t.nom.length > 90 ? t.nom.slice(0, 89) + '…' : t.nom])]));
      const total = modo === 'anual' ? `<span class="lt-tot">${cfg.color === 'tipo' ? resumenTFE(lista.filter(publico)) : `${T.length} ${cfg.que || 'entradas'}`} · ${y0}–${y1}</span>` : '';
      return `<div class="linea" data-lt="${esc(JSON.stringify(datos))}" data-modo="${modo}">${ley.replace('</div>', total + '</div>')}<svg viewBox="0 0 ${W} ${H + 28}" role="img" aria-label="Entradas por ${modo === 'cursos' ? 'curso académico' : 'año'}">${s}</svg><p class="lt-det">Pulsa ${modo === 'cursos' ? 'un curso' : 'un año'} para ver sus entradas.</p></div>`;
    }
    const y0b = Math.floor(Math.min(...T.map((t) => t.ini)));
    // v0.17: ancho real de pantalla y eje hasta el final del curso actual (p. ej. 2026 y 2027 en el curso 2026/27).
    const aHoy = new Date().getFullYear(), cFin = new Date().getMonth() >= 8 ? aHoy + 1 : aHoy;
    const WB = Math.max(W, Math.round(($('#meritos') ? $('#meritos').clientWidth : W) - 60));
    const L = 330, X = (v) => L + ((v - y0b) * (WB - L - 90)) / Math.max(1, cFin - y0b);
    const fil = 26, H = T.length * fil, paso = hoy - y0b > 12 ? 5 : 2;
    // Etapas de la carrera al fondo (Almería, Extremadura, Murcia), como en la Trayectoria.
    let s = etapas(y0b, cFin).map(([a, b, n], i) => `<rect x="${X(Math.max(a, y0b))}" y="0" width="${Math.max(0, X(Math.min(b, cFin)) - X(Math.max(a, y0b)))}" height="${H}" ${etRect(n, i)}><title>${esc(n)}</title></rect>`).join('');
    const marcas = new Set(); for (let y = Math.ceil(y0b / paso) * paso; y <= cFin; y += paso) marcas.add(y);
    // Los años del curso actual siempre se escriben; los demás, solo si no se pisan con ellos (un año ocupa unos 44 px).
    const anchoA = 44, juntos = X(cFin) - X(aHoy) < anchoA;
    for (const y of [...marcas]) if (Math.abs(X(y) - X(aHoy)) < anchoA || Math.abs(X(y) - X(cFin)) < anchoA) marcas.delete(y);
    if (juntos) marcas.add(cFin); else { marcas.add(aHoy); marcas.add(cFin); }
    [...marcas].sort((p, q) => p - q).forEach((y) => { const act = y >= aHoy; s += `<line x1="${X(y)}" x2="${X(y)}" y1="0" y2="${H}" class="lt-red"/><text x="${X(y)}" y="${H + 18}" text-anchor="middle" class="lt-txt ${act ? 'lt-act' : ''}">${juntos && y === cFin && cFin > aHoy ? `${aHoy}–${String(cFin).slice(2)}` : y}</text>`; });
    if (cFin > aHoy) s += `<text x="${(X(aHoy) + X(cFin)) / 2}" y="${H + 34}" text-anchor="middle" class="lt-txt lt-cur">curso ${aHoy}/${String(cFin).slice(2)}</text>`;
    T.forEach((t, i) => {
      const y = i * fil, nom = t.nom.length > 44 ? t.nom.slice(0, 43) + '…' : t.nom, a = Math.floor(t.ini), b = t.curso ? 'hoy' : t.sinFin ? '¿?' : Math.floor(t.fin);
      s += `<g class="lt-col" data-ltid="${t.id}"><rect x="0" y="${y}" width="${WB}" height="${fil}" class="lt-hit"/><title>${esc(t.nom)} · ${a}–${b}</title><text x="${L - 10}" y="${y + 17}" text-anchor="end" class="lt-nom">${esc(nom)}</text>`;
      s += `<rect x="${X(t.ini)}" y="${y + 5}" width="${Math.max(5, X(t.fin) - X(t.ini))}" height="16" rx="3" fill="${t.color}"/>`;
      if (t.sinFin) s += `<line x1="${X(t.fin)}" x2="${X(t.fin) + 26}" y1="${y + 13}" y2="${y + 13}" stroke="${t.color}" stroke-width="3" stroke-dasharray="3 3"/>`;
      if (t.curso) s += `<text x="${X(t.fin) + 6}" y="${y + 17}" class="lt-txt">en curso</text>`;
      s += '</g>';
    });
    return `<div class="linea lt-barras">${ley}<svg viewBox="0 0 ${WB} ${H + 40}" role="img" aria-label="Duración de cada entrada">${s}</svg><p class="lt-det">Pulsa una barra para ir a su ficha.</p></div>`;
  }
  // ---------- 4.1: horas de docencia de los certificados oficiales (v0.17) ----------
  // Total, gráfico de horas por curso apilado por universidad y tabla que se filtra por universidad o curso.
  let horasFil = { uni: null, curso: null };
  const UNIS = [['Almería', '#316094'], ['Extremadura', '#00B28C'], ['Murcia', '#BD2A33']];
  const fh = (h) => `${Number(h).toLocaleString('es-ES', { maximumFractionDigits: 1, useGrouping: 'always' })} h`;
  function htmlHoras() {
    const H = P.datos.docencia_horas;
    if (!H || !H.filas || !H.filas.length) return '';
    const F = H.filas, imp = F.filter((f) => !f.asignada), asig = F.filter((f) => f.asignada);
    const suma = (l) => l.reduce((s, f) => s + f.horas, 0);
    const cursos = [...new Set(F.map((f) => f.curso))].sort();
    const y0 = +cursos[0].slice(0, 4), y1 = +cursos[cursos.length - 1].slice(0, 4);
    const cur = (y) => `${y}/${String(y + 1).slice(2)}`;
    const porC = new Map(); for (let y = y0; y <= y1; y++) porC.set(cur(y), F.filter((f) => f.curso === cur(y)));
    const max = Math.max(...[...porC.values()].map(suma)), W = 1000, Hh = 170, x0 = 40, w = (W - x0 - 8) / porC.size;
    const Y = (h) => Hh - (h / max) * (Hh - 14);
    let s = '';
    for (let g = 100; g <= max; g += 100) s += `<line x1="${x0}" x2="${W - 8}" y1="${Y(g)}" y2="${Y(g)}" class="lt-red"/><text x="${x0 - 6}" y="${Y(g) + 4}" text-anchor="end" class="lt-txt">${g}</text>`;
    [...porC].forEach(([c, l], i) => {
      const x = x0 + i * w, bw = Math.max(3, w - 4), as = l.some((f) => f.asignada);
      let yy = Hh;
      UNIS.forEach(([u, col]) => { const h = suma(l.filter((f) => f.uni === u)); if (!h) return; const hh = Hh - Y(h); yy -= hh; s += `<rect x="${x + 2}" y="${yy}" width="${bw}" height="${hh}" fill="${col}" ${as ? 'fill-opacity=".45" stroke="' + col + '" stroke-dasharray="3 2"' : ''} rx="1.5"/>`; });
      const det = l.length ? l.map((f) => `${f.asig}: ${fh(f.horas)}`).join('\n') : 'Sin certificado de horas';
      s += `<g class="lt-col ${horasFil.curso === c ? 'on' : ''}" data-hc="${c}"><rect x="${x}" y="0" width="${w}" height="${Hh + 2}" class="lt-hit"/><title>${c}${as ? ' (carga asignada)' : ''} · ${fh(suma(l))}\n${esc(det)}</title></g>`;
      const y = +c.slice(0, 4);
      if (y % 5 === 0 || (y === y0 && (5 - (y % 5)) % 5 >= 3) || (y === y1 && y % 5 >= 3)) s += `<text x="${x + w / 2}" y="${Hh + 18}" text-anchor="middle" class="lt-txt">${c}</text>`;
    });
    const tot = (u) => suma(imp.filter((f) => f.uni === u));
    const kpi = `<div class="hs-k"><div class="hs-tot"><b>${fh(suma(imp))}</b><span>de docencia universitaria impartida · ${new Set(imp.map((f) => f.curso)).size} cursos académicos · 3 universidades</span></div>${UNIS.map(([u, col]) => `<button class="hs-u ${horasFil.uni === u ? 'on' : ''}" data-hu="${u}" style="--c:${col}"><i></i>${u}<b>${fh(tot(u))}</b></button>`).join('')}${asig.length ? `<span class="hs-as">+ ${fh(suma(asig))} asignadas en 2025/26 (curso en marcha)</span>` : ''}</div>`;
    const fl = F.filter((f) => (!horasFil.uni || f.uni === horasFil.uni) && (!horasFil.curso || f.curso === horasFil.curso)).sort((a, b) => b.curso.localeCompare(a.curso) || b.horas - a.horas);
    const filtro = horasFil.uni || horasFil.curso ? `<button class="bs" id="hsQ">Quitar filtro: ${esc([horasFil.uni, horasFil.curso].filter(Boolean).join(' · '))} ✕</button>` : '';
    const tabla = `<details class="hs-tab" ${horasFil.uni || horasFil.curso ? 'open' : ''}><summary>Ver el detalle por asignatura (${fl.length} ${fl.length === 1 ? 'fila' : 'filas'} · ${fh(suma(fl.filter((f) => !f.asignada)))})</summary>${filtro}<table class="tcv"><thead><tr><th>Curso</th><th>Universidad</th><th>Asignatura</th><th>Titulación</th><th>Horas</th></tr></thead><tbody>${fl.map((f) => `<tr><td>${esc(f.curso)}${f.asignada ? ' <small>(asignada)</small>' : ''}</td><td>${esc(f.uni)}</td><td>${esc(f.asig)}</td><td>${esc(f.tit)}</td><td class="num">${fh(f.horas)}${f.creditos ? ` <small>(${f.creditos} cr.)</small>` : ''}</td></tr>`).join('')}</tbody></table></details>`;
    return `<section class="linea hs">${kpi}<svg viewBox="0 0 ${W} ${Hh + 26}" role="img" aria-label="Horas impartidas por curso académico">${s}</svg><p class="lt-det">Pasa el ratón por un curso para ver sus asignaturas; púlsalo para filtrar la tabla. Fuentes: certificados oficiales de la UM (20/11/2025), la UEx (25/05/2007) y la UAL (23/02/2007). UEx y UAL dan créditos: 1 crédito = 10 horas.</p>${tabla}</section>`;
  }
  function ligarHoras(caja) {
    const re = () => { const y = $('#lista').scrollTop; const sec = $('.hs', caja); if (sec) { sec.outerHTML = htmlHoras(); ligarHoras(caja); } $('#lista').scrollTop = y; };
    $$('[data-hu]', caja).forEach((b) => { b.onclick = () => { horasFil.uni = horasFil.uni === b.dataset.hu ? null : b.dataset.hu; re(); }; });
    $$('[data-hc]', caja).forEach((g) => { g.onclick = () => { horasFil.curso = horasFil.curso === g.dataset.hc ? null : g.dataset.hc; re(); }; });
    const q = $('#hsQ', caja); if (q) q.onclick = () => { horasFil = { uni: null, curso: null }; re(); };
  }
  function irMerito(id) {
    const e = $(`.merito[data-id="${id}"]`);
    if (!e) return;
    e.scrollIntoView({ block: 'center', behavior: 'smooth' });
    e.classList.remove('destaca'); void e.offsetWidth; e.classList.add('destaca');
  }
  function ligarLinea(caja) {
    const lt = $('.linea', caja);
    if (!lt) return;
    const det = $('.lt-det', lt), datos = lt.dataset.lt ? JSON.parse(lt.dataset.lt) : null, cursos = lt.dataset.modo === 'cursos';
    $$('[data-ltid]', lt).forEach((g) => { g.onclick = () => irMerito(g.dataset.ltid); });
    $$('[data-lty]', lt).forEach((g) => {
      g.onclick = () => {
        $$('.lt-col.on', lt).forEach((x) => x.classList.remove('on'));
        g.classList.add('on');
        const y = +g.dataset.lty, v = (datos && datos[y]) || [], cur = cursos ? `Curso ${y}/${String(y + 1).slice(2)}` : `${y}`;
        det.innerHTML = v.length ? `<b>${cur} · ${v.length}:</b> ${v.map(([id, n]) => `<button class="lt-ir" data-ir2="${id}">${esc(n)}</button>`).join(' · ')}` : `<b>${cur}:</b> no hay entradas en el CV.`;
        $$('[data-ir2]', det).forEach((b) => { b.onclick = () => irMerito(b.dataset.ir2); });
      };
    });
  }
  // ---------- Publicaciones: panel bibliométrico dinámico (v0.16) ----------
  // Fuentes: OpenAlex (citas, h, FWCI, percentiles, autoría) y SCImago SJR (cuartil de la revista en el año de publicación).
  // El CVN no se usa para métricas: solo es de consulta.
  const BIB = () => P.biblio || null;
  const fnum = (n, d = 0) => (n == null ? '—' : Number(n).toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d }));
  const llano = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const celdaDe = (m, re) => { const p = m.filas.flat().find((x) => re.test(x.e)); return p ? p.v : ''; };
  const esSi = (v) => /^s[ií]/i.test(String(v || '').trim());
  let pubFil = { q: '', f: 'todas', y0: null, y1: null, cu: null, rev: null }, pubAbiertas = new Set(), mapaObras = null, bibAnimar = true, bibModo = 'cuartil';
  function obraDe(m) {
    const B = BIB();
    if (!B) return null;
    if (!mapaObras || mapaObras.B !== B) mapaObras = { B, doi: new Map(B.obras.filter((o) => o.doi).map((o) => [o.doi.toLowerCase(), o])), tit: B.obras.filter((o) => o.titulo && o.titulo.length > 25).map((o) => [llano(o.titulo).slice(0, 50), o]), cache: new WeakMap() };
    if (mapaObras.cache.has(m)) return mapaObras.cache.get(m);
    const d = celdaDe(m, /^DOI$/i).trim().toLowerCase().replace(/^https?:\/\/doi\.org\//, '');
    const t = llano(m.filas.flat().map((p) => p.v).join(' '));
    let o = d && mapaObras.doi.has(d) ? mapaObras.doi.get(d) : null;
    // Un DOI de la ficha solo vale si el título de OpenAlex también aparece: si no, el DOI está mal y se busca por título.
    if (o && !t.includes(llano(o.titulo).slice(0, 30))) o = null;
    if (!o) { const hit = mapaObras.tit.find(([k]) => t.includes(k)); o = hit ? hit[1] : null; }
    mapaObras.cache.set(m, o);
    return o;
  }
  const anioDe = (m) => +((obraDe(m) || {}).anio) || +m.anio || null; // primero OpenAlex
  // --- Cuartil SJR de cada publicación: por ISSN (del CV o de OpenAlex) y, si no hay, por el nombre de la revista en la cita ---
  const nRev = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/\(.*?\)/g, ' ').replace(/^the /, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const ALIAS = {
    'strength and conditioning j': 'strength and conditioning journal', 'hum mov': 'human movement', ricyde: 'ricyde revista internacional de ciencias del deporte', sensor: 'sensors',
    'revista apunts': 'apunts educacion fisica y deportes', 'journal of sports engineering and technology': 'proceedings of the institution of mechanical engineers part p journal of sports engineering and technology',
    'proc i meche part p j sports engineering and technology': 'proceedings of the institution of mechanical engineers part p journal of sports engineering and technology',
    'rev int med cienc act fis deporte': 'revista internacional de medicina y ciencias de la actividad fisica y del deporte', 'sport tk revista euroamericana de ciencias del deporte': 'sport tk',
    'nuevas tendencias en educacion fisica deporte y recreacion': 'retos', 'retos nuevas tendencias en educacion fisica deporte y recreacion': 'retos', 'revista de psicologia del deporte': 'revista de psicologia del deporte',
  };
  let mapaSjr = null;
  function sjrIdx() {
    const S = (BIB() || {}).sjr;
    if (!S) return null;
    if (mapaSjr && mapaSjr.S === S) return mapaSjr;
    const issn = new Map(), nom = new Map();
    [...S.revistas, ...(S.extra || [])].forEach((r) => { r.i.forEach((i) => issn.set(i, r)); nom.set(nRev(r.t).replace(/ switzerland$| lithuania$| maringa$| discontinued$/, ''), r); });
    Object.entries(ALIAS).forEach(([a, b]) => { if (nom.has(b)) nom.set(a, nom.get(b)); });
    mapaSjr = { S, issn, nom, cache: new WeakMap() };
    return mapaSjr;
  }
  function qRev(r, y) {
    if (!r || !y) return null;
    if (r.a) return r.a[y] || null;
    const S = mapaSjr.S, c = r.q[Math.max(S.y0, Math.min(S.y1, +y)) - S.y0];
    return c && c !== '.' ? 'Q' + c : null;
  }
  function revistaCita(t) {
    const s = String(t || '').split(/\.\s+/);
    for (let k = s.length - 2; k >= 2; k--) if (/^(\d|pp\.|\d{2}\/\d{2})/.test(s[k + 1].trim()) && !/^\d/.test(s[k].trim())) return s[k].replace(/,\s*pp$/, '').trim();
    const m = String(t || '').match(/\.\s*([^.]{3,120}?)\.\s*\d{2}\/\d{2}\/\d{4}/);
    return m ? m[1] : '';
  }
  // Devuelve { c: 'Q1'…'Q4' | 'sq' (en SJR, sin cuartil ese año) | 'fuera' (revista fuera de SJR o sin revista), rev, y }
  function cuartilDe(m) {
    const X = sjrIdx();
    if (!X) return { c: 'fuera', rev: '', y: anioDe(m) };
    if (X.cache.has(m)) return X.cache.get(m);
    const txt = m.filas.flat().map((p) => p.v).join(' '), o = obraDe(m), y = anioDe(m);
    let r = null;
    for (const i of txt.match(/\b\d{4}-?\d{3}[\dXx]\b/g) || []) { r = X.issn.get(i.replace('-', '').toUpperCase()); if (r) break; }
    if (!r && o) for (const i of o.issns || [o.issn]) { r = i && X.issn.get(String(i).replace('-', '').toUpperCase()); if (r) break; }
    let rv = revistaCita(m.t);
    if (!r && rv) { let n = nRev(rv).replace(/ \d.*$/, ''); n = ALIAS[n] || n; r = X.nom.get(n) || null; }
    if (!r && o && o.revista) { const n = nRev(o.revista); r = X.nom.get(ALIAS[n] || n) || null; }
    const q = qRev(r, y);
    const res = { c: q || (r ? 'sq' : 'fuera'), rev: r ? r.t : (o && o.revista) || rv || '', y };
    X.cache.set(m, res);
    return res;
  }
  const CU = [['Q1', 'Q1', '#0a3a46'], ['Q2', 'Q2', '#1d6e80'], ['Q3', 'Q3', '#4fa0b3'], ['Q4', 'Q4', '#a3d3de'], ['sq', 'En SJR, sin cuartil ese año', '#d9d4cb'], ['fuera', 'Fuera de SJR (revistas no indexadas, libros, divulgación)', '#ece8e1']];
  const colorCu = (c) => (CU.find((x) => x[0] === c) || CU[5])[2];
  const esQ1 = (m) => cuartilDe(m).c === 'Q1';
  const esQ12 = (m) => /^Q[12]$/.test(cuartilDe(m).c);
  // Autor de correspondencia: comprobado en el PDF del artículo o en OpenAlex (verificacion.json). El CVN no es referencia.
  const esCorr = (m) => { const v = ((BIB() || {}).verif || {}).corr || {}; return m.id in v ? !!v[m.id] : !!(obraDe(m) || {}).corr; };
  const esTop10 = (m) => !!(obraDe(m) || {}).top10;
  function filtrarPubs(l, sinPanel) {
    const q = llano(pubFil.q), lim = new Date().getFullYear() - 4;
    return l.filter((m) => {
      if (pubFil.f === 'q1' && !esQ1(m)) return false;
      if (pubFil.f === 'q12' && !esQ12(m)) return false;
      if (pubFil.f === 'top' && !esTop10(m)) return false;
      if (pubFil.f === 'corr' && !esCorr(m)) return false;
      if (pubFil.f === 'rec' && !(anioDe(m) >= lim)) return false;
      if (!sinPanel) {
        const y = anioDe(m);
        if (pubFil.y0 != null && !(y >= pubFil.y0 && y <= pubFil.y1)) return false;
        if (pubFil.cu && cuartilDe(m).c !== pubFil.cu) return false;
        if (pubFil.rev && cuartilDe(m).rev !== pubFil.rev) return false;
      }
      if (q && !llano(m.filas.flat().map((p) => p.v).join(' ')).includes(q)) return false;
      return true;
    });
  }
  function htmlFiltroPubs() {
    const l = deVista6_2(), lim = new Date().getFullYear() - 4;
    const n = { todas: l.length, q1: l.filter(esQ1).length, q12: l.filter(esQ12).length, top: l.filter(esTop10).length, rec: l.filter((m) => anioDe(m) >= lim).length, corr: l.filter(esCorr).length };
    const b = (k, t) => `<button class="pf ${pubFil.f === k ? 'on' : ''}" data-pf="${k}">${t} <small>${n[k]}</small></button>`;
    const act = [];
    if (pubFil.y0 != null) act.push(['y', pubFil.y0 === pubFil.y1 ? `Año ${pubFil.y0}` : `${pubFil.y0}–${pubFil.y1}`]);
    if (pubFil.cu) act.push(['cu', (CU.find((x) => x[0] === pubFil.cu) || [])[1]]);
    if (pubFil.rev) act.push(['rev', pubFil.rev]);
    const chips = act.length ? `<div class="pact">Filtrado por: ${act.map(([k, t]) => `<button class="pact-c" data-quita="${k}" title="Quitar este filtro">${esc(t)} <span aria-hidden="true">×</span></button>`).join('')}<button class="pact-x" data-quita="todo">Quitar todos</button></div>` : '';
    return `<div class="pfil"><input type="search" id="pfQ" placeholder="Buscar por título, revista o autor" value="${esc(pubFil.q)}" aria-label="Buscar publicaciones">${b('todas', 'Todas')}${b('q1', 'Q1 (SJR)')}${b('q12', 'Q1–Q2 (SJR)')}${b('top', 'Top 10 % más citado')}${b('rec', 'Últimos 5 años')}${b('corr', 'Autor de correspondencia')}</div>${chips}`;
  }
  // Índice h al final de cada año, con las citas por año de cada trabajo (OpenAlex da el desglose desde 2012).
  function hPorAnio(B) {
    const ys = new Set();
    B.obras.forEach((o) => Object.keys(o.cby || {}).forEach((y) => ys.add(+y)));
    if (!ys.size) return {};
    const l = [...ys].sort((a, b) => a - b), r = {};
    for (const Y of l) {
      const c = B.obras.map((o) => { const v = o.cby || {}; const suma = Object.entries(v).reduce((s, [y, n]) => s + (+y <= Y ? n : 0), 0); const resto = o.citas - Object.values(v).reduce((s, n) => s + n, 0); return suma + (o.anio && o.anio <= Math.min(...l) ? Math.max(0, resto) : 0); }).sort((a, b) => b - a);
      let h = 0; while (h < c.length && c[h] > h) h++;
      r[Y] = h;
    }
    return r;
  }
  function htmlBiblio() {
    const B = BIB();
    const falta = trabajo && P.faltan ? `<div class="clas-ban"><div><b>${P.faltan} ${P.faltan === 1 ? 'publicación está' : 'publicaciones están'} en OpenAlex y no en tu CV</b><span>Revísalas y añade las que quieras: el texto se escribe solo.</span></div><button class="bs prim" id="bFaltan">Revisarlas</button></div>` : '';
    if (!B) return trabajo ? `<section class="bib vacia"><p>Trae tus datos de OpenAlex para ver aquí tu panel bibliométrico: citas, índice h, cuartiles, impacto normalizado y evolución.</p><button class="bs prim" id="bibAct">Traer mis datos de OpenAlex</button></section>` : '';
    const vis = todasDe('6.2').filter(publico);
    const base = filtrarPubs(vis, true);
    const anim = bibAnimar && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    // --- Cifras ---
    const cls = {}; base.forEach((m) => { const c = cuartilDe(m).c; cls[c] = (cls[c] || 0) + 1; });
    const art = B.obras.filter((o) => /article|review/.test(o.tipo));
    const fw = art.map((o) => o.fwci).filter((x) => x != null);
    const fwci = fw.length ? fw.reduce((a, b) => a + b, 0) / fw.length : null;
    const top10 = B.obras.filter((o) => o.top10).length, top1 = B.obras.filter((o) => o.top1).length;
    const tile = (n, d, e, s, cl = '') => `<div class="kpi ${cl}"><strong data-n="${n}" data-d="${d}">${anim ? '0' : fnum(n, d)}</strong><span>${e}</span>${s ? `<small>${s}</small>` : ''}</div>`;
    const dist = ((B.sjr || {}).distinciones || [])[0];
    const kpis = `<div class="bib-t">
      ${tile(vis.length, 0, 'publicaciones en el CV', `${fnum(B.trabajos)} trabajos en OpenAlex`)}
      ${tile(B.citas, 0, 'citas', `${fnum(B.media2a, 2)} citas por trabajo (2 años)`)}
      ${tile(B.h, 0, 'índice h', `i10: ${fnum(B.i10)}`)}
      ${tile(cls.Q1 || 0, 0, 'en Q1 (SJR)', `${fnum((cls.Q1 || 0) + (cls.Q2 || 0))} en Q1 o Q2`, 'q1')}
      ${tile(top10, 0, 'en el 10 % más citado', `${fnum(top1)} en el 1 % más citado del mundo`)}
      ${fwci != null ? tile(fwci, 2, 'impacto normalizado (FWCI)', `la media mundial de su campo es 1`) : ''}
    </div>${dist ? `<p class="bib-dist"><span aria-hidden="true">★</span><b>${esc(dist.t)}</b> · ${esc(dist.d.split('.')[0])}.</p>` : ''}`;
    // --- Gráfico principal ---
    const ysCv = base.map(anioDe).filter(Boolean);
    const hA = hPorAnio(B), cit = (a) => (B.porAnio[a] || {}).c || 0;
    const ahora = new Date().getFullYear(), yB = Math.max(...ysCv, ahora);
    // Citas e índice h empiezan el año anterior al primer dato; las publicaciones, en la primera del CV.
    const conDato = bibModo === 'citas' ? Object.keys(B.porAnio).filter((a) => cit(a)).map(Number) : bibModo === 'h' ? Object.keys(hA).map(Number) : ysCv;
    const yA = Math.min(...conDato, ahora) - (bibModo === 'cuartil' ? 0 : 1);
    const anios = []; for (let a = yA; a <= yB; a++) anios.push(a);
    const porA = {}; anios.forEach((a) => { porA[a] = {}; });
    base.forEach((m) => { const y = anioDe(m); if (porA[y]) { const c = cuartilDe(m).c; porA[y][c] = (porA[y][c] || 0) + 1; } });
    const tot = (a) => Object.values(porA[a]).reduce((s, n) => s + n, 0);
    const MODOS = { cuartil: 'Publicaciones por cuartil', citas: 'Citas recibidas', h: 'Índice h' };
    const W = 900, H = 230, ml = 34, mb = 26, mt = 14, n = anios.length, bw = (W - ml - 8) / n;
    const val = bibModo === 'cuartil' ? tot : bibModo === 'citas' ? cit : (a) => hA[a] || 0;
    const max = Math.max(1, ...anios.map(val));
    const paso = max > 400 ? 200 : max > 150 ? 50 : max > 60 ? 20 : max > 25 ? 10 : 5;
    const Y = (v) => mt + (H - mt - mb) * (1 - v / (Math.ceil(max / paso) * paso));
    let g = '';
    for (let v = 0; v <= Math.ceil(max / paso) * paso; v += paso) g += `<line x1="${ml}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" class="bg-red"/><text x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end" class="bg-eje">${v}</text>`;
    const enSel = (a) => pubFil.y0 == null || (a >= pubFil.y0 && a <= pubFil.y1);
    anios.forEach((a, i) => {
      const x = ml + i * bw + 1.5, w = Math.max(2, bw - 3), d = anim ? ` style="--d:${Math.round(i * 18)}ms"` : '';
      let marca = '';
      if (bibModo === 'cuartil') {
        let tope = Y(0);
        for (const [c] of CU) { const k = porA[a][c] || 0; if (!k) continue; const alto = Y(0) - Y(k); marca += `<rect x="${x}" y="${tope - alto}" width="${w}" height="${Math.max(1, alto - 1.5)}" fill="${colorCu(c)}" rx="1.5"/>`; tope -= alto; }
      } else if (bibModo === 'citas') {
        const v = cit(a); if (v) marca = `<rect x="${x}" y="${Y(v)}" width="${w}" height="${Y(0) - Y(v)}" fill="var(--rojo)" rx="1.5"/>`;
      }
      g += `<g class="bg-col ${enSel(a) ? '' : 'apag'}" data-y="${a}"><rect class="bg-hit" x="${ml + i * bw}" y="${mt}" width="${bw}" height="${H - mt}"/><g class="bg-m"${d}>${marca}</g>${a % 5 === 0 || n < 16 ? `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle" class="bg-eje">${a}</text>` : ''}</g>`;
    });
    if (bibModo === 'h') {
      const pts = anios.filter((a) => hA[a] != null).map((a) => [ml + anios.indexOf(a) * bw + bw / 2, Y(hA[a]), a]);
      if (pts.length) g += `<path d="M${pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L')}" class="bg-lin ${anim ? 'dib' : ''}"/>${pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="4" class="bg-pt"/>`).join('')}<text x="${pts[pts.length - 1][0] - 8}" y="${pts[pts.length - 1][1] - 10}" text-anchor="end" class="bg-val">h = ${hA[pts[pts.length - 1][2]]}</text>`;
    }
    const ley = bibModo === 'cuartil' ? `<div class="bg-ley">${CU.map(([c, t, col]) => `<button class="bg-li ${pubFil.cu === c ? 'on' : ''}" data-cu="${c}"><i style="background:${col}"></i>${esc(c.startsWith('Q') ? t : c === 'sq' ? 'Sin cuartil ese año' : 'Fuera de SJR')}</button>`).join('')}</div>` : `<p class="bg-nota">${bibModo === 'citas' ? `Citas recibidas cada año por todos tus trabajos (OpenAlex). ${new Date().getFullYear()}: año en curso.` : 'Índice h al final de cada año, calculado con las citas año a año de cada trabajo (OpenAlex, desde 2012).'}</p>`;
    const rango = pubFil.y0 != null ? `<span class="bg-ran">${pubFil.y0 === pubFil.y1 ? pubFil.y0 : pubFil.y0 + '–' + pubFil.y1} <button data-quita="y" aria-label="Quitar el filtro de años">×</button></span>` : '<span class="bg-ayu">Pulsa un año o arrastra sobre varios para filtrar la lista</span>';
    const graf = `<div class="bg"><div class="bg-cab"><div class="bg-tabs" role="tablist">${Object.entries(MODOS).map(([k, t]) => `<button role="tab" aria-selected="${bibModo === k}" class="${bibModo === k ? 'on' : ''}" data-modo="${k}">${t}</button>`).join('')}</div>${rango}</div>
      <svg viewBox="0 0 ${W} ${H}" class="bg-svg ${anim ? 'anim' : ''}" role="img" aria-label="${MODOS[bibModo]} por año">${g}</svg>${ley}<div class="bib-tip" hidden></div></div>`;
    // --- Distribución por cuartil ---
    const totB = base.length || 1;
    const distQ = `<div class="bc"><h3>Cuartil de la revista (SJR, año de publicación)</h3><div class="dq-bar">${CU.map(([c]) => (cls[c] ? `<i style="width:${(cls[c] / totB) * 100}%;background:${colorCu(c)}" title="${c}"></i>` : '')).join('')}</div>
      <ol class="dq">${CU.map(([c, t, col]) => `<li><button class="${pubFil.cu === c ? 'on' : ''}" data-cu="${c}"><i style="background:${col}"></i><span>${esc(t)}</span><b>${fnum(cls[c] || 0)}</b><em>${fnum(((cls[c] || 0) / totB) * 100)} %</em></button></li>`).join('')}</ol></div>`;
    // --- Revistas principales ---
    const rv = {}; base.forEach((m) => { const x = cuartilDe(m); if (x.c === 'fuera' || !x.rev) return; (rv[x.rev] = rv[x.rev] || { n: 0, q: {} }).n++; rv[x.rev].q[x.c] = (rv[x.rev].q[x.c] || 0) + 1; });
    const topR = Object.entries(rv).sort((a, b) => b[1].n - a[1].n).slice(0, 8), maxR = Math.max(1, ...topR.map((r) => r[1].n));
    const mejor = (q) => ['Q1', 'Q2', 'Q3', 'Q4'].filter((c) => q[c]).sort((a, b) => q[b] - q[a])[0] || ''; // el cuartil más frecuente de tus artículos en esa revista
    const revs = `<div class="bc"><h3>Revistas principales</h3><ol class="br">${topR.map(([t, r]) => `<li><button class="${pubFil.rev === t ? 'on' : ''}" data-rev="${esc(t)}" title="${esc(t)}${mejor(r.q) ? ' · ' + ['Q1', 'Q2', 'Q3', 'Q4'].filter((c) => r.q[c]).map((c) => c + ': ' + r.q[c]).join(', ') : ''}"><span>${esc(t)}</span>${mejor(r.q) ? `<em class="qc" style="background:${colorCu(mejor(r.q))};color:${/Q[12]/.test(mejor(r.q)) ? '#fff' : 'var(--azul)'}">${mejor(r.q)}</em>` : '<em></em>'}<i style="width:${Math.round((r.n / maxR) * 100)}%"></i><b>${r.n}</b></button></li>`).join('')}</ol></div>`;
    // --- Liderazgo y colaboración (OpenAlex, artículos y revisiones) ---
    const na = art.length || 1;
    const prim = art.filter((o) => o.pos === 1).length, ult = art.filter((o) => o.pos && o.nAut && o.pos === o.nAut && o.nAut > 1).length;
    const corrV = new Set(); vis.forEach((m) => { const o = obraDe(m); if (o && esCorr(m)) corrV.add(o); });
    const corr = art.filter((o) => o.corr || corrV.has(o)).length; // PDF del artículo u OpenAlex
    const intl = art.filter((o) => (o.paises || []).some((p) => p !== 'ES')).length;
    const pais = {}; art.forEach((o) => (o.paises || []).forEach((p) => { if (p !== 'ES') pais[p] = (pais[p] || 0) + 1; }));
    let nomP = (c) => c; try { const dn = new Intl.DisplayNames(['es'], { type: 'region' }); nomP = (c) => dn.of(c); } catch { /* sin nombres */ }
    const barra = (t, k) => `<li><span>${t}</span><i><b style="width:${(k / na) * 100}%"></b></i><em>${fnum((k / na) * 100)} %</em></li>`;
    const lid = `<div class="bc"><h3>Liderazgo y colaboración</h3><ol class="bl">${barra('Primer autor', prim)}${barra('Último autor (dirección)', ult)}${barra('Autor de correspondencia (PDF u OpenAlex)', corr)}${barra('Con coautores de otros países', intl)}</ol>
      <p class="bpa">${Object.entries(pais).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([c, k]) => `<span>${esc(nomP(c))} <b>${k}</b></span>`).join('')}</p><p class="bc-n">Sobre ${fnum(art.length)} artículos y revisiones de OpenAlex.</p></div>`;
    // --- Los más citados ---
    const deObra = new Map(); vis.forEach((m) => { const o = obraDe(m); if (o && !deObra.has(o)) deObra.set(o, m); });
    const topC = [...B.obras].sort((a, b) => b.citas - a.citas).slice(0, 6);
    const masC = `<div class="bc ancha"><h3>Los trabajos más citados</h3><ol class="bm">${topC.map((o, i) => { const m = deObra.get(o); return `<li><button ${m ? `data-irm="${m.id}"` : o.doi ? `data-url="https://doi.org/${esc(o.doi)}"` : ''}><span class="bm-n">${i + 1}</span><span class="bm-t"><b>${esc(o.titulo)}</b><small>${esc(o.revista || '')}${o.anio ? ' · ' + o.anio : ''}</small></span><span class="bm-c"><strong>${fnum(o.citas)}</strong> citas${o.fwci != null ? `<small>FWCI ${fnum(o.fwci, 1)}</small>` : ''}${o.top1 ? '<em class="bm-top">Top 1 %</em>' : o.top10 ? '<em class="bm-top t10">Top 10 %</em>' : ''}</span></button></li>`; }).join('')}</ol></div>`;
    const fecha = new Date(B.fecha).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
    const S = B.sjr;
    return `${falta}<section class="bib ${anim ? 'entra' : ''}">${kpis}${graf}<div class="bib-g">${distQ}${revs}${lid}${masC}</div>
      <p class="bib-f">Fuentes: OpenAlex (citas, índice h, FWCI, percentiles y autoría), datos a ${fecha}${S ? `. Cuartiles: ${esc(S.fuente)}, cuartil de la revista en el año de publicación (las de ${S.y1 + 1} usan el SJR ${S.y1}, el último publicado)` : ''}. El CVN no se usa para estas cifras.${trabajo ? ' <button class="bs" id="bibAct">Actualizar desde OpenAlex</button>' : ''}</p></section>`;
  }
  // Animaciones: las cifras cuentan desde cero y las barras crecen, solo la primera vez que se abre el apartado.
  function animarBiblio(caja) {
    if (!bibAnimar) return;
    bibAnimar = false;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t0 = performance.now(), D = 1100;
    const els = $$('.kpi strong[data-n]', caja);
    const paso = (t) => {
      const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3);
      els.forEach((s) => { s.textContent = fnum(+s.dataset.n * e, +s.dataset.d); });
      if (k < 1) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
    // Si la ventana no está a la vista, el navegador pausa la animación: las cifras quedan en su valor real igualmente.
    setTimeout(() => els.forEach((s) => { s.textContent = fnum(+s.dataset.n, +s.dataset.d); }), D + 150);
  }
  function ligarGrafico(caja) {
    const bg = $('.bg', caja);
    if (!bg) return;
    const svg = $('svg', bg), tip = $('.bib-tip', bg), B = BIB();
    const vis = filtrarPubs(todasDe('6.2').filter(publico), true);
    const hA = bibModo === 'h' ? hPorAnio(B) : null;
    const info = (a) => {
      if (bibModo === 'citas') return `<b>${a}</b>${fnum((B.porAnio[a] || {}).c || 0)} citas`;
      if (bibModo === 'h') return `<b>${a}</b>${hA[a] != null ? 'índice h ' + hA[a] : 'sin desglose de citas'}`;
      const l = vis.filter((m) => anioDe(m) === a), k = {}; l.forEach((m) => { const c = cuartilDe(m).c; k[c] = (k[c] || 0) + 1; });
      return `<b>${a} · ${l.length} ${l.length === 1 ? 'publicación' : 'publicaciones'}</b>${CU.filter(([c]) => k[c]).map(([c, t, col]) => `<span><i style="background:${col}"></i>${c.startsWith('Q') ? c : c === 'sq' ? 'Sin cuartil' : 'Fuera de SJR'} ${k[c]}</span>`).join('')}`;
    };
    let ini = null, arr = false;
    const colDe = (e) => e.target.closest('[data-y]');
    const marcar = (a, b) => { $$('[data-y]', svg).forEach((c) => { const y = +c.dataset.y; c.classList.toggle('apag', !(y >= Math.min(a, b) && y <= Math.max(a, b))); }); };
    svg.onpointermove = (e) => {
      const c = colDe(e);
      if (!c) { tip.hidden = true; return; }
      const a = +c.dataset.y;
      tip.innerHTML = info(a); tip.hidden = false;
      const r = bg.getBoundingClientRect();
      tip.style.left = Math.min(r.width - tip.offsetWidth - 4, Math.max(4, e.clientX - r.left + 14)) + 'px';
      tip.style.top = Math.max(4, e.clientY - r.top - tip.offsetHeight - 10) + 'px';
      if (ini != null) { arr = arr || a !== ini; marcar(ini, a); }
    };
    svg.onpointerleave = () => { tip.hidden = true; };
    svg.onpointerdown = (e) => { const c = colDe(e); if (!c) return; ini = +c.dataset.y; arr = false; svg.setPointerCapture(e.pointerId); };
    svg.onpointerup = (e) => {
      if (ini == null) return;
      const c = document.elementFromPoint(e.clientX, e.clientY), g2 = c && c.closest && c.closest('[data-y]');
      const fin = g2 ? +g2.dataset.y : ini, a = Math.min(ini, fin), b = Math.max(ini, fin);
      ini = null;
      if (!arr && pubFil.y0 === a && pubFil.y1 === b) { pubFil.y0 = pubFil.y1 = null; } else { pubFil.y0 = a; pubFil.y1 = b; }
      pintarLista();
    };
  }
  const yoRe = /((Jos[eé]\s+)?Pino[\s‐-]+Ortega(,\s*J(os[eé])?\.?)?|Pino[‐-]Ortega,?\s*J\.?)/gi;
  function htmlPub(m) {
    if (pubAbiertas.has(m.id)) return htmlMerito(m).replace('<div class="tx">', `<div class="tx"><button class="pmas" data-menos="${m.id}">Ver ficha resumida</button>`);
    const o = obraDe(m), Q = cuartilDe(m);
    const cita = (m.filas.flat().find((p) => !p.e) || {}).v || m.t;
    const doi = (o && o.doi) || celdaDe(m, /^DOI$/i) || ''; // primero OpenAlex
    const titulo = (o && o.titulo) || m.t;
    let autores = o ? o.autores.join('; ') : '';
    if (!autores) { const i = cita.indexOf('. '); autores = i > 0 && i < 400 ? cita.slice(0, i) : ''; }
    const revista = (o && o.revista) || Q.rev || '';
    const anio = Q.y || m.anio;
    const pos = o && o.pos, tot = o && o.nAut; // solo OpenAlex
    const chip = (t, cl = '', st = '', ti = '') => `<span class="pch ${cl}"${st ? ` style="${st}"` : ''}${ti ? ` title="${esc(ti)}"` : ''}>${t}</span>`;
    const qChip = /^Q/.test(Q.c) ? chip(`${Q.c} · SJR`, 'qsjr', `background:${colorCu(Q.c)};color:${/Q[12]/.test(Q.c) ? '#fff' : 'var(--azul)'}`, `Cuartil de «${Q.rev}» en el SJR de ${Math.min(anio, ((BIB() || {}).sjr || {}).y1 || anio)}`) : '';
    const chips = [anio ? chip(esc(anio)) : '', qChip, o ? chip(`${fnum(o.citas)} citas`) : '', o && o.fwci != null ? chip(`FWCI ${fnum(o.fwci, 2)}`, '', '', 'Impacto normalizado por campo y año (OpenAlex). 1 = media mundial.') : '', o && o.top1 ? chip('Top 1 % mundial', 'top') : o && o.top10 ? chip('Top 10 % mundial', 'top t10') : '', esCorr(m) ? chip('Autor de correspondencia', 'co') : '', pos ? chip(`Firma ${esc(pos)}${tot ? ' de ' + esc(tot) : ''}`) : '', o && o.oa ? chip('Acceso abierto', 'oa') : '', (() => { if (!actual || !LIBROS_V.has(actual.vista)) return ''; const q = spiDe(m); return q ? chip(spiTexto(q), 'spi q' + q.q, '', `${q.nom} · ICEE ${q.icee} · SPI 2022, clasificación general`) : chip('Editorial no incluida en SPI', 'spi no'); })()].join('');
    const aut = esc(autores).replace(yoRe, '<b>$1</b>');
    return `<article class="merito pub ${sel === m.id ? 'on' : ''} ${m.privado ? 'oculto' : ''}" data-id="${m.id}"><div class="doc">${esc((numVista && numVista.get(m.id)) || m.n || '')}</div><div class="tx">
      <p class="pt">${esc(titulo)}</p>${aut ? `<p class="pa">${aut}</p>` : ''}${revista ? `<p class="pr">${esc(revista)}</p>` : ''}
      <div class="pcs">${chips}${doi ? `<a href="#" class="pch doi" data-url="https://doi.org/${esc(doi.replace(/^https?:\/\/doi\.org\//i, ''))}">DOI</a>` : ''}</div>
      ${htmlPdfs(m)}<button class="pmas" data-mas="${m.id}">Ficha completa${trabajo ? ' y edición' : ''}</button></div></article>`;
  }
  function ligarPubs(caja) {
    const q = $('#pfQ'); if (q) q.oninput = () => { pubFil.q = q.value; clearTimeout(q.t); q.t = setTimeout(() => { pintarLista(); const n = $('#pfQ'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); };
    $$('[data-pf]', caja).forEach((b) => { b.onclick = () => { pubFil.f = b.dataset.pf; pintarLista(); }; });
    $$('[data-modo]', caja).forEach((b) => { b.onclick = () => { bibModo = b.dataset.modo; pintarLista(); }; });
    $$('[data-cu]', caja).forEach((b) => { b.onclick = () => { pubFil.cu = pubFil.cu === b.dataset.cu ? null : b.dataset.cu; pintarLista(); }; });
    $$('[data-rev]', caja).forEach((b) => { b.onclick = () => { pubFil.rev = pubFil.rev === b.dataset.rev ? null : b.dataset.rev; pintarLista(); }; });
    $$('[data-quita]', caja).forEach((b) => {
      b.onclick = () => { const k = b.dataset.quita; if (k === 'y' || k === 'todo') pubFil.y0 = pubFil.y1 = null; if (k === 'cu' || k === 'todo') pubFil.cu = null; if (k === 'rev' || k === 'todo') pubFil.rev = null; pintarLista(); };
    });
    $$('[data-irm]', caja).forEach((b) => { b.onclick = () => irMerito(b.dataset.irm); });
    $$('[data-mas]', caja).forEach((b) => { b.onclick = (e) => { e.stopPropagation(); pubAbiertas.add(+b.dataset.mas); pintarLista(); }; });
    $$('[data-menos]', caja).forEach((b) => { b.onclick = (e) => { e.stopPropagation(); pubAbiertas.delete(+b.dataset.menos); pintarLista(); }; });
    const bf = $('#bFaltan'); if (bf) bf.onclick = () => irClasificar('openalex');
    const ba = $('#bibAct'); if (ba) ba.onclick = actualizarOA;
    ligarGrafico(caja);
    animarBiblio(caja);
  }
  async function actualizarOA() {
    aviso('Leyendo tus datos de OpenAlex…');
    const r = await window.api.openalex();
    if (r.error) { aviso(r.error, { mal: true }); return; }
    P = r.paquete; mapaObras = null; mapaSjr = null; bibAnimar = true;
    pintarCab(); pintarMenu(); marcarActivo(); pintarLista();
    aviso(`OpenAlex actualizado: ${fnum(P.biblio.trabajos)} trabajos y ${fnum(P.biblio.citas)} citas.`);
  }
  // ---------- Completar y clasificar méritos ----------
  var clas = null;
  const NOMCL = { c0: 'Méritos que no están en el CVN', openalex: 'Publicaciones de OpenAlex que faltan', sueltos: 'Documentos sin clasificar', disco: 'Carpeta de origen' };
  async function irClasificar(fuente) {
    salirEditor();
    items.forEach((x) => x.classList.remove('activo'));
    actual = { c: '', opcion: '', bloque: '', clasif: fuente };
    sel = null; selSha = null; suelto = null; verNuevo = null;
    $('#lista').classList.remove('esinicio');
    $('#sel1').textContent = 'Completar y clasificar méritos';
    $('#sel2').textContent = NOMCL[fuente];
    clas = { fuente, lista: null, tab: 'alta', ver: 40, prog: 'Preparando…' };
    pintarLinea(); pintarVisor(); pintarLista();
    const r = await window.api.clasificar(fuente);
    if (!actual || actual.clasif !== fuente) return;
    if (r.error) { clas.error = r.error; pintarLista(); return; }
    clas.lista = r.lista.map((x) => ({ ...x, incluir: false, destino: x.entrada ? `id:${x.entrada.id}` : (x.cod || 'SC') }));
    clas.lista.forEach((x) => { if (x.destino.startsWith('id:')) return; const m = x.origen === 'c0' && !x.ficha && buscar(x.mid); x.filas = m ? m.filas.flat().map((p) => [p.e, p.v]) : filasPropuestas(x); });
    clas.tab = ['alta', 'media', 'baja', 'fuera'].find((t) => clas.lista.some((x) => x.conf === t)) || 'alta';
    pintarLista();
  }
  if (!CONSULTA) window.api.alProgresoClas((p) => {
    const t = esc(p.fase) + (p.n ? ` (${fnum(p.i)} de ${fnum(p.n)})` : '');
    if (clas && !clas.lista) { clas.prog = t; const e = $('#clProg'); if (e) e.innerHTML = t + (p.n ? `<progress max="${p.n}" value="${p.i}"></progress>` : ''); }
  });
  function pintarClasif() {
    const caja = $('#meritos');
    if (clas.error) { caja.innerHTML = `<p class="vacio">${esc(clas.error)}</p><button class="bs" id="clRe">Intentarlo de nuevo</button>`; $('#clRe').onclick = () => irClasificar(clas.fuente); return; }
    if (!clas.lista) { caja.innerHTML = `<p class="cuenta">Analizando… La primera vez tarda (lee cada PDF); después recuerda lo leído y va mucho más rápido.</p><div id="clProg" class="clprog">${clas.prog}</div>`; return; }
    const L = clas.lista;
    if (!L.length) { caja.innerHTML = '<p class="vacio">No hay nada nuevo que proponer. Todo lo que hay ya está en tu CV.</p>'; return; }
    const TABS = [['alta', 'Seguridad alta'], ['media', 'Seguridad media'], ['baja', 'Seguridad baja'], ['fuera', 'Aparte']];
    const cnt = (t) => L.filter((x) => x.conf === t).length;
    const vis = L.filter((x) => x.conf === clas.tab);
    const conf = L.filter((x) => x.incluir).length;
    const nConfTab = vis.filter((x) => x.incluir).length;
    const card = (x) => {
      const k = L.indexOf(x);
      const verBtn = x.ruta || x.archivo || x.verArchivo ? '<button class="bs rojo" data-ver>Ver</button>' : x.doi ? `<a href="#" class="bs rojo" data-url="https://doi.org/${esc(x.doi)}">DOI</a>` : '';
      return `<article class="nuevo ${verNuevo && verNuevo === (x.ruta || x.archivo) ? 'on' : ''}" data-k="${k}">
        <div class="nmed"><div class="nfila"><b>${esc(x.origen === 'openalex' ? x.titulo : x.nombre)}</b>${verBtn}</div>
        <p class="cmot c-${x.conf}">${esc(x.motivo || '')}</p>${x.pista ? `<p class="cpis">${esc(x.pista)}</p>` : ''}
        <label class="ncam"><span>Va en</span><select data-dest>${opcionesDestino(x)}</select></label>
        ${x.destino.startsWith('id:') ? `<p class="cuenta">Se añade como documento de la entrada nº ${x.entrada.n}: «${esc(String(x.entrada.t).slice(0, 140))}». Su texto no cambia.</p>` : x.destino === 'SC' ? '' : `<div class="ntx"><span class="ntx-t">Texto que se escribirá en «${esc(nombreDe(x.destino))}»${x.ficha ? ' <i>(datos de OpenAlex)</i>' : ''}</span>${(x.filas || []).map(([e, v], j) => `<div class="ntf"><input data-fe="${j}" value="${esc(e)}" placeholder="Etiqueta" aria-label="Etiqueta"><textarea data-fv="${j}" rows="${Math.min(5, Math.max(1, Math.ceil(String(v).length / 80)))}" aria-label="Valor">${esc(v)}</textarea><button class="mini mal" data-fx="${j}" aria-label="Quitar esta fila">×</button></div>`).join('')}<button class="mini" data-fa>+ Fila</button></div>`}
        ${x.destino === 'SC' ? '' : `<label class="nconf"><input type="checkbox" data-inc ${x.incluir ? 'checked' : ''}> Confirmo que este mérito está bien ubicado y su texto es correcto</label>`}
        </div></article>`;
    };
    caja.innerHTML = `<p class="cuenta">${fnum(L.length)} propuestas. Revisa dónde va cada una y marca «Confirmo». Nada cambia hasta que pulses «Incorporar».${clas.fuente === 'disco' ? ' Los archivos del disco se copian; los originales no se tocan.' : ''}</p>
      <div class="ctabs">${TABS.map(([t, n]) => `<button class="${clas.tab === t ? 'on' : ''}" data-tab="${t}">${n} <small>${cnt(t)}</small></button>`).join('')}</div>
      ${clas.tab === 'alta' && vis.length ? `<div class="call"><span>Seguridad alta: el DOI o el texto coinciden con tu CV, o la publicación viene de OpenAlex.</span><button class="bs" id="clTodos">${nConfTab === vis.length ? 'Quitar todas las confirmaciones' : `Confirmar las ${vis.length} de esta pestaña`}</button></div>` : ''}
      ${clas.tab === 'fuera' ? '<p class="cuenta">No se proponen: no se sabe dónde van, están en carpetas de trabajo o serían otra versión de un documento que ya está. Si alguno sí es un mérito, elige su apartado.</p>' : ''}
      ${vis.slice(0, clas.ver).map(card).join('')}
      ${vis.length > clas.ver ? `<button class="add" id="clMas">Ver ${Math.min(40, vis.length - clas.ver)} más (quedan ${vis.length - clas.ver})</button>` : ''}
      <div class="nfin"><button class="bs prim" id="clInc" ${conf ? '' : 'disabled'}>Incorporar los confirmados (${conf})</button><button class="bs" id="clRe">Volver a analizar</button></div>`;
    $$('[data-tab]', caja).forEach((b) => { b.onclick = () => { clas.tab = b.dataset.tab; clas.ver = 40; pintarLista(); $('#lista').scrollTop = 0; }; });
    const ct = $('#clTodos'); if (ct) ct.onclick = () => { const on = nConfTab !== vis.length; vis.forEach((x) => { x.incluir = on && x.destino !== 'SC'; }); pintarLista(); };
    const cm = $('#clMas'); if (cm) cm.onclick = () => { clas.ver += 40; pintarLista(); };
    $('#clRe').onclick = () => irClasificar(clas.fuente);
    $$('.nuevo', caja).forEach((e) => {
      const x = L[+e.dataset.k];
      const inc = $('[data-inc]', e); if (inc) inc.onchange = () => { x.incluir = inc.checked; pintarLista(); };
      $('[data-dest]', e).onchange = (ev) => { x.destino = ev.target.value; x.incluir = false; if (!x.destino.startsWith('id:')) x.filas = filasPropuestas(x); pintarLista(); };
      $$('[data-fe]', e).forEach((i) => { i.oninput = () => { x.filas[+i.dataset.fe][0] = i.value; }; });
      $$('[data-fv]', e).forEach((i) => { i.oninput = () => { x.filas[+i.dataset.fv][1] = i.value; }; });
      $$('[data-fx]', e).forEach((b) => { b.onclick = () => { x.filas.splice(+b.dataset.fx, 1); pintarLista(); }; });
      const fa = $('[data-fa]', e); if (fa) fa.onclick = () => { x.filas.push(['', '']); pintarLista(); };
      const v = $('[data-ver]', e); if (v) v.onclick = () => { verNuevo = x.ruta && x.origen === 'disco' ? x.ruta : (x.archivo || x.verArchivo); $$('.nuevo', caja).forEach((o) => o.classList.toggle('on', o === e)); pintarVisor(); };
    });
    ligarEnlaces(caja);
    $('#clInc').onclick = async () => {
      $('#clInc').disabled = true;
      const elegidos = L.filter((x) => x.incluir && x.destino !== 'SC');
      const lista = elegidos.map((x) => {
        const b = { origen: x.origen, ruta: x.ruta, pista: x.pista, archivo: x.archivo, titulo: x.titulo, mid: x.mid, privado: !!x.privado };
        return x.destino.startsWith('id:') ? { ...b, id: +x.destino.slice(3) } : { ...b, cod: x.destino, filas: (x.filas || []).filter(([, v]) => String(v).trim()).map(([e, v]) => [{ e, v }]) };
      });
      verNuevo = null;
      const r = await op('colocarLista', { lista });
      if (!r) { const b = $('#clInc'); if (b) b.disabled = false; return; }
      clas.lista = L.filter((x) => !elegidos.includes(x));
      actual = { c: '', opcion: '', bloque: '', clasif: clas.fuente };
      $('#sel1').textContent = 'Completar y clasificar méritos'; $('#sel2').textContent = NOMCL[clas.fuente];
      pintarLista(); pintarVisor();
      aviso(`Incorporados: ${r.colocados}${r.repetidos ? ` (${r.repetidos} ya estaban)` : ''}${r.fallos && r.fallos.length ? `. ${r.fallos.length} no se han podido colocar y siguen en la lista` : ''}. Puedes deshacerlo con «Deshacer».`, { des: true, mal: !!(r.fallos && r.fallos.length) });
      if (r.fallos && r.fallos.length) window.__fallos = r.fallos;
    };
  }
  async function pintarOrigenAj() {
    const t = $('#orTx'); if (!t || CONSULTA) return;
    const r = await window.api.origen('ver');
    t.innerHTML = r.carpeta ? `<span class="nu-r" title="${esc(r.carpeta)}">${esc(r.carpeta)}</span>${r.existe ? '' : '<span class="orno">No está conectada. Conecta el disco o elige otra carpeta.</span>'}` : 'Aún no has elegido la carpeta donde guardas tus méritos.';
    const b = $('[data-cl="disco"]'); if (b) b.disabled = !r.existe;
  }
  function pintarAjustes() {
    const caja = $('#meritos');
    const salida = [
      ['html', 'Versión HTML', 'Se abre en cualquier navegador con doble clic en index.html. No hay que instalar nada.'],
      ['pc', 'Ejecutable para PC', 'Programa de Windows, solo consulta. Windows puede avisar porque no lleva firma.'],
      ['mac', 'Ejecutable para Mac', 'Crea dos archivos: Apple Silicon e Intel. Sin firma de Apple; pruébalo en un Mac antes de entregarlo.'],
      ['zip', 'ZIP completo', 'Todas las carpetas y los PDF confirmados, con el índice de documentos.'],
      ['carpeta', 'Carpeta del CV', 'Las mismas carpetas y subcarpetas, en el orden del CVN, con los PDF justificativos y el CV en Word. Sin comprimir.'],
      ['word', 'CV en Word (formato CVN)', 'Un .docx con los títulos, epígrafes y orden del CVN, listo para revisar o imprimir.'],
    ];
    const oc = P.datos.ocultos || [];
    const vert = (P.ajustes.menu || 'horizontal') === 'vertical';
    const cerrado = P.ajustes.cerrado;
    const pend = P.datos.meritos.filter((m) => !m.nota && !m.dato && m.cod !== 'SC' && (!m.pdfs.length || m.pdfs.some((p) => p.nivel !== 'alta'))).length;
    caja.innerHTML = `<section class="aj" data-sec="publicar" id="secPub"><h2>Publicar en la web</h2><p class="cuenta">El tribunal entra con un enlace y una clave. Todo va cifrado: sin la clave no se puede leer nada.</p><div id="pubCaja"><p class="cuenta">Cargando…</p></div></section>
      <section class="aj" data-sec="abierta" id="secAb"><h2>Versión abierta</h2><div id="abCaja"><p class="cuenta">Cargando…</p></div></section>
      <section class="aj" data-sec="visualizacion"><h2>Visualización del CV</h2><p><label><input type="checkbox" id="ajPdfs" ${P.ajustes.mostrarPdfs !== false ? 'checked' : ''}> Mostrar justificantes PDF al tribunal y en las versiones de consulta</label></p><p class="cuenta">Si lo desactivas, la web generada contiene el CV sin sus PDF. Los originales siguen en tu expediente de trabajo. Publica la web para aplicar el cambio en el enlace del tribunal.</p><p><label><input type="checkbox" id="ajBuscar" ${P.ajustes.mostrarBuscador !== false ? 'checked' : ''}> Mostrar el buscador del CV al tribunal</label></p><p><label><input type="checkbox" id="ajHistoria" ${POR().oculta ? '' : 'checked'}> Mostrar vídeo / historia en Inicio</label></p></section>
      <section class="aj" data-sec="revision"><h2>Revisar, mostrar y eliminar</h2><p><b>Marcar como revisado:</b> retira la ficha de «Por verificar». No confirma sus PDF ni cambia si es visible al tribunal.</p><p><b>Mostrar / Ocultar al tribunal:</b> controla la visibilidad de la ficha.</p><p><b>Aceptar un PDF propuesto:</b> confirma que es el justificante de esa ficha.</p><p><b>Eliminar:</b> retira la ficha del CV; sus PDF se conservan en Sin clasificar si no los utiliza otra ficha. Puedes recuperar la ficha con Deshacer.</p><p><b>Duplicar:</b> crea una copia del texto sin PDF, oculta al tribunal hasta que la completes y decidas mostrarla.</p></section>
      <section class="aj" data-sec="generar"><h2>Generar versiones</h2><p class="cuenta">Salen como en la vista Tribunal. Elige una carpeta de ruta corta, como el Escritorio o un pendrive.${pend ? ` Ahora mismo, ${pend.toLocaleString('es-ES')} méritos no tienen un PDF confirmado.` : ''}</p>
        <div class="tarjs">${salida.map(([k, t, d]) => `<article class="tarj"><h3>${t}</h3><p>${d}</p><button class="bs prim" data-g="${k}">Generar</button></article>`).join('')}</div><div id="prog" role="status"></div></section>
      <section class="aj" data-sec="version" id="secVersion"><h2>Versión</h2>${P.version ? `<p><b>Expediente ${esc(P.version.numero)}</b> <span class="cuenta">(carpeta Versiones\\${esc(P.version.carpeta)})</span></p>${P.version.cambios ? `<details><summary>Ver los cambios de esta versión</summary><pre class="ver-cambios">${esc(P.version.cambios)}</pre></details>` : ''}` : '<p class="cuenta">Sin información de versión.</p>'}</section>
      <section class="aj" data-sec="cvn" id="secCVN"><h2>Actualizar CVN</h2><div id="cvnCaja"><p class="cuenta">Cargando…</p></div></section>
      <section class="aj" data-sec="documentoscv" id="secDocCV"><h2>Documentos del CV (Word y PDF)</h2><div id="docCVCaja"></div></section>
      <section class="aj" data-sec="clasificar"><h2>Completar y clasificar méritos</h2><p class="cuenta">El programa lee, compara y propone. Tú confirmas mérito a mérito (o todos los de seguridad alta de una vez).</p>
        <div class="tarjs">
          <article class="tarj"><h3>Publicaciones de OpenAlex</h3><p>${P.biblio ? `${P.faltan} ${P.faltan === 1 ? 'publicación está' : 'publicaciones están'} en OpenAlex y no en tu CV. Datos del ${new Date(P.biblio.fecha).toLocaleDateString('es-ES')}.` : 'Trae tus datos de OpenAlex: citas, índice h y las publicaciones que faltan en el CV.'}</p><div class="fil"><button class="bs prim" data-cl="openalex" ${P.biblio && P.faltan ? '' : 'disabled'}>Revisar</button><button class="bs" id="ajOA">${P.biblio ? 'Actualizar' : 'Traer datos'}</button></div></article>
          <article class="tarj"><h3>Méritos fuera del CVN</h3><p>${P.datos.meritos.filter((m) => m.cod === 'C.0').length.toLocaleString('es-ES')} méritos de tu Word están en «Méritos que no están en el CVN», ocultos al tribunal. Los que son publicaciones pasan a su apartado con el texto de OpenAlex.</p><div class="fil"><button class="bs prim" data-cl="c0" ${P.datos.meritos.some((m) => m.cod === 'C.0') ? '' : 'disabled'}>Revisar</button></div></article>
          <article class="tarj"><h3>Documentos sin clasificar</h3><p>${(P.datos.sin_merito.length).toLocaleString('es-ES')} PDF de tu expediente no están en ningún mérito. Se proponen por su DOI, su texto y la carpeta de donde vinieron.</p><div class="fil"><button class="bs prim" data-cl="sueltos" ${P.datos.sin_merito.length ? '' : 'disabled'}>Clasificar</button></div></article>
          <article class="tarj"><h3>Carpeta de origen</h3><p id="orTx">…</p><div class="fil"><button class="bs prim" data-cl="disco">Analizar la carpeta</button><button class="bs" id="orCam">Cambiar…</button></div></article>
        </div></section>
      <section class="aj" data-sec="busqueda"><h2>Carpetas de búsqueda de justificantes</h2><p class="cuenta">«Buscar justificantes» mira en todas estas carpetas. Tras añadir una, pulsa «Leer documentos» para que el programa lea sus PDF (solo la primera vez; luego lee únicamente los nuevos).</p><div id="buCaja"><p class="cuenta">Cargando…</p></div><div class="fil"><button class="bs prim" id="buAdd">+ Añadir carpeta</button><button class="bs" id="buLeer">Leer documentos</button></div></section>
      <section class="aj" data-sec="nuevos"><h2>Incorporar méritos nuevos</h2><p class="cuenta">Indica la carpeta donde están los PDF nuevos. El programa los lee, propone en qué apartado va cada uno y escribe su texto. Nada se incorpora hasta que lo revisas y lo confirmas mérito a mérito.</p><div id="nuCaja"><p class="cuenta">Cargando…</p></div></section>
      <section class="aj" data-sec="digitum"><h2>Digitum</h2><p class="cuenta">Al abrir el programa se revisa Digitum (repositorio de la Universidad de Murcia). Lo nuevo entra en «Material docente en abierto (Digitum)» como <b>Por verificar</b>, con los mismos campos que las demás fichas; lo que ya estaba en el CV solo se enlaza.</p>
        <p><label>Dirección de Digitum <input id="dgUrl" class="bs" style="min-width:320px" value="${esc((P.ajustes.digitum || {}).url || 'https://digitum.um.es')}"></label></p>
        <p><label>Autor en Digitum <input id="dgAut" class="bs" style="min-width:320px" value="${esc((P.ajustes.digitum || {}).autor || 'Pino Ortega, José')}"></label></p>
        <p><label><input type="checkbox" id="dgAuto" ${(P.ajustes.digitum || {}).auto === false ? '' : 'checked'}> Revisar Digitum cada vez que se abre el programa</label></p>
        <p class="cuenta">Colecciones: Cátedra de Ejercicio, Educación y Cáncer · Material docente · Informes o documentos de trabajo · Datos de investigación.${(P.ajustes.digitum || {}).ultima ? ` Última revisión: ${new Date(P.ajustes.digitum.ultima).toLocaleString('es-ES')} (${P.ajustes.digitum.leidos || 0} documentos en Digitum).` : ''}</p>
        <div class="fil"><button class="bs" id="dgGuarda">Guardar</button><button class="bs prim" id="dgYa">Comprobar ahora</button></div></section>
      <section class="aj" data-sec="menu"><h2>Menú</h2><div class="opc" role="group" aria-label="Menú"><button data-m="vertical" class="${vert ? 'on' : ''}">Vertical</button><button data-m="horizontal" class="${vert ? '' : 'on'}">Horizontal</button></div></section>
      <section class="aj" data-sec="cerrar"><h2>Cerrar expediente</h2><p class="cuenta">${cerrado ? `Cerrado el ${new Date(cerrado).toLocaleString('es-ES')}. No se puede modificar.` : 'Los números quedan fijos y no se puede modificar nada hasta que lo reabras.'}</p><button class="bs ${cerrado ? '' : 'mal'}" id="bCierra">${cerrado ? 'Reabrir expediente' : 'Cerrar expediente'}</button></section>
      <section class="aj" data-sec="documentos"><h2>Documentos sin usar</h2><p class="cuenta">${P.datos.sin_merito.length.toLocaleString('es-ES')} PDF de tu carpeta no están en ningún mérito. No salen en lo que entregues.</p><button class="bs" id="bVerSC">Verlos y colocarlos</button></section>
      <section class="aj" data-sec="apartados"><h2>Apartados eliminados</h2>${oc.length ? oc.map((c) => `<div class="fila"><span style="flex:1">${esc(nombreDe(c))}</span><button class="bs" data-res="${esc(c)}">Recuperar</button></div>`).join('') : '<p class="cuenta">No has eliminado ninguno.</p>'}</section>`;
    const guardarVisual = async (clave, valor) => { const r = await window.api.ajuste(clave, valor); if (r.error) { aviso(r.error, { mal: true }); return; } if (r.paquete) P = r.paquete; cerrarPdf(); pintarCab(); aviso('Preferencia guardada. Publica la web para actualizar el enlace del tribunal.'); };
    $('#ajPdfs').onchange = e => guardarVisual('mostrarPdfs', e.target.checked);
    $('#ajBuscar').onchange = e => guardarVisual('mostrarBuscador', e.target.checked);
    $('#ajHistoria').onchange = e => op('portada', { oculta: !e.target.checked }, 'Visibilidad de la historia guardada.');
    const filtroAj = document.createElement('div'); filtroAj.className = 'fil'; filtroAj.innerHTML = '<label for="buscarAjustes">Buscar en ajustes</label><input class="bs" type="search" id="buscarAjustes" placeholder="PDF, vídeo, buscar, revisar…">'; caja.prepend(filtroAj);
    $('#buscarAjustes').oninput = e => { const q = e.target.value.toLocaleLowerCase('es'); $$('section.aj', caja).forEach(s => { s.hidden = !s.textContent.toLocaleLowerCase('es').includes(q); }); };
    $$('[data-g]', caja).forEach((b) => { b.onclick = () => generar(b.dataset.g); });
    pintarDocCV();
    pintarCVN();
    pintarPub();
    pintarAbierta();
    pintarCarpetaNuevos();
    pintarOrigenAj();
    pintarBusqueda();
    $$('[data-cl]', caja).forEach((b) => { b.onclick = () => irClasificar(b.dataset.cl); });
    const aOA = $('#ajOA'); if (aOA) aOA.onclick = async () => { await actualizarOA(); };
    const oC = $('#orCam'); if (oC) oC.onclick = async () => { const r = await window.api.origen('elegir'); if (!r.cancelado) pintarOrigenAj(); };
    $$('[data-m]', caja).forEach((b) => { b.onclick = async () => { const r = await window.api.ajuste('menu', b.dataset.m); if (r.paquete) P = r.paquete; pintarCab(); pintarMenu(); marcarActivo(); pintarAjustes(); }; });
    $('#bCierra').onclick = async () => { const r = await window.api.ajuste('cerrar', !P.ajustes.cerrado); if (r.paquete) P = r.paquete; pintarAjustes(); aviso(P.ajustes.cerrado ? 'Expediente cerrado' : 'Expediente reabierto'); };
    $('#bVerSC').onclick = () => elegir(null, 'SC', 'Sin clasificar');
    const dgv = () => ({ url: $('#dgUrl').value, autor: $('#dgAut').value, auto: $('#dgAuto').checked });
    $('#dgGuarda').onclick = async () => { const r = await window.api.ajuste('digitum', dgv()); if (r.paquete) P = r.paquete; aviso('Ajustes de Digitum guardados.'); };
    $('#dgAuto').onchange = () => $('#dgGuarda').onclick();
    $('#dgYa').onclick = async () => { const b = $('#dgYa'); b.disabled = true; b.textContent = 'Revisando Digitum…'; await window.api.ajuste('digitum', dgv()); const r = await op('digitumComprobar', {}); b.disabled = false; b.textContent = 'Comprobar ahora'; if (r) { const t = [r.nuevos.length && `${r.nuevos.length} nuevo${r.nuevos.length === 1 ? '' : 's'} (Por verificar)`, r.enlazados.length && `${r.enlazados.length} enlazado${r.enlazados.length === 1 ? '' : 's'}`, r.regrupados.length && `${r.regrupados.length} cambiado${r.regrupados.length === 1 ? '' : 's'} de colección`].filter(Boolean).join(' · '); aviso(t ? `Digitum: ${t}.` : `Digitum: todo al día (${r.leidos} documentos revisados).`, { des: !!t }); } };
    $$('[data-res]', caja).forEach((b) => { b.onclick = () => op('restaurarApartado', { cod: b.dataset.res }, 'Apartado recuperado.'); });
    // v0.19: Ajustes por grupos, con barra lateral. Solo se ve el grupo elegido.
    const O = (actual.opcion || '').toLowerCase();
    const GRUPOS = [
      ['version', 'Versión', ['version']],
      ['documentos', 'Documentos del CV', ['documentoscv']],
      ['cvn', 'Actualizar CVN', ['cvn']],
      ['generar', 'Generar versiones', ['generar']],
      ['publicar', 'Publicar en la web', ['publicar']],
      ['abierta', 'Versión abierta', ['abierta']],
      ['meritos', 'Méritos y justificantes', ['clasificar', 'nuevos', 'digitum', 'busqueda', 'revision', 'documentos', 'apartados']],
      ['visual', 'Visualización y menú', ['visualizacion', 'menu', 'cerrar']],
    ];
    const grupoDe = (o) => (/abierta/.test(o) ? 'abierta' : /^versi[oó]n$/.test(o) ? 'version' : /actualizar cvn/.test(o) ? 'cvn' : /documentos del cv/.test(o) ? 'documentos' : /generar/.test(o) ? 'generar' : /publicar/.test(o) ? 'publicar'
      : /m[eé]rito|justificante|digitum|clasific|incorpor|b[uú]squeda|sin usar|eliminad|revis/.test(o) ? 'meritos' : /visualiz|men[uú]|cerrar/.test(o) ? 'visual' : null);
    let grupo = grupoDe(O) || pintarAjustes.grupo || 'version';
    const secciones = $$('section.aj', caja);
    const cuerpo = document.createElement('div'); cuerpo.className = 'aj-cuerpo';
    secciones.forEach((x) => cuerpo.append(x));
    const nav = document.createElement('nav'); nav.className = 'aj-nav'; nav.setAttribute('aria-label', 'Grupos de ajustes');
    nav.innerHTML = GRUPOS.map(([k, t]) => `<button data-ajg="${k}">${esc(t)}</button>`).join('');
    const marco = document.createElement('div'); marco.className = 'aj-marco'; marco.append(nav, cuerpo);
    caja.append(marco);
    const mostrar = (g) => {
      grupo = g; pintarAjustes.grupo = g;
      const vis = new Set((GRUPOS.find((x) => x[0] === g) || GRUPOS[0])[2]);
      secciones.forEach((x) => { x.hidden = !vis.has(x.dataset.sec); });
      $$('[data-ajg]', nav).forEach((b) => b.classList.toggle('on', b.dataset.ajg === g));
      $('#sel2').textContent = 'Ajustes · ' + (GRUPOS.find((x) => x[0] === g) || GRUPOS[0])[1];
      $('#sel1').textContent = 'Ajustes';
      $('#lista').scrollTop = 0;
    };
    $$('[data-ajg]', nav).forEach((b) => { b.onclick = () => { const bs = $('#buscarAjustes'); if (bs) bs.value = ''; mostrar(b.dataset.ajg); }; });
    // El buscador busca en todos los grupos.
    $('#buscarAjustes').oninput = (e) => { const q = e.target.value.toLocaleLowerCase('es'); if (!q) { mostrar(grupo); return; } secciones.forEach((x) => { x.hidden = !x.textContent.toLocaleLowerCase('es').includes(q); }); $$('[data-ajg]', nav).forEach((b) => b.classList.remove('on')); };
    mostrar(grupo);
  }
  // ---------- Ajustes → Carpetas de búsqueda de justificantes (v0.17) ----------
  async function pintarBusqueda(r) {
    const caja = $('#buCaja'); if (!caja) return;
    r = r || await window.api.busqueda('ver');
    caja.innerHTML = r.carpetas.map((c) => `<div class="fila bu-f"><div style="flex:1;min-width:0"><b class="bu-n">${esc(c.carpeta)}</b><small class="cuenta">${c.origen ? 'Carpeta de origen · ' : ''}${c.existe ? `${c.total.toLocaleString('es-ES')} PDF · ${c.leidos === c.total ? 'todos leídos' : `${(c.total - c.leidos).toLocaleString('es-ES')} sin leer`}` : 'no encontrada (¿disco desconectado?)'}</small></div><button class="bs" data-buab="${esc(c.carpeta)}">Abrir</button>${c.origen ? '' : `<button class="bs mal" data-buq="${esc(c.carpeta)}">Quitar</button>`}</div>`).join('');
    $$('[data-buab]', caja).forEach((b) => { b.onclick = () => window.api.busqueda('abrir', b.dataset.buab); });
    $$('[data-buq]', caja).forEach((b) => { b.onclick = async () => pintarBusqueda(await window.api.busqueda('quitar', b.dataset.buq)); });
    const add = $('#buAdd'); if (add) add.onclick = async () => { const x = await window.api.busqueda('añadir'); if (!x.cancelado) pintarBusqueda(x); };
    const leer = $('#buLeer');
    if (leer) leer.onclick = async () => {
      leer.disabled = true; leer.textContent = 'Leyendo…';
      window.api.alProgresoBus((p) => { const b = $('#buLeer'); if (b) b.textContent = `Leyendo ${p.n} de ${p.total}…`; });
      const x = await window.api.busqueda('leer');
      leer.disabled = false; leer.textContent = 'Leer documentos';
      if (x.error) aviso(x.error); else { aviso('Documentos leídos.'); pintarBusqueda(x); }
    };
  }
  // ---------- Publicar en la web ----------
  let pubVer = false;
  const horaEs = (iso) => (iso ? new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '');
  function lineaEstado(s) {
    const t = s.estado === 'publicando' ? `Publicando… ${s.texto || ''}` : s.estado === 'error' ? `No se ha podido publicar: ${s.texto}` : s.texto || (s.ultima ? `Última publicación: ${horaEs(s.ultima)}.` : 'Aún no se ha publicado.');
    return `<p class="pub-est ${s.estado === 'error' ? 'mal' : s.estado === 'listo' ? 'bien' : ''}" id="pubEst" role="status">${esc(t)}</p>`;
  }
  async function pintarPub() {
    const caja = $('#pubCaja');
    if (!caja || CONSULTA) return;
    const s = await window.api.estadoPub();
    if (!$('#pubCaja')) return;
    const auto = s.modo === 'auto';
    caja.innerHTML = `
      <div class="pub-fila"><span class="pub-et">Cuándo se publica</span><div class="opc" role="group" aria-label="Cuándo se publica"><button data-pm="manual" class="${auto ? '' : 'on'}">Manual</button><button data-pm="auto" class="${auto ? 'on' : ''}">Automático</button></div></div>
      <p class="cuenta">${auto ? 'Automático: cuando cambias algo, se publica solo a los 30 segundos.' : 'Manual: se publica cuando pulsas «Publicar ahora».'}</p>
      <div class="pub-fila"><label class="pub-et" for="pubClave">Clave de acceso</label><input id="pubClave" class="pub-in" type="${pubVer ? 'text' : 'password'}" value="${esc(s.clave || '')}" spellcheck="false" autocomplete="off"><button class="bs" id="pubVer">${pubVer ? 'Ocultar' : 'Mostrar'}</button><button class="bs" id="pubGuardaClave">Guardar clave</button></div>
      <p class="cuenta">Si cambias la clave, la anterior deja de servir: publica otra vez y envía la nueva al tribunal.</p>
      <div class="pub-fila"><span class="pub-et">Enlace para el tribunal</span>${s.url ? `<a href="#" data-url="${esc(s.url)}" class="pub-url">${esc(s.url)}</a><button class="bs" id="pubCopiar">Copiar enlace</button>` : '<span class="cuenta" style="margin:0">Aparecerá después de la primera publicación.</span>'}</div>
      <div class="pub-fila"><button class="bs prim pub-b" id="pubYa" ${s.estado === 'publicando' ? 'disabled' : ''}>Publicar ahora</button></div>
      ${lineaEstado(s)}
      ${s.grandes.length ? `<h3 class="pub-h3">Documentos demasiado grandes para la web</h3><p class="cuenta">Pasan de 95 MB. Pon el enlace donde está publicado (por ejemplo, el repositorio de la universidad): el tribunal lo abrirá desde ahí.</p>${s.grandes.map((g) => `<div class="pub-fila"><span class="pub-gr" title="${esc(g.rel)}">${esc(nomLimpio(g.rel))} · ${g.mb} MB</span><input class="pub-in" data-ext="${esc(g.rel)}" value="${esc(g.url)}" placeholder="https://…"><button class="bs" data-extg="${esc(g.rel)}">Guardar enlace</button></div>`).join('')}` : ''}`;
    $$('[data-pm]', caja).forEach((b) => { b.onclick = async () => { const r = await window.api.ajustePub({ modo: b.dataset.pm }); if (r.error) aviso(r.error, { mal: true }); pintarPub(); }; });
    $('#pubVer').onclick = () => { pubVer = !pubVer; const i = $('#pubClave'); i.type = pubVer ? 'text' : 'password'; $('#pubVer').textContent = pubVer ? 'Ocultar' : 'Mostrar'; };
    $('#pubGuardaClave').onclick = async () => {
      const v = $('#pubClave').value;
      if (v === s.clave) { aviso('La clave no ha cambiado.'); return; }
      if (s.clave && !confirm('¿Cambiar la clave? La anterior dejará de servir.')) return;
      const r = await window.api.ajustePub({ clave: v });
      if (r.error) aviso(r.error, { mal: true }); else aviso('Clave guardada. Publica para que se use.');
      pintarPub();
    };
    const bc = $('#pubCopiar'); if (bc) bc.onclick = async () => { try { await navigator.clipboard.writeText(s.url); aviso('Enlace copiado.'); } catch (e) { aviso('No se ha podido copiar.', { mal: true }); } };
    $('#pubYa').onclick = async () => { $('#pubYa').disabled = true; const r = await window.api.publicar(); if (r && r.error) aviso(r.error, { mal: true }); pintarPub(); };
    $$('[data-extg]', caja).forEach((b) => { b.onclick = async () => { const rel = b.dataset.extg; const i = $$('[data-ext]', caja).find((x) => x.dataset.ext === rel); const r = await window.api.ajustePub({ externo: { rel, url: i.value } }); if (r.error) aviso(r.error, { mal: true }); else aviso('Enlace guardado.'); }; });
    ligarEnlaces(caja);
  }
  if (!CONSULTA) pastillaWeb([[$('.cab'), false]], () => { const b = [...$$('#menu button')].find((x) => /Publicar en la web/.test(x.textContent)); if (b) b.click(); });
  if (!CONSULTA) window.api.alPublicacion((s) => {
    const e = $('#pubEst');
    if (e) { e.outerHTML = lineaEstado(s); const b = $('#pubYa'); if (b) b.disabled = s.estado === 'publicando'; }
    if (s.estado === 'listo' && $('#pubCaja')) pintarPub();
    if (s.estado === 'error' && !$('#pubCaja')) aviso('No se ha podido publicar en la web: ' + s.texto, { mal: true });
  });

  // ---------- v0.21 · Versión abierta: qué sale en el currículum sin clave ----------
  let abS = null, abDni = new Set(), abAbiertos = new Set(), abQ = '', abSolo = false, abGuarda = Promise.resolve();
  // Los apartados del menú con lo que ve el tribunal. Cada mérito sale una sola vez.
  function abApartados() {
    const oc = P.datos.ocultos || [], puestos = new Set(), out = [];
    const meter = (bloque, c, n) => { const l = (c === 'resto' ? P.datos.meritos.filter((m) => !puestos.has(m.id)) : (VISTAS[vistaDeCod(c)] || {}).coleccion ? [] : entradasMenu(c)).filter((m) => publico(m) && !oc.includes(m.cod) && !puestos.has(m.id)); l.forEach((m) => puestos.add(m.id)); if (l.length) out.push({ k: c, bloque, n, l }); };
    meter('Inicio', 'R', 'Sobre mí');
    MENU.forEach(([t, l, cd]) => { if (t === 'Ajustes') return; if (cd && cd !== 'T') meter(t, cd, t); (l || []).forEach((o) => { if (o[0] && o[2] !== 'h') meter(t, o[0], o[1]); }); });
    meter('Otros', 'resto', 'Otros méritos');
    return out;
  }
  const abPdfs = (m) => m.pdfs.filter((p) => p.nivel === 'alta');
  const abMarcado = (m) => abS.sel.meritos.includes(m.id);
  function abPoner(l, on) {
    const s = new Set(abS.sel.meritos); l.forEach((m) => { if (on) s.add(m.id); else { s.delete(m.id); delete abS.sel.pdfs[m.id]; } }); abS.sel.meritos = [...s];
  }
  function abPonerPdf(l, on) {
    if (on) abPoner(l, true);
    l.forEach((m) => { const h = on ? abPdfs(m).filter((p) => !abDni.has(p.sha)).map((p) => p.sha) : []; if (h.length) abS.sel.pdfs[m.id] = h; else delete abS.sel.pdfs[m.id]; });
  }
  function abGuardar() {
    abGuarda = abGuarda.then(async () => { const r = await window.api.abierta('guardar', abS.sel); if (r.error) { aviso(r.error, { mal: true }); return; } abS = { ...abS, resumen: r.resumen }; abArriba(); });
    return abGuarda;
  }
  function abArriba() {
    const c = $('#abArriba'); if (!c || !abS) return;
    const { sel: s, resumen: r, estado, texto } = abS, tr = estado === 'trabajando', pasa = r.mb > r.tope;
    const linea = tr || estado === 'error' ? [estado === 'error' ? 'mal' : '', texto] : pasa ? ['mal', `Los PDF ocupan ${r.mb} MB y caben ${r.tope}. Quita algunos.`] : s.url && r.cambios ? ['aviso', 'Hay cambios sin publicar.'] : texto ? ['bien', texto] : s.url ? ['bien', `Publicada. Última vez: ${horaEs(s.ultima)}.`] : ['', 'Todavía no está en internet.'];
    c.innerHTML = `<div class="fil"><span class="ab-total">${r.meritos.toLocaleString('es-ES')} méritos y ${r.pdfs.toLocaleString('es-ES')} PDF${r.pdfs ? ` · ${r.mb} MB` : ''}</span><button class="bs" data-ab="ver" ${tr || !r.meritos ? 'disabled' : ''}>Ver cómo queda</button><button class="bs prim" data-ab="publicar" ${tr || !r.meritos || pasa ? 'disabled' : ''}>Publicar</button>${s.url ? `<button class="bs mal" data-ab="quitar" ${tr ? 'disabled' : ''}>Quitar de internet</button>` : ''}</div>
      <p class="ab-est ${linea[0]}" role="status">${esc(linea[1])}</p>${s.url ? `<div class="ab-enl"><a href="#" data-url="${esc(s.url)}">${esc(s.url)}</a><button class="bs" id="abCopia">Copiar enlace</button></div>` : ''}`;
    ligarEnlaces(c);
    const co = $('#abCopia'); if (co) co.onclick = async () => { try { await navigator.clipboard.writeText(s.url); aviso('Enlace copiado.'); } catch (e) { aviso('No se ha podido copiar.', { mal: true }); } };
    $$('[data-ab]', c).forEach((b) => { b.onclick = async () => {
      const que = b.dataset.ab;
      if (que === 'publicar' && !confirm(`Lo podrá ver cualquiera, sin clave: ${r.meritos} méritos y ${r.pdfs} PDF.\n\n¿Publicar?`)) return;
      if (que === 'quitar' && !confirm('¿Quitar de internet la versión abierta?\n\nLo que has marcado no se pierde. El currículum del tribunal no cambia.')) return;
      await abGuarda;
      const x = await window.api.abierta(que, que === 'quitar' ? null : IND().cifras.map(([e, v]) => [e, cifraViva(e, v)]));
      if (x.error) aviso(x.error, { mal: true });
      const n = await window.api.abierta('leer'); abS = { ...n, sel: { ...n.sel, meritos: abS.sel.meritos, pdfs: abS.sel.pdfs } }; abArriba();
    }; });
  }
  function abListas() {
    const c = $('#abListas'); if (!c) return;
    const normal = (x) => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), q = normal(abQ).trim().split(/\s+/).filter(Boolean);
    const pasa = (m) => (!abSolo || abMarcado(m)) && q.every((p) => normal([m.t, m.anio, ...m.filas.flat().map((x) => x.v)].join(' ')).includes(p));
    const aps = abApartados().map((a) => ({ ...a, v: q.length || abSolo ? a.l.filter(pasa) : a.l })).filter((a) => a.v.length);
    let bl = '';
    c.innerHTML = aps.map((a) => {
      const n = a.l.filter(abMarcado).length, np = a.l.reduce((s, m) => s + (abS.sel.pdfs[m.id] || []).length, 0), ab = abAbiertos.has(a.k) || (q.length > 0 && a.v.length <= 60), con = a.v.some((m) => abPdfs(m).length);
      const tit = a.bloque !== bl ? `<h3>${esc(bl = a.bloque)}</h3>` : '';
      const lista = ab ? `<div class="ab-lista">${con ? `<div class="fil"><button class="bs" data-abp="1">Marcar sus PDF</button><button class="bs" data-abp="0">Quitar sus PDF</button></div>` : ''}${a.v.map((m) => {
        const h = abS.sel.pdfs[m.id] || [], P1 = abPdfs(m);
        const dato = m.dato ? m.filas.flat()[0] : null;
        return `<div class="ab-m" data-id="${m.id}"><label><input type="checkbox" data-abm ${abMarcado(m) ? 'checked' : ''}><span>${esc(dato ? `${dato.e}: ${dato.v}` : m.t)}${m.anio && !dato ? `<small>${esc(m.anio)}</small>` : ''}</span></label>${P1.length ? `<div class="ab-pdfs">${P1.map((p, i) => `<span class="ab-pdf"><label><input type="checkbox" data-abh="${esc(p.sha)}" ${h.includes(p.sha) ? 'checked' : ''}>PDF${P1.length > 1 ? ' ' + (i + 1) : ''}</label><button class="bs mini" data-abv="${esc(p.sha)}">Ver</button>${abDni.has(p.sha) ? '<span class="ab-dni">Lleva tu DNI</span>' : ''}</span>`).join('')}</div>` : ''}</div>`;
      }).join('')}</div>` : '';
      return `${tit}<div class="ab-ap" data-k="${esc(a.k)}"><div class="ab-cab"><input type="checkbox" data-abt aria-label="Marcar todo: ${esc(a.n)}"><button class="ab-abre" aria-expanded="${ab}"><b>${esc(a.n)}</b><span class="${n ? 'si' : ''}">${n} de ${a.l.length}${np ? ` · ${np} PDF` : ''}</span></button></div>${lista}</div>`;
    }).join('') || '<p class="cuenta">No hay méritos con esa búsqueda.</p>';
    const hecho = () => { const y = $('#lista').scrollTop; abListas(); $('#lista').scrollTop = y; abGuardar(); };
    $$('.ab-ap', c).forEach((e) => {
      const a = aps.find((x) => x.k === e.dataset.k), t = $('[data-abt]', e), n = a.v.filter(abMarcado).length;
      t.checked = n === a.v.length; t.indeterminate = n > 0 && n < a.v.length;
      t.onchange = () => { abPoner(a.v, t.checked); hecho(); };
      $('.ab-abre', e).onclick = () => { if (abAbiertos.has(a.k)) abAbiertos.delete(a.k); else abAbiertos.add(a.k); const y = $('#lista').scrollTop; abListas(); $('#lista').scrollTop = y; };
      $$('[data-abp]', e).forEach((b) => { b.onclick = () => { const on = b.dataset.abp === '1', d = a.v.flatMap(abPdfs).filter((p) => abDni.has(p.sha)).length; abPonerPdf(a.v, on); hecho(); if (on && d) aviso(`${d} PDF con tu DNI se han quedado sin marcar.`); }; });
      $$('.ab-m', e).forEach((f) => {
        const m = buscar(+f.dataset.id);
        $('[data-abm]', f).onchange = (ev) => { abPoner([m], ev.target.checked); hecho(); };
        $$('[data-abh]', f).forEach((i) => { i.onchange = () => { const h = new Set(abS.sel.pdfs[m.id] || []); if (i.checked) { h.add(i.dataset.abh); abPoner([m], true); } else h.delete(i.dataset.abh); if (h.size) abS.sel.pdfs[m.id] = [...h]; else delete abS.sel.pdfs[m.id]; hecho(); }; });
        $$('[data-abv]', f).forEach((b) => { b.onclick = async () => { const r = await window.api.abierta('pdf', b.dataset.abv); if (r.error) aviso(r.error, { mal: true }); }; });
      });
    });
  }
  async function pintarAbierta() {
    const caja = $('#abCaja'); if (!caja || CONSULTA) return;
    await abGuarda;
    const r = await window.api.abierta('leer'); if (!$('#abCaja')) return;
    if (r.error) { caja.innerHTML = `<p class="cuenta">${esc(r.error)}</p>`; return; }
    abS = r; abDni = new Set(r.dni);
    const ck = (k, t, d) => `<label><input type="checkbox" data-abo="${k}" ${abS.sel[k] ? 'checked' : ''}><span>${t}${d ? `<small>${d}</small>` : ''}</span></label>`;
    caja.innerHTML = `<p class="cuenta">Un currículum sin clave, para cualquiera. Solo sale lo que marques. El del tribunal no cambia.</p>
      <div class="ab-arriba" id="abArriba"></div>
      <h3>Inicio y opciones</h3><div class="ab-ops">${ck('foto', 'Tu foto')}${ck('cifras', 'Cifras y enlaces', 'Sexenios, citas, ORCID…')}${ck('historia', 'Vídeo / historia de inicio')}${ck('trayectoria', 'Trayectoria, año a año')}${ck('buscador', 'Buscador')}${ck('google', 'Que salga en Google')}${ck('alumnos', 'Nombres de los alumnos', 'En trabajos y tesis. Dentro de los PDF se ven siempre.')}</div>
      <div class="fil"><input type="search" class="bs ab-busca" id="abBusca" placeholder="Buscar un mérito…" aria-label="Buscar un mérito" value="${esc(abQ)}"><label><input type="checkbox" id="abSolo" ${abSolo ? 'checked' : ''}> Solo lo marcado</label></div>
      <div id="abListas"></div>`;
    $$('[data-abo]', caja).forEach((i) => { i.onchange = () => { abS.sel[i.dataset.abo] = i.checked; abGuardar(); }; });
    let t = null; $('#abBusca').oninput = (e) => { abQ = e.target.value; clearTimeout(t); t = setTimeout(abListas, 200); };
    $('#abSolo').onchange = (e) => { abSolo = e.target.checked; abListas(); };
    caja.style.setProperty('--ab-sube', getComputedStyle($('#lista')).paddingTop); // la barra se queda pegada arriba del todo
    abArriba(); abListas();
  }
  if (!CONSULTA && window.api.alAbierta) window.api.alAbierta((x) => { if (abS) { abS = { ...abS, ...x }; abArriba(); } });


  /* ---------- Enlace de la web, siempre a la vista (solo aquí, nunca en la versión del tribunal) ---------- */
  function pastillaWeb(contenedores, irAjustes) {
    const pills = contenedores.filter(Boolean).map(([caja, alPrincipio]) => {
      const e = document.createElement('div');
      e.className = 'web-pill';
      e.setAttribute('role', 'status');
      if (alPrincipio) caja.prepend(e); else caja.append(e);
      return e;
    });
    let ultimo = {};
    const pinta = (s) => {
      ultimo = { ...ultimo, ...s };
      const u = ultimo.url, corto = u ? u.replace(/^https?:\/\//, '').replace(/\/$/, '') : '';
      const hora = ultimo.ultima ? new Date(ultimo.ultima).toLocaleString('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
      let cl = '', t = '', titulo = '';
      if (ultimo.estado === 'publicando') { cl = 'cambio'; t = 'Actualizando la web…'; titulo = ultimo.texto || ''; }
      else if (ultimo.estado === 'programado') { cl = 'cambio'; t = 'Cambios por publicar'; titulo = 'Se publicarán solos en unos segundos.'; }
      else if (ultimo.estado === 'error') { cl = 'mal'; t = 'No se ha podido publicar'; titulo = ultimo.texto || ''; }
      else if (u) { cl = 'bien'; t = 'En la web:'; titulo = hora ? `Publicado el ${hora}` : ''; }
      else { t = 'Aún sin publicar'; }
      pills.forEach((e) => {
        e.className = 'web-pill ' + cl;
        e.title = titulo;
        e.innerHTML = `<i></i><span class="wp-t"></span>${u && cl !== 'mal' ? '<span class="wp-u"></span><button class="wp-pri" data-wp="copiar">Copiar</button><button data-wp="abrir">Abrir</button>' : '<button data-wp="ajustes">Ajustes</button>'}`;
        e.querySelector('.wp-t').textContent = t;
        const su = e.querySelector('.wp-u'); if (su) su.textContent = corto;
        e.querySelectorAll('[data-wp]').forEach((b) => {
          b.onclick = async (ev) => {
            ev.stopPropagation();
            if (b.dataset.wp === 'copiar') { try { await navigator.clipboard.writeText(u); b.textContent = 'Copiado'; setTimeout(() => { b.textContent = 'Copiar'; }, 1600); } catch (x) { b.textContent = 'No se pudo'; } }
            else if (b.dataset.wp === 'abrir') window.open(u, '_blank');
            else irAjustes();
          };
        });
      });
    };
    window.api.estadoPub().then(pinta);
    window.api.alPublicacion(pinta);
  }
  // ---------- v0.19 · Documentos del CV (Word y PDF) y descarga para el tribunal ----------
  function tamTxt(b) { return b > 1048576 ? `${(b / 1048576).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(b / 1024))} KB`; }
  var generandoCV = false;
  let dcvAbierto = null; // documento con la lista de apartados desplegada
  function pintarDocCV() {
    const caja = $('#docCVCaja'); if (!caja) return;
    const op = P.documentosCVOp, UI = P.documentosCVUI, gen = P.documentosCV || { archivos: [] };
    if (!op || !UI || !UI.apartados) { caja.innerHTML = '<p class="cuenta">Esta versión no puede generar documentos.</p>'; return; }
    const todos = (t) => UI.apartados[t].flatMap((g) => g.aps.map(([c]) => c));
    const marcados = (t) => (Array.isArray(op.docs[t].apartados) ? op.docs[t].apartados : todos(t));
    const tarjeta = (t) => {
      const x = op.docs[t], m = new Set(marcados(t)), n = todos(t).length, act = x.activo !== false;
      const ck = (k, txt, d) => `<label class="dcv-ck"><input type="checkbox" data-dcv="${t}|${k}" ${x[k] ? 'checked' : ''} ${d || !act ? 'disabled' : ''}><span>${txt}</span></label>`;
      const lista = dcvAbierto === t ? `<div class="dcv-aps"><div class="fil"><button class="bs" data-dcvtodo="${t}|1">Marcar todos</button><button class="bs" data-dcvtodo="${t}|0">Quitar todos</button></div>${UI.apartados[t].map((g) => `<fieldset><legend><label><input type="checkbox" data-dcvgr="${t}|${esc(g.grupo)}" ${g.aps.every(([c]) => m.has(c)) ? 'checked' : ''}> ${esc(g.grupo)}</label></legend>${g.aps.map(([c, nom]) => `<label class="dcv-ap"><input type="checkbox" data-dcvap="${t}|${esc(c)}" ${m.has(c) ? 'checked' : ''}> ${esc(nom)}</label>`).join('')}</fieldset>`).join('')}</div>` : '';
      return `<article class="dcv-doc-t ${act ? '' : 'off'}"><h3><label class="dcv-act" title="Activar o desactivar este documento"><input type="checkbox" data-dcv="${t}|activo" ${act ? 'checked' : ''}> ${esc(UI.tipos[t])}</label>${act ? '' : ' <small class="cuenta">desactivado: no se genera</small>'}</h3>
        <div class="fil">${ck('word', 'Word')}${ck('pdf', 'PDF')}${ck('tribunal', 'El tribunal lo puede descargar', !(x.word || x.pdf))}${ck('narrativas', 'Explicaciones narrativas')}</div>
        <button class="bs dcv-apb" data-dcvver="${t}" aria-expanded="${dcvAbierto === t}" ${act ? '' : 'disabled'}>Apartados: ${m.size} de ${n} ${dcvAbierto === t ? '▴' : '▾'}</button>${lista}</article>`;
    };
    const lista = gen.archivos.length ? gen.archivos.map((a) => { const vis = op.descargar && op.docs[a.tipo] && op.docs[a.tipo].tribunal; return `<div class="fila dcv-doc"><span class="dcv-f ${a.formato}">${a.formato === 'pdf' ? 'PDF' : 'Word'}</span><span style="flex:1">${esc(a.nombre)} <small class="cuenta">${tamTxt(a.bytes)}</small></span><span class="dcv-vis ${vis ? 'si' : ''}">${vis ? 'El tribunal lo puede descargar' : 'Solo para ti'}</span><button class="bs" data-dcvab="${esc(a.rel)}">Abrir</button></div>`; }).join('') : '<p class="cuenta">Todavía no hay documentos generados.</p>';
    caja.innerHTML = `<p class="cuenta">Para cada documento: Word y/o PDF, si el tribunal lo puede descargar, si se incluyen las explicaciones narrativas y qué apartados salen.</p>
      <div class="dcv-docs">${Object.keys(UI.tipos).map(tarjeta).join('')}</div>
      <p><label>Encabezado de página <input id="dcvEnc" class="bs" style="width:100%" value="${esc(op.encabezado)}"></label></p>
      <p class="fil"><label>Pie de página <input id="dcvPie" class="bs" style="min-width:260px" value="${esc(op.pie)}"></label><label>Publicaciones en el CVN resumen <input id="dcvPub" class="bs" type="number" min="3" max="25" style="width:80px" value="${op.publicaciones}"></label></p>
      <p><label><input type="checkbox" id="dcvDesc" ${op.descargar ? 'checked' : ''}> Permitir que el tribunal descargue los documentos marcados</label></p>
      <p><label><input type="checkbox" id="dcvPor" ${op.enPortada ? 'checked' : ''} ${op.descargar ? '' : 'disabled'}> Mostrarlos en la portada al abrir el expediente (además del botón «Descargar CV» de arriba)</label></p>
      <div class="fil"><button class="bs prim" id="dcvGen">Generar documentos</button><span id="dcvProg" class="cuenta" role="status">${gen.generado ? `Generados el ${new Date(gen.generado).toLocaleString('es-ES')}.` : ''}</span></div>
      ${gen.aviso ? `<p class="dcv-aviso">${esc(gen.aviso)}</p>` : ''}
      <div class="dcv-lista">${lista}</div>`;
    const nuevo = () => { const o = JSON.parse(JSON.stringify(op)); o.encabezado = $('#dcvEnc').value; o.pie = $('#dcvPie').value; o.publicaciones = +$('#dcvPub').value || 10; o.descargar = $('#dcvDesc').checked; o.enPortada = $('#dcvPor').checked; return o; };
    const guardar = async (o, texto) => { const r = await window.api.ajuste('documentosCV', o); if (r.error) { aviso(r.error, { mal: true }); return; } if (r.paquete) P = r.paquete; pintarDocCV(); pintarCab(); if (texto) aviso(texto); };
    $$('[data-dcv]', caja).forEach((i) => { i.onchange = () => { const o = nuevo(); const [t, k] = i.dataset.dcv.split('|'); o.docs[t][k] = i.checked; guardar(o, 'Guardado.'); }; });
    $$('[data-dcvap]', caja).forEach((i) => { i.onchange = () => { const o = nuevo(); const [t, c] = i.dataset.dcvap.split('|'); const s = new Set(marcados(t)); if (i.checked) s.add(c); else s.delete(c); o.docs[t].apartados = todos(t).filter((x) => s.has(x)); guardar(o); }; });
    $$('[data-dcvgr]', caja).forEach((i) => { i.onchange = () => { const o = nuevo(); const [t, gr] = i.dataset.dcvgr.split('|'); const g = UI.apartados[t].find((x) => x.grupo === gr); const s = new Set(marcados(t)); g.aps.forEach(([c]) => (i.checked ? s.add(c) : s.delete(c))); o.docs[t].apartados = todos(t).filter((x) => s.has(x)); guardar(o); }; });
    $$('[data-dcvtodo]', caja).forEach((b) => { b.onclick = () => { const o = nuevo(); const [t, v] = b.dataset.dcvtodo.split('|'); o.docs[t].apartados = v === '1' ? null : []; guardar(o); }; });
    $$('[data-dcvver]', caja).forEach((b) => { b.onclick = () => { dcvAbierto = dcvAbierto === b.dataset.dcvver ? null : b.dataset.dcvver; pintarDocCV(); }; });
    ['#dcvDesc', '#dcvPor'].forEach((s) => { $(s, caja).onchange = () => guardar(nuevo(), 'Guardado.'); });
    ['#dcvEnc', '#dcvPie', '#dcvPub'].forEach((s) => { $(s, caja).onchange = () => guardar(nuevo(), 'Texto guardado. Vuelve a generar los documentos para aplicarlo.'); });
    $$('[data-dcvab]', caja).forEach((b) => { b.onclick = async () => { const e = await window.api.abrirDocCV(b.dataset.dcvab); if (e) aviso(e, { mal: true }); }; });
    $('#dcvGen').onclick = async () => {
      if (generandoCV) return;
      if (Object.keys(UI.tipos).some((t) => op.docs[t].activo !== false && (op.docs[t].word || op.docs[t].pdf) && Array.isArray(op.docs[t].apartados) && !op.docs[t].apartados.length)) { aviso('Hay un documento activo sin ningún apartado marcado.', { mal: true }); return; }
      await guardar(nuevo());
      generandoCV = true; $('#dcvGen').disabled = true; barraCV({ fase: 'Preparando…', i: 0, n: 0 });
      const r = await window.api.generarDocumentosCV();
      generandoCV = false;
      if (r.error) { aviso(r.error, { mal: true }); pintarDocCV(); return; }
      if (r.paquete) P = r.paquete;
      pintarDocCV(); pintarCab();
      aviso(r.aviso || 'Documentos generados.', { mal: !!r.aviso });
    };
  }
  // ---------- v0.20 · Actualizar CVN (editor de FECYT) ----------
  let cvnR = null, cvnTrab = false, cvnSesion = [], cvnAbiertos = new Set(), cvnVigila = null;
  const barra = (p) => { const pc = p.n ? Math.round((p.i / p.n) * 100) : null; return `<div class="dcv-barra ${pc == null ? 'ind' : ''}"><div style="width:${pc == null ? 30 : Math.max(4, pc)}%"></div></div><span>${esc(p.fase)}${pc == null ? '' : ` · ${pc} %`}</span>`; };
  const cvnSel = new Set(); // méritos marcados para subir
  async function pintarCVN() {
    const caja = $('#cvnCaja'); if (!caja || CONSULTA || !window.api.cvn) return;
    const r0 = await window.api.cvn('resultado'); cvnR = r0.r || null;
    const ult = pintarCVN.ultimo || null;
    const R = cvnR || { apartados: [] };
    const aps = R.ultima ? R.apartados.filter((a) => a.pendientes.length) : [];
    const ids = new Set(aps.flatMap((a) => a.pendientes.map((m) => m.id)));
    [...cvnSel].forEach((i) => { if (!ids.has(i)) cvnSel.delete(i); });
    const pend = ids.size;
    const res = ult && ult.resultados ? ult.resultados : null;
    const ok = res ? res.filter((x) => x.ok) : [], mal = res ? res.filter((x) => x.error) : [], aviso2 = res ? res.find((x) => x.aviso) : null;
    const lista = aps.map((a) => {
      const ab = cvnAbiertos.has(a.cod), nSel = a.pendientes.filter((m) => cvnSel.has(m.id)).length;
      return `<div class="cvn-ap"><div class="cvn-apb"><input type="checkbox" data-cvnapck="${esc(a.cod)}" ${nSel === a.pendientes.length ? 'checked' : ''} title="Marcar o quitar todos los de este apartado"><button class="cvn-apn" data-cvnap="${esc(a.cod)}" aria-expanded="${ab}"><span class="cvn-n">${esc(a.nom)}</span><span class="cvn-p si">${a.pendientes.length} no están en el CVN${nSel ? ` · ${nSel} marcados` : ''}</span><span>${ab ? '▴' : '▾'}</span></button></div>
        ${ab ? `<div class="cvn-items">${a.pendientes.map((m) => `<label class="cvn-it"><input type="checkbox" data-cvnck="${m.id}" ${cvnSel.has(m.id) ? 'checked' : ''}><span class="cvn-t">${esc(m.titulo)}${m.anio ? ` <small class="cuenta">(${esc(m.anio)})</small>` : ''}${m.doc ? ` <small class="cuenta">· Doc. ${esc(m.doc)}</small>` : ''}</span><button class="bs mini" data-cvnno="${m.id}" data-cod="${esc(a.cod)}" title="No lo quiero subir: no volver a proponerlo (se puede recuperar abajo)">No subir</button><button class="bs mini" data-cvnya="${m.id}" data-cod="${esc(a.cod)}" title="Ya está en el CVN: no volver a proponerlo (se puede recuperar abajo)">Ya está</button></label>`).join('')}</div>` : ''}</div>`;
    }).join('');
    caja.innerHTML = `<p class="cvn-intro">Analiza todo tu currículum, te muestra los méritos que <b>no están en tu CVN</b> de FECYT y sube los que tú marques: abre su formulario, rellena todos los campos y lo guarda.</p>
      <div class="fil cvn-botones">
        <button class="bs prim grande" id="cvnAnalizar" ${cvnTrab ? 'disabled' : ''}>${R.ultima ? 'Volver a analizar' : 'Analizar mi currículum'}</button>
        ${pend ? `<button class="bs grande sube" id="cvnSubir" ${cvnTrab || !cvnSel.size ? 'disabled' : ''}>Subir los marcados (${cvnSel.size})</button>` : ''}
        ${cvnTrab ? '<button class="bs" id="cvnParar">Parar</button>' : ''}
      </div>
      <p class="cuenta">Se abre la ventana de FECYT del Expediente. Si te lo pide, entra con tu correo y contraseña <b>en esa ventana</b> (solo la primera vez); después sigue solo.</p>
      <div id="cvnProg" class="cvn-prog" role="status"></div>
      ${res ? `<div class="cvn-caja"><h3>Resumen de la última subida</h3>
        <p><b>${ok.length}</b> subidos${mal.length ? ` · <b class="mal">${mal.length}</b> no se han podido subir` : ''}.</p>
        ${aviso2 ? `<p class="mal">${esc(aviso2.aviso)}</p>` : ''}
        ${ok.length ? `<table class="cvn-res">${ok.map((x) => `<tr><td>✓</td><td><b>${esc(x.titulo)}</b><br><small class="cuenta">${esc(x.apartado)} · ${x.rellenados} de ${x.total} campos</small>${x.manual.length ? `<br><small class="cvn-man2">Completar en FECYT: ${x.manual.map((m) => esc(m.e)).join(', ')}</small>` : ''}</td></tr>`).join('')}</table>` : ''}
        ${mal.length ? `<table class="cvn-res">${mal.map((x) => `<tr><td class="mal">✗</td><td><b>${esc(x.titulo)}</b><br><small class="mal">${esc(x.error)}</small></td></tr>`).join('')}</table>` : ''}</div>` : ''}
      ${R.ultima ? `<p class="cvn-cifra"><b>${pend.toLocaleString('es-ES')}</b> méritos de tu currículum no están en el CVN, en ${aps.length} apartados · ${R.sincronizados} subidos desde el Expediente · analizado el ${new Date(R.ultima).toLocaleString('es-ES')}</p>` : ''}
      ${pend ? `<div class="fil cvn-sel"><button class="bs" id="cvnTodos">Marcar todos</button><button class="bs" id="cvnNinguno">Quitar todos</button><button class="bs" id="cvnAbrirTodo">${cvnAbiertos.size ? 'Plegar apartados' : 'Desplegar apartados'}</button><label class="dcv-ck"><input type="checkbox" id="cvnNarr" ${pintarCVN.narr ? 'checked' : ''}> Incluir explicaciones narrativas</label></div>` : ''}
      <div class="cvn-lista">${lista}</div>
      ${(R.descartados || []).length ? `<details class="cvn-det cvn-ocu"><summary>Méritos que no quieres subir (${R.descartados.length})</summary>${R.descartados.map((m) => `<div class="cvn-it"><span class="cvn-t">${esc(m.titulo)}${m.anio ? ` <small class="cuenta">(${esc(m.anio)})</small>` : ''}<br><small class="cuenta">${esc(m.apartado)} · desde el ${new Date(m.fecha).toLocaleDateString('es-ES')}</small></span><button class="bs mini" data-cvnprop="${m.id}">Volver a proponer</button></div>`).join('')}</details>` : ''}
      ${(R.aMano || []).length ? `<details class="cvn-det cvn-ocu"><summary>Marcados como ya en el CVN (${R.aMano.length})</summary>${R.aMano.map((m) => `<div class="cvn-it"><span class="cvn-t">${esc(m.titulo)}${m.anio ? ` <small class="cuenta">(${esc(m.anio)})</small>` : ''}<br><small class="cuenta">${esc(m.apartado)} · desde el ${new Date(m.fecha).toLocaleDateString('es-ES')}</small></span><button class="bs mini" data-cvnprop="${m.id}">Volver a proponer</button></div>`).join('')}</details>` : ''}
      ${R.ultima && R.sinLeer && R.sinLeer.length ? `<details class="cvn-det"><summary>${R.sinLeer.length} apartados no se han podido leer en FECYT (no se sube nada de ellos)</summary><ul>${R.sinLeer.map((x) => `<li>${esc(x.nom)} (${x.n} en el expediente)</li>`).join('')}</ul></details>` : ''}
      <details class="cvn-diag"><summary>Si algún formulario no se rellena bien</summary><p class="cuenta">Con el formulario abierto en la ventana de FECYT, pulsa este botón: guarda su estructura en _datos\\cvn_formulario_diagnostico.json para poder ajustarlo.</p><button class="bs" id="cvnDiag">Guardar estructura del formulario abierto</button></details>`;
    const prog = (p) => { const e = $('#cvnProg'); if (e) e.innerHTML = barra(p); };
    $('#cvnAnalizar').onclick = async () => {
      cvnTrab = true; await pintarCVN(); prog({ fase: 'Abriendo la ventana de FECYT…', i: 0, n: 0 });
      const r = await window.api.cvn('analizar');
      cvnTrab = false;
      if (r.error) aviso(r.error, { mal: true }); else aviso('Análisis terminado. Marca los méritos que quieres subir.');
      await pintarCVN();
    };
    const sb = $('#cvnSubir'); if (sb) sb.onclick = async () => {
      if (!confirm(`Se van a subir y guardar en tu CVN de FECYT ${cvnSel.size} mérito${cvnSel.size === 1 ? '' : 's'}. ¿Seguir?`)) return;
      cvnTrab = true; pintarCVN.ultimo = null; await pintarCVN(); prog({ fase: 'Preparando…', i: 0, n: 0 });
      const r = await window.api.cvn('actualizar', { ids: [...cvnSel], narrativas: !!pintarCVN.narr });
      cvnTrab = false;
      if (r.error) { aviso(r.error, { mal: true }); await pintarCVN(); return; }
      pintarCVN.ultimo = { resultados: r.r.resultados };
      r.r.resultados.forEach((x) => { if (x.ok) cvnSel.delete(x.id); });
      await pintarCVN();
      const n = r.r.resultados.filter((x) => x.ok).length;
      aviso(`${n} mérito${n === 1 ? '' : 's'} subido${n === 1 ? '' : 's'} al CVN.`);
    };
    { const p = $('#cvnParar'); if (p) p.onclick = async () => { await window.api.cvn('detener'); aviso('Se parará al terminar el mérito que está subiendo.'); }; }
    { const e = $('#cvnTodos'); if (e) e.onclick = () => { ids.forEach((i) => cvnSel.add(i)); pintarCVN(); }; }
    { const e = $('#cvnNinguno'); if (e) e.onclick = () => { cvnSel.clear(); pintarCVN(); }; }
    { const e = $('#cvnAbrirTodo'); if (e) e.onclick = () => { if (cvnAbiertos.size) cvnAbiertos.clear(); else aps.forEach((a) => cvnAbiertos.add(a.cod)); pintarCVN(); }; }
    { const e = $('#cvnNarr'); if (e) e.onchange = (ev) => { pintarCVN.narr = ev.target.checked; }; }
    $$('[data-cvnap]', caja).forEach((b) => { b.onclick = () => { const c = b.dataset.cvnap; if (cvnAbiertos.has(c)) cvnAbiertos.delete(c); else cvnAbiertos.add(c); pintarCVN(); }; });
    $$('[data-cvnapck]', caja).forEach((i) => { i.onchange = () => { const a = aps.find((x) => x.cod === i.dataset.cvnapck); a.pendientes.forEach((m) => (i.checked ? cvnSel.add(m.id) : cvnSel.delete(m.id))); pintarCVN(); }; });
    $$('[data-cvnck]', caja).forEach((i) => { i.onchange = () => { const id = +i.dataset.cvnck; if (i.checked) cvnSel.add(id); else cvnSel.delete(id); pintarCVN(); }; });
    $$('[data-cvnya]', caja).forEach((b) => { b.onclick = async (e) => { e.preventDefault(); await window.api.cvn('marcar', { id: +b.dataset.cvnya, cod: b.dataset.cod, tipo: 'ya' }); cvnSel.delete(+b.dataset.cvnya); aviso('Marcado como ya en el CVN. Lo puedes recuperar abajo, en «Marcados como ya en el CVN».'); await pintarCVN(); }; });
    $$('[data-cvnno]', caja).forEach((b) => { b.onclick = async (e) => { e.preventDefault(); await window.api.cvn('marcar', { id: +b.dataset.cvnno, cod: b.dataset.cod, tipo: 'no' }); cvnSel.delete(+b.dataset.cvnno); aviso('No se volverá a proponer. Lo puedes consultar abajo, en «Méritos que no quieres subir».'); await pintarCVN(); }; });
    $$('[data-cvnprop]', caja).forEach((b) => { b.onclick = async () => { await window.api.cvn('marcar', { id: +b.dataset.cvnprop, tipo: 'proponer' }); aviso('Vuelve a la lista de méritos por subir.'); await pintarCVN(); }; });
    $('#cvnDiag').onclick = async () => { const r = await window.api.cvn('estructura'); aviso(r.error || (r.r && r.r.error) || (r.r ? 'Estructura guardada.' : 'No hay ningún formulario abierto en la ventana de FECYT.'), { mal: !!(r.error || !r.r) }); };
  }
  async function rellenarCVN(id) {
    const panel = $('#cvnPanel'); if (!panel) return;
    clearInterval(cvnVigila);
    panel.innerHTML = `<div class="cvn-caja">${barra({ fase: 'Abriendo el formulario en el editor y rellenando…', i: 0, n: 0 })}</div>`;
    const r = await window.api.cvn('rellenar', { id, narrativas: !!pintarCVN.narr });
    if (r.error) { panel.innerHTML = `<div class="cvn-caja mal">${esc(r.error)}</div>`; return; }
    const x = r.r;
    panel.innerHTML = `<div class="cvn-caja"><h3>${esc(x.titulo)}</h3><p>Apartado: ${esc(x.apartado)}. <b>${x.hechos.length} de ${x.total}</b> campos rellenados.</p>
      ${x.manual.length ? `<p><b>Complétalos a mano en el editor</b> (entidades del catálogo, autores o campos que el editor no tiene así):</p><table class="cvn-man">${x.manual.map((m) => `<tr><th>${esc(m.e)}</th><td>${esc(m.v)}</td></tr>`).join('')}</table>` : ''}
      <p>Revisa el formulario en la ventana del editor y pulsa <b>«Guardar»</b> allí. Esta pantalla lo detecta y lo marca como sincronizado.</p>
      <div class="fil"><button class="bs" id="cvnYaGuardado">Ya lo he guardado</button><button class="bs" id="cvnCancelar">No lo voy a subir</button></div><div id="cvnEspera" class="cuenta">Esperando a que lo guardes…</div></div>`;
    const terminar = async (ok) => {
      clearInterval(cvnVigila);
      if (ok) { cvnSesion.push(x.titulo); const rr = await window.api.cvn('marcar', { id }); if (rr.r) cvnR = rr.r; aviso('Mérito subido y marcado como sincronizado.'); }
      pintarCVN();
    };
    $('#cvnYaGuardado').onclick = () => terminar(true);
    $('#cvnCancelar').onclick = () => { clearInterval(cvnVigila); panel.innerHTML = ''; };
    let vueltas = 0;
    cvnVigila = setInterval(async () => {
      if (++vueltas > 300) { clearInterval(cvnVigila); const e = $('#cvnEspera'); if (e) e.textContent = 'Si ya lo has guardado, pulsa «Ya lo he guardado».'; return; }
      const c = await window.api.cvn('comprobar', { id, antes: x.antes });
      if (c.r && c.r.guardado) terminar(true);
    }, 3000);
  }
  if (!CONSULTA && window.api.alProgresoCVN) window.api.alProgresoCVN((p) => { const e = $('#cvnProg'); if (e && cvnTrab) e.innerHTML = barra(p); });
  // Barra de progreso de «Generar documentos»: avanza al componer cada documento y cuando Word termina cada PDF.
  function barraCV(p) {
    const e = $('#dcvProg'); if (!e) return;
    const pc = p.n ? Math.round((p.i / p.n) * 100) : null;
    e.innerHTML = `<div class="dcv-barra ${pc == null ? 'ind' : ''}"><div style="width:${pc == null ? 30 : Math.max(4, pc)}%"></div></div><span>${esc(p.fase)}${pc == null ? '' : ` · ${pc} %`}</span>`;
  }
  if (!CONSULTA && window.api.alProgresoDocCV) window.api.alProgresoDocCV((p) => { if (generandoCV) barraCV(p); });
  // Lo que se puede descargar: en la versión del tribunal, lo publicado; en la aplicación, lo generado (y si el tribunal lo verá).
  function descargables() {
    if (CONSULTA) return (P.descargas || []).map((x) => ({ ...x, vis: true }));
    const op = P.documentosCVOp || {};
    return ((P.documentosCV || {}).archivos || []).map((a) => ({ ...a, vis: !!(op.descargar && op.docs && op.docs[a.tipo] && op.docs[a.tipo].tribunal) })).filter((a) => trabajo || a.vis);
  }
  function verDescargas() { return descargables().length > 0; }
  async function descargarDoc(d) {
    const nombre = d.rel.split('/').pop();
    if (!CONSULTA) { const r = await window.api.descargarDocCV(d.rel); if (r && r.error) aviso(r.error, { mal: true }); else if (r && r.ok) aviso('Documento guardado.'); return; }
    let url = urlDe(d.rel);
    if (window.CIFRADO && window.CIFRADO.archivo) {
      aviso('Preparando la descarga…');
      try { const r = await window.CIFRADO.archivo(d.rel); if (r.grande) { aviso('Este documento es demasiado grande para la web.', { mal: true }); return; } url = r.url || r.blob; } catch (e) { aviso('No se ha podido descargar el documento.', { mal: true }); return; }
    }
    const a = document.createElement('a'); a.href = url; a.download = nombre; document.body.append(a); a.click(); a.remove();
  }
  function htmlDescargas(lista) {
    const grupos = {};
    lista.forEach((d) => { const k = d.nombre; (grupos[k] = grupos[k] || []).push(d); });
    return Object.entries(grupos).map(([g, l]) => `<div class="dcv-g"><h3>${esc(g)}</h3>${l.map((d) => `<button class="dcv-item" data-dcvd="${esc(d.rel)}"><span class="dcv-f ${d.formato}">${d.formato === 'pdf' ? 'PDF' : 'Word'}</span><span class="dcv-n">${d.formato === 'pdf' ? 'PDF, para consultar e imprimir' : 'Word, editable'}</span><small>${tamTxt(d.bytes)}</small>${!CONSULTA && !d.vis ? '<em>No visible al tribunal</em>' : ''}<b>⇩</b></button>`).join('')}</div>`).join('');
  }
  function ligarDescargas(caja) { const l = descargables(); $$('[data-dcvd]', caja).forEach((b) => { b.onclick = () => descargarDoc(l.find((d) => d.rel === b.dataset.dcvd)); }); }
  function abrirDescargas() {
    const l = descargables();
    let m = $('#dcvModal');
    if (!m) { m = document.createElement('div'); m.id = 'dcvModal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); document.body.append(m); }
    m.innerHTML = `<div class="dcv-caja"><header><h2>Descargar el currículum</h2><button class="bs" id="dcvCerrar">Cerrar</button></header>${l.length ? htmlDescargas(l) : '<p class="cuenta">No hay documentos para descargar.</p>'}<p class="cuenta">Word (.docx) para leer o imprimir; PDF para consultar tal cual.</p></div>`;
    m.hidden = false;
    m.onclick = (e) => { if (e.target === m) m.hidden = true; };
    $('#dcvCerrar').onclick = () => { m.hidden = true; };
    ligarDescargas(m);
  }
  function bandaDescargas() {
    const enPor = CONSULTA ? P.descargasPortada !== false : (P.documentosCVOp || {}).enPortada !== false;
    if (!verDescargas() || !enPor) return '';
    return `<section class="dcv-banda"><div><h2>Descargar el currículum</h2><p>CVN completo, CVN resumen y CV institucional de la Universidad de Murcia, en Word y PDF.</p></div><button class="bs prim" id="dcvAbrirBanda">⇩ Descargar CV</button></section>`;
  }
  async function generar(tipo) {
    if (generando) return;
    generando = true;
    $$('[data-g]').forEach((b) => { b.disabled = true; });
    $('#prog').textContent = 'Preparando…';
    const r = await window.api.generar(tipo);
    generando = false;
    $$('[data-g]').forEach((b) => { b.disabled = false; });
    if (r.cancelado) $('#prog').textContent = '';
    else if (r.error) { $('#prog').textContent = ''; aviso(r.error, { mal: true }); }
    else $('#prog').innerHTML = '<b>Listo.</b> ' + r.salida.map(esc).join('<br>');
  }
  // v0.18: el programa ha copiado justificantes al disco del currículum: se vuelven a leer los datos.
  if (!CONSULTA && window.api.alRecargar) window.api.alRecargar(async (t) => { P = await window.api.leer(); pintarCab(); pintarMenu(); marcarActivo(); pintarLista(); aviso(t || 'Justificantes copiados al disco del currículum.', { des: !!t }); });
  if (!CONSULTA) window.api.alProgreso((p) => {
    const e = $('#prog');
    if (e && generando) e.innerHTML = esc(p.fase) + (p.n ? ` (${p.i} de ${p.n})<br><progress max="${p.n}" value="${p.i}"></progress>` : '');
  });
  // Documentos que aún no están en ningún mérito: se ven y se colocan desde aquí.
  const nomLimpio = (a) => a.split('/').pop().replace(/\.pdf$/i, '').replace(/_[0-9a-f]{6}$/i, '').replace(/^[0-9a-f]{6}_/i, '').replace(/_/g, ' ');
  const opcionesAp = () => MENU.flatMap(([, l]) => l || []).filter(([c, , h]) => c && h !== 'h' && c !== '1' && !(P.datos.ocultos || []).includes(c) && !(actual && (actual.cm || actual.c) === c)).map(([c, n]) => `<option value="${esc(c)}">${esc(n)}</option>`).join('');
  function pintarDocs() {
    const caja = $('#meritos');
    // v0.18: los documentos se agrupan por el apartado del que vinieron; pulsar un grupo filtra la lista.
    const grupos = {}; P.datos.sin_merito.forEach((x) => { grupos[x.cod || 'SC'] = (grupos[x.cod || 'SC'] || 0) + 1; });
    const chips = Object.entries(grupos).sort((a, b) => b[1] - a[1]).map(([c, n]) => `<button class="mini ${grupoDocs === c ? 'on' : ''}" data-gd="${esc(c)}" title="${esc(c)}">${esc(c === 'SC' ? 'Sin propuesta' : nombreDe(c))} · ${n}</button>`).join(' ');
    caja.insertAdjacentHTML('beforeend', `<h2 class="fh" id="dsTit"></h2><p class="cuenta">PDF de tu carpeta que aún no están en ningún mérito. Pulsa <b>Ver</b> para abrirlo al lado y <b>Poner en…</b> para colocarlo. Agrupados por el apartado de donde vinieron:</p><div class="ds-grupos">${grupoDocs ? '<button class="mini" data-gd="">Todos ×</button> ' : ''}${chips}</div><input id="dsFiltro" type="search" placeholder="Buscar por nombre de archivo" aria-label="Buscar documentos"><div id="dsLista"></div>`);
    $$('[data-gd]', caja).forEach((b) => { b.onclick = () => { grupoDocs = b.dataset.gd; pintarLista(); }; });
    const f = $('#dsFiltro');
    f.value = filtroDocs;
    f.oninput = () => { filtroDocs = f.value; listaDocs(); };
    listaDocs();
  }
  function listaDocs() {
    const pal = filtroDocs.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/\s+/).filter(Boolean);
    const norm = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const todos = grupoDocs ? P.datos.sin_merito.filter((x) => (x.cod || 'SC') === grupoDocs) : P.datos.sin_merito;
    const res = pal.length ? todos.map((s) => { const n = norm(nomLimpio(s.archivo)); return [s, pal.filter((p) => n.includes(p)).length]; }).filter((x) => x[1]).sort((a, b) => b[1] - a[1]).map((x) => x[0]) : todos;
    $('#dsTit').textContent = grupoDocs ? `Documentos sin colocar · ${grupoDocs === 'SC' ? 'sin propuesta' : nombreDe(grupoDocs)} (${todos.length} de ${P.datos.sin_merito.length})` : `Documentos sin colocar (${todos.length})`;
    const v = res.slice(0, 60);
    $('#dsLista').innerHTML = v.map((s) => `<div class="docsuelto ${suelto === s.archivo ? 'on' : ''}" data-a="${esc(s.archivo)}"><span class="dn">${esc(nomLimpio(s.archivo))}</span><button class="bs rojo" data-vs>Ver</button><select class="bs" data-pon aria-label="Poner en un apartado"><option value="">Poner en…</option>${opcionesAp()}</select></div>`).join('') + (res.length > 60 ? `<p class="cuenta">Se muestran 60 de ${res.length}. Escribe arriba para encontrar el que buscas.</p>` : '') + (!res.length ? '<p class="vacio">No hay ningún documento con esas palabras.</p>' : '');
    $$('.docsuelto').forEach((d) => {
      const a = d.dataset.a;
      $('[data-vs]', d).onclick = () => { sel = null; selSha = null; suelto = a; $$('.merito').forEach((x) => x.classList.remove('on')); $$('.docsuelto').forEach((x) => x.classList.toggle('on', x === d)); pintarVisor(); };
      $('[data-pon]', d).onchange = (e) => { const cod = e.target.value; if (!cod) return; if (suelto === a) suelto = null; op('deSuelto', { archivo: a, cod }, `Colocado en ${nombreDe(cod)}.`); };
    });
  }
  function ligarEnlaces(caja) {
    $$('[data-url]', caja).forEach((a) => {
      a.onclick = (e) => { if (e.target.closest('button') && e.target.closest('button') !== a) return; e.preventDefault(); e.stopPropagation(); window.open(a.dataset.url); };
      if (a.tagName !== 'A') a.onkeydown = (e) => { if (e.key === 'Enter') a.click(); };
    });
  }
  // Pulsar un texto lo vuelve editable; pulsar un enlace lo abre.
  function editarCampo(el, id) {
    const m = buscar(id);
    const f = +el.dataset.f, c = +el.dataset.c, k = el.dataset.k;
    const antes = m.filas[f][c][k];
    el.textContent = antes;
    el.classList.add('editando');
    el.contentEditable = 'plaintext-only';
    el.spellcheck = false;
    el.focus();
    getSelection().selectAllChildren(el);
    let hecho = false;
    const fin = (guardar) => {
      if (hecho) return; hecho = true;
      const v = el.textContent.trim();
      if (!guardar || v === antes) { pintarLista(); return; }
      op('editar', { id, f, c, k, v }, 'Guardado.');
    };
    el.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); el.blur(); } if (ev.key === 'Escape') fin(false); };
    el.onblur = () => fin(true);
  }
  // Las notas internas se editan igual que un campo: Enter guarda, Escape cancela; dejarla vacía la borra.
  function editarNota(el, id) {
    const k = +el.dataset.nk, antes = (buscar(id).notas || [])[k] || '';
    el.textContent = antes;
    el.classList.add('editando');
    el.contentEditable = 'plaintext-only';
    el.spellcheck = false;
    el.focus();
    getSelection().selectAllChildren(el);
    let hecho = false;
    const fin = (guardar) => {
      if (hecho) return; hecho = true;
      const v = el.textContent.trim();
      if (!guardar || v === antes) { pintarLista(); return; }
      op('notaEditar', { id, k, v }, v ? 'Nota guardada.' : 'Nota borrada.');
    };
    el.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); el.blur(); } if (ev.key === 'Escape') fin(false); };
    el.onblur = () => fin(true);
  }
  function ligarEdicion(e, id) {
    $$('.ed', e).forEach((c) => { c.onclick = (ev) => { if (ev.target.closest('a') || c.isContentEditable) return; ev.stopPropagation(); editarCampo(c, id); }; });
  }
  // En la versión del tribunal (HTML, web, programa de consulta) el PDF se abre en una ventana emergente.
  function abrirVentana(rel, titulo) {
    let w = null;
    try { w = window.open('', 'justificante', 'popup,width=1100,height=900'); } catch (x) { w = null; }
    if (!w) return false;
    try { w.document.title = titulo || 'Justificante'; w.document.body.innerHTML = '<p style="font:16px sans-serif;padding:24px;color:#002028">Abriendo el documento…</p>'; } catch (x) { /* otra ventana */ }
    if (!window.CIFRADO) { w.location.href = urlDe(rel); w.focus(); return true; }
    window.CIFRADO.pdf(rel).then((r) => {
      if (r.url) w.location.href = r.url;
      else if (r.grande) w.document.body.innerHTML = '<p style="font:16px sans-serif;padding:24px">Este documento es demasiado extenso para la versión web. Está en el expediente entregado.</p>';
      else w.location.href = r.blob + '#toolbar=0&navpanes=0&view=FitH';
      w.focus();
    }).catch(() => { try { w.document.body.innerHTML = '<p style="font:16px sans-serif;padding:24px">No se ha podido abrir el documento.</p>'; } catch (x) { /* cerrada */ } });
    return true;
  }
  function verPdf(e, id, sha) {
    if (!pdfsVisibles()) return;
    if (CONSULTA) {
      const m = buscar(id), p = m && m.pdfs.find((x) => x.sha === sha);
      if (p && abrirVentana(p.archivo, m.t)) { $$('.merito').forEach((x) => x.classList.toggle('on', x === e)); return; }
    }
    suelto = null; $$('.docsuelto').forEach((x) => x.classList.remove('on'));
    sel = id; selSha = sha;
    $$('.merito').forEach((x) => x.classList.toggle('on', x === e));
    $$('.chip').forEach((c) => { const v = $('[data-ver]', c); c.classList.toggle('on', !!v && +c.closest('.merito').dataset.id === id && v.dataset.ver === sha); });
    pintarVisor();
  }
  function ligarMerito(e) {
    const id = +e.dataset.id;
    $$('[data-ver]', e).forEach((b) => { b.onclick = (ev) => { ev.stopPropagation(); verPdf(e, id, b.dataset.ver); }; });
    if (!trabajo) {
      // En la vista del tribunal, pulsar el mérito abre su justificante.
      const pr = pdfsVisibles() && buscar(id).pdfs.find((p) => p.nivel === 'alta');
      if (pr) { e.classList.add('abrible'); e.onclick = (ev) => { if (!ev.target.closest('a,button')) verPdf(e, id, pr.sha); }; }
      return;
    }
    ligarEdicion(e, id);
    $$('[data-nk]', e).forEach((s) => { s.onclick = (ev) => { if (s.isContentEditable) return; ev.stopPropagation(); editarNota(s, id); }; });
    $$('[data-nbor]', e).forEach((b) => { b.onclick = (ev) => { ev.stopPropagation(); op('notaBorrar', { id, k: +b.dataset.nbor }, 'Nota borrada.'); }; });
    const bNo = $('[data-nnota]', e); if (bNo) bNo.onclick = async () => { const r = await op('notaNueva', { id }, 'Nota añadida.'); if (r && r.nota != null) { const s = $(`.merito[data-id="${id}"] [data-nk="${r.nota}"]`); if (s) s.click(); } };
    $$('[data-mf]', e).forEach((b) => { b.onclick = () => op('moverFila', { id, f: +b.dataset.mf, direccion: +b.dataset.dir }, 'Fila movida.'); });
    const duplicar = $('[data-duplicar]', e); if (duplicar) duplicar.onclick = async () => { const r = await op('duplicar', { id }, 'Copia creada sin PDF, oculta al tribunal hasta que la revises.'); if (r) { const c = $(`.merito[data-id="${r.id}"]`); if (c) c.scrollIntoView({ block: 'center' }); } };
    $$('[data-xf]', e).forEach((b) => { b.onclick = () => op('quitarFila', { id, f: +b.dataset.xf }, 'Fila quitada.'); });
    // En una opción del menú se sube o baja respecto a lo que se ve; la posición se guarda dentro del apartado del CVN.
    const mov = (d) => {
      const m = buscar(id), todo = P.datos.meritos.filter((x) => x.cod === m.cod && (trabajo || publico(x)));
      const l = m.vista ? todo.filter((x) => x.vista === m.vista) : todo.filter((x) => !x.vista);
      const k = l.findIndex((x) => x.id === id) + d;
      if (k >= 0 && k < l.length) op('mover', { id, cod: m.cod, pos: todo.indexOf(l[k]) }, 'Entrada movida. Los números se han actualizado.');
    };
    const bS = $('[data-sube]', e); if (bS) bS.onclick = () => mov(-1);
    const bB = $('[data-baja]', e); if (bB) bB.onclick = () => mov(1);
    const bFi = $('[data-fila]', e); if (bFi) bFi.onclick = async () => { const r = await op('nuevaFila', { id }, 'Fila añadida.'); if (r) { const c = $(`.merito[data-id="${id}"] .val[data-f="${r.fila}"]`); if (c) c.click(); } };
    const bV = $('[data-verif]', e); if (bV) bV.onclick = () => op('verificar', { id }, 'Ficha revisada. Su visibilidad no ha cambiado; usa Mostrar al tribunal si quieres hacerla visible.');
    const bP = $('[data-priv]', e); if (bP) bP.onclick = () => op('privado', { id }, buscar(id).privado ? 'Visible para el tribunal.' : 'Oculto al tribunal.');
    $$('[data-ok]', e).forEach((b) => { b.onclick = () => op('aceptar', { id, sha: b.dataset.ok }, 'PDF confirmado y colocado en su carpeta.'); });
    $$('[data-qui]', e).forEach((b) => { b.onclick = () => { if (sel === id && selSha === b.dataset.qui) { sel = null; selSha = null; } op('quitarPdf', { id, sha: b.dataset.qui }, 'PDF quitado. Sigue guardado en la carpeta de revisar.'); }; });
    $$('[data-cam]', e).forEach((b) => { b.onclick = async () => { const r = await op('elegirPdf', { id, sustituir: b.dataset.cam }, 'PDF cambiado.'); if (r) { sel = id; selSha = r.sha; pintarLista(); pintarVisor(); } }; });
    const bj = $('[data-busj]', e);
    if (bj) bj.onclick = async (ev) => {
      ev.stopPropagation();
      const viejo = $('.bjp', e); if (viejo) { viejo.remove(); return; }
      bj.textContent = 'Buscando…';
      const r = await window.api.buscarJust(id);
      bj.textContent = 'Buscar justificante';
      const caja = document.createElement('div'); caja.className = 'bjp';
      caja.innerHTML = r.error ? `<p>${esc(r.error)}</p>` : !r.lista.length ? `<p>No he encontrado documentos parecidos${r.disco ? '' : ' (el disco de origen no está conectado)'}. Puedes añadirlo con «+ Añadir PDF».</p>`
        : `<p class="bjt">Documentos que más se parecen a este mérito${r.disco ? '' : ' (el disco no está conectado: solo «Sin clasificar»)'}:</p>${r.lista.map((x, k) => `<div class="bjf"><span class="bjn" style="--n:${x.nota}%">${x.nota}</span><div class="bjd"><b>${esc(x.nombre)}</b><small>${esc(x.carpeta)}${x.imagen ? ' · imagen: se convertirá a PDF' : ''}</small></div><button class="bs" data-bjv="${k}">Ver</button><button class="bs prim" data-bju="${k}">Usar este</button></div>`).join('')}`;
      $('.tx', e).append(caja);
      $$('[data-bjv]', caja).forEach((b) => { b.onclick = (x) => { x.stopPropagation(); const d = r.lista[+b.dataset.bjv]; verNuevo = d.origen === 'suelto' ? d.archivo : d.ruta; verLibre = true; pintarVisor(); }; });
      $$('[data-bju]', caja).forEach((b) => { b.onclick = async (x) => {
        x.stopPropagation();
        const d = r.lista[+b.dataset.bju];
        verLibre = false; verNuevo = null;
        const it = d.origen === 'suelto' ? { origen: 'suelto', archivo: d.archivo, id } : { origen: 'disco', ruta: d.ruta, pista: d.carpeta + '/' + d.nombre, id };
        await op('colocarLista', { lista: [it] }, 'Justificante añadido.');
      }; });
    };
    const an = $('[data-ana]', e);
    if (an) an.onclick = async () => { const r = await op('elegirPdf', { id }, 'PDF añadido.'); if (r) { sel = id; selSha = r.sha; pintarLista(); pintarVisor(); } };
    const mv = $('[data-mov]', e);
    if (mv) mv.onchange = async () => {
      if (!mv.value) return;
      if (buscar(id).nota) await window.api.operar('convertirNota', { id });
      op('mover', { id, cod: mv.value, sinVista: !String(mv.value).startsWith('v:') }, `Movido a ${nombreDe(mv.value)}.`);
    };
    const db = $('[data-del]', e);
    if (db) db.onclick = () => confirmarEliminacion(id);
    const bu = $('[data-busca]', e);
    if (bu) bu.onclick = () => {
      const t = buscar(id).t.replace(URLRE, ' ');
      const pal = (t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[A-Za-z]{4,}/g) || []).filter((w) => !/^(entidad|organizadora|categoria|objetivo|durante|campeonato|equipo)$/i.test(w)).slice(0, 4);
      filtroDocs = pal.join(' ');
      const f = $('#dsFiltro');
      if (f) { f.value = filtroDocs; listaDocs(); $('#dsTit').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    };
  }
  // ---------- PDF al lado ----------
  // En la versión web cifrada, el PDF se descifra en el navegador y se muestra sin botones de descarga.
  const avisoMarco = (t) => `<div style="font:16px/1.5 'IBM Plex Sans','Segoe UI',sans-serif;color:#002028;padding:28px">${t}</div>`;
  function ponerPdf(rel) {
    const marco = $('#vMarco');
    if (!window.CIFRADO) { marco.removeAttribute('srcdoc'); marco.src = urlDe(rel) + '#navpanes=0&view=FitH'; return; }
    marco.removeAttribute('src');
    marco.srcdoc = avisoMarco('Abriendo el documento…');
    window.CIFRADO.pdf(rel).then((r) => {
      if ($('#visor').dataset.u !== rel) return;
      if (r.url) { marco.srcdoc = avisoMarco(`Este documento es muy extenso y se consulta en su repositorio oficial.<br><br><a href="${esc(r.url)}" target="_blank" rel="noopener" style="color:#e03b23;font-weight:500">Abrir el documento</a>`); return; }
      if (r.grande) { marco.srcdoc = avisoMarco('Este documento es demasiado extenso para la versión web. Está disponible en el expediente entregado.'); return; }
      marco.removeAttribute('srcdoc');
      marco.src = r.blob + '#toolbar=0&navpanes=0&view=FitH';
    }).catch(() => { if ($('#visor').dataset.u === rel) marco.srcdoc = avisoMarco('No se ha podido abrir el documento. Comprueba la conexión y vuelve a intentarlo.'); });
  }
  let verLibre = false;
  function cerrarPdf() { verLibre = false; verNuevo = null; sel = null; selSha = null; suelto = null; $$('.docsuelto').forEach((x) => x.classList.remove('on')); $$('.merito').forEach((x) => x.classList.remove('on')); pintarVisor(); }
  function pintarVisor() {
    const m = sel && buscar(sel);
    const p = m && m.pdfs.find((x) => x.sha === selSha);
    const v = $('#visor');
    if (!p && verNuevo && actual && (actual.nuevos || actual.clasif || verLibre)) {
      $('#vTit').textContent = verNuevo.split('/').pop();
      if (v.dataset.u !== verNuevo) { v.dataset.u = verNuevo; ponerPdf(verNuevo); }
      v.hidden = false; $('#columnas').classList.add('conpdf');
      return;
    }
    if (!p && suelto && P.datos.sin_merito.some((x) => x.archivo === suelto)) {
      $('#vTit').textContent = nomLimpio(suelto);
      if (v.dataset.u !== suelto) { v.dataset.u = suelto; ponerPdf(suelto); }
      v.hidden = false; $('#columnas').classList.add('conpdf');
      return;
    }
    if (!p) {
      v.hidden = true; $('#columnas').classList.remove('conpdf');
      $('#vMarco').removeAttribute('src'); $('#vMarco').removeAttribute('srcdoc'); v.dataset.u = '';
      return;
    }
    $('#vTit').textContent = `${m.cod === 'SC' ? 'Sin clasificar' : `${m.n && !APD(m.cod).sinNum && !m.vista ? `Nº ${m.n} · ` : ''}${nombreDe(m.vista ? 'v:' + m.vista : m.cod)}`}${p.nivel !== 'alta' ? ' · sin confirmar' : ''}`;
    $('#vTit').title = $('#vTit').textContent;
    if (v.dataset.u !== p.archivo) { v.dataset.u = p.archivo; ponerPdf(p.archivo); }
    v.hidden = false; $('#columnas').classList.add('conpdf');
  }
  // ---------- Editor del menú ----------
  function guardarMenu() { if (!CONSULTA) window.api.guardarMenu(MENU); }
  function cambioMenu(fn) { pilaMenu.push(JSON.stringify(MENU)); fn(); guardarMenu(); pintarMenu(); pintarEditor(); }
  function salirEditor() { if (editando) { editando = false; pintarEditor(); } }
  function pintarEditor() {
    $('#vista').hidden = editando;
    $('#editor').hidden = !editando;
    $('#bEd').textContent = editando ? 'Terminar' : 'Editar menú';
    if (!editando) return;
    const b = MENU[abiertoB] ? abiertoB : 0;
    const l = MENU[b] ? MENU[b][1] : null;
    $('#editor').innerHTML = `<div class="edtop"><div><h1>Editar menú</h1><p class="edaviso">Cambia cómo se ve el menú. Las carpetas y los PDF no cambian.</p></div><div class="fil"><button class="bs" id="eDes" ${pilaMenu.length ? '' : 'disabled'}>Deshacer</button><button class="bs" id="eIni">Volver al menú inicial</button></div></div>
      <div class="edcols"><section><h2>Botones de la barra</h2>
      ${MENU.map(([t, o], i) => `<div class="fila ${i === b ? 'on' : ''}"><input aria-label="Nombre del botón" value="${esc(t)}" data-nb="${i}"><button class="mini" data-ab="${i}">Opciones (${o ? o.length : 0})</button><button class="mini" data-sb="${i}" aria-label="A la izquierda">←</button><button class="mini" data-bb="${i}" aria-label="A la derecha">→</button><button class="mini mal" data-xb="${i}">Quitar</button></div>`).join('')}
      <button class="add" id="aB">Añadir botón</button></section>
      <section><h2>Opciones de «${esc(MENU[b] ? MENU[b][0] : '')}»</h2>
      ${(l || []).map(([, n, h], k) => `<div class="fila ${h ? 'estit' : ''}"><input aria-label="Nombre de la opción" value="${esc(n)}" data-on="${k}"><button class="mini" data-so="${k}" aria-label="Subir">↑</button><button class="mini" data-bo="${k}" aria-label="Bajar">↓</button><button class="mini mal" data-xo="${k}">Quitar</button></div>`).join('') || '<p class="vacio">Este botón no tiene desplegable.</p>'}
      <button class="add" id="aO">Añadir opción</button></section></div>`;
    const on = (s, fn) => $$(s, $('#editor')).forEach((x) => { x.onclick = () => fn(x); });
    on('[data-ab]', (x) => { abiertoB = +x.dataset.ab; pintarEditor(); });
    on('[data-xb]', (x) => cambioMenu(() => { MENU.splice(+x.dataset.xb, 1); abiertoB = Math.min(abiertoB, MENU.length - 1); }));
    on('[data-sb]', (x) => { const i = +x.dataset.sb; if (i > 0) cambioMenu(() => { [MENU[i - 1], MENU[i]] = [MENU[i], MENU[i - 1]]; if (abiertoB === i) abiertoB = i - 1; }); });
    on('[data-bb]', (x) => { const i = +x.dataset.bb; if (i < MENU.length - 1) cambioMenu(() => { [MENU[i + 1], MENU[i]] = [MENU[i], MENU[i + 1]]; if (abiertoB === i) abiertoB = i + 1; }); });
    on('[data-xo]', (x) => cambioMenu(() => MENU[b][1].splice(+x.dataset.xo, 1)));
    on('[data-so]', (x) => { const k = +x.dataset.so; if (k > 0) cambioMenu(() => { const o = MENU[b][1]; [o[k - 1], o[k]] = [o[k], o[k - 1]]; }); });
    on('[data-bo]', (x) => { const k = +x.dataset.bo; if (k < l.length - 1) cambioMenu(() => { const o = MENU[b][1]; [o[k + 1], o[k]] = [o[k], o[k + 1]]; }); });
    $('#aB').onclick = () => cambioMenu(() => { MENU.push(['Nuevo botón', []]); abiertoB = MENU.length - 1; });
    $('#aO').onclick = () => cambioMenu(() => { if (!MENU[b][1]) MENU[b][1] = []; MENU[b][1].push([`X.${Date.now().toString(36)}`, 'Nuevo apartado']); });
    $('#eDes').onclick = () => { if (pilaMenu.length) { MENU = JSON.parse(pilaMenu.pop()); guardarMenu(); pintarMenu(); pintarEditor(); } };
    $('#eIni').onclick = () => cambioMenu(() => { MENU = copia(INICIAL); abiertoB = 3; });
    const texto = (s, fn) => $$(s, $('#editor')).forEach((x) => {
      x.onchange = () => { pilaMenu.push(JSON.stringify(MENU)); fn(x); guardarMenu(); pintarMenu(); const d = $('#eDes'); if (d) d.disabled = false; };
      x.onkeydown = (e) => { if (e.key === 'Enter') x.blur(); };
    });
    texto('[data-nb]', (x) => { const i = +x.dataset.nb; MENU[i][0] = x.value.trim() || MENU[i][0]; x.value = MENU[i][0]; });
    texto('[data-on]', (x) => { const o = MENU[b][1][+x.dataset.on]; o[1] = x.value.trim() || o[1]; x.value = o[1]; });
  }
  // ---------- Controles ----------
  function cambiarVista(t) {
    trabajo = t;
    editando = false; pintarEditor();
    cerrarPdf();
    document.body.classList.toggle('tribunal', !trabajo);
    pintarCab(); pintarMenu();
    // Si el apartado no existe en esta vista, se vuelve al inicio.
    if (!trabajo && actual && actual.vista !== 'declaracion' && !actual.ficha && !actual.inicio && !(actual.vista ? entradasMenu(actual.cm) : entradas(actual.c)).length) actual = null;
    if (!actual) irInicio(); else { const it = items.find((x) => x.firstElementChild.textContent === actual.bloque || $(`[data-c="${actual.c}"]`, x)); if (it) it.classList.add('activo'); pintarLista(); }
  }
  function irInicio() { elegir(items[0] && items[0].firstElementChild.textContent === 'Inicio' ? items[0] : null, '', 'Inicio'); }
  $('#mT').onclick = () => cambiarVista(true);
  $('#mV').onclick = () => cambiarVista(false);
  $('#vCerrar').onclick = cerrarPdf;
  $('#bDes').onclick = deshacer;
  $('#bEd').onclick = () => { editando = !editando; pintarEditor(); };
  $('#bNu').onclick = irNuevos;
  $('#avAct').onclick = irNuevos;
  $('#avLuego').onclick = () => { avisoCerrado = true; pintarAvisoNuevos(); };
  // Si dejas un PDF en la carpeta con el programa abierto, también avisa al volver a él.
  if (!CONSULTA) window.addEventListener('focus', async () => {
    const l = await window.api.nuevos();
    if (l.filter((x) => x.esPdf).length > pdfsNuevos().length) avisoCerrado = false;
    P.nuevos = l;
    pintarAvisoNuevos();
  });
  $('#bSC').onclick = () => { salirEditor(); elegir(null, 'SC', 'Sin clasificar'); };
  $('#bPV').onclick = () => { salirEditor(); elegir(null, 'PV', 'Por verificar'); $('#sel1').textContent = 'Clasificados automáticamente: revisa cada uno y pulsa «Marcar como revisado»'; };
  if (!CONSULTA) window.__clas = () => clas;
  document.addEventListener('click', cerrar);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cerrar();
    if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !document.activeElement.isContentEditable && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); deshacer(); }
  });
  pintarCab(); pintarMenu(); pintarEditor();
  irInicio();
  window.__listo = true;
})();
