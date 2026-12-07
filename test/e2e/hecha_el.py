# 0.6.2: cambiar el día en que se hizo una tarea marcada tarde («Hecha el» en su ficha)
import os
from playwright.sync_api import sync_playwright, expect
OUT=os.environ.get('OUT', 'capturas'); os.makedirs(OUT, exist_ok=True)
errs=[]
LEER="""() => new Promise((ok) => { const r = indexedDB.open('organizador'); r.onsuccess = () => { const q = r.result.transaction('tareas').objectStore('tareas').getAll(); q.onsuccess = () => ok(q.result); }; })"""
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'], executable_path=os.environ.get('CHROME') or None)
    ctx=b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, locale='es-ES', timezone_id='Europe/Madrid', has_touch=True)
    pg=ctx.new_page()
    pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(400)
    hoy=pg.evaluate('hoyIso()'); ayer=pg.evaluate('sumarDias(hoyIso(),-1)'); manana=pg.evaluate('sumarDias(hoyIso(),1)')
    pg.click('#fab'); pg.fill('#fTit', 'Hecha ayer'); pg.click('#fCuando [data-v="elegir"]'); pg.fill('#fFecha', ayer); pg.dispatch_event('#fFecha','change'); pg.click('#fGuardar'); pg.wait_for_timeout(250)
    # Una pendiente no enseña «Hecha el»
    pg.locator('.row', has_text='Hecha ayer').locator('.name').click(); pg.wait_for_timeout(150); expect(pg.locator('#fHecha')).to_have_count(0); pg.keyboard.press('Escape'); pg.wait_for_timeout(150)
    # Se marca hoy → cuenta hoy
    pg.locator('.row', has_text='Hecha ayer').locator('[data-acc=check]').click(); pg.wait_for_timeout(1300)
    t=[x for x in pg.evaluate(LEER) if x['titulo']=='Hecha ayer'][0]; assert t['hecha']==hoy, t
    # Ficha: «Hecha el» con hoy y tope hoy
    pg.locator('.row', has_text='Hecha ayer').locator('.name').click(); pg.wait_for_timeout(150)
    expect(pg.locator('#fHecha')).to_have_value(hoy); assert pg.get_attribute('#fHecha','max')==hoy
    pg.screenshot(path=OUT+'/hecha-el.png')
    # Un día futuro no se acepta
    pg.fill('#fHecha', manana); pg.click('#fGuardar'); pg.wait_for_timeout(300)
    t=[x for x in pg.evaluate(LEER) if x['titulo']=='Hecha ayer'][0]; assert t['hecha']==hoy, t
    # Cambiar a ayer
    pg.locator('.row', has_text='Hecha ayer').locator('.name').click(); pg.wait_for_timeout(150)
    pg.fill('#fHecha', ayer); pg.click('#fGuardar'); pg.wait_for_timeout(300)
    t=[x for x in pg.evaluate(LEER) if x['titulo']=='Hecha ayer'][0]
    assert t['hecha']==ayer and t['estado']=='hecha' and t['fecha']==ayer, t
    expect(pg.locator('.row', has_text='Hecha ayer')).to_have_count(0)  # ya no está en «Hechas hoy»
    print('errores:', errs); assert not errs
    print('OK hecha el')
