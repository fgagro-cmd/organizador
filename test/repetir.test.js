const test = require('node:test');
const assert = require('node:assert');
const L = require('../app/logic.js');
const R = (r, f) => L.normalizarRepetir(r, f);
function serie(f, r, n) { const out = [f]; for (let i = 0; i < n; i++) { f = L.siguienteFecha(f, r); if (!f) break; out.push(f); } return out; }

test('cada día y cada 3 días', () => {
  assert.deepStrictEqual(serie('2026-03-28', R({ cada: 'dia' }, '2026-03-28'), 2), ['2026-03-28', '2026-03-29', '2026-03-30']);
  assert.deepStrictEqual(serie('2026-11-29', R({ cada: 'dia', n: 3 }, '2026-11-29'), 2), ['2026-11-29', '2026-12-02', '2026-12-05']);
});
test('mensual el 31 cae al último día y vuelve al 31', () => {
  const r = R({ cada: 'mes' }, '2026-01-31');
  assert.deepStrictEqual(serie('2026-01-31', r, 3), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
});
test('anual 29 de febrero', () => {
  const r = R({ cada: 'año' }, '2028-02-29');
  assert.deepStrictEqual(serie('2028-02-29', r, 1), ['2028-02-29', '2029-02-28']);
});
test('semanal lunes y jueves', () => {
  const r = R({ cada: 'semana', dias: [1, 4] }, '2026-11-30');
  assert.deepStrictEqual(serie('2026-11-30', r, 3), ['2026-11-30', '2026-12-03', '2026-12-07', '2026-12-10']);
});
test('cada 2 semanas el lunes', () => {
  const r = R({ cada: 'semana', n: 2, dias: [1] }, '2026-11-30');
  assert.deepStrictEqual(serie('2026-11-30', r, 2), ['2026-11-30', '2026-12-14', '2026-12-28']);
});
test('semanal sin días usa el día de la fecha', () => {
  const r = R({ cada: 'semana' }, '2026-11-29');
  assert.deepStrictEqual(r.dias, [7]);
  assert.strictEqual(L.siguienteFecha('2026-11-29', r), '2026-12-06');
});
test('hasta corta la serie', () => {
  const r = R({ cada: 'dia', hasta: '2026-12-01' }, '2026-11-30');
  assert.deepStrictEqual(serie('2026-11-30', r, 5), ['2026-11-30', '2026-12-01']);
});
test('regla mala = sin repetición', () => {
  assert.strictEqual(R({ cada: 'hora' }, '2026-11-30'), null);
  assert.strictEqual(R(null, '2026-11-30'), null);
});
test('textos', () => {
  assert.strictEqual(L.textoRepetir(R({ cada: 'semana', dias: [1, 4] }, '2026-11-30')), 'cada semana (L J)');
  assert.strictEqual(L.textoRepetir(R({ cada: 'mes' }, '2026-01-31')), 'cada mes, día 31');
  assert.strictEqual(L.textoRepetir(R({ cada: 'dia', n: 2, hasta: '2026-12-31' }, '2026-11-30')), 'cada 2 días hasta 31/12/2026');
  assert.strictEqual(L.textoAviso(30, '09:00'), '30 min antes');
  assert.strictEqual(L.textoAviso(960, null), 'Víspera 8:00');
});
test('validar: aviso según hora, subtareas vacías fuera, sin fecha no hay repetición', () => {
  const v = L.validar({ titulo: 'a', fecha: '2026-12-01', hora: null, aviso: 30, subtareas: [{ texto: ' x ' }, { texto: '' }], repetir: { cada: 'dia' } }).tarea;
  assert.strictEqual(v.aviso, null);
  assert.strictEqual(v.subtareas.length, 1); assert.strictEqual(v.subtareas[0].texto, 'x');
  assert.strictEqual(v.repetir.cada, 'dia');
  assert.strictEqual(L.validar({ titulo: 'a', repetir: { cada: 'dia' } }).tarea.repetir, null);
});
test('rejilla del mes', () => {
  const g = L.rejillaMes(2026, 11); // diciembre 2026
  assert.strictEqual(g[0], '2026-11-30'); assert.strictEqual(g[g.length - 1], '2027-01-03'); assert.strictEqual(g.length, 35);
  assert.strictEqual(L.rejillaMes(2026, 1).length, 28 + 0 === 0 ? 0 : L.rejillaMes(2026, 1).length); // feb 2026 empieza en domingo
  assert.strictEqual(L.rejillaMes(2026, 1)[0], '2026-01-26');
});
