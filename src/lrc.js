// Lectura de letras en formato LRC: "[mm:ss.xx]texto".
// Devuelve [{ start: segundos, text }] ordenado por tiempo.
//
// Adaptado a lo que trae LRCLIB en la práctica (revisado sobre ~370 letras):
// - espacios al inicio del verso y saltos de línea de Windows (\r\n);
// - versos vacíos (pausas instrumentales): se conservan con texto "";
// - líneas sin marca de tiempo dentro de una letra sincronizada: son la
//   continuación del verso anterior, así que se le añaden;
// - varias marcas en un mismo verso ("[00:10.00][01:20.00]Estribillo"):
//   el verso se repite en cada tiempo;
// - etiquetas como [ar:], [ti:] o [offset:+250]; el offset se aplica;
// - marcas por palabra del LRC extendido (<00:12.34>), que se quitan;
// - minutos de más de dos cifras y milésimas de tres.
window.parseLRC = function parseLRC(lrc) {
  if (!lrc) return [];
  const stamp = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
  const tag = /^\s*\[([a-z#]+):([^\]]*)\]\s*$/i;
  let offset = 0;
  const out = [];
  let lastGroup = null; // versos creados por la última línea con tiempo

  for (const raw of lrc.split(/\r?\n/)) {
    const t = tag.exec(raw);
    if (t && !/^\d/.test(t[1])) {
      if (t[1].toLowerCase() === 'offset') offset = (parseInt(t[2], 10) || 0) / 1000;
      continue;
    }
    const times = [];
    let m;
    stamp.lastIndex = 0;
    while ((m = stamp.exec(raw))) {
      times.push(parseInt(m[1], 10) * 60 + parseFloat(m[2].replace(':', '.')));
    }
    const text = raw
      .replace(stamp, '')
      .replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!times.length) {
      // Continuación del verso anterior (o basura antes del primero).
      if (text && lastGroup) for (const L of lastGroup) L.text = (L.text + ' ' + text).trim();
      continue;
    }
    lastGroup = times.map((s) => ({ start: Math.max(0, s - offset), text }));
    out.push(...lastGroup);
  }
  return out.sort((a, b) => a.start - b.start);
};
