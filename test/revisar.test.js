const test = require('node:test');
const assert = require('node:assert');
const R = require('../revisar.js');
const S = require('../sync.js');
const { CATEGORIAS } = require('../logic.js');
const A = '2026-12-22T10:00:00.000Z';
const BIEN = { id: 'ta-1', destacada: false, estado: 'pendiente', hecha: null, orden: 0, creada: A, modificada: A, titulo: 'Riego', categoria: 'fincas', fecha: '2026-12-23', hora: null, prioridad: 'Media', aviso: null, repetir: null, notas: '', subtareas: [] };
const rev = (x) => R.revisarTarea(Object.assign({}, BIEN, x), CATEGORIAS, A);

test('fechas escritas de otra forma', () => {
  const f = (x) => R.leerFecha(x, '2026-12-22');
  [['23/12/2026', '2026-12-23'], ['23-12-26', '2026-12-23'], ['3.1.2027', '2027-01-03'], ['12/23/2026', '2026-12-23'], ['2026/12/5', '2026-12-05'], ['2026-12-23T09:30', '2026-12-23'],
    ['23/12', '2026-12-23'], ['3/1', '2027-01-03'], ['23 de diciembre de 2026', '2026-12-23'], ['miércoles, 23 de diciembre', '2026-12-23'], ['5 ene', '2027-01-05']].forEach(([a, b]) => assert.strictEqual(f(a), b, a));
  ['31/02/2026', '2026-02-30', 'el jueves', 'mañana', '', 20261223, null, '45/45/2026'].forEach((x) => assert.strictEqual(f(x), null, String(x)));
});
test('horas', () => {
  [['9:30', '09:30'], ['9.30', '09:30'], ['09:30:00', '09:30'], ['9h', '09:00'], ['17', '17:00']].forEach(([a, b]) => assert.strictEqual(R.leerHora(a), b, a));
  ['25:00', 'por la tarde', '9:75'].forEach((x) => assert.strictEqual(R.leerHora(x), null, x));
});
test('lo que está bien no se toca (mismo objeto)', () => { const t = Object.assign({}, BIEN); const r = R.revisarTarea(t, CATEGORIAS, A); assert.strictEqual(r.tarea, t); assert.strictEqual(r.tocada, false); });
test('fecha convertida: avisa sin ensuciar las notas; imposible: sin fecha y lo escrito en las notas', () => {
  let r = rev({ fecha: '23/12/2026' }); assert.strictEqual(r.tarea.fecha, '2026-12-23'); assert.strictEqual(r.tarea.notas, ''); assert.ok(r.mirar);
  r = rev({ fecha: 'el jueves', notas: 'Llevar llaves' }); assert.strictEqual(r.tarea.fecha, null); assert.match(r.tarea.notas, /^Llevar llaves\n⚠.*«el jueves»/); assert.ok(r.mirar);
  const otra = R.revisarTarea(r.tarea, CATEGORIAS, A); assert.strictEqual(otra.tocada, false); // no se repite
});
test('categoría, prioridad, estado, título y subtareas', () => {
  assert.strictEqual(rev({ categoria: 'Asesor' }).tarea.categoria, 'asesor');
  let r = rev({ categoria: 'clientes' }); assert.strictEqual(r.tarea.categoria, 'personal'); assert.match(r.tarea.notas, /«clientes»/);
  assert.strictEqual(rev({ prioridad: 'alta' }).tarea.prioridad, 'Alta'); assert.strictEqual(rev({ prioridad: undefined }).tarea.prioridad, 'Media');
  r = rev({ estado: 'completada', hecha: '21/12/2026' }); assert.strictEqual(r.tarea.estado, 'hecha'); assert.strictEqual(r.tarea.hecha, '2026-12-21');
  assert.strictEqual(rev({ titulo: '' }).tarea.titulo, 'Tarea sin título'); assert.strictEqual(rev({ titulo: undefined, tarea: 'Podar' }).tarea.titulo, 'Podar');
  assert.deepStrictEqual(rev({ subtareas: ['uno', { texto: 'dos', hecha: true }] }).tarea.subtareas.map((s) => [s.texto, s.hecha, !!s.id]), [['uno', false, true], ['dos', true, true]]);
  assert.strictEqual(rev({ repetir: 'cada mes' }).tarea.repetir, null);
});
test('sellos: microsegundos valen; con zona horaria se pasan; los del futuro se bajan a ahora', () => {
  assert.strictEqual(R.leerSello('2026-12-21T19:02:48.738679Z', A), '2026-12-21T19:02:48.738679Z');
  assert.strictEqual(R.leerSello('2026-12-22T10:30:00+01:00', A), '2026-12-22T09:30:00.000Z');
  assert.strictEqual(R.leerSello('2027-05-01T00:00:00Z', A), A); assert.strictEqual(R.leerSello('ayer', A), null);
});
test('copia: mínima, texto suelto, id repetido, sin id; dos aparatos llegan a lo mismo', () => {
  const est = { categorias: CATEGORIAS, tareas: [BIEN, { titulo: 'Sin id', fecha: '2026-12-24' }, 'Solo texto', Object.assign({}, BIEN, { titulo: 'Otra con el mismo id' }), null] };
  const a = R.revisarCopia(est, CATEGORIAS, A), b = R.revisarCopia(JSON.parse(JSON.stringify(est)), CATEGORIAS, A);
  assert.deepStrictEqual(a, b); assert.strictEqual(a.estado.tareas.length, 4); assert.strictEqual(new Set(a.estado.tareas.map((t) => t.id)).size, 4);
  assert.strictEqual(a.arreglos, 4); assert.strictEqual(R.revisarCopia(a.estado, CATEGORIAS, A).arreglos, 0);
  assert.strictEqual(Object.keys(S.aplanar(a.estado)).filter((k) => k[0] === 't').length, 4);
});
test('marcas y borrados', () => {
  const r = R.revisarCopia({ tareas: [], categorias: CATEGORIAS, marcas: [{ habito: 'h', fecha: '21/12/2026', estado: 'hecho', modificada: A }], borrados: { 't|x': 1797890400000 } }, [], A);
  assert.strictEqual(r.estado.marcas[0].fecha, '2026-12-21'); assert.match(r.estado.borrados['t|x'], /^2026-12-2\dT/);
});
test('firma: igual tras guardar y leer; cambia si alguien toca la copia', () => {
  const est = { tareas: [BIEN], categorias: CATEGORIAS, borrados: {} }, f = R.firmaCopia(est), c = JSON.parse(JSON.stringify(Object.assign({ firma: f }, est)));
  assert.strictEqual(R.firmaCopia(c), f); c.tareas.push(Object.assign({}, BIEN, { id: 'ta-2' })); assert.notStrictEqual(R.firmaCopia(c), f);
});

test('notas con título (0.7.3): las de antes no se tocan; solo título se queda de título', () => {
  const { revisarCopia } = require('../revisar.js');
  const est = (n) => ({ tareas: [], categorias: [], notas: [n] });
  const vieja = { id: 'no-1', texto: 'Hola', categoria: null, fijada: false, creada: A, modificada: A };
  for (const n of [vieja, Object.assign({ titulo: 'T' }, vieja)]) { const r = revisarCopia(est(n), A); assert.strictEqual(r.arreglos, 0); assert.strictEqual(r.estado.notas[0], n); }
  let r = revisarCopia(est({ id: 'no-2', titulo: 'Solo título', creada: A, modificada: A }), A).estado.notas[0];
  assert.strictEqual(r.titulo, 'Solo título'); assert.strictEqual(r.texto, '');
  r = revisarCopia(est(Object.assign({}, vieja, { titulo: 25 })), A).estado.notas[0]; assert.strictEqual(r.titulo, '25'); assert.strictEqual(r.texto, 'Hola');
});
