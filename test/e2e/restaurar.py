"""Restaurar desde fichero (0.7.4): móvil y PC con la misma hoja. COPIA = fichero organizador-AAAA-MM-DD.json (si no, uno inventado)."""
import os, sys, json, tempfile
sys.path.insert(0, os.path.dirname(__file__))
from hoja_falsa import HojaFalsa
from playwright.sync_api import sync_playwright, expect
CHROME=os.environ.get('CHROME'); OUT=os.environ.get('OUT','capturas'); os.makedirs(OUT, exist_ok=True)
URL='https://script.google.com/macros/s/PRUEBA/exec'
LEE='''()=>new Promise((ok)=>{const r=indexedDB.open('organizador');r.onsuccess=()=>{const d=r.result,o={};const S=['tareas','categorias','habitos','marcas','proyectos','notas'];const t=d.transaction(S);S.forEach(s=>{t.objectStore(s).getAll().onsuccess=(e)=>{o[s]=e.target.result}});t.oncomplete=()=>ok(o)}})'''
def limpio(x): return {k:v for k,v in x.items() if k not in('modificada','modificado','mod')}
def igual(a,b):
    for s in ('tareas','categorias','habitos','marcas','proyectos','notas'):
        f=lambda l: sorted(json.dumps(limpio(x),sort_keys=True) for x in (l.get(s) or []))
        if f(a)!=f(b): return s
    return ''
errs=[]
hoja=HojaFalsa(lectura={'ok':True,'leida':'2026-11-30T20:00:00Z','fuentes':{k:{'ok':True,'copiada':'','tareas':[],'hechas':[]} for k in('asesor','fincas','agro')}})
def aparato(b,w,h,n):
    ctx=b.new_context(viewport={'width':w,'height':h},locale='es-ES',timezone_id='Europe/Madrid'); ctx.route(URL,hoja.manejar); pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append(n+': '+str(e))); pg.goto('http://localhost:8765/'); pg.wait_for_timeout(500); return ctx,pg
def conectar(pg): pg.click('#btnAjustes'); pg.fill('#ajUrl',URL); pg.fill('#ajClave','clave-de-prueba'); pg.click('#ajProbar'); pg.wait_for_timeout(1200)
def juntar(pg): pg.click('#btnAjustes'); pg.click('#ajCopiar'); pg.wait_for_timeout(1500)
def tarea(pg,t): pg.click('#fab'); pg.fill('#fTit',t); pg.click('#fGuardar'); pg.wait_for_timeout(250)
with sync_playwright() as p:
    b=p.chromium.launch(**({'executable_path':CHROME} if CHROME else {}),args=['--no-sandbox'])
    ruta=os.environ.get('COPIA')
    if not ruta:
        c0,m0=aparato(b,390,844,'origen'); tarea(m0,'Regar'); tarea(m0,'Podar'); est=m0.evaluate(LEE); c0.close()
        ruta=os.path.join(tempfile.mkdtemp(),'organizador-2026-12-01.json'); json.dump(dict(est,app='organizador',guardado='2026-12-01T10:00:00.000Z',borrados={}),open(ruta,'w'))
    copia=json.load(open(ruta,encoding='utf8'))
    # 1) Móvil nuevo, sin conectar: entra todo
    c1,movil=aparato(b,390,844,'móvil'); movil.click('#btnAjustes'); movil.set_input_files('#ajFich',ruta); movil.wait_for_timeout(300)
    expect(movil.locator('#ajFichero')).to_contain_text('Toca otra vez para restaurar'); movil.screenshot(path=OUT+'/restaurar.png')
    movil.click('#ajFichero'); movil.wait_for_timeout(800); d=igual(copia,movil.evaluate(LEE)); assert not d,d
    movil.reload(); movil.wait_for_timeout(600); d=igual(copia,movil.evaluate(LEE)); assert not d,d
    # 2) Con dos aparatos y cambios posteriores: la copia manda en los dos y en la hoja
    conectar(movil); c2,pc=aparato(b,1440,900,'PC'); conectar(pc)
    tarea(pc,'Tarea posterior a la copia'); pc.wait_for_timeout(3500); juntar(movil)
    assert igual(copia,movil.evaluate(LEE))=='tareas'
    movil.click('#btnAjustes'); movil.set_input_files('#ajFich',ruta); movil.wait_for_timeout(300); movil.click('#ajFichero'); movil.wait_for_timeout(5000)
    for n,e in (('móvil',movil.evaluate(LEE)),('hoja',hoja.estado())): d=igual(copia,e); assert not d,(n,d)
    juntar(pc); d=igual(copia,pc.evaluate(LEE)); assert not d,('PC',d)
    # 3) Un fichero de otra app no toca nada
    malo=os.path.join(tempfile.mkdtemp(),'ventas.json'); open(malo,'w').write('{"app":"ventas-fgagro","state":{}}')
    movil.click('#btnAjustes'); movil.set_input_files('#ajFich',malo); movil.wait_for_timeout(400); expect(movil.locator('#ajFichero')).to_have_text('Restaurar desde fichero…')
    d=igual(copia,movil.evaluate(LEE)); assert not d,d
    b.close()
print('errores:',errs); assert not errs
print('OK restaurar:',{k:len(copia.get(k) or []) for k in('tareas','habitos','marcas','proyectos','notas')})
