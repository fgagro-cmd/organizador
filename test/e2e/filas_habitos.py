"""Hábitos en filas compactas (0.7.5) en el móvil en vertical; tarjetas en horizontal, tablet y PC. Con la app servida en localhost:8765."""
import os
from playwright.sync_api import sync_playwright, expect
OUT=os.environ.get('OUT','capturas'); os.makedirs(OUT, exist_ok=True)
CHROME=os.environ.get('CHROME')
HOY='2026-12-17'  # jueves
SEMBRAR="""async () => {
  const hab=(id,nombre,icono,categoria,frecuencia,medida,orden)=>({id,nombre,icono,categoria,frecuencia,medida:medida||null,aviso:null,inicio:'2026-12-01',orden,archivado:false,creado:'2026-12-01T08:00:00Z',modificado:'2026-12-01T08:00:00Z'});
  const hs=[hab('a','Beber agua','💧','personal',{tipo:'diaria'},{meta:8,unidad:'vasos'},0),hab('b','Leer 20 minutos','📖','ocio',{tipo:'diaria'},null,1),hab('c','Caminar','🚶','personal',{tipo:'diaria'},null,2),
    hab('d','Un hábito con un nombre bastante más largo de lo normal','🧘','casa',{tipo:'diaria'},null,3),hab('e','Repasar mañana','📋','asesor',{tipo:'dias',dias:[1,4]},null,4),hab('f','Gimnasio','🏋️','servicios',{tipo:'semana',veces:3},null,5),
    hab('g','Revisar riegos','🌱','fincas',{tipo:'semana',veces:2},null,6),hab('h','Copia de seguridad','💾','proyectos',{tipo:'mes',veces:1},null,7)];
  const mk=(habito,fecha,estado,cantidad)=>({habito,fecha,estado,cantidad:cantidad==null?null:cantidad,nota:'',modificada:fecha+'T20:00:00Z'});
  const ms=[mk('a','2026-12-16','hecho',8),mk('a','2026-12-17','parcial',5),mk('b','2026-12-14','hecho'),mk('b','2026-12-15','no'),mk('b','2026-12-16','saltado'),mk('c','2026-12-15','hecho'),mk('c','2026-12-16','hecho'),mk('f','2026-12-14','hecho'),mk('f','2026-12-15','hecho')];
  const db=await new Promise((r)=>{const q=indexedDB.open('organizador');q.onsuccess=()=>r(q.result);});
  await new Promise((r)=>{const t=db.transaction(['habitos','marcas'],'readwrite');hs.forEach((h)=>t.objectStore('habitos').put(h));ms.forEach((m)=>t.objectStore('marcas').put(m));t.oncomplete=r;});db.close();
}"""
LEER="""async () => { const db=await new Promise((r)=>{const q=indexedDB.open('organizador');q.onsuccess=()=>r(q.result);});
  const l=(s)=>new Promise((r)=>{const q=db.transaction(s).objectStore(s).getAll();q.onsuccess=()=>r(q.result);}); const o=JSON.stringify([await l('habitos'),await l('marcas')]); db.close(); return o; }"""
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(**({'executable_path':CHROME} if CHROME else {}), args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':393,'height':800}, device_scale_factor=2, has_touch=True, locale='es-ES', timezone_id='Europe/Madrid')
    pg=ctx.new_page(); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.clock.set_system_time(HOY+'T20:00:00+01:00')
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(500); pg.evaluate(SEMBRAR); antes=pg.evaluate(LEER)
    pg.reload(); pg.wait_for_timeout(500); pg.click('[data-tab=habitos]'); pg.wait_for_timeout(200)
    # Ver los hábitos no toca los datos
    assert pg.evaluate(LEER)==antes, 'pintar ha cambiado los datos'
    # Filas, sin la tira grande, y los 8 caben sin desplazar
    expect(pg.locator('.hab.fina')).to_have_count(8); expect(pg.locator('.week')).to_have_count(0)
    fondo=pg.locator('.hab.fina').nth(6).bounding_box(); tabs=pg.locator('nav.tabs').bounding_box()
    assert fondo['y']+fondo['height']<=tabs['y'], (fondo,tabs)
    assert pg.evaluate('document.documentElement.scrollWidth')<=393, 'se sale por la derecha'
    fila=lambda t: pg.locator('.hab', has_text=t)
    leer=fila('Leer 20'); assert leer.locator('.pt i').evaluate_all('l=>l.map(x=>x.className)')==['ok','no','skip',' today','','',''], leer.locator('.pt i').evaluate_all('l=>l.map(x=>x.className)')
    assert fila('Repasar').locator('.pt i').evaluate_all('l=>l.map(x=>x.className)')==['','nt','nt',' today','nt','nt','nt']
    expect(fila('Copia de seg').locator('.pt')).to_have_count(0)
    expect(fila('Beber agua').locator('.big')).to_have_text('5'); expect(fila('Gimnasio').locator('.big')).to_have_text('2/3')
    expect(pg.locator('#top')).to_contain_text('0/8'); expect(pg.locator('.day.fino').first).to_contain_text('0 de 5')
    fab=pg.locator('#fab').bounding_box(); assert abs(fab['width']-fab['height'])<1, fab; assert pg.locator('#fab').get_attribute('aria-label')=='Nuevo hábito'
    pg.screenshot(path=OUT+'/filas-1.png')
    # Marcar, deshacer y volver a marcar; tocando el borde de la zona de 52 px
    m=leer.locator('.big'); bb=m.bounding_box(); pg.touchscreen.tap(bb['x']-5,bb['y']+20); pg.wait_for_timeout(200); expect(m).to_have_attribute('aria-pressed','true')
    expect(pg.locator('.day.fino').first).to_contain_text('1 de 5')
    pg.click('#toast button'); pg.wait_for_timeout(200); expect(m).to_have_attribute('aria-pressed','false'); m.click(); pg.wait_for_timeout(200)
    fila('Gimnasio').locator('.big').click(); pg.wait_for_timeout(200); expect(fila('Gimnasio').locator('.big')).to_have_text('3/3')
    # Cantidad
    fila('Beber agua').locator('.big').click(); pg.fill('#mkCant','8'); pg.click('#mkOk'); pg.wait_for_timeout(200); expect(fila('Beber agua').locator('.big')).to_have_attribute('aria-pressed','true')
    # Mantener pulsado: saltar
    bb=fila('Caminar').locator('.big').bounding_box(); pg.mouse.move(bb['x']+20,bb['y']+20); pg.mouse.down(); pg.wait_for_timeout(650); pg.mouse.up(); pg.wait_for_timeout(200)
    expect(pg.locator('.sheet')).to_contain_text('Saltar'); pg.keyboard.press('Escape'); pg.wait_for_timeout(150)
    # Tocar el nombre abre la ficha y ahí se corrige un día pasado
    fila('Caminar').locator('.name').click(); pg.wait_for_timeout(150); pg.click('[data-hdia="2026-12-14"]'); pg.wait_for_timeout(200); pg.keyboard.press('Escape'); pg.wait_for_timeout(150)
    assert fila('Caminar').locator('.pt i').first.get_attribute('class')=='ok'
    pg.screenshot(path=OUT+'/filas-2.png')
    # Horizontal: tarjetas de siempre; al volver, filas
    pg.set_viewport_size({'width':800,'height':360}); pg.wait_for_timeout(200); expect(pg.locator('.hab.fina')).to_have_count(0); assert pg.locator('.week').count()==7
    assert pg.locator('#fab').bounding_box()['width']>70
    pg.set_viewport_size({'width':393,'height':800}); pg.wait_for_timeout(200); expect(pg.locator('.hab.fina')).to_have_count(8)
    # Las demás pestañas conservan el botón con texto
    pg.click('[data-tab=tareas]'); assert pg.locator('#fab').bounding_box()['width']>70 and pg.locator('#fab').get_attribute('aria-label') is None
    # Móvil estrecho y modo oscuro
    pg.set_viewport_size({'width':320,'height':640}); pg.emulate_media(color_scheme='dark'); pg.click('[data-tab=habitos]'); pg.wait_for_timeout(200)
    assert pg.evaluate('document.documentElement.scrollWidth')<=320; pg.screenshot(path=OUT+'/filas-320-oscuro.png')
    pg.emulate_media(color_scheme='light'); pg.set_viewport_size({'width':393,'height':800})
    # Sin conexión: abre, conserva lo marcado y deja marcar
    pg.evaluate("navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => 1)"); pg.wait_for_function('!!navigator.serviceWorker.controller'); ctx.set_offline(True); pg.reload(); pg.wait_for_timeout(600)
    pg.click('[data-tab=habitos]'); expect(fila('Leer 20').locator('.big')).to_have_attribute('aria-pressed','true')
    fila('Repasar').locator('.big').click(); pg.wait_for_timeout(200); expect(fila('Repasar').locator('.big')).to_have_attribute('aria-pressed','true'); ctx.set_offline(False)
    # Tablet y PC: tarjetas
    for w,h in ((800,1200),(1280,800)):
        pg.set_viewport_size({'width':w,'height':h}); pg.wait_for_timeout(200); expect(pg.locator('.hab.fina')).to_have_count(0); assert pg.locator('.week').count()==7
    b.close()
errs=[e for e in errs if 'ERR_INTERNET_DISCONNECTED' not in e]
assert not errs, errs
print('filas_habitos: OK')
