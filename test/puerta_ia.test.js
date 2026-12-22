// Puerta para una IA del script de Google: clave propia, acciones limitadas y datos comprobados.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), vm = require('vm');
const { CATEGORIAS } = require('../logic.js');
const S = require('../sync.js'), R = require('../revisar.js');
const IA = 'ClaveDePrueba1234567';
const tz = 'Europe/Madrid';

function montar(estado, claveIA, sinCal) {
  const pest = {}, eventos = []; let bloqueos = 0;
  const pestana = () => { const c = {}; const x = new Proxy({}, { get: () => () => x }); return { c, getLastRow: () => Math.max(0, ...Object.keys(c).map((k) => +k.split(',')[0])), clear: () => Object.keys(c).forEach((k) => delete c[k]), hideSheet: () => {},
    getRange: (r, k, nr, nc) => ({ setValues: (v) => { v.forEach((f, i) => f.forEach((y, j) => { c[(r + i) + ',' + (k + j)] = y; })); return x; }, getValues: () => Array.from({ length: nr || 1 }, (_, i) => Array.from({ length: nc || 1 }, (_, j) => c[(r + i) + ',' + (k + j)] ?? '')), getValue: () => c[r + ',' + k] ?? '', setNumberFormat: () => x }) }; };
  const libro = { getSheetByName: (n) => pest[n] || null, insertSheet: (n) => (pest[n] = pestana()), getSpreadsheetTimeZone: () => tz };
  const ev = (o) => { const e = Object.assign({ avisos: [], getDescription: () => e.description, deleteEvent: () => eventos.splice(eventos.indexOf(e), 1), removeAllReminders: () => {}, addPopupReminder: (m) => e.avisos.push(m), getTitle: () => e.titulo }, o); eventos.push(e); return e; };
  const cal = { isOwnedByMe: () => true, getEvents: () => eventos.slice(), createEvent: (titulo, ini, fin, o) => ev(Object.assign({ titulo, ini }, o)), createAllDayEvent: (titulo, ini, o) => ev(Object.assign({ titulo, ini, dia: true }, o)) };
  const partes = (d) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d).map((p) => [p.type, p.value]));
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => libro }, CalendarApp: { getCalendarsByName: () => { if (sinCal) throw new Error('sin permiso'); return [cal]; } }, Logger: { log: () => {} },
    Utilities: { parseDate: (s) => new Date(s.replace(' ', 'T')), formatDate: (d) => { const p = partes(d); return p.year + '-' + p.month + '-' + p.day; } }, Session: { getScriptTimeZone: () => tz },
    LockService: { getScriptLock: () => ({ waitLock: () => { bloqueos++; }, releaseLock: () => { bloqueos--; } }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ setMimeType: () => JSON.parse(t) }) },
  };
  vm.createContext(ctx);
  let g = fs.readFileSync(__dirname + '/../google-sheets/Codigo.gs', 'utf8').replace("const CLAVE = 'CAMBIA-ESTA-CLAVE'", "const CLAVE = 'principal-123'");
  if (claveIA !== null) g = g.replace("'CAMBIA-ESTA-OTRA-CLAVE'", "'" + (claveIA || IA) + "'");
  vm.runInContext(g + '\nthis.doPost = doPost; this.guardarCopia = guardarCopia; this.leerEstado = leerEstado;', ctx);
  if (estado !== undefined) ctx.guardarCopia(typeof estado === 'string' ? estado : JSON.stringify(estado), '2026-12-22T10:00:00.000Z', 7);
  const crudo = (parameter, contents) => { const r = ctx.doPost({ parameter, postData: { contents } }); assert.strictEqual(bloqueos, 0, 'bloqueo sin soltar'); return JSON.parse(JSON.stringify(r)); };
  return { ia: (o, k) => crudo({ clave: k === undefined ? IA : k }, JSON.stringify(o)), crudo, eventos, est: () => JSON.parse(ctx.leerEstado().estado), rev: () => ctx.leerEstado().rev };
}
const hoy = R.leerFecha(new Date().toISOString()), A = '2026-12-01T10:00:00.000Z';
const T = (id, x) => Object.assign({ id, destacada: false, estado: 'pendiente', hecha: null, orden: 0, creada: A, modificada: A, titulo: id, categoria: 'casa', fecha: null, hora: null, prioridad: 'Media', aviso: null, repetir: null, notas: '', subtareas: [] }, x);
const EST = () => { const e = { app: 'organizador', version: '0.7.2', guardado: A, tareas: [T('a', { titulo: 'Pintar', fecha: '2027-01-10' }), T('rep', { titulo: 'Cabezales', fecha: '2027-01-01', repetir: { cada: 'mes', n: 1, hasta: null, ancla: 1 } }), T('py', { enProyecto: true, proyecto: 'p' })], categorias: CATEGORIAS.map((c, i) => Object.assign({ orden: i }, c)),
  habitos: [{ id: 'ha-1', nombre: 'Tareas de limpieza', medida: null, archivado: false }, { id: 'ha-2', nombre: 'Leer', medida: { meta: 20, unidad: 'páginas' }, archivado: false }], marcas: [], proyectos: [], notas: [], objetivo: null, borrados: {} }; e.firma = R.firmaCopia(e); return e; };

test('clave: solo la de la IA, y cerrada si no se ha puesto o es floja o igual a la principal', () => {
  const m = montar(EST());
  assert.strictEqual(m.ia({ accion: 'probar' }).pendientes, 2);
  assert.strictEqual(m.ia({ accion: 'probar' }, 'mala').error, 'clave'); assert.strictEqual(m.ia({ accion: 'probar' }, '').error, 'clave');
  assert.strictEqual(m.ia({ accion: 'probar' }, 'principal-123').error, 'clave'); // la principal no vale en la dirección
  assert.match(montar(EST(), null).ia({ accion: 'probar' }, 'CAMBIA-ESTA-OTRA-CLAVE').error, /cerrada/);
  assert.match(montar(EST(), 'corta').ia({ accion: 'probar' }, 'corta').error, /cerrada/);
  assert.strictEqual(m.crudo({}, JSON.stringify({ clave: IA, accion: 'probar' })).ok, true); // también dentro del JSON
  assert.strictEqual(m.crudo({ clave: IA, accion: 'probar' }, 'esto no es json').ok, true); // o todo en la dirección
  assert.strictEqual(m.crudo({}, 'x').error, 'petición no válida');
});
test('no puede bajar, subir ni leer las otras apps; los aparatos siguen igual', () => {
  const m = montar(EST());
  ['bajar', 'subir', 'estado', 'organizacion', 'sincronizar', 'borrar', 'ping', 'constructor', 'toString', '__proto__', 'hasOwnProperty', ''].forEach((accion) => { const r = m.ia({ accion, rev: 7, estado: '{}' }); assert.strictEqual(r.ok, false, accion); assert.match(r.error, /desconocida/); assert.strictEqual(r.estado, undefined); });
  assert.strictEqual(m.rev(), 7);
  const r = m.crudo({}, JSON.stringify({ clave: 'principal-123', accion: 'bajar' })); assert.strictEqual(r.rev, 7); assert.strictEqual(JSON.parse(r.estado).tareas.length, 3);
});
test('tareas: propias pendientes, sin las que solo están en un proyecto; entre fechas', () => {
  const m = montar(EST());
  assert.deepStrictEqual(m.ia({ accion: 'tareas' }).tareas.map((t) => t.id), ['rep', 'a']);
  assert.deepStrictEqual(m.ia({ accion: 'tareas', desde: '2027-01-05', hasta: '2027-01-31' }).tareas.map((t) => t.id), ['a']);
});
test('apuntar: guarda bien, crea el evento, no duplica y la app lo acepta sin arreglos', () => {
  const e = EST(), m = montar(e);
  const r = m.ia({ accion: 'apuntar', titulo: ' Llamar  al taller ', fecha: '2026-12-23', categoria: 'Servicios', subtareas: ['ITV', 'Aceite'] });
  assert.strictEqual(r.ok, true); assert.strictEqual(r.calendario, true); assert.strictEqual(r.tarea.titulo, 'Llamar al taller'); assert.strictEqual(m.rev(), 8);
  assert.strictEqual(m.eventos.length, 1); assert.ok(m.eventos[0].dia); assert.match(m.eventos[0].description, new RegExp('\\[or:' + r.tarea.id + '\\]'));
  assert.strictEqual(m.ia({ accion: 'apuntar', titulo: 'llamar al taller', fecha: '2026-12-23' }).repetida, true); assert.strictEqual(m.est().tareas.length, 4); assert.strictEqual(m.rev(), 8);
  const n = m.est(); assert.strictEqual(R.revisarCopia(n, [], new Date().toISOString()).arreglos, 0); assert.notStrictEqual(n.firma, R.firmaCopia(n)); // la app verá que ha escrito alguien
  const f = S.fusionar(e, n, new Date().toISOString()); assert.strictEqual(f.recibidos, 1); assert.strictEqual(f.estado.tareas.length, 4);
});
test('apuntar: lo dudoso se rechaza con una explicación y no se guarda nada', () => {
  const m = montar(EST());
  [[{ titulo: 'x', fecha: '23/12/2026' }, /AAAA-MM-DD/], [{ titulo: 'x', fecha: '2026-02-30' }, /exista/], [{ titulo: 'x', fecha: 'mañana' }, /Hoy es/], [{ fecha: '2026-12-23' }, /título/], [{ titulo: 'x', categoria: 'clientes' }, /Hay: Fincas/], [{ titulo: 'x', fecha: '2026-12-23', hora: '9:30' }, /HH:MM/], [{ titulo: 'x', hora: '09:30' }, /fecha/], [{ titulo: 'x', prioridad: 'urgente' }, /Alta/]]
    .forEach(([o, re]) => { const r = m.ia(Object.assign({ accion: 'apuntar' }, o)); assert.strictEqual(r.ok, false); assert.match(r.error, re); });
  assert.strictEqual(m.rev(), 7); assert.strictEqual(m.eventos.length, 0);
});
test('cambiar y completar: solo lo pedido; las que se repiten, en la app', () => {
  const m = montar(EST());
  let r = m.ia({ accion: 'cambiar', id: 'a', fecha: '2027-01-12', hora: '10:00' }); assert.strictEqual(r.ok, true);
  let t = m.est().tareas.find((x) => x.id === 'a'); assert.deepStrictEqual([t.titulo, t.fecha, t.hora, t.categoria], ['Pintar', '2027-01-12', '10:00', 'casa']); assert.ok(t.modificada > A); assert.strictEqual(m.eventos.length, 1);
  m.ia({ accion: 'cambiar', id: 'a', fecha: '2027-01-13' }); assert.strictEqual(m.eventos.length, 1);
  assert.match(m.ia({ accion: 'cambiar', id: 'a' }).error, /qué cambiar/); assert.match(m.ia({ accion: 'cambiar', id: 'zz', titulo: 'x' }).error, /No encuentro/);
  assert.match(m.ia({ accion: 'completar', id: 'rep' }).error, /se repite/); assert.match(m.ia({ accion: 'cambiar', id: 'rep', fecha: '2027-02-01' }).error, /se repite/);
  assert.match(m.ia({ accion: 'completar', id: 'a', dia: '2099-01-01' }).error, /no ha llegado/);
  r = m.ia({ accion: 'completar', id: 'a' }); assert.strictEqual(r.ok, true); t = m.est().tareas.find((x) => x.id === 'a'); assert.strictEqual(t.estado, 'hecha'); assert.strictEqual(t.hecha, hoy); assert.strictEqual(m.eventos.length, 0);
  assert.strictEqual(m.est().tareas.length, 3);
});
test('hábitos: por nombre sin tildes, una marca por día y cantidad si se mide', () => {
  const m = montar(EST());
  assert.deepStrictEqual(m.ia({ accion: 'habitos' }).habitos.map((h) => h.hoy), ['sin marcar', 'sin marcar']);
  m.ia({ accion: 'marcar', habito: 'tareas de limpieza' }); m.ia({ accion: 'marcar', habito: 'ha-1' }); assert.strictEqual(m.est().marcas.length, 1); assert.strictEqual(m.est().marcas[0].fecha, hoy);
  assert.match(m.ia({ accion: 'marcar', habito: 'Leer' }).error, /páginas/); assert.strictEqual(m.ia({ accion: 'marcar', habito: 'Leer', cantidad: '12,5' }).cantidad, 12.5);
  assert.match(m.ia({ accion: 'marcar', habito: 'Correr' }).error, /Hay: Tareas de limpieza, Leer/);
});
test('copia vacía o dañada: no escribe; Calendar sin permiso: la tarea se guarda igual', () => {
  assert.match(montar('{"app":"organ').ia({ accion: 'apuntar', titulo: 'x' }).error, /no se puede leer/); assert.match(montar().ia({ accion: 'probar' }).error, /no se puede leer/);
  const m = montar(EST(), undefined, true); const r = m.ia({ accion: 'apuntar', titulo: 'x', fecha: '2026-12-23' }); assert.strictEqual(r.ok, true); assert.strictEqual(r.calendario, false); assert.strictEqual(m.est().tareas.length, 4);
});
