/* Organizador · revisar lo que llega de la hoja (0.7.2). Lógica pura; se prueba en Node.
   En la copia común puede escribir también una IA (Muse, Claude…). Si un dato viene en otro formato,
   aquí se arregla o se aparta a las notas: ninguna tarea se queda escondida. Lo que está bien no se toca. */
'use strict';
/* global CATEGORIAS, PRIORIDADES, MAX_TITULO, iso, avisosPara, normalizarRepetir, aplanar, huella */
const REV = typeof module !== 'undefined' ? Object.assign({}, require('./logic.js'), require('./sync.js')) : { CATEGORIAS, PRIORIDADES, MAX_TITULO, iso, avisosPara, normalizarRepetir, aplanar, huella };

const MARGEN_RELOJ = 5 * 60000; // lo que puede ir adelantado el reloj de otro aparato
const MESES_REV = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };
const sinTildes = (x) => String(x === null || x === undefined ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const vacio = (x) => x === null || x === undefined || x === '';
const escrito = (x) => (typeof x === 'object' ? JSON.stringify(x) : String(x));

/** Número corto y siempre igual para un texto (los aparatos llegan al mismo sin hablarse). */
function firmaDe(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

function montar(y, m, d) {
  const f = new Date(y, m - 1, d, 12);
  return y >= 2000 && y < 2100 && f.getMonth() === m - 1 && f.getDate() === d ? REV.iso(f) : null;
}
/** Fecha escrita de cualquier forma razonable → 'AAAA-MM-DD'; null si no se entiende o no existe. */
function leerFecha(v, base) {
  if (typeof v !== 'string') return null;
  const s = sinTildes(v);
  if (/^\d{4}-\d{2}-\d{2}t.*(z|[+-]\d{2}:?\d{2})$/.test(s)) { const f = new Date(v.trim()); return isNaN(f) ? null : REV.iso(f); }
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[t ].*)?$/.exec(s);
  if (m) return montar(+m[1], +m[2], +m[3]);
  const conAnio = (mes, dia, a) => {
    if (a) return montar(a.length === 2 ? 2000 + +a : +a, mes, dia);
    const y = +base.slice(0, 4), f = montar(y, mes, dia);
    return f && f >= base ? f : montar(y + 1, mes, dia); // sin año: la próxima vez que caiga
  };
  m = /^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{4}|\d{2}))?$/.exec(s);
  if (m) return +m[2] > 12 && +m[1] <= 12 ? conAnio(+m[1], +m[2], m[3]) : conAnio(+m[2], +m[1], m[3]);
  m = /^(?:[a-z]+,? )?(\d{1,2})(?: de)? ([a-z]{3,})\.?(?:(?: de| del)? (\d{4}))?$/.exec(s);
  if (m && MESES_REV[m[2].slice(0, 3)]) return conAnio(MESES_REV[m[2].slice(0, 3)], +m[1], m[3]);
  return null;
}
/** Hora → 'HH:MM' o null. */
function leerHora(v) {
  const m = /^(\d{1,2})(?:[:.h](\d{2}))?(?::\d{2}(?:\.\d+)?)?\s*h?$/.exec(sinTildes(v));
  return m && +m[1] < 24 && +(m[2] || 0) < 60 ? m[1].padStart(2, '0') + ':' + (m[2] || '00') : null;
}
/** Hora de un cambio en formato común. Una hora del futuro ganaría siempre a tus cambios: se baja a la de ahora. */
function leerSello(v, ahora) {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v) && !isNaN(Date.parse(v))) return Date.parse(v) > Date.parse(ahora) + MARGEN_RELOJ ? ahora : v;
  const n = typeof v === 'number' ? (v < 1e11 ? v * 1000 : v) : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? Date.parse(v) : NaN;
  if (isNaN(n)) return null;
  return n > Date.parse(ahora) + MARGEN_RELOJ ? ahora : new Date(n).toISOString();
}

/** Una tarea → { tarea, tocada, mirar }. mirar = se ha cambiado la fecha o había algo que no se entendía (eso queda en sus notas). */
function revisarTarea(orig, cats, ahora) {
  const t = Object.assign({}, orig), perdido = [], hoy = REV.iso(new Date(ahora));
  let cambiada = false;
  const pon = (k, v) => { if (t[k] !== v) t[k] = v; };
  if (!t.id || typeof t.id !== 'string') t.id = 'ta-' + firmaDe(JSON.stringify(orig));
  // Notas primero: ahí se apunta lo que no se entienda
  if (typeof t.notas !== 'string') t.notas = vacio(t.notas) ? '' : escrito(t.notas);
  // Título
  let tit = [t.titulo, t.tarea, t.nombre, t.texto].find((x) => typeof x === 'string' && x.trim());
  if (!tit) { tit = 'Tarea sin título'; perdido.push('llegó sin título'); }
  if (tit !== t.titulo) t.titulo = tit;
  if (t.titulo.length > MAX_TITULO_REV) { perdido.push('título completo: ' + t.titulo); t.titulo = t.titulo.slice(0, MAX_TITULO_REV - 1) + '…'; }
  // Sellos
  const mod = leerSello(t.modificada, ahora) || leerSello(t.creada, ahora) || ahora;
  pon('modificada', mod);
  pon('creada', leerSello(t.creada, ahora) || mod);
  // Estado
  if (t.estado !== 'pendiente' && t.estado !== 'hecha') t.estado = /^(hech|complet|termin|realiz|done|finaliz)/.test(sinTildes(t.estado)) || (vacio(t.estado) && t.hecha === true) ? 'hecha' : 'pendiente';
  if (t.estado === 'hecha') { if (!esFechaIso(t.hecha)) t.hecha = leerFecha(t.hecha, hoy) || REV.iso(new Date(t.modificada)); }
  else if (t.hecha !== null) t.hecha = null;
  // Fecha y hora
  if (vacio(t.fecha)) pon('fecha', null);
  else if (!esFechaIso(t.fecha)) {
    const f = leerFecha(t.fecha, REV.iso(new Date(t.creada)));
    const h = typeof t.fecha === 'string' && vacio(t.hora) && /^\d{4}-\d{2}-\d{2}[T ](\d{2}:\d{2})/.exec(t.fecha);
    if (f && h && h[1] !== '00:00' && !/(Z|[+-]\d{2}:?\d{2})$/i.test(t.fecha)) t.hora = h[1];
    if (f) cambiada = true; else perdido.push('no se entiende la fecha «' + escrito(t.fecha) + '»');
    t.fecha = f;
  }
  if (vacio(t.hora)) pon('hora', null);
  else if (typeof t.hora !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(t.hora)) {
    const h = leerHora(t.hora);
    if (!h) perdido.push('no se entiende la hora «' + escrito(t.hora) + '»');
    t.hora = h;
  }
  // Categoría y prioridad
  if (!cats.some((c) => c.id === t.categoria)) {
    const n = sinTildes(t.categoria), c = n && cats.find((x) => sinTildes(x.id) === n || sinTildes(x.nombre) === n);
    if (!c && n) perdido.push('no existe la categoría «' + escrito(t.categoria) + '»');
    t.categoria = c ? c.id : cats.some((x) => x.id === 'personal') ? 'personal' : cats[0].id;
  }
  if (REV.PRIORIDADES.indexOf(t.prioridad) < 0) { const n = sinTildes(t.prioridad); t.prioridad = /^(alta|high|urgente)/.test(n) ? 'Alta' : /^(baja|low)/.test(n) ? 'Baja' : 'Media'; }
  // Aviso y repetición
  if (vacio(t.aviso)) pon('aviso', null);
  else if (typeof t.aviso !== 'number') { const n = Number(t.aviso); t.aviso = REV.avisosPara(t.hora).some((a) => a[0] === n) ? n : null; if (t.aviso === null) perdido.push('no se entiende el aviso «' + escrito(orig.aviso) + '»'); }
  if (vacio(t.repetir)) pon('repetir', null);
  else {
    const r = t.repetir, bien = t.fecha && typeof r === 'object' && ['dia', 'semana', 'mes', 'año'].indexOf(r.cada) > -1 && Number.isInteger(r.n) && r.n > 0 && (r.cada !== 'semana' || Array.isArray(r.dias));
    if (!bien) { t.repetir = t.fecha && typeof r === 'object' ? REV.normalizarRepetir(r, t.fecha) : null; if (!t.repetir) perdido.push('no se entiende la repetición «' + escrito(r) + '»'); }
  }
  // Subtareas
  const subBien = Array.isArray(t.subtareas) && t.subtareas.every((s) => s && typeof s === 'object' && s.id && typeof s.texto === 'string');
  if (!subBien) t.subtareas = (Array.isArray(t.subtareas) ? t.subtareas : []).map((s, i) => {
    const o = s && typeof s === 'object' ? s : { texto: s };
    return Object.assign({}, o, { id: o.id || 'st-' + firmaDe(t.id + '|' + i), texto: String(o.texto || o.titulo || o.nombre || '').trim(), hecha: !!o.hecha });
  }).filter((s) => s.texto);
  if (typeof t.destacada !== 'boolean') t.destacada = t.destacada === 'true' || t.destacada === 1;
  if (typeof t.orden !== 'number') t.orden = 0;
  if (perdido.length) {
    const nota = '⚠ Revisar al llegar de la hoja: ' + perdido.join('; ') + '.';
    if (t.notas.indexOf(nota) < 0) t.notas = (t.notas ? t.notas + '\n' : '') + nota;
  }
  const tocada = JSON.stringify(t) !== JSON.stringify(orig);
  return { tarea: tocada ? t : orig, tocada, mirar: cambiada || perdido.length > 0 };
}
const MAX_TITULO_REV = REV.MAX_TITULO;
function esFechaIso(v) { if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false; const [y, m, d] = v.split('-').map(Number); return montar(y, m, d) === v; }

/**
 * Revisa una copia entera. Devuelve { estado, arreglos, mirar }:
 * arreglos = cuántos registros se han arreglado; mirar = tareas con algo que no se entendía.
 */
function revisarCopia(est, catsAqui, ahora) {
  if (!est) return { estado: est, arreglos: 0, mirar: [] };
  let arreglos = 0; const mirar = [];
  const cats = (Array.isArray(est.categorias) ? est.categorias : []).filter((c) => c && c.id).concat(catsAqui || []);
  if (!cats.length) cats.push(...REV.CATEGORIAS);
  const out = Object.assign({}, est), vistas = {};
  out.tareas = [];
  (est.tareas || []).forEach((x) => {
    if (typeof x === 'string' && x.trim()) x = { titulo: x };
    if (!x || typeof x !== 'object') { arreglos++; return; }
    if (x.org) { out.tareas.push(x); return; }
    const r = revisarTarea(x, cats, ahora);
    // Dos tareas distintas con el mismo id: sin esto, una taparía a la otra
    if (vistas[r.tarea.id] !== undefined && vistas[r.tarea.id] !== r.tarea.titulo) { r.tarea = Object.assign({}, r.tarea, { id: 'ta-' + firmaDe(r.tarea.id + '|' + r.tarea.titulo) }); r.tocada = true; }
    vistas[r.tarea.id] = r.tarea.titulo;
    if (r.tocada) arreglos++;
    if (r.mirar) mirar.push(r.tarea);
    out.tareas.push(r.tarea);
  });
  if (Array.isArray(est.marcas)) out.marcas = est.marcas.map((m) => {
    if (!m || typeof m !== 'object' || esFechaIso(m.fecha) && m.modificada && leerSello(m.modificada, ahora) === m.modificada) return m;
    const f = esFechaIso(m.fecha) ? m.fecha : leerFecha(m.fecha, REV.iso(new Date(ahora)));
    if (!f) return m;
    arreglos++;
    return Object.assign({}, m, { fecha: f, modificada: leerSello(m.modificada, ahora) || ahora });
  });
  if (Array.isArray(est.notas)) out.notas = est.notas.map((n, i) => {
    if (typeof n === 'string' && n.trim()) n = { texto: n };
    if (!n || typeof n !== 'object') return n;
    if (n.id && typeof n.texto === 'string' && (n.titulo === undefined || typeof n.titulo === 'string') && leerSello(n.modificada, ahora) === n.modificada && leerSello(n.creada, ahora) === n.creada) return n;
    arreglos++;
    const mod = leerSello(n.modificada, ahora) || leerSello(n.creada, ahora) || ahora;
    // Desde la 0.7.3 las notas tienen título: si solo viene el título, se queda de título
    return Object.assign({ categoria: null, fijada: false }, n, { titulo: n.titulo == null ? '' : String(n.titulo), id: n.id || 'no-' + firmaDe(JSON.stringify(n) + i), texto: typeof n.texto === 'string' ? n.texto : String(n.texto || n.nota || ''), modificada: mod, creada: leerSello(n.creada, ahora) || mod });
  });
  if (est.borrados && typeof est.borrados === 'object') {
    out.borrados = {};
    Object.keys(est.borrados).forEach((k) => { const s = leerSello(est.borrados[k], ahora) || ahora; if (s !== est.borrados[k]) arreglos++; out.borrados[k] = s; });
  }
  return { estado: arreglos ? out : est, arreglos, mirar };
}

/** Firma del contenido de una copia. Si no coincide con la guardada, alguien escribió en la copia sin pasar por la app. */
function firmaCopia(est) { return firmaDe(REV.huella(est)); }

if (typeof module !== 'undefined') module.exports = { leerFecha, leerHora, leerSello, revisarTarea, revisarCopia, firmaCopia, firmaDe };
