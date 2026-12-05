//! Lo que está sonando, igual en todos los sistemas.

use serde::Serialize;

#[derive(Debug, Clone, Serialize, Default, PartialEq)]
pub struct NowPlaying {
    /// Identificador del reproductor (Linux: nombre D-Bus MPRIS;
    /// Windows: id de la app en los controles multimedia del sistema).
    pub player: String,
    pub track_id: String,
    pub title: String,
    pub artists: Vec<String>,
    pub album: String,
    /// URL de la portada: https://, file:// o data: (ya en base64).
    pub art_url: String,
    pub length_ms: u64,
    pub position_ms: u64,
    /// "Playing" | "Paused" | "Stopped"
    pub status: String,
}
