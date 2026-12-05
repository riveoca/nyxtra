# Cambios

Todos los cambios importantes de Nyxtra se anotan aquí.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y las versiones
siguen [Versionado Semántico](https://semver.org/lang/es/).

## [Sin publicar]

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

[Sin publicar]: https://github.com/riveoca/nyxtra/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/riveoca/nyxtra/releases/tag/v1.0.0
