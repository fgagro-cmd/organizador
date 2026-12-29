# Organizador

App para el móvil, la tablet y el PC que reúne en un solo sitio tus tareas, tus hábitos y lo pendiente de **Asesor**, **Gestión fincas** y **AgroServicios**. Funciona sin conexión. El estilo es el de Gestión fincas.

Versión 0.7.5.

## Qué hace ya
- **Apuntes de una IA** (0.7.2): si Muse, Claude u otra IA escribe en la copia común, la app revisa cada tarea antes de guardarla (`revisar.js`).
  - Fechas y horas en otro formato se convierten. Si no se entienden, la tarea queda sin fecha y lo escrito va a sus notas.
  - Categoría desconocida → Personal. Prioridad, estado, subtareas y demás datos que falten se rellenan.
  - Avisa con «Revisa la fecha y las notas…» y «Ver». La copia arreglada vuelve a la hoja.
  - Lo que se apunte desde fuera pone al día las pestañas y Calendar al abrir la app.
  - Si la copia de la hoja queda ilegible, se rehace con lo del aparato.
- **Notas** (0.7.0, quinta pestaña): apuntes para tener en cuenta que no son tareas. No cuentan en el objetivo ni en el Resumen.
  - Título opcional (0.7.3), texto, categoría opcional y 📌 para fijarla arriba. Basta con el título o con el texto. Las demás, la más nueva primero. Filtro por categoría.
  - Las fijadas salen arriba en Calendario › Semana como «Objetivos de la semana» (0.7.1): se pliegan, se tocan para abrirlas y «+ Añadir» crea otra ya fijada. No salen en semanas pasadas.
  - «Pasar a tarea…» abre una tarea nueva con el apunte: el título es la tarea y el texto, sus notas (sin título, la primera línea es la tarea y el resto, sus notas). Al guardarla, la nota se quita. Con «Deshacer».
  - Salen en el buscador y viajan entre aparatos con la copia común.
- **Proyectos** (0.6.0, cuarta pestaña):
  - Un proyecto es una tarea grande sin fecha fija: nombre, objetivo, notas, fecha objetivo opcional, estado (activo, en pausa, terminado) y barra de avance.
  - Dentro, sus tareas con subtareas y prioridad. Se ordenan arrastrando ⋮⋮ (o con las flechas en el PC): la de arriba es la siguiente que toca.
  - «Pasar a Tareas…»: marcas tareas o subtareas sueltas y eliges el día. Salen en Tareas con la categoría Proyectos y la etiqueta 📁 del proyecto, siguen ligadas y al completarlas cuentan en el proyecto. Con «Deshacer».
  - Lo que se tacha dentro del proyecto también cuenta para el objetivo del Resumen.
  - Una tarea que ya tienes se mete en un proyecto desde su ficha («Proyecto»).
  - Filtro Activos / En pausa / Terminados y buscador (también busca en sus tareas). Proyectos activos en el Resumen.
- **Tareas**:
  - Lista agrupada en Atrasadas, Hoy, Mañana, Esta semana, Más adelante, Sin fecha y Hechas hoy.
  - «Ver» 7 días · 15 días (de partida) · 1 mes · 2 meses · Todo: lo que queda más lejos no sale en la lista, aunque sigue en el Calendario y en el buscador. Al final de la lista, «+ N tareas a partir del …» las enseña. Cada aparato recuerda su elección.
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
- **Calendario**: mes con puntos por categoría y lista del día («+ Tarea el 3 dic»), y vista de semana (solo lo pendiente desde la 0.6.3; lo hecho se ve en el mes, tocando el día).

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
  - Tira de la semana en cada hábito (en el móvil en vertical, filas compactas con la semana en rayitas). En el detalle: racha y mejor racha, fuerza (como Loop: un fallo no tira la racha entera), últimos 30 días, veces totales y calendario del mes.
  - Saltar un día no rompe la racha. Archivar conserva la historia.
  - Aviso opcional en el calendario «Hábitos», aparte del tuyo.
- **Resumen**:
  - Racha y mejor racha de días con el objetivo cumplido. Los días libres (por defecto, domingo) y las vacaciones no la rompen.
  - Selector Día, Semana, Mes y Año: anillo del objetivo (5 al día, 25 a la semana, se cambia en «Objetivo»), hechas comparadas con el periodo anterior, % en plazo, atrasadas ahora y % de hábitos.
  - Barras por día o por mes con el color de cada categoría.
  - Por categoría, de qué app vienen, tus mejores días y mapa del último año.
  - Cuentan también las tareas que cierras en Asesor, Gestión fincas y AgroServicios.

- **Varios aparatos (0.5.0)**:
  - La hoja «Organizador» es la copia común del móvil, la tablet y el PC. En todos se puede anotar.
  - Cada aparato baja la copia, la junta con lo suyo registro a registro (tareas, categorías, hábitos, marcas de cada día y objetivo) y sube el resultado con un número de revisión.
  - Si un mismo dato se cambió en dos sitios, gana el cambio más reciente. Los borrados también viajan.
  - Se junta al abrir la app, al volver a ella, al recuperar la conexión, 2,5 s después de cada cambio y cada 3 minutos con la app a la vista.
- **Pantalla ancha** (desde 760 px):
  - Pestañas en una columna a la izquierda.
  - Fichas y formularios en un panel a la derecha (Esc lo cierra).
  - Desde 1024 px: Tareas con el calendario del mes al lado, y Hábitos y Resumen a dos columnas.
  - El móvil en horizontal (0.6.1) también usa esta vista, más compacta: pestañas a la izquierda y dos columnas. Al girarlo cambia solo.
- **Teclado**: **N** nueva tarea (en Notas, nueva nota) · **H** nuevo hábito · **/** buscar · **1-6** pestañas · **Esc** cerrar.
- **Buscar** (🔍 o **/**): en tus tareas, también las hechas, y en las de tus apps.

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

### Otro aparato (tablet u PC)
1. Abre `https://fgagro-cmd.github.io/organizador/`. En el PC, con Chrome: menú ⋮ → «Instalar Organizador». En la tablet: «Añadir a la pantalla de inicio».
2. ⚙ → la **misma dirección y clave** → «Probar y activar». Se carga con lo de la hoja.

### Paso a la 0.5.0 (varios aparatos)
1. Pega el nuevo `Codigo.gs`, conservando tu `CLAVE` y tus `HOJAS`.
2. Publica una nueva versión de la implementación.
3. **Primero el móvil**: abre el Organizador con conexión. Ciérralo y vuélvelo a abrir hasta ver «Organizador 0.5.0» al final de ⚙.
   - Debe poner «☁ al día».
   - Una app anterior a la 0.5.0 ya no puede subir: la hoja le pide que se actualice.
4. Después, la tablet y el PC (apartado anterior).

### Paso a la 0.6.0 (proyectos)
- No hace falta tocar el script: los proyectos viajan entre aparatos con la copia común.
- Opcional, para ver la pestaña «Proyectos» en la hoja: en `Codigo.gs` añade `, 'Proyectos'` al final de la lista `PERMITIDAS` y publica una nueva versión.

### Paso a la 0.7.0 (notas)
- No hace falta tocar el script: las notas viajan con la copia común. No tienen pestaña propia en la hoja.
- Actualiza todos los aparatos: uno con una versión anterior no enseña las notas, aunque tampoco las borra.

### Paso a la 0.7.2 (apuntes de una IA)
- No hace falta tocar el script ni la hoja. Actualiza todos los aparatos.

### Paso a la 0.7.5 (hábitos en filas compactas)
En el móvil en vertical, cada hábito es una línea: icono, nombre, la semana en rayitas, racha y botón de hoy. Los días pasados se corrigen en la ficha (tocar el nombre). En tablet, PC y móvil en horizontal siguen las tarjetas. No cambian los datos guardados ni el script.

### Paso a la 0.7.4 (restaurar desde fichero)
Ajustes › «Restaurar desde fichero…» con una copia `organizador-AAAA-MM-DD.json`. Lo de la copia manda en todos los aparatos: lo que cambia lleva la hora de ahora y lo que no está en la copia queda borrado. No cambian los datos guardados ni el script.

### Paso a la 0.7.3 (título en las notas)
- No hace falta tocar el script ni la hoja. Las notas que ya había siguen igual, sin título.
- Actualiza todos los aparatos: uno con la 0.7.2 no enseña los títulos, aunque no los borra.

### Puerta para una IA (Muse, Claude…)
- En `Codigo.gs`, `CLAVE_IA` es una clave solo para la IA: 16 letras y números o más, distinta de `CLAVE`. Sin ponerla, la puerta está cerrada.
- Petición: POST a `…/exec?clave=CLAVE_IA` con un JSON `{"accion": …}`. Acciones: `probar`, `tareas`, `habitos`, `apuntar`, `cambiar`, `completar`, `marcar`, `historial_habitos`, `crear_habito` y `completadas`.
  - `historial_habitos` y `completadas` admiten `desde` y `hasta` (AAAA-MM-DD). Sin fechas: últimos 7 días y hoy, respectivamente.
  - `crear_habito`: `nombre` y `meta` opcional (`20 páginas`). Sale diario y empieza hoy; la frecuencia se cambia en la app.
  - `marcar`: `habito` y, si se quiere, `fecha`, `estado` (hecho, no, saltado) y `cantidad`. Por debajo de la meta queda `parcial`, como en la app.
- Comprueba los datos y, si algo no está claro, no guarda y dice qué falta. No puede borrar, ni bajar o subir la copia, ni leer tus otras apps.
- Para cortarle el paso: cambia `CLAVE_IA` y publica una nueva versión. Tus aparatos no se enteran.

Cuando cambie `Codigo.gs`:
1. Pega el nuevo código conservando tus líneas `CLAVE` y `CLAVE_IA` y tus `HOJAS`.
2. Implementar → Gestionar implementaciones → lápiz ✏ → Versión: **Nueva versión** → Implementar.

La dirección no cambia.

## Publicar (GitHub Pages)
Settings → Pages → rama `main`, carpeta `/ (root)`. Después abre `https://fgagro-cmd.github.io/organizador/` en el móvil → ⋮ → «Añadir a la pantalla de inicio».

## Actualizaciones
Al cambiar cualquier fichero, sube `VERSION` en `sw.js` para que el móvil recoja la nueva versión.

## Pruebas
- Lógica y script de Google con dobles de Sheets y Calendar: `node --test test/*.test.js`
- Recorridos en navegador, con la app servida en `localhost:8765`: `python3 test/e2e/tramo1.py`, `tramo2.py`, `tramo3.py`, `tramo4.py`, `aparatos.py`, `mover.py`, `proyectos.py`, `notas.py`, `objetivos.py`, `revisar.py`, `filas_habitos.py` y `horizontal.py` (Playwright).
  - Usan un script de Google falso (`test/e2e/hoja_falsa.py`) con revisiones y conflictos.
  - `aparatos.py` prueba un móvil y un PC a la vez.
