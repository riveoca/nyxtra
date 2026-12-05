//! Tiempo de inactividad del usuario (sin tocar ratón ni teclado).
//! En GNOME (también en Wayland) lo da Mutter por D-Bus.

use zbus::blocking::{proxy::Builder, Connection, Proxy};
use zbus::proxy::CacheProperties;

pub struct IdleMonitor<'a> {
    proxy: Option<Proxy<'a>>,
}

impl<'a> IdleMonitor<'a> {
    pub fn new(conn: &'a Connection) -> Self {
        let proxy = Builder::new(conn)
            .destination("org.gnome.Mutter.IdleMonitor")
            .and_then(|b| b.path("/org/gnome/Mutter/IdleMonitor/Core"))
            .and_then(|b| b.interface("org.gnome.Mutter.IdleMonitor"))
            .map(|b| b.cache_properties(CacheProperties::No))
            .and_then(|b| b.build())
            .ok();
        Self { proxy }
    }

    /// Milisegundos sin actividad, o None si el escritorio no lo soporta.
    pub fn idle_ms(&self) -> Option<u64> {
        self.proxy.as_ref()?.call("GetIdletime", &()).ok()
    }
}
