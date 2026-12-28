# 0.7.0: pestaña Notas (crear, fijar, filtrar, editar, borrar, pasar a tarea, buscar) y copia entre aparatos
import os, sys, json
sys.path.insert(0, os.path.dirname(__file__))
from hoja_falsa import HojaFalsa
from playwright.sync_api import sync_playwright, expect
OUT=os.environ.get('OUT', 'capturas'); os.makedirs(OUT, exist_ok=True)
URL='https://script.google.com/macros/s/PRUEBA/exec'
hoja=HojaFalsa(); errs=[]
def aparato(b, w, h, **k):
    ctx=b.new_context(viewport={'width':w,'height':h}, device_scale_factor=2 if w<800 else 1, locale='es-ES', timezone_id='Europe/Madrid', **k)
    ctx.route(URL, hoja.manejar); pg=ctx.new_page()
    pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(400); return ctx, pg
def conectar(pg):
    pg.click('[data-tab=tareas]'); pg.click('#btnAjustes'); pg.fill('#ajUrl',URL); pg.fill('#ajClave','clave-de-prueba'); pg.click('#ajProbar'); pg.wait_for_timeout(1200); pg.keyboard.press('Escape')
def juntar(pg): pg.click('[data-tab=tareas]'); pg.click('#btnAjustes'); pg.click('#ajCopiar'); pg.wait_for_timeout(1200); pg.keyboard.press('Escape'); pg.click('[data-tab=notas]')
def nota(pg, texto, cat=None, fijar=False):
    pg.click('#fab'); pg.fill('#noTxt', texto)
    if cat: pg.click('#noCat [data-v=%s]'%cat)
    if fijar: pg.click('#noFij')
    pg.click('#noGuardar'); pg.wait_for_timeout(250)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'], executable_path=os.environ.get('CHROME') or None)
    cm, pg = aparato(b, 360, 780, has_touch=True, is_mobile=True)
    pg.click('[data-tab=notas]'); expect(pg.locator('.empty')).to_contain_text('Aún no hay notas')
    # Las seis pestañas caben sin cortarse ni desbordar en 360 px
    assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('.tab')].every((t)=>t.scrollWidth<=t.clientWidth+1)")
    # Vacía: no deja
    pg.click('#fab'); pg.click('#noGuardar'); expect(pg.locator('#noMsg')).to_have_text('Escribe el título o el apunte'); pg.keyboard.press('Escape')
    nota(pg, 'El agua de la comunidad no entra los jueves', 'fincas', True)
    nota(pg, 'Servalesa cierra del 24 al 6\nPedir antes lo de enero', 'ventas')
    nota(pg, 'Mirar <b>bien</b> los plazos & fechas')
    fila=lambda t: pg.locator('#view .nota', has_text=t)
    expect(pg.locator('#view .nota')).to_have_count(3); expect(pg.locator('#view .nota').first).to_contain_text('El agua'); expect(fila('<b>bien</b>')).to_have_count(1)
    expect(pg.locator('#top strong')).to_have_text('3'); pg.wait_for_timeout(2600); pg.screenshot(path=OUT+'/notas-movil.png')
    # Título (0.7.3): añadirlo a una nota que no tenía, solo título, Intro pasa al apunte, buscar, semana y pasar a tarea
    assert pg.locator('#view .ntitulo').count()==0
    fila('El agua').locator('.ntxt').click(); pg.fill('#noTitulo','Riego <comunidad>'); pg.press('#noTitulo','Enter'); assert pg.evaluate("document.activeElement.id")=='noTxt'; pg.wait_for_timeout(200); pg.screenshot(path=OUT+'/nota-titulo-ficha.png'); pg.click('#noGuardar'); pg.wait_for_timeout(250)
    expect(fila('El agua').locator('.ntitulo')).to_have_text('Riego <comunidad>'); expect(fila('El agua').locator('.ntexto')).to_contain_text('no entra los jueves')
    pg.click('#fab'); pg.fill('#noTitulo','Solo título'); pg.click('#noGuardar'); pg.wait_for_timeout(250); expect(fila('Solo título').locator('.ntexto')).to_have_count(0)
    pg.wait_for_timeout(2600); pg.screenshot(path=OUT+'/notas-titulo.png')
    pg.click('#btnBuscar'); pg.fill('#buQ','comunidad riego'); expect(pg.locator('#buRes .nota')).to_have_count(1); pg.keyboard.press('Escape')
    pg.click('[data-tab=calendario]'); pg.click('[data-vista=semana]'); pg.wait_for_timeout(200); expect(pg.locator('.objs li strong')).to_have_text('Riego <comunidad>'); pg.screenshot(path=OUT+'/semana-titulo.png'); pg.click('[data-tab=notas]')
    fila('El agua').locator('.ntxt').click(); pg.click('#noTarea'); pg.wait_for_timeout(250); expect(pg.locator('#fTit')).to_have_value('Riego <comunidad>'); expect(pg.locator('#fNotas')).to_have_value('El agua de la comunidad no entra los jueves'); pg.keyboard.press('Escape')
    fila('Solo título').locator('.ntxt').click(); pg.click('#noBorrar'); pg.click('#noBorrar'); pg.wait_for_timeout(250); expect(pg.locator('#view .nota')).to_have_count(3)
    # Filtro y fijar
    pg.click('[data-nfiltro=ventas]'); expect(pg.locator('#view .nota')).to_have_count(1); pg.click('[data-nfiltro=""]')
    fila('plazos').locator('.npin').click(); pg.wait_for_timeout(150); expect(pg.locator('#view .nota').first).to_contain_text('plazos'); fila('plazos').locator('.npin').click(); pg.wait_for_timeout(150)
    # Editar; borrar con deshacer
    fila('El agua').locator('.ntxt').click(); pg.wait_for_timeout(250); pg.screenshot(path=OUT+'/nota-ficha.png'); pg.fill('#noTxt','El agua de la comunidad no entra los viernes'); pg.click('#noGuardar'); pg.wait_for_timeout(250); expect(fila('viernes')).to_have_count(1)
    fila('plazos').locator('.ntxt').click(); pg.click('#noBorrar'); pg.click('#noBorrar'); pg.wait_for_timeout(250); expect(pg.locator('#view .nota')).to_have_count(2)
    pg.click('#toast button'); pg.wait_for_timeout(250); expect(pg.locator('#view .nota')).to_have_count(3)
    # Pasar a tarea: cerrar sin guardar no pierde la nota; guardar la convierte; deshacer la devuelve
    fila('Servalesa').locator('.ntxt').click(); pg.click('#noTarea'); pg.wait_for_timeout(250)
    expect(pg.locator('#fTit')).to_have_value('Servalesa cierra del 24 al 6'); expect(pg.locator('#fNotas')).to_have_value('Pedir antes lo de enero'); expect(pg.locator('#fCat [data-v=ventas]')).to_have_attribute('aria-pressed','true')
    pg.keyboard.press('Escape'); expect(fila('Servalesa')).to_have_count(1)
    for deshacer in (True, False):
        fila('Servalesa').locator('.ntxt').click(); pg.click('#noTarea'); pg.wait_for_timeout(200); pg.click('#fCuando [data-v=hoy]'); pg.click('#fGuardar'); pg.wait_for_timeout(300)
        expect(fila('Servalesa')).to_have_count(0)
        if deshacer: pg.click('#toast button'); pg.wait_for_timeout(300); expect(fila('Servalesa')).to_have_count(1)
    pg.click('[data-tab=tareas]'); expect(pg.locator('#view .row', has_text='Servalesa')).to_have_count(1)
    # Buscar (sin tildes) encuentra notas y las abre
    pg.click('#btnBuscar'); pg.fill('#buQ','viernes'); expect(pg.locator('#buRes .nota')).to_have_count(1); pg.locator('#buRes .ntxt').click(); expect(pg.locator('#noTit')).to_have_text('Nota'); pg.keyboard.press('Escape')
    # Recargar las conserva
    pg.reload(); pg.wait_for_timeout(400); pg.click('[data-tab=notas]'); expect(pg.locator('#view .nota')).to_have_count(2)
    # Otro aparato las recibe; borrar allí llega al móvil
    conectar(pg); assert len(hoja.estado()['notas'])==2; assert 'Riego <comunidad>' in [n.get('titulo') for n in hoja.estado()['notas']]
    cp, pc = aparato(b, 1440, 900); conectar(pc); pc.keyboard.press('5'); expect(pc.locator('#view .nota')).to_have_count(2)
    pc.keyboard.press('n'); pc.keyboard.type('Desde el PC'); pc.click('#noGuardar'); pc.wait_for_timeout(250)
    pc.locator('#view .nota', has_text='plazos').locator('.ntxt').click(); pc.click('#noBorrar'); pc.click('#noBorrar'); pc.wait_for_timeout(300); pc.screenshot(path=OUT+'/notas-pc.png'); juntar(pc)
    juntar(pg); expect(fila('Desde el PC')).to_have_count(1); expect(fila('plazos')).to_have_count(0)
    # Un aparato antiguo sube una copia sin notas: no se pierden y vuelven a la hoja; tampoco al «volver a la copia»
    e=hoja.estado(); e.pop('notas'); hoja.copia=json.dumps(e); hoja.rev+=1
    pg.click('[data-tab=tareas]'); pg.click('#btnAjustes'); pg.click('#ajRestaurar'); pg.click('#ajRestaurar'); pg.wait_for_timeout(600); pg.click('[data-tab=notas]'); expect(pg.locator('#view .nota')).to_have_count(2)
    juntar(pg); assert len(hoja.estado()['notas'])==2
    # Móvil en horizontal
    pg.set_viewport_size({'width':780,'height':360}); pg.wait_for_timeout(300); pg.screenshot(path=OUT+'/notas-horizontal.png')
    u=pg.locator('.tab[data-tab=resumen]').bounding_box(); assert u['y']+u['height']<=360, u
    print('errores:', errs); assert not errs
    print('OK notas')
