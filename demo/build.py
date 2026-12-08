#!/usr/bin/env python3
"""Genera demo/index.html a partir del panel real (admin/index.html de la rama de ausencias) apuntando a la base falsa."""
import subprocess, re, pathlib, sys
# Uso: python3 demo/build.py [rama]   (sin rama, lee los archivos actuales de admin/)
root = pathlib.Path(__file__).resolve().parent.parent
ref = sys.argv[1] if len(sys.argv) > 1 else None
def show(path):
    if ref is None:
        return (root / path).read_text()
    return subprocess.run(['git', 'show', ref + ':' + path], cwd=root, capture_output=True, text=True, check=True).stdout
html = show('admin/index.html')
(root / 'demo' / 'hr.js').write_text(show('admin/hr.js'))
(root / 'demo' / 'learn-content.js').write_text(show('admin/learn-content.js'))
html = html.replace('<script src="/eventos/config.js?v=2"></script>', '<script src="/demo/engine.js"></script><script src="/demo/data.js"></script>')
html = re.sub(r'/admin/hr\.js\?v=\d+', '/demo/hr.js?v=1', html)
html = re.sub(r'/admin/learn-content\.js\?v=\d+', '/demo/learn-content.js?v=1', html)
banner = ('<div id="demoBar" style="position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#111;color:#fff;font:600 13px/1.3 Helvetica,Arial,sans-serif;'
          'padding:8px 14px;display:flex;gap:12px;align-items:center;justify-content:center;flex-wrap:wrap;text-align:center">'
          '<span style="background:#e8b923;color:#111;border-radius:4px;padding:2px 8px;font-weight:800;letter-spacing:.06em">DEMO</span>'
          '<span>Datos inventados · puedes tocar todo, no se guarda nada</span>'
          '<button type="button" onclick="location.reload()" style="background:#fff;color:#111;border:0;border-radius:4px;padding:4px 10px;font:inherit;cursor:pointer">Volver a empezar</button></div>'
          '<style>body{padding-bottom:44px}#mtLive{display:none!important}</style>')
html = html.replace('</body>', banner + '</body>', 1)
html = html.replace('<title>', '<title>DEMO · ', 1)

html = html.replace('</body>', '<script>document.getElementById("logout").addEventListener("click",function(){setTimeout(function(){location.reload()},0)})</script></body>', 1)
(root / 'demo' / 'index.html').write_text(html)
print('ok', len(html))
