const test = require('node:test');
const assert = require('node:assert');
const S = require('../sync.js');

const T = (id, titulo, mod, extra) => Object.assign({ id, titulo, estado: 'pendiente', modificada: mod }, extra || {});
const C = (id, nombre, mod) => Object.assign({ id, nombre, orden: 0 }, mod ? { modificada: mod } : {});
const AHORA = '2026-11-30T20:00:00.000Z';

test('cada aparato aporta lo suyo y gana el cambio más reciente', () => {
  const movil = { tareas: [T('a', 'Riego', '2026-11-30T10:00:00Z'), T('b', 'Poda móvil', '2026-11-30T12:00:00Z')], categorias: [C('casa', 'Casa')] };
  const hoja = { tareas: [T('b', 'Poda PC', '2026-11-30T11:00:00Z'), T('c', 'Seguro', '2026-11-30T09:00:00Z')], categorias: [C('casa', 'Casa')] };
  const r = S.fusionar(movil, hoja, AHORA);
  assert.deepStrictEqual(r.estado.tareas.map((t) => t.id + ':' + t.titulo), ['a:Riego', 'b:Poda móvil', 'c:Seguro']);
  assert.strictEqual(r.recibidos, 1);           // le llega «c»
  assert.strictEqual(r.subir, true);            // la hoja no tiene «a» ni la última «b»
});

test('empate: gana la hoja; sin cambios no se sube nada', () => {
  const x = { tareas: [T('a', 'A', '2026-11-30T10:00:00Z')], categorias: [] };
  const r = S.fusionar(x, JSON.parse(JSON.stringify(x)), AHORA);
  assert.strictEqual(r.recibidos, 0); assert.strictEqual(r.subir, false);
  const r2 = S.fusionar({ tareas: [T('a', 'Local', 's')] }, { tareas: [T('a', 'Hoja', 's')] }, AHORA);
  assert.strictEqual(r2.estado.tareas[0].titulo, 'Hoja');
});

test('borrados viajan: un borrado más reciente que el cambio gana; un cambio posterior lo revive', () => {
  const movil = { tareas: [T('a', 'A', '2026-11-30T10:00:00Z')], borrados: {} };
  const pc = { tareas: [], borrados: { 't|a': '2026-11-30T11:00:00Z' } };
  let r = S.fusionar(movil, pc, AHORA);
  assert.strictEqual(r.estado.tareas.length, 0); assert.strictEqual(r.estado.borrados['t|a'], '2026-11-30T11:00:00Z');
  const movil2 = { tareas: [T('a', 'A editada', '2026-11-30T12:00:00Z')] };
  r = S.fusionar(movil2, pc, AHORA);
  assert.strictEqual(r.estado.tareas.length, 1); assert.strictEqual(r.estado.borrados['t|a'], undefined);
  assert.strictEqual(r.subir, true);
});

test('borrados viejos se olvidan', () => {
  const r = S.fusionar({ tareas: [T('x', 'x', '2026-11-30T10:00:00Z')] }, { tareas: [], borrados: { 't|viejo': '2024-01-01T00:00:00Z' } }, AHORA);
  assert.strictEqual(r.estado.borrados['t|viejo'], undefined);
});

test('aparato nuevo (vacío) se queda con la hoja tal cual, sin subir sus categorías de fábrica', () => {
  const nuevo = { tareas: [], habitos: [], marcas: [], categorias: [C('casa', 'Casa'), C('ocio', 'Ocio')] };
  const hoja = { tareas: [T('a', 'A', '2026-11-30T10:00:00Z')], categorias: [C('casa', 'Casa y jardín', '2026-11-29T10:00:00Z')], borrados: { 'c|ocio': '2026-11-29T09:00:00Z' } };
  const r = S.fusionar(nuevo, hoja, AHORA);
  assert.deepStrictEqual(r.estado.categorias.map((c) => c.nombre), ['Casa y jardín']);
  assert.strictEqual(r.subir, false); assert.strictEqual(r.estado.tareas.length, 1);
});

test('hoja vacía: el aparato sube lo suyo', () => {
  const movil = { tareas: [T('a', 'A', '2026-11-30T10:00:00Z')], categorias: [C('casa', 'Casa')] };
  const r = S.fusionar(movil, null, AHORA);
  assert.strictEqual(r.subir, true); assert.strictEqual(r.estado.tareas.length, 1);
});

test('hábitos, marcas del mismo día en dos aparatos y objetivo', () => {
  const h = { id: 'ha1', nombre: 'Leer', modificado: '2026-11-01T00:00:00Z' };
  const movil = { habitos: [h], marcas: [{ habito: 'ha1', fecha: '2026-11-30', estado: 'hecho', modificada: '2026-11-30T08:00:00Z' }], objetivo: { dia: 5, semana: 25, mod: '2026-11-01T00:00:00Z' } };
  const pc = { habitos: [h], marcas: [{ habito: 'ha1', fecha: '2026-11-30', estado: 'saltado', modificada: '2026-11-30T09:00:00Z' }, { habito: 'ha1', fecha: '2026-11-29', estado: 'hecho', modificada: '2026-11-29T21:00:00Z' }], objetivo: { dia: 8, semana: 40, mod: '2026-11-30T09:30:00Z' } };
  const r = S.fusionar(movil, pc, AHORA);
  assert.deepStrictEqual(r.estado.marcas.map((m) => m.fecha + ':' + m.estado), ['2026-11-29:hecho', '2026-11-30:saltado']);
  assert.strictEqual(r.estado.objetivo.dia, 8);
  assert.strictEqual(r.recibidos, 3);
});

test('las tareas de Organización nunca viajan en la copia', () => {
  const r = S.fusionar({ tareas: [T('a', 'A', 'x'), { id: 'org-asesor-1', org: true, titulo: 'x' }] }, null, AHORA);
  assert.strictEqual(r.estado.tareas.length, 1);
});

test('proyectos: viajan en la copia común, gana el más reciente y se respetan los borrados', () => {
  const S = require('../sync.js');
  const pa = { id: 'pr-1', nombre: 'Nave', estado: 'activo', orden: 0, modificada: '2026-12-01T10:00:00.000Z' };
  const pb = Object.assign({}, pa, { nombre: 'Nave nueva', modificada: '2026-12-01T11:00:00.000Z' });
  const local = { tareas: [{ id: 't1', titulo: 'x', modificada: '2026-12-01T09:00:00.000Z' }], categorias: [], habitos: [], marcas: [], proyectos: [pa], borrados: {} };
  const remoto = { tareas: [], categorias: [], habitos: [], marcas: [], proyectos: [pb, { id: 'pr-2', nombre: 'Riego', modificada: '2026-12-01T08:00:00.000Z' }], borrados: {} };
  const r = S.fusionar(local, remoto, '2026-12-01T12:00:00.000Z');
  assert.deepStrictEqual(r.estado.proyectos.map((p) => p.nombre).sort(), ['Nave nueva', 'Riego']);
  // Borrado en otro aparato después del último cambio: desaparece
  const r2 = S.fusionar(r.estado, Object.assign({}, r.estado, { proyectos: [pb], borrados: { 'p|pr-2': '2026-12-01T12:30:00.000Z' } }), '2026-12-01T13:00:00.000Z');
  assert.deepStrictEqual(r2.estado.proyectos.map((p) => p.id), ['pr-1']);
  // Una copia de un aparato antiguo (sin «proyectos») no borra nada
  const r3 = S.fusionar(r.estado, { tareas: r.estado.tareas, categorias: [], habitos: [], marcas: [], borrados: {} }, '2026-12-01T13:00:00.000Z');
  assert.strictEqual(r3.estado.proyectos.length, 2);
  assert.strictEqual(r3.subir, true);
  // Un aparato con solo proyectos no es «virgen»
  assert.strictEqual(S.virgen({ tareas: [], habitos: [], marcas: [], proyectos: [pa], categorias: [] }), false);
});
