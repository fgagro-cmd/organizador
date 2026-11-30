const test = require('node:test');
const assert = require('node:assert');
const L = require('../logic.js');

const lectura = {
  ok: true, leida: '2026-11-29T22:00:00Z',
  fuentes: {
    asesor: { ok: true, copiada: '2026-11-29T14:28:00Z',
      tareas: [{ 'Semana (domingo)': '2026-12-06', 'Cuándo': 'La semana que viene', 'Tipo': 'Visita', 'Prioridad': 'Media', 'Cliente': 'Cliente A', 'ID cliente': 'C001', 'Finca': 'Finca Norte', 'Tarea': '', 'ID tarea': 'ta-1' }],
      hechas: [{ 'Hecha': '2026-11-20', 'Semana prevista (domingo)': '2026-11-22', 'En plazo': 'Sí', 'Tipo': 'Visita', 'Prioridad': 'Media', 'Cliente': 'Cliente A', 'Finca': 'Finca Norte', 'Tarea': '', 'ID tarea': 'ta-0' }] },
    fincas: { ok: true, copiada: '', tareas: [{ 'Semana (domingo)': '2026-12-06', 'Tipo': 'Estiércol', 'Quién': 'Con maquinaria', 'Prioridad': 'Alta', 'Tarea': 'Echar basura', 'Finca': 'Finca Sur', 'Horas previstas': '2,0', 'Estado': 'Pendiente', '% avance': '0', 'ID tarea': 'u-1' }], hechas: [] },
    agro: { ok: false, error: 'sin configurar' },
  },
};

test('filas de Organización → tareas de solo lectura', () => {
  const r = L.leerLectura(lectura);
  assert.strictEqual(r.pendientes.length, 2);
  const a = r.pendientes.find((t) => t.origen === 'asesor');
  assert.strictEqual(a.titulo, 'Visita · Finca Norte');           // «Tarea» vacía
  assert.strictEqual(a.detalle, 'Cliente A');
  assert.strictEqual(a.categoria, 'asesor'); assert.strictEqual(a.org, true); assert.strictEqual(a.semanal, true);
  assert.strictEqual(a.id, 'org-asesor-ta-1');
  const f = r.pendientes.find((t) => t.origen === 'fincas');
  assert.strictEqual(f.horas, 2); assert.strictEqual(f.prioridad, 'Alta'); assert.strictEqual(f.detalle, 'Finca Sur');
  assert.strictEqual(r.hechas.length, 1); assert.strictEqual(r.hechas[0].enPlazo, true);
  const h = r.hechas[0];
  assert.strictEqual(h.estado, 'hecha'); assert.strictEqual(h.id, 'orgh-asesor-ta-0'); assert.strictEqual(h.fecha, '2026-11-20');
  assert.strictEqual(h.titulo, 'Visita · Finca Norte'); assert.strictEqual(h.prevista, '2026-11-22');
  // cerrada hoy → sale en «Hechas hoy»; otro día no sale en la lista pero sí en el calendario de ese día
  assert.strictEqual(L.agrupar(r.hechas, '2026-11-20', 'todas').hechas.length, 1);
  assert.strictEqual(L.agrupar(r.hechas, '2026-11-21', 'todas').hechas.length, 0);
  assert.strictEqual(L.tareasDelDia(r.hechas, '2026-11-20').length, 1);
  assert.strictEqual(L.contadores(r.hechas, '2026-11-20').todas, 0);
  assert.strictEqual(r.fuentes.agro.ok, false);
});

test('día concreto (ITV) no es semanal', () => {
  const t = L.deOrganizacion('agro', { 'Semana (domingo)': '2026-12-03', 'Categoría': 'Trámites', 'Tarea': 'ITV', 'Máquina': 'Tractor', 'ID tarea': 'x' });
  assert.strictEqual(t.semanal, false); assert.strictEqual(t.categoria, 'servicios');
  assert.strictEqual(L.textoLimiteOrg(t, '2026-11-29'), 'jue 3');
});

test('texto de semana', () => {
  const t = (f) => ({ fecha: f, semanal: true });
  assert.strictEqual(L.textoLimiteOrg(t('2026-11-29'), '2026-11-25'), 'esta semana');
  assert.strictEqual(L.textoLimiteOrg(t('2026-12-06'), '2026-11-25'), 'la semana que viene');
  assert.strictEqual(L.textoLimiteOrg(t('2026-11-22'), '2026-11-25'), 'semana del 16 nov');
  assert.strictEqual(L.textoLimiteOrg(t('2026-12-20'), '2026-11-25'), 'semana del 14 dic');
});

test('las tareas de Organización caen en su grupo por la fecha límite', () => {
  const r = L.leerLectura(lectura);
  const g = L.agrupar(r.pendientes, '2026-11-29', 'todas');
  assert.strictEqual(g.adelante.length, 2); // límite 6 dic, hoy domingo 29
  const g2 = L.agrupar(r.pendientes, '2026-12-07', 'asesor');
  assert.strictEqual(g2.atrasadas.length, 1);
});

test('copia: tablas y calendario solo con lo propio', () => {
  const cats = [{ id: 'casa', nombre: 'Casa', icono: '🏠', color: 'casa', orden: 0 }];
  const ts = [
    { id: 'a', titulo: 'Basura', categoria: 'casa', prioridad: 'Baja', estado: 'pendiente', fecha: '2026-12-01', hora: '21:00', aviso: 10, repetir: null, subtareas: [{ texto: 'Vidrio', hecha: true }], creada: '2026-11-29T10:00:00Z' },
    { id: 'b', titulo: 'Hecha tarde', categoria: 'casa', prioridad: 'Media', estado: 'hecha', fecha: '2026-11-20', hecha: '2026-11-22', creada: '2026-11-19T10:00:00Z' },
    { id: 'c', titulo: 'Sin fecha', categoria: 'casa', prioridad: 'Media', estado: 'pendiente', fecha: null },
    { id: 'org-asesor-1', org: true, titulo: 'x', estado: 'pendiente', fecha: '2026-12-06', categoria: 'asesor' },
  ];
  const t = L.tablasCopia(ts, cats);
  assert.strictEqual(t[0].filas.length, 2);
  assert.deepStrictEqual(t[0].filas[0].slice(0, 9), ['2026-12-06', '2026-12-01', '21:00', 'Casa', 'Baja', 'Basura', '', '10 min antes', '1/1']);
  assert.deepStrictEqual(t[1].filas[0].slice(0, 3), ['2026-11-22', '2026-11-22', 'No']);
  assert.strictEqual(t[2].filas.length, 1);
  const c = L.calendarioCopia(ts, cats);
  assert.strictEqual(c.length, 1); assert.strictEqual(c[0].aviso, 10); assert.strictEqual(c[0].icono, '🏠'); assert.strictEqual(c[0].subtareas, '✓ Vidrio');
});
