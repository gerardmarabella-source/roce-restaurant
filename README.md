# ROCE — Restaurant & Cocktails

Sitio web de ROCE, restaurante/brunch/coctelería en Gran Vía Marqués del
Túria 16, Valencia.

Sitio estático (HTML/CSS/JS sin dependencias de build).

## Desarrollo local

```bash
python3 -m http.server 8420
```

Luego abre `http://localhost:8420`.

## Páginas para buscadores (`tools/seo/`)

Las páginas `/brunch-valencia/`, `/restaurante-valencia/`, `/carta/…`, `/en/…`, etc., el `sitemap.xml`,
`llms.txt` y los datos estructurados **se generan**; no se editan a mano.

- Textos: `tools/seo/content.py`. Datos del negocio (dirección, horarios, teléfono): `tools/seo/negocio.json`.
- Cartas: restaurante desde `carta/carta-data.js`; brunch desde `menu.js` de la app y la base de datos (precio y disponibilidad).
- Generar en local: `python3 tools/seo/build.py`. En GitHub se regeneran solas cada día y al cambiar la carta.
- Si cambian los horarios, hay que actualizar `negocio.json` **y** la ficha de Google.
