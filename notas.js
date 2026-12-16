/* Organizador · notas: apuntes para tener en cuenta, que no son tareas (lógica pura; se prueba en Node). */
'use strict';

const MAX_NOTA = 2000;
const TITULO_TAREA = 120; // al pasar una nota a tarea, una primera línea más larga va entera a las notas de la tarea

/** Comprueba y limpia un apunte. La categoría es opcional (null = sin categoría). */
function validarNota(datos, cats) {
  const texto = String((datos && datos.texto) || '').replace(/\r\n?/g, '\n').trim();
  if (!texto) return { ok: false, error: 'Escribe el apunte' };
  if (texto.length > MAX_NOTA) return { ok: false, error: 'Máximo ' + MAX_NOTA + ' caracteres' };
  return { ok: true, nota: { texto, categoria: (cats || []).some((c) => c.id === datos.categoria) ? datos.categoria : null, fijada: !!datos.fijada } };
}

/** Las fijadas primero; dentro, la más nueva arriba (editar una nota no la mueve de sitio). */
function ordenarNotas(notas) {
  return notas.slice().sort((a, b) => (!!b.fijada - !!a.fijada) || (a.creada < b.creada ? 1 : a.creada > b.creada ? -1 : a.id < b.id ? 1 : -1));
}

/** Nota → datos para una tarea nueva: la primera línea es la tarea y el resto, sus notas. */
function tareaDeNota(nota) {
  const texto = String(nota.texto || '').trim();
  const corte = texto.indexOf('\n');
  const primera = (corte < 0 ? texto : texto.slice(0, corte)).trim();
  if (primera.length <= TITULO_TAREA) return { titulo: primera, notas: corte < 0 ? '' : texto.slice(corte + 1).trim(), categoria: nota.categoria || null };
  const trozo = primera.slice(0, TITULO_TAREA - 1);
  const esp = trozo.lastIndexOf(' ');
  return { titulo: (esp > 40 ? trozo.slice(0, esp) : trozo) + '…', notas: texto, categoria: nota.categoria || null };
}

if (typeof module !== 'undefined') module.exports = { MAX_NOTA, TITULO_TAREA, validarNota, ordenarNotas, tareaDeNota };
