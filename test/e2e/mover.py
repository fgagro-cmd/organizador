# Mover a: pulsación larga, clic derecho, «Mover…» en Atrasadas y Deshacer
import os
from playwright.sync_api import sync_playwright, expect
OUT=os.environ.get('OUT', 'capturas'); os.makedirs(OUT, exist_ok=True)
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'], executable_path=os.environ.get('CHROME') or None)
    ctx=b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, locale='es-ES', timezone_id='Europe/Madrid', has_touch=True)
    pg=ctx.new_page()
    pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(400)
    def alta(tit, fecha, hora=None):
        pg.click('#fab'); pg.fill('#fTit', tit); pg.click('#fCuando [data-v="elegir"]'); pg.fill('#fFecha', fecha); pg.dispatch_event('#fFecha','change')
        if hora: pg.fill('#fHora', hora); pg.dispatch_event('#fHora','change')
        pg.click('#fGuardar'); pg.wait_for_timeout(250)
    def ver(tit):
        pg.locator('.row', has_text=tit).locator('.name').click(); pg.wait_for_timeout(150)
        r=(pg.locator('#fFecha').input_value() or None, pg.locator('#fHora').input_value() or None)
        pg.keyboard.press('Escape'); pg.wait_for_timeout(100); return r
    hoy=pg.evaluate('hoyIso()'); ayer=pg.evaluate('sumarDias(hoyIso(),-1)'); hace3=pg.evaluate('sumarDias(hoyIso(),-3)')
    alta('Atrasada uno', ayer, '09:30'); alta('Atrasada dos', hace3); alta('Para hoy', hoy)
    # Pulsación larga en una fila → hoja «Mover tarea»; el toque no abre la tarea ni la completa
    fila=pg.locator('.row', has_text='Para hoy'); box=fila.locator('.name').bounding_box()
    pg.mouse.move(box['x']+20, box['y']+8); pg.mouse.down(); pg.wait_for_timeout(700); pg.mouse.up(); pg.wait_for_timeout(200)
    expect(pg.locator('#mvTit')).to_have_text('Mover tarea'); expect(pg.locator('#fTit')).to_have_count(0)
    expect(pg.locator('.mv-ops [data-mv=hoy]')).to_have_count(0)  # ya es de hoy
    pg.screenshot(path=OUT+'/mover-una.png')
    pg.click('.mv-ops [data-mv=manana]'); pg.wait_for_timeout(300)
    expect(pg.locator('#toast')).to_contain_text('Movida a mañana')
    manana=pg.evaluate('sumarDias(hoyIso(),1)')
    assert ver('Para hoy')[0]==manana
    # Deshacer
    pg.click('#toast button'); pg.wait_for_timeout(300)
    assert ver('Para hoy')[0]==hoy
    # Mover todas las atrasadas: botón en el encabezado
    expect(pg.locator('[data-movertodas]')).to_be_visible(); pg.screenshot(path=OUT+'/mover-cabecera.png')
    pg.click('[data-movertodas]'); expect(pg.locator('#mvTit')).to_have_text('Mover 2 tareas')
    pg.screenshot(path=OUT+'/mover-todas.png')
    pg.click('.mv-ops [data-mv=hoy]'); pg.wait_for_timeout(300)
    expect(pg.locator('#toast')).to_contain_text('2 tareas movidas a hoy')
    expect(pg.locator('.day.late')).to_have_count(0)
    t1=ver('Atrasada uno'); assert t1==(hoy,'09:30'), t1
    pg.click('#toast button'); pg.wait_for_timeout(300); expect(pg.locator('.day.late')).to_have_count(1)
    # Clic derecho (PC) + elegir día
    pg.locator('.row', has_text='Atrasada dos').click(button='right'); expect(pg.locator('#mvTit')).to_be_visible()
    d=pg.evaluate('sumarDias(hoyIso(),9)'); pg.fill('#mvFecha', d); pg.click('#mvOk'); pg.wait_for_timeout(300)
    assert ver('Atrasada dos')[0]==d
    # Sin fecha
    pg.locator('.row', has_text='Atrasada uno').click(button='right'); pg.click('.mv-ops [data-mv=sin]'); pg.wait_for_timeout(300)
    t1=ver('Atrasada uno'); assert t1==(None,None), t1
    # Un toque normal sigue abriendo la tarea
    pg.wait_for_timeout(1100); pg.screenshot(path=OUT+'/antes-toque.png'); pg.locator('.row', has_text='Para hoy').locator('.name').click(); pg.wait_for_timeout(150); expect(pg.locator('#fTit')).to_have_value('Para hoy'); pg.keyboard.press('Escape')
    # PC ancho
    pg.set_viewport_size({'width':1280,'height':800}); pg.wait_for_timeout(300)
    pg.locator('.col-lista .row', has_text='Para hoy').click(button='right'); pg.wait_for_timeout(300); expect(pg.locator('#mvTit')).to_be_visible(); pg.screenshot(path=OUT+'/mover-pc.png'); pg.keyboard.press('Escape'); pg.locator('.col-lado .row', has_text='Para hoy').click(button='right'); expect(pg.locator('#mvTit')).to_be_visible()
    pg.keyboard.press('Escape')
    print('errores:', errs); assert not errs
    print('OK mover')
