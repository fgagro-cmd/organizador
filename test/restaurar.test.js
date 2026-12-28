'use strict';
const test = require('node:test'), assert = require('node:assert');
const { adoptar, fusionar, huella } = require('../sync.js');
const T = (id, titulo, m) => ({ id, titulo, modificada: m });
const A = '2026-12-28T10:00:00.000Z', V = '2026-12-01T10:00:00.000Z', N = '2026-12-20T10:00:00.000Z';
const base = (x) => Object.assign({ tareas: [], categorias: [{ id: 'c1', nombre: 'Casa', orden: 1 }], habitos: [], marcas: [], proyectos: [], notas: [], borrados: {} }, x);
const copia = base({ tareas: [T('a', 'Regar', V), T('b', 'Podar', V)], habitos: [{ id: 'h', nombre: 'Leer', modificado: V }] });
const hoy = base({ tareas: [T('a', 'Regar', N), T('c', 'Nueva', N)], borrados: { 't|b': N }, habitos: [{ id: 'h', nombre: 'Correr', modificado: N }] });

test('restaurar: queda lo de la copia y lo posterior se borra', () => {
  const r = adoptar(hoy, copia, A);
  assert.deepEqual(r.tareas.map((t) => t.id), ['a', 'b']);
  assert.equal(r.tareas[0].modificada, N, 'lo que ya era igual no se toca');
  assert.equal(r.tareas[1].modificada, A);
  assert.equal(r.habitos[0].nombre, 'Leer'); assert.equal(r.habitos[0].modificado, A);
  assert.equal(r.borrados['t|c'], A); assert.equal(r.borrados['t|b'], undefined);
});
test('restaurar manda sobre la hoja y sobre otro aparato', () => {
  const r = adoptar(hoy, copia, A);
  const hoja = fusionar(r, hoy, A);
  assert.equal(hoja.subir, true); assert.equal(hoja.recibidos, 0); assert.equal(huella(hoja.estado), huella(r));
  const otro = fusionar(hoy, hoja.estado, A);
  assert.equal(huella(otro.estado), huella(r));
});
test('una copia sin notas no borra las notas; en un aparato vacío entra todo', () => {
  const sin = base({ tareas: [T('a', 'Regar', V)] }); delete sin.notas;
  assert.equal(adoptar(base({ notas: [{ id: 'n', texto: 'x', modificada: N }] }), sin, A).notas.length, 1);
  assert.equal(adoptar(base(), copia, A).tareas.length, 2);
});
