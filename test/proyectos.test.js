// node --test test/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const P = require('../proyectos.js');

const base = (o) => Object.assign({ estado: 'pendiente', hecha: null, subtareas: [], categoria: 'proyectos', prioridad: 'Media', creada: '2026-12-01T10:00:00Z' }, o);
const datos = () => [
  base({ id: 'a', titulo: 'Pedir presupuestos', proyecto: 'p1', enProyecto: true, ordenP: 1 }),
  base({ id: 'b', titulo: 'Elegir placas', proyecto: 'p1', enProyecto: true, ordenP: 0,
    subtareas: [{ id: 's1', texto: 'Mirar marcas', hecha: true }, { id: 's2', texto: 'Llamar instalador', hecha: false }, { id: 's3', texto: 'Ver subvención', hecha: false }] }),
  base({ id: 'c', titulo: 'Firmar', proyecto: 'p1', enProyecto: false, fecha: '2026-12-03', pasada: '2026-12-01' }),
  base({ id: 'd', titulo: 'Medir tejado', proyecto: 'p1', enProyecto: true, estado: 'hecha', hecha: '2026-11-30' }),
  base({ id: 'x', titulo: 'Otra cosa', proyecto: null }),
];
let n = 0;
const nid = (p) => p + '-' + (++n);

test('items: por hacer en su orden, en Tareas y hechas', () => {
  const it = P.itemsProyecto('p1', datos());
  assert.deepStrictEqual(it.porHacer.map((t) => t.id), ['b', 'a']);
  assert.deepStrictEqual(it.enTareas.map((t) => t.id), ['c']);
  assert.deepStrictEqual(it.hechas.map((t) => t.id), ['d']);
});

test('avance: subtareas cuentan una a una', () => {
  const a = P.avanceProyecto('p1', datos());
  // a(1) + b(3 subtareas, 1 hecha) + c(1) + d(1, hecha) = 6 unidades, 2 hechas
  assert.deepStrictEqual([a.total, a.hechas, a.pct, a.porHacer, a.enTareas], [6, 2, 33, 2, 1]);
  assert.deepStrictEqual(P.avanceProyecto('nada', datos()), { total: 0, hechas: 0, pct: 0, porHacer: 0, enTareas: 0 });
});

test('pasar a Tareas: tarea entera y subtarea suelta, ligadas al proyecto', () => {
  const ts = datos();
  const r = P.pasarATareas(['t:a', 's:b:s2', 's:b:s1'], ts, '2026-12-02', '2026-12-01', 'AHORA', nid);
  assert.strictEqual(r.nuevas, 1); // s1 ya estaba hecha
  const a = r.cambiadas.find((t) => t.id === 'a');
  assert.deepStrictEqual([a.enProyecto, a.fecha, a.pasada, a.proyecto], [false, '2026-12-02', '2026-12-01', 'p1']);
  const nueva = r.cambiadas.find((t) => t.deSub);
  assert.deepStrictEqual([nueva.titulo, nueva.proyecto, nueva.enProyecto, nueva.fecha, nueva.categoria], ['Llamar instalador', 'p1', false, '2026-12-02', 'proyectos']);
  const b = r.cambiadas.find((t) => t.id === 'b');
  assert.strictEqual(b.subtareas.find((s) => s.id === 's2').tarea, nueva.id);
  assert.strictEqual(b.enProyecto, true); // el padre sigue en el proyecto
  // El avance no cuenta doble la subtarea pasada
  const todas = ts.filter((t) => !r.cambiadas.some((c) => c.id === t.id)).concat(r.cambiadas);
  assert.strictEqual(P.avanceProyecto('p1', todas).total, 6);
  // Al completarla en Tareas, la subtarea sale hecha en el proyecto
  nueva.estado = 'hecha'; nueva.hecha = '2026-12-02';
  assert.strictEqual(P.estadoSub(b.subtareas.find((s) => s.id === 's2'), b, todas).hecha, true);
  assert.strictEqual(P.avanceProyecto('p1', todas).hechas, 3);
  // Una subtarea ya pasada no se vuelve a pasar
  assert.strictEqual(P.pasarATareas(['s:b:s2'], todas, '2026-12-05', '2026-12-01', 'AHORA', nid).nuevas, 0);
});

test('pasar a Tareas: si eliges la tarea y su subtarea, la subtarea viaja dentro', () => {
  const r = P.pasarATareas(['t:b', 's:b:s2'], datos(), null, '2026-12-01', 'AHORA', nid);
  assert.strictEqual(r.nuevas, 0);
  assert.strictEqual(r.cambiadas.length, 1);
  assert.deepStrictEqual([r.cambiadas[0].fecha, r.cambiadas[0].enProyecto], [null, false]);
});

test('semana del proyecto: sacadas y hechas', () => {
  assert.deepStrictEqual(P.semanaProyecto('p1', datos(), '2026-11-30', '2026-12-06'), { sacadas: 1, hechas: 1 });
});

test('reordenar: el trozo visible ocupa sus huecos', () => {
  const todos = [{ id: 'a', orden: 0 }, { id: 'b', orden: 1 }, { id: 'c', orden: 2 }, { id: 'd', orden: 3 }];
  // visibles b y d (a y c filtrados): d pasa delante de b
  const c = P.reordenar(todos, ['d', 'b'], 'orden');
  const fin = todos.map((x) => { const k = c.find((y) => y.id === x.id); return [x.id, k ? k.orden : x.orden]; }).sort((x, y) => x[1] - y[1]).map((x) => x[0]);
  assert.deepStrictEqual(fin, ['a', 'd', 'c', 'b']);
});

test('ordenar, buscar y validar', () => {
  const ps = [{ id: 'p1', nombre: 'Placas solares', orden: 1, estado: 'activo' }, { id: 'p2', nombre: 'Almacén', orden: 0, estado: 'activo' }, { id: 'p3', nombre: 'Web', estado: 'terminado', terminado: '2026-11-01' }, { id: 'p4', nombre: 'Riego', estado: 'terminado', terminado: '2026-11-20' }];
  assert.deepStrictEqual(P.ordenarProyectos(ps.slice(0, 2)).map((p) => p.id), ['p2', 'p1']);
  assert.deepStrictEqual(P.ordenarProyectos(ps.slice(2)).map((p) => p.id), ['p4', 'p3']);
  assert.deepStrictEqual(P.buscarProyectos(ps, datos(), 'instalador').map((p) => p.id), ['p1']);
  assert.deepStrictEqual(P.buscarProyectos(ps, datos(), '').length, 4);
  assert.strictEqual(P.validarProyecto({ nombre: '  ' }).ok, false);
  const v = P.validarProyecto({ nombre: ' Nave  nueva ', estado: 'raro', fechaObjetivo: '2027-03-01' });
  assert.deepStrictEqual([v.proyecto.nombre, v.proyecto.estado, v.proyecto.fechaObjetivo], ['Nave nueva', 'activo', '2027-03-01']);
});

test('tabla espejo de la hoja', () => {
  const t = P.tablaProyectos([{ id: 'p1', nombre: 'Placas', estado: 'activo', orden: 0, creada: '2026-12-01T10:00:00Z' }], datos());
  assert.strictEqual(t.nombre, 'Proyectos');
  assert.strictEqual(t.filas[0].length, t.cabecera.length);
  assert.deepStrictEqual(t.filas[0].slice(0, 10), ['1', 'Placas', 'Activo', '', 33, 2, 6, 2, 1, 'Elegir placas']);
});
