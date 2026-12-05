//! Integración con la sesión de GNOME: bloquear la pantalla y evitar que se
//! apague mientras se muestra el modo ambiente con música.

use zbus::blocking::Connection;

/// Bloquea la sesión (pide la contraseña al volver).
pub fn lock(conn: &Connection) -> Result<(), String> {
    conn.call_method(
        Some("org.gnome.ScreenSaver"),
        "/org/gnome/ScreenSaver",
        Some("org.gnome.ScreenSaver"),
        "Lock",
        &(),
    )
    .map(|_| ())
    .or_else(|_| {
        // Otros escritorios: pedírselo a systemd-logind.
        std::process::Command::new("loginctl")
            .arg("lock-session")
            .status()
            .map(|_| ())
            .map_err(|e| e.to_string())
    })
}

/// Pide a GNOME que no considere la sesión inactiva (no apagar pantalla).
/// Devuelve una "cookie" para retirarlo después.
pub fn inhibit_idle(conn: &Connection) -> Option<u32> {
    const IDLE: u32 = 8;
    conn.call_method(
        Some("org.gnome.SessionManager"),
        "/org/gnome/SessionManager",
        Some("org.gnome.SessionManager"),
        "Inhibit",
        &("nyxtra", 0u32, "Mostrando el modo ambiente con música", IDLE),
    )
    .ok()?
    .body()
    .deserialize::<u32>()
    .ok()
}

pub fn uninhibit(conn: &Connection, cookie: u32) {
    let _ = conn.call_method(
        Some("org.gnome.SessionManager"),
        "/org/gnome/SessionManager",
        Some("org.gnome.SessionManager"),
        "Uninhibit",
        &(cookie,),
    );
}
