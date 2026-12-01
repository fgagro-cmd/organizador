// node --test test/
const test = require('node:test');
const assert = require('node:assert');
const L = require('../logic.js');

test('días de la semana y domingo de cierre', () => {
  assert.strictEqual(L.diaSemana('2026-11-29'), 7); // domingo
  assert.strictEqual(L.diaSemana('2026-11-30'), 1); // lunes
  assert.strictEqual(L.domingoDe('2026-11-25'), '2026-11-29');
  assert.strictEqual(L.domingoDe('2026-11-29'), '2026-11-29');
});

test('cambio de hora no mueve fechas', () => {
  assert.strictEqual(L.sumarDias('2026-03-28', 1), '2026-03-29');
  assert.strictEqual(L.sumarDias('2026-03-29', 1), '2026-03-30');
  assert.strictEqual(L.sumarDias('2026-10-24', 1), '2026-10-25');
  assert.strictEqual(L.sumarDias('2026-10-25', 1), '2026-10-26');
  assert.strictEqual(L.sumarDias('2026-12-31', 1), '2027-01-01');
});

test('atajos de fecha', () => {
  assert.strictEqual(L.atajo('hoy', '2026-11-25'), '2026-11-25');
  assert.strictEqual(L.atajo('manana', '2026-11-25'), '2026-11-26');
  assert.strictEqual(L.atajo('finde', '2026-11-25'), '2026-11-28'); // miércoles → sábado
  assert.strictEqual(L.atajo('finde', '2026-11-29'), '2026-11-29'); // domingo → hoy
  assert.strictEqual(L.atajo('semana', '2026-11-25'), '2026-11-30'); // lunes siguiente
  assert.strictEqual(L.atajo('semana', '2026-11-29'), '2026-11-30');
  assert.strictEqual(L.atajo('sin', '2026-11-25'), null);
});

test('grupos', () => {
  const hoy = '2026-11-25';
  const g = (o) => L.grupoDe(Object.assign({ estado: 'pendiente' }, o), hoy);
  assert.strictEqual(g({ fecha: '2026-11-20' }), 'atrasadas');
  assert.strictEqual(g({ fecha: hoy }), 'hoy');
  assert.strictEqual(g({ fecha: '2026-11-26' }), 'manana');
  assert.strictEqual(g({ fecha: '2026-11-29' }), 'semana');
  assert.strictEqual(g({ fecha: '2026-11-30' }), 'adelante');
  assert.strictEqual(g({ fecha: null }), 'sinfecha');
  assert.strictEqual(g({ estado: 'hecha', hecha: hoy, fecha: '2026-11-01' }), 'hechas');
  assert.strictEqual(g({ estado: 'hecha', hecha: '2026-11-24' }), null);
});

test('orden: hora, destacada, prioridad', () => {
  const base = { estado: 'pendiente', fecha: '2026-11-25', creada: 'a' };
  const ts = [
    Object.assign({}, base, { id: 1, prioridad: 'Baja' }),
    Object.assign({}, base, { id: 2, prioridad: 'Alta' }),
    Object.assign({}, base, { id: 3, prioridad: 'Baja', destacada: true }),
    Object.assign({}, base, { id: 4, prioridad: 'Baja', hora: '09:00' }),
  ];
  assert.deepStrictEqual(ts.sort(L.ordenTareas).map((t) => t.id), [4, 3, 2, 1]);
});

test('filtros y contadores', () => {
  const hoy = '2026-11-25';
  const ts = [
    { estado: 'pendiente', categoria: 'casa', fecha: '2026-11-20' },
    { estado: 'pendiente', categoria: 'casa', fecha: null },
    { estado: 'pendiente', categoria: 'fincas', fecha: '2026-11-30' },
    { estado: 'hecha', categoria: 'fincas', hecha: hoy },
  ];
  const c = L.contadores(ts, hoy);
  assert.strictEqual(c.todas, 3); assert.strictEqual(c.casa, 2); assert.strictEqual(c.fincas, 1); assert.strictEqual(c.hoy, 1);
  const a = L.agrupar(ts, hoy, 'hoy');
  assert.strictEqual(a.atrasadas.length, 1); assert.strictEqual(a.hechas.length, 1); assert.strictEqual(a.sinfecha.length, 0);
});

test('validar', () => {
  assert.strictEqual(L.validar({ titulo: '   ' }).ok, false);
  assert.strictEqual(L.validar({ titulo: 'x'.repeat(201) }).ok, false);
  const v = L.validar({ titulo: '  Pedir   abono ', categoria: 'nada', fecha: '2026-11-25', hora: '25:00', prioridad: '?' });
  assert.deepStrictEqual(v.tarea, { titulo: 'Pedir abono', categoria: 'personal', fecha: '2026-11-25', hora: null, prioridad: 'Media', aviso: null, repetir: null, notas: '', subtareas: [] });
  assert.strictEqual(L.validar({ titulo: 'a', hora: '09:00' }).tarea.hora, null); // sin fecha no hay hora
});

test('texto de fecha', () => {
  const hoy = '2026-11-25';
  assert.strictEqual(L.textoFecha(hoy, hoy), 'hoy');
  assert.strictEqual(L.textoFecha('2026-11-26', hoy), 'mañana');
  assert.strictEqual(L.textoFecha('2026-11-24', hoy), 'ayer');
  assert.strictEqual(L.textoFecha('2026-11-28', hoy), 'sáb 28');
  assert.strictEqual(L.textoFecha('2026-11-20', hoy), '20 nov');
  assert.strictEqual(L.textoFecha('2027-01-03', hoy), '3 ene 2027');
});

test('horizonte: lo lejano no sale en la lista; sin fecha y hechas sí', () => {
  const hoy = '2026-12-01';
  const ts = [
    { id: 'a', estado: 'pendiente', fecha: '2026-12-16' },  // justo el límite de 15 días
    { id: 'b', estado: 'pendiente', fecha: '2026-12-17' },
    { id: 'c', estado: 'pendiente', fecha: '2027-01-01' },
    { id: 'd', estado: 'pendiente', fecha: null },
    { id: 'e', estado: 'hecha', fecha: '2027-01-01', hecha: hoy },
    { id: 'f', estado: 'pendiente', fecha: '2026-11-20' },  // atrasada
  ];
  const r = L.cortarHorizonte(ts, hoy, 15);
  assert.deepStrictEqual(r.ver.map((t) => t.id), ['a', 'd', 'e', 'f']);
  assert.deepStrictEqual(r.lejos.map((t) => t.id), ['b', 'c']);
  assert.strictEqual(r.desde, '2026-12-17');
  assert.strictEqual(L.cortarHorizonte(ts, hoy, 0).ver.length, 6);
});

test('mover a: destinos de posponer', () => {
  const hoy = '2026-12-01'; // martes
  assert.strictEqual(L.moverA('hoy', hoy, '2026-11-28'), '2026-12-01');
  assert.strictEqual(L.moverA('manana', hoy, '2026-11-28'), '2026-12-02');
  assert.strictEqual(L.moverA('finde', hoy, null), '2026-12-05');
  assert.strictEqual(L.moverA('lunes', hoy, null), '2026-12-07');
  assert.strictEqual(L.moverA('mas7', hoy, '2026-11-20'), '2026-12-08'); // atrasada: desde hoy
  assert.strictEqual(L.moverA('mas7', hoy, '2026-12-10'), '2026-12-17'); // futura: desde su fecha
  assert.strictEqual(L.moverA('mas7', hoy, null), '2026-12-08');
  assert.strictEqual(L.moverA('sin', hoy, '2026-12-10'), null);
  assert.strictEqual(L.moverA('lunes', '2026-12-06', null), '2026-12-07'); // domingo → mañana lunes
});
