// Interfaz compartida por la ventana principal y el modo ambiente.
(function () {
  const params = new URLSearchParams(location.search);
  const MODE = params.has('ambient') ? 'ambient' : document.body.dataset.mode || 'window';
  document.body.dataset.mode = MODE;
  const TAURI = window.__TAURI__;
  const DEMO = !TAURI;

  const ICONS = {
    prev: '<path d="M6 6h2v12H6zM9.5 12l8.5 6V6z"/>',
    next: '<path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z"/>',
    play: '<path d="M8 5v14l11-7z"/>',
    pause: '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>',
    moon: '<path d="M12.3 2a8 8 0 1 0 9.7 9.7A7 7 0 0 1 12.3 2z"/>',
    gear: '<path d="M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.6 7.6 0 0 0-1.7-1L15 3h-4l-.4 2.6a7.6 7.6 0 0 0-1.7 1l-2.5-1-2 3.5L6.5 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.6 7.6 0 0 0 1.7 1L11 21h4l.4-2.6a7.6 7.6 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"/>',
  };
  const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

  document.body.insertAdjacentHTML('afterbegin', `
    <div id="bg"><canvas class="bgc"></canvas><canvas class="bgc"></canvas></div>
    <canvas id="dust"></canvas>
    <canvas id="sky"></canvas>
    <header id="clock"><div id="date"></div><div id="time"></div></header>
    <footer id="now" hidden>
      <img id="art" alt="">
      <div class="meta">
        <div id="title"></div>
        <div id="artist"></div>
        <div class="bar"><div id="progress"></div></div>
        <div class="times"><span id="t-cur">0:00</span><span id="t-left">-0:00</span></div>
      </div>
      <div id="controls" class="only-window">
        <button id="prev" title="Anterior">${svg('prev')}</button>
        <button id="play" title="Reproducir / pausar">${svg('play')}</button>
        <button id="next" title="Siguiente">${svg('next')}</button>
      </div>
    </footer>
    <div id="empty" hidden>Pon música en Spotify (o cualquier reproductor) y aparecerá aquí.</div>
    <div id="lyrics-list" aria-hidden="true"><div id="lyrics-track"></div></div>
    <div id="edge-glow"></div>
    <div id="flash"></div>
    <div id="tools" class="only-window">
      <div id="sync-adj" title="Ajustar la letra solo para esta canción" hidden>
        <button type="button" id="sync-minus" class="mini">−</button>
        <span id="sync-val">0,0 s</span>
        <button type="button" id="sync-plus" class="mini">+</button>
      </div>
      <button id="wrong-btn" class="text-btn" title="Esta letra no es de esta canción: buscar otra" hidden>Letra incorrecta</button>
      <button id="ambient-btn" title="Probar modo ambiente">${svg('moon')}</button>
      <button id="settings-btn" title="Ajustes">${svg('gear')}</button>
    </div>
    <form id="settings" class="only-window" hidden>
      <h2>Modo ambiente</h2>
      <label class="row"><input type="checkbox" name="enabled"> Activar al estar inactivo</label>
      <label class="row">Tras <input type="number" name="idleSeconds" min="5" max="3600" step="5"> segundos sin tocar nada</label>
      <label class="row"><input type="checkbox" name="onlyWhenPlaying"> Solo si hay música sonando</label>
      <label class="row"><input type="checkbox" name="lockOnExit"> Pedir contraseña al volver (bloquear)</label>
      <label class="row"><input type="checkbox" name="keepScreenOn"> No apagar la pantalla mientras suena música</label>
      <p class="hint">Al mover el ratón o pulsar una tecla se cierra. El bloqueo de pantalla de GNOME sigue funcionando igual.</p>
      <h2 class="sep">Fondo</h2>
      <label class="row">Desenfoque de la portada
        <select name="blur">
          <option value="bajo">Bajo</option>
          <option value="medio">Medio</option>
          <option value="alto">Alto</option>
        </select>
      </label>
      <h2 class="sep">Letra</h2>
      <label class="row">Modo
        <select name="mode">
          <option value="aleatorio">Aleatorio (cambia con cada canción)</option>
          <option value="constelacion">Constelación</option>
          <option value="vuelo">Vuelo (versos que vienen del fondo)</option>
          <option value="palabra">Palabra (una sola, enorme)</option>
          <option value="busqueda">Búsqueda (la palabra resaltada en una página)</option>
        </select>
      </label>
      <label class="row">Trazo de la constelación
        <select name="stroke">
          <option value="aleatorio">Variado (cambia por estrofa)</option>
          <option value="fluida">Fluida</option>
          <option value="arcos">Arcos</option>
          <option value="estelar">Estelar</option>
          <option value="punteada">Punteada</option>
          <option value="hilo">Hilo</option>
          <option value="electrica">Eléctrica</option>
          <option value="cuerda">Cuerda</option>
          <option value="senal">Señal</option>
          <option value="pulso">Pulso</option>
        </select>
      </label>
      <label class="row">Página del modo Búsqueda
        <select name="paper">
          <option value="aleatorio">Aleatoria (cambia con cada canción)</option>
          <option value="periodico">Periódico</option>
          <option value="libro">Libro</option>
          <option value="revista">Revista</option>
          <option value="cuaderno">Cuaderno escrito a mano</option>
          <option value="maquina">Máquina de escribir</option>
          <option value="terminal">Pantalla de ordenador</option>
          <option value="collage">Collage</option>
        </select>
      </label>
      <label class="row">Tipografía de los modos Vuelo y Palabra
        <select name="wordFont">
          <option value="aleatorio">Aleatoria (cambia con cada canción)</option>
          <option value="marcador">Marcador</option>
          <option value="grotesca">Grotesca negra</option>
        </select>
      </label>
      <label class="row"><input type="checkbox" name="lyricsList"> Letra en lista abajo (estilo Spotify)</label>
      <label class="row">Adelantar <input type="number" name="offsetMs" min="-2000" max="2000" step="50"> ms</label>
      <p class="hint">Si las palabras salen tarde, sube el número; si salen antes de tiempo, bájalo.</p>
      <h2 class="sep">Nyxtra</h2>
      <p class="hint">Al cerrar esta ventana Nyxtra sigue en segundo plano, esperando al modo ambiente.</p>
      <button type="button" id="quit-btn" class="text-btn">Cerrar Nyxtra del todo</button>
    </form>
  `);

  const $ = (id) => document.getElementById(id);
  const sky = new window.Constellation($('sky'), $('dust'));
  sky.onDensity = () => { if (bgImg) showBackground(bgImg); };
  if (DEMO) window.nyxtraSky = sky; // para revisar la demo desde la consola

  // ---------- Letra en lista abajo (estilo Spotify) ----------
  // Los versos van en una columna; el actual en blanco y los demás
  // desvanecidos. La columna se desliza para dejar el actual a la vista.
  const LIST_KEY = 'nyxtra.lyricsList';
  function listEnabled() {
    try { return localStorage.getItem(LIST_KEY) !== 'off'; } catch { return true; }
  }
  function applyListSetting() {
    const on = listEnabled();
    document.body.classList.toggle('list-off', !on);
    sky.setCompact(on);
  }
  let listLines = [], listIndex = -2;
  function renderList(lines) {
    listLines = lines || [];
    listIndex = -2;
    const track = $('lyrics-track');
    track.innerHTML = '';
    for (const L of listLines) {
      const d = document.createElement('div');
      const text = L.text && L.text.trim() ? L.text : '♪';
      d.dataset.size = text.length > 75 ? ' xlong' : text.length > 45 ? ' long' : '';
      d.className = 'lyr' + d.dataset.size;
      d.textContent = text;
      track.appendChild(d);
    }
    track.style.transform = 'translateY(0)';
  }
  function updateList(t) {
    if (!listLines.length || document.body.classList.contains('list-off')) return;
    let i = -1;
    for (let k = 0; k < listLines.length; k++) {
      if (listLines[k].start <= t) i = k; else break;
    }
    if (i === listIndex) return;
    listIndex = i;
    const rows = $('lyrics-track').children;
    for (let k = 0; k < rows.length; k++) {
      rows[k].className = 'lyr' + rows[k].dataset.size + (k < i ? ' past' : k === i ? ' cur' : k === i + 1 ? ' next' : '');
    }
    // Deja el verso actual a un tercio de la altura de la lista.
    const box = $('lyrics-list');
    const target = rows[Math.max(0, i)];
    if (target) {
      // El verso actual en el centro de la franja (anterior arriba, siguiente abajo).
      const y = target.offsetTop + target.offsetHeight / 2 - box.clientHeight * 0.48;
      $('lyrics-track').style.transform = `translateY(${-y}px)`;
    }
  }
  // Cada vez que la constelación recibe letra (o cambia de canción), la lista también.
  const _setLyrics = sky.setLyrics.bind(sky);
  sky.setLyrics = (lines, note) => {
    _setLyrics(lines, note);
    // Solo en la demo: ?estilo=electrica (u otro) fuerza un estilo de trazo para verlo.
    if (DEMO && params.get('estilo')) {
      for (const L of sky.lines) { L.style = params.get('estilo'); L.shape = params.get('forma') || 'onda'; }
      sky.cache.clear();
    }
    renderList(sky.lines);
  };
  const _setTrack = sky.setTrack.bind(sky);
  sky.setTrack = (key, title) => { const changed = key !== sky.key; _setTrack(key, title); if (changed) renderList([]); };
  applyListSetting();
  addEventListener('storage', (e) => { if (e.key === LIST_KEY) applyListSetting(); });

  // ---------- Modo, trazo y tipografía: fijos o aleatorios por canción ----------
  // Por defecto todo es aleatorio; en Ajustes se puede dejar uno fijo.
  const MODE_KEY = 'nyxtra.mode';
  const STROKE_KEY = 'nyxtra.stroke';
  const FONT_KEY = 'nyxtra.wordFont';
  const PAPER_KEY = 'nyxtra.paper';
  function readPref(key, demoParam) {
    if (DEMO && params.get(demoParam)) return params.get(demoParam);
    try { return localStorage.getItem(key) || 'aleatorio'; } catch { return 'aleatorio'; }
  }
  const readPrefs = () => ({
    mode: readPref(MODE_KEY, 'modo'),
    stroke: readPref(STROKE_KEY, 'trazo'),
    font: readPref(FONT_KEY, 'fuente'),
    paper: readPref(PAPER_KEY, 'papel'),
  });
  sky.setPrefs(readPrefs());
  addEventListener('storage', (e) => {
    if ([MODE_KEY, STROKE_KEY, FONT_KEY, PAPER_KEY].includes(e.key)) sky.setPrefs(readPrefs());
  });

  // ---------- Estado de reproducción ----------
  let np = null;          // último estado recibido
  let base = { pos: 0, at: performance.now() };
  let lastKey = '';
  let lastReported = -1;

  // Ajuste de sincronía (por defecto adelantamos un poco: el ojo percibe
  // tarde lo que aparece justo a tiempo).
  const OFFSET_KEY = 'nyxtra.offsetMs';
  function readOffset() {
    try {
      const v = parseInt(localStorage.getItem(OFFSET_KEY), 10);
      return Number.isFinite(v) ? v : 150;
    } catch { return 150; }
  }
  let offsetMs = readOffset();

  function position() {
    if (!np) return 0;
    if (np.status !== 'Playing') return base.pos;
    return base.pos + (performance.now() - base.at) / 1000;
  }

  function trackKey(p) {
    return p ? (p.track_id || '') + '|' + p.title + '|' + (p.artists || []).join(',') : '';
  }

  let nullSince = 0;
  function onNowPlaying(p) {
    // Un "no suena nada" suelto (el sistema a veces falla una consulta) no
    // debe reiniciar la constelación: solo cuenta si dura más de 2,5 s.
    if (!p && np) {
      if (!nullSince) nullSince = performance.now();
      if (performance.now() - nullSince < 2500) return;
    } else if (p) {
      nullSince = 0;
    }
    const key = trackKey(p);
    const reported = p ? p.position_ms / 1000 : 0;
    const estimate = position();
    const statusChanged = !np || !p || np.status !== p.status;
    const err = reported - estimate;
    // Algunos reproductores repiten la misma posición aunque el tiempo avance:
    // ese dato está caducado y no sirve para corregir.
    const stale = p && np && p.status === 'Playing' && reported === lastReported;
    lastReported = reported;
    if (key !== lastKey || statusChanged || Math.abs(err) > 1.5) {
      // Cambio de canción, pausa o salto (el usuario movió la barra): saltar.
      base = { pos: reported, at: performance.now() };
    } else if (!stale) {
      // Desvío pequeño: corregir poco a poco (sin saltos visibles), en vez
      // de dejar acumular hasta 0,35 s como antes.
      base.pos += err * 0.3;
    }
    const artChanged = p && np && key === lastKey && p.art_url !== np.art_url && p.art_url;
    np = p;
    if (key !== lastKey) {
      lastKey = key;
      onTrackChange(p);
    } else if (artChanged) {
      setArt(p.art_url, key); // la portada llegó después que la canción
    }
    const icon = p && p.status === 'Playing' ? 'pause' : 'play';
    if ($('play').dataset.icon !== icon) {
      $('play').dataset.icon = icon;
      $('play').innerHTML = svg(icon);
    }
  }

  async function onTrackChange(p) {
    $('now').hidden = !p;
    $('empty').hidden = !!p || MODE === 'ambient';
    if (!p) {
      sky.setTrack('', '');
      showBackground(null);
      return;
    }
    const artist = (p.artists || []).join(', ');
    $('title').textContent = p.title;
    $('artist').textContent = artist;
    const key = lastKey;
    refreshSongOffset();
    setArt(p.art_url, key);
    sky.setTrack(key, cleanTitle(p.title));
    loadLyrics(p, key);
  }

  // ---------- Letras descartadas ("letra incorrecta") ----------
  // Se guardan por canción para no volver a mostrarlas.
  const REJ = 'nyxtra.rejectedLyrics';
  const songId = (p) => ((p.artists || [])[0] || '') + '|' + p.title;
  function rejected() {
    try { return JSON.parse(localStorage.getItem(REJ)) || {}; } catch { return {}; }
  }
  let currentLyricsId = null;

  async function loadLyrics(p, key) {
    currentLyricsId = null;
    $('wrong-btn').hidden = true;
    try {
      const lyr = await getLyrics(p, rejected()[songId(p)] || []);
      if (key !== lastKey) return; // cambió de canción mientras tanto
      currentLyricsId = (lyr && lyr.id) || null;
      $('wrong-btn').hidden = !currentLyricsId;
      const exact = wordLinesToLines(lyr && lyr.wordLines);
      const synced = window.parseLRC(lyr && lyr.syncedLyrics);
      if (exact.length) {
        sky.setLyrics(exact);
      } else if (synced.length) {
        sky.setLyrics(synced);
      } else if (lyr && lyr.plainLyrics) {
        sky.setLyrics(spreadPlain(lyr.plainLyrics, (p.length_ms || 0) / 1000), 'letra sin sincronizar · tiempos aproximados');
      } else {
        sky.setLyrics([]);
      }
    } catch (e) {
      console.warn('letra:', e);
      if (key === lastKey) sky.setLyrics([]);
    }
  }

  // Quita "(Official Video)", "[Letra]"... y el "Artista - " del principio.
  function cleanTitle(t) {
    let s = (t || '').replace(/[([【][^)\]】]*(official|oficial|video|vídeo|visuali[sz]er|lyric|letra|audio|hd|4k|mv)[^)\]】]*[)\]】]/gi, '');
    s = s.split(' | ')[0];
    const m = s.split(/ [-–—] /);
    if (m.length > 1) s = m.slice(1).join(' - ');
    return s.replace(/\s+/g, ' ').trim() || t;
  }

  async function setArt(url, key) {
    let src = url || '';
    if (src.startsWith('file://') && !DEMO) {
      src = (await TAURI.core.invoke('load_art', { url: src }).catch(() => null)) || '';
      if (key !== lastKey) return;
    } else if (src.startsWith('nyxtra-art:') && !DEMO) {
      // Windows: la imagen se guarda en el núcleo y se pide una sola vez.
      src = (await TAURI.core.invoke('get_cached_art').catch(() => null)) || '';
      if (key !== lastKey) return;
    }
    $('art').src = src || 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
    if (!src) { showBackground(null); return; }
    const img = await loadImage(src);
    if (key === lastKey) showBackground(img);
  }

  // Con CORS podemos leer los píxeles (para el color de acento); si el
  // servidor no lo permite, la cargamos igual solo para mostrarla.
  function loadImage(src) {
    return new Promise((resolve) => {
      const tryLoad = (cors) => {
        const img = new Image();
        if (cors) img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => (cors ? tryLoad(false) : resolve(null));
        img.src = src;
      };
      tryLoad(!src.startsWith('data:'));
    });
  }

  // Fondo: la portada (o la miniatura del vídeo) desenfocada a pantalla
  // completa. El desenfoque se hace UNA vez por canción reduciendo la imagen
  // y ampliándola por pasos (queda como un desenfoque gaussiano), sin
  // filter: blur(), que en Linux recalcula en cada fotograma y da lag.
  // Dos canvas para hacer un fundido entre canciones.
  const BLUR_KEY = 'nyxtra.blur';
  const BLUR_SIZES = { bajo: 56, medio: 28, alto: 12 };
  function readBlur() {
    try { return BLUR_SIZES[localStorage.getItem(BLUR_KEY)] ? localStorage.getItem(BLUR_KEY) : 'medio'; }
    catch { return 'medio'; }
  }
  let bgFront = 0;
  let bgImg = null;

  function showBackground(img) {
    bgImg = img;
    const layers = document.querySelectorAll('#bg .bgc');
    if (!img) {
      layers.forEach((c) => c.classList.remove('on'));
      sky.setAccent(null);
      return;
    }
    bgFront = 1 - bgFront;
    const out = layers[bgFront];

    // Recorte centrado con la forma de la ventana (para no deformar).
    const bg = $('bg').getBoundingClientRect();
    const aspect = bg.height / bg.width || 0.6;
    const iw = img.naturalWidth || 1, ih = img.naturalHeight || 1;
    let sw = iw, sh = iw * aspect;
    if (sh > ih) { sh = ih; sw = ih / aspect; }
    const sx = (iw - sw) / 2, sy = (ih - sh) / 2;

    // Reducir (más pequeño = más desenfoque)...
    const small = BLUR_SIZES[readBlur()];
    let cur = document.createElement('canvas');
    cur.width = small;
    cur.height = Math.max(4, Math.round(small * aspect));
    const cg = cur.getContext('2d');
    cg.imageSmoothingQuality = 'high';
    cg.drawImage(img, sx, sy, sw, sh, 0, 0, cur.width, cur.height);
    sky.setAccent(accentFrom(cg, cur.width, cur.height));
    setEdgeColors(cg, cur.width, cur.height);

    // ...y ampliar de dos en dos hasta un tamaño acorde a la pantalla (entre
    // 512 y 1600 px), que suaviza los bordes también en pantallas grandes.
    const target = Math.max(512, Math.min(1600, (innerWidth * (window.devicePixelRatio || 1)) / 2));
    while (cur.width < target) {
      const next = document.createElement('canvas');
      next.width = cur.width * 2;
      next.height = cur.height * 2;
      const ng = next.getContext('2d');
      ng.imageSmoothingEnabled = true;
      ng.imageSmoothingQuality = 'high';
      ng.drawImage(cur, 0, 0, next.width, next.height);
      cur = next;
    }
    out.width = cur.width;
    out.height = cur.height;
    const og = out.getContext('2d');
    og.drawImage(cur, 0, 0);
    og.fillStyle = 'rgba(0,0,0,0.38)';
    og.fillRect(0, 0, out.width, out.height);

    out.classList.add('on');
    layers[1 - bgFront].classList.remove('on');
  }
  addEventListener('storage', (e) => { if (e.key === BLUR_KEY && bgImg) showBackground(bgImg); });
  let resizeTimer;
  addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => bgImg && showBackground(bgImg), 300);
  });

  // Colores del fondo en cada borde y esquina (rejilla 3×3 de la portada
  // reducida), avivados y aclarados para que el brillo de los bordes se
  // note. Si la imagen no deja leer sus píxeles, se usa el color de acento.
  function setEdgeColors(g, w, h) {
    const el = $('edge-glow');
    const zones = { tl: [0, 0], t: [1, 0], tr: [2, 0], l: [0, 1], r: [2, 1], bl: [0, 2], b: [1, 2], br: [2, 2] };
    let data = null;
    try { data = g.getImageData(0, 0, w, h).data; } catch { /* sin CORS */ }
    for (const [name, [cx, cy]] of Object.entries(zones)) {
      let rgb = (sky.accent || '200,185,255').split(',').map(Number);
      if (data) {
        let r = 0, gr = 0, b = 0, n = 0;
        const x0 = Math.floor((cx * w) / 3), x1 = Math.floor(((cx + 1) * w) / 3);
        const y0 = Math.floor((cy * h) / 3), y1 = Math.floor(((cy + 1) * h) / 3);
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4; r += data[i]; gr += data[i + 1]; b += data[i + 2]; n++;
        }
        if (n) rgb = [r / n, gr / n, b / n];
      }
      el.style.setProperty('--' + name, vivid(rgb).join(','));
    }
  }
  // Más saturado y más claro: los colores de una portada desenfocada suelen
  // ser apagados y, tal cual, apenas se verían como luz.
  function vivid([r, g, b]) {
    const mx = Math.max(r, g, b, 1), mn = Math.min(r, g, b);
    const sat = (v) => mn + (v - mn) * 1.6;
    let out = [sat(r), sat(g), sat(b)].map((v) => Math.max(0, v));
    const boost = 220 / Math.max(...out, 1);
    out = out.map((v) => Math.round(Math.min(255, v * Math.max(1, boost))));
    void mx;
    return out;
  }

  // Color más vivo de la portada, aclarado para que brille sobre el fondo.
  function accentFrom(g, w, h) {
    try {
      const d = g.getImageData(0, 0, w, h).data;
      let best = null, score = -1;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], gr = d[i + 1], b = d[i + 2];
        const mx = Math.max(r, gr, b), mn = Math.min(r, gr, b);
        const s = mx ? (mx - mn) / mx : 0;
        const sc = s * 0.7 + (mx / 255) * 0.3;
        if (sc > score) { score = sc; best = [r, gr, b]; }
      }
      if (!best) return null;
      return best.map((v) => Math.round(v + (255 - v) * 0.45)).join(',');
    } catch {
      return null; // imagen sin CORS: nos quedamos con el color por defecto
    }
  }

  // Letra con tiempo por palabra (LRCLIB). A veces viene por sílabas
  // ("Eh-" "eh, "): juntamos los trozos hasta el espacio para tener palabras.
  function wordLinesToLines(wl) {
    if (!Array.isArray(wl) || !wl.length) return [];
    return wl.map((l) => {
      const words = [];
      let cur = null;
      for (const w of l.words || []) {
        if (!cur) cur = { text: '', t: w.start_ms / 1000 };
        cur.text += w.text;
        if (/\s$/.test(w.text)) {
          if (cur.text.trim()) words.push({ text: cur.text.trim(), t: cur.t });
          cur = null;
        }
      }
      if (cur && cur.text.trim()) words.push({ text: cur.text.trim(), t: cur.t });
      // Una palabra con espacios dentro rompería la correspondencia: separarla.
      const flat = words.flatMap((w) => w.text.split(/\s+/).map((text) => ({ text, t: w.t })));
      return { start: l.start_ms / 1000, text: l.text, words: flat.length ? flat : undefined };
    });
  }

  // Letra sin tiempos: la repartimos a lo largo de la canción según la
  // longitud de cada verso. No es exacta, pero da algo que mirar.
  function spreadPlain(text, duration) {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return [];
    const total = duration > 20 ? duration : lines.length * 3.5;
    const from = total * 0.08, to = total * 0.94;
    const weights = lines.map((l) => 4 + l.length);
    const sum = weights.reduce((a, b) => a + b, 0);
    let acc = 0;
    return lines.map((text, i) => {
      const start = from + ((to - from) * acc) / sum;
      acc += weights[i];
      return { start, text };
    });
  }

  function getLyrics(p, exclude) {
    // ?nolyrics: la demo se comporta como una canción sin letra (modo instrumental).
    if (DEMO) return Promise.resolve(params.has('nolyrics') ? null : { syncedLyrics: DEMO_LRC });
    return TAURI.core.invoke('get_lyrics', {
      artist: (p.artists || [])[0] || '',
      title: p.title,
      album: p.album || '',
      duration: (p.length_ms || 0) / 1000,
      exclude,
    });
  }

  $('wrong-btn').onclick = () => {
    if (!np || !currentLyricsId) return;
    const all = rejected();
    const id = songId(np);
    all[id] = [...new Set([...(all[id] || []), currentLyricsId])];
    try { localStorage.setItem(REJ, JSON.stringify(all)); } catch {}
    sky.setTrack('', '');
    sky.setTrack(lastKey, cleanTitle(np.title));
    loadLyrics(np, lastKey);
  };
  // La otra ventana (modo ambiente) se entera por el evento "storage".
  addEventListener('storage', (e) => {
    if (e.key === REJ && np) {
      sky.setTrack('', '');
      sky.setTrack(lastKey, cleanTitle(np.title));
      loadLyrics(np, lastKey);
    }
  });

  function control(action) {
    if (DEMO || !np) return;
    TAURI.core.invoke('player_command', { player: np.player, action }).catch(console.warn);
  }
  $('prev').onclick = () => control('previous');
  $('play').onclick = () => control('playpause');
  $('next').onclick = () => control('next');

  // ---------- Reloj ----------
  const fDate = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
  const fTime = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false });
  function tickClock() {
    const d = new Date();
    $('date').textContent = fDate.format(d).replace(/\./g, '');
    $('time').textContent = fTime.format(d);
  }
  tickClock();
  setInterval(tickClock, 1000);

  // ---------- Bucle de dibujo ----------
  // ---------- Audio: niveles que llegan del núcleo ~30 veces por segundo ----------
  // Suben rápido y bajan despacio, para que los efectos "respiren" sin parpadear.
  const audioTarget = { bass: 0, mid: 0, high: 0, level: 0 };
  let lastAudioAt = 0;
  function onAudio(lv) {
    lastAudioAt = performance.now();
    Object.assign(audioTarget, lv);
    if (lv.beat && np && np.status === 'Playing') {
      sky.onBeat(performance.now());
      beatFlash();
    }
  }
  let lastFrame = performance.now();
  function smoothAudio(now, dt) {
    const stale = now - lastAudioAt > 600; // sin datos: todo vuelve a reposo
    const ease = (cur, target) => cur + (target - cur) * Math.min(1, (target > cur ? 18 : 4) * dt);
    for (const k of ['bass', 'mid', 'high', 'level']) {
      sky.audio[k] = ease(sky.audio[k], stale ? 0 : audioTarget[k]);
    }
    const bands = audioTarget.bands || [];
    for (let i = 0; i < sky.audio.bands.length; i++) {
      sky.audio.bands[i] = ease(sky.audio.bands[i], stale ? 0 : bands[i] || 0);
    }
    // El fondo late muy suavemente con los graves (solo transform: barato).
    const s = (1 + sky.audio.bass * 0.035).toFixed(3);
    if (s !== lastBgScale) { lastBgScale = s; $('bg').style.transform = `scale(${s})`; }
  }
  let lastBgScale = '';

  // En cada golpe: destello suave de pantalla y el reloj da un pequeño salto.
  // Con CSS (lo hace la tarjeta gráfica), no en el canvas.
  function beatFlash() {
    // Bordes de la pantalla iluminados con los colores del fondo, más fuerte
    // cuanto más fuerte es el golpe.
    const e = $('edge-glow');
    e.style.setProperty('--edge-max', (0.55 + 0.45 * Math.min(1, sky.audio.bass)).toFixed(2));
    e.classList.remove('on');
    void e.offsetWidth;
    e.classList.add('on');
    const f = $('flash');
    f.classList.remove('on');
    void f.offsetWidth;
    f.classList.add('on');
    const tm = $('time');
    tm.classList.remove('beat');
    void tm.offsetWidth;
    tm.classList.add('beat');
  }

  // ---------- Ajuste de sincronía solo para esta canción ----------
  const SONG_OFF = 'nyxtra.songOffsets';
  function songOffsets() {
    try { return JSON.parse(localStorage.getItem(SONG_OFF)) || {}; } catch { return {}; }
  }
  let songOffsetMs = 0;
  function refreshSongOffset() {
    songOffsetMs = np ? songOffsets()[songId(np)] || 0 : 0;
    $('sync-val').textContent = (songOffsetMs >= 0 ? '+' : '') + (songOffsetMs / 1000).toFixed(1).replace('.', ',') + ' s';
    $('sync-adj').hidden = !np;
  }
  function nudge(ms) {
    if (!np) return;
    const all = songOffsets();
    const v = Math.max(-5000, Math.min(5000, (all[songId(np)] || 0) + ms));
    if (v) all[songId(np)] = v; else delete all[songId(np)];
    try { localStorage.setItem(SONG_OFF, JSON.stringify(all)); } catch {}
    refreshSongOffset();
  }
  $('sync-minus').onclick = () => nudge(-200);
  $('sync-plus').onclick = () => nudge(200);
  addEventListener('storage', (e) => { if (e.key === SONG_OFF) refreshSongOffset(); });

  // ---------- Calidad automática ----------
  // Si durante unos segundos no llega a ~40 fps, pasa a calidad baja (menos
  // resolución y sin los efectos más caros).
  // - Los primeros 6 s no cuentan: al abrirse la ventana (crear el motor web,
  //   cargar la portada, el primer análisis de audio) siempre hay tirones, y
  //   antes eso bastaba para bajar la calidad sin motivo.
  // - Si en calidad baja va sobrado durante 10 s, prueba a volver a alta; si
  //   vuelve a ir lento, baja otra vez y ya se queda en baja.
  const QUALITY_START = performance.now();
  let avgDt = 16.7, slowSince = 0, fastSince = 0, retried = false;
  function setQ(q) {
    sky.setQuality(q);
    document.body.classList.toggle('low', q === 'low');
    if (!DEMO) TAURI.core.invoke('perf_report', { fps: 1000 / avgDt, worstMs: avgDt, longFrames: 0, quality: q }).catch(() => {});
  }
  function adaptQuality(now, dtMs) {
    if (dtMs > 250 || document.hidden) return; // pausas, pestaña oculta
    avgDt += (dtMs - avgDt) * 0.05;
    if (now - QUALITY_START < 6000) return;
    if (sky.quality === 'high') {
      if (avgDt > 25) {
        if (!slowSince) slowSince = now;
        if (now - slowSince > 3000) { setQ('low'); slowSince = 0; fastSince = 0; }
      } else {
        slowSince = 0;
      }
    } else if (!retried) {
      if (avgDt < 18) {
        if (!fastSince) fastSince = now;
        if (now - fastSince > 10000) { retried = true; avgDt = 16.7; setQ('high'); }
      } else {
        fastSince = 0;
      }
    }
  }

  // ---------- Medición de fluidez (se envía al registro del núcleo) ----------
  const perf = { frames: 0, worst: 0, long: 0, since: performance.now() };
  function trackPerf(now, dtMs) {
    perf.frames++;
    if (dtMs > perf.worst) perf.worst = dtMs;
    if (dtMs > 50) perf.long++;
    if (now - perf.since > 10000) {
      if (!DEMO && np && np.status === 'Playing') {
        TAURI.core.invoke('perf_report', {
          fps: (perf.frames * 1000) / (now - perf.since), worstMs: perf.worst, longFrames: perf.long,
          quality: sky.quality,
        }).catch(() => {});
      }
      Object.assign(perf, { frames: 0, worst: 0, long: 0, since: now });
    }
  }

  // Tiempo que va y que falta (solo se toca el texto cuando cambia el segundo).
  const fmt = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  let lastShown = -1;
  function updateTimes(t, len) {
    const sec = Math.floor(Math.max(0, Math.min(t, len)));
    if (sec === lastShown) return;
    lastShown = sec;
    $('t-cur').textContent = fmt(sec);
    $('t-left').textContent = '-' + fmt(len - sec);
  }

  function frame(now) {
    const dtMs = now - lastFrame;
    lastFrame = now;
    trackPerf(now, dtMs);
    adaptQuality(now, dtMs);
    const t = position();
    smoothAudio(now, Math.min(0.1, dtMs / 1000));
    sky.draw(t + (offsetMs + songOffsetMs) / 1000, now);
    updateList(t + (offsetMs + songOffsetMs) / 1000);
    if (np && np.length_ms) {
      $('progress').style.transform = `scaleX(${Math.min(1, (t * 1000) / np.length_ms)})`;
      updateTimes(t, np.length_ms / 1000);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---------- Ajustes y modo ambiente ----------
  const form = $('settings');
  $('settings-btn').onclick = () => { form.hidden = !form.hidden; };
  $('ambient-btn').onclick = () => {
    if (DEMO) location.search = '?ambient';
    else TAURI.core.invoke('open_ambient');
  };

  form.offsetMs.value = offsetMs;
  form.lyricsList.checked = listEnabled();
  form.lyricsList.onchange = () => {
    try { localStorage.setItem(LIST_KEY, form.lyricsList.checked ? 'on' : 'off'); } catch {}
    applyListSetting();
    listIndex = -2;
  };
  for (const [name, key] of [['mode', MODE_KEY], ['stroke', STROKE_KEY], ['wordFont', FONT_KEY], ['paper', PAPER_KEY]]) {
    form[name].value = readPref(key, '');
    form[name].onchange = () => {
      try { localStorage.setItem(key, form[name].value); } catch {}
      sky.setPrefs(readPrefs());
    };
  }
  form.blur.value = readBlur();
  form.blur.onchange = () => {
    try { localStorage.setItem(BLUR_KEY, form.blur.value); } catch {}
    if (bgImg) showBackground(bgImg);
  };
  async function loadSettings() {
    if (DEMO) return;
    const s = await TAURI.core.invoke('get_settings');
    form.enabled.checked = s.enabled;
    form.idleSeconds.value = s.idleSeconds;
    form.onlyWhenPlaying.checked = s.onlyWhenPlaying;
    form.lockOnExit.checked = s.lockOnExit;
    form.keepScreenOn.checked = s.keepScreenOn;
  }
  form.offsetMs.oninput = () => {
    const v = parseInt(form.offsetMs.value, 10);
    if (!Number.isFinite(v)) return;
    offsetMs = Math.max(-2000, Math.min(2000, v));
    try { localStorage.setItem(OFFSET_KEY, String(offsetMs)); } catch {}
  };
  // La ventana del modo ambiente recibe el cambio por el evento "storage".
  addEventListener('storage', (e) => { if (e.key === OFFSET_KEY) offsetMs = readOffset(); });

  form.onchange = (e) => {
    if (DEMO || ['offsetMs', 'blur', 'lyricsList', 'mode', 'stroke', 'wordFont', 'paper'].includes(e.target.name)) return;
    TAURI.core.invoke('set_settings', {
      settings: {
        enabled: form.enabled.checked,
        idleSeconds: Math.max(5, parseInt(form.idleSeconds.value, 10) || 60),
        onlyWhenPlaying: form.onlyWhenPlaying.checked,
        lockOnExit: form.lockOnExit.checked,
        keepScreenOn: form.keepScreenOn.checked,
      },
    });
  };
  form.onsubmit = (e) => e.preventDefault();
  $('quit-btn').onclick = () => { if (!DEMO) TAURI.core.invoke('quit_app'); };

  if (MODE === 'ambient' && !DEMO) {
    // La ventana nace oculta; se enseña cuando ya hay algo dibujado (dos
    // fotogramas después de cargar, con la portada si llega a tiempo).
    // Ojo: una ventana oculta no anima (requestAnimationFrame no se ejecuta),
    // así que el aviso va con un temporizador, no esperando a un fotograma;
    // si no, la ventana se quedaba 3 s invisible hasta el plan de respaldo.
    let told = false;
    const ready = () => {
      if (told) return;
      told = true;
      TAURI.core.invoke('ambient_ready').catch(() => {});
    };
    addEventListener('load', () => setTimeout(ready, 250));
    setTimeout(ready, 1200);
  }

  if (MODE === 'ambient') {
    // Cualquier actividad cierra el modo ambiente (con un margen al abrirse).
    let shownAt = performance.now();
    let origin = null;
    const close = () => {
      if (performance.now() - shownAt < 1200) return;
      if (DEMO) location.search = '';
      else TAURI.core.invoke('hide_ambient');
    };
    addEventListener('mousemove', (e) => {
      if (!origin) { origin = { x: e.screenX, y: e.screenY }; return; }
      if (Math.hypot(e.screenX - origin.x, e.screenY - origin.y) > 10) close();
    });
    addEventListener('keydown', close);
    addEventListener('mousedown', close);
    addEventListener('wheel', close);
    if (TAURI) {
      TAURI.event.listen('ambient-shown', () => { shownAt = performance.now(); origin = null; });
    }
  }

  // Letra inventada para la demo (no es de ninguna canción real).
  const DEMO_LRC = `
[00:02.00]Las luces de la ciudad se apagan
[00:06.00]y el cielo dibuja tu nombre
[00:10.00]
[00:11.00]entre estrellas que no duermen
[00:15.00]cada palabra es un punto
[00:19.00]
[00:20.00]cada verso una constelación
[00:24.00]sigue la línea hasta el final
[00:28.00]
[00:29.00]donde todo vuelve a empezar
[00:33.00]y la noche guarda el compás
[00:37.00]
[00:38.00]las luces de la ciudad se apagan
[00:42.00]y el cielo dibuja tu nombre
[00:46.00]`;

  function demoArt() {
    const c = document.createElement('canvas');
    c.width = c.height = 300;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 300, 300);
    grad.addColorStop(0, '#2b1055');
    grad.addColorStop(0.5, '#7d5fff');
    grad.addColorStop(1, '#ff9a8b');
    g.fillStyle = grad;
    g.fillRect(0, 0, 300, 300);
    g.fillStyle = 'rgba(255,240,200,.9)';
    g.beginPath(); g.arc(200, 110, 46, 0, Math.PI * 2); g.fill();
    return c.toDataURL();
  }

  function startDemo() {
    const art = demoArt();
    const len = 48000;
    // ?t=12 empieza la demo en el segundo 12 (útil para capturas).
    const t0 = performance.now() - (parseFloat(params.get('t')) || 0) * 1000;
    const push = () => {
      const pos = (performance.now() - t0) % len;
      onNowPlaying({
        player: 'demo', track_id: 'demo', title: 'Luces de ciudad', artists: ['Demo'],
        album: 'Nyxtra', art_url: art, length_ms: len, position_ms: pos, status: 'Playing',
      });
    };
    push();
    setInterval(push, 400);
    // Audio de mentira a 112 BPM para ver los efectos en el navegador.
    const beatMs = 60000 / 112;
    let lastBeat = 0;
    setInterval(() => {
      const now = performance.now();
      const ph = ((now - t0) % beatMs) / beatMs;
      const beat = now - lastBeat > beatMs * 0.9 && ph < 0.12;
      if (beat) lastBeat = now;
      const bass = Math.max(0, 1 - ph * 2.5);
      onAudio({
        bass,
        mid: 0.4 + 0.3 * Math.sin(now / 700),
        high: 0.3 + 0.3 * Math.sin(now / 230),
        level: 0.6,
        beat,
        bands: Array.from({ length: 16 }, (_, i) =>
          Math.max(0, Math.min(1, (i < 4 ? bass : 0.35) + 0.3 * Math.sin(now / (150 + i * 40) + i)))),
      });
    }, 33);
  }

  // ---------- Conexión con el núcleo (o demo en el navegador) ----------
  if (!DEMO) {
    TAURI.event.listen('now-playing', (e) => onNowPlaying(e.payload));
    TAURI.event.listen('audio', (e) => onAudio(e.payload));
    loadSettings().catch(console.warn);
  } else {
    startDemo();
  }
})();
