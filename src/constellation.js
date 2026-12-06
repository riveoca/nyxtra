// Letra como constelación: cada palabra es una estrella que aparece cuando se
// canta. Un "cometa" dibuja el trazo hasta ella, suelta chispas al llegar y
// todo flota ligeramente y reacciona a la música.
//
// Rendimiento: en WebKitGTK (Linux) shadowBlur, filtros y degradados creados
// en cada fotograma son caros. Los brillos son "sprites" pre-renderizados que
// solo se escalan, y los destellos grandes se hacen con CSS.
(function () {
  const FONT = '"Inter", "Cantarell", "Noto Sans", system-ui, sans-serif';
  const TAU = Math.PI * 2;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const easeOut = (x) => 1 - Math.pow(1 - x, 3);
  const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const easeOutBack = (x) => 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2);

  const DRAW = 0.45; // segundos que tarda el trazo en llegar a la palabra
  const BANDS = 16;

  // Familia de trazos. Todos comparten grosor, brillo, color y ritmo de
  // dibujo; cambia solo la forma, para que convivan sin chocar:
  //  fluida   curva continua que pasa por todas las estrellas
  //  arcos    guirnalda: cada tramo es un arco suave, todos hacia el mismo lado
  //  estelar  líneas rectas entre estrellas, como un mapa del cielo
  //  punteada la curva fluida hecha de puntos
  //  hilo     la curva fluida acompañada de un hilo fino paralelo
  //  electrica un rayo que chisporrotea entre estrellas; más nervioso con más volumen
  //  cuerda   cuerda de guitarra tensada: se "pulsa" al llegar cada palabra y vibra
  //  senal    onda de osciloscopio que recorre el trazo, más alta con más volumen
  //  pulso    electrocardiograma: línea base plana y cada palabra es un latido,
  //           con la estrella en la punta del pico
  const STYLES = ['fluida', 'arcos', 'estelar', 'punteada', 'hilo', 'electrica', 'cuerda', 'senal', 'pulso'];
  // Estos tres van sobre un zigzag de ángulos rectos (un tramo horizontal y
  // otro en diagonal) con las palabras alternando arriba y abajo, para que
  // cada salto entre palabras se note; su efecto solo ondula los tramos.
  const ANGULAR = new Set(['electrica', 'cuerda', 'senal']);
  const MODES = ['constelacion', 'vuelo', 'palabra', 'busqueda'];
  const FONTS = ['marcador', 'grotesca'];
  const PAPERS = ['periodico', 'libro', 'revista', 'cuaderno', 'maquina', 'terminal', 'collage'];

  function rngFrom(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(str) {
    let h = 2166136261;
    for (const ch of str) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
    return h >>> 0;
  }
  function bez(a, c1, c2, b, u) {
    const v = 1 - u;
    const k0 = v * v * v, k1 = 3 * v * v * u, k2 = 3 * v * u * u, k3 = u * u * u;
    return { x: k0 * a.x + k1 * c1.x + k2 * c2.x + k3 * b.x, y: k0 * a.y + k1 * c1.y + k2 * c2.y + k3 * b.y };
  }

  // Separa el verso en palabras y marca las que van entre paréntesis
  // (coros / voces de fondo): "te quiero (te quiero)".
  function tokenize(text) {
    const out = [];
    let inParen = false;
    for (const raw of text.split(/\s+/).filter(Boolean)) {
      const opens = raw.includes('(');
      const closes = raw.includes(')');
      out.push({ text: raw, bg: inParen || opens });
      if (opens && !closes) inParen = true;
      if (closes) inParen = false;
    }
    return out;
  }

  class Constellation {
    constructor(canvas, dustCanvas) {
      this.c = canvas;
      this.ctx = canvas.getContext('2d');
      this.dustCanvas = dustCanvas;
      this.key = '';
      this.title = '';
      this.lines = [];
      this.note = '';
      this.status = 'idle';
      this.cache = new Map();
      // Música, ya suavizada (0..1). La rellena main.js.
      this.audio = { bass: 0, mid: 0, high: 0, level: 0, bands: new Array(BANDS).fill(0) };
      this.bursts = [];
      this.showEq = true;
      this.quality = 'high';
      // Centro vertical y altura de la constelación (cambian si la letra en
      // lista de abajo está activada, para dejarle sitio).
      this.cyFrac = 0.57;
      this.ampScale = 1;
      // 'constelacion' (las palabras como estrellas unidas por un trazo) o
      // 'vuelo' (las palabras llegan desde el fondo, con estela de movimiento).
      this.mode = 'constelacion';
      // Tipografía del modo Palabra: 'marcador' (Permanent Marker) o
      // 'grotesca' (Inter Tight Black). Las dos van con textura de tinta.
      this.wordFont = 'marcador';
      this.modePref = 'aleatorio';
      this.fontPref = 'aleatorio';
      this.paperPref = 'aleatorio';
      this.paper = 'periodico'; // página del modo Búsqueda
      this.strokePref = 'aleatorio';
      this.warp = Array.from({ length: 110 }, (_, k) => {
        const r = rngFrom(900 + k);
        return { ang: r() * TAU, z: 0.05 + r() * 0.95, w: 0.5 + r() * 1.1 };
      });
      this.warpKick = 0;
      this.punch = 0; // golpe de cámara (modo Palabra)
      this.splats = []; // salpicaduras de tinta (modo Palabra)
      this.setAccent(null);
      this.resize();
      addEventListener('resize', () => this.resize());
      this.watchDensity();
      // Las medidas de las palabras dependen de la tipografía: al terminar de
      // cargar las fuentes, se recalcula la composición.
      if (document.fonts && document.fonts.load) {
        Promise.all([
          document.fonts.load(`400 40px "Permanent Marker"`),
          document.fonts.load(`900 40px "Inter Tight"`),
        ]).then(() => this.cache.clear(), () => {});
      }
    }

    // ---------- Brillos pre-renderizados ----------
    makeSprite(rgb) {
      const c = document.createElement('canvas');
      c.width = c.height = 160;
      const g = c.getContext('2d');
      const gr = g.createRadialGradient(80, 80, 0, 80, 80, 80);
      gr.addColorStop(0, `rgba(${rgb},0.6)`);
      gr.addColorStop(0.35, `rgba(${rgb},0.18)`);
      gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr;
      g.fillRect(0, 0, 160, 160);
      return c;
    }

    setAccent(rgb) {
      this.accent = rgb || '200,185,255';
      this.spriteAccent = this.makeSprite(this.accent);
      if (!this.spriteWhite) this.spriteWhite = this.makeSprite('255,255,255');
    }

    glow(x, y, r, alpha, white) {
      if (alpha <= 0.005 || r <= 0) return;
      const { ctx } = this;
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.drawImage(white ? this.spriteWhite : this.spriteAccent, x - r, y - r, r * 2, r * 2);
      ctx.globalAlpha = 1;
    }

    // Si la ventana pasa a otro monitor con distinta densidad, o cambia el
    // escalado del sistema, devicePixelRatio cambia sin que siempre haya un
    // evento "resize": se vigila con una media query y se reajusta solo.
    watchDensity() {
      const mq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      const onChange = () => {
        this.resize();
        if (this.onDensity) this.onDensity();
        this.watchDensity();
      };
      if (mq.addEventListener) mq.addEventListener('change', onChange, { once: true });
      else mq.addListener(onChange);
    }

    // 'high' | 'low'. En 'low' se quitan los efectos más caros, pero se
    // mantiene la resolución (lo decide main.js si no llega a ~40 fps).
    // Con la letra en lista abajo, la constelación sube y se aplana un poco.
    setCompact(on) {
      // La letra ocupa una franja centrada abajo; la constelación, el espacio
      // entre el reloj y esa franja.
      const cy = on ? 0.47 : 0.57, amp = on ? 0.8 : 1;
      if (cy === this.cyFrac && amp === this.ampScale) return;
      this.cyFrac = cy;
      this.ampScale = amp;
      this.cache.clear();
      this.inst = null;
    }

    // Preferencias de Ajustes. 'aleatorio' (lo normal) elige al empezar cada
    // canción; si no, queda fijo.
    //  modo:  'aleatorio' | 'constelacion' | 'vuelo' | 'palabra'
    //  trazo: 'aleatorio' (cambia por estrofa) | uno de STYLES
    //  letra: 'aleatorio' | 'marcador' | 'grotesca' (la del modo Palabra)
    setPrefs({ mode, stroke, font, paper } = {}) {
      const pp = PAPERS.includes(paper) ? paper : 'aleatorio';
      if (paper !== undefined && (pp !== this.paperPref || !this.prefsReady)) {
        this.paperPref = pp;
        this.paper = pp === 'aleatorio' ? this.pickRandom(PAPERS, this.paper) : pp;
      }
      // Solo se vuelve a elegir si esa preferencia cambió (o es la primera vez).
      const m = MODES.includes(mode) ? mode : 'aleatorio';
      if (mode !== undefined && (m !== this.modePref || !this.prefsReady)) {
        this.modePref = m;
        this.setMode(m === 'aleatorio' ? this.pickRandom(MODES, this.mode) : m);
      }
      const f = FONTS.includes(font) ? font : 'aleatorio';
      if (font !== undefined && (f !== this.fontPref || !this.prefsReady)) {
        this.fontPref = f;
        this.setWordFont(f === 'aleatorio' ? this.pickRandom(FONTS, this.wordFont) : f);
      }
      this.prefsReady = true;
      if (stroke !== undefined) {
        const next = STYLES.includes(stroke) ? stroke : 'aleatorio';
        if (next !== this.strokePref) {
          this.strokePref = next;
          this.assignStyles();
          this.cache.clear();
          this.inst = null;
        }
      }
    }

    // Uno al azar, distinto del actual si se puede.
    pickRandom(list, current) {
      const opts = list.length > 1 ? list.filter((x) => x !== current) : list;
      return opts[Math.floor(Math.random() * opts.length)];
    }

    setMode(m) {
      m = MODES.includes(m) ? m : 'constelacion';
      if (m === this.mode) return;
      this.mode = m;
      this.cache.clear();
      this.inst = null;
      this.bursts = [];
    }

    setWordFont(f) {
      f = f === 'grotesca' ? 'grotesca' : 'marcador';
      if (f === this.wordFont) return;
      this.wordFont = f;
      this.cache.clear();
    }

    setQuality(q) {
      if (q === this.quality) return;
      this.quality = q;
      this.resize();
    }

    resize() {
      this.w = innerWidth;
      this.h = innerHeight;
      // Resolución variable: la densidad real de la pantalla en la que está la
      // ventana (devicePixelRatio: 1 en un monitor normal, 1,25–1,5 con el
      // escalado de Windows, 2 o más en pantallas HiDPI), sin topes fijos. Solo
      // si la pantalla supera ~12 millones de píxeles (más que una 5K) se
      // limita, para no agotar la memoria de la gráfica. La calidad baja ya no
      // reduce la resolución: quita efectos, que es lo que no se ve pixelado.
      let dpr = window.devicePixelRatio || 1;
      const maxPx = 12e6;
      if (this.w * this.h * dpr * dpr > maxPx) dpr = Math.sqrt(maxPx / (this.w * this.h));
      dpr = Math.max(1, dpr);
      this.dpr = dpr;
      this.c.width = Math.round(this.w * dpr);
      this.c.height = Math.round(this.h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.cache.clear();
      this.renderDust(dpr);
    }

    // Fondo de estrellas fijo en su propio canvas (se dibuja una sola vez; el
    // CSS lo mueve despacio). Solo unas pocas parpadean en el canvas principal.
    renderDust(dpr) {
      const rng = rngFrom(7);
      const d = this.dustCanvas;
      if (d) {
        d.width = Math.round(this.w * dpr);
        d.height = Math.round(this.h * dpr);
        const g = d.getContext('2d');
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.fillStyle = '#fff';
        const n = Math.round((this.w * this.h) / 7000);
        for (let i = 0; i < n; i++) {
          g.globalAlpha = 0.12 + rng() * 0.35;
          g.beginPath();
          g.arc(rng() * this.w, rng() * this.h, 0.3 + rng() * 0.8, 0, TAU);
          g.fill();
        }
      }
      this.twinkles = Array.from({ length: 28 }, () => ({
        x: rng() * this.w, y: rng() * this.h, r: 0.6 + rng() * 1.1,
        ph: rng() * TAU, sp: 0.0008 + rng() * 0.0016,
      }));
      // Motas que suben despacio; cuántas se ven depende del volumen.
      this.embers = Array.from({ length: 36 }, () => ({
        x: rng() * this.w, off: rng(), sp: 0.012 + rng() * 0.03, r: 0.6 + rng() * 1.3,
        sway: 6 + rng() * 18, ph: rng() * TAU, gate: rng(),
      }));
    }

    setTrack(key, title) {
      if (key === this.key) return;
      // Canción nueva: si el modo o la letra van en aleatorio, se sortean.
      if (key && this.key) {
        if (this.modePref === 'aleatorio') this.setMode(this.pickRandom(MODES, this.mode));
        if (this.fontPref === 'aleatorio') this.setWordFont(this.pickRandom(FONTS, this.wordFont));
        if (this.paperPref === 'aleatorio') this.paper = this.pickRandom(PAPERS, this.paper);
        if (this.pages) this.pages.clear();
      }
      this.key = key;
      this.title = title || '';
      this.lines = [];
      this.note = '';
      this.status = 'loading';
      this.cache.clear();
      this.trackAt = performance.now();
      this.inst = null;
      this.instCount = 0;
      this.instAlpha = 0;
    }

    // lines: [{ start, text, words?: [{ text, t }] }]  (words = tiempos reales)
    setLyrics(lines, note) {
      this.lines = lines || [];
      this.status = this.lines.length ? 'synced' : 'none';
      this.note = note || '';
      this.cache.clear();
      this.assignStyles();
      this.computeKeyWords();
    }

    // Un estilo por estrofa (no por verso), para que los cambios tengan
    // sentido musical. Una estrofa empieza tras un verso vacío o una pausa
    // larga. El estilo sale del texto de su primer verso, así que el
    // estribillo, al repetirse, vuelve con el mismo trazo.
    assignStyles() {
      // Una estrofa nueva empieza cuando:
      //  - hay un verso vacío o una pausa de más de 5 s (casi ninguna letra
      //    de LRCLIB/NetEase trae líneas vacías, así que no basta con eso),
      //  - vuelve un verso que ya abrió una estrofa antes (el estribillo),
      //  - o la estrofa actual ya tiene 4 versos.
      // El estilo sale del texto del primer verso: el estribillo, al volver,
      // repite su trazo. Dos estrofas seguidas nunca comparten estilo.
      const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').trim();
      const openers = new Set();
      const styleOf = new Map();
      // Versos que se repiten en la canción: suelen ser el estribillo.
      const seen = new Map();
      for (const L of this.lines) { const t = norm(L.text); if (t) seen.set(t, (seen.get(t) || 0) + 1); }
      let stanzaStyle = null, prevStyle = null, startNew = true, count = 0, opener = '';
      let stanzaShape = 'onda';
      this.lines.forEach((L, k) => {
        const prev = this.lines[k - 1];
        const text = norm(L.text);
        if (!text) { startNew = true; L.style = stanzaStyle || 'fluida'; return; }
        if (prev && L.start - prev.start > 5) startNew = true;
        // Un verso repetido seguido ("Yulelé, Yulelé…") no abre estrofa.
        const repeat = prev && norm(prev.text) === text;
        // Entrar en el estribillo: un verso que se repite en la canción,
        // cuando el anterior no lo era (si no, cada verso del estribillo
        // abriría una estrofa propia).
        const isRep = (t) => seen.get(t) > 1;
        const chorus = isRep(text) && !(prev && isRep(norm(prev.text))) && text !== opener && count >= 1;
        if (!repeat && (chorus || count >= 4)) startNew = true;
        if (startNew) {
          let style = this.strokePref !== 'aleatorio' ? this.strokePref : styleOf.get(text); // el estribillo recupera su estilo
          if (!style) {
            let idx = hash(text) % STYLES.length;
            if (STYLES[idx] === prevStyle) idx = (idx + 1) % STYLES.length;
            style = STYLES[idx];
            styleOf.set(text, style);
          }
          prevStyle = stanzaStyle = style;
          // Forma: el estilo estelar siempre como constelación real; los
          // demás, una de cada dos estrofas aprox. (también fija por estribillo).
          stanzaShape = ANGULAR.has(style) || style === 'pulso' ? 'onda'
            : style === 'estelar' || hash(text + '#forma') % 2 === 0 ? 'cielo' : 'onda';
          openers.add(text);
          opener = text;
          startNew = false;
          count = 0;
        }
        count++;
        L.style = stanzaStyle;
        L.shape = stanzaShape;
      });
    }

    fontFor(size, strong, italic) {
      return `${italic ? 'italic ' : ''}${strong ? 500 : 300} ${size}px ${FONT}`;
    }

    // ---------- Composición de cada verso (se calcula una vez) ----------
    build(i) {
      if (this.cache.has(i)) return this.cache.get(i);
      const { w: W, h: H, ctx } = this;
      let toks, start, end, still = false, style = 'fluida', exact = null, shape = 'onda';
      if (i < 0) {
        toks = tokenize(this.title);
        start = -1e9; end = 1e9; still = true;
      } else {
        const L = this.lines[i];
        style = L.style || 'fluida';
        shape = L.shape || 'onda';
        start = L.start;
        const next = this.lines[i + 1];
        end = next ? next.start : start + 6;
        if (L.words && L.words.length) {
          // Tiempos reales por palabra (LRCLIB): no hay que adivinar nada.
          toks = tokenize(L.words.map((w) => w.text).join(' '));
          exact = L.words.map((w) => w.t);
          if (exact.length !== toks.length) { toks = tokenize(L.text); exact = null; }
        } else {
          toks = tokenize(L.text);
        }
      }
      if (!toks.length) toks = [{ text: '♪', bg: false }];

      const rng = rngFrom(hash(this.key + '|' + i));
      const n = toks.length;
      const base = clamp(W * 0.021, 15, 34);
      const size = base * Math.min(1, Math.sqrt(8 / n));
      const span = Math.min(W * 0.82, Math.max(W * 0.3, n * size * 4.4));
      const x0 = (W - span) / 2;
      const step = n > 1 ? span / (n - 1) : 0;
      const cy = H * this.cyFrac;
      const amp = Math.min(H * 0.16, 160) * this.ampScale;

      // Puntos sobre una ola suave (cada verso con su ritmo). "Estelar" los
      // reparte más sueltos. Los coros se apartan hacia fuera, como un eco.
      const wavePhase = rng() * TAU;
      const waveFreq = 0.95 + rng() * 0.6;
      let sign = rng() < 0.5 ? 1 : -1;
      const pts = shape === 'cielo' && n > 2 ? this.skyPoints(toks, rng, size, cy, amp) : toks.map((tk, k) => {
        sign = -sign;
        let y = style === 'pulso'
          ? cy - amp * (0.35 + rng() * 0.45)
          : style === 'estelar' || ANGULAR.has(style)
          ? cy + sign * amp * (ANGULAR.has(style) ? 0.4 + rng() * 0.5 : 0.25 + rng() * 0.6)
          : cy + Math.sin(wavePhase + k * waveFreq) * amp * (style === 'arcos' ? 0.55 : 0.75) + (rng() - 0.5) * amp * 0.35;
        if (tk.bg) y = clamp(y + (y < cy ? -1 : 1) * amp * 0.55, cy - amp * 1.35, cy + amp * 1.35);
        return {
          x: n > 1 ? x0 + k * step + (rng() - 0.5) * step * 0.35 : W / 2,
          y,
          ph: rng() * TAU,
          drift: (tk.bg ? 4 : 2) + rng() * 3.5,
        };
      });

      // Tiempos: reales si los hay; si no, el verso se reparte por longitud.
      let times, sung;
      if (exact) {
        times = exact;
        sung = Math.max(0.4, exact[exact.length - 1] - start + 0.4);
      } else {
        const weights = toks.map((tk) => tk.text.length + 1);
        const total = weights.reduce((a, b) => a + b, 0);
        sung = Math.min((end - start) * 0.92, n * 0.42 + 0.5);
        let acc = 0;
        times = weights.map((wt) => {
          const t = start + (sung * acc) / total;
          acc += wt;
          return t;
        });
      }

      // Pulso: como en un electrocardiograma real, el eje horizontal es el
      // tiempo. Palabras rápidas → picos pegados; pausas → tramo plano largo.
      if (style === 'pulso' && n > 1) {
        const t0 = times[0], dur = Math.max(0.3, times[n - 1] - t0);
        const width = clamp(dur * 260, W * 0.3, W * 0.82); // ~260 px por segundo
        const left = (W - width) / 2;
        const minGap = Math.max(12, size * 0.7);
        const xs = times.map((t) => left + (width * (t - t0)) / dur);
        for (let k = 1; k < n; k++) if (xs[k] - xs[k - 1] < minGap) xs[k] = xs[k - 1] + minGap;
        const over = xs[n - 1] - (left + width);
        if (over > 0) { // si la separación mínima lo alargó, volver a encajarlo
          const f = width / (xs[n - 1] - xs[0]);
          for (let k = 0; k < n; k++) xs[k] = left + (xs[k] - xs[0]) * f;
        }
        // Etiquetas en dos filas: si una palabra choca con la anterior, su
        // pico sube a una segunda altura para que no se monten.
        ctx.font = this.fontFor(size, false);
        const rowEnd = [-1e9, -1e9];
        for (let k = 0; k < n; k++) {
          const half = ctx.measureText(toks[k].text).width / 2 + 5;
          let row = xs[k] - half > rowEnd[0] + 4 ? 0 : 1;
          if (row === 1 && xs[k] - half <= rowEnd[1] + 4) row = 0;
          rowEnd[row] = xs[k] + half;
          pts[k].x = xs[k];
          pts[k].y = cy - amp * (row ? 0.95 : 0.4) - rng() * amp * 0.12;
        }
      }

      const items = toks.map((tk, k) => {
        const s = tk.bg ? size * 0.82 : size;
        ctx.font = this.fontFor(s, false, tk.bg);
        const half = ctx.measureText(tk.text).width / 2 + 6;
        return {
          word: tk.text,
          bg: tk.bg,
          half,
          above: pts[k].y < cy,
          t: times[k],
          sparks: Array.from({ length: 7 }, () => ({
            ang: rng() * TAU, spd: 16 + rng() * 34, r: 0.6 + rng() * 1.1,
          })),
        };
      });

      const layout = { index: i, seed: hash(this.key + '|' + i), ecgBase: cy + amp * 0.45, items, pts, size, start, end, sung, still, style, shape, links: shape === 'cielo' ? this.skyLinks(pts, size) : [] };
      this.cache.set(i, layout);
      return layout;
    }

    // ---------- Constelación "de verdad" ----------
    // Las estrellas se reparten por una franja del cielo y el trazo las
    // recorre como un paseo: avanza, gira y a veces vuelve hacia atrás, así
    // que las líneas pueden cruzarse, como en las constelaciones reales.
    skyPoints(toks, rng, size, cy, amp) {
      const W = this.w;
      const n = toks.length;
      const xMin = W * 0.1, xMax = W * 0.9;
      const yMin = cy - amp * 1.15, yMax = cy + amp * 1.15;
      const minD = Math.max(size * 3.2, Math.min(W * 0.07, 95));
      const far = (x, y, list) => list.every((p) => Math.hypot(p.x - x, p.y - y) >= minD);
      const inside = (x, y) => x >= xMin && x <= xMax && y >= yMin && y <= yMax;
      const pts = [];
      let x = xMin + rng() * (xMax - xMin) * 0.35;
      let y = yMin + rng() * (yMax - yMin);
      let ang = (rng() - 0.5) * 1.2; // empieza mirando más o menos a la derecha
      for (let k = 0; k < n; k++) {
        if (k > 0) {
          let ok = false;
          for (let tries = 0; tries < 40 && !ok; tries++) {
            const a = ang + (rng() - 0.5) * (tries < 20 ? 2.6 : 6);
            const d = minD * (1 + rng() * 1.3);
            const nx = x + Math.cos(a) * d, ny = y + Math.sin(a) * d * 0.7;
            if (inside(nx, ny) && far(nx, ny, pts)) { x = nx; y = ny; ang = a; ok = true; }
          }
          for (let tries = 0; tries < 60 && !ok; tries++) {
            const nx = xMin + rng() * (xMax - xMin), ny = yMin + rng() * (yMax - yMin);
            if (far(nx, ny, pts)) { x = nx; y = ny; ok = true; }
          }
        }
        pts.push({ x, y, ph: rng() * TAU, drift: (toks[k].bg ? 4 : 2) + rng() * 3 });
      }
      return pts;
    }

    // Uniones extra entre estrellas cercanas que no van seguidas: cierran
    // figuras (un triángulo, un cuadrilátero), como en un mapa estelar.
    skyLinks(pts, size) {
      const n = pts.length;
      if (n < 4) return [];
      const lim = Math.max(size * 6, Math.min(this.w * 0.16, 200));
      const cands = [];
      for (let a = 0; a < n; a++) {
        for (let b = a + 2; b < n; b++) {
          const d = Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y);
          if (d < lim) cands.push([d, a, b]);
        }
      }
      cands.sort((p, q) => p[0] - q[0]);
      return cands.slice(0, Math.min(2, Math.floor(n / 4) + 1)).map(([, a, b]) => [a, b]);
    }

    livePoint(p, now) {
      return {
        x: p.x + Math.sin(now * 0.0006 + p.ph) * p.drift,
        y: p.y + Math.cos(now * 0.0005 + p.ph * 1.3) * p.drift * 0.8,
      };
    }

    // Tramo k (de la estrella k-1 a la k). Los medios de la música hacen que
    // la línea vibre como una cuerda.
    // Los puntos de cada tramo se recalculan en cada fotograma. Para no crear
    // cientos de objetos nuevos por fotograma (que el motor web tiene que ir
    // limpiando, con pequeños tirones cada pocos segundos), se reutiliza el
    // mismo array para el mismo tramo de un fotograma al siguiente.
    pooled(id, pts) {
      if (!this.pool) this.pool = new Map();
      let buf = this.pool.get(id);
      if (!buf) {
        if (this.pool.size > 400) this.pool.clear();
        buf = [];
        this.pool.set(id, buf);
      }
      for (let i = 0; i < pts.length; i++) {
        if (!buf[i]) buf[i] = { x: 0, y: 0 };
        buf[i].x = pts[i].x;
        buf[i].y = pts[i].y;
      }
      buf.length = pts.length;
      return buf;
    }

    // `age`: segundos desde que el trazo llegó a la estrella k (para la cuerda).
    samples(live, k, style, now, age = 9, seed = 0) {
      const a = live[k - 1], b = live[k];
      if (ANGULAR.has(style)) return this.angularSamples(a, b, k, style, now, age, seed);
      if (style === 'pulso') return this.ecgSamples(a, b, now, age);
      return this.curveSamples(live, k, style, now, a, b, seed, age);
    }

    curveSamples(live, k, style, now, a, b, seed, age) {
      let c1, c2;
      if (style === 'estelar' || style === 'electrica' || style === 'cuerda') {
        c1 = { x: a.x + (b.x - a.x) / 3, y: a.y + (b.y - a.y) / 3 };
        c2 = { x: a.x + (b.x - a.x) * 2 / 3, y: a.y + (b.y - a.y) * 2 / 3 };
      } else if (style === 'arcos') {
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        let nx = -dy / len, ny = dx / len;
        if (ny > 0) { nx = -nx; ny = -ny; }
        const bow = len * 0.28;
        c1 = { x: a.x + dx * 0.25 + nx * bow, y: a.y + dy * 0.25 + ny * bow };
        c2 = { x: b.x - dx * 0.25 + nx * bow, y: b.y - dy * 0.25 + ny * bow };
      } else {
        // Catmull-Rom: curva continua sin esquinas entre todas las estrellas.
        const p0 = live[k - 2] || a, p3 = live[k + 1] || b;
        const T = 0.9 / 6;
        c1 = { x: a.x + (b.x - p0.x) * T, y: a.y + (b.y - p0.y) * T };
        c2 = { x: b.x - (p3.x - a.x) * T, y: b.y - (p3.y - a.y) * T };
      }
      const A = this.audio;
      const low = this.quality === 'low';
      const vib = low ? 0 : A.mid * 3.2;
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      if (!this.pool) this.pool = new Map();
      const id = seed * 131 + k * 7 + 3;
      let out = this.pool.get(id);
      if (!out) { if (this.pool.size > 400) this.pool.clear(); out = []; this.pool.set(id, out); }
      let n = 0;
      const N = style === 'electrica' ? 14 : style === 'senal' ? Math.max(24, Math.round(len / 5)) : low ? 12 : 22;
      // Rayo: cada ~70 ms cambia de forma (los extremos quedan fijos).
      const zap = style === 'electrica' ? rngFrom(hash(this.key + ':' + k + ':' + Math.floor(now / 70))) : null;
      const pluck = Math.exp(-Math.max(0, age) * 2.4); // cuerda: golpe que se apaga
      for (let s = 0; s <= N; s++) {
        const u = s / N;
        // Bézier en línea (sin crear un objeto por punto).
        const v = 1 - u, k0 = v * v * v, k1 = 3 * v * v * u, k2 = 3 * v * u * u, k3 = u * u * u;
        const p = this._tmp || (this._tmp = { x: 0, y: 0 });
        p.x = k0 * a.x + k1 * c1.x + k2 * c2.x + k3 * b.x;
        p.y = k0 * a.y + k1 * c1.y + k2 * c2.y + k3 * b.y;
        let d = 0;
        if (style === 'cuerda') {
          // Modo fundamental + segundo armónico, como una cuerda real.
          d = Math.sin(Math.PI * u) * Math.sin(now * 0.034 + k) * (8 * pluck + 2.5 * A.mid)
            + Math.sin(2 * Math.PI * u) * Math.sin(now * 0.051 + k * 2) * (3.5 * pluck);
        } else if (style === 'electrica') {
          if (s > 0 && s < N) d = (zap() - 0.5) * Math.min(len * 0.2, 28) * (0.6 + 0.9 * A.level);
        } else if (style === 'senal') {
          d = Math.sin((u * len) / 9 - now * 0.012) * (2.5 + 7 * A.level) * Math.sin(Math.PI * u);
        } else if (vib > 0.05) {
          d = Math.sin(u * Math.PI) * Math.sin(now * 0.028 + k * 1.7 + u * 9) * vib;
        }
        if (d) {
          p.x += nx * d;
          p.y += ny * d;
        }
        if (!out[n]) out[n] = { x: 0, y: 0 };
        out[n].x = p.x;
        out[n].y = p.y;
        n++;
      }
      out.length = n;
      return out;
    }

    // Eléctrica: de vez en cuando sale una ramita del rayo, como una chispa.
    electricForks(segs, alpha, now) {
      if (this.quality === 'low') return;
      const { ctx } = this;
      const tick = Math.floor(now / 90);
      ctx.beginPath();
      segs.forEach((seg, i) => {
        if (seg.e < 1 || !seg.fresh) return;
        const r = rngFrom(hash(this.key + '~' + i + '~' + tick));
        if (r() > 0.35 + 0.4 * this.audio.level) return;
        const p = seg.pts[1 + Math.floor(r() * (seg.pts.length - 2))];
        let ang = r() * TAU, x = p.x, y = p.y;
        ctx.moveTo(x, y);
        for (let s = 0; s < 3; s++) {
          ang += (r() - 0.5) * 1.6;
          const d = 6 + r() * 10;
          x += Math.cos(ang) * d;
          y += Math.sin(ang) * d;
          ctx.lineTo(x, y);
        }
      });
      ctx.strokeStyle = `rgba(255,255,255,${0.7 * alpha})`;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    // Electrocardiograma entre dos latidos. a y b son picos R (las palabras);
    // entre ellos: bajada S, vuelta a la línea base, onda T, tramo plano,
    // onda P, pequeña bajada Q y subida al pico de la palabra siguiente.
    // Al llegar la palabra, su pico late más alto y luego se asienta.
    ecgSamples(a, b, now, age) {
      const A = this.audio;
      const base = this.ecgBase != null ? this.ecgBase : Math.max(a.y, b.y) + 40;
      const h = Math.max(12, base - Math.min(a.y, b.y));
      const beat = 1 + 0.35 * Math.exp(-Math.max(0, age) * 3);
      const bx = (u) => a.x + (b.x - a.x) * u;
      const wave = 1 + 0.6 * A.level; // ondas P y T más altas con más volumen
      const pts = [
        [0, a.y],
        [0.035, base + h * 0.28],               // S
        [0.075, base],
        [0.14, base - h * 0.1 * wave],          // T
        [0.2, base - h * 0.14 * wave],
        [0.26, base - h * 0.1 * wave],
        [0.32, base],
        [0.62, base],
        [0.67, base - h * 0.07 * wave],         // P
        [0.72, base],
        [0.88, base],
        [0.92, base + h * 0.12],                // Q
        [1, base - (base - b.y) * beat],        // R: la palabra (late al llegar)
      ];
      // Más puntos en los tramos rectos para que el trazo avance a ritmo constante.
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        const [u, y] = pts[i];
        if (i > 0) {
          const [u0, y0] = pts[i - 1];
          const steps = Math.max(1, Math.round(((u - u0) * Math.abs(b.x - a.x)) / 18));
          for (let s = 1; s < steps; s++) {
            const f = s / steps;
            out.push({ x: bx(u0 + (u - u0) * f), y: y0 + (y - y0) * f });
          }
        }
        out.push({ x: bx(u), y });
      }
      return out;
    }

    // Nodo de palabra para los estilos angulares: un rombo pequeño que marca
    // dónde termina un tramo y empieza el siguiente.
    node(x, y, alpha) {
      const { ctx } = this;
      const r = 4.5;
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // Zigzag de ángulo recto entre dos estrellas: a → codo → b. El codo cae
    // en horizontal desde a o hasta b (según la semilla), y el efecto de cada
    // estilo solo desplaza el interior de cada tramo: las esquinas (la
    // estrella y el codo) quedan nítidas y cada salto de palabra se ve.
    angularSamples(a, b, k, style, now, age, seed) {
      const A = this.audio;
      const r = rngFrom(seed * 31 + k * 7919);
      const f = 0.35 + r() * 0.3;
      const flatFirst = r() < 0.55;
      const e = flatFirst ? { x: a.x + (b.x - a.x) * f, y: a.y } : { x: b.x - (b.x - a.x) * f, y: b.y };
      const zap = style === 'electrica' ? rngFrom(hash(this.key + ':' + k + ':' + Math.floor(now / 70))) : null;
      // El efecto solo vive en el tramo que acaba de llegar a su palabra y se
      // apaga en ~1,5 s: los tramos ya cantados quedan como un zigzag limpio,
      // y el rayo / la cuerda / la onda marcan el salto a cada palabra.
      const fresh = Math.exp(-Math.max(0, age) * 2);
      const pluck = Math.exp(-Math.max(0, age) * 2.4);
      const out = [];
      [[a, e], [e, b]].forEach(([p, q], leg) => {
        const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        const N = style === 'senal' ? Math.max(8, Math.round(len / 5)) : style === 'electrica' ? Math.max(4, Math.round(len / 14)) : 14;
        for (let s = leg === 0 ? 0 : 1; s <= N; s++) {
          const u = s / N;
          const env = Math.sin(Math.PI * u); // 0 en las esquinas
          let d = 0;
          if (fresh < 0.02) {
            d = 0;
          } else if (style === 'cuerda') {
            d = env * Math.sin(now * 0.034 + k + leg) * (5 * pluck + 1 * A.mid * fresh)
              + Math.sin(2 * Math.PI * u) * Math.sin(now * 0.051 + k * 2 + leg) * (1.8 * pluck);
          } else if (style === 'electrica') {
            if (s > 0 && s < N) d = (zap() - 0.5) * Math.min(len * 0.22, 20) * (0.7 + 0.8 * A.level) * fresh;
          } else if (style === 'senal') {
            d = env * Math.sin((u * len) / 8 - now * 0.014) * (3 + 6 * A.level) * fresh;
          }
          out.push({ x: p.x + dx * u + nx * d, y: p.y + dy * u + ny * d });
        }
      });
      return out;
    }

    // Brillo y grosor del trazo según el estilo (la eléctrica parpadea).
    strokeLook(style, now) {
      const A = this.audio;
      if (style === 'electrica') {
        const f = 0.65 + 0.35 * rngFrom(Math.floor(now / 70))();
        return { glowA: 0.22 + 0.3 * A.level, glowW: 9 + 7 * A.bass, coreW: 2.1 + 0.6 * A.mid, coreA: 0.95 * f };
      }
      if (style === 'cuerda') return { glowA: 0.1 + 0.18 * A.level, glowW: 5 + 4 * A.bass, coreW: 1.6, coreA: 0.9 };
      if (style === 'pulso') return { glowA: 0.16 + 0.24 * A.level, glowW: 6 + 5 * A.bass, coreW: 1.9 + 0.4 * A.mid, coreA: 0.92 };
      if (style === 'senal') return { glowA: 0.14 + 0.24 * A.level, glowW: 6 + 5 * A.bass, coreW: 1.7, coreA: 0.85 };
      if (style === 'punteada') return { glowA: 0.12 + 0.22 * A.level, glowW: 7 + 6 * A.bass, coreW: 2.7 + 0.8 * A.mid, coreA: 0.82 };
      return { glowA: 0.12 + 0.22 * A.level, glowW: 7 + 6 * A.bass, coreW: 1.8 + 0.6 * A.mid, coreA: 0.82 };
    }

    // Añade al path actual el trozo [0, prog] de la polilínea; devuelve la punta.
    trace(pts, prog) {
      const { ctx } = this;
      let total = 0;
      const lens = [];
      for (let s = 1; s < pts.length; s++) {
        const l = Math.hypot(pts[s].x - pts[s - 1].x, pts[s].y - pts[s - 1].y);
        lens.push(l);
        total += l;
      }
      let left = total * prog;
      ctx.moveTo(pts[0].x, pts[0].y);
      let head = pts[0];
      for (let s = 1; s < pts.length && left > 0; s++) {
        const l = lens[s - 1];
        const f = l > 0 ? Math.min(1, left / l) : 1;
        head = { x: pts[s - 1].x + (pts[s].x - pts[s - 1].x) * f, y: pts[s - 1].y + (pts[s].y - pts[s - 1].y) * f };
        ctx.lineTo(head.x, head.y);
        left -= l;
      }
      return head;
    }

    star(x, y, r, alpha, rot) {
      const { ctx } = this;
      this.glow(x, y, r * 3.2, alpha);
      this.glow(x, y, r * 1.4, alpha, true);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#fff';
      // Estrella de 4 puntas con lados curvos hacia dentro.
      const ray = (len, wid) => {
        ctx.beginPath();
        ctx.moveTo(0, -len);
        ctx.quadraticCurveTo(wid, -wid, len, 0);
        ctx.quadraticCurveTo(wid, wid, 0, len);
        ctx.quadraticCurveTo(-wid, wid, -len, 0);
        ctx.quadraticCurveTo(-wid, -wid, 0, -len);
        ctx.fill();
      };
      ray(r, r * 0.16);
      ctx.rotate(TAU / 8);
      ctx.globalAlpha = alpha * 0.55;
      ray(r * 0.55, r * 0.1);
      ctx.restore();
    }

    // Estrellas ya cantadas: cada una titila a su ritmo (según su fase), con
    // un destello en cruz pequeño cuando llega a su punto más alto. Laten
    // un poco con los graves, pero siempre muy por debajo de la principal.
    smallStar(x, y, ph, alpha, scale, now, accent) {
      const { ctx } = this;
      const A = this.audio;
      const tw = 0.5 + 0.5 * Math.sin(now * (0.0021 + (ph % 1) * 0.0018) + ph * 3.1);
      const glowR = (6 + 5 * tw + 6 * A.bass) * scale;
      this.glow(x, y, glowR, alpha * (0.35 + 0.35 * tw + 0.3 * A.bass), !accent && tw > 0.7);
      ctx.globalAlpha = alpha * (0.7 + 0.3 * tw);
      ctx.fillStyle = accent ? `rgb(${this.accent})` : '#fff';
      ctx.beginPath();
      ctx.arc(x, y, (1.4 + 0.7 * tw) * scale, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      // Destello en cruz en el pico del titileo (no en calidad baja).
      const peak = (tw - 0.78) / 0.22;
      if (peak > 0 && this.quality !== 'low') {
        const r = (5 + 4 * peak + 4 * A.bass) * scale;
        ctx.save();
        ctx.globalAlpha = alpha * peak * 0.8;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x - r, y); ctx.lineTo(x + r, y);
        ctx.moveTo(x, y - r); ctx.lineTo(x, y + r);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Aura de la estrella actual: 32 rayos que siguen el espectro de la música.
    aura(x, y, r, alpha) {
      const { ctx } = this;
      const B = this.audio.bands;
      let energy = 0;
      for (const v of B) energy += v;
      if (energy < 0.3) return;
      ctx.beginPath();
      const rays = BANDS * 2;
      for (let i = 0; i < rays; i++) {
        const v = B[i < BANDS ? i : rays - 1 - i]; // espejo: graves arriba y abajo
        const ang = (i / rays) * TAU - Math.PI / 2;
        const r0 = r * 1.5, r1 = r0 + 3 + v * r * 2.2;
        ctx.moveTo(x + Math.cos(ang) * r0, y + Math.sin(ang) * r0);
        ctx.lineTo(x + Math.cos(ang) * r1, y + Math.sin(ang) * r1);
      }
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(${this.accent},${0.55 * alpha})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // ---------- Dibujo de un verso ----------
    drawLayout(L, t, alpha, now, exit = 0) {
      if (alpha <= 0.01) return;
      if (this.mode === 'busqueda') return this.drawSearch(L, t, alpha, now, exit);
      if (this.mode === 'vuelo' || (this.mode === 'palabra' && L.still)) return this.drawFlight(L, t, alpha, now, exit);
      if (this.mode === 'palabra') return this.drawSingle(L, t, alpha, now, exit);
      const { ctx } = this;
      const A = this.audio;
      const live = L.pts.map((p) => this.livePoint(p, now));
      const since = (k) => (L.still ? 99 : t - L.items[k].t);

      let current = -1;
      L.items.forEach((_, k) => { if (since(k) >= 0) current = k; });
      const active = !L.still && t < L.start + L.sung + 1.2;

      ctx.save();
      if (exit > 0) {
        // Al irse, el verso sube un poco y se desvanece.
        const s = 1 + exit * 0.04;
        ctx.translate(this.w / 2, this.h * this.cyFrac - exit * 30);
        ctx.scale(s, s);
        ctx.translate(-this.w / 2, -this.h * this.cyFrac);
      }

      this.ecgBase = L.ecgBase;
      // Trazos: los de la voz principal y, aparte, los que llevan a un coro.
      const main = [], echo = [], heads = [];
      for (let k = 1; k < L.items.length; k++) {
        const prog = L.still ? 1 : clamp((since(k) + DRAW) / DRAW);
        if (prog <= 0) continue;
        const age = L.still ? 9 : since(k);
        const seg = { pts: this.samples(live, k, L.style, now, age, L.seed), e: easeInOut(prog), fresh: age < 1.2 };
        (L.items[k].bg || L.items[k - 1].bg ? echo : main).push(seg);
        if (prog < 1) heads.push(seg);
      }

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      const tips = [];
      for (const seg of main) {
        const h = this.trace(seg.pts, seg.e);
        if (heads.includes(seg)) tips.push(h);
      }
      // Brillo ancho que respira con el volumen y se ensancha con los graves.
      const look = this.strokeLook(L.style, now);
      ctx.strokeStyle = `rgba(${this.accent},${look.glowA * alpha})`;
      ctx.lineWidth = look.glowW;
      ctx.stroke();
      if (L.style === 'punteada') ctx.setLineDash([0.1, 6]);
      ctx.lineWidth = look.coreW;
      ctx.strokeStyle = `rgba(255,255,255,${look.coreA * alpha})`;
      ctx.stroke();
      ctx.setLineDash([]);
      if (L.style === 'electrica') this.electricForks(main, alpha, now);

      if (L.style === 'hilo') {
        // Hilo fino que acompaña a la curva, un poco separado.
        ctx.beginPath();
        for (const { pts, e } of main) {
          const shifted = pts.map((p, s) => {
            const q = pts[Math.min(pts.length - 1, s + 1)], r = pts[Math.max(0, s - 1)];
            const dx = q.x - r.x, dy = q.y - r.y, l = Math.hypot(dx, dy) || 1;
            return { x: p.x - (dy / l) * 6, y: p.y + (dx / l) * 6 };
          });
          this.trace(shifted, e);
        }
        ctx.strokeStyle = `rgba(${this.accent},${0.45 * alpha})`;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      // Coros: línea discontinua y fina, del color de acento.
      if (echo.length) {
        ctx.beginPath();
        for (const seg of echo) {
          const h = this.trace(seg.pts, seg.e);
          if (heads.includes(seg)) tips.push(h);
        }
        ctx.setLineDash([5, 6]);
        ctx.strokeStyle = `rgba(${this.accent},${0.7 * alpha})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Uniones extra de la constelación real: aparecen al terminar el verso.
      if (L.links && L.links.length) {
        const q = L.still ? 1 : clamp((t - (L.start + L.sung)) / 0.9);
        if (q > 0) {
          ctx.beginPath();
          for (const [a, b] of L.links) {
            const pa = live[a], pb = live[b];
            ctx.moveTo(pa.x, pa.y);
            ctx.lineTo(pa.x + (pb.x - pa.x) * easeOut(q), pa.y + (pb.y - pa.y) * easeOut(q));
          }
          ctx.strokeStyle = `rgba(255,255,255,${0.38 * alpha})`;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }

      // Cometa en la punta del trazo que se está dibujando.
      for (const h of tips) {
        this.glow(h.x, h.y, 16 + 10 * A.bass, alpha);
        this.glow(h.x, h.y, 5, alpha, true);
      }

      // Onda y chispas al aparecer cada palabra.
      L.items.forEach((it, k) => {
        const dt = since(k);
        if (L.still || dt < 0 || dt > 1.1) return;
        const p = live[k];
        if (dt < 0.7) {
          const q = dt / 0.7;
          ctx.strokeStyle = `rgba(${this.accent},${(1 - q) * 0.55 * alpha})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 4 + easeOut(q) * 30, 0, TAU);
          ctx.stroke();
        }
        const q = dt / 1.1;
        ctx.fillStyle = it.bg ? `rgb(${this.accent})` : '#fff';
        for (const s of it.sparks) {
          const d = s.spd * easeOut(q);
          ctx.globalAlpha = (1 - q) * 0.85 * alpha;
          ctx.beginPath();
          ctx.arc(p.x + Math.cos(s.ang) * d, p.y + Math.sin(s.ang) * d + q * q * 6, s.r * (1 - q * 0.5), 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      });

      // Estrellas pasadas y palabras.
      ctx.textAlign = 'center';
      L.items.forEach((it, k) => {
        const dt = since(k);
        if (dt < 0) return;
        const p = live[k];
        const isCur = active && k === current;
        const ap = clamp(dt / 0.4);
        const a = alpha * Math.min(1, ap * 1.8);

        if (!isCur) {
          this.smallStar(p.x, p.y, L.pts[k].ph, a, it.bg ? 0.8 : 1, now, it.bg);
          if (ANGULAR.has(L.style)) this.node(p.x, p.y, a);
        }

        const size = (it.bg ? L.size * 0.82 : L.size) * (isCur ? 1.2 : 1);
        const pop = 0.75 + 0.25 * easeOutBack(ap);
        const lift = (1 - easeOut(ap)) * 10;
        const lx = clamp(p.x, it.half + 8, this.w - it.half - 8);
        const ly = it.above ? p.y - size * 0.9 - lift : p.y + size * 1.5 + lift;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.scale(pop, pop);
        ctx.font = this.fontFor(size, isCur, it.bg);
        if (isCur) {
          // Halo detrás de la palabra actual (sin shadowBlur), late con los graves.
          ctx.globalAlpha = a * (0.3 + 0.12 * Math.sin(now * 0.005) + 0.35 * A.bass);
          ctx.fillStyle = `rgb(${this.accent})`;
          ctx.fillText(it.word, 0, 1.5);
        }
        ctx.globalAlpha = a * (isCur ? 1 : it.bg ? 0.7 : 0.78);
        ctx.fillStyle = it.bg && !isCur ? `rgb(${this.accent})` : '#fff';
        ctx.fillText(it.word, 0, 0);
        ctx.restore();
      });
      ctx.globalAlpha = 1;

      if (current >= 0 && (active || L.still)) {
        const k = L.still ? L.items.length - 1 : current;
        const p = live[k];
        const born = L.still ? 1 : easeOutBack(clamp(since(k) / 0.35));
        const r = L.size * 0.55 * (1 + 0.08 * Math.sin(now * 0.004) + 0.5 * A.bass) * born;
        if (!L.still && this.quality !== 'low') this.aura(p.x, p.y, L.size * 0.55, alpha * born);
        this.star(p.x, p.y, r, alpha, now * 0.0004);
        if (exit === 0) this.starPos = { x: p.x, y: p.y };
      }
      ctx.restore();
    }

    // ---------- Modo vuelo ----------
    // Cada palabra nace en el punto de fuga (al fondo, pequeña) y viene hacia
    // ti frenando hasta su sitio, justo cuando se canta. La estela son copias
    // de la palabra en los instantes anteriores, cada vez más tenues: es el
    // desenfoque de movimiento, sin filtros (que en Linux son caros). Al
    // llegar el verso siguiente, las palabras siguen de largo hacia la cámara.
    // Vuelo usa la misma tipografía que Palabra (marcador o grotesca, en
    // mayúsculas, con tinta y sombra dura); solo cambia el tamaño.
    flightFont(size, bg) {
      return this.singleFont(size, bg);
    }

    flightLayout(L) {
      if (L.flight) return L.flight;
      const { w: W, h: H, ctx } = this;
      const n = L.items.length;
      const maxW = W * 0.88;
      const cy = H * this.cyFrac;
      // Letra grande y en negrilla. Si el verso no cabe en ~3 filas dentro de
      // la mitad de la pantalla, se reduce hasta que quepa.
      let size = clamp(W * 0.075, 44, 150) * Math.min(1, Math.sqrt(6 / Math.max(1, n)));
      let ws, rows, gap, lh;
      for (let tries = 0; tries < 12; tries++) {
        gap = size * 0.3;
        lh = size * 1.18;
        ws = L.items.map((it) => {
          ctx.font = this.flightFont(it.bg ? size * 0.78 : size, it.bg);
          // El trazo del marcador se sale de la caja de cada letra: margen extra.
          return ctx.measureText(it.word.toLocaleUpperCase('es')).width * (this.wordFont === 'marcador' ? 1.12 : 1.04);
        });
        rows = [[]];
        let rowW = 0;
        ws.forEach((wd, k) => {
          if (rows[rows.length - 1].length && rowW + gap + wd > maxW) { rows.push([]); rowW = 0; }
          rowW += (rows[rows.length - 1].length ? gap : 0) + wd;
          rows[rows.length - 1].push(k);
        });
        const widest = Math.max(...ws);
        if (rows.length * lh <= H * 0.5 * this.ampScale && widest <= maxW) break;
        size *= 0.88;
      }
      const rng = rngFrom(L.seed ^ 0x5bd1);
      const pos = new Array(n);
      rows.forEach((row, r) => {
        const total = row.reduce((a, k, j) => a + ws[k] + (j ? gap : 0), 0);
        let x = (W - total) / 2;
        const y = cy + (r - (rows.length - 1) / 2) * lh;
        for (const k of row) {
          const tx = x + ws[k] / 2;
          // Recorrido amplio: cada palabra sale de un punto del fondo al
          // otro lado del centro respecto a su sitio, así cruza la pantalla.
          const ang = rng() * TAU;
          pos[k] = {
            x: tx, y,
            ox: W / 2 - (tx - W / 2) * 0.6 + Math.cos(ang) * W * 0.18,
            oy: cy - (y - cy) * 0.6 + Math.sin(ang) * H * 0.14,
            ph: rng() * TAU,
            size: L.items[k].bg ? size * 0.78 : size,
            key: this.isKeyWord(L.items[k].word),
          };
          x += ws[k] + gap;
        }
      });
      L.flight = { size, pos, vx: W / 2, vy: cy };
      return L.flight;
    }

    drawFlight(L, t, alpha, now, exit) {
      const { ctx } = this;
      const A = this.audio;
      const F = this.flightLayout(L);
      const FLY = 0.85; // segundos de viaje
      const LEAD = 0.6; // sale antes para llegar cuando se canta
      const ghosts = this.quality === 'low' ? 3 : 6;
      let current = -1;
      if (!L.still) L.items.forEach((it, k) => { if (t >= it.t) current = k; });
      const active = !L.still && t < L.start + L.sung + 1.2;

      // Posición y tamaño de la palabra k en el instante de vuelo u (0..1) y
      // de salida e (0..1).
      const place = (k, u, e) => {
        const P = F.pos[k];
        const p = easeOut(clamp(u));
        let x = P.ox + (P.x - P.ox) * p;
        let y = P.oy + (P.y - P.oy) * p;
        // Escala de 1 a 10: nace a una décima de su tamaño final.
        let s = 0.1 + 0.9 * Math.pow(p, 1.4);
        if (e > 0) { // de largo: se abre desde el punto de fuga y crece
          const g = 1 + e * e * 3.2;
          x = F.vx + (x - F.vx) * g;
          y = F.vy + (y - F.vy) * g;
          s *= 1 + e * e * 3;
        }
        return { x, y, s };
      };

      this.updateWear();
      ctx.save();
      // Cada palabra es un sprite con su tinta (ver wordSprite): la gastada
      // debajo y la entera encima, según el volumen.
      const word = (it, x, y, s, a, k, ghost) => {
        if (a <= 0.01 || s <= 0.02) return;
        const P = F.pos[k];
        const S = this.wordSprite(L, k, P);
        const w = P.sw * s, h = P.sh * s;
        ctx.globalAlpha = Math.min(1, a);
        ctx.drawImage(S.worn, x - w / 2, y - h / 2, w, h);
        if (!ghost && this.wear < 0.99) {
          ctx.globalAlpha = Math.min(1, a) * (1 - this.wear);
          ctx.drawImage(S.clean, x - w / 2, y - h / 2, w, h);
        }
        ctx.globalAlpha = 1;
      };

      L.items.forEach((it, k) => {
        const u = L.still ? 1 : (t - (it.t - LEAD)) / FLY;
        if (u <= 0) return;
        const e = exit;
        const isCur = k === current && active;
        const P = F.pos[k];
        let a = alpha * clamp(u * 2.5) * (it.bg ? 0.65 : isCur ? 1 : 0.82) * (1 - e) * (1 - e);
        const here = place(k, u, e);
        // Flota un poco y late con los graves la palabra que se canta.
        if (u >= 1 && e === 0) {
          here.y += Math.sin(now * 0.0012 + P.ph) * 2;
          if (isCur) here.s *= 1 + 0.06 * A.bass;
        }
        // Estela: la palabra en los instantes anteriores del viaje.
        const moving = (u < 1.15 && !L.still) || e > 0;
        if (moving && a > 0.02) {
          for (let j = ghosts; j >= 1; j--) {
            const back = j * 0.065;
            const g = e > 0 ? place(k, u, Math.max(0, e - back)) : place(k, u - back, 0);
            const d = Math.hypot(g.x - here.x, g.y - here.y) + Math.abs(g.s - here.s) * F.size;
            if (d < 0.6) continue;
            word(it, g.x, g.y, g.s, a * 0.4 * (1 - j / (ghosts + 1)), k, true);
          }
        }
        if (isCur && e === 0 && this.quality !== 'low') {
          this.glow(here.x, here.y, F.size * 1.5 * here.s, 0.35 * a);
        }
        word(it, here.x, here.y, here.s, a, k);
        if (isCur && e === 0) this.starPos = { x: here.x, y: here.y };
      });
      ctx.restore();
    }

    // ---------- Modo palabra ----------
    // Como el vuelo, pero de una en una: solo la palabra que se canta, enorme
    // y en el trazo más grueso. Llega desde el fondo (de 1 a 10) y, cuando
    // sale la siguiente, sigue de largo hacia la cámara.
    singleWord(L, k) {
      if (!L.single) L.single = [];
      if (L.single[k]) return L.single[k];
      const { w: W, h: H, ctx } = this;
      const it = L.items[k];
      let size = Math.min(W * 0.2, H * 0.36);
      if (it.bg) size *= 0.72;
      ctx.font = this.singleFont(size, it.bg);
      // El trazo del marcador se sale de la caja de cada letra: margen extra.
      let wd = ctx.measureText(it.word.toLocaleUpperCase('es')).width * (this.wordFont === 'marcador' ? 1.18 : 1.06);
      if (wd > W * 0.86) { size *= (W * 0.86) / wd; wd = W * 0.86; }
      const rng = rngFrom((L.seed ^ 0x9e37) + k * 7919);
      const cy = H * this.cyFrac;
      // Destino dentro de un área central, no siempre en el centro exacto:
      // se aparta a un lado u otro lo que le deja su ancho.
      const roomX = Math.max(0, (W * 0.92 - wd) / 2);
      const tx = W / 2 + (rng() * 2 - 1) * Math.min(W * 0.17, roomX);
      const roomY = Math.max(0, H * 0.13 * this.ampScale - size * 0.1);
      const ty = cy + (rng() * 2 - 1) * roomY;
      const ang = rng() * TAU;
      L.single[k] = {
        size,
        x: tx, y: ty,
        // Sale del lado contrario, para cruzar la pantalla.
        ox: W / 2 - (tx - W / 2) * 0.8 + Math.cos(ang) * W * 0.16,
        oy: cy - (ty - cy) * 0.8 + Math.sin(ang) * H * 0.14,
        // Giro leve, como un cartel pegado a mano (±6°).
        rot: (rng() * 2 - 1) * 0.105,
        key: this.isKeyWord(it.word),
      };
      return L.single[k];
    }

    // Palabras clave: las que más se repiten en la canción o las muy largas.
    // Salen en el color del fondo en vez de blanco.
    computeKeyWords() {
      const norm = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      const count = new Map();
      for (const L of this.lines) {
        for (const w of (L.text || '').split(/\s+/)) {
          const n = norm(w);
          if (n.length >= 4) count.set(n, (count.get(n) || 0) + 1);
        }
      }
      const keys = new Set();
      for (const [w, c] of count) if ((c >= 4 && w.length >= 4) || w.length >= 9) keys.add(w);
      this.keyWords = keys;
      this.keyNorm = norm;
    }

    isKeyWord(word) {
      return !!(this.keyWords && this.keyNorm && this.keyWords.has(this.keyNorm(word)));
    }

    singleFont(size, bg) {
      return this.wordFont === 'grotesca'
        ? `${bg ? 'italic ' : ''}900 ${size}px "Inter Tight", ${FONT}`
        : `400 ${size}px "Permanent Marker", ${FONT}`;
    }

    // Textura de tinta: rayas de brocha seca casi horizontales, motas y unas
    // manchas suaves. Se usa como "goma": donde hay textura, la tinta falta.
    // Se genera una vez (512 px, se repite como patrón).
    inkTexture() {
      if (this._ink) return this._ink;
      const c = document.createElement('canvas');
      c.width = c.height = 512;
      const g = c.getContext('2d');
      const rng = rngFrom(4242);
      g.lineCap = 'round';
      g.strokeStyle = '#000';
      // Rayas: el pincel se queda sin tinta a lo largo del trazo.
      for (let i = 0; i < 65; i++) {
        const x = rng() * 512, y = rng() * 512, len = 30 + rng() * 260;
        const ang = (rng() - 0.5) * 0.16;
        g.globalAlpha = 0.35 + rng() * 0.65;
        g.lineWidth = 0.5 + Math.pow(rng(), 2.5) * 2.6;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
        g.stroke();
        // Repetir del otro lado para que el patrón empalme sin cortes.
        if (x + len > 512) {
          g.beginPath();
          g.moveTo(x - 512, y);
          g.lineTo(x - 512 + Math.cos(ang) * len, y + Math.sin(ang) * len);
          g.stroke();
        }
      }
      // Motas: poros del papel donde no llegó la tinta.
      g.fillStyle = '#000';
      for (let i = 0; i < 450; i++) {
        g.globalAlpha = 0.5 + rng() * 0.5;
        g.beginPath();
        g.arc(rng() * 512, rng() * 512, 0.4 + Math.pow(rng(), 3) * 2.6, 0, TAU);
        g.fill();
      }
      // Zonas más gastadas, suaves.
      for (let i = 0; i < 9; i++) {
        const x = rng() * 512, y = rng() * 512, r = 30 + rng() * 60;
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(0,0,0,0.35)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalAlpha = 1;
        g.fillStyle = gr;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      this._ink = c;
      return c;
    }

    // Color del fondo llevado a su versión más luminosa (para palabras clave).
    brightAccent() {
      const [r, g, b] = this.accent.split(',').map(Number);
      const m = Math.max(r, g, b, 1);
      const k = 255 / m;
      // Algo de blanco para que no quede chillón ni oscuro.
      const f = (v) => Math.round(Math.min(255, v * k) * 0.8 + 255 * 0.2);
      return `rgb(${f(r)},${f(g)},${f(b)})`;
    }

    // La palabra ya pintada con su canto y su textura de tinta, en canvas
    // propios: se hacen una sola vez y en cada fotograma solo se escalan.
    //  clean  tinta casi entera (con la música suave)
    //  worn   tinta muy gastada (con la música fuerte)
    //  red / cyan  siluetas para la separación de color en los golpes
    wordSprite(L, k, P) {
      if (P.spr && P.spriteDpr === this.dpr && P.spriteAcc === this.accent) return P.spr;
      const it = L.items[k];
      const dpr = this.dpr || 1;
      const text = it.word.toLocaleUpperCase('es');
      this.ctx.font = this.singleFont(P.size, it.bg);
      const tw = this.ctx.measureText(text).width;
      const padX = P.size * 0.3, padY = P.size * 0.35;
      const w = tw + padX * 2, h = P.size * 1.25 + padY * 2;
      const [ar, ag, ab] = this.accent.split(',').map(Number);
      const side = `rgb(${Math.round(ar * 0.3)},${Math.round(ag * 0.28)},${Math.round(ab * 0.36)})`;
      const face = it.bg ? `rgb(${this.accent})` : P.key ? this.brightAccent() : '#fff';
      const rng = rngFrom((L.seed ^ 0x1234) + k * 104729);
      const sc = P.size / 210;
      const mtx = window.DOMMatrix && new DOMMatrix()
        .translateSelf(rng() * 512, rng() * 512)
        .rotateSelf((rng() - 0.5) * 14)
        .scaleSelf(sc * (0.85 + rng() * 0.4), sc * (0.85 + rng() * 0.4));
      const make = (erase, shadow, solid) => {
        const c = document.createElement('canvas');
        c.width = Math.ceil(w * dpr);
        c.height = Math.ceil(h * dpr);
        const g = c.getContext('2d');
        g.scale(dpr, dpr);
        g.font = this.singleFont(P.size, it.bg);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const cx = w / 2, cy = h / 2;
        if (shadow) {
          // Sombra dura (canto) del color del fondo, como tinta impresa encima.
          g.fillStyle = side;
          const ex = P.size * 0.006, ey = P.size * 0.009;
          for (let i = 6; i >= 1; i--) g.fillText(text, cx + ex * i, cy + ey * i);
        }
        g.fillStyle = solid || face;
        g.fillText(text, cx, cy);
        // Tinta con huecos: la textura borra parte del trazo. Cada palabra
        // la toma desde otro punto y con otro giro, así ninguna se repite.
        const pat = g.createPattern(this.inkTexture(), 'repeat');
        if (mtx && pat.setTransform) pat.setTransform(mtx);
        g.globalCompositeOperation = 'destination-out';
        g.globalAlpha = erase;
        g.fillStyle = pat;
        g.fillRect(0, 0, w, h);
        return c;
      };
      // Las siluetas de color solo se crean si hacen falta (modo Palabra).
      let red = null, cyan = null;
      P.spr = {
        clean: make(0.35, true),
        worn: make(0.95, true),
        get red() { return red || (red = make(0.6, false, 'rgb(255,40,90)')); },
        get cyan() { return cyan || (cyan = make(0.6, false, 'rgb(40,230,255)')); },
      };
      P.spriteDpr = this.dpr;
      P.spriteAcc = this.accent;
      P.sw = w;
      P.sh = h;
      return P.spr;
    }

    // Eco del verso: el verso entero, enorme y muy tenue detrás de la
    // palabra, recortado por los bordes, como fondo tipográfico de póster.
    // Se pinta una vez a media resolución (al ser tan tenue no se nota).
    echoSprite(L) {
      if (L.echo && L.echoAcc === this.accent) return L.echo;
      const text = L.items.map((it) => it.word).join(' ').toLocaleUpperCase('es');
      const size = this.h * 0.42;
      const ctx = this.ctx;
      ctx.font = this.singleFont(size, false);
      const tw = ctx.measureText(text).width * 1.1;
      const q = 0.5;
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.ceil(tw * q));
      c.height = Math.ceil(size * 1.4 * q);
      const g = c.getContext('2d');
      g.scale(q, q);
      g.font = this.singleFont(size, false);
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillStyle = '#fff';
      g.fillText(text, tw * 0.04, size * 0.7);
      L.echo = { c, w: tw, h: size * 1.4 };
      L.echoAcc = this.accent;
      return L.echo;
    }

    drawEcho(L, t, a, now) {
      if (a <= 0.01 || L.still || this.quality === 'low') return;
      const E = this.echoSprite(L);
      const { ctx } = this;
      // Recorre despacio de derecha a izquierda mientras dura el verso.
      const dur = Math.max(2, L.end - L.start);
      const p = clamp((t - L.start) / dur);
      const W = this.w;
      const x = E.w > W * 0.84
        ? W * 0.08 - (E.w - W * 0.84) * p
        : (W - E.w) / 2 + W * 0.04 * (0.5 - p);
      const y = this.h * this.cyFrac - E.h / 2;
      ctx.globalAlpha = 0.055 * a;
      ctx.drawImage(E.c, x, y, E.w, E.h);
      ctx.globalAlpha = 1;
    }

    // Salpicadura de tinta al llegar cada palabra.
    splash(P, s) {
      const rng = rngFrom(Math.floor(performance.now()) ^ Math.floor(P.x * 31));
      const drops = [];
      const n = this.quality === 'low' ? 10 : 22;
      const halfW = (P.sw || P.size * 2) * 0.42 * s, halfH = P.size * 0.4 * s;
      for (let i = 0; i < n; i++) {
        const ang = rng() * TAU;
        // Salen del borde de la palabra hacia fuera.
        const ex = Math.cos(ang) * halfW, ey = Math.sin(ang) * halfH;
        const spd = 120 + rng() * 380;
        drops.push({
          x: P.x + ex, y: P.y + ey,
          vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd * 0.7 - 40,
          r: 1.2 + Math.pow(rng(), 2) * P.size * 0.05,
          stretch: 1 + rng() * 2,
        });
      }
      const blots = Array.from({ length: 4 }, () => ({
        x: P.x + (rng() * 2 - 1) * halfW, y: P.y + (rng() * 2 - 1) * halfH * 1.4,
        r: P.size * (0.04 + rng() * 0.07),
      }));
      this.splats.push({ at: performance.now(), drops, blots, key: P.key });
      if (this.splats.length > 5) this.splats.shift();
    }

    drawSplats(now) {
      if (!this.splats.length) return;
      const { ctx } = this;
      const LIFE = 900;
      this.splats = this.splats.filter((S) => now - S.at < LIFE);
      for (const S of this.splats) {
        const age = (now - S.at) / 1000;
        const q = age / (LIFE / 1000);
        const fade = 1 - q;
        ctx.fillStyle = S.key ? this.brightAccent() : '#fff';
        // Gotas: frenan por el aire, caen un poco y se estiran en su dirección.
        const drag = (1 - Math.exp(-age * 5)) / 5;
        for (const d of S.drops) {
          const x = d.x + d.vx * drag;
          const y = d.y + d.vy * drag + 160 * age * age;
          const vx = d.vx * Math.exp(-age * 5), vy = d.vy * Math.exp(-age * 5) + 320 * age;
          const ang = Math.atan2(vy, vx);
          const sp = Math.min(1, Math.hypot(vx, vy) / 300);
          ctx.globalAlpha = 0.85 * fade;
          ctx.beginPath();
          ctx.ellipse(x, y, d.r * (1 + sp * d.stretch), d.r * (1 - q * 0.4), ang, 0, TAU);
          ctx.fill();
        }
        // Manchas: aparecen rápido y se van apagando.
        for (const b of S.blots) {
          ctx.globalAlpha = 0.5 * fade * fade;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r * easeOut(clamp(q * 4)), 0, TAU);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    // Desgaste de la tinta según el volumen (suavizado, una vez por fotograma).
    updateWear() {
      const now = performance.now();
      if (this.wearAt && now - this.wearAt < 8) return;
      this.wearAt = now;
      const target = clamp((this.audio.level - 0.12) / 0.55);
      this.wear = this.wear == null ? 0 : this.wear + (target - this.wear) * 0.08;
    }

    drawSingle(L, t, alpha, now, exit) {
      const { ctx } = this;
      const A = this.audio;
      const FLY = 0.7, LEAD = 0.5, OUT = 0.55;
      const ghosts = this.quality === 'low' ? 3 : 7;
      const n = L.items.length;
      const begin = (k) => (L.still ? -1e9 : L.items[k].t - LEAD);
      this.updateWear();
      const split = this.split || 0;

      const place = (P, u, e) => {
        const p = easeOut(clamp(u));
        let x = P.ox + (P.x - P.ox) * p;
        let y = P.oy + (P.y - P.oy) * p;
        let s = 0.1 + 0.9 * Math.pow(p, 1.4); // de 1 a 10
        // Llega girando un poco más y se asienta en su inclinación.
        let r = P.rot * (1 + (1 - p) * 2.5);
        if (e > 0) { // de largo hacia la cámara
          const g = 1 + e * e * 2;
          x = P.x + (x - P.x) * g + (P.x - P.ox) * e * 0.4;
          y = P.y + (y - P.y) * g + (P.y - P.oy) * e * 0.4;
          s *= 1 + e * e * 4;
          r += P.rot * e * 2;
        }
        return { x, y, s, r };
      };

      const blit = (img, P, x, y, s, r, a, dx = 0) => {
        if (a <= 0.01 || s <= 0.02) return;
        ctx.save();
        ctx.globalAlpha = Math.min(1, a);
        ctx.translate(x + dx, y);
        ctx.rotate(r);
        ctx.drawImage(img, -(P.sw * s) / 2, -(P.sh * s) / 2, P.sw * s, P.sh * s);
        ctx.restore();
      };

      if (exit === 0) this.drawEcho(L, t, alpha, now);

      ctx.save();
      for (let k = 0; k < n; k++) {
        const it = L.items[k];
        const u = (t - begin(k)) / FLY;
        if (u <= 0) break;
        let e = exit;
        if (k + 1 < n && !L.still) e = Math.max(e, clamp((t - begin(k + 1)) / OUT));
        if (e >= 1) continue;
        const P = this.singleWord(L, k);
        const S = this.wordSprite(L, k, P);
        const a = alpha * clamp(u * 2.5) * (it.bg ? 0.7 : 1) * Math.pow(1 - e, 3);
        const here = place(P, L.still ? 1 : u, e);
        if (u >= 1 && e === 0) {
          here.s *= 1 + 0.07 * A.bass;
          here.y += Math.sin(now * 0.0012) * 3;
          if (!P.landed && !L.still) { P.landed = true; this.splash(P, here.s); }
        }
        const moving = (u < 1.15 && !L.still) || e > 0;
        if (moving && a > 0.02) {
          for (let j = ghosts; j >= 1; j--) {
            const back = j * 0.06;
            const g = e > 0 ? place(P, u, Math.max(0, e - back)) : place(P, u - back, 0);
            if (Math.hypot(g.x - here.x, g.y - here.y) + Math.abs(g.s - here.s) * P.size < 0.6) continue;
            blit(S.worn, P, g.x, g.y, g.s, g.r, a * 0.38 * (1 - j / (ghosts + 1)));
          }
        }
        if (e === 0 && this.quality !== 'low') this.glow(here.x, here.y, P.size * 1.2 * here.s, 0.3 * a);
        // Separación de color en los golpes: rojo a un lado, cian al otro.
        if (split > 0.05 && e < 0.5) {
          const off = P.size * 0.16 * split * here.s;
          ctx.globalCompositeOperation = 'lighter';
          blit(S.red, P, here.x, here.y, here.s, here.r, a * 0.9 * Math.min(1, split), -off);
          blit(S.cyan, P, here.x, here.y, here.s, here.r, a * 0.9 * Math.min(1, split), off);
          ctx.globalCompositeOperation = 'source-over';
        }
        // Tinta: la versión gastada debajo y la entera encima, más o menos
        // visible según el volumen (fuerte → se ven más huecos).
        blit(S.worn, P, here.x, here.y, here.s, here.r, a);
        blit(S.clean, P, here.x, here.y, here.s, here.r, a * (1 - this.wear));
        if (e === 0) this.starPos = { x: here.x, y: here.y };
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    // ---------- Modo búsqueda ----------
    // Cada verso tiene su propia página (periódico, libro o collage) hecha con
    // las palabras de la misma canción, y las del verso están escondidas en
    // el texto, en orden de lectura. La cámara empieza viendo la página entera
    // y va a buscar cada palabra cuando se canta: la enfoca, la resalta y
    // oscurece el resto. La página se pinta una vez a baja resolución, así al
    // acercarse queda desenfocada (como poca profundidad de campo) y solo la
    // palabra buscada se ve nítida, porque esa se dibuja encima en vivo.
    searchFiller() {
      if (this._fillerKey === this.key && this._filler) return this._filler;
      const pool = [];
      for (const L of this.lines) for (const w of (L.text || '').split(/\s+/)) {
        const c = w.replace(/[()"“”¿?¡!]/g, '');
        if (c.length > 1) pool.push(c);
      }
      const generic = ['noche', 'luz', 'ciudad', 'tiempo', 'calle', 'sueño', 'mar', 'voz', 'silencio',
        'camino', 'fuego', 'cielo', 'ritmo', 'hora', 'viento', 'lluvia', 'memoria', 'sombra', 'canción',
        'ventana', 'estrella', 'río', 'eco', 'latido', 'mañana', 'frío', 'verano', 'distancia', 'mirada'];
      while (pool.length < 60) pool.push(...generic);
      this._filler = pool;
      this._fillerKey = this.key;
      return pool;
    }

    searchPage(L) {
      if (!this.pages) this.pages = new Map();
      const key = `${L.seed}|${this.paper}|${this.w}x${this.h}|${this.dpr}`;
      let pg = this.pages.get(key);
      if (pg) { this.pages.delete(key); this.pages.set(key, pg); return pg; }
      pg = this.buildPage(L);
      this.pages.set(key, pg);
      while (this.pages.size > 3) this.pages.delete(this.pages.keys().next().value);
      return pg;
    }

    // La página es una lista de elementos (textos, reglas, marcas de
    // resaltador, recortes). Se pinta una vez en una imagen para verla de
    // lejos y para las zonas desenfocadas; de cerca, la zona enfocada se
    // dibuja letra a letra en cada fotograma, así se ve nítida a cualquier
    // zoom (sin ampliar una imagen).
    buildPage(L) {
      const W = this.w, H = this.h;
      const PW = Math.round(W * 1.3), PH = Math.round(H * 1.3);
      const style = this.paper;
      const SERIF = 'Georgia, "Noto Serif", "DejaVu Serif", "Times New Roman", serif';
      const MONO = '"Courier New", "Liberation Mono", "DejaVu Sans Mono", monospace';
      const SANS = `"Inter Tight", ${FONT}`;
      const fs = clamp(W * 0.0155, 13, 30);
      const mctx = this.ctx;
      const measure = (text, font) => { mctx.font = font; return mctx.measureText(text).width; };
      const rng = rngFrom(L.seed ^ 0xbeef);
      const targets = L.items.map((it) => it.word);
      const n = targets.length;
      const m = PW * 0.05;
      const items = [];
      const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });

      const text = (str, x, y, font, size, fill, o = {}) => {
        const w = measure(str, font);
        const left = o.align === 'center' ? x - w / 2 : x;
        items.push({
          t: 'text', text: str, x, y, font, size, fill, w, align: o.align || 'left',
          alpha: o.alpha, rot: o.rot, thick: o.thick,
          box: box(left - size, y - size * 1.2, left + w + size, y + size * 0.6),
        });
        return w;
      };
      // Texto centrado que se encoge si no cabe.
      const centerFit = (str, fontOf, size, fill, y, maxW) => {
        let s = size;
        const w = measure(str, fontOf(s));
        if (maxW && w > maxW) s *= maxW / w;
        text(str, PW / 2, y, fontOf(s), s, fill, { align: 'center' });
      };
      const rect = (x, y, w, h, fill) => items.push({ t: 'rect', x, y, w, h, fill, box: box(x, y, x + w, y + h) });
      const columns = (top, cols, gap, rule) => {
        const cw = (PW - 2 * m - gap * (cols - 1)) / cols;
        if (rule) for (let k = 1; k < cols; k++) rect(m + k * (cw + gap) - gap / 2, top, 1, PH - top - m, rule);
        return Array.from({ length: cols }, (_, k) => ({ x: m + k * (cw + gap), y: top, w: cw, h: PH - top - m }));
      };
      const title = this.title || 'Sin título';

      // ---- Papel, cabecera y estilo de letra de cada tipo de página ----
      // tokenStyle(r) → { font, bold, size, ink, ... }: "bold" es la letra de
      // la palabra buscada (impresa en negrilla).
      const paper = { fill: '#e6dfcf', grain: 'rgba(60,50,30,0.06)', grainN: 2500 };
      let regions, tokenStyle, lh, rowMode = false;
      if (style === 'periodico') {
        centerFit('EL ECO NOCTURNO', (s) => `bold ${s}px ${SERIF}`, fs * 3.4, '#26221d', m + fs * 3);
        rect(m, m + fs * 3.9, PW - 2 * m, 2, '#26221d');
        centerFit('Edición de medianoche · Música · Letras · Ciudad', (s) => `italic ${s}px ${SERIF}`, fs * 0.95, '#26221d', m + fs * 5.1);
        rect(m, m + fs * 5.7, PW - 2 * m, 1, '#26221d');
        const hs = fs * 2.6;
        centerFit(title.toLocaleUpperCase('es'), (s) => `bold ${s}px ${SERIF}`, hs, '#26221d', m + fs * 6.6 + hs, PW - 2 * m);
        regions = columns(m + fs * 7.8 + hs, 4, fs * 1.4, 'rgba(38,34,29,0.35)');
        tokenStyle = () => ({ font: `${fs}px ${SERIF}`, bold: `bold ${fs}px ${SERIF}`, size: fs, ink: '#2a2622' });
        lh = fs * 1.35;
      } else if (style === 'libro') {
        Object.assign(paper, { fill: '#ede2c9', grain: 'rgba(80,60,30,0.07)', grainN: 1800, vignette: 'rgba(90,60,20,0.25)' });
        const bs = fs * 1.3;
        const mx = PW * 0.14, my = PH * 0.09;
        centerFit(title, (s) => `italic ${s}px ${SERIF}`, bs * 0.8, '#4a3f30', my * 0.7);
        centerFit(String(17 + Math.floor(rng() * 280)), (s) => `${s}px ${SERIF}`, bs * 0.8, '#4a3f30', PH - my * 0.45);
        regions = [{ x: mx, y: my, w: PW - 2 * mx, h: PH - 2 * my }];
        tokenStyle = () => ({ font: `${bs}px ${SERIF}`, bold: `bold ${bs}px ${SERIF}`, size: bs, ink: '#2e271d' });
        lh = bs * 1.55;
      } else if (style === 'revista') {
        Object.assign(paper, { fill: '#f5f2ee', grain: 'rgba(0,0,0,0.04)', grainN: 800 });
        const band = fs * 9;
        rect(0, 0, PW, band, '#e0115f');
        centerFit(title.toLocaleUpperCase('es'), (s) => `900 ${s}px ${SANS}`, fs * 4.2, '#ffffff', band * 0.62, PW - 2 * m);
        centerFit('ENTREVISTA · LA CANCIÓN DEL MES', (s) => `700 ${s}px ${SANS}`, fs * 0.95, 'rgba(255,255,255,0.85)', band * 0.86);
        const qy = band + fs * 4;
        centerFit('«' + L.items.map((it) => it.word).join(' ').slice(0, 60) + '»', (s) => `italic ${s}px ${SERIF}`, fs * 1.7, '#e0115f', qy, PW - 4 * m);
        regions = columns(qy + fs * 2, 3, fs * 1.6, null);
        const s = fs * 1.05;
        tokenStyle = () => ({ font: `400 ${s}px ${FONT}`, bold: `900 ${s}px ${SANS}`, size: s, ink: '#1f1d22' });
        lh = fs * 1.5;
      } else if (style === 'cuaderno') {
        Object.assign(paper, { fill: '#f7f3e6', grain: 'rgba(60,60,90,0.05)', grainN: 900 });
        lh = fs * 2.3;
        for (let y = m + lh * 1.6; y < PH; y += lh) rect(0, y + lh * 0.18, PW, 1.5, 'rgba(70,120,200,0.35)');
        rect(PW * 0.1, 0, 2, PH, 'rgba(220,60,70,0.55)');
        const hs = fs * 1.5;
        regions = [{ x: PW * 0.12, y: m, w: PW * 0.82, h: PH - 2 * m }];
        tokenStyle = (r) => ({
          font: `400 ${hs}px "Permanent Marker", ${FONT}`, bold: `400 ${hs}px "Permanent Marker", ${FONT}`, thick: true,
          size: hs, ink: r() < 0.08 ? '#b4232f' : '#1f3c99', dy: (r() - 0.5) * 3, rot: (r() - 0.5) * 0.05,
        });
      } else if (style === 'maquina') {
        Object.assign(paper, { fill: '#efe9dc', grain: 'rgba(70,60,40,0.06)', grainN: 2200 });
        const ts = fs * 1.15;
        centerFit('— ' + (3 + Math.floor(rng() * 40)) + ' —', (s) => `bold ${s}px ${MONO}`, ts, '#2b2a28', m * 1.2);
        regions = [{ x: PW * 0.12, y: m * 1.6, w: PW * 0.76, h: PH - m * 2.8 }];
        tokenStyle = (r) => ({
          font: `${ts}px ${MONO}`, bold: `bold ${ts}px ${MONO}`, thick: true, size: ts,
          ink: '#2b2a28', alpha: 0.62 + r() * 0.38, dy: (r() - 0.5) * 1.6,
        });
        lh = ts * 1.75;
      } else if (style === 'terminal') {
        Object.assign(paper, { fill: '#040806', grain: 'rgba(80,255,140,0.03)', grainN: 600, scan: true });
        const ts = fs * 1.1;
        text('$ cat ' + title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 30) + '.txt', m, m + ts, `bold ${ts}px ${MONO}`, ts, '#7dff9f');
        regions = [{ x: m, y: m + ts * 1.6, w: PW - 2 * m, h: PH - 2 * m - ts * 1.6 }];
        tokenStyle = (r) => ({ font: `${ts}px ${MONO}`, bold: `bold ${ts}px ${MONO}`, size: ts, ink: r() < 0.05 ? '#d8ffe4' : '#38e07a' });
        lh = ts * 1.5;
      } else {
        Object.assign(paper, { fill: '#16121d', grain: 'rgba(255,255,255,0.03)', grainN: 600, patches: true });
        const fonts = [
          (s) => `900 ${s}px ${SANS}`,
          (s) => `400 ${s}px "Permanent Marker", ${FONT}`,
          (s) => `bold ${s}px ${SERIF}`,
          (s) => `italic bold ${s}px ${SERIF}`,
          (s) => `bold ${s}px ${MONO}`,
          (s) => `800 ${s}px ${FONT}`,
        ];
        const chips = ['#f3efe6', '#e8dfc4', '#fff1a0', '#ffd0dc', '#cfe6ff', '#1e1b22', '#d8d2c8', '#f7f7f7'];
        tokenStyle = (r) => {
          const s = fs * (1.15 + r() * 0.95);
          const chip = chips[Math.floor(r() * chips.length)];
          const f = fonts[Math.floor(r() * fonts.length)](s);
          return {
            font: f, bold: f, size: s, chip,
            ink: chip === '#1e1b22' ? '#f4f0ea' : r() < 0.15 ? '#b3122e' : '#141216',
            rot: (r() - 0.5) * 0.16,
          };
        };
        regions = [{ x: m, y: m, w: PW - 2 * m, h: PH - 2 * m }];
        lh = fs * 3.1;
        rowMode = true;
      }

      // ---- Texto de relleno (determinista) ----
      const filler = this.searchFiller();
      const joins = ['de', 'la', 'el', 'que', 'y', 'en', 'un', 'una', 'los', 'las', 'por', 'con', 'se', 'del', 'al', 'como', 'más', 'pero', 'sin', 'sobre', 'entre', 'hasta'];
      const makeTokens = (count) => {
        const r = rngFrom(L.seed ^ 0x51a7);
        const out = [];
        let sinceStop = 0, cap = true;
        for (let i = 0; i < count; i++) {
          let w = r() < 0.42 ? joins[Math.floor(r() * joins.length)] : filler[Math.floor(r() * filler.length)];
          w = w.toLowerCase();
          if (cap) { w = w.charAt(0).toUpperCase() + w.slice(1); cap = false; }
          sinceStop++;
          if (sinceStop > 6 && r() < 0.16) { w += r() < 0.6 ? '.' : ','; if (w.endsWith('.')) { cap = true; sinceStop = 0; } }
          out.push(w);
        }
        return out;
      };

      // ---- Composición en columnas / filas ----
      const layout = (tokens, special) => {
        const placed = [];
        const r = rngFrom(L.seed ^ 0x77);
        let ri = 0, x = regions[0].x, y = regions[0].y + lh;
        for (let i = 0; i < tokens.length; i++) {
          const st = tokenStyle(r);
          const isT = special && special.has(i);
          const tw = measure(tokens[i], isT ? st.bold : st.font) * (isT && st.thick ? 1.04 : 1);
          const pad = rowMode ? st.size * 0.3 : 0;
          const bw = tw + pad * 2;
          const space = rowMode ? fs * 0.5 : st.size * 0.3;
          const R = regions[ri];
          if (x + bw > R.x + R.w && x > R.x) { x = R.x; y += lh; }
          if (y > R.y + R.h) {
            ri++;
            if (ri >= regions.length) break;
            x = regions[ri].x; y = regions[ri].y + lh;
          }
          placed.push({ text: tokens[i], x, y, w: bw, tw, pad, target: isT, ...st });
          x += bw + space;
        }
        return placed;
      };

      let placed = layout(makeTokens(4000));
      const cap = placed.length;
      // Las palabras del verso, repartidas en orden por toda la página.
      let slots = [];
      for (let f = 1; f > 0.3; f *= 0.8) {
        slots = targets.map((_, k) => Math.floor(cap * (0.06 + 0.86 * f * (k + 0.5) / n) + (rng() - 0.5) * cap * 0.03));
        for (let k = 1; k < n; k++) if (slots[k] <= slots[k - 1]) slots[k] = slots[k - 1] + 1;
        const tokens = makeTokens(4000);
        slots.forEach((s, k) => { tokens[s] = targets[k]; });
        placed = layout(tokens, new Set(slots));
        if (slots[n - 1] < placed.length) break;
      }

      // ---- La palabra buscada ya está impresa con su peculiaridad ----
      // Va en negrilla y, al azar: marcada con resaltador (de verdad: bordes
      // irregulares, punta biselada, dos pasadas y vetas) o impresa en color.
      // En la pantalla de ordenador, seleccionada (bloque de color) o en color.
      const MARK = ['#fff23a', '#ff6fb5', '#7dff6a', '#ffa53a', '#6fd3ff', '#c08bff'];
      const INK = style === 'terminal'
        ? ['#ff4f8b', '#ffe14a', '#5ee8ff', '#ff9a3d', '#c69bff']
        : ['#d7102f', '#e0115f', '#1f4fd6', '#e05a00', '#0e8a44', '#7a2bd2'];
      const CHIP = [
        ['#ff2d6f', '#ffffff'], ['#ffe14a', '#d0102b'], ['#111014', '#ff3b5c'], ['#ff7ab8', '#2a0717'],
        ['#2de2e6', '#16101e'], ['#ff8a1f', '#ffffff'], ['#b8ff3c', '#18161c'], ['#ffffff', '#e0115f'],
        ['#e0115f', '#ffe14a'], ['#7b5cff', '#ffffff'],
      ];
      const pickFrom = (list, prev) => {
        let i = Math.floor(rng() * list.length);
        if (list[i] === prev) i = (i + 1) % list.length;
        return list[i];
      };
      let lastMark = null, lastInk = null, lastChip = null;
      const found = [];
      const slotSet = new Set(slots);
      placed.forEach((p, i) => {
        const isT = slotSet.has(i);
        const by = p.y + (p.dy || 0);
        if (rowMode) {
          let chip = p.chip, ink = p.ink, hi = null;
          if (isT) hi = lastChip = pickFrom(CHIP, lastChip);
          items.push({
            t: 'chip', text: p.text, cx: p.x + p.w / 2, cy: p.y - p.size * 0.32, w: p.w, h: p.size * 1.24,
            rot: p.rot, chip, ink, font: p.font, size: p.size,
            box: box(p.x - p.size, p.y - p.size * 1.3, p.x + p.w + p.size, p.y + p.size * 0.8),
          });
          if (isT) found.push({ ...p, cx: p.x + p.w / 2, cy: p.y - p.size * 0.32, bg: hi[0], fg: hi[1] });
          return;
        }
        let fill = p.ink;
        if (isT) {
          const mode = rng() < 0.6 ? 'marca' : 'tinta';
          if (mode === 'marca') {
            const color = lastMark = pickFrom(MARK, lastMark);
            if (style === 'terminal') {
              // Selección de terminal: bloque de color y la letra oscura.
              rect(p.x - p.size * 0.12, by - p.size * 0.85, p.tw + p.size * 0.24, p.size * 1.12, color);
              fill = '#04120a';
            } else {
              items.push(this.highlighterStroke(p.x, by, p.tw, p.size, color, rngFrom((L.seed ^ 0x3c3c) + i)));
            }
          } else {
            fill = lastInk = pickFrom(INK, lastInk);
          }
          found.push({ ...p, cx: p.x + p.tw / 2, cy: by - p.size * 0.32, w: p.tw });
        }
        items.push({
          t: 'text', text: p.text, x: p.x, y: by, font: isT ? p.bold : p.font, size: p.size, fill, w: p.tw,
          align: 'left', alpha: isT ? 1 : p.alpha, rot: p.rot, thick: isT && p.thick,
          box: box(p.x - p.size, by - p.size * 1.2, p.x + p.tw + p.size, by + p.size * 0.6),
        });
      });

      const pg = { PW, PH, items, paper, targets: found, rot: (rng() - 0.5) * 0.05, style, seed: L.seed };
      // Imagen completa (para verla de lejos y para desenfocar) y otra solo
      // con el papel (fondo de la zona nítida).
      const q = Math.min(this.dpr || 1, 2);
      pg.q = q;
      pg.full = document.createElement('canvas');
      pg.full.width = Math.ceil(PW * q);
      pg.full.height = Math.ceil(PH * q);
      const g = pg.full.getContext('2d');
      g.scale(q, q);
      this.paintPaper(g, pg);
      this.drawItems(g, pg, null);
      if (paper.scan) {
        g.fillStyle = 'rgba(0,0,0,0.28)';
        for (let y = 0; y < PH; y += 3) g.fillRect(0, y, PW, 1);
      }
      pg.paperImg = document.createElement('canvas');
      pg.paperImg.width = Math.ceil(PW * 0.5);
      pg.paperImg.height = Math.ceil(PH * 0.5);
      const pgc = pg.paperImg.getContext('2d');
      pgc.scale(0.5, 0.5);
      this.paintPaper(pgc, pg);
      return pg;
    }

    // Trazo de resaltador: bordes de arriba y abajo irregulares, punta
    // biselada en los extremos, una segunda pasada que no coincide del todo
    // (zona más intensa) y vetas finas a lo largo, como deja el rotulador.
    highlighterStroke(x, baseline, w, size, color, r) {
      const padL = size * 0.16, padR = size * 0.2;
      const x0 = x - padL, x1 = x + w + padR;
      const top = baseline - size * 0.8 + (r() - 0.5) * size * 0.08;
      const bot = baseline + size * 0.2 + (r() - 0.5) * size * 0.08;
      const slant = size * 0.22;
      const N = Math.max(6, Math.round((x1 - x0) / (size * 0.3)));
      const edge = (y0) => Array.from({ length: N + 1 }, (_, i) => y0 + (r() - 0.5) * size * 0.07);
      const topY = edge(top), botY = edge(bot);
      const pass2 = { dy: (r() - 0.5) * size * 0.22, cut0: r() * 0.15, cut1: r() * 0.2, a: 0.35 + r() * 0.2 };
      const streaks = Array.from({ length: 3 + Math.floor(r() * 3) }, () => ({
        y: top + (bot - top) * (0.1 + r() * 0.8), h: size * (0.02 + r() * 0.05),
        s: r() * 0.3, e: 0.7 + r() * 0.3, a: 0.12 + r() * 0.2,
      }));
      return {
        t: 'mark', x0, x1, top, bot, slant, N, topY, botY, pass2, streaks, fill: color,
        rot: (r() - 0.5) * 0.035, ox: x0, oy: baseline,
        box: { x0: x0 - size, y0: top - size, x1: x1 + slant + size, y1: bot + size },
      };
    }

    paintPaper(g, pg) {
      const { PW, PH, paper } = pg;
      const rng = rngFrom(pg.seed ^ 0x9a9a);
      g.fillStyle = paper.fill;
      g.fillRect(0, 0, PW, PH);
      if (paper.vignette) {
        const vg = g.createRadialGradient(PW / 2, PH / 2, PH * 0.3, PW / 2, PH / 2, PW * 0.75);
        vg.addColorStop(0, 'rgba(0,0,0,0)');
        vg.addColorStop(1, paper.vignette);
        g.fillStyle = vg;
        g.fillRect(0, 0, PW, PH);
      }
      if (paper.patches) {
        for (let i = 0; i < 14; i++) {
          g.save();
          g.translate(rng() * PW, rng() * PH);
          g.rotate((rng() - 0.5) * 0.5);
          g.fillStyle = `rgba(235,225,205,${0.04 + rng() * 0.06})`;
          g.fillRect(-PW * 0.12, -PH * 0.08, PW * (0.1 + rng() * 0.2), PH * (0.08 + rng() * 0.14));
          g.restore();
        }
      }
      g.fillStyle = paper.grain;
      for (let i = 0; i < paper.grainN; i++) g.fillRect(rng() * PW, rng() * PH, 1 + rng() * 1.5, 1 + rng() * 1.5);
    }

    // Dibuja los elementos de la página que caen dentro de "view" (o todos).
    drawItems(g, pg, view) {
      const inView = (b) => !view || (b.x1 > view.x0 && b.x0 < view.x1 && b.y1 > view.y0 && b.y0 < view.y1);
      for (const it of pg.items) {
        if (!inView(it.box)) continue;
        if (it.t === 'rect') {
          g.fillStyle = it.fill;
          g.fillRect(it.x, it.y, it.w, it.h);
        } else if (it.t === 'mark') {
          g.save();
          g.translate(it.ox, it.oy);
          g.rotate(it.rot);
          g.translate(-it.ox, -it.oy);
          g.globalCompositeOperation = pg.style === 'terminal' ? 'screen' : 'multiply';
          g.fillStyle = it.fill;
          // Contorno: el borde de arriba va desplazado (punta biselada).
          const path = (dy, c0, c1) => {
            const span = it.x1 - it.x0;
            const a0 = it.x0 + span * c0, a1 = it.x1 - span * c1;
            g.beginPath();
            g.moveTo(a0 + it.slant, it.topY[0] + dy);
            for (let i = 0; i <= it.N; i++) {
              const x = it.x0 + (span * i) / it.N;
              if (x > a0 && x < a1) g.lineTo(x + it.slant, it.topY[i] + dy);
            }
            g.lineTo(a1 + it.slant, it.topY[it.N] + dy);
            g.lineTo(a1, it.botY[it.N] + dy);
            for (let i = it.N; i >= 0; i--) {
              const x = it.x0 + (span * i) / it.N;
              if (x > a0 && x < a1) g.lineTo(x, it.botY[i] + dy);
            }
            g.lineTo(a0, it.botY[0] + dy);
            g.closePath();
          };
          g.globalAlpha = 0.62;
          path(0, 0, 0);
          g.fill();
          g.globalAlpha = it.pass2.a;
          path(it.pass2.dy, it.pass2.cut0, it.pass2.cut1);
          g.fill();
          for (const s of it.streaks) {
            g.globalAlpha = s.a;
            const span = it.x1 - it.x0;
            g.fillRect(it.x0 + span * s.s + it.slant * 0.5, s.y, span * (s.e - s.s), s.h);
          }
          g.restore();
        } else if (it.t === 'chip') {
          g.save();
          g.translate(it.cx, it.cy);
          g.rotate(it.rot);
          g.fillStyle = 'rgba(0,0,0,0.35)';
          g.fillRect(-it.w / 2 + 3, -it.h / 2 + 4, it.w, it.h);
          g.fillStyle = it.chip;
          g.fillRect(-it.w / 2, -it.h / 2, it.w, it.h);
          g.font = it.font;
          g.fillStyle = it.ink;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(it.text, 0, 0);
          g.restore();
        } else {
          g.save();
          g.font = it.font;
          g.textAlign = it.align;
          g.textBaseline = 'alphabetic';
          g.fillStyle = it.fill;
          if (it.alpha != null) g.globalAlpha = it.alpha;
          g.translate(it.x, it.y);
          if (it.rot) g.rotate(it.rot);
          g.fillText(it.text, 0, 0);
          if (it.thick) {
            // Negrilla extra para letras que no tienen versión gruesa.
            g.strokeStyle = it.fill;
            g.lineWidth = it.size * 0.045;
            g.lineJoin = 'round';
            g.strokeText(it.text, 0, 0);
          }
          g.restore();
        }
      }
    }

    // Versión muy desenfocada de la página (reducir por pasos y ampliar).
    blurredPage(pg) {
      if (pg.blurred) return pg.blurred;
      let src = pg.full;
      for (const f of [0.5, 0.25, 0.12, 0.06]) {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(pg.PW * f));
        c.height = Math.max(1, Math.round(pg.PH * f));
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(src, 0, 0, c.width, c.height);
        src = c;
      }
      const up = document.createElement('canvas');
      up.width = Math.round(pg.PW * 0.25);
      up.height = Math.round(pg.PH * 0.25);
      const ug = up.getContext('2d');
      ug.imageSmoothingQuality = 'high';
      ug.drawImage(src, 0, 0, up.width, up.height);
      pg.blurred = up;
      return up;
    }

    // Dibuja (draw) con la cámara en una capa aparte, la recorta con un
    // degradado circular (opaca dentro de r0, transparente desde r1) y la pone
    // encima de lo que ya hay.
    focusLayer(draw, camera, fx, fy, r0, r1, a, slot) {
      const { ctx } = this;
      const W = this.w, H = this.h, dpr = this.dpr || 1;
      if (!this.layers) this.layers = {};
      const fl = this.layers[slot] || (this.layers[slot] = document.createElement('canvas'));
      const lw = Math.round(W * dpr), lh = Math.round(H * dpr);
      if (fl.width !== lw || fl.height !== lh) { fl.width = lw; fl.height = lh; }
      const g = fl.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      g.clearRect(0, 0, lw, lh);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.save();
      camera(g);
      draw(g);
      g.restore();
      const mask = g.createRadialGradient(fx, fy, r0, fx, fy, r1);
      mask.addColorStop(0, 'rgba(0,0,0,1)');
      mask.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalCompositeOperation = 'destination-in';
      g.fillStyle = mask;
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = a;
      ctx.drawImage(fl, 0, 0);
      ctx.restore();
    }

    // Cámara: vista de la página entera al empezar el verso y luego un viaje
    // a cada palabra cuando se canta (se aleja a mitad del camino, como quien
    // busca con la mirada). Al llegar, la palabra ocupa tanto como en el
    // modo Palabra.
    searchCamera(L, pg, t, now) {
      const W = this.w, H = this.h;
      const Zout = Math.max(W / pg.PW, H / pg.PH) * 1.06;
      const over = { x: pg.PW / 2, y: pg.PH / 2, Z: Zout };
      if (L.still) return { ...over, Z: Zout * (1.04 + 0.03 * Math.sin(now * 0.0003)) };
      const zin = (P) => Math.min(Math.min(W * 0.16, H * 0.28) / P.size, (W * 0.78) / (P.w * 1.25));
      const TRAVEL = 0.38;
      const kf = [{ t: L.start - 0.05, ...over }];
      L.items.forEach((it, k) => {
        const P = pg.targets[k];
        const prev = kf[kf.length - 1].t;
        const earliest = k === 0 ? L.start + 0.5 : prev + 0.2;
        kf.push({ t: Math.max(it.t - 0.04, earliest), x: P.cx, y: P.cy, Z: zin(P) });
      });
      if (t <= kf[0].t) return over;
      for (let j = 1; j < kf.length; j++) {
        const a = kf[j - 1], b = kf[j];
        if (t < b.t) {
          const t0 = Math.max(a.t, b.t - (j === 1 ? 0.45 : TRAVEL));
          if (t < t0) return { x: a.x, y: a.y, Z: a.Z };
          const e = easeInOut(clamp((t - t0) / (b.t - t0)));
          const dist = Math.hypot(b.x - a.x, b.y - a.y) / pg.PW;
          const dip = 1 - Math.min(0.8, dist * 2.4) * Math.sin(Math.PI * e);
          return {
            x: a.x + (b.x - a.x) * e,
            y: a.y + (b.y - a.y) * e,
            Z: Math.exp(Math.log(a.Z) + (Math.log(b.Z) - Math.log(a.Z)) * e) * dip,
          };
        }
      }
      const last = kf[kf.length - 1];
      return { x: last.x, y: last.y, Z: last.Z * (1 + Math.min(0.06, (t - last.t) * 0.015)) };
    }

    drawSearch(L, t, alpha, now, exit, hold) {
      const { ctx } = this;
      const W = this.w, H = this.h;
      // Verso vacío (pausa): se queda la página anterior y la cámara se aleja
      // despacio para verla entera.
      if (!hold && !L.still && L.items.length === 1 && L.items[0].word === '♪') {
        for (let j = L.index - 1; j >= 0; j--) {
          const P = this.build(j);
          if (!(P.items.length === 1 && P.items[0].word === '♪')) {
            return this.drawSearch(P, t, alpha, now, exit, { since: L.start });
          }
        }
        return;
      }
      const pg = this.searchPage(L);
      let a = alpha * (1 - exit);
      if (!L.still && exit === 0 && !hold) a *= clamp((t - L.start + 0.05) / 0.35);
      if (a <= 0.01) return;
      let cam = this.searchCamera(L, pg, t, now);
      const Zout = Math.max(W / pg.PW, H / pg.PH) * 1.06;
      if (hold) {
        const e = easeInOut(clamp((t - hold.since) / 2.2));
        const c0 = this.searchCamera(L, pg, hold.since, now);
        cam = {
          x: c0.x + (pg.PW / 2 - c0.x) * e,
          y: c0.y + (pg.PH / 2 - c0.y) * e,
          Z: Math.exp(Math.log(c0.Z) + (Math.log(Zout) - Math.log(c0.Z)) * e),
        };
      }
      const fy = H * this.cyFrac;
      const cs = Math.cos(pg.rot), sn = Math.sin(pg.rot);
      const toScreen = (x, y) => {
        const dx = (x - cam.x) * cam.Z, dy = (y - cam.y) * cam.Z;
        return { x: W / 2 + dx * cs - dy * sn, y: fy + dx * sn + dy * cs };
      };
      const toPage = (x, y) => {
        const dx = (x - W / 2) / cam.Z, dy = (y - fy) / cam.Z;
        return { x: cam.x + dx * cs + dy * sn, y: cam.y - dx * sn + dy * cs };
      };
      const camera = (c) => {
        c.translate(W / 2, fy);
        c.scale(cam.Z, cam.Z);
        c.rotate(pg.rot);
        c.translate(-cam.x, -cam.y);
      };

      let cur = -1;
      L.items.forEach((it, k) => { if (L.still || t >= it.t - 0.06) cur = k; });
      if (hold) cur = L.items.length - 1;

      let fx = W / 2, fyy = fy, fr = W * 0.12;
      if (cur >= 0) {
        const P = pg.targets[cur];
        const p = toScreen(P.cx, P.cy);
        fx = p.x; fyy = p.y;
        fr = Math.max(40, P.w * cam.Z * 0.75);
      }

      // Fondo: la página muy desenfocada.
      ctx.save();
      ctx.globalAlpha = a;
      camera(ctx);
      ctx.drawImage(this.blurredPage(pg), 0, 0, pg.PW, pg.PH);
      ctx.restore();

      const R = Math.max(W, H);
      const dpr = this.dpr || 1;
      // ¿La imagen de la página aún se ve nítida a este zoom?
      const imageSharp = cam.Z * dpr <= pg.q * 1.05;
      if (imageSharp) {
        // De lejos: la página tal cual, con el borde desenfocado.
        this.focusLayer((g) => g.drawImage(pg.full, 0, 0, pg.PW, pg.PH), camera, fx, fyy, R * 0.3, R * 0.75, a, 'sharp');
      } else {
        // De cerca: desenfoque radial en degradado. Un anillo con la imagen
        // de la página (suave a este zoom) y, en el centro, la página
        // dibujada letra a letra, nítida.
        const sharpIn = Math.max(fr * 1.5, R * 0.16);
        const sharpOut = sharpIn + R * 0.18;
        if (this.quality !== 'low') {
          this.focusLayer((g) => g.drawImage(pg.full, 0, 0, pg.PW, pg.PH), camera, fx, fyy, sharpOut * 0.85, sharpOut + R * 0.3, a, 'mid');
        }
        // Solo lo que cae en pantalla (cerca del foco).
        const c0 = toPage(0, 0), c1 = toPage(W, 0), c2 = toPage(0, H), c3 = toPage(W, H);
        const view = {
          x0: Math.min(c0.x, c1.x, c2.x, c3.x), x1: Math.max(c0.x, c1.x, c2.x, c3.x),
          y0: Math.min(c0.y, c1.y, c2.y, c3.y), y1: Math.max(c0.y, c1.y, c2.y, c3.y),
        };
        this.focusLayer((g) => {
          g.drawImage(pg.paperImg, 0, 0, pg.PW, pg.PH);
          this.drawItems(g, pg, view);
        }, camera, fx, fyy, sharpIn, sharpOut, a, 'sharp');
      }

      // Collage: el recorte encontrado se levanta y cambia de color.
      if (pg.style === 'collage') {
        ctx.save();
        ctx.globalAlpha = a;
        camera(ctx);
        for (let k = 0; k <= cur; k++) {
          const P = pg.targets[k];
          const h = L.still || hold ? 1 : clamp((t - L.items[k].t + 0.06) / 0.26);
          const isCur = k === cur;
          ctx.save();
          ctx.translate(P.cx, P.cy);
          const lift = 1 + 0.3 * easeOutBack(h) * (isCur ? 1 : 0.3);
          ctx.rotate(P.rot * (1 - 0.6 * h));
          ctx.scale(lift, lift);
          const ch = P.size * 1.24;
          ctx.globalAlpha = a * 0.5;
          ctx.fillStyle = '#000';
          ctx.fillRect(-P.w / 2 + 5, -ch / 2 + 7, P.w, ch);
          ctx.globalAlpha = a;
          ctx.fillStyle = h > 0.3 ? P.bg : P.chip;
          ctx.fillRect(-P.w / 2, -ch / 2, P.w, ch);
          ctx.font = P.font;
          ctx.fillStyle = h > 0.3 ? P.fg : P.ink;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(P.text, 0, 0);
          ctx.restore();
        }
        ctx.restore();
      }

      // Penumbra alrededor y arriba/abajo, para que el reloj y la lista de
      // letra se lean sobre el papel.
      const focusA = cur >= 0 ? 0.5 : 0.38;
      const gr = ctx.createRadialGradient(fx, fyy, Math.max(30, fr), fx, fyy, R * 0.7);
      gr.addColorStop(0, 'rgba(6,5,12,0)');
      gr.addColorStop(1, `rgba(6,5,12,${focusA})`);
      ctx.globalAlpha = a;
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, W, H);
      const top = ctx.createLinearGradient(0, 0, 0, H * 0.3);
      top.addColorStop(0, 'rgba(6,5,12,0.6)');
      top.addColorStop(1, 'rgba(6,5,12,0)');
      ctx.fillStyle = top;
      ctx.fillRect(0, 0, W, H * 0.3);
      const bot = ctx.createLinearGradient(0, H * 0.7, 0, H);
      bot.addColorStop(0, 'rgba(6,5,12,0)');
      bot.addColorStop(1, 'rgba(6,5,12,0.6)');
      ctx.fillStyle = bot;
      ctx.fillRect(0, H * 0.7, W, H * 0.3);
      ctx.globalAlpha = 1;
      if (cur >= 0) this.starPos = { x: fx, y: fyy };

      // Deja lista la página del verso siguiente para que no haya tirón.
      if (!hold && !L.still && exit === 0 && L.index != null && t > L.start + 0.6) {
        const nextL = L.index + 1 < this.lines.length ? this.build(L.index + 1) : null;
        if (nextL) this.blurredPage(this.searchPage(nextL));
      }
    }

    // Campo de estrellas en velocidad de curvatura: rayas que salen del punto
    // de fuga. Va más rápido con el volumen, da un tirón con cada golpe y
    // acelera en las partes sin letra.
    drawWarp(now, boost) {
      const { ctx } = this;
      const A = this.audio;
      const dt = Math.min(0.05, (now - (this.warpAt || now)) / 1000);
      this.warpAt = now;
      this.warpKick *= Math.exp(-dt * 4);
      const speed = 0.08 + A.level * 0.35 + this.warpKick * 0.6 + boost * 0.35;
      const cx = this.w / 2, cy = this.h * this.cyFrac;
      const R = Math.hypot(this.w, this.h) * 0.55;
      const n = this.quality === 'low' ? 55 : this.warp.length;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#fff';
      for (let i = 0; i < n; i++) {
        const st = this.warp[i];
        st.z -= speed * dt;
        if (st.z <= 0.04) { st.z += 1; st.ang = (st.ang + 2.39996) % TAU; }
        const r1 = R * 0.05 / st.z;
        const r0 = R * 0.05 / Math.min(1.2, st.z + 0.015 + speed * 0.12);
        if (r0 > R * 1.1) continue;
        const cs = Math.cos(st.ang), sn = Math.sin(st.ang);
        ctx.globalAlpha = clamp((1 - st.z) * 0.7) * (0.35 + 0.4 * A.high);
        ctx.lineWidth = st.w * (0.6 + (1 - st.z) * 1.2);
        ctx.beginPath();
        ctx.moveTo(cx + cs * r0, cy + sn * r0);
        ctx.lineTo(cx + cs * r1, cy + sn * r1);
        ctx.stroke();
      }
      ctx.restore();
    }

    // ---------- Música ----------
    onBeat(now) {
      if (this.mode !== 'constelacion') this.warpKick = Math.min(1.5, this.warpKick + this.audio.bass);
      if (this.mode === 'palabra') this.punch = Math.min(1.2, this.punch * 0.4 + 0.35 + this.audio.bass * 0.8);
      if (this.instActive) this.instAdd(now, this.audio.bass);
      const p = this.starPos || { x: this.w / 2, y: this.h * this.cyFrac };
      const rng = rngFrom(Math.floor(now));
      this.bursts.push({
        at: now, x: p.x, y: p.y,
        rays: Array.from({ length: 10 }, () => ({ ang: rng() * TAU, spd: 40 + rng() * 70, r: 0.7 + rng() })),
      });
      if (this.bursts.length > 6) this.bursts.shift();
    }

    // ---------- Modo instrumental ----------
    // Sin letra (o en una pausa larga), la constelación la escribe la música:
    // cada golpe añade una estrella y el trazo avanza hasta ella. Al juntar
    // unas cuantas, se desvanece y empieza otra con el siguiente estilo.
    instStart(now) {
      this.instCount = (this.instCount || 0) + 1;
      const rng = rngFrom(hash(this.key + '#' + this.instCount));
      const W = this.w, H = this.h;
      this.inst = {
        rng,
        style: this.strokePref !== 'aleatorio' ? this.strokePref : STYLES[(hash(this.key) + this.instCount) % STYLES.length],
        stars: [],
        fadeAt: 0,
        last: now,
        x: W * (0.16 + rng() * 0.14),
        y: H * (this.cyFrac - 0.1 * this.ampScale + rng() * 0.2 * this.ampScale),
        ang: (rng() - 0.5) * 0.8,
        max: 12 + Math.floor(rng() * 6),
      };
    }

    instAdd(now, strength) {
      const I = this.inst;
      if (!I || I.fadeAt || now - I.last < 420) return; // como mucho ~2 estrellas por segundo
      const W = this.w, H = this.h, rng = I.rng;
      if (I.stars.length) {
        I.ang += (rng() - 0.5) * 1.3;
        // Cerca del borde, girar hacia el centro para no salirse.
        const cx = W / 2, cy = H * this.cyFrac;
        const edge = Math.max(Math.abs(I.x - cx) / (W * 0.4), Math.abs(I.y - cy) / (H * 0.24 * this.ampScale));
        if (edge > 0.75) {
          const toC = Math.atan2(cy - I.y, cx - I.x);
          const d = ((toC - I.ang + Math.PI) % TAU + TAU) % TAU - Math.PI;
          I.ang += d * 0.6;
        }
        const step = Math.min(W, H) * (0.07 + rng() * 0.06) * (0.8 + strength * 0.5);
        I.x += Math.cos(I.ang) * step;
        I.y += Math.sin(I.ang) * step;
      }
      I.stars.push({ x: I.x, y: I.y, t: now, s: 0.6 + strength * 0.8, ph: rng() * TAU, drift: 2 + rng() * 3 });
      I.last = now;
      if (I.stars.length >= I.max) I.fadeAt = now + 2500;
    }

    drawInstrumental(now, alpha) {
      if (alpha <= 0.01) return;
      if (!this.inst) this.instStart(now);
      let I = this.inst;
      // Sin golpes claros (o sin audio), la música sigue escribiendo a su ritmo.
      if (!I.fadeAt && now - I.last > (this.audio.level > 0.05 ? 1600 : 2200)) {
        this.instAdd(now, 0.35 + this.audio.level * 0.5);
      }
      let a = alpha;
      if (I.fadeAt && now > I.fadeAt) {
        const f = 1 - (now - I.fadeAt) / 1200;
        if (f <= 0) { this.instStart(now); return; }
        a *= f;
      }
      if (!I.stars.length) return;
      const { ctx } = this;
      const A = this.audio;
      const live = I.stars.map((p) => this.livePoint(p, now));

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      const tips = [], drawn = [];
      this.ecgBase = null;
      for (let k = 1; k < live.length; k++) {
        const prog = clamp((now - I.stars[k].t) / (DRAW * 1000));
        const age = (now - I.stars[k].t) / 1000;
        const pts = this.samples(live, k, I.style, now, age, hash(this.key + '#i' + this.instCount));
        const e = easeInOut(prog);
        const h = this.trace(pts, e);
        drawn.push({ pts, e, fresh: age < 1.2 });
        if (prog < 1) tips.push(h);
      }
      const look = this.strokeLook(I.style, now);
      ctx.strokeStyle = `rgba(${this.accent},${look.glowA * a})`;
      ctx.lineWidth = look.glowW;
      ctx.stroke();
      if (I.style === 'punteada') ctx.setLineDash([0.1, 6]);
      ctx.lineWidth = look.coreW;
      ctx.strokeStyle = `rgba(255,255,255,${look.coreA * a})`;
      ctx.stroke();
      ctx.setLineDash([]);
      if (I.style === 'electrica') this.electricForks(drawn, a, now);
      if (I.style === 'hilo') {
        ctx.beginPath();
        for (const { pts, e } of drawn) {
          this.trace(pts.map((p, s) => {
            const q = pts[Math.min(pts.length - 1, s + 1)], r = pts[Math.max(0, s - 1)];
            const dx = q.x - r.x, dy = q.y - r.y, l = Math.hypot(dx, dy) || 1;
            return { x: p.x - (dy / l) * 6, y: p.y + (dx / l) * 6 };
          }), e);
        }
        ctx.strokeStyle = `rgba(${this.accent},${0.45 * a})`;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      for (const h of tips) {
        this.glow(h.x, h.y, 16 + 10 * A.bass, a);
        this.glow(h.x, h.y, 5, a, true);
      }

      // Estrellas: las anteriores laten con los graves; la última brilla.
      const lastK = live.length - 1;
      live.forEach((p, k) => {
        const st = I.stars[k];
        const born = clamp((now - st.t) / 350);
        if (k === lastK && !I.fadeAt) return;
        this.smallStar(p.x, p.y, st.ph, a * born, st.s, now, false);
        if (ANGULAR.has(I.style)) this.node(p.x, p.y, a * born);
      });
      if (!I.fadeAt) {
        const p = live[lastK], st = I.stars[lastK];
        const born = easeOutBack(clamp((now - st.t) / 350));
        const r = 13 * st.s * (1 + 0.08 * Math.sin(now * 0.004) + 0.5 * A.bass) * born;
        if (this.quality !== 'low') this.aura(p.x, p.y, 13 * st.s, a * born);
        this.star(p.x, p.y, r, a, now * 0.0004);
        this.starPos = { x: p.x, y: p.y };
      }
      ctx.restore();
    }

    drawBursts(now) {
      const { ctx } = this;
      this.bursts = this.bursts.filter((b) => now - b.at < 900);
      for (const b of this.bursts) {
        const q = (now - b.at) / 900;
        ctx.strokeStyle = `rgba(${this.accent},${(1 - q) * 0.5})`;
        ctx.lineWidth = 1.5 * (1 - q) + 0.3;
        ctx.beginPath();
        ctx.arc(b.x, b.y, 12 + easeOut(q) * 110, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = '#fff';
        for (const r of b.rays) {
          const d = 14 + r.spd * easeOut(q);
          ctx.globalAlpha = (1 - q) * 0.8;
          ctx.beginPath();
          ctx.arc(b.x + Math.cos(r.ang) * d, b.y + Math.sin(r.ang) * d, r.r * (1 - q * 0.6), 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }

    drawTwinkles(now) {
      const { ctx } = this;
      const hi = this.audio.high;
      ctx.fillStyle = '#fff';
      for (const d of this.twinkles) {
        // Los agudos hacen que el cielo centellee más.
        ctx.globalAlpha = Math.min(1, 0.1 + 0.6 * Math.pow(0.5 + 0.5 * Math.sin(now * d.sp + d.ph), 3) + 0.5 * hi);
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r * (1 + 0.8 * hi), 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // Motas que suben desde abajo; con más volumen aparecen más y más rápido.
    drawEmbers(now) {
      const { ctx } = this;
      const lv = this.audio.level;
      if (lv < 0.05 || this.quality === 'low') return;
      ctx.fillStyle = `rgb(${this.accent})`;
      for (const e of this.embers) {
        if (e.gate > lv * 1.3) continue;
        const y = this.h - ((now * e.sp * (0.6 + lv) * 0.06 + e.off * this.h) % (this.h * 1.1));
        const x = e.x + Math.sin(now * 0.001 + e.ph) * e.sway;
        const fade = clamp((this.h - y) / (this.h * 0.25)) * clamp(y / (this.h * 0.4));
        ctx.globalAlpha = fade * (0.25 + 0.5 * lv);
        ctx.beginPath();
        ctx.arc(x, y, e.r, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // Ecualizador pequeño junto a la canción (abajo a la derecha).
    drawEq() {
      if (!this.showEq) return;
      const { ctx } = this;
      const B = this.audio.bands;
      const bw = 3, gap = 3, hMax = 26;
      const x0 = this.w - 24 - BANDS * (bw + gap);
      const yb = this.h - 30;
      ctx.fillStyle = `rgba(${this.accent},0.85)`;
      for (let i = 0; i < BANDS; i++) {
        const hgt = 2 + B[i] * hMax;
        ctx.globalAlpha = 0.35 + 0.65 * B[i];
        ctx.fillRect(x0 + i * (bw + gap), yb - hgt, bw, hgt);
      }
      ctx.globalAlpha = 1;
    }

    drawNote(text) {
      const { ctx } = this;
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.font = `300 13px ${FONT}`;
      ctx.fillText(text, this.w / 2, this.h * this.cyFrac + Math.min(this.h * 0.16, 160) * this.ampScale + 50);
      ctx.restore();
    }

    // t = segundo de la canción, now = reloj para animaciones continuas
    draw(t, now) {
      if (this.mode !== 'palabra') return this.drawFrame(t, now);
      // Modo Palabra: golpe de cámara. Con cada golpe fuerte la imagen da un
      // pequeño acercón y tiembla, y se recupera enseguida.
      const { ctx } = this;
      const dt = Math.min(0.1, (now - (this.punchAt || now)) / 1000);
      this.punchAt = now;
      this.punch *= Math.exp(-dt * 7);
      // La separación de color dura un poco más que el golpe de cámara.
      this.split = Math.max(this.punch, (this.split || 0) * Math.exp(-dt * 3.5));
      const p = this.punch;
      ctx.clearRect(0, 0, this.w, this.h);
      ctx.save();
      const cx = this.w / 2, cy = this.h * this.cyFrac;
      const z = 1 + 0.03 * p;
      const shake = this.quality === 'low' ? 0 : 7 * p;
      ctx.translate(cx + (Math.random() * 2 - 1) * shake, cy + (Math.random() * 2 - 1) * shake);
      ctx.scale(z, z);
      ctx.translate(-cx, -cy);
      this.drawFrame(t, now, true);
      this.drawSplats(now);
      ctx.restore();
    }

    drawFrame(t, now, cleared) {
      const { ctx } = this;
      if (!cleared) ctx.clearRect(0, 0, this.w, this.h);
      this.drawTwinkles(now);
      this.drawEmbers(now);
      this.drawBursts(now);
      if (!this.key) { if (this.mode === 'vuelo' || this.mode === 'palabra') this.drawWarp(now, 0); return; }
      this.drawEq();

      // ¿Toca que la constelación la escriba la música? Cuando la canción no
      // tiene letra (tras unos segundos mostrando el título) o en pausas
      // largas entre versos (solos, intros, finales instrumentales).
      const sinceTrack = now - (this.trackAt || now);
      let want = false;
      let i = -1;
      if (!this.lines.length) {
        want = this.status !== 'loading' && sinceTrack > 5000;
      } else {
        for (let k = 0; k < this.lines.length; k++) {
          if (this.lines[k].start <= t) i = k; else break;
        }
        const next = this.lines[i + 1];
        const untilNext = next ? next.start - t : Infinity;
        if (i < 0) {
          want = sinceTrack > 5000 && untilNext > 2;
        } else {
          const cur = this.build(i);
          want = t > cur.start + cur.sung + 3 && untilNext > 2.5;
        }
      }
      this.instActive = want;
      const dt = Math.min(0.1, (now - (this.lastDraw || now)) / 1000);
      this.lastDraw = now;
      this.instAlpha = clamp(this.instAlpha + (want ? dt / 0.8 : -dt / 0.5));
      if (!want && this.instAlpha === 0) this.inst = null; // la próxima pausa empieza de cero
      if (this.mode === 'vuelo' || this.mode === 'palabra') this.drawWarp(now, this.instAlpha);
      else if (this.mode === 'busqueda') { /* en las pausas la página se desvanece y queda el cielo */ }
      else this.drawInstrumental(now, this.instAlpha);
      const textAlpha = 1 - this.instAlpha;

      if (!this.lines.length) {
        this.drawLayout(this.build(-1), t, 0.9 * textAlpha, now);
        if (this.status === 'none' && sinceTrack < 8000) this.drawNote(this.mode !== 'constelacion' ? 'sin letra · el viaje lo marca la música' : 'sin letra · la constelación la escribe la música');
        return;
      }

      if (i < 0) {
        const fade = clamp((this.lines[0].start - t) / 0.6) * textAlpha;
        this.drawLayout(this.build(-1), t, 0.9 * fade, now, 1 - fade);
        return;
      }

      if (this.note) this.drawNote(this.note);
      const cur = this.build(i);
      let a = (this.mode !== 'constelacion' ? 1 : clamp((t - cur.start + 0.15) / 0.3)) * textAlpha;
      const restAfter = cur.start + cur.sung + 4;
      if (t > restAfter) a *= Math.max(0.35, 1 - (t - restAfter) / 2);
      const out = clamp((t - cur.start) / 0.8);
      if (out < 1) this.drawLayout(this.build(i - 1), t, (1 - out) * (i === 0 ? 0.9 : 1), now, easeOut(out));
      this.drawLayout(cur, t, a, now);
    }
  }

  window.Constellation = Constellation;
})();
