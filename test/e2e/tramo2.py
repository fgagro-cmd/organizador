import os
from playwright.sync_api import sync_playwright, expect
OUT=os.environ.get('OUT', 'capturas'); os.makedirs(OUT, exist_ok=True)
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, locale='es-ES', timezone_id='Europe/Madrid')
    pg=ctx.new_page()
    pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(400)
    hoy=pg.evaluate("hoyIso()")
    # Tarea repetitiva semanal con aviso, subtareas y notas
    pg.click('#fab'); pg.fill('#fTit','Revisar programadores de riego'); pg.click('#fCat [data-v=fincas]')
    pg.click('#fCuando [data-v=hoy]'); pg.fill('#fHora','08:30'); pg.dispatch_event('#fHora','change')
    pg.click('#fMas > summary')
    pg.click('#fAviso [data-v="30"]')
    pg.click('#fRep [data-v=semana]'); pg.click('#fRepDias [data-d="4"]')  # + jueves
    pg.fill('#fSubNueva','Cabezal'); pg.keyboard.press('Enter'); pg.fill('#fSubNueva','Sector 3'); pg.click('#fSubAdd')
    pg.click('#fSubs [data-i="0"] [data-sacc=check]')
    pg.fill('#fNotas','Mirar presión 1,5 bar')
    expect(pg.locator('#fRepHint')).to_contain_text('cada semana')
    pg.screenshot(path=OUT+'/S03-detalle.png', full_page=True)
    pg.click('#fGuardar'); pg.wait_for_timeout(300)
    fila=pg.locator('.row', has_text='Revisar programadores')
    expect(fila).to_contain_text('🔔'); expect(fila).to_contain_text('1/2'); expect(fila).to_contain_text('🔁')
    # Completar -> aparece la siguiente; deshacer la borra
    fila.locator('[data-acc=check]').click(); pg.wait_for_timeout(300)
    expect(pg.locator('#toast')).to_contain_text('la siguiente')
    expect(pg.locator('.row', has_text='Revisar programadores')).to_have_count(2)
    sig=pg.locator('.row:not(.done)', has_text='Revisar programadores'); expect(sig).to_contain_text('0/2')
    pg.click('#toast button'); pg.wait_for_timeout(300)
    expect(pg.locator('.row', has_text='Revisar programadores')).to_have_count(1)
    expect(pg.locator('.row.done')).to_have_count(0)
    # Mensual el 31 sin hora -> aviso víspera
    pg.click('#fab'); pg.fill('#fTit','Pagar seguro del tractor'); pg.click('#fCat [data-v=servicios]'); pg.click('#fCuando [data-v=elegir]')
    pg.fill('#fFecha','2026-12-31'); pg.dispatch_event('#fFecha','change'); pg.click('#fMas > summary')
    expect(pg.locator('#fAviso [data-v="960"]')).to_be_visible(); pg.click('#fAviso [data-v="960"]')
    pg.click('#fRep [data-v=mes]'); expect(pg.locator('#fRepHint')).to_contain_text('día 31')
    pg.click('#fGuardar'); pg.wait_for_timeout(300)
    # Categorías: renombrar Ocio, ocultar Proyectos, crear nueva, nombre duplicado
    pg.click('#btnCats'); expect(pg.locator('.cat-ed')).to_have_count(8)
    expect(pg.locator('.cat-ed[data-i="0"] [data-cacc=borrar]')).to_have_count(0)  # Fincas protegida
    pg.locator('.cat-ed', has=pg.locator('input[value="Ocio"]')).locator('.cat-nom').fill('Ocio y familia')
    pg.locator('.cat-ed', has=pg.locator('input[value="Proyectos"]')).locator('[data-cacc=ocultar]').click()
    pg.click('#catAdd'); pg.keyboard.type('Formación')
    pg.screenshot(path=OUT+'/S06-categorias.png', full_page=True)
    pg.click('#catGuardar'); pg.wait_for_timeout(300)
    expect(pg.locator('[data-filtro]', has_text='Ocio y familia')).to_have_count(1)
    expect(pg.locator('[data-filtro=proyectos]')).to_have_count(0)
    expect(pg.locator('[data-filtro]', has_text='Formación')).to_have_count(1)
    pg.click('#btnCats'); pg.click('#catAdd'); pg.keyboard.type('Casa'); pg.click('#catGuardar'); expect(pg.locator('#toast')).to_contain_text('mismo nombre')
    pg.keyboard.press('Escape')
    # Borrar categoría nueva -> tareas pasan a Personal
    pg.click('#fab'); pg.fill('#fTit','Curso de drones'); pg.click('#fCat button:has-text("Formación")'); pg.click('#fGuardar'); pg.wait_for_timeout(300)
    pg.click('#btnCats'); b2=pg.locator('.cat-ed', has=pg.locator('input[value="Formación"]')).locator('[data-cacc=borrar]'); b2.click(); b2.click(); pg.click('#catGuardar'); pg.wait_for_timeout(300)
    expect(pg.locator('.row', has_text='Curso de drones')).to_contain_text('Personal')
    # Calendario
    pg.click('[data-tab=calendario]'); pg.wait_for_timeout(200)
    expect(pg.locator('#fab')).to_contain_text('Tarea el')
    expect(pg.locator('.cal-grid button[aria-pressed=true]')).to_have_count(1)
    pg.screenshot(path=OUT+'/S07-mes.png', full_page=True)
    pg.click('[data-mes="1"]'); expect(pg.locator('.cal-head span')).to_contain_text('diciembre') if hoy[5:7]=='11' else None
    pg.click('[data-dia="2026-12-31"]'); expect(pg.locator('.list .row', has_text='Pagar seguro')).to_have_count(1)
    pg.click('[data-dia="2026-12-03"]'); pg.click('#fab'); expect(pg.locator('#fFecha')).to_have_value('2026-12-03')
    pg.fill('#fTit','Visita a la cooperativa'); pg.click('#fGuardar'); pg.wait_for_timeout(300)
    expect(pg.locator('.list .row', has_text='Visita a la cooperativa')).to_have_count(1)
    pg.click('[data-vista=semana]'); pg.wait_for_timeout(200); pg.screenshot(path=OUT+'/S07-semana.png', full_page=True)
    pg.click('[data-semana="1"]'); pg.click('#btnHoy'); 
    # Recarga y migración intacta
    pg.reload(); pg.wait_for_timeout(500)
    expect(pg.locator('[data-filtro]', has_text='Ocio y familia')).to_have_count(1)
    pg.screenshot(path=OUT+'/S01-tramo2.png', full_page=True)
    pg.emulate_media(color_scheme='dark'); pg.click('[data-tab=calendario]'); pg.wait_for_timeout(200); pg.screenshot(path=OUT+'/S07-oscuro.png')
    print('errores consola:', errs)
    b.close()
