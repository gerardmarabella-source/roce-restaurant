# Panel ROCE (`/admin`)

Página única (`index.html`) sin compilar: cada archivo es un módulo que cuelga de `window.ROCE_ADMIN`.

| Archivo | Qué es |
|---|---|
| `index.html` | Solo el marcado (pantallas, formularios estáticos) y la carga de estilos y scripts. |
| `base.css` | Estilos base del panel (cabecera, pestañas, tarjetas, formularios, ventanas). |
| `mesas.css` · `stock.css` · `hr.css` · `learn.css` | Estilos de cada módulo. |
| `pro.css` | Capa de diseño final (se carga la última): aspecto común, accesibilidad, objetivos táctiles. |
| `ui.js` | Piezas compartidas: `ROCE_ADMIN.ui.modal` (ventana accesible: Esc, foco, Tab). Se carga primero. |
| `app.js` | Núcleo: sesión, API, permisos y las pestañas Eventos, Reservas, Asistencia, Listas y Equipo. |
| `directo.js` | Canal en directo (Supabase Realtime) para todo el panel. |
| `mesas.js` · `mesas-stats.js` | RoceCover (reservas de mesa) y sus estadísticas. |
| `stock.js` | Trastienda (compras, entradas, inventario, márgenes, caja). |
| `hr.js` · `crew-panel.js` | Personal (RRHH) y portal del equipo. |
| `learn-content.js` · `learn.js` · `learn/` | Pestaña Aprende (guía con capturas). |

## Reglas
- Cada cambio visible en `admin/` actualiza la guía de `learn-content.js`.
- Al tocar un archivo, sube su `?v=` en `index.html` (la caché del navegador).
- Las ventanas emergentes se crean con `ROCE_ADMIN.ui.modal`, no con copias propias.
- Todo control de formulario lleva etiqueta (`<label>`) o `aria-label`.
