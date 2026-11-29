# Organizador

App para el móvil Android que reúne en un solo sitio tus tareas, tus hábitos y lo pendiente de **Asesor**, **Gestión fincas** y **AgroServicios**. Funciona sin conexión. El estilo es el de Gestión fincas.

Versión 0.4.0 (los 4 tramos).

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

- **Organización** de Asesor, Gestión fincas y AgroServicios:
  - Sus tareas pendientes salen en la lista y en el calendario, cada una en su categoría (Asesor, Fincas, Servicios), con línea discontinua y sin casilla.
  - Tocar una tarea abre su ficha; «Abrir … ↗» lleva a su app, que es donde se cierra.
  - Solo se leen: la app nunca escribe en tus otras hojas.
  - Se leen al abrir la app, al volver a ella pasados 5 minutos y al tocar la línea ↻ de la cabecera. Lo que ves es lo último que cada app copió a su hoja.
- **Copia y calendario** (⚙):
  - Cada cambio se copia a la hoja «Organizador». Sin conexión queda pendiente y se manda al volver.
  - Tus tareas con fecha van al calendario «Tareas» con su aviso.
  - En un móvil nuevo: «Restaurar desde la hoja».

- **Hábitos**:
  - Diarios, días concretos, cada N días, X veces por semana, X veces al mes o un día al mes.
  - Se marcan con sí/no o con una cantidad (por ejemplo, 2 L).
  - Un toque lo marca como hecho. Mantenlo pulsado para saltar, marcar «no» o apuntar la cantidad.
  - Tira de la semana en cada hábito. En el detalle: racha y mejor racha, fuerza (como Loop: un fallo no tira la racha entera), últimos 30 días, veces totales y calendario del mes.
  - Saltar un día no rompe la racha. Archivar conserva la historia.
  - Aviso opcional en el calendario «Hábitos», aparte del tuyo.
- **Resumen**:
  - Racha y mejor racha de días con el objetivo cumplido. Los días libres (por defecto, domingo) y las vacaciones no la rompen.
  - Selector Día, Semana, Mes y Año: anillo del objetivo (5 al día, 25 a la semana, se cambia en «Objetivo»), hechas comparadas con el periodo anterior, % en plazo, atrasadas ahora y % de hábitos.
  - Barras por día o por mes con el color de cada categoría.
  - Por categoría, de qué app vienen, tus mejores días y mapa del último año.
  - Cuentan también las tareas que cierras en Asesor, Gestión fincas y AgroServicios.

## Datos
Todo se guarda en el móvil (IndexedDB) y se copia a tu hoja «Organizador». El repositorio es público y **no lleva datos**: la dirección y la clave del script van solo en el móvil y en tu hoja, y los ID de tus otras hojas solo en el script.

## Hoja «Organizador» (una vez)
1. Crea una hoja de Google nueva llamada **Organizador**, con la misma cuenta de Google que tus otras hojas.
2. Extensiones → Apps Script.
   - Borra lo que haya y pega el contenido de `google-sheets/Codigo.gs`.
   - Cambia `CAMBIA-ESTA-CLAVE` por una clave larga tuya.
   - En `HOJAS`, pega el ID de tus hojas **Asesor**, **Stock Fincas** y **agroservicios**. El ID es lo que va entre `/d/` y `/edit` en la dirección de cada hoja.
   - Guarda.
3. En ⚙ Configuración del proyecto, marca «Mostrar el archivo de manifiesto appsscript.json» y pega el contenido de `google-sheets/appsscript.json`. Así la zona horaria es Madrid. Guarda.
4. En el desplegable de funciones elige **autorizar** → Ejecutar → acepta los permisos.
   - Crea el calendario «Tareas» y comprueba que lee tus tres hojas.
   - En el registro debe salir, para cada una, «N pendientes, M hechas».
5. Implementar → Nueva implementación → tipo «Aplicación web».
   - Ejecutar como: **Yo**. Quién tiene acceso: **Cualquier usuario**.
   - Implementar y copia la dirección, que termina en `/exec`.
6. En la app: ⚙ → pega la dirección y la clave → «Probar y activar».

Cuando cambie `Codigo.gs`:
1. Pega el nuevo código conservando tu línea `CLAVE` y tus `HOJAS`.
2. Implementar → Gestionar implementaciones → lápiz ✏ → Versión: **Nueva versión** → Implementar.

La dirección no cambia.

## Publicar (GitHub Pages)
Settings → Pages → rama `main`, carpeta `/ (root)`. Después abre `https://fgagro-cmd.github.io/organizador/` en el móvil → ⋮ → «Añadir a la pantalla de inicio».

## Actualizaciones
Al cambiar cualquier fichero, sube `VERSION` en `sw.js` para que el móvil recoja la nueva versión.

## Pruebas
- Lógica y script de Google con dobles de Sheets y Calendar: `node --test test/*.test.js`
- Recorridos en navegador, con la app servida en `localhost:8765`: `python3 test/e2e/tramo1.py`, `tramo2.py` y `tramo3.py` (Playwright). El tramo 3 usa un falso script de Google.
