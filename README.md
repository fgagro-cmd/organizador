# Organizador

App para el móvil Android que reúne en un solo sitio tus tareas, tus hábitos y lo pendiente de **Asesor**, **Gestión fincas** y **AgroServicios**. Funciona sin conexión. El estilo es el de Gestión fincas.

Versión 0.2.0 (tramos 1 y 2 de 4).

## Qué hace ya
- **Tareas**:
  - Lista agrupada en Atrasadas, Hoy, Mañana, Esta semana, Más adelante, Sin fecha y Hechas hoy.
  - Filtros por categoría con contadores.
  - Completar con «Deshacer», destacar con ★, editar y borrar (dos toques).
- **Detalle**:
  - Categoría, fecha (atajos Hoy, Mañana, Fin de semana, La que viene), hora y prioridad.
  - Aviso: se guarda; sonará cuando esté conectado Google Calendar.
  - Repetición: cada N días, semanas (días concretos), meses o años, con «hasta». Al completar aparece la siguiente.
  - Subtareas y notas.
- **Categorías** (✎): Fincas, Asesor, Ventas, Servicios, Casa, Personal, Proyectos y Ocio.
  - Se puede cambiar el nombre, el icono, el color y el orden, ocultar y crear nuevas.
  - Fincas, Asesor y Servicios reciben las tareas de Organización de tus apps y no se pueden borrar. Personal tampoco, porque es donde van las tareas sin categoría.
- **Calendario**: mes con puntos por categoría y lista del día («+ Tarea el 3 dic»), y vista de semana.

## Lo que falta
- **Tramo 3**:
  - Hoja de Google «Organizador» con copia de seguridad.
  - Leer las tareas de Organización de Asesor, Gestión fincas y AgroServicios (solo lectura).
  - Calendario de Google «Tareas» con los avisos.
- **Tramo 4**:
  - Pestaña **Hábitos**: diarios, semanales y mensuales, con racha y fuerza.
  - Panel **Resumen**: objetivo de 5 al día y 25 a la semana, racha (los domingos no la rompen), gráficos por día, por categoría y por app.

## Datos
Todo se guarda en el móvil (IndexedDB). El repositorio es público y **no lleva datos**. Cuando llegue el tramo 3, la dirección y la clave del script irán solo en el móvil y en tu hoja.

## Publicar (GitHub Pages)
Settings → Pages → rama `main`, carpeta `/ (root)`. Después abre `https://fgagro-cmd.github.io/organizador/` en el móvil → ⋮ → «Añadir a la pantalla de inicio».

## Actualizaciones
Al cambiar cualquier fichero, sube `VERSION` en `sw.js` para que el móvil recoja la nueva versión.

## Pruebas
- Lógica (fechas, grupos, repeticiones): `node --test test/logic.test.js test/repetir.test.js`
- Recorridos en navegador, con la app servida en `localhost:8765`: `python3 test/e2e/tramo1.py` y `python3 test/e2e/tramo2.py` (Playwright).
