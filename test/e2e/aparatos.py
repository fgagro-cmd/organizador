"""Dos aparatos (móvil 390 px y PC 1440 px) con la misma hoja «Organizador»."""
import os, sys, json
sys.path.insert(0, os.path.dirname(__file__))
from hoja_falsa import HojaFalsa
from playwright.sync_api import sync_playwright, expect
OUT=os.environ.get('OUT', 'capturas'); os.makedirs(OUT, exist_ok=True)
CHROME=os.environ.get('CHROME')
URL='https://script.google.com/macros/s/PRUEBA/exec'
hoja=HojaFalsa(lectura={'ok':True,'leida':'2026-11-30T20:00:00Z','fuentes':{
  'asesor':{'ok':True,'copiada':'2026-11-30T14:00:00Z','tareas':[{'Semana (domingo)':'2026-12-06','Tipo':'Visita','Prioridad':'Media','Cliente':'Cliente A','Finca':'Finca Norte','Tarea':'','ID tarea':'ta-1'}],'hechas':[]},
  'fincas':{'ok':True,'copiada':'','tareas':[],'hechas':[]},'agro':{'ok':True,'copiada':'','tareas':[],'hechas':[]}}})
errs=[]
def aparato(b, ancho, alto, nombre):
    ctx=b.new_context(viewport={'width':ancho,'height':alto}, device_scale_factor=1 if ancho>800 else 2, locale='es-ES', timezone_id='Europe/Madrid')
    ctx.route(URL, hoja.manejar)
    pg=ctx.new_page()
    pg.on('console', lambda m: errs.append(nombre+': '+m.text) if m.type=='error' else None); pg.on('pageerror', lambda e: errs.append(nombre+': '+str(e)))
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(500)
    return ctx, pg
def conectar(pg):
    pg.click('#btnAjustes'); pg.fill('#ajUrl',URL); pg.fill('#ajClave','clave-de-prueba'); pg.click('#ajProbar'); pg.wait_for_timeout(1200)
def juntar(pg):
    pg.click('#btnAjustes'); pg.click('#ajCopiar'); pg.wait_for_timeout(1200)
def tarea(pg, titulo, cat='casa', cuando='hoy'):
    pg.click('#fab'); pg.fill('#fTit', titulo); pg.click('#fCat [data-v=%s]'%cat); pg.click('#fCuando [data-v=%s]'%cuando); pg.click('#fGuardar'); pg.wait_for_timeout(200)
with sync_playwright() as p:
    b=p.chromium.launch(**({'executable_path':CHROME} if CHROME else {}), args=['--no-sandbox'])
    # 1) El móvil empieza y sube lo suyo
    cm, movil = aparato(b, 390, 844, 'móvil')
    tarea(movil, 'Revisar goteros', 'fincas'); tarea(movil, 'Bajar basura'); tarea(movil, 'Pedir presupuesto', 'proyectos', 'manana')
    movil.click('[data-tab=habitos]'); movil.click('#fab'); movil.fill('#heNom','Leer'); movil.fill('#heIni','2026-11-25'); movil.click('#heOk'); movil.wait_for_timeout(200)
    movil.locator('.hab', has_text='Leer').locator('[data-hacc=marcar]').click(); movil.wait_for_timeout(200)
    movil.click('[data-tab=tareas]')
    conectar(movil)
    assert hoja.rev==1, hoja.rev
    est=hoja.estado(); assert len(est['tareas'])==3 and len(est['habitos'])==1 and len(est['marcas'])==1, est.keys()
    # 2) El PC nuevo se carga desde la hoja (sin subir sus categorías de fábrica)
    cp, pc = aparato(b, 1440, 900, 'PC')
    expect(pc.locator('.col-lista .empty')).to_contain_text('Aún no hay tareas')
    conectar(pc)
    assert hoja.rev==1, 'el PC vacío no debe subir nada: rev %d'%hoja.rev
    expect(pc.locator('.col-lista .row:not(.org)')).to_have_count(3)
    expect(pc.locator('.col-lado .cal')).to_be_visible()
    caja=pc.locator('.tabs').bounding_box(); assert caja['x']==0 and caja['width']<260 and caja['height']>800, caja
    pc.screenshot(path=OUT+'/PC-tareas.png')
    # Panel a la derecha
    pc.locator('.col-lista .row', has_text='Revisar goteros').locator('[data-acc=abrir]').click(); pc.wait_for_timeout(300)
    caja=pc.locator('.sheet').bounding_box(); assert caja['x']>900 and caja['height']>850, caja
    pc.fill('#fTit','Revisar goteros sector 3'); pc.click('#fGuardar'); pc.wait_for_timeout(200)
    pc.locator('.col-lista .row', has_text='Bajar basura').locator('[data-acc=abrir]').click(); pc.click('#fBorrar'); pc.click('#fBorrar'); pc.wait_for_timeout(200)
    # Teclado en el PC
    pc.keyboard.press('n'); expect(pc.locator('#hojaTit')).to_have_text('Nueva tarea'); pc.keyboard.type('Llamar al técnico de riego'); pc.keyboard.press('Enter'); pc.wait_for_timeout(300)
    pc.keyboard.press('/'); expect(pc.locator('#buQ')).to_be_focused(); pc.keyboard.type('tecnico'); expect(pc.locator('#buRes .row')).to_have_count(1)
    pc.screenshot(path=OUT+'/PC-buscar.png'); pc.keyboard.press('Escape')
    pc.keyboard.press('2'); expect(pc.locator('.tab[aria-current=page]')).to_contain_text('Hábitos')
    pc.locator('.hab', has_text='Leer').locator('.week button[data-dia="2026-11-29"]').click() if pc.locator('.week button[data-dia="2026-11-29"]').count() else None
    pc.screenshot(path=OUT+'/PC-habitos.png')
    pc.keyboard.press('4'); pc.wait_for_timeout(200); pc.screenshot(path=OUT+'/PC-resumen.png', full_page=True)
    pc.keyboard.press('1')
    pc.wait_for_timeout(3500)  # se junta solo 2,5 s después del último cambio
    assert hoja.rev>=2, 'el PC no subió sus cambios'
    # 3) El móvil cambia otra cosa; justo antes de que suba, otro aparato (la tablet) sube → conflicto → vuelve a juntar
    def tablet(est):
        est['tareas'].append({'id':'ta-tablet','titulo':'Tarea de la tablet','categoria':'casa','prioridad':'Media','estado':'pendiente','fecha':None,'hora':None,'aviso':None,'repetir':None,'notas':'','subtareas':[],'creada':'2026-11-30T20:00:00Z','modificada':'2026-11-30T20:00:00Z'})
        return est
    hoja.intruso=tablet
    tarea(movil, 'Comprar guantes', 'personal')
    movil.wait_for_timeout(3500)
    assert hoja.rechazos>=1, 'debía haber un conflicto de revisión'
    est=hoja.estado()
    titulos=sorted(t['titulo'] for t in est['tareas'])
    assert titulos==['Comprar guantes','Llamar al técnico de riego','Pedir presupuesto','Revisar goteros sector 3','Tarea de la tablet'], titulos
    expect(movil.locator('.row', has_text='Tarea de la tablet')).to_have_count(1)
    assert 't|' in ''.join(est['borrados'].keys()), est['borrados']
    expect(movil.locator('.row', has_text='Revisar goteros sector 3')).to_have_count(1)
    expect(movil.locator('.row', has_text='Bajar basura')).to_have_count(0)
    # 4) El mismo dato cambiado en los dos: gana el más reciente
    movil.locator('.row', has_text='Pedir presupuesto').locator('[data-acc=abrir]').click(); movil.fill('#fTit','Presupuesto (móvil)'); movil.click('#fGuardar'); movil.wait_for_timeout(300)
    cm.set_offline(True)  # el móvil no llega a subirlo
    movil.wait_for_timeout(3000)
    juntar(pc)
    pc.locator('.col-lista .row', has_text='Pedir presupuesto').locator('[data-acc=abrir]').click(); pc.fill('#fTit','Presupuesto (PC, más tarde)'); pc.click('#fGuardar'); pc.wait_for_timeout(3500)
    cm.set_offline(False); movil.wait_for_timeout(2500)
    expect(movil.locator('.row', has_text='Presupuesto (PC, más tarde)')).to_have_count(1)
    juntar(pc); expect(pc.locator('.col-lista .row', has_text='Presupuesto (PC, más tarde)')).to_have_count(1)
    # 5) Hábitos y marcas viajan
    pc.keyboard.press('2'); pc.wait_for_timeout(200)
    expect(pc.locator('.hab', has_text='Leer').locator('[data-hacc=marcar]')).to_have_attribute('aria-pressed','true')
    movil.screenshot(path=OUT+'/movil-tras-juntar.png', full_page=True)
    # 6) Recargar: todo sigue
    pc.reload(); pc.wait_for_timeout(1500); pc.keyboard.press('1'); expect(pc.locator('.col-lista .row:not(.org)')).to_have_count(5)
    print('revisión final:', hoja.rev, '· subidas:', len(hoja.subidas), '· conflictos:', hoja.rechazos)
    print('errores consola:', errs)
    b.close()
