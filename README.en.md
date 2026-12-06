<img src="docs/icono/nyxtra-1024.png" alt="Nyxtra icon" width="96" align="right">

# Nyxtra

[Español](README.md) · **English**

[![CI](https://github.com/riveoca/nyxtra/actions/workflows/ci.yml/badge.svg)](https://github.com/riveoca/nyxtra/actions/workflows/ci.yml)
[![Version](https://img.shields.io/github/v/release/riveoca/nyxtra?label=version)](https://github.com/riveoca/nyxtra/releases)
![Rust](https://img.shields.io/badge/Rust-stable-000000?logo=rust&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)
![Linux](https://img.shields.io/badge/Linux-.deb-FCC624?logo=linux&logoColor=black)
![Windows](https://img.shields.io/badge/Windows-.exe-0078D6?logo=windows&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

A music screensaver for Linux and Windows. When you step away from your computer, it shows the song
that is playing with its synced lyrics drawn as a **constellation**: every word is a star that appears
when it is sung. The effects follow the music and, when you come back, it locks the session.

It works with whatever you already use to listen to music: Spotify, YouTube in the browser, spotifyd
and any player that publishes what is playing to the system.

![Lyrics as a constellation in the arcs style, with a spectrum aura and an equalizer](docs/img/constelacion.jpg)

![A line drawn with the dotted stroke and the comet reaching the last word](docs/img/estilos.jpg)

*Screenshots of the demo with made-up lyrics.*

## Features

- **Ambient mode:** goes full screen after a few idle seconds (only while music plays, configurable).
  Moving the mouse or pressing a key locks the session before it goes away.
- **Four lyric modes**, picked at random for each song (or fixed in settings):
  - **Constellation:** a comet draws the stroke to each word as it is sung. Nine stroke styles
    (flowing, arcs, star map, dotted, thread, electric, guitar string, signal and heartbeat) change
    per stanza; the chorus always gets the same one.
  - **Flight:** lines fly in from the distance with motion blur and rush past the camera, over a
    warp-speed starfield.
  - **Word:** one huge word at a time, with an ink texture, camera punch, color split and ink
    splashes to the beat.
  - **Search:** the camera finds each word on a newspaper, book, magazine, notebook, typewritten
    page, computer screen or collage, marked with a highlighter or printed in color.
- **Lyrics list:** centered at the bottom, Spotify style, with the current line highlighted and the
  rest faded out.
- **Twinkling stars** and **screen edges** that light up on every beat with the background colors.
- **Real constellations:** in some stanzas the stars spread across the sky and the lines can cross
  and close shapes.
- **Backing vocals:** words in parentheses are drawn as an echo, in italics with a dashed line.
- **Music-reactive effects:** spectrum aura around the current word, equalizer, flashes on every beat,
  pulsing with the bass, strokes that vibrate with the mids and a sky that twinkles with the highs.
- **Background:** the cover art (or the video thumbnail), blurred, with an accent color taken from it.
- **Lyrics:** [LRCLIB](https://lrclib.net), with per-word timing when available, and NetEase as a
  fallback. One button discards wrong lyrics.
- **Sync:** global and per-song offset in 0.2 s steps (handy for videos with an intro).
- **System tray:** icon with a menu to open settings, show ambient mode right away, pause it or
  quit Nyxtra.
- **Lightweight:** about 30 MB in the background. The web engine is only loaded while something is on
  screen and is freed when it closes.

## How it works

One executable, three modes:

| Mode | What it does |
|---|---|
| `nyxtra --background` | Watcher started with the session, with a tray icon: checks idle time and whether music is playing, and launches ambient mode |
| `nyxtra --ambient-session` | Full-screen ambient mode. When the user returns it locks, exits and frees its memory |
| `nyxtra` | Settings window (what the app menu opens). Enables autostart |

| | Linux | Windows |
|---|---|---|
| Now playing and controls | MPRIS (D-Bus) | System Media Transport Controls (SMTC) |
| Idle time and lock | GNOME (Mutter, ScreenSaver) | Win32 (`GetLastInputInfo`, `LockWorkStation`) |
| Keep the screen on | `org.gnome.SessionManager` | `SetThreadExecutionState` |
| Audio for the effects | PipeWire (`pw-record`) | WASAPI loopback |

## Tech stack

- **Core:** Rust, Tauri 2, zbus (Linux), windows-rs and cpal (Windows), reqwest
- **UI:** dependency-free HTML, CSS and JavaScript on Canvas 2D
- **Audio:** custom analysis with IIR filters, Goertzel (16 bands) and beat detection
- **Installers:** `.deb` and `.exe` (NSIS) built with GitHub Actions

## Installation

Download the installer for the latest version from [Releases](https://github.com/riveoca/nyxtra/releases).

**Linux (Ubuntu, Debian and derivatives):**

```bash
sudo apt install ./Nyxtra_1.4.0_amd64.deb
```

Tested on Ubuntu with GNOME on Wayland. The music effects need PipeWire (`pipewire-bin`, installed
automatically).

**Windows 10 or 11:** run `Nyxtra_1.4.0_x64-setup.exe`. It does not need administrator rights.
The installer is not signed yet, so Windows may show *"Windows protected your PC"*: click
**More info → Run anyway**.

If something goes wrong, the log is at `~/.local/share/io.github.riveoca.nyxtra/nyxtra.log` (Linux)
or `%APPDATA%\io.github.riveoca.nyxtra\nyxtra.log` (Windows).

Then open **Nyxtra** from the app menu once: that enables autostart.

## Usage

1. Play music in any player.
2. Leave the computer untouched for the configured time (60 s by default) and ambient mode appears.
3. Moving the mouse asks for your password.

In the **Nyxtra** window (hover to show the buttons):

| Button | What it does |
|---|---|
| ⚙ | Settings: idle time, lock, keep screen on, blur and sync |
| 🌙 | Show ambient mode now (no lock on exit) |
| − / + | Shift the lyrics earlier or later for this song only |
| Letra incorrecta | Discard these lyrics and look for others |

## Development

Requirements: stable Rust and Node.js 22. On Linux, also:

```bash
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libxdo-dev libayatana-appindicator3-dev
```

```bash
git clone https://github.com/riveoca/nyxtra.git
cd nyxtra
npm install
npx tauri dev
```

| Command | What it does |
|---|---|
| `npm run preview` | UI demo in the browser (http://localhost:5173) with simulated music and lyrics |
| `npx tauri dev` | Runs the app in development mode |
| `npx tauri build --bundles deb` | Builds the `.deb` in `src-tauri/target/release/bundle/deb/` |
| `nyxtra --lyrics-test "Artist" "Title" 200` | Shows which lyrics it would find for a song |

## Versioning

The project follows [Semantic Versioning](https://semver.org/) and commits follow
[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) (`feat:`, `fix:`, `docs:`…).
Changes are listed in [CHANGELOG.md](CHANGELOG.md) (in Spanish).

To publish a version:

```bash
scripts/release.sh 0.2.0
git push --follow-tags
```

The script updates the version in `package.json`, `Cargo.toml` and `tauri.conf.json`, moves pending
CHANGELOG entries to the new version and creates the tag. Once pushed, GitHub Actions builds the
`.deb` and `.exe` and attaches them to the Release.

## Status

- [x] Ambient mode with session lock on Linux (GNOME)
- [x] Lyrics as a constellation with music-reactive effects
- [x] `.deb` and `.exe` installers
- [ ] Test the Windows version thoroughly
- [ ] Mode to sync missing lyrics by hand
- [ ] "Now playing" desktop mini widget

## Disclaimer

Nyxtra is not affiliated with Spotify or any music platform. Lyrics come from LRCLIB (an open
database) and, as a fallback, from the unofficial NetEase Cloud Music API.

## Author

**Iker Rivera**: [riveoca.github.io](https://riveoca.github.io) · [GitHub](https://github.com/riveoca)

MIT License. The fonts bundled in `src/fonts/` keep their own licenses: Permanent Marker
(Apache 2.0) and Inter Tight (SIL OFL 1.1).
