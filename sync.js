/* Organizador · juntar los datos de varios aparatos (lógica pura; se prueba en Node).
   Igual que Asesor 1.2.0: cada registro lleva la hora de su último cambio y los borrados la suya.
   Gana el cambio más reciente; si empatan, el de la hoja. */
'use strict';

const SYNC_VERSION = 1;
const DIAS_BORRADOS = 400; // los borrados más viejos se olvidan

/** Hora del último cambio de un registro ('' si no tiene: cuenta como el más antiguo). */
function selloDe(tipo, v) {
  if (!v) return '';
  if (tipo === 't') return v.modificada || '';
  if (tipo === 'h') return v.modificado || '';
  return v.modificada || v.mod || '';
}

/** Estado → { clave: { tipo, sello, valor } } */
function aplanar(est) {
  const m = {};
  const e = est || {};
  (e.tareas || []).forEach((t) => { if (t && t.id && !t.org) m['t|' + t.id] = { tipo: 't', sello: selloDe('t', t), valor: t }; });
  (e.categorias || []).forEach((c) => { if (c && c.id) m['c|' + c.id] = { tipo: 'c', sello: selloDe('c', c), valor: c }; });
  (e.habitos || []).forEach((h) => { if (h && h.id) m['h|' + h.id] = { tipo: 'h', sello: selloDe('h', h), valor: h }; });
  (e.marcas || []).forEach((x) => { if (x && x.habito && x.fecha) m['m|' + x.habito + '|' + x.fecha] = { tipo: 'm', sello: selloDe('m', x), valor: x }; });
  (e.proyectos || []).forEach((x) => { if (x && x.id) m['p|' + x.id] = { tipo: 'p', sello: selloDe('p', x), valor: x }; });
  (e.notas || []).forEach((x) => { if (x && x.id) m['n|' + x.id] = { tipo: 'n', sello: selloDe('n', x), valor: x }; });
  if (e.objetivo) m['o|objetivo'] = { tipo: 'o', sello: selloDe('o', e.objetivo), valor: e.objetivo };
  return m;
}

/** { clave: registro } → estado con listas */
function reconstruir(m, borrados) {
  const est = { tareas: [], categorias: [], habitos: [], marcas: [], proyectos: [], notas: [], objetivo: null, borrados: borrados || {} };
  Object.keys(m).sort().forEach((k) => {
    const r = m[k];
    if (r.tipo === 't') est.tareas.push(r.valor);
    else if (r.tipo === 'c') est.categorias.push(r.valor);
    else if (r.tipo === 'h') est.habitos.push(r.valor);
    else if (r.tipo === 'm') est.marcas.push(r.valor);
    else if (r.tipo === 'p') est.proyectos.push(r.valor);
    else if (r.tipo === 'n') est.notas.push(r.valor);
    else if (r.tipo === 'o') est.objetivo = r.valor;
  });
  est.categorias.sort((a, b) => (a.orden || 0) - (b.orden || 0));
  return est;
}

/** Huella para saber si dos estados tienen lo mismo (claves, sellos y contenido). */
function huella(est) {
  const m = aplanar(est);
  const b = (est && est.borrados) || {};
  return Object.keys(m).sort().map((k) => k + '@' + m[k].sello + '#' + JSON.stringify(m[k].valor)).join('\n') +
    '\n--\n' + Object.keys(b).sort().map((k) => k + '@' + b[k]).join('\n');
}

/** Un aparato «virgen» no tiene nada suyo: solo las categorías de fábrica. */
function virgen(est) {
  const e = est || {};
  return !(e.tareas || []).some((t) => !t.org) && !(e.habitos || []).length && !(e.marcas || []).length && !(e.proyectos || []).length && !(e.notas || []).length &&
    !Object.keys(e.borrados || {}).length && !(e.categorias || []).some((c) => c.modificada);
}

/**
 * Junta lo del aparato con lo de la hoja.
 * Devuelve { estado, recibidos (cambios que llegan al aparato), subir (la hoja necesita lo juntado) }.
 */
function fusionar(local, remoto, hoyIsoLargo) {
  const L = local || {}, R = remoto || {};
  if (!R || (!R.tareas && !R.habitos && !R.categorias)) return { estado: reconstruir(aplanar(L), Object.assign({}, L.borrados)), recibidos: 0, subir: !virgen(L) };
  if (virgen(L)) {
    const est = reconstruir(aplanar(R), Object.assign({}, R.borrados));
    if (!est.categorias.length) est.categorias = (L.categorias || []).slice();
    return { estado: est, recibidos: Object.keys(aplanar(R)).length, subir: false };
  }
  const ml = aplanar(L), mr = aplanar(R);
  const bl = L.borrados || {}, br = R.borrados || {};
  const claves = {};
  [ml, mr, bl, br].forEach((o) => Object.keys(o).forEach((k) => { claves[k] = 1; }));
  const fuera = hoyIsoLargo ? new Date(new Date(hoyIsoLargo).getTime() - DIAS_BORRADOS * 864e5).toISOString() : '';
  const out = {}, borrados = {};
  let recibidos = 0;
  Object.keys(claves).forEach((k) => {
    const a = ml[k], b = mr[k];
    let r = a && b ? (a.sello > b.sello ? a : b) : (a || b); // empate: la hoja
    const borr = (bl[k] || '') > (br[k] || '') ? bl[k] : br[k];
    if (borr && (!r || borr >= r.sello)) {
      if (!fuera || borr >= fuera) borrados[k] = borr;
      r = null;
    }
    if (r) out[k] = r;
    // ¿Cambia algo en este aparato?
    const antes = a ? a.sello + JSON.stringify(a.valor) : '';
    const despues = r ? r.sello + JSON.stringify(r.valor) : '';
    if (antes !== despues) recibidos++;
  });
  const estado = reconstruir(out, borrados);
  return { estado, recibidos, subir: huella(estado) !== huella(Object.assign({}, R, { borrados: br })) };
}

/**
 * Restaurar una copia guardada (0.7.4): lo de la copia manda aquí y en los demás aparatos.
 * Lo que cambia lleva la hora de ahora, y lo que no está en la copia queda como borrado ahora. Lo que ya era igual no se toca.
 */
function adoptar(local, copia, ahora) {
  const L = local || {}, ml = aplanar(L), mc = aplanar(copia), borrados = Object.assign({}, (copia && copia.borrados) || {}, L.borrados || {});
  const contenido = (v) => { const x = Object.assign({}, v); delete x.modificada; delete x.modificado; delete x.mod; return JSON.stringify(Object.keys(x).sort().map((k) => [k, x[k]])); };
  const out = {};
  // Una copia anterior a las notas (0.7.0) no las trae: las de aquí se quedan
  Object.keys(ml).forEach((k) => { if (mc[k]) return; if ((k[0] === 'n' && !(copia && copia.notas)) || k[0] === 'o') out[k] = ml[k]; else borrados[k] = ahora; });
  Object.keys(mc).forEach((k) => {
    const c = mc[k], l = ml[k];
    if (l && contenido(l.valor) === contenido(c.valor)) { out[k] = l; return; }
    const valor = Object.assign({}, c.valor); valor[c.tipo === 'h' ? 'modificado' : 'modificada'] = ahora;
    out[k] = { tipo: c.tipo, sello: ahora, valor };
    delete borrados[k];
  });
  return reconstruir(out, borrados);
}

if (typeof module !== 'undefined') module.exports = { SYNC_VERSION, aplanar, reconstruir, huella, virgen, fusionar, adoptar, selloDe };
