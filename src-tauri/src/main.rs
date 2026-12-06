// Oculta la consola en Windows en compilaciones de release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! Nyxtra tiene tres modos, todos en el mismo ejecutable:
//!
//! - `nyxtra --background`: el vigilante. Arranca con la sesión, no carga
//!   ningún motor web (ocupa unos pocos MB) y solo mira la inactividad y si
//!   suena música. Cuando toca, lanza el modo ambiente como proceso aparte.
//! - `nyxtra --ambient-session`: el modo ambiente a pantalla completa. Al
//!   volver el usuario bloquea la sesión (si está activado) y el proceso
//!   termina, devolviendo toda la memoria del motor web.
//! - `nyxtra` (o `--settings`): la ventana de ajustes. Es lo que abre el
//!   menú de aplicaciones. Se asegura de que el vigilante esté en marcha.

mod audio;
mod lyrics;
mod media;
mod platform;
#[cfg(target_os = "linux")]
mod idle;
#[cfg(target_os = "linux")]
mod mpris;
#[cfg(target_os = "linux")]
mod session;

use platform::Platform;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindowBuilder};

const IDENTIFIER: &str = "io.github.riveoca.nyxtra";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default, rename_all = "camelCase")]
struct Settings {
    /// Activar el modo ambiente automáticamente por inactividad.
    enabled: bool,
    /// Segundos sin tocar nada antes de mostrarlo.
    idle_seconds: u64,
    /// Solo si hay música sonando.
    only_when_playing: bool,
    /// Al salir del modo ambiente, bloquear la sesión (pide contraseña).
    lock_on_exit: bool,
    /// Mientras suena música en modo ambiente, que la pantalla no se apague.
    keep_screen_on: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self { enabled: true, idle_seconds: 60, only_when_playing: true, lock_on_exit: true, keep_screen_on: true }
    }
}

// ---------- Carpetas y ajustes (sin depender de Tauri: el vigilante no lo usa) ----------

fn config_dir() -> Option<PathBuf> {
    #[cfg(windows)]
    let base = std::env::var_os("APPDATA").map(PathBuf::from);
    #[cfg(not(windows))]
    let base = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")));
    base.map(|b| b.join(IDENTIFIER))
}

fn data_dir() -> Option<PathBuf> {
    #[cfg(windows)]
    let base = std::env::var_os("APPDATA").map(PathBuf::from);
    #[cfg(not(windows))]
    let base = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")));
    base.map(|b| b.join(IDENTIFIER))
}

/// Anota un mensaje en la salida de error y en `nyxtra.log` (en Windows no
/// hay consola, así que el archivo es la única forma de saber qué pasó).
/// Linux: ~/.local/share/io.github.riveoca.nyxtra/nyxtra.log
/// Windows: %APPDATA%\\io.github.riveoca.nyxtra\\nyxtra.log
fn log(msg: &str) {
    use std::io::Write;
    eprintln!("nyxtra: {msg}");
    let Some(dir) = data_dir() else { return };
    let _ = std::fs::create_dir_all(&dir);
    let path = dir.join("nyxtra.log");
    // Que no crezca sin límite: al pasar de 512 KB se empieza de nuevo.
    if std::fs::metadata(&path).is_ok_and(|m| m.len() > 512 * 1024) {
        let _ = std::fs::remove_file(&path);
    }
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let mode = std::env::args().nth(1).unwrap_or_else(|| "--settings".into());
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(f, "[{secs}] [{mode}] {msg}");
    }
}

fn load_settings() -> Settings {
    config_dir()
        .and_then(|d| std::fs::read_to_string(d.join("settings.json")).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_settings(s: &Settings) {
    if let Some(dir) = config_dir() {
        let _ = std::fs::create_dir_all(&dir);
        let _ = std::fs::write(dir.join("settings.json"), serde_json::to_string_pretty(s).unwrap_or_default());
    }
}

fn spawn_self(arg: &str) -> std::io::Result<std::process::Child> {
    let exe = std::env::current_exe()?;
    std::process::Command::new(exe)
        .arg(arg)
        .stdin(std::process::Stdio::null())
        .spawn()
}

// ======================================================================
// Modo vigilante (sin motor web)
// ======================================================================

fn run_daemon() {
    // Un solo vigilante por usuario: un archivo bloqueado mientras vive.
    let Some(dir) = data_dir() else { return };
    let _ = std::fs::create_dir_all(&dir);
    let Ok(lock_file) = std::fs::File::create(dir.join("daemon.lock")) else { return };
    if lock_file.try_lock().is_err() {
        return; // ya hay otro en marcha
    }
    // El bucle de vigilancia va en un hilo; el hilo principal se queda con el
    // icono de la bandeja del sistema.
    std::thread::spawn(move || {
        daemon_loop(&dir);
        drop(lock_file);
        std::process::exit(0);
    });
    run_tray();
}

/// Lanza otra instancia de Nyxtra y la "recoge" al terminar (en Linux, si
/// no se espera a un proceso hijo, queda como zombi).
fn spawn_detached(arg: &'static str) {
    match spawn_self(arg) {
        Ok(mut child) => { std::thread::spawn(move || { let _ = child.wait(); }); }
        Err(e) => log(&format!("no se pudo lanzar {arg}: {e}")),
    }
}

/// Icono en la bandeja del sistema con un menú para controlar Nyxtra.
fn run_tray() {
    use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

    let app = tauri::Builder::default()
        .setup(|app| {
            let open = MenuItem::with_id(app, "open", "Abrir Nyxtra", true, None::<&str>)?;
            let preview = MenuItem::with_id(app, "preview", "Ver el modo ambiente ahora", true, None::<&str>)?;
            let enabled = CheckMenuItem::with_id(app, "enabled", "Modo ambiente activado", true, load_settings().enabled, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let quit = MenuItem::with_id(app, "quit", "Cerrar Nyxtra", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &preview, &enabled, &sep, &quit])?;

            // Si se cambia desde la ventana de ajustes, reflejarlo en el menú.
            let check = enabled.clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(Duration::from_secs(2));
                let _ = check.set_checked(load_settings().enabled);
            });

            let mut tray = TrayIconBuilder::with_id("nyxtra")
                .tooltip("Nyxtra · modo ambiente")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "open" => spawn_detached("--settings"),
                    "preview" => spawn_detached("--ambient-preview"),
                    "enabled" => {
                        let mut s = load_settings();
                        s.enabled = !s.enabled;
                        save_settings(&s);
                    }
                    "quit" => {
                        if let Some(dir) = data_dir() {
                            let _ = std::fs::write(dir.join("daemon.stop"), b"");
                        }
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|_tray, event| {
                    // Clic izquierdo: abrir los ajustes (el derecho abre el menú).
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                        spawn_detached("--settings");
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .build(tauri::generate_context!());
    match app {
        Ok(app) => app.run(|_app, event| {
            // Sin ventanas: seguir vivo hasta que se pida cerrar.
            if let RunEvent::ExitRequested { api, code, .. } = event {
                if code.is_none() {
                    api.prevent_exit();
                }
            }
        }),
        Err(e) => {
            // Sin bandeja (por ejemplo, un escritorio sin soporte): el
            // vigilante sigue funcionando igual, solo que invisible.
            log(&format!("no se pudo crear el icono de la bandeja: {e}"));
            loop {
                std::thread::sleep(Duration::from_secs(3600));
            }
        }
    }
}

fn daemon_loop(dir: &std::path::Path) {
    let mut plat = Platform::new();
    let mut child: Option<std::process::Child> = None;
    // Tras cerrarse el modo ambiente, no relanzarlo hasta que el usuario haya
    // estado activo (evita bucles si algo falla estando inactivo).
    let mut wait_activity = false;

    loop {
        if dir.join("daemon.stop").exists() {
            return; // "Cerrar Nyxtra del todo" desde los ajustes
        }
        let s = load_settings();
        let idle = plat.idle_ms();

        if let Some(c) = child.as_mut() {
            if !matches!(c.try_wait(), Ok(None)) {
                child = None;
                wait_activity = true;
            }
        } else if let Some(idle) = idle {
            if wait_activity {
                if idle < 2000 {
                    wait_activity = false;
                }
            } else if s.enabled && idle >= s.idle_seconds * 1000 {
                let playing = !s.only_when_playing
                    || plat.now_playing().is_some_and(|p| p.status == "Playing");
                if playing {
                    match spawn_self("--ambient-session") {
                        Ok(c) => child = Some(c),
                        Err(e) => {
                            log(&format!("no se pudo abrir el modo ambiente: {e}"));
                            wait_activity = true;
                        }
                    }
                }
            }
        }
        std::thread::sleep(Duration::from_millis(700));
    }
}

// ======================================================================
// Modos con ventana (ajustes y modo ambiente)
// ======================================================================

#[derive(Clone, Copy, PartialEq)]
enum Mode {
    Settings,
    /// Modo ambiente por inactividad (bloquea al volver).
    AmbientSession,
    /// Vista previa desde la bandeja (no bloquea).
    AmbientPreview,
}

impl Mode {
    /// Procesos que solo existen para el modo ambiente y terminan con él.
    fn is_ambient(self) -> bool {
        matches!(self, Mode::AmbientSession | Mode::AmbientPreview)
    }
}

struct Ambient {
    visible: bool,
    shown_at: Instant,
    /// Se "arma" cuando el usuario lleva un rato quieto; a partir de ahí,
    /// cualquier actividad lo cierra.
    armed: bool,
    /// Abierto por inactividad (true) o a mano para probarlo (false).
    auto: bool,
}

struct AppState {
    mode: Mode,
    settings: Mutex<Settings>,
    ambient: Mutex<Ambient>,
    /// Hay alguna ventana visible: solo entonces analizamos el audio.
    audio_wanted: AtomicBool,
}

fn open_settings_window(app: &AppHandle) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(w) = handle.get_webview_window("settings") {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
            return;
        }
        if let Err(e) = WebviewWindowBuilder::new(&handle, "settings", WebviewUrl::App("index.html".into()))
            .title("Nyxtra")
            .inner_size(1100.0, 660.0)
            .min_inner_size(520.0, 360.0)
            .build()
        {
            log(&format!("no se pudo abrir la ventana de ajustes: {e}"));
        }
    });
}

fn show_ambient(app: &AppHandle, a: &mut Ambient, auto: bool) {
    a.visible = true;
    a.armed = auto;
    a.auto = auto;
    a.shown_at = Instant::now();
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(w) = handle.get_webview_window("ambient") {
            let _ = w.show();
            let _ = w.set_fullscreen(true);
            let _ = w.set_focus();
            return;
        }
        // Se crea OCULTA y con fondo oscuro: si se mostrara ya, durante un
        // instante se vería el motor web vacío (ventana negra con un recuadro
        // blanco). La página avisa con `ambient_ready` cuando ya ha dibujado.
        let built = WebviewWindowBuilder::new(&handle, "ambient", WebviewUrl::App("ambient.html".into()))
            .title("Nyxtra · modo ambiente")
            .decorations(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .fullscreen(true)
            .visible(false)
            .background_color(tauri::window::Color(5, 6, 10, 255))
            .build();
        match built {
            Ok(_) => {
                log(if auto { "modo ambiente abierto por inactividad" } else { "vista previa del modo ambiente" });
                // Por si la página no llegara a avisar: mostrarla igualmente.
                let h = handle.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(3000));
                    reveal_ambient(&h);
                });
            }
            Err(e) => {
                log(&format!("no se pudo abrir el modo ambiente: {e}"));
                // try_lock: este código puede ejecutarse mientras otro tiene el candado.
                if let Ok(mut a) = handle.state::<AppState>().ambient.try_lock() {
                    a.visible = false;
                }
                if handle.state::<AppState>().mode.is_ambient() {
                    handle.exit(1);
                }
            }
        }
    });
}

/// Muestra la ventana del modo ambiente (ya dibujada) a pantalla completa.
fn reveal_ambient(app: &AppHandle) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(w) = handle.get_webview_window("ambient") {
            if !w.is_visible().unwrap_or(false) {
                let _ = w.show();
                let _ = w.set_fullscreen(true);
                let _ = w.set_focus();
            }
        }
    });
}

/// La página del modo ambiente ya ha pintado su primer fotograma.
#[tauri::command]
async fn ambient_ready(app: AppHandle) {
    reveal_ambient(&app);
}

/// Quita la ventana del modo ambiente; en la sesión de modo ambiente,
/// además termina el proceso para liberar toda la memoria.
fn finish_ambient(app: &AppHandle, mode: Mode) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(w) = handle.get_webview_window("ambient") {
            let _ = w.destroy();
        }
        if mode.is_ambient() {
            handle.exit(0);
        }
    });
}

/// Cierra el modo ambiente. Si se abrió solo por inactividad y el usuario
/// vuelve, primero se bloquea la sesión y después se quita la ventana, así
/// nunca queda el escritorio a la vista sin pedir contraseña.
fn close_ambient(app: &AppHandle, state: &AppState, a: &mut Ambient) {
    if !a.visible {
        return;
    }
    a.visible = false;
    let lock = a.auto && state.settings.lock().unwrap().lock_on_exit;
    log(if lock { "cerrando el modo ambiente y bloqueando la sesión" } else { "cerrando el modo ambiente" });
    let (app, mode) = (app.clone(), state.mode);
    std::thread::spawn(move || {
        if lock {
            if let Err(e) = Platform::new().lock() {
                log(&format!("no se pudo bloquear la sesión: {e}"));
            }
            // Esperamos a que la pantalla de bloqueo lo cubra todo.
            std::thread::sleep(Duration::from_millis(900));
        }
        finish_ambient(&app, mode);
    });
}

// ---------- Comandos llamados desde la interfaz ----------

#[tauri::command]
async fn get_lyrics(artist: String, title: String, album: String, duration: f64, exclude: Vec<u64>) -> Result<Option<lyrics::Lyrics>, String> {
    lyrics::fetch(&artist, &title, &album, duration, &exclude).await
}

/// Algunos reproductores (Chrome/YouTube, VLC...) dan la portada como archivo
/// local (file://...). La interfaz no puede abrir archivos del disco, así que
/// la devolvemos como data URL. Solo se aceptan imágenes.
#[tauri::command]
fn load_art(url: String) -> Option<String> {
    use base64::Engine;
    let path = url.strip_prefix("file://")?;
    let path = percent_encoding::percent_decode_str(path).decode_utf8().ok()?.to_string();
    #[cfg(windows)]
    let path = path.trim_start_matches('/').to_string();
    let meta = std::fs::metadata(&path).ok()?;
    if !meta.is_file() || meta.len() > 8 * 1024 * 1024 {
        return None;
    }
    let bytes = std::fs::read(&path).ok()?;
    let mime = match bytes.get(..12)? {
        [0x89, b'P', b'N', b'G', ..] => "image/png",
        [0xFF, 0xD8, 0xFF, ..] => "image/jpeg",
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P'] => "image/webp",
        [b'G', b'I', b'F', ..] => "image/gif",
        _ => return None,
    };
    Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

/// Portada guardada por la plataforma (ver platform::ART).
#[tauri::command]
fn get_cached_art() -> Option<String> {
    platform::ART.lock().unwrap().clone()
}

#[tauri::command]
async fn player_command(player: String, action: String) -> Result<(), String> {
    Platform::new().player(&player, &action)
}

#[tauri::command]
async fn player_seek(player: String, offset_ms: i64) -> Result<(), String> {
    Platform::new().seek(&player, offset_ms)
}

// ---------- Letras propias (sincronizadas a mano), guardadas como .lrc ----------

/// El nombre sale del artista y título ya limpios, así la misma canción
/// desde Spotify o YouTube comparte letra.
fn local_lyrics_path(artist: &str, title: &str) -> Option<PathBuf> {
    let (a, t) = lyrics::candidates(artist, title).into_iter().next()?;
    let name: String = format!("{a} - {t}")
        .to_lowercase()
        .chars()
        .map(|c| if c.is_alphanumeric() || " -_.,'()&".contains(c) { c } else { '_' })
        .collect();
    let name = name.trim().trim_start_matches('.').chars().take(150).collect::<String>();
    if name.is_empty() {
        return None;
    }
    Some(data_dir()?.join("lyrics").join(format!("{name}.lrc")))
}

#[tauri::command]
fn get_local_lyrics(artist: String, title: String) -> Option<String> {
    std::fs::read_to_string(local_lyrics_path(&artist, &title)?).ok()
}

#[tauri::command]
fn save_local_lyrics(artist: String, title: String, lrc: String) -> Result<(), String> {
    let path = local_lyrics_path(&artist, &title).ok_or("canción sin título")?;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(&path, lrc).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_local_lyrics(artist: String, title: String) -> Result<(), String> {
    let path = local_lyrics_path(&artist, &title).ok_or("canción sin título")?;
    match std::fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Settings {
    state.settings.lock().unwrap().clone()
}

#[tauri::command]
fn set_settings(state: State<'_, AppState>, settings: Settings) {
    let mut s = settings;
    s.idle_seconds = s.idle_seconds.clamp(5, 3600);
    save_settings(&s); // el vigilante lo relee solo
    *state.settings.lock().unwrap() = s;
}

/// Vista previa a mano desde los ajustes (no bloquea al salir).
///
/// Tiene que ser `async`: los comandos síncronos se ejecutan en el hilo
/// principal y, en Windows, crear una ventana desde ahí bloquea toda la app
/// (la ventana a pantalla completa se quedaba congelada encima de todo).
#[tauri::command]
async fn open_ambient(app: AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let mut a = state.ambient.lock().unwrap();
    show_ambient(&app, &mut a, false);
    Ok(())
}

/// La ventana del modo ambiente detectó ratón o teclado.
#[tauri::command]
fn hide_ambient(app: AppHandle, state: State<'_, AppState>) {
    let mut a = state.ambient.lock().unwrap();
    // Pequeño margen para que el mismo clic que lo abrió no lo cierre.
    if a.visible && a.shown_at.elapsed() > Duration::from_millis(1200) {
        close_ambient(&app, &state, &mut a);
    }
}

/// La interfaz informa de su fluidez cada pocos segundos (para diagnosticar
/// tirones). Solo se escribe en la salida de error del proceso.
#[tauri::command]
fn perf_report(window: tauri::Window, fps: f64, worst_ms: f64, long_frames: u32, quality: Option<String>) {
    let q = quality.unwrap_or_default();
    log(&format!("[perf] {} fps={fps:.0} peor={worst_ms:.0}ms tirones={long_frames} calidad={q}", window.label()));
}

/// Cierra la ventana y el vigilante: el modo ambiente deja de funcionar
/// hasta que se vuelva a abrir Nyxtra o se reinicie la sesión.
#[tauri::command]
fn quit_app(app: AppHandle) {
    if let Some(dir) = data_dir() {
        let _ = std::fs::write(dir.join("daemon.stop"), b"");
    }
    app.exit(0);
}

// ---------- Hilos de fondo de los modos con ventana ----------

/// Hace un bucle en un hilo propio; si una vuelta entra en pánico, lo anota
/// y sigue, en vez de dejar el hilo muerto en silencio.
fn spawn_loop(name: &'static str, every: Duration, mut tick: impl FnMut() + Send + 'static) {
    std::thread::spawn(move || loop {
        if let Err(e) = std::panic::catch_unwind(std::panic::AssertUnwindSafe(&mut tick)) {
            log(&format!("hilo {name}: error inesperado: {e:?}"));
            std::thread::sleep(Duration::from_secs(1));
        }
        std::thread::sleep(every);
    });
}

thread_local! {
    /// Cada hilo tiene su propia conexión con el sistema (D-Bus / WinRT).
    static PLATFORM: std::cell::RefCell<Option<Platform>> = const { std::cell::RefCell::new(None) };
}
fn with_platform<R>(f: impl FnOnce(&mut Platform) -> R) -> R {
    PLATFORM.with(|cell| f(cell.borrow_mut().get_or_insert_with(Platform::new)))
}

/// Momento (ms desde el arranque) en que se vio música sonando por última vez.
static LAST_PLAYING_MS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
static START: std::sync::OnceLock<Instant> = std::sync::OnceLock::new();
fn now_ms() -> u64 {
    START.get_or_init(Instant::now).elapsed().as_millis() as u64
}

fn spawn_watcher(app: AppHandle) {
    // 1) Qué suena. En Windows estas consultas pueden tardar o atascarse, por
    //    eso van en su propio hilo y nunca bloquean el cierre del modo ambiente.
    let app_media = app.clone();
    spawn_loop("música", Duration::from_millis(400), move || {
        let np = with_platform(|p| p.now_playing());
        let _ = app_media.emit("now-playing", &np);
        if np.as_ref().is_some_and(|p| p.status == "Playing") {
            LAST_PLAYING_MS.store(now_ms().max(1), Ordering::Relaxed);
        }
    });

    // 2) Guardián del modo ambiente: solo mira la actividad del usuario (una
    //    llamada del sistema que no se bloquea) y cierra la ventana. No depende
    //    de que la página web responda.
    spawn_loop("guardián", Duration::from_millis(150), move || {
        let state = app.state::<AppState>();
        let s = state.settings.lock().unwrap().clone();

        let visible = {
            let mut a = state.ambient.lock().unwrap();
            if a.visible {
                let shown = a.shown_at.elapsed();
                let idle_ms = with_platform(|p| p.idle_ms());
                if a.auto {
                    // Abierto por inactividad: se "arma" cuando el usuario
                    // lleva un rato quieto y cualquier actividad lo cierra.
                    if let Some(idle) = idle_ms {
                        if idle >= 1500 {
                            a.armed = true;
                        }
                        if a.armed && idle < 600 && shown > Duration::from_millis(1500) {
                            close_ambient(&app, &state, &mut a);
                        }
                    }
                } else {
                    // Vista previa a mano: cualquier actividad pasado un
                    // momento la cierra, y como máximo dura 2 minutos.
                    let active = idle_ms.is_some_and(|i| i < 500);
                    if (active && shown > Duration::from_millis(1500)) || shown > Duration::from_secs(120) {
                        close_ambient(&app, &state, &mut a);
                    }
                }
            }
            a.visible
        };

        // Pantalla encendida mientras haya música en el modo ambiente. Si la
        // música lleva 2 minutos parada, el sistema apaga y bloquea como siempre.
        let last = LAST_PLAYING_MS.load(Ordering::Relaxed);
        let recent_music = last > 0 && now_ms().saturating_sub(last) < 120_000;
        with_platform(|p| p.keep_awake(visible && s.keep_screen_on && recent_music));

        let settings_open = app.get_webview_window("settings").is_some_and(|w| w.is_visible().unwrap_or(false));
        state.audio_wanted.store(visible || settings_open, Ordering::Relaxed);
    });
}

fn spawn_audio(app: AppHandle) {
    std::thread::spawn(move || loop {
        let wanted = || app.state::<AppState>().audio_wanted.load(Ordering::Relaxed);
        if !wanted() {
            std::thread::sleep(Duration::from_millis(500));
            continue;
        }
        let app2 = app.clone();
        if !audio::run(wanted, move |lv| { let _ = app2.emit("audio", lv); }) {
            log(&format!("no se pudo capturar el audio; efectos sin música"));
            std::thread::sleep(Duration::from_secs(10));
        }
        std::thread::sleep(Duration::from_millis(300));
    });
}

fn run_app(mode: Mode) {
    let mut builder = tauri::Builder::default();

    if mode == Mode::Settings {
        // Una sola ventana de ajustes: abrir la app otra vez la trae al frente.
        builder = builder
            .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
                let state = app.state::<AppState>();
                if args.iter().any(|a| a == "--ambient") {
                    let mut a = state.ambient.lock().unwrap();
                    show_ambient(app, &mut a, false);
                } else if args.iter().any(|a| a == "--close-ambient") {
                    let mut a = state.ambient.lock().unwrap();
                    a.auto = false;
                    close_ambient(app, &state, &mut a);
                } else {
                    open_settings_window(app);
                }
            }))
            // Iniciar el vigilante con la sesión (Linux: ~/.config/autostart,
            // Windows: registro "Run" del usuario).
            .plugin(tauri_plugin_autostart::init(
                tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                Some(vec!["--background"]),
            ));
    }

    builder
        .on_window_event(|window, event| {
            if window.label() != "ambient" {
                return;
            }
            let app = window.app_handle();
            let state = app.state::<AppState>();
            match event {
                // Alt+F4 o cerrar desde el sistema: igual que volver con el
                // ratón (si se abrió por inactividad, primero se bloquea).
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    let mut a = state.ambient.lock().unwrap();
                    if a.visible {
                        api.prevent_close();
                        close_ambient(app, &state, &mut a);
                    }
                }
                tauri::WindowEvent::Destroyed => {
                    if let Ok(mut a) = state.ambient.try_lock() {
                        a.visible = false;
                    }
                }
                _ => {}
            }
        })
        .setup(move |app| {
            let handle = app.handle().clone();
            app.manage(AppState {
                mode,
                settings: Mutex::new(load_settings()),
                ambient: Mutex::new(Ambient { visible: false, shown_at: Instant::now(), armed: false, auto: false }),
                audio_wanted: AtomicBool::new(false),
            });
            spawn_watcher(handle.clone());
            spawn_audio(handle.clone());
            match mode {
                Mode::Settings => {
                    use tauri_plugin_autostart::ManagerExt;
                    let auto = handle.autolaunch();
                    if !auto.is_enabled().unwrap_or(false) {
                        if let Err(e) = auto.enable() {
                            log(&format!("no se pudo activar el inicio automático: {e}"));
                        }
                    }
                    if let Some(dir) = data_dir() {
                        let _ = std::fs::remove_file(dir.join("daemon.stop"));
                    }
                    // Asegurar que el vigilante está en marcha (si ya lo está,
                    // el nuevo se cierra solo).
                    if let Ok(mut child) = spawn_self("--background") {
                        // Si ya había un vigilante, este termina al momento:
                        // esperarlo evita que quede como proceso "zombi".
                        std::thread::spawn(move || { let _ = child.wait(); });
                    }
                    open_settings_window(&handle);
                }
                Mode::AmbientSession | Mode::AmbientPreview => {
                    let state = handle.state::<AppState>();
                    let mut a = state.ambient.lock().unwrap();
                    show_ambient(&handle, &mut a, mode == Mode::AmbientSession);
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_lyrics,
            load_art,
            get_cached_art,
            player_command,
            player_seek,
            get_local_lyrics,
            save_local_lyrics,
            delete_local_lyrics,
            get_settings,
            set_settings,
            open_ambient,
            hide_ambient,
            ambient_ready,
            perf_report,
            quit_app
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar Nyxtra");
}

fn main() {
    std::panic::set_hook(Box::new(|info| log(&format!("error grave: {info}"))));
    let args: Vec<String> = std::env::args().collect();
    let has = |f: &str| args.iter().any(|a| a == f);

    // Diagnóstico: `nyxtra --lyrics-test "Artista" "Título" segundos [netease]`
    if args.get(1).map(String::as_str) == Some("--lyrics-test") {
        let (a, t) = (args.get(2).cloned().unwrap_or_default(), args.get(3).cloned().unwrap_or_default());
        let d: f64 = args.get(4).and_then(|s| s.parse().ok()).unwrap_or(0.0);
        let res = if args.get(5).map(String::as_str) == Some("netease") {
            Ok(tauri::async_runtime::block_on(lyrics::fetch_netease_only(&a, &t, d)))
        } else {
            tauri::async_runtime::block_on(lyrics::fetch(&a, &t, "", d, &[]))
        };
        match res {
            Ok(Some(l)) => {
                let text = l.synced_lyrics.clone().or(l.plain_lyrics.clone()).unwrap_or_default();
                println!("fuente={} id={:?} palabras={} sincronizada={}", l.source, l.id, !l.word_lines.is_empty(), l.synced_lyrics.is_some());
                for line in text.lines().take(6) {
                    println!("  {line}");
                }
            }
            Ok(None) => println!("sin letra"),
            Err(e) => println!("error: {e}"),
        }
        return;
    }

    if has("--background") {
        // Si el usuario cerró Nyxtra del todo, no volver a arrancar solo
        // hasta que abra la app de nuevo.
        if data_dir().is_some_and(|d| d.join("daemon.stop").exists()) {
            return;
        }
        run_daemon();
    } else if has("--ambient-session") {
        run_app(Mode::AmbientSession);
    } else if has("--ambient-preview") {
        run_app(Mode::AmbientPreview);
    } else {
        run_app(Mode::Settings);
    }
}
