//! Todo lo que depende del sistema operativo, detrás de una misma interfaz:
//! qué suena y cómo controlarlo, tiempo de inactividad, bloquear la sesión y
//! mantener la pantalla encendida.
//!
//! - Linux: MPRIS y GNOME por D-Bus.
//! - Windows: controles multimedia del sistema (SMTC) y API de Win32.
//!
//! `Platform` se usa desde un solo hilo; para órdenes sueltas (play, saltar)
//! se crea uno temporal.

use crate::media::NowPlaying;

pub struct Platform {
    inner: imp::Inner,
}

/// Última portada leída del sistema (Windows la entrega como imagen, no
/// como enlace). Se guarda aquí y la interfaz la pide una vez por canción;
/// así no viaja una imagen de cientos de KB en cada actualización.
pub static ART: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);

impl Platform {
    pub fn new() -> Self {
        Self { inner: imp::Inner::new() }
    }
    pub fn now_playing(&mut self) -> Option<NowPlaying> {
        self.inner.now_playing()
    }
    /// action: "playpause" | "next" | "previous"
    pub fn player(&self, player: &str, action: &str) -> Result<(), String> {
        self.inner.player(player, action)
    }
    pub fn seek(&self, player: &str, offset_ms: i64) -> Result<(), String> {
        self.inner.seek(player, offset_ms)
    }
    /// Milisegundos sin tocar ratón ni teclado (None si no se puede saber).
    pub fn idle_ms(&self) -> Option<u64> {
        self.inner.idle_ms()
    }
    pub fn lock(&self) -> Result<(), String> {
        self.inner.lock()
    }
    /// Evita (o vuelve a permitir) que la pantalla se apague por inactividad.
    pub fn keep_awake(&mut self, on: bool) {
        self.inner.keep_awake(on)
    }
}

// ======================================================================
// Linux
// ======================================================================
#[cfg(target_os = "linux")]
mod imp {
    use crate::media::NowPlaying;
    use crate::{idle, mpris, session};
    use zbus::blocking::Connection;

    pub struct Inner {
        conn: Option<Connection>,
        inhibit: Option<u32>,
    }

    impl Inner {
        pub fn new() -> Self {
            Self { conn: Connection::session().ok(), inhibit: None }
        }
        pub fn now_playing(&mut self) -> Option<NowPlaying> {
            mpris::now_playing(self.conn.as_ref()?)
        }
        pub fn player(&self, player: &str, action: &str) -> Result<(), String> {
            let method = match action {
                "playpause" => "PlayPause",
                "next" => "Next",
                "previous" => "Previous",
                _ => return Err(format!("acción desconocida: {action}")),
            };
            mpris::call(self.conn.as_ref().ok_or("sin D-Bus")?, player, method)
        }
        pub fn seek(&self, player: &str, offset_ms: i64) -> Result<(), String> {
            mpris::seek(self.conn.as_ref().ok_or("sin D-Bus")?, player, offset_ms.saturating_mul(1000))
        }
        pub fn idle_ms(&self) -> Option<u64> {
            idle::IdleMonitor::new(self.conn.as_ref()?).idle_ms()
        }
        pub fn lock(&self) -> Result<(), String> {
            session::lock(self.conn.as_ref().ok_or("sin D-Bus")?)
        }
        pub fn keep_awake(&mut self, on: bool) {
            let Some(conn) = self.conn.as_ref() else { return };
            match (on, self.inhibit) {
                (true, None) => self.inhibit = session::inhibit_idle(conn),
                (false, Some(c)) => {
                    session::uninhibit(conn, c);
                    self.inhibit = None;
                }
                _ => {}
            }
        }
    }
}

// ======================================================================
// Windows
// ======================================================================
#[cfg(windows)]
mod imp {
    use crate::media::NowPlaying;
    use base64::Engine;
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session,
        GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    };
    use windows::Storage::Streams::DataReader;
    use windows::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED};
    use windows::Win32::System::Shutdown::LockWorkStation;
    use windows::Win32::System::SystemInformation::GetTickCount;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};

    pub struct Inner {
        manager: Option<Manager>,
        /// Portada ya convertida, para no releerla en cada consulta.
        art_cache: Option<(String, String)>,
        art_seq: u64,
        awake: bool,
        /// Último dato bueno: si Windows falla una consulta suelta, se repite
        /// durante unos segundos en vez de decir "no suena nada".
        last: Option<(NowPlaying, std::time::Instant)>,
    }

    fn manager() -> Option<Manager> {
        Manager::RequestAsync().ok()?.get().ok()
    }

    /// La sesión de la app indicada, o la actual si no se indica.
    fn session(m: &Manager, player: &str) -> Option<Session> {
        if !player.is_empty() {
            if let Ok(list) = m.GetSessions() {
                for s in list {
                    if s.SourceAppUserModelId().map(|id| id.to_string_lossy() == player).unwrap_or(false) {
                        return Some(s);
                    }
                }
            }
        }
        m.GetCurrentSession().ok()
    }

    /// FILETIME actual (intervalos de 100 ns desde 1601), como DateTime de WinRT.
    fn now_filetime() -> i64 {
        let unix = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos() as i64 / 100)
            .unwrap_or(0);
        unix + 116_444_736_000_000_000
    }

    impl Inner {
        pub fn new() -> Self {
            Self { manager: manager(), art_cache: None, art_seq: 0, awake: false, last: None }
        }

        pub fn now_playing(&mut self) -> Option<NowPlaying> {
            match self.read() {
                Some(np) => {
                    self.last = Some((np.clone(), std::time::Instant::now()));
                    Some(np)
                }
                None => match &self.last {
                    Some((np, at)) if at.elapsed() < std::time::Duration::from_secs(4) => Some(np.clone()),
                    _ => None,
                },
            }
        }

        fn read(&mut self) -> Option<NowPlaying> {
            if self.manager.is_none() {
                self.manager = manager();
            }
            let m = self.manager.as_ref()?;
            let s = m.GetCurrentSession().ok()?;
            let props = s.TryGetMediaPropertiesAsync().ok()?.get().ok()?;
            let title = props.Title().ok()?.to_string_lossy();
            if title.is_empty() {
                return None;
            }
            let artist = props.Artist().map(|a| a.to_string_lossy()).unwrap_or_default();
            let album = props.AlbumTitle().map(|a| a.to_string_lossy()).unwrap_or_default();
            let player = s.SourceAppUserModelId().map(|a| a.to_string_lossy()).unwrap_or_default();
            let playing = s
                .GetPlaybackInfo()
                .and_then(|i| i.PlaybackStatus())
                .map(|st| st == Status::Playing)
                .unwrap_or(false);

            // Windows da la posición del último momento en que se actualizó;
            // si está sonando, sumamos el tiempo transcurrido desde entonces.
            let (mut pos_ms, len_ms) = match s.GetTimelineProperties() {
                Ok(tl) => {
                    let pos = tl.Position().map(|t| t.Duration).unwrap_or(0) / 10_000;
                    let end = tl.EndTime().map(|t| t.Duration).unwrap_or(0) / 10_000;
                    let mut p = pos;
                    if playing {
                        if let Ok(upd) = tl.LastUpdatedTime() {
                            let elapsed = (now_filetime() - upd.UniversalTime) / 10_000;
                            if (0..6 * 3600 * 1000).contains(&elapsed) {
                                p += elapsed;
                            }
                        }
                    }
                    (p.max(0) as u64, end.max(0) as u64)
                }
                Err(_) => (0, 0),
            };
            if len_ms > 0 {
                pos_ms = pos_ms.min(len_ms);
            }

            let track_id = format!("{player}|{artist}|{title}");
            // A la interfaz solo le llega "nyxtra-art:<n>"; la imagen se pide
            // aparte con el comando get_cached_art cuando cambia.
            let art_url = match &self.art_cache {
                Some((id, url)) if *id == track_id => url.clone(),
                _ => {
                    let data = read_thumbnail(&props);
                    let url = match data {
                        Some(d) => {
                            self.art_seq += 1;
                            *super::ART.lock().unwrap() = Some(d);
                            format!("nyxtra-art:{}", self.art_seq)
                        }
                        None => String::new(),
                    };
                    // Si la app aún no ha publicado la portada, se reintenta
                    // en la siguiente consulta (no se guarda el vacío).
                    if !url.is_empty() {
                        self.art_cache = Some((track_id.clone(), url.clone()));
                    }
                    url
                }
            };

            Some(NowPlaying {
                player,
                track_id,
                title,
                artists: if artist.is_empty() { vec![] } else { vec![artist] },
                album,
                art_url,
                length_ms: len_ms,
                position_ms: pos_ms,
                status: if playing { "Playing".into() } else { "Paused".into() },
            })
        }

        pub fn player(&self, player: &str, action: &str) -> Result<(), String> {
            let m = manager().ok_or("sin controles multimedia")?;
            let s = session(&m, player).ok_or("ningún reproductor activo")?;
            let op = match action {
                "playpause" => s.TryTogglePlayPauseAsync(),
                "next" => s.TrySkipNextAsync(),
                "previous" => s.TrySkipPreviousAsync(),
                _ => return Err(format!("acción desconocida: {action}")),
            };
            op.and_then(|o| o.get()).map(|_| ()).map_err(|e| e.to_string())
        }

        pub fn seek(&self, player: &str, offset_ms: i64) -> Result<(), String> {
            let m = manager().ok_or("sin controles multimedia")?;
            let s = session(&m, player).ok_or("ningún reproductor activo")?;
            let pos = s.GetTimelineProperties().and_then(|t| t.Position()).map(|t| t.Duration).unwrap_or(0);
            let target = (pos + offset_ms.saturating_mul(10_000)).max(0);
            s.TryChangePlaybackPositionAsync(target)
                .and_then(|o| o.get())
                .map(|_| ())
                .map_err(|e| e.to_string())
        }

        pub fn idle_ms(&self) -> Option<u64> {
            let mut info = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
            unsafe {
                if !GetLastInputInfo(&mut info).as_bool() {
                    return None;
                }
                Some(GetTickCount().wrapping_sub(info.dwTime) as u64)
            }
        }

        pub fn lock(&self) -> Result<(), String> {
            unsafe { LockWorkStation() }.map_err(|e| e.to_string())
        }

        pub fn keep_awake(&mut self, on: bool) {
            if on == self.awake {
                return;
            }
            self.awake = on;
            unsafe {
                if on {
                    SetThreadExecutionState(ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED);
                } else {
                    SetThreadExecutionState(ES_CONTINUOUS);
                }
            }
        }
    }

    /// Lee la portada que publica la app y la devuelve como data URL.
    fn read_thumbnail(props: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionMediaProperties) -> Option<String> {
        let stream = props.Thumbnail().ok()?.OpenReadAsync().ok()?.get().ok()?;
        let size = stream.Size().ok()? as u32;
        if size == 0 || size > 8 * 1024 * 1024 {
            return None;
        }
        let reader = DataReader::CreateDataReader(&stream).ok()?;
        reader.LoadAsync(size).ok()?.get().ok()?;
        let mut buf = vec![0u8; size as usize];
        reader.ReadBytes(&mut buf).ok()?;
        let mime = match buf.get(..4)? {
            [0x89, b'P', b'N', b'G'] => "image/png",
            [0xFF, 0xD8, 0xFF, _] => "image/jpeg",
            _ => "image/png",
        };
        Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(buf)))
    }
}

// ======================================================================
// Otros sistemas: sin integración (la app funciona, pero sin datos).
// ======================================================================
#[cfg(not(any(target_os = "linux", windows)))]
mod imp {
    use crate::media::NowPlaying;
    pub struct Inner;
    impl Inner {
        pub fn new() -> Self { Self }
        pub fn now_playing(&mut self) -> Option<NowPlaying> { None }
        pub fn player(&self, _: &str, _: &str) -> Result<(), String> { Err("no disponible".into()) }
        pub fn seek(&self, _: &str, _: i64) -> Result<(), String> { Err("no disponible".into()) }
        pub fn idle_ms(&self) -> Option<u64> { None }
        pub fn lock(&self) -> Result<(), String> { Err("no disponible".into()) }
        pub fn keep_awake(&mut self, _: bool) {}
    }
}
