#!/usr/bin/env python3
"""Genera las páginas públicas de ROCE (ES/EN), las cartas en HTML, sitemap.xml, llms.txt y los datos estructurados.
Uso: python3 tools/seo/build.py   (sin dependencias; necesita node o el jsc de macOS para leer las cartas)."""
import datetime, html, json, os, re, sys
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sources
from content import PAGES, SLUGS, NAV

ROOT = sources.ROOT
B = json.load(open(os.path.join(ROOT, 'tools', 'seo', 'negocio.json'), encoding='utf-8'))
SITE = B['url']
TODAY = datetime.datetime.now(ZoneInfo('Europe/Madrid')).date().isoformat()
PID, OID, WID = SITE + '/#place', SITE + '/#org', SITE + '/#website'
OGIMG = SITE + '/assets/meta/og-image.png'
CSSV, JSV = '1', '1'

PHOTOS = {
    'fiesta': ('fiesta-roce-valencia', 'Noche en ROCE: un chico baila con los brazos en alto junto a una pared de hormigón', 'Night at ROCE: a young man dancing with his arms up next to a concrete wall', 1920, 1080),
    'coctel': ('cocteleria-roce-valencia', 'Cóctel de ROCE en vaso bajo, envuelto y a contraluz sobre fondo negro', 'ROCE cocktail in a short glass, wrapped and backlit on a black background', 2400, 1350),
}

ALG = {  # claves de la carta del restaurante
    'es': dict(gluten='Gluten', sesamo='Sésamo', huevo='Huevo', altramuces='Altramuces', frutos='Frutos de cáscara', cacahuete='Cacahuete', mostaza='Mostaza', leche='Leche', crustaceos='Crustáceos', soja='Soja', pescado='Pescado', sulfitos='Sulfitos', apio='Apio', moluscos='Moluscos'),
    'en': dict(gluten='Gluten', sesamo='Sesame', huevo='Egg', altramuces='Lupin', frutos='Tree nuts', cacahuete='Peanut', mostaza='Mustard', leche='Milk', crustaceos='Crustaceans', soja='Soy', pescado='Fish', sulfitos='Sulphites', apio='Celery', moluscos='Molluscs'),
}
SECTION_EN = {'Con las manos': 'Hands on', 'Del mar': 'From the sea', 'Brasa': 'From the grill', 'Para acompañar': 'Sides', 'Primeros': 'Starters', 'Segundos': 'Mains', 'Postres': 'Desserts',
              'Entrantes': 'Starters', 'Principal': 'Main', 'Bienvenida': 'Welcome', 'Primer bocado': 'First bite', 'Platos principales': 'Mains', 'Prepostre': 'Pre-dessert', 'Postre': 'Dessert',
              'Cócteles clásicos': 'Classic cocktails', 'Cócteles de autor': 'Signature cocktails', 'Cócteles sin alcohol': 'Alcohol-free cocktails', 'Por copas': 'By the glass', 'Blancos': 'White', 'Rosados': 'Rosé',
              'Espumosos': 'Sparkling', 'Tintos': 'Red', 'Ginebras': 'Gin', 'Ron': 'Rum', 'Licores': 'Liqueurs', 'Chupitos': 'Shots', 'Cervezas': 'Beer', 'Vermuts': 'Vermouth', 'Refrescos': 'Soft drinks', 'Aguas': 'Water'}
LEAD_EN = {'A elegir uno': 'Choose one', 'Al centro de la mesa': 'For the table'}
FOOT_EN = {'60€ Incluye postre, dos bebidas y una botella de vino para 4 personas': '€60 · dessert, two drinks and a bottle of wine, for 4 people'}

TX = {
    'es': dict(book='Reservar', home='Inicio', allergens='Alérgenos', ask='Los precios incluyen IVA según la carta vigente. Consulta con el equipo cualquier alergia o intolerancia.', veg='Vegetariano', vegan='Vegano', add='Extras', glass='copa', shot='chupito',
               events='Próximos eventos', free='Entrada libre', more='Ver detalles', hours_coffee='Brunch, bakery y café', hours_lunch='Restaurante · comidas', hours_dinner='Restaurante · cenas y copas', daily='Todos los días', weds='Miércoles a sábado', arrive='reservas de {} a {}',
               map='Ver el mapa de ROCE en Google Maps', adults='Desde las 20:00, solo mayores de 18 años.', legal=[('Aviso legal', '/aviso-legal.html'), ('Términos', '/terminos.html'), ('Cookies', '/cookies.html'), ('Privacidad', '/privacidad.html')],
               cookie='Usamos una cookie técnica propia para recordar tu elección. Si aceptas, también activamos el Píxel de Meta y Google Tag Manager para medir y mejorar nuestra publicidad y nuestra web.', accept='Aceptar', reject='Rechazar', cookmore='Más información', phone='Teléfono', mail='Correo'),
    'en': dict(book='Book', home='Home', allergens='Allergens', ask='Prices as on the current menu, VAT included. Ask the team about any allergy or intolerance.', veg='Vegetarian', vegan='Vegan', add='Extras', glass='glass', shot='shot',
               events='Upcoming events', free='Free entry', more='Details', hours_coffee='Brunch, bakery & coffee', hours_lunch='Restaurant · lunch', hours_dinner='Restaurant · dinner & drinks', daily='Every day', weds='Wednesday to Saturday', arrive='bookings {} to {}',
               map='See ROCE on Google Maps', adults='From 20:00, over-18s only.', legal=[('Legal notice', '/aviso-legal.html'), ('Terms', '/terminos.html'), ('Cookies', '/cookies.html'), ('Privacy', '/privacidad.html')],
               cookie='We use one technical cookie to remember your choice. If you accept, we also turn on the Meta Pixel and Google Tag Manager to measure and improve our ads and website.', accept='Accept', reject='Reject', cookmore='More information', phone='Phone', mail='Email'),
}


def esc(s):
    return html.escape(str(s), quote=True)


def path_of(key, lang):
    return '/' + SLUGS[key][0 if lang == 'es' else 1]


def url_of(key, lang):
    return SITE + path_of(key, lang)


def price_float(v):
    if isinstance(v, (int, float)):
        return float(v)
    try:
        return float(str(v).replace('+', '').replace(',', '.').strip())
    except ValueError:
        return None


def money(v, lang):
    f = price_float(v)
    if f is None:
        return ''
    s = '%.2f' % f
    return (s.replace('.', ',') + ' €') if lang == 'es' else ('€' + s)


# ───────────────────────── Datos estructurados ─────────────────────────
def business_nodes():
    hrs = [{'@type': 'OpeningHoursSpecification', 'dayOfWeek': h['days'], 'opens': h['opens'], 'closes': h['closes']} for h in (B['hours']['coffee'], B['hours']['dinner'])]
    addr = {'@type': 'PostalAddress', 'streetAddress': B['street'], 'addressLocality': B['city'], 'addressRegion': B['region'], 'postalCode': B['postalCode'], 'addressCountry': B['country']}
    return [
        {'@type': 'WebSite', '@id': WID, 'url': SITE + '/', 'name': 'ROCE', 'alternateName': ['ROCE Valencia', 'somosroce'], 'inLanguage': ['es', 'en'], 'publisher': {'@id': OID}},
        {'@type': 'Organization', '@id': OID, 'name': 'ROCE', 'legalName': B['legalName'], 'url': SITE + '/', 'logo': SITE + '/assets/meta/icon-512.png', 'sameAs': [B['instagram']]},
        {'@type': ['Restaurant', 'CafeOrCoffeeShop', 'BarOrPub'], '@id': PID, 'name': 'ROCE', 'alternateName': ['ROCE - Restaurant & Cocktails', 'ROCE Coffee, Bakery & Kitchen'], 'url': SITE + '/',
         'description': 'Restaurante, brunch, bakery y coctelería en Gran Vía Marqués del Túria, Valencia. Dos plantas: brunch y café de día; restaurante, cócteles y DJ de noche.',
         'parentOrganization': {'@id': OID}, 'image': [OGIMG, SITE + '/assets/seo/fiesta-roce-valencia-1280.jpg'], 'logo': SITE + '/assets/meta/icon-512.png',
         'telephone': B['phone'], 'email': B['email'], 'address': addr, 'geo': {'@type': 'GeoCoordinates', 'latitude': B['lat'], 'longitude': B['lng']}, 'hasMap': B['maps'],
         'openingHoursSpecification': hrs, 'priceRange': B['priceRange'], 'currenciesAccepted': 'EUR', 'servesCuisine': ['Brunch', 'Cocina a la brasa', 'Cócteles'],
         'acceptsReservations': B['reservas'], 'hasMenu': url_of('menu', 'es'), 'sameAs': [B['instagram']]},
    ]


def ld(graph):
    return '<script type="application/ld+json">\n' + json.dumps({'@context': 'https://schema.org', '@graph': graph}, ensure_ascii=False, indent=1).replace('</', '<\\/') + '\n</script>'


# ───────────────────────── Cartas ─────────────────────────
def item_li(name, price, desc='', tags=(), note=''):
    return ('<li><div class="mi"><h4>%s%s</h4><span class="mp">%s</span></div>%s%s</li>' % (
        esc(name), (' <small>%s</small>' % esc(note)) if note else '', esc(price), ('<p>%s</p>' % esc(desc)) if desc else '',
        ('<p class="mt">%s</p>' % esc(' · '.join(tags))) if tags else ''))


def schema_item(name, desc, price):
    node = {'@type': 'MenuItem', 'name': name}
    if desc:
        node['description'] = desc
    if price_float(price) is not None:
        node['offers'] = {'@type': 'Offer', 'price': '%.2f' % price_float(price), 'priceCurrency': 'EUR'}
    return node


def render_restaurant(tabs, ids, lang):
    out, sections = [], []
    for tid in ids:
        tab = next((t for t in tabs if t['id'] == tid), None)
        if not tab:
            continue
        label = tab['label'][lang]
        out.append('<h2 id="%s">%s</h2>' % (tid, esc(label)))
        for p in tab.get('prices') or []:
            out.append('<p class="mset"><b>%s</b> · %s</p>' % (money(p['n'], lang), esc(p[lang])))
        foot = (tab.get('foot') or {}).get(lang, '')
        if lang == 'en':
            foot = FOOT_EN.get((tab.get('foot') or {}).get('es', ''), foot)
        if foot:
            out.append('<p class="mset">%s</p>' % esc(foot))
        for s in tab['sections']:
            title = s['t'] if lang == 'es' else SECTION_EN.get(s['t'], s['t'])
            title = title + (' · %s' % (s['lead'] if lang == 'es' else LEAD_EN.get(s['lead'], s['lead'])) if s.get('lead') else '')
            lis, nodes, grape = [], [], ''
            for it in s['items']:
                if it.get('g'):
                    lis.append('<li class="mg">%s</li>' % esc(it['g']))
                    continue
                desc = (it.get(lang) or it.get('es') or '') or it.get('sub', '')
                tags = [ALG[lang].get(a, a) for a in it.get('al', [])]
                tags = [TX[lang]['allergens'] + ': ' + ', '.join(tags)] if tags else []
                cols = s.get('cols') or []
                if len(cols) > 1:
                    price = ' · '.join('%s %s' % (TX[lang]['glass' if c == 'copa' else 'shot'], money(it.get('p2') if c == 'chupito' else it.get('p'), lang)) for c in cols if money(it.get('p2') if c == 'chupito' else it.get('p'), lang))
                else:
                    price = money(it.get('p'), lang)
                note = it.get('q', '')
                if lang == 'en':
                    note = note.replace('para 4 personas', 'serves 4').replace('ud.', 'pc.')
                lis.append(item_li(it['n'], price, desc, tags, note))
                nodes.append(schema_item(it['n'], desc, it.get('p')))
            out.append('<h3>%s</h3><ul class="menu-list">%s</ul>' % (esc(title), ''.join(lis)))
            sections.append({'@type': 'MenuSection', 'name': '%s · %s' % (label, title), 'hasMenuItem': nodes})
        if tab.get('note'):
            out.append('<p class="mnote">%s</p>' % esc(tab['note'][lang]))
    return ''.join(out), sections


def render_brunch(carta, lang):
    out, sections = [], []
    alg = {a['n']: a[lang] for a in carta['allergens']}
    for sec in carta['sections']:
        if sec['id'] in ('drinks', 'wines', 'spirits'):
            continue
        out.append('<h2 id="%s">%s</h2>' % (sec['id'], esc(sec['title'][lang])))
        for group in sec.get('groups', []):
            for block in group['blocks']:
                if not block.get('items'):
                    continue
                title = block['title'][lang]
                note = (block.get('note') or {}).get(lang, '')
                lis, nodes = [], []
                for it in block['items']:
                    name = it['name']
                    if it.get('code') and name == it['code']:
                        name = ('Tostada ' if lang == 'es' else 'Toast ') + name
                    desc = it.get(lang) or it.get('es') or ''
                    tags = []
                    diet = it.get('diet') or []
                    if 'vegan' in diet:
                        tags.append(TX[lang]['vegan'])
                    elif 'veg' in diet:
                        tags.append(TX[lang]['veg'])
                    al = [alg[n] for n in it.get('al', []) if n in alg]
                    if al:
                        tags.append(TX[lang]['allergens'] + ': ' + ', '.join(al))
                    lis.append(item_li(name, money(it.get('price'), lang), desc, tags))
                    nodes.append(schema_item(name, desc, it.get('price')))
                extra = ''
                ex = block.get('extras')
                if ex:
                    rows = ['%s %s' % (e[0][lang], ('+' + money(e[1], lang)) if money(e[1], lang) else '') for e in ex['list']]
                    extra = '<p class="mnote">%s: %s</p>' % (esc(ex['title'][lang]), esc(' · '.join(r.strip() for r in rows)))
                out.append('<h3>%s</h3>%s<ul class="menu-list">%s</ul>%s' % (esc(title), ('<p class="mnote">%s</p>' % esc(note)) if note else '', ''.join(lis), extra))
                sections.append({'@type': 'MenuSection', 'name': title, 'hasMenuItem': nodes})
    return ''.join(out), sections


HIGHLIGHTS = {'brunch': ['Tostadas', 'Açaí & Yogur', 'Sándwiches', 'Pokes'], 'restaurant': ['starters', 'del-mar', 'brasa'], 'cocktails': ['Cócteles de autor']}


def highlights(kind, data, lang):
    """Unos pocos platos con precio, sacados de la carta vigente."""
    rows = []
    if kind == 'brunch':
        for sec in data['brunch']['sections']:
            for g in sec.get('groups', []):
                for b in g['blocks']:
                    if (b.get('key') or b['title']['es']) in HIGHLIGHTS['brunch']:
                        for it in b.get('items', [])[:2]:
                            name = it['name'] if it['name'] != it.get('code') else ('Tostada ' if lang == 'es' else 'Toast ') + it['name']
                            rows.append(item_li(name, money(it.get('price'), lang), it.get(lang) or it.get('es', '')))
    else:
        tab = next(t for t in data['restaurant'] if t['id'] == ('menu' if kind == 'restaurant' else 'cocteles'))
        for s in tab['sections']:
            if (kind == 'restaurant' and s['h'] in HIGHLIGHTS['restaurant']) or (kind == 'cocktails' and s['t'] in HIGHLIGHTS['cocktails']):
                for it in s['items'][:2 if kind == 'restaurant' else 5]:
                    rows.append(item_li(it['n'], money(it.get('p'), lang), it.get(lang) or it.get('es', '')))
    return '<ul class="menu-list is-hl">%s</ul>' % ''.join(rows)


# ───────────────────────── Página ─────────────────────────
def link_for(token, lang):
    if token == 'book':
        return '/reservas/#restaurant-cocktails'
    if token == 'maps':
        return B['maps']
    if token == 'directions':
        return B['directions']
    if token == 'wa':
        msg = 'Hola! Nos gustaría organizar un grupo o evento en ROCE.' if lang == 'es' else 'Hi! We would like to organise a group or event at ROCE.'
        from urllib.parse import quote
        return 'https://wa.me/%s?text=%s' % (B['whatsapp'], quote(msg))
    if token == 'mail':
        return 'mailto:' + B['email']
    return path_of(token, lang)


def fill(text, lang):
    """Sustituye {brunch}, {book}, {resena}… por sus enlaces."""
    def rep(m):
        k = m.group(1)
        if k == 'resena':
            return '/resena'
        return link_for(k, lang) if k in SLUGS or k == 'book' else m.group(0)
    return re.sub(r'\{([a-z_]+)\}', rep, text)


def hours_table(lang):
    t, h = TX[lang], B['hours']
    rows = [(t['hours_coffee'], t['daily'], '%s–%s' % (h['coffee']['opens'], h['coffee']['closes'])),
            (t['hours_lunch'], t['daily'], t['arrive'].format(*h['lunchArrivals'])),
            (t['hours_dinner'], t['weds'], '%s–%s · %s' % (h['dinner']['opens'], h['dinner']['closes'], t['arrive'].format(*h['dinnerArrivals'])))]
    return '<table class="hours">%s</table><p class="mnote">%s</p>' % (''.join('<tr><th>%s</th><td>%s</td><td>%s</td></tr>' % r for r in rows), t['adults'])


def address_block(lang):
    t = TX[lang]
    return ('<address><b>ROCE</b><br>%s<br>%s %s, España<br>%s: <a href="tel:%s">%s</a><br>%s: <a href="mailto:%s">%s</a><br>Instagram: <a href="%s" rel="noopener">@somosroce</a></address>'
            % (B['street'], B['postalCode'], B['city'], t['phone'], B['phone'], B['phoneText'], t['mail'], B['email'], B['email'], B['instagram']))


def picture(key, lang):
    name, alt_es, alt_en, w, h = PHOTOS[key]
    base = '/assets/seo/' + name
    return ('<figure class="ph"><picture><source type="image/avif" srcset="%(b)s-640.avif 640w, %(b)s-1280.avif 1280w" sizes="(max-width: 860px) 100vw, 820px">'
            '<source type="image/webp" srcset="%(b)s-640.webp 640w, %(b)s-1280.webp 1280w" sizes="(max-width: 860px) 100vw, 820px">'
            '<img src="%(b)s-1280.jpg" width="1280" height="720" alt="%(a)s" loading="eager" fetchpriority="high" decoding="async"></picture></figure>') % {'b': base, 'a': esc(alt_es if lang == 'es' else alt_en)}


def events_block(evs, lang):
    if not evs:
        return '', []
    items, nodes = [], []
    for e in evs[:4]:
        start = datetime.datetime.fromisoformat(e['starts_at']).astimezone(ZoneInfo('Europe/Madrid'))
        title = e['title_en' if lang == 'en' else 'title_es'].strip()
        place = e['place_en' if lang == 'en' else 'place_es']
        url = '/eventos/evento/?e=' + e['id']
        items.append('<li><a href="%s"><b>%s</b></a><br><time datetime="%s">%s</time> · %s%s</li>' % (
            url, esc(title), start.isoformat(), start.strftime('%d/%m/%Y · %H:%M'), esc(place), (' · ' + TX[lang]['free']) if not e.get('price_cents') else ''))
        node = {'@type': 'Event', 'name': title, 'startDate': start.isoformat(), 'endDate': (start + datetime.timedelta(hours=float(e.get('duration_h') or 4))).isoformat(),
                'eventStatus': 'https://schema.org/EventScheduled', 'eventAttendanceMode': 'https://schema.org/OfflineEventAttendanceMode', 'url': SITE + url,
                'location': {'@id': PID}, 'organizer': {'@id': OID}}
        if e.get('image_url'):
            node['image'] = e['image_url']
        if not e.get('price_cents'):
            node['isAccessibleForFree'] = True
        nodes.append(node)
    return '<h2>%s</h2><ul class="events">%s</ul>' % (TX[lang]['events'], ''.join(items)), nodes


def render_blocks(p, data):
    lang, out, extra_ld = p['lang'], [], []
    for block in p['blocks']:
        kind = block[0]
        if kind == 'h2':
            out.append('<h2>%s</h2>' % block[1])
        elif kind == 'p':
            out.append('<p>%s</p>' % fill(block[1], lang))
        elif kind == 'list':
            out.append('<ul>%s</ul>' % ''.join('<li>%s</li>' % fill(x, lang) for x in block[1]))
        elif kind == 'faq':
            out.append('<div class="faq">%s</div>' % ''.join('<h3>%s</h3><p>%s</p>' % (q, fill(a, lang)) for q, a in block[1]))
            if p['kind'] == 'FAQPage':
                extra_ld.append({'@type': 'FAQPage', '@id': url_of(p['key'], lang) + '#faq', 'mainEntity': [
                    {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': re.sub(r'<[^>]+>', '', fill(a, lang))}} for q, a in block[1]]})
        elif kind == 'cta':
            out.append('<div class="cta">%s</div>' % ''.join('<a class="btn%s" href="%s">%s</a>' % ('' if i == 0 else ' is-ghost', esc(link_for(t, lang)), esc(l)) for i, (l, t) in enumerate(block[1])))
        elif kind == 'photo':
            out.append(picture(block[1], lang))
        elif kind == 'address':
            out.append(address_block(lang))
        elif kind == 'hours':
            out.append(hours_table(lang))
        elif kind == 'map':
            out.append('<div class="map"><iframe title="%s" src="https://www.openstreetmap.org/export/embed.html?bbox=%f%%2C%f%%2C%f%%2C%f&amp;layer=mapnik&amp;marker=%f%%2C%f" loading="lazy"></iframe></div><p class="mnote"><a href="%s">%s</a></p>'
                       % (TX[lang]['map'], B['lng'] - 0.004, B['lat'] - 0.0022, B['lng'] + 0.004, B['lat'] + 0.0022, B['lat'], B['lng'], B['maps'], TX[lang]['map']))
        elif kind == 'events':
            markup, nodes = events_block(data['events'], lang)
            out.append(markup)
            extra_ld += nodes
        elif kind == 'highlights':
            out.append(highlights(block[1], data, lang))
        elif kind == 'carta':
            key = block[1]
            if key == 'menu':
                cards = [('menu_brunch', 'Brunch, desayunos y bakery' if lang == 'es' else 'Brunch, breakfast & bakery'), ('menu_restaurant', 'Restaurante' if lang == 'es' else 'Restaurant'), ('menu_cocktails', 'Cócteles, vinos y copas' if lang == 'es' else 'Cocktails, wine & spirits')]
                out.append('<div class="cta is-col">%s</div>' % ''.join('<a class="btn" href="%s">%s</a>' % (path_of(k, lang), v) for k, v in cards))
                continue
            if key == 'menu_brunch':
                markup, sections = render_brunch(data['brunch'], lang)
            else:
                ids = ['menu', 'menufijo', 'celebracion', 'postres', 'nochevieja'] if key == 'menu_restaurant' else ['cocteles', 'vinos', 'destilados', 'bebidas']
                markup, sections = render_restaurant(data['restaurant'], ids, lang)
            out.append(markup + '<p class="mnote">%s</p>' % TX[lang]['ask'])
            out.append('<div class="cta">%s</div>' % ('<a class="btn" href="%s">%s</a>' % (('https://app.roce.es', 'Pedir desde la app' if lang == 'es' else 'Order in the app') if key == 'menu_brunch' else (link_for('book', lang), 'Reservar mesa' if lang == 'es' else 'Book a table'))))
            extra_ld.append({'@type': 'Menu', '@id': url_of(key, lang) + '#menu', 'name': p['h1'], 'inLanguage': lang, 'url': url_of(key, lang), 'hasMenuSection': sections})
    return '\n'.join(out), extra_ld


def head_links(key, lang):
    es, en = url_of(key, 'es'), url_of(key, 'en')
    return ('<link rel="canonical" href="%s">\n<link rel="alternate" hreflang="es" href="%s">\n<link rel="alternate" hreflang="en" href="%s">\n<link rel="alternate" hreflang="x-default" href="%s">'
            % (url_of(key, lang), es, en, es))


def document(p, data):
    lang, key, t = p['lang'], p['key'], TX[p['lang']]
    body, extra = render_blocks(p, data)
    url = url_of(key, lang)
    crumbs = [(t['home'], url_of('home', lang))]
    if key.startswith('menu_'):
        crumbs.append(('Carta' if lang == 'es' else 'Menu', url_of('menu', lang)))
    if key != 'home':
        crumbs.append((p['h1'], url))
    webpage = {'@type': p['kind'] if p['kind'] != 'FAQPage' else 'WebPage', '@id': url + '#webpage', 'url': url, 'name': p['title'], 'description': p['desc'], 'inLanguage': lang, 'isPartOf': {'@id': WID}, 'about': {'@id': PID}}
    graph = business_nodes() + [webpage]
    if len(crumbs) > 1:
        graph.append({'@type': 'BreadcrumbList', '@id': url + '#breadcrumb', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': u} for i, (n, u) in enumerate(crumbs)]})
    graph += extra
    nav = ''.join('<a href="%s"%s>%s</a>' % (path_of(k, lang), ' aria-current="page"' if k == key else '', v) for k, v in NAV[lang])
    other = 'en' if lang == 'es' else 'es'
    switch = '<a href="%s" hreflang="%s" lang="%s">%s</a>' % (path_of(key, other), other, other, 'English' if other == 'en' else 'Español')
    foot_nav = nav + ''.join('<a href="%s">%s</a>' % (path_of(k, lang), v) for k, v in ([('about', 'Sobre ROCE'), ('faq', 'Preguntas frecuentes')] if lang == 'es' else [('about', 'About ROCE'), ('faq', 'FAQ')]))
    logo = 'roce-horizontal-white.svg' if p['theme'] == 'night' else 'roce-horizontal-black.svg'
    return f'''<!DOCTYPE html>
<html lang="{lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="format-detection" content="telephone=no, address=no, email=no, date=no">
<title>{esc(p['title'])}</title>
<meta name="description" content="{esc(p['desc'])}">
{head_links(key, lang)}
<meta property="og:type" content="website">
<meta property="og:site_name" content="ROCE">
<meta property="og:locale" content="{'es_ES' if lang == 'es' else 'en_GB'}">
<meta property="og:title" content="{esc(p['title'])}">
<meta property="og:description" content="{esc(p['desc'])}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{OGIMG}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="{'#0a0a0a' if p['theme'] == 'night' else '#ffffff'}">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" href="/assets/meta/favicon-32.png" sizes="32x32">
<link rel="apple-touch-icon" href="/assets/meta/apple-touch-icon.png">
<link rel="preload" href="/assets/fonts/HelveticaNeue-Bold.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/styles.css?v=80">
<link rel="stylesheet" href="/seo.css?v={CSSV}">
{ld(graph)}
</head>
<body class="seo is-{p['theme']}"{(' data-track="%s"' % p['event']) if p['event'] else ''}>
<a class="skip" href="#main">{'Ir al contenido' if lang == 'es' else 'Skip to content'}</a>
<header class="sh">
  <a class="sh-logo" href="{path_of('home', lang)}" aria-label="ROCE — {t['home']}"><img src="/assets/logo/{logo}" alt="ROCE" width="120" height="30"></a>
  <a class="btn sh-book" href="{link_for('book', lang)}">{t['book']}</a>
  <nav class="sh-nav" aria-label="{'Principal' if lang == 'es' else 'Main'}">{nav}</nav>
</header>
<main id="main">
<h1>{esc(p['h1'])}</h1>
<p class="lead">{p['lead']}</p>
{body}
</main>
<footer class="sf">
  <nav aria-label="{'Secciones' if lang == 'es' else 'Sections'}">{foot_nav}</nav>
  {address_block(lang)}
  <p class="sf-lang">{switch}</p>
  <p class="sf-legal">{' · '.join('<a href="%s">%s</a>' % (u, n) for n, u in t['legal'])}</p>
</footer>
<div class="cookie-banner" id="cookieBanner">
  <p class="cookie-text"><span>{t['cookie']}</span> <a href="/cookies.html">{t['cookmore']}</a>.</p>
  <div class="cookie-actions"><button class="cookie-reject" id="cookieReject">{t['reject']}</button><button class="cookie-accept" id="cookieAccept">{t['accept']}</button></div>
</div>
<script src="/cookies.js?v=6"></script>
<script src="/track.js?v={JSV}" defer></script>
<script src="/brand.js?v=1" defer></script>
</body>
</html>
'''


# ───────────────────────── Escritura ─────────────────────────
def write(rel, text):
    path = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
    if os.path.exists(path) and open(path, encoding='utf-8').read() == text:
        return False
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)
    return True


def between(rel, name, content):
    path = os.path.join(ROOT, rel)
    s = open(path, encoding='utf-8').read()
    a, b = '<!-- seo:%s -->' % name, '<!-- /seo:%s -->' % name
    if a not in s or b not in s:
        raise SystemExit('Faltan las marcas %s en %s' % (name, rel))
    new = s[:s.index(a) + len(a)] + '\n' + content + '\n' + s[s.index(b):]
    return write(rel, new)


def old_lastmods():
    try:
        s = open(os.path.join(ROOT, 'sitemap.xml'), encoding='utf-8').read()
    except OSError:
        return {}
    return dict(re.findall(r'<loc>([^<]+)</loc>\s*<lastmod>([^<]+)</lastmod>', s))


def llms(data):
    brunch = data['brunch']
    head = ('# ROCE\n\n> Restaurante, brunch, bakery y coctelería en Gran Vía Marqués del Túria 16, 46005 Valencia (L’Eixample, cerca de Ruzafa), España. '
            'Dos plantas: brunch y café de día (todos los días 9:00–20:00, sin reserva); restaurante, cócteles y DJ de noche (cenas de miércoles a sábado hasta las 02:00, +18 desde las 20:00). '
            'Comidas del restaurante todos los días con reserva de 13:00 a 15:30.\n\nTeléfono: %s · %s · Reservas: %s · Instagram: %s\nRestaurant, brunch and cocktail bar in Valencia. English pages under %s/en/\n\n') % (B['phone'], B['email'], B['reservas'], B['instagram'], SITE)
    links = '## Páginas\n\n' + ''.join('- [%s](%s): %s\n' % (p['h1'], url_of(p['key'], p['lang']), p['desc']) for (k, l), p in PAGES.items() if l == 'es')
    links += '\n## English\n\n' + ''.join('- [%s](%s): %s\n' % (p['h1'], url_of(p['key'], p['lang']), p['desc']) for (k, l), p in PAGES.items() if l == 'en')
    full = head + links + '\n## Carta de brunch (precios en EUR)\n'
    for sec in brunch['sections']:
        if sec['id'] in ('drinks', 'wines', 'spirits'):
            continue
        for g in sec.get('groups', []):
            for b in g['blocks']:
                if b.get('items'):
                    full += '\n### %s\n' % b['title']['es'] + ''.join('- %s · %s%s\n' % (i['name'], money(i.get('price'), 'es'), (': ' + i['es']) if i.get('es') else '') for i in b['items'])
    for tab in data['restaurant']:
        if tab['id'] in ('destilados', 'vinos'):
            continue
        full += '\n## %s (restaurante)\n' % tab['label']['es']
        for s in tab['sections']:
            full += '\n### %s\n' % s['t'] + ''.join('- %s%s%s\n' % (i['n'], (' · ' + money(i.get('p'), 'es')) if money(i.get('p'), 'es') else '', (': ' + i['es']) if i.get('es') else '') for i in s['items'] if not i.get('g'))
    return head + links + '\n[Versión completa con la carta](%s/llms-full.txt)\n' % SITE, full


def main():
    data = {'restaurant': sources.restaurant_carta(TODAY), 'brunch': sources.brunch_carta(), 'events': sources.events(TODAY)}
    changed, urls = [], {}
    for (key, lang), p in PAGES.items():
        rel = path_of(key, lang).lstrip('/') + 'index.html'
        if write(rel, document(p, data)):
            changed.append(rel)
        urls[url_of(key, lang)] = rel

    # Portada y reservas: solo se reescribe el bloque de datos estructurados (la misma entidad que en el resto).
    home_page = {'@type': 'WebPage', '@id': SITE + '/#webpage', 'url': SITE + '/', 'name': 'ROCE | Restaurante, Brunch y Cócteles en Valencia', 'inLanguage': 'es', 'isPartOf': {'@id': WID}, 'about': {'@id': PID}}
    if between('index.html', 'jsonld', ld(business_nodes() + [home_page])):
        changed.append('index.html')
    if between('reservas/index.html', 'jsonld', ld(business_nodes())):
        changed.append('reservas/index.html')
    urls[SITE + '/'] = 'index.html'
    urls[SITE + '/reservas/'] = 'reservas/index.html'
    urls[SITE + '/eventos/'] = 'eventos/index.html'

    old = old_lastmods()
    entries = []
    for url in sorted(urls):
        last = TODAY if urls[url] in changed or url not in old else old[url]
        entries.append('  <url>\n    <loc>%s</loc>\n    <lastmod>%s</lastmod>\n  </url>' % (url, last))
    write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + '\n'.join(entries) + '\n</urlset>\n')
    short, full = llms(data)
    write('llms.txt', short)
    write('llms-full.txt', full)
    print('páginas: %d · URLs en sitemap: %d · cambiadas: %d' % (len(PAGES), len(urls), len(changed)))


if __name__ == '__main__':
    main()
