# 0.6.1: el móvil en horizontal se ve como en PC (pestañas a la izquierda y dos columnas) y cambia al girar
import os
from playwright.sync_api import sync_playwright, expect
OUT=os.environ.get('OUT', 'capturas'); os.makedirs(OUT, exist_ok=True)
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'], executable_path=os.environ.get('CHROME') or None)
    ctx=b.new_context(viewport={'width':360,'height':780}, device_scale_factor=2, locale='es-ES', timezone_id='Europe/Madrid', has_touch=True, is_mobile=True)
    pg=ctx.new_page(); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(500)
    for t in ['Llamar al de las placas','Revisar goteros Herrero','Pedir abono']:
        pg.click('#fab'); pg.fill('#fTit', t); pg.click('#fGuardar'); pg.wait_for_timeout(200)
    pg.click('.tab[data-tab=proyectos]'); pg.click('#fab'); pg.fill('#prNom','Nave nueva'); pg.click('#prGuardar'); pg.wait_for_timeout(300)
    pg.fill('#piNueva','Pedir licencia'); pg.keyboard.press('Enter'); pg.wait_for_timeout(200)
    pg.click('.tab[data-tab=tareas]'); pg.wait_for_timeout(200)
    # Vertical: barra abajo, una columna
    tabs=pg.locator('.tabs').bounding_box(); assert tabs['y']>600, tabs
    expect(pg.locator('.dos')).to_have_count(0)
    pg.screenshot(path=OUT+'/H-vertical.png')
    # Girar: pestañas a la izquierda y lista + calendario
    pg.set_viewport_size({'width':780,'height':360}); pg.wait_for_timeout(400)
    tabs=pg.locator('.tabs').bounding_box(); assert tabs['x']==0 and tabs['width']<100 and tabs['height']>=340, tabs
    expect(pg.locator('.dos .col-lado')).to_have_count(1)
    pg.screenshot(path=OUT+'/H-tareas.png')
    for tab in ['habitos','calendario','proyectos','resumen']:
        pg.click('.tab[data-tab='+tab+']'); pg.wait_for_timeout(250); pg.screenshot(path=OUT+'/H-'+tab+'.png')
    pg.click('.tab[data-tab=proyectos]'); pg.click('[data-pabrir]'); pg.wait_for_timeout(250)
    expect(pg.locator('.col-proy .phead h2')).to_have_text('Nave nueva'); expect(pg.locator('.volver')).to_have_count(0)
    pg.screenshot(path=OUT+'/H-proyecto.png')
    # Ficha: panel a la derecha
    pg.click('.tab[data-tab=tareas]'); pg.click('#fab'); pg.wait_for_timeout(300)
    sh=pg.locator('.sheet').bounding_box(); assert sh['x']>200 and sh['height']>=355, sh
    pg.screenshot(path=OUT+'/H-ficha.png'); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    # Volver a vertical: vuelve la vista de móvil
    pg.set_viewport_size({'width':360,'height':780}); pg.wait_for_timeout(400)
    tabs=pg.locator('.tabs').bounding_box(); assert tabs['y']>600, tabs
    expect(pg.locator('.dos')).to_have_count(0)
    # Proyecto abierto en vertical: muestra «‹ Proyectos»
    pg.click('.tab[data-tab=proyectos]'); pg.wait_for_timeout(200); expect(pg.locator('.volver')).to_have_count(1)
    # Móvil más estrecho en horizontal (740×360) y tablet en vertical (800×1280): la tablet sigue con su vista
    pg.set_viewport_size({'width':740,'height':360}); pg.wait_for_timeout(300); expect(pg.locator('.volver')).to_have_count(0)
    pg.set_viewport_size({'width':800,'height':1280}); pg.wait_for_timeout(300); expect(pg.locator('.volver')).to_have_count(1)
    tabs=pg.locator('.tabs').bounding_box(); assert tabs['width']>200, tabs  # tablet vertical: columna de pestañas normal
    print('errores:', errs); assert not errs
    print('OK horizontal')
