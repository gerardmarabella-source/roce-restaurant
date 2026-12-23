#!/usr/bin/env python3
"""ROCE · Programa del local de la wifi de clientes (Roce_Cliente).

Qué hace: cada segundo pregunta a Supabase (función wifi-agent) qué dispositivos acaban de poner su email en el portal
(https://roce.es/wifi/) y le dice al controlador Omada que les dé internet. Solo hace llamadas de salida: no abre ningún puerto.

Requisitos: Python 3.8 o superior, sin instalar nada más. Debe estar en un ordenador del local que esté siempre encendido y
en la misma red que el controlador Omada. Configuración: copia wifi-agente.env.example a wifi-agente.env (en esta misma carpeta) y rellénalo.

Uso:  python3 wifi_agente.py            (déjalo corriendo; Ctrl+C para parar)
      python3 wifi_agente.py --probar   (solo comprueba el acceso a Supabase y al controlador; no concede nada)

API de Omada (controlador 5.0.15 o superior, FAQ oficial «API and Code Sample for External Portal Server»):
  POST /{id}/api/v2/hotspot/login            {name, password}      -> result.token (token CSRF) y cookie TPEAP_SESSIONID
  POST /{id}/api/v2/hotspot/extPortal/auth   {clientMac, apMac, ssidName, radioId, site, time, authType:4}   cabecera Csrf-Token
El controlador tiene certificado propio (no válido para el navegador): solo a esa dirección se le acepta.
"""
import http.cookiejar
import json
import os
import ssl
import sys
import time
import urllib.error
import urllib.request

AQUI = os.path.dirname(os.path.abspath(__file__))

# En Windows se arranca sin ventana (pythonw): lo que iría a la pantalla se guarda en registro.log, que no crece sin límite.
if sys.stdout is None:
    _registro = os.path.join(AQUI, 'registro.log')
    _grande = os.path.exists(_registro) and os.path.getsize(_registro) > 5_000_000
    sys.stdout = sys.stderr = open(_registro, 'w' if _grande else 'a', buffering=1, encoding='utf-8')


def leer_config():
    cfg = {}
    ruta = os.path.join(AQUI, 'wifi-agente.env')
    if not os.path.exists(ruta):
        sys.exit('Falta wifi-agente.env (copia wifi-agente.env.example y rellénalo).')
    for linea in open(ruta, encoding='utf-8'):
        linea = linea.strip()
        if linea and not linea.startswith('#') and '=' in linea:
            k, v = linea.split('=', 1)
            cfg[k.strip()] = v.strip().strip('"').strip("'")
    for k in ('SUPABASE_URL', 'SUPABASE_ANON_KEY', 'WIFI_AGENT_KEY', 'OMADA_URL', 'OMADA_USER', 'OMADA_PASSWORD'):
        if not cfg.get(k):
            sys.exit('Falta %s en wifi-agente.env' % k)
    cfg['SUPABASE_URL'] = cfg['SUPABASE_URL'].rstrip('/')
    cfg['OMADA_URL'] = cfg['OMADA_URL'].rstrip('/')
    cfg.setdefault('OMADA_ID', '')
    cfg['MINUTOS'] = int(cfg.get('MINUTOS_DE_ACCESO') or 480)   # cuánto dura el acceso de un dispositivo (por defecto 8 horas)
    return cfg


def log(*a):
    print(time.strftime('%Y-%m-%d %H:%M:%S'), *a, flush=True)


class Supabase:
    def __init__(self, cfg):
        self.url = cfg['SUPABASE_URL'] + '/functions/v1/wifi-agent'
        self.h = {'Content-Type': 'application/json', 'apikey': cfg['SUPABASE_ANON_KEY'],
                  'Authorization': 'Bearer ' + cfg['SUPABASE_ANON_KEY'], 'x-agent-key': cfg['WIFI_AGENT_KEY']}

    def llamar(self, cuerpo):
        req = urllib.request.Request(self.url, data=json.dumps(cuerpo).encode(), headers=self.h, method='POST')
        with urllib.request.urlopen(req, timeout=15) as r:
            return json.loads(r.read().decode() or '{}')


class Omada:
    def __init__(self, cfg):
        self.cfg = cfg
        ctx = ssl.create_default_context()
        ctx.check_hostname = False          # el controlador usa un certificado propio; solo hablamos con la dirección del archivo de configuración
        ctx.verify_mode = ssl.CERT_NONE
        self.ctx = ctx
        self._sesion_nueva()
        self.id = cfg['OMADA_ID']

    def _sesion_nueva(self):
        """Olvida las cookies y el token: la siguiente petición entra desde cero."""
        self.op = urllib.request.build_opener(urllib.request.HTTPSHandler(context=self.ctx),
                                              urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.csrf = None

    def _pedir(self, metodo, ruta, cuerpo=None, cabeceras=None):
        h = {'Content-Type': 'application/json'}
        h.update(cabeceras or {})
        datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
        req = urllib.request.Request(self.cfg['OMADA_URL'] + ruta, data=datos, headers=h, method=metodo)
        with self.op.open(req, timeout=15) as r:
            return json.loads(r.read().decode() or '{}')

    def entrar(self):
        self._sesion_nueva()
        if not self.id:
            self.id = self._pedir('GET', '/api/info')['result']['omadacId']
        r = self._pedir('POST', '/%s/api/v2/hotspot/login' % self.id,
                        {'name': self.cfg['OMADA_USER'], 'password': self.cfg['OMADA_PASSWORD']})
        if r.get('errorCode') != 0:
            raise RuntimeError('login del operador: %s' % (r.get('msg') or r))
        self.csrf = r['result']['token']

    def conceder(self, it):
        cuerpo = {'clientMac': it['client_mac'], 'apMac': it.get('ap_mac') or '', 'ssidName': it.get('ssid') or '',
                  'radioId': it.get('radio_id') if it.get('radio_id') is not None else 0, 'site': it.get('site') or '',
                  'time': self.cfg['MINUTOS'] * 60 * 1_000_000, 'authType': 4}   # time: duración en microsegundos
        for intento in (1, 2):
            if not self.csrf:
                self.entrar()
            try:
                r = self._pedir('POST', '/%s/api/v2/hotspot/extPortal/auth' % self.id, cuerpo, {'Csrf-Token': self.csrf})
            except urllib.error.HTTPError as e:
                r = {'errorCode': -e.code, 'msg': 'HTTP %s' % e.code}
            except ValueError:   # sesión caducada: el controlador contesta con una página en vez de datos
                r = {'errorCode': -1, 'msg': 'el controlador no ha devuelto datos (sesión caducada)'}
            if r.get('errorCode') == 0:
                return
            if intento == 1:
                self.csrf = None   # la sesión pudo caducar: se entra de nuevo y se reintenta una vez
                continue
            raise RuntimeError('autorizar: %s' % (r.get('msg') or r))


def main():
    cfg = leer_config()
    sb, om = Supabase(cfg), Omada(cfg)
    if '--probar' in sys.argv:
        sb.llamar({'action': 'pending'})
        log('Supabase: bien (función wifi-agent responde y la clave es correcta).')
        om.entrar()
        log('Omada: bien (controlador %s, identificador %s, operador aceptado).' % (cfg['OMADA_URL'], om.id))
        return
    log('Programa de la wifi en marcha. Acceso de %d minutos por dispositivo.' % cfg['MINUTOS'])
    esperas = 0
    while True:
        try:
            for it in sb.llamar({'action': 'pending'}).get('items', []):
                try:
                    om.conceder(it)
                    sb.llamar({'action': 'done', 'id': it['id'], 'ok': True})
                    log('Acceso concedido a', it['client_mac'][-8:])
                except Exception as e:   # un fallo con un dispositivo no frena a los demás
                    log('No se pudo dar acceso a', it['client_mac'][-8:], '->', e)
                    sb.llamar({'action': 'done', 'id': it['id'], 'ok': False, 'error': str(e)})
            esperas = 0
        except Exception as e:
            esperas = min(esperas + 1, 6)
            log('Sin conexión con Supabase (%s). Reintento en %d s.' % (e, 5 * esperas))
            time.sleep(5 * esperas)
        time.sleep(1)


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        pass
