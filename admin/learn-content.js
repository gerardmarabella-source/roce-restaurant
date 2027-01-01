/* Panel · contenido de la pestaña «Aprende».
   ╔════════════════════════════════════════════════════════════════════════════════╗
   ║  REGLA: cada vez que un PR cambie algo del panel (admin/*), hay que actualizar ║
   ║  aquí el tema que toque (y su captura) y subir LEARN_UPDATED. Ver admin/learn/README.md ║
   ╚════════════════════════════════════════════════════════════════════════════════╝
   Cómo escribir: frases cortas, palabras de todos los días, como se lo explicarías a alguien en su primer día.
   Marcas: **negrita**, [[Botón]] (así se ve un botón del panel).
   Partes de un tema: ['p',txt] ['h',txt] ['steps',[…]] ['list',[…]] ['tip',txt] ['warn',txt] ['red',txt]
                      ['img',nombre,pie] ['fix',[[problema,solución]…]] ['words',[[palabra,significado]…]]
   Cada tema: id, g (grupo), t (título), s (frase corta de la tarjeta), at (dónde está), perm (permiso que lo hace visible;
   'admin' = solo administradores; vacío = todos), lead (para qué sirve), parts. */
window.ROCE_LEARN = {
  updated: '2026-12-17',
  groups: [
    ['inicio', 'Para empezar'],
    ['eventos', 'Eventos'],
    ['cover', 'RoceCover · mesas'],
    ['stock', 'Trastienda · compras y almacén'],
    ['hr', 'Personal'],
    ['direccion', 'Dirección'],
    ['influ', 'Influencers'],
    ['equipo', 'Equipo y cuenta'],
    ['ayuda', 'Ayuda']
  ],
  blocks: [

    /* ─────────── PARA EMPEZAR ─────────── */
    {
      id: 'inicio', g: 'inicio', t: 'Entrar y moverte por el panel', s: 'Cómo entrar, las pestañas de arriba y qué es «En vivo».', at: 'Todo el panel',
      lead: 'El panel es la página donde llevamos todo el restaurante: eventos, mesas, compras, personal. Aquí aprendes a entrar y a no perderte.',
      parts: [
        ['h', 'Entrar'],
        ['steps', ['Abre **roce.es/admin** en el móvil, la tablet o el ordenador.', 'Escribe tu **email** y tu **contraseña**.', 'Pulsa [[Entrar]].']],
        ['p', 'Para salir, pulsa **Salir** (arriba a la derecha, debajo de tu email). Hazlo siempre si usas un ordenador que no es tuyo.'],
        ['h', 'Las pestañas de arriba'],
        ['p', 'Arriba ves unos botones grandes. Cada uno es una parte del panel. **Solo ves los que tu jefe te ha dado**, así que no te asustes si a otra persona le salen más.'],
        ['list', ['**Eventos**: fiestas y cenas con entrada, sus reservas, la puerta y las listas de invitados.', '**RoceCover**: las reservas de mesa del restaurante.', '**Trastienda**: lo que se compra, lo que hay en el almacén y lo que se gana.', '**Personal**: turnos, vacaciones, fichajes.', '**Equipo** (o **Mi cuenta**): quién entra al panel y qué puede hacer.', '**Aprende**: esta guía.']],
        ['img', 'inicio', 'Las pestañas de arriba. Debajo de cada una salen sus apartados.'],
        ['p', 'Cuando pulsas una pestaña grande, debajo salen sus **apartados** (por ejemplo, en Trastienda: Hoy, Compras, Inventario…). Pulsa el que quieras.'],
        ['h', '«En vivo»'],
        ['p', 'Si ves un puntito con **En vivo**, significa que el panel se actualiza solo: si alguien reserva o ficha, lo ves al momento sin tener que recargar. Si pone **Sin conexión · reintentando**, es que se ha ido internet; vuelve solo cuando regrese.'],
        ['tip', 'En el móvil el panel se ve igual, pero más apretado. Si una tabla es muy ancha, desliza con el dedo hacia los lados.'],
        ['tip', 'Las ventanas emergentes se cierran con la tecla **Esc** (en el ordenador) o pulsando fuera de ellas. Con el teclado puedes moverte con **Tab** y la ventana no te deja salir de ella hasta que la cierras; al cerrarla vuelves justo donde estabas.'],
        ['fix', [['No me deja entrar', 'Mira que el email esté bien escrito y que no haya mayúsculas raras. Si has olvidado la contraseña, pide a un administrador que te ponga una nueva (ver «Equipo y cuenta»).'], ['Dice «Esta cuenta no tiene permiso»', 'Tu email no está dado de alta en el panel. Pídeselo a un administrador.'], ['Me ha echado solo', 'La sesión caduca después de un rato. Entra otra vez, no pasa nada.']]]
      ]
    },
    {
      id: 'palabras', g: 'inicio', t: 'Palabras que vas a ver', s: 'Escandallo, merma, albarán, no-show… qué significan.', at: 'Todo el panel',
      lead: 'En el panel hay palabras de restaurante y de oficina. Aquí tienes qué significa cada una, en cristiano.',
      parts: [
        ['words', [
          ['Ágora', 'El programa de la caja (TPV). De ahí salen los precios de la carta y las ventas.'],
          ['Albarán', 'El papel que trae el repartidor con lo que ha entregado. Se comprueba al recibir.'],
          ['Escandallo', 'La «receta con precios»: qué ingredientes lleva un plato y cuánto cuesta hacerlo.'],
          ['Margen', 'Lo que te queda de un plato después de pagar los ingredientes. Si se vende a 10 € y cuesta 3 €, el margen es del 70 %.'],
          ['Merma', 'Lo que se tira o se pierde (caducado, roto, cocinado de más).'],
          ['Stock', 'Lo que hay ahora mismo en el almacén.'],
          ['Stock de seguridad', 'El mínimo que no quieres que baje nunca, por si acaso.'],
          ['Cobertura', 'Para cuántos días te llega lo que tienes. «3 días» = si no pides, te quedas sin en 3 días.'],
          ['Recuento', 'Contar con las manos lo que hay y apuntarlo para que el panel sea fiel a la realidad.'],
          ['Proveedor', 'La empresa a la que compramos (bebidas, verdura, carne…).'],
          ['Fianza', 'Dinero que deja el cliente al reservar una mesa. Se devuelve si viene.'],
          ['No-show', 'Cliente que reserva y no aparece ni avisa.'],
          ['Walk-in', 'Cliente que llega sin reserva y se sienta. **No necesita tarjeta de garantía**: al elegir «Walk-in» (o marcar «Sentar ahora») la reserva se crea gratuita y queda confirmada al momento, sin pedir email.'],
          ['Prescriptor', 'Alguien que nos trae reservas (RR. PP., conserjes, agencias). Cada uno tiene su enlace.'],
          ['Organigrama', 'El dibujo de quién manda a quién. En Personal sirve para que cada jefe vea solo a su equipo.'],
          ['PIN', 'Número secreto de 5 cifras. Con él fichas en la tablet.'],
          ['Fichar', 'Marcar que entras a trabajar y que sales.']
        ]]
      ]
    },

    /* ─────────── EVENTOS ─────────── */
    {
      id: 'eventos', g: 'eventos', t: 'Eventos: crear y publicar', s: 'Cómo montar un evento con entradas y ponerlo en la web.', at: 'Eventos → Eventos', perm: 'events',
      lead: 'Un evento es una fiesta o cena con fecha, plazas y precio. Lo que publiques aquí sale en la web y la gente puede comprar entrada.',
      parts: [
        ['img', 'eventos', 'La lista de eventos. Cada fila tiene sus botones.'],
        ['h', 'Crear un evento'],
        ['steps', ['Pulsa [[+ Nuevo evento]] (arriba a la derecha).', 'Rellena el **título** en español y en inglés, y una descripción corta.', 'Elige el **ambiente** (Restaurant & Cocktails o Coffee, Bakery & Kitchen), la **fecha y hora** y la **duración**.', 'Pon el **precio**, el **IVA** y las **plazas** (cuánta gente cabe).', 'Sube el **cartel** y pulsa **Encuadrar** para elegir qué parte se ve. Es **vertical, 1080×1920** (el mismo formato que las historias de Instagram): puedes subir el mismo archivo.', 'Deja marcado **Publicado** solo cuando esté todo listo.', 'Pulsa [[Guardar]].']],
        ['h', 'Los botones de cada evento'],
        ['list', ['[[Ver reservas]]: te lleva a quién ha comprado.', '[[Editar]]: cambiar cualquier dato.', '[[Duplicar]]: copia un evento (muy útil si lo repites cada semana). Solo cambia la fecha.', '[[Publicar]] / [[Despublicar]]: lo muestra o lo esconde de la web, sin borrarlo.', '[[Borrar]]: lo elimina del todo. Si ya tiene reservas o listas, el panel **no te deja** y te dice qué hacer antes.']],
        ['h', 'Opciones que pueden confundir'],
        ['list', ['**Reservar cena regala la entrada**: quien reserva mesa para cenar recibe la entrada gratis.', '**Copa incluida**: la entrada lleva una copa.', '**Máx. entradas por compra**: cuántas puede comprar una persona de una vez.', '**Texto del precio**: lo que se lee en la web (por ejemplo «Entrada + copa»).', '**Identificador**: el nombre del enlace del evento. Si no sabes qué poner, déjalo como está.']],
        ['tip', 'Para ver eventos que ya pasaron, marca **Ver pasados** encima de la lista.'],
        ['warn', 'Si alguien ya ha comprado entradas, no lo borres: mejor [[Despublicar]]. Cambiar el precio después **no cambia** lo que ya pagaron.'],
        ['fix', [['Creé el evento y no sale en la web', 'Mira que ponga **Publicado**. Si pone Borrador, pulsa [[Publicar]].'], ['Se ha agotado y quiero más plazas', 'Pulsa [[Editar]] y sube las **plazas**.'], ['No me sale el botón Nuevo evento', 'No tienes permiso para crear. Pídeselo a un administrador.']]]
      ]
    },
    {
      id: 'reservas', g: 'eventos', t: 'Reservas de eventos', s: 'Quién ha comprado entrada, cobrar, devolver, cancelar.', at: 'Eventos → Reservas', perm: 'bookings',
      lead: 'Aquí ves todas las compras de entradas: quién, cuántas, si ha pagado. También puedes cobrar, devolver o cancelar.',
      parts: [
        ['img', 'reservas', 'La tabla de reservas con sus estados.'],
        ['h', 'Para encontrar a alguien'],
        ['list', ['Arriba elige un **evento** o deja «Todos los eventos».', 'Escribe en el buscador el **nombre, email o la referencia** (el código corto de la reserva).', '[[Descargar CSV]] te baja la lista a Excel.']],
        ['h', 'Los estados'],
        ['words', [['Confirmada', 'Todo bien. La plaza es suya.'], ['Pendiente de pago', 'Ha empezado a comprar pero no ha pagado todavía.'], ['Caducada', 'Lleva más de 30 minutos sin pagar. La plaza ya se ha liberado.'], ['Cancelada', 'Anulada. No cuenta en el aforo.']]],
        ['h', 'Los botones de cada reserva'],
        ['list', ['[[Marcar cobrado]]: úsalo si te han pagado de otra forma (efectivo, transferencia).', '[[Devolver]]: devuelve el dinero a la tarjeta del cliente.', '[[Cancelar]]: anula la reserva y libera la plaza.', '[[Cambiar email]]: si se equivocó al escribirlo. Se le reenvía la entrada.', '[[WhatsApp]]: abre un chat con el cliente.']],
        ['warn', '[[Devolver]] y [[Cancelar]] **no se pueden deshacer**. Mira bien el nombre y la referencia antes de pulsar.'],
        ['fix', [['El cliente dice que no le ha llegado la entrada', 'Mira si su email está bien. Si no, [[Cambiar email]]. Si estaba mal, se reenvía solo.'], ['Una reserva sale «Caducada» pero él dice que pagó', 'Mira su Pago. Si de verdad te ha llegado el dinero, pulsa [[Marcar cobrado]].']]]
      ]
    },
    {
      id: 'asistencia', g: 'eventos', t: 'Asistencia: la puerta', s: 'Tachar quién ha llegado, con el móvil o a mano.', at: 'Eventos → Asistencia', perm: 'checkin',
      lead: 'Es la pantalla para la puerta el día del evento. Sirve para saber quién ha llegado y quién falta.',
      parts: [
        ['img', 'asistencia', 'Asistencia: el resumen arriba y la lista de personas abajo.'],
        ['steps', ['Elige el **evento** de hoy.', 'Cuando llegue alguien, pulsa [[Escanear entradas]] y apunta con la cámara al **QR** de su entrada. Se marca solo.', 'Si no tiene QR, búscalo por **nombre o referencia** y pulsa [[Ha venido]].']],
        ['p', 'Los botones **Todos**, **Faltan** y **Han venido** filtran la lista. Arriba tienes el resumen (cuántos han entrado de cuántos).'],
        ['tip', 'Si te equivocas, vuelve a pulsar el botón para quitarle el «Ha venido».'],
        ['fix', [['El QR no se lee', 'Acerca o aleja el móvil y limpia la cámara. Si no va, búscalo por nombre.'], ['La cámara no se abre', 'El navegador te pide permiso para usar la cámara. Pulsa **Permitir**.'], ['Alguien de una lista de invitados no aparece', 'Mira en el apartado **Listas** si su nombre está apuntado en ese evento.']]]
      ]
    },
    {
      id: 'listas', g: 'eventos', t: 'Listas de invitados', s: 'Un enlace para que cada persona se apunte gratis con su nombre y su email.', at: 'Eventos → Listas', perm: 'lists',
      lead: 'Una lista es un enlace que compartes (por WhatsApp, en un story, con un RR. PP.) para que cada persona se apunte **sin pagar** con su **nombre y su email**. Entran gratis, cuentan en el aforo y salen en Asistencia.',
      parts: [
        ['img', 'listas', 'Listas de un evento.'],
        ['steps', ['Elige el **evento**.', 'Pulsa [[+ Nueva lista]], ponle un nombre (el de la persona o la acción) y el **máximo de personas**.', 'Pulsa [[Copiar enlace]] o [[WhatsApp]] y compártelo.', 'Cada persona abre el enlace, pone su nombre y su email y pulsa **Apuntarme**. Ya está: no tiene que hacer nada más.', 'Tú los ves con [[Ver nombres]]. Cuando quieras que ya no se apunte nadie, pulsa [[Cerrar]]. Si te arrepientes, [[Reabrir]].']],
        ['tip', 'Una lista se cierra sola a la hora que le pongas («cierra el…») y **en ese momento cada persona recibe su entrada con QR** en su email (se envían en menos de 5 minutos). Pon la hora de cierre **antes** de que abra el evento para que les dé tiempo a recibirla.'],
        ['list', ['Si alguien se apunta dos veces con el mismo email, no se duplica.', 'Cuando se llega al máximo, la página avisa de que la lista está completa; para dejar más sitio, sube el máximo en [[Editar]].', 'Quien tiene el enlace **no ve** los nombres ni los emails de los demás.']],
        ['warn', '[[Borrar]] una lista **borra también los nombres** que haya dentro.']
      ]
    },

    /* ─────────── ROCECOVER ─────────── */
    {
      id: 'cover-dia', g: 'cover', t: 'Día: las reservas de mesa', s: 'La lista del día, la ficha de cada reserva, cómo crear una y cómo sentar, cobrar y limpiar.', at: 'RoceCover → Día', perm: 'tables',
      lead: 'Es la pantalla del día a día en sala. Ves quién viene, a qué hora, en qué mesa y qué toca hacer con cada reserva.',
      parts: [
        ['img', 'cover-dia', 'La vista «Lista»: la semana arriba, el resumen del día y las reservas con su siguiente paso.'],
        ['h', 'Ver las reservas'],
        ['list', ['La **tira de 7 días** enseña cuánta gente hay cada día: toca uno para verlo. Las flechas, la fecha y [[Hoy]] siguen arriba.', 'Los cuadros de **Comida**, **Cena**, **Por llegar** y **En el local** cuentan personas. Tócalos para ver solo esas reservas (tócalos otra vez para quitarlo).', 'Debajo del buscador: [[Todas]], [[Por llegar]], [[En el local]], [[Terminadas]] y [[Anuladas]]. El buscador encuentra por nombre, teléfono, email o mesa.', 'Cada fila tiene el color de su estado y **un solo botón**: el siguiente paso ([[Ha llegado]], [[Sentar]], [[Cuenta pedida]], [[Terminada]], [[Mesa limpia]]).', 'Puedes cambiar de vista: [[Lista]], [[Mapa]] (el plano), [[Línea de tiempo]] o [[Por horas]]. En el mapa, las flechas de **franja** cambian de hora.']],
        ['h', 'La ficha de la reserva'],
        ['list', ['Toca una reserva (en la lista, el mapa, la línea de tiempo o por horas) y se abre su **ficha** a un lado.', 'Arriba salen hora, personas, mesa y planta, y los botones de sala en grande.', 'Debajo: alergias, notas (las dos: **Notas de la reserva**, que son solo de esa reserva, y **Nota del cliente**, que va con el cliente en todas sus reservas y se cambia en «Ficha del cliente» dentro de [[Editar / ampliar]]; en la lista salen las dos), [[Llamar]], [[WhatsApp]], [[Email]], visitas del cliente y el pago o garantía.', 'En «Gestionar»: [[Editar / ampliar]] (el formulario completo) y [[Cambiar de mesa]]. Al final, lo de anular o «No vino».']],
        ['h', 'Qué significan los colores'],
        ['words', [['Libre', 'Nadie la tiene. Se puede reservar o sentar.'], ['Reservada', 'Alguien viene a esa hora.'], ['Pendiente de pago', 'Reservó pero falta pagar la fianza.'], ['En mesa', 'Ya están sentados.'], ['Postre', 'Están en el postre (morado).'], ['Cuenta pedida', 'Han pedido la cuenta. Se va a liberar.'], ['Bloqueada', 'No se puede usar (ver «Bloqueos»).']]],
        ['p', 'En la **línea de tiempo**, cada barra es una reserva: **negra** = reservada, **rayada** = falta pagar la fianza, **verde** = ya están sentados, **gris** = terminada. Una barra con borde rojo y **¿llega?** es que ya pasó su hora y no ha llegado.'],
        ['h', 'Hacer una reserva nueva'],
        ['steps', ['Pulsa [[+ Nueva reserva]] (en el móvil, el botón flotante).', 'Toca el **día**, las **personas**, la **planta** y la **hora**. Cada hora dice cuántas **plazas libres** quedan (en rojo, sin sitio).', 'En «Quién», escribe el nombre: si el cliente ya existe, tócalo y se rellena solo. Elige el **prescriptor** (obligatorio).', 'Si hace falta, despliega **Mesas** (automática o elegirlas en el plano), **Cobro y tipo de reserva** o **Alergias y etiquetas**.', 'Mira el resumen de abajo y pulsa [[Crear reserva]].']],
        ['h', 'Cuando llega el cliente'],
        ['steps', ['Busca su reserva en la lista (o tócala en el mapa).', 'Pulsa [[Ha llegado]] y luego [[Sentar]].', 'Cuando pidan la cuenta, pulsa [[Cuenta pedida]].', 'Cuando se vayan, [[Terminada]] y después [[Limpiar mesa]] / [[Mesa limpia]].']],
        ['tip', 'Desde el mapa: **pincha la mesa** y usa los botones de su ficha. En [[Editar / ampliar]] está además el desplegable **Estado de la reserva**, con [[Liberar mesa]], que sirve cuando alguien entra de paso y se va sin tomar nada: la reserva se marca como terminada y la mesa queda libre al momento.'],
        ['tip', '**Nada es definitivo**: si pulsas un estado sin querer, en el mismo desplegable **Estado de la reserva** puedes volver atrás ([[Quitar «postre»]], [[Quitar «cuenta pedida»]], [[Volver a Confirmada]]). Y si liberas una mesa por error, abre su ficha y pulsa [[Volver a sentada]].'],
        ['tip', 'Las reservas solo se piden en punto, y cuarto, y media o menos cuarto (19:00, 19:15, 19:30…). Encima del mapa ves cuántas **personas llegan cada hora** (en rojo si pasan el límite del turno) y, bajo el mapa, la lista de lo que hay en la franja: pulsa un nombre para abrir su reserva. Al editar, el botón principal es [[Guardar]]; [[Guardar y sentar]] es el secundario.'],
        ['tip', '**Por horas**: junto a «Mapa» está la vista [[Por horas]]: a cada hora, los grupos que llegan (2p, 4p…), su nombre y mesa, y el total de reservas y personas. Salen las dos plantas. Pulsa uno para abrir su reserva.'],
        ['tip', '**La hora y la duración**: al crear o editar salen las mismas horas que en la web; si hace falta otra, marca **Otra hora**. Debajo de la duración ves «Mesa ocupada de … a …»: cámbiala si esa mesa va a estar más o menos rato.'],
        ['tip', '**El mapa**: cada mesa libre enseña su número y cuántos caben, por ejemplo 15 (3p); las ocupadas, el nombre y la hora. El plano se ve casi entero: acerca con [[+]] y [[−]] (o pellizcando en el móvil) y vuelve con [[⤢]]. Las **franjas** son los turnos (comida, cena); puedes cambiarlas con «Personalizar franjas».'],
        ['tip', '**Web: sin tarjeta y con tope**: de momento las reservas de la web (hasta 8 personas) no piden tarjeta de garantía. Los **grupos de más de 8** se meten desde el panel: la reserva nueva sale siempre como **«Gratuita»** (queda confirmada al momento); si queréis la tarjeta de garantía, un cobro o una transferencia, lo elegís en **«Garantía / cobro»**. En la planta alta la web deja de dar horas al llegar al **80 % de las plazas** (72 personas) en cada turno de comida o de cena. Las reservas del panel cuentan para ese total, pero vosotros sí podéis pasaros.'],
        ['tip', '**Cierre automático**: si una mesa sigue abierta (sentada, o con la llegada anotada) **4 horas** después de su hora, se cierra sola y al cliente le llega la petición de reseña. Las reservas sin llegada anotada no se tocan: márcalas tú.'],
        ['tip', '**Anulaciones gratis (excepción)**: dentro de plazo la anulación es gratis sin más. Fuera de plazo, [[Anular]] te deja elegir entre cobrar o [[Anular SIN coste (excepción)]]; lo mismo con [[No vino · sin cobrar]], [[Perdonar: no cobrar]] y devolver una fianza fuera de plazo. En todas **es obligatorio escribir por qué**: el motivo queda en la reserva (etiqueta «Sin coste») y en su historial.'],
        ['tip', '**Cambiar de mesa**: «están en la 5 y quieren la 8». En la reserva pulsa [[Cambiar de mesa]]: ves el **plano de la sala** (la mesa actual, en amarillo). Con los botones de arriba cambias de planta (**también puedes pasar o intercambiar entre arriba y abajo**: la reserva pasa a la planta de su nueva mesa). Toca **una o varias mesas** de destino (otra vez para quitarla): se mueven a las que elijas, aunque estén ocupadas (avisa del solape y te deja hacerlo igualmente). Si eliges las mesas de otra reserva, también puedes [[Intercambiar]]: cada una pasa a la mesa de la otra. Queda anotado en el historial.'],
        ['tip', '**Colores de la mesa**: negro = reservada; **azul = ha llegado** (o está en la barra) y aún no se ha sentado; verde = en mesa; morado = postre; amarillo = cuenta pedida. Cambia sola en cuanto pulsas [[Ha llegado]].'],
        ['tip', '**Elegir mesas en el plano**: al editar una reserva o crear una nueva eligiendo mesas, ves el **plano de la sala**: toca las mesas (amarillo = elegidas, negro = ocupadas a esa hora; si eliges una ocupada te avisa). La lista de siempre sigue debajo, plegada.'],
        ['tip', '**Solapes**: si cambias la hora de una reserva (o su mesa) y se pisa con otra, el panel te avisa con quién, pero te deja [[Guardarla igualmente]]. Lo mismo al cambiar o intercambiar mesas.'],
        ['tip', '**Dos reservas en una mesa**: si en la franja que miras una mesa tiene dos reservas, en el plano sale **partida en diagonal**, una mitad para cada una (con su color, nombre y hora). Tócala para elegir cuál abrir.'],
        ['tip', '**¿Le llegó el correo?** Abre la reserva y despliega **Correos enviados al cliente**: ves cada correo que la web le ha mandado (confirmación, tarjeta, anulación…) y, con [[Comprobar entrega]], si Brevo lo entregó, lo abrió o rebotó. Solo constan los enviados desde que se activó el registro, y Brevo guarda el estado unos 30 días.'],
        ['h', 'Otros botones útiles'],
        ['list', ['[[Editar / ampliar]] (en la ficha): cambia la reserva o une más mesas si son muchos.', '[[Anular]]: cancela la reserva.', '[[No vino]]: marca que no se presentó. Puede cobrarse la fianza (si tienes permiso). [[Perdonar: no cobrar]] la devuelve.', '[[Bloquear mesa]]: la quita un rato (rota, reservada para alguien…).', '[[Llamar]], [[WhatsApp]] y [[Email]] (en la ficha): contactan con el cliente.', '[[Imprimir día]]: saca el listado en papel.', '[[Personalizar franjas]]: elige qué horas se ven en el mapa.']],
        ['warn', '**Si la anulamos nosotros**, pulsa [[Anular por el restaurante]] (en la ficha o dentro de «Editar»): no hace falta sentarla ni liberarla, no se cobra nada (si había fianza pagada, se devuelve), no cuenta como anulación del cliente ni en las estadísticas, y le llega un email pidiendo disculpas.'],
        ['tip', '**Grupos de más de 6 personas**: la mesa se ocupa **3 horas** por defecto (en la web y al crear una reserva en el panel; el campo «Duración» te deja cambiarlo). Se ajusta en Configuración → Turnos → «Grupos grandes desde» y «Tiempo extra para grupos grandes».'],
        ['tip', '**Cambiar día, hora o personas**: al pulsar [[Guardar]] en una reserva confirmada con email, el cliente recibe solo un correo de **«Reserva modificada»** con lo de antes y lo de ahora. Las **notas** de la reserva son internas: no se envían a nadie.'],
        ['tip', '**Email mal escrito**: corrígelo en la reserva y pulsa [[Guardar]]: la confirmación (o el enlace de la tarjeta) sale sola a la dirección nueva. Si solo hay que volver a mandarla, usa [[Reenviar email]].'],
        ['warn', 'Cobrar una fianza por «No vino» es dinero del cliente. Solo se hace con el permiso de **Cobrar tarjetas**. Si dudas, pregunta antes.'],
        ['fix', [['No encuentro la reserva', 'Escribe en el **buscador del día** su nombre, teléfono o email. Mira que estés en el día correcto.'], ['Una mesa sale ocupada y ya se fueron', 'Abre su ficha y pulsa [[Terminada]] / [[Mesa limpia]].'], ['Muevo mesas en el plano y se descolocan', 'El plano solo se cambia con [[Editar plano]] (en Configuración). En el día normal no se mueve nada.']]]
      ]
    },
    {
      id: 'cover-mes', g: 'cover', t: 'Mes: comensales por día', s: 'Un calendario con cuánta gente viene cada día del mes.', at: 'RoceCover → Mes', perm: 'tables',
      lead: 'Una mirada rápida a cómo viene el mes: en cada día, el número grande son los comensales. La ve todo el que entra en RoceCover.',
      parts: [
        ['list', ['Arriba, el mes con las flechas para ir al anterior o al siguiente, y [[Hoy]] para volver al actual.', 'Cada casilla es un día: el número grande son los **comensales** (suma de las personas de las reservas confirmadas, sentadas y terminadas), con el número de reservas debajo y cuántos son de **día** y de **noche** (los dos espacios).', 'La barrita de abajo de cada casilla compara ese día con el mejor del mes. El día de hoy lleva el borde grueso.', 'Arriba salen también el total del mes, la media por día con reservas y el mejor día.', 'Toca un día y se abre en la pantalla **Día** con sus reservas.']],
        ['tip', 'No cuentan las anuladas, las que no vinieron ni los pedidos de la app. Las reservas que esperan la tarjeta salen aparte como «pend.» hasta que se confirman. Los servicios de madrugada cuentan en el día anterior, igual que en la pantalla Día.']
      ]
    },
    {
      id: 'cover-pedidos', g: 'cover', t: 'Pedidos de la app', s: 'Los pedidos que hace la gente desde la app: preparar, entregar, devolver.', at: 'RoceCover → Pedidos app', perm: 'tables',
      lead: 'Aquí caen los pedidos que hace el cliente desde la app (a su mesa o para recoger). Ya vienen pagados.',
      parts: [
        ['img', 'cover-pedidos', 'Pedidos de la app del día.'],
        ['list', ['Arriba, en **Periodo**, eliges el día o los días que quieres ver.', 'Cada pedido tiene su **referencia** (A-1042), si es para **recoger** o para una mesa, el nombre del cliente, lo que ha pedido y el importe.', 'Abajo ves **cuánto ha cobrado la app** en ese periodo.', 'Los marcados **A cobrar en mesa** se cobran en la caja (TPV): desde aquí no se devuelven.', 'Si un pedido no ha entrado en la caja (Ágora), sale un aviso y puedes pedir que se **reenvíe**. Entra en menos de un minuto.']],
        ['h', 'Devolver dinero'],
        ['p', 'Pulsa [[Devolver]] con el importe (devuelve **todo** el pedido) o [[Devolver una parte]] (escribes cuánto). El dinero vuelve a la tarjeta del cliente.'],
        ['warn', 'La devolución **no se puede deshacer**. Comprueba el pedido antes.']
      ]
    },
    {
      id: 'cover-espera', g: 'cover', t: 'Lista de espera', s: 'Gente que quiere mesa y no hay: avisarles cuando se libere.', at: 'RoceCover → Lista de espera', perm: 'tables_wait',
      lead: 'Cuando una hora está llena, el cliente puede apuntarse a la lista de espera. Si se libera una mesa, le avisas desde aquí.',
      parts: [
        ['img', 'cover-espera', 'La lista de espera.'],
        ['p', 'Cuando se anula una reserva, el panel avisa solo a las primeras personas de la lista que ya tengan sitio. Tú también puedes avisar a mano.'],
        ['steps', ['Mira quién espera, para qué día, a qué hora y cuántos son.', 'Si hay sitio, pulsa [[Reservar]] y se abre una reserva con sus datos.', 'O pulsa [[Avisar ya]]: le llega un email diciendo que hay mesa. Te pregunta antes de enviarlo.', 'Si ya no hace falta, pulsa [[Quitar]].']],
        ['tip', 'Para apuntar a alguien que llama o pregunta en la puerta, pulsa [[+ Apuntar a la lista de espera]]. Con teléfono basta; si pones email, le llegan los avisos solos (sin email, llámale tú con [[Llamar]]).'],
      ]
    },
    {
      id: 'cover-clientes', g: 'cover', t: 'Clientes', s: 'La ficha de cada cliente: visitas, alergias, notas y bloqueo.', at: 'RoceCover → Clientes', perm: 'tables_crm',
      lead: 'Es la agenda de clientes. Cada persona que ha reservado tiene una ficha con sus visitas y lo que nos interesa saber.',
      parts: [
        ['img', 'cover-clientes', 'La lista de clientes y su nivel.'],
        ['list', ['Busca por nombre, teléfono o email.', 'Pulsa un cliente para ver su ficha: visitas, anulaciones, última visita, pedidos de la app, de dónde nos conoció.', 'Puedes añadir **notas** (por ejemplo, «le gusta la mesa de la ventana») y **etiquetas** (VIP, prensa…).', 'Las **alergias** se ven en rojo: míralas siempre.', 'El **nivel** del cliente sale de sus visitas y lo que ha gastado.']],
        ['tip', 'En la ficha está **Reservas y visitas**: las próximas y las anteriores. Pulsa una y se abre ese día con la reserva lista para cambiarla.'],
        ['warn', '**Bloquear a un cliente** impide que reserve por la web. Hazlo solo si de verdad hace falta y deja el motivo escrito.'],
        ['tip', 'Si apuntas bien las alergias, el equipo de cocina se entera al preparar la mesa.']
      ]
    },
    {
      id: 'cover-cuentas', g: 'cover', t: 'Cuentas empresa', s: 'Empresas con saldo a su nombre para pagar reservas.', at: 'RoceCover → Cuentas empresa', perm: 'tables_accounts',
      lead: 'Una cuenta empresa es una empresa que paga por adelantado y va gastando de su saldo. Es información delicada, por eso solo la ven algunas personas.',
      parts: [
        ['img', 'cover-cuentas', 'Cuentas de empresa con sus saldos.'],
        ['steps', ['Pulsa **Nueva cuenta** y rellena nombre, datos fiscales y contacto.', 'Para meter saldo, pulsa **Ingresar saldo**. **Hay que adjuntar el justificante de la transferencia**.', 'El saldo queda pendiente hasta que se valida con el email que le llega a la empresa.', 'En **movimientos** ves cada entrada y cada gasto. Puedes reenviar el aviso.']],
        ['warn', 'Un **ajuste** solo puede restar saldo, y hay que escribir el motivo. Todo queda guardado.']
      ]
    },
    {
      id: 'cover-stats', g: 'cover', t: 'Estadísticas', s: 'Cuánta gente viene, cuándo, de dónde y cuántas anulaciones.', at: 'RoceCover → Estadísticas', perm: 'tables_stats',
      lead: 'Gráficas y números de las reservas: para entender cómo va el negocio y decidir mejor.',
      parts: [
        ['img', 'cover-stats', 'Estadísticas de un periodo.'],
        ['list', ['Elige el periodo: **Este mes**, **Este año** o fechas a mano.', 'Verás comensales por día, por hora de llegada, por turno y por zona.', '**No-shows** y **anulaciones**: cuánta gente no viene.', '**Clientes que repiten**, **antelación media** y **tamaño del grupo**.', '**De dónde vienen** las reservas (web, panel, prescriptores).', '**Ticket medio por persona**, si se anota el gasto.']],
        ['tip', 'Mira los **comensales por día de la semana**: te dice qué días reforzar o recortar.']
      ]
    },
    {
      id: 'cover-bloqueos', g: 'cover', t: 'Bloqueos', s: 'Quitar mesas de la venta durante un rato.', at: 'RoceCover → Bloqueos', perm: 'tables_blocks',
      lead: 'Un bloqueo retiene una mesa (o una zona) para que nadie la reserve por la web. Sirve, por ejemplo, para guardarla mientras esperas una reserva.',
      parts: [
        ['img', 'cover-bloqueos', 'Los bloqueos activos y próximos.'],
        ['steps', ['Pulsa **Nuevo bloqueo**.', 'Elige una o varias mesas, o bloquea toda la zona.', 'Pon desde cuándo y hasta cuándo, y una nota.', 'Guarda. Para quitarlo, pulsa **Quitar** en la lista. Las mesas vuelven a poder reservarse.']],
        ['tip', 'Al bloquear sale el **plano** de la zona: toca las mesas que quieras quitar (amarillo = elegida, negro = ocupada a esa hora). La lista sigue debajo, plegada.'],
        ['tip', 'Un bloqueo con fecha de fin se acaba solo; no hace falta acordarse de quitarlo.']
      ]
    },
    {
      id: 'cover-config', g: 'cover', t: 'Configuración de RoceCover', s: 'Turnos, aforo, zonas, mesas, cierres y prescriptores.', at: 'RoceCover → Configuración', perm: 'tables_config',
      lead: 'Aquí se cambia cómo funciona la reserva de mesa. **Tócalo con calma**: lo que cambies afecta a lo que ve el cliente en la web.',
      parts: [
        ['img', 'cover-config', 'Configuración, con sus secciones a un lado.'],
        ['words', [['Turnos y aforo', 'Los horarios (comida, cena…), cuánta gente cabe y cada cuánto se puede reservar.'], ['Zonas y fianzas', 'Las zonas (sala, terraza, barra…) y cuánta fianza se pide por persona.'], ['Mesas', 'Cada mesa: nombre, cuántas personas caben, forma. El botón **Editar plano** deja moverlas y girarlas.'], ['Cierres y aperturas', 'Cerrar el restaurante un día, marcarlo completo, o abrir un día que normalmente está cerrado.'], ['Prescriptores', 'Las personas que traen reservas. Cada una tiene su enlace.'], ['Clientes', 'Las etiquetas de cliente y la fidelización (niveles).']]],
        ['h', 'Guardar los cambios'],
        ['p', 'Los cambios **no valen hasta que pulsas Guardar**. Si sales sin guardar, se pierden. Para el plano, pulsa **Guardar plano**.'],
        ['warn', 'Si cierras un día que ya tiene reservas, esas reservas **no se cancelan solas**. Avisa a los clientes.'],
        ['fix', [['Quiero cerrar por vacaciones', 'Ve a **Cierres y aperturas** y añade un cierre con las fechas.'], ['Quiero abrir un lunes especial', 'En **Cierres y aperturas** usa «Abrir un día normalmente cerrado».'], ['Una mesa nueva no sale en el plano', 'Se coloca sola abajo del plano. Entra en **Editar plano** y arrástrala.']]]
      ]
    },

    /* ─────────── TRASTIENDA ─────────── */
    {
      id: 'st-hoy', g: 'stock', t: 'Hoy: lo urgente', s: 'La pantalla de inicio de Trastienda: qué pedir, qué recibir, qué caduca.', at: 'Trastienda → Hoy', perm: 'stock',
      lead: 'Es lo primero que ves. Te dice **qué hay que hacer hoy** sin tener que buscar: qué se ha caducado, qué llega y qué hay que pedir.',
      parts: [
        ['img', 'st-hoy', 'La pantalla Hoy: primero los pasos de puesta en marcha y luego lo que toca hoy.'],
        ['list', ['**Puesta en marcha** (arriba, mientras estés empezando): 6 pasos con tic verde cuando están hechos. Pulsa el botón del paso que falte.', '**Hoy toca**: tarjetas con lo urgente. Rojo = **caducado** (usa [[Ficha de merma]]). Verde = **llega hoy** un pedido (usa [[Escanear albarán]]). Ámbar = **caduca pronto**.', 'Más abajo, **cuadros** con el valor del inventario, la compra recomendada, los productos críticos y la disponibilidad prevista.', 'Debajo, un resumen de **Márgenes** y de **Caja**, con un botón para ir a cada uno.']],
        ['p', 'Los números **rojos** en las pestañas (por ejemplo Inventario 14) son cosas que revisar. El gris (Compras 4) son pedidos pendientes.'],
        ['p', 'Si estás probando, una franja avisa de que ves **datos de ejemplo**. Se quitan con [[Borrar datos de ejemplo]] y no tocan lo tuyo.'],
        ['tip', 'Pulsa [[Sincronizar con Ágora]] cuando haya cambios en la carta o en los precios. Trae lo último de la caja.'],
        ['fix', [['Pone «Nada urgente hoy»', 'Es buena señal: no hay pedidos que hacer ni entregas pendientes.'], ['Sale «Sincronizado» con fecha vieja', 'Pulsa [[Sincronizar con Ágora]].']]]
      ]
    },,
    {
      id: 'st-compras', g: 'stock', t: 'Compras: pedir a proveedores', s: 'Qué pedir, aprobar el pedido y recibir lo que llega.', at: 'Trastienda → Compras', perm: 'stock',
      lead: 'Aquí se hacen los pedidos. El panel propone **qué pedir y a quién**, para que llegue a tiempo y al mejor precio.',
      parts: [
        ['img', 'st-compras', 'Compras: pedidos recomendados y pedidos por recibir.'],
        ['h', 'Hacer un pedido'],
        ['p', 'Cada tarjeta es un proveedor. Te dice **cuándo llega**, **hasta qué hora hay que pedir**, cómo se paga y si cumple el **mínimo** de pedido. Si pone **urgente**, hay algo que se acaba antes de que llegue.'],
        ['steps', ['Mira **Pedidos recomendados**.', 'Si quieres, cambia las **cantidades** con **−** y **+**, o quita una línea con la **×**.', 'Pulsa [[Revisar pedido]] y luego [[Revisar y aprobar]]. (Hace falta permiso de editar.)', 'Se envía el pedido por email al proveedor, si tiene email en su ficha. Si no, usa [[Copiar texto]] o [[WhatsApp]].']],
        ['h', 'Lo que caduca'],
        ['list', ['Si el último envase se iba a tirar, el panel **pide menos** y lo repones en el siguiente reparto. Cada tarjeta dice cuándo es el **siguiente**.', 'Si ni el envase más pequeño se gasta a tiempo (productos de 10 días o menos), **no entra en el pedido**: sale en **Fuera del pedido porque caducaría**. Si en cocina hace falta, pulsa [[Añadir al pedido]].', 'Si arriba avisa de **pedidos que ya deberían haber llegado**, recíbelos o cancélalos: mientras tanto la previsión cuenta con ellos.']],
        ['warn', 'La previsión solo sabe lo que se vende **con escandallo** y lo que está **recibido**. Con productos en negativo, haz un recuento.'],
        ['h', 'Recibir un pedido'],
        ['steps', ['Cuando llegue el repartidor, ve a **Pedidos por recibir**.', 'Compara con el **albarán** (el papel).', 'Corrige las cantidades si falta algo o ha venido de más.', 'Pulsa [[Confirmar recepción]]. El almacén sube solo.']],
        ['tip', 'Puedes **fotografiar el albarán** y el panel lee los datos. También puedes **subir el PDF** del albarán o de la factura (hasta 5 MB). Si ocupa más de una hoja o sale mejor en varias fotos, **hazlas una tras otra**: tras cada foto, pulsa [[Añadir otra foto]] (las que necesites) y al final [[Leer albarán]]: se leen como un solo albarán. Si el albarán es muy largo (más de unas 70 líneas) el panel lo lee solo **por trozos** y los junta: tarda algo más, pero no tienes que dividirlo. Mientras lee verás **tres puntos que se mueven y los segundos** que lleva: puede tardar hasta un minuto, no se ha colgado. **Un PDF con varios albaranes** (por ejemplo, los de toda la semana): el panel los detecta, te dice cuántos son y los lee todos a la vez, pero te los abre **de uno en uno** («Albarán 2 de 4») para que apruebes cada uno; con [[Dejar los demás]] no se abren los que faltan. Si es muy largo (más de 40 líneas) y avisa de que se cortaba, escanéalo por partes. Revisa lo que ha leído antes de confirmar.'],
        ['p', '**Pospuestos para agrupar**: cosas que no urgen y se piden junto con otras para llegar al **mínimo** del proveedor.'],
        ['warn', 'Confirmar una recepción **cambia el stock**. Cuenta bien antes de pulsar.'],
        ['h', 'Filtrar los pedidos por familia'],
        ['p', 'Arriba de la lista de pedidos hay botones: **Todos**, **Bebidas**, **Alimentación** y **Menaje y limpieza**. Pulsa uno para ver solo los pedidos que llevan productos de esa familia.'],
        ['h', 'Ha llegado un albarán que no habíamos pedido'],
        ['p', 'Si fotografías un albarán y no hay ningún pedido con el que compararlo, el panel te avisa en rojo de que **no estaba pedido** y te deja registrarlo igualmente. Con [[Entrada sin pedido]] eliges entre **escanear el albarán** (una o varias fotos: el panel rellena todo y solo validas) o **escribirla a mano**. Quedará marcado en Pedidos como **sin pedido previo**.'],
        ['tip', 'En cada línea, el campo **Producto del almacén** tiene un **buscador**: escribe parte del nombre (sin tildes si quieres) y se filtra la lista; pincha el producto o pulsa **Enter** para elegir el primero.'],
        ['steps', ['La IA lee el albarán y **crea todo lo que falta**: si el **proveedor** no existe, lo propone nuevo con su nombre, CIF, teléfono y email; si un **producto** no tiene ficha, lo propone con nombre, categoría, unidad, dónde se guarda, formato, unidades por envase y precio. Solo empareja con algo que ya existe si es **exactamente lo mismo**; ante la duda crea la ficha nueva.', 'Revisa el **proveedor**, la **fecha** y el **nº de albarán**. En cada línea puedes cambiar el producto por otro de la lista o **corregir los datos de la ficha nueva** (si la tocas, hay que volver a pulsar [[Aprobar producto]]).', 'Pulsa [[Confirmar entrada]]. El stock sube y se crean el proveedor, las fichas y las tarifas nuevas.']],
        ['warn', 'Los productos de regalo o promoción (precio 0) entran al stock pero no cuentan como coste. Si el albarán o la factura ya estaba subido (mismo número y mismo proveedor), el panel **no lo vuelve a registrar** y muestra el error «La factura o albarán que intentas subir ya ha sido subido previamente». Una entrada anulada no cuenta.']
      ]
    },
    {
      id: 'st-entradas', g: 'stock', t: 'Entradas: corregir lo que ha llegado', s: 'Historial de mercancía recibida: cambiar cantidades, precios o caducidad, anular y escanear albaranes.', at: 'Trastienda → Entradas', perm: 'stock',
      lead: 'Aquí está **todo lo que ha entrado en el almacén**, con o sin pedido. Si te equivocaste al recibir, aquí se arregla y el **stock y el coste se rehacen solos**.',
      parts: [
        ['h', 'Encontrar una entrada'],
        ['p', 'Usa el buscador (producto, proveedor o nº de albarán), el desplegable de **proveedor** y el de **periodo**. Marca **Ver anuladas** para ver también las que se anularon.'],
        ['h', 'Corregir una entrada'],
        ['steps', ['Pulsa [[Ver / corregir]] en la entrada.', 'Cambia lo que esté mal: **envases recibidos**, **unidades por envase**, **precio**, **caducidad**, la **fecha**, el **nº de albarán** o el **total con IVA**.', 'Si se olvidó un producto, pulsa [[+ Añadir producto]]. Para quitar uno, la **✕**.', 'Pulsa [[Guardar cambios]].']],
        ['tip', 'Con [[Leer un albarán para rellenar las cantidades]] fotografías el albarán y el panel pone las cantidades en cada línea. Revísalas antes de guardar.'],
        ['p', 'Al guardar, el panel **resta lo que se apuntó mal y suma lo correcto**, y recalcula el **coste medio** de esos productos. Queda apuntado quién lo cambió y cuándo. Si solo cambias la caducidad, el stock no se mueve.'],
        ['h', 'Anular una entrada'],
        ['p', 'Si una entrada se registró dos veces o por error, pulsa [[Anular]]. **Se resta del stock todo lo que entró** y el pedido queda como anulado (ya no cuenta como pago pendiente). Puedes escribir el motivo.'],
        ['warn', 'Anular **no se puede deshacer**. Si solo hay un dato mal, mejor **corrígelo** en vez de anular.'],
        ['h', 'Registrar una entrada nueva'],
        ['p', 'Arriba tienes [[Escanear albarán]] y [[Entrada sin pedido]], igual que en Compras. Un pedido que aún no ha llegado se recibe en **Compras**.'],
        ['fix', [['«Falta ejecutar supabase/stock_entradas.sql»', 'Hay que ejecutar ese archivo una vez en Supabase. Avisa a quien lleve el panel.'], ['No sale el botón de corregir', 'Hace falta el permiso de **editar** en Trastienda. Con solo ver, puedes abrir la entrada pero no cambiarla.']]]
      ]
    },
    {
      id: 'st-facturas', g: 'stock', t: 'Facturas: del buzón de bill@ a la gestoría', s: 'Las facturas en PDF que llegan a bill@roce.es se leen solas, se cotejan con los albaranes y se suben a la gestoría al aprobarlas.', at: 'Trastienda → Facturas', perm: 'stock',
      lead: 'Cada PDF que llega a **bill@roce.es** se lee solo y se **agrupa por proveedor y mes**. El panel mira si ese proveedor tiene un **albarán o una entrada de mercancía** que cuadre: si la tiene, queda **«Con entrada»**; si no, queda **«Sin albarán ni entrada»** y hay que comprobarla.',
      parts: [
        ['h', 'Qué ves'],
        ['p', 'Cinco grupos arriba: **Pendientes** (sin albarán ni entrada, con un número rojo), **Con entrada**, **Aprobadas** (esperando subir a la gestoría), **En la gestoría** y **Descartadas**. Una factura pendiente de más de 7 días lleva la etiqueta roja **+7 días**.'],
        ['h', 'Cómo se coteja'],
        ['p', 'Primero por el **número de albarán** que cita la factura; si no lo cita, por el **importe** (±1 €): una entrada del proveedor o la suma de las de las últimas 5 semanas. Si el proveedor no se reconoce, sale como «Proveedor sin identificar».'],
        ['h', 'Comprobar una factura'],
        ['steps', ['Pulsa [[Ver PDF]] y compárala con la mercancía.', 'Si algún dato se leyó mal, pulsa [[Corregir]]: cambia proveedor, nº, fecha o importes y se vuelve a cotejar. Ahí también puedes **vincularla a mano** a una entrada.', 'Si no hay que llevarla (duplicada, de otra empresa), [[Descartar factura]].', 'La administración, o quien tenga el permiso **Aprobar facturas**, pulsa [[Aprobar]]. Se puede aprobar aunque no tenga entrada, pero el panel pide confirmación.']],
        ['p', 'Al aprobar, el script del buzón la **sube a la carpeta de Drive de la gestoría** (año → mes → proveedor) en menos de 15 minutos y pasa a **En la gestoría**, con enlace a Drive. [[Reabrir]] deshace una aprobación que aún no se ha subido.'],
        ['h', 'Conectar el buzón (solo administración)'],
        ['steps', ['Pulsa [[Conectar buzón y gestoría]].', 'Pega el enlace de la carpeta de Drive de la gestoría (compartida con bill@ con permiso de editar) y guarda.', 'Pulsa [[Copiar clave]] y [[Copiar script]]; en script.google.com, con la sesión de bill@, pega el script, sustituye la clave y ejecuta **instalar** una vez.']],
        ['tip', 'El script ignora los correos de no-reply@roce.es y marca con la etiqueta «trastienda» los hilos ya leídos, así que ninguna factura entra dos veces (tampoco si llega repetida: se reconoce por el archivo).'],
        ['warn', 'Si cambias la clave, el script deja de funcionar hasta que pegues la nueva.']
      ]
    },
    {
      id: 'st-inv', g: 'stock', t: 'Inventario: lo que hay en el almacén', s: 'Buscar productos, ficha, contar, mermas y ajustes.', at: 'Trastienda → Inventario', perm: 'stock',
      lead: 'Es la lista de todo lo que tenemos: cuánto hay, dónde está y cuánto vale.',
      parts: [
        ['img', 'st-inv', 'Inventario con buscador y filtros.'],
        ['h', 'Buscar'],
        ['p', 'Usa el buscador y el filtro de **ubicación** (cámara, almacén, planta 1…). **En riesgo** te enseña solo lo que se está acabando o caduca. Además puedes filtrar por **categoría**, **con o sin stock**, **estado** y **proveedor**, y **ordenar** (por ejemplo, *Más stock primero*) con el desplegable «Ordenar» o **pinchando la cabecera** de Producto, Stock, Cobertura o Valor (un segundo clic invierte el orden). [[Quitar filtros]] lo deja todo como estaba. Cada fila dice cuánto hay, para **cuántos días** te llega (**Cobertura**), el **mínimo**, el valor y un **Estado** (Cubierto, Reponer, Rotura próxima…). [[Exportar CSV]] lo baja a Excel.'],
        ['p', 'En la columna **Valor**, el importe grande es lo que vale el stock (cantidad × coste medio) y el pequeño de debajo es el **precio de compra actual** por unidad: la tarifa activa más barata de los proveedores. Si cambias un precio en [[Editar]] → proveedores, ese precio pequeño cambia al guardar.'],
        ['h', 'La ficha de un producto'],
        ['p', 'Pulsa el **nombre** del producto. Verás cuánto hay, cuánto cuesta, a qué proveedores se compra, el **consumo real** y la **previsión**, y **en qué artículos se usa**. Con las pastillas **1 día / 1 semana / 1 mes / personalizado** eliges el periodo.'],
        ['img', 'st-ficha', 'La ficha de un producto con el periodo a elegir.'],
        ['p', 'Abajo de la ficha, [[Crear escandallo Ágora]] sirve para colgar el producto de lo que vendes en el TPV (una copa, un chupito, un plato). El panel **propone** los productos de Ágora que se parecen por el nombre y deja el escandallo ya montado (este producto como ingrediente, con la cantidad según el formato: una copa = 0,1 botella). Si ninguno sirve, **búscalo a mano** por nombre o familia. Antes de guardar puedes cambiar cantidades y añadir más ingredientes.'],
        ['h', 'Un producto en varias ubicaciones'],
        ['p', 'Cada producto tiene una ubicación **habitual** (la que se propone por defecto), pero puede estar a la vez en dos sitios: por ejemplo, una parte en el almacén y otra en la cámara. Al **entrar mercancía** (recepción de un pedido, entrada sin pedido, corregir una entrada o «Entrada o ajuste») eliges en cada línea el desplegable **Se guarda en**: sale marcada la ubicación habitual y la cambias si hoy lo guardas en otro sitio.'],
        ['p', 'En la ficha, la línea **Dónde está** te dice cuánto hay en cada ubicación. Si lo cambias de sitio, pulsa [[Mover de ubicación]], elige de dónde a dónde y cuánto: el total no cambia. El filtro de ubicación del inventario enseña también los productos que tienen algo en esa ubicación.'],
        ['h', 'Contar lo que hay (recuento)'],
        ['steps', ['Cuenta con las manos lo que hay.', 'Pulsa [[Recuento]] y escribe la cantidad real de cada producto.', 'Pulsa [[Guardar recuento]]. Si no coincide con el panel, queda como **ajuste** y se ve quién lo hizo.']],
        ['warn', 'Aprobar y reabrir **facturas** también necesita un permiso aparte (**Aprobar facturas**); la administración siempre puede. Si no te sale el botón [[Aprobar]], pídeselo a quien administra el equipo.'],
        ['warn', 'Los **recuentos, mermas y ajustes** necesitan un permiso aparte (**Recuento y ajustes**). Si no lo tienes, pídeselo a quien administra el equipo.'],
        ['p', 'Para tirar algo (caducado, roto), pulsa [[Ficha de merma]] y apunta el motivo. Así el panel sabe por qué baja el stock y avisa por email. Si entra mercancía sin pedido, usa [[Entrada / ajuste]].'],
        ['p', '[[+ Producto]] crea un producto nuevo y [[Editar]] cambia uno que ya existe. La ficha es corta: lo básico arriba, el consumo por día de la semana, la estacionalidad (desplegable) y los proveedores con su precio.'],
        ['tip', 'En toda Trastienda las explicaciones están **escondidas detrás del icono ⓘ** (junto a un título o un campo). Pulsa el icono para leerlas y púlsalo otra vez (o toca fuera) para cerrarlas.'],
        ['tip', 'Si ya no usas un producto, **archívalo** en vez de borrarlo.']
      ]
    },
    {
      id: 'st-mar', g: 'stock', t: 'Márgenes: lo que ganamos', s: 'Qué platos dan dinero y cuáles no.', at: 'Trastienda → Márgenes', perm: 'stock',
      lead: 'Para cada plato con escandallo, te dice **cuánto gana el restaurante** y si cumple el objetivo.',
      parts: [
        ['img', 'st-mar', 'Márgenes de los productos.'],
        ['list', ['El **margen** es lo que queda del precio de venta tras pagar los ingredientes.', 'Si un plato baja del objetivo, sale marcado y con una flecha ▼ si ha empeorado.', 'Mira **Qué precios revisar en Ágora**: te dice qué platos conviene subir.']],
        ['tip', 'Si un ingrediente sube de precio, el margen de los platos que lo llevan baja. Aquí lo ves antes de que sea un problema.'],
        ['warn', 'Los **objetivos de margen y las alertas** («Objetivos y alertas», al final de Márgenes) **solo los puede cambiar la administración**. El resto del equipo los ve pero no los puede tocar.'],
                ['p', 'Si un suplemento **sustituye** a otro producto (el **extra de Red Bull** cambia el botellín de refresco por una lata de 250 ml), en su escandallo pon el producto nuevo con cantidad **1** y el que sustituye con cantidad **−1**. Así su coste es solo la diferencia y el stock queda bien.'],
['p', 'A veces un margen «malo» no es un problema: por ejemplo, el **extra de Red Bull** se suma a un cubata que ya lleva su refresco, así que su precio solo cubre la diferencia. Pulsa [[Mantener precio actual]] en ese producto (en «Qué precios revisar en Ágora» o en la tabla) y deja de avisar de él y de contar en la media. Sigue visible con la etiqueta **Margen aceptado** y con el filtro [[Aceptados]]; [[Volver a avisar]] lo devuelve a los avisos.'],
        ['p', 'Si sale «Todavía no hay márgenes que calcular», crea primero los **escandallos** (siguiente tema).']
      ]
    },
    {
      id: 'st-caja', g: 'stock', t: 'Caja: el dinero que sale', s: 'Pagos a proveedores, próximas semanas y comprobar con el banco.', at: 'Trastienda → Caja', perm: 'stock',
      lead: 'Te enseña cuánto dinero va a salir en las próximas semanas y si los pagos a proveedores están al día.',
      parts: [
        ['img', 'st-caja', 'Caja: salida de dinero por semana.'],
        ['list', ['Arriba, el **flujo de caja de las próximas 8 semanas**: barras verdes = cobros estimados, rojas = pagos, y la línea es tu **saldo**. Un recuadro dice si la caja está cubierta.', 'Marca **Incluir compras recomendadas** para ver cómo quedaría si haces los pedidos.', 'Abajo, una tabla por semana: cobros, proveedores, **gastos fijos**, neto y saldo.', 'En **Gastos fijos mensuales** apuntas alquiler, nóminas, etc. con [[+ Gasto fijo]].', 'Escribe el **saldo del banco** y las **ventas diarias** estimadas para que el cálculo se acerque a la realidad.']],
        ['h', 'Comprobar con el banco'],
        ['steps', ['Pulsa **Subir extracto bancario** y elige el archivo (PDF o CSV).', 'El panel lee los cargos y los compara con los pedidos recibidos. El PDF de BBVA vale tal como se descarga.', 'Marca solo los que veas correctos. Un pedido solo pasa a **pagado** cuando su recibo aparece en el extracto.']],
        ['tip', 'Haz esto una vez al mes, a final de mes.']
      ]
    },
    {
      id: 'st-prov', g: 'stock', t: 'Proveedores y precios', s: 'Datos de cada proveedor, sus precios y sus cambios.', at: 'Trastienda → Proveedores', perm: 'stock',
      lead: 'La agenda de proveedores: contacto, qué nos venden, a qué precio y cuándo reparten.',
      parts: [
        ['img', 'st-prov', 'Proveedores y sus precios.'],
        ['p', 'Cada tarjeta es un proveedor y te dice de un vistazo:'],
        ['list', ['**Pides**: qué días se le puede pedir y hasta qué hora.', '**Reparte**: qué días trae y en cuántos días llega.', '**Pago** (al contado, a 15 días…), **Mínimo** de pedido y **Productos** con precio.', '**Fiabilidad**: cuántas veces ha entregado bien lo pedido.', 'Abajo: «Si pides el martes, llega el miércoles».', 'En rojo, **Sin datos de contacto**: falta su email o teléfono.']],
        ['steps', ['Pulsa [[+ Proveedor]] para añadir uno nuevo.', 'Rellena contacto, días, mínimo y forma de pago.', 'Pon **qué productos nos vende** y a qué precio. Para cambiarlo, pulsa [[Editar]].']],
        ['tip', 'Pon siempre el **email** del proveedor: así el pedido se le manda directamente.']
      ]
    },
    {
      id: 'st-cal', g: 'stock', t: 'Calendario', s: 'Días cerrados, festivos y días de mucha o poca gente.', at: 'Trastienda → Calendario', perm: 'stock',
      lead: 'Le dices al panel cuándo **no se puede pedir ni recibir** (cierres de proveedores, festivos) y cuándo habrá **más o menos gente** (Fallas, Navidad).',
      parts: [
        ['img', 'st-cal', 'Calendario de cierres y de demanda.'],
        ['steps', ['Pulsa un día para añadir un **cierre**: ese día el proveedor ni sirve ni recoge pedidos.', 'Pulsa **Cargar festivos nacionales** para añadir los de España. Los de Valencia (Fallas, 9 d’Octubre) los añades tú como cierre general.']],
        ['p', 'El panel tiene en cuenta estos días: **no pide ni recibe** en esas fechas y te avisa si algo se queda sin cobertura.'],
        ['tip', 'Subir o bajar el consumo por Fallas o Navidad se hace en **Previsión** (Calendario de demanda).']
      ]
    },
    {
      id: 'st-esc', g: 'stock', t: 'Escandallos: las recetas', s: 'Qué lleva cada plato y cuánto cuesta.', at: 'Trastienda → Escandallos', perm: 'stock',
      lead: 'El escandallo es la receta con cantidades. Gracias a él, **cuando vendes un plato se descuentan solos los ingredientes** y se calcula el margen.',
      parts: [
        ['img', 'st-esc', 'Escandallos agrupados por familias de la carta.'],
        ['p', 'La tabla dice, para cada plato: **ingredientes**, **coste**, **precio** (con IVA) y **margen**.'],
        ['steps', ['Pulsa [[Editar]] en el plato, o [[+ Escandallo]] para uno nuevo.', 'Añade cada **ingrediente** y la cantidad por ración (en gramos, mililitros o unidades).', 'Guarda. Verás su coste y su margen.']],
        ['h', 'Ventas de Ágora'],
        ['p', 'Las ventas de la caja **descuentan solas** el almacén según el escandallo de cada producto. La importación automática se hace cada noche (mientras Ágora tenga su conexión desactivada, no llegan).'],
        ['list', ['Lo vendido **sin escandallo** se guarda y se descuenta en cuanto lo crees.', 'El stock puede quedar **en negativo**: se arregla al meter los albaranes o al recontar.', 'Mientras haya negativos, las propuestas de pedido pueden pedir de más.', 'Con pocos días de ventas la previsión es orientativa: tiene en cuenta que el fin de semana se vende más.']],
        ['h', 'Registrar ventas a mano'],
        ['p', 'Debajo de la tabla está **Registrar ventas**, para lo que no pase por la caja (no apuntes aquí lo que ya entra por Ágora, o se restará dos veces). Apunta lo vendido: elige el plato, las raciones y el día, y pulsa [[Registrar venta]]. Descuenta del almacén los ingredientes. Si te equivocas, pulsa [[Anular]]. «Extraordinaria» = una venta rara (evento privado) que no cuenta para la previsión.'],
        ['warn', 'Si pones mal una cantidad, **el stock bajará mal** con cada venta. Revisa los gramos.']
      ]
    },
    {
      id: 'st-ag', g: 'stock', t: 'Carta Ágora', s: 'Los platos de la caja y su relación con los ingredientes.', at: 'Trastienda → Carta Ágora', perm: 'stock',
      lead: 'Es la carta tal y como está en la caja (Ágora). Sirve para conectar cada plato con su escandallo.',
      parts: [
        ['img', 'st-ag', 'La carta de Ágora.'],
        ['list', ['Se actualiza al pulsar [[Sincronizar con Ágora]]. Arriba pone cuándo fue la última vez.', 'Los platos van por familias (Desayunos, Tostadas, Bebidas…) y cada uno dice si **ya tiene escandallo**.', '**Productos de Ágora sin coste**: platos que aún no tienen escandallo.', 'Si cambias un precio en la caja, vuelve a sincronizar.']],
        ['h', 'Bebidas: proponer escandallos'],
        ['p', 'Para lo que se vende tal cual (botellas, latas, copas), pulsa [[Proponer escandallos de bebidas]]. El panel empareja cada producto de Ágora con el producto que compras. Salen **marcadas** las filas claras y **sin marcar** las dudosas.'],
        ['steps', ['Mira la columna **Producto de compra**. Si no es el correcto, cámbialo en la lista.', 'En **Cantidad** pon cuánto gasta cada venta. Un refresco o una cerveza = **1**. Una copa de una botella con 7 copas = **0,14**. Si no lo pones, esa fila no se crea.', 'Pulsa [[Crear escandallos]]. Los que no salgan en la lista se crean a mano desde [[+ Escandallo]].']],
        ['warn', 'Las copas, chupitos y combinados **no gastan una botella entera**. Por eso su cantidad sale vacía hasta que la pongas tú. Con una cantidad mal puesta, el margen sale mal.']
      ]
    },
    {
      id: 'st-prev', g: 'stock', t: 'Previsión: cuánto vamos a gastar', s: 'Qué productos se acaban y cuánto pedir.', at: 'Trastienda → Previsión', perm: 'stock',
      lead: 'El panel adivina cuánto vas a consumir de cada cosa, según lo que se ha vendido y el calendario.',
      parts: [
        ['img', 'st-prev', 'Previsión de consumo.'],
        ['list', ['Verás **productos con riesgo** (se acaban o caducan).', '**Modelo de demanda**: de qué se fía el panel para predecir.', 'Pulsa [[Crear perfiles con IA]] y la IA propone la **estacionalidad** y los **días fuertes** de cada producto. Con [[Rehacer todos]] se vuelven a proponer.', 'Con pocos datos, la previsión es más «a ojo». Con las semanas mejora.']],
        ['h', 'Calendario de demanda'],
        ['p', 'Aquí le dices al panel cuándo habrá **más o menos gente**: por ejemplo cerveza **+40 %** en Fallas, o **−30 %** en un cierre. Se aplica a una familia, a un producto o a todo. **+40** sube el consumo un 40 %; **−30** lo baja un 30 %.'],
        ['tip', 'Pulsa [[Sugerir eventos y festivos de Valencia]] y el panel propone fechas (Fallas, Navidad, puentes…). **Desmarca** lo que no te cuadre y añade el resto.'],
        ['tip', 'El coste del dinero está fijo en un **10 % anual**. No hay que tocarlo.']
      ]
    },

    /* ─────────── PERSONAL ─────────── */
    {
      id: 'hr-hoy', g: 'hr', t: 'Hoy: quién trabaja', s: 'Quién está fichado, quién falta y qué avisos hay.', at: 'Personal → Hoy', perm: 'hr',
      lead: 'Una mirada rápida al día: quién entra, quién está dentro, quién no ha llegado.',
      parts: [
        ['img', 'hr-hoy', 'Personal · Hoy.'],
        ['list', ['Arriba hay cuadros con números: **Dentro ahora** (quién ha fichado), **Turnos de hoy**, **Ausentes hoy** y **Fichajes por revisar**. Quien tenga permiso de sueldos ve además el **coste de personal** y el **% sobre ventas**.', 'La tabla **Hoy** lista a quien tiene turno y si ya ha fichado («No ha fichado» o la hora).', '**Avisos**: cosas pendientes, como personas sin PIN para fichar o sin contrato registrado.']],
        ['p', 'Los administradores (y quien tenga permiso de toda la plantilla) ven a **todo el equipo**. Un manager ve **solo a su gente**.']
      ]
    },
    {
      id: 'hr-pers', g: 'hr', t: 'Personas y organigrama', s: 'La lista del equipo, quién manda a quién.', at: 'Personal → Personas', perm: 'hr',
      lead: 'Cada persona de la plantilla con su ficha. El **organigrama** (quién depende de quién) decide quién ve a quién.',
      parts: [
        ['img', 'hr-pers', 'Personas en forma de organigrama.'],
        ['steps', ['Pulsa [[+ Añadir persona]] y rellena nombre, puesto, área y **jefe directo** (de quién depende).', 'Pulsa en una persona para abrir su ficha y cambiar lo que haga falta.', 'En su ficha, **Poner PIN** genera un número de 5 cifras para fichar. Solo se ve en ese momento: díselo en persona o pulsa [[Enviar por email]] (sale con el email de la persona y lo puedes cambiar). La persona lo recibe en su correo; que lo memorice y lo borre.']],
        ['p', 'Arriba tienes un buscador, un filtro **Todos los equipos** y la casilla **Ver bajas** (personas que ya no trabajan aquí).'],
        ['list', ['La **sangría** muestra el nivel: dirección, luego managers, luego sus equipos. Debajo de cada nombre pone «reporta a…».', 'La etiqueta **cuenta** significa que esa persona también tiene acceso al panel. Para eso hay que ponerle su **email del panel** en la ficha.', '**Sin PIN** (en ámbar) = todavía no puede fichar.', 'Contratos, sueldos y datos personales **solo** los ve quien tiene permiso para eso, y solo de su equipo.']],
        ['warn', 'Datos como el NIF, el IBAN o el sueldo son **muy sensibles**. No los copies en WhatsApp ni los saques en capturas.']
      ]
    },
    {
      id: 'hr-tur', g: 'hr', t: 'Turnos', s: 'El cuadrante semanal: quién trabaja y cuántas horas.', at: 'Personal → Turnos', perm: 'hr',
      lead: 'El cuadrante de la semana. Cada fila es una persona y cada columna un día.',
      parts: [
        ['img', 'hr-tur', 'Turnos de la semana.'],
        ['steps', ['Usa las flechas para cambiar de **semana**.', 'Pulsa en un día de una persona para **añadir un turno** (hora de entrada y de salida).', 'Pulsa un turno para **editarlo** o [[Quitar turno]]. Si esa persona **libra ese día**, en el mismo formulario pulsa [[Poner día libre]] (puedes poner **varios días seguidos** con «Hasta el día»): sale como **Libre** en el cuadrante, no cuenta horas ni coste y el equipo lo ve así en su portal.', 'Con el desplegable de equipos (Sala, Cocina, Barra…) ves **solo un equipo**: los totales, las horas extra y [[Copiar semana anterior]] pasan a ser de ese equipo.', 'Con [[Copiar semana anterior]] repites el cuadrante (turnos y días libres) sin escribir todo otra vez.']],
        ['h', 'Borrador y envío'],
        ['list', ['Cada semana de cada equipo nace como **Borrador**: lo ves en la barra de arriba. Mientras sea borrador **el equipo no ve esos turnos** en su portal y no recibe ningún email, así que puedes ir probando y cambiando con calma.', 'Cuando esté todo bien, pulsa [[Enviar horarios…]]. Eliges qué equipos enviar y cada persona recibe **por email solo su semana** (turnos, días libres y ausencias) y la ve en su portal **roce.es/crew**. Si quitas «Avisar por email», el horario se publica en el portal pero no se manda ningún correo.', 'Si después **cambias** algo de una semana ya enviada, la barra pasa a **Cambios sin avisar**: vuelve a pulsar [[Enviar horarios…]] y se avisa a todo el equipo de ese horario con el asunto «cambios en tu horario».', 'Quien no tenga email en su ficha no recibe el aviso (el panel te dice quién), pero sí lo ve en el portal. Lo que ya estaba puesto antes de existir los borradores cuenta como enviado.']],
        ['list', ['A la derecha ves el **total de horas** de cada persona y abajo el de cada día, con el coste previsto si tienes permiso de sueldos.', 'Si alguien pasa de las horas de su contrato, sale un **aviso en rojo** con las **horas extra** que son y, si tienes permiso de sueldos, **cuánto cuestan** (a lo que vale su hora normal; con [[Cambiar recargo]] puedes poner un recargo, por ejemplo 1,25).', 'Al **crear o cambiar un turno** el aviso sale en el propio formulario, en directo: ves cuántas horas lleva esa semana y el coste de las extra antes de guardar. También avisa si pasa de **9 horas en un día**, si descansa menos de 12 horas entre turnos o si se solapa con otro.', 'Las **ausencias** (vacaciones, baja) salen en color.', 'Con [[Imprimir]] lo sacas para colgarlo.']],
        ['warn', 'Los cambios en una semana **ya enviada** se ven al momento en el portal del equipo, pero el email solo sale cuando pulsas [[Enviar horarios…]]: no te olvides de avisar.']
      ]
    },
    {
      id: 'hr-aus', g: 'hr', t: 'Vacaciones y ausencias', s: 'Quién está de vacaciones, de baja o con permiso.', at: 'Personal → Vacaciones y ausencias', perm: 'hr',
      lead: 'Un calendario del año con las ausencias de cada persona y los días de vacaciones que le quedan.',
      parts: [
        ['img', 'hr-aus', 'Calendario de ausencias.'],
        ['steps', ['Pulsa [[+ Añadir ausencia]].', 'Elige a la persona, el **tipo** (vacaciones, baja médica, permiso, asuntos propios) y las fechas.', 'Guarda. En Turnos esa persona saldrá marcada esos días.']],
        ['h', 'Pedir una ausencia y aprobarla'],
        ['steps', ['Quien no puede editar Personal pulsa [[Solicitar ausencia]], elige el tipo y las fechas y la envía.', 'A su **responsable** (la persona de la que cuelga en el organigrama) le llega un **email** con la petición. Si no tiene responsable, le llega a Gerard.', 'El responsable entra en el panel, en esta misma pantalla, y pulsa [[Aprobar]] o [[Rechazar]]. También le sale un aviso en **Hoy**.', 'Nadie puede aprobar su propia solicitud.']],
        ['tip', 'Si tú añades una ausencia a otra persona con el estado **Pendiente**, también se avisa por email a su responsable. Las bajas médicas no llevan el motivo en el email.'],
        ['list', ['Cada tipo tiene su **color**.', 'Los fines de semana salen en gris y los **festivos** en rojo. Para añadir un festivo, pulsa [[+ Añadir festivo]] (debajo del calendario), elige el día y escribe el nombre; la × lo quita.', 'Abajo, **Vacaciones de 2026** dice cuántos días ha cogido cada persona, cuántos lleva **generados** y **cuántos le quedan**. Los 30 días del contrato son de un año entero y se van generando con el tiempo trabajado: quien ha entrado este año lleva solo los de sus días (unos 2,5 por mes). Se puede pedir más de lo generado: la petición sale con la marca **En negativo** y, al aprobarla, el panel te avisa; decides tú.']]
      ]
    },
    {
      id: 'hr-fic', g: 'hr', t: 'Fichajes', s: 'Las entradas y salidas de cada persona.', at: 'Personal → Fichajes', perm: 'hr',
      lead: 'El registro de a qué hora entró y salió cada persona. Sirve para saber las **horas reales**.',
      parts: [
        ['img', 'hr-fic', 'Fichajes del mes.'],
        ['list', ['Elige las fechas («Del… al…») y, si quieres, una persona.', 'Cada fila muestra el día, la persona, la hora de **entrada → salida**, las horas hechas y su turno. En verde, quien está **dentro** ahora mismo.', 'Si alguien se olvidó de fichar, pulsa [[+ Corregir / añadir fichaje]] y escribe el motivo.', '[[Descargar registro (CSV)]] baja el registro a Excel.']],
        ['warn', 'Un fichaje **no se borra ni se cambia**. Solo se puede **anular** (con el enlace «anular» y un motivo). Así el registro es de fiar.'],
        ['p', 'Más abajo está **Dispositivo para fichar**: ahí se activa la tablet (ver el tema «Fichar en la tablet»).']
      ]
    },
    {
      id: 'hr-cos', g: 'hr', t: 'Coste de personal', s: 'Cuánto cuesta el equipo cada mes y cuánto supone sobre las ventas.', at: 'Personal → Coste de personal', perm: 'hr_pay',
      lead: 'Muestra el coste del equipo y el porcentaje que representa sobre lo que vendemos. Es **información muy delicada**.',
      parts: [
        ['img', 'hr-cos', 'Coste de personal (datos de ejemplo).'],
        ['steps', ['Cada mes, la gestoría manda el archivo de **costes** (Coste.xls).', 'Pulsa [[Importar nóminas (Excel)]] y elige el archivo. El panel lo lee en tu ordenador; no se sube.', 'Si tienes el **PDF con todas las nóminas** del mes, añádelo en el mismo paso (campo «PDF con las nóminas»). Al importar, el panel lo **reparte por persona** y te lo enseña para que lo compruebes.', 'Revisa a quién va cada nómina y pulsa [[Publicar]]: cada persona la ve en su ROCE Crew y recibe un **email** diciendo que su nómina del mes ya está disponible.', 'Escribe las **ventas netas del mes**.', 'Mira el **% de coste sobre ventas**, mes a mes (últimos 6 meses).']],
        ['p', 'A final de mes llega un **email recordatorio** a Gerard para que se suba el coste. No avisa si ya está todo hecho.'],
        ['red', 'No saques capturas de esta pantalla ni la compartas. Son sueldos reales.']
      ]
    },
    {
      id: 'hr-portal', g: 'hr', t: 'Portal del equipo (ROCE Crew)', s: 'Dar acceso a roce.es/crew, subir documentos y repartir las nóminas del mes.', at: 'Personal → Portal del equipo', perm: 'hr',
      lead: '**ROCE Crew** (**roce.es/crew**) es la web donde cada persona del equipo ve **solo lo suyo**: sus turnos, sus vacaciones, su documentación y su nómina, y puede **pedir ausencias**. Desde aquí se le da acceso y se le sube lo que toca.',
      parts: [
        ['h', 'Dar acceso a una persona'],
        ['steps', ['Ve a **Personal → Portal del equipo → Acceso**.', 'Escribe el **email** de la persona y pulsa [[Invitar]].', 'Le llega un email con un enlace para **crear su contraseña**. Ese enlace **no caduca**: puede usarlo cuando quiera, hasta que elija su contraseña. Después entra con su email y esa contraseña.', 'En la lista ves si **ya ha entrado** o si sigue **sin entrar** (puedes [[Reenviar invitación]]).']],
        ['tip', 'Si alguien olvida la contraseña, en roce.es/crew pulsa **«He olvidado mi contraseña»** y recibe un enlace nuevo. No hace falta que se lo pidas a nadie.'],
        ['p', 'Con [[Quitar acceso]] la persona deja de poder entrar al momento. Sus nóminas y documentos siguen guardados. Quien deja la empresa (con fecha de baja en su ficha) pierde el acceso solo.'],
        ['h', 'Lo que ve cada persona'],
        ['list', ['**Turnos** de la semana (y las siguientes), con sus días libres, **solo cuando ya se han enviado** desde Personal → Turnos.', '**Vacaciones**: días que le quedan, y sus solicitudes. Al **pedir una ausencia**, su responsable recibe un email y la aprueba o rechaza en **Vacaciones y ausencias**.', '**Nóminas**: solo las suyas.', '**Documentos**: los suyos y los de todo el equipo (manual, protocolos…).']],
        ['h', 'Subir documentos'],
        ['steps', ['Pestaña **Documentos**. Elige **para quién** (una persona o **todo el equipo**), un título y el archivo (PDF, JPG o PNG).', 'Pulsa [[Subir]]. Aparece en su Crew al momento.']],
        ['warn', 'Hace falta el permiso de **contratos y datos personales**. Los documentos «para todo el equipo» solo los puede subir quien ve a toda la plantilla.'],
        ['h', 'Repartir las nóminas del mes (una tirada)'],
        ['steps', ['Pestaña **Nóminas**. Elige el **mes** y el tipo (mensual o paga extra).', 'Sube **un solo PDF** con las nóminas de todo el equipo y pulsa [[Subir y analizar]].', 'El panel propone **a quién corresponde cada página**. Si dejas marcada la ayuda de IA, lee el nombre y el NIF de cada página; **ese PDF se envía al servicio de IA solo para eso**. Si prefieres no usarla, desmárcala y asigna a mano.', '**Revisa el reparto**: corrige con el desplegable de cada página (o [[↑ igual]] si es la misma persona que la anterior). **Ver** abre la página para comprobarla.', 'Pulsa [[Publicar]]. Cada persona ve su nómina y, si quieres, recibe un email de aviso.']],
        ['warn', 'Al publicar, **se borra el PDF original con todas las nóminas**; solo queda cada nómina en la carpeta privada de su dueño. Si hay un error, **Retirar** la quita y puedes volver a publicar el mes.'],
        ['red', 'Las nóminas son datos muy sensibles. Hace falta el permiso **hr_pay** (sueldos y nóminas) y solo se ven las personas de tu equipo. Todo lo que se sube, publica o retira queda en el **registro de cambios**.'],
        ['fix', [['Sale «Falta ejecutar supabase/crew.sql»', 'Hay que ejecutar ese archivo una vez en Supabase (y publicar las funciones crew-invite y crew-payslips). Avisa a quien lleve el panel.'], ['La invitación no llega', 'Mira la carpeta de correo no deseado y que el email esté bien escrito. Pulsa **Reenviar invitación**.'], ['No encuentra a una persona en el PDF', 'Déjala sin asignar o elígela a mano en el desplegable. Las páginas sin asignar no se publican.']]]
      ]
    },
    {
      id: 'fichar', g: 'hr', t: 'Fichar en la tablet', s: 'Cómo ficha el equipo con su PIN.', at: 'La tablet del local (roce.es/fichar)', perm: 'hr',
      lead: 'En el local hay una tablet para fichar. Cada persona entra con su **PIN de 5 cifras**.',
      parts: [
        ['img', 'fichar', 'Primero toca tu nombre.'],
        ['h', 'Para el equipo'],
        ['steps', ['Toca **tu nombre** en la pantalla.', 'Escribe tu **PIN** y pulsa **Entrar**.', 'Pulsa **Fichar entrada** al llegar o **Fichar salida** al irte. Verás un ✓ verde.', 'Si has tocado un nombre que no es el tuyo, pulsa **No soy yo**.']],
        ['img', 'fichar-pin', 'Después, tu PIN.'],
        ['warn', 'Si te equivocas **5 veces** con el PIN, se bloquea un rato. No se lo digas a nadie. Si te olvidas, pide un PIN nuevo al encargado.'],
        ['h', 'Para quien gestiona'],
        ['steps', ['En **Personal → Personas**, abre la ficha de cada persona y pulsa **Poner PIN**.', 'En **Personal → Fichajes**, en **Dispositivo para fichar**, pulsa [[Activar fichaje]] y luego [[Copiar enlace]].', 'Abre ese enlace **una vez** en la tablet del local. Ya no hace falta volver a hacerlo.', 'Si el enlace se filtra, pulsa [[Cambiar clave (anula el enlace actual)]]: el anterior deja de valer.']],
        ['tip', 'Si quieres que solo se pueda fichar desde el **wifi del local**, escribe la IP del local en «Solo desde el wifi del local» y guarda.']
      ]
    },

    /* ─────────── DIRECCIÓN ─────────── */
    {
      id: 'dir', g: 'direccion', t: 'Dirección: lo real frente al plan', s: 'Ventas, personal y gastos comparados con el plan de negocio.', at: 'Dirección', perm: 'admin',
      lead: 'Solo los **administradores** ven esta pestaña. Compara lo que está pasando con lo que decía el plan de negocio. Todo sin IVA.',
      parts: [
        ['h', 'De un vistazo'],
        ['p', 'Arriba del todo está el resumen. Elige el periodo: [[Último día]], [[7 días]], [[Este mes]] o [[Desde la apertura]]. La frase destacada te dice cómo vais.'],
        ['words', [['Ventas', 'Lo facturado en el periodo y qué parte es de lo que decía el plan para esos mismos días.'], ['Resultado estimado', 'Lo que queda de las ventas después de mercancía, personal, alquiler y resto de gastos. Es el EBITDA.'], ['Venta media al día', 'Compara con el plan y con lo mínimo para no perder en un mes normal.'], ['Dinero disponible', 'El saldo que se puede usar y el primer pago apuntado al que no se llegaría.'], ['Personal sobre ventas', 'De cada 100 € vendidos, cuántos se van en personal.'], ['Mercancía según escandallos', 'El consumo teórico del mes. Si faltan escandallos sale por debajo de lo real.']]],
        ['p', 'La tabla de abajo compara línea a línea: **verde** es mejor que el plan, **rojo** es peor.'],
        ['warn', 'Lo que lleva asterisco es **estimado**: la mercancía va al porcentaje del plan y los gastos sin apuntar se toman del plan (los de un mes normal, sin los de arranque).'],
        ['h', 'Caja'],
        ['list', ['Arriba, lo que hay **disponible** y lo que está **en garantía** (ese dinero no se puede usar).', 'Debajo, los **pagos que vienen** y cuánto quedaría después de cada uno, al ritmo de hoy y vendiendo como el plan.', 'Cuando pagues algo pulsa [[Pagado]] y después [[Actualizar saldo]] con lo que diga el banco. El saldo no se actualiza solo.']],
        ['h', 'Lo que tienes que apuntar'],
        ['steps', ['**Ventas de cada día**: abajo, en **Apuntar ventas de un día**. Pon los importes de la caja y deja marcado que llevan IVA.', '**Gastos del mes** (alquiler, suministros…): en **Apuntar un gasto del mes**, el total del mes sin IVA.', 'Lo que no apuntes se toma del plan en el resultado estimado.']],
        ['warn', 'Las ventas todavía **no entran solas** desde Ágora. Si un día no lo apuntas, no cuenta.'],
        ['h', 'Lo que sale solo'],
        ['list', ['**Personal**: de las fichas de la pestaña Personal; si hay nóminas importadas, mandan las nóminas.', '**Mercancía**: el consumo teórico según los escandallos. Mientras falten escandallos y precios sale por debajo de lo real.', '**Compras**, **reservas** y **entradas de eventos**: de las otras pestañas.']],
        ['tip', 'En **Pendiente** puedes apuntarte cosas con fecha y marcarlas como **Hecho**.']
      ]
    },

    /* ─────────── INFLUENCERS ─────────── */
    {
      id: 'infl', g: 'influ', t: 'Influencers: enlaces y su panel', s: 'Un enlace con UTM por persona, sus visitas y el panel que ve cada influencer.', at: 'Influencers', perm: 'admin',
      lead: 'Solo los **administradores** ven esta pestaña. Sirve para saber cuánta gente trae cada persona que enseña ROCE en un vídeo, y para que ella misma lo vea.',
      parts: [
        ['h', 'Crear el enlace'],
        ['steps', ['Pulsa [[Nuevo enlace]] y escribe el **nombre** (por ejemplo Borja). El **origen** se rellena solo, en minúsculas y sin tildes (borja).', 'Se abre la ventana **Enlaces** con dos direcciones: la que se **publica** y la del **panel** de la persona.', 'Copia la primera y pásasela para el vídeo. Copia la segunda y mándasela a ella **por privado**.']],
        ['p', 'El enlace para publicar es de este estilo: roce.es/?utm_source=**borja**&utm_medium=influencer&utm_campaign=**video_diciembre**. Si hace otro vídeo, cambia solo la última parte y el origen sigue siendo el mismo.'],
        ['h', 'Qué ves'],
        ['p', 'La tabla enseña, por persona, las visitas de **hoy**, los **7** y **30 días**, el **total** y la última visita. Se cuenta una visita cada vez que alguien abre roce.es, Reservas o Eventos desde el enlace. No usa cookies ni guarda datos personales, así que cuenta también a quien rechaza las cookies.'],
        ['warn', 'Son **visitas**, no personas ni reservas: quien recarga la página suma otra, y las pruebas desde tu móvil también cuentan.'],
        ['h', 'El panel del influencer'],
        ['list', ['Quien tiene su enlace del panel ve **solo sus cifras**: hoy, 7 días, total, una gráfica de 30 días y por qué páginas entra la gente.', 'No ve nombres, emails ni reservas de nadie.', 'Si el enlace del panel se filtra, entra en **Enlaces** y pulsa [[Nueva clave]]: el anterior deja de funcionar.']],
        ['h', 'Otras cosas'],
        ['list', ['[[Desactivar]] deja de contar visitas y cierra su panel sin borrar nada; se puede volver a [[Activar]].', '[[Borrar…]] elimina el enlace y todas sus visitas, y pide confirmación.', 'Un origen que no esté dado de alta aquí se ignora: nadie puede rellenar la tabla inventando enlaces.']]
      ]
    },

    /* ─────────── EQUIPO ─────────── */
    {
      id: 'eq-perm', g: 'equipo', t: 'Dar acceso y permisos', s: 'Crear cuentas y elegir qué puede hacer cada persona.', at: 'Equipo', perm: 'admin',
      lead: 'Solo los **administradores** ven esto. Aquí decides quién entra al panel y qué puede ver y tocar.',
      parts: [
        ['img', 'equipo', 'Equipo: cada persona con su rol, sus permisos y sus botones.'],
        ['h', 'Dos tipos de persona'],
        ['words', [['Administrador', 'Lo ve y lo toca todo. También gestiona al equipo.'], ['Equipo', 'Solo lo que le marques con casillas.']]],
        ['h', 'Añadir a alguien'],
        ['img', 'equipo-anadir', 'Añadir a alguien: datos, contraseña y permisos.'],
        ['steps', ['Baja hasta **Añadir a alguien** y escribe nombre, apellidos y email.', 'Elige el **nivel** (Equipo o Administrador). Pulsa [[Generar contraseña]] o escribe una de 10 letras o más.', 'En **Qué puede hacer**, elige una **plantilla** (por ejemplo «Sala» o «Solo asistencia») y ajusta las casillas.', 'Pulsa [[Crear y dar acceso]]. **Apunta la contraseña**: solo se enseña una vez.', 'Dile que la cambie en **Mi cuenta**.']],
        ['h', 'Cambiar a alguien que ya está'],
        ['list', ['El desplegable de al lado del nombre le da un **rol** (ver el tema «Roles»).', '**Permisos** (desplegable): marca o quita casillas y guarda.', '[[Nueva contraseña]]: se la cambias si la olvidó.', '[[Cambiar nombre]]: corrige nombre o apellidos.', '[[Hacer administrador]]: le da acceso a todo. Piénsalo dos veces.', '[[Quitar]]: le quita el acceso al panel.', '**Avisos por email**: de qué avisos recibe copia.']],
        ['h', 'Lo sensible'],
        ['p', 'Algunos permisos salen **en rojo** (sueldos, contratos, toda la plantilla, cuentas de empresa, **ventas de Ágora**). Al darlos, el panel te pregunta si estás seguro. Un resumen te dice **quién ve lo sensible**.'],
        ['p', 'El permiso **Ventas (Ágora)** es aparte de los demás: da acceso a lo que se factura en el TPV (cierres de caja, propinas y márgenes). Solo lectura: no cambia nada en Ágora. Hay una plantilla **Ventas (solo ver)**.'],
        ['h', 'Sueldos y contratos: solo de su equipo'],
        ['p', 'Cuando das permiso de **Sueldos** o de **Contratos**, esa persona ve los datos **de su equipo**: los suyos y los de quienes tiene debajo en el organigrama. **Nunca** los de sus iguales ni los de sus jefes. Lo impone la propia base de datos, no solo la pantalla.'],
        ['p', 'La única forma de ver a todos es darle además **Ver a TODA la plantilla**. Eso se lo das solo a Dirección o a quien lleve el personal. El **% de personal sobre ventas** también necesita ese permiso.'],
        ['warn', 'Para que alguien vea «su equipo», tiene que estar dado de alta en **Personal → Personas** y con su **email del panel** puesto. Si no, no verá a nadie.'],
        ['warn', 'Dar permiso a alguien es darle información de verdad. Hazlo solo si lo necesita para su trabajo.'],
        ['p', 'El **historial** (desplegable) guarda quién cambió qué permiso y cuándo.'],
        ['fix', [['Alguien no ve una pestaña', 'Mira sus casillas en **Permisos**. Sin el permiso, la pestaña no sale.'], ['Se ha ido alguien del equipo', 'Pulsa [[Quitar]] en cuanto se vaya.'], ['Olvidó su contraseña', 'Pulsa [[Nueva contraseña]] en su ficha.']]]
      ]
    },
    {
      id: 'eq-roles', g: 'equipo', t: 'Roles: permisos para un grupo', s: 'Un rol es un paquete de permisos que se asigna de una vez.', at: 'Equipo → Roles', perm: 'admin',
      lead: 'Un **rol** es un paquete de permisos con nombre (por ejemplo, «Manager de Cocina»). Se lo asignas a una persona y ya está.',
      parts: [
        ['img', 'equipo-roles', 'Roles de ejemplo.'],
        ['list', ['Hay roles de ejemplo: **Manager de Cocina**, **Manager de Sala** y **Manager de Marketing**.', 'Un manager ve **solo a su equipo** en Personal (él y quienes tiene debajo en el organigrama).', 'Los managers **no se ven entre sí**.', 'Si tiene permiso de **toda la plantilla**, ve a todos.']],
        ['steps', ['Crea o elige un rol.', 'Marca sus permisos.', 'En cada persona, elige su rol. Puede tener además permisos suyos.']],
        ['tip', 'Si cambias un rol, **cambia para todos** los que lo tienen.']
      ]
    },
    {
      id: 'eq-mi', g: 'equipo', t: 'Mi cuenta: avisos y contraseña', s: 'Cambiar tu contraseña y elegir los emails que recibes.', at: 'Equipo / Mi cuenta',
      lead: 'Tu cuenta personal. Todo el mundo puede entrar aquí.',
      parts: [
        ['steps', ['Pulsa **Mi cuenta** (o **Equipo**, si eres administrador).', 'En **Mi contraseña**, escribe la nueva dos veces y guarda.', 'En **Mis avisos por email** marca de qué quieres enterarte (por ejemplo, nuevas reservas).']],
        ['tip', 'Usa una contraseña larga que no uses en otros sitios.'],
        ['red', 'Nunca compartas tu contraseña. Si alguien la necesita, que pida su propia cuenta.']
      ]
    },

    /* ─────────── AYUDA ─────────── */
    {
      id: 'ayuda', g: 'ayuda', t: 'Si algo va mal', s: 'Los fallos más comunes y qué hacer.', at: 'Todo el panel',
      lead: 'Antes de llamar a nadie, mira esta lista. Casi todo se arregla con uno de estos pasos.',
      parts: [
        ['fix', [
          ['La pantalla se ha quedado en blanco o en «Cargando»', 'Recarga la página (deslizar hacia abajo en el móvil, o la tecla F5). Si sigue, sal y vuelve a entrar.'],
          ['No me sale una pestaña', 'No tienes permiso. Pídeselo a un administrador.'],
          ['Pulso un botón y no pasa nada', 'Espera unos segundos: puede estar guardando. Si sale un mensaje rojo arriba, léelo; suele decir qué falta.'],
          ['Pone «Sin conexión»', 'Se ha ido internet. Espera: vuelve solo.'],
          ['Lo que veo está desactualizado', 'Mira que ponga **En vivo**. Si no, recarga la página.'],
          ['Me he equivocado y he guardado algo', 'No te asustes. Casi todo se puede corregir. Lo que **no** se puede deshacer te lo avisa el panel antes (devoluciones, borrados). Si dudas, pregunta a un administrador.'],
          ['No sé qué hace un botón', 'No lo pulses. Busca el tema aquí, o pregunta.']
        ]],
        ['tip', 'Cuando pidas ayuda, di **en qué pestaña estabas** y **qué estabas haciendo**. Si puedes, manda una captura (pero no de sueldos).'],
        ['p', 'Si vas a avisar de un fallo, lo mejor es escribir a quien administra el panel con esa información.']
      ]
    }
  ]
};
