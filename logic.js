/* Organizador · lógica pura (fechas, grupos, filtros). Sin DOM: se prueba en Node. */
'use strict';

const CATEGORIAS = [
  { id: 'fincas', nombre: 'Fincas', icono: '🍋' },
  { id: 'asesor', nombre: 'Asesor', icono: '🌿' },
  { id: 'ventas', nombre: 'Ventas', icono: '💶' },
  { id: 'servicios', nombre: 'Servicios', icono: '🚜' },
  { id: 'casa', nombre: 'Casa', icono: '🏠' },
  { id: 'personal', nombre: 'Personal', icono: '🙋' },
  { id: 'proyectos', nombre: 'Proyectos', icono: '🧩' },
  { id: 'ocio', nombre: 'Ocio', icono: '🎉' },
];
const PRIORIDADES = ['Alta', 'Media', 'Baja'];
const MAX_TITULO = 200;

const p2 = (n) => String(n).padStart(2, '0');

/** Fecha local 'AAAA-MM-DD' (nunca UTC: el cambio de hora no mueve las tareas). */
function iso(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
function deIso(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); }
function hoyIso(ahora) { return iso(ahora || new Date()); }
function sumarDias(s, n) { const d = deIso(s); d.setDate(d.getDate() + n); return iso(d); }
/** Día de la semana 1 = lunes … 7 = domingo. */
function diaSemana(s) { return ((deIso(s).getDay() + 6) % 7) + 1; }
/** Domingo que cierra la semana (semanas de lunes a domingo, como Organización). */
function domingoDe(s) { return sumarDias(s, 7 - diaSemana(s)); }

/** Atajos de fecha del alta rápida. */
function atajo(nombre, hoy) {
  switch (nombre) {
    case 'hoy': return hoy;
    case 'manana': return sumarDias(hoy, 1);
    case 'finde': { const d = diaSemana(hoy); return d >= 6 ? hoy : sumarDias(hoy, 6 - d); }
    case 'semana': return sumarDias(hoy, 8 - diaSemana(hoy)); // lunes que viene
    case 'sin': return null;
    default: return null;
  }
}

const GRUPOS = [
  { id: 'atrasadas', titulo: 'Atrasadas' },
  { id: 'hoy', titulo: 'Hoy' },
  { id: 'manana', titulo: 'Mañana' },
  { id: 'semana', titulo: 'Esta semana' },
  { id: 'adelante', titulo: 'Más adelante' },
  { id: 'sinfecha', titulo: 'Sin fecha' },
  { id: 'hechas', titulo: 'Hechas hoy' },
];

/** En qué grupo de la lista cae una tarea; null si no se enseña (hecha otro día). */
function grupoDe(t, hoy) {
  if (t.estado === 'hecha') return t.hecha === hoy ? 'hechas' : null;
  if (!t.fecha) return 'sinfecha';
  if (t.fecha < hoy) return 'atrasadas';
  if (t.fecha === hoy) return 'hoy';
  if (t.fecha === sumarDias(hoy, 1)) return 'manana';
  if (t.fecha <= domingoDe(hoy)) return 'semana';
  return 'adelante';
}

const PESO_PRIO = { Alta: 0, Media: 1, Baja: 2 };
function ordenTareas(a, b) {
  if (a.estado !== b.estado) return a.estado === 'hecha' ? 1 : -1;
  if ((a.fecha || '9') !== (b.fecha || '9')) return (a.fecha || '9') < (b.fecha || '9') ? -1 : 1;
  if ((a.hora || '99') !== (b.hora || '99')) return (a.hora || '99') < (b.hora || '99') ? -1 : 1;
  if (!!a.destacada !== !!b.destacada) return a.destacada ? -1 : 1;
  if (PESO_PRIO[a.prioridad] !== PESO_PRIO[b.prioridad]) return PESO_PRIO[a.prioridad] - PESO_PRIO[b.prioridad];
  return (a.creada || '') < (b.creada || '') ? -1 : 1;
}

/** Agrupa y ordena; filtro = 'todas' | 'hoy' | id de categoría. */
function agrupar(tareas, hoy, filtro) {
  const out = {};
  GRUPOS.forEach((g) => { out[g.id] = []; });
  tareas.filter((t) => pasaFiltro(t, filtro, hoy)).forEach((t) => {
    const g = grupoDe(t, hoy);
    if (g) out[g].push(t);
  });
  Object.keys(out).forEach((k) => out[k].sort(ordenTareas));
  return out;
}

function pasaFiltro(t, filtro, hoy) {
  if (!filtro || filtro === 'todas') return true;
  if (filtro === 'hoy') { const g = grupoDe(t, hoy); return g === 'atrasadas' || g === 'hoy' || g === 'hechas'; }
  return t.categoria === filtro;
}

/** Pendientes por filtro, para los contadores de las pestañas de categoría. */
function contadores(tareas, hoy, cats) {
  const c = { todas: 0, hoy: 0 };
  (cats || CATEGORIAS).forEach((x) => { c[x.id] = 0; });
  tareas.forEach((t) => {
    if (t.estado === 'hecha') return;
    c.todas++;
    if (c[t.categoria] !== undefined) c[t.categoria]++;
    if (t.fecha && t.fecha <= hoy) c.hoy++;
  });
  return c;
}

/** Valida y normaliza una tarea antes de guardarla. Devuelve { ok, tarea | error }. */
function validar(datos, cats) {
  const titulo = String(datos.titulo || '').replace(/\s+/g, ' ').trim();
  if (!titulo) return { ok: false, error: 'Escribe la tarea' };
  if (titulo.length > MAX_TITULO) return { ok: false, error: 'Máximo ' + MAX_TITULO + ' caracteres' };
  const lista = cats || CATEGORIAS;
  const categoria = lista.some((c) => c.id === datos.categoria) ? datos.categoria : (lista.some((c) => c.id === 'personal') ? 'personal' : lista[0].id);
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(datos.fecha || '') ? datos.fecha : null;
  const hora = fecha && /^([01]\d|2[0-3]):[0-5]\d$/.test(datos.hora || '') ? datos.hora : null;
  const prioridad = PRIORIDADES.indexOf(datos.prioridad) > -1 ? datos.prioridad : 'Media';
  const validos = avisosPara(hora).map((a) => a[0]);
  const aviso = fecha && validos.indexOf(datos.aviso) > -1 ? datos.aviso : null;
  const repetir = fecha ? normalizarRepetir(datos.repetir, fecha) : null;
  const notas = String(datos.notas || '').slice(0, 4000);
  const subtareas = (Array.isArray(datos.subtareas) ? datos.subtareas : [])
    .map((x) => ({ id: x.id || nuevoId('st'), texto: String(x.texto || '').replace(/\s+/g, ' ').trim().slice(0, MAX_TITULO), hecha: !!x.hecha }))
    .filter((x) => x.texto);
  return { ok: true, tarea: { titulo, categoria, fecha, hora, prioridad, aviso, repetir, notas, subtareas } };
}

/* ---------- Avisos ---------- */
/** Opciones de aviso [minutos antes del inicio, texto]. Sin hora, el evento es de todo el día (inicio 00:00). */
function avisosPara(hora) {
  if (hora) return [[null, 'Sin aviso'], [0, 'A la hora'], [10, '10 min antes'], [30, '30 min antes'], [60, '1 h antes'], [1440, '1 día antes']];
  return [[null, 'Sin aviso'], [960, 'Víspera 8:00'], [2400, '2 días antes 8:00']];
}
function textoAviso(min, hora) {
  const a = avisosPara(hora).find((x) => x[0] === min);
  return a && a[0] !== null ? a[1] : '';
}

/* ---------- Repetición ---------- */
const CADAS = ['dia', 'semana', 'mes', 'año'];
/** Deja la regla en forma estándar o null. ancla = día del mes de la primera fecha (para el 31). */
function normalizarRepetir(r, fecha) {
  if (!r || CADAS.indexOf(r.cada) < 0) return null;
  const n = Math.max(1, Math.min(99, parseInt(r.n, 10) || 1));
  const out = { cada: r.cada, n, hasta: /^\d{4}-\d{2}-\d{2}$/.test(r.hasta || '') ? r.hasta : null };
  if (r.cada === 'semana') {
    const dias = (Array.isArray(r.dias) ? r.dias : []).map(Number).filter((d) => d >= 1 && d <= 7);
    out.dias = dias.length ? Array.from(new Set(dias)).sort() : [diaSemana(fecha)];
    out.inicio = r.inicio && /^\d{4}-\d{2}-\d{2}$/.test(r.inicio) ? r.inicio : fecha;
  }
  if (r.cada === 'mes' || r.cada === 'año') out.ancla = parseInt(r.ancla, 10) || deIso(fecha).getDate();
  return out;
}
function diasDelMes(y, m) { return new Date(y, m + 1, 0).getDate(); }
function lunesDe(s) { return sumarDias(s, 1 - diaSemana(s)); }
/** Fecha siguiente a 'fecha' según la regla; null si se pasa de 'hasta'. */
function siguienteFecha(fecha, r) {
  if (!r) return null;
  let sig = null;
  if (r.cada === 'dia') sig = sumarDias(fecha, r.n);
  else if (r.cada === 'semana') {
    const base = lunesDe(r.inicio || fecha);
    for (let i = 1; i <= 7 * r.n + 7; i++) {
      const d = sumarDias(fecha, i);
      const semanas = Math.round((deIso(lunesDe(d)) - deIso(base)) / (7 * 864e5));
      if (semanas % r.n === 0 && r.dias.indexOf(diaSemana(d)) > -1) { sig = d; break; }
    }
  } else {
    const f = deIso(fecha);
    let y = f.getFullYear(), m = f.getMonth();
    if (r.cada === 'mes') { m += r.n; y += Math.floor(m / 12); m = m % 12; } else y += r.n;
    const dia = Math.min(r.ancla || f.getDate(), diasDelMes(y, m));
    sig = y + '-' + p2(m + 1) + '-' + p2(dia);
  }
  if (sig && r.hasta && sig > r.hasta) return null;
  return sig;
}
const DIAS_CORTOS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
function textoRepetir(r) {
  if (!r) return '';
  const cada = { dia: ['cada día', 'cada %n días'], semana: ['cada semana', 'cada %n semanas'], mes: ['cada mes', 'cada %n meses'], año: ['cada año', 'cada %n años'] }[r.cada];
  let t = (r.n === 1 ? cada[0] : cada[1].replace('%n', r.n));
  if (r.cada === 'semana' && r.dias && r.dias.length && r.dias.length < 7) t += ' (' + r.dias.map((d) => DIAS_CORTOS[d - 1]).join(' ') + ')';
  if (r.cada === 'mes' && r.ancla) t += ', día ' + r.ancla;
  if (r.hasta) t += ' hasta ' + r.hasta.split('-').reverse().join('/');
  return t;
}

/* ---------- Calendario ---------- */
/** Días de la rejilla del mes (lunes a domingo), 5 o 6 semanas. */
function rejillaMes(y, m) {
  const primero = y + '-' + p2(m + 1) + '-01';
  const inicio = lunesDe(primero);
  const ultimo = y + '-' + p2(m + 1) + '-' + p2(diasDelMes(y, m));
  const fin = domingoDe(ultimo);
  const out = [];
  for (let d = inicio; d <= fin; d = sumarDias(d, 1)) out.push(d);
  return out;
}
/** Tareas de un día: las que tienen esa fecha y las hechas ese día sin fecha. */
function tareasDelDia(tareas, dia) {
  return tareas.filter((t) => t.fecha === dia || (!t.fecha && t.estado === 'hecha' && t.hecha === dia)).sort(ordenTareas);
}

function nuevoId(prefijo) {
  return prefijo + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** Texto corto de la fecha de una tarea para la fila. */
const DIAS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function textoFecha(f, hoy) {
  if (!f) return '';
  if (f === hoy) return 'hoy';
  if (f === sumarDias(hoy, 1)) return 'mañana';
  if (f === sumarDias(hoy, -1)) return 'ayer';
  const d = deIso(f);
  const dif = (deIso(f) - deIso(hoy)) / 864e5;
  if (dif > 0 && dif < 7) return DIAS[diaSemana(f) - 1] + ' ' + d.getDate();
  return d.getDate() + ' ' + MESES[d.getMonth()] + (f.slice(0, 4) !== hoy.slice(0, 4) ? ' ' + f.slice(0, 4) : '');
}
const DIAS_LARGOS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
function textoDiaLargo(f) { return DIAS_LARGOS[diaSemana(f) - 1] + ' ' + deIso(f).getDate(); }

if (typeof module !== 'undefined') {
  module.exports = { avisosPara, textoAviso, normalizarRepetir, siguienteFecha, textoRepetir, rejillaMes, tareasDelDia, lunesDe, diasDelMes, CATEGORIAS, PRIORIDADES, GRUPOS, MAX_TITULO, iso, deIso, hoyIso, sumarDias, diaSemana, domingoDe, atajo, grupoDe, ordenTareas, agrupar, pasaFiltro, contadores, validar, nuevoId, textoFecha, textoDiaLargo };
}
