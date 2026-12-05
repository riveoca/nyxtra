//! Lectura y control de reproductores vía MPRIS (D-Bus), el estándar de Linux
//! que usan Spotify, spotifyd, navegadores, VLC, etc.

use crate::media::NowPlaying;
use std::collections::HashMap;
use zbus::blocking::{fdo::DBusProxy, proxy::Builder, Connection, Proxy};
use zbus::proxy::CacheProperties;
use zbus::zvariant::{OwnedValue, Value};

const PREFIX: &str = "org.mpris.MediaPlayer2.";
const PATH: &str = "/org/mpris/MediaPlayer2";
const IFACE: &str = "org.mpris.MediaPlayer2.Player";

fn player_proxy<'a>(conn: &'a Connection, name: &'a str) -> zbus::Result<Proxy<'a>> {
    // Sin caché: "Position" no emite señales de cambio, hay que pedirla cada vez.
    Builder::new(conn)
        .destination(name)?
        .path(PATH)?
        .interface(IFACE)?
        .cache_properties(CacheProperties::No)
        .build()
}

pub fn list_players(conn: &Connection) -> Vec<String> {
    let Ok(dbus) = DBusProxy::new(conn) else { return vec![] };
    let Ok(names) = dbus.list_names() else { return vec![] };
    names
        .into_iter()
        .map(|n| n.to_string())
        .filter(|n| n.starts_with(PREFIX))
        .collect()
}

fn value_to_string(v: &Value) -> Option<String> {
    match v {
        Value::Str(s) => Some(s.to_string()),
        Value::ObjectPath(p) => Some(p.to_string()),
        Value::Value(inner) => value_to_string(inner),
        _ => None,
    }
}

fn value_to_u64(v: &Value) -> Option<u64> {
    match v {
        Value::I64(n) => Some((*n).max(0) as u64),
        Value::U64(n) => Some(*n),
        Value::I32(n) => Some((*n).max(0) as u64),
        Value::U32(n) => Some(*n as u64),
        Value::F64(n) => Some(n.max(0.0) as u64),
        Value::Value(inner) => value_to_u64(inner),
        _ => None,
    }
}

fn value_to_strings(v: &Value) -> Vec<String> {
    match v {
        Value::Array(a) => a.iter().filter_map(value_to_string).collect(),
        Value::Value(inner) => value_to_strings(inner),
        other => value_to_string(other).into_iter().collect(),
    }
}

fn read_player(conn: &Connection, name: &str) -> Option<NowPlaying> {
    let proxy = player_proxy(conn, name).ok()?;
    let status: String = proxy.get_property("PlaybackStatus").ok()?;
    let meta: HashMap<String, OwnedValue> = proxy.get_property("Metadata").ok()?;
    let position_us: i64 = proxy.get_property("Position").unwrap_or(0);

    let get = |k: &str| meta.get(k).map(|v| &**v);
    let title = get("xesam:title").and_then(value_to_string).unwrap_or_default();
    if title.is_empty() {
        return None;
    }
    Some(NowPlaying {
        player: name.to_string(),
        track_id: get("mpris:trackid").and_then(value_to_string).unwrap_or_default(),
        title,
        artists: get("xesam:artist").map(value_to_strings).unwrap_or_default(),
        album: get("xesam:album").and_then(value_to_string).unwrap_or_default(),
        art_url: get("mpris:artUrl").and_then(value_to_string).unwrap_or_default(),
        length_ms: get("mpris:length").and_then(value_to_u64).unwrap_or(0) / 1000,
        position_ms: (position_us.max(0) as u64) / 1000,
        status,
    })
}

/// Elige el reproductor más relevante: primero el que está sonando
/// (dando preferencia a Spotify), si no, el último pausado.
pub fn now_playing(conn: &Connection) -> Option<NowPlaying> {
    let mut players: Vec<NowPlaying> = list_players(conn)
        .iter()
        .filter_map(|n| read_player(conn, n))
        .collect();
    let rank = |p: &NowPlaying| {
        let playing = if p.status == "Playing" { 0 } else { 2 };
        let spotify = if p.player.to_lowercase().contains("spotify") { 0 } else { 1 };
        playing + spotify
    };
    players.sort_by_key(rank);
    players.into_iter().next()
}

/// Avanza o retrocede `offset_us` microsegundos (negativo = atrás; si se pasa
/// del principio, el reproductor va al segundo 0).
pub fn seek(conn: &Connection, player: &str, offset_us: i64) -> Result<(), String> {
    let proxy = player_proxy(conn, player).map_err(|e| e.to_string())?;
    proxy
        .call_method("Seek", &(offset_us,))
        .map(|_| ())
        .map_err(|e| e.to_string())
}

pub fn call(conn: &Connection, player: &str, method: &str) -> Result<(), String> {
    let proxy = player_proxy(conn, player).map_err(|e| e.to_string())?;
    proxy
        .call_method(method, &())
        .map(|_| ())
        .map_err(|e| e.to_string())
}
