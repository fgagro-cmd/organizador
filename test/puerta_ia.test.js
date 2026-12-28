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

/* ---------- 28/12/2026: historial_habitos, crear_habito, completadas y marcar ampliado ---------- */
const G = require('../seguimiento.js'), { sumarDias } = require('../logic.js');
const dia = (n) => sumarDias(hoy, n);
test('historial_habitos: 7 días por defecto; distingue sin marcar, no tocaba y cantidad; no guarda nada', () => {
  const e = EST(); e.habitos.push({ id: 'ha-3', nombre: 'Viejo', medida: null, archivado: true });
  e.marcas = [{ habito: 'ha-1', fecha: dia(-1), estado: 'no', cantidad: null }, { habito: 'ha-1', fecha: dia(-6), estado: 'saltado', cantidad: null }, { habito: 'ha-1', fecha: dia(-7), estado: 'hecho', cantidad: null }, { habito: 'ha-2', fecha: hoy, estado: 'parcial', cantidad: 5 }];
  const m = montar(e); let r = m.ia({ accion: 'historial_habitos' });
  assert.strictEqual(r.ok, true); assert.deepStrictEqual([r.desde, r.hasta], [dia(-6), hoy]); assert.deepStrictEqual(r.habitos.map((h) => h.id), ['ha-1', 'ha-2']);
  assert.deepStrictEqual(r.habitos[0].marcas.map((x) => x.estado), ['saltado', 'sin marcar', 'sin marcar', 'sin marcar', 'sin marcar', 'no', 'sin marcar']);
  assert.deepStrictEqual(r.habitos[1].marcas[6], { fecha: hoy, estado: 'parcial', cantidad: 5 }); assert.strictEqual('cantidad' in r.habitos[0].marcas[0], false);
  r = m.ia({ accion: 'Historial hábitos', desde: dia(-7), hasta: dia(-7) }); assert.deepStrictEqual(r.habitos[0].marcas, [{ fecha: dia(-7), estado: 'hecho' }]);
  assert.strictEqual(m.ia({ accion: 'historial_habitos', desde: dia(-1), hasta: '2099-01-01' }).habitos[0].marcas.length, 2);
  [[{ desde: '1/12/2026' }, /AAAA-MM-DD/], [{ desde: dia(0), hasta: dia(-2) }, /posterior/], [{ desde: dia(3) }, /no ha llegado/], [{ desde: dia(-800) }, /un año/]].forEach(([o, re]) => { const x = m.ia(Object.assign({ accion: 'historial_habitos' }, o)); assert.strictEqual(x.ok, false); assert.match(x.error, re); });
  assert.strictEqual(m.rev(), 7);
});
test('historial_habitos: «toca» y la frecuencia coinciden con la app en todos los tipos', () => {
  const e = EST(), ini = dia(-100);
  e.habitos = [{ tipo: 'diaria' }, { tipo: 'dias', dias: [1, 3, 7] }, { tipo: 'cadaN', n: 3 }, { tipo: 'semana', veces: 3 }, { tipo: 'mes', veces: 1 }, { tipo: 'diames', dia: 31 }].map((frecuencia, i) => ({ id: 'h' + i, nombre: 'h' + i, inicio: ini, frecuencia, medida: null, archivado: false }));
  const r = montar(e).ia({ accion: 'historial_habitos', desde: dia(-105) });
  r.habitos.forEach((h, i) => { assert.strictEqual(h.frecuencia, G.textoFrecuencia(e.habitos[i].frecuencia)); assert.strictEqual(h.marcas.length, 106); h.marcas.forEach((x) => assert.strictEqual(x.toca !== false, G.tocaDia(e.habitos[i], x.fecha), h.nombre + ' ' + x.fecha)); });
});
test('crear_habito: igual que uno de la app, llega a los aparatos y no duplica', () => {
  const e = EST(); e.habitos.push({ id: 'ha-3', nombre: 'Andar', medida: null, archivado: true });
  const m = montar(e); let r = m.ia({ accion: 'crear_habito', nombre: ' Beber  agua ', meta: '2,5 L al día' });
  assert.strictEqual(r.ok, true); assert.deepStrictEqual([r.nombre, r.meta, r.inicio, r.rev], ['Beber agua', '2.5 L', hoy, 8]);
  const h = m.est().habitos.find((x) => x.id === r.id), v = G.validarHabito(h); assert.strictEqual(v.ok, true); Object.keys(v.habito).forEach((k) => assert.deepStrictEqual(h[k], v.habito[k], k));
  assert.strictEqual(G.statsHabito(h, [], hoy).total, 0); assert.strictEqual(h.orden, 3);
  const f = S.fusionar(e, m.est(), new Date().toISOString()); assert.strictEqual(f.estado.habitos.length, 4); assert.strictEqual(f.recibidos, 1);
  [[{ nombre: 'béber AGUA' }, /Ya existe/], [{ nombre: 'andar' }, /archivado/], [{}, /Falta el nombre/], [{ nombre: 'x', meta: 'mucho' }, /meta/], [{ nombre: 'x', meta: '3 veces por semana' }, /app/], [{ nombre: 'x', meta: 0 }, /meta/], [{ nombre: 'x'.repeat(81) }, /80/]].forEach(([o, re]) => { r = m.ia(Object.assign({ accion: 'crear_habito' }, o)); assert.strictEqual(r.ok, false); assert.match(r.error, re); });
  assert.strictEqual(m.rev(), 8); assert.strictEqual(m.est().habitos.length, 4);
  assert.strictEqual(m.ia({ accion: 'crear_habito', nombre: 'Estirar' }).meta, null);
});
test('completadas: hoy por defecto, por el día en que se hicieron; cuadra con el Resumen de la app', () => {
  const e = EST();
  e.tareas.push(T('h1', { titulo: 'Uno', estado: 'hecha', hecha: hoy, fecha: dia(-3), hora: '09:00' }), T('h2', { estado: 'hecha', hecha: dia(-1) }), T('h3', { estado: 'hecha', hecha: hoy, enProyecto: true, proyecto: 'p' }));
  const m = montar(e), r = m.ia({ accion: 'completadas' });
  assert.deepStrictEqual(r.tareas[0], { id: 'h1', titulo: 'Uno', fecha: dia(-3), hora: '09:00', categoria: 'Casa', prioridad: 'Media', completada: hoy });
  assert.strictEqual(r.total, G.hechasTodas(e.tareas, []).filter((x) => x.dia === hoy).length);
  assert.deepStrictEqual(m.ia({ accion: 'completadas', desde: dia(-1) }).tareas.map((t) => t.id), ['h2', 'h1', 'h3']);
  assert.deepStrictEqual(m.ia({ accion: 'completadas', hasta: dia(-1) }).tareas.map((t) => t.id), ['h2']);
  assert.deepStrictEqual(m.ia({ accion: 'completadas', desde: dia(-9), hasta: dia(-8) }).tareas, []); assert.strictEqual(m.rev(), 7);
});
test('marcar: otro día, estado y cantidad; conserva la nota; lo que no cuadra no se guarda', () => {
  const e = EST(); e.habitos[0].inicio = dia(-5); e.marcas = [{ habito: 'ha-1', fecha: dia(-1), estado: 'hecho', cantidad: null, nota: 'con lluvia', modificada: A }];
  const m = montar(e), marca = (h, d) => m.est().marcas.find((x) => x.habito === h && x.fecha === d);
  let r = m.ia({ accion: 'marcar', habito: 'ha-1', fecha: dia(-1), estado: 'No' }); assert.deepStrictEqual([r.ok, r.dia, r.estado], [true, dia(-1), 'no']);
  assert.strictEqual(marca('ha-1', dia(-1)).nota, 'con lluvia'); assert.strictEqual(m.est().marcas.length, 1);
  m.ia({ accion: 'marcar', habito: 'ha-1', dia: dia(-2) }); assert.strictEqual(marca('ha-1', dia(-2)).estado, 'hecho'); // «dia» sigue valiendo
  m.ia({ accion: 'marcar', habito: 'Leer', fecha: dia(-1), cantidad: 25 }); assert.strictEqual(marca('ha-2', dia(-1)).estado, 'hecho');
  r = m.ia({ accion: 'marcar', habito: 'Leer', cantidad: 5 }); assert.strictEqual(r.estado, 'parcial'); assert.strictEqual(G.marcaHecha(e.habitos[1], marca('ha-2', hoy)), false);
  assert.strictEqual(m.ia({ accion: 'marcar', habito: 'Leer', estado: 'saltado' }).cantidad, null);
  assert.match(m.ia({ accion: 'marcar', habito: 'ha-1', cantidad: 3 }).aviso, /sí o no/);
  const rev = m.rev();
  [[{ habito: 'ha-1', fecha: dia(1) }, /no ha llegado/], [{ habito: 'ha-1', fecha: dia(-6) }, /empieza/], [{ habito: 'ha-1', estado: 'regular' }, /hecho, no o saltado/], [{ habito: 'Leer', estado: 'no', cantidad: 5 }, /no va cantidad/], [{ habito: 'Leer', cantidad: 'x' }, /Falta la cantidad/]].forEach(([o, re]) => { r = m.ia(Object.assign({ accion: 'marcar' }, o)); assert.strictEqual(r.ok, false); assert.match(r.error, re); });
  assert.strictEqual(m.rev(), rev);
});
