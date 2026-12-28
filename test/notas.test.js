const test = require('node:test');
const assert = require('node:assert');
const N = require('../notas.js');
const S = require('../sync.js');
const CATS = [{ id: 'fincas' }, { id: 'personal' }];

test('validar: no vacía, tope, categoría opcional', () => {
  assert.strictEqual(N.validarNota({ texto: '  \n ' }, CATS).ok, false);
  assert.strictEqual(N.validarNota({ texto: 'x'.repeat(N.MAX_NOTA + 1) }, CATS).ok, false);
  assert.deepStrictEqual(N.validarNota({ texto: ' a\r\nb ', categoria: 'fincas', fijada: 1 }, CATS).nota, { titulo: '', texto: 'a\nb', categoria: 'fincas', fijada: true });
  assert.strictEqual(N.validarNota({ texto: 'a', categoria: 'borrada' }, CATS).nota.categoria, null);
});

test('título: opcional, basta con él, en una línea y con tope; al pasar a tarea es la tarea', () => {
  assert.deepStrictEqual(N.validarNota({ titulo: '  Corte \n de agua ', texto: '' }, CATS).nota, { titulo: 'Corte de agua', texto: '', categoria: null, fijada: false });
  assert.strictEqual(N.validarNota({ titulo: ' ', texto: ' ' }, CATS).ok, false);
  assert.strictEqual(N.validarNota({ titulo: 'x'.repeat(N.MAX_TITULO_NOTA + 1), texto: 'a' }, CATS).ok, false);
  assert.ok(N.MAX_TITULO_NOTA <= N.TITULO_TAREA);
  assert.deepStrictEqual(N.tareaDeNota({ titulo: 'Corte de agua', texto: 'lunes\nmartes', categoria: 'fincas' }), { titulo: 'Corte de agua', notas: 'lunes\nmartes', categoria: 'fincas' });
});

test('orden: fijadas primero y la más nueva arriba, sin cambiar la lista original', () => {
  const l = [{ id: '1', creada: '2026-12-01' }, { id: '2', creada: '2026-12-03' }, { id: '3', creada: '2026-11-01', fijada: true }];
  assert.deepStrictEqual(N.ordenarNotas(l).map((x) => x.id), ['3', '2', '1']);
  assert.strictEqual(l[0].id, '1');
});

test('nota a tarea: primera línea y resto; una línea larga va entera a las notas', () => {
  assert.deepStrictEqual(N.tareaDeNota({ texto: 'Riego\nlunes corte de agua\nmartes no', categoria: 'fincas' }), { titulo: 'Riego', notas: 'lunes corte de agua\nmartes no', categoria: 'fincas' });
  assert.strictEqual(N.tareaDeNota({ texto: 'Una' }).notas, '');
  const largo = 'palabra '.repeat(40).trim(); const r = N.tareaDeNota({ texto: largo });
  assert.ok(r.titulo.length <= N.TITULO_TAREA && r.titulo.endsWith('…')); assert.strictEqual(r.notas, largo);
});

test('notas entre aparatos: gana la más reciente, borrados, y una copia antigua sin notas no las borra', () => {
  const a = { id: 'n1', texto: 'A', modificada: '2026-12-16T10:00:00Z' }, a2 = { id: 'n1', texto: 'A2', modificada: '2026-12-16T11:00:00Z' };
  const base = { tareas: [], categorias: [], habitos: [], marcas: [], proyectos: [], borrados: {} };
  const est = (x) => Object.assign({}, base, x);
  assert.strictEqual(S.virgen(est({ notas: [a] })), false);
  let r = S.fusionar(est({ notas: [a] }), est({ notas: [a2, { id: 'n2', texto: 'B', modificada: '2026-12-16T09:00:00Z' }] }), '2026-12-16T12:00:00Z');
  assert.deepStrictEqual(r.estado.notas.map((x) => x.texto), ['A2', 'B']); assert.strictEqual(r.subir, false);
  r = S.fusionar(est({ notas: [a] }), est({ borrados: { 'n|n1': '2026-12-16T11:30:00Z' } }), '2026-12-16T12:00:00Z');
  assert.strictEqual(r.estado.notas.length, 0);
  r = S.fusionar(est({ notas: [a] }), base, '2026-12-16T12:00:00Z');
  assert.strictEqual(r.estado.notas.length, 1); assert.strictEqual(r.subir, true);
});
