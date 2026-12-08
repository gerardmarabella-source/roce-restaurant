# Demo del panel (roce.es/demo)

Copia del panel con **Trastienda** y **Personal** funcionando con datos inventados. No usa la base de datos real ni guarda nada
(todo vive en memoria; al recargar se reinicia). Para enseñar el panel al equipo sin tocar datos reales.

- `engine.js`: base de datos falsa que imita la API de Supabase (filtros, relaciones, disparadores y funciones de Trastienda/Personal),
  respuestas simuladas de la IA y del escáner de albaranes, y almacenamiento propio en memoria (no toca el del navegador).
- `data.js`: los datos inventados, generados respecto al día de hoy.
- `index.html`, `hr.js`, `learn-content.js`: generados con `python3 demo/build.py` a partir de `admin/` (cuando cambie el panel, volver a generarlos).
- No sale en Google (`noindex` y `Disallow: /demo/` en robots.txt).
