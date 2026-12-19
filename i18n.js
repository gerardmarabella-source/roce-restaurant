(function () {
  var STORAGE_KEY = 'roce_lang';

  // Cada clave lleva es/en. El español es la fuente de verdad (coincide
  // con el HTML tal cual está escrito); el inglés se aplica solo si el
  // idioma detectado o elegido es "en". Términos como "Newsletter" o
  // "WhatsApp" se dejan igual en ambos idiomas a propósito.
  var STRINGS = {
    // Compartido: aviso de cookies
    cookie_text: {
      es: 'Usamos una cookie técnica propia para recordar tu elección. Si aceptas, también activamos el Píxel de Meta (Facebook e Instagram) y Google Tag Manager para medir y mejorar nuestra publicidad y nuestra web. Al pagar, el servicio de pago (Redsys) puede usar las suyas.',
      en: 'We use our own technical cookie to remember your choice. If you accept, we also enable the Meta Pixel (Facebook and Instagram) and Google Tag Manager to measure and improve our advertising and our website. When you pay, the payment service (Redsys) may use its own cookies.',
    },
    gl_loading: { es: 'Cargando…', en: 'Loading…' },
    gl_notfound: { es: 'Este enlace no es válido. Pide uno nuevo a quien te lo envió.', en: 'This link is not valid. Ask whoever sent it for a new one.' },
    gl_title: { es: 'Lista de invitados', en: 'Guest list' },
    gl_rule: { es: 'La lista permite registrar un máximo de {n} personas, con acceso gratuito al evento.', en: 'The list allows up to {n} people, with free entry to the event.' },
    gl_info: { es: 'Información y condiciones de acceso:', en: 'Information and entry conditions:' },
    gl_i_date: { es: 'Fecha: {v}.', en: 'Date: {v}.' },
    gl_i_hours: { es: 'Horario del evento: {a} a {b} h.', en: 'Event hours: {a} to {b}.' },
    gl_i_door: { es: 'Acceso mediante lista hasta las {v} h.', en: 'List entry until {v}.' },
    gl_i_age: { es: 'Edad mínima: 18 años.', en: 'Minimum age: 18.' },
    gl_terms: { es: 'El acceso estará sujeto al cumplimiento de las condiciones del establecimiento.', en: 'Entry is subject to compliance with the venue’s conditions.' },
    gl_closed: { es: 'Esta lista ya está cerrada. Si necesitas cambiar algo, escríbenos a reservas@roce.es.', en: 'This list is now closed. If you need to change anything, write to reservas@roce.es.' },
    gl_you: { es: 'Tus datos', en: 'Your details' },
    gl_host: { es: 'Tu nombre', en: 'Your name' },
    gl_contact: { es: 'Tu teléfono o email', en: 'Your phone or email' },
    gl_guests: { es: 'Tus invitados', en: 'Your guests' },
    gl_guest_n: { es: 'Nombre del invitado {n}', en: 'Guest {n} name' },
    gl_add: { es: '+ Añadir invitado', en: '+ Add guest' },
    gl_guest_h: { es: 'Invitado {n}', en: 'Guest {n}' },
    gl_name_l: { es: 'Nombre y apellido', en: 'Full name' },
    gl_remove_n: { es: 'Quitar invitado {n}', en: 'Remove guest {n}' },
    gl_remove: { es: 'Quitar', en: 'Remove' },
    gl_count: { es: '{n} de {max} personas', en: '{n} of {max} people' },
    gl_consent: { es: 'Confirmo que mis invitados me han autorizado a facilitar su nombre y email a ROCE para esta lista y para enviarles su entrada con QR. Más información en la <a href="/privacidad.html" target="_blank" rel="noopener">política de privacidad</a>.', en: 'I confirm my guests have authorised me to give their name and email to ROCE for this list and to send them their QR ticket. More information in the <a href="/privacidad.html" target="_blank" rel="noopener">privacy policy</a>.' },
    gl_qr_note: { es: 'Cada invitado recibe su entrada personal con QR en su email cuando la lista se cierra (a la hora indicada). Por eso necesitamos su email.', en: 'Each guest gets their personal QR ticket by email when the list closes (at the time shown). That is why we need their email.' },
    gl_email: { es: 'Email del invitado', en: 'Guest email' },
    gl_err_guest: { es: 'Cada invitado necesita nombre y apellido y un email válido.', en: 'Each guest needs a full name and a valid email.' },
    gl_join_h: { es: 'Apúntate a la lista', en: 'Join the list' },
    gl_email_you: { es: 'Tu email', en: 'Your email' },
    gl_join_note: { es: 'Te enviaremos tu entrada personal con QR a este email cuando la lista se cierre (a la hora indicada).', en: 'We will email your personal QR ticket to this address when the list closes (at the time shown).' },
    gl_join: { es: 'Apuntarme', en: 'Add me' },
    gl_privacy: { es: 'Usaremos tu nombre y tu email solo para esta lista y para enviarte tu entrada. Más información en la <a href="/privacidad.html">política de privacidad</a>.', en: 'We will use your name and email only for this list and to send you your ticket. More information in the <a href="/privacidad.html">privacy policy</a>.' },
    gl_joined: { es: '¡Listo, {name}! Ya estás en la lista. Te enviaremos tu entrada con QR a {email} cuando la lista se cierre.', en: 'Done, {name}! You are on the list. We will email your QR ticket to {email} when the list closes.' },
    gl_already: { es: 'Ya estabas en la lista con este email. Te enviaremos tu entrada con QR a {email} cuando la lista se cierre.', en: 'You were already on the list with this email. We will email your QR ticket to {email} when the list closes.' },
    gl_full: { es: 'Esta lista ya está completa. Si necesitas apuntarte, escríbenos a reservas@roce.es.', en: 'This list is full. If you need to be added, write to reservas@roce.es.' },
    gl_err_name: { es: 'Escribe tu nombre y apellido.', en: 'Enter your full name.' },
    gl_err_email: { es: 'Escribe un email válido, para poder enviarte la entrada.', en: 'Enter a valid email so we can send you your ticket.' },
    gl_validate: { es: 'Confirmar lista y enviar entradas', en: 'Confirm list and send tickets' },
    gl_validate_confirm: { es: '¿Confirmar la lista? Ya no podrás cambiarla y cada invitado recibirá su entrada con QR en su email ahora mismo.', en: 'Confirm the list? You will not be able to change it and each guest will get their QR ticket by email right now.' },
    gl_validated: { es: 'Lista confirmada. Cada invitado recibe su entrada con QR en su email.', en: 'List confirmed. Each guest receives their QR ticket by email.' },
    gl_validating: { es: 'Enviando entradas…', en: 'Sending tickets…' },
    gl_save: { es: 'Guardar lista', en: 'Save list' },
    gl_update: { es: 'Actualizar lista', en: 'Update list' },
    gl_saving: { es: 'Guardando…', en: 'Saving…' },
    gl_saved: { es: '¡Lista guardada! {n} personas apuntadas. Puedes volver a este mismo enlace para cambiarla.', en: 'List saved! {n} people added. You can come back to this same link to change it.' },
    gl_err_host: { es: 'Escribe tu nombre.', en: 'Enter your name.' },
    gl_err_contact: { es: 'Escribe un teléfono o email para poder contactarte.', en: 'Enter a phone or email so we can reach you.' },
    gl_err_none: { es: 'Apunta al menos un invitado (nombre y apellido).', en: 'Add at least one guest (full name).' },
    gl_err_consent: { es: 'Marca la casilla para confirmar que tus invitados lo autorizan.', en: 'Tick the box to confirm your guests authorise this.' },
    gl_err_many: { es: 'Has superado el máximo de personas de esta lista.', en: 'You have gone over this list\'s maximum.' },
    gl_err_changed: { es: 'Otra persona ha cambiado esta lista mientras la editabas. La hemos recargado con sus cambios y tus invitados nuevos: revísala y pulsa Guardar otra vez.', en: 'Someone else changed this list while you were editing. We reloaded it with their changes and your new guests: check it and press Save again.' },
    gl_err_sold: { es: 'Ya no quedan plazas para tantas personas. Escríbenos a reservas@roce.es.', en: 'There are no longer enough spots. Write to reservas@roce.es.' },
    gl_err_data: { es: 'Revisa tus datos y los nombres.', en: 'Check your details and the names.' },
    gl_err_net: { es: 'No se ha podido guardar. Inténtalo de nuevo.', en: 'Could not save. Please try again.' },
    cookie_title: { es: 'Cookies', en: 'Cookies' },
    age_title: { es: 'De noche, solo mayores de 18', en: 'After dark, 18+ only' },
    age_text: { es: 'En Restaurant & Cocktails la restricción de +18 es nocturna: desde las 20:00 (cena y fiesta). ¿Tienes 18 años o más?', en: 'At Restaurant & Cocktails the 18+ rule applies at night: from 8 pm (dinner and party). Are you 18 or older?' },
    age_book_title: { es: 'Reserva de noche: solo +18', en: 'Night booking: 18+ only' },
    age_book_text: { es: 'Las cenas y la fiesta (desde las 20:00) son para mayores de 18 años. ¿Tienes 18 años o más?', en: 'Dinner and the party (from 8 pm) are for guests aged 18 and over. Are you 18 or older?' },
    age_book_no: { es: 'No, elegir otro horario', en: 'No, pick another time' },
    age_yes: { es: 'Sí, tengo 18 o más', en: "Yes, I'm 18 or older" },
    ev_day: { es: 'Día', en: 'Day' },
    ev_night: { es: 'Noche', en: 'Night' },
    age_no: { es: 'No, ir a Coffee, Bakery & Kitchen', en: 'No, take me to Coffee, Bakery & Kitchen' },
    cookie_more_info: { es: 'Más información', en: 'More info' },
    cookie_reject: { es: 'Rechazar', en: 'Reject' },
    cookie_accept: { es: 'Aceptar', en: 'Accept' },

    // Compartido: footer
    footer_legal: { es: 'Aviso legal', en: 'Legal Disclaimer' },
    footer_terms: { es: 'Términos y condiciones', en: 'Terms & Conditions' },
    footer_privacy: { es: 'Política de privacidad', en: 'Privacy Policy' },
    footer_cookies: { es: 'Cookies', en: 'Cookies' },
    nav_reservar: { es: 'Reservar', en: 'Book' },
    back_to_home: { es: '← Volver a ROCE', en: '← Back to ROCE' },

    // Home (index.html)

    // Desplegable de Reservas (home)
    menu_alquiler_link: { es: 'Alquila el espacio', en: 'Rent the space' },
    menu_eventos_title: { es: 'Eventos', en: 'Events' },
    cta_menu: { es: 'Carta', en: 'Menu' },
    seo_about: { es: 'Brunch, restaurante y cócteles en Gran Vía Marqués del Túria, Valencia.', en: 'Brunch, restaurant and cocktails on Gran Vía Marqués del Túria, Valencia.' },
    seo_brunch: { es: 'Brunch', en: 'Brunch' },
    seo_rest: { es: 'Restaurante', en: 'Restaurant' },
    seo_bar: { es: 'Cócteles y DJ', en: 'Cocktails & DJ' },
    seo_where: { es: 'Cómo llegar', en: 'Find us' },
    cta_reservar_mesa: { es: 'Reservar', en: 'Book' },

    // Newsletter (widget compartido, usado en home)
    newsletter_text: { es: 'Entérate antes que nadie de todo.', en: 'Be the first to know.' },
    newsletter_placeholder: { es: 'tu@email.com', en: 'your@email.com' },
    newsletter_submit: { es: 'Enviar', en: 'Subscribe' },
    newsletter_thanks: {
      es: '¡Gracias! ¡Todo empieza con un ROCE!',
      en: "Thanks! It all starts with a ROCE!",
    },
    newsletter_error: {
      es: 'No se ha podido enviar, inténtalo de nuevo.',
      en: 'Something went wrong, please try again.',
    },
    newsletter_confirm_close: {
      es: '¿Seguro que quieres abandonar?',
      en: 'Are you sure you want to leave?',
    },
    newsletter_confirm_stay: { es: 'No, quedarme', en: 'No, stay' },
    newsletter_confirm_yes: { es: 'Sí, cerrar', en: 'Yes, close' },

    // reservar.html
    reservar_h1: { es: 'Reserva<br>tu mesa', en: 'Book<br>your table' },
    rz_label: { es: '1 · Elige dónde quieres reservar', en: '1 · Choose where to book' },
    rz_up: { es: 'Primera planta', en: 'First floor' },
    rz_night_desc: { es: 'Comida 13:00–16:00 (reservas hasta las 15:30) · Cena 20:00–02:00 (reservas hasta las 22:30)', en: 'Lunch 13:00–16:00 (bookings until 15:30) · Dinner 20:00–02:00 (bookings until 22:30)' },

    // Aviso de grupos grandes (reservar.html)
    group_notice: {
      es: 'Para grupos de más de 8 personas, <a data-wa href="#" target="_blank" rel="noopener">escríbenos por WhatsApp</a> o envíanos un correo a <a href="mailto:reservas@roce.es">reservas@roce.es</a>.',
      en: 'For groups of more than 8 people, <a data-wa href="#" target="_blank" rel="noopener">message us on WhatsApp</a> or email us at <a href="mailto:reservas@roce.es">reservas@roce.es</a>.',
    },
    group_wa_msg: {
      es: 'Hola! Nos gustaría reservar mesa para un grupo de más de 8 personas en ROCE.',
      en: "Hi! We'd like to book a table for a group of more than 8 people at ROCE.",
    },

    // Alquila el espacio (reservar.html)
    pe_eyebrow: { es: 'Alquila el espacio', en: 'Rent the space' },
    pe_intro: {
      es: 'Cuéntanos tu idea y contactamos contigo.',
      en: "Tell us your idea and we'll get in touch.",
    },
    pe_ph_name: { es: 'Nombre*', en: 'Name*' },
    pe_ph_company: { es: 'Empresa/proyecto', en: 'Company/project' },
    pe_ph_email: { es: 'Email', en: 'Email' },
    pe_ph_type: { es: 'Tipo de evento*', en: 'Event type*' },
    pe_ph_guests: { es: 'Número de personas previsto (aprox)*', en: 'Expected number of guests (approx.)*' },
    pe_lbl_guests: { es: 'N.º de personas*', en: 'No. of guests*' },
    pe_hint_guests: { es: 'Aproximado', en: 'Approximate' },
    pe_ph_date: { es: 'Fecha aproximada*', en: 'Approximate date*' },
    pe_ph_message: { es: 'Mensaje', en: 'Message' },
    pe_type_birthday: { es: 'Cumpleaños', en: 'Birthday' },
    pe_type_corporate: { es: 'Cena de empresa', en: 'Company dinner' },
    pe_type_farewell: { es: 'Despedida', en: 'Farewell' },
    pe_type_other: { es: 'Otro', en: 'Other' },
    pe_consent: {
      es: 'Acepto la <a href="/privacidad.html" target="_blank" rel="noopener">política de privacidad</a>',
      en: 'I accept the <a href="/privacidad.html" target="_blank" rel="noopener">privacy policy</a>',
    },
    pe_send: { es: 'Enviar por WhatsApp', en: 'Send via WhatsApp' },
    pe_note: {
      es: 'Te contamos condiciones y consumo mínimo por WhatsApp.',
      en: "We'll share the conditions and minimum spend over WhatsApp.",
    },
    wa_intro: {
      es: 'Hola! Nos gustaría alquilar el espacio de ROCE para un evento.',
      en: "Hi! We'd like to rent ROCE's space for an event.",
    },

    // events/index.html (los eventos en sí están en la propia página)
    events_eyebrow: { es: 'Agenda', en: 'Line-up' },
    events_title: { es: 'Eventos', en: 'Events' },
    ev_back: { es: '← ROCE', en: '← ROCE' },
    ev_all: { es: 'Todos', en: 'All' },
    evd_back: { es: '← Eventos', en: '← Events' },
    evd_share: { es: 'Compartir', en: 'Share' },
    evd_cal: { es: 'Calendario', en: 'Calendar' },
    evd_map: { es: 'Cómo llegar', en: 'Directions' },
    evd_info: { es: 'Información del evento', en: 'Event information' },
    evd_place: { es: 'Lugar', en: 'Venue' },
    evd_poster: { es: 'Ver el cartel', en: 'View the poster' },
    evd_dinner: { es: 'Reservar cena · incluye acceso', en: 'Book dinner · access included' },
    evd_party: { es: 'Comprar entrada · {price} con copa', en: 'Buy ticket · {price} with a drink' },
    evd_age: { es: 'Evento solo para mayores de 18 años.', en: 'This is an 18+ event.' },
    evd_qr: { es: 'Recibirás tu entrada con QR por email al comprar. Es personal: enséñala en la puerta.', en: 'You will receive your QR ticket by email after buying. It is personal: show it at the door.' },
    evd_refund: { es: 'Las entradas no se devuelven ni se cambian. Solo si el evento se cancela o se aplaza te devolvemos el importe.', en: 'Tickets are non-refundable and non-exchangeable. Only if the event is cancelled or postponed will we refund you.' },
    evd_starts: { es: 'Empieza a las {h}', en: 'Starts at {h}' },
    evd_copy: { es: 'Copiar', en: 'Copy' },
    evd_more: { es: 'Más', en: 'More' },
    evd_free: { es: 'Entrada libre', en: 'Free entry' },
    evd_ig_hint: { es: 'Instagram: elige «Historias» y se abre con la imagen del evento lista.', en: 'Instagram: choose “Stories” and it opens with the event image ready.' },
    evd_ig_making: { es: 'Preparando la imagen…', en: 'Preparing the image…' },
    evd_ig_done: { es: 'Imagen descargada y enlace copiado: súbela a tu historia de Instagram.', en: 'Image downloaded and link copied: upload it to your Instagram story.' },
    evd_ig_err: { es: 'No se ha podido crear la imagen.', en: 'Could not create the image.' },
    evd_copied: { es: 'Enlace copiado', en: 'Link copied' },
    ev_cta: { es: 'Comprar entrada', en: 'Get tickets' },
    ev_loading: { es: 'Cargando agenda…', en: 'Loading events…' },
    ev_error: { es: 'No hemos podido cargar la agenda. Inténtalo de nuevo en un momento.', en: "We couldn't load the events. Please try again in a moment." },
    ev_empty: { es: 'Muy pronto publicaremos aquí los próximos eventos.', en: 'We will soon publish the upcoming events here.' },
    // Compra de entradas / reserva de plaza (/eventos/entradas/)
    tk_back_events: { es: '← Eventos', en: '← Events' },
    tk_step1: { es: 'Entradas', en: 'Tickets' },
    tk_step2: { es: 'Datos', en: 'Details' },
    tk_h_data: { es: 'Tus datos', en: 'Your details' },
    tk_step3: { es: 'Confirmar', en: 'Confirm' },
    tk_checking: { es: 'Comprobando el pago…', en: 'Checking payment…' },
    tk_check_fail: { es: 'No hemos podido comprobar el pago. Recarga la página en unos segundos.', en: "We couldn't check the payment. Reload the page in a few seconds." },
    tk_nopay: { es: 'Ahora mismo no podemos cobrar entradas online. Inténtalo en unos minutos; no se ha hecho ningún cargo.', en: "We can't take online payments right now. Please try again in a few minutes; you haven't been charged." },
    tk_test_banner: { es: 'Modo prueba: de momento no se cobra nada.', en: 'Test mode: nothing is charged for now.' },
    tk_qty_label: { es: 'Nº de entradas', en: 'Number of tickets' },
    tk_soldout: { es: 'Agotado', en: 'Sold out' },
    ev_few: { es: 'Quedan pocas unidades', en: 'Only a few left' },
    tk_each: { es: 'Precio por entrada', en: 'Price per ticket' },
    tk_total: { es: 'Total', en: 'Total' },
    tk_free: { es: 'Gratis', en: 'Free' },
    tk_continue: { es: 'Continuar', en: 'Continue' },
    tk_prev: { es: 'Atrás', en: 'Back' },
    tk_name: { es: 'Nombre y apellidos', en: 'Full name' },
    tk_email: { es: 'Email', en: 'Email' },
    tk_phone: { es: 'Teléfono', en: 'Phone' },
    tk_dni: { es: 'DNI / NIE / pasaporte', en: 'ID / passport number' },
    tk_notes: { es: 'Alergias o comentarios (opcional)', en: 'Allergies or comments (optional)' },
    tk_age: { es: 'Confirmo que todos los asistentes son mayores de 18 años.', en: 'I confirm that all guests are aged 18 or over.' },
    tk_review_title: { es: 'Revisa tu compra', en: 'Review your purchase' },
    tk_r_event: { es: 'Evento', en: 'Event' },
    tk_r_date: { es: 'Fecha', en: 'Date' },
    tk_r_place: { es: 'Lugar', en: 'Place' },
    tk_r_floor: { es: 'Planta', en: 'Floor' },
    tk_address: { es: 'ROCE · Marqués del Túria 16, Valencia', en: 'ROCE · Marqués del Túria 16, Valencia' },
    tk_r_tickets: { es: 'Entradas', en: 'Tickets' },
    tk_r_holder: { es: 'A nombre de', en: 'Booked by' },
    tc_loading: { es: 'Cargando tu entrada…', en: 'Loading your ticket…' },
    tc_notfound: { es: 'Este enlace no es válido. Abre la entrada desde el email de tu compra.', en: 'This link is not valid. Open your ticket from your purchase email.' },
    tc_valid: { es: 'Entrada válida', en: 'Valid ticket' },
    tc_some: { es: 'Han entrado {n} de {t}', en: '{n} of {t} already in' },
    tc_used: { es: 'Ya has entrado', en: 'Already used' },
    tc_cancelled: { es: 'Entrada anulada', en: 'Ticket cancelled' },
    tc_unpaid: { es: 'Pago pendiente', en: 'Payment pending' },
    tc_hint: { es: 'Enseña este QR en la puerta. Sirve para entrar todas las personas de la compra: no lo compartas ni lo publiques.', en: 'Show this QR at the door. It admits everyone on the purchase: do not share or post it.' },
    tk_done_qr: { es: 'Tu entrada con QR', en: 'Your QR ticket' },
    tk_done_qr_hint: { es: 'Enseña este QR en la puerta. También te lo enviamos por email.', en: 'Show this QR at the door. We also email it to you.' },
    tk_r_dni: { es: 'DNI / NIE / pasaporte', en: 'ID / passport' },
    tk_r_contact: { es: 'Contacto', en: 'Contact' },
    tk_norefund: { es: 'Las entradas no se devuelven ni se cambian. Solo si el evento se cancela o se aplaza te devolvemos el importe.', en: 'Tickets are non-refundable and non-exchangeable. Only if the event is cancelled or postponed will we refund you.' },
    tk_policy: { es: 'Si no puedes venir, avísanos en reservas@roce.es para liberar tu plaza.', en: "If you can't make it, let us know at reservas@roce.es so we can free your spot." },
    tk_confirm: { es: 'Confirmar compra', en: 'Confirm purchase' },
    tk_pay: { es: 'Pagar {total}', en: 'Pay {total}' },
    tk_pay_note: { es: 'Al continuar te llevamos al banco para pagar con tarjeta de forma segura. Tu plaza queda retenida durante 30 minutos.', en: "When you continue we'll take you to the bank to pay securely by card. Your spot is held for 30 minutes." },
    tk_redirecting: { es: 'Redirigiendo al banco…', en: 'Redirecting to the bank…' },
    tk_pay_wait: { es: 'Confirmando el pago…', en: 'Confirming the payment…' },
    tk_pay_wait_text: { es: 'Estamos esperando la confirmación del banco. No cierres esta página.', en: "We're waiting for the bank's confirmation. Please don't close this page." },
    tk_pay_delay: { es: 'El banco aún no nos ha confirmado el cobro. En cuanto lo haga recibirás el email de confirmación y tu factura.', en: "The bank hasn't confirmed the payment yet. As soon as it does you'll get your confirmation email and invoice." },
    tk_err_expired: { es: 'Tu entrada retenida ha caducado (30 minutos). Vuelve a confirmar la compra.', en: 'Your held ticket has expired (30 minutes). Please confirm the purchase again.' },
    tk_sending: { es: 'Enviando…', en: 'Sending…' },
    tk_error: { es: 'No se ha podido enviar, inténtalo de nuevo.', en: 'Something went wrong, please try again.' },
    tk_ok_title: { es: '¡Entrada comprada!', en: 'Ticket purchased!' },
    tk_ok_sub: { es: 'Hemos recibido tu compra. Te enviaremos la confirmación por email.', en: "We've received your purchase. We'll send you the confirmation by email." },
    tk_ref: { es: 'Nº de referencia', en: 'Reference number' },
    tk_cal: { es: 'Añadir al calendario', en: 'Add to calendar' },
    tk_more: { es: 'Ver más eventos', en: 'See more events' },
    tk_ko_title: { es: 'El pago no se ha completado', en: "The payment wasn't completed" },
    tk_ko_text: { es: 'No se ha hecho ningún cargo. Puedes intentarlo de nuevo.', en: 'You have not been charged. You can try again.' },
    tk_consent: {
      es: 'He leído y acepto la <a href="/privacidad.html" target="_blank" rel="noopener">política de privacidad</a>. ROCE tratará mis datos para gestionar mi reserva y enviarme información sobre el evento.',
      en: 'I have read and accept the <a href="/privacidad.html" target="_blank" rel="noopener">privacy policy</a>. ROCE will process my data to manage my booking and send me information about the event.',
    },
    tk_inv_check: { es: 'Quiero factura completa (con mis datos fiscales o los de mi empresa).', en: 'I want a full invoice (with my tax details or my company\'s).' },
    tk_inv_name: { es: 'Nombre o razón social', en: 'Name or company name' },
    tk_inv_taxid: { es: 'NIF / CIF', en: 'Tax ID (NIF / CIF)' },
    tk_inv_addr: { es: 'Dirección fiscal', en: 'Billing address' },
    tk_inv_note: { es: 'La factura (simplificada, o completa si la pides) te llega por email cuando se confirma el pago.', en: 'Your invoice (simplified, or full if you ask for it) is emailed to you once the payment is confirmed.' },
    tk_v_invoice: { es: 'Rellena nombre, NIF/CIF y dirección fiscal para la factura completa.', en: 'Please fill in name, tax ID and billing address for the full invoice.' },
    tk_r_invoice: { es: 'Factura a', en: 'Invoice to' },
    tk_marketing: { es: 'Quiero recibir novedades y eventos de ROCE por email (opcional).', en: 'I would like to receive news and events from ROCE by email (optional).' },
    tk_err_soldout: { es: 'Lo sentimos, ya no quedan plazas suficientes para este evento.', en: 'Sorry, there are no longer enough spots left for this event.' },
    tk_err_past: { es: 'Este evento ya ha comenzado o ha finalizado.', en: 'This event has already started or ended.' },
    tk_v_name: { es: 'Escribe tu nombre y apellidos.', en: 'Please enter your full name.' },
    tk_v_email: { es: 'Escribe un email válido.', en: 'Please enter a valid email.' },
    tk_v_dni: { es: 'Escribe un DNI, NIE o pasaporte válido.', en: 'Please enter a valid ID or passport number.' },
    tk_v_phone: { es: 'Escribe un teléfono válido.', en: 'Please enter a valid phone number.' },
    tk_v_age: { es: 'Este evento es solo para mayores de 18 años.', en: 'This event is for guests aged 18 and over only.' },
    tk_v_consent: { es: 'Debes aceptar la política de privacidad.', en: 'You must accept the privacy policy.' },
    tk_ticket_one: { es: 'entrada', en: 'ticket' },
    tk_ticket_many: { es: 'entradas', en: 'tickets' },

    // Elegir entre Day (día) y Night (noche)
    choose_now: { es: 'Ahora', en: 'Now' },

    // privacidad.html
    privacy_title: { es: 'Política de privacidad', en: 'Privacy Policy' },
    privacy_updated_p: { es: 'Última actualización: noviembre de 2026', en: 'Last updated: November 2026' },
    terms_updated: { es: 'Última actualización: noviembre de 2026', en: 'Last updated: November 2026' },
    privacy_updated: { es: 'Última actualización: noviembre de 2026', en: 'Last updated: November 2026' },
    privacy_h1: { es: '1. Responsable del tratamiento', en: '1. Data controller' },
    privacy_h2: { es: '2. Datos que tratamos y finalidad', en: '2. Data we process and purpose' },
    privacy_p2_intro: {
      es: 'Tratamos los datos que nos facilitas voluntariamente a través de este sitio web y de la app de pedidos (app.roce.es), concretamente:',
      en: 'We process the data you voluntarily provide through this website and the ordering app (app.roce.es), specifically:',
    },
    privacy_li_contact: {
      es: '<strong>Contacto y reservas:</strong> cuando nos escribes a reservas@roce.es, usas el sistema de reservas de mesa o nos contactas por WhatsApp desde la web (reservas de grupo, alquiler del espacio), tratamos tu nombre, email, teléfono y el contenido del mensaje para gestionar tu solicitud. Si aceptas expresamente recibir comunicaciones al reservar, también te añadimos a nuestra base de datos de clientes (CRM) para contactarte sobre tu reserva y enviarte comunicaciones sobre ROCE (eventos, novedades, ofertas).',
      en: '<strong>Contact and bookings:</strong> when you write to reservas@roce.es, use the table booking system or contact us on WhatsApp from the website (group bookings, space rental), we process your name, email, phone number and the content of your message to handle your request. If you expressly agree to receive communications when booking, we also add you to our customer database (CRM) to contact you about your booking and send you communications about ROCE (events, news, offers).',
    },
    privacy_li_events: {
      es: '<strong>Eventos y entradas:</strong> cuando reservas una plaza o entrada para un evento de ROCE Coffee, Bakery & Kitchen o ROCE Restaurant & Cocktails, tratamos tu nombre, email, teléfono, DNI, NIE o número de pasaporte, el número de entradas y los comentarios que quieras añadir para gestionar tu reserva, enviarte la confirmación y avisarte si hay cambios o cancelación del evento. El documento de identidad lo pedimos solo para identificar a la persona que compra la entrada y comprobar su acceso al evento. Si el evento es de pago, también los datos necesarios para gestionar el cobro y, si solicitas factura completa, los datos fiscales que nos indiques (nombre o razón social, NIF/CIF y dirección fiscal). No es necesario que nos facilites datos de salud; si indicas alergias u otras necesidades en los comentarios, los usaremos solo para atender tu reserva. Solo te enviaremos novedades y comunicaciones comerciales si marcas la casilla correspondiente.',
      en: '<strong>Events and tickets:</strong> when you book a spot or ticket for a ROCE Coffee, Bakery & Kitchen or ROCE Restaurant & Cocktails event, we process your name, email, phone number, ID card, foreigner ID or passport number, number of tickets and any comments you wish to add in order to manage your booking, send you the confirmation and notify you of changes to or cancellation of the event. We ask for your identity document only to identify the person buying the ticket and to check their access to the event. If the event is paid, we also process the data needed to handle the payment and, if you request a full invoice, the tax details you give us (name or company name, tax ID and billing address). You do not need to give us any health data; if you mention allergies or other needs in the comments, we will use them only to attend to your booking. We will only send you news and commercial communications if you tick the corresponding box.',
    },
    privacy_li_lists: {
      es: '<strong>Listas de invitados:</strong> si alguien te apunta a una lista de invitados de un evento, esa persona nos facilita tu nombre y tu email. Los usamos para enviarte tu entrada personal con QR, controlar el acceso en la puerta y avisarte si hay cambios o cancelación del evento. La persona que te apunta confirma que tiene tu autorización. Puedes pedirnos que te borremos de la lista escribiendo a reservas@roce.es.',
      en: '<strong>Guest lists:</strong> if someone adds you to an event guest list, they give us your name and email. We use them to send you your personal QR ticket, check access at the door and let you know about changes to or cancellation of the event. The person who adds you confirms they have your authorisation. You can ask us to remove you from the list by writing to reservas@roce.es.',
    },
    privacy_li_newsletter: {
      es: '<strong>Newsletter:</strong> si dejas tu email en el formulario de suscripción, lo usamos para enviarte comunicaciones comerciales sobre ROCE (aperturas, eventos, novedades).',
      en: '<strong>Newsletter:</strong> if you leave your email in the subscription form, we use it to send you commercial communications about ROCE (openings, events, news).',
    },
    privacy_li_wifi: {
      es: '<strong>Wifi de clientes (Roce_Cliente):</strong> para darte acceso a internet te pedimos tu email. Lo usamos para ofrecerte la wifi (es el servicio que solicitas) y, solo si marcas la casilla de novedades, para enviarte comunicaciones comerciales sobre ROCE. La dirección del dispositivo se usa solo para darte acceso y se borra a los pocos días.',
      en: '<strong>Guest Wi-Fi (Roce_Cliente):</strong> to give you internet access we ask for your email. We use it to provide the Wi-Fi (the service you request) and, only if you tick the news box, to send you commercial communications about ROCE. Your device address is used only to give you access and is deleted within a few days.',
    },
    privacy_li_utm: {
      es: '<strong>Enlaces de campañas (influencers):</strong> si llegas a roce.es desde un enlace con una marca de campaña (por ejemplo, de un vídeo de un creador de contenido), contamos esa visita para saber qué campañas funcionan. Solo se guarda el nombre del enlace, la campaña, la página de entrada y la fecha y hora: sin cookies, sin dirección IP y sin ningún dato que te identifique. Base legal: interés legítimo en medir nuestra publicidad (art. 6.1.f del RGPD).',
      en: '<strong>Campaign links (influencers):</strong> if you reach roce.es from a link carrying a campaign tag (for example, from a content creator\'s video), we count that visit to know which campaigns work. We only store the link name, the campaign, the landing page and the date and time: no cookies, no IP address and no data that identifies you. Legal basis: legitimate interest in measuring our advertising (art. 6.1.f GDPR).'
    },
    privacy_li_app: {
      es: '<strong>App de pedidos (app.roce.es):</strong> si usas la app para pedir a la mesa o para recoger en el local, tratamos los datos necesarios para gestionar tu pedido y tu cuenta. Si creas una cuenta: tu email (o el email, el nombre y la foto de tu cuenta de Google si entras con Google), tu nombre y tu teléfono, necesarios para gestionar tus pedidos. Si pides como invitado, solo el nombre que nos des para avisarte, sin cuenta ni email. En tu perfil puedes añadir, si quieres, tus apellidos, una foto de perfil, fecha de cumpleaños, género, código postal, preferencias de dieta, cómo nos conociste y los datos de facturación (nombre o razón social, NIF/CIF y dirección) para tus facturas; todos son opcionales. De cada pedido guardamos lo que pides, la mesa o la recogida y la hora que elijas, la fecha y hora, el importe, el estado del pago, las devoluciones y la nota que dejes para cocina. Si indicas alergias o intolerancias en esa nota, las usaremos solo para preparar tu pedido: no es necesario que incluyas datos de salud. En «Mi cuenta» ves tu historial de pedidos y puedes pedir ayuda por WhatsApp o email. Los filtros de alérgenos y dieta de la carta y las recomendaciones del asistente «Ayuda» se calculan en tu dispositivo: lo que escribes en el asistente no se envía a ROCE ni a terceros. Si eliges «Estoy en el local», la app pide permiso para usar la cámara solo para leer el QR de tu mesa en tu propio dispositivo: no se guardan ni se envían imágenes. Solo te enviaremos novedades por email o WhatsApp si marcas las casillas correspondientes de tu perfil, que puedes desmarcar cuando quieras. Te enviamos por email el código de acceso, la confirmación del pedido y, si procede, el aviso de que está listo para recoger o de una devolución.',
      en: '<strong>Ordering app (app.roce.es):</strong> if you use the app to order at your table or for pickup, we process the data needed to manage your order and your account. If you create an account: your email (or the email, name and picture of your Google account if you sign in with Google), your name and your phone number, which we need to manage your orders. If you order as a guest, only the name you give us so we can let you know, with no account and no email. In your profile you can optionally add your last name, a profile photo, birthday, gender, postal code, diet preferences, how you heard about us and billing details (name or company name, tax ID and address) for your invoices; all of these are optional. For each order we keep what you ordered, the table or pickup and the time you choose, the date and time, the amount, the payment status, any refunds and the note you leave for the kitchen. If you mention allergies or intolerances in that note, we use them only to prepare your order: you do not need to include health data. In "My account" you can see your order history and ask for help by WhatsApp or email. The allergen and diet filters of the menu and the recommendations of the "Help" assistant are computed on your device: what you type in the assistant is not sent to ROCE or to third parties. If you choose "I\'m here", the app asks for permission to use the camera only to read your table\'s QR code on your own device: no images are stored or sent. We will only send you news by email or WhatsApp if you tick the corresponding boxes in your profile, which you can untick at any time. We email you the access code, the order confirmation and, where applicable, a notice that it is ready for pickup or of a refund.',
    },
    privacy_p2_cookies: {
      es: 'No realizamos analítica propia. Solo usamos una cookie técnica propia para recordar si has aceptado o rechazado el aviso de cookies, que no requiere consentimiento por ser estrictamente necesaria para el funcionamiento del propio aviso. Si aceptas las cookies, también activamos el Píxel de Meta, que permite medir y mejorar nuestra publicidad en Facebook e Instagram: Meta Platforms Ireland Limited recibe datos de tu navegación en roce.es (por ejemplo, las páginas que visitas y datos del dispositivo) y los trata según su propia política de privacidad. Si aceptas las cookies también cargamos Google Tag Manager (Google Ireland Limited), que gestiona las etiquetas de medición y publicidad que configuramos: Google recibe datos de tu navegación y los trata según su propia política de privacidad. Si rechazas, ni el Píxel ni Google Tag Manager se cargan. Las reservas de mesa las gestiona ROCE con su propio sistema (ver más abajo). Al pagar una fianza o dejar la tarjeta de garantía se te lleva a la página segura de Redsys, que puede instalar sus propias cookies.',
      en: "We don't run our own analytics. We only use our own technical cookie to remember whether you accepted or rejected the cookie notice, which doesn't require consent as it's strictly necessary for the notice itself to work. If you accept cookies, we also enable the Meta Pixel, which lets us measure and improve our advertising on Facebook and Instagram: Meta Platforms Ireland Limited receives data about your browsing on roce.es (for example, the pages you visit and device data) and processes it under its own privacy policy. If you accept cookies we also load Google Tag Manager (Google Ireland Limited), which manages the measurement and advertising tags we configure: Google receives data about your browsing and processes it under its own privacy policy. If you reject, neither the Pixel nor Google Tag Manager is loaded. Table bookings are managed by ROCE with its own system (see below). When you pay a deposit or leave a guarantee card you are taken to the secure Redsys page, which may set its own cookies.",
    },
    privacy_p2_app: {
      es: 'La app de pedidos no usa cookies de publicidad ni de analítica y no carga el Píxel de Meta ni Google Tag Manager. Guarda en tu dispositivo solo datos técnicos necesarios para funcionar (idioma, carrito, mesa, sesión y pedido pendiente de pago), como se explica en la política de cookies.',
      en: 'The ordering app does not use advertising or analytics cookies and does not load the Meta Pixel or Google Tag Manager. It stores on your device only technical data needed to work (language, cart, table, session and pending payment), as explained in the cookie policy.',
    },
    privacy_h3: { es: '3. Legitimación', en: '3. Legal basis' },
    privacy_p3: {
      es: 'La base legal para el tratamiento de tus datos es el consentimiento que nos das al enviarnos tu email o tu mensaje (art. 6.1.a del RGPD), y en el caso de las reservas, la ejecución de medidas precontractuales a petición tuya (art. 6.1.b del RGPD). Para añadirte a nuestra base de datos de clientes y enviarte comunicaciones comerciales, la base legal es el consentimiento expreso que nos das al aceptarlo durante la reserva. Para las reservas de entradas a eventos, la base legal es la ejecución de la reserva que solicitas (art. 6.1.b del RGPD) y, para los avisos sobre tu evento, la necesidad de prestarte ese servicio. Las novedades y comunicaciones comerciales sobre eventos solo se envían con tu consentimiento, que das marcando la casilla opcional del formulario (art. 6.1.a del RGPD). Para las listas de invitados, la base legal es nuestro interés legítimo en gestionar el acceso al evento y su seguridad y aforo (art. 6.1.f del RGPD), además de la autorización que la persona que te apunta declara tener de ti; puedes oponerte escribiendo a reservas@roce.es.',
      en: 'The legal basis for processing your data is the consent you give us when sending your email or message (art. 6.1.a GDPR), and for bookings, the performance of pre-contractual measures at your request (art. 6.1.b GDPR). To add you to our customer database and send you commercial communications, the legal basis is the explicit consent you give by accepting it during the booking. For event ticket bookings, the legal basis is the performance of the booking you request (art. 6.1.b GDPR) and, for notices about your event, the need to provide you with that service. News and commercial communications about events are only sent with your consent, which you give by ticking the optional box in the form (art. 6.1.a GDPR). For guest lists, the legal basis is our legitimate interest in managing access to the event and its safety and capacity (art. 6.1.f GDPR), together with the authorisation the person adding you states they have from you; you can object by writing to reservas@roce.es.',
    },
    privacy_p3_app: {
      es: 'Pedidos y cuenta de la app: la base legal es la ejecución del pedido que haces (art. 6.1.b del RGPD) y, para las obligaciones fiscales y contables, el cumplimiento de obligaciones legales (art. 6.1.c). Los datos opcionales de tu perfil (apellidos, foto, cumpleaños, género, código postal, dieta, cómo nos conociste) se tratan con tu consentimiento (art. 6.1.a), igual que las comunicaciones por email o WhatsApp, que solo enviamos si marcas las casillas y puedes retirar cuando quieras. Si escribes alergias o intolerancias en la nota del pedido, nos das tu consentimiento explícito para usarlas solo para atender ese pedido (art. 9.2.a).',
      en: 'App orders and account: the legal basis is the performance of the order you place (art. 6.1.b GDPR) and, for tax and accounting duties, compliance with legal obligations (art. 6.1.c). The optional profile data (last name, photo, birthday, gender, postal code, diet, how you heard about us) is processed with your consent (art. 6.1.a), as are the email or WhatsApp communications, which we only send if you tick the boxes and which you can withdraw at any time. If you write allergies or intolerances in the order note, you give us your explicit consent to use them only to handle that order (art. 9.2.a).',
    },
    privacy_h4: { es: '4. Destinatarios', en: '4. Recipients' },
    privacy_p4: {
      es: 'No cedemos tus datos a terceros, salvo obligación legal. Si aceptas las cookies, Meta Platforms Ireland Limited y Google Ireland Limited reciben los datos de navegación recogidos por el Píxel de Meta y por Google Tag Manager (ver política de cookies). Para gestionar las reservas de mesa utilizamos nuestro propio sistema, alojado en Supabase (servidores en la Unión Europea), y Brevo (emails y listas). Las solicitudes que envías por WhatsApp se tratan a través de dicha aplicación. Para la newsletter utilizamos Brevo, plataforma de email marketing que almacena tu email y envía las comunicaciones; actúa como encargado del tratamiento bajo contrato, cumpliendo con el RGPD. Para gestionar las reservas de entradas a eventos utilizamos Supabase, proveedor de la base de datos donde se guardan las reservas, con servidores en la Unión Europea, y Brevo, que envía el email de confirmación y guarda tu contacto en nuestras listas; el aviso interno de cada reserva puede enviarse a través del servicio de formularios Web3Forms. Si pagas con tarjeta, el cobro lo realiza Redsys, el TPV virtual de nuestra entidad bancaria, en su propia página segura: ROCE no recibe ni guarda los datos de tu tarjeta, solo la confirmación del pago. Las facturas en PDF se guardan en Google Drive (Google Ireland Limited), con acceso restringido al equipo de ROCE. Algunos de estos proveedores (como Google o Meta) pueden tratar datos fuera del Espacio Económico Europeo; en ese caso lo hacen con garantías adecuadas (cláusulas contractuales tipo o el Marco de Privacidad de Datos UE-EE. UU.). Todos actúan como encargados del tratamiento bajo contrato.',
      en: "We don't share your data with third parties, except where legally required. If you accept cookies, Meta Platforms Ireland Limited and Google Ireland Limited receive the browsing data collected by the Meta Pixel and Google Tag Manager (see our cookie policy). To manage table bookings we use our own system, hosted on Supabase (servers in the European Union), and Brevo (emails and lists). Requests you send via WhatsApp are handled through that application. For the newsletter we use Brevo, an email marketing platform that stores your email and sends the communications; it acts as a data processor under contract, complying with GDPR. To manage event ticket bookings we use Supabase, the provider of the database where bookings are stored, with servers in the European Union, and Brevo, which sends the confirmation email and stores your contact in our lists; the internal notice of each booking may be sent through the Web3Forms form service. If you pay by card, the payment is processed by Redsys, our bank's virtual POS, on its own secure page: ROCE does not receive or store your card details, only the payment confirmation. Invoices in PDF are stored in Google Drive (Google Ireland Limited), with access restricted to the ROCE team. Some of these providers (such as Google or Meta) may process data outside the European Economic Area; when they do, they rely on appropriate safeguards (standard contractual clauses or the EU-US Data Privacy Framework). All of them act as data processors under contract.",
    },
    privacy_p4_app: {
      es: 'Para la app de pedidos, además: Supabase (base de datos y acceso a las cuentas, servidores en la Unión Europea); Brevo (envío del código de acceso, la confirmación del pedido y los avisos de pedido listo y de devolución); Redsys (cobro y devoluciones con tarjeta, en su página segura: ROCE no recibe ni guarda los datos de tu tarjeta); Google Ireland Limited, solo si eliges «Continuar con Google» (te llevamos a la página de Google para identificarte y nos devuelve tu email, nombre y foto; Google trata los datos según su política); y WhatsApp si nos escribes por ahí. Tu pedido lo ve el equipo de ROCE (sala, cocina, barra y administración) para prepararlo y cobrarlo. Todos actúan como encargados del tratamiento bajo contrato.',
      en: 'For the ordering app, in addition: Supabase (database and account sign-in, servers in the European Union); Brevo (sending the access code, the order confirmation and the order-ready and refund notices); Redsys (card payments and refunds, on its secure page: ROCE does not receive or store your card details); Google Ireland Limited, only if you choose "Continue with Google" (we take you to Google\'s page to identify yourself and it returns your email, name and picture to us; Google processes data under its own policy); and WhatsApp if you write to us there. Your order is seen by the ROCE team (floor, kitchen, bar and administration) to prepare and charge it. All of them act as data processors under contract.',
    },
    privacy_p4_wifi: {
      es: 'Para la wifi de clientes, además: Supabase (base de datos y registro del acceso, servidores en la Unión Europea) y, solo si marcas la casilla de novedades, Brevo (envío de las comunicaciones).',
      en: 'For the guest Wi-Fi, in addition: Supabase (database and access log, servers in the European Union) and, only if you tick the news box, Brevo (sending the communications).',
    },
    privacy_h5: { es: '5. Conservación', en: '5. Data retention' },
    privacy_p5: {
      es: 'Conservamos tus datos mientras exista una relación con ROCE (por ejemplo, mientras sigas suscrito a la newsletter) y, en todo caso, hasta que solicites su supresión. Los datos de las reservas de eventos (incluido el DNI, NIE o pasaporte) y de las listas de invitados se conservan mientras sea necesario para gestionar el evento y atender posibles reclamaciones, y durante los plazos que exijan las normas fiscales y mercantiles si hubo cobro. En cuanto a las reservas de mesa, tratamos tu nombre, email, teléfono, las alergias o intolerancias y comentarios que nos indiques, y el historial de tus visitas (número de visitas, no presentaciones y notas del equipo) para atenderte mejor, y los conservamos el tiempo necesario para gestionarlas, atender reclamaciones y cumplir los plazos legales; el equipo puede bloquear nuevas reservas de quien incumpla de forma reiterada. Si reservas con tarjeta de garantía, Redsys (el TPV de nuestro banco) guarda una referencia de tu tarjeta: ROCE no ve ni guarda el número ni el CVV, y solo se cobra la penalización indicada en la reserva si no te presentas o anulas fuera de plazo. Con la lista de espera guardamos tu email y tus datos de contacto solo para avisarte si se libera una mesa.',
      en: 'We keep your data for as long as you have a relationship with ROCE (for example, while you remain subscribed to the newsletter) and, in any case, until you request its deletion. Event booking data (including ID or passport numbers) and guest list data is kept for as long as needed to manage the event and handle any claims, and for the periods required by tax and commercial law if a payment was made. As for table bookings, we process your name, email, phone number, any allergies or intolerances and comments you give us, and your visit history (number of visits, no-shows and team notes) to serve you better, and we keep them as long as needed to manage bookings, handle claims and meet legal periods; the team may block new bookings from guests who repeatedly fail to show up. If you book with a guarantee card, Redsys (our bank\'s payment terminal) keeps a reference to your card: ROCE neither sees nor stores the number or CVV, and the penalty stated in the booking is only charged if you do not show up or cancel late. With the waiting list we keep your email and contact details only to let you know if a table opens up.',
    },
    privacy_p5_app: {
      es: 'App de pedidos: conservamos tu cuenta y tu perfil mientras los mantengas. Puedes borrarlos cuando quieras en «Mi cuenta» → «Borrar mi cuenta»: se eliminan tu perfil y tu acceso, y tus pedidos se conservan sin tu nombre ni tu email durante los plazos que exigen las normas fiscales y mercantiles. Los pedidos hechos como invitado se conservan, con el nombre que nos diste, durante esos mismos plazos.',
      en: 'Ordering app: we keep your account and profile for as long as you maintain them. You can delete them at any time in "My account" → "Delete my account": your profile and access are removed, and your orders are kept without your name or email for the periods required by tax and commercial law. Orders placed as a guest are kept, with the name you gave us, for those same periods.',
    },
    privacy_p5_wifi: {
      es: 'Wifi de clientes: conservamos tu email mientras exista una relación con ROCE y, en todo caso, hasta que solicites su supresión escribiendo a reservas@roce.es. Si no marcas la casilla de novedades, no te enviamos comunicaciones comerciales.',
      en: 'Guest Wi-Fi: we keep your email for as long as you have a relationship with ROCE and, in any case, until you request its deletion by writing to reservas@roce.es. If you do not tick the news box, we do not send you commercial communications.',
    },
    privacy_h6: { es: '6. Tus derechos', en: '6. Your rights' },
    privacy_p6_intro: {
      es: 'Puedes ejercer en cualquier momento tus derechos de:',
      en: 'You can exercise your rights at any time to:',
    },
    privacy_li_access: { es: 'Acceso a tus datos', en: 'Access your data' },
    privacy_li_rectification: { es: 'Rectificación de datos inexactos', en: 'Rectify inaccurate data' },
    privacy_li_erasure: { es: 'Supresión ("derecho al olvido")', en: 'Erasure ("right to be forgotten")' },
    privacy_li_objection: { es: 'Oposición al tratamiento', en: 'Object to processing' },
    privacy_li_limitation: { es: 'Limitación del tratamiento', en: 'Restrict processing' },
    privacy_li_portability: { es: 'Portabilidad de los datos', en: 'Data portability' },
    privacy_p6_outro: {
      es: 'Para ello, escríbenos a <a href="mailto:reservas@roce.es">reservas@roce.es</a> indicando el derecho que quieres ejercer, adjuntando copia de tu DNI o documento equivalente. También tienes derecho a presentar una reclamación ante la Agencia Española de Protección de Datos (<a href="https://www.aepd.es" target="_blank" rel="noopener">www.aepd.es</a>) si consideras que no hemos tratado tus datos correctamente.',
      en: 'To do so, write to us at <a href="mailto:reservas@roce.es">reservas@roce.es</a> indicating which right you want to exercise, attaching a copy of your ID or equivalent document. You also have the right to file a complaint with the Spanish Data Protection Agency (<a href="https://www.aepd.es" target="_blank" rel="noopener">www.aepd.es</a>) if you believe we haven’t handled your data correctly.',
    },
    privacy_p6_app: {
      es: 'Si tienes cuenta en la app, puedes ver y corregir tus datos en «Mi cuenta» y borrarla desde ahí. Para cualquier otro derecho, escríbenos al email indicado.',
      en: 'If you have an account in the app, you can see and correct your data in "My account" and delete it from there. For any other right, write to us at the email above.',
    },
    privacy_h7: { es: '7. Menores de edad', en: '7. Minors' },
    privacy_p7: {
      es: 'Este sitio web y la app de pedidos no están dirigidos a menores de 14 años. Si eres menor de esa edad, no debes facilitarnos tus datos sin el consentimiento de tus padres o tutores legales.',
      en: "This website and the ordering app aren't aimed at minors under 14. If you're under that age, you shouldn't provide us with your data without the consent of your parents or legal guardians.",
    },
    privacy_h8: { es: '8. Cambios en esta política', en: '8. Changes to this policy' },
    privacy_p8: {
      es: 'Podemos actualizar esta política de privacidad para adaptarla a novedades legislativas o cambios en nuestros servicios. Te recomendamos revisarla periódicamente.',
      en: 'We may update this privacy policy to adapt it to legislative changes or changes in our services. We recommend reviewing it periodically.',
    },

    // cookies.html
    cookies_title: { es: 'Política de cookies', en: 'Cookie Policy' },
    cookies_h1: { es: '1. Qué son las cookies', en: '1. What are cookies' },
    cookies_p1: {
      es: 'Las cookies son pequeños archivos de texto que un sitio web guarda en tu navegador cuando lo visitas. Sirven para que la web funcione correctamente, recuerde tus preferencias o, en algunos casos, analice cómo la usas.',
      en: 'Cookies are small text files that a website saves in your browser when you visit it. They help the website work properly, remember your preferences, or, in some cases, analyze how you use it.',
    },
    cookies_h2: { es: '2. Qué cookies usa esta web', en: '2. What cookies this website uses' },
    cookies_p2: {
      es: 'Instalamos una cookie propia, estrictamente técnica, cuando aceptas o rechazas el aviso de cookies que aparece en tu primera visita; y, solo si aceptas, se cargan el Píxel de Meta y Google Tag Manager, que pueden instalar cookies de publicidad y de medición:',
      en: "We install our own, strictly technical cookie when you accept or reject the cookie notice that appears on your first visit; and, only if you accept, the Meta Pixel and Google Tag Manager are loaded, which may install advertising and measurement cookies:",
    },
    cookies_th_name: { es: 'Nombre', en: 'Name' },
    cookies_th_purpose: { es: 'Finalidad', en: 'Purpose' },
    cookies_th_owner: { es: 'Titular', en: 'Owner' },
    cookies_th_duration: { es: 'Duración', en: 'Duration' },
    cookies_td_purpose: {
      es: 'Recordar si has aceptado o rechazado el aviso de cookies, para no volver a mostrártelo.',
      en: "Remember whether you accepted or rejected the cookie notice, so we don't show it to you again.",
    },
    cookies_td_owner: { es: 'Propia (ROCE)', en: 'First-party (ROCE)' },
    cookies_td_purpose_lang: { es: 'Recordar tu idioma (español o inglés) para que la web y la app de pedidos se vean igual.', en: 'Remember your language (Spanish or English) so the website and the ordering app look the same.' },
    cookies_td_duration_lang: { es: '1 año', en: '1 year' },
    cookies_td_duration: {
      es: 'Persistente, hasta que borres los datos de navegación de tu dispositivo',
      en: 'Persistent, until you clear your device’s browsing data',
    },
    cookies_td_purpose_fbp: {
      es: 'Píxel de Meta: identifica tu navegador para medir y mejorar nuestra publicidad en Facebook e Instagram. Solo si aceptas.',
      en: 'Meta Pixel: identifies your browser to measure and improve our advertising on Facebook and Instagram. Only if you accept.',
    },
    cookies_td_purpose_gtm: {
      es: 'Google Tag Manager: carga las etiquetas de medición y publicidad que configuramos (por ejemplo, Google Analytics) y estas pueden instalar sus propias cookies. Solo si aceptas.',
      en: 'Google Tag Manager: loads the measurement and advertising tags we configure (for example, Google Analytics), which may set their own cookies. Only if you accept.',
    },
    cookies_td_owner_gtm: { es: 'Tercero (Google Ireland Limited)', en: 'Third-party (Google Ireland Limited)' },
    cookies_td_duration_gtm: { es: 'Según cada etiqueta (ver la política de Google)', en: 'Depends on each tag (see Google’s policy)' },
    cookies_td_owner_fbp: { es: 'Tercero (Meta Platforms Ireland Limited)', en: 'Third-party (Meta Platforms Ireland Limited)' },
    cookies_td_duration_fbp: { es: 'Hasta 90 días', en: 'Up to 90 days' },
    cookies_p2b: {
      es: 'Al ser estrictamente necesaria para el funcionamiento del propio aviso, esta cookie no requiere tu consentimiento previo, conforme al artículo 22.2 de la LSSI-CE.',
      en: 'As it is strictly necessary for the notice itself to work, this cookie does not require your prior consent, in accordance with article 22.2 of the Spanish LSSI-CE.',
    },
    cookies_h_third: { es: '3. Cookies de terceros: reservas y publicidad', en: '3. Third-party cookies: bookings and advertising' },
    cookies_p_third: {
      es: 'Las reservas de mesa funcionan con el sistema propio de ROCE. Cuando pagas una fianza o dejas la tarjeta de garantía, te llevamos a la página segura de Redsys, el TPV de nuestro banco, que puede instalar sus propias cookies para el pago. Esas cookies no las instalamos ni las controlamos nosotros: las gestiona Redsys según su política de cookies y privacidad (<a href="https://www.redsys.es" target="_blank" rel="noopener">redsys.es</a>).',
      en: 'Table bookings run on ROCE\'s own system. When you pay a deposit or leave a guarantee card, we send you to the secure Redsys page, our bank\'s payment terminal, which may set its own cookies for the payment. We neither install nor control those cookies: Redsys manages them under its own cookie and privacy policy (<a href="https://www.redsys.es" target="_blank" rel="noopener">redsys.es</a>).',
    },
    cookies_p_gtm: {
      es: 'Si aceptas las cookies, cargamos Google Tag Manager (Google Ireland Limited): se carga un script desde googletagmanager.com que activa las etiquetas de medición y publicidad que configuramos, y Google recibe datos de tu navegación en roce.es. Google los trata según su política, que puedes consultar en <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">policies.google.com/privacy</a>. Si rechazas las cookies, no se carga.',
      en: 'If you accept cookies, we load Google Tag Manager (Google Ireland Limited): a script is loaded from googletagmanager.com that activates the measurement and advertising tags we configure, and Google receives data about your browsing on roce.es. Google processes it under its own policy, available at <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">policies.google.com/privacy</a>. If you reject cookies, it is not loaded.',
    },
    cookies_h_app: { es: '4. La app de pedidos (app.roce.es)', en: '4. The ordering app (app.roce.es)' },
    cookies_p_meta: {
      es: 'Si aceptas las cookies, activamos el Píxel de Meta (Meta Platforms Ireland Limited): se carga un script desde connect.facebook.net y se envían a Meta datos de tu navegación en roce.es para que podamos medir y mejorar nuestra publicidad en Facebook e Instagram. Meta trata esos datos según su política, que puedes consultar en <a href="https://www.facebook.com/privacy/policy" target="_blank" rel="noopener">facebook.com/privacy/policy</a>. Si rechazas las cookies, el Píxel no se carga.',
      en: 'If you accept cookies, we enable the Meta Pixel (Meta Platforms Ireland Limited): a script is loaded from connect.facebook.net and data about your browsing on roce.es is sent to Meta so we can measure and improve our advertising on Facebook and Instagram. Meta processes that data under its own policy, available at <a href="https://www.facebook.com/privacy/policy" target="_blank" rel="noopener">facebook.com/privacy/policy</a>. If you reject cookies, the Pixel is not loaded.',
    },
    cookies_p_app1: {
      es: 'La app de pedidos no instala cookies propias ni de terceros para publicidad o analítica, y no carga el Píxel de Meta ni Google Tag Manager. Para funcionar usa el almacenamiento local de tu navegador y una memoria caché, estrictamente necesarios para prestarte el servicio que pides, por lo que no requieren tu consentimiento (art. 22.2 de la LSSI-CE):',
      en: 'The ordering app does not install our own or third-party cookies for advertising or analytics, and it does not load the Meta Pixel or Google Tag Manager. To work it uses your browser\'s local storage and a cache, strictly necessary to provide the service you request, so they do not require your consent (art. 22.2 LSSI-CE):',
    },
    cookies_li_app1: {
      es: 'roce_lang: el idioma que eliges. Se guarda hasta que borres los datos de navegación.',
      en: 'roce_lang: the language you choose. Kept until you clear your browsing data.',
    },
    cookies_li_app2: {
      es: 'roce_app_v1: tu carrito y la mesa que has escaneado, para que no se pierdan si recargas la página.',
      en: 'roce_app_v1: your cart and the table you scanned, so they are not lost if you reload the page.',
    },
    cookies_li_app3: {
      es: 'roce_app_session: tu sesión (cuenta o invitado), para no pedirte el acceso en cada visita. Se elimina al cerrar sesión o borrar tu cuenta.',
      en: 'roce_app_session: your session (account or guest), so we do not ask you to sign in on every visit. Removed when you log out or delete your account.',
    },
    cookies_li_app4: {
      es: 'roce_app_pending: la referencia de un pedido pendiente de pago, para poder confirmarlo al volver de la página de Redsys.',
      en: 'roce_app_pending: the reference of an order awaiting payment, so it can be confirmed when you return from the Redsys page.',
    },
    cookies_li_app5: {
      es: 'Filtros de la carta y de tu perfil, si ya has visto la bienvenida y el aviso de ayuda, la disponibilidad de los platos y una caché del navegador con los archivos de la app, para que cargue más rápido.',
      en: 'Menu and profile filters, whether you have already seen the welcome screen and the help hint, dish availability and a browser cache with the app files, so it loads faster.',
    },
    cookies_p_app2: {
      es: 'Si eliges «Continuar con Google», te llevamos a la página de Google (accounts.google.com), que usa sus propias cookies, y Redsys puede instalar las suyas al pagar: no las controlamos nosotros, las gestionan según sus políticas. Puedes borrar estos datos en cualquier momento desde los ajustes de tu navegador; tendrás que volver a iniciar sesión.',
      en: 'If you choose "Continue with Google", we take you to Google\'s page (accounts.google.com), which uses its own cookies, and Redsys may install its own when you pay: we do not control them, they are managed under their own policies. You can delete this data at any time from your browser settings; you will need to sign in again.',
    },
    cookies_h3: { es: '5. Cómo gestionar las cookies', en: '5. How to manage cookies' },
    cookies_p3: {
      es: 'Puedes eliminar la cookie propia y las de terceros en cualquier momento borrando los datos de navegación de tu navegador. Volveremos a mostrarte el aviso en tu siguiente visita. La mayoría de navegadores también te permiten bloquear cookies desde su configuración de privacidad.',
      en: "You can delete our cookie and any third-party cookies at any time by clearing your browser's browsing data. We'll show you the notice again on your next visit. Most browsers also let you block cookies from their privacy settings.",
    },
    cookies_h4: { es: '6. Más información', en: '6. More information' },
    cookies_p4: {
      es: 'Para saber cómo tratamos tus datos personales, consulta nuestra <a href="privacidad.html">política de privacidad</a>.',
      en: 'To find out how we handle your personal data, see our <a href="privacidad.html">privacy policy</a>.',
    },

    // aviso-legal.html
    legal_title: { es: 'Aviso legal', en: 'Legal Disclaimer' },
    legal_h1: { es: '1. Datos identificativos', en: '1. Identification details' },
    legal_h2: { es: '2. Objeto', en: '2. Purpose' },
    legal_p2: {
      es: 'Este aviso legal regula el acceso y uso del sitio web roce.es y de la app de pedidos app.roce.es (en adelante, "el sitio web"), de los que es titular ROCE. El acceso y uso del sitio web atribuye la condición de usuario e implica la aceptación de las condiciones aquí recogidas.',
      en: 'This legal disclaimer governs access to and use of the website roce.es and the ordering app app.roce.es (the "website"), owned by ROCE. Accessing and using the website makes you a user and implies acceptance of the conditions set out here.',
    },
    legal_h3: { es: '3. Condiciones de uso', en: '3. Terms of use' },
    legal_p3: {
      es: 'El sitio web tiene como finalidad informar sobre ROCE y permitir la solicitud de reservas de mesa o de nuestro espacio privado y hacer pedidos a la mesa o para recoger desde la app. El usuario se compromete a hacer un uso adecuado y lícito del sitio web, así como a facilitar información veraz al rellenar cualquier formulario, en particular el de reservas y los datos de tu pedido.',
      en: 'The website is intended to provide information about ROCE and to allow requests for table or private-space bookings and to place orders at the table or for pickup from the app. Users agree to make appropriate and lawful use of the website, and to provide truthful information when filling in any form, in particular the booking form and your order details.',
    },
    legal_h4: { es: '4. Propiedad intelectual e industrial', en: '4. Intellectual and industrial property' },
    legal_p4: {
      es: 'Los contenidos del sitio web (textos, imágenes, logotipos, diseño y demás elementos) son propiedad de ROCE o de terceros que han autorizado su uso, y están protegidos por la normativa de propiedad intelectual e industrial. Queda prohibida su reproducción, distribución o modificación sin autorización expresa.',
      en: "The website's contents (text, images, logos, design and other elements) are owned by ROCE or by third parties who have authorized their use, and are protected under intellectual and industrial property law. Reproducing, distributing or modifying them without express authorization is prohibited.",
    },
    legal_h5: { es: '5. Exclusión de responsabilidad', en: '5. Disclaimer of liability' },
    legal_p5: {
      es: 'ROCE no garantiza la disponibilidad y continuidad del funcionamiento del sitio web, ni se hace responsable de los daños que pudieran derivarse de la falta de disponibilidad o de errores en su contenido. La información sobre disponibilidad de mesas y horarios está sujeta a confirmación por parte de ROCE.',
      en: 'ROCE does not guarantee the availability or continuity of the website, and is not liable for any damages arising from its unavailability or from errors in its content. Information about table availability and time slots is subject to confirmation by ROCE.',
    },
    legal_h6: { es: '6. Legislación aplicable', en: '6. Governing law' },
    legal_p6: {
      es: 'Las presentes condiciones se rigen por la legislación española. Para cualquier controversia derivada del acceso o uso del sitio web, las partes se someten a los juzgados y tribunales de Valencia, salvo que la normativa de consumidores establezca otro fuero.',
      en: 'These terms are governed by Spanish law. For any dispute arising from access to or use of the website, the parties submit to the courts of Valencia, unless consumer protection law establishes a different jurisdiction.',
    },

    // terminos.html
    terms_title: { es: 'Términos y condiciones', en: 'Terms & Conditions' },
    terms_h1: { es: '1. Objeto', en: '1. Purpose' },
    terms_p1: {
      es: 'Estos términos y condiciones regulan la solicitud de reservas de mesa y de nuestro espacio privado a través de roce.es, y los pedidos que hagas con la app de pedidos (app.roce.es). Al enviar el formulario de reservas o al hacer un pedido, aceptas estas condiciones.',
      en: 'These terms and conditions govern requests for table or private-space bookings made through roce.es, and the orders you place with the ordering app (app.roce.es). By submitting the booking form or placing an order, you accept these conditions.',
    },
    terms_h2: { es: '2. Reservas', en: '2. Bookings' },
    terms_p2: {
      es: 'Las reservas de mesa hechas en la web dependen de la disponibilidad: al completarla recibes un email de confirmación. En algunas zonas y horarios pedimos una tarjeta como garantía. Guardarla no supone ningún cargo: solo si no te presentas, o anulas con menos antelación de la indicada, se cobra el importe por persona. El importe y el plazo se muestran antes de confirmar y en tu email. Las reservas de noche son solo para mayores de 18 años. Las entradas para eventos se confirman en el momento de completar la compra (y el pago, si el evento es de pago): recibirás un email de confirmación con la referencia de tu compra.',
      en: 'Table bookings made on the website are subject to availability: once you complete yours you receive a confirmation email. For some areas and times we ask for a card as a guarantee. Saving it does not charge you anything: the amount per person is only charged if you do not show up or cancel later than the notice period indicated. The amount and the notice period are shown before you confirm and in your email. Evening bookings are for over-18s only. Event tickets are confirmed when the purchase is completed (and paid, if the event is paid): you will receive a confirmation email with your purchase reference.',
    },
    terms_h3: { es: '3. Modificaciones y cancelaciones', en: '3. Changes and cancellations' },
    terms_p3: {
      es: 'Desde el enlace de tu email de confirmación puedes anular la reserva o, si queda sitio, ampliar el número de personas (si hay garantía, tendrás que aceptar el nuevo importe). Para cualquier otro cambio, escríbenos con la mayor antelación posible a <a href="mailto:reservas@roce.es">reservas@roce.es</a>. La mesa se mantiene 15 minutos desde la hora reservada; pasado ese tiempo la reserva se considera no presentada y, si tenía garantía, se aplica.',
      en: 'From the link in your confirmation email you can cancel the booking or, if there is room, add more guests (if there is a guarantee, you will need to accept the new amount). For any other change, please write to us as early as possible at <a href="mailto:reservas@roce.es">reservas@roce.es</a>. The table is held for 15 minutes after the booked time; after that the booking counts as a no-show and, if it had a guarantee, the guarantee applies.',
    },
    terms_h_tk: { es: '4. Entradas para eventos', en: '4. Event tickets' },
    terms_p_tk: {
      es: 'Las entradas se compran para un evento con fecha y hora concretas. No se admiten devoluciones ni cambios una vez realizada la compra. Por tratarse de un servicio de ocio con fecha de celebración específica, no existe derecho de desistimiento (art. 103 del texto refundido de la Ley General para la Defensa de los Consumidores y Usuarios). Solo si ROCE cancela o aplaza el evento, te devolveremos el importe íntegro de la entrada si no puedes asistir a la nueva fecha. En la puerta se puede pedir el documento de identidad de la persona que compró la entrada, y se podrá denegar el acceso, sin devolución, a quien no cumpla la edad mínima del evento.',
      en: 'Tickets are bought for an event on a specific date and time. Refunds and exchanges are not accepted once the purchase is made. As this is a leisure service with a specific date of performance, there is no right of withdrawal (art. 103 of the Spanish Consumer Protection Act). Only if ROCE cancels or postpones the event will we refund the full ticket price if you cannot attend the new date. At the door we may ask for the identity document of the person who bought the ticket, and entry may be refused, without refund, to anyone who does not meet the event\'s minimum age.',
    },
    terms_h4: { es: '5. Eventos privados y grupos', en: '5. Private events and groups' },
    terms_p4: {
      es: 'Las reservas de nuestro espacio privado están sujetas a un consumo mínimo por persona, que se informa por WhatsApp al gestionar la solicitud. Los detalles concretos (aforo, horario y condiciones) se confirman de forma individual con cada grupo.',
      en: 'Bookings for our private space are subject to a minimum spend per person, communicated over WhatsApp when handling the request. Specific details (capacity, timing and conditions) are confirmed individually with each group.',
    },
    terms_h_app: { es: '6. Pedidos desde la app', en: '6. Orders from the app' },
    terms_h5: { es: '7. Modificación de estas condiciones', en: '7. Changes to these terms' },
    terms_p5: {
      es: 'ROCE puede actualizar estos términos y condiciones en cualquier momento. Te recomendamos consultarlos periódicamente; la versión vigente es siempre la publicada en esta página.',
      en: 'ROCE may update these terms and conditions at any time. We recommend checking them periodically; the version published on this page is always the one in force.',
    },
    terms_p_app1: {
      es: 'La app permite pedir a la mesa (escaneando el QR de tu mesa) o para recoger en el local, de 9:00 a 20:00 (hora de España), los días en que el local está abierto. Para recoger, si ya hemos cerrado, puedes dejarlo programado para el día siguiente. El pedido se paga al hacerlo, con tarjeta, en la pasarela segura de Redsys; si pides desde tu mesa, también puedes elegir pagar en la mesa (hasta 150 €). En los pedidos para recoger puedes elegir la hora en franjas de media hora; si has dejado tu email, te podemos avisar cuando esté listo. Tu pedido queda confirmado cuando la app te muestra la confirmación y, si has indicado tu email, cuando te llega el correo de confirmación.',
      en: 'The app lets you order at your table (by scanning your table\'s QR code) or for pickup at the venue, from 9:00 to 20:00 (Spanish time), on the days the venue is open. For pickup, if we have already closed, you can schedule it for the following day. The order is paid when you place it, by card, on the secure Redsys gateway; if you order from your table you can also choose to pay at the table (up to €150). For pickup orders you can choose a half-hour time slot; if you left your email, we may let you know when it is ready. Your order is confirmed when the app shows you the confirmation and, if you provided your email, when you receive the confirmation email.',
    },
    terms_p_app2: {
      es: 'Los precios incluyen IVA. Algunos platos solo se sirven en determinados horarios y pueden agotarse. Si un artículo de tu pedido no está disponible, ROCE puede anularlo y devolverte su importe.',
      en: 'Prices include VAT. Some dishes are only served at certain times and may run out. If an item in your order is not available, ROCE may cancel it and refund its price.',
    },
    terms_p_app3: {
      es: 'La carta indica los alérgenos de cada plato y unos valores nutricionales orientativos. Si tienes alguna alergia o intolerancia, avisa a nuestro equipo antes de pedir: pueden existir trazas de otros alérgenos. Los alérgenos de las bebidas los confirma el equipo.',
      en: 'The menu shows the allergens of each dish and approximate nutritional values. If you have any allergy or intolerance, tell our team before ordering: traces of other allergens may be present. Allergens in drinks are confirmed by our team.',
    },
    terms_p_app4: {
      es: 'Los alimentos y bebidas se elaboran en el momento, por lo que, una vez que tu pedido está en preparación, no se puede cancelar y no existe derecho de desistimiento (art. 103 del texto refundido de la Ley General para la Defensa de los Consumidores y Usuarios). Si hay un error, un producto no disponible o cualquier problema con tu pedido, escríbenos desde «Mi cuenta» (WhatsApp o email) o a reservas@roce.es y, si procede, te devolveremos el importe, total o parcial, a la misma tarjeta con la que pagaste. Según tu banco, puede tardar unos días en verse reflejado.',
      en: 'Food and drinks are made to order, so once your order is being prepared it cannot be cancelled and there is no right of withdrawal (art. 103 of the consolidated text of the General Law for the Defence of Consumers and Users). If there is a mistake, an unavailable product or any problem with your order, write to us from "My account" (WhatsApp or email) or at reservas@roce.es and, where appropriate, we will refund the amount, in full or in part, to the same card you paid with. Depending on your bank, it may take a few days to show up.',
    },
    terms_p_app5: {
      es: 'Puedes pedir con cuenta (con tu email o con Google) o como invitado. Eres responsable de que tus datos sean veraces y de custodiar tu acceso. Las bebidas alcohólicas solo se sirven a mayores de 18 años: podemos pedirte un documento de identidad al entregarlas y, si no se acredita la edad, no se entregarán y se devolverá su importe. Si necesitas factura con datos de empresa, indícalos en tu perfil o escríbenos a reservas@roce.es.',
      en: 'You can order with an account (with your email or with Google) or as a guest. You are responsible for providing truthful data and for keeping your access safe. Alcoholic drinks are only served to over-18s: we may ask for an identity document when handing them over and, if age is not proven, they will not be served and their price will be refunded. If you need an invoice with company details, add them to your profile or write to us at reservas@roce.es.',
    },
    terms_h6: { es: '8. Legislación aplicable', en: '8. Governing law' },
    terms_p6: {
      es: 'Estas condiciones se rigen por la legislación española. Para cualquier controversia, las partes se someten a los juzgados y tribunales de Valencia, salvo que la normativa de consumidores establezca otro fuero.',
      en: 'These terms are governed by Spanish law. For any dispute, the parties submit to the courts of Valencia, unless consumer protection law establishes a different jurisdiction.',
    },
  };

  var currentLang = 'es';

  /* El idioma se comparte entre roce.es y app.roce.es con una cookie técnica de preferencia en .roce.es (el almacenamiento local no se comparte entre dominios).
     La última elección, hecha en cualquiera de las dos, manda. */
  function readLangCookie() { var m = (document.cookie || '').match(/(?:^|;\s*)roce_lang=(es|en)/); return m ? m[1] : null; }
  function writeLangCookie(l) {
    try {
      var dom = /(^|\.)roce\.es$/.test(location.hostname) ? '; domain=.roce.es' : '';
      document.cookie = 'roce_lang=' + l + dom + '; path=/; max-age=31536000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
    } catch (e) {}
  }
  function detectLang() {
    var saved = null;
    var ck = readLangCookie();
    if (ck) { try { localStorage.setItem(STORAGE_KEY, ck); } catch (e) {} return ck; }
    try { saved = localStorage.getItem(STORAGE_KEY); } catch (e) {}
    if (saved === 'en' || saved === 'es') { writeLangCookie(saved); return saved; }
    var nav = (navigator.language || (navigator.languages && navigator.languages[0]) || 'es').toLowerCase();
    return nav.indexOf('en') === 0 ? 'en' : 'es';
  }

  function t(key) {
    var entry = STRINGS[key];
    if (!entry) return '';
    return entry[currentLang] || entry.es || '';
  }

  function applyLang(lang) {
    currentLang = lang === 'en' ? 'en' : 'es';
    document.documentElement.lang = currentLang;

    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var key = el.getAttribute('data-i18n');
      var val = t(key);
      if (val) el.textContent = val;
    });

    document.querySelectorAll('[data-i18n-html]').forEach(function (el) {
      var key = el.getAttribute('data-i18n-html');
      var val = t(key);
      if (val) el.innerHTML = val;
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      var key = el.getAttribute('data-i18n-placeholder');
      var val = t(key);
      if (val) el.setAttribute('placeholder', val);
    });

    // Etiquetas como "Reservas"/"Newsletter" son imágenes (tipografía
    // exacta pedida por el usuario), no texto — hace falta cambiar el
    // src entero por idioma, no solo el texto.
    document.querySelectorAll('[data-i18n-src]').forEach(function (el) {
      var key = el.getAttribute('data-i18n-src');
      var val = t(key);
      if (val) el.setAttribute('src', val);
    });

    document.querySelectorAll('.lang-switch [data-lang]').forEach(function (btn) {
      var isActive = btn.getAttribute('data-lang') === currentLang;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-current', isActive ? 'true' : 'false');
    });

    // Las páginas que pintan contenido con JS (p. ej. eventos) se repintan.
    document.dispatchEvent(new Event('roce:lang'));
  }

  function setLang(lang) {
    try { localStorage.setItem(STORAGE_KEY, lang); } catch (e) {}
    writeLangCookie(lang);
    applyLang(lang);
  }

  function initI18n() {
    applyLang(detectLang());
    document.querySelectorAll('.lang-switch [data-lang]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        setLang(btn.getAttribute('data-lang'));
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initI18n);
  } else {
    initI18n();
  }

  window.ROCE_I18N = { t: t, setLang: setLang, getLang: function () { return currentLang; } };
})();
