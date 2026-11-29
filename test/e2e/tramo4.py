import os, json
from playwright.sync_api import sync_playwright, expect
OUT=os.environ.get('OUT', 'capturas'); os.makedirs(OUT, exist_ok=True)
CHROME=os.environ.get('CHROME')
URL='https://script.google.com/macros/s/PRUEBA/exec'
envios=[]
LECTURA={'ok':True,'leida':'2026-11-30T19:00:00Z','fuentes':{
  'asesor':{'ok':True,'copiada':'2026-11-30T14:00:00Z','tareas':[],'hechas':[
     {'Hecha':'2026-11-30','Semana prevista (domingo)':'2026-12-06','En plazo':'Sí','Tipo':'Visita','Finca':'Finca A','ID tarea':'a1'},
     {'Hecha':'2026-11-27','Semana prevista (domingo)':'2026-11-22','En plazo':'No','Tipo':'Visita','Finca':'Finca B','ID tarea':'a2'}]},
  'fincas':{'ok':True,'copiada':'','tareas':[],'hechas':[{'Hecha':'2026-11-30','Semana prevista (domingo)':'2026-12-06','En plazo':'Sí','Tipo':'Poda','Tarea':'Podar','ID tarea':'f1'}]},
  'agro':{'ok':True,'copiada':'','tareas':[],'hechas':[]}}}
def manejar(route):
    req=json.loads(route.request.post_data); a=req['accion']
    if a=='ping': body={'ok':True,'hojas':{'asesor':True,'fincas':True,'agro':True}}
    elif a=='organizacion': body=LECTURA
    elif a=='sincronizar': envios.append(req); body={'ok':True,'fecha':'2026-11-30T19:01:00Z','calendario':{'ok':True,'eventos':len(req['cal'])},'habitos':{'ok':True}}
    else: body={'ok':False,'error':'x'}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(**({'executable_path':CHROME} if CHROME else {}), args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, locale='es-ES', timezone_id='Europe/Madrid')
    ctx.route(URL, manejar)
    pg=ctx.new_page()
    pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.clock.set_fixed_time('2026-11-30T20:00:00+01:00')  # lunes
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(400)
    pg.click('[data-tab=habitos]'); expect(pg.locator('.empty')).to_contain_text('Aún no hay hábitos'); expect(pg.locator('#fab')).to_contain_text('Hábito')
    def nuevo(nombre, ico, tipo, extra=None, cant=None, aviso=None, inicio='2026-11-01', cat='personal'):
        pg.click('#fab'); pg.fill('#heNom', nombre); pg.fill('#heIco', ico); pg.click('#heCat [data-v=%s]'%cat)
        pg.click('#heTipo [data-v=%s]'%tipo)
        if extra: extra()
        if cant: pg.click('#heMed [data-v=cant]'); pg.fill('#heMeta', cant[0]); pg.fill('#heUni', cant[1])
        if aviso: pg.fill('#heAviso', aviso); pg.dispatch_event('#heAviso','change')
        pg.fill('#heIni', inicio); pg.click('#heOk'); pg.wait_for_timeout(250)
    # Validación
    pg.click('#fab'); pg.click('#heOk'); expect(pg.locator('#heNomMsg')).to_have_text('Escribe el hábito'); pg.keyboard.press('Escape')
    nuevo('Leer 20 minutos','📖','diaria', aviso='22:00')
    nuevo('Beber agua','💧','diaria', cant=('2','L'))
    nuevo('Caminar','🚶','semana', extra=lambda: pg.fill('#heVeces','3'), cat='ocio')
    nuevo('Revisar programadores','🌱','dias', extra=lambda: (pg.click('#heDias [data-d="2"]'), pg.click('#heDias [data-d="3"]'), pg.click('#heDias [data-d="5"]')), cat='fincas')  # L y J
    nuevo('Copia de seguridad','💾','diames', extra=lambda: pg.fill('#heDia','1'), cat='proyectos')
    expect(pg.locator('.hab')).to_have_count(5)  # la copia del día 1 sigue pendiente este mes
    # Marcar Leer (toque) y deshacer
    leer=pg.locator('.hab', has_text='Leer 20 minutos')
    leer.locator('[data-hacc=marcar]').click(); pg.wait_for_timeout(200); expect(leer.locator('[data-hacc=marcar]')).to_have_attribute('aria-pressed','true')
    pg.click('#toast button'); pg.wait_for_timeout(200); expect(leer.locator('[data-hacc=marcar]')).to_have_attribute('aria-pressed','false')
    leer.locator('[data-hacc=marcar]').click(); pg.wait_for_timeout(200)
    # Días anteriores con la tira: dom 29 no existe en esta semana (lunes); usar el detalle
    leer.locator('[data-hacc=abrir]').click()
    for d in ['2026-11-25','2026-11-26','2026-11-27','2026-11-28','2026-11-29']:
        pg.click('[data-hdia="%s"]'%d); pg.wait_for_timeout(120)
    pg.click('[data-hdia="2026-11-27"]'); pg.wait_for_timeout(120); pg.click('[data-hdia="2026-11-27"]'); pg.wait_for_timeout(120)  # hecho→no→saltado
    expect(pg.locator('.sheet .kpi').first).to_contain_text('🔥 5')   # 25,26,(27 saltado: no suma ni rompe),28,29,30
    pg.screenshot(path=OUT+'/S17-detalle-habito.png', full_page=True)
    pg.keyboard.press('Escape')
    # Cantidad: mantener pulsado / tocar abre hoja de cantidad
    agua=pg.locator('.hab', has_text='Beber agua')
    agua.locator('[data-hacc=marcar]').click(); pg.fill('#mkCant','1,5'.replace(',','.')); pg.click('#mkOk'); pg.wait_for_timeout(200)
    expect(agua.locator('[data-hacc=marcar]')).to_have_text('1,5')
    agua.locator('[data-hacc=marcar]').click(); pg.click('.qty [data-q="1"]'); pg.click('#mkOk'); pg.wait_for_timeout(200)
    expect(agua.locator('[data-hacc=marcar]')).to_have_attribute('aria-pressed','true')
    # Pulsación larga en Caminar → Saltar
    cam=pg.locator('.hab', has_text='Caminar')
    cam.locator('[data-hacc=marcar]').click(); pg.wait_for_timeout(200); expect(cam.locator('[data-hacc=marcar]')).to_have_text('1/3')
    btn=cam.locator('[data-hacc=marcar]'); bb=btn.bounding_box(); pg.mouse.move(bb['x']+10,bb['y']+10); pg.mouse.down(); pg.wait_for_timeout(650); pg.mouse.up(); pg.wait_for_timeout(200)
    expect(pg.locator('.sheet')).to_contain_text('Saltar'); pg.keyboard.press('Escape')
    pg.screenshot(path=OUT+'/S16-habitos.png', full_page=True)
    expect(pg.locator('#top')).to_contain_text('/')
    # Archivar y filtros
    pg.click('[data-hfiltro=mensuales]'); expect(pg.locator('.hab')).to_have_count(1)
    pg.locator('.hab', has_text='Copia de seguridad').locator('[data-hacc=abrir]').click(); pg.click('#hbArch'); pg.wait_for_timeout(200)
    pg.click('[data-hfiltro=archivados]'); expect(pg.locator('.hab')).to_have_count(1); pg.click('[data-hfiltro=hoy]')
    # Tareas hechas para el Resumen
    pg.click('[data-tab=tareas]')
    for i in range(4):
        pg.click('#fab'); pg.fill('#fTit','Tarea %d'%i); pg.click('#fCat [data-v=casa]' if i%2 else '#fCat [data-v=ventas]'); pg.click('#fCuando [data-v=hoy]'); pg.click('#fGuardar'); pg.wait_for_timeout(150)
    for i in range(3): pg.locator('.row', has_text='Tarea %d'%i).locator('[data-acc=check]').click(); pg.wait_for_timeout(150)
    # Conectar para tener las hechas de Organización
    pg.click('#btnAjustes'); pg.fill('#ajUrl',URL); pg.fill('#ajClave','clave-de-prueba'); pg.click('#ajProbar'); pg.wait_for_timeout(900)
    pg.click('[data-tab=resumen]'); pg.wait_for_timeout(200)
    expect(pg.locator('.goal')).to_contain_text('5 de 25')   # 3 propias + 2 de Organización hoy (lunes)
    expect(pg.locator('.kpi', has_text='Hechas')).to_contain_text('▲')
    expect(pg.locator('#top')).to_contain_text('🔥 1')     # hoy 5 ≥ 5
    pg.screenshot(path=OUT+'/S15-resumen-semana.png', full_page=True)
    pg.click('[data-rvista=mes]'); expect(pg.locator('.bars .col')).to_have_count(30)
    pg.click('[data-rvista="año"]'); expect(pg.locator('.bars .col')).to_have_count(12)
    pg.click('[data-rvista=dia]'); expect(pg.locator('.goal')).to_contain_text('Objetivo cumplido')
    pg.screenshot(path=OUT+'/S15-resumen-dia.png', full_page=True)
    pg.click('#btnObj'); pg.fill('#obDia','8'); pg.click('#obOk'); pg.wait_for_timeout(200); expect(pg.locator('#top')).to_contain_text('8 o más')
    # Copia: pestañas de hábitos y avisos
    pg.wait_for_timeout(1800)
    s=envios[-1]
    nombres=[t['nombre'] for t in s['tablas']]
    assert 'Hábitos' in nombres and 'Marcas de hábitos' in nombres, nombres
    assert [h['nombre'] for h in s['calHabitos']]==['Leer 20 minutos'], s['calHabitos']
    est=json.loads(s['estado']); assert len(est['habitos'])==5 and len(est['marcas'])>=7 and est['objetivo']['dia']==8
    # Oscuro
    pg.emulate_media(color_scheme='dark'); pg.click('[data-tab=habitos]'); pg.wait_for_timeout(200); pg.screenshot(path=OUT+'/S16-oscuro.png')
    pg.reload(); pg.wait_for_timeout(600); pg.click('[data-tab=habitos]'); expect(pg.locator('.hab')).to_have_count(4)
    print('envíos:', len(envios)); print('errores consola:', errs)
    b.close()
