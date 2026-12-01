# Proyectos 0.6.0: crear, apuntar tareas y subtareas, ordenar, pasar a Tareas, completar, ligar, buscar, Resumen, borrar y migración
import os
from playwright.sync_api import sync_playwright, expect
OUT=os.environ.get('OUT', 'capturas'); os.makedirs(OUT, exist_ok=True)
errs=[]
def caza(pg):
    pg.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'favicon' not in m.text and '404' not in m.text else None); pg.on('pageerror', lambda e: errs.append(str(e)))
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'], executable_path=os.environ.get('CHROME') or None)
    # --- Migración: una base 0.5.x (v3) con una tarea sigue viva al abrir 0.6.0
    ctx=b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, locale='es-ES', timezone_id='Europe/Madrid', has_touch=True)
    pg=ctx.new_page(); caza(pg)
    pg.goto('http://localhost:8765/manifest.webmanifest')
    pg.evaluate("""() => new Promise((ok, mal) => { const r = indexedDB.open('organizador', 3); r.onupgradeneeded = () => { const d = r.result;
      d.createObjectStore('tareas', { keyPath: 'id' }); d.createObjectStore('ajustes', { keyPath: 'clave' }); d.createObjectStore('categorias', { keyPath: 'id' }); d.createObjectStore('habitos', { keyPath: 'id' });
      const m = d.createObjectStore('marcas', { keyPath: ['habito', 'fecha'] }); m.createIndex('habito', 'habito'); m.createIndex('fecha', 'fecha'); };
      r.onsuccess = () => { const t = r.result.transaction('tareas', 'readwrite'); t.objectStore('tareas').put({ id: 'ta-vieja', titulo: 'Tarea de antes', categoria: 'casa', fecha: null, hora: null, prioridad: 'Media', aviso: null, repetir: null, notas: '', subtareas: [], estado: 'pendiente', hecha: null, creada: '2026-11-30T10:00:00Z', modificada: '2026-11-30T10:00:00Z' }); t.oncomplete = () { r.result.close(); ok(); }; }; r.onerror = () => mal(r.error); })""".replace('t.oncomplete = () {', 't.oncomplete = () => {'))
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(500)
    expect(pg.locator('.row', has_text='Tarea de antes')).to_have_count(1)
    # --- Pestaña vacía
    pg.click('.tab[data-tab=proyectos]'); expect(pg.locator('.empty')).to_contain_text('Aún no hay proyectos'); expect(pg.locator('#fab')).to_contain_text('Proyecto')
    pg.screenshot(path=OUT+'/P-vacia.png')
    # --- Crear proyecto (validación)
    pg.click('#fab'); pg.click('#prGuardar'); expect(pg.locator('#prMsg')).to_have_text('Ponle nombre al proyecto')
    pg.fill('#prNom','Placas solares en la nave'); pg.fill('#prObj','Bajar la factura de luz del almacén')
    objetivo=pg.evaluate('sumarDias(hoyIso(), 90)'); pg.fill('#prFecha', objetivo)
    pg.screenshot(path=OUT+'/P-ficha.png')
    pg.click('#prGuardar'); pg.wait_for_timeout(300)
    expect(pg.locator('.phead h2')).to_have_text('Placas solares en la nave'); expect(pg.locator('#piNueva')).to_be_focused()
    expect(pg.locator('#fab')).to_be_hidden()
    # --- Apuntar tareas
    for t in ['Pedir 3 presupuestos','Elegir instalador','Pedir subvención']:
        pg.fill('#piNueva', t); pg.keyboard.press('Enter'); pg.wait_for_timeout(200)
    expect(pg.locator('.pitem')).to_have_count(3); expect(pg.locator('#piNueva')).to_be_focused()
    orden=lambda: pg.locator('.pitems > li .name').all_inner_texts()
    assert orden()==['Pedir 3 presupuestos','Elegir instalador','Pedir subvención'], orden()
    # --- Subtareas y prioridad desde la ficha de la tarea
    pg.locator('.pitem', has_text='Elegir instalador').locator('[data-pacc=abrir]').click()
    expect(pg.locator('#hojaTit')).to_have_text('Tarea del proyecto'); expect(pg.locator('#fProy')).to_have_value(pg.evaluate("document.querySelector('#fProy option:nth-child(2)').value"))
    pg.click('#fPrio [data-v=Alta]')
    if pg.locator('#fMas').get_attribute('open') is None: pg.click('#fMas summary')
    for s in ['Llamar a Solarmur','Llamar a Placas Mula']:
        pg.fill('#fSubNueva', s); pg.keyboard.press('Enter')
    pg.click('#fGuardar'); pg.wait_for_timeout(300)
    fila=pg.locator('.pitem', has_text='Elegir instalador'); expect(fila.locator('.psub')).to_have_count(2); expect(fila).to_contain_text('☑ 0/2'); expect(fila).to_contain_text('Alta')
    # --- Arrastrar: «Pedir subvención» arriba del todo
    asa=pg.locator('.pitem', has_text='Pedir subvención').locator('.asa'); bx=asa.bounding_box(); top=pg.locator('.pitems > li').first.bounding_box()
    pg.mouse.move(bx['x']+bx['width']/2, bx['y']+bx['height']/2); pg.mouse.down()
    for i in range(1,11): pg.mouse.move(bx['x']+bx['width']/2, bx['y']+bx['height']/2 - (bx['y']-top['y']+10)*i/10); pg.wait_for_timeout(20)
    pg.mouse.up(); pg.wait_for_timeout(400)
    assert orden()==['Pedir subvención','Pedir 3 presupuestos','Elegir instalador'], orden()
    # --- Teclado: flecha abajo
    pg.locator('.pitem', has_text='Pedir subvención').locator('.asa').focus(); pg.keyboard.press('ArrowDown'); pg.wait_for_timeout(400)
    assert orden()==['Pedir 3 presupuestos','Pedir subvención','Elegir instalador'], orden()
    expect(pg.locator('.pitem', has_text='Pedir subvención').locator('.asa')).to_be_focused()
    # --- Subtarea hecha en el proyecto
    pg.locator('.psub', has_text='Llamar a Solarmur').locator('[data-psub]').click(); pg.wait_for_timeout(250)
    expect(pg.locator('.psub', has_text='Llamar a Solarmur')).to_have_class('psub done'); expect(pg.locator('.pavance')).to_contain_text('1 de 4')
    pg.screenshot(path=OUT+'/P-detalle.png', full_page=True)
    # --- Pasar a Tareas: una tarea y una subtarea suelta
    pg.click('[data-pelegir]'); expect(pg.locator('.selbar')).to_contain_text('0 elegidas'); expect(pg.locator('[data-ppasar]')).to_be_disabled()
    pg.locator('.pitem', has_text='Pedir 3 presupuestos').locator('[data-psel]').first.click()
    pg.locator('.psub', has_text='Llamar a Placas Mula').locator('[data-psel]').click()
    expect(pg.locator('.psub', has_text='Llamar a Solarmur').locator('[data-psel]')).to_have_count(0)  # ya hecha: no se elige
    expect(pg.locator('.selbar')).to_contain_text('2 elegidas'); pg.screenshot(path=OUT+'/P-elegir.png')
    pg.click('[data-ppasar]'); expect(pg.locator('#mvTit')).to_have_text('Pasar 2 a Tareas'); pg.screenshot(path=OUT+'/P-pasar.png')
    pg.click('.mv-ops [data-mv=manana]'); pg.wait_for_timeout(400)
    expect(pg.locator('#toast')).to_contain_text('2 pasadas a Tareas: mañana')
    expect(pg.locator('.pitem')).to_have_count(2)
    expect(pg.locator('.psub', has_text='Llamar a Placas Mula')).to_contain_text('→ Tareas · mañana')
    expect(pg.locator('h2.day', has_text='En Tareas')).to_contain_text('2')
    # Deshacer y volver a pasar
    pg.click('#toast button'); pg.wait_for_timeout(400); expect(pg.locator('.pitem')).to_have_count(3); expect(pg.locator('h2.day', has_text='En Tareas')).to_have_count(0)
    pg.click('[data-pelegir]'); pg.locator('.pitem', has_text='Pedir 3 presupuestos').locator('[data-psel]').first.click(); pg.locator('.psub', has_text='Llamar a Placas Mula').locator('[data-psel]').click()
    pg.click('[data-ppasar]'); pg.click('.mv-ops [data-mv=manana]'); pg.wait_for_timeout(400)
    # --- En Tareas: salen con su etiqueta; lo que sigue en el proyecto no sale
    pg.click('.tab[data-tab=tareas]'); pg.wait_for_timeout(200)
    r=pg.locator('.row', has_text='Pedir 3 presupuestos'); expect(r).to_contain_text('📁 Placas solares'); expect(r).to_contain_text('Proyectos')
    expect(pg.locator('.row', has_text='Pedir subvención')).to_have_count(0)
    expect(pg.locator('.row', has_text='Elegir instalador')).to_have_count(0)
    pg.screenshot(path=OUT+'/P-en-tareas.png', full_page=True)
    # Completarla en Tareas → hecha en el proyecto
    pg.locator('.row', has_text='Llamar a Placas Mula').locator('[data-acc=check]').click(); pg.wait_for_timeout(300)
    # --- Tarea que ya existía: ligarla a un proyecto desde su ficha
    pg.locator('.row', has_text='Tarea de antes').locator('[data-acc=abrir]').click()
    pg.select_option('#fProy', label='Placas solares en la nave'); pg.click('#fGuardar'); pg.wait_for_timeout(300)
    expect(pg.locator('.row', has_text='Tarea de antes')).to_contain_text('📁 Placas')
    # --- Volver al proyecto
    pg.click('.tab[data-tab=proyectos]'); pg.wait_for_timeout(200)
    expect(pg.locator('.psub', has_text='Llamar a Placas Mula')).to_have_class('psub done')
    expect(pg.locator('h2.day', has_text='En Tareas')).to_contain_text('2')  # presupuestos + tarea de antes
    # Tachar directamente en el proyecto
    pg.locator('.pitem', has_text='Pedir subvención').locator('[data-pacc=check]').click(); pg.wait_for_timeout(300)
    expect(pg.locator('#toast')).to_contain_text('Hecha'); expect(pg.locator('.pitem')).to_have_count(1)
    expect(pg.locator('h2.day', has_text='Hechas')).to_contain_text('2')
    pg.click('[data-pverhechas]'); expect(pg.locator('.row.done')).to_have_count(2)
    expect(pg.locator('.pavance')).to_contain_text('3 de 5')  # presupuestos, subvención ✓, Solarmur ✓, Placas Mula ✓, tarea de antes
    # --- Volver a la lista, segundo proyecto, buscar, filtros
    pg.click('[data-pvolver]'); expect(pg.locator('.pcard')).to_have_count(1)
    pg.click('#fab'); pg.fill('#prNom','Riego por goteo de la finca del Herrero'); pg.click('#prGuardar'); pg.wait_for_timeout(300)
    pg.fill('#piNueva','Medir caudal'); pg.keyboard.press('Enter'); pg.wait_for_timeout(200)
    pg.click('.tab[data-tab=proyectos]'); pg.wait_for_timeout(200)  # tocar la pestaña otra vez vuelve a la lista
    expect(pg.locator('.pcard')).to_have_count(2)
    pcards=lambda: pg.locator('.plist .pmain b').all_inner_texts()
    assert pcards()[0].startswith('Riego'), pcards()  # el nuevo arriba
    pg.fill('#pQ','solarmur'); expect(pg.locator('.pcard')).to_have_count(1); expect(pg.locator('#pQ')).to_be_focused()
    pg.fill('#pQ','zzz'); expect(pg.locator('#pLista .empty')).to_contain_text('Ningún proyecto activo')
    pg.fill('#pQ','')
    pg.screenshot(path=OUT+'/P-lista.png', full_page=True)
    # Pausa: cambia de filtro
    pg.click('[data-pabrir]:has-text("Riego")'); pg.click('[data-peditar]'); pg.click('#prEst [data-v=pausa]'); pg.click('#prGuardar'); pg.wait_for_timeout(300)
    pg.click('[data-pvolver]'); expect(pg.locator('.chip[data-pfiltro=pausa]')).to_have_attribute('aria-pressed','true'); expect(pg.locator('.pcard')).to_have_count(1)
    pg.click('[data-pfiltro=activo]'); expect(pg.locator('.pcard')).to_have_count(1)
    # --- Resumen: tarjeta de proyectos; tocarla abre el proyecto. Lo tachado en el proyecto cuenta.
    pg.click('.tab[data-tab=resumen]'); pg.wait_for_timeout(200)
    expect(pg.locator('.pres')).to_have_count(1); expect(pg.locator('.pres')).to_contain_text('Placas solares')
    expect(pg.locator('.card.goal')).to_contain_text('2 de')  # hechas hoy: Placas Mula (en Tareas) y subvención (en el proyecto)
    pg.screenshot(path=OUT+'/P-resumen.png', full_page=True)
    pg.click('.pres'); expect(pg.locator('.phead h2')).to_have_text('Placas solares en la nave')
    # --- Recargar: todo sigue
    pg.reload(); pg.wait_for_timeout(500); pg.click('.tab[data-tab=proyectos]'); expect(pg.locator('.pcard')).to_have_count(1)
    # --- PC: lista y proyecto a la vez
    pg.set_viewport_size({'width':1280,'height':860}); pg.wait_for_timeout(300)
    pg.click('[data-pfiltro=pausa]'); pg.click('[data-pabrir]'); expect(pg.locator('.col-proy .phead h2')).to_contain_text('Riego'); expect(pg.locator('.col-lista .pcard')).to_have_count(1)
    expect(pg.locator('.volver')).to_have_count(0)
    pg.click('[data-pfiltro=activo]'); pg.click('[data-pabrir]')
    pg.screenshot(path=OUT+'/P-pc.png')
    pg.keyboard.press('n'); expect(pg.locator('#piNueva')).to_be_focused()
    # --- Borrar proyecto: lo de Tareas se queda; Deshacer lo devuelve
    pg.click('[data-peditar]'); pg.click('#prBorrar'); expect(pg.locator('#prBorrar')).to_contain_text('se borran 1 por hacer'); pg.click('#prBorrar'); pg.wait_for_timeout(400)
    expect(pg.locator('#toast')).to_contain_text('Proyecto borrado')
    pg.click('#toast button'); pg.wait_for_timeout(400)
    pg.click('[data-pabrir]'); expect(pg.locator('.pitem')).to_have_count(1)
    pg.click('[data-peditar]'); pg.click('#prBorrar'); pg.click('#prBorrar'); pg.wait_for_timeout(400)
    pg.click('.tab[data-tab=tareas]'); pg.wait_for_timeout(200)
    expect(pg.locator('.row', has_text='Pedir 3 presupuestos')).to_have_count(1); expect(pg.locator('.row', has_text='Pedir 3 presupuestos')).not_to_contain_text('📁')
    expect(pg.locator('.row', has_text='Elegir instalador')).to_have_count(0)
    # Teclas 1-5
    pg.keyboard.press('4'); expect(pg.locator('.tab[data-tab=proyectos]')).to_have_attribute('aria-current','page')
    pg.keyboard.press('5'); expect(pg.locator('.tab[data-tab=resumen]')).to_have_attribute('aria-current','page')
    print('errores:', errs); assert not errs
    print('OK proyectos')
