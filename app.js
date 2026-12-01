/* Organizador · app. Tramos 1 y 2: tareas, detalle, avisos, repetición, subtareas, categorías y calendario.
   Lógica pura en logic.js (probada en Node). */
'use strict';
(function () {
  const VERSION_APP = '0.5.2';

  /* ---------- Datos: IndexedDB ---------- */
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((ok, mal) => {
      const r = indexedDB.open('organizador', 3);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('tareas')) {
          const s = d.createObjectStore('tareas', { keyPath: 'id' });
          s.createIndex('categoria', 'categoria'); s.createIndex('fecha', 'fecha'); s.createIndex('estado', 'estado');
        }
        if (!d.objectStoreNames.contains('ajustes')) d.createObjectStore('ajustes', { keyPath: 'clave' });
        if (!d.objectStoreNames.contains('categorias')) d.createObjectStore('categorias', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('habitos')) d.createObjectStore('habitos', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('marcas')) {
          const m = d.createObjectStore('marcas', { keyPath: ['habito', 'fecha'] });
          m.createIndex('habito', 'habito'); m.createIndex('fecha', 'fecha');
        }
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => mal(r.error);
    });
    return dbp;
  }
  async function tx(stores, modo, fn) {
    const d = await db();
    return new Promise((ok, mal) => {
      const t = d.transaction(stores, modo);
      let res;
      Promise.resolve(fn(t)).then((v) => { res = v; });
      t.oncomplete = () => ok(res);
      t.onerror = () => mal(t.error);
      t.onabort = () => mal(t.error);
    });
  }
  const pedir = (req) => new Promise((ok, mal) => { req.onsuccess = () => ok(req.result); req.onerror = () => mal(req.error); });
  const Datos = {
    todas: () => tx('tareas', 'readonly', (t) => pedir(t.objectStore('tareas').getAll())),
    guardar: (...ts) => tx('tareas', 'readwrite', (t) => Promise.all(ts.map((x) => pedir(t.objectStore('tareas').put(x))))),
    borrar: (...ids) => tx('tareas', 'readwrite', (t) => Promise.all(ids.map((id) => pedir(t.objectStore('tareas').delete(id))))),
    categorias: () => tx('categorias', 'readonly', (t) => pedir(t.objectStore('categorias').getAll())),
    guardarCategorias: (cs, borrar) => tx(['categorias', 'tareas'], 'readwrite', async (t) => {
      const sc = t.objectStore('categorias');
      await Promise.all(cs.map((c) => pedir(sc.put(c))));
      if (borrar && borrar.length) {
        await Promise.all(borrar.map((b) => pedir(sc.delete(b.id))));
        const st = t.objectStore('tareas');
        const todas = await pedir(st.getAll());
        await Promise.all(todas.filter((x) => borrar.some((b) => b.id === x.categoria)).map((x) => pedir(st.put(Object.assign(x, { categoria: 'personal', modificada: new Date().toISOString() })))));
      }
    }),
    habitos: () => tx('habitos', 'readonly', (t) => pedir(t.objectStore('habitos').getAll())),
    guardarHabito: (h) => tx('habitos', 'readwrite', (t) => pedir(t.objectStore('habitos').put(h))),
    borrarHabito: (id) => tx(['habitos', 'marcas'], 'readwrite', async (t) => {
      await pedir(t.objectStore('habitos').delete(id));
      const sm = t.objectStore('marcas');
      const ks = await pedir(sm.index('habito').getAllKeys(id));
      await Promise.all(ks.map((k) => pedir(sm.delete(k))));
    }),
    marcas: () => tx('marcas', 'readonly', (t) => pedir(t.objectStore('marcas').getAll())),
    guardarMarca: (m) => tx('marcas', 'readwrite', (t) => pedir(t.objectStore('marcas').put(m))),
    borrarMarca: (habito, fecha) => tx('marcas', 'readwrite', (t) => pedir(t.objectStore('marcas').delete([habito, fecha]))),
    ajuste: (clave) => tx('ajustes', 'readonly', (t) => pedir(t.objectStore('ajustes').get(clave))).then((r) => (r ? r.valor : undefined)),
    fijarAjuste: (clave, valor) => tx('ajustes', 'readwrite', (t) => pedir(t.objectStore('ajustes').put({ clave, valor }))),
  };

  // Versiones «crudas» (sin sello ni aviso de cambio): para cargar la copia común y las categorías de fábrica
  const Crudo = Object.assign({}, Datos);
  // Cada cambio lleva la hora en que se hizo (para juntar entre aparatos: gana el más reciente),
  // los borrados dejan su marca y todo deja la copia pendiente de juntar.
  const sellar = (x, campo) => Object.assign(x, { [campo]: new Date().toISOString() });
  function anotarBorrado(clave) { E.borrados[clave] = new Date().toISOString(); Crudo.fijarAjuste('borrados', E.borrados).catch(() => {}); }
  function quitarBorrado(clave) { if (E.borrados[clave]) { delete E.borrados[clave]; Crudo.fijarAjuste('borrados', E.borrados).catch(() => {}); } }
  Datos.guardar = (...ts) => { ts.forEach((t) => { sellar(t, 'modificada'); quitarBorrado('t|' + t.id); }); return Crudo.guardar(...ts).then((r) => { marcarCambio(); return r; }); };
  Datos.borrar = (...ids) => { ids.forEach((id) => anotarBorrado('t|' + id)); return Crudo.borrar(...ids).then((r) => { marcarCambio(); return r; }); };
  Datos.guardarCategorias = (cs, borrar) => {
    const antes = {}; E.cats.forEach((c) => { antes[c.id] = JSON.stringify(Object.assign({}, c, { modificada: '' })); });
    cs.forEach((c) => { if (antes[c.id] !== JSON.stringify(Object.assign({}, c, { modificada: '' }))) { sellar(c, 'modificada'); quitarBorrado('c|' + c.id); } });
    (borrar || []).forEach((b) => anotarBorrado('c|' + b.id));
    // (las tareas que pasan a Personal ya salen con su hora de cambio de guardarCategorias)
    return Crudo.guardarCategorias(cs, borrar).then((r) => { marcarCambio(); return r; });
  };
  Datos.guardarHabito = (h) => { sellar(h, 'modificado'); quitarBorrado('h|' + h.id); return Crudo.guardarHabito(h).then((r) => { marcarCambio(); return r; }); };
  Datos.borrarHabito = (id) => { anotarBorrado('h|' + id); E.marcas.filter((m) => m.habito === id).forEach((m) => anotarBorrado('m|' + id + '|' + m.fecha)); return Crudo.borrarHabito(id).then((r) => { marcarCambio(); return r; }); };
  Datos.guardarMarca = (m) => { sellar(m, 'modificada'); quitarBorrado('m|' + m.habito + '|' + m.fecha); return Crudo.guardarMarca(m).then((r) => { marcarCambio(); return r; }); };
  Datos.borrarMarca = (h, f) => { anotarBorrado('m|' + h + '|' + f); return Crudo.borrarMarca(h, f).then((r) => { marcarCambio(); return r; }); };

  /* ---------- Estado y utilidades ---------- */
  const hoy0 = hoyIso();
  const E = {
    tab: 'tareas', filtro: 'todas', tareas: [], cats: [], plegadas: { hechas: false },
    org: { pendientes: [], hechas: [], fuentes: {}, leida: null, leyendo: false, error: '' },
    horizonte: 15, verLejos: false, borrados: {}, habs: [], marcas: [], habFiltro: 'hoy', res: { vista: 'semana' }, objetivo: Object.assign({}, OBJETIVO_DEF),
    con: { url: '', clave: '', copia: null, pendiente: false, enviando: false, error: '', cal: null, rev: 0, otraVez: false },
    cal: { vista: 'mes', dia: hoy0, y: deIso(hoy0).getFullYear(), m: deIso(hoy0).getMonth() },
  };
  const COLORES = ['fincas', 'asesor', 'ventas', 'servicios', 'casa', 'personal', 'proyectos', 'ocio'];
  const PROTEGIDAS = ['fincas', 'asesor', 'servicios', 'personal']; // reciben Organización / son el destino por defecto
  const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const $ = (sel, el) => (el || document).querySelector(sel);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ahoraIso = () => new Date().toISOString();
  const catsOrden = () => E.cats.slice().sort((a, b) => a.orden - b.orden);
  const catsVisibles = () => catsOrden().filter((c) => !c.oculta);
  function catDe(id) { return E.cats.find((c) => c.id === id) || E.cats.find((c) => c.id === 'personal') || { id: 'personal', nombre: 'Personal', icono: '🙋', color: 'personal' }; }
  const visibles = () => E.tareas.concat(E.org.pendientes, E.org.hechas);
  const hora = (iso) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const cuando = (iso) => { if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return ''; const f = iso.slice(0, 10) === new Date().toISOString().slice(0, 10) || hoyIso(d) === hoyIso() ? '' : d.getDate() + '/' + (d.getMonth() + 1) + ' '; return f + hora(iso); };
  const corto = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t);

  /* ---------- Aviso flotante ---------- */
  let toastT = null;
  function toast(texto, accion) {
    const el = $('#toast');
    el.innerHTML = '<span>' + esc(texto) + '</span>' + (accion ? '<button type="button">' + esc(accion.texto) + '</button>' : '');
    el.className = 'toast show';
    if (accion) el.querySelector('button').onclick = () => { el.className = 'toast'; accion.fn(); };
    clearTimeout(toastT);
    toastT = setTimeout(() => { el.className = 'toast'; }, accion ? 5000 : 2500);
  }

  /* ---------- Línea de estado: Organización y copia ---------- */
  function lineaEstado() {
    if (!E.con.url) return '<button class="sync" type="button" data-ir="ajustes">⚙ Conecta la hoja «Organizador» para ver Asesor, Fincas y AgroServicios</button>';
    const partes = [];
    if (E.org.leyendo) partes.push('Leyendo Organización…');
    else if (E.org.error) partes.push('⚠ Organización: ' + E.org.error);
    else if (E.org.leida) {
      const nombres = { asesor: 'Asesor', fincas: 'Fincas', agro: 'AgroServicios' };
      Object.keys(nombres).forEach((k) => { const f = E.org.fuentes[k]; if (f) partes.push(nombres[k] + ' ' + (f.ok ? (cuando(f.copiada) || '✓') : '⚠')); });
      partes.push('leído ' + hora(E.org.leida));
    }
    const copia = E.con.enviando ? 'juntando…' : E.con.error ? '⚠ ' + E.con.error : E.con.pendiente ? 'cambios por juntar' : E.con.copia ? '☁ al día ' + cuando(E.con.copia) : '';
    if (copia) partes.push(copia);
    return '<button class="sync" type="button" data-ir="leer" aria-label="Volver a leer Organización">↻ ' + esc(partes.join(' · ')) + '</button>';
  }

  /* ---------- Cabecera ---------- */
  function pintarCabecera() {
    const hoy = hoyIso();
    const pend = E.tareas.filter((t) => t.estado !== 'hecha');
    let h = '';
    if (E.tab === 'tareas') {
      const pend = visibles().filter((t) => t.estado !== 'hecha');
      const paraHoy = pend.filter((t) => t.fecha && t.fecha <= hoy).length;
      const atras = pend.filter((t) => t.fecha && t.fecha < hoy).length;
      h = '<div class="top-row"><h1>Organizador</h1><span class="top-btns"><button class="icon-btn" type="button" id="btnBuscar" aria-label="Buscar (tecla /)"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></button><button class="icon-btn" type="button" id="btnAjustes" aria-label="Ajustes y conexión"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg></button><button class="icon-btn" type="button" id="btnCats" aria-label="Editar categorías"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button></span></div>' +
        '<div class="total"><span>Para hoy · ' + esc(textoDiaLargo(hoy)) + '</span><strong>' + paraHoy + '</strong></div>' +
        '<div class="total sub-total"><span>' + (atras ? atras + (atras === 1 ? ' atrasada' : ' atrasadas') + ' · ' : '') + pend.length + ' pendientes en total</span></div>' + lineaEstado();
    } else if (E.tab === 'calendario') {
      const enMes = visibles().filter((t) => t.estado !== 'hecha').filter((t) => t.fecha && t.fecha.slice(0, 7) === E.cal.y + '-' + String(E.cal.m + 1).padStart(2, '0')).length;
      h = '<div class="top-row"><h1>Calendario</h1><button class="icon-btn" type="button" id="btnHoy" aria-label="Ir a hoy">Hoy</button></div>' +
        '<div class="total"><span>Pendientes en ' + MESES_L[E.cal.m] + '</span><strong>' + enMes + '</strong></div>';
    } else if (E.tab === 'habitos') {
      const act = habsActivos().filter((x) => enHoy(x, E.marcas, hoy) || marcaDe(x.id, hoy));
      const hechos = act.filter((x) => { const t = x.frecuencia.tipo; if (t === 'semana' || t === 'mes') { const st = statsHabito(x, E.marcas, hoy); return st.actual && st.actual.cumplido; } return marcaHecha(x, marcaDe(x.id, hoy)) || (marcaDe(x.id, hoy) || {}).estado === 'saltado'; }).length;
      const sem = cumplimientoHabitos(E.habs, E.marcas, lunesDe(hoy), domingoDe(hoy), hoy);
      const rm = rangoPeriodo('mes', hoy);
      const mes = cumplimientoHabitos(E.habs, E.marcas, rm.desde, rm.hasta, hoy);
      h = '<div class="top-row"><h1>Hábitos</h1></div>' +
        '<div class="total"><span>Hoy · ' + esc(textoDiaLargo(hoy)) + '</span><strong>' + (act.length ? hechos + '/' + act.length : '—') + '</strong></div>' +
        '<div class="total sub-total"><span>' + (sem.pct === null && mes.pct === null ? 'Marca tus hábitos para ver cómo vas' : 'Esta semana ' + (sem.pct === null ? '—' : sem.pct + ' %') + ' · este mes ' + (mes.pct === null ? '—' : mes.pct + ' %')) + '</span></div>';
    } else {
      const rt = rachaTareas(porDia(registros()), hoy, E.objetivo);
      const libres = (E.objetivo.libres || []).map((d) => ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'][d - 1]);
      h = '<div class="top-row"><h1>Resumen</h1><button class="icon-btn txt-btn" type="button" id="btnObj">Objetivo</button></div>' +
        '<div class="total"><span>Racha: días seguidos con ' + E.objetivo.dia + ' o más tareas</span><strong>' + (rt.racha ? '🔥 ' : '') + rt.racha + '</strong></div>' +
        '<div class="total sub-total"><span>Mejor racha: ' + rt.mejor + (rt.mejor === 1 ? ' día' : ' días') + (libres.length ? ' · ' + libres.join(' y ') + (libres.length === 1 ? ' libre' : ' libres') : '') + (E.objetivo.vacaciones && E.objetivo.vacaciones.hasta >= hoy ? ' · vacaciones' : '') + '</span></div>';
    }
    $('#top').innerHTML = h;
  }

  /* ---------- Fila de tarea ---------- */
  function filaOrgHecha(t) {
    const c = catDe(t.categoria);
    const o = ORIGENES[t.origen];
    const sub = ['<span class="pill src">✓ cerrada en ' + esc(o.corto) + '</span>'];
    if (t.enPlazo === false) sub.push('<span class="pill late">fuera de plazo</span>');
    sub.push('<span class="pill cat">' + esc(c.icono) + ' ' + esc(c.nombre) + '</span>');
    if (t.detalle) sub.push('<span>' + esc(t.detalle) + '</span>');
    return '<li class="row org done prio-' + t.prioridad.toLowerCase() + ' c-' + c.color + '" data-id="' + esc(t.id) + '">' +
      '<span class="check" role="img" aria-checked="true" aria-label="Hecha en ' + esc(o.nombre) + '"></span>' +
      '<div class="main"><button class="name" type="button" data-acc="abrir">' + esc(t.titulo) + '</button><div class="sub">' + sub.join('') + '</div></div></li>';
  }
  function filaOrg(t, hoy, opts) {
    if (t.estado === 'hecha') return filaOrgHecha(t);
    const c = catDe(t.categoria);
    const o = ORIGENES[t.origen];
    const atrasada = t.fecha && t.fecha < hoy;
    const sub = [];
    if (t.fecha && !(opts && opts.sinFecha && !t.semanal)) { const tx = textoLimiteOrg(t, hoy); sub.push(atrasada ? '<span class="pill late">' + esc(tx) + '</span>' : '<span>' + esc(tx) + '</span>'); }
    if (t.horas) sub.push('<span>' + String(t.horas).replace('.', ',') + ' h</span>');
    sub.push('<span class="pill cat">' + esc(c.icono) + ' ' + esc(c.nombre) + '</span>');
    if (t.detalle) sub.push('<span>' + esc(t.detalle) + '</span>');
    return '<li class="row org prio-' + t.prioridad.toLowerCase() + ' c-' + c.color + (atrasada ? ' late' : '') + '" data-id="' + esc(t.id) + '">' +
      '<div class="main"><button class="name" type="button" data-acc="abrir">' + esc(t.titulo) + '</button><div class="sub">' + sub.join('') + '</div></div>' +
      '<a class="go" href="' + esc(o.url) + '" target="_blank" rel="noopener" aria-label="Abrir en ' + esc(o.nombre) + '">' + esc(o.corto) + ' ↗</a></li>';
  }
  function filaTarea(t, hoy, opts) {
    if (t.org) return filaOrg(t, hoy, opts);
    const c = catDe(t.categoria);
    const hecha = t.estado === 'hecha';
    const atrasada = !hecha && t.fecha && t.fecha < hoy;
    const sub = [];
    if (t.fecha && !hecha && !(opts && opts.sinFecha)) {
      const txt = textoFecha(t.fecha, hoy) + (t.hora ? ' · ' + t.hora : '');
      sub.push(atrasada ? '<span class="pill late">' + esc(txt) + '</span>' : '<span>' + esc(txt) + '</span>');
    } else if (t.hora && !hecha) sub.push('<span>' + esc(t.hora) + '</span>');
    if (t.aviso != null && !hecha) sub.push('<span title="Aviso">🔔 ' + esc(textoAviso(t.aviso, t.hora).replace(' antes', '')) + '</span>');
    if (t.repetir) sub.push('<span title="' + esc(textoRepetir(t.repetir)) + '">🔁</span>');
    if (t.subtareas && t.subtareas.length) sub.push('<span>☑ ' + t.subtareas.filter((s) => s.hecha).length + '/' + t.subtareas.length + '</span>');
    if (t.notas) sub.push('<span title="Tiene notas">📝</span>');
    sub.push('<span class="pill cat">' + esc(c.icono) + ' ' + esc(c.nombre) + '</span>');
    return '<li class="row prio-' + t.prioridad.toLowerCase() + ' c-' + c.color + (hecha ? ' done' : '') + (atrasada ? ' late' : '') + '" data-id="' + esc(t.id) + '">' +
      '<button class="check" type="button" role="checkbox" aria-checked="' + hecha + '" aria-label="' + (hecha ? 'Marcar como pendiente: ' : 'Completar: ') + esc(t.titulo) + '" data-acc="check"></button>' +
      '<div class="main"><button class="name" type="button" data-acc="abrir">' + esc(t.titulo) + '</button><div class="sub">' + sub.join('') + '</div></div>' +
      '<button class="star" type="button" aria-pressed="' + !!t.destacada + '" aria-label="' + (t.destacada ? 'Quitar destacada' : 'Destacar') + '" data-acc="star">' + (t.destacada ? '★' : '☆') + '</button></li>';
  }

  /* ---------- S01 Lista ---------- */
  const ancho = () => window.matchMedia('(min-width: 1024px)').matches;
  function pintarTareas() {
    const hoy = hoyIso();
    const corte = cortarHorizonte(visibles(), hoy, E.verLejos ? 0 : E.horizonte);
    const todas = corte.ver;
    const cont = contadores(todas, hoy, E.cats);
    const filtros = [{ id: 'todas', txt: 'Todas' }, { id: 'hoy', txt: 'Hoy' }].concat(catsVisibles().map((c) => ({ id: c.id, txt: c.icono + ' ' + c.nombre, cls: 'c-' + c.color })));
    let h = '<nav class="chips" aria-label="Filtrar por categoría">' + filtros.map((f) =>
      '<button class="chip ' + (f.cls || '') + '" type="button" aria-pressed="' + (E.filtro === f.id) + '" data-filtro="' + esc(f.id) + '">' + esc(f.txt) + (cont[f.id] ? ' <small>' + cont[f.id] + '</small>' : '') + '</button>').join('') + '</nav>';
    h += '<div class="horiz" role="group" aria-label="Ver tareas de los próximos"><span>Ver</span>' + HORIZONTES.map((x) => '<button type="button" data-horiz="' + x[0] + '" aria-pressed="' + (E.horizonte === x[0]) + '">' + x[1] + '</button>').join('') + '</div>';
    const g = agrupar(todas, hoy, E.filtro);
    let hay = false;
    GRUPOS.forEach((gr) => {
      const lista = g[gr.id];
      if (!lista.length) return;
      hay = true;
      const titulo = gr.id === 'hoy' ? 'Hoy · ' + textoDiaLargo(hoy) : gr.titulo;
      const plegable = gr.id === 'hechas';
      const plegada = plegable && E.plegadas.hechas;
      h += '<h2 class="day' + (gr.id === 'atrasadas' ? ' late' : '') + '">' +
        (plegable ? '<button type="button" class="fold" data-plegar="hechas" aria-expanded="' + !plegada + '">' + titulo + (plegada ? ' ▸' : ' ▾') + '</button>' : esc(titulo)) +
        ' <span>' + lista.length + (gr.id === 'atrasadas' && lista.some((t) => !t.org) ? ' <button type="button" class="mover-todas" data-movertodas="1">Mover…</button>' : '') + '</span></h2>';
      if (!plegada) h += '<ul class="list">' + lista.map((t) => filaTarea(t, hoy)).join('') + '</ul>';
    });
    const lejos = corte.lejos.filter((t) => pasaFiltro(t, E.filtro, hoy));
    if (lejos.length) h += '<button type="button" class="lejos" data-verlejos="1">+ ' + lejos.length + (lejos.length === 1 ? ' tarea' : ' tareas') + ' a partir del ' + esc(deIso(corte.desde).getDate() + ' ' + MESES_L[deIso(corte.desde).getMonth()].slice(0, 3)) + ' · Ver</button>';
    else if (E.verLejos && E.horizonte) h += '<button type="button" class="lejos" data-verlejos="0">Ocultar las de más de ' + esc((HORIZONTES.find((x) => x[0] === E.horizonte) || [0, ''])[1]) + '</button>';
    if (!hay && lejos.length) hay = true;
    if (!hay) {
      const c = E.cats.find((x) => x.id === E.filtro);
      h += '<div class="empty">' + (todas.length ? 'Nada pendiente' + (c ? ' en ' + esc(c.nombre) : E.filtro === 'hoy' ? ' para hoy' : ' aquí') + '.' : 'Aún no hay tareas.') + '<br>Toca <b>+ Tarea</b> para apuntar algo.</div>';
    }
    if (ancho()) h = '<div class="dos"><div class="col-lista">' + h + '</div><aside class="col-lado" aria-label="Calendario">' + htmlMes(hoy, true) + '</aside></div>';
    $('#view').innerHTML = h;
  }

  /* ---------- S07 Calendario ---------- */
  function puntosDia(dia, hoy) {
    const ts = visibles().filter((t) => t.estado !== 'hecha' && t.fecha === dia);
    if (!ts.length) return '';
    const late = dia < hoy;
    const colores = [];
    ts.forEach((t) => { const c = catDe(t.categoria).color; if (colores.indexOf(c) < 0) colores.push(c); });
    return colores.slice(0, 3).map((c) => '<i class="' + (late ? 'late' : 'c-' + c) + '"></i>').join('');
  }
  function pintarCalendario() {
    const hoy = hoyIso();
    const { vista, dia, y, m } = E.cal;
    let h = '<div class="seg" role="group" aria-label="Vista"><button type="button" data-vista="mes" aria-pressed="' + (vista === 'mes') + '">Mes</button><button type="button" data-vista="semana" aria-pressed="' + (vista === 'semana') + '">Semana</button></div>';
    if (vista === 'mes') {
      h += htmlMes(hoy, false);
    } else {
      const lunes = lunesDe(dia);
      const dom = sumarDias(lunes, 6);
      const tit = deIso(lunes).getDate() + ' ' + MESES_L[deIso(lunes).getMonth()].slice(0, 3) + ' – ' + deIso(dom).getDate() + ' ' + MESES_L[deIso(dom).getMonth()].slice(0, 3);
      h += '<div class="cal cal-week"><div class="cal-head"><button type="button" data-semana="-1" aria-label="Semana anterior">‹</button><span>' + tit + '</span><button type="button" data-semana="1" aria-label="Semana siguiente">›</button></div></div>';
      h += '<div class="semana-dias">';
      for (let i = 0; i < 7; i++) {
        const d = sumarDias(lunes, i);
        const ts = tareasDelDia(visibles(), d);
        h += '<section class="semana-dia"><h2 class="day' + (d === hoy ? ' is-today' : '') + '"><button type="button" class="fold" data-dia="' + d + '" data-irmes="1">' + esc((d === hoy ? 'Hoy · ' : '') + textoDiaLargo(d)) + '</button> <span>' + (ts.length || '') + '</span></h2>';
        h += ts.length ? '<ul class="list">' + ts.map((t) => filaTarea(t, hoy, { sinFecha: true })).join('') + '</ul>' : '<p class="hint week-empty">—</p>';
        h += '</section>';
      }
      h += '</div>';
    }
    $('#view').innerHTML = h;
  }
  /** Mes con puntos y la lista del día elegido. lateral = junto a la lista de Tareas en pantalla ancha. */
  function htmlMes(hoy, lateral) {
    const { dia, y, m } = E.cal;
    let h = '';
    {
      const g = rejillaMes(y, m);
      const mesTxt = y + '-' + String(m + 1).padStart(2, '0');
      h += '<div class="cal"><div class="cal-head"><button type="button" data-mes="-1" aria-label="Mes anterior">‹</button><span>' + MESES_L[m] + ' ' + y + '</span><button type="button" data-mes="1" aria-label="Mes siguiente">›</button></div><div class="cal-grid">' +
        DIAS_CORTOS.map((d) => '<span class="wd">' + d + '</span>').join('') +
        g.map((d) => {
          const n = visibles().filter((t) => t.estado !== 'hecha' && t.fecha === d).length;
          const cls = [d.slice(0, 7) !== mesTxt ? 'out' : '', d === hoy ? 'today' : ''].join(' ').trim();
          return '<button type="button" class="' + cls + '" data-dia="' + d + '" aria-pressed="' + (d === dia) + '" aria-label="' + esc(textoDiaLargo(d) + ' de ' + MESES_L[deIso(d).getMonth()] + ', ' + n + (n === 1 ? ' tarea' : ' tareas')) + '"><span>' + deIso(d).getDate() + '</span><span class="dots">' + puntosDia(d, hoy) + '</span></button>';
        }).join('') + '</div></div>';
      const ts = tareasDelDia(visibles(), dia);
      h += '<h2 class="day">' + esc((dia === hoy ? 'Hoy · ' : '') + textoDiaLargo(dia) + ' de ' + MESES_L[deIso(dia).getMonth()]) + ' <span>' + ts.length + '</span></h2>';
      h += ts.length ? '<ul class="list">' + ts.map((t) => filaTarea(t, hoy, { sinFecha: true })).join('') + '</ul>' : '<div class="empty">Día libre.' + (lateral ? '' : '<br>Toca <b>+ Tarea</b> para apuntar algo este día.') + '</div>';
      if (lateral) h += '<button type="button" class="btn add-dia" data-nueva-dia="' + dia + '">+ Tarea el ' + deIso(dia).getDate() + ' ' + MESES_L[deIso(dia).getMonth()].slice(0, 3) + '</button>';
      const sinFecha = E.tareas.filter((t) => t.estado !== 'hecha' && !t.fecha).length;
      if (sinFecha && !lateral) h += '<p class="hint cal-hint">Hay ' + sinFecha + (sinFecha === 1 ? ' tarea' : ' tareas') + ' sin fecha en la pestaña Tareas.</p>';
    }
    return h;
  }

  function pintarProximamente(texto) { $('#view').innerHTML = '<div class="empty">' + texto + '</div>'; }

  function pintarFab() {
    const fab = $('#fab');
    fab.hidden = !(E.tab === 'tareas' || E.tab === 'calendario' || E.tab === 'habitos') || !!$('#sheetRoot').innerHTML;
    const d = E.cal.dia;
    fab.lastChild.textContent = E.tab === 'habitos' ? 'Hábito' : E.tab === 'calendario' && E.cal.vista === 'mes' ? 'Tarea el ' + deIso(d).getDate() + ' ' + MESES_L[deIso(d).getMonth()].slice(0, 3) : 'Tarea';
  }

  function pintar() {
    document.querySelectorAll('.tab').forEach((b) => { if (b.dataset.tab === E.tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    pintarCabecera();
    if (E.tab === 'tareas') pintarTareas();
    else if (E.tab === 'calendario') pintarCalendario();
    else if (E.tab === 'habitos') pintarHabitos();
    else pintarResumen();
    pintarFab();
  }

  async function recargar() { E.tareas = await Datos.todas(); pintar(); }

  /* ---------- Acciones sobre tareas ---------- */
  function siguienteDe(t) {
    if (!t.repetir || !t.fecha) return null;
    const f = siguienteFecha(t.fecha, t.repetir);
    if (!f) return null;
    const ahora = ahoraIso();
    return Object.assign({}, t, {
      id: nuevoId('ta'), fecha: f, estado: 'pendiente', hecha: null, creada: ahora, modificada: ahora, serie: t.serie || t.id,
      subtareas: (t.subtareas || []).map((s) => ({ id: nuevoId('st'), texto: s.texto, hecha: false })),
    });
  }
  async function completar(id) {
    const t = E.tareas.find((x) => x.id === id);
    if (!t) return;
    const antes = Object.assign({}, t);
    const hecha = t.estado !== 'hecha';
    Object.assign(t, { estado: hecha ? 'hecha' : 'pendiente', hecha: hecha ? hoyIso() : null, modificada: ahoraIso() });
    let sig = null;
    if (hecha && !t.siguienteCreada) { sig = siguienteDe(t); if (sig) t.siguienteCreada = sig.id; }
    await Datos.guardar(...[t].concat(sig ? [sig] : []));
    await recargar();
    if (hecha) {
      toast((sig ? 'Hecha · la siguiente, ' + textoFecha(sig.fecha, hoyIso()) : 'Hecha: ' + corto(t.titulo, 26)), {
        texto: 'Deshacer', fn: async () => { await Datos.guardar(antes); if (sig) await Datos.borrar(sig.id); await recargar(); },
      });
    }
  }
  async function destacar(id) {
    const t = E.tareas.find((x) => x.id === id);
    if (!t) return;
    t.destacada = !t.destacada; t.modificada = ahoraIso();
    await Datos.guardar(t);
    pintar();
  }

  /* ---------- Mover a (posponer rápido, una o varias) ---------- */
  const fechaCorta = (d) => textoDiaLargo(d).split(' ').slice(0, 2).join(' ');
  async function mover(ids, fecha) {
    const ts = ids.map((id) => E.tareas.find((x) => x.id === id)).filter((t) => t && t.estado !== 'hecha');
    if (!ts.length) return;
    const antes = ts.map((t) => Object.assign({}, t));
    const ahora = ahoraIso();
    ts.forEach((t) => { t.fecha = fecha; if (!fecha) t.hora = null; t.modificada = ahora; });
    await Datos.guardar(...ts);
    await recargar();
    const donde = fecha ? textoFecha(fecha, hoyIso()) : 'sin fecha';
    toast((ts.length === 1 ? 'Movida a ' : ts.length + ' tareas movidas a ') + donde, {
      texto: 'Deshacer', fn: async () => { await Datos.guardar(...antes.map((a) => Object.assign(a, { modificada: ahoraIso() }))); await recargar(); },
    });
  }
  function abrirMover(ids) {
    if ($('#mvTit')) return; // la pulsación larga y el menú del sistema llegan juntos
    const ts = ids.map((id) => E.tareas.find((x) => x.id === id)).filter((t) => t && t.estado !== 'hecha');
    if (!ts.length) return;
    const hoy = hoyIso();
    const una = ts.length === 1 ? ts[0] : null;
    const repiten = ts.some((t) => t.repetir);
    const ops = MOVER.map((o) => { const d = moverA(o[0], hoy, una ? una.fecha : null); return { v: o[0], txt: o[1], d }; })
      .filter((o) => !una || o.d !== una.fecha);
    if (navigator.vibrate) navigator.vibrate(20);
    abrirHojaBase('<section class="sheet sheet-mover" role="dialog" aria-modal="true" aria-labelledby="mvTit"><header><h2 id="mvTit">' + (una ? 'Mover tarea' : 'Mover ' + ts.length + ' tareas') + '</h2><button class="x" type="button" aria-label="Cerrar" data-cerrar>✕</button></header>' +
      '<div class="sheet-body"><p class="hint">' + (una ? esc(corto(una.titulo, 60)) + (una.fecha ? ' · ' + esc(textoFecha(una.fecha, hoy)) : '') : 'Las atrasadas que apuntaste aquí. Las de tus apps se mueven en su app.') + '</p>' +
      '<div class="mv-ops">' + ops.map((o) => '<button type="button" class="opt mv" data-mv="' + o.v + '"><b>' + esc(o.txt) + '</b><small>' + esc(o.v === 'mas7' && una && una.fecha > hoy ? textoFecha(o.d, hoy) : fechaCorta(o.d)) + '</small></button>').join('') +
      '<label class="opt mv mv-dia"><b>Elegir día</b><input type="date" id="mvFecha" min="' + hoy + '" value="' + esc(una && una.fecha && una.fecha >= hoy ? una.fecha : sumarDias(hoy, 2)) + '"></label>' +
      (repiten ? '' : '<button type="button" class="opt mv" data-mv="sin"><b>Sin fecha</b><small>quitar día</small></button>') + '</div>' +
      '<p class="hint">Se mantienen la hora, el aviso y la repetición.' + (repiten ? ' Las que se repiten no pueden quedarse sin fecha.' : '') + '</p>' +
      '<div class="actions"><button type="button" class="btn primary" id="mvOk">Mover al día elegido</button></div></div></section>');
    const ir = (fecha) => { cerrarHoja(); mover(ts.map((t) => t.id), fecha); };
    $('.mv-ops').onclick = (e) => { const b = e.target.closest('[data-mv]'); if (!b) return; ir(b.dataset.mv === 'sin' ? null : moverA(b.dataset.mv, hoy, una ? una.fecha : null)); };
    $('#mvOk').onclick = () => { const v = $('#mvFecha').value; if (!v) { toast('Elige un día'); return; } ir(v); };
    setTimeout(() => { const b = $('.mv-ops [data-mv]'); if (b) b.focus(); }, 50);
  }

  /* ---------- Hojas inferiores ---------- */
  let origenFoco = null;
  function abrirHojaBase(html) {
    origenFoco = document.activeElement;
    $('#sheetRoot').innerHTML = '<div class="scrim" data-cerrar></div>' + html;
    $('#sheetRoot').querySelectorAll('[data-cerrar]').forEach((el) => { el.onclick = cerrarHoja; });
    document.addEventListener('keydown', escHoja);
    pintarFab();
  }
  function cerrarHoja() {
    $('#sheetRoot').innerHTML = '';
    document.removeEventListener('keydown', escHoja);
    pintarFab();
    if (origenFoco && document.body.contains(origenFoco)) origenFoco.focus();
  }
  function escHoja(e) { if (e.key === 'Escape') cerrarHoja(); }
  const elegir = (cont, v) => cont.querySelectorAll('[data-v]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(v))));

  /* ---------- S02 / S03 / S04 / S05: tarea ---------- */
  function abrirTarea(id, fechaInicial) {
    const hoy = hoyIso();
    const t = id ? E.tareas.find((x) => x.id === id) : null;
    const filtroCat = E.cats.some((c) => c.id === E.filtro) ? E.filtro : 'personal';
    const f = t ? JSON.parse(JSON.stringify(t)) : {
      titulo: '', categoria: E.tab === 'tareas' ? filtroCat : 'personal',
      fecha: fechaInicial !== undefined ? fechaInicial : (E.tab === 'tareas' && E.filtro === 'hoy' ? hoy : null),
      hora: null, prioridad: 'Media', aviso: null, repetir: null, notas: '', subtareas: [],
    };
    f.subtareas = f.subtareas || [];
    const atajos = [['hoy', 'Hoy'], ['manana', 'Mañana'], ['finde', 'Fin de semana'], ['semana', 'La que viene'], ['elegir', 'Elegir día'], ['sin', 'Sin fecha']];
    const atajoActivo = () => (!f.fecha ? 'sin' : (['hoy', 'manana', 'finde', 'semana'].find((k) => atajo(k, hoy) === f.fecha) || 'elegir'));
    const abiertoMas = !!t || !!(f.aviso != null || f.repetir || f.notas || f.subtareas.length);
    abrirHojaBase(
      '<section class="sheet" role="dialog" aria-modal="true" aria-labelledby="hojaTit">' +
      '<header><h2 id="hojaTit">' + (t ? 'Tarea' : 'Nueva tarea') + '</h2><button class="x" type="button" aria-label="Cerrar" data-cerrar>✕</button></header>' +
      '<form class="sheet-body" id="hojaForm" novalidate>' +
      '<label class="fld" id="fldTit"><span>Tarea</span><input type="text" id="fTit" maxlength="' + MAX_TITULO + '" autocomplete="off" enterkeyhint="done" value="' + esc(f.titulo) + '" placeholder="¿Qué hay que hacer?"><div class="msg" id="fTitMsg" hidden></div></label>' +
      '<fieldset class="fld"><legend>Categoría</legend><div class="chips wrap" id="fCat">' + catsOrden().filter((c) => !c.oculta || c.id === f.categoria).map((c) => '<button type="button" class="chip c-' + c.color + '" data-v="' + esc(c.id) + '" aria-pressed="' + (f.categoria === c.id) + '">' + esc(c.icono + ' ' + c.nombre) + '</button>').join('') + '</div></fieldset>' +
      '<fieldset class="fld"><legend>Cuándo</legend><div class="grid3" id="fCuando">' + atajos.map((a) => '<button type="button" class="opt" data-v="' + a[0] + '" aria-pressed="' + (atajoActivo() === a[0]) + '">' + a[1] + '</button>').join('') + '</div>' +
      '<div class="grid2 fechahora" id="fFH"' + (f.fecha ? '' : ' hidden') + '><label class="fld"><span>Día</span><input type="date" id="fFecha" value="' + esc(f.fecha || '') + '"></label><label class="fld"><span>Hora (opcional)</span><input type="time" id="fHora" value="' + esc(f.hora || '') + '"></label></div></fieldset>' +
      '<fieldset class="fld"><legend>Prioridad</legend><div class="chips wrap" id="fPrio">' + [['Alta', '🔴'], ['Media', '🟠'], ['Baja', '🟢']].map((p) => '<button type="button" class="chip" data-v="' + p[0] + '" aria-pressed="' + (f.prioridad === p[0]) + '">' + p[1] + ' ' + p[0] + '</button>').join('') + '</div></fieldset>' +
      '<details class="more" id="fMas"' + (abiertoMas ? ' open' : '') + '><summary>Aviso, repetir, subtareas y notas</summary>' +
      '<fieldset class="fld" id="fAvisoBox"><legend>Aviso (te avisará Google Calendar)</legend><div class="grid3" id="fAviso"></div><p class="hint" id="fAvisoHint"></p></fieldset>' +
      '<fieldset class="fld" id="fRepBox"><legend>Repetir</legend><div class="seg" id="fRep"><button type="button" data-v="no">No</button><button type="button" data-v="dia">Día</button><button type="button" data-v="semana">Semana</button><button type="button" data-v="mes">Mes</button><button type="button" data-v="año">Año</button></div>' +
      '<div id="fRepMas"></div><p class="hint" id="fRepHint"></p></fieldset>' +
      '<fieldset class="fld"><legend>Subtareas</legend><ul class="list subs" id="fSubs"></ul><div class="add-sub"><input type="text" id="fSubNueva" maxlength="' + MAX_TITULO + '" placeholder="Añadir paso" aria-label="Nueva subtarea" enterkeyhint="enter"><button type="button" class="btn" id="fSubAdd" aria-label="Añadir subtarea">+</button></div></fieldset>' +
      '<label class="fld"><span>Notas</span><textarea id="fNotas" rows="3" maxlength="4000" placeholder="Detalles, teléfonos, dosis…">' + esc(f.notas) + '</textarea></label>' +
      '</details>' +
      '<div class="actions' + (t ? ' two' : '') + '">' + (t ? '<button type="button" class="btn danger" id="fBorrar">Borrar</button>' : '') + '<button type="submit" class="btn primary" id="fGuardar">Guardar</button></div>' +
      '</form></section>');

    const form = $('#hojaForm');
    function pintarAviso() {
      $('#fAvisoBox').hidden = !f.fecha;
      const ops = avisosPara(f.hora);
      if (!ops.some((o) => o[0] === f.aviso)) f.aviso = null;
      $('#fAviso').innerHTML = ops.map((o) => '<button type="button" class="opt" data-v="' + (o[0] === null ? 'null' : o[0]) + '" aria-pressed="' + (f.aviso === o[0]) + '">' + o[1] + '</button>').join('');
      $('#fAvisoHint').textContent = f.hora ? '' : 'Sin hora, la tarea va a Calendar como evento de todo el día.';
    }
    function pintarRep() {
      $('#fRepBox').hidden = !f.fecha;
      const r = f.repetir;
      elegir($('#fRep'), r ? r.cada : 'no');
      let h = '';
      if (r) {
        const ud = { dia: ['día', 'días'], semana: ['semana', 'semanas'], mes: ['mes', 'meses'], año: ['año', 'años'] }[r.cada];
        h += '<div class="rep-n"><span>Cada</span><input type="number" id="fRepN" min="1" max="99" inputmode="numeric" value="' + (r.n || 1) + '" aria-label="Cada cuántos"><span>' + ((r.n || 1) === 1 ? ud[0] : ud[1]) + '</span></div>';
        if (r.cada === 'semana') {
          const dias = r.dias && r.dias.length ? r.dias : [diaSemana(f.fecha)];
          h += '<div class="weekdays" id="fRepDias" role="group" aria-label="Días de la semana">' + DIAS_CORTOS.map((d, i) => '<button type="button" class="opt" data-d="' + (i + 1) + '" aria-pressed="' + (dias.indexOf(i + 1) > -1) + '">' + d + '</button>').join('') + '</div>';
        }
        h += '<label class="fld rep-hasta"><span>Hasta (opcional)</span><input type="date" id="fRepHasta" value="' + esc(r.hasta || '') + '"></label>';
      }
      $('#fRepMas').innerHTML = h;
      const norm = r ? normalizarRepetir(r, f.fecha) : null;
      $('#fRepHint').textContent = norm ? 'Se repite ' + textoRepetir(norm) + '. Al completarla aparece la siguiente (' + textoFecha(siguienteFecha(f.fecha, norm) || f.fecha, hoy) + ').' : '';
      if (r) {
        $('#fRepN').oninput = (e) => { r.n = Math.max(1, Math.min(99, parseInt(e.target.value, 10) || 1)); pintarRepHint(); };
        $('#fRepN').onchange = pintarRep;
        $('#fRepHasta').onchange = (e) => { r.hasta = e.target.value || null; pintarRepHint(); };
        if ($('#fRepDias')) $('#fRepDias').onclick = (e) => {
          const b = e.target.closest('[data-d]'); if (!b) return;
          const d = Number(b.dataset.d);
          let dias = r.dias && r.dias.length ? r.dias.slice() : [diaSemana(f.fecha)];
          if (dias.indexOf(d) > -1) { if (dias.length > 1) dias = dias.filter((x) => x !== d); } else dias.push(d);
          r.dias = dias.sort(); pintarRep();
        };
      }
    }
    function pintarRepHint() {
      const norm = f.repetir ? normalizarRepetir(f.repetir, f.fecha) : null;
      $('#fRepHint').textContent = norm ? 'Se repite ' + textoRepetir(norm) + '.' : '';
    }
    function pintarSubs() {
      $('#fSubs').innerHTML = f.subtareas.map((s, i) => '<li class="row sub-row" data-i="' + i + '"><button class="check sq" type="button" role="checkbox" aria-checked="' + !!s.hecha + '" aria-label="' + (s.hecha ? 'Desmarcar: ' : 'Hecho: ') + esc(s.texto) + '" data-sacc="check"></button><div class="main' + (s.hecha ? ' tachado' : '') + '">' + esc(s.texto) + '</div><button type="button" class="star" aria-label="Quitar ' + esc(s.texto) + '" data-sacc="quitar">✕</button></li>').join('');
    }
    function cambiaFecha() {
      $('#fFH').hidden = !f.fecha;
      $('#fFecha').value = f.fecha || '';
      if (!f.fecha) { f.hora = null; f.repetir = null; f.aviso = null; }
      $('#fHora').value = f.hora || '';
      elegir($('#fCuando'), atajoActivo());
      pintarAviso(); pintarRep();
    }
    pintarAviso(); pintarRep(); pintarSubs();

    $('#fCat').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { f.categoria = b.dataset.v; elegir($('#fCat'), f.categoria); } };
    $('#fPrio').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { f.prioridad = b.dataset.v; elegir($('#fPrio'), f.prioridad); } };
    $('#fCuando').onclick = (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      const v = b.dataset.v;
      f.fecha = v === 'elegir' ? (f.fecha || sumarDias(hoy, 2)) : atajo(v, hoy);
      cambiaFecha();
      if (v === 'elegir') { elegir($('#fCuando'), 'elegir'); $('#fFecha').focus(); }
    };
    $('#fFecha').onchange = (e) => { f.fecha = e.target.value || null; cambiaFecha(); };
    $('#fHora').onchange = (e) => { const antes = f.hora; f.hora = e.target.value || null; if (!!antes !== !!f.hora) f.aviso = null; pintarAviso(); };
    $('#fAviso').onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; f.aviso = b.dataset.v === 'null' ? null : Number(b.dataset.v); elegir($('#fAviso'), b.dataset.v); };
    $('#fRep').onclick = (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      const v = b.dataset.v;
      f.repetir = v === 'no' ? null : { cada: v, n: f.repetir && f.repetir.cada === v ? f.repetir.n : 1, dias: v === 'semana' ? [diaSemana(f.fecha)] : undefined, hasta: f.repetir ? f.repetir.hasta : null };
      pintarRep();
    };
    function addSub() {
      const inp = $('#fSubNueva');
      const tx = inp.value.replace(/\s+/g, ' ').trim();
      if (!tx) return;
      f.subtareas.push({ id: nuevoId('st'), texto: tx.slice(0, MAX_TITULO), hecha: false });
      inp.value = ''; pintarSubs(); inp.focus();
    }
    $('#fSubAdd').onclick = addSub;
    $('#fSubNueva').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addSub(); } };
    $('#fSubs').onclick = (e) => {
      const b = e.target.closest('[data-sacc]'); if (!b) return;
      const i = Number(b.closest('[data-i]').dataset.i);
      if (b.dataset.sacc === 'check') f.subtareas[i].hecha = !f.subtareas[i].hecha; else f.subtareas.splice(i, 1);
      pintarSubs();
    };
    $('#fTit').oninput = () => { $('#fldTit').classList.remove('err'); $('#fTitMsg').hidden = true; };

    if (t) {
      const bb = $('#fBorrar');
      bb.onclick = async () => {
        if (!bb.classList.contains('armed')) { bb.classList.add('armed'); bb.textContent = 'Toca otra vez para borrar'; setTimeout(() => { if (document.body.contains(bb)) { bb.classList.remove('armed'); bb.textContent = 'Borrar'; } }, 4000); return; }
        await Datos.borrar(t.id);
        cerrarHoja();
        await recargar();
        toast('Tarea borrada', { texto: 'Deshacer', fn: async () => { await Datos.guardar(t); await recargar(); } });
      };
    }
    let guardando = false;
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (guardando) return;
      f.titulo = $('#fTit').value;
      f.notas = $('#fNotas').value;
      if ($('#fSubNueva').value.trim()) addSub();
      const v = validar(f, E.cats);
      if (!v.ok) { $('#fldTit').classList.add('err'); const m = $('#fTitMsg'); m.textContent = v.error; m.hidden = false; $('#fTit').focus(); return; }
      guardando = true;
      $('#fGuardar').disabled = true; $('#fGuardar').textContent = 'Guardando…';
      const ahora = ahoraIso();
      const nueva = t ? Object.assign({}, t, v.tarea, { modificada: ahora })
        : Object.assign({ id: nuevoId('ta'), destacada: false, estado: 'pendiente', hecha: null, orden: 0, creada: ahora, modificada: ahora }, v.tarea);
      try {
        await Datos.guardar(nueva);
        cerrarHoja();
        await recargar();
        if (!t) toast('Apuntada' + (nueva.fecha ? ' para ' + textoFecha(nueva.fecha, hoyIso()) : ''));
      } catch (err) {
        guardando = false; $('#fGuardar').disabled = false; $('#fGuardar').textContent = 'Guardar';
        toast('No se pudo guardar: ' + (err && err.message ? err.message : err));
      }
    };
    if (!t) $('#fTit').focus(); else $('.sheet .x').focus(); // al momento: en el PC se escribe nada más pulsar N
  }

  /* ---------- S06 Categorías ---------- */
  function abrirCategorias() {
    const cs = catsOrden().map((c) => Object.assign({}, c));
    const borradas = [];
    abrirHojaBase('<section class="sheet" role="dialog" aria-modal="true" aria-labelledby="catTit"><header><h2 id="catTit">Categorías</h2><button class="x" type="button" aria-label="Cerrar" data-cerrar>✕</button></header>' +
      '<div class="sheet-body"><p class="hint">Fincas, Asesor y Servicios reciben las tareas de Organización de tus apps: se pueden renombrar pero no borrar.</p><ul class="list" id="catList"></ul>' +
      '<button type="button" class="btn" id="catAdd">+ Nueva categoría</button>' +
      '<div class="actions"><button type="button" class="btn primary" id="catGuardar">Guardar</button></div></div></section>');
    function pinta() {
      const n = (id) => E.tareas.filter((t) => t.categoria === id && t.estado !== 'hecha').length;
      $('#catList').innerHTML = cs.map((c, i) =>
        '<li class="cat-ed c-' + c.color + (c.oculta ? ' oculta' : '') + '" data-i="' + i + '">' +
        '<div class="cat-ed-top"><input type="text" class="cat-ico" maxlength="4" value="' + esc(c.icono) + '" aria-label="Icono de ' + esc(c.nombre) + '">' +
        '<input type="text" class="cat-nom" maxlength="24" value="' + esc(c.nombre) + '" aria-label="Nombre de la categoría">' +
        '<button type="button" class="mini" data-cacc="subir" aria-label="Subir"' + (i === 0 ? ' disabled' : '') + '>↑</button><button type="button" class="mini" data-cacc="bajar" aria-label="Bajar"' + (i === cs.length - 1 ? ' disabled' : '') + '>↓</button></div>' +
        '<div class="cat-ed-bot"><div class="swatches-mini" role="group" aria-label="Color">' + COLORES.map((k) => '<button type="button" class="sw-mini c-' + k + '" data-color="' + k + '" aria-pressed="' + (c.color === k) + '" aria-label="Color ' + k + '"></button>').join('') + '</div>' +
        '<span class="cat-n">' + n(c.id) + ' pend.</span>' +
        '<button type="button" class="mini txt" data-cacc="ocultar">' + (c.oculta ? 'Mostrar' : 'Ocultar') + '</button>' +
        (PROTEGIDAS.indexOf(c.id) < 0 ? '<button type="button" class="mini txt danger-txt" data-cacc="borrar">Borrar</button>' : '') + '</div></li>').join('');
    }
    pinta();
    const lst = $('#catList');
    lst.addEventListener('input', (e) => {
      const li = e.target.closest('[data-i]'); if (!li) return;
      const c = cs[Number(li.dataset.i)];
      if (e.target.classList.contains('cat-nom')) c.nombre = e.target.value;
      if (e.target.classList.contains('cat-ico')) c.icono = e.target.value;
    });
    lst.addEventListener('click', (e) => {
      const li = e.target.closest('[data-i]'); if (!li) return;
      const i = Number(li.dataset.i);
      const col = e.target.closest('[data-color]');
      if (col) { cs[i].color = col.dataset.color; pinta(); return; }
      const b = e.target.closest('[data-cacc]'); if (!b) return;
      const a = b.dataset.cacc;
      if (a === 'subir' && i > 0) { [cs[i - 1], cs[i]] = [cs[i], cs[i - 1]]; }
      else if (a === 'bajar' && i < cs.length - 1) { [cs[i + 1], cs[i]] = [cs[i], cs[i + 1]]; }
      else if (a === 'ocultar') cs[i].oculta = !cs[i].oculta;
      else if (a === 'borrar') {
        if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = '¿Seguro? Sus tareas pasan a Personal'; return; }
        borradas.push(cs[i]); cs.splice(i, 1);
      }
      pinta();
    });
    $('#catAdd').onclick = () => {
      const usados = cs.map((c) => c.color);
      cs.push({ id: nuevoId('cat'), nombre: 'Nueva', icono: '📌', color: COLORES.find((k) => usados.indexOf(k) < 0) || 'personal', orden: cs.length, oculta: false });
      pinta();
      const ins = lst.querySelectorAll('.cat-nom'); ins[ins.length - 1].focus(); ins[ins.length - 1].select();
    };
    $('#catGuardar').onclick = async () => {
      const limpio = cs.map((c, i) => Object.assign(c, { nombre: (c.nombre || '').replace(/\s+/g, ' ').trim() || 'Sin nombre', icono: (c.icono || '').trim() || '•', orden: i }));
      const nombres = limpio.map((c) => c.nombre.toLowerCase());
      if (nombres.some((n, i) => nombres.indexOf(n) !== i)) { toast('Hay dos categorías con el mismo nombre'); return; }
      await Datos.guardarCategorias(limpio, borradas);
      E.cats = await Datos.categorias();
      if (!E.cats.some((c) => c.id === E.filtro && !c.oculta) && E.filtro !== 'todas' && E.filtro !== 'hoy') E.filtro = 'todas';
      cerrarHoja();
      await recargar();
      toast('Categorías guardadas');
    };
  }

  /* ---------- S16 Hábitos ---------- */
  const DIAS_L = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const habsActivos = () => E.habs.filter((h) => !h.archivado).sort((a, b) => a.orden - b.orden);
  const marcaDe = (id, dia) => E.marcas.find((m) => m.habito === id && m.fecha === dia);
  const num = (n) => String(Math.round(n * 100) / 100).replace('.', ',');

  function botonHabito(h, hoy) {
    const m = marcaDe(h.id, hoy);
    const st = statsHabito(h, E.marcas, hoy);
    const t = h.frecuencia.tipo;
    if (t === 'semana' || t === 'mes') {
      const a = st.actual || { hechas: 0, necesarias: necesariasDe(h) };
      const hechoHoy = marcaHecha(h, m);
      return '<button type="button" class="big' + (a.hechas >= a.necesarias ? '' : ' part') + '" data-hacc="marcar" aria-pressed="' + (a.hechas >= a.necesarias) + '" aria-label="' + esc(h.nombre) + ': ' + a.hechas + ' de ' + a.necesarias + (hechoHoy ? ', hecho hoy' : '') + '">' + a.hechas + '/' + a.necesarias + '</button>';
    }
    if (h.medida) {
      const c = m && m.cantidad != null ? Number(m.cantidad) : 0;
      const ok = marcaHecha(h, m);
      return '<button type="button" class="big' + (ok ? '' : c ? ' part' : '') + '" data-hacc="marcar" aria-pressed="' + ok + '" aria-label="' + esc(h.nombre) + ': ' + num(c) + ' de ' + num(h.medida.meta) + ' ' + esc(h.medida.unidad) + '">' + (ok ? '✓' : num(c)) + '</button>';
    }
    const est = m ? m.estado : '';
    const ic = est === 'hecho' ? '✓' : est === 'saltado' ? '—' : est === 'no' ? '✗' : '✓';
    return '<button type="button" class="big' + (est === 'no' ? ' no' : est === 'saltado' ? ' skip' : '') + '" data-hacc="marcar" aria-pressed="' + (est === 'hecho') + '" aria-label="' + esc(h.nombre) + (est ? ': ' + est : ': sin marcar') + '">' + ic + '</button>';
  }
  const necesariasDe = (h) => (h.frecuencia.tipo === 'semana' || h.frecuencia.tipo === 'mes' ? h.frecuencia.veces : 1);
  function tiraSemana(h, hoy) {
    const l = lunesDe(hoy);
    return '<div class="week" role="group" aria-label="Esta semana">' + DIAS_L.map((d, i) => {
      const dia = sumarDias(l, i);
      const m = marcaDe(h.id, dia);
      const ok = marcaHecha(h, m);
      const cls = ok ? 'ok' : m && m.estado === 'no' ? 'no' : m && m.estado === 'saltado' ? 'skip' : '';
      const futuro = dia > hoy || dia < h.inicio;
      const noToca = DIARIOS_T.indexOf(h.frecuencia.tipo) > -1 && !tocaDia(h, dia);
      const txt = ok ? '✓' : cls === 'no' ? '✗' : cls === 'skip' ? '—' : m && m.cantidad ? num(m.cantidad) : noToca ? '' : '·';
      return '<span>' + d + '<button type="button" class="' + cls + (dia === hoy ? ' today' : '') + (noToca ? ' nt' : '') + '" data-hacc="dia" data-dia="' + dia + '"' + (futuro ? ' disabled' : '') + ' aria-label="' + esc(textoDiaLargo(dia)) + ': ' + (cls || (noToca ? 'no toca' : 'sin marcar')) + '">' + txt + '</button></span>';
    }).join('') + '</div>';
  }
  const DIARIOS_T = ['diaria', 'dias', 'cadaN'];
  function tarjetaHabito(h, hoy) {
    const c = catDe(h.categoria);
    const st = statsHabito(h, E.marcas, hoy);
    const t = h.frecuencia.tipo;
    const unidadR = DIARIOS_T.indexOf(t) > -1 ? '' : t === 'semana' ? (st.racha === 1 ? ' semana' : ' semanas') : (st.racha === 1 ? ' mes' : ' meses');
    const sub = ['<span>' + esc(textoFrecuencia(h.frecuencia)) + '</span>'];
    if (st.racha) sub.push('<span>🔥 ' + st.racha + unidadR + '</span>');
    if (st.total >= 3) sub.push('<span>fuerza ' + st.fuerza + ' %</span>');
    if (h.medida) { const m = marcaDe(h.id, hoy); sub.push('<span>' + num(m && m.cantidad ? m.cantidad : 0) + ' de ' + num(h.medida.meta) + ' ' + esc(h.medida.unidad) + '</span>'); }
    if (h.aviso) sub.push('<span>🔔 ' + esc(h.aviso) + '</span>');
    return '<li class="hab c-' + c.color + '" data-hab="' + esc(h.id) + '"><div class="main"><button type="button" class="name" data-hacc="abrir">' + esc(h.icono + ' ' + h.nombre) + '</button><div class="sub">' + sub.join('') + '</div></div>' +
      botonHabito(h, hoy) + (t === 'mes' || t === 'diames' ? '' : tiraSemana(h, hoy)) + '</li>';
  }
  function pintarHabitos() {
    const hoy = hoyIso();
    const act = habsActivos();
    const filtros = [['hoy', 'Hoy'], ['diarios', 'Diarios'], ['semanales', 'Semanales'], ['mensuales', 'Mensuales'], ['archivados', 'Archivados']];
    let h = '<nav class="chips" aria-label="Filtrar hábitos">' + filtros.filter((f) => f[0] !== 'archivados' || E.habs.some((x) => x.archivado)).map((f) => '<button type="button" class="chip" data-hfiltro="' + f[0] + '" aria-pressed="' + (E.habFiltro === f[0]) + '">' + f[1] + '</button>').join('') + '</nav>';
    const grupos = [['diarios', 'Diarios'], ['semanales', 'Semanales · semana del ' + deIso(lunesDe(hoy)).getDate() + ' al ' + deIso(domingoDe(hoy)).getDate()], ['mensuales', 'Mensuales · ' + MESES_L[deIso(hoy).getMonth()]]];
    let lista = E.habFiltro === 'archivados' ? E.habs.filter((x) => x.archivado) : act;
    if (E.habFiltro === 'hoy') lista = lista.filter((x) => enHoy(x, E.marcas, hoy) || marcaDe(x.id, hoy));
    let hay = false;
    if (E.habFiltro === 'archivados') {
      if (lista.length) { hay = true; h += '<ul class="list">' + lista.map((x) => '<li class="hab archivado c-' + catDe(x.categoria).color + '" data-hab="' + esc(x.id) + '"><div class="main"><button type="button" class="name" data-hacc="abrir">' + esc(x.icono + ' ' + x.nombre) + '</button><div class="sub"><span>archivado</span></div></div></li>').join('') + '</ul>'; }
    } else {
      grupos.forEach((g) => {
        if (E.habFiltro !== 'hoy' && E.habFiltro !== g[0]) return;
        const l = lista.filter((x) => grupoHabito(x) === g[0]);
        if (!l.length) return;
        hay = true;
        h += '<h2 class="day">' + esc(g[1]) + ' <span>' + l.length + '</span></h2><ul class="list cols">' + l.map((x) => tarjetaHabito(x, hoy)).join('') + '</ul>';
      });
    }
    if (!hay) h += '<div class="empty">' + (E.habs.length ? (E.habFiltro === 'hoy' ? 'Hoy no te toca ningún hábito más. 🎉' : 'No hay hábitos aquí.') : 'Aún no hay hábitos.<br>Toca <b>+ Hábito</b> para crear el primero: leer, caminar, revisar riegos…') + '</div>';
    else h += '<p class="hint hab-hint">Toca el botón para marcarlo; mantenlo pulsado para saltar, marcar «no» o apuntar una cantidad. Los días de la tira también se pueden tocar.</p>';
    $('#view').innerHTML = h;
  }

  async function ponerMarca(h, dia, estado, cantidad, nota) {
    const ahora = ahoraIso();
    if (!estado) { await Datos.borrarMarca(h.id, dia); }
    else await Datos.guardarMarca({ habito: h.id, fecha: dia, estado, cantidad: cantidad == null ? null : cantidad, nota: nota || '', modificada: ahora });
    E.marcas = await Datos.marcas();
    pintar();
  }
  async function tocarHabito(h, dia, largo) {
    const m = marcaDe(h.id, dia);
    if (largo || h.medida) { abrirMarca(h, dia); return; }
    const t = h.frecuencia.tipo;
    if (dia !== hoyIso() || t === 'semana' || t === 'mes') {
      // tira de días: vacío → hecho → no → saltado → vacío (en semanales y mensuales: hecho ↔ vacío)
      const sig = t === 'semana' || t === 'mes' ? (m ? null : 'hecho') : !m ? 'hecho' : m.estado === 'hecho' ? 'no' : m.estado === 'no' ? 'saltado' : null;
      await ponerMarca(h, dia, sig);
      return;
    }
    const antes = m ? Object.assign({}, m) : null;
    await ponerMarca(h, dia, m && m.estado === 'hecho' ? null : 'hecho');
    if (!antes || antes.estado !== 'hecho') {
      const st = statsHabito(h, E.marcas, dia);
      toast(st.racha > 1 ? '🔥 ' + st.racha + ' seguidos: ' + corto(h.nombre, 22) : 'Hecho: ' + corto(h.nombre, 28), { texto: 'Deshacer', fn: async () => { if (antes) await Datos.guardarMarca(antes); else await Datos.borrarMarca(h.id, dia); E.marcas = await Datos.marcas(); pintar(); } });
    }
  }
  function abrirMarca(h, dia) {
    const m = marcaDe(h.id, dia) || {};
    const c = catDe(h.categoria);
    abrirHojaBase('<section class="sheet c-' + c.color + '" role="dialog" aria-modal="true" aria-labelledby="mkTit"><header><h2 id="mkTit">' + esc(h.icono + ' ' + h.nombre) + '</h2><button class="x" type="button" aria-label="Cerrar" data-cerrar>✕</button></header>' +
      '<div class="sheet-body"><p class="hint">' + esc((dia === hoyIso() ? 'Hoy, ' : '') + textoDiaLargo(dia) + ' de ' + MESES_L[deIso(dia).getMonth()]) + '</p>' +
      (h.medida ? '<label class="fld"><span>Cantidad (' + esc('meta: ' + num(h.medida.meta) + ' ' + h.medida.unidad) + ')</span><div class="qty"><button type="button" class="mini" data-q="-1" aria-label="Menos">−</button><input type="number" id="mkCant" inputmode="decimal" step="any" min="0" value="' + (m.cantidad != null ? m.cantidad : '') + '"><button type="button" class="mini" data-q="1" aria-label="Más">+</button></div></label>' : '') +
      '<div class="grid3 mk-ops"><button type="button" class="opt" data-mk="hecho" aria-pressed="' + (m.estado === 'hecho') + '">✓ Hecho</button><button type="button" class="opt" data-mk="no" aria-pressed="' + (m.estado === 'no') + '">✗ No</button><button type="button" class="opt" data-mk="saltado" aria-pressed="' + (m.estado === 'saltado') + '">— Saltar</button></div>' +
      '<p class="hint">«Saltar» es para días que no cuentan (viaje, enfermedad): no rompe la racha.</p>' +
      '<label class="fld"><span>Nota (opcional)</span><input type="text" id="mkNota" maxlength="200" value="' + esc(m.nota || '') + '"></label>' +
      '<div class="actions two"><button type="button" class="btn" id="mkQuitar"' + (m.estado ? '' : ' disabled') + '>Quitar marca</button><button type="button" class="btn primary" id="mkOk">Guardar</button></div></div></section>');
    let estado = m.estado || (h.medida ? null : 'hecho');
    const ops = $('.mk-ops');
    ops.onclick = (e) => { const b = e.target.closest('[data-mk]'); if (!b) return; estado = b.dataset.mk; ops.querySelectorAll('[data-mk]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); };
    if (h.medida) {
      const paso = h.medida.meta >= 20 ? 5 : h.medida.meta >= 5 ? 1 : 0.5;
      $('.qty').onclick = (e) => { const b = e.target.closest('[data-q]'); if (!b) return; const i = $('#mkCant'); i.value = Math.max(0, Math.round(((Number(i.value) || 0) + Number(b.dataset.q) * paso) * 100) / 100); };
      setTimeout(() => $('#mkCant').focus(), 50);
    }
    $('#mkQuitar').onclick = async () => { cerrarHoja(); await ponerMarca(h, dia, null); };
    $('#mkOk').onclick = async () => {
      let cant = null;
      if (h.medida) { const v = $('#mkCant').value; cant = v === '' ? null : Math.max(0, Number(String(v).replace(',', '.')) || 0); if (!estado || estado === 'hecho') estado = cant != null && cant >= h.medida.meta ? 'hecho' : cant ? 'parcial' : estado; }
      if (!estado) { toast('Elige Hecho, No o Saltar' + (h.medida ? ', o apunta una cantidad' : '')); return; }
      cerrarHoja();
      await ponerMarca(h, dia, estado, cant, $('#mkNota') ? $('#mkNota').value.trim() : '');
    };
  }

  /* ---------- S17 Detalle de hábito ---------- */
  function abrirHabito(id, mes) {
    const h = E.habs.find((x) => x.id === id);
    if (!h) return;
    const hoy = hoyIso();
    const c = catDe(h.categoria);
    const st = statsHabito(h, E.marcas, hoy);
    const u = ultimos(h, E.marcas, hoy);
    const ref = mes || hoy.slice(0, 7);
    const y = Number(ref.slice(0, 4)), m = Number(ref.slice(5, 7)) - 1;
    const g = rejillaMes(y, m);
    const unidad = DIARIOS_T.indexOf(h.frecuencia.tipo) > -1 ? (st.racha === 1 ? 'día' : 'días') : h.frecuencia.tipo === 'semana' ? (st.racha === 1 ? 'semana' : 'semanas') : (st.racha === 1 ? 'mes' : 'meses');
    abrirHojaBase('<section class="sheet c-' + c.color + '" role="dialog" aria-modal="true" aria-labelledby="hbTit"><header><h2 id="hbTit">' + esc(h.icono + ' ' + h.nombre) + '</h2><button class="x" type="button" aria-label="Cerrar" data-cerrar>✕</button></header>' +
      '<div class="sheet-body"><p class="hint">' + esc(textoFrecuencia(h.frecuencia) + (h.medida ? ' · meta ' + num(h.medida.meta) + ' ' + h.medida.unidad : '') + (h.aviso ? ' · aviso ' + h.aviso : '') + ' · desde el ' + h.inicio.split('-').reverse().join('/')) + '</p>' +
      '<div class="kpis"><div class="kpi"><div class="lbl">Racha</div><div class="val">🔥 ' + st.racha + ' <small>' + unidad + '</small></div><div class="dif">mejor: ' + st.mejor + '</div></div>' +
      '<div class="kpi"><div class="lbl">Fuerza del hábito</div><div class="val">' + st.fuerza + '<small>%</small></div><div class="strength"><i style="width:' + st.fuerza + '%"></i></div></div>' +
      '<div class="kpi"><div class="lbl">Últimos ' + (u.unidad === 'días' ? '30 días' : u.unidad === 'semanas' ? '4 semanas' : '3 meses') + '</div><div class="val">' + u.hechos + '<small>/' + u.posibles + '</small></div><div class="dif">' + (u.saltados ? u.saltados + ' saltados' : '&nbsp;') + '</div></div>' +
      '<div class="kpi"><div class="lbl">Desde que empezó</div><div class="val">' + st.total + '</div><div class="dif">' + (st.total === 1 ? 'vez' : 'veces') + '</div></div></div>' +
      '<div class="card"><div class="cal-head"><button type="button" data-hmes="-1" aria-label="Mes anterior">‹</button><span>' + MESES_L[m] + ' ' + y + '</span><button type="button" data-hmes="1" aria-label="Mes siguiente">›</button></div><div class="mcal">' +
      DIAS_L.map((d) => '<span class="wd">' + d + '</span>').join('') +
      g.map((d) => {
        if (d.slice(0, 7) !== ref) return '<span></span>';
        const mk = marcaDe(h.id, d);
        const ok = marcaHecha(h, mk);
        const cls = d > hoy || d < h.inicio ? 'fut' : ok ? 'ok' : mk && mk.estado === 'no' ? 'no' : mk && mk.estado === 'saltado' ? 'skip' : (DIARIOS_T.indexOf(h.frecuencia.tipo) > -1 && tocaDia(h, d) && d < hoy) ? 'miss' : '';
        return '<button type="button" class="' + cls + '" data-hdia="' + d + '"' + (d > hoy || d < h.inicio ? ' disabled' : '') + '>' + deIso(d).getDate() + '</button>';
      }).join('') + '</div><p class="hint">Toca un día para marcarlo o corregirlo.</p></div>' +
      '<div class="actions two"><button type="button" class="btn" id="hbArch">' + (h.archivado ? 'Reactivar' : 'Archivar') + '</button><button type="button" class="btn primary" id="hbEdit">Editar</button></div></div></section>');
    $('#sheetRoot').querySelector('.mcal').onclick = async (e) => {
      const b = e.target.closest('[data-hdia]'); if (!b || b.disabled) return;
      if (h.medida) { abrirMarca(h, b.dataset.hdia); return; }
      const mk = marcaDe(h.id, b.dataset.hdia);
      const sig = !mk ? 'hecho' : mk.estado === 'hecho' ? 'no' : mk.estado === 'no' ? 'saltado' : null;
      await ponerMarca(h, b.dataset.hdia, sig);
      abrirHabito(id, ref);
    };
    $('#sheetRoot').querySelectorAll('[data-hmes]').forEach((b) => { b.onclick = () => { let mm = m + Number(b.dataset.hmes), yy = y; if (mm < 0) { mm = 11; yy--; } if (mm > 11) { mm = 0; yy++; } abrirHabito(id, yy + '-' + String(mm + 1).padStart(2, '0')); }; });
    $('#hbEdit').onclick = () => editarHabito(id);
    $('#hbArch').onclick = async () => { h.archivado = !h.archivado; h.modificado = ahoraIso(); await Datos.guardarHabito(h); E.habs = await Datos.habitos(); cerrarHoja(); pintar(); toast(h.archivado ? 'Archivado: su historia se conserva' : 'Reactivado'); };
  }

  function editarHabito(id) {
    const h0 = id ? E.habs.find((x) => x.id === id) : null;
    const f = h0 ? JSON.parse(JSON.stringify(h0)) : { nombre: '', icono: '✅', categoria: 'personal', frecuencia: { tipo: 'diaria' }, medida: null, aviso: null, inicio: hoyIso() };
    const tipos = [['diaria', 'Cada día'], ['dias', 'Días concretos'], ['semana', 'X veces / semana'], ['mes', 'X veces / mes'], ['diames', 'Un día al mes'], ['cadaN', 'Cada N días']];
    abrirHojaBase('<section class="sheet" role="dialog" aria-modal="true" aria-labelledby="heTit"><header><h2 id="heTit">' + (h0 ? 'Editar hábito' : 'Nuevo hábito') + '</h2><button class="x" type="button" aria-label="Cerrar" data-cerrar>✕</button></header>' +
      '<form class="sheet-body" id="heForm" novalidate>' +
      '<div class="he-top"><label class="fld"><span>Icono</span><input type="text" id="heIco" maxlength="4" value="' + esc(f.icono) + '" class="cat-ico"></label><label class="fld" id="heNomF"><span>Hábito</span><input type="text" id="heNom" maxlength="80" value="' + esc(f.nombre) + '" placeholder="Leer 20 minutos" autocomplete="off"><div class="msg" id="heNomMsg" hidden></div></label></div>' +
      '<fieldset class="fld"><legend>Categoría</legend><div class="chips wrap" id="heCat">' + catsOrden().filter((c) => !c.oculta || c.id === f.categoria).map((c) => '<button type="button" class="chip c-' + c.color + '" data-v="' + esc(c.id) + '" aria-pressed="' + (f.categoria === c.id) + '">' + esc(c.icono + ' ' + c.nombre) + '</button>').join('') + '</div></fieldset>' +
      '<fieldset class="fld"><legend>Frecuencia</legend><div class="grid3" id="heTipo">' + tipos.map((t) => '<button type="button" class="opt" data-v="' + t[0] + '" aria-pressed="' + (f.frecuencia.tipo === t[0]) + '">' + t[1] + '</button>').join('') + '</div><div id="heFreqMas"></div></fieldset>' +
      '<fieldset class="fld"><legend>Cómo se marca</legend><div class="seg" id="heMed"><button type="button" data-v="si" aria-pressed="' + !f.medida + '">Sí / no</button><button type="button" data-v="cant" aria-pressed="' + !!f.medida + '">Cantidad</button></div><div id="heMedMas"></div></fieldset>' +
      '<fieldset class="fld"><legend>Aviso en Google Calendar (opcional)</legend><div class="grid2"><button type="button" class="opt" id="heSinAviso" aria-pressed="' + !f.aviso + '">Sin aviso</button><input type="time" id="heAviso" value="' + esc(f.aviso || '') + '" aria-label="Hora del aviso"></div><p class="hint" style="margin-top:8px">Va al calendario «Hábitos», aparte del tuyo.</p></fieldset>' +
      (h0 ? '' : '<label class="fld"><span>Empieza</span><input type="date" id="heIni" value="' + esc(f.inicio) + '"></label>') +
      '<div class="actions' + (h0 ? ' two' : '') + '">' + (h0 ? '<button type="button" class="btn danger" id="heBorrar">Borrar</button>' : '') + '<button type="submit" class="btn primary" id="heOk">Guardar</button></div></form></section>');
    function pintaFreq() {
      const fr = f.frecuencia;
      let h = '';
      if (fr.tipo === 'dias') { const ds = fr.dias || [1, 2, 3, 4, 5]; fr.dias = ds; h = '<div class="weekdays" id="heDias" style="margin-top:10px">' + DIAS_L.map((d, i) => '<button type="button" class="opt" data-d="' + (i + 1) + '" aria-pressed="' + (ds.indexOf(i + 1) > -1) + '">' + d + '</button>').join('') + '</div>'; }
      if (fr.tipo === 'semana' || fr.tipo === 'mes') { fr.veces = fr.veces || (fr.tipo === 'semana' ? 3 : 2); h = '<div class="rep-n" style="margin-top:10px"><input type="number" id="heVeces" min="1" max="' + (fr.tipo === 'semana' ? 7 : 31) + '" value="' + fr.veces + '" aria-label="Veces"><span>veces ' + (fr.tipo === 'semana' ? 'por semana (lunes a domingo)' : 'al mes') + '</span></div>'; }
      if (fr.tipo === 'diames') { fr.dia = fr.dia || 1; h = '<div class="rep-n" style="margin-top:10px"><span>El día</span><input type="number" id="heDia" min="1" max="31" value="' + fr.dia + '" aria-label="Día del mes"><span>de cada mes</span></div>'; }
      if (fr.tipo === 'cadaN') { fr.n = fr.n || 2; h = '<div class="rep-n" style="margin-top:10px"><span>Cada</span><input type="number" id="heN" min="2" max="60" value="' + fr.n + '" aria-label="Cada cuántos días"><span>días</span></div>'; }
      $('#heFreqMas').innerHTML = h;
      const bind = (sel, k) => { const el = $(sel); if (el) el.oninput = (e) => { fr[k] = parseInt(e.target.value, 10) || ''; }; };
      bind('#heVeces', 'veces'); bind('#heDia', 'dia'); bind('#heN', 'n');
      if ($('#heDias')) $('#heDias').onclick = (e) => { const b = e.target.closest('[data-d]'); if (!b) return; const d = Number(b.dataset.d); let ds = fr.dias.slice(); if (ds.indexOf(d) > -1) { if (ds.length > 1) ds = ds.filter((x) => x !== d); } else ds.push(d); fr.dias = ds.sort(); pintaFreq(); };
    }
    function pintaMed() {
      $('#heMedMas').innerHTML = f.medida ? '<div class="grid2" style="margin-top:10px"><label class="fld"><span>Meta</span><input type="number" id="heMeta" min="0" step="any" inputmode="decimal" value="' + esc(f.medida.meta || '') + '"></label><label class="fld"><span>Unidad</span><input type="text" id="heUni" maxlength="12" value="' + esc(f.medida.unidad || '') + '" placeholder="L, min, km…"></label></div>' : '';
      if (f.medida) { $('#heMeta').oninput = (e) => { f.medida.meta = Number(String(e.target.value).replace(',', '.')) || ''; }; $('#heUni').oninput = (e) => { f.medida.unidad = e.target.value; }; }
    }
    pintaFreq(); pintaMed();
    const sel = (cont, v) => cont.querySelectorAll('[data-v]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
    $('#heCat').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { f.categoria = b.dataset.v; sel($('#heCat'), f.categoria); } };
    $('#heTipo').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { f.frecuencia = { tipo: b.dataset.v }; sel($('#heTipo'), b.dataset.v); pintaFreq(); } };
    $('#heMed').onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; f.medida = b.dataset.v === 'cant' ? (f.medida || { meta: '', unidad: '' }) : null; sel($('#heMed'), b.dataset.v); pintaMed(); };
    $('#heSinAviso').onclick = () => { f.aviso = null; $('#heAviso').value = ''; $('#heSinAviso').setAttribute('aria-pressed', 'true'); };
    $('#heAviso').onchange = (e) => { f.aviso = e.target.value || null; $('#heSinAviso').setAttribute('aria-pressed', String(!f.aviso)); };
    if (h0) {
      const bb = $('#heBorrar');
      bb.onclick = async () => {
        if (!bb.classList.contains('armed')) { bb.classList.add('armed'); bb.textContent = 'Toca otra vez: borra también su historia'; return; }
        await Datos.borrarHabito(h0.id); E.habs = await Datos.habitos(); E.marcas = await Datos.marcas(); cerrarHoja(); pintar(); toast('Hábito borrado. Si solo querías pararlo, mejor «Archivar».');
      };
    }
    $('#heForm').onsubmit = async (e) => {
      e.preventDefault();
      f.nombre = $('#heNom').value; f.icono = $('#heIco').value;
      if ($('#heIni')) f.inicio = $('#heIni').value || hoyIso();
      if (f.medida && !(Number(f.medida.meta) > 0)) { toast('Pon una meta mayor que 0, o elige «Sí / no»'); return; }
      const v = validarHabito(f);
      if (!v.ok) { $('#heNomF').classList.add('err'); const mm = $('#heNomMsg'); mm.textContent = v.error; mm.hidden = false; $('#heNom').focus(); return; }
      const ahora = ahoraIso();
      const nuevo = h0 ? Object.assign({}, h0, v.habito, { modificado: ahora })
        : Object.assign({ id: nuevoId('ha'), archivado: false, orden: E.habs.length, inicio: /^\d{4}-\d{2}-\d{2}$/.test(f.inicio) ? f.inicio : hoyIso(), creado: ahora, modificado: ahora }, v.habito);
      await Datos.guardarHabito(nuevo);
      E.habs = await Datos.habitos();
      cerrarHoja(); pintar();
      toast(h0 ? 'Hábito guardado' : 'Hábito creado: ' + textoFrecuencia(nuevo.frecuencia));
    };
    if (!h0) $('#heNom').focus();
  }

  /* ---------- S15 Resumen ---------- */
  function registros() { return hechasTodas(E.tareas, E.org.hechas); }
  function pintarResumen() {
    const hoy = hoyIso();
    const v = E.res.vista;
    const obj = E.objetivo;
    const regs = registros();
    const r = rangoPeriodo(v, hoy);
    const enP = contarEn(regs, r.desde, r.hasta);
    const antes = contarEn(regs, r.antes[0], r.antes[1]);
    const meta = objetivoPeriodo(v, r, obj, hoy);
    const pct = meta ? Math.min(100, Math.round(enP.length / meta * 100)) : 0;
    const conPlazo = enP.filter((x) => x.enPlazo !== null && x.enPlazo !== undefined);
    const plazo = conPlazo.length ? Math.round(conPlazo.filter((x) => x.enPlazo).length / conPlazo.length * 100) : null;
    const pend = visibles().filter((t) => t.estado !== 'hecha');
    const atras = pend.filter((t) => t.fecha && t.fecha < hoy);
    const masVieja = atras.reduce((a, t) => (!a || t.fecha < a ? t.fecha : a), null);
    const hab = cumplimientoHabitos(E.habs, E.marcas, r.desde, r.hasta, hoy);
    const dif = enP.length - antes.length;
    const nomAntes = { dia: 'ayer', semana: 'la semana pasada', mes: 'el mes pasado', año: 'el año pasado' }[v];
    const nomP = { dia: 'hoy', semana: 'esta semana', mes: 'este mes', año: 'este año' }[v];
    let h = '<div class="seg" role="group" aria-label="Periodo">' + [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['año', 'Año']].map((x) => '<button type="button" data-rvista="' + x[0] + '" aria-pressed="' + (v === x[0]) + '">' + x[1] + '</button>').join('') + '</div>';
    h += '<div class="card goal"><div class="ring" style="--p:' + pct + '"><b>' + enP.length + '</b></div><div class="txt"><b>' + enP.length + (meta ? ' de ' + meta : '') + ' tareas ' + nomP + '</b>' +
      '<span>Objetivo: ' + obj.dia + ' al día · ' + obj.semana + ' a la semana</span>' +
      (v !== 'dia' ? '<span>Hoy: ' + contarEn(regs, hoy, hoy).length + (esLibre(hoy, obj) ? ' (día libre)' : ' de ' + obj.dia) + '</span>' : (esLibre(hoy, obj) ? '<span>Hoy es día libre</span>' : '<span>' + (enP.length >= obj.dia ? '¡Objetivo cumplido!' : 'Te faltan ' + (obj.dia - enP.length)) + '</span>')) +
      '</div></div>';
    h += '<div class="kpis">' +
      '<div class="kpi"><div class="lbl">Hechas</div><div class="val">' + enP.length + '</div><div class="dif' + (dif > 0 ? ' up' : '') + '">' + (dif === 0 ? 'igual que ' + nomAntes : (dif > 0 ? '▲ ' + dif + ' más que ' : '▼ ' + (-dif) + ' menos que ') + nomAntes) + '</div></div>' +
      '<div class="kpi"><div class="lbl">En plazo</div><div class="val">' + (plazo === null ? '—' : plazo + '<small>%</small>') + '</div><div class="dif">' + (conPlazo.length ? conPlazo.filter((x) => x.enPlazo).length + ' de ' + conPlazo.length + ' con fecha' : 'sin tareas con fecha') + '</div></div>' +
      '<div class="kpi"><div class="lbl">Atrasadas ahora</div><div class="val' + (atras.length ? ' neg' : '') + '">' + atras.length + '</div><div class="dif">' + (masVieja ? 'la más vieja: ' + Math.round((deIso(hoy) - deIso(masVieja)) / 864e5) + ' días' : 'ninguna') + '</div></div>' +
      '<div class="kpi"><div class="lbl">Hábitos</div><div class="val">' + (hab.pct === null ? '—' : hab.pct + '<small>%</small>') + '</div><div class="dif">' + (hab.posibles ? hab.hechos + ' de ' + hab.posibles + ' cumplidos' : E.habs.length ? 'aún sin periodos cerrados' : 'sin hábitos') + '</div></div></div>';
    // Barras
    const bs = barras(v, regs, hoy);
    const metaBarra = v === 'año' ? 0 : obj.dia;
    const max = Math.max(1, metaBarra, ...bs.map((b) => b.total));
    const catsUsadas = [];
    bs.forEach((b) => Object.keys(b.porCat).forEach((c) => { if (catsUsadas.indexOf(c) < 0) catsUsadas.push(c); }));
    const titBar = { dia: 'Últimos 7 días', semana: 'Esta semana, por día', mes: MESES_L[deIso(hoy).getMonth()] + ', por día', año: deIso(hoy).getFullYear() + ', por mes' }[v];
    h += '<div class="card"><h3>' + esc(titBar) + (metaBarra ? ' <span>línea = ' + metaBarra + ' al día</span>' : '') + '</h3>' +
      '<div class="bars' + (bs.length > 12 ? ' dense' : '') + '" style="--n:' + bs.length + '">' + (metaBarra ? '<div class="goal-line" style="bottom:' + (metaBarra / max * 100) + '%"></div>' : '') +
      bs.map((b) => '<div class="col' + (b.desde === hoy ? ' hoy' : '') + '" title="' + esc(b.etiqueta + ': ' + b.total) + '">' + catsOrden().map((c) => b.porCat[c.id] ? '<i class="c-' + c.color + '" style="height:' + (b.porCat[c.id] / max * 100) + '%"></i>' : '').join('') + '</div>').join('') + '</div>' +
      '<div class="bars-x' + (bs.length > 12 ? ' dense' : '') + '" style="--n:' + bs.length + '">' + bs.map((b, i) => '<span>' + (bs.length > 12 && i % 5 && i !== bs.length - 1 ? '' : esc(b.etiqueta)) + (bs.length <= 12 ? '<br><b>' + b.total + '</b>' : '') + '</span>').join('') + '</div>' +
      (catsUsadas.length ? '<div class="legend">' + catsOrden().filter((c) => catsUsadas.indexOf(c.id) > -1).map((c) => '<span class="c-' + c.color + '">' + esc(c.nombre) + '</span>').join('') + '</div>' : '<p class="hint">Aún no hay tareas hechas en este periodo.</p>') + '</div>';
    h += '<div class="res-grid">';
    // Por categoría
    const porCat = catsOrden().map((c) => ({ c, hechas: enP.filter((x) => x.categoria === c.id).length, pend: pend.filter((t) => t.categoria === c.id).length })).filter((x) => x.hechas || x.pend);
    if (porCat.length) {
      const tope = Math.max(...porCat.map((x) => x.hechas + x.pend));
      h += '<div class="card"><h3>Por categoría <span>hechas ' + nomP + ' / pendientes</span></h3>' + porCat.map((x) => '<div class="hbar c-' + x.c.color + '"><span>' + esc(x.c.icono + ' ' + x.c.nombre) + '</span><div class="track"><i style="width:' + (x.hechas / tope * 100) + '%"></i><i class="p" style="width:' + (x.pend / tope * 100) + '%"></i></div><span class="n">' + x.hechas + ' / ' + x.pend + '</span></div>').join('') + '</div>';
    }
    // De dónde vienen
    if (enP.length) {
      const fuentes = [['propia', '✍️ Apuntadas aquí', 'personal'], ['asesor', '🌿 Asesor', 'asesor'], ['fincas', '🍋 Gestión fincas', 'fincas'], ['agro', '🚜 AgroServicios', 'servicios']].map((x) => ({ n: enP.filter((r) => r.origen === x[0]).length, et: x[1], col: catDe(x[2]).color })).filter((x) => x.n);
      const tope = Math.max(...fuentes.map((x) => x.n));
      h += '<div class="card"><h3>De dónde vienen <span>' + nomP + '</span></h3>' + fuentes.map((x) => '<div class="hbar c-' + x.col + '"><span>' + esc(x.et) + '</span><div class="track"><i style="width:' + (x.n / tope * 100) + '%"></i></div><span class="n">' + x.n + '</span></div>').join('') +
        (E.con.url ? '' : '<p class="hint">Conecta la hoja «Organizador» para contar también lo que cierras en tus apps.</p>') + '</div>';
    }
    // Mejores días
    const md = mejoresDias(regs, hoy);
    if (md.some((x) => x > 0)) {
      const tope = Math.max(...md);
      const DL = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
      h += '<div class="card"><h3>Tus mejores días <span>últimas 8 semanas</span></h3>' + md.map((x, i) => '<div class="hbar"><span>' + DL[i] + '</span><div class="track"><i style="width:' + (x / tope * 100) + '%;--c:var(--accent)"></i></div><span class="n">' + num(x) + '</span></div>').join('') + '<p class="hint">Media de tareas hechas cada día de la semana.</p></div>';
    }
    // Mapa del año
    const cuenta = porDia(regs);
    const fin = domingoDe(hoy), ini = sumarDias(lunesDe(hoy), -52 * 7);
    let celdas = '';
    for (let d = ini; d <= fin; d = sumarDias(d, 1)) { const n = cuenta[d] || 0; celdas += '<i class="' + (d > hoy ? 'fut' : n >= 6 ? 'l3' : n >= 3 ? 'l2' : n >= 1 ? 'l1' : '') + '" title="' + d + ': ' + n + '"></i>'; }
    h += '<div class="card"><h3>Último año <span>tareas hechas por día</span></h3><div class="heat" role="img" aria-label="Mapa de tareas hechas en el último año">' + celdas + '</div>' +
      '<div class="legend heat-leg"><span style="--c:var(--chip)">0</span><span style="--c:var(--accent-soft)">1-2</span><span class="l2c">3-5</span><span style="--c:var(--accent)">6 o más</span></div></div>';
    h += '</div>';
    $('#view').innerHTML = h;
    const heat = $('.heat'); if (heat) heat.scrollLeft = heat.scrollWidth;
  }
  function abrirObjetivo() {
    const o = JSON.parse(JSON.stringify(E.objetivo));
    abrirHojaBase('<section class="sheet" role="dialog" aria-modal="true" aria-labelledby="obTit"><header><h2 id="obTit">Objetivo y racha</h2><button class="x" type="button" aria-label="Cerrar" data-cerrar>✕</button></header><div class="sheet-body">' +
      '<div class="grid2"><label class="fld"><span>Tareas al día</span><input type="number" id="obDia" min="0" max="50" value="' + o.dia + '"></label><label class="fld"><span>Tareas a la semana</span><input type="number" id="obSem" min="0" max="300" value="' + o.semana + '"></label></div>' +
      '<p class="hint">La racha cuenta los días seguidos en que llegas al objetivo diario. Pon 0 para no usar objetivo.</p>' +
      '<fieldset class="fld"><legend>Días libres (no rompen la racha)</legend><div class="weekdays" id="obLib">' + DIAS_L.map((d, i) => '<button type="button" class="opt" data-d="' + (i + 1) + '" aria-pressed="' + ((o.libres || []).indexOf(i + 1) > -1) + '">' + d + '</button>').join('') + '</div></fieldset>' +
      '<fieldset class="fld"><legend>Vacaciones (tampoco rompen la racha)</legend><div class="grid2"><label class="fld"><span>Desde</span><input type="date" id="obVd" value="' + esc(o.vacaciones && o.vacaciones.desde || '') + '"></label><label class="fld"><span>Hasta</span><input type="date" id="obVh" value="' + esc(o.vacaciones && o.vacaciones.hasta || '') + '"></label></div></fieldset>' +
      '<div class="actions"><button type="button" class="btn primary" id="obOk">Guardar</button></div></div></section>');
    $('#obLib').onclick = (e) => { const b = e.target.closest('[data-d]'); if (!b) return; const d = Number(b.dataset.d); o.libres = (o.libres || []).indexOf(d) > -1 ? o.libres.filter((x) => x !== d) : (o.libres || []).concat(d).sort(); b.setAttribute('aria-pressed', String(o.libres.indexOf(d) > -1)); };
    $('#obOk').onclick = async () => {
      o.dia = Math.max(0, Math.min(50, parseInt($('#obDia').value, 10) || 0));
      o.semana = Math.max(0, Math.min(300, parseInt($('#obSem').value, 10) || 0));
      const vd = $('#obVd').value, vh = $('#obVh').value;
      o.vacaciones = vd ? { desde: vd, hasta: vh && vh >= vd ? vh : vd } : null;
      o.mod = ahoraIso();
      E.objetivo = o; await Datos.fijarAjuste('objetivo', o); marcarCambio();
      cerrarHoja(); pintar(); toast('Objetivo guardado');
    };
  }

  /* ---------- Conexión con la hoja «Organizador» (tramo 3) ---------- */
  async function llamar(accion, extra, url, clave) {
    const u = url || E.con.url, k = clave || E.con.clave;
    if (!u || !k) throw new Error('sin configurar');
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 45000);
    try {
      // Sin cabeceras: el navegador lo manda como texto y Google no pide permiso previo (CORS)
      const res = await fetch(u, { method: 'POST', body: JSON.stringify(Object.assign({ accion, clave: k }, extra || {})), signal: ctrl.signal, redirect: 'follow' });
      const j = await res.json();
      if (!j.ok && j.conflicto) return j;
      if (!j.ok) throw new Error(j.error === 'clave' ? 'la clave no coincide con la del script' : (j.error || 'error del script'));
      return j;
    } catch (err) {
      if (err.name === 'AbortError') throw new Error('el script tarda demasiado');
      if (err instanceof TypeError) throw new Error(navigator.onLine ? 'no se pudo contactar con el script (revisa la dirección)' : 'sin conexión');
      throw err;
    } finally { clearTimeout(to); }
  }

  let envioT = null;
  function marcarCambio() {
    E.con.pendiente = true;
    Crudo.fijarAjuste('pendiente', true).catch(() => {});
    if (!E.con.url) return;
    clearTimeout(envioT);
    envioT = setTimeout(juntar, 2500);
  }
  const estadoLocal = () => ({ tareas: E.tareas, categorias: E.cats, habitos: E.habs, marcas: E.marcas, objetivo: E.objetivo, borrados: E.borrados });
  function leerCopia(texto) {
    if (!texto) return null;
    const est = JSON.parse(texto);
    if (!est || est.app !== 'organizador' || !Array.isArray(est.tareas)) throw new Error('la copia de la hoja no es del Organizador');
    return est;
  }
  /** Escribe en este aparato el estado juntado (sin sellar de nuevo ni avisar de cambio). */
  async function aplicarEstado(est) {
    await tx(['tareas', 'categorias', 'habitos', 'marcas'], 'readwrite', async (t) => {
      const st = t.objectStore('tareas'), sc = t.objectStore('categorias'), sh = t.objectStore('habitos'), sm = t.objectStore('marcas');
      await Promise.all([st, sh, sm].map((x) => pedir(x.clear())).concat(est.categorias && est.categorias.length ? [pedir(sc.clear())] : []));
      await Promise.all((est.tareas || []).map((x) => pedir(st.put(x)))
        .concat((est.categorias || []).map((x) => pedir(sc.put(x))))
        .concat((est.habitos || []).map((x) => pedir(sh.put(x))))
        .concat((est.marcas || []).map((x) => pedir(sm.put(x)))));
    });
    E.borrados = est.borrados || {};
    await Crudo.fijarAjuste('borrados', E.borrados);
    if (est.objetivo) { E.objetivo = Object.assign({}, OBJETIVO_DEF, est.objetivo); await Crudo.fijarAjuste('objetivo', E.objetivo); }
    E.tareas = await Crudo.todas(); E.cats = await Crudo.categorias(); E.habs = await Crudo.habitos(); E.marcas = await Crudo.marcas();
  }
  function paqueteSubida(est) {
    const hoy = hoyIso();
    const guardar = { tareas: E.tareas, cats: E.cats, habs: E.habs, marcas: E.marcas };
    // las tablas y los calendarios salen del estado juntado
    E.tareas = est.tareas; E.cats = est.categorias && est.categorias.length ? est.categorias : E.cats; E.habs = est.habitos || []; E.marcas = est.marcas || [];
    try {
      return {
        version: VERSION_APP,
        estado: JSON.stringify(Object.assign({ app: 'organizador', version: VERSION_APP, guardado: ahoraIso() }, est)),
        tablas: tablasCopia(E.tareas, E.cats).concat(tablasHabitos(hoy)),
        cal: calendarioCopia(E.tareas, E.cats),
        calHabitos: E.habs.filter((x) => !x.archivado && x.aviso).map((x) => ({ id: x.id, nombre: x.nombre, icono: x.icono, aviso: x.aviso, inicio: x.inicio > hoy ? x.inicio : hoy, frecuencia: x.frecuencia, texto: textoFrecuencia(x.frecuencia) })),
      };
    } finally { E.tareas = guardar.tareas; E.cats = guardar.cats; E.habs = guardar.habs; E.marcas = guardar.marcas; }
  }
  /** Junta este aparato con la copia común de la hoja (bajar → juntar → subir si hace falta). */
  async function juntar() {
    if (!E.con.url) return;
    if (E.con.enviando) { E.con.otraVez = true; return; }
    if (!navigator.onLine) { E.con.error = ''; pintarCabecera(); return; }
    E.con.enviando = true; E.con.otraVez = false; pintarCabecera();
    let recibidos = 0;
    try {
      let rem = await llamar('bajar');
      for (let intento = 0; intento < 4; intento++) {
        const remoto = leerCopia(rem.estado);
        const r = fusionar(estadoLocal(), remoto, ahoraIso());
        if (r.recibidos && huella(r.estado) !== huella(estadoLocal())) { await aplicarEstado(r.estado); recibidos += r.recibidos; }
        if (!r.subir) { E.con.rev = rem.rev || 0; break; }
        const sub = await llamar('subir', Object.assign({ rev: rem.rev || 0 }, paqueteSubida(r.estado))).catch((err) => { if (/conflicto/.test(err.message)) return null; throw err; });
        if (sub && sub.ok) {
          E.con.rev = sub.rev; E.con.cal = sub.calendario || null; E.con.calH = sub.habitos || null;
          if (sub.calendario && sub.calendario.ok === false) throw new Error('Calendar: ' + sub.calendario.error);
          break;
        }
        rem = sub && sub.estado !== undefined ? sub : await llamar('bajar'); // otro aparato subió entretanto: volver a juntar
      }
      E.con.copia = ahoraIso(); E.con.pendiente = false; E.con.error = '';
      await Crudo.fijarAjuste('pendiente', false); await Crudo.fijarAjuste('copia', E.con.copia); await Crudo.fijarAjuste('rev', E.con.rev);
      if (recibidos) { pintar(); toast(recibidos === 1 ? '1 cambio recibido de tus otros aparatos' : recibidos + ' cambios recibidos de tus otros aparatos'); }
    } catch (err) {
      E.con.error = err.message || String(err);
    } finally {
      E.con.enviando = false; pintarCabecera();
      if (E.con.otraVez) setTimeout(juntar, 300);
    }
  }

  function tablasHabitos(hoy) {
    const nombre = (id) => { const h = E.habs.find((x) => x.id === id); return h ? h.nombre : id; };
    return [
      { nombre: 'Hábitos', cabecera: ['Orden', 'Icono', 'Hábito', 'Categoría', 'Frecuencia', 'Meta', 'Aviso', 'Racha', 'Mejor racha', 'Fuerza %', 'Veces', 'Empieza', 'Archivado', 'ID hábito'],
        filas: E.habs.slice().sort((a, b) => a.orden - b.orden).map((x) => { const st = statsHabito(x, E.marcas, hoy); return [String(x.orden + 1), x.icono, x.nombre, catDe(x.categoria).nombre, textoFrecuencia(x.frecuencia), x.medida ? x.medida.meta + ' ' + x.medida.unidad : '', x.aviso || '', String(st.racha), String(st.mejor), String(st.fuerza), String(st.total), x.inicio, x.archivado ? 'Sí' : 'No', x.id]; }), fechas: [11] },
      { nombre: 'Marcas de hábitos', cabecera: ['Fecha', 'Hábito', 'Estado', 'Cantidad', 'Nota', 'ID hábito'],
        filas: E.marcas.slice().sort((a, b) => (a.fecha < b.fecha ? 1 : -1)).map((m) => [m.fecha, nombre(m.habito), m.estado, m.cantidad == null ? '' : String(m.cantidad).replace('.', ','), m.nota || '', m.habito]), fechas: [0] },
    ];
  }

  let ultimaLectura = 0;
  async function leerOrganizacion(manual) {
    if (!E.con.url || E.org.leyendo) return;
    if (!navigator.onLine) { if (manual) toast('Sin conexión: ves lo leído ' + (E.org.leida ? 'a las ' + hora(E.org.leida) : 'antes')); return; }
    E.org.leyendo = true; E.org.error = ''; if (E.tab === 'tareas') pintarCabecera();
    try {
      const r = await llamar('organizacion');
      aplicarLectura(r, !manual);
      await Datos.fijarAjuste('organizacion', r);
      ultimaLectura = Date.now();
      if (manual) { const n = E.org.pendientes.length; toast('Organización al día: ' + n + (n === 1 ? ' tarea pendiente' : ' tareas pendientes')); }
    } catch (err) {
      E.org.error = err.message || String(err);
    } finally {
      E.org.leyendo = false; pintar();
    }
  }
  function aplicarLectura(r, avisar) {
    const l = leerLectura(r);
    if (avisar && E.org.leida) {
      const antes = {}; E.org.hechas.forEach((x) => { antes[x.id] = 1; });
      const nuevas = l.hechas.filter((x) => !antes[x.id]);
      if (nuevas.length) setTimeout(() => toast(nuevas.length === 1 ? '✓ «' + corto(nuevas[0].titulo, 24) + '» cerrada en ' + ORIGENES[nuevas[0].origen].corto : '✓ ' + nuevas.length + ' tareas cerradas en tus apps cuentan como hechas'), 300);
    }
    E.org.pendientes = l.pendientes; E.org.hechas = l.hechas; E.org.fuentes = l.fuentes; E.org.leida = r && r.leida || null;
    const malas = Object.keys(l.fuentes).filter((k) => !l.fuentes[k].ok && l.fuentes[k].error !== 'sin configurar');
    E.org.error = malas.length ? 'no se pudo leer ' + malas.map((k) => ORIGENES[k].nombre).join(', ') : '';
  }

  /* ---------- Ficha de una tarea de Organización ---------- */
  function abrirOrg(id) {
    const t = E.org.pendientes.concat(E.org.hechas).find((x) => x.id === id);
    if (!t) return;
    const o = ORIGENES[t.origen];
    const c = catDe(t.categoria);
    const hecha = t.estado === 'hecha';
    const fechaTxt = (f) => f ? textoDiaLargo(f) + ' de ' + MESES_L[deIso(f).getMonth()] : '';
    const filas = [['Viene de', o.nombre], ['Tipo', t.tipo],
      hecha ? ['Hecha', fechaTxt(t.hecha)] : ['Cuándo', t.fecha ? textoLimiteOrg(t, hoyIso()) + (t.semanal ? ' (hasta el domingo ' + deIso(t.fecha).getDate() + ')' : '') : 'sin fecha'],
      hecha ? ['Prevista', t.prevista ? 'semana hasta el ' + fechaTxt(t.prevista) : ''] : ['', ''],
      hecha ? ['En plazo', t.enPlazo === null ? '' : t.enPlazo ? 'Sí' : 'No'] : ['', ''],
      hecha && t.horasReales ? ['Horas reales', String(t.horasReales).replace('.', ',') + ' h'] : ['', ''],
      ['Prioridad', t.prioridad], ['Dónde', t.detalle], ['Horas previstas', t.horas ? String(t.horas).replace('.', ',') + ' h' : ''], ['Quién', t.quien], ['Apuntada', t.apuntada ? t.apuntada.split('-').reverse().join('/') : '']].filter((x) => x[1]);
    abrirHojaBase('<section class="sheet c-' + c.color + '" role="dialog" aria-modal="true" aria-labelledby="orgTit"><header><h2 id="orgTit">' + esc(t.titulo) + '</h2><button class="x" type="button" aria-label="Cerrar" data-cerrar>✕</button></header>' +
      '<div class="sheet-body"><div class="box">' + filas.map((f) => '<div><span>' + esc(f[0]) + '</span><b>' + esc(f[1]) + '</b></div>').join('') + '</div>' +
      '<p class="hint">' + (hecha ? 'Cerrada en ' + esc(o.nombre) + ': cuenta como hecha aquí y en el Resumen.' : 'Esta tarea es de ' + esc(o.nombre) + '. Al cerrarla allí pasa aquí a hechas en la siguiente lectura.') + '</p>' +
      '<div class="actions"><a class="btn primary btn-link" href="' + esc(o.url) + '" target="_blank" rel="noopener">Abrir ' + esc(o.nombre) + ' ↗</a></div></div></section>');
    setTimeout(() => { const x = $('.sheet .x'); if (x) x.focus(); }, 50);
  }

  /* ---------- Ajustes ---------- */
  function abrirAjustes() {
    const f = E.org.fuentes;
    const est = (k) => { const x = f[k]; if (!x) return '—'; if (!x.ok) return x.error === 'sin configurar' ? 'falta su ID en el script' : '⚠ ' + x.error; return 'copiada ' + (cuando(x.copiada) || '—'); };
    abrirHojaBase('<section class="sheet" role="dialog" aria-modal="true" aria-labelledby="ajTit"><header><h2 id="ajTit">Ajustes</h2><button class="x" type="button" aria-label="Cerrar" data-cerrar>✕</button></header>' +
      '<div class="sheet-body">' +
      '<h3>Tus aparatos (hoja «Organizador»)</h3>' +
      '<p class="hint">La hoja es la copia común de tu móvil, tablet y PC: cada cambio se junta solo. También lee Asesor, Gestión fincas y AgroServicios y pone los avisos en Google Calendar. En un aparato nuevo, pon la misma dirección y clave.</p>' +
      '<label class="fld"><span>Dirección del script (termina en /exec)</span><input type="url" id="ajUrl" value="' + esc(E.con.url) + '" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off"></label>' +
      '<label class="fld"><span>Clave</span><input type="text" id="ajClave" value="' + esc(E.con.clave) + '" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
      '<div class="actions two"><button type="button" class="btn" id="ajQuitar"' + (E.con.url ? '' : ' disabled') + '>Desconectar</button><button type="button" class="btn primary" id="ajProbar">Probar y activar</button></div>' +
      '<p class="hint" id="ajMsg" role="status"></p>' +
      (E.con.url ? '<div class="sep"></div><h3>Estado</h3><div class="box">' +
        '<div><span>Asesor</span><b>' + esc(est('asesor')) + '</b></div><div><span>Gestión fincas</span><b>' + esc(est('fincas')) + '</b></div><div><span>AgroServicios</span><b>' + esc(est('agro')) + '</b></div>' +
        '<div><span>Última lectura</span><b>' + esc(cuando(E.org.leida) || '—') + '</b></div>' +
        '<div><span>Copia común</span><b>' + esc(E.con.error ? '⚠ ' + E.con.error : E.con.pendiente ? 'cambios por juntar' : E.con.copia ? '☁ al día ' + cuando(E.con.copia) + ' (rev. ' + E.con.rev + ')' : '—') + '</b></div>' +
        '<div><span>Calendario «Tareas»</span><b>' + esc(E.con.cal ? (E.con.cal.ok ? E.con.cal.eventos + ' eventos' : '⚠ ' + E.con.cal.error) : '—') + '</b></div></div>' +
        '<div class="actions two"><button type="button" class="btn" id="ajLeer">Leer Organización</button><button type="button" class="btn" id="ajCopiar">Juntar ahora</button></div>' +
        '<div class="sep"></div><h3>Volver a la copia de la hoja</h3><p class="hint">Descarta lo de este aparato que no esté en la hoja y se queda con la copia común. Úsalo solo si algo se ha liado en este aparato.</p>' +
        '<div class="actions"><button type="button" class="btn danger" id="ajRestaurar">Volver a la copia de la hoja…</button></div>' : '') +
      '<div class="sep"></div><p class="small">Teclado: <b>N</b> nueva tarea · <b>H</b> nuevo hábito · <b>/</b> buscar · <b>1-4</b> pestañas · <b>Esc</b> cerrar</p><p class="small">Organizador ' + VERSION_APP + '</p></div></section>');
    const msg = (t, err) => { const m = $('#ajMsg'); m.textContent = t; m.classList.toggle('warn', !!err); };
    $('#ajProbar').onclick = async () => {
      const url = $('#ajUrl').value.trim(), clave = $('#ajClave').value.trim();
      if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(url)) { msg('La dirección debe empezar por https://script.google.com/macros/s/ y terminar en /exec', true); return; }
      if (clave.length < 8) { msg('Usa una clave de al menos 8 caracteres, la misma que en el script', true); return; }
      msg('Probando…');
      try {
        const r = await llamar('ping', null, url, clave);
        E.con.url = url; E.con.clave = clave;
        await Datos.fijarAjuste('conexion', { url, clave });
        const faltan = Object.keys(r.hojas || {}).filter((k) => !r.hojas[k]).map((k) => ORIGENES[k].nombre);
        msg('Conectado.' + (faltan.length ? ' Falta poner en el script el ID de: ' + faltan.join(', ') + '.' : ''));
        await juntar(); await leerOrganizacion(false);
        cerrarHoja(); toast(E.con.error ? 'Conectado, pero: ' + E.con.error : 'Conectado: este aparato ya está al día con la hoja');
      } catch (err) { msg('No funciona: ' + err.message, true); }
    };
    $('#ajQuitar').onclick = async () => {
      E.con = { url: '', clave: '', copia: null, pendiente: E.con.pendiente, enviando: false, error: '', cal: null };
      E.org = { pendientes: [], hechas: [], fuentes: {}, leida: null, leyendo: false, error: '' };
      await Datos.fijarAjuste('conexion', null); await Datos.fijarAjuste('organizacion', null);
      cerrarHoja(); pintar(); toast('Desconectado. Tus tareas siguen en el móvil.');
    };
    if (E.con.url) {
      $('#ajLeer').onclick = async () => { cerrarHoja(); await leerOrganizacion(true); };
      $('#ajCopiar').onclick = async () => { cerrarHoja(); await juntar(); if (!E.con.otraVez) toast(E.con.error ? 'No se pudo juntar: ' + E.con.error : '☁ Al día con tus aparatos'); };
      const br = $('#ajRestaurar');
      br.onclick = async () => {
        if (!br.classList.contains('armed')) { br.classList.add('armed'); br.textContent = 'Toca otra vez: descarta lo de este aparato'; return; }
        br.disabled = true; br.textContent = 'Cargando la copia…';
        try {
          const r = await llamar('bajar');
          const est = leerCopia(r.estado);
          if (!est) throw new Error('la hoja aún no tiene copia');
          await aplicarEstado(Object.assign({ borrados: {} }, est));
          E.con.rev = r.rev || 0; E.con.pendiente = false; E.con.copia = ahoraIso();
          await Crudo.fijarAjuste('pendiente', false); await Crudo.fijarAjuste('rev', E.con.rev);
          cerrarHoja(); pintar();
          toast('Este aparato tiene ya la copia de la hoja: ' + est.tareas.length + ' tareas' + (est.habitos ? ' y ' + est.habitos.length + ' hábitos' : ''));
        } catch (err) { br.disabled = false; br.textContent = 'Volver a la copia de la hoja…'; br.classList.remove('armed'); toast('No se pudo: ' + err.message); }
      };
    }
  }

  /* ---------- S12 Buscar ---------- */
  const normal = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function abrirBuscar() {
    abrirHojaBase('<section class="sheet sheet-buscar" role="dialog" aria-modal="true" aria-labelledby="buTit"><header><h2 id="buTit">Buscar</h2><button class="x" type="button" aria-label="Cerrar" data-cerrar>✕</button></header>' +
      '<div class="sheet-body"><label class="fld"><span>Tarea, nota, finca, cliente…</span><input type="search" id="buQ" autocomplete="off" enterkeyhint="search"></label><div id="buRes" role="region" aria-live="polite"></div></div></section>');
    const pinta = () => {
      const q = normal($('#buQ').value.trim());
      const hoy = hoyIso();
      if (q.length < 2) { $('#buRes').innerHTML = '<p class="hint">Escribe al menos 2 letras. Busca en tus tareas (también las hechas) y en las de Asesor, Gestión fincas y AgroServicios.</p>'; return; }
      const palabras = q.split(/\s+/);
      const res = visibles().filter((t) => {
        const txt = normal([t.titulo, t.notas, t.detalle, t.tipo, (t.subtareas || []).map((x) => x.texto).join(' '), catDe(t.categoria).nombre].join(' '));
        return palabras.every((p) => txt.indexOf(p) > -1);
      }).sort((a, b) => (a.estado === b.estado ? ordenTareas(a, b) : a.estado === 'hecha' ? 1 : -1));
      $('#buRes').innerHTML = res.length ? '<p class="hint">' + res.length + (res.length === 1 ? ' resultado' : ' resultados') + (res.length > 60 ? ' (se ven 60)' : '') + '</p><ul class="list">' + res.slice(0, 60).map((t) => filaTarea(t, hoy)).join('') + '</ul>' : '<div class="empty">Sin resultados.</div>';
    };
    $('#buQ').oninput = pinta;
    $('#buRes').onclick = async (e) => {
      const acc = e.target.closest('[data-acc]'); if (!acc) return;
      const id = acc.closest('[data-id]').dataset.id;
      if (acc.dataset.acc === 'check') { await completar(id); pinta(); }
      else if (acc.dataset.acc === 'star') { await destacar(id); pinta(); }
      else if (acc.dataset.acc === 'abrir') { cerrarHoja(); if (id.indexOf('org') === 0) abrirOrg(id); else abrirTarea(id); }
    };
    pinta();
    $('#buQ').focus();
  }

  /* ---------- Teclado (PC y tablet con teclado) ---------- */
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const el = e.target;
    if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
    if ($('#sheetRoot').innerHTML) return; // con un panel abierto solo vale Esc (lo gestiona el panel)
    const k = e.key;
    const ir = (tab) => { E.tab = tab; pintar(); window.scrollTo(0, 0); };
    if (k === 'n' || k === 'N') { e.preventDefault(); abrirTarea(null, E.tab === 'calendario' ? E.cal.dia : undefined); }
    else if (k === 'h' || k === 'H') { e.preventDefault(); if (E.tab !== 'habitos') ir('habitos'); editarHabito(null); }
    else if (k === '/') { e.preventDefault(); abrirBuscar(); }
    else if (k >= '1' && k <= '4') { e.preventDefault(); ir(['tareas', 'habitos', 'calendario', 'resumen'][Number(k) - 1]); }
  });

  /* ---------- Eventos ---------- */
  document.querySelector('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('.tab'); if (!b) return;
    E.tab = b.dataset.tab;
    pintar();
    window.scrollTo(0, 0);
  });
  $('#fab').addEventListener('click', () => { if (E.tab === 'habitos') editarHabito(null); else abrirTarea(null, E.tab === 'calendario' ? E.cal.dia : undefined); });
  $('#top').addEventListener('click', (e) => {
    if (e.target.closest('#btnCats')) abrirCategorias();
    if (e.target.closest('#btnObj')) abrirObjetivo();
    if (e.target.closest('#btnBuscar')) abrirBuscar();
    if (e.target.closest('#btnAjustes') || e.target.closest('[data-ir=ajustes]')) abrirAjustes();
    if (e.target.closest('[data-ir=leer]')) { leerOrganizacion(true); juntar(); }
    if (e.target.closest('#btnHoy')) { const h = hoyIso(); E.cal.dia = h; E.cal.y = deIso(h).getFullYear(); E.cal.m = deIso(h).getMonth(); pintar(); }
  });
  let largoHecho = false, largoTs = 0, filaLarga = false;
  $('#view').addEventListener('click', (e) => {
    const hz = e.target.closest('[data-horiz]');
    if (hz) { E.horizonte = Number(hz.dataset.horiz); E.verLejos = false; pintar(); Crudo.fijarAjuste('horizonte', E.horizonte).catch(() => {}); return; }
    const vl = e.target.closest('[data-verlejos]');
    if (vl) { E.verLejos = vl.dataset.verlejos === '1'; pintar(); return; }
    const nd = e.target.closest('[data-nueva-dia]');
    if (nd) { abrirTarea(null, nd.dataset.nuevaDia); return; }
    const hf = e.target.closest('[data-hfiltro]');
    if (hf) { E.habFiltro = hf.dataset.hfiltro; pintar(); return; }
    const rv = e.target.closest('[data-rvista]');
    if (rv) { E.res.vista = rv.dataset.rvista; pintar(); Datos.fijarAjuste('vistaResumen', E.res.vista).catch(() => {}); return; }
    const ha = e.target.closest('[data-hacc]');
    if (ha) {
      if (largoHecho) { largoHecho = false; if (Date.now() - largoTs < 1000 && ha.dataset.hacc === 'marcar') return; }
      const h = E.habs.find((x) => x.id === ha.closest('[data-hab]').dataset.hab);
      if (!h) return;
      if (ha.dataset.hacc === 'abrir') abrirHabito(h.id);
      else if (ha.dataset.hacc === 'marcar') tocarHabito(h, hoyIso(), false);
      else if (ha.dataset.hacc === 'dia') tocarHabito(h, ha.dataset.dia, false);
      return;
    }
    const fl = e.target.closest('[data-filtro]');
    if (fl) { E.filtro = fl.dataset.filtro; pintar(); Datos.fijarAjuste('filtro', E.filtro).catch(() => {}); return; }
    if (e.target.closest('[data-plegar]')) { E.plegadas.hechas = !E.plegadas.hechas; pintar(); return; }
    const vis = e.target.closest('[data-vista]');
    if (vis) { E.cal.vista = vis.dataset.vista; pintar(); return; }
    const mes = e.target.closest('[data-mes]');
    if (mes) {
      let m = E.cal.m + Number(mes.dataset.mes), y = E.cal.y;
      if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; }
      E.cal.m = m; E.cal.y = y;
      const hoy = hoyIso();
      E.cal.dia = hoy.slice(0, 7) === y + '-' + String(m + 1).padStart(2, '0') ? hoy : y + '-' + String(m + 1).padStart(2, '0') + '-01';
      pintar(); return;
    }
    const sem = e.target.closest('[data-semana]');
    if (sem) { E.cal.dia = sumarDias(E.cal.dia, 7 * Number(sem.dataset.semana)); const d = deIso(E.cal.dia); E.cal.y = d.getFullYear(); E.cal.m = d.getMonth(); pintar(); return; }
    const dia = e.target.closest('[data-dia]');
    if (dia) {
      E.cal.dia = dia.dataset.dia; const d = deIso(E.cal.dia); E.cal.y = d.getFullYear(); E.cal.m = d.getMonth();
      if (dia.dataset.irmes) E.cal.vista = 'mes';
      pintar(); return;
    }
    if (e.target.closest('[data-movertodas]')) { abrirMover(agrupar(cortarHorizonte(visibles(), hoyIso(), E.verLejos ? 0 : E.horizonte).ver, hoyIso(), E.filtro).atrasadas.filter((t) => !t.org).map((t) => t.id)); return; }
    const acc = e.target.closest('[data-acc]');
    if (!acc) return;
    if (filaLarga && Date.now() - largoTs < 1000) { filaLarga = false; return; }
    const id = acc.closest('[data-id]').dataset.id;
    if (acc.dataset.acc === 'check') completar(id);
    else if (acc.dataset.acc === 'star') destacar(id);
    else if (acc.dataset.acc === 'abrir') { if (id.indexOf('org') === 0) abrirOrg(id); else abrirTarea(id); }
  });
  // Mantener pulsado el botón de un hábito: saltar, «no» o cantidad
  let largoT = null;
  $('#view').addEventListener('pointerdown', (e) => {
    const b = e.target.closest('[data-hacc=marcar]'); if (!b) return;
    largoHecho = false;
    largoT = setTimeout(() => { largoHecho = true; largoTs = Date.now(); const h = E.habs.find((x) => x.id === b.closest('[data-hab]').dataset.hab); if (h) { if (navigator.vibrate) navigator.vibrate(20); abrirMarca(h, hoyIso()); } }, 500);
  });
  // Mantener pulsada una tarea propia (o clic derecho en PC): «Mover a»
  const filaPropia = (el) => { const r = el.closest('#view li.row[data-id]'); return r && !r.classList.contains('org') && !r.classList.contains('done') ? r : null; };
  let largoX = 0, largoY = 0;
  $('#view').addEventListener('pointerdown', (e) => {
    const r = filaPropia(e.target); if (!r || e.button > 0) return;
    filaLarga = false; largoX = e.clientX; largoY = e.clientY;
    clearTimeout(largoT);
    largoT = setTimeout(() => { filaLarga = true; largoTs = Date.now(); abrirMover([r.dataset.id]); }, 550);
  });
  $('#view').addEventListener('pointermove', (e) => { if (Math.abs(e.clientX - largoX) > 10 || Math.abs(e.clientY - largoY) > 10) clearTimeout(largoT); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => $('#view').addEventListener(ev, () => clearTimeout(largoT)));
  $('#view').addEventListener('contextmenu', (e) => {
    if (e.target.closest('[data-hacc=marcar]')) { e.preventDefault(); return; }
    const r = filaPropia(e.target);
    if (r) { e.preventDefault(); clearTimeout(largoT); abrirMover([r.dataset.id]); }
  });
  window.matchMedia('(min-width: 1024px)').addEventListener('change', () => pintar());
  let diaPintado = hoyIso();
  const revisarDia = () => { if (hoyIso() !== diaPintado) { diaPintado = hoyIso(); pintar(); } };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    revisarDia();
    if (E.con.url && Date.now() - ultimaLectura > 5 * 60000) leerOrganizacion(false);
    juntar();
  });
  window.addEventListener('online', () => { juntar(); leerOrganizacion(false); });
  // Con la app a la vista, cada 3 minutos se recogen los cambios de los otros aparatos
  setInterval(() => { if (!document.hidden && E.con.url) juntar(); }, 180000);
  window.addEventListener('offline', () => pintarCabecera());
  setInterval(revisarDia, 60000);

  /* ---------- Arranque ---------- */
  (async function inicio() {
    try {
      E.cats = await Datos.categorias();
      if (!E.cats.length) {
        E.cats = CATEGORIAS.map((c, i) => ({ id: c.id, nombre: c.nombre, icono: c.icono, color: c.id, orden: i, oculta: false }));
        await Crudo.guardarCategorias(E.cats); // de fábrica: sin sello (un aparato nuevo se queda con lo de la hoja)
      }
      const con = await Datos.ajuste('conexion');
      if (con && con.url) { E.con.url = con.url; E.con.clave = con.clave; }
      E.con.pendiente = !!(await Datos.ajuste('pendiente'));
      E.borrados = (await Datos.ajuste('borrados')) || {};
      E.con.rev = (await Datos.ajuste('rev')) || 0;
      E.con.copia = (await Datos.ajuste('copia')) || null;
      const cache = await Datos.ajuste('organizacion');
      if (cache && E.con.url) aplicarLectura(cache);
      E.habs = await Datos.habitos();
      E.marcas = await Datos.marcas();
      const ob = await Datos.ajuste('objetivo'); if (ob) E.objetivo = Object.assign({}, OBJETIVO_DEF, ob);
      const vr = await Datos.ajuste('vistaResumen'); if (vr) E.res.vista = vr;
      const hz = await Datos.ajuste('horizonte'); if (typeof hz === 'number') E.horizonte = hz;
      const f = await Datos.ajuste('filtro');
      if (f && (f === 'todas' || f === 'hoy' || E.cats.some((c) => c.id === f && !c.oculta))) E.filtro = f;
      await recargar();
      if (E.con.url) { leerOrganizacion(false); juntar(); }
    } catch (err) {
      $('#view').innerHTML = '<div class="notice">No se pudo abrir la base de datos del móvil: ' + esc(err && err.message ? err.message : err) + '</div>';
    }
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  })();
  window.__organizador = { VERSION_APP };
})();
