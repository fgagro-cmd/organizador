/* Organizador · app. Tramos 1 y 2: tareas, detalle, avisos, repetición, subtareas, categorías y calendario.
   Lógica pura en logic.js (probada en Node). */
'use strict';
(function () {
  const VERSION_APP = '0.3.0';

  /* ---------- Datos: IndexedDB ---------- */
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((ok, mal) => {
      const r = indexedDB.open('organizador', 2);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('tareas')) {
          const s = d.createObjectStore('tareas', { keyPath: 'id' });
          s.createIndex('categoria', 'categoria'); s.createIndex('fecha', 'fecha'); s.createIndex('estado', 'estado');
        }
        if (!d.objectStoreNames.contains('ajustes')) d.createObjectStore('ajustes', { keyPath: 'clave' });
        if (!d.objectStoreNames.contains('categorias')) d.createObjectStore('categorias', { keyPath: 'id' });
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
    ajuste: (clave) => tx('ajustes', 'readonly', (t) => pedir(t.objectStore('ajustes').get(clave))).then((r) => (r ? r.valor : undefined)),
    fijarAjuste: (clave, valor) => tx('ajustes', 'readwrite', (t) => pedir(t.objectStore('ajustes').put({ clave, valor }))),
  };

  // Cada cambio en tareas o categorías deja la copia pendiente de enviar
  ['guardar', 'borrar', 'guardarCategorias'].forEach((k) => {
    const f = Datos[k];
    Datos[k] = (...a) => f(...a).then((r) => { marcarCambio(); return r; });
  });

  /* ---------- Estado y utilidades ---------- */
  const hoy0 = hoyIso();
  const E = {
    tab: 'tareas', filtro: 'todas', tareas: [], cats: [], plegadas: { hechas: false },
    org: { pendientes: [], hechas: [], fuentes: {}, leida: null, leyendo: false, error: '' },
    con: { url: '', clave: '', copia: null, pendiente: false, enviando: false, error: '', cal: null },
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
  const visibles = () => E.tareas.concat(E.org.pendientes);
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
    const copia = E.con.enviando ? 'copiando…' : E.con.error ? '⚠ copia: ' + E.con.error : E.con.pendiente ? 'copia pendiente' : E.con.copia ? 'copia ' + cuando(E.con.copia) : '';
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
      h = '<div class="top-row"><h1>Organizador</h1><span class="top-btns"><button class="icon-btn" type="button" id="btnAjustes" aria-label="Ajustes y conexión"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg></button><button class="icon-btn" type="button" id="btnCats" aria-label="Editar categorías"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button></span></div>' +
        '<div class="total"><span>Para hoy · ' + esc(textoDiaLargo(hoy)) + '</span><strong>' + paraHoy + '</strong></div>' +
        '<div class="total sub-total"><span>' + (atras ? atras + (atras === 1 ? ' atrasada' : ' atrasadas') + ' · ' : '') + pend.length + ' pendientes en total</span></div>' + lineaEstado();
    } else if (E.tab === 'calendario') {
      const enMes = visibles().filter((t) => t.estado !== 'hecha').filter((t) => t.fecha && t.fecha.slice(0, 7) === E.cal.y + '-' + String(E.cal.m + 1).padStart(2, '0')).length;
      h = '<div class="top-row"><h1>Calendario</h1><button class="icon-btn" type="button" id="btnHoy" aria-label="Ir a hoy">Hoy</button></div>' +
        '<div class="total"><span>Pendientes en ' + MESES_L[E.cal.m] + '</span><strong>' + enMes + '</strong></div>';
    } else {
      h = '<div class="top-row"><h1>' + ({ habitos: 'Hábitos', resumen: 'Resumen' })[E.tab] + '</h1></div>';
    }
    $('#top').innerHTML = h;
  }

  /* ---------- Fila de tarea ---------- */
  function filaOrg(t, hoy, opts) {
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
  function pintarTareas() {
    const hoy = hoyIso();
    const todas = visibles();
    const cont = contadores(todas, hoy, E.cats);
    const filtros = [{ id: 'todas', txt: 'Todas' }, { id: 'hoy', txt: 'Hoy' }].concat(catsVisibles().map((c) => ({ id: c.id, txt: c.icono + ' ' + c.nombre, cls: 'c-' + c.color })));
    let h = '<nav class="chips" aria-label="Filtrar por categoría">' + filtros.map((f) =>
      '<button class="chip ' + (f.cls || '') + '" type="button" aria-pressed="' + (E.filtro === f.id) + '" data-filtro="' + esc(f.id) + '">' + esc(f.txt) + (cont[f.id] ? ' <small>' + cont[f.id] + '</small>' : '') + '</button>').join('') + '</nav>';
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
        ' <span>' + lista.length + '</span></h2>';
      if (!plegada) h += '<ul class="list">' + lista.map((t) => filaTarea(t, hoy)).join('') + '</ul>';
    });
    if (!hay) {
      const c = E.cats.find((x) => x.id === E.filtro);
      h += '<div class="empty">' + (todas.length ? 'Nada pendiente' + (c ? ' en ' + esc(c.nombre) : E.filtro === 'hoy' ? ' para hoy' : ' aquí') + '.' : 'Aún no hay tareas.') + '<br>Toca <b>+ Tarea</b> para apuntar algo.</div>';
    }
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
      h += ts.length ? '<ul class="list">' + ts.map((t) => filaTarea(t, hoy, { sinFecha: true })).join('') + '</ul>' : '<div class="empty">Día libre.<br>Toca <b>+ Tarea</b> para apuntar algo este día.</div>';
      const sinFecha = E.tareas.filter((t) => t.estado !== 'hecha' && !t.fecha).length;
      if (sinFecha) h += '<p class="hint cal-hint">Hay ' + sinFecha + (sinFecha === 1 ? ' tarea' : ' tareas') + ' sin fecha en la pestaña Tareas.</p>';
    } else {
      const lunes = lunesDe(dia);
      const dom = sumarDias(lunes, 6);
      const tit = deIso(lunes).getDate() + ' ' + MESES_L[deIso(lunes).getMonth()].slice(0, 3) + ' – ' + deIso(dom).getDate() + ' ' + MESES_L[deIso(dom).getMonth()].slice(0, 3);
      h += '<div class="cal cal-week"><div class="cal-head"><button type="button" data-semana="-1" aria-label="Semana anterior">‹</button><span>' + tit + '</span><button type="button" data-semana="1" aria-label="Semana siguiente">›</button></div></div>';
      for (let i = 0; i < 7; i++) {
        const d = sumarDias(lunes, i);
        const ts = tareasDelDia(visibles(), d);
        h += '<h2 class="day' + (d === hoy ? ' is-today' : '') + '"><button type="button" class="fold" data-dia="' + d + '" data-irmes="1">' + esc((d === hoy ? 'Hoy · ' : '') + textoDiaLargo(d)) + '</button> <span>' + (ts.length || '') + '</span></h2>';
        h += ts.length ? '<ul class="list">' + ts.map((t) => filaTarea(t, hoy, { sinFecha: true })).join('') + '</ul>' : '<p class="hint week-empty">—</p>';
      }
    }
    $('#view').innerHTML = h;
  }

  function pintarProximamente(texto) { $('#view').innerHTML = '<div class="empty">' + texto + '</div>'; }

  function pintarFab() {
    const fab = $('#fab');
    fab.hidden = !(E.tab === 'tareas' || E.tab === 'calendario') || !!$('#sheetRoot').innerHTML;
    const d = E.cal.dia;
    fab.lastChild.textContent = E.tab === 'calendario' && E.cal.vista === 'mes' ? 'Tarea el ' + deIso(d).getDate() + ' ' + MESES_L[deIso(d).getMonth()].slice(0, 3) : 'Tarea';
  }

  function pintar() {
    document.querySelectorAll('.tab').forEach((b) => { if (b.dataset.tab === E.tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    pintarCabecera();
    if (E.tab === 'tareas') pintarTareas();
    else if (E.tab === 'calendario') pintarCalendario();
    else if (E.tab === 'habitos') pintarProximamente('Aquí irán tus hábitos diarios, semanales y mensuales.<br>Llega en el tramo 4.');
    else pintarProximamente('Aquí irá el panel de seguimiento: objetivo, racha y gráficos.<br>Llega en el tramo 4.');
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
    setTimeout(() => { if (!t) $('#fTit').focus(); else $('#hojaTit').focus && $('.sheet .x').focus(); }, 50);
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
    Datos.fijarAjuste('pendiente', true).catch(() => {});
    if (!E.con.url) return;
    clearTimeout(envioT);
    envioT = setTimeout(enviar, 1500);
  }
  async function enviar() {
    if (!E.con.url || E.con.enviando) return;
    if (!navigator.onLine) { E.con.error = ''; pintarCabecera(); return; }
    E.con.enviando = true; pintarCabecera();
    try {
      const estado = JSON.stringify({ app: 'organizador', version: VERSION_APP, guardado: ahoraIso(), tareas: E.tareas, categorias: E.cats });
      const r = await llamar('sincronizar', { tablas: tablasCopia(E.tareas, E.cats), estado, cal: calendarioCopia(E.tareas, E.cats) });
      E.con.copia = r.fecha || ahoraIso(); E.con.pendiente = false; E.con.error = '';
      E.con.cal = r.calendario || null;
      if (r.calendario && r.calendario.ok === false) E.con.error = 'Calendar: ' + r.calendario.error;
      await Datos.fijarAjuste('pendiente', false); await Datos.fijarAjuste('copia', E.con.copia);
    } catch (err) {
      E.con.error = err.message || String(err);
    } finally {
      E.con.enviando = false; pintarCabecera();
    }
  }

  let ultimaLectura = 0;
  async function leerOrganizacion(manual) {
    if (!E.con.url || E.org.leyendo) return;
    if (!navigator.onLine) { if (manual) toast('Sin conexión: ves lo leído ' + (E.org.leida ? 'a las ' + hora(E.org.leida) : 'antes')); return; }
    E.org.leyendo = true; E.org.error = ''; if (E.tab === 'tareas') pintarCabecera();
    try {
      const r = await llamar('organizacion');
      aplicarLectura(r);
      await Datos.fijarAjuste('organizacion', r);
      ultimaLectura = Date.now();
      if (manual) { const n = E.org.pendientes.length; toast('Organización al día: ' + n + (n === 1 ? ' tarea pendiente' : ' tareas pendientes')); }
    } catch (err) {
      E.org.error = err.message || String(err);
    } finally {
      E.org.leyendo = false; pintar();
    }
  }
  function aplicarLectura(r) {
    const l = leerLectura(r);
    E.org.pendientes = l.pendientes; E.org.hechas = l.hechas; E.org.fuentes = l.fuentes; E.org.leida = r && r.leida || null;
    const malas = Object.keys(l.fuentes).filter((k) => !l.fuentes[k].ok && l.fuentes[k].error !== 'sin configurar');
    E.org.error = malas.length ? 'no se pudo leer ' + malas.map((k) => ORIGENES[k].nombre).join(', ') : '';
  }

  /* ---------- Ficha de una tarea de Organización ---------- */
  function abrirOrg(id) {
    const t = E.org.pendientes.find((x) => x.id === id);
    if (!t) return;
    const o = ORIGENES[t.origen];
    const c = catDe(t.categoria);
    const filas = [['Viene de', o.nombre], ['Tipo', t.tipo], ['Cuándo', t.fecha ? textoLimiteOrg(t, hoyIso()) + (t.semanal ? ' (hasta el domingo ' + deIso(t.fecha).getDate() + ')' : '') : 'sin fecha'],
      ['Prioridad', t.prioridad], ['Dónde', t.detalle], ['Horas previstas', t.horas ? String(t.horas).replace('.', ',') + ' h' : ''], ['Quién', t.quien], ['Apuntada', t.apuntada ? t.apuntada.split('-').reverse().join('/') : '']].filter((x) => x[1]);
    abrirHojaBase('<section class="sheet c-' + c.color + '" role="dialog" aria-modal="true" aria-labelledby="orgTit"><header><h2 id="orgTit">' + esc(t.titulo) + '</h2><button class="x" type="button" aria-label="Cerrar" data-cerrar>✕</button></header>' +
      '<div class="sheet-body"><div class="box">' + filas.map((f) => '<div><span>' + esc(f[0]) + '</span><b>' + esc(f[1]) + '</b></div>').join('') + '</div>' +
      '<p class="hint">Esta tarea es de ' + esc(o.nombre) + '. Se cierra allí y desaparece de aquí en la siguiente lectura.</p>' +
      '<div class="actions"><a class="btn primary btn-link" href="' + esc(o.url) + '" target="_blank" rel="noopener">Abrir ' + esc(o.nombre) + ' ↗</a></div></div></section>');
    setTimeout(() => { const x = $('.sheet .x'); if (x) x.focus(); }, 50);
  }

  /* ---------- Ajustes ---------- */
  function abrirAjustes() {
    const f = E.org.fuentes;
    const est = (k) => { const x = f[k]; if (!x) return '—'; if (!x.ok) return x.error === 'sin configurar' ? 'falta su ID en el script' : '⚠ ' + x.error; return 'copiada ' + (cuando(x.copiada) || '—'); };
    abrirHojaBase('<section class="sheet" role="dialog" aria-modal="true" aria-labelledby="ajTit"><header><h2 id="ajTit">Ajustes</h2><button class="x" type="button" aria-label="Cerrar" data-cerrar>✕</button></header>' +
      '<div class="sheet-body">' +
      '<h3>Conexión con la hoja «Organizador»</h3>' +
      '<p class="hint">Copia de seguridad, lectura de Asesor, Gestión fincas y AgroServicios, y avisos en Google Calendar. Los pasos están en el README del repositorio.</p>' +
      '<label class="fld"><span>Dirección del script (termina en /exec)</span><input type="url" id="ajUrl" value="' + esc(E.con.url) + '" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off"></label>' +
      '<label class="fld"><span>Clave</span><input type="text" id="ajClave" value="' + esc(E.con.clave) + '" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
      '<div class="actions two"><button type="button" class="btn" id="ajQuitar"' + (E.con.url ? '' : ' disabled') + '>Desconectar</button><button type="button" class="btn primary" id="ajProbar">Probar y activar</button></div>' +
      '<p class="hint" id="ajMsg" role="status"></p>' +
      (E.con.url ? '<div class="sep"></div><h3>Estado</h3><div class="box">' +
        '<div><span>Asesor</span><b>' + esc(est('asesor')) + '</b></div><div><span>Gestión fincas</span><b>' + esc(est('fincas')) + '</b></div><div><span>AgroServicios</span><b>' + esc(est('agro')) + '</b></div>' +
        '<div><span>Última lectura</span><b>' + esc(cuando(E.org.leida) || '—') + '</b></div>' +
        '<div><span>Última copia</span><b>' + esc(E.con.pendiente ? 'pendiente' : (cuando(E.con.copia) || '—')) + '</b></div>' +
        '<div><span>Calendario «Tareas»</span><b>' + esc(E.con.cal ? (E.con.cal.ok ? E.con.cal.eventos + ' eventos' : '⚠ ' + E.con.cal.error) : '—') + '</b></div></div>' +
        '<div class="actions two"><button type="button" class="btn" id="ajLeer">Leer Organización</button><button type="button" class="btn" id="ajCopiar">Copiar ahora</button></div>' +
        '<div class="sep"></div><h3>Restaurar</h3><p class="hint">Trae las tareas y categorías guardadas en la hoja. Sustituye lo que hay en este móvil.</p>' +
        '<div class="actions"><button type="button" class="btn danger" id="ajRestaurar">Restaurar desde la hoja</button></div>' : '') +
      '<div class="sep"></div><p class="small">Organizador ' + VERSION_APP + '</p></div></section>');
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
        await enviar(); await leerOrganizacion(false);
        cerrarHoja(); toast('Conectado con la hoja «Organizador»');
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
      $('#ajCopiar').onclick = async () => { cerrarHoja(); await enviar(); toast(E.con.error ? 'No se pudo copiar: ' + E.con.error : 'Copiado en la hoja'); };
      const br = $('#ajRestaurar');
      br.onclick = async () => {
        if (!br.classList.contains('armed')) { br.classList.add('armed'); br.textContent = 'Toca otra vez: sustituye lo del móvil'; return; }
        br.disabled = true; br.textContent = 'Restaurando…';
        try {
          const r = await llamar('estado');
          const est = JSON.parse(r.estado);
          if (!est || est.app !== 'organizador' || !Array.isArray(est.tareas)) throw new Error('la copia no es del Organizador');
          await tx(['tareas', 'categorias'], 'readwrite', async (t) => {
            const st = t.objectStore('tareas'), sc = t.objectStore('categorias');
            await pedir(st.clear());
            const cs = Array.isArray(est.categorias) && est.categorias.length ? est.categorias : null;
            if (cs) await pedir(sc.clear());
            await Promise.all(est.tareas.map((x) => pedir(st.put(x))).concat((cs || []).map((c) => pedir(sc.put(c)))));
          });
          E.cats = await Datos.categorias();
          E.con.pendiente = false; await Datos.fijarAjuste('pendiente', false);
          cerrarHoja(); await recargar();
          toast('Restauradas ' + est.tareas.length + ' tareas (copia del ' + cuando(r.fecha) + ')');
        } catch (err) { br.disabled = false; br.textContent = 'Restaurar desde la hoja'; br.classList.remove('armed'); toast('No se pudo restaurar: ' + err.message); }
      };
    }
  }

  /* ---------- Eventos ---------- */
  document.querySelector('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('.tab'); if (!b) return;
    E.tab = b.dataset.tab;
    pintar();
    window.scrollTo(0, 0);
  });
  $('#fab').addEventListener('click', () => abrirTarea(null, E.tab === 'calendario' ? E.cal.dia : undefined));
  $('#top').addEventListener('click', (e) => {
    if (e.target.closest('#btnCats')) abrirCategorias();
    if (e.target.closest('#btnAjustes') || e.target.closest('[data-ir=ajustes]')) abrirAjustes();
    if (e.target.closest('[data-ir=leer]')) { leerOrganizacion(true); if (E.con.pendiente || E.con.error) enviar(); }
    if (e.target.closest('#btnHoy')) { const h = hoyIso(); E.cal.dia = h; E.cal.y = deIso(h).getFullYear(); E.cal.m = deIso(h).getMonth(); pintar(); }
  });
  $('#view').addEventListener('click', (e) => {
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
    const acc = e.target.closest('[data-acc]');
    if (!acc) return;
    const id = acc.closest('[data-id]').dataset.id;
    if (acc.dataset.acc === 'check') completar(id);
    else if (acc.dataset.acc === 'star') destacar(id);
    else if (acc.dataset.acc === 'abrir') { if (id.indexOf('org-') === 0) abrirOrg(id); else abrirTarea(id); }
  });
  let diaPintado = hoyIso();
  const revisarDia = () => { if (hoyIso() !== diaPintado) { diaPintado = hoyIso(); pintar(); } };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    revisarDia();
    if (E.con.url && Date.now() - ultimaLectura > 5 * 60000) leerOrganizacion(false);
    if (E.con.pendiente) enviar();
  });
  window.addEventListener('online', () => { if (E.con.pendiente) enviar(); leerOrganizacion(false); });
  window.addEventListener('offline', () => pintarCabecera());
  setInterval(revisarDia, 60000);

  /* ---------- Arranque ---------- */
  (async function inicio() {
    try {
      E.cats = await Datos.categorias();
      if (!E.cats.length) {
        E.cats = CATEGORIAS.map((c, i) => ({ id: c.id, nombre: c.nombre, icono: c.icono, color: c.id, orden: i, oculta: false }));
        await Datos.guardarCategorias(E.cats);
      }
      const con = await Datos.ajuste('conexion');
      if (con && con.url) { E.con.url = con.url; E.con.clave = con.clave; }
      E.con.pendiente = !!(await Datos.ajuste('pendiente'));
      E.con.copia = (await Datos.ajuste('copia')) || null;
      const cache = await Datos.ajuste('organizacion');
      if (cache && E.con.url) aplicarLectura(cache);
      const f = await Datos.ajuste('filtro');
      if (f && (f === 'todas' || f === 'hoy' || E.cats.some((c) => c.id === f && !c.oculta))) E.filtro = f;
      await recargar();
      if (E.con.url) { leerOrganizacion(false); if (E.con.pendiente) enviar(); }
    } catch (err) {
      $('#view').innerHTML = '<div class="notice">No se pudo abrir la base de datos del móvil: ' + esc(err && err.message ? err.message : err) + '</div>';
    }
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  })();
  window.__organizador = { VERSION_APP };
})();
