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
 *
 * 5) Puerta para una IA (Muse, Claude…), con su propia clave CLAVE_IA (22/12/2026):
 *    solo puede ver tus tareas propias (pendientes y completadas) y tus hábitos con su historial,
 *    apuntar, cambiar y completar tareas, crear hábitos y marcarlos (28/12/2026: historial_habitos, crear_habito y completadas).
 *    No puede borrar, ni bajar o subir la copia, ni ver las hojas de tus otras apps.
 *    La clave va en la dirección (…/exec?clave=…) porque un script de Google no puede leer cabeceras.
 *    Para cortarle el paso: cambia CLAVE_IA y publica una nueva versión. Tus aparatos no se enteran.
 */

const CLAVE = 'CAMBIA-ESTA-CLAVE'; // la misma que escribes en la app (⚙ Ajustes → Conexión)
const CLAVE_IA = 'CAMBIA-ESTA-OTRA-CLAVE'; // solo para la IA: distinta de la de arriba, 16 letras y números o más. Sin cambiar, la puerta está cerrada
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
  let req = null;
  try { req = JSON.parse(e.postData.contents); } catch (err) { req = null; }
  const enDireccion = (e && e.parameter) || {};
  if (enDireccion.clave !== undefined || (req && req.clave === CLAVE_IA)) return salida(puertaIA(enDireccion, req));
  if (!req) return salida({ ok: false, error: 'petición no válida' });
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

/* ---------- 5) Puerta para una IA ---------- */
const IA_PRIORIDADES = ['Alta', 'Media', 'Baja'];

function iaAbierta() { return /^[A-Za-z0-9]{16,}$/.test(CLAVE_IA) && CLAVE_IA !== CLAVE; }

function puertaIA(dir, cuerpo) {
  if (!iaAbierta()) return { ok: false, error: 'La puerta para la IA está cerrada: falta poner CLAVE_IA en el script (16 letras y números o más, distinta de CLAVE)' };
  if ((dir.clave !== undefined ? dir.clave : cuerpo.clave) !== CLAVE_IA) return { ok: false, error: 'clave' };
  const req = Object.assign({}, dir, cuerpo && typeof cuerpo === 'object' ? cuerpo : {});
  const acciones = { probar: iaProbar, tareas: iaTareas, habitos: iaHabitos, apuntar: iaApuntar, cambiar: iaCambiar, completar: iaCompletar, marcar: iaMarcar,
    historial_habitos: iaHistorial, crear_habito: iaCrearHabito, completadas: iaCompletadas };
  const accion = iaLlano(req.accion).replace(/\s+/g, '_'); // «historial hábitos» vale igual que «historial_habitos»
  const hacer = Object.prototype.hasOwnProperty.call(acciones, accion) ? acciones[accion] : null; // solo las de la lista
  if (!hacer) return { ok: false, error: 'Acción desconocida. Puedes usar: probar, tareas, habitos, apuntar, cambiar, completar, marcar, historial_habitos, crear_habito, completadas' };
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const c = leerEstado();
    let est = null;
    try { est = JSON.parse(c.estado); } catch (err) { est = null; }
    if (!est || est.app !== 'organizador' || !Array.isArray(est.tareas)) return { ok: false, error: 'La copia del Organizador no se puede leer: abre la app con conexión y repite' };
    return hacer(est, req, c.rev);
  } catch (err) {
    if (err && err.ia) return { ok: false, error: err.message };
    throw err;
  } finally { lock.releaseLock(); }
}

function iaError(texto) { const e = new Error(texto); e.ia = true; return e; }
function iaLlano(x) { return String(x === null || x === undefined ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
function iaHoy() { return Utilities.formatDate(new Date(), zona(), 'yyyy-MM-dd'); }
function iaGuardar(est, rev) { guardarCopia(JSON.stringify(est), new Date().toISOString(), rev + 1); return rev + 1; }
function iaCategoria(est, id) { return (est.categorias || []).filter(function (c) { return c.id === id; })[0] || { id: id, nombre: id, icono: '' }; }
function iaVer(est, t) {
  return { id: t.id, titulo: t.titulo, fecha: t.fecha || null, hora: t.hora || null, categoria: iaCategoria(est, t.categoria).nombre, prioridad: t.prioridad, notas: t.notas || '',
    subtareas: (t.subtareas || []).map(function (x) { return (x.hecha ? '✓ ' : '· ') + x.texto; }), se_repite: !!t.repetir, estado: t.estado };
}
function iaPropias(est) { return est.tareas.filter(function (t) { return t && t.id && !t.org && !t.enProyecto; }); }

function iaFecha(v, nombre) {
  if (v === null || v === undefined || v === '' || v === 'null') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v));
  const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  if (!d || +m[1] < 2020 || +m[1] > 2099 || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) throw iaError('No entiendo la ' + nombre + ' «' + v + '». Usa AAAA-MM-DD y un día que exista. Hoy es ' + iaHoy());
  return String(v);
}
function iaHora(v) {
  if (v === null || v === undefined || v === '' || v === 'null') return null;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v))) throw iaError('No entiendo la hora «' + v + '». Usa HH:MM');
  return String(v);
}

/** Comprueba los datos que vengan y devuelve solo esos, ya en el formato de la app. */
function iaDatos(est, req) {
  const d = {};
  if (req.titulo !== undefined) {
    d.titulo = String(req.titulo).replace(/\s+/g, ' ').trim();
    if (!d.titulo) throw iaError('Falta el título de la tarea');
    if (d.titulo.length > 200) throw iaError('El título pasa de 200 caracteres: acórtalo y pon el resto en notas');
  }
  if (req.fecha !== undefined) d.fecha = iaFecha(req.fecha, 'fecha');
  if (req.hora !== undefined) d.hora = iaHora(req.hora);
  if (req.categoria !== undefined && iaLlano(req.categoria)) {
    const n = iaLlano(req.categoria);
    const c = (est.categorias || []).filter(function (x) { return iaLlano(x.id) === n || iaLlano(x.nombre) === n; })[0];
    if (!c) throw iaError('No existe la categoría «' + req.categoria + '». Hay: ' + (est.categorias || []).map(function (x) { return x.nombre; }).join(', '));
    d.categoria = c.id;
  }
  if (req.prioridad !== undefined && iaLlano(req.prioridad)) {
    d.prioridad = IA_PRIORIDADES.filter(function (x) { return iaLlano(x) === iaLlano(req.prioridad); })[0];
    if (!d.prioridad) throw iaError('Prioridad no válida: Alta, Media o Baja');
  }
  if (req.notas !== undefined) d.notas = String(req.notas === null ? '' : req.notas).slice(0, 4000);
  return d;
}

/** Busca una tarea pendiente por id. */
function iaBuscar(est, id) {
  const t = iaPropias(est).filter(function (x) { return x.id === id; })[0];
  if (!t) throw iaError('No encuentro una tarea con ese id. Pide «tareas» y usa el id que salga');
  return t;
}

/** Deja el evento de una tarea como toca, sin mirar los demás. Si Calendar falla, la tarea ya está guardada y la app lo arregla al abrirse. */
function iaCalendario(est, t) {
  try {
    const cal = calendarioTareas(), marca = '[or:' + t.id + ']';
    const ahora = Date.now();
    cal.getEvents(new Date(ahora - 730 * 864e5), new Date(ahora + 730 * 864e5)).forEach(function (ev) { if ((ev.getDescription() || '').indexOf(marca) > -1) ev.deleteEvent(); });
    if (t.estado === 'hecha' || !t.fecha) return true;
    const c = iaCategoria(est, t.categoria), tz = Session.getScriptTimeZone();
    const x = { id: t.id, titulo: t.titulo, prioridad: t.prioridad, icono: c.icono, categoria: c.nombre, notas: t.notas || '', subtareas: (t.subtareas || []).map(function (s) { return (s.hecha ? '✓ ' : '· ') + s.texto; }).join('\n') };
    let ev;
    if (t.hora) { const ini = Utilities.parseDate(t.fecha + ' ' + t.hora, tz, 'yyyy-MM-dd HH:mm'); ev = cal.createEvent(tituloEvento(x), ini, new Date(ini.getTime() + 30 * 60000), { description: textoEvento(x) }); }
    else ev = cal.createAllDayEvent(tituloEvento(x), Utilities.parseDate(t.fecha, tz, 'yyyy-MM-dd'), { description: textoEvento(x) });
    ev.removeAllReminders();
    if (t.aviso !== null && t.aviso !== undefined && t.aviso !== '') ev.addPopupReminder(Number(t.aviso));
    return true;
  } catch (err) { return false; }
}

function iaProbar(est, req, rev) {
  return { ok: true, mensaje: 'Organizador conectado', hoy: iaHoy(), rev: rev, pendientes: iaPropias(est).filter(function (t) { return t.estado !== 'hecha'; }).length, categorias: (est.categorias || []).map(function (c) { return c.nombre; }) };
}

/** Pendientes propias, por fecha. Opcional: desde y hasta (AAAA-MM-DD). */
function iaTareas(est, req) {
  const desde = iaFecha(req.desde, 'fecha «desde»'), hasta = iaFecha(req.hasta, 'fecha «hasta»');
  const xs = iaPropias(est).filter(function (t) { return t.estado !== 'hecha' && (!desde || (t.fecha && t.fecha >= desde)) && (!hasta || (t.fecha && t.fecha <= hasta)); });
  xs.sort(function (a, b) { const x = (a.fecha || '9') + (a.hora || '99'), y = (b.fecha || '9') + (b.hora || '99'); return x < y ? -1 : x > y ? 1 : 0; });
  return { ok: true, hoy: iaHoy(), tareas: xs.map(function (t) { return iaVer(est, t); }) };
}

function iaApuntar(est, req, rev) {
  const d = iaDatos(est, Object.assign({ titulo: '' }, req)), ahora = new Date().toISOString();
  if (d.hora && !d.fecha) throw iaError('Con hora hace falta también la fecha');
  // Si la IA repite la misma petición (porque no le llegó la respuesta), no se duplica
  const igual = iaPropias(est).filter(function (t) { return t.estado !== 'hecha' && iaLlano(t.titulo) === iaLlano(d.titulo) && (t.fecha || null) === (d.fecha || null); })[0];
  if (igual) return { ok: true, repetida: true, mensaje: 'Esa tarea ya estaba apuntada para ese día: no se ha duplicado', tarea: iaVer(est, igual) };
  const base = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  let subs = req.subtareas;
  if (typeof subs === 'string') subs = subs.split('\n');
  const t = {
    id: 'ta-ia-' + base, destacada: false, estado: 'pendiente', hecha: null, orden: 0, creada: ahora, modificada: ahora,
    titulo: d.titulo, categoria: d.categoria || 'personal', fecha: d.fecha || null, hora: d.hora || null, prioridad: d.prioridad || 'Media', aviso: null, repetir: null, notas: d.notas || '',
    subtareas: (Array.isArray(subs) ? subs : []).map(function (x, i) { return { id: 'st-ia-' + base + i, texto: String((x && x.texto) || (typeof x === 'string' ? x : '')).trim().slice(0, 200), hecha: false }; }).filter(function (x) { return x.texto; }),
  };
  est.tareas.push(t);
  const r = iaGuardar(est, rev);
  return { ok: true, mensaje: 'Apuntada', rev: r, calendario: iaCalendario(est, t), tarea: iaVer(est, t) };
}

function iaCambiar(est, req, rev) {
  const t = iaBuscar(est, req.id), d = iaDatos(est, req);
  if (t.estado === 'hecha') throw iaError('Esa tarea ya está hecha');
  if (!Object.keys(d).length) throw iaError('No has dicho qué cambiar: titulo, fecha, hora, categoria, prioridad o notas');
  if (t.repetir && d.fecha !== undefined) throw iaError('Esa tarea se repite: la fecha se cambia en la app');
  Object.assign(t, d);
  if (!t.fecha) { if (d.hora) throw iaError('Con hora hace falta también la fecha'); t.hora = null; t.aviso = null; }
  t.modificada = new Date().toISOString();
  const r = iaGuardar(est, rev);
  // Las que se repiten llevan más texto en su evento: ese lo pone al día la app
  return { ok: true, mensaje: 'Cambiada', rev: r, calendario: t.repetir ? false : iaCalendario(est, t), tarea: iaVer(est, t) };
}

function iaCompletar(est, req, rev) {
  const t = iaBuscar(est, req.id);
  if (t.estado === 'hecha') return { ok: true, mensaje: 'Ya estaba hecha', tarea: iaVer(est, t) };
  if (t.repetir) throw iaError('Esa tarea se repite: márcala en la app, que es la que crea la siguiente');
  const dia = iaFecha(req.dia, 'fecha «dia»') || iaHoy();
  if (dia > iaHoy()) throw iaError('No se puede dar por hecha en un día que no ha llegado');
  t.estado = 'hecha'; t.hecha = dia; t.modificada = new Date().toISOString();
  const r = iaGuardar(est, rev);
  return { ok: true, mensaje: 'Hecha', rev: r, calendario: iaCalendario(est, t), tarea: iaVer(est, t) };
}

function iaHabitos(est) {
  const hoy = iaHoy();
  return { ok: true, hoy: hoy, habitos: (est.habitos || []).filter(function (h) { return h && !h.archivado; }).map(function (h) {
    const m = (est.marcas || []).filter(function (x) { return x.habito === h.id && x.fecha === hoy; })[0];
    return { id: h.id, nombre: h.nombre, meta: h.medida ? h.medida.meta + ' ' + h.medida.unidad : null, hoy: m ? m.estado : 'sin marcar' };
  }) };
}

/** Marca un hábito (por id o nombre). Opcional: fecha (hoy), estado hecho/no/saltado (hecho) y cantidad (obligatoria si se mide y está hecho). */
function iaMarcar(est, req, rev) {
  const n = iaLlano(req.habito);
  const xs = (est.habitos || []).filter(function (h) { return h && !h.archivado && (h.id === req.habito || iaLlano(h.nombre) === n); });
  if (xs.length !== 1) throw iaError((xs.length ? 'Hay varios hábitos con ese nombre: usa el id. ' : 'No encuentro ese hábito. ') + 'Hay: ' + (est.habitos || []).filter(function (h) { return !h.archivado; }).map(function (h) { return h.nombre; }).join(', '));
  const h = xs[0], dia = iaFecha(req.fecha, 'fecha') || iaFecha(req.dia, 'fecha «dia»') || iaHoy();
  if (dia > iaHoy()) throw iaError('No se puede marcar un día que no ha llegado');
  if (h.inicio && dia < h.inicio) throw iaError('El hábito «' + h.nombre + '» empieza el ' + h.inicio + ': no se puede marcar un día anterior');
  let estado = iaLlano(req.estado) || 'hecho';
  if (['hecho', 'no', 'saltado'].indexOf(estado) < 0) throw iaError('Estado no válido: hecho, no o saltado');
  const escrita = req.cantidad === undefined || req.cantidad === null ? '' : String(req.cantidad).replace(',', '.').trim();
  let cantidad = null, aviso = null;
  if (h.medida && estado === 'hecho') {
    cantidad = Number(escrita || NaN);
    if (!(cantidad > 0 && isFinite(cantidad))) throw iaError('Falta la cantidad (' + h.medida.unidad + ')');
    if (cantidad < h.medida.meta) { estado = 'parcial'; aviso = 'No llega a la meta (' + h.medida.meta + ' ' + h.medida.unidad + '): queda como parcial, igual que en la app'; }
  } else if (escrita && Number(escrita) !== 0) {
    if (h.medida) throw iaError('Con «' + estado + '» no va cantidad. Si hiciste una parte, usa estado «hecho» con la cantidad');
    aviso = 'Este hábito es de sí o no: la cantidad no se guarda';
  }
  const previa = (est.marcas || []).filter(function (x) { return x.habito === h.id && x.fecha === dia; })[0];
  est.marcas = (est.marcas || []).filter(function (x) { return !(x.habito === h.id && x.fecha === dia); });
  est.marcas.push({ habito: h.id, fecha: dia, estado: estado, cantidad: cantidad, nota: (previa && previa.nota) || '', modificada: new Date().toISOString() });
  const out = { ok: true, mensaje: 'Marcado', rev: iaGuardar(est, rev), habito: h.nombre, dia: dia, estado: estado, cantidad: cantidad };
  if (aviso) out.aviso = aviso;
  return out;
}

/* Días en 'AAAA-MM-DD', sin horas ni cambios de hora por medio */
function iaSumar(dia, n) { return new Date(Date.parse(dia + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }

/** Rango desde-hasta, sin pasar de hoy. Si solo viene uno, el otro sale de «dias» (cuántos días se miran por defecto). */
function iaRango(req, dias) {
  const hoy = iaHoy();
  let desde = iaFecha(req.desde, 'fecha «desde»'), hasta = iaFecha(req.hasta, 'fecha «hasta»');
  if (desde && desde > hoy) throw iaError('La fecha «desde» no ha llegado. Hoy es ' + hoy);
  if (!hasta || hasta > hoy) hasta = hoy;
  if (!desde) desde = iaSumar(hasta, 1 - dias);
  if (desde > hasta) throw iaError('La fecha «desde» es posterior a «hasta»');
  if (iaSumar(desde, 366) <= hasta) throw iaError('Como mucho un año de una vez: acorta las fechas');
  return { desde: desde, hasta: hasta };
}

/** ¿Tocaba el hábito ese día? Igual que tocaDia en la app (seguimiento.js). */
function iaToca(h, dia) {
  if (h.inicio && dia < h.inicio) return false;
  const f = h.frecuencia || {}, d = new Date(dia + 'T00:00:00Z');
  if (f.tipo === 'dias') return (f.dias || []).indexOf(d.getUTCDay() || 7) > -1;
  if (f.tipo === 'cadaN') return Math.round((d - Date.parse(h.inicio + 'T00:00:00Z')) / 864e5) % f.n === 0;
  if (f.tipo === 'diames') return d.getUTCDate() === Math.min(f.dia, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate());
  return true;
}
function iaFrecuencia(f) {
  f = f || {};
  if (f.tipo === 'dias') return (f.dias || []).map(function (d) { return ['L', 'M', 'X', 'J', 'V', 'S', 'D'][d - 1]; }).join(' ');
  if (f.tipo === 'cadaN') return 'cada ' + f.n + ' días';
  if (f.tipo === 'semana') return f.veces + (f.veces === 1 ? ' vez' : ' veces') + ' por semana';
  if (f.tipo === 'mes') return f.veces + (f.veces === 1 ? ' vez' : ' veces') + ' al mes';
  if (f.tipo === 'diames') return 'el día ' + f.dia + ' de cada mes';
  return 'cada día';
}

/** Marcas de cada hábito, día a día; sin fechas, los últimos 7 días. Los días sin apuntar salen «sin marcar»; toca: false = ese día no tocaba. */
function iaHistorial(est, req) {
  const r = iaRango(req, 7), marcas = {};
  (est.marcas || []).forEach(function (m) { if (m && m.fecha >= r.desde && m.fecha <= r.hasta) marcas[m.habito + '|' + m.fecha] = m; });
  return { ok: true, hoy: iaHoy(), desde: r.desde, hasta: r.hasta, habitos: (est.habitos || []).filter(function (h) { return h && !h.archivado; }).map(function (h) {
    const dias = [];
    for (let d = r.desde; d <= r.hasta; d = iaSumar(d, 1)) {
      const m = marcas[h.id + '|' + d], x = { fecha: d, estado: m ? m.estado : 'sin marcar' };
      if (m && m.cantidad !== null && m.cantidad !== undefined) x.cantidad = m.cantidad;
      if (!iaToca(h, d)) x.toca = false;
      dias.push(x);
    }
    return { id: h.id, nombre: h.nombre, meta: h.medida ? h.medida.meta + ' ' + h.medida.unidad : null, frecuencia: iaFrecuencia(h.frecuencia), marcas: dias };
  }) };
}

/** Meta de un hábito: 20, «20 páginas» o vacía (hábito de sí o no). */
function iaMeta(v) {
  if (v === null || v === undefined || String(v).trim() === '' || v === 'null') return null;
  const m = /^(\d+(?:[.,]\d+)?)\s*(.*)$/.exec(String(v).replace(/\s+/g, ' ').trim());
  const meta = m ? Math.round(Number(m[1].replace(',', '.')) * 100) / 100 : 0;
  if (!(meta > 0)) throw iaError('No entiendo la meta «' + v + '». Usa un número y su unidad, por ejemplo «20 páginas»');
  const unidad = m[2].replace(/ ?(al d[ií]a|por d[ií]a|cada d[ií]a|diari[oa]s?)$/i, '');
  if (/^(vez|veces|d[ií]as?)\b|semana|\bmes\b/i.test(unidad)) throw iaError('La meta es la cantidad de cada día («20 páginas»). Cuántas veces por semana o al mes se pone en la app: crea el hábito sin meta y cámbialo allí');
  if (unidad.length > 12) throw iaError('La unidad «' + unidad + '» pasa de 12 letras: acórtala');
  return { meta: meta, unidad: unidad };
}

/** Crea un hábito diario que empieza hoy. Obligatorio: nombre. Opcional: meta. No duplica nombres (sin mirar tildes ni mayúsculas). */
function iaCrearHabito(est, req, rev) {
  const nombre = String(req.nombre === null || req.nombre === undefined ? '' : req.nombre).replace(/\s+/g, ' ').trim();
  if (!nombre) throw iaError('Falta el nombre del hábito');
  if (nombre.length > 80) throw iaError('El nombre pasa de 80 caracteres: acórtalo');
  const medida = iaMeta(req.meta), habitos = est.habitos || [];
  const igual = habitos.filter(function (h) { return h && iaLlano(h.nombre).replace(/\s+/g, ' ') === iaLlano(nombre); })[0];
  if (igual) throw iaError('Ya existe un hábito con ese nombre: «' + igual.nombre + '»' + (igual.archivado ? '. Está archivado: reactívalo en la app' : '') + '. No se ha duplicado');
  const ahora = new Date().toISOString(), cats = est.categorias || [];
  const h = {
    id: 'ha-ia-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), archivado: false,
    orden: habitos.reduce(function (n, x) { return Math.max(n, (Number(x && x.orden) || 0) + 1); }, habitos.length), inicio: iaHoy(), creado: ahora, modificado: ahora,
    nombre: nombre, icono: '✅', categoria: cats.length && !cats.some(function (c) { return c.id === 'personal'; }) ? cats[0].id : 'personal', frecuencia: { tipo: 'diaria' }, medida: medida, aviso: null,
  };
  est.habitos = habitos.concat([h]);
  return { ok: true, mensaje: 'Creado', rev: iaGuardar(est, rev), id: h.id, nombre: h.nombre, meta: medida ? (medida.meta + ' ' + medida.unidad).trim() : null, frecuencia: iaFrecuencia(h.frecuencia), inicio: h.inicio };
}

/** Tareas propias completadas, por el día en que se hicieron; sin fechas, las de hoy. Incluye las tachadas dentro de un proyecto, como el Resumen de la app. */
function iaCompletadas(est, req) {
  const r = iaRango(req, 1);
  const xs = est.tareas.filter(function (t) { return t && t.id && !t.org && t.estado === 'hecha' && t.hecha && t.hecha >= r.desde && t.hecha <= r.hasta; });
  xs.sort(function (a, b) { return a.hecha < b.hecha ? -1 : a.hecha > b.hecha ? 1 : 0; });
  return { ok: true, hoy: iaHoy(), desde: r.desde, hasta: r.hasta, total: xs.length, tareas: xs.map(function (t) {
    return { id: t.id, titulo: t.titulo, fecha: t.fecha || null, hora: t.hora || null, categoria: iaCategoria(est, t.categoria).nombre, prioridad: t.prioridad, completada: t.hecha };
  }) };
}
