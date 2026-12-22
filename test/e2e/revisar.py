# 0.7.2: una IA escribe en la copia de la hoja. Lo mal escrito se arregla, se ve y vuelve arreglado; lo bien escrito pone al día pestañas y Calendar.
import os, sys, json
sys.path.insert(0, os.path.dirname(__file__))
from hoja_falsa import HojaFalsa
from playwright.sync_api import sync_playwright, expect
OUT=os.environ.get('OUT', 'capturas'); os.makedirs(OUT, exist_ok=True)
URL='https://script.google.com/macros/s/PRUEBA/exec'
errs=[]
def abrir(b, hoja, w=390, h=844):
    ctx=b.new_context(viewport={'width':w,'height':h}, locale='es-ES', timezone_id='Europe/Madrid', service_workers='block'); ctx.route(URL, hoja.manejar); pg=ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto('http://localhost:8765/'); pg.wait_for_timeout(400)
    pg.click('#btnAjustes'); pg.fill('#ajUrl',URL); pg.fill('#ajClave','clave-de-prueba'); pg.click('#ajProbar'); pg.wait_for_timeout(1200); pg.keyboard.press('Escape'); return pg
def ia(hoja, *tareas, **otros):
    e=hoja.estado(); e['tareas']+=list(tareas); e.update(otros); hoja.copia=json.dumps(e, ensure_ascii=False); hoja.rev+=1; return len(hoja.subidas)
def recarga(pg): pg.reload(); pg.wait_for_timeout(1700)
def nueva(pg, t): pg.click('#fab'); pg.fill('#fTit', t); pg.click('#fCuando [data-v=hoy]'); pg.click('#fGuardar'); pg.wait_for_timeout(3600)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'], executable_path=os.environ.get('CHROME') or None)
    hoja=HojaFalsa(); pg=abrir(b, hoja); nueva(pg, 'Mía del móvil')
    fila=lambda t, q=None: (q or pg).locator('#view .row', has_text=t)
    man=pg.evaluate("sumarDias(hoyIso(),1)"); y,m,d=man.split('-'); ah=pg.evaluate("new Date().toISOString()")
    # 1) Bien escrita: entra y, sin tocar nada, llega a la pestaña y a Calendar
    n=ia(hoja, dict(id='ta-ia-1',titulo='Bien escrita',estado='pendiente',hecha=None,categoria='asesor',fecha=man,hora=None,prioridad='Media',aviso=None,repetir=None,notas='',subtareas=[],creada=ah,modificada=ah,destacada=False,orden=0))
    recarga(pg); expect(fila('Bien escrita')).to_have_count(1); assert len(hoja.subidas)==n+1, len(hoja.subidas)-n
    s=hoja.subidas[-1]; assert any(x['id']=='ta-ia-1' for x in s['cal']); assert any('Bien escrita' in f for t in s['tablas'] if t['nombre']=='Tareas' for f in t['filas'])
    recarga(pg); assert len(hoja.subidas)==n+1, 'sube sin parar'
    # 2) Fecha a la española
    n=ia(hoja, dict(id='ta-ia-2',titulo='Fecha rara',estado='pendiente',categoria='Asesor',fecha=f'{d}/{m}/{y}',prioridad='alta',modificada=ah))
    recarga(pg); expect(fila('Fecha rara')).to_have_count(1); expect(pg.locator('#toast')).to_contain_text('Revisa la fecha'); pg.screenshot(path=OUT+'/revisar-aviso.png')
    pg.click('#toast button'); pg.wait_for_timeout(300); expect(pg.locator('#fTit')).to_have_value('Fecha rara'); pg.keyboard.press('Escape')
    t=[x for x in hoja.estado()['tareas'] if x['id']=='ta-ia-2'][0]; assert (t['fecha'],t['categoria'],t['prioridad'])==(man,'asesor','Alta'), t; assert len(hoja.subidas)==n+1
    # 3) Fecha que no se entiende, mínima, texto suelto y hora del futuro: todas se ven
    n=ia(hoja, dict(id='ta-ia-3',titulo='Sin día claro',fecha='el jueves'), dict(titulo='Mínima'), 'Texto suelto', dict(id='ta-ia-4',titulo='Del futuro',fecha=man,modificada='2031-01-01T00:00:00Z'))
    recarga(pg)
    for x in ('Sin día claro','Mínima','Texto suelto','Del futuro'): expect(fila(x)).to_have_count(1)
    assert 'el jueves' in [x for x in hoja.estado()['tareas'] if x['id']=='ta-ia-3'][0]['notas']; assert len(hoja.subidas)==n+1; pg.screenshot(path=OUT+'/revisar-lista.png', full_page=True)
    #    y lo que cambio en el móvil manda sobre la «del futuro»
    fila('Del futuro').locator('.txt, .tit, .main').first.click(); pg.wait_for_timeout(300); pg.fill('#fTit','Cambiada por mí'); pg.click('#fGuardar'); pg.wait_for_timeout(3600); assert any(x['titulo']=='Cambiada por mí' for x in hoja.estado()['tareas'])
    # 4) Copia ilegible: no se pierde nada y se rehace; un aparato vacío no la pisa
    antes=len(hoja.estado()['tareas']); mala=hoja.copia[:500]; hoja.copia=mala; hoja.rev+=1
    vacio=abrir(b, hoja, 1300, 800); assert hoja.copia==mala, 'un aparato vacío ha pisado la copia'
    recarga(pg); expect(pg.locator('#toast')).to_contain_text('estaba dañada'); assert len(hoja.estado()['tareas'])==antes
    # 5) Otro aparato con todo: mismas tareas, y nadie sube sin parar
    recarga(vacio); expect(fila('Sin día claro', vacio)).to_have_count(1); n=len(hoja.subidas); recarga(vacio); recarga(pg); recarga(vacio); assert len(hoja.subidas)==n, len(hoja.subidas)-n
    print('errores:', errs); assert not errs
    print('OK revisar')
