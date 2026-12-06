//! Letras desde LRCLIB (https://lrclib.net), base de datos abierta.
//!
//! Spotify da artista y título limpios, pero YouTube (y otros) mandan cosas
//! como "Artista - Canción (Official Video)" con el canal como artista, así que
//! antes de buscar limpiamos el título y probamos varias combinaciones.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Lyrics {
    /// Identificador en LRCLIB (para poder descartar una letra equivocada).
    #[serde(default)]
    pub id: Option<u64>,
    #[serde(default)]
    pub synced_lyrics: Option<String>,
    #[serde(default)]
    pub plain_lyrics: Option<String>,
    #[serde(default)]
    pub duration: Option<f64>,
    #[serde(default)]
    pub instrumental: bool,
    /// Formato nuevo de LRCLIB (YAML) que puede traer el tiempo de cada palabra.
    #[serde(default, skip_serializing)]
    pub lyricsfile: Option<String>,
    #[serde(default)]
    pub has_word_sync: bool,
    /// Versos con tiempos por palabra, ya extraídos del lyricsfile.
    #[serde(default)]
    pub word_lines: Vec<WordLine>,
    /// De dónde viene: "lrclib" o "netease".
    #[serde(default)]
    pub source: String,
}

/// En el YAML de LRCLIB una palabra como `no`, `true` o `2020` puede venir
/// sin comillas y leerse como lógico o número; si se exigiera un String, la
/// canción entera perdería los tiempos por palabra. Se acepta cualquier valor
/// simple y se convierte a texto.
fn any_text<'de, D: serde::Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    let v = serde_yaml::Value::deserialize(d)?;
    Ok(match v {
        serde_yaml::Value::String(s) => s,
        serde_yaml::Value::Bool(b) => b.to_string(),
        serde_yaml::Value::Number(n) => n.to_string(),
        serde_yaml::Value::Null => String::new(),
        other => serde_yaml::to_string(&other).unwrap_or_default().trim().to_string(),
    })
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct WordLine {
    #[serde(deserialize_with = "any_text", default)]
    pub text: String,
    pub start_ms: u64,
    #[serde(default)]
    pub end_ms: Option<u64>,
    #[serde(default)]
    pub words: Vec<Word>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Word {
    #[serde(deserialize_with = "any_text", default)]
    pub text: String,
    pub start_ms: u64,
}

#[derive(Deserialize)]
struct LyricsFile {
    #[serde(default)]
    lines: Vec<WordLine>,
}

impl Lyrics {
    /// Extrae los tiempos por palabra si los hay.
    fn with_words(mut self) -> Self {
        if self.source.is_empty() {
            self.source = "lrclib".into();
        }
        if let Some(lf) = self.lyricsfile.take() {
            if let Ok(f) = serde_yaml::from_str::<LyricsFile>(&lf) {
                if f.lines.iter().any(|l| !l.words.is_empty()) {
                    self.word_lines = f.lines;
                }
            }
        }
        self
    }
    fn word_synced(&self) -> bool {
        self.has_word_sync || self.lyricsfile.as_deref().is_some_and(|f| f.contains("words:"))
    }
    fn has_synced(&self) -> bool {
        self.synced_lyrics.as_deref().is_some_and(|s| !s.trim().is_empty())
    }
    fn has_any(&self) -> bool {
        self.has_synced() || self.plain_lyrics.as_deref().is_some_and(|s| !s.trim().is_empty())
    }
}

const UA: &str = "nyxtra/0.1 (desktop lyrics viewer)";

/// Palabras que delatan "ruido" entre paréntesis: (Official Video), [Letra]...
const NOISE: &[&str] = &[
    "official", "oficial", "video", "vídeo", "visualizer", "visualiser", "lyric", "letra",
    "audio", "hd", "4k", "mv", "remaster", "live", "en vivo", "animado", "animated", "clip",
    "challenge", "explicit", "prod",
];

fn strip_noise(s: &str) -> String {
    let mut out = String::new();
    let mut chars = s.chars().peekable();
    while let Some(c) = chars.next() {
        let close = match c {
            '(' => Some(')'),
            '[' => Some(']'),
            '【' => Some('】'),
            _ => None,
        };
        if let Some(close) = close {
            let inner: String = chars.by_ref().take_while(|&x| x != close).collect();
            let low = inner.to_lowercase();
            if !NOISE.iter().any(|w| low.contains(w)) {
                out.push(c);
                out.push_str(&inner);
                out.push(close);
            }
        } else {
            out.push(c);
        }
    }
    // Quita sufijos tipo "| Canal" y espacios dobles.
    let out = out.split(" | ").next().unwrap_or("").to_string();
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Devuelve combinaciones (artista, título) a probar, de más a menos probable.
pub fn candidates(artist: &str, title: &str) -> Vec<(String, String)> {
    let artist = artist.trim_end_matches(" - Topic").trim().to_string();
    let clean_title = strip_noise(title);
    let mut out: Vec<(String, String)> = Vec::new();
    let mut push = |a: &str, t: &str| {
        let (a, t) = (a.trim().to_string(), t.trim().to_string());
        if !t.is_empty() && !out.iter().any(|(x, y)| x.eq_ignore_ascii_case(&a) && y.eq_ignore_ascii_case(&t)) {
            out.push((a, t));
        }
    };

    for sep in [" - ", " – ", " — "] {
        if let Some((left, right)) = clean_title.split_once(sep) {
            // "Artista - Canción": la parte izquierda suele ser el artista real.
            push(left, right);
            if !artist.is_empty() {
                push(&artist, right);
            }
            break;
        }
    }
    push(&artist, &clean_title);
    push(&artist, title);
    out
}

pub async fn fetch(artist: &str, title: &str, album: &str, duration_s: f64, exclude: &[u64]) -> Result<Option<Lyrics>, String> {
    let allowed = |l: &Lyrics| !l.id.is_some_and(|id| exclude.contains(&id));
    let client = reqwest::Client::builder()
        .user_agent(UA)
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;

    let close = |l: &Lyrics| match (l.duration, duration_s > 0.0) {
        (Some(d), true) => (d - duration_s).abs() <= 4.0,
        _ => true,
    };
    // Preferencia: tiempo por palabra > tiempo por verso > letra sin tiempos.
    let mut synced_fallback: Option<Lyrics> = None;
    let mut plain_fallback: Option<Lyrics> = None;
    let cands = candidates(artist, title);

    // 1) Búsqueda exacta con cada combinación.
    for (a, t) in &cands {
        let mut q: Vec<(&str, String)> = vec![("artist_name", a.clone()), ("track_name", t.clone())];
        if !album.is_empty() {
            q.push(("album_name", album.to_string()));
        }
        if duration_s > 0.0 {
            q.push(("duration", format!("{}", duration_s.round() as u64)));
        }
        let Ok(res) = client.get("https://lrclib.net/api/get").query(&q).send().await else { continue };
        if !res.status().is_success() {
            continue;
        }
        if let Ok(l) = res.json::<Lyrics>().await {
            if !allowed(&l) {
                continue;
            }
            if l.has_synced() && l.word_synced() {
                return Ok(Some(l.with_words()));
            }
            if l.has_synced() && synced_fallback.is_none() {
                synced_fallback = Some(l);
            } else if l.has_any() && plain_fallback.is_none() {
                plain_fallback = Some(l);
            }
        }
    }

    // 2) Búsqueda libre: entre las de duración parecida, la más cercana y,
    //    a poder ser, con tiempo por palabra.
    for (a, t) in cands.iter().take(2) {
        let q = format!("{a} {t}");
        let mut list: Vec<Lyrics> = match client.get("https://lrclib.net/api/search").query(&[("q", q.trim())]).send().await {
            Ok(r) => r.json().await.unwrap_or_default(),
            Err(_) => continue,
        };
        list.retain(|l| allowed(l) && close(l));
        list.sort_by(|x, y| {
            let dx = x.duration.map_or(99.0, |d| (d - duration_s).abs());
            let dy = y.duration.map_or(99.0, |d| (d - duration_s).abs());
            dx.partial_cmp(&dy).unwrap_or(std::cmp::Ordering::Equal)
        });
        if let Some(l) = list.iter().find(|l| l.has_synced() && l.word_synced()) {
            return Ok(Some(l.clone().with_words()));
        }
        if synced_fallback.is_none() {
            synced_fallback = list.iter().find(|l| l.has_synced()).cloned();
        }
        if plain_fallback.is_none() {
            plain_fallback = list.into_iter().find(|l| l.has_any());
        }
    }

    if let Some(l) = synced_fallback {
        return Ok(Some(l.with_words()));
    }

    // 3) Respaldo no oficial: NetEase Cloud Music. Tiene mucha música latina
    //    con letra sincronizada. Si falla o no la tiene, seguimos sin ella.
    if let Some(l) = netease(&client, &cands, duration_s, exclude).await {
        return Ok(Some(l));
    }

    Ok(plain_fallback.map(Lyrics::with_words))
}

// ---------- NetEase (API no oficial) ----------

/// Los ids de NetEase se marcan con este bit para no confundirlos con los de
/// LRCLIB al descartar letras ("letra incorrecta"). Por debajo de 2^53 para
/// que JavaScript no pierda precisión con el número.
const NETEASE_TAG: u64 = 1 << 50;
const BROWSER_UA: &str = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

#[derive(Deserialize)]
struct NeSearch {
    result: Option<NeResult>,
}
#[derive(Deserialize)]
struct NeResult {
    #[serde(default)]
    songs: Vec<NeSong>,
}
#[derive(Deserialize)]
struct NeSong {
    id: u64,
    name: String,
    #[serde(default)]
    artists: Vec<NeArtist>,
    #[serde(default)]
    duration: u64, // ms
}
#[derive(Deserialize)]
struct NeArtist {
    name: String,
}
#[derive(Deserialize)]
struct NeLyric {
    lrc: Option<NeLrc>,
}
#[derive(Deserialize)]
struct NeLrc {
    #[serde(default)]
    lyric: String,
}

fn norm(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric() || c.is_whitespace())
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// Quita los créditos que NetEase mete al principio ("作曲 : ...", "编曲：...").
fn strip_credits(lrc: &str) -> String {
    lrc.lines()
        .filter(|line| {
            let text = line.rsplit(']').next().unwrap_or("").trim();
            let head: String = text.chars().take(14).collect();
            let is_credit = (head.contains(':') || head.contains('：'))
                && head.chars().any(|c| ('\u{4e00}'..='\u{9fff}').contains(&c));
            !is_credit
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// Solo NetEase (para el diagnóstico --lyrics-test ... netease).
pub async fn fetch_netease_only(artist: &str, title: &str, duration_s: f64) -> Option<Lyrics> {
    let client = reqwest::Client::builder().timeout(std::time::Duration::from_secs(10)).build().ok()?;
    netease(&client, &candidates(artist, title), duration_s, &[]).await
}

async fn netease(client: &reqwest::Client, cands: &[(String, String)], duration_s: f64, exclude: &[u64]) -> Option<Lyrics> {
    for (artist, title) in cands.iter().take(2) {
        let q = format!("{title} {artist}");
        let res: NeSearch = client
            .get("https://music.163.com/api/search/get")
            .header("User-Agent", BROWSER_UA)
            .header("Referer", "https://music.163.com/")
            .query(&[("s", q.trim()), ("type", "1"), ("limit", "10")])
            .send()
            .await
            .ok()?
            .json()
            .await
            .ok()?;
        let songs = res.result.map(|r| r.songs).unwrap_or_default();

        let (nt, na) = (norm(title), norm(artist));
        let mut matches: Vec<&NeSong> = songs
            .iter()
            .filter(|s| norm(&s.name) == nt || norm(&s.name).starts_with(&nt))
            .filter(|s| na.is_empty() || s.artists.iter().any(|a| norm(&a.name) == na || norm(&a.name).contains(&na)))
            .filter(|s| !exclude.contains(&(s.id | NETEASE_TAG)))
            .collect();
        // La duración más parecida primero (los vídeos de YouTube suelen durar algo más).
        matches.sort_by_key(|s| ((s.duration as f64 / 1000.0 - duration_s).abs() * 10.0) as u64);
        let Some(song) = matches.into_iter().find(|s| duration_s <= 0.0 || (s.duration as f64 / 1000.0 - duration_s).abs() <= 30.0) else {
            continue;
        };

        let lyr: NeLyric = client
            .get("https://music.163.com/api/song/lyric")
            .header("User-Agent", BROWSER_UA)
            .header("Referer", "https://music.163.com/")
            .query(&[("id", song.id.to_string().as_str()), ("lv", "1"), ("kv", "1"), ("tv", "-1")])
            .send()
            .await
            .ok()?
            .json()
            .await
            .ok()?;
        let lrc = strip_credits(&lyr.lrc.map(|l| l.lyric).unwrap_or_default());
        // Solo nos sirve si trae tiempos.
        if lrc.lines().filter(|l| l.starts_with('[') && l.contains(']') && !l.trim_end().ends_with(']')).count() < 3 {
            continue;
        }
        return Some(Lyrics {
            id: Some(song.id | NETEASE_TAG),
            synced_lyrics: Some(lrc),
            duration: Some(song.duration as f64 / 1000.0),
            source: "netease".into(),
            ..Default::default()
        });
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn youtube_titles() {
        let c = candidates("3AM", "3AM - 3AM (Visualizer)");
        assert_eq!(c[0], ("3AM".into(), "3AM".into()));
        let c = candidates("Bad Bunny - Topic", "DtMF");
        assert_eq!(c[0], ("Bad Bunny".into(), "DtMF".into()));
        let c = candidates("Canal", "Artista - Canción [Letra] (Video Oficial) | Canal");
        assert_eq!(c[0], ("Artista".into(), "Canción".into()));
        let c = candidates("Queen", "Bohemian Rhapsody (Live Aid)");
        assert_eq!(c[0], ("Queen".into(), "Bohemian Rhapsody".into()));
        let c = candidates("Artista", "Canción (feat. Otro)");
        assert_eq!(c[0], ("Artista".into(), "Canción (feat. Otro)".into()));
    }
}
