/* Organizador · proyectos (lógica pura; se prueba en Node).
   Un proyecto es una tarea grande sin fecha obligatoria. Sus tareas son tareas normales con
   «proyecto» = id del proyecto:
   - enProyecto: true → aún solo en el proyecto (sin fecha, no salen en Tareas ni en Calendar).
   - enProyecto: false → pasadas a Tareas («pasada» = día en que se pasaron); siguen ligadas al proyecto.
   - deSub: { tarea, sub } → tarea que salió de una subtarea suelta (la subtarea guarda «tarea» = su id). */
'use strict';

const ESTADOS_P = [['activo', 'Activos', 'Activo'], ['pausa', 'En pausa', 'En pausa'], ['terminado', 'Terminados', 'Terminado']];

const _ordenP = (a, b) => (a.orden || 0) - (b.orden || 0) || ((a.creada || '') < (b.creada || '') ? -1 : 1);
const _ordenItem = (a, b) => (a.ordenP || 0) - (b.ordenP || 0) || ((a.creada || '') < (b.creada || '') ? -1 : 1);

/** Proyectos ordenados como los dejó Francis (los terminados, el último terminado primero). */
function ordenarProyectos(ps) {
  return ps.slice().sort((a, b) => (a.estado === 'terminado' && b.estado === 'terminado' ? ((b.terminado || '') > (a.terminado || '') ? 1 : -1) : _ordenP(a, b)));
}

/** Tareas de un proyecto, repartidas: por hacer (aún en el proyecto), en Tareas (pendientes) y hechas. */
function itemsProyecto(pid, tareas) {
  const mias = tareas.filter((t) => t.proyecto === pid && !t.org);
  return {
    porHacer: mias.filter((t) => t.enProyecto && t.estado !== 'hecha').sort(_ordenItem),
    enTareas: mias.filter((t) => !t.enProyecto && t.estado !== 'hecha').sort((a, b) => ((a.fecha || '9') < (b.fecha || '9') ? -1 : (a.fecha || '9') > (b.fecha || '9') ? 1 : _ordenItem(a, b))),
    hechas: mias.filter((t) => t.estado === 'hecha').sort((a, b) => ((b.hecha || '') > (a.hecha || '') ? 1 : -1)),
  };
}

/** Estado de una subtarea dentro del proyecto: hecha (por sí o por su tarea en Tareas) y la tarea ligada si sigue viva. */
function estadoSub(s, padre, tareas) {
  const ligada = s.tarea ? tareas.find((t) => t.id === s.tarea) : null;
  return { ligada: ligada || null, hecha: !!(padre && padre.estado === 'hecha') || !!s.hecha || !!(ligada && ligada.estado === 'hecha') };
}

/** Avance: cada tarea cuenta 1, o lo que sumen sus subtareas si tiene; las que salieron de una subtarea ya cuentan en ella. */
function avanceProyecto(pid, tareas) {
  const mias = tareas.filter((t) => t.proyecto === pid && !t.org);
  let total = 0, hechas = 0;
  mias.forEach((t) => {
    if (t.deSub && mias.some((p) => p.id === t.deSub.tarea && (p.subtareas || []).some((s) => s.id === t.deSub.sub))) return;
    const subs = t.subtareas || [];
    if (!subs.length) { total++; if (t.estado === 'hecha') hechas++; return; }
    subs.forEach((s) => { total++; if (estadoSub(s, t, tareas).hecha) hechas++; });
  });
  const it = itemsProyecto(pid, tareas);
  return { total, hechas, pct: total ? Math.round(hechas / total * 100) : 0, porHacer: it.porHacer.length, enTareas: it.enTareas.length };
}

/** Lo que se ha movido en un proyecto entre dos días (incluidos): sacadas a Tareas y hechas. */
function semanaProyecto(pid, tareas, desde, hasta) {
  const mias = tareas.filter((t) => t.proyecto === pid && !t.org);
  return {
    sacadas: mias.filter((t) => t.pasada && t.pasada >= desde && t.pasada <= hasta).length,
    hechas: mias.filter((t) => t.estado === 'hecha' && t.hecha && t.hecha >= desde && t.hecha <= hasta).length,
  };
}

/**
 * Pasa a Tareas lo elegido con un día (o null = sin fecha).
 * sel: claves 't:<idTarea>' o 's:<idTarea>:<idSub>'. Devuelve { cambiadas: [tareas a guardar], nuevas: n }.
 * Si se elige una tarea y también alguna de sus subtareas, la subtarea viaja dentro de la tarea.
 */
function pasarATareas(sel, tareas, fecha, hoy, ahora, nuevoIdFn) {
  const porId = {};
  tareas.forEach((t) => { porId[t.id] = t; });
  const enteras = sel.filter((k) => k.indexOf('t:') === 0).map((k) => k.slice(2));
  const out = {};
  let nuevas = 0;
  enteras.forEach((id) => {
    const t = porId[id];
    if (!t || t.estado === 'hecha') return;
    out[id] = Object.assign({}, t, { enProyecto: false, fecha: fecha || null, hora: fecha ? t.hora || null : null, pasada: hoy, modificada: ahora });
  });
  sel.filter((k) => k.indexOf('s:') === 0).forEach((k) => {
    const partes = k.split(':');
    const tid = partes[1], sid = partes[2];
    if (enteras.indexOf(tid) > -1) return;
    const padre = out[tid] || porId[tid];
    if (!padre) return;
    const s = (padre.subtareas || []).find((x) => x.id === sid);
    if (!s || s.hecha || (s.tarea && porId[s.tarea])) return;
    const id = nuevoIdFn('ta');
    const nueva = {
      id, titulo: s.texto, categoria: padre.categoria, fecha: fecha || null, hora: null, prioridad: padre.prioridad || 'Media',
      aviso: null, repetir: null, notas: '', subtareas: [], destacada: false, estado: 'pendiente', hecha: null, orden: 0,
      proyecto: padre.proyecto, enProyecto: false, pasada: hoy, deSub: { tarea: padre.id, sub: s.id }, creada: ahora, modificada: ahora,
    };
    out[id] = nueva;
    nuevas++;
    const p2 = Object.assign({}, padre, { subtareas: padre.subtareas.map((x) => (x.id === sid ? Object.assign({}, x, { tarea: id }) : x)), modificada: ahora });
    out[padre.id] = p2;
  });
  return { cambiadas: Object.keys(out).map((k) => out[k]), nuevas };
}

/**
 * Nuevo orden tras arrastrar. todos = lista completa ya ordenada; ids = el trozo visible en su orden nuevo.
 * Los del trozo ocupan los mismos huecos que tenían; devuelve [{ id, orden }] de los que cambian.
 */
function reordenar(todos, ids, campo) {
  const huecos = [];
  todos.forEach((x, i) => { if (ids.indexOf(x.id) > -1) huecos.push(i); });
  const nuevo = todos.slice();
  huecos.forEach((pos, j) => { nuevo[pos] = todos.find((x) => x.id === ids[j]); });
  const cambios = [];
  nuevo.forEach((x, i) => { if ((x[campo] || 0) !== i || todos[i] !== x) cambios.push({ id: x.id, orden: i }); });
  return cambios;
}

/** Busca en nombre, objetivo, notas y tareas del proyecto. */
function buscarProyectos(ps, tareas, q, normalFn) {
  const n = normalFn || ((s) => String(s || '').toLowerCase());
  const palabras = n(q).trim().split(/\s+/).filter(Boolean);
  if (!palabras.length) return ps;
  return ps.filter((p) => {
    const txt = n([p.nombre, p.objetivo, p.notas].concat(tareas.filter((t) => t.proyecto === p.id).map((t) => t.titulo + ' ' + (t.subtareas || []).map((s) => s.texto).join(' '))).join(' '));
    return palabras.every((w) => txt.indexOf(w) > -1);
  });
}

/** Valida un proyecto del formulario. */
function validarProyecto(f) {
  const nombre = String(f.nombre || '').replace(/\s+/g, ' ').trim();
  if (!nombre) return { ok: false, error: 'Ponle nombre al proyecto' };
  if (nombre.length > 120) return { ok: false, error: 'Máximo 120 letras' };
  const estado = ESTADOS_P.some((e) => e[0] === f.estado) ? f.estado : 'activo';
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(f.fechaObjetivo || '') ? f.fechaObjetivo : null;
  return { ok: true, proyecto: { nombre, objetivo: String(f.objetivo || '').trim().slice(0, 300), notas: String(f.notas || '').slice(0, 4000), fechaObjetivo: fecha, estado } };
}

/** Pestaña «Proyectos» de la hoja (espejo). */
function tablaProyectos(ps, tareas) {
  const est = (e) => (ESTADOS_P.find((x) => x[0] === e) || ESTADOS_P[0])[2];
  return {
    nombre: 'Proyectos',
    cabecera: ['Orden', 'Proyecto', 'Estado', 'Fecha objetivo', 'Avance %', 'Hechas', 'Total', 'Por hacer', 'En Tareas', 'Siguiente', 'Objetivo', 'Creado', 'Terminado', 'ID proyecto'],
    filas: ordenarProyectos(ps).map((p, i) => {
      const a = avanceProyecto(p.id, tareas);
      const sig = itemsProyecto(p.id, tareas).porHacer[0];
      return [String(i + 1), p.nombre, est(p.estado), p.fechaObjetivo || '', a.pct, a.hechas, a.total, a.porHacer, a.enTareas, sig ? sig.titulo : '', p.objetivo || '', (p.creada || '').slice(0, 10), p.terminado || '', p.id];
    }),
    fechas: [3, 11, 12],
  };
}

if (typeof module !== 'undefined') module.exports = { ESTADOS_P, ordenarProyectos, itemsProyecto, estadoSub, avanceProyecto, semanaProyecto, pasarATareas, reordenar, buscarProyectos, validarProyecto, tablaProyectos };
