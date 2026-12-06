# Cambios

Todos los cambios importantes de Nyxtra se anotan aquí.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y las versiones
siguen [Versionado Semántico](https://semver.org/lang/es/).

## [Sin publicar]

## [1.5.0] - 2026-12-06

### Añadido

- Cuatro modos para mostrar la letra, que se sortean con cada canción (o se dejan fijos en Ajustes):
  - **Constelación**, el de siempre.
  - **Vuelo:** los versos llegan desde el fondo con estela de movimiento, crecen de 1 a 10 y siguen
    de largo hacia la cámara al cambiar de verso, sobre un campo de estrellas en velocidad de
    curvatura que acelera con la música.
  - **Palabra:** una sola palabra enorme cada vez, en mayúsculas y con efecto de tinta. Golpe de
    cámara y separación de color en cada golpe, tinta que se gasta más cuanto más fuerte suena,
    salpicaduras al llegar, giro leve, palabras clave en el color del fondo y el verso entero como
    eco tenue detrás.
  - **Búsqueda:** cada verso tiene su página (periódico, libro, revista, cuaderno escrito a mano,
    máquina de escribir, pantalla de ordenador o collage) hecha con palabras de la canción. La
    cámara va encontrando cada palabra cuando se canta: ya está impresa en negrilla, marcada con
    resaltador o en color, con desenfoque radial alrededor. El texto se dibuja nítido de cerca.
- Tipografías incluidas en la app para los modos Vuelo y Palabra: Permanent Marker e Inter Tight
  (se elige una o se sortea por canción).
- En Ajustes: modo, trazo de la constelación, tipografía y tipo de página. Todo aleatorio por
  defecto, con la opción de dejar cada cosa fija.

## [1.4.0] - 2026-12-06

### Añadido

- Bajo la barra de la canción se ve el tiempo que va y el que falta.

### Corregido

- El modo ambiente tardaba unos 3 s en aparecer y daba un tirón al hacerlo: la ventana oculta
  esperaba un fotograma que nunca llegaba (una ventana oculta no anima). Ahora aparece al momento.
- La animación se veía pixelada en monitores grandes, con escalado de Windows (125–150 %) o
  cuando bajaba la calidad automática. Ahora la resolución es variable: sigue la densidad real de
  la pantalla en la que está la ventana, sin topes fijos, y se reajusta sola al moverla a otro
  monitor o cambiar el escalado. La calidad baja ya no reduce la resolución, solo quita efectos, y
  los brillos y el fondo se generan a más resolución.
- Menos tirones sueltos durante la animación: los puntos de cada trazo se reutilizan entre
  fotogramas en vez de crear cientos de objetos nuevos que el motor web tenía que ir limpiando.

### Cambiado

- Trazos un poco más gruesos en todos los estilos, y la hora y la fecha en negrita.
- La letra en lista ocupa una franja más pequeña, centrada en la parte de abajo (verso anterior,
  actual y siguiente) y con el texto centrado. La constelación recupera el espacio del centro.

## [1.3.0] - 2026-12-06

### Añadido

- Letra en lista en la mitad inferior de la pantalla, al estilo de Spotify: sin fondo, el verso
  actual en blanco y los ya cantados y los siguientes desvanecidos, desplazándose solos. Los versos
  largos se hacen más pequeños para que quepan. La constelación pasa a la mitad superior. Se puede
  desactivar en Ajustes → Letra.
- Constelaciones "de verdad": en algunas estrofas las estrellas se reparten por el cielo, el trazo
  puede volver atrás y cruzarse, y al terminar el verso aparecen uniones extra que cierran la
  figura.
- Estilo **pulso**, como un electrocardiograma: línea base plana y cada palabra es un latido, con
  la estrella en la punta del pico; al llegar la palabra el pico late más alto. El eje horizontal
  es el tiempo: las palabras rápidas salen con los picos pegados y las pausas como tramos planos.
- Tres estilos de trazo nuevos (nueve en total con el pulso) sobre un zigzag de ángulos rectos con un rombo en
  cada palabra, para que cada salto se vea. El efecto solo aparece en el tramo que acaba de llegar
  a la palabra y luego se calma: **eléctrica** (cae un rayo que chisporrotea y lanza ramitas),
  **cuerda** (el tramo se pulsa como una cuerda de guitarra y vibra suavemente hasta quedar recto) y **señal**
  (una onda de osciloscopio recorre el tramo, más alta con más volumen).
- Las estrellas ya cantadas titilan cada una a su ritmo, con un destello pequeño en cruz, sin
  competir con la estrella principal.
- En cada golpe de la música los bordes de la pantalla se iluminan de forma suave y difusa con el
  color que tiene el fondo en cada esquina y lado.

### Corregido

- Casi todas las canciones salían con un único estilo de trazo: las estrofas solo se separaban con
  líneas vacías, que las letras de LRCLIB y NetEase casi nunca traen. Ahora el trazo cambia cada
  pocos versos y al entrar en el estribillo, que siempre vuelve con el mismo estilo.
- Lectura de letras más robusta, revisada sobre ~370 letras reales de LRCLIB: las líneas sin
  marca de tiempo se unen al verso anterior en vez de perderse, se aplica la etiqueta `[offset:]`,
  se aceptan varias marcas por verso y saltos de línea de Windows.
- Las letras con tiempo por palabra que contienen palabras como "no", "true" o números ya no pierden
  los tiempos de toda la canción.
- El `.deb` declaraba dos veces la librería de la bandeja del sistema.

## [1.2.2] - 2026-12-05

### Cambiado

- Nuevo icono: la constelación sobre una nebulosa morada. En los tamaños pequeños (bandeja,
  barra de tareas) se realza para que la constelación se siga viendo.

## [1.2.1] - 2026-12-05

### Corregido

- La 1.2.0 no llegó a publicar instaladores: faltaba la librería de la bandeja del sistema para
  generar el `.deb` en GitHub Actions. Esta versión trae lo mismo que la 1.2.0.

## [1.2.0] - 2026-12-05

### Añadido

- Icono en la bandeja del sistema (Windows y Linux) mientras Nyxtra está en segundo plano. Clic
  izquierdo abre los ajustes; el menú permite ver el modo ambiente al momento, pausarlo o
  reanudarlo, y cerrar Nyxtra.

### Corregido

- La calidad automática bajaba a calidad baja por los tirones normales de los primeros segundos al
  abrirse el modo ambiente, aunque luego fuera a 60 fps. Ahora ignora los primeros 6 s y, si en
  calidad baja va sobrado, vuelve a probar la calidad alta.

## [1.1.0] - 2026-12-05

### Añadido

- Modo instrumental: en canciones sin letra, y en las pausas largas entre versos (intros, solos,
  finales), la constelación la escribe la música. Cada golpe añade una estrella y el trazo avanza
  hasta ella; al completarse, se desvanece y empieza otra con el siguiente estilo.

### Corregido

- Ya no aparece un instante una ventana negra con un recuadro blanco antes del modo ambiente: la
  ventana se crea oculta y se muestra cuando ya está dibujada.
- Windows: si el sistema falla al informar de la canción durante un momento, la constelación ya no
  se reinicia (desaparecían el título y el ecualizador).
- Windows: la interfaz iba muy lenta porque la portada (una imagen de cientos de KB) se reenviaba
  a la ventana 2,5 veces por segundo. Ahora se envía una sola vez por canción.
- Windows: si la app publica la portada un poco después de empezar la canción, ahora también se
  muestra.

### Cambiado

- El lienzo limita su resolución en pantallas grandes o con escalado alto.
- Calidad automática: si el equipo no llega a ~40 fps, se reduce la resolución y se quitan los
  efectos más caros (aura, motas, vibración de las líneas y animación del fondo).

## [1.0.1] - 2026-12-05

### Corregido

- Windows: la vista previa del modo ambiente (botón de la luna) congelaba la aplicación y dejaba
  una ventana a pantalla completa imposible de cerrar.
- El modo ambiente se cierra con cualquier actividad del ratón o el teclado aunque la ventana no
  responda, y la vista previa se cierra sola como máximo a los 2 minutos.
- Alt+F4 en el modo ambiente pasa por el cierre normal (bloquea la sesión si se abrió por
  inactividad).

### Añadido

- Registro de errores en `nyxtra.log` para poder diagnosticar fallos, sobre todo en Windows.

## [1.0.0] - 2026-12-05

Primera versión.

### Añadido

- Modo ambiente a pantalla completa que aparece tras unos segundos de inactividad si hay
  música sonando, y bloquea la sesión al volver.
- Letra sincronizada dibujada como una constelación: cada palabra es una estrella que aparece
  cuando se canta, con cinco estilos de trazo que cambian por estrofa.
- Letras desde LRCLIB (con tiempo por palabra cuando existe) y NetEase como respaldo.
- Coros entre paréntesis con su propio estilo (eco).
- Efectos que siguen la música: aura con el espectro, ecualizador, golpes, latido con los graves,
  líneas que vibran con los medios y motas de luz.
- Fondo con la portada desenfocada y color de acento sacado de ella.
- Ajustes: tiempo de inactividad, bloqueo, pantalla encendida, desenfoque y ajuste de sincronía
  general y por canción.
- Linux (MPRIS, GNOME, PipeWire) y Windows (controles multimedia del sistema, WASAPI).
- Vigilante en segundo plano de unos 4 MB que arranca con la sesión.
- Instaladores `.deb` y `.exe` generados con GitHub Actions.

[Sin publicar]: https://github.com/riveoca/nyxtra/compare/v1.5.0...HEAD
[1.0.0]: https://github.com/riveoca/nyxtra/releases/tag/v1.0.0
[1.0.1]: https://github.com/riveoca/nyxtra/compare/v1.0.0...v1.0.1
[1.1.0]: https://github.com/riveoca/nyxtra/compare/v1.0.1...v1.1.0
[1.2.0]: https://github.com/riveoca/nyxtra/compare/v1.1.0...v1.2.0
[1.2.1]: https://github.com/riveoca/nyxtra/compare/v1.2.0...v1.2.1
[1.2.2]: https://github.com/riveoca/nyxtra/compare/v1.2.1...v1.2.2
[1.3.0]: https://github.com/riveoca/nyxtra/compare/v1.2.2...v1.3.0
[1.4.0]: https://github.com/riveoca/nyxtra/compare/v1.3.0...v1.4.0
[1.5.0]: https://github.com/riveoca/nyxtra/compare/v1.4.0...v1.5.0
