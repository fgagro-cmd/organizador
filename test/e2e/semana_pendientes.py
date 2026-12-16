# 0.6.3: en Calendario › Semana solo sale lo pendiente; lo hecho se sigue viendo en Mes
import os
from playwright.sync_api import sync_playwright, expect
OUT=os.environ.get('OUT', 'capturas'); os.makedirs(OUT, exist_ok=True)
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'], executable_path=os.environ.get('CHROME') or None)
    ctx=b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, locale='es-ES', timezone_id='Europe/Madrid', has_touch=True)
    pg=ctx.new_page()
    pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(400)
    for tit in ('Tarea acabada', 'Tarea por hacer', 'Tarea que acabo aquí'):
        pg.click('#fab'); pg.fill('#fTit', tit); pg.click('#fCuando [data-v="hoy"]'); pg.click('#fGuardar'); pg.wait_for_timeout(250)
    fila=lambda t: pg.locator('#view .row', has_text=t)
    fila('Tarea acabada').locator('[data-acc=check]').click(); pg.wait_for_timeout(400)
    pg.click('[data-tab=calendario]'); pg.click('[data-vista=semana]'); pg.wait_for_timeout(200)
    hoy=pg.locator('.semana-dia', has=pg.locator('.day.is-today'))
    # Semana: la hecha no sale, las pendientes sí, y el número del día cuenta solo pendientes
    expect(fila('Tarea acabada')).to_have_count(0); expect(hoy.locator('.row')).to_have_count(2); expect(hoy.locator('.day > span')).to_have_text('2')
    # Al completar desde la semana desaparece, y con Deshacer vuelve
    fila('Tarea que acabo aquí').locator('[data-acc=check]').click(); expect(fila('Tarea que acabo aquí')).to_have_count(0); expect(hoy.locator('.day > span')).to_have_text('1')
    pg.click('#toast button'); expect(fila('Tarea que acabo aquí')).to_have_count(1)
    pg.screenshot(path=OUT+'/semana-pendientes.png')
    # Mes: la hecha sigue ahí
    pg.click('[data-vista=mes]'); pg.wait_for_timeout(200); expect(fila('Tarea acabada')).to_have_count(1)
    # Sin conexión sigue abriendo
    # (la app solo registra sw.js en https; aquí se registra a mano)
    pg.evaluate("navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready)"); pg.wait_for_function('!!navigator.serviceWorker.controller')
    assert pg.evaluate('caches.keys()')==['organizador-v'+pg.evaluate("fetch('app.js').then((r) => r.text()).then((x) => x.match(/VERSION_APP = '([^']+)'/)[1])")]
    ctx.set_offline(True); pg.reload(); pg.wait_for_timeout(500); expect(pg.locator('#fab')).to_be_visible(); expect(fila('Tarea por hacer')).to_have_count(1)
    print('errores:', errs); assert not errs
    print('OK semana pendientes')
