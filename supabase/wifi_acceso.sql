-- ROCE · Wifi de clientes (Roce_Cliente) · Cola de accesos: pide el portal, concede el programa del local (wifi-agente).
-- Cuando el cliente pone su email, la función wifi-portal apunta aquí «este dispositivo quiere internet». Un programa pequeño del local
-- (wifi-agente/) pregunta a la función wifi-agent cada segundo, se lo dice al controlador Omada y marca la petición como concedida.
-- La MAC del dispositivo solo vive aquí el tiempo justo (se borra a los 2 días) y nunca se guarda junto al email.
-- Nadie lee ni escribe esta tabla desde el navegador: solo las funciones (clave de servicio). Se puede ejecutar más de una vez.

create table if not exists public.wifi_access_requests (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  client_mac    text not null,
  ap_mac        text,
  ssid          text,
  radio_id      integer,
  site          text,
  authorized_at timestamptz,
  attempts      integer not null default 0,
  last_error    text
);
create index if not exists wifi_access_requests_pending on public.wifi_access_requests (created_at) where authorized_at is null;

alter table public.wifi_access_requests enable row level security;   -- sin políticas: el navegador no puede ni leer ni escribir
revoke all on public.wifi_access_requests from anon, authenticated;
