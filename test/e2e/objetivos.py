# 0.7.1: las notas fijadas salen como «Objetivos de la semana» en Calendario › Semana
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
    pg.click('#fab'); pg.fill('#fTit','Revisar goteros'); pg.click('#fCuando [data-v=hoy]'); pg.click('#fGuardar'); pg.wait_for_timeout(250)
    semana=lambda: (pg.click('[data-tab=calendario]'), pg.click('[data-vista=semana]'))
    lis=pg.locator('.objs li')
    # Sin fijadas: solo el botón; crea una nota ya fijada
    semana(); expect(pg.locator('.objs')).to_have_count(0)
    pg.click('[data-objnuevo]'); expect(pg.locator('#noTit')).to_have_text('Nuevo objetivo'); expect(pg.locator('#noFij')).to_have_attribute('aria-pressed','true')
    pg.fill('#noTxt','Cerrar los planes de enero'); pg.click('#noCat [data-v=asesor]'); pg.click('#noGuardar'); pg.wait_for_timeout(250); expect(lis).to_have_count(1)
    pg.click('[data-objnuevo]'); pg.fill('#noTxt','No meter visitas el jueves por la tarde: está el técnico de las placas y hay que estar en la nave hasta que termine'); pg.click('#noGuardar'); pg.wait_for_timeout(250); expect(lis).to_have_count(2)
    # Una nota sin fijar no sale; al fijarla en Notas, sí
    pg.click('[data-tab=notas]'); expect(pg.locator('#view .nota')).to_have_count(2); pg.click('#fab'); expect(pg.locator('#noFij')).to_have_attribute('aria-pressed','false'); pg.fill('#noTxt','Suelta'); pg.click('#noGuardar'); pg.wait_for_timeout(250)
    semana(); expect(lis).to_have_count(2); pg.wait_for_timeout(2700); pg.screenshot(path=OUT+'/objetivos.png')
    pg.click('[data-tab=notas]'); pg.locator('#view .nota', has_text='Suelta').locator('.npin').click(); pg.wait_for_timeout(200); semana(); expect(lis).to_have_count(3)
    # Tocar abre la nota; al quitarle la marca desaparece de la semana y sigue en Notas
    lis.filter(has_text='Suelta').locator('button').click(); expect(pg.locator('#noTit')).to_have_text('Nota'); pg.click('#noFij'); pg.click('#noGuardar'); pg.wait_for_timeout(250); expect(lis).to_have_count(2)
    # Semana siguiente sí, semana pasada no, Mes no
    pg.click('[data-semana="1"]'); expect(lis).to_have_count(2); pg.click('[data-semana="-1"]'); pg.click('[data-semana="-1"]'); expect(pg.locator('.objs, .obj-vacio')).to_have_count(0); pg.click('#btnHoy')
    pg.click('[data-vista=mes]'); expect(pg.locator('.objs')).to_have_count(0); pg.click('[data-vista=semana]')
    # Plegar se recuerda al recargar
    pg.click('[data-objplegar]'); expect(lis).to_have_count(0); expect(pg.locator('.objs')).to_contain_text('· 2'); pg.wait_for_timeout(150)
    pg.reload(); pg.wait_for_timeout(400); semana(); expect(lis).to_have_count(0); pg.click('[data-objplegar]'); expect(lis).to_have_count(2)
    pg.set_viewport_size({'width':1280,'height':800}); pg.wait_for_timeout(250); pg.screenshot(path=OUT+'/objetivos-pc.png')
    print('errores:', errs); assert not errs
    print('OK objetivos')
