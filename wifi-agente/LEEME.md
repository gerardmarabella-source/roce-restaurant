# Programa del local de la wifi (Roce_Cliente)

Da internet a quien pone su email en https://roce.es/wifi/. Solo hace llamadas de salida (no abre puertos).
Debe estar en un ordenador del local **siempre encendido** y en la misma red que el controlador Omada.

## Puesta en marcha
1. En Supabase: ejecutar `supabase/wifi_acceso.sql`, publicar las funciones `wifi-portal` (actualizada) y `wifi-agent` (nueva), y crear el secreto `WIFI_AGENT_KEY` (una clave larga inventada, p. ej. `openssl rand -hex 24`).
2. En el controlador Omada: crear una cuenta **Hotspot Operator** (Hotspot → Operator Accounts), distinta de la de administrador.
3. En el ordenador del local: copiar esta carpeta, copiar `wifi-agente.env.example` a `wifi-agente.env` y rellenarlo (la clave anon está en `eventos/config.js`).
4. Comprobar: `python3 wifi_agente.py --probar` (debe decir «bien» dos veces). Luego `python3 wifi_agente.py`.
5. Que arranque solo al encender el ordenador (tarea programada en Windows / `launchd` en Mac / servicio en Linux).
6. Solo entonces, en Omada: crear el portal «Portal externo» sobre la red `ROCE_Clientes` apuntando a `https://roce.es/wifi/`, con «pre-authentication access» a `roce.es` y `lhwmtknmjmhktpkcngyz.supabase.co`.

Si el programa se para, quien conecte a `ROCE_Clientes` verá la página, pondrá el email y a los 20 s le saldrá un aviso de que tarda (el email sí queda guardado).

## En un ordenador con Windows del local

1. Copia esta carpeta entera (incluido `wifi-agente.env`, que lleva claves: bórrala del USB después) al ordenador.
2. Si no tiene Python, instálalo desde python.org.
3. Doble clic en `instalar-windows.bat`. Queda arrancando solo, sin ventana; el registro está en `%LOCALAPPDATA%\roce-wifi\registro.log`.
4. Para quitarlo: Programador de tareas → «ROCE wifi» → Eliminar.

El ordenador tiene que estar encendido, con la sesión iniciada y en la red del local (no en la de clientes).
