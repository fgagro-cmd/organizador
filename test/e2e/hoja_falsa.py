"""Script de Google falso para las pruebas: se porta como google-sheets/Codigo.gs (bajar / subir con revisión)."""
import json

class HojaFalsa:
    def __init__(self, clave='clave-de-prueba', lectura=None, copia='', rev=0):
        self.clave = clave
        self.lectura = lectura or {'ok': True, 'leida': '2026-11-29T22:40:00Z', 'fuentes': {}}
        self.copia = copia          # texto JSON de la copia común
        self.rev = rev
        self.subidas = []           # peticiones «subir» aceptadas
        self.rechazos = 0
        self.lecturas = 0
        self.intruso = None         # función(estado) → estado: simula otro aparato que sube justo antes

    def manejar(self, route):
        req = json.loads(route.request.post_data)
        if req.get('clave') != self.clave:
            body = {'ok': False, 'error': 'clave'}
        else:
            a = req['accion']
            if a == 'ping':
                body = {'ok': True, 'hojas': {'asesor': True, 'fincas': True, 'agro': True}}
            elif a == 'organizacion':
                self.lecturas += 1; body = self.lectura
            elif a in ('bajar', 'estado'):
                body = {'ok': True, 'estado': self.copia, 'rev': self.rev, 'fecha': '2026-11-29T22:00:00Z'}
            elif a == 'sincronizar':
                body = {'ok': False, 'error': 'Actualiza el Organizador a la versión 0.5.0: ciérralo y ábrelo con conexión'}
            elif a == 'subir':
                if self.intruso and int(req.get('rev') or 0) == self.rev:
                    self.copia = json.dumps(self.intruso(self.estado())); self.rev += 1; self.intruso = None
                if int(req.get('rev') or 0) != self.rev:
                    self.rechazos += 1
                    body = {'ok': False, 'conflicto': True, 'rev': self.rev, 'estado': self.copia}
                else:
                    self.rev += 1; self.copia = req['estado']; self.subidas.append(req)
                    body = {'ok': True, 'rev': self.rev, 'fecha': '2026-11-29T22:41:00Z',
                            'calendario': {'ok': True, 'eventos': len(req.get('cal') or [])}, 'habitos': {'ok': True}}
            else:
                body = {'ok': False, 'error': 'accion desconocida'}
        route.fulfill(status=200, content_type='application/json', body=json.dumps(body))

    def estado(self):
        return json.loads(self.copia) if self.copia else None
