# Pestaña «Aprende» del panel

La guía para el equipo: explica, por temas y con palabras sencillas, cómo funciona cada parte del panel.

- Texto: `admin/learn-content.js` (aquí se edita todo; las instrucciones de formato están al principio del fichero).
- Pintado de la pestaña: `admin/learn.js` y `admin/learn.css`.
- Capturas: `admin/learn/img/*.jpg` (1200 px de ancho, datos de ejemplo, **nunca datos reales**: sueldos, nóminas, clientes…).

## Regla: cada PR que toque el panel actualiza la guía

Si un PR cambia algo de `admin/` (pestañas, botones, textos, permisos, pantallas nuevas):

1. Actualiza el tema que toque en `learn-content.js` (o añade uno nuevo). Mismas palabras que se ven en pantalla.
2. Si cambia cómo se ve, rehaz la captura de ese tema.
3. Sube `updated` (fecha) en `learn-content.js` y los `?v=` de `learn.js`, `learn-content.js` y `learn.css` en `admin/index.html`.
4. Si cambia un permiso, revisa los temas de «Equipo y cuenta».

## Cómo se hacen las capturas

Con Chrome en modo «headless» sobre una copia de `admin/index.html` con la base de datos simulada
(datos inventados: personas, clientes, productos y reservas de ejemplo). Esa copia **no se sube al repositorio**
(se borra al terminar); por eso las capturas son ficheros fijos. Para rehacer una, se vuelve a montar esa copia
con datos de ejemplo y se guarda en `admin/learn/img/<nombre>.jpg`.
