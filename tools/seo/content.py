"""Textos de las páginas (ES y EN). Solo hechos comprobados en el proyecto o facilitados por ROCE.
Cada página: slug, tema (day = blanco, night = negro), título, descripción, H1, entradilla y bloques.
Bloques: ('h2', texto) · ('p', html) · ('list', [html]) · ('faq', [(pregunta, respuesta)]) · ('cta', [(texto, url)])
         ('hours',) · ('address',) · ('photo', clave) · ('events',) · ('highlights', clave) · ('map',)"""

SLUGS = {
    'home': ('', 'en/'),
    'brunch': ('brunch-valencia/', 'en/brunch-valencia/'),
    'restaurant': ('restaurante-valencia/', 'en/restaurant-valencia/'),
    'cocktails': ('cocteleria-valencia/', 'en/cocktail-bar-valencia/'),
    'events': ('eventos-privados-valencia/', 'en/private-events-valencia/'),
    'menu': ('carta/', 'en/menu/'),
    'menu_brunch': ('carta/brunch/', 'en/menu/brunch/'),
    'menu_restaurant': ('carta/restaurante/', 'en/menu/restaurant/'),
    'menu_cocktails': ('carta/cocteles/', 'en/menu/cocktails/'),
    'contact': ('contacto/', 'en/contact/'),
    'about': ('sobre-roce/', 'en/about/'),
    'faq': ('preguntas-frecuentes/', 'en/faq/'),
}

NAV = {
    'es': [('brunch', 'Brunch'), ('restaurant', 'Restaurante'), ('cocktails', 'Cócteles y DJ'), ('events', 'Grupos y eventos'), ('menu', 'Carta'), ('contact', 'Contacto')],
    'en': [('brunch', 'Brunch'), ('restaurant', 'Restaurant'), ('cocktails', 'Cocktails & DJ'), ('events', 'Groups & events'), ('menu', 'Menu'), ('contact', 'Contact')],
}

PAGES = {}


def page(key, lang, theme, title, desc, h1, lead, blocks, kind='WebPage', event=''):
    PAGES[(key, lang)] = dict(key=key, lang=lang, theme=theme, title=title, desc=desc, h1=h1, lead=lead, blocks=blocks, kind=kind, event=event)


# ── Brunch, desayunos y bakery ──
page('brunch', 'es', 'day',
     'Brunch en Valencia, Gran Vía | Desayunos, bakery y café · ROCE',
     'Brunch, desayunos, bakery y café en ROCE, Gran Vía Marqués del Túria 16, cerca de Ruzafa. Todos los días de 9:00 a 20:00, sin reserva. Carta y precios.',
     'Brunch en Valencia, en plena Gran Vía',
     'La planta baja de ROCE es Coffee, Bakery & Kitchen: desayunos, brunch, bollería y café en Gran Vía Marqués del Túria 16, en L’Eixample y a un paso de Ruzafa. Abre todos los días de 9:00 a 20:00 y no hace falta reservar.',
     [('cta', [('Ver la carta de brunch y precios', 'menu_brunch'), ('Cómo llegar', 'contact')]),
      ('h2', 'Qué se toma'),
      ('highlights', 'brunch'),
      ('p', 'Tostadas sobre pan de masa madre, sándwiches, açaí y yogur, bowls, cafés, matcha, smoothies, zumos naturales y piezas de boulangerie y pastelería.'),
      ('h2', 'Horario y cómo funciona'),
      ('list', ['Todos los días, de 9:00 a 20:00.', 'Sin reserva: llegas y te sientas.', 'Puedes pedir desde <a href="https://app.roce.es">app.roce.es</a>, en la mesa o para recoger.',
                'En la app, la cocina de brunch se puede pedir hasta las 12:30; café, bebidas y bakery, durante todo el horario.']),
      ('h2', 'Preguntas rápidas'),
      ('faq', [('¿Dónde desayunar cerca de Ruzafa?', 'En ROCE, Gran Vía Marqués del Túria 16 (L’Eixample), junto a Ruzafa. Desayunos y café desde las 9:00, todos los días.'),
               ('¿Hay que reservar para el brunch?', 'No. La planta baja funciona sin reserva.'),
               ('¿Hay opciones vegetarianas y veganas?', 'Sí: la carta marca los platos vegetarianos y veganos, y la app permite filtrar por dieta y alérgenos. Si tienes una alergia, díselo siempre al equipo.')])],
     event='view_brunch_menu')

page('brunch', 'en', 'day',
     'Brunch in Valencia, Gran Vía | Breakfast, bakery & coffee · ROCE',
     'Brunch, breakfast, bakery and coffee at ROCE, Gran Vía Marqués del Túria 16, near Ruzafa. Every day 9:00–20:00, no booking needed. Menu and prices.',
     'Brunch in Valencia, right on Gran Vía',
     'ROCE’s ground floor is Coffee, Bakery & Kitchen: breakfast, brunch, pastries and coffee at Gran Vía Marqués del Túria 16, in L’Eixample, a short walk from Ruzafa. Open every day from 9:00 to 20:00, no booking needed.',
     [('cta', [('Brunch menu and prices', 'menu_brunch'), ('Get directions', 'contact')]),
      ('h2', 'What’s on'),
      ('highlights', 'brunch'),
      ('p', 'Sourdough toasts, sandwiches, açaí and yogurt, bowls, coffee, matcha, smoothies, fresh juices and boulangerie and pastry.'),
      ('h2', 'Hours and how it works'),
      ('list', ['Every day, 9:00 to 20:00.', 'No booking: walk in and sit down.', 'Order from <a href="https://app.roce.es">app.roce.es</a>, at your table or for pickup.',
                'In the app, brunch dishes can be ordered until 12:30; coffee, drinks and bakery all day.']),
      ('h2', 'Quick answers'),
      ('faq', [('Where to have breakfast near Ruzafa?', 'At ROCE, Gran Vía Marqués del Túria 16 (L’Eixample), next to Ruzafa. Breakfast and coffee from 9:00, every day.'),
               ('Do I need to book for brunch?', 'No. The ground floor does not take bookings.'),
               ('Are there vegetarian and vegan options?', 'Yes: the menu marks vegetarian and vegan dishes and the app filters by diet and allergens. Always tell the team about any allergy.')])],
     event='view_brunch_menu')

# ── Restaurante ──
page('restaurant', 'es', 'night',
     'Restaurante en Valencia, Gran Vía | Comidas y cenas · ROCE',
     'Restaurante en Gran Vía Marqués del Túria, Valencia: cocina a la brasa y platos para compartir en un espacio de diseño. Comidas a diario y cenas de miércoles a sábado.',
     'Restaurante en Valencia: comer y cenar en ROCE',
     'En la primera planta, Restaurant & Cocktails: croquetas, platos para compartir, pescados y carnes a la brasa en un espacio de hormigón visto, acero, madera y neón rojo, en Gran Vía Marqués del Túria 16.',
     [('cta', [('Reservar mesa', 'book'), ('Ver la carta y precios', 'menu_restaurant')]),
      ('photo', 'fiesta'),
      ('h2', 'La cocina'),
      ('highlights', 'restaurant'),
      ('p', 'La carta se organiza en starters, platos para comer con las manos, veggies, del mar, brasa y guarniciones. Los precios, plato a plato, están en la <a href="{menu_restaurant}">carta del restaurante</a>.'),
      ('h2', 'Horarios'),
      ('list', ['Comidas: todos los días, con reserva de 13:00 a 15:30.', 'Cenas: de miércoles a sábado, con reserva de 20:00 a 22:30. Abierto hasta las 02:00.', 'Desde las 20:00, solo mayores de 18 años.',
                'En festivos y fechas señaladas el horario puede cambiar: lo verás al reservar.']),
      ('h2', 'Reservas'),
      ('p', 'Reserva en la web hasta 8 personas. En algunas zonas y horarios pedimos una tarjeta como garantía; las condiciones aparecen antes de confirmar. Para más de 8, mira <a href="{events}">grupos y eventos</a>.'),
      ('h2', 'Preguntas rápidas'),
      ('faq', [('¿Dónde comer en Valencia en un sitio de diseño?', 'ROCE es un restaurante de dos plantas con arquitectura brutalista contemporánea, en Gran Vía Marqués del Túria 16.'),
               ('¿Dónde cenar un sábado en Valencia y quedarse de copas?', 'En ROCE: se cena en Restaurant & Cocktails y la noche sigue con cócteles y música hasta las 02:00.'),
               ('¿Se puede ir a cenar en pareja?', 'Sí. Al reservar indica que sois dos y, si es una ocasión especial, cuéntalo en las notas.')])])

page('restaurant', 'en', 'night',
     'Restaurant in Valencia, Gran Vía | Lunch & dinner · ROCE',
     'Restaurant on Gran Vía Marqués del Túria, Valencia: grill cooking and sharing plates in a design space. Lunch every day, dinner Wednesday to Saturday.',
     'Restaurant in Valencia: lunch and dinner at ROCE',
     'Restaurant & Cocktails is on the first floor: croquettes, sharing plates, fish and meat from the grill in a space of exposed concrete, steel, wood and red neon, at Gran Vía Marqués del Túria 16.',
     [('cta', [('Book a table', 'book'), ('Menu and prices', 'menu_restaurant')]),
      ('photo', 'fiesta'),
      ('h2', 'The food'),
      ('highlights', 'restaurant'),
      ('p', 'The menu has starters, hands-on dishes, veggies, from the sea, grill and sides. Prices, dish by dish, are on the <a href="{menu_restaurant}">restaurant menu</a>.'),
      ('h2', 'Hours'),
      ('list', ['Lunch: every day, book from 13:00 to 15:30.', 'Dinner: Wednesday to Saturday, book from 20:00 to 22:30. Open until 02:00.', 'From 20:00, over-18s only.', 'Hours may change on holidays: you’ll see it when booking.']),
      ('h2', 'Bookings'),
      ('p', 'Book online for up to 8 people. For some areas and times we ask for a card as a guarantee; terms are shown before you confirm. For more than 8, see <a href="{events}">groups and events</a>.'),
      ('h2', 'Quick answers'),
      ('faq', [('Where to eat in Valencia in a design space?', 'ROCE is a two-floor restaurant with contemporary brutalist architecture at Gran Vía Marqués del Túria 16.'),
               ('Where to have dinner and stay for drinks in Valencia?', 'At ROCE: dinner at Restaurant & Cocktails, then cocktails and music until 02:00.')])])

# ── Coctelería, música y DJ ──
page('cocktails', 'es', 'night',
     'Coctelería y restaurante con DJ en Valencia | ROCE Gran Vía',
     'Cócteles de autor y clásicos, cenas con música y sesiones de DJ en ROCE, Gran Vía Marqués del Túria, Valencia. De miércoles a sábado hasta las 02:00.',
     'Coctelería y cenas con DJ en Valencia',
     'De miércoles a sábado ROCE se cena, se brinda y se alarga: cócteles de autor y clásicos, música y sesiones de DJ, con la cabina integrada en la arquitectura, hasta las 02:00. Gran Vía Marqués del Túria 16.',
     [('cta', [('Reservar mesa', 'book'), ('Carta de cócteles', 'menu_cocktails')]),
      ('photo', 'coctel'),
      ('h2', 'La barra'),
      ('highlights', 'cocktails'),
      ('p', 'Spritz, clásicos, cócteles de autor y opciones sin alcohol, además de vinos, destilados y cervezas. <a href="{menu_cocktails}">Ver precios</a>.'),
      ('events',),
      ('h2', 'Preguntas rápidas'),
      ('faq', [('¿Qué restaurantes combinan gastronomía y música en Valencia?', 'ROCE es uno de ellos: cena a la mesa y sesiones de DJ en el mismo espacio, de miércoles a sábado.'),
               ('¿Puedo ir solo a tomar un cóctel?', 'La noche es para cenar y tomar copas. Para saber si hay sitio en barra un día concreto, escríbenos por WhatsApp.'),
               ('¿Hay edad mínima?', 'Sí: desde las 20:00 es solo para mayores de 18 años.')])],
     event='view_cocktail_menu')

page('cocktails', 'en', 'night',
     'Cocktail bar & restaurant with DJ in Valencia | ROCE Gran Vía',
     'Signature and classic cocktails, dinner with music and DJ sessions at ROCE, Gran Vía Marqués del Túria, Valencia. Wednesday to Saturday until 02:00.',
     'Cocktails and dinner with DJ in Valencia',
     'From Wednesday to Saturday ROCE is for dinner, drinks and staying on: signature and classic cocktails, music and DJ sessions, with the booth built into the architecture, until 02:00. Gran Vía Marqués del Túria 16.',
     [('cta', [('Book a table', 'book'), ('Cocktail menu', 'menu_cocktails')]),
      ('photo', 'coctel'),
      ('h2', 'The bar'),
      ('highlights', 'cocktails'),
      ('p', 'Spritz, classics, signature cocktails and alcohol-free options, plus wine, spirits and beer. <a href="{menu_cocktails}">See prices</a>.'),
      ('events',),
      ('h2', 'Quick answers'),
      ('faq', [('Which restaurants in Valencia have a DJ?', 'ROCE is one: table dinner and DJ sessions in the same space, Wednesday to Saturday.'),
               ('Is there a minimum age?', 'Yes: from 20:00 it is over-18s only.')])],
     event='view_cocktail_menu')

# ── Grupos y eventos ──
page('events', 'es', 'night',
     'Cenas de grupo, cumpleaños y eventos privados en Valencia | ROCE',
     'Organiza en ROCE cumpleaños, cenas de grupo y de empresa o un evento privado en Gran Vía, Valencia. Espacio de 580 m² en dos plantas. Consulta por WhatsApp.',
     'Grupos, cumpleaños y eventos privados en Valencia',
     'ROCE son unos 580 m² en dos plantas en Gran Vía Marqués del Túria 16: restaurante, coctelería y cabina de DJ para cenas de grupo, cumpleaños, cenas de empresa y celebraciones privadas.',
     [('cta', [('Pedir condiciones por WhatsApp', 'wa'), ('Escribir un correo', 'mail')]),
      ('photo', 'fiesta'),
      ('h2', 'Cómo organizarlo'),
      ('list', ['Hasta 8 personas: <a href="{book}">reserva en la web</a>.', 'Más de 8: escríbenos con la fecha, cuántos sois y qué celebráis.',
                'El espacio privado tiene un consumo mínimo por persona. Aforo, horario y condiciones se confirman caso por caso.']),
      ('p', 'En la <a href="{menu_restaurant}">carta</a> están el menú de celebración y el menú cerrado.'),
      ('h2', 'Preguntas rápidas'),
      ('faq', [('¿Dónde celebrar un cumpleaños en Valencia?', 'En ROCE puedes cenar y seguir la fiesta en el mismo sitio. Cuéntanos fecha y número de personas y te decimos las opciones.'),
               ('¿Se puede alquilar el espacio entero o una planta?', 'Se estudia cada caso. Escríbenos por WhatsApp o a reservas@roce.es.')])],
     event='view_event')

page('events', 'en', 'night',
     'Group dinners, birthdays & private events in Valencia | ROCE',
     'Birthdays, group and company dinners or a private event at ROCE, Gran Vía, Valencia. About 580 m² on two floors. Ask us on WhatsApp.',
     'Groups, birthdays and private events in Valencia',
     'ROCE is around 580 m² on two floors at Gran Vía Marqués del Túria 16: restaurant, cocktail bar and DJ booth for group dinners, birthdays, company dinners and private parties.',
     [('cta', [('Ask on WhatsApp', 'wa'), ('Send an email', 'mail')]),
      ('photo', 'fiesta'),
      ('h2', 'How to organise it'),
      ('list', ['Up to 8 people: <a href="{book}">book online</a>.', 'More than 8: tell us the date, how many and what you’re celebrating.',
                'The private space has a minimum spend per person. Capacity, timing and terms are confirmed case by case.']),
      ('h2', 'Quick answers'),
      ('faq', [('Where to celebrate a birthday in Valencia?', 'At ROCE you can have dinner and keep the party going in the same place. Tell us the date and group size.')])],
     event='view_event')

# ── Contacto ──
page('contact', 'es', 'day',
     'Cómo llegar a ROCE | Gran Vía Marqués del Túria 16, Valencia',
     'Dirección, horarios, teléfono y mapa de ROCE: Gran Vía Marqués del Túria 16, 46005 Valencia, L’Eixample, cerca de Ruzafa.',
     'Dónde está ROCE y cómo reservar',
     'ROCE está en Gran Vía Marqués del Túria 16, 46005 Valencia, en L’Eixample, cerca de Ruzafa.',
     [('address',),
      ('cta', [('Abrir en Google Maps', 'maps'), ('Cómo llegar', 'directions'), ('Reservar mesa', 'book')]),
      ('map',),
      ('h2', 'Horarios'), ('hours',),
      ('h2', '¿Ya has venido?'),
      ('p', 'Cuéntalo en Google: <a href="{resena}">roce.es/resena</a>.')], kind='ContactPage')

page('contact', 'en', 'day',
     'How to find ROCE | Gran Vía Marqués del Túria 16, Valencia',
     'Address, opening hours, phone and map of ROCE: Gran Vía Marqués del Túria 16, 46005 Valencia, L’Eixample, near Ruzafa.',
     'Where ROCE is and how to book',
     'ROCE is at Gran Vía Marqués del Túria 16, 46005 Valencia, in L’Eixample, near Ruzafa.',
     [('address',),
      ('cta', [('Open in Google Maps', 'maps'), ('Get directions', 'directions'), ('Book a table', 'book')]),
      ('map',),
      ('h2', 'Opening hours'), ('hours',),
      ('h2', 'Been already?'),
      ('p', 'Tell Google about it: <a href="{resena}">roce.es/resena</a>.')], kind='ContactPage')

# ── Sobre ROCE ──
page('about', 'es', 'night',
     'Sobre ROCE | Restaurante, brunch y cócteles en un espacio de diseño',
     'Qué es ROCE: dos plantas y unos 580 m² en Gran Vía, Valencia, con brunch y bakery de día y restaurante, cócteles y DJ de noche.',
     'ROCE: del primer café al último cóctel',
     'ROCE reúne gastronomía, música y coctelería en Gran Vía Marqués del Túria, Valencia. Dos plantas y distintos momentos del día: el primer café y el brunch, la comida, la cena, los cócteles y las sesiones de DJ.',
     [('photo', 'fiesta'),
      ('h2', 'Dos plantas'),
      ('list', ['<b>Planta baja</b> · <a href="{brunch}">Coffee, Bakery & Kitchen</a>: desayunos, brunch, bakery y café, todos los días.',
                '<b>Primera planta</b> · <a href="{restaurant}">Restaurant & Cocktails</a>: comidas, cenas, <a href="{cocktails}">cócteles y DJ</a> y <a href="{events}">celebraciones</a>.']),
      ('h2', 'El espacio'),
      ('p', 'Arquitectura brutalista contemporánea: hormigón visto, acero inoxidable, madera, luz ambiental, neones rojos y una cabina de DJ integrada en la propia arquitectura.'),
      ('cta', [('Reservar mesa', 'book'), ('Cómo llegar', 'contact')])], kind='AboutPage')

page('about', 'en', 'night',
     'About ROCE | Restaurant, brunch & cocktails in a design space',
     'What ROCE is: two floors and about 580 m² on Gran Vía, Valencia, with brunch and bakery by day and restaurant, cocktails and DJ by night.',
     'ROCE: from the first coffee to the last cocktail',
     'ROCE brings together food, music and cocktails on Gran Vía Marqués del Túria, Valencia. Two floors and different moments of the day: the first coffee and brunch, lunch, dinner, cocktails and DJ sessions.',
     [('photo', 'fiesta'),
      ('h2', 'Two floors'),
      ('list', ['<b>Ground floor</b> · <a href="{brunch}">Coffee, Bakery & Kitchen</a>: breakfast, brunch, bakery and coffee, every day.',
                '<b>First floor</b> · <a href="{restaurant}">Restaurant & Cocktails</a>: lunch, dinner, <a href="{cocktails}">cocktails and DJ</a> and <a href="{events}">celebrations</a>.']),
      ('h2', 'The space'),
      ('p', 'Contemporary brutalist architecture: exposed concrete, stainless steel, wood, ambient light, red neon and a DJ booth built into the architecture itself.'),
      ('cta', [('Book a table', 'book'), ('Get directions', 'contact')])], kind='AboutPage')

# ── Preguntas frecuentes ──
page('faq', 'es', 'day',
     'Preguntas frecuentes | ROCE Valencia',
     'Horarios, reservas, grupos, edad mínima, alérgenos, precios y cómo llegar a ROCE, Gran Vía Marqués del Túria 16, Valencia.',
     'Preguntas frecuentes',
     'Lo práctico sobre ROCE, en una página.',
     [('faq', [('¿Qué es ROCE?', 'Un espacio de dos plantas en Gran Vía Marqués del Túria 16, Valencia, con brunch, bakery y café de día y restaurante, coctelería y DJ de noche.'),
               ('¿Qué horario tiene?', 'Brunch y café: todos los días de 9:00 a 20:00. Comidas del restaurante: todos los días, con reserva de 13:00 a 15:30. Cenas: de miércoles a sábado, de 20:00 a 02:00.'),
               ('¿Cómo reservo?', 'En <a href="{book}">roce.es/reservas</a> hasta 8 personas. Para grupos mayores, por WhatsApp al 614 07 31 63 o en reservas@roce.es. El brunch no necesita reserva.'),
               ('¿Cuánto cuesta comer en ROCE?', 'Cada precio está en la <a href="{menu}">carta</a>: brunch, restaurante, cócteles, vinos y copas.'),
               ('¿Hay que ser mayor de edad?', 'Para las cenas y la noche (desde las 20:00), sí: mayores de 18.'),
               ('¿Tenéis información de alérgenos?', 'La carta indica alérgenos por plato cuando están registrados. Avisa siempre al equipo de cualquier alergia o intolerancia.'),
               ('¿Se puede organizar un evento privado?', 'Sí. Mira <a href="{events}">grupos y eventos</a>.'),
               ('¿Dónde estáis?', 'Gran Vía Marqués del Túria 16, 46005 Valencia. <a href="{contact}">Cómo llegar</a>.')])], kind='FAQPage')

page('faq', 'en', 'day',
     'FAQ | ROCE Valencia',
     'Opening hours, bookings, groups, minimum age, allergens, prices and directions for ROCE, Gran Vía Marqués del Túria 16, Valencia.',
     'Frequently asked questions',
     'The practical side of ROCE, on one page.',
     [('faq', [('What is ROCE?', 'A two-floor space at Gran Vía Marqués del Túria 16, Valencia, with brunch, bakery and coffee by day and restaurant, cocktails and DJ by night.'),
               ('What are the opening hours?', 'Brunch and coffee: every day 9:00–20:00. Restaurant lunch: every day, book 13:00–15:30. Dinner: Wednesday to Saturday, 20:00–02:00.'),
               ('How do I book?', 'At <a href="{book}">roce.es/reservas</a> for up to 8 people. Larger groups: WhatsApp +34 614 07 31 63 or reservas@roce.es. Brunch needs no booking.'),
               ('How much does it cost?', 'Every price is on the <a href="{menu}">menu</a>: brunch, restaurant, cocktails, wine and spirits.'),
               ('Is there a minimum age?', 'For dinner and the night (from 20:00), yes: over 18.'),
               ('Do you have allergen information?', 'The menu lists allergens per dish where recorded. Always tell the team about any allergy or intolerance.'),
               ('Where are you?', 'Gran Vía Marqués del Túria 16, 46005 Valencia. <a href="{contact}">Directions</a>.')])], kind='FAQPage')

# ── Inicio en inglés (la portada en español es la de siempre) ──
page('home', 'en', 'night',
     'ROCE | Restaurant, Brunch & Cocktails in Valencia',
     'ROCE on Gran Vía, Valencia: brunch, breakfast, restaurant, dinner with DJ and cocktails in a two-floor design space.',
     'ROCE — Restaurant, brunch and cocktails in Valencia',
     'ROCE brings together food, music and cocktails at Gran Vía Marqués del Túria 16. Two floors and different moments of the day, from the first coffee and brunch to dinner, cocktails and DJ sessions.',
     [('cta', [('Book a table', 'book'), ('Menu', 'menu')]),
      ('photo', 'fiesta'),
      ('list', ['<a href="{brunch}"><b>Brunch, breakfast & coffee</b></a> · every day 9:00–20:00', '<a href="{restaurant}"><b>Restaurant</b></a> · lunch every day, dinner Wed–Sat',
                '<a href="{cocktails}"><b>Cocktails & DJ</b></a> · Wed–Sat until 02:00', '<a href="{events}"><b>Groups & private events</b></a>']),
      ('h2', 'Find us'), ('address',)])

# ── Cartas (el listado de platos se genera desde la fuente) ──
for _lang, _rows in {
    'es': [('menu', 'night', 'Carta de ROCE Valencia: brunch, restaurante y cócteles', 'Cartas de ROCE en Gran Vía, Valencia: brunch y bakery, restaurante y cócteles, con precios y alérgenos.', 'La carta de ROCE', 'Tres cartas, según el momento.', ''),
           ('menu_brunch', 'day', 'Carta de brunch y desayunos con precios | ROCE Valencia', 'Carta de brunch de ROCE: tostadas, sándwiches, açaí, bakery, café, matcha, zumos y bebidas con precios y alérgenos.', 'Carta de brunch, desayunos y bakery', 'Coffee, Bakery & Kitchen · planta baja · todos los días de 9:00 a 20:00.', 'view_brunch_menu'),
           ('menu_restaurant', 'night', 'Carta del restaurante con precios | ROCE Valencia', 'Carta del restaurante ROCE: starters, del mar, brasa, veggies, postres y menús, con precios y alérgenos.', 'Carta del restaurante', 'Restaurant & Cocktails · primera planta.', 'view_restaurant_menu'),
           ('menu_cocktails', 'night', 'Carta de cócteles, vinos y copas | ROCE Valencia', 'Cócteles clásicos y de autor, vinos, destilados y cervezas de ROCE en Gran Vía, Valencia, con precios.', 'Carta de cócteles, vinos y copas', 'Restaurant & Cocktails · alcohol solo para mayores de 18 años.', 'view_cocktail_menu')],
    'en': [('menu', 'night', 'ROCE Valencia menu: brunch, restaurant and cocktails', 'ROCE menus on Gran Vía, Valencia: brunch and bakery, restaurant and cocktails, with prices and allergens.', 'The ROCE menu', 'Three menus, depending on the moment.', ''),
           ('menu_brunch', 'day', 'Brunch and breakfast menu with prices | ROCE Valencia', 'ROCE brunch menu: toasts, sandwiches, açaí, bakery, coffee, matcha, juices and drinks with prices and allergens.', 'Brunch, breakfast and bakery menu', 'Coffee, Bakery & Kitchen · ground floor · every day 9:00–20:00.', 'view_brunch_menu'),
           ('menu_restaurant', 'night', 'Restaurant menu with prices | ROCE Valencia', 'ROCE restaurant menu: starters, from the sea, grill, veggies, desserts and set menus, with prices and allergens.', 'Restaurant menu', 'Restaurant & Cocktails · first floor.', 'view_restaurant_menu'),
           ('menu_cocktails', 'night', 'Cocktail, wine and spirits menu | ROCE Valencia', 'Classic and signature cocktails, wine, spirits and beer at ROCE on Gran Vía, Valencia, with prices.', 'Cocktail, wine and spirits menu', 'Restaurant & Cocktails · alcohol for over-18s only.', 'view_cocktail_menu')],
}.items():
    for key, theme, title, desc, h1, lead, ev in _rows:
        page(key, _lang, theme, title, desc, h1, lead, [('carta', key)], kind='WebPage', event=ev)
