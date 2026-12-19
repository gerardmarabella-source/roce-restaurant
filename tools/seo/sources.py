"""Lee las cartas de su fuente real: carta/carta-data.js (restaurante) y menu.js de la app + Supabase (brunch)."""
import json, os, re, shutil, subprocess, tempfile, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc'
APP = 'https://app.roce.es'


def fetch(url, headers=None, data=None):
    req = urllib.request.Request(url, headers=dict({'User-Agent': 'roce-seo-build'}, **(headers or {})), data=data)
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode('utf-8')


def eval_js(source, variable):
    """Ejecuta un archivo de datos propio (define window.X) y devuelve X como objeto."""
    with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as f:
        f.write(source)
        path = f.name
    try:
        if shutil.which('node'):
            code = ('const vm=require("vm"),fs=require("fs");const s={window:{}};vm.runInNewContext(fs.readFileSync(%s,"utf8"),s);'
                    'process.stdout.write(JSON.stringify(s.window[%s]))') % (json.dumps(path), json.dumps(variable))
            out = subprocess.check_output(['node', '-e', code])
        else:
            out = subprocess.check_output([JSC, '-e', 'var window={}; load(%s); print(JSON.stringify(window[%s]))' % (json.dumps(path), json.dumps(variable))])
    finally:
        os.unlink(path)
    return json.loads(out.decode('utf-8'))


def config():
    s = open(os.path.join(ROOT, 'eventos', 'config.js'), encoding='utf-8').read()
    return re.search(r"url: '([^']+)'", s).group(1), re.search(r"anonKey: '([^']+)'", s).group(1)  # clave pública (anon)


def rest(path):
    url, key = config()
    return json.loads(fetch(url + '/rest/v1/' + path, {'apikey': key, 'Authorization': 'Bearer ' + key}))


def restaurant_carta(today):
    tabs = eval_js(open(os.path.join(ROOT, 'carta', 'carta-data.js'), encoding='utf-8').read(), 'ROCE_CARTA')
    tabs = [t for t in tabs if not t.get('until') or today < t['until']]
    if sum(len(s['items']) for t in tabs for s in t['sections']) < 50:
        raise SystemExit('La carta del restaurante sale casi vacía: no se publica nada.')
    return tabs


def brunch_carta():
    """Misma fuente que la app: menu.js publicado + precios y disponibilidad vigentes de la base de datos."""
    local = os.environ.get('ROCE_APP_MENU')
    src = open(local, encoding='utf-8').read() if local else fetch(APP + '/menu.js')
    carta = eval_js(src, 'CARTA')
    rows = {r['key']: r for r in rest('app_menu_items?select=key,active,price_cents')}
    total = 0
    for sec in carta['sections']:
        for group in sec.get('groups', []):
            for block in group['blocks']:
                key = block.get('key') or block['title']['es']
                items = []
                for it in block.get('items', []):
                    row = rows.get(key + '|' + (it.get('code') or it['name']))
                    if row:
                        if row.get('active') is False:
                            continue
                        if isinstance(row.get('price_cents'), int) and isinstance(it.get('price'), (int, float)):
                            it['price'] = row['price_cents'] / 100
                    items.append(it)
                block['items'] = items
                total += len(items)
    if total < 40:
        raise SystemExit('La carta de brunch sale casi vacía: no se publica nada.')
    return carta


def events(today):
    try:
        rows = rest('events_public?select=id,title_es,title_en,starts_at,duration_h,place_es,place_en,price_cents,image_url&order=starts_at.asc')
    except Exception as e:  # los eventos son un extra: si fallan, las páginas se generan sin ellos
        print('aviso: no se pudieron leer los eventos:', e)
        return []
    return [r for r in rows if r['starts_at'][:10] >= today]
