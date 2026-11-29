/* Organizador · lógica pura de Hábitos y Resumen (sin DOM; se prueba en Node). Usa logic.js. */
'use strict';
const _L = (typeof module !== 'undefined' && typeof sumarDias === 'undefined') ? require('./logic.js') : null;
const _ = _L || { sumarDias, diaSemana, domingoDe, lunesDe, deIso, diasDelMes, p2: (n) => String(n).padStart(2, '0') };
const s_sumar = _.sumarDias, s_dia = _.diaSemana, s_dom = _.domingoDe, s_lun = _.lunesDe, s_de = _.deIso, s_dm = _.diasDelMes;
const s_p2 = (n) => String(n).padStart(2, '0');

/* ===================== HÁBITOS ===================== */
/* frecuencia.tipo:
   'diaria'  cada día
   'dias'    días concretos de la semana (dias: [1..7])
   'cadaN'   cada N días desde el inicio (n)
   'semana'  X veces por semana (veces), cualquier día
   'mes'     X veces al mes (veces), cualquier día
   'diames'  un día concreto de cada mes (dia: 1..31; en meses cortos, el último) */
const TIPOS_HABITO = ['diaria', 'dias', 'cadaN', 'semana', 'mes', 'diames'];
const DIARIOS = ['diaria', 'dias', 'cadaN'];
const grupoHabito = (h) => (DIARIOS.indexOf(h.frecuencia.tipo) > -1 ? 'diarios' : h.frecuencia.tipo === 'semana' ? 'semanales' : 'mensuales');

function normalizarFrecuencia(f) {
  const tipo = f && TIPOS_HABITO.indexOf(f.tipo) > -1 ? f.tipo : 'diaria';
  const out = { tipo };
  if (tipo === 'dias') { const d = (f.dias || []).map(Number).filter((x) => x >= 1 && x <= 7); out.dias = d.length ? Array.from(new Set(d)).sort() : [1, 2, 3, 4, 5]; }
  if (tipo === 'cadaN') out.n = Math.max(2, Math.min(60, parseInt(f.n, 10) || 2));
  if (tipo === 'semana') out.veces = Math.max(1, Math.min(7, parseInt(f.veces, 10) || 3));
  if (tipo === 'mes') out.veces = Math.max(1, Math.min(31, parseInt(f.veces, 10) || 2));
  if (tipo === 'diames') out.dia = Math.max(1, Math.min(31, parseInt(f.dia, 10) || 1));
  return out;
}
function validarHabito(d) {
  const nombre = String(d.nombre || '').replace(/\s+/g, ' ').trim();
  if (!nombre) return { ok: false, error: 'Escribe el hábito' };
  if (nombre.length > 80) return { ok: false, error: 'Máximo 80 caracteres' };
  let medida = null;
  if (d.medida && Number(d.medida.meta) > 0) medida = { meta: Math.round(Number(d.medida.meta) * 100) / 100, unidad: String(d.medida.unidad || '').trim().slice(0, 12) };
  const aviso = /^([01]\d|2[0-3]):[0-5]\d$/.test(d.aviso || '') ? d.aviso : null;
  return { ok: true, habito: { nombre, icono: String(d.icono || '').trim().slice(0, 4) || '•', categoria: d.categoria || 'personal', frecuencia: normalizarFrecuencia(d.frecuencia), medida, aviso } };
}
function textoFrecuencia(f) {
  const D = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  switch (f.tipo) {
    case 'diaria': return 'cada día';
    case 'dias': return f.dias.length === 5 && f.dias.join() === '1,2,3,4,5' ? 'de lunes a viernes' : f.dias.map((d) => D[d - 1]).join(' ');
    case 'cadaN': return 'cada ' + f.n + ' días';
    case 'semana': return f.veces + (f.veces === 1 ? ' vez' : ' veces') + ' por semana';
    case 'mes': return f.veces + (f.veces === 1 ? ' vez' : ' veces') + ' al mes';
    case 'diames': return 'el día ' + f.dia + ' de cada mes';
    default: return '';
  }
}

/** ¿Toca este hábito este día? (para los semanales y mensuales «X veces», cualquier día vale) */
function tocaDia(h, dia) {
  if (dia < h.inicio) return false;
  const f = h.frecuencia;
  switch (f.tipo) {
    case 'diaria': case 'semana': case 'mes': return true;
    case 'dias': return f.dias.indexOf(s_dia(dia)) > -1;
    case 'cadaN': return Math.round((s_de(dia) - s_de(h.inicio)) / 864e5) % f.n === 0;
    case 'diames': { const d = s_de(dia); return d.getDate() === Math.min(f.dia, s_dm(d.getFullYear(), d.getMonth())); }
    default: return false;
  }
}
/** Una marca cuenta como hecha si es «hecho» o si llega a la meta de cantidad. */
function marcaHecha(h, m) {
  if (!m) return false;
  if (h.medida) return m.estado === 'hecho' || (Number(m.cantidad) || 0) >= h.medida.meta;
  return m.estado === 'hecho';
}
/** Índice rápido de marcas de un hábito: { 'AAAA-MM-DD': marca } */
function indice(marcas, id) { const o = {}; marcas.forEach((m) => { if (m.habito === id) o[m.fecha] = m; }); return o; }

/** Periodo (inicio, fin) que contiene 'dia' según el tipo de hábito. */
function periodoDe(h, dia) {
  const t = h.frecuencia.tipo;
  if (t === 'semana') return [s_lun(dia), s_dom(dia)];
  if (t === 'mes' || t === 'diames') { const d = s_de(dia); const y = d.getFullYear(), m = d.getMonth(); return [y + '-' + s_p2(m + 1) + '-01', y + '-' + s_p2(m + 1) + '-' + s_p2(s_dm(y, m))]; }
  return [dia, dia];
}
const necesarias = (h) => (h.frecuencia.tipo === 'semana' || h.frecuencia.tipo === 'mes' ? h.frecuencia.veces : 1);

/** Estado de un periodo: { hechas, necesarias, cumplido, saltado, toca } */
function estadoPeriodo(h, ix, ini, fin) {
  let hechas = 0, saltado = false;
  for (let d = ini; d <= fin; d = s_sumar(d, 1)) {
    const m = ix[d];
    if (marcaHecha(h, m)) hechas++;
    else if (m && m.estado === 'saltado') saltado = true;
  }
  const n = necesarias(h);
  return { hechas, necesarias: n, cumplido: hechas >= n, saltado: saltado && hechas < n };
}

/** Lista de periodos del hábito entre su inicio y 'hasta' (incluido), del más antiguo al más reciente. */
function periodos(h, hasta) {
  const out = [];
  const t = h.frecuencia.tipo;
  if (DIARIOS.indexOf(t) > -1) {
    for (let d = h.inicio; d <= hasta; d = s_sumar(d, 1)) if (tocaDia(h, d)) out.push([d, d]);
    return out;
  }
  let d = periodoDe(h, h.inicio)[0];
  while (d <= hasta) { const p = periodoDe(h, d); out.push(p); d = s_sumar(p[1], 1); }
  return out;
}

/** Racha actual, mejor racha, fuerza (0-100), total de veces hechas y periodo actual. */
function statsHabito(h, marcas, hoy) {
  const ix = indice(marcas, h.id);
  const ps = periodos(h, hoy);
  const estados = ps.map((p) => Object.assign({ ini: p[0], fin: p[1] }, estadoPeriodo(h, ix, p[0], p[1])));
  // el periodo en curso solo cuenta si ya está cumplido
  const enCurso = estados.length && estados[estados.length - 1].fin >= hoy ? estados[estados.length - 1] : null;
  const cerrados = enCurso && !enCurso.cumplido ? estados.slice(0, -1) : estados;
  let racha = 0;
  for (let i = cerrados.length - 1; i >= 0; i--) {
    const e = cerrados[i];
    if (e.cumplido) racha++;
    else if (e.saltado) continue;
    else break;
  }
  let mejor = 0, run = 0;
  cerrados.forEach((e) => { if (e.cumplido) { run++; mejor = Math.max(mejor, run); } else if (!e.saltado) run = 0; });
  mejor = Math.max(mejor, racha);
  // Fuerza: suavizado exponencial (como Loop). Media vida: 13 periodos si es diario, 4 si semanal, 2 si mensual.
  const vida = DIARIOS.indexOf(h.frecuencia.tipo) > -1 ? 13 : h.frecuencia.tipo === 'semana' ? 4 : 2;
  const a = 1 - Math.pow(0.5, 1 / vida);
  let f = 0;
  cerrados.forEach((e) => { if (e.saltado) return; const v = e.cumplido ? 1 : Math.min(1, e.hechas / e.necesarias) * 0.5; f = f * (1 - a) + a * v; });
  const total = Object.keys(ix).filter((d) => marcaHecha(h, ix[d])).length;
  const actual = enCurso || (estados.length ? estados[estados.length - 1] : null);
  return { racha, mejor, fuerza: Math.round(f * 100), total, actual };
}

/** Cumplimiento de 30 días (diarios) o de las últimas 4 semanas / 3 meses: { hechos, posibles, saltados } */
function ultimos(h, marcas, hoy) {
  const ix = indice(marcas, h.id);
  const t = h.frecuencia.tipo;
  if (DIARIOS.indexOf(t) > -1) {
    let hechos = 0, posibles = 0, saltados = 0;
    for (let i = 29; i >= 0; i--) {
      const d = s_sumar(hoy, -i);
      if (!tocaDia(h, d)) continue;
      const m = ix[d];
      if (m && m.estado === 'saltado' && !marcaHecha(h, m)) { saltados++; continue; }
      if (d === hoy && !marcaHecha(h, m)) continue; // hoy aún no ha acabado
      posibles++; if (marcaHecha(h, m)) hechos++;
    }
    return { hechos, posibles, saltados, unidad: 'días' };
  }
  const n = t === 'semana' ? 4 : 3;
  const ps = periodos(h, hoy).slice(-n - 1);
  let hechos = 0, posibles = 0;
  ps.forEach((p) => { const e = estadoPeriodo(h, ix, p[0], p[1]); if (p[1] >= hoy && !e.cumplido) return; posibles++; if (e.cumplido) hechos++; });
  return { hechos, posibles, saltados: 0, unidad: t === 'semana' ? 'semanas' : 'meses' };
}

/** ¿Sale en «Hoy»? Diarios si tocan hoy; semanales y mensuales si el periodo no está cumplido o se marcaron hoy. */
function enHoy(h, marcas, hoy) {
  if (h.archivado || hoy < h.inicio) return false;
  const t = h.frecuencia.tipo;
  const ix = indice(marcas, h.id);
  if (DIARIOS.indexOf(t) > -1 || t === 'diames') {
    if (t === 'diames') { const p = periodoDe(h, hoy); return tocaDia(h, hoy) || (!estadoPeriodo(h, ix, p[0], p[1]).cumplido && hoy > s_sumar(p[0], Math.min(h.frecuencia.dia, 28) - 1)); }
    return tocaDia(h, hoy);
  }
  const p = periodoDe(h, hoy);
  return !estadoPeriodo(h, ix, p[0], p[1]).cumplido || !!ix[hoy];
}

/** % de cumplimiento de todos los hábitos entre dos días (solo periodos acabados o ya cumplidos). */
function cumplimientoHabitos(habitos, marcas, desde, hasta, hoy) {
  let hechos = 0, posibles = 0;
  habitos.filter((h) => !h.archivado).forEach((h) => {
    const ix = indice(marcas, h.id);
    periodos(h, hasta < hoy ? hasta : hoy).forEach((p) => {
      if (p[1] < desde || p[0] > hasta) return;
      const e = estadoPeriodo(h, ix, p[0], p[1]);
      if (e.saltado) return;
      if (p[1] >= hoy && !e.cumplido) return;
      posibles++; if (e.cumplido) hechos++;
    });
  });
  return { hechos, posibles, pct: posibles ? Math.round(hechos / posibles * 100) : null };
}

/* ===================== RESUMEN ===================== */
const OBJETIVO_DEF = { dia: 5, semana: 25, libres: [7], vacaciones: null };

/** Registros de tareas hechas (propias + Organización), sin repetir. */
function hechasTodas(tareas, hechasOrg) {
  const out = [];
  const vistos = {};
  tareas.filter((t) => !t.org && t.estado === 'hecha' && t.hecha).forEach((t) => {
    vistos[t.id] = 1;
    out.push({ id: t.id, dia: t.hecha, categoria: t.categoria, origen: 'propia', enPlazo: t.fecha ? t.hecha <= t.fecha : null });
  });
  (hechasOrg || []).forEach((h) => {
    if (vistos[h.id] || !h.hecha) return; vistos[h.id] = 1;
    out.push({ id: h.id, dia: h.hecha, categoria: h.categoria, origen: h.origen, enPlazo: h.enPlazo });
  });
  return out;
}
function porDia(registros) { const o = {}; registros.forEach((r) => { o[r.dia] = (o[r.dia] || 0) + 1; }); return o; }

const esLibre = (dia, obj) => (obj.libres || []).indexOf(s_dia(dia)) > -1 || !!(obj.vacaciones && obj.vacaciones.desde && dia >= obj.vacaciones.desde && dia <= (obj.vacaciones.hasta || obj.vacaciones.desde));

/** Racha de días seguidos cumpliendo el objetivo diario. Los días libres y de vacaciones ni suman ni rompen. */
function rachaTareas(cuenta, hoy, obj) {
  if (!obj.dia) return { racha: 0, mejor: 0 };
  const dias = Object.keys(cuenta).sort();
  if (!dias.length) return { racha: 0, mejor: 0 };
  const cumple = (d) => (cuenta[d] || 0) >= obj.dia;
  let racha = 0;
  let d = cumple(hoy) ? hoy : s_sumar(hoy, -1);
  for (let i = 0; i < 3660 && d >= dias[0]; i++, d = s_sumar(d, -1)) {
    if (cumple(d)) { racha++; continue; }
    if (esLibre(d, obj)) continue;
    break;
  }
  let mejor = 0, run = 0;
  for (let x = dias[0]; x <= hoy; x = s_sumar(x, 1)) {
    if (cumple(x)) { run++; mejor = Math.max(mejor, run); }
    else if (!esLibre(x, obj) && x !== hoy) run = 0;
  }
  return { racha, mejor: Math.max(mejor, racha) };
}

/** Rango del periodo elegido y del anterior. vista: 'dia' | 'semana' | 'mes' | 'año' */
function rangoPeriodo(vista, hoy) {
  const d = s_de(hoy);
  if (vista === 'dia') return { desde: hoy, hasta: hoy, antes: [s_sumar(hoy, -1), s_sumar(hoy, -1)] };
  if (vista === 'semana') { const l = s_lun(hoy); return { desde: l, hasta: s_sumar(l, 6), antes: [s_sumar(l, -7), s_sumar(l, -1)] }; }
  if (vista === 'mes') {
    const y = d.getFullYear(), m = d.getMonth();
    const py = m === 0 ? y - 1 : y, pm = m === 0 ? 11 : m - 1;
    return { desde: y + '-' + s_p2(m + 1) + '-01', hasta: y + '-' + s_p2(m + 1) + '-' + s_p2(s_dm(y, m)), antes: [py + '-' + s_p2(pm + 1) + '-01', py + '-' + s_p2(pm + 1) + '-' + s_p2(s_dm(py, pm))] };
  }
  const y = d.getFullYear();
  return { desde: y + '-01-01', hasta: y + '-12-31', antes: [(y - 1) + '-01-01', (y - 1) + '-12-31'] };
}
/** Objetivo del periodo: diario × días no libres (día y mes), semanal en la semana, suma de semanas en el año hasta hoy. */
function objetivoPeriodo(vista, r, obj, hoy) {
  if (vista === 'dia') return esLibre(hoy, obj) ? 0 : obj.dia;
  if (vista === 'semana') return obj.semana;
  let n = 0;
  for (let d = r.desde; d <= r.hasta; d = s_sumar(d, 1)) if (!esLibre(d, obj)) n++;
  return n * obj.dia;
}
const contarEn = (regs, a, b) => regs.filter((r) => r.dia >= a && r.dia <= b);

/** Barras del gráfico: [{ etiqueta, desde, hasta, porCat: { cat: n }, total }] */
function barras(vista, regs, hoy) {
  const out = [];
  const D = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const M = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  const una = (et, a, b) => { const porCat = {}; let total = 0; contarEn(regs, a, b).forEach((r) => { porCat[r.categoria] = (porCat[r.categoria] || 0) + 1; total++; }); out.push({ etiqueta: et, desde: a, hasta: b, porCat, total }); };
  if (vista === 'dia') { for (let i = 6; i >= 0; i--) { const d = s_sumar(hoy, -i); una(D[s_dia(d) - 1], d, d); } }
  else if (vista === 'semana') { const l = s_lun(hoy); for (let i = 0; i < 7; i++) { const d = s_sumar(l, i); una(D[i], d, d); } }
  else if (vista === 'mes') { const r = rangoPeriodo('mes', hoy); for (let d = r.desde; d <= r.hasta; d = s_sumar(d, 1)) una(String(s_de(d).getDate()), d, d); }
  else { const y = s_de(hoy).getFullYear(); for (let m = 0; m < 12; m++) una(M[m], y + '-' + s_p2(m + 1) + '-01', y + '-' + s_p2(m + 1) + '-' + s_p2(s_dm(y, m))); }
  return out;
}
/** Media de tareas hechas por día de la semana en las últimas 8 semanas cerradas (lunes a domingo). */
function mejoresDias(regs, hoy) {
  const fin = s_sumar(s_lun(hoy), -1), ini = s_sumar(fin, -55);
  const suma = [0, 0, 0, 0, 0, 0, 0];
  contarEn(regs, ini, fin).forEach((r) => { suma[s_dia(r.dia) - 1]++; });
  return suma.map((n) => Math.round(n / 8 * 10) / 10);
}

if (typeof module !== 'undefined') {
  module.exports = { TIPOS_HABITO, grupoHabito, normalizarFrecuencia, validarHabito, textoFrecuencia, tocaDia, marcaHecha, periodoDe, statsHabito, ultimos, enHoy, cumplimientoHabitos, indice, estadoPeriodo,
    OBJETIVO_DEF, hechasTodas, porDia, esLibre, rachaTareas, rangoPeriodo, objetivoPeriodo, contarEn, barras, mejoresDias };
}
