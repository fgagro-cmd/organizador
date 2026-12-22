import sys, os
from playwright.sync_api import sync_playwright, expect
OUT=os.environ.get('OUT', 'capturas'); os.makedirs(OUT, exist_ok=True)
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, locale='es-ES', timezone_id='Europe/Madrid')
    pg=ctx.new_page()
    pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(400)
    expect(pg.locator('.empty')).to_contain_text('Aún no hay tareas'); pg.screenshot(path=OUT+'/S01-vacia.png')
    # Validación
    pg.click('#fab'); expect(pg.locator('#fTit')).to_be_focused()
    pg.click('#fGuardar'); expect(pg.locator('#fTitMsg')).to_have_text('Escribe la tarea')
    pg.screenshot(path=OUT+'/S02-error.png')
    # Alta con Enter, sin fecha
    pg.fill('#fTit','Llamar al de los goteros'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    expect(pg.locator('.row')).to_have_count(1)
    # Alta completa: Casa, Mañana, Alta
    def alta(tit, cat, cuando, prio=None, hora=None):
        pg.click('#fab'); pg.fill('#fTit', tit)
        pg.click('#fCat [data-v="%s"]'%cat); pg.click('#fCuando [data-v="%s"]'%cuando)
        if hora: pg.fill('#fHora', hora); pg.dispatch_event('#fHora','change')
        if prio: pg.click('#fPrio [data-v="%s"]'%prio)
        pg.click('#fGuardar'); pg.wait_for_timeout(250)
    alta('Bajar la basura y reciclaje','casa','manana','Baja')
    alta('Revisar goteros de la finca','fincas','hoy','Alta','09:00')
    alta('Pedido de abono al proveedor','ventas','finde')
    alta('Mirar presupuesto del tejado del almacén, que se cuela agua por la esquina norte','proyectos','semana')
    # Atrasada: editar fecha a ayer
    alta('Cobrar a un cliente','ventas','hoy','Alta')
    pg.click('text=Cobrar a un cliente'); pg.click('#fCuando [data-v="elegir"]'); pg.fill('#fFecha','2026-11-27'); pg.dispatch_event('#fFecha','change'); pg.click('#fGuardar'); pg.wait_for_timeout(250)
    expect(pg.locator('.day.late')).to_contain_text('Atrasadas')
    # Completar y deshacer
    fila=pg.locator('.row', has_text='Revisar goteros'); fila.locator('[data-acc=check]').click(); pg.wait_for_timeout(200)
    expect(pg.locator('#toast')).to_contain_text('Hecha')
    pg.screenshot(path=OUT+'/S01-con-tareas-toast.png', full_page=True)
    pg.click('#toast button'); pg.wait_for_timeout(250)
    expect(pg.locator('.row.done')).to_have_count(0)
    fila.locator('[data-acc=check]').click(); pg.wait_for_timeout(5600)
    expect(pg.locator('.row.done')).to_have_count(1)
    # Destacar
    pg.locator('.row', has_text='Pedido de abono').locator('[data-acc=star]').click(); pg.wait_for_timeout(150)
    expect(pg.locator('.row', has_text='Pedido de abono').locator('[data-acc=star]')).to_have_attribute('aria-pressed','true')
    pg.screenshot(path=OUT+'/S01-lista.png', full_page=True)
    # Filtro
    pg.click('[data-filtro=casa]'); expect(pg.locator('.row')).to_have_count(1)
    pg.click('[data-filtro=hoy]'); n_hoy=pg.locator('.row').count()
    pg.click('[data-filtro=ocio]'); expect(pg.locator('.empty')).to_contain_text('Nada pendiente en Ocio')
    pg.screenshot(path=OUT+'/S01-filtro-vacio.png')
    pg.click('[data-filtro=todas]')
    # Borrar en dos toques + deshacer
    pg.click('text=Llamar al de los goteros'); pg.click('#fBorrar'); expect(pg.locator('#fBorrar')).to_have_text('Toca otra vez para borrar')
    pg.screenshot(path=OUT+'/S03-editar-borrar.png')
    pg.click('#fBorrar'); pg.wait_for_timeout(250); expect(pg.locator('.row', has_text='Llamar al de los goteros')).to_have_count(0)
    pg.click('#toast button'); pg.wait_for_timeout(250); expect(pg.locator('.row', has_text='Llamar al de los goteros')).to_have_count(1)
    # Horizonte: una tarea dentro de 2 meses no sale con «15 días»; «Ver» y «Todo» la enseñan
    expect(pg.locator('.horiz [aria-pressed=true]')).to_have_text('15 días'); assert pg.locator('.horiz').bounding_box()['height'] < 50, 'el selector no cabe en una línea'
    pg.click('#fab'); pg.fill('#fTit','Renovar seguro de la nave'); pg.click('#fCuando [data-v="elegir"]')
    lejos=pg.evaluate("sumarDias(hoyIso(), 60)"); pg.fill('#fFecha', lejos); pg.dispatch_event('#fFecha','change'); pg.click('#fGuardar'); pg.wait_for_timeout(250)
    expect(pg.locator('.row', has_text='Renovar seguro')).to_have_count(0)
    expect(pg.locator('.lejos')).to_contain_text('+ 1 tarea a partir del')
    pg.click('.lejos'); expect(pg.locator('.row', has_text='Renovar seguro')).to_have_count(1)
    pg.click('.lejos'); expect(pg.locator('.row', has_text='Renovar seguro')).to_have_count(0)
    pg.click('[data-horiz="0"]'); expect(pg.locator('.row', has_text='Renovar seguro')).to_have_count(1); expect(pg.locator('.lejos')).to_have_count(0)
    pg.click('[data-horiz="7"]'); pg.wait_for_timeout(400); pg.reload(); pg.wait_for_timeout(400)
    expect(pg.locator('.horiz [aria-pressed=true]')).to_have_text('7 días')   # se recuerda en el aparato
    pg.screenshot(path=OUT+'/S01-horizonte.png', full_page=True)
    pg.click('[data-horiz="15"]')
    # Esc cierra hoja
    pg.click('#fab'); pg.keyboard.press('Escape'); expect(pg.locator('.sheet')).to_have_count(0)
    # Persistencia
    pg.reload(); pg.wait_for_timeout(400); total=pg.locator('.row').count()
    # Pestañas stub
    pg.click('[data-tab=habitos]'); expect(pg.locator('.empty')).to_contain_text('Aún no hay hábitos'); expect(pg.locator('#fab')).to_contain_text('Hábito')
    pg.click('[data-tab=resumen]'); expect(pg.locator('.goal')).to_be_visible(); expect(pg.locator('#fab')).to_be_hidden()
    pg.click('[data-tab=tareas]')
    # Teclado: tab hasta el primer check y Enter
    # Escritorio y oscuro
    pg.set_viewport_size({'width':1440,'height':900}); pg.wait_for_timeout(200); pg.screenshot(path=OUT+'/S01-1440.png')
    ctx2=b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, color_scheme='dark', locale='es-ES', timezone_id='Europe/Madrid')
    # misma base de datos? contexto nuevo = vacío; usamos el mismo contexto con emulate
    pg.set_viewport_size({'width':390,'height':844}); pg.emulate_media(color_scheme='dark'); pg.wait_for_timeout(200)
    pg.screenshot(path=OUT+'/S01-oscuro.png', full_page=True)
    pg.emulate_media(color_scheme='light'); pg.click('#fab'); pg.fill('#fTit','Pedido de abono al proveedor'); pg.click('#fCuando [data-v="elegir"]'); pg.wait_for_timeout(200)
    pg.screenshot(path=OUT+'/S02-nueva.png')
    print('filas tras recargar:', total, '· filtro hoy:', n_hoy)
    print('errores consola:', errs)
    b.close()
