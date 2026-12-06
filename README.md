<img src="docs/icono/nyxtra-1024.png" alt="Icono de Nyxtra" width="96" align="right">

# Nyxtra

**Español** · [English](README.en.md)

[![CI](https://github.com/riveoca/nyxtra/actions/workflows/ci.yml/badge.svg)](https://github.com/riveoca/nyxtra/actions/workflows/ci.yml)
[![Versión](https://img.shields.io/github/v/release/riveoca/nyxtra?label=versión)](https://github.com/riveoca/nyxtra/releases)
![Rust](https://img.shields.io/badge/Rust-stable-000000?logo=rust&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)
![Linux](https://img.shields.io/badge/Linux-.deb-FCC624?logo=linux&logoColor=black)
![Windows](https://img.shields.io/badge/Windows-.exe-0078D6?logo=windows&logoColor=white)
[![Licencia: MIT](https://img.shields.io/badge/Licencia-MIT-green.svg)](LICENSE)

Salvapantallas musical para Linux y Windows. Cuando dejas el ordenador, muestra la canción que está
sonando con la letra sincronizada dibujada como una **constelación**: cada palabra es una estrella que
aparece cuando se canta. Los efectos siguen la música y, al volver, bloquea la sesión.

Funciona con lo que ya usas para escuchar música: Spotify, YouTube en el navegador, spotifyd y
cualquier reproductor que publique lo que suena en el sistema.

![Letra como constelación con estilo de arcos, aura que sigue el espectro y ecualizador](docs/img/constelacion.jpg)

![Verso con el trazo punteado y el cometa llegando a la última palabra](docs/img/estilos.jpg)

*Capturas de la demo con una letra inventada.*

## Características

- **Modo ambiente:** aparece a pantalla completa tras unos segundos sin tocar nada (solo si hay
  música, configurable). Al mover el ratón o pulsar una tecla bloquea la sesión antes de quitarse.
- **Cuatro modos de letra** que se sortean con cada canción (o se dejan fijos):
  - **Constelación:** un cometa dibuja el trazo hasta cada palabra cuando se canta. Hay nueve
    estilos de trazo (fluida, arcos, estelar, punteada, hilo, eléctrica, cuerda de guitarra, señal y
    pulso de electrocardiograma) que cambian por estrofa; el estribillo repite siempre el suyo.
  - **Vuelo:** los versos llegan desde el fondo con estela de movimiento y pasan de largo hacia la
    cámara, sobre estrellas en velocidad de curvatura.
  - **Palabra:** una sola palabra enorme, con efecto de tinta, golpe de cámara, separación de color
    y salpicaduras al ritmo de la música.
  - **Búsqueda:** la cámara encuentra cada palabra en un periódico, libro, revista, cuaderno,
    máquina de escribir, pantalla de ordenador o collage, marcada con resaltador o impresa en color.
- **Letra en lista:** centrada abajo, al estilo de Spotify, con el verso actual resaltado y
  el resto desvanecido.
- **Estrellas que titilan** y **bordes de la pantalla** que se iluminan en cada golpe con los
  colores del fondo.
- **Constelaciones de verdad:** en algunas estrofas las estrellas se reparten por el cielo y las
  líneas pueden cruzarse y cerrar figuras.
- **Coros:** lo que va entre paréntesis se dibuja como un eco, en cursiva y con línea discontinua.
- **Efectos con la música:** aura con el espectro alrededor de la palabra, ecualizador, destellos en
  cada golpe, latido con los graves, líneas que vibran con los medios y cielo que centellea con los
  agudos.
- **Fondo:** la portada (o la miniatura del vídeo) desenfocada, con el color de acento sacado de ella.
- **Letras:** [LRCLIB](https://lrclib.net) con tiempo por palabra cuando existe y NetEase como
  respaldo. Botón para descartar una letra equivocada.
- **Sincronía:** ajuste general y por canción en pasos de 0,2 s (útil con vídeos que tienen intro).
- **Bandeja del sistema:** icono con menú para abrir los ajustes, ver el modo ambiente al momento,
  pausarlo o cerrar Nyxtra.
- **Ligero:** en segundo plano ocupa unos 30 MB. El motor web solo se carga mientras se ve algo y se
  libera al cerrarlo.

## Cómo funciona

Un mismo ejecutable con tres modos:

| Modo | Qué hace |
|---|---|
| `nyxtra --background` | Vigilante que arranca con la sesión, con icono en la bandeja: mira la inactividad y si suena música, y lanza el modo ambiente |
| `nyxtra --ambient-session` | El modo ambiente a pantalla completa. Al volver el usuario bloquea, se cierra y libera la memoria |
| `nyxtra` | Ventana de ajustes (lo que abre el menú de aplicaciones). Activa el inicio automático |

| | Linux | Windows |
|---|---|---|
| Qué suena y controles | MPRIS (D-Bus) | Controles multimedia del sistema (SMTC) |
| Inactividad y bloqueo | GNOME (Mutter, ScreenSaver) | Win32 (`GetLastInputInfo`, `LockWorkStation`) |
| Pantalla encendida | `org.gnome.SessionManager` | `SetThreadExecutionState` |
| Audio para los efectos | PipeWire (`pw-record`) | WASAPI en modo loopback |

## Tecnologías

- **Núcleo:** Rust, Tauri 2, zbus (Linux), windows-rs y cpal (Windows), reqwest
- **Interfaz:** HTML, CSS y JavaScript sin dependencias, con Canvas 2D
- **Audio:** análisis propio con filtros IIR y Goertzel (16 bandas) y detección de golpes
- **Instaladores:** `.deb` y `.exe` (NSIS) generados con GitHub Actions

## Instalación

Descarga el instalador de la última versión en [Releases](https://github.com/riveoca/nyxtra/releases).

**Linux (Ubuntu, Debian y derivadas):**

```bash
sudo apt install ./Nyxtra_1.4.0_amd64.deb
```

Probado en Ubuntu con GNOME en Wayland. Para los efectos con la música necesita PipeWire
(`pipewire-bin`, se instala solo).

**Windows 10 u 11:** ejecuta `Nyxtra_1.4.0_x64-setup.exe`. No pide permisos de administrador.
Como el instalador aún no está firmado, Windows puede mostrar *"Windows protegió su PC"*: pulsa
**Más información → Ejecutar de todas formas**.

Si algo falla, el registro está en `~/.local/share/io.github.riveoca.nyxtra/nyxtra.log` (Linux) o
`%APPDATA%\io.github.riveoca.nyxtra\nyxtra.log` (Windows).

Después abre **Nyxtra** desde el menú de aplicaciones una vez: queda activado el inicio automático.

## Uso

1. Pon música en cualquier reproductor.
2. Deja el ordenador sin tocar el tiempo configurado (60 s por defecto) y aparece el modo ambiente.
3. Al mover el ratón te pide la contraseña.

En la ventana de **Nyxtra** (pasa el ratón para ver los botones):

| Botón | Para qué sirve |
|---|---|
| ⚙ | Ajustes: tiempo de inactividad, bloqueo, pantalla encendida, desenfoque y sincronía |
| 🌙 | Ver el modo ambiente ahora (sin bloquear al salir) |
| − / + | Adelantar o atrasar la letra solo en esta canción |
| Letra incorrecta | Descartar esta letra y buscar otra |

## Desarrollo

Requisitos: Rust estable y Node.js 22. En Linux, además:

```bash
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libxdo-dev libayatana-appindicator3-dev
```

```bash
git clone https://github.com/riveoca/nyxtra.git
cd nyxtra
npm install
npx tauri dev
```

| Comando | Para qué sirve |
|---|---|
| `npm run preview` | Demo de la interfaz en el navegador (http://localhost:5173), con música y letra simuladas |
| `npx tauri dev` | Ejecuta la app en modo desarrollo |
| `npx tauri build --bundles deb` | Genera el `.deb` en `src-tauri/target/release/bundle/deb/` |
| `nyxtra --lyrics-test "Artista" "Título" 200` | Muestra qué letra encontraría para una canción |

## Versiones

El proyecto sigue [Versionado Semántico](https://semver.org/lang/es/) y los commits siguen
[Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/) (`feat:`, `fix:`, `docs:`…).
Los cambios se anotan en [CHANGELOG.md](CHANGELOG.md).

Para publicar una versión:

```bash
scripts/release.sh 0.2.0
git push --follow-tags
```

El script cambia la versión en `package.json`, `Cargo.toml` y `tauri.conf.json`, pasa lo pendiente del
CHANGELOG a la versión nueva y crea la etiqueta. Al subirla, GitHub Actions compila el `.deb` y el
`.exe` y los publica en la Release.

## Estado

- [x] Modo ambiente con bloqueo de sesión en Linux (GNOME)
- [x] Letra como constelación con efectos que siguen la música
- [x] Instaladores `.deb` y `.exe`
- [ ] Probar a fondo la versión de Windows
- [ ] Modo para sincronizar a mano las letras que no se encuentran
- [ ] Mini widget de "reproduciendo ahora" en el escritorio

## Aviso

Nyxtra no está afiliado a Spotify ni a ninguna plataforma de música. Las letras vienen de LRCLIB
(base de datos abierta) y, como respaldo, de la API no oficial de NetEase Cloud Music.

## Autor

**Iker Rivera**: [riveoca.github.io](https://riveoca.github.io) · [GitHub](https://github.com/riveoca)

Licencia MIT. Las tipografías incluidas en `src/fonts/` tienen la suya: Permanent Marker
(Apache 2.0) e Inter Tight (SIL OFL 1.1).
