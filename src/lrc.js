// Lectura de letras en formato LRC: "[mm:ss.xx]texto".
// Devuelve [{ start: segundos, text }] ordenado por tiempo.
window.parseLRC = function parseLRC(lrc) {
  if (!lrc) return [];
  const out = [];
  const stamp = /\[(\d{1,2}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
  for (const raw of lrc.split(/\r?\n/)) {
    const times = [];
    let m;
    stamp.lastIndex = 0;
    while ((m = stamp.exec(raw))) {
      times.push(parseInt(m[1], 10) * 60 + parseFloat(m[2].replace(':', '.')));
    }
    if (!times.length) continue;
    const text = raw
      .replace(stamp, '')
      .replace(/<\d{1,2}:\d{1,2}(?:\.\d{1,3})?>/g, '') // marcas por palabra (LRC extendido)
      .trim();
    for (const t of times) out.push({ start: t, text });
  }
  return out.sort((a, b) => a.start - b.start);
};
