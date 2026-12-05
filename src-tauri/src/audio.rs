//! Análisis del audio que está sonando, para que los efectos reaccionen a la
//! música. Se capturan las muestras de la salida de audio (no se guardan),
//! se pasan a mono a baja frecuencia y ~30 veces por segundo se calcula:
//! graves, medios, agudos, volumen, golpes (beats) y un espectro de 16 bandas.
//!
//! - Linux: `pw-record` (PipeWire) grabando lo que suena por los altavoces.
//! - Windows: WASAPI en modo "loopback" (vía cpal), lo mismo.

use serde::Serialize;

pub const BANDS: usize = 16;

#[derive(Debug, Clone, Copy, Serialize, Default)]
pub struct Levels {
    pub bass: f32,
    pub mid: f32,
    pub high: f32,
    pub level: f32,
    pub beat: bool,
    /// Espectro en 16 bandas (de graves a agudos), cada una 0..1.
    pub bands: [f32; BANDS],
}

/// Analizador independiente del sistema: recibe muestras mono y devuelve
/// niveles cada bloque (~33 ms).
pub struct Spectrum {
    block: Vec<f32>,
    fill: usize,
    hann: Vec<f32>,
    coeffs: [f32; BANDS],
    a_low: f32,
    a_high: f32,
    lp: f32,
    lp2: f32,
    hp_lp: f32,
    avg: [f32; 3],
    band_avg: [f32; BANDS],
    since_beat: u32,
}

impl Spectrum {
    pub fn new(rate: u32) -> Self {
        let rate_f = rate as f32;
        let n = (rate / 30).max(64) as usize;
        let tau = 2.0 * std::f32::consts::PI;
        let hann = (0..n).map(|i| 0.5 - 0.5 * (tau * i as f32 / (n - 1) as f32).cos()).collect();
        // Frecuencias centrales en escala logarítmica, por debajo de Nyquist.
        let (lo, hi) = (55.0f32, (rate_f * 0.42).min(4800.0));
        let mut coeffs = [0.0; BANDS];
        for (i, c) in coeffs.iter_mut().enumerate() {
            let f = lo * (hi / lo).powf(i as f32 / (BANDS - 1) as f32);
            *c = 2.0 * (tau * f / rate_f).cos();
        }
        let one_pole = |cut: f32| {
            let dt = 1.0 / rate_f;
            let rc = 1.0 / (tau * cut);
            dt / (rc + dt)
        };
        Self {
            block: vec![0.0; n],
            fill: 0,
            hann,
            coeffs,
            a_low: one_pole(160.0),
            a_high: one_pole(2500.0),
            lp: 0.0,
            lp2: 0.0,
            hp_lp: 0.0,
            avg: [0.02; 3],
            band_avg: [0.002; BANDS],
            since_beat: 99,
        }
    }

    /// Añade muestras; llama a `out` por cada bloque completo analizado.
    pub fn push(&mut self, samples: &[f32], mut out: impl FnMut(Levels)) {
        for &x in samples {
            self.block[self.fill] = x;
            self.fill += 1;
            if self.fill == self.block.len() {
                self.fill = 0;
                out(self.analyze());
            }
        }
    }

    fn analyze(&mut self) -> Levels {
        let n = self.block.len() as f32;
        let (mut eb, mut em, mut eh, mut et) = (0.0f32, 0.0f32, 0.0f32, 0.0f32);
        for &x in &self.block {
            // Filtros de un polo para separar bandas (barato, sin FFT).
            self.lp += self.a_low * (x - self.lp);
            self.lp2 += self.a_low * (self.lp - self.lp2);
            self.hp_lp += self.a_high * (x - self.hp_lp);
            let high = x - self.hp_lp;
            let mid = self.hp_lp - self.lp2;
            eb += self.lp2 * self.lp2;
            em += mid * mid;
            eh += high * high;
            et += x * x;
        }
        let (b, m, h, t) = ((eb / n).sqrt(), (em / n).sqrt(), (eh / n).sqrt(), (et / n).sqrt());

        // Golpe: los graves saltan claramente por encima de su media reciente.
        let beat = self.since_beat > 7 && b > self.avg[0] * 1.45 && b > 0.02;
        self.since_beat = if beat { 0 } else { self.since_beat + 1 };
        for (a, v) in self.avg.iter_mut().zip([b, m, h]) {
            *a += 0.02 * (v - *a);
        }
        let norm = |v: f32, avg: f32| (v / (avg * 2.2).max(0.004)).min(1.0);

        // Espectro: algoritmo de Goertzel (mucho más barato que una FFT para
        // 16 frecuencias), con ventana de Hann precalculada.
        let mut bands = [0.0f32; BANDS];
        for k in 0..BANDS {
            let c = self.coeffs[k];
            let (mut s1, mut s2) = (0.0f32, 0.0f32);
            for (x, w) in self.block.iter().zip(&self.hann) {
                let s0 = x * w + c * s1 - s2;
                s2 = s1;
                s1 = s0;
            }
            let e = (s1 * s1 + s2 * s2 - c * s1 * s2).max(0.0).sqrt() / n;
            self.band_avg[k] += 0.015 * (e - self.band_avg[k]);
            bands[k] = (e / (self.band_avg[k] * 2.4).max(0.0008)).min(1.0);
        }

        Levels {
            bass: norm(b, self.avg[0]),
            mid: norm(m, self.avg[1]),
            high: norm(h, self.avg[2]),
            level: (t * 3.0).min(1.0),
            beat,
            bands,
        }
    }
}

/// Captura y analiza mientras `keep_going()` diga que sí. Devuelve false si
/// no se pudo empezar a capturar.
pub fn run(keep_going: impl FnMut() -> bool, on_levels: impl FnMut(Levels)) -> bool {
    imp::run(keep_going, on_levels)
}

#[cfg(target_os = "linux")]
mod imp {
    use super::{Levels, Spectrum};
    use std::io::Read;
    use std::process::{Command, Stdio};

    const RATE: u32 = 11025;

    pub fn run(mut keep_going: impl FnMut() -> bool, mut on_levels: impl FnMut(Levels)) -> bool {
        let Ok(mut child) = Command::new("pw-record")
            .args([
                "-P", "{ stream.capture.sink=true node.name=nyxtra-visualizer media.role=Music }",
                "--rate", &RATE.to_string(),
                "--channels", "1",
                "--format", "s16",
                "-",
            ])
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
        else {
            return false;
        };
        let Some(mut out) = child.stdout.take() else { return false };
        let mut spec = Spectrum::new(RATE);
        let mut buf = vec![0u8; 512];
        let mut samples = Vec::with_capacity(256);
        while keep_going() {
            if out.read_exact(&mut buf).is_err() {
                break;
            }
            samples.clear();
            samples.extend(buf.chunks_exact(2).map(|c| i16::from_le_bytes([c[0], c[1]]) as f32 / 32768.0));
            spec.push(&samples, &mut on_levels);
        }
        let _ = child.kill();
        let _ = child.wait();
        true
    }
}

#[cfg(windows)]
mod imp {
    use super::{Levels, Spectrum};
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    use std::sync::mpsc;
    use std::time::Duration;

    pub fn run(mut keep_going: impl FnMut() -> bool, mut on_levels: impl FnMut(Levels)) -> bool {
        // En WASAPI, abrir un flujo de *entrada* sobre el dispositivo de
        // *salida* da el "loopback": lo que suena por los altavoces.
        let host = cpal::default_host();
        let Some(dev) = host.default_output_device() else { return false };
        let Ok(cfg) = dev.default_output_config() else { return false };
        let channels = cfg.channels() as usize;
        let rate = cfg.sample_rate().0;
        let decim = (rate / 11025).max(1) as usize;
        let (tx, rx) = mpsc::sync_channel::<Vec<f32>>(64);

        // Pasa a mono y reduce la frecuencia (promediando) antes de enviar.
        fn mono(data: &[f32], channels: usize, decim: usize) -> Vec<f32> {
            let frames: Vec<f32> = data.chunks(channels).map(|f| f.iter().sum::<f32>() / channels as f32).collect();
            frames.chunks(decim).map(|c| c.iter().sum::<f32>() / c.len() as f32).collect()
        }
        let err = |e| eprintln!("nyxtra: audio: {e}");
        let stream = match cfg.sample_format() {
            cpal::SampleFormat::F32 => {
                let tx = tx.clone();
                dev.build_input_stream(&cfg.into(), move |d: &[f32], _: &_| { let _ = tx.try_send(mono(d, channels, decim)); }, err, None)
            }
            cpal::SampleFormat::I16 => {
                let tx = tx.clone();
                dev.build_input_stream(
                    &cfg.into(),
                    move |d: &[i16], _: &_| {
                        let f: Vec<f32> = d.iter().map(|&s| s as f32 / 32768.0).collect();
                        let _ = tx.try_send(mono(&f, channels, decim));
                    },
                    err,
                    None,
                )
            }
            _ => return false,
        };
        let Ok(stream) = stream else { return false };
        if stream.play().is_err() {
            return false;
        }
        let mut spec = Spectrum::new(rate / decim as u32);
        while keep_going() {
            match rx.recv_timeout(Duration::from_millis(300)) {
                Ok(chunk) => spec.push(&chunk, &mut on_levels),
                Err(mpsc::RecvTimeoutError::Timeout) => {} // silencio: WASAPI no envía nada
                Err(_) => break,
            }
        }
        true
    }
}

#[cfg(not(any(target_os = "linux", windows)))]
mod imp {
    use super::Levels;
    pub fn run(_: impl FnMut() -> bool, _: impl FnMut(Levels)) -> bool {
        false
    }
}
