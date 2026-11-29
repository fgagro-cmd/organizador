const test = require('node:test');
const assert = require('node:assert');
const S = require('../seguimiento.js');
const H = (f, inicio, extra) => Object.assign({ id: 'h', inicio: inicio || '2026-11-01', frecuencia: S.normalizarFrecuencia(f), medida: null }, extra || {});
const M = (fecha, estado, cantidad) => ({ habito: 'h', fecha, estado: estado || 'hecho', cantidad: cantidad == null ? null : cantidad });

test('frecuencias y qué días tocan', () => {
  assert.strictEqual(S.tocaDia(H({ tipo: 'dias', dias: [1, 4] }), '2026-11-30'), true);   // lunes
  assert.strictEqual(S.tocaDia(H({ tipo: 'dias', dias: [1, 4] }), '2026-12-01'), false);
  assert.strictEqual(S.tocaDia(H({ tipo: 'cadaN', n: 3 }, '2026-11-01'), '2026-11-04'), true);
  assert.strictEqual(S.tocaDia(H({ tipo: 'cadaN', n: 3 }, '2026-11-01'), '2026-11-05'), false);
  assert.strictEqual(S.tocaDia(H({ tipo: 'diames', dia: 31 }), '2026-11-30'), true);      // noviembre: último día
  assert.strictEqual(S.tocaDia(H({ tipo: 'diaria' }, '2026-11-10'), '2026-11-09'), false); // antes de empezar
  assert.strictEqual(S.textoFrecuencia(S.normalizarFrecuencia({ tipo: 'dias', dias: [1, 2, 3, 4, 5] })), 'de lunes a viernes');
  assert.strictEqual(S.textoFrecuencia(S.normalizarFrecuencia({ tipo: 'semana', veces: 3 })), '3 veces por semana');
});

test('racha diaria: saltar no rompe, fallar sí, hoy sin marcar no rompe', () => {
  const h = H({ tipo: 'diaria' }, '2026-11-20');
  const ms = ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-24', '2026-11-25', '2026-11-27', '2026-11-28', '2026-11-29'].map((d) => M(d));
  ms.push(M('2026-11-26', 'saltado'));
  const s = S.statsHabito(h, ms, '2026-11-30');          // 23 sin marcar = fallo
  assert.strictEqual(s.racha, 5);                       // 24,25,(26 saltado),27,28,29
  assert.strictEqual(s.mejor, 5);
  assert.strictEqual(s.total, 8);
  const s2 = S.statsHabito(h, ms.concat([M('2026-11-30')]), '2026-11-30');
  assert.strictEqual(s2.racha, 6);
});

test('cantidad: cuenta al llegar a la meta', () => {
  const h = H({ tipo: 'diaria' }, '2026-11-28', { medida: { meta: 2, unidad: 'L' } });
  const ms = [M('2026-11-28', 'parcial', 2), M('2026-11-29', 'parcial', 1.5)];
  const s = S.statsHabito(h, ms, '2026-11-30');
  assert.strictEqual(s.total, 1);
  assert.strictEqual(s.racha, 0);
});

test('3 veces por semana: semanas cumplidas y semana en curso', () => {
  const h = H({ tipo: 'semana', veces: 3 }, '2026-11-02');
  const ms = ['2026-11-02', '2026-11-04', '2026-11-06', '2026-11-10', '2026-11-12', '2026-11-13', '2026-11-17', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-30'].map((d) => M(d));
  const s = S.statsHabito(h, ms, '2026-11-30');
  // semanas: 2-8 ✓, 9-15 ✓, 16-22 ✗ (1), 23-29 ✓, 30-6 en curso (1 de 3)
  assert.strictEqual(s.racha, 1); assert.strictEqual(s.mejor, 2);
  assert.strictEqual(s.actual.hechas, 1); assert.strictEqual(s.actual.necesarias, 3);
  assert.strictEqual(S.enHoy(h, ms, '2026-11-30'), true);
  const u = S.ultimos(h, ms, '2026-11-30');
  assert.strictEqual(u.posibles, 4); assert.strictEqual(u.hechos, 3);
});

test('fuerza: sube con constancia y un fallo no la hunde', () => {
  const h = H({ tipo: 'diaria' }, '2026-09-01');
  const ms = [];
  for (let d = new Date(2026, 8, 1); d < new Date(2026, 10, 30); d.setDate(d.getDate() + 1)) {
    const iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    if (iso !== '2026-11-25') ms.push(M(iso));
  }
  const s = S.statsHabito(h, ms, '2026-11-30');
  assert.ok(s.fuerza > 90, 'fuerza ' + s.fuerza);
  assert.strictEqual(s.racha, 4);
  const vacio = S.statsHabito(h, [], '2026-11-30');
  assert.strictEqual(vacio.fuerza, 0);
});

test('mensual el día 31 y cumplimiento general', () => {
  const h = H({ tipo: 'diames', dia: 31 }, '2026-09-01');
  const ms = [M('2026-09-30'), M('2026-10-31')];
  const s = S.statsHabito(h, ms, '2026-11-30');
  assert.strictEqual(s.racha, 2);   // noviembre en curso aún no cumplido
  const c = S.cumplimientoHabitos([h], ms, '2026-09-01', '2026-11-30', '2026-11-30');
  assert.deepStrictEqual([c.hechos, c.posibles], [2, 2]);
});

test('resumen: racha de tareas con domingos libres', () => {
  const regs = [];
  const add = (d, n) => { for (let i = 0; i < n; i++) regs.push({ id: d + i, dia: d, categoria: 'casa', origen: 'propia' }); };
  add('2026-11-23', 5); add('2026-11-24', 6); add('2026-11-25', 5); add('2026-11-26', 7); add('2026-11-27', 5); add('2026-11-28', 5); // domingo 29 vacío
  const obj = Object.assign({}, S.OBJETIVO_DEF);
  const c = S.porDia(regs);
  assert.deepStrictEqual(S.rachaTareas(c, '2026-11-30', obj), { racha: 6, mejor: 6 }); // hoy aún sin cumplir no rompe
  assert.strictEqual(S.rachaTareas(c, '2026-11-30', Object.assign({}, obj, { libres: [] })).racha, 0);
  add('2026-11-30', 5);
  assert.strictEqual(S.rachaTareas(S.porDia(regs), '2026-11-30', obj).racha, 7);
});

test('resumen: hechas sin duplicar, periodos, barras y objetivo', () => {
  const ts = [{ id: 'a', estado: 'hecha', hecha: '2026-11-30', fecha: '2026-11-29', categoria: 'casa' }, { id: 'b', estado: 'pendiente', categoria: 'casa' }];
  const org = [{ id: 'org-asesor-1', hecha: '2026-11-27', categoria: 'asesor', origen: 'asesor', enPlazo: true }, { id: 'org-asesor-1', hecha: '2026-11-27', categoria: 'asesor', origen: 'asesor', enPlazo: true }];
  const regs = S.hechasTodas(ts, org);
  assert.strictEqual(regs.length, 2); assert.strictEqual(regs[0].enPlazo, false);
  const r = S.rangoPeriodo('semana', '2026-11-30');
  assert.deepStrictEqual([r.desde, r.hasta, r.antes[0]], ['2026-11-30', '2026-12-06', '2026-11-23']);
  assert.deepStrictEqual(S.rangoPeriodo('mes', '2026-01-15').antes, ['2025-12-01', '2025-12-31']);
  const b = S.barras('semana', regs, '2026-11-30');
  assert.strictEqual(b.length, 7); assert.strictEqual(b[0].total, 1);
  assert.strictEqual(S.barras('año', regs, '2026-11-30')[10].total, 2);
  assert.strictEqual(S.objetivoPeriodo('mes', S.rangoPeriodo('mes', '2026-11-30'), S.OBJETIVO_DEF, '2026-11-30'), 25 * 5); // noviembre 2026: 30 días - 5 domingos
  assert.strictEqual(S.objetivoPeriodo('dia', null, S.OBJETIVO_DEF, '2026-11-29'), 0);
});
