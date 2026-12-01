/**
 * Organizador · receptor para Google Sheets
 *
 * 0) Desde el Organizador 0.5.0, la pestaña oculta _copia es la COPIA COMÚN de todos tus aparatos (móvil, tablet, PC):
 *    cada aparato la baja («bajar»), la junta con lo suyo y, si hay algo nuevo, la sube («subir») con el número
 *    de revisión con que la bajó. Si otro aparato subió entretanto, se le devuelve la copia nueva para que vuelva a juntar.
 *
 * 1) Recibe de la app el estado completo y lo refleja en estas pestañas:
 *    Tareas         -> tareas propias pendientes
 *    Tareas hechas  -> tareas propias terminadas (Hecha, Semana prevista, En plazo), con las columnas que entiende la Vista única
 *    Subtareas      -> pasos de cada tarea
 *    Categorías     -> tus categorías
 *    Hábitos        -> tus hábitos con su racha, fuerza y veces
 *    Marcas de hábitos -> lo que marcaste cada día (hecho, no, saltado, cantidad)
 *    Proyectos      -> tus proyectos con su avance (desde 0.6.0; con un script anterior esta pestaña no sale y no pasa nada)
 *    _copia         -> copia completa para restaurar la app (oculta; no tocar)
 *    La hoja es un espejo: la app reescribe estas pestañas en cada envío. No escribas dentro.
 *
 * 2) Lee (solo lee, nunca escribe) las pestañas «Tareas» y «Tareas hechas» de tus hojas
 *    Asesor, Stock Fincas y agroservicios, para que la app las enseñe junto a tus tareas.
 *    Pon sus ID en HOJAS (el ID es lo que va entre /d/ y /edit en la dirección de cada hoja).
 *
 * 3) Copia tus tareas propias pendientes con fecha al calendario de Google «Tareas»:
 *    con hora, un evento de 30 min a esa hora; sin hora, un evento de todo el día. Con el aviso que elijas.
 *    Manda la app: lo que cambies a mano en Calendar se rehace en el siguiente envío.
 *    Permiso: ejecuta una vez «autorizar» desde el editor (▶).
 *
 * 4) Los hábitos con aviso van al calendario «Hábitos» (aparte del tuyo) como evento repetitivo a su hora,
 *    con aviso a la hora. Cada día, días concretos o un día al mes se repiten así; «X veces por semana/mes»
 *    y «cada N días» llevan aviso diario (o cada N días). Al quitar el aviso o archivar el hábito, se borra.
 */

const CLAVE = 'CAMBIA-ESTA-CLAVE'; // la misma que escribes en la app (⚙ Ajustes → Conexión)
const HOJAS = {
  asesor: 'PEGA-AQUI-EL-ID-DE-LA-HOJA-ASESOR',
  fincas: 'PEGA-AQUI-EL-ID-DE-LA-HOJA-STOCK-FINCAS',
  agro: 'PEGA-AQUI-EL-ID-DE-LA-HOJA-AGROSERVICIOS',
};
const DIAS_HECHAS = 400; // cuántos días atrás se leen las tareas hechas de cada app (para el Resumen)

const PERMITIDAS = ['Tareas', 'Tareas hechas', 'Subtareas', 'Categorías', 'Hábitos', 'Marcas de hábitos', 'Proyectos'];
const CAL_HABITOS = 'Hábitos';
const CAL_NOMBRE = 'Tareas';
const COPIA = '_copia';
const COLOR = '#1f6f43';
const VERSION_MINIMA = '0.5.0'; // las apps más antiguas no pueden subir (pisarían la copia común)
const PRIO_ICONO = { Alta: '🔴', Media: '🟠', Baja: '🟢' };

function doGet() {
  return salida({ ok: true, mensaje: 'Organizador: receptor activo' });
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return salida({ ok: false, error: 'petición no válida' }); }
  if (!req || req.clave !== CLAVE) return salida({ ok: false, error: 'clave' });
  try {
    if (req.accion === 'ping') return salida({ ok: true, hojas: hojasConfiguradas() });
    if (req.accion === 'organizacion') return salida(leerOrganizacion());
    if (req.accion === 'sincronizar') return salida({ ok: false, error: 'Actualiza el Organizador a la versión ' + VERSION_MINIMA + ': ciérralo y ábrelo con conexión' });
    if (req.accion === 'estado' || req.accion === 'bajar' || req.accion === 'subir') {
      const lock = LockService.getScriptLock();
      lock.waitLock(25000);
      try {
        if (req.accion === 'subir') return salida(subir(req));
        return salida(leerEstado());
      } finally { lock.releaseLock(); }
    }
    return salida({ ok: false, error: 'accion desconocida' });
  } catch (err) {
    return salida({ ok: false, error: String((err && err.message) || err) });
  }
}

function salida(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function hoja(nombre) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(nombre) || ss.insertSheet(nombre);
}

function zona() { return SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone() || Session.getScriptTimeZone(); }

function aFecha(iso) { return Utilities.parseDate(String(iso), zona(), 'yyyy-MM-dd'); }

/* ---------- 1) Espejo y copia ---------- */
function escribirTabla(t) {
  const cab = t.cabecera;
  const filas = (t.filas || []).map(function (r) {
    const x = r.slice(0, cab.length);
    while (x.length < cab.length) x.push('');
    (t.fechas || []).forEach(function (i) { if (x[i]) x[i] = aFecha(x[i]); });
    return x;
  });
  const sh = hoja(t.nombre);
  sh.clear();
  sh.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground(COLOR).setFontColor('#ffffff');
  sh.setFrozenRows(1);
  if (filas.length) {
    const rng = sh.getRange(2, 1, filas.length, cab.length);
    rng.setNumberFormat('@'); // texto: que Sheets no convierta nada
    (t.fechas || []).forEach(function (i) { sh.getRange(2, i + 1, filas.length, 1).setNumberFormat('dd/mm/yyyy'); });
    rng.setValues(filas);
  }
  sh.autoResizeColumns(1, cab.length);
  return filas.length;
}

function versionMenor(a, b) {
  const x = String(a || '0').split('.').map(Number), y = String(b || '0').split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); }
  return false;
}

function revisionActual() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(COPIA);
  if (!sh) return 0;
  return Number(sh.getRange(1, 3).getValue()) || 0;
}

/* Sube la copia común solo si el aparato juntó con la última revisión; si no, le devuelve la nueva. */
function subir(req) {
  if (versionMenor(req.version, VERSION_MINIMA)) return { ok: false, error: 'Actualiza el Organizador a la versión ' + VERSION_MINIMA + ': ciérralo y ábrelo con conexión' };
  const rev = revisionActual();
  if (Number(req.rev || 0) !== rev) {
    const e = leerEstado();
    return { ok: false, conflicto: true, rev: rev, estado: e.ok ? e.estado : '', fecha: e.fecha || '' };
  }
  return sincronizar(req, rev + 1);
}

function sincronizar(req, rev) {
  const tablas = (req.tablas || []).filter(function (t) { return t && PERMITIDAS.indexOf(t.nombre) > -1 && Array.isArray(t.cabecera); });
  const res = {};
  tablas.forEach(function (t) { res[t.nombre] = escribirTabla(t); });
  const fecha = new Date().toISOString();
  if (typeof req.estado === 'string' && req.estado.length) guardarCopia(req.estado, fecha, rev);
  const out = { ok: true, filas: res, fecha: fecha, rev: rev };
  // El calendario va el último y aparte: si falla (por ejemplo, falta el permiso), la hoja ya está guardada
  if (Array.isArray(req.cal)) {
    try { out.calendario = sincronizarCalendario(req.cal); }
    catch (err) { out.calendario = { ok: false, error: String((err && err.message) || err) }; }
  }
  if (Array.isArray(req.calHabitos)) {
    try { out.habitos = sincronizarHabitos(req.calHabitos); }
    catch (err) { out.habitos = { ok: false, error: String((err && err.message) || err) }; }
  }
  return out;
}

function guardarCopia(estado, fecha, rev) {
  const sh = hoja(COPIA);
  sh.clear();
  sh.getRange(1, 1, 1, 3).setValues([['Copia común del Organizador (no editar ni borrar)', fecha, rev || 0]]);
  const trozos = [];
  for (let i = 0; i < estado.length; i += 40000) trozos.push([estado.substr(i, 40000)]);
  if (trozos.length) {
    const rng = sh.getRange(2, 1, trozos.length, 1);
    rng.setNumberFormat('@');
    rng.setValues(trozos);
  }
  sh.hideSheet();
}

function leerEstado() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(COPIA);
  if (!sh || sh.getLastRow() < 2) return { ok: true, estado: '', rev: 0, fecha: '' }; // hoja nueva: todavía sin copia
  const n = sh.getLastRow() - 1;
  const trozos = sh.getRange(2, 1, n, 1).getValues().map(function (r) { return String(r[0]); });
  const f = sh.getRange(1, 2).getValue();
  return { ok: true, estado: trozos.join(''), rev: Number(sh.getRange(1, 3).getValue()) || 0, fecha: esFecha(f) ? f.toISOString() : String(f || '') };
}

/* ---------- 2) Leer Organización de tus apps (solo lectura) ---------- */
function hojasConfiguradas() {
  const out = {};
  Object.keys(HOJAS).forEach(function (k) { out[k] = !!HOJAS[k] && HOJAS[k].indexOf('PEGA-AQUI') !== 0; });
  return out;
}

function esFecha(v) { return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime()); }

function valorCelda(v, tz) {
  if (esFecha(v)) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  if (v === null || v === undefined) return '';
  return String(v);
}

function leerPestana(ss, nombre, tz, filtro) {
  const sh = ss.getSheetByName(nombre);
  if (!sh || sh.getLastRow() < 2) return [];
  const datos = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
  const cab = datos[0].map(function (c) { return String(c).trim(); });
  const out = [];
  for (let i = 1; i < datos.length; i++) {
    const o = {};
    let vacia = true;
    cab.forEach(function (c, j) { if (c) { o[c] = valorCelda(datos[i][j], tz); if (o[c] !== '') vacia = false; } });
    if (!vacia && (!filtro || filtro(o))) out.push(o);
  }
  return out;
}

function leerOrganizacion() {
  const tz = zona();
  const desde = Utilities.formatDate(new Date(Date.now() - DIAS_HECHAS * 864e5), tz, 'yyyy-MM-dd');
  const out = { ok: true, leida: new Date().toISOString(), fuentes: {} };
  Object.keys(HOJAS).forEach(function (k) {
    const id = HOJAS[k];
    if (!id || id.indexOf('PEGA-AQUI') === 0) { out.fuentes[k] = { ok: false, error: 'sin configurar' }; return; }
    try {
      const ss = SpreadsheetApp.openById(id);
      const leerTodo = function () {
        return {
          tareas: leerPestana(ss, 'Tareas', tz),
          hechas: leerPestana(ss, 'Tareas hechas', tz, function (o) { return (o['Hecha'] || '') >= desde; }),
        };
      };
      let r = leerTodo();
      // Las apps borran y reescriben «Tareas» en cada copia: si justo estaba vacía, se reintenta una vez
      if (!r.tareas.length && !r.hechas.length) { Utilities.sleep(1500); r = leerTodo(); }
      const sc = ss.getSheetByName(COPIA);
      const f = sc ? sc.getRange(1, 2).getValue() : '';
      out.fuentes[k] = { ok: true, copiada: esFecha(f) ? f.toISOString() : String(f || ''), tareas: r.tareas, hechas: r.hechas };
    } catch (err) {
      out.fuentes[k] = { ok: false, error: String((err && err.message) || err) };
    }
  });
  return out;
}

/* ---------- 3) Calendario «Tareas» ---------- */
function calendarioTareas() {
  const propios = CalendarApp.getCalendarsByName(CAL_NOMBRE).filter(function (c) { return c.isOwnedByMe(); });
  if (propios.length) return propios[0];
  const c = CalendarApp.createCalendar(CAL_NOMBRE, { timeZone: Session.getScriptTimeZone(), summary: 'Tareas propias de la app Organizador (las escribe la app; no edites aquí)' });
  try { c.setColor(CalendarApp.Color.GREEN.toString()); } catch (e) { /* el color es lo de menos */ }
  return c;
}

function tituloEvento(t) { return (PRIO_ICONO[t.prioridad] || '') + ' ' + (t.icono || '') + ' ' + t.titulo; }
function textoEvento(t) {
  const l = ['Categoría: ' + t.categoria, 'Prioridad: ' + t.prioridad];
  if (t.repetir) l.push('Se repite: ' + t.repetir);
  if (t.subtareas) l.push('', t.subtareas);
  if (t.notas) l.push('', t.notas);
  l.push('', 'Escrito por el Organizador. No lo cambies aquí: manda la app.', '[or:' + t.id + ']');
  return l.join('\n');
}

function avisosDe(ev) { return (ev.getPopupReminders() || []).slice().sort().join(','); }

function sincronizarCalendario(tareas) {
  const cal = calendarioTareas();
  const tz = Session.getScriptTimeZone();
  const ahora = Date.now();
  const existentes = {};
  cal.getEvents(new Date(ahora - 730 * 864e5), new Date(ahora + 730 * 864e5)).forEach(function (ev) {
    const m = /\[or:([^\]]+)\]/.exec(ev.getDescription() || '');
    if (m) (existentes[m[1]] = existentes[m[1]] || []).push(ev);
  });
  const quiero = {};
  let creados = 0, cambiados = 0, borrados = 0;
  const crear = function (t) {
    let ev;
    if (t.hora) {
      const ini = Utilities.parseDate(t.fecha + ' ' + t.hora, tz, 'yyyy-MM-dd HH:mm');
      ev = cal.createEvent(tituloEvento(t), ini, new Date(ini.getTime() + 30 * 60000), { description: textoEvento(t) });
    } else {
      ev = cal.createAllDayEvent(tituloEvento(t), Utilities.parseDate(t.fecha, tz, 'yyyy-MM-dd'), { description: textoEvento(t) });
    }
    ev.removeAllReminders();
    if (t.aviso !== null && t.aviso !== undefined && t.aviso !== '') ev.addPopupReminder(Number(t.aviso));
  };
  tareas.forEach(function (t) {
    if (!t || !t.id || !t.fecha) return;
    quiero[t.id] = true;
    const evs = existentes[t.id] || [];
    evs.slice(1).forEach(function (x) { x.deleteEvent(); borrados++; });
    if (!evs.length) { crear(t); creados++; return; }
    const ev = evs[0];
    const conHora = !!t.hora;
    const inicio = conHora ? Utilities.formatDate(ev.getStartTime(), tz, 'yyyy-MM-dd HH:mm') : (ev.isAllDayEvent() ? Utilities.formatDate(ev.getAllDayStartDate(), tz, 'yyyy-MM-dd') : '');
    const quiereInicio = conHora ? t.fecha + ' ' + t.hora : t.fecha;
    const quiereAviso = (t.aviso !== null && t.aviso !== undefined && t.aviso !== '') ? String(Number(t.aviso)) : '';
    if (ev.isAllDayEvent() === conHora || inicio !== quiereInicio || avisosDe(ev) !== quiereAviso) {
      ev.deleteEvent(); crear(t); cambiados++; return;
    }
    let tocado = false;
    const titulo = tituloEvento(t), desc = textoEvento(t);
    if (ev.getTitle() !== titulo) { ev.setTitle(titulo); tocado = true; }
    if (ev.getDescription() !== desc) { ev.setDescription(desc); tocado = true; }
    if (tocado) cambiados++;
  });
  Object.keys(existentes).forEach(function (id) {
    if (!quiero[id]) existentes[id].forEach(function (ev) { ev.deleteEvent(); borrados++; });
  });
  return { ok: true, eventos: Object.keys(quiero).length, creados: creados, cambiados: cambiados, borrados: borrados };
}

/* ---------- 4) Calendario «Hábitos» ---------- */
function calendarioHabitos() {
  const propios = CalendarApp.getCalendarsByName(CAL_HABITOS).filter(function (c) { return c.isOwnedByMe(); });
  if (propios.length) return propios[0];
  const c = CalendarApp.createCalendar(CAL_HABITOS, { timeZone: Session.getScriptTimeZone(), summary: 'Avisos de hábitos de la app Organizador (los escribe la app; no edites aquí)' });
  try { c.setColor(CalendarApp.Color.TEAL.toString()); } catch (e) { /* el color es lo de menos */ }
  return c;
}

function reglaHabito(h) {
  const f = h.frecuencia || {};
  const r = CalendarApp.newRecurrence();
  const W = [null, CalendarApp.Weekday.MONDAY, CalendarApp.Weekday.TUESDAY, CalendarApp.Weekday.WEDNESDAY, CalendarApp.Weekday.THURSDAY, CalendarApp.Weekday.FRIDAY, CalendarApp.Weekday.SATURDAY, CalendarApp.Weekday.SUNDAY];
  if (f.tipo === 'dias') return r.addWeeklyRule().onlyOnWeekdays((f.dias || []).map(function (d) { return W[d]; }));
  if (f.tipo === 'diames') {
    // El día 29, 30 o 31 no existe en todos los meses: se avisa el último día de esos meses
    return f.dia > 28 ? r.addMonthlyRule().onlyOnMonthDay(-1) : r.addMonthlyRule().onlyOnMonthDay(f.dia);
  }
  if (f.tipo === 'cadaN') return r.addDailyRule().interval(Math.max(2, f.n || 2));
  return r.addDailyRule(); // cada día, X por semana, X al mes
}

/* Guarda en las propiedades del script qué serie de Calendar es de cada hábito, con una firma de su configuración. */
function sincronizarHabitos(habitos) {
  const props = PropertiesService.getScriptProperties();
  const mapa = JSON.parse(props.getProperty('seriesHabitos') || '{}');
  const tz = Session.getScriptTimeZone();
  let cal = null;
  const calendario = function () { return cal || (cal = calendarioHabitos()); };
  let creados = 0, borrados = 0, iguales = 0;
  const borrar = function (id) {
    const x = mapa[id];
    if (!x) return;
    try { const se = calendario().getEventSeriesById(x.serie); if (se) se.deleteEventSeries(); } catch (e) { /* ya no existe */ }
    delete mapa[id]; borrados++;
  };
  const quiero = {};
  habitos.forEach(function (h) {
    if (!h || !h.id || !h.aviso) return;
    quiero[h.id] = true;
    const firma = JSON.stringify([h.nombre, h.icono, h.aviso, h.frecuencia, h.inicio]);
    if (mapa[h.id] && mapa[h.id].firma === firma) { iguales++; return; }
    borrar(h.id);
    const ini = Utilities.parseDate(h.inicio + ' ' + h.aviso, tz, 'yyyy-MM-dd HH:mm');
    const se = calendario().createEventSeries((h.icono ? h.icono + ' ' : '') + h.nombre, ini, new Date(ini.getTime() + 15 * 60000), reglaHabito(h),
      { description: 'Hábito: ' + (h.texto || '') + '\nMárcalo en la app Organizador.\nEscrito por el Organizador. No lo cambies aquí: manda la app.\n[ha:' + h.id + ']' });
    se.removeAllReminders();
    se.addPopupReminder(0);
    mapa[h.id] = { serie: se.getId(), firma: firma };
    creados++;
  });
  Object.keys(mapa).forEach(function (id) { if (!quiero[id]) borrar(id); });
  props.setProperty('seriesHabitos', JSON.stringify(mapa));
  return { ok: true, habitos: Object.keys(quiero).length, creados: creados, borrados: borrados, iguales: iguales };
}

/* Ejecútala una vez desde el editor (▶): da los permisos, crea el calendario «Tareas» y comprueba que puede leer tus tres hojas. */
function autorizar() {
  Logger.log('Calendario listo: ' + calendarioTareas().getName());
  Logger.log('Calendario listo: ' + calendarioHabitos().getName());
  const r = leerOrganizacion();
  Object.keys(r.fuentes).forEach(function (k) {
    const f = r.fuentes[k];
    Logger.log(k + ': ' + (f.ok ? f.tareas.length + ' pendientes, ' + f.hechas.length + ' hechas' : 'ERROR ' + f.error));
  });
}
