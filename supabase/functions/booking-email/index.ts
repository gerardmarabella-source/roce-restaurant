// Edge Function de Supabase de ROCE: emails de reservas y facturas (vía Brevo).
// La llama el Database Webhook `booking_email` sobre la tabla `bookings`:
//   · INSERT  → email de confirmación + contacto en las listas de Brevo.
//   · UPDATE  → si payment_status pasa a "refunded": emite el abono (factura rectificativa
//               de la serie A, importes en negativo), la envía adjunta al cliente y la sube a Drive.
//   · UPDATE  → si payment_status pasa a "paid": emite la factura (numeración
//               correlativa en la base de datos), la genera en PDF, la envía
//               adjunta por email y la sube a la carpeta de Drive (Apps Script).
//   · POST {action:"list_sweep"} (lo llaman la página de la lista y un programador cada 5 min): a cada
//     invitado de una lista ya cerrada o validada le envía su entrada con QR. Es público porque solo
//     envía lo que ya tocaba enviar y cada invitado recibe un único email.
// Secretos: BREVO_API_KEY, WEBHOOK_SECRET (= cabecera x-webhook-secret del webhook),
// BREVO_LIST_ATTENDEES, BREVO_LIST_NEWSLETTER, BREVO_ATTR_FIRSTNAME/LASTNAME,
// DRIVE_SCRIPT_URL, DRIVE_SCRIPT_TOKEN; opcionales: MAIL_FROM, MAIL_REPLY_TO,
// ISSUER_NAME, ISSUER_TAX_ID, ISSUER_ADDRESS.
import { createClient } from "npm:@supabase/supabase-js@2";
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";

const BREVO_API_KEY = Deno.env.get("BREVO_API_KEY") ?? "";
const WEBHOOK_SECRET = Deno.env.get("WEBHOOK_SECRET") ?? "";
// Compara secretos sin cortar al primer carácter distinto (tiempo constante), para que no se pueda adivinar poco a poco.
const safeEq = (a: string, b: string): boolean => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const SWEEP_SECRET = Deno.env.get("SWEEP_SECRET") ?? "";   // protege los barridos table_sweep / list_sweep (los envía pg_cron)
const FROM = Deno.env.get("MAIL_FROM") ?? "no-reply@roce.es"; // debe ser un remitente verificado en Brevo
const REPLY_TO = Deno.env.get("MAIL_REPLY_TO") ?? "reservas@roce.es";
// Destino de los avisos al equipo (nueva reserva, entrada, anulación…). Aparte de REPLY_TO a propósito: llegan siempre a reservas@roce.es aunque la respuesta de los clientes vaya a otro buzón.
const STAFF_EMAIL = Deno.env.get("STAFF_NOTIFY_EMAIL") ?? "reservas@roce.es";
// Personas del equipo que han marcado este aviso en RoceCover → Equipo (columna admins.notify). Reciben copia oculta; el buzón de reservas los recibe todos.
async function staffRecipients(key: string): Promise<string[]> {
  if (!key) return [];
  try {
    const { data } = await serviceClient().from("admins").select("email").contains("notify", [key]);
    const base = STAFF_EMAIL.toLowerCase();
    return [...new Set((data ?? []).map((r: any) => String(r.email ?? "").trim().toLowerCase()).filter((e: string) => e && e !== base))];
  } catch (e) { console.error("no se han podido leer los avisos del equipo:", String(e)); return []; }
}
// Los avisos al equipo llevan la misma cabecera con el logo que los emails de clientes (mailShell).
// Envía un aviso al equipo y deja constancia en los registros de la función si Brevo lo rechaza (antes un fallo pasaba en silencio).
async function mailStaff(subject: string, htmlContent: string, key = ""): Promise<void> {
  try {
    const bcc = (await staffRecipients(key)).map((email) => ({ email }));
    const r = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", headers: brevoHeaders, body: JSON.stringify({ sender: { name: "ROCE", email: FROM }, to: [{ email: STAFF_EMAIL }], ...(bcc.length ? { bcc } : {}), subject, htmlContent: mailShell(`<tr><td style="padding:24px 24px 32px;color:#ddd;font:15px/1.6 Arial,sans-serif">${htmlContent}</td></tr>`) }) });
    if (!r.ok) console.error("aviso al equipo no enviado:", r.status, (await r.text()).slice(0, 300), "·", subject);
  } catch (e) { console.error("aviso al equipo no enviado:", String(e), "·", subject); }
}
const LIST_ATTENDEES = Number(Deno.env.get("BREVO_LIST_ATTENDEES") ?? "0");
const LIST_NEWSLETTER = Number(Deno.env.get("BREVO_LIST_NEWSLETTER") ?? "0");
const LIST_RESERVAS = Number(Deno.env.get("BREVO_LIST_RESERVAS") ?? "0"); // lista de Brevo con quien reserva mesa
const DRIVE_SCRIPT_URL = Deno.env.get("DRIVE_SCRIPT_URL") ?? "";
const DRIVE_SCRIPT_TOKEN = Deno.env.get("DRIVE_SCRIPT_TOKEN") ?? "";

// Datos fiscales del emisor de las facturas (revisar con la gestoría).
const ISSUER = {
  name: Deno.env.get("ISSUER_NAME") ?? "BRUNCH DINNER ETC. SL",
  taxId: Deno.env.get("ISSUER_TAX_ID") ?? "B25943804",
  address: Deno.env.get("ISSUER_ADDRESS") ?? "Gran Vía Marqués del Túria, 16, Bajo, Dcha, 46005 Valencia (España)",
  email: "reservas@roce.es",
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const brevoHeaders = { "api-key": BREVO_API_KEY, "content-type": "application/json", accept: "application/json" };

// Registro de correos: cada envío a Brevo (de cualquier tipo) deja una fila en email_log con el destinatario, el asunto y el resultado,
// para verlo en RoceCover (reserva → «Correos enviados») y comprobar después si llegó. Si el registro falla, el correo sale igual.
const realFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = (async (input: any, init?: any) => {
  const res = await realFetch(input, init);
  try {
    const url = typeof input === "string" ? input : String(input?.url ?? input);
    if (url === "https://api.brevo.com/v3/smtp/email" && String(init?.method ?? "GET").toUpperCase() === "POST") {
      const sent = JSON.parse(String(init?.body ?? "{}"));
      const to = (Array.isArray(sent.to) ? sent.to : []).map((x: any) => String(x?.email ?? "").trim().toLowerCase()).filter(Boolean);
      let messageId: string | null = null, error: string | null = null;
      if (res.ok) { try { messageId = (await res.clone().json())?.messageId ?? null; } catch { /* sin id */ } }
      else { try { error = (await res.clone().text()).slice(0, 300); } catch { /* sin texto */ } }
      if (to.length) await serviceClient().from("email_log").insert(to.map((t: string) => ({ to_email: t, subject: String(sent.subject ?? "").slice(0, 200), ok: res.ok, message_id: messageId, error })));
    }
  } catch (e) { console.error("registro de correo:", String(e)); }
  return res;
}) as typeof fetch;

const T = {
  es: {
    subject: (t: string) => `Tu entrada para ${t} · ROCE`,
    title: "¡Entrada comprada!",
    intro: "Aquí tienes los datos de tu compra. Enseña el QR o tu número de referencia al llegar.",
    ref: "Referencia", event: "Evento", date: "Fecha", place: "Lugar", floor: "Planta", tickets: "Entradas",
    free: "Gratis", total: "Total", unpaid: "Pago pendiente: te indicaremos cómo hacerlo.",
    age: "Evento solo para mayores de 18 años.",
    cancel: "Si no puedes venir, escríbenos a reservas@roce.es para liberar tu plaza.",
    qrHint: "Enseña este QR en la puerta. Una compra, un QR: sirve para entrar todas las personas de la reserva.",
    noRefund: "Las entradas no se devuelven ni se cambian. Solo si el evento se cancela o se aplaza te devolvemos el importe.",
    qrLink: "Ver mi entrada",
    doc: "Documento",
    privacy: "BRUNCH DINNER ETC. SL (ROCE) trata tus datos para gestionar tu entrada y el acceso al evento. Más información y tus derechos en https://roce.es/privacidad.html o escribiendo a reservas@roce.es.",
    locale: "es-ES",
    invSubject: (n: string) => `Tu factura ${n} · ROCE`,
    invTitle: "Pago recibido",
    invIntro: "Gracias. Adjuntamos la factura de tu compra en formato PDF.",
    crSubject: (n: string) => `Devolución y abono ${n} · ROCE`,
    crTitle: "Devolución realizada",
    crIntro: "Te hemos devuelto el importe de tu compra a la tarjeta con la que pagaste. Según tu banco, puede tardar unos días en verse reflejado. Adjuntamos el abono (factura rectificativa) en PDF.",
    crRefund: "Importe devuelto",
  },
  en: {
    subject: (t: string) => `Your ticket for ${t} · ROCE`,
    title: "Ticket purchased!",
    intro: "Here are your purchase details. Show the QR or your reference number when you arrive.",
    ref: "Reference", event: "Event", date: "Date", place: "Place", floor: "Floor", tickets: "Tickets",
    free: "Free", total: "Total", unpaid: "Payment pending: we'll let you know how to pay.",
    age: "Guests must be aged 18 or over.",
    cancel: "If you can't make it, write to reservas@roce.es so we can free your spot.",
    qrHint: "Show this QR at the door. One purchase, one QR: it admits everyone on the booking.",
    noRefund: "Tickets are non-refundable and non-exchangeable. Only if the event is cancelled or postponed will we refund you.",
    qrLink: "View my ticket",
    doc: "ID",
    privacy: "BRUNCH DINNER ETC. SL (ROCE) processes your data to manage your ticket and entry to the event. More information and your rights at https://roce.es/privacidad.html or by writing to reservas@roce.es.",
    locale: "en-GB",
    invSubject: (n: string) => `Your invoice ${n} · ROCE`,
    invTitle: "Payment received",
    invIntro: "Thank you. Your invoice is attached as a PDF.",
    crSubject: (n: string) => `Refund and credit note ${n} · ROCE`,
    crTitle: "Refund issued",
    crIntro: "We have refunded your purchase to the card you paid with. Depending on your bank, it can take a few days to show up. The credit note (corrective invoice) is attached as a PDF.",
    crRefund: "Amount refunded",
  },
};

const mailShell = (inner: string) => `<!doctype html><html><body style="margin:0;background:#0a0a0a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#0a0a0a" style="background:#0a0a0a"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">
<tr><td><img src="https://roce.es/assets/logo/roce-cabecera-email.png" width="560" alt="ROCE" style="display:block;width:100%;height:auto"></td></tr>
${inner}
</table></td></tr></table></body></html>`;

const rowsHtml = (rows: string[][]) => rows.map(([k, v]) =>
  `<tr><td style="padding:10px 0;border-top:1px solid #333;color:#aaa;font:12px Arial,sans-serif;text-transform:uppercase;letter-spacing:1px">${esc(k)}</td>` +
  `<td style="padding:10px 0;border-top:1px solid #333;color:#fff;font:16px Arial,sans-serif;text-align:right">${esc(v)}</td></tr>`).join("");

const serviceClient = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

// DNI/NIE/pasaporte tapado salvo los 4 últimos caracteres.
const maskDni = (d: string) => (d.length <= 4 ? d : "•".repeat(d.length - 4) + d.slice(-4));

// QR de la entrada: imagen (la sirve la función "redsys") y enlace a la página de la entrada.
const SITE = (Deno.env.get("SITE_URL") ?? "https://roce.es").replace(/\/+$/, "");
function ticketBlock(b: any, t: any, hint?: string): string {
  const tok = String(b.ticket_token ?? "");
  if (!/^[a-f0-9]{32}$/.test(tok)) return "";
  const page = `${SITE}/entrada/?t=${tok}`;
  const img = `${Deno.env.get("SUPABASE_URL")}/functions/v1/redsys?qr=${tok}`;
  return `<tr><td align="center" style="padding:24px 24px 4px">
<a href="${page}"><img src="${img}" width="200" height="200" alt="QR" style="display:block;width:200px;height:200px;background:#fff;border:10px solid #fff"></a>
<p style="margin:12px 0 0;color:#ddd;font:14px/1.5 Arial,sans-serif">${esc(hint ?? t.qrHint)}</p>
<p style="margin:12px 0 0"><a href="${page}" style="color:#fff;font:bold 14px Arial,sans-serif;text-transform:uppercase;letter-spacing:1px">${esc(t.qrLink)} →</a></p>
</td></tr>`;
}

// ─── INSERT: confirmación de la reserva ──────────────────────────────────
async function sendBookingEmail(b: any): Promise<Response> {
  if (b.status === "cancelled") return new Response("ignored");
  const supabase = serviceClient();
  const { data: ev, error } = await supabase.from("events").select("*").eq("id", b.event_id).single();
  if (error || !ev) return new Response("event not found", { status: 404 });

  const l = b.lang === "en" ? "en" : "es";
  const t = T[l];
  const title = l === "en" && ev.title_en ? ev.title_en : ev.title_es;
  // El lugar es siempre ROCE; la planta se normaliza a "Planta baja" / "Primera planta".
  const address = "ROCE · Marqués del Túria 16, Valencia";
  const floorRaw = ev.place_es || ev.place_en || "";
  const firstFloor = /primera|first|alta|upper/i.test(floorRaw);
  const floor = !floorRaw ? "" : l === "en" ? (firstFloor ? "First floor" : "Ground floor") : (firstFloor ? "Primera planta" : "Planta baja");
  const when = new Intl.DateTimeFormat(t.locale, {
    timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit",
  }).format(new Date(ev.starts_at));
  const money = (c: number) => (c / 100).toLocaleString(t.locale, { style: "currency", currency: "EUR" });
  const total = b.total_cents === 0 ? t.free : money(b.total_cents);

  const html = mailShell(`
<tr><td style="padding:28px 24px 8px;color:#fff;font:32px Arial,sans-serif;text-transform:uppercase">${esc(t.title)}</td></tr>
<tr><td style="padding:0 24px 20px;color:#ddd;font:16px/1.5 Arial,sans-serif">${esc(t.intro)}</td></tr>
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rowsHtml([
    [t.ref, b.ref], [t.event, title], [t.date, when], [t.place, address], ...(floor ? [[t.floor, floor]] : []), [t.tickets, String(b.qty)], ...(b.dni ? [[t.doc, maskDni(String(b.dni))]] : []), [t.total, total],
  ])}</table></td></tr>
${ticketBlock(b, t)}
<tr><td style="padding:20px 24px 4px;color:#e5453a;font:14px Arial,sans-serif">${b.payment_status === "pending" ? esc(t.unpaid) : ""}${ev.env === "night" ? " " + esc(t.age) : ""}</td></tr>
<tr><td style="padding:12px 24px 8px;color:#aaa;font:13px/1.5 Arial,sans-serif">${esc(b.total_cents > 0 ? t.noRefund : t.cancel)}</td></tr>
<tr><td style="padding:0 24px 32px;color:#777;font:11px/1.5 Arial,sans-serif">${esc(t.privacy)}</td></tr>`);

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: brevoHeaders,
    body: JSON.stringify({
      sender: { name: "ROCE", email: FROM },
      replyTo: { email: REPLY_TO, name: "ROCE" },
      to: [{ email: b.email, name: b.name }],
      subject: t.subject(title),
      htmlContent: html,
    }),
  });
  if (!res.ok) return new Response("brevo error: " + (await res.text()), { status: 502 });

  // Contacto en Brevo: siempre en la lista de asistentes (comunicación de servicio sobre su evento);
  // en la newsletter solo si marcó la casilla de novedades (consentimiento aparte).
  const listIds = [LIST_ATTENDEES, b.marketing_optin ? LIST_NEWSLETTER : 0].filter((n) => n > 0);
  if (listIds.length) {
    const [first, ...rest] = String(b.name).trim().split(/\s+/);
    const attributes: Record<string, string> = {};
    const aFirst = Deno.env.get("BREVO_ATTR_FIRSTNAME");
    const aLast = Deno.env.get("BREVO_ATTR_LASTNAME");
    if (aFirst) attributes[aFirst] = first;
    if (aLast && rest.length) attributes[aLast] = rest.join(" ");
    const contact = await fetch("https://api.brevo.com/v3/contacts", {
      method: "POST",
      headers: brevoHeaders,
      body: JSON.stringify({ email: b.email, updateEnabled: true, listIds, attributes }),
    });
    if (!contact.ok) return new Response("sent (contact error: " + (await contact.text()) + ")", { status: 200 });
  }
  return new Response("sent");
}

// ─── Factura en PDF ──────────────────────────────────────────────────────
// Solo caracteres que la fuente estándar del PDF (WinAnsi) sabe dibujar.
const pdfText = (s: string) => String(s ?? "").replace(/[^\x20-\x7E -ÿ€–—‘’“”•]/g, "?");
const eur = (c: number) => (c / 100).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";

async function buildInvoicePdf(inv: any, ev: any, bookingRef: string, orig?: any): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]); // A4
  const reg = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.04, 0.04, 0.04), grey = rgb(0.42, 0.42, 0.42), line = rgb(0.8, 0.8, 0.8);
  const M = 48, W = 595.28 - 2 * M;
  const draw = (t: string, x: number, y: number, size = 10, font = reg, color = ink) =>
    page.drawText(pdfText(t), { x, y, size, font, color });
  const right = (t: string, xRight: number, y: number, size = 10, font = reg, color = ink) =>
    draw(t, xRight - font.widthOfTextAtSize(pdfText(t), size), y, size, font, color);
  const rule = (y: number, thick = 0.7) => page.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness: thick, color: line });
  const dateEs = (d: Date) => new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);

  // Emisor
  draw("ROCE", M, 780, 30, bold);
  draw(ISSUER.name, M, 758, 10, bold);
  draw("NIF: " + ISSUER.taxId, M, 745, 9, reg, grey);
  draw(ISSUER.address, M, 732, 9, reg, grey);
  draw(ISSUER.email, M, 719, 9, reg, grey);

  // Título y datos
  const full = inv.kind === "full";
  const credit = inv.doc_type === "credit";
  right(credit ? (full ? "FACTURA RECTIFICATIVA (ABONO)" : "FACTURA SIMPLIFICADA RECTIFICATIVA (ABONO)") : (full ? "FACTURA" : "FACTURA SIMPLIFICADA"), M + W, 780, credit && !full ? 11 : 16, bold);
  right("Nº " + inv.number, M + W, 758, 12, bold);
  right("Fecha de expedición: " + dateEs(new Date(inv.issued_at)), M + W, 742, 9, reg, grey);
  right("Fecha del evento: " + dateEs(new Date(ev.starts_at)), M + W, 729, 9, reg, grey);
  right("Ref. de reserva: " + bookingRef, M + W, 716, 9, reg, grey);
  if (credit && orig) right("Rectifica la factura Nº " + orig.number + " de fecha " + dateEs(new Date(orig.issued_at)), M + W, 703, 9, bold, ink);

  rule(694);

  // Cliente
  draw("CLIENTE", M, 676, 8, bold, grey);
  let y = 660;
  draw(inv.customer_name, M, y, 11, bold); y -= 14;
  if (inv.customer_tax_id) { draw("NIF/CIF: " + inv.customer_tax_id, M, y, 10); y -= 13; }
  if (inv.customer_address) { draw(inv.customer_address, M, y, 10); y -= 13; }
  draw(inv.customer_email, M, y, 9, reg, grey);
  if (credit) { y -= 18; draw("Motivo de la rectificación: " + (inv.reason || "Devolución del importe de la entrada"), M, y, 9.5, reg, ink); }

  // Tabla
  let ty = 590;
  rule(ty + 16, 1.2);
  draw("DESCRIPCIÓN", M, ty, 8, bold, grey);
  right("CANT.", M + W - 190, ty, 8, bold, grey);
  right("PRECIO UD. (IVA incl.)", M + W - 80, ty, 8, bold, grey);
  right("TOTAL", M + W, ty, 8, bold, grey);
  rule(ty - 8);
  ty -= 28;
  draw(inv.description, M, ty, 10.5, reg);
  right(String(inv.qty), M + W - 190, ty, 10.5);
  right(eur(inv.unit_cents), M + W - 80, ty, 10.5);
  right(eur(inv.total_cents), M + W, ty, 10.5);
  rule(ty - 14);

  // Totales
  let sy = ty - 42;
  const vat = Number(inv.vat_percent).toLocaleString("es-ES", { maximumFractionDigits: 1 });
  draw("Base imponible", M + W - 230, sy, 10, reg, grey); right(eur(inv.base_cents), M + W, sy, 10); sy -= 16;
  draw("IVA (" + vat + " %)", M + W - 230, sy, 10, reg, grey); right(eur(inv.vat_cents), M + W, sy, 10); sy -= 10;
  page.drawLine({ start: { x: M + W - 230, y: sy }, end: { x: M + W, y: sy }, thickness: 0.7, color: line }); sy -= 18;
  draw(credit ? "TOTAL A DEVOLVER" : "TOTAL", M + W - 230, sy, 13, bold); right(eur(inv.total_cents), M + W, sy, 13, bold);

  // Pie
  draw("Impuestos incluidos en el precio. Servicio: entrada al evento indicado, prestado en Valencia (España).", M, 84, 8, reg, grey);
  draw(ISSUER.name + " · NIF " + ISSUER.taxId + " · " + ISSUER.address, M, 72, 8, reg, grey);
  if (credit) draw("Abono por devolución: importes en negativo. Rectifica la factura indicada arriba, que queda sin efecto por el importe devuelto.", M, 60, 8, reg, grey);
  else if (!full) draw("Factura simplificada. Si necesitas factura completa con tus datos fiscales, escríbenos a " + ISSUER.email + ".", M, 60, 8, reg, grey);

  return await pdf.save();
}

const toBase64 = (bytes: Uint8Array) => {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

// ─── UPDATE: factura al pasar a cobrada ──────────────────────────────────
async function issueAndSendInvoice(b: any, force = false): Promise<Response> {
  const supabase = serviceClient();
  const { data: inv, error: invErr } = await supabase.rpc("issue_invoice", { p_booking: b.id });
  if (invErr || !inv) return new Response("invoice error: " + (invErr?.message ?? "no data"), { status: 500 });
  if (inv.email_sent_at && !force) return new Response("already sent");

  const { data: ev } = await supabase.from("events").select("*").eq("id", b.event_id).single();
  const pdf = await buildInvoicePdf(inv, ev, b.ref);
  const b64 = toBase64(pdf);
  const fileName = `Factura-${inv.number}.pdf`;

  // 1) Email al cliente con la factura adjunta
  const l = b.lang === "en" ? "en" : "es";
  const t = T[l];
  const html = mailShell(`
<tr><td style="padding:28px 24px 8px;color:#fff;font:32px Arial,sans-serif;text-transform:uppercase">${esc(t.invTitle)}</td></tr>
<tr><td style="padding:0 24px 20px;color:#ddd;font:16px/1.5 Arial,sans-serif">${esc(t.invIntro)}</td></tr>
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rowsHtml([
    [t.ref, b.ref], ["Nº", inv.number], [t.total, (inv.total_cents / 100).toLocaleString(t.locale, { style: "currency", currency: "EUR" })],
  ])}</table></td></tr>
<tr><td style="padding:24px 24px 32px;color:#aaa;font:13px/1.5 Arial,sans-serif">${esc(t.cancel)}</td></tr>`);
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: brevoHeaders,
    body: JSON.stringify({
      sender: { name: "ROCE", email: FROM },
      replyTo: { email: REPLY_TO, name: "ROCE" },
      to: [{ email: b.email, name: b.name }],
      subject: t.invSubject(inv.number),
      htmlContent: html,
      attachment: [{ name: fileName, content: b64 }],
    }),
  });
  if (!res.ok) return new Response("brevo error: " + (await res.text()), { status: 502 });
  await supabase.from("invoices").update({ email_sent_at: new Date().toISOString() }).eq("id", inv.id);
  if (force) return new Response(`invoice ${inv.number} re-sent`);

  // 2) Copia en la carpeta de Drive (Apps Script); si no está configurado se omite.
  let driveNote = "drive: not configured";
  if (DRIVE_SCRIPT_URL && DRIVE_SCRIPT_TOKEN) {
    try {
      const up = await fetch(DRIVE_SCRIPT_URL, {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: JSON.stringify({ token: DRIVE_SCRIPT_TOKEN, name: fileName, mime: "application/pdf", data: b64 }),
      });
      const out = await up.json().catch(() => ({}));
      if (out.ok && out.url) {
        await supabase.from("invoices").update({ drive_url: out.url }).eq("id", inv.id);
        driveNote = "drive: ok";
      } else driveNote = "drive error: " + JSON.stringify(out).slice(0, 200);
    } catch (e) { driveNote = "drive error: " + String(e).slice(0, 200); }
  }
  return new Response(`invoice ${inv.number} sent; ${driveNote}`);
}

// ─── UPDATE: el panel corrige el email de una reserva ────────────────────
// Se manda al email correcto la confirmación (y la factura, si está cobrada), el contacto se
// da de alta en las mismas listas de Brevo y se saca de ellas el email equivocado.
async function moveToNewEmail(o: any, n: any): Promise<Response> {
  const supabase = serviceClient();
  const live = n.status === "confirmed"; // reserva activa: se reenvían confirmación (y factura, si está cobrada)
  let note = "";
  let ok = true, status = 200;
  if (live) {
    const sent = await sendBookingEmail(n); // confirmación + contacto en las listas (asistentes y, si lo marcó, newsletter)
    ok = sent.ok; status = sent.ok ? 200 : sent.status; note = await sent.text();
    if (n.payment_status === "paid") {
      await supabase.from("invoices").update({ customer_email: n.email }).eq("booking_id", n.id);
      const inv = await issueAndSendInvoice(n, true);
      note += "; " + (await inv.text());
    }
  } else if (n.marketing_optin && LIST_NEWSLETTER > 0) {
    // Reserva cancelada o devuelta: no se reenvía nada, pero el consentimiento de newsletter sigue siendo suyo.
    const [first, ...rest] = String(n.name).trim().split(/\s+/);
    const attributes: Record<string, string> = {};
    const aFirst = Deno.env.get("BREVO_ATTR_FIRSTNAME"), aLast = Deno.env.get("BREVO_ATTR_LASTNAME");
    if (aFirst) attributes[aFirst] = first;
    if (aLast && rest.length) attributes[aLast] = rest.join(" ");
    const c = await fetch("https://api.brevo.com/v3/contacts", {
      method: "POST", headers: brevoHeaders,
      body: JSON.stringify({ email: n.email, updateEnabled: true, listIds: [LIST_NEWSLETTER], attributes }),
    });
    note = c.ok ? "newsletter contact moved" : "contact error: " + (await c.text());
  } else note = "no active booking and no newsletter opt-in: nothing to move";
  // El email anterior sale de las listas de Brevo (el contacto en sí no se borra).
  const lists = [LIST_ATTENDEES, LIST_NEWSLETTER].filter((id) => id > 0);
  for (const id of lists) {
    await fetch(`https://api.brevo.com/v3/contacts/lists/${id}/contacts/remove`, {
      method: "POST",
      headers: brevoHeaders,
      body: JSON.stringify({ emails: [o.email] }),
    }).catch(() => {});
  }
  return new Response(`email moved: ${note}`, { status: ok ? 200 : status });
}

// ─── Listas de invitados: entrada personal con QR ───────────────────────
async function sweepLists(): Promise<Response> {
  const sb = serviceClient();
  const { data: rows, error } = await sb.from("guest_list_entries")
    .select("id, name, email, dni, ticket_token, guest_lists!inner(label, host_name, closes_at, closed, validated_at, event_id)")
    .is("emailed_at", null).neq("email", "").order("created_at").limit(60);
  if (error) return new Response("sweep error: " + error.message, { status: 500 });
  const now = Date.now();
  const due = (rows ?? []).filter((r: any) => {
    const l = r.guest_lists;
    return l && (l.validated_at || l.closed || new Date(l.closes_at).getTime() <= now);
  });
  if (!due.length) return new Response("nothing due");
  const evIds = [...new Set(due.map((r: any) => r.guest_lists.event_id))];
  const { data: evs } = await sb.from("events").select("*").in("id", evIds);
  const t = T.es;
  let sent = 0, failed = 0;
  for (const r of due as any[]) {
    const ev = (evs ?? []).find((e: any) => e.id === r.guest_lists.event_id);
    if (!ev) { failed++; continue; }
    // Se reserva el envío antes de mandarlo: dos barridos a la vez no repiten el email.
    const { data: claim } = await sb.from("guest_list_entries").update({ emailed_at: new Date().toISOString() }).eq("id", r.id).is("emailed_at", null).select("id");
    if (!claim || !claim.length) continue;
    const when = new Intl.DateTimeFormat(t.locale, { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(ev.starts_at));
    const floorRaw = ev.place_es || ev.place_en || "";
    const floor = !floorRaw ? "" : /primera|first|alta|upper/i.test(floorRaw) ? "Primera planta" : "Planta baja";
    const host = String(r.guest_lists.host_name || "").trim();
    const html = mailShell(`
<tr><td style="padding:28px 24px 8px;color:#fff;font:32px Arial,sans-serif;text-transform:uppercase">Estás en la lista</td></tr>
<tr><td style="padding:0 24px 20px;color:#ddd;font:16px/1.5 Arial,sans-serif">${esc(r.name)}, ${host ? esc(host) + " te ha apuntado" : "te han apuntado"} a ${esc(ev.title_es)}. Esta es tu entrada personal.</td></tr>
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rowsHtml([
      [t.event, ev.title_es], [t.date, when], [t.place, "ROCE · Marqués del Túria 16, Valencia"], ...(floor ? [[t.floor, floor]] : []),
      ["Lista", r.guest_lists.label],
    ])}</table></td></tr>
${ticketBlock({ ticket_token: r.ticket_token }, t, "Enseña este QR en la puerta. Es personal: no lo compartas.")}
<tr><td style="padding:20px 24px 8px;color:#e5453a;font:14px Arial,sans-serif">${ev.env === "night" ? esc(t.age) : ""}</td></tr>
<tr><td style="padding:0 24px 32px;color:#777;font:11px/1.5 Arial,sans-serif">${esc(host || "Quien te ha apuntado")} nos ha facilitado tu nombre y email para esta lista. ${esc(t.privacy)} Si no quieres estar en la lista, escríbenos a reservas@roce.es.</td></tr>`);
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: brevoHeaders,
      body: JSON.stringify({
        sender: { name: "ROCE", email: FROM },
        replyTo: { email: REPLY_TO, name: "ROCE" },
        to: [{ email: r.email, name: r.name }],
        subject: `Tu entrada · ${ev.title_es} · ROCE`,
        htmlContent: html,
      }),
    });
    if (res.ok) sent++;
    else { await sb.from("guest_list_entries").update({ emailed_at: null }).eq("id", r.id); failed++; }
  }
  return new Response(`lists: sent ${sent}, failed ${failed}`);
}

// ─── UPDATE: abono al pasar a devuelta ───────────────────────────────────
async function issueAndSendCreditNote(b: any): Promise<Response> {
  const supabase = serviceClient();
  const { data: cn, error: cnErr } = await supabase.rpc("issue_credit_note", { p_booking: b.id, p_reason: "" });
  if (cnErr || !cn) return new Response("credit note: " + (cnErr?.message ?? "no data"), { status: cnErr?.message?.includes("no_invoice") ? 200 : 500 });
  if (cn.email_sent_at) return new Response("already sent");

  const { data: ev } = await supabase.from("events").select("*").eq("id", b.event_id).single();
  const { data: orig } = await supabase.from("invoices").select("number, issued_at").eq("id", cn.credit_of).single();
  const pdf = await buildInvoicePdf(cn, ev, b.ref, orig);
  const b64 = toBase64(pdf);
  const fileName = `Abono-${cn.number}.pdf`;

  const l = b.lang === "en" ? "en" : "es";
  const t = T[l];
  const html = mailShell(`
<tr><td style="padding:28px 24px 8px;color:#fff;font:32px Arial,sans-serif;text-transform:uppercase">${esc(t.crTitle)}</td></tr>
<tr><td style="padding:0 24px 20px;color:#ddd;font:16px/1.5 Arial,sans-serif">${esc(t.crIntro)}</td></tr>
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rowsHtml([
    [t.ref, b.ref], ["Nº", cn.number], [t.crRefund, ((-cn.total_cents) / 100).toLocaleString(t.locale, { style: "currency", currency: "EUR" })],
  ])}</table></td></tr>
<tr><td style="padding:24px 24px 32px;color:#aaa;font:13px/1.5 Arial,sans-serif">reservas@roce.es</td></tr>`);
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: brevoHeaders,
    body: JSON.stringify({
      sender: { name: "ROCE", email: FROM },
      replyTo: { email: REPLY_TO, name: "ROCE" },
      to: [{ email: b.email, name: b.name }],
      bcc: [{ email: REPLY_TO }], // copia a ROCE: queda constancia del abono enviado
      subject: t.crSubject(cn.number),
      htmlContent: html,
      attachment: [{ name: fileName, content: b64 }],
    }),
  });
  if (!res.ok) return new Response("brevo error: " + (await res.text()), { status: 502 });
  await supabase.from("invoices").update({ email_sent_at: new Date().toISOString() }).eq("id", cn.id);

  let driveNote = "drive: not configured";
  if (DRIVE_SCRIPT_URL && DRIVE_SCRIPT_TOKEN) {
    try {
      const up = await fetch(DRIVE_SCRIPT_URL, {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: JSON.stringify({ token: DRIVE_SCRIPT_TOKEN, name: fileName, mime: "application/pdf", data: b64 }),
      });
      const out = await up.json().catch(() => ({}));
      if (out.ok && out.url) {
        await supabase.from("invoices").update({ drive_url: out.url }).eq("id", cn.id);
        driveNote = "drive: ok";
      } else driveNote = "drive error: " + JSON.stringify(out).slice(0, 200);
    } catch (e) { driveNote = "drive error: " + String(e).slice(0, 200); }
  }
  return new Response(`credit note ${cn.number} sent; ${driveNote}`);
}

// Aviso interno a ROCE cuando entra una reserva pagada con tarjeta (las gratuitas y las
// de pago manual siguen avisando desde la web).
async function notifyStaff(b: any): Promise<void> {
  const { data: ev } = await serviceClient().from("events").select("title_es, starts_at").eq("id", b.event_id).single();
  const when = ev ? new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(ev.starts_at)) : "";
  const total = (b.total_cents / 100).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
  await mailStaff(`Reserva pagada · ${ev?.title_es ?? b.event_id} (${b.ref})`, `<p><b>${esc(String(ev?.title_es ?? b.event_id))}</b> · ${esc(when)}</p>
<p>${esc(b.name)} · ${esc(b.email)} · ${esc(b.phone)}<br>${b.qty} entrada(s) · ${esc(total)} · cobrado con tarjeta<br>Ref. ${esc(b.ref)}</p>`, "event_paid");
}

// ─── Pedidos de la app (tabla app_orders) ────────────────────────────────
//   UPDATE → cobrado            → "Pedido confirmado" (con lo pedido, dónde y el total)
//   UPDATE → devuelto (más)     → "Devolución de tu pedido"
// Sin email (invitados que pagan sin cuenta) no se envía nada. Las facturas y los abonos los emite Ágora.
const AT = {
  es: {
    locale: "es-ES", ref: "Pedido", where: "Dónde", total: "Total", mesa: (m: string) => `Mesa ${m}`, pick: "Recoger en el local",
    pickAt: "Hora de recogida", asap: "Lo antes posible",
    okSubject: (r: string) => `Pedido confirmado · ROCE · ${r}`, okTitle: "¡Pedido confirmado!",
    okMesa: (m: string) => `Hemos recibido tu pedido y lo estamos preparando. Te lo llevamos a la mesa ${m}.`,
    okPick: "Hemos recibido tu pedido y lo estamos preparando. Cuando esté listo, pasa a recogerlo por el local con tu número de pedido.",
    okSched: "Hemos recibido tu pedido. Lo prepararemos para la hora que has elegido: pasa por el local con tu número de pedido.",
    help: "¿Algún problema con tu pedido? Escríbenos a reservas@roce.es o por WhatsApp al +34 614 07 31 63.",
    privacy: "BRUNCH DINNER ETC. SL (ROCE) trata tus datos para gestionar tu pedido. Más información y tus derechos en https://roce.es/privacidad.html o escribiendo a reservas@roce.es.",
    readySubject: (r: string) => `Tu pedido está listo · ROCE · ${r}`, readyTitle: "¡Listo para recoger!", readyIntro: (r: string) => `Tu pedido ${r} ya está listo. Pasa a recogerlo por el local cuando quieras y di tu número de pedido.`,
    rfSubject: (r: string) => `Devolución de tu pedido · ROCE · ${r}`, rfTitle: "Devolución realizada",
    rfIntro: (m: string) => `Hemos devuelto ${m} de tu pedido a la tarjeta con la que pagaste. Según tu banco puede tardar unos días en verse reflejado.`, rfAmount: "Importe devuelto",
  },
  en: {
    locale: "en-GB", ref: "Order", where: "Where", total: "Total", mesa: (m: string) => `Table ${m}`, pick: "Pickup at the venue",
    pickAt: "Pickup time", asap: "As soon as possible",
    okSubject: (r: string) => `Order confirmed · ROCE · ${r}`, okTitle: "Order confirmed!",
    okMesa: (m: string) => `We have received your order and we are preparing it. We will bring it to table ${m}.`,
    okPick: "We have received your order and we are preparing it. When it is ready, come and pick it up at the venue with your order number.",
    okSched: "We have received your order. We will have it ready for the time you chose: come to the venue with your order number.",
    help: "Any problem with your order? Write to us at reservas@roce.es or on WhatsApp at +34 614 07 31 63.",
    privacy: "BRUNCH DINNER ETC. SL (ROCE) processes your data to manage your order. More information and your rights at https://roce.es/privacidad.html or by writing to reservas@roce.es.",
    readySubject: (r: string) => `Your order is ready · ROCE · ${r}`, readyTitle: "Ready for pickup!", readyIntro: (r: string) => `Your order ${r} is ready. Come and pick it up whenever you like and give your order number.`,
    rfSubject: (r: string) => `Refund for your order · ROCE · ${r}`, rfTitle: "Refund issued",
    rfIntro: (m: string) => `We have refunded ${m} of your order to the card you paid with. Depending on your bank it can take a few days to show up.`, rfAmount: "Amount refunded",
  },
};
async function sendAppOrderEmail(kind: "ok" | "refund" | "ready", o: any, refundedNow = 0): Promise<Response> {
  if (!o.email) return new Response("no email");
  const l = o.lang === "en" ? "en" : "es";
  const t = AT[l];
  const money = (c: number) => (c / 100).toLocaleString(t.locale, { style: "currency", currency: "EUR", minimumFractionDigits: c % 100 ? 2 : 0 });
  let title = t.okTitle, intro: string = o.mode === "mesa" ? t.okMesa(String(o.table_name ?? "")) : o.pickup_at ? t.okSched : t.okPick, subject = t.okSubject(o.ref);
  let rows: string[][] = [[t.ref, o.ref], [t.where, o.mode === "mesa" ? t.mesa(String(o.table_name ?? "")) : t.pick]];
  if (o.mode !== "mesa" && kind === "ok") {
    let when: string = t.asap;
    if (o.pickup_at) {
      const at = new Date(o.pickup_at), paid = new Date(o.paid_at ?? o.created_at);
      const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(d);
      when = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
      if (day(at) !== day(paid)) when = `${new Intl.DateTimeFormat(t.locale, { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long" }).format(at)} · ${when}`;
    }
    rows.push([t.pickAt, when]);
  }
  let extra = "";
  if (kind === "ready") {
    title = t.readyTitle; intro = t.readyIntro(String(o.ref)); subject = t.readySubject(o.ref);
  } else if (kind === "ok") {
    const { data: items } = await serviceClient().from("app_order_items").select("name, qty, variant, extras, unit_cents").eq("order_id", o.id).order("id");
    const lines = (items ?? []).map((it: any) => {
      const ex = Array.isArray(it.extras) && it.extras.length ? ` + ${it.extras.join(", ")}` : "";
      return [`${it.qty}× ${it.name}${it.variant ? ` (${it.variant})` : ""}${ex}`, money(it.unit_cents * it.qty)];
    });
    rows = [...rows, ...lines, [t.total, money(o.total_cents)]];
    extra = `<tr><td style="padding:14px 24px 0;color:#aaa;font:13px/1.5 Arial,sans-serif">${esc(t.help)}</td></tr>`;
  } else {
    title = t.rfTitle; intro = t.rfIntro(money(refundedNow)); subject = t.rfSubject(o.ref);
    rows = [...rows, [t.rfAmount, money(refundedNow)]];
  }
  const html = mailShell(`
<tr><td style="padding:28px 24px 8px;color:#fff;font:32px Arial,sans-serif;text-transform:uppercase">${esc(title)}</td></tr>
<tr><td style="padding:0 24px 20px;color:#ddd;font:16px/1.5 Arial,sans-serif">${esc(intro)}</td></tr>
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rowsHtml(rows)}</table></td></tr>
${extra}
<tr><td style="padding:24px 24px 32px;color:#777;font:11px/1.5 Arial,sans-serif">${esc(t.privacy)}</td></tr>`);
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: brevoHeaders,
    body: JSON.stringify({ sender: { name: "ROCE", email: FROM }, replyTo: { email: REPLY_TO, name: "ROCE" }, to: [o.name ? { email: o.email, name: o.name } : { email: o.email }], subject: subject, htmlContent: html }),
  });
  if (!res.ok) return new Response("brevo error: " + (await res.text()), { status: 502 });
  return new Response("sent");
}
async function handleAppOrder(p: any): Promise<Response> {
  const n = p.record, o = p.old_record ?? {};
  if (p.type !== "UPDATE") return new Response("ignored");
  if (n.payment_status === "paid" && o.payment_status !== "paid") return await sendAppOrderEmail("ok", n);
  // El equipo marca «Listo para recoger» en RoceCover.
  if (n.mode === "recoger" && n.status === "ready" && o.status !== "ready") return await sendAppOrderEmail("ready", n);
  const now = Number(n.refunded_cents ?? 0), before = Number(o.refunded_cents ?? 0);
  if (now > before) return await sendAppOrderEmail("refund", n, now - before);
  return new Response("ignored");
}

// ─── Reservas de mesa (tabla table_bookings) ─────────────────────────────
//   INSERT confirmada                → "Reserva confirmada"
//   INSERT pendiente creada en panel → "Confirma tu reserva": enlace para pagar la fianza con tarjeta
//   INSERT pendiente creada en web   → nada (el cliente ya está en el banco; el email sale al cobrarse)
//   UPDATE → pagada                  → "Reserva confirmada" (con la fianza)
//   UPDATE → anulada                 → "Reserva anulada" (según el caso, se devuelve o no la fianza)
//   UPDATE → fianza devuelta         → "Fianza devuelta"
const TT = {
  es: {
    locale: "es-ES", ref: "Referencia", date: "Día", time: "Hora", party: "Personas", zone: "Zona", deposit: "Fianza", ambience: { day: "Coffee, Bakery & Kitchen", night: "Restaurant & Cocktails" } as Record<string, string>,
    okSubject: (a: string, w: string) => `Reserva confirmada · ROCE ${a} · ${w}`, okTitle: "¡Mesa reservada!", okIntro: "Tu reserva está confirmada. Te esperamos.",
    payTitle: "Confirma tu reserva", paySubject: (a: string, w: string) => `Confirma tu reserva · ROCE ${a} · ${w}`,
    payIntro: (m: string, until: string) => `Hemos guardado tu mesa. Para confirmarla, paga la fianza de ${m} con tarjeta antes del ${until}. Si no, la mesa se liberará.`,
    payBtn: "Pagar fianza y confirmar", manageBtn: "Ver, ampliar o anular mi reserva",
    growSubject: (w: string) => `Confirma tu ampliación · ROCE · ${w}`, growTitle: "Confirma tu ampliación", growBtn: "Revisar y aceptar",
    growIntro: (p: number, n: number, m: string, h: number) => `Hemos apuntado que seréis ${n}. Para confirmarlo, acepta la nueva garantía de ${m} desde el botón. No se cobra nada ahora: solo si no venís o anuláis con menos de ${h} h de antelación. Mientras no aceptes, la reserva sigue siendo para ${p}.`,
    updSubject: (w: string) => `Reserva actualizada · ROCE · ${w}`, updTitle: "Reserva actualizada",
    modSubject: (w: string) => `Reserva modificada · ROCE · ${w}`, modTitle: "Reserva modificada", modIntro: (a: string, d: string) => `Hemos modificado tu reserva. Antes: ${a}. Ahora: ${d}. Si no te viene bien, respóndenos a este correo y lo vemos.`,
    depTxt: (m: string, h: number) => `La fianza de ${m} es a cuenta de tu consumición. Si anulas con al menos ${h} h de antelación te la devolvemos; si no, no se devuelve.`,
    age: "Zona solo para mayores de 18 años.", late: "Si vas a llegar tarde o no puedes venir, avísanos en reservas@roce.es o anula desde el enlace.",
    cxSubject: (w: string) => `Reserva anulada · ROCE · ${w}`, cxTitle: "Reserva anulada", cxIntro: "Hemos anulado tu reserva.", cxByUs: "Lo sentimos mucho: hemos tenido que anular tu reserva. No se te cobra nada. Si quieres otro día, respóndenos a este correo.",
    cxRefund: (m: string) => `Te devolvemos la fianza de ${m} a tu tarjeta; según tu banco puede tardar unos días.`, cxKept: (m: string) => `Como la anulación se hizo con poca antelación, la fianza de ${m} no se devuelve.`,
    rfSubject: "Fianza devuelta · ROCE", rfTitle: "Fianza devuelta", rfIntro: (m: string) => `Hemos devuelto la fianza de ${m} a tu tarjeta. Según tu banco puede tardar unos días en verse reflejada.`,
    privacy: "BRUNCH DINNER ETC. SL (ROCE) trata tus datos para gestionar tu reserva. Más información y tus derechos en https://roce.es/privacidad.html o escribiendo a reservas@roce.es.",
    guarantee: "Garantía", guaranteeVal: (m: string) => `${m} solo si no vienes`, penalty: "Penalización", charged: "Cobrado a tu tarjeta",
    duration: "Duración de la mesa", durTxt: (d: string, g: number) => `Tu mesa estará disponible ${d}. La mantenemos ${g} min desde la hora reservada: pasado ese tiempo la damos por no presentada.`,
    cardPayIntro: (_m: string, until: string, _h: number) => `Hemos guardado tu mesa. Para confirmarla, añade una tarjeta como garantía antes del ${until}. No se cobra nada ahora. Si no la añades, la mesa se liberará.`,
    cardPayBtn: "Añadir tarjeta (no se cobra nada)",
    cardTxt: (m: string, h: number) => `Puedes cancelar o modificar tu reserva sin cargo alguno hasta ${h} horas antes de tu llegada prevista. Pasado ese plazo, o si no te presentas, se cobrará una tarifa de cancelación de ${m} a la tarjeta que has dado para garantizar tu reserva. Ahora no se te cobra nada.`,
    policyTitle: "Política de cancelación", policyCancel: "Si necesitas cancelar, puedes hacerlo fácilmente desde este enlace:", policyLink: "Cancelar", perPerson: (u: string) => `${u} por persona`,
    cxReleased: "No se ha cobrado nada y tu tarjeta ya no queda como garantía.", cxLate: (m: string) => `Como la anulación se hizo con poca antelación, se cobrarán ${m} a la tarjeta que dejaste como garantía.`,
    chSubject: "Cobro por no presentación · ROCE", chTitle: "Penalización cobrada", chIntro: (m: string) => `Hemos cobrado ${m} a tu tarjeta por la no presentación o anulación tardía de tu reserva.`,
  },
  en: {
    locale: "en-GB", ref: "Reference", date: "Day", time: "Time", party: "Guests", zone: "Area", deposit: "Deposit", ambience: { day: "Coffee, Bakery & Kitchen", night: "Restaurant & Cocktails" } as Record<string, string>,
    okSubject: (a: string, w: string) => `Booking confirmed · ROCE ${a} · ${w}`, okTitle: "Table booked!", okIntro: "Your booking is confirmed. See you soon.",
    payTitle: "Confirm your booking", paySubject: (a: string, w: string) => `Confirm your booking · ROCE ${a} · ${w}`,
    payIntro: (m: string, until: string) => `We are holding your table. To confirm it, pay the ${m} deposit by card before ${until}. Otherwise the table will be released.`,
    payBtn: "Pay deposit and confirm", manageBtn: "View, enlarge or cancel my booking",
    growSubject: (w: string) => `Confirm your extra guests · ROCE · ${w}`, growTitle: "Confirm your extra guests", growBtn: "Review and accept",
    growIntro: (p: number, n: number, m: string, h: number) => `We have noted that there will be ${n} of you. To confirm it, accept the new ${m} guarantee from the button. Nothing is charged now: only if you do not show up or cancel less than ${h} h in advance. Until you accept, the booking stays for ${p}.`,
    updSubject: (w: string) => `Booking updated · ROCE · ${w}`, updTitle: "Booking updated",
    modSubject: (w: string) => `Booking changed · ROCE · ${w}`, modTitle: "Booking changed", modIntro: (a: string, d: string) => `We have changed your booking. Before: ${a}. Now: ${d}. If this doesn't suit you, just reply to this email and we'll sort it out.`,
    depTxt: (m: string, h: number) => `The ${m} deposit goes towards your bill. If you cancel at least ${h} h in advance we refund it; otherwise it is not refunded.`,
    age: "This area is for guests aged 18 or over.", late: "If you'll be late or can't come, tell us at reservas@roce.es or cancel from the link.",
    cxSubject: (w: string) => `Booking cancelled · ROCE · ${w}`, cxTitle: "Booking cancelled", cxIntro: "We have cancelled your booking.", cxByUs: "We are very sorry: we have had to cancel your booking. Nothing is charged. If you would like another day, just reply to this email.",
    cxRefund: (m: string) => `We are refunding the ${m} deposit to your card; depending on your bank it can take a few days.`, cxKept: (m: string) => `As the cancellation was made at short notice, the ${m} deposit is not refunded.`,
    rfSubject: "Deposit refunded · ROCE", rfTitle: "Deposit refunded", rfIntro: (m: string) => `We have refunded the ${m} deposit to your card. Depending on your bank it can take a few days to show up.`,
    privacy: "BRUNCH DINNER ETC. SL (ROCE) processes your data to manage your booking. More information and your rights at https://roce.es/privacidad.html or by writing to reservas@roce.es.",
    guarantee: "Guarantee", guaranteeVal: (m: string) => `${m} only if you do not show up`, penalty: "Penalty", charged: "Charged to your card",
    duration: "Table time", durTxt: (d: string, g: number) => `Your table will be available for ${d}. We hold it for ${g} min after the booked time: after that we treat it as a no-show.`,
    cardPayIntro: (_m: string, until: string, _h: number) => `We are holding your table. To confirm it, add a card as a guarantee before ${until}. Nothing is charged now. If you don't add it, the table will be released.`,
    cardPayBtn: "Add card (nothing is charged)",
    cardTxt: (m: string, h: number) => `You can cancel or change your booking free of charge up to ${h} hours before your expected arrival. After that, or if you do not show up, a cancellation fee of ${m} will be charged to the card you gave to guarantee your booking. Nothing is charged now.`,
    policyTitle: "Cancellation policy", policyCancel: "If you need to cancel, you can do it easily from this link:", policyLink: "Cancel", perPerson: (u: string) => `${u} per person`,
    cxReleased: "Nothing has been charged and your card is no longer held as a guarantee.", cxLate: (m: string) => `As the cancellation was made at short notice, ${m} will be charged to the card you left as a guarantee.`,
    chSubject: "No-show charge · ROCE", chTitle: "Fee charged", chIntro: (m: string) => `We have charged ${m} to your card for the no-show or late cancellation of your booking.`,
  },
};

const btnHtml = (href: string, label: string) =>
  `<tr><td align="center" style="padding:20px 24px 4px"><a href="${href}" style="display:block;background:#fff;color:#0a0a0a;text-decoration:none;font:bold 15px Arial,sans-serif;text-transform:uppercase;letter-spacing:1px;padding:16px 12px">${esc(label)}</a></td></tr>`;

async function sendTableEmail(kind: "ok" | "pay" | "cancel" | "refund" | "charge" | "grow" | "updated" | "changed", b: any, old?: any): Promise<Response> {
  if (!b.email) return new Response("no email");
  const l = b.lang === "en" ? "en" : "es";
  const t = TT[l];
  const { data: sv } = await serviceClient().from("dining_services").select("duration_min, grace_min, end_note_es, end_note_en").eq("id", b.service_id).maybeSingle();
  const { data: z } = await serviceClient().from("dining_zones").select("name_es, name_en, free_cancel_hours, payment_mode, deposit_cents, deposit_per_person").eq("id", b.zone_id).maybeSingle();
  const hours = z?.free_cancel_hours ?? 24;
  const card = (b.pay_mode || z?.payment_mode) === "card";
  const zone = z ? (l === "en" && z.name_en ? z.name_en : z.name_es) : "";
  const starts = new Date(b.starts_at);
  const day = new Intl.DateTimeFormat(t.locale, { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long" }).format(starts);
  const hm = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(starts);
  const money = (c: number) => (c / 100).toLocaleString(t.locale, { style: "currency", currency: "EUR", minimumFractionDigits: c % 100 ? 2 : 0 });
  const amb = t.ambience[b.ambience] ?? "";
  const when = `${day} · ${hm}`;
  const page = `${SITE}/reserva/?t=${b.token}`;
  const dep = Number(b.deposit_cents ?? 0);
  const until = b.hold_until ? new Intl.DateTimeFormat(t.locale, { timeZone: "Europe/Madrid", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(b.hold_until)) : "";

  // Cena de Nochevieja 2026: no se anuncia duración de la mesa ni el cambio de planta.
  const nye = b.ambience === "night" && new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(starts) === "2026-12-31" && Number(hm.slice(0, 2)) >= 18;
  const durMin = nye ? 0 : Math.round((new Date(b.ends_at).getTime() - starts.getTime()) / 60000);
  const fmtD = (m: number) => { const h = Math.floor(m / 60), r = m % 60; return (h ? `${h} h` : "") + (h && r ? " " : "") + (r ? `${r} min` : ""); };
  let rows: string[][] = [[t.ref, b.ref], [t.date, day], [t.time, hm], [t.party, String(b.party)], ...(zone ? [[t.zone, zone]] : []), ...(dep > 0 ? [card ? [t.guarantee, t.guaranteeVal(money(dep))] : [t.deposit, money(dep)]] : []), ...(durMin > 0 ? [[t.duration, fmtD(durMin)]] : [])];
  if (nye && (kind === "ok" || kind === "pay" || kind === "updated" || kind === "changed")) rows.push(t.locale === "en-GB" ? ["Included", "Midnight grapes, party favours and party until 3:30 am"] : ["Incluye", "Uvas, cotillón y fiesta hasta las 03:30"]);
  if (card && (kind === "ok" || kind === "pay" || kind === "updated" || kind === "changed")) rows = rows.filter((r) => r[0] !== t.guarantee);   // la garantía se explica en «Política de cancelación», no como fila de importe
  let title = t.okTitle, intro: string = t.okIntro, subject = t.okSubject(amb, when), extra = "", button = btnHtml(page, t.manageBtn);
  if (kind === "grow") {
    title = t.growTitle; intro = t.growIntro(Number(b.party), Number(b.grow_party), money(Number(b.grow_deposit_cents ?? 0)), hours); subject = t.growSubject(when); button = btnHtml(page, t.growBtn);
  } else if (kind === "updated") {
    title = t.updTitle; subject = t.updSubject(when);
  } else if (kind === "changed") {
    // Día, hora o personas cambiados por el equipo: se dice lo de antes y lo de ahora.
    const os = new Date(old?.starts_at ?? b.starts_at);
    const odesc = (d: Date, p: number) => `${new Intl.DateTimeFormat(t.locale, { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long" }).format(d)} · ${new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d)} · ${p} ${l === "en" ? (p === 1 ? "guest" : "guests") : (p === 1 ? "persona" : "personas")}`;
    title = t.modTitle; subject = t.modSubject(when); intro = t.modIntro(odesc(os, Number(old?.party ?? b.party)), odesc(starts, Number(b.party)));
  } else if (kind === "pay") {
    title = t.payTitle; intro = card ? t.cardPayIntro(money(dep), until, hours) : t.payIntro(money(dep), until); subject = t.paySubject(amb, when); button = btnHtml(page, card ? t.cardPayBtn : t.payBtn);
  } else if (kind === "cancel") {
    title = t.cxTitle; subject = t.cxSubject(when);
    intro = b.cancelled_by === "restaurant" ? t.cxByUs : t.cxIntro + (card && b.payment_status === "released" ? " " + t.cxReleased : card && b.late_cancel ? " " + t.cxLate(money(dep)) : dep > 0 && b.payment_status === "retained" ? " " + t.cxKept(money(dep)) : b.refund_due ? " " + t.cxRefund(money(dep)) : "");
    button = "";
  } else if (kind === "refund") {
    title = t.rfTitle; intro = t.rfIntro(money(dep)); subject = t.rfSubject; button = "";
  } else if (kind === "charge") {
    title = t.chTitle; intro = t.chIntro(money(Number(b.fee_charged_cents || dep))); subject = t.chSubject; button = "";
  }
  // La fila "Garantía · solo si no vienes" solo vale mientras la reserva sigue en pie. En los avisos de anulación y de cobro
  // se sustituye por lo que de verdad pasa con el dinero (penalización o importe cobrado) o se quita si no hay cobro.
  if (card && (kind === "cancel" || kind === "charge")) {
    const fee = Number(b.fee_charged_cents || dep);
    rows = rows.flatMap((r) => r[0] !== t.guarantee ? [r] : kind === "charge" ? [[t.charged, money(fee)]] : (b.late_cancel && b.payment_status !== "released" ? [[t.penalty, money(dep)]] : []));
  }
  if (kind === "ok" || kind === "pay" || kind === "updated" || kind === "changed") {
    if (durMin > 0) extra += `<tr><td style="padding:14px 24px 0;color:#ddd;font:13px/1.5 Arial,sans-serif">${esc(t.durTxt(fmtD(durMin), sv?.grace_min ?? 15) + ((l === "en" ? sv?.end_note_en : sv?.end_note_es) ? " " + (l === "en" ? sv?.end_note_en : sv?.end_note_es) : ""))}</td></tr>`;
    if (dep > 0 && card) {
      const unit = Number(z?.deposit_cents ?? 0), party = Number(b.party ?? 1);
      const fee = z?.deposit_per_person && party > 1 && unit > 0 && dep === unit * party ? `${money(dep)} (${t.perPerson(money(unit))})` : money(dep);
      extra += `<tr><td style="padding:18px 24px 0;color:#fff;font:bold 14px Arial,sans-serif">${esc(t.policyTitle)}</td></tr>`
        + `<tr><td style="padding:6px 24px 0;color:#ddd;font:13px/1.5 Arial,sans-serif">${esc(t.cardTxt(fee, hours))}</td></tr>`
        + `<tr><td style="padding:10px 24px 0;color:#ddd;font:13px/1.5 Arial,sans-serif">${esc(t.policyCancel)} <a href="${page}" style="color:#fff;text-decoration:underline">${esc(t.policyLink)}</a></td></tr>`;
    } else if (dep > 0) extra += `<tr><td style="padding:14px 24px 0;color:#ddd;font:13px/1.5 Arial,sans-serif">${esc(t.depTxt(money(dep), hours))}</td></tr>`;
    if (b.ambience === "night") extra += `<tr><td style="padding:10px 24px 0;color:#e5453a;font:14px Arial,sans-serif">${esc(t.age)}</td></tr>`;
    if (!(card && dep > 0)) extra += `<tr><td style="padding:10px 24px 0;color:#aaa;font:13px/1.5 Arial,sans-serif">${esc(t.late)}</td></tr>`;   // con tarjeta, el aviso de cancelación ya lleva su enlace
  }
  const html = mailShell(`
<tr><td style="padding:28px 24px 8px;color:#fff;font:32px Arial,sans-serif;text-transform:uppercase">${esc(title)}</td></tr>
<tr><td style="padding:0 24px 20px;color:#ddd;font:16px/1.5 Arial,sans-serif">${esc(intro)}</td></tr>
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rowsHtml(rows)}</table></td></tr>
${button}${extra}
<tr><td style="padding:24px 24px 32px;color:#777;font:11px/1.5 Arial,sans-serif">${esc(t.privacy)}</td></tr>`);

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: brevoHeaders,
    body: JSON.stringify({ sender: { name: "ROCE", email: FROM }, replyTo: { email: REPLY_TO, name: "ROCE" }, to: [b.name ? { email: b.email, name: b.name } : { email: b.email }], subject: subject, htmlContent: html }),
  });
  if (!res.ok) return new Response("brevo error: " + (await res.text()), { status: 502 });

  // Newsletter solo si marcó la casilla de novedades.
  if (kind === "ok" && b.marketing_optin && LIST_NEWSLETTER > 0) {
    const [first, ...rest] = String(b.name).trim().split(/\s+/);
    const attributes: Record<string, string> = {};
    const aFirst = Deno.env.get("BREVO_ATTR_FIRSTNAME"); const aLast = Deno.env.get("BREVO_ATTR_LASTNAME");
    if (aFirst) attributes[aFirst] = first;
    if (aLast && rest.length) attributes[aLast] = rest.join(" ");
    await fetch("https://api.brevo.com/v3/contacts", { method: "POST", headers: brevoHeaders, body: JSON.stringify({ email: b.email, updateEnabled: true, listIds: [LIST_NEWSLETTER], attributes }) }).catch(() => {});
  }
  return new Response("sent");
}

// Contacto en la lista de Brevo de reservas de mesa (siempre que haya email: es comunicación de servicio sobre su reserva);
// en la newsletter solo si marcó la casilla de novedades. Si cambia el email, el antiguo sale de la lista.
async function syncTableContact(n: any, oldEmail?: string): Promise<void> {
  if (!n.email) return;
  if (oldEmail && oldEmail.toLowerCase() !== String(n.email).toLowerCase() && LIST_RESERVAS > 0) {
    await fetch(`https://api.brevo.com/v3/contacts/lists/${LIST_RESERVAS}/contacts/remove`, { method: "POST", headers: brevoHeaders, body: JSON.stringify({ emails: [oldEmail] }) }).catch(() => {});
  }
  const listIds = [LIST_RESERVAS, n.marketing_optin ? LIST_NEWSLETTER : 0].filter((x) => x > 0);
  if (!listIds.length) return;
  const attributes: Record<string, string> = {};
  const [first, ...rest] = String(n.name ?? "").trim().split(/\s+/);
  const aFirst = Deno.env.get("BREVO_ATTR_FIRSTNAME"); const aLast = Deno.env.get("BREVO_ATTR_LASTNAME");
  if (aFirst && first) attributes[aFirst] = first;
  if (aLast && rest.length) attributes[aLast] = rest.join(" ");
  await fetch("https://api.brevo.com/v3/contacts", { method: "POST", headers: brevoHeaders, body: JSON.stringify({ email: n.email, updateEnabled: true, listIds, attributes }) }).catch(() => {});
}

// Aviso interno de cada reserva de mesa nueva o anulada (para el equipo).
async function notifyTableStaff(b: any, what: string, key = "table_new", extra = ""): Promise<void> {
  const when = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(b.starts_at));
  await mailStaff(`${what} · mesa ${b.ambience === "night" ? "Restaurant & Cocktails" : "Coffee, Bakery & Kitchen"} · ${when} (${b.ref})`, `<p><b>${esc(what)}</b> · ${esc(when)} · ${b.party} persona(s)</p><p>${esc(b.name)} · ${esc(b.email)} · ${esc(b.phone)}<br>${b.notes ? esc(b.notes) + "<br>" : ""}Ref. ${esc(b.ref)}${b.deposit_cents > 0 ? " · fianza " + (b.deposit_cents / 100) + " € (" + esc(b.payment_status) + ")" : ""}</p>${extra}`, key);
}

// ─── Lista de espera (tabla dining_waitlist) ─────────────────────────────
//   INSERT                          → "Estás en la lista de espera"
//   UPDATE a "notified"             → "Se ha liberado una mesa" con el enlace para reservar
// Además, cuando se anula una reserva, se avisa a los primeros de la lista de ese día si ya hay sitio para su grupo.
const TW = {
  es: {
    locale: "es-ES", date: "Día", party: "Personas", time: "Hora preferida", any: "Cualquiera",
    joinSubject: "Estás en la lista de espera · ROCE", joinTitle: "En lista de espera", joinIntro: "Te avisaremos por email en cuanto se libere una mesa para tu grupo. No es una reserva: cuando te escribamos, reserva cuanto antes porque las mesas se ocupan rápido.",
    freeSubject: "Se ha liberado una mesa · ROCE", freeTitle: "¡Hay mesa!", freeIntro: "Se ha liberado una mesa para tu grupo. Reserva ahora, antes de que se ocupe.", freeBtn: "Reservar mesa",
    privacy: "BRUNCH DINNER ETC. SL (ROCE) trata tus datos para gestionar tu solicitud de lista de espera. Más información en https://roce.es/privacidad.html o escribiendo a reservas@roce.es.",
  },
  en: {
    locale: "en-GB", date: "Day", party: "Guests", time: "Preferred time", any: "Any",
    joinSubject: "You're on the waiting list · ROCE", joinTitle: "On the waiting list", joinIntro: "We will email you as soon as a table opens up for your group. This is not a booking: when we write, book quickly because tables go fast.",
    freeSubject: "A table has opened up · ROCE", freeTitle: "A table is free!", freeIntro: "A table has opened up for your group. Book now before it is taken.", freeBtn: "Book a table",
    privacy: "BRUNCH DINNER ETC. SL (ROCE) processes your data to manage your waiting list request. More information at https://roce.es/privacidad.html or by writing to reservas@roce.es.",
  },
};

async function sendWaitlistEmail(kind: "join" | "free", w: any): Promise<Response> {
  if (!w.email) return new Response("no email");
  const t = TW[w.lang === "en" ? "en" : "es"];
  const day = new Intl.DateTimeFormat(t.locale, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(w.want_date + "T12:00:00Z"));
  const rows = [[t.date, day], [t.party, String(w.party)], [t.time, w.want_time || t.any]];
  const link = `${SITE}/reservas/?d=${w.want_date}&p=${w.party}${w.ambience ? "#" + (w.ambience === "day" ? "coffee-bakery-kitchen" : "restaurant-cocktails") : ""}`;
  const html = mailShell(`
<tr><td style="padding:28px 24px 8px;color:#fff;font:32px Arial,sans-serif;text-transform:uppercase">${esc(kind === "free" ? t.freeTitle : t.joinTitle)}</td></tr>
<tr><td style="padding:0 24px 20px;color:#ddd;font:16px/1.5 Arial,sans-serif">${esc(kind === "free" ? t.freeIntro : t.joinIntro)}</td></tr>
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rowsHtml(rows)}</table></td></tr>
${kind === "free" ? btnHtml(link, t.freeBtn) : ""}
<tr><td style="padding:24px 24px 32px;color:#777;font:11px/1.5 Arial,sans-serif">${esc(t.privacy)}</td></tr>`);
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: brevoHeaders,
    body: JSON.stringify({ sender: { name: "ROCE", email: FROM }, replyTo: { email: REPLY_TO, name: "ROCE" }, to: [w.name ? { email: w.email, name: w.name } : { email: w.email }], subject: kind === "free" ? t.freeSubject : t.joinSubject, htmlContent: html }),
  });
  return res.ok ? new Response("sent") : new Response("brevo error: " + (await res.text()), { status: 502 });
}

async function handleWaitlist(p: any): Promise<Response> {
  const n = p.record, o = p.old_record ?? {};
  if (p.type === "INSERT" && n.status === "waiting") return await sendWaitlistEmail("join", n);
  if (p.type === "UPDATE" && n.status === "notified" && o.status !== "notified") return await sendWaitlistEmail("free", n);
  return new Response("ignored");
}

// Al anularse una reserva: avisa a los primeros de la lista de espera de ese día que ya tengan sitio.
async function notifyWaitlistFor(b: any): Promise<void> {
  try {
    const sb = serviceClient();
    const local = new Date(new Date(b.starts_at).toLocaleString("en-US", { timeZone: "Europe/Madrid" }));
    if (local.getHours() < 6) local.setDate(local.getDate() - 1); // la madrugada pertenece al día anterior
    const ymd = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, "0")}-${String(local.getDate()).padStart(2, "0")}`;
    const { data: list } = await sb.from("dining_waitlist").select("id, party, ambience").eq("want_date", ymd).eq("status", "waiting").neq("email", "").order("created_at").limit(8);   // sin email no hay a quién avisar: se le llama desde el panel
    if (!list || !list.length) return;
    const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
    let sent = 0;
    for (const w of list) {
      if (sent >= 3) break;
      if (w.ambience && w.ambience !== b.ambience) continue;
      const { data: slots } = await anon.rpc("dining_slots", { p_date: ymd, p_party: w.party, p_ambience: w.ambience });
      if (!slots || !slots.length) continue;
      await sb.from("dining_waitlist").update({ status: "notified", notified_at: new Date().toISOString() }).eq("id", w.id).eq("status", "waiting");
      sent++;
    }
  } catch (e) { console.error("waitlist", String(e)); }
}

async function handleTableBooking(p: any): Promise<Response> {
  const n = p.record, o = p.old_record ?? {};
  if (p.type === "INSERT") await syncTableContact(n);
  if (p.type === "UPDATE" && String(o.email ?? "").toLowerCase() !== String(n.email ?? "").toLowerCase()) await syncTableContact(n, o.email || undefined);
  if (p.type === "INSERT") {
    // La visita que se crea sola al cobrar un pedido de la app (notas «Pedido de la app …») no es una reserva: el cliente recibe el
    // correo de su pedido (handleAppOrder), no el de «mesa confirmada», y el equipo ya la ve en el plano de RoceCover.
    if (String(n.notes ?? "").startsWith("Pedido de la app")) return new Response("app order visit: no booking email");
    if (n.status === "confirmed" || n.status === "seated") {
      if (n.source !== "admin") await notifyTableStaff(n, "Reserva de mesa");
      return await sendTableEmail("ok", n);
    }
    if (n.status === "pending" && n.source === "admin") return await sendTableEmail("pay", n);
    return new Response("awaiting payment");
  }
  if (p.type === "UPDATE") {
    // Avisos opcionales del equipo (se eligen en RoceCover → Equipo): no vino y cambios de día, hora o personas.
    if (n.status === "no_show" && o.status !== "no_show") await notifyTableStaff(n, "Reserva de mesa: no vino", "table_noshow");
    if (n.status === o.status && ["confirmed", "pending"].includes(n.status) && !String(n.notes ?? "").startsWith("Pedido de la app") && (n.starts_at !== o.starts_at || n.party !== o.party)) {
      const fm = (iso: string) => new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
      await notifyTableStaff(n, "Reserva de mesa modificada", "table_changed", `<p>Antes: ${esc(fm(o.starts_at))} · ${esc(String(o.party))} persona(s)<br>Ahora: ${esc(fm(n.starts_at))} · ${esc(String(n.party))} persona(s)</p>`);
    }
    // Email corregido desde el panel: la confirmación (o la petición de tarjeta) sale sola a la dirección nueva.
    if (n.email && String(o.email ?? "").toLowerCase() !== String(n.email).toLowerCase() && n.status === o.status && new Date(n.starts_at).getTime() > Date.now()) {
      if (n.status === "confirmed") return await sendTableEmail("ok", n);
      if (n.status === "pending" && n.source === "admin") return await sendTableEmail("pay", n);
    }
    // Ampliación propuesta por el equipo: se le pide al cliente que acepte la nueva garantía.
    if (n.status === "confirmed" && n.grow_party && (n.grow_party !== o.grow_party || n.grow_deposit_cents !== o.grow_deposit_cents)) return await sendTableEmail("grow", n);
    // Día, hora o personas cambiados desde el panel en una reserva confirmada: el cliente recibe «Reserva modificada» con el antes y el ahora.
    // (Las notas son internas y no avisan a nadie. Si el cambio es por aceptar una ampliación, ya sale el aviso de «actualizada».)
    if (n.email && n.status === "confirmed" && o.status === "confirmed" && n.payment_status === o.payment_status && n.deposit_accepted_at === o.deposit_accepted_at
      && !String(n.notes ?? "").startsWith("Pedido de la app") && (new Date(n.starts_at).getTime() !== new Date(o.starts_at).getTime() || n.party !== o.party) && new Date(n.starts_at).getTime() > Date.now()) return await sendTableEmail("changed", n, o);
    // El cliente ha aceptado una garantía mayor: confirmación con los datos nuevos.
    if (n.status === "confirmed" && n.deposit_accepted_at && n.deposit_accepted_at !== o.deposit_accepted_at) return await sendTableEmail("updated", n);
    if (n.payment_status === "paid" && o.payment_status !== "paid" && n.status === "confirmed") {
      await notifyTableStaff(n, "Reserva de mesa (fianza pagada)");
      return await sendTableEmail("ok", n);
    }
    if (n.payment_status === "guaranteed" && o.payment_status !== "guaranteed" && n.status === "confirmed") {
      await notifyTableStaff(n, "Reserva de mesa (tarjeta de garantía guardada)");
      return await sendTableEmail("ok", n);
    }
    if (n.payment_status === "charged" && o.payment_status !== "charged") {
      await notifyTableStaff(n, "Penalización cobrada", "table_charged");
      return await sendTableEmail("charge", n);
    }
    // Anulada con poca antelación y tarjeta de garantía: se cobra la penalización sin esperar a nadie
    // (la página de la reserva también lo pide; el candado de la función de pago evita cobrar dos veces).
    if (n.status === "cancelled" && n.late_cancel === true && n.payment_status === "guaranteed" && o.late_cancel !== true) {
      await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/redsys`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
        body: JSON.stringify({ action: "table_charge", token: n.token }),
      }).catch(() => {});
    }
    if ((n.status === "cancelled" || n.status === "no_show") && o.status !== n.status && ["confirmed", "pending"].includes(o.status)) await notifyWaitlistFor(n);
    if (n.status === "cancelled" && o.status !== "cancelled" && ["confirmed", "pending"].includes(o.status)) {
      // Solo se avisa si ya se había confirmado o se había pagado algo: una pendiente que nunca se pagó no merece email.
      if (o.status === "confirmed" || o.payment_status === "paid" || o.payment_status === "guaranteed") {
        await notifyTableStaff(n, "Reserva de mesa anulada", "table_cancelled");
        // Anulada y devuelta a la vez (desde el panel): un solo email, el de la devolución.
        return await sendTableEmail(n.payment_status === "refunded" ? "refund" : "cancel", n);
      }
      return new Response("ignored");
    }
    if (n.payment_status === "refunded" && o.payment_status !== "refunded") return await sendTableEmail("refund", n);
  }
  return new Response("ignored");
}

// ─── Recordatorio de 24 h y email de valoración tras la visita ──────────────
// Los dispara un programador cada 5 minutos ({action:"table_sweep"}, ver supabase/cron_mesas.sql): recordatorio, valoración y carritos abandonados.
// Cada reserva recibe un solo recordatorio y una sola petición de valoración (columnas reminder_sent_at / review_sent_at).
const GOOGLE_REVIEW_URL = Deno.env.get("GOOGLE_REVIEW_URL") ?? "";   // enlace "Dejar una reseña" de la ficha de Google
const INSTAGRAM_URL = Deno.env.get("INSTAGRAM_URL") ?? "https://www.instagram.com/somosroce";
const TM = {
  es: {
    locale: "es-ES", ref: "Referencia", date: "Día", time: "Hora", party: "Personas", zone: "Zona",
    remSubject: (w: string) => `Te esperamos · ROCE · ${w}`, remTitle: "Te esperamos", remIntro: "Te recordamos tu reserva en ROCE. ¿Nos confirmas que vienes?",
    remBtn: "Confirmo que vengo", remCancel: "Anular o cambiar mi reserva",
    remLate: (h: number) => `Si no puedes venir, anula con al menos ${h} h de antelación desde el enlace (o escríbenos a reservas@roce.es).`,
    revSubject: "¿Qué tal en ROCE?", revTitle: "Gracias por venir",
    revIntro: "Esperamos que lo hayas pasado bien. Si te ha gustado, una reseña nos ayuda muchísimo a que más gente nos encuentre. Son 30 segundos.",
    revBtn: "Dejar una reseña en Google", revPrivate: "Prefiero contároslo en privado", revIg: "Y si subes una historia, etiquétanos en Instagram: @somosroce",
    revMailSubject: "Mi visita a ROCE",
  },
  en: {
    locale: "en-GB", ref: "Reference", date: "Day", time: "Time", party: "Guests", zone: "Area",
    remSubject: (w: string) => `See you soon · ROCE · ${w}`, remTitle: "See you soon", remIntro: "A reminder of your booking at ROCE. Can you confirm you are coming?",
    remBtn: "I'm coming", remCancel: "Cancel or change my booking",
    remLate: (h: number) => `If you can't make it, please cancel at least ${h} h in advance from the link (or write to reservas@roce.es).`,
    revSubject: "How was ROCE?", revTitle: "Thanks for coming",
    revIntro: "We hope you had a great time. If you enjoyed it, a review really helps more people find us. It takes 30 seconds.",
    revBtn: "Leave a Google review", revPrivate: "I'd rather tell you privately", revIg: "And if you post a story, tag us on Instagram: @somosroce",
    revMailSubject: "My visit to ROCE",
  },
};
const madridHour = (d: Date) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hourCycle: "h23" }).format(d));
// La valoración sale ~2 h después de terminar la visita y nunca de noche (de 23:00 a 10:00 espera a la mañana).
function reviewAt(finished: Date): number {
  let c = finished.getTime() + 2 * 3600e3;
  for (let i = 0; i < 60; i++) { const h = madridHour(new Date(c)); if (h >= 10 && h <= 22) break; c += 30 * 60e3; }
  return c;
}
async function sendTableReminder(b: any): Promise<boolean> {
  const l = b.lang === "en" ? "en" : "es"; const t = TM[l];
  const { data: z } = await serviceClient().from("dining_zones").select("name_es, name_en, free_cancel_hours").eq("id", b.zone_id).maybeSingle();
  const starts = new Date(b.starts_at);
  const day = new Intl.DateTimeFormat(t.locale, { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long" }).format(starts);
  const hm = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(starts);
  const zone = z ? (l === "en" && z.name_en ? z.name_en : z.name_es) : "";
  const amb = TT[l].ambience[b.ambience] ?? "";
  const page = `${SITE}/reserva/?t=${b.token}`;
  const rows = [[t.ref, b.ref], [t.date, day], [t.time, hm], [t.party, String(b.party)], ...(zone ? [[t.zone, zone]] : [])];
  const html = mailShell(`
<tr><td style="padding:28px 24px 8px;color:#fff;font:32px Arial,sans-serif;text-transform:uppercase">${esc(t.remTitle)}</td></tr>
<tr><td style="padding:0 24px 20px;color:#ddd;font:16px/1.5 Arial,sans-serif">${esc(t.remIntro)}</td></tr>
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rowsHtml(rows)}</table></td></tr>
${btnHtml(`${page}&c=1`, t.remBtn)}
<tr><td align="center" style="padding:12px 24px 0"><a href="${page}" style="color:#aaa;font:13px Arial,sans-serif">${esc(t.remCancel)}</a></td></tr>
<tr><td style="padding:14px 24px 0;color:#aaa;font:13px/1.5 Arial,sans-serif">${esc(t.remLate(z?.free_cancel_hours ?? 24))}</td></tr>
<tr><td style="padding:24px 24px 32px;color:#777;font:11px/1.5 Arial,sans-serif">${esc(TT[l].privacy)}</td></tr>`);
  const res = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", headers: brevoHeaders,
    body: JSON.stringify({ sender: { name: "ROCE", email: FROM }, replyTo: { email: REPLY_TO, name: "ROCE" }, to: [b.name ? { email: b.email, name: b.name } : { email: b.email }], subject: t.remSubject(`${day} · ${hm}`), htmlContent: html }) });
  return res.ok;
}
async function sendTableReview(b: any): Promise<boolean> {
  const l = b.lang === "en" ? "en" : "es"; const t = TM[l];
  const mailto = `mailto:${REPLY_TO}?subject=${encodeURIComponent(t.revMailSubject + " · " + b.ref)}`;
  const html = mailShell(`
<tr><td style="padding:28px 24px 8px;color:#fff;font:32px Arial,sans-serif;text-transform:uppercase">${esc(t.revTitle)}${b.name ? ", " + esc(String(b.name).trim().split(/\s+/)[0]) : ""}</td></tr>
<tr><td style="padding:0 24px 20px;color:#ddd;font:16px/1.5 Arial,sans-serif">${esc(t.revIntro)}</td></tr>
${btnHtml(GOOGLE_REVIEW_URL, t.revBtn)}
<tr><td align="center" style="padding:12px 24px 0"><a href="${mailto}" style="color:#aaa;font:13px Arial,sans-serif">${esc(t.revPrivate)}</a></td></tr>
<tr><td align="center" style="padding:16px 24px 0"><a href="${INSTAGRAM_URL}" style="color:#aaa;font:13px Arial,sans-serif">${esc(t.revIg)}</a></td></tr>
<tr><td style="padding:24px 24px 32px;color:#777;font:11px/1.5 Arial,sans-serif">${esc(TT[l].privacy)}</td></tr>`);
  const res = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", headers: brevoHeaders,
    body: JSON.stringify({ sender: { name: "ROCE", email: FROM }, replyTo: { email: REPLY_TO, name: "ROCE" }, to: [b.name ? { email: b.email, name: b.name } : { email: b.email }], subject: t.revSubject, htmlContent: html }) });
  return res.ok;
}
// ─── Carritos abandonados ───────────────────────────────────────────────────────────────────────────
// A los 5 minutos de dejar a medias la tarjeta/fianza de una mesa o el pago de unas entradas se le escribe UNA vez
// ("sigue con tu reserva" / "sigue con tu compra"). Columna abandon_mail_at en table_bookings y bookings (supabase/mails_abandono.sql).
const ABANDON_MIN = 5;
const AB = {
  es: {
    locale: "es-ES", ref: "Referencia", date: "Día", time: "Hora", party: "Personas", tickets: "Entradas", event: "Evento", total: "Total",
    tTitle: "Sigue con tu reserva", tSubject: (w: string) => `Sigue con tu reserva · ROCE · ${w}`,
    tCard: (u: string) => `Te has quedado a medias. Tu mesa sigue guardada: añade una tarjeta como garantía antes del ${u} para confirmarla. No se cobra nada ahora.`,
    tDep: (m: string, u: string) => `Te has quedado a medias. Tu mesa sigue guardada: paga la fianza de ${m} antes del ${u} para confirmarla.`,
    tBtnCard: "Añadir tarjeta y confirmar", tBtnDep: "Pagar fianza y confirmar",
    eTitle: "Sigue con tu compra", eSubject: (t: string) => `Sigue con tu compra · ${t}`,
    eIntro: (q: number, t: string) => `Has dejado a medias la compra de ${q} entrada${q === 1 ? "" : "s"} para ${t}. Aún puedes terminarla.`,
    eBtn: "Terminar mi compra", tail: "Si ya lo has completado o no quieres seguir, ignora este mensaje.", eTail: "Guardamos tus entradas solo unos minutos más; después se liberan. Si ya lo has completado o no quieres seguir, ignora este mensaje.",
  },
  en: {
    locale: "en-GB", ref: "Reference", date: "Day", time: "Time", party: "Guests", tickets: "Tickets", event: "Event", total: "Total",
    tTitle: "Finish your booking", tSubject: (w: string) => `Finish your booking · ROCE · ${w}`,
    tCard: (u: string) => `You left it halfway. Your table is still held: add a card as a guarantee before ${u} to confirm it. Nothing is charged now.`,
    tDep: (m: string, u: string) => `You left it halfway. Your table is still held: pay the ${m} deposit before ${u} to confirm it.`,
    tBtnCard: "Add card and confirm", tBtnDep: "Pay deposit and confirm",
    eTitle: "Finish your purchase", eSubject: (t: string) => `Finish your purchase · ${t}`,
    eIntro: (q: number, t: string) => `You left your purchase of ${q} ticket${q === 1 ? "" : "s"} for ${t} halfway. You can still complete it.`,
    eBtn: "Finish my purchase", tail: "If you already completed it or don't want to continue, just ignore this message.", eTail: "We hold your tickets for just a few more minutes, then they are released. If you already completed it or don't want to continue, just ignore this message.",
  },
};
async function brevoSend(to: { email: string; name?: string }, subject: string, html: string): Promise<boolean> {
  const res = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", headers: brevoHeaders,
    body: JSON.stringify({ sender: { name: "ROCE", email: FROM }, replyTo: { email: REPLY_TO, name: "ROCE" }, to: [to.name ? { email: to.email, name: to.name } : { email: to.email }], subject: subject, htmlContent: html }) });
  return res.ok;
}
async function sendAbandonedTable(b: any): Promise<boolean> {
  const l = b.lang === "en" ? "en" : "es", a = AB[l];
  const { data: z } = await serviceClient().from("dining_zones").select("name_es, name_en, payment_mode").eq("id", b.zone_id).maybeSingle();
  const starts = new Date(b.starts_at), dep = Number(b.deposit_cents ?? 0);
  const day = new Intl.DateTimeFormat(a.locale, { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long" }).format(starts);
  const hm = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(starts);
  const until = b.hold_until ? new Intl.DateTimeFormat(a.locale, { timeZone: "Europe/Madrid", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(b.hold_until)) : "";
  const money = (c: number) => (c / 100).toLocaleString(a.locale, { style: "currency", currency: "EUR", minimumFractionDigits: c % 100 ? 2 : 0 });
  const card = (b.pay_mode || z?.payment_mode) === "card";
  const rows = [[a.ref, b.ref], [a.date, day], [a.time, hm], [a.party, String(b.party)]];
  const html = mailShell(`
<tr><td style="padding:28px 24px 8px;color:#fff;font:32px Arial,sans-serif;text-transform:uppercase">${esc(a.tTitle)}</td></tr>
<tr><td style="padding:0 24px 20px;color:#ddd;font:16px/1.5 Arial,sans-serif">${esc(card ? a.tCard(until) : a.tDep(money(dep), until))}</td></tr>
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rowsHtml(rows)}</table></td></tr>
${btnHtml(`${SITE}/reserva/?t=${b.token}`, card ? a.tBtnCard : a.tBtnDep)}
<tr><td style="padding:14px 24px 0;color:#aaa;font:13px/1.5 Arial,sans-serif">${esc(a.tail)}</td></tr>
<tr><td style="padding:24px 24px 32px;color:#777;font:11px/1.5 Arial,sans-serif">${esc(TT[l].privacy)}</td></tr>`);
  return await brevoSend({ email: b.email, name: b.name }, a.tSubject(`${day} · ${hm}`), html);
}
async function sendAbandonedEvent(b: any, ev: any): Promise<boolean> {
  const l = b.lang === "en" ? "en" : "es", a = AB[l];
  const title = l === "en" && ev.title_en ? ev.title_en : ev.title_es;
  const when = new Intl.DateTimeFormat(a.locale, { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(ev.starts_at));
  const total = (Number(b.total_cents ?? 0) / 100).toLocaleString(a.locale, { style: "currency", currency: "EUR" });
  const rows = [[a.event, title], [a.date, when], [a.tickets, String(b.qty)], [a.total, total]];
  const html = mailShell(`
<tr><td style="padding:28px 24px 8px;color:#fff;font:32px Arial,sans-serif;text-transform:uppercase">${esc(a.eTitle)}</td></tr>
<tr><td style="padding:0 24px 20px;color:#ddd;font:16px/1.5 Arial,sans-serif">${esc(a.eIntro(Number(b.qty), title))}</td></tr>
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rowsHtml(rows)}</table></td></tr>
${btnHtml(`${SITE}/eventos/entradas/?e=${encodeURIComponent(b.event_id)}`, a.eBtn)}
<tr><td style="padding:14px 24px 0;color:#aaa;font:13px/1.5 Arial,sans-serif">${esc(a.eTail)}</td></tr>
<tr><td style="padding:24px 24px 32px;color:#777;font:11px/1.5 Arial,sans-serif">${esc(T[l].privacy)}</td></tr>`);
  return await brevoSend({ email: b.email, name: b.name }, a.eSubject(title), html);
}
async function sweepAbandoned(): Promise<{ tables: number; events: number; skipped: number }> {
  const sb = serviceClient(), now = Date.now(), iso = (ms: number) => new Date(ms).toISOString();
  let tables = 0, events = 0, skipped = 0;
  // Mesas: pendientes de tarjeta/fianza, con la mesa todavía retenida.
  const { data: tb } = await sb.from("table_bookings").select("*").eq("status", "pending").is("abandon_mail_at", null).neq("email", "")
    .lte("created_at", iso(now - ABANDON_MIN * 60e3)).gt("created_at", iso(now - 6 * 3600e3)).gt("hold_until", iso(now)).limit(40);
  for (const b of tb ?? []) {
    const mark = () => sb.from("table_bookings").update({ abandon_mail_at: new Date().toISOString() }).eq("id", b.id);
    const t0 = new Date(b.starts_at).getTime();
    const { data: done } = await sb.from("table_bookings").select("id").ilike("email", b.email).in("status", ["confirmed", "seated", "completed"])
      .gt("created_at", b.created_at).gte("starts_at", iso(t0 - 86400e3)).lte("starts_at", iso(t0 + 86400e3)).limit(1);
    if (done && done.length) { await mark(); skipped++; continue; }    // ya terminó otra reserva ese día: no se le molesta
    if (await sendAbandonedTable(b)) { await mark(); tables++; }
  }
  // Entradas: compra pendiente de pago (la plaza se retiene 30 min), de un evento que todavía no ha pasado.
  const { data: eb } = await sb.from("bookings").select("*").eq("status", "pending").eq("payment_status", "pending").is("abandon_mail_at", null).neq("email", "")
    .lte("created_at", iso(now - ABANDON_MIN * 60e3)).gt("created_at", iso(now - 30 * 60e3)).limit(40);
  for (const b of eb ?? []) {
    const mark = () => sb.from("bookings").update({ abandon_mail_at: new Date().toISOString() }).eq("id", b.id);
    const { data: ev } = await sb.from("events").select("*").eq("id", b.event_id).maybeSingle();
    if (!ev || new Date(ev.starts_at).getTime() + Number(ev.duration_h ?? 0) * 3600e3 < now) { await mark(); skipped++; continue; }
    const { data: done } = await sb.from("bookings").select("id").ilike("email", b.email).eq("event_id", b.event_id).eq("status", "confirmed").gt("created_at", b.created_at).limit(1);
    if (done && done.length) { await mark(); skipped++; continue; }
    if (await sendAbandonedEvent(b, ev)) { await mark(); events++; }
  }
  return { tables, events, skipped };
}
// Entradas sin pagar: 5 minutos después del email «sigue con tu compra» la reserva se borra y la plaza queda libre del todo.
// Solo si sigue «pendiente» y por cobrar; nunca si el banco la ha cobrado o hay un pago en marcha (un intento de los últimos 15 min:
// si pagara después de borrarla, el cliente habría pagado sin entrada). Solo las de las últimas 24 h: lo anterior se deja como está.
const PENDING_DELETE_MIN = 5, PAYMENT_QUIET_MIN = 15;
async function sweepExpiredEvents(): Promise<number> {
  const sb = serviceClient(), now = Date.now(), iso = (ms: number) => new Date(ms).toISOString();
  const { data: old } = await sb.from("bookings").select("id").eq("status", "pending").eq("payment_status", "pending")
    .not("abandon_mail_at", "is", null).lte("abandon_mail_at", iso(now - PENDING_DELETE_MIN * 60e3)).gt("created_at", iso(now - 24 * 3600e3)).limit(40);
  let deleted = 0;
  for (const b of old ?? []) {
    const { data: pays } = await sb.from("payments").select("status, updated_at").eq("booking_id", b.id);
    if ((pays ?? []).some((p: any) => p.status === "paid" || new Date(p.updated_at).getTime() > now - PAYMENT_QUIET_MIN * 60e3)) continue;
    const { data: gone } = await sb.from("bookings").delete().eq("id", b.id).eq("status", "pending").eq("payment_status", "pending").select("id");
    if (gone && gone.length) deleted++;
  }
  return deleted;
}
async function sweepTableMails(): Promise<Response> {
  const sb = serviceClient();
  const now = Date.now();
  let reminders = 0, reviews = 0, skipped = 0;
  // 1) Recordatorio: reservas confirmadas que empiezan dentro de 24 h (y no antes de 3 h). Las hechas con menos de 26 h de antelación
  //    acaban de recibir su confirmación: no se les recuerda.
  const { data: rem } = await sb.from("table_bookings").select("*").eq("status", "confirmed").is("reminder_sent_at", null).neq("email", "")
    .gt("starts_at", new Date(now + 3 * 3600e3).toISOString()).lte("starts_at", new Date(now + 24 * 3600e3).toISOString()).limit(40);
  for (const b of rem ?? []) {
    const mark = () => sb.from("table_bookings").update({ reminder_sent_at: new Date().toISOString() }).eq("id", b.id);
    if (new Date(b.starts_at).getTime() - new Date(b.created_at).getTime() < 26 * 3600e3) { await mark(); skipped++; continue; }
    if (await sendTableReminder(b)) { await mark(); reminders++; }
  }
  // 2) Valoración: visitas terminadas en los últimos 3 días, en el momento calculado por reviewAt(); a nadie se le pide dos veces en 21 días.
  if (GOOGLE_REVIEW_URL) {
    const { data: rev } = await sb.from("table_bookings").select("*").eq("status", "completed").is("review_sent_at", null).neq("email", "")
      .not("finished_at", "is", null).gt("finished_at", new Date(now - 3 * 86400e3).toISOString()).limit(40);
    for (const b of rev ?? []) {
      if (now < reviewAt(new Date(b.finished_at))) continue;
      const { data: dup } = await sb.from("table_bookings").select("id").ilike("email", b.email).gt("review_sent_at", new Date(now - 21 * 86400e3).toISOString()).limit(1);
      const stamp = (d: Date) => sb.from("table_bookings").update({ review_sent_at: d.toISOString() }).eq("id", b.id);
      if (dup && dup.length) { await stamp(new Date(0)); skipped++; continue; }
      if (await sendTableReview(b)) { await stamp(new Date()); reviews++; }
    }
  }
  const abandoned = await sweepAbandoned();
  const expired = await sweepExpiredEvents();
  return new Response(JSON.stringify({ reminders, reviews, skipped, abandoned, expired, review_url: !!GOOGLE_REVIEW_URL }), { headers: { "content-type": "application/json" } });
}

// ─── Ingresos a un bote prepagado: justificante + validación por email ──────
// (Sin copia oculta al equipo: el email lleva el enlace que valida, solo debe llegar al buzón de reservas.)
// RoceCover registra el ingreso como «pendiente» con el justificante adjunto y llama a topup_notify (con la sesión del equipo).
// La propietaria recibe un email con un enlace a roce.es/validar-ingreso/#t=… ; esa página pide los datos (topup_view) y,
// solo cuando ella pulsa Validar o Rechazar, los decide (topup_decide). El enlace es un secreto de un solo uso: en la base de datos
// solo se guarda su hash y no actúa por sí solo (abrirlo, o que un antivirus lo pre-cargue, no valida nada).
const jsonRes = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "content-type": "application/json" } });
const eurTxt = (c: number) => (c / 100).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
const madridTxt = (iso: string) => new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
async function sha256Hex(t: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const TOPUP_DAYS = 14;
// El aviso de validar un ingreso va SIEMPRE y SOLO a esta dirección (no al buzón de reservas ni a copias ocultas): el enlace es un secreto.
const TOPUP_APPROVER = "gerard@roce.es";
async function mailTopupApprover(subject: string, htmlContent: string): Promise<boolean> {
  try {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", headers: brevoHeaders, body: JSON.stringify({ sender: { name: "ROCE", email: FROM }, to: [{ email: TOPUP_APPROVER }], subject, htmlContent: mailShell(`<tr><td style="padding:24px 24px 32px;color:#ddd;font:15px/1.6 Arial,sans-serif">${htmlContent}</td></tr>`) }) });
    if (!r.ok) { console.error("aviso de ingreso no enviado:", r.status, (await r.text()).slice(0, 300)); return false; }
    return true;
  } catch (e) { console.error("aviso de ingreso no enviado:", String(e)); return false; }
}
// ¿La petición viene de alguien del equipo con acceso a Cuentas? (se comprueba con su propia sesión, igual que hace el panel)
async function topupStaffOk(req: Request): Promise<boolean> {
  const auth = req.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S+/i.test(auth)) return false;
  try {
    const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/has_tab`, { method: "POST", headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY")!, Authorization: auth, "content-type": "application/json" }, body: JSON.stringify({ t: "tables_accounts" }) });
    return r.ok && (await r.json()) === true;
  } catch { return false; }
}
// ¿La persona que llama tiene esa pestaña del panel? (con su propia sesión)
async function staffHasTab(req: Request, tab: string): Promise<boolean> {
  const auth = req.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S+/i.test(auth)) return false;
  try {
    const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/has_tab`, { method: "POST", headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY")!, Authorization: auth, "content-type": "application/json" }, body: JSON.stringify({ t: tab }) });
    return r.ok && (await r.json()) === true;
  } catch { return false; }
}
// Estado de entrega de correos ya enviados, según Brevo (entregado, abierto, rebotado…). Brevo solo guarda unos 30 días.
async function emailStatus(ids: string[]): Promise<Response> {
  const out: Record<string, { status: string; detail: string }> = {};
  for (const id of ids.slice(0, 15)) {
    try {
      const l = await fetch(`https://api.brevo.com/v3/smtp/emails?messageId=${encodeURIComponent(id)}&limit=1`, { headers: brevoHeaders });
      if (!l.ok) { out[id] = { status: "unknown", detail: "Brevo respondió " + l.status }; continue; }
      const uuid = (await l.json())?.transactionalEmails?.[0]?.uuid;
      if (!uuid) { out[id] = { status: "unknown", detail: "Brevo ya no guarda este correo (más de 30 días) o aún no lo ve." }; continue; }
      const d = await fetch(`https://api.brevo.com/v3/smtp/emails/${uuid}`, { headers: brevoHeaders });
      if (!d.ok) { out[id] = { status: "unknown", detail: "Brevo respondió " + d.status }; continue; }
      const ev: string[] = ((await d.json())?.events ?? []).map((e: any) => String(e?.name ?? ""));
      const has = (n: string) => ev.indexOf(n) !== -1;
      const bad = ["hardBounces", "blocked", "invalid", "spam", "unsubscribed"].filter(has)[0];
      out[id] = bad ? { status: "failed", detail: bad } : has("opened") || has("clicks") ? { status: "opened", detail: "" } : has("delivered") ? { status: "delivered", detail: "" } : has("softBounces") || has("deferred") ? { status: "delayed", detail: "" } : { status: "sent", detail: "" };
    } catch (e) { out[id] = { status: "unknown", detail: String(e).slice(0, 120) }; }
  }
  return jsonRes({ ok: true, status: out });
}
async function topupNotify(moveId: string): Promise<Response> {
  const sb = serviceClient();
  const { data: mv } = await sb.from("dining_account_moves").select("id, account_id, amount_cents, kind, note, created_by, created_at, status").eq("id", moveId).maybeSingle();
  if (!mv || mv.kind !== "topup") return jsonRes({ ok: false, error: "not_found" }, 404);
  if (mv.status !== "pending") return jsonRes({ ok: false, error: "not_pending" }, 409);
  const { data: acc } = await sb.from("dining_accounts").select("name").eq("id", mv.account_id).maybeSingle();
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  const { error } = await sb.from("dining_account_approvals").upsert({ move_id: mv.id, token_hash: await sha256Hex(token), expires_at: new Date(Date.now() + TOPUP_DAYS * 86400000).toISOString() });
  if (error) { console.error("topup_notify:", error.message); return jsonRes({ ok: false, error: "db" }, 500); }
  const link = `${SITE}/validar-ingreso/#t=${token}`;
  const name = esc(String(acc?.name ?? "cuenta"));
  const sent = await mailTopupApprover(`Validar ingreso de ${eurTxt(mv.amount_cents)} en «${acc?.name ?? "cuenta"}»`, `
    <h2 style="margin:0 0 12px;font:700 20px Arial,sans-serif;color:#fff">Ingreso pendiente de validar</h2>
    <p style="margin:0 0 14px">${esc(String(mv.created_by || "El equipo"))} ha registrado un ingreso en el bote prepagado de <b>${name}</b> y ha adjuntado el justificante de la transferencia.</p>
    <p style="margin:0 0 14px;padding:12px 14px;background:#1a1a1a;border-left:3px solid #fff">Importe: <b>${eurTxt(mv.amount_cents)}</b><br>Concepto: ${esc(String(mv.note || "—"))}<br>Registrado: ${esc(madridTxt(mv.created_at))}</p>
    <p style="margin:0 0 18px">Hasta que lo valides, <b>este importe no cuenta como saldo</b>. Comprueba en el banco que el dinero ha llegado y revisa el justificante antes de validar.</p>
    <p style="margin:0 0 18px"><a href="${link}" style="display:inline-block;padding:13px 22px;background:#fff;color:#0a0a0a;font:700 15px Arial,sans-serif;text-decoration:none">Revisar justificante y validar</a></p>
    <p style="margin:0;font-size:12px;color:#888">El enlace caduca en ${TOPUP_DAYS} días y es personal: no lo reenvíes. Quien lo abra podrá validar o rechazar este ingreso.</p>`);
  return sent ? jsonRes({ ok: true }) : jsonRes({ ok: false, error: "mail" }, 502);
}
// Busca el ingreso al que da acceso un enlace. El enlace solo sirve mientras no se ha decidido y no ha caducado.
async function topupFind(token: string) {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const sb = serviceClient();
  const { data: ap } = await sb.from("dining_account_approvals").select("move_id, expires_at").eq("token_hash", await sha256Hex(token)).maybeSingle();
  if (!ap) return null;
  const { data: mv } = await sb.from("dining_account_moves").select("id, account_id, amount_cents, kind, note, created_by, created_at, status, proof_path, decided_at, reject_reason").eq("id", ap.move_id).maybeSingle();
  if (!mv || mv.kind !== "topup") return null;
  const { data: acc } = await sb.from("dining_accounts").select("name").eq("id", mv.account_id).maybeSingle();
  return { sb, mv, accName: String(acc?.name ?? ""), expired: new Date(ap.expires_at).getTime() < Date.now() };
}
async function topupView(token: string): Promise<Response> {
  const f = await topupFind(token);
  if (!f) return jsonRes({ state: "invalid" });
  const { sb, mv } = f;
  const base = { account: f.accName, amount_cents: mv.amount_cents, note: mv.note, created_by: mv.created_by, created_at: mv.created_at, decided_at: mv.decided_at, reject_reason: mv.reject_reason };
  if (mv.status !== "pending") return jsonRes({ state: mv.status, ...base });
  if (f.expired) return jsonRes({ state: "expired", ...base });
  const { data: rows } = await sb.from("dining_account_moves").select("amount_cents").eq("account_id", mv.account_id).eq("status", "validated");
  const balance = (rows ?? []).reduce((n: number, r: any) => n + r.amount_cents, 0);
  let proof_url = "";
  const sg = await fetch(`${Deno.env.get("SUPABASE_URL")}/storage/v1/object/sign/account-proofs/${mv.proof_path}`, { method: "POST", headers: { apikey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`, "content-type": "application/json" }, body: JSON.stringify({ expiresIn: 900 }) }).catch(() => null);
  if (sg && sg.ok) { const d = await sg.json().catch(() => ({})); if (d.signedURL) proof_url = `${Deno.env.get("SUPABASE_URL")}/storage/v1${d.signedURL}`; }
  return jsonRes({ state: "pending", ...base, balance_cents: balance, proof_url, proof_pdf: /\.pdf$/i.test(mv.proof_path) });
}
async function topupDecide(token: string, decision: string, reason: string): Promise<Response> {
  if (decision !== "validate" && decision !== "reject") return jsonRes({ ok: false, error: "bad_decision" }, 400);
  const f = await topupFind(token);
  if (!f) return jsonRes({ ok: false, state: "invalid" });
  if (f.mv.status !== "pending") return jsonRes({ ok: false, state: f.mv.status });
  if (f.expired) return jsonRes({ ok: false, state: "expired" });
  const ok = decision === "validate";
  // Condición «sigue pendiente»: si dos personas abren el enlace a la vez, solo una decide.
  const { data: upd, error } = await f.sb.from("dining_account_moves").update({ status: ok ? "validated" : "rejected", decided_at: new Date().toISOString(), decided_by: "email", reject_reason: ok ? "" : reason.slice(0, 300) }).eq("id", f.mv.id).eq("status", "pending").select("id");
  if (error) { console.error("topup_decide:", error.message); return jsonRes({ ok: false, error: "db" }, 500); }
  if (!upd || !upd.length) return jsonRes({ ok: false, state: "decided" });
  await mailStaff(`Ingreso ${ok ? "validado" : "rechazado"}: ${eurTxt(f.mv.amount_cents)} en «${f.accName}»`, `
    <p style="margin:0 0 12px">El ingreso de <b>${eurTxt(f.mv.amount_cents)}</b> en el bote de <b>${esc(f.accName)}</b> (${esc(String(f.mv.note || "sin concepto"))}) ha sido <b>${ok ? "validado: ya cuenta como saldo" : "rechazado: no suma al saldo"}</b>.${!ok && reason ? `<br>Motivo: ${esc(reason.slice(0, 300))}` : ""}</p>`);
  return jsonRes({ ok: true, state: ok ? "validated" : "rejected" });
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-webhook-secret, x-sweep-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  let payload: any = {};
  try { payload = await req.json(); } catch { /* sin cuerpo */ }
  // Los barridos los lanza solo el programador de la base de datos, con la cabecera x-sweep-secret (secreto SWEEP_SECRET).
  if ((payload.action === "table_sweep" || payload.action === "list_sweep") && (!SWEEP_SECRET || !safeEq(req.headers.get("x-sweep-secret") ?? "", SWEEP_SECRET))) {
    return new Response("forbidden", { status: 403, headers: CORS });
  }
  if (payload.action === "email_status") {
    if (!(await staffHasTab(req, "tables"))) return jsonRes({ ok: false, error: "forbidden" }, 403);
    return await emailStatus(Array.isArray(payload.message_ids) ? payload.message_ids.map(String) : []);
  }
  // «Reenviar email» desde la ficha de una reserva (solo equipo con acceso a mesas).
  if (payload.action === "table_resend") {
    if (!(await staffHasTab(req, "tables"))) return jsonRes({ ok: false, error: "forbidden" }, 403);
    const { data: b } = await serviceClient().from("table_bookings").select("*").eq("id", String(payload.booking_id ?? "")).maybeSingle();
    if (!b || !b.email || !["confirmed", "pending"].includes(b.status)) return jsonRes({ ok: false, error: "not_sendable" }, 400);
    const r = await sendTableEmail(b.status === "pending" ? "pay" : "ok", { ...b, marketing_optin: false });
    return jsonRes({ ok: r.ok }, r.ok ? 200 : 502);
  }
  if (payload.action === "topup_notify") {
    if (!(await topupStaffOk(req))) return jsonRes({ ok: false, error: "forbidden" }, 403);
    return await topupNotify(String(payload.move_id ?? ""));
  }
  if (payload.action === "topup_view") return await topupView(String(payload.token ?? ""));
  if (payload.action === "topup_decide") return await topupDecide(String(payload.token ?? ""), String(payload.decision ?? ""), String(payload.reason ?? ""));
  if (payload.action === "table_sweep") {
    const r = await sweepTableMails();
    return new Response(await r.text(), { status: r.status, headers: CORS });
  }
  if (payload.action === "list_sweep") {
    const r = await sweepLists();
    return new Response(await r.text(), { status: r.status, headers: CORS });
  }
  if (!WEBHOOK_SECRET || !safeEq(req.headers.get("x-webhook-secret") ?? "", WEBHOOK_SECRET)) {
    return new Response("forbidden", { status: 403 });
  }
  if (payload.table === "app_orders") return await handleAppOrder(payload);
  if (payload.table === "table_bookings") return await handleTableBooking(payload);
  if (payload.table === "dining_waitlist") return await handleWaitlist(payload);
  if (payload.table !== "bookings") return new Response("ignored");
  if (payload.type === "INSERT") {
    // Con pago online la reserva nace "pending": el email sale cuando el banco confirma el cobro.
    if (payload.record.status === "pending") return new Response("awaiting payment");
    return await sendBookingEmail(payload.record);
  }
  if (payload.type === "UPDATE") {
    const n = payload.record, o = payload.old_record ?? {};
    if (n.payment_status === "refunded" && o.payment_status === "paid") return await issueAndSendCreditNote(n);
    if (o.email && n.email && String(o.email).toLowerCase() !== String(n.email).toLowerCase() && n.status !== "pending" && n.payment_status === o.payment_status) {
      return await moveToNewEmail(o, n);
    }
    if (n.payment_status === "paid" && o.payment_status !== "paid" && n.status !== "cancelled") {
      // Pasó de "pending" a pagada: es la primera vez que se confirma, así que sale el email de reserva.
      let sent: Response | null = null;
      if (o.status === "pending") { sent = await sendBookingEmail(n); await notifyStaff(n); }
      const invoice = await issueAndSendInvoice(n);
      return sent && !sent.ok && invoice.ok ? sent : invoice;
    }
  }
  return new Response("ignored");
});
