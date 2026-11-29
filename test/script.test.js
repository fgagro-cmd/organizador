// Prueba el script de Google (google-sheets/Codigo.gs) con dobles de SpreadsheetApp y CalendarApp.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const vm = require('vm');

function cargar(hojas, eventos) {
  const tz = 'Europe/Madrid';
  const fmt = (d, z, f) => {
    const p = (n) => String(n).padStart(2, '0');
    const s = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    return f === 'yyyy-MM-dd' ? s : s + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  };
  const parse = (s) => { const [a, b] = s.split(' '); const [y, m, d] = a.split('-').map(Number); const [h, mi] = (b || '0:0').split(':').map(Number); return new Date(y, m - 1, d, h, mi); };
  const libro = (pest) => ({
    getSpreadsheetTimeZone: () => tz,
    getSheetByName: (n) => (pest[n] ? { getLastRow: () => pest[n].length, getLastColumn: () => pest[n][0].length, getRange: (r, c, nr, nc) => ({ getValues: () => pest[n].slice(r - 1, r - 1 + nr).map((f) => f.slice(c - 1, c - 1 + nc)), getValue: () => pest[n][r - 1][c - 1] }) } : null),
  });
  function evento(o) {
    const e = Object.assign({ avisos: [] }, o);
    return { getDescription: () => e.desc, getTitle: () => e.titulo, setTitle: (t) => { e.titulo = t; }, setDescription: (d) => { e.desc = d; },
      isAllDayEvent: () => e.todoDia, getAllDayStartDate: () => e.ini, getStartTime: () => e.ini, getPopupReminders: () => e.avisos,
      deleteEvent: () => { eventos.splice(eventos.indexOf(e), 1); }, removeAllReminders: () => { e.avisos = []; }, addPopupReminder: (m) => { e.avisos.push(m); }, _e: e };
  }
  const cal = {
    getEvents: () => eventos.map((e) => e._obj),
    createEvent: (t, ini, fin, o) => { const e = { titulo: t, ini, todoDia: false, desc: o.description, avisos: [] }; const ob = evento(e); e._obj = ob; Object.assign(e, ob._e); eventos.push(ob._e); ob._e._obj = ob; return ob; },
    createAllDayEvent: (t, ini, o) => { const ob = evento({ titulo: t, ini, todoDia: true, desc: o.description }); ob._e._obj = ob; eventos.push(ob._e); return ob; },
  };
  const ctx = {
    SpreadsheetApp: { openById: (id) => { if (!hojas[id]) throw new Error('no existe ' + id); return libro(hojas[id]); }, getActiveSpreadsheet: () => libro({}) },
    CalendarApp: { getCalendarsByName: () => [Object.assign({ isOwnedByMe: () => true }, cal)], Color: { GREEN: 'g' } },
    Utilities: { formatDate: fmt, parseDate: parse, sleep: () => {} },
    Session: { getScriptTimeZone: () => tz },
    LockService: {}, ContentService: {}, Logger: { log: () => {} },
  };
  let codigo = fs.readFileSync(__dirname + '/../google-sheets/Codigo.gs', 'utf8');
  codigo = codigo.replace("asesor: 'PEGA-AQUI-EL-ID-DE-LA-HOJA-ASESOR'", "asesor: 'A'").replace("fincas: 'PEGA-AQUI-EL-ID-DE-LA-HOJA-STOCK-FINCAS'", "fincas: 'F'");
  vm.createContext(ctx);
  vm.runInContext(codigo + '\nthis.leerOrganizacion = leerOrganizacion; this.sincronizarCalendario = sincronizarCalendario; this.hojasConfiguradas = hojasConfiguradas;', ctx);
  return ctx;
}

test('leerOrganizacion: lee por cabecera, fechas a texto, hechas recientes, fuente sin configurar', () => {
  const hoy = new Date();
  const viejo = new Date(Date.now() - 500 * 864e5);
  const hojas = {
    A: { 'Tareas': [['Semana (domingo)', 'Cuándo', 'Tipo', 'Tarea', 'ID tarea'], [new Date(2026, 11, 6), 'La semana que viene', 'Visita', '', 'ta-1'], ['', '', '', '', '']],
         'Tareas hechas': [['Hecha', 'Tarea', 'ID tarea'], [hoy, 'Reciente', 'x1'], [viejo, 'Vieja', 'x2']],
         '_copia': [['Copia', new Date('2026-11-29T14:28:00Z')]] },
    F: { 'Tareas': [['Semana (domingo)', 'Tarea', 'ID tarea'], [new Date(2026, 11, 6), 'Echar basura', 'u-1']] },
  };
  const c = cargar(hojas, []);
  const r = c.leerOrganizacion();
  assert.strictEqual(r.fuentes.asesor.ok, true);
  assert.strictEqual(r.fuentes.asesor.tareas.length, 1);
  assert.strictEqual(r.fuentes.asesor.tareas[0]['Semana (domingo)'], '2026-12-06');
  assert.strictEqual(r.fuentes.asesor.hechas.length, 1);
  assert.strictEqual(r.fuentes.asesor.copiada, '2026-11-29T14:28:00.000Z');
  assert.strictEqual(r.fuentes.fincas.tareas[0]['Tarea'], 'Echar basura');
  assert.strictEqual(r.fuentes.fincas.hechas.length, 0);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r.fuentes.agro)), { ok: false, error: 'sin configurar' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(c.hojasConfiguradas())), { asesor: true, fincas: true, agro: false });
});

test('calendario: crea, no duplica, cambia hora y aviso, borra lo que sobra', () => {
  const eventos = [];
  const c = cargar({}, eventos);
  const t1 = { id: 'a', fecha: '2026-12-01', hora: '21:00', aviso: 10, titulo: 'Basura', prioridad: 'Baja', icono: '🏠', categoria: 'Casa' };
  const t2 = { id: 'b', fecha: '2026-12-31', hora: '', aviso: 960, titulo: 'Seguro', prioridad: 'Media', icono: '🚜', categoria: 'Servicios' };
  let r = c.sincronizarCalendario([t1, t2]);
  assert.strictEqual(r.creados, 2); assert.strictEqual(eventos.length, 2);
  assert.strictEqual(eventos.find((e) => e.desc.indexOf('[or:a]') > -1).todoDia, false);
  assert.deepStrictEqual(eventos.find((e) => e.desc.indexOf('[or:b]') > -1).avisos, [960]);
  r = c.sincronizarCalendario([t1, t2]);
  assert.strictEqual(r.creados, 0); assert.strictEqual(r.cambiados, 0); assert.strictEqual(eventos.length, 2);
  r = c.sincronizarCalendario([Object.assign({}, t1, { hora: '22:00', aviso: 30 })]);
  assert.strictEqual(r.cambiados, 1); assert.strictEqual(r.borrados, 1); assert.strictEqual(eventos.length, 1);
  assert.deepStrictEqual(eventos[0].avisos, [30]);
  r = c.sincronizarCalendario([]);
  assert.strictEqual(eventos.length, 0);
});

test('calendario «Hábitos»: crea series, no repite si no cambia, rehace al cambiar y borra las que sobran', () => {
  const props = {};
  const series = {};
  let n = 0;
  const regla = { calls: [] };
  const chain = new Proxy({}, { get: (_, k) => (...a) => { regla.calls.push([k].concat(a)); return chain; } });
  const calH = {
    isOwnedByMe: () => true,
    createEventSeries: (titulo, ini, fin, rec, o) => { const id = 's' + (++n); const se = { getId: () => id, removeAllReminders: () => {}, addPopupReminder: () => {}, deleteEventSeries: () => { delete series[id]; } }; series[id] = { titulo, ini, desc: o.description }; return se; },
    getEventSeriesById: (id) => (series[id] ? { deleteEventSeries: () => { delete series[id]; } } : null),
  };
  const fs = require('fs'), vm = require('vm');
  const ctx = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    CalendarApp: { getCalendarsByName: () => [calH], newRecurrence: () => chain, Weekday: { MONDAY: 'MO', TUESDAY: 'TU', WEDNESDAY: 'WE', THURSDAY: 'TH', FRIDAY: 'FR', SATURDAY: 'SA', SUNDAY: 'SU' }, Color: { PALE_BLUE: 'pb' } },
    Utilities: { parseDate: (s) => new Date(s.replace(' ', 'T') + ':00') }, Session: { getScriptTimeZone: () => 'Europe/Madrid' },
    SpreadsheetApp: {}, LockService: {}, ContentService: {}, Logger: { log: () => {} },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(__dirname + '/../google-sheets/Codigo.gs', 'utf8') + '\nthis.sincronizarHabitos = sincronizarHabitos;', ctx);
  const leer = { id: 'ha-1', nombre: 'Leer', icono: '📖', aviso: '22:00', inicio: '2026-11-30', frecuencia: { tipo: 'diaria' }, texto: 'cada día' };
  const riego = { id: 'ha-2', nombre: 'Riegos', icono: '💧', aviso: '08:00', inicio: '2026-11-30', frecuencia: { tipo: 'dias', dias: [1, 4] }, texto: 'L J' };
  let r = ctx.sincronizarHabitos([leer, riego]);
  assert.strictEqual(r.creados, 2); assert.strictEqual(Object.keys(series).length, 2);
  assert.ok(regla.calls.some((c) => c[0] === 'onlyOnWeekdays' && JSON.stringify(c[1]) === '["MO","TH"]'));
  r = ctx.sincronizarHabitos([leer, riego]);
  assert.strictEqual(r.creados, 0); assert.strictEqual(r.iguales, 2);
  r = ctx.sincronizarHabitos([Object.assign({}, leer, { aviso: '21:30' })]);
  assert.strictEqual(r.creados, 1); assert.strictEqual(r.borrados, 2); assert.strictEqual(Object.keys(series).length, 1);
  r = ctx.sincronizarHabitos([]);
  assert.strictEqual(Object.keys(series).length, 0);
});
