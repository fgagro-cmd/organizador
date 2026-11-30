import os, json
from playwright.sync_api import sync_playwright, expect
OUT=os.environ.get('OUT', 'capturas'); os.makedirs(OUT, exist_ok=True)
CHROME=os.environ.get('CHROME')
URL='https://script.google.com/macros/s/PRUEBA/exec'
recibido={'sincronizar':[], 'organizacion':0}
LECTURA={'ok':True,'leida':'2026-11-29T22:40:00Z','fuentes':{
  'asesor':{'ok':True,'copiada':'2026-11-29T14:28:00Z','tareas':[
     {'Semana (domingo)':'2026-11-29','Tipo':'Visita','Prioridad':'Media','Cliente':'Cliente A','Finca':'Finca Norte','Tarea':'','ID tarea':'ta-1'},
     {'Semana (domingo)':'2026-11-22','Tipo':'Seguimiento','Prioridad':'Alta','Cliente':'Cliente B','Finca':'Finca Este','Tarea':'Mirar trips','ID tarea':'ta-2'}],
   'hechas':[{'Hecha':'2026-11-27','Semana prevista (domingo)':'2026-11-29','En plazo':'Sí','Tipo':'Visita','Tarea':'','Finca':'Finca Oeste','ID tarea':'ta-0'}]},
  'fincas':{'ok':True,'copiada':'2026-11-29T17:02:00Z','tareas':[{'Semana (domingo)':'2026-12-06','Tipo':'Estiércol','Quién':'Con maquinaria','Prioridad':'Media','Tarea':'Echar basura','Finca':'Finca Sur','Horas previstas':'2,0','ID tarea':'u-1'}],
     'hechas':[{'Hecha':'2026-11-29','Semana prevista (domingo)':'2026-11-29','En plazo':'Sí','Tipo':'Mantenimiento','Quién':'Con maquinaria','Prioridad':'Media','Tarea':'Subir y hacer leña','Finca':'Finca Oeste','Horas previstas':'5,0','Horas reales':'5,0','ID tarea':'u-0'}]},
  'agro':{'ok':True,'copiada':'2026-11-29T11:40:00Z','tareas':[{'Semana (domingo)':'2026-12-03','Categoría':'Trámites','Prioridad':'Alta','Tarea':'ITV','Máquina':'Tractor','ID tarea':'m-1'}],'hechas':[]}}}
ESTADO={'app':'organizador','version':'0.3.0','tareas':[{'id':'ta-r1','titulo':'Tarea restaurada','categoria':'casa','prioridad':'Media','estado':'pendiente','fecha':None,'hora':None,'aviso':None,'repetir':None,'notas':'','subtareas':[],'creada':'2026-11-01T00:00:00Z','modificada':'2026-11-01T00:00:00Z'}],'categorias':[]}
def manejar(route):
    req=json.loads(route.request.post_data)
    if req.get('clave')!='clave-de-prueba': return route.fulfill(status=200, content_type='application/json', body=json.dumps({'ok':False,'error':'clave'}))
    a=req['accion']
    if a=='ping': body={'ok':True,'hojas':{'asesor':True,'fincas':True,'agro':True}}
    elif a=='organizacion': recibido['organizacion']+=1; body=LECTURA
    elif a=='sincronizar': recibido['sincronizar'].append(req); body={'ok':True,'fecha':'2026-11-29T22:41:00Z','calendario':{'ok':True,'eventos':len(req['cal']),'creados':len(req['cal']),'cambiados':0,'borrados':0}}
    elif a=='estado': body={'ok':True,'estado':json.dumps(ESTADO),'fecha':'2026-11-29T20:00:00Z'}
    else: body={'ok':False,'error':'accion desconocida'}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(**({'executable_path':CHROME} if CHROME else {}), args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, locale='es-ES', timezone_id='Europe/Madrid')
    ctx.route(URL, manejar)
    pg=ctx.new_page()
    pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.clock.set_fixed_time('2026-11-29T21:00:00+01:00')
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(400)
    expect(pg.locator('.sync')).to_contain_text('Conecta la hoja')
    # Una tarea antes de conectar: queda pendiente de copia
    pg.click('#fab'); pg.fill('#fTit','Bajar la basura'); pg.click('#fCat [data-v=casa]'); pg.click('#fCuando [data-v=manana]'); pg.fill('#fHora','21:00'); pg.dispatch_event('#fHora','change'); pg.click('#fMas > summary'); pg.click('#fAviso [data-v="10"]'); pg.click('#fGuardar'); pg.wait_for_timeout(300)
    # Ajustes: errores de dirección y clave
    pg.click('#btnAjustes'); pg.fill('#ajUrl','https://ejemplo.com'); pg.fill('#ajClave','clave-de-prueba'); pg.click('#ajProbar'); expect(pg.locator('#ajMsg')).to_contain_text('script.google.com')
    pg.fill('#ajUrl',URL); pg.fill('#ajClave','otra-clave-mala'); pg.click('#ajProbar'); expect(pg.locator('#ajMsg')).to_contain_text('clave no coincide')
    pg.fill('#ajClave','clave-de-prueba'); pg.click('#ajProbar'); pg.wait_for_timeout(800)
    expect(pg.locator('#toast')).to_contain_text('Conectado')
    assert len(recibido['sincronizar'])>=1, 'no se envió la copia'
    s=recibido['sincronizar'][-1]
    assert [t['nombre'] for t in s['tablas']]==['Tareas','Tareas hechas','Subtareas','Categorías','Hábitos','Marcas de hábitos'], [t['nombre'] for t in s['tablas']]
    assert len(s['cal'])==1 and s['cal'][0]['aviso']==10 and s['cal'][0]['hora']=='21:00', s['cal']
    assert json.loads(s['estado'])['app']=='organizador'
    # Tareas de Organización en la lista
    expect(pg.locator('.row.org:not(.done)')).to_have_count(4)
    # La cerrada hoy en Gestión fincas sale en «Hechas hoy» como hecha
    hecha=pg.locator('.row.org.done', has_text='Subir y hacer leña'); expect(hecha).to_have_count(1); expect(hecha).to_contain_text('cerrada en Fincas')
    hecha.locator('[data-acc=abrir]').click(); expect(pg.locator('.sheet')).to_contain_text('En plazo'); pg.keyboard.press('Escape')
    expect(pg.locator('.day.late')).to_contain_text('Atrasadas')
    expect(pg.locator('.row.org.late', has_text='Mirar trips')).to_have_count(1)
    expect(pg.locator('.row.org', has_text='Visita · Finca Norte')).to_contain_text('esta semana')
    expect(pg.locator('.row.org', has_text='ITV')).to_contain_text('jue 3')
    expect(pg.locator('.row.org:not(.done) .check')).to_have_count(0)
    expect(pg.locator('.sync')).to_contain_text('Asesor 15:28')
    pg.screenshot(path=OUT+'/S01-organizacion.png', full_page=True)
    # Filtro Asesor = 2 de Organización
    pg.click('[data-filtro=asesor]'); expect(pg.locator('.row')).to_have_count(2); pg.click('[data-filtro=fincas]'); expect(pg.locator('.row.done')).to_have_count(1); pg.click('[data-filtro=todas]')
    # Ficha de Organización
    pg.locator('.row.org', has_text='Echar basura').locator('[data-acc=abrir]').click()
    expect(pg.locator('.sheet')).to_contain_text('Gestión fincas'); expect(pg.locator('.sheet .btn-link')).to_have_attribute('href','https://fgagro-cmd.github.io/stock-fincas/')
    pg.screenshot(path=OUT+'/S18-ficha-org.png'); pg.keyboard.press('Escape')
    # Cambio → copia automática
    n=len(recibido['sincronizar'])
    pg.locator('.row', has_text='Bajar la basura').locator('[data-acc=check]').click(); pg.wait_for_timeout(2200)
    assert len(recibido['sincronizar'])>n, 'no hubo copia tras completar'
    assert recibido['sincronizar'][-1]['cal']==[], 'la tarea hecha sigue en el calendario'
    # Calendario con puntos de Organización
    pg.click('[data-tab=calendario]'); pg.click('[data-mes="1"]'); pg.click('[data-dia="2026-12-03"]')
    expect(pg.locator('.list .row', has_text='ITV')).to_have_count(1)
    pg.click('[data-tab=tareas]')
    # Sin conexión: cambios quedan pendientes y se mandan al volver
    ctx.set_offline(True); pg.wait_for_timeout(200)
    pg.click('#fab'); pg.fill('#fTit','Llamar al seguro'); pg.click('#fGuardar'); pg.wait_for_timeout(2000)
    expect(pg.locator('.sync')).to_contain_text('copia pendiente')
    n=len(recibido['sincronizar']); ctx.set_offline(False); pg.wait_for_timeout(1500)
    assert len(recibido['sincronizar'])>n, 'no se envió al volver la conexión'
    expect(pg.locator('.sync')).not_to_contain_text('pendiente')
    # Restaurar en dos toques
    pg.click('#btnAjustes'); pg.screenshot(path=OUT+'/S09-ajustes.png', full_page=True)
    pg.click('#ajRestaurar'); expect(pg.locator('#ajRestaurar')).to_contain_text('Toca otra vez'); pg.click('#ajRestaurar'); pg.wait_for_timeout(600)
    expect(pg.locator('.row:not(.org)')).to_have_count(1); expect(pg.locator('.row', has_text='Tarea restaurada')).to_have_count(1)
    # Recarga: conexión y lectura guardadas
    pg.reload(); pg.wait_for_timeout(800); expect(pg.locator('.row.org:not(.done)')).to_have_count(4)
    print('copias enviadas:', len(recibido['sincronizar']), '· lecturas:', recibido['organizacion'])
    print('errores consola:', errs)
    b.close()
