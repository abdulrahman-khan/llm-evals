/* imaging.js - every pixel algorithm: noise, generators, filters, compositing. */
(function (global) {
  'use strict';

  const S = (global.Studio = global.Studio || {});
  const util = S.util;
  const T = util.Texture;

  /* ---------------------------------------------------------------- noise -- */

  function buildPermutation(seed) {
    const perm = new Uint8Array(256);
    for (let i = 0; i < 256; i++) perm[i] = i;
    const rnd = util.mulberry32(seed);
    for (let i = 255; i > 0; i--) {
      const j = (rnd() * (i + 1)) | 0;
      const t = perm[i]; perm[i] = perm[j]; perm[j] = t;
    }
    const p = new Uint8Array(512);
    for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
    return p;
  }

  const DIRS = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
  const PERLIN_NORMALISE = Math.SQRT2; // classic 2D Perlin peaks at 1/sqrt(2)

  /** Coerce an options object so a missing or junk value can never produce NaN pixels. */
  function withDefaults(o, spec) {
    const out = Object.assign({}, o);
    for (const k in spec) {
      const want = spec[k], v = out[k];
      if (typeof want === 'boolean') { if (typeof v !== 'boolean') out[k] = want; }
      else if (typeof want === 'number') { if (typeof v !== 'number' || !isFinite(v)) out[k] = want; }
      else if (typeof v !== 'string' || v === '') out[k] = want;
    }
    return out;
  }

  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
  const str = (v, d) => (typeof v === 'string' && v ? v : d);

  function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }

  function perlin2(p, x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const X = xi & 255, Y = yi & 255;
    const xf = x - xi, yf = y - yi;
    const u = fade(xf), v = fade(yf);
    const aa = p[p[X] + Y], ab = p[p[X] + Y + 1], ba = p[p[X + 1] + Y], bb = p[p[X + 1] + Y + 1];
    const g = (hash, dx, dy) => { const d = DIRS[hash & 7]; return d[0] * dx + d[1] * dy; };
    const a = util.lerp(g(aa, xf, yf), g(ba, xf - 1, yf), u);
    const b = util.lerp(g(ab, xf, yf - 1), g(bb, xf - 1, yf - 1), u);
    return util.clamp(util.lerp(a, b, v) * PERLIN_NORMALISE, -1, 1);
  }

  const F2 = 0.5 * (Math.sqrt(3) - 1);
  const G2 = (3 - Math.sqrt(3)) / 6;

  function simplex2(p, xin, yin) {
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s), j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const x0 = xin - (i - t), y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    const gi0 = p[ii + p[jj]] & 7, gi1 = p[ii + i1 + p[jj + j1]] & 7, gi2 = p[ii + 1 + p[jj + 1]] & 7;
    let n0 = 0, n1 = 0, n2 = 0;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 > 0) { t0 *= t0; n0 = t0 * t0 * (DIRS[gi0][0] * x0 + DIRS[gi0][1] * y0); }
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 > 0) { t1 *= t1; n1 = t1 * t1 * (DIRS[gi1][0] * x1 + DIRS[gi1][1] * y1); }
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 > 0) { t2 *= t2; n2 = t2 * t2 * (DIRS[gi2][0] * x2 + DIRS[gi2][1] * y2); }
    return util.clamp(70 * (n0 + n1 + n2), -1, 1);
  }

  /** Returns a noise function in [-1,1] for the given kind. */
  function makeNoise2D(kind, seed) {
    const p = buildPermutation(seed);
    if (kind === 'simplex') return (x, y) => simplex2(p, x, y);
    return (x, y) => perlin2(p, x, y);
  }

  /** Fractal Brownian motion; returns [0,1]. */
  function fbm(noise, x, y, octaves, persistence, lacunarity, ridged) {
    let amp = 1, freq = 1, sum = 0, norm = 0;
    const oct = Math.max(1, Math.round(octaves));
    for (let o = 0; o < oct; o++) {
      const n = noise(x * freq, y * freq);
      const v = ridged ? 1 - Math.abs(n) : 0.5 + 0.5 * n;
      sum += v * amp;
      norm += amp;
      amp *= persistence;
      freq *= lacunarity;
    }
    return norm > 0 ? sum / norm : 0;
  }

  /* ------------------------------------------------------------ sampling -- */

  function wrapIndex(i, n, mode) {
    if (n <= 0) return 0;
    if (mode === 'repeat') {
      let v = i % n;
      if (v < 0) v += n;
      return v;
    }
    if (mode === 'mirror') {
      // GL_MIRRORED_REPEAT style: ... 8 9 8 7 ... with period 2n-2, so no edge pixel is duplicated
      const period = Math.max(1, 2 * n - 2);
      let v = i % period;
      if (v < 0) v += period;
      return v < n ? v : period - v;
    }
    return i < 0 ? 0 : i > n - 1 ? n - 1 : i;
  }

  /** Bilinear tap in normalised [0,1] space; out is a length-4 array. */
  function sampleBilinear(tex, u, v, mode, out) {
    const w = tex.w, h = tex.h, d = tex.data;
    const fx = u * w - 0.5, fy = v * h - 0.5;
    const bx = Math.floor(fx), by = Math.floor(fy);
    const tx = fx - bx, ty = fy - by;
    const x0 = wrapIndex(bx, w, mode), x1 = wrapIndex(bx + 1, w, mode);
    const y0 = wrapIndex(by, h, mode), y1 = wrapIndex(by + 1, h, mode);
    const i00 = (y0 * w + x0) * 4, i10 = (y0 * w + x1) * 4;
    const i01 = (y1 * w + x0) * 4, i11 = (y1 * w + x1) * 4;
    const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
    for (let c = 0; c < 4; c++) {
      out[c] = d[i00 + c] * w00 + d[i10 + c] * w10 + d[i01 + c] * w01 + d[i11 + c] * w11;
    }
    return out;
  }

  /* -------------------------------------------------------------- ramps --- */

  /** Normalise a stop list to [{pos, lin:[r,g,b]}] sorted ascending. */
  function prepareStops(stops) {
    const list = stops.map((s) => ({ pos: util.clamp(s.pos, 0, 1), lin: util.hexToRgb01(s.color).map(util.srgbToLinear) }));
    list.sort((a, b) => a.pos - b.pos);
    if (list.length === 0) list.push({ pos: 0, lin: [0, 0, 0] }, { pos: 1, lin: [1, 1, 1] });
    if (list.length === 1) list.push({ pos: 1, lin: list[0].lin.slice() });
    return list;
  }

  const _rgb = [0, 0, 0];
  /** Sample a ramp at t (any range; wrapped/clamped by mode) into _rgb, sRGB encoded. */
  function sampleRamp(list, t) {
    const x = util.clamp(t, 0, 1);
    let i = 0;
    while (i < list.length - 2 && x > list[i + 1].pos) i++;
    const a = list[i], b = list[i + 1];
    const span = b.pos - a.pos;
    const f = span <= 1e-6 ? 0 : (x - a.pos) / span;
    for (let c = 0; c < 3; c++) _rgb[c] = util.linearToSrgb(util.lerp(a.lin[c], b.lin[c], util.clamp(f, 0, 1)));
    return _rgb;
  }

  function applyRepeat(t, repeat, mirror) {
    let x = t * repeat;
    if (mirror) {
      const p = util.frac(x * 0.5) * 2;
      x = p > 1 ? 2 - p : p;
    } else {
      x = util.frac(x);
    }
    return util.clamp(x, 0, 1);
  }

  /* ---------------------------------------------------------- generators -- */

  /**
   * Fill a texture with fBm noise. Options: kind ('perlin'|'simplex'), seed,
   * scale (cycles across the unit square), octaves, persistence, lacunarity,
   * ridged, offsetX/offsetY, invert, aspect.
   */
  function genNoise(tex, o) {
    o = withDefaults(o, { kind: 'perlin', seed: 0, scale: 4, octaves: 4, persistence: 0.5, lacunarity: 2, ridged: false, invert: false, offsetX: 0, offsetY: 0, aspect: tex.w / tex.h });
    const { w, h, data } = tex;
    const noise = makeNoise2D(o.kind || 'perlin', o.seed | 0);
    const aspect = o.aspect || 1;
    const sc = o.scale;
    const invW = 1 / w, invH = 1 / h;
    for (let y = 0; y < h; y++) {
      const vy = (y + 0.5) * invH;
      for (let x = 0; x < w; x++) {
        const ux = ((x + 0.5) * invW - 0.5) * aspect;
        let v = fbm(noise, ux * sc + o.offsetX, (vy - 0.5) * sc + o.offsetY, o.octaves, o.persistence, o.lacunarity, o.ridged);
        if (o.invert) v = 1 - v;
        const i = (y * w + x) * 4;
        data[i] = v; data[i + 1] = v; data[i + 2] = v; data[i + 3] = 1;
      }
    }
    return tex;
  }

  /** Worley / Voronoi. Modes: 'f1', 'f2f1', 'edges', 'color'. */
  function genVoronoi(tex, o) {
    o = withDefaults(o, { seed: 0, cells: 8, jitter: 0.9, mode: 'f1', smoothing: 0.4, lineWidth: 0.03, aspect: tex.w / tex.h });
    const { w, h, data } = tex;
    const aspect = o.aspect || 1;
    const cells = o.cells;
    const jit = util.clamp(o.jitter, 0, 1);
    const seed = o.seed | 0;
    const smooth = util.clamp(o.smoothing, 0, 1);
    const gamma = 1 / (0.15 + smooth * 1.85);
    const edgeWidth = 0.02 + o.lineWidth * 0.5;
    for (let y = 0; y < h; y++) {
      const cy = (y + 0.5) / h * cells; // cell space, both axes centred on 0.5
      const gy = Math.floor(cy);
      for (let x = 0; x < w; x++) {
        const cx = ((x + 0.5) / w - 0.5) * aspect * cells + cells * 0.5;
        const gx = Math.floor(cx);
        let d1 = 1e9, d2 = 1e9, hx = gx, hy = gy;
        for (let nj = -1; nj <= 1; nj++) {
          for (let ni = -1; ni <= 1; ni++) {
            const nx = gx + ni, ny = gy + nj;
            const px = nx + 0.5 + jit * (util.hash2(nx, ny, seed) * 2 - 1) * 0.5;
            const py = ny + 0.5 + jit * (util.hash2(nx, ny, seed + 917) * 2 - 1) * 0.5;
            const ddx = px - cx, ddy = py - cy;
            const dd = Math.sqrt(ddx * ddx + ddy * ddy);
            if (dd < d1) { d2 = d1; d1 = dd; hx = nx; hy = ny; }
            else if (dd < d2) d2 = dd;
          }
        }
        const i = (y * w + x) * 4;
        let r, g, b;
        if (o.mode === 'color') {
          const hr = util.hash2(hx, hy, seed + 11), hg = util.hash2(hx, hy, seed + 22), hb = util.hash2(hx, hy, seed + 33);
          const shade = 0.55 + 0.45 * util.clamp(1 - d1, 0, 1);
          r = hr * shade; g = hg * shade; b = hb * shade;
        } else if (o.mode === 'f2f1') {
          const v = util.clamp((d2 - d1) * gamma, 0, 1);
          r = g = b = v;
        } else if (o.mode === 'edges') {
          const v = util.smoothstep(0, edgeWidth, d2 - d1);
          r = g = b = v;
        } else {
          const v = Math.pow(util.clamp(1 - d1, 0, 1), gamma);
          r = g = b = v;
        }
        data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 1;
      }
    }
    return tex;
  }

  /** The scalar a texture contributes when it drives a ramp or a mask: premultiplied luminance. */
  function driveValue(data, i) {
    return util.clamp(util.luminance(data[i], data[i + 1], data[i + 2]) * data[i + 3], 0, 1);
  }

  /**
   * Coordinate gradient / ramp. If `src` is given the ramp is driven by the
   * source's red channel instead of by pixel position.
   * Modes: 'linear' (angle), 'radial', 'angular'.
   */
  function genGradient(tex, o) {
    o = withDefaults(o, { mode: 'linear', angle: 0, offset: 0, repeat: 1, mirror: false, alphaFromLuminance: false, aspect: tex.w / tex.h });
    const { w, h, data } = tex;
    const aspect = o.aspect || 1;
    const stops = prepareStops(o.stops);
    const rad = util.deg2rad(o.angle || 0);
    const dx = Math.cos(rad), dy = Math.sin(rad);
    const halfSpan = Math.max(1e-4, 0.5 * (Math.abs(dx) * aspect + Math.abs(dy) * 1));
    const maxR = Math.max(1e-4, Math.hypot(aspect * 0.5, 0.5));
    for (let y = 0; y < h; y++) {
      const py = (y + 0.5) / h - 0.5;
      for (let x = 0; x < w; x++) {
        const px = ((x + 0.5) / w - 0.5) * aspect;
        let t;
        if (o.src) {
          t = driveValue(o.src.data, (y * w + x) * 4);
        } else if (o.mode === 'radial') {
          t = Math.hypot(px, py) / maxR; // stop A sits at the centre
        } else if (o.mode === 'angular') {
          t = (Math.atan2(py, px) + Math.PI) / util.TAU;
        } else {
          t = 0.5 + (px * dx + py * dy) / (2 * halfSpan);
        }
        t = applyRepeat(t + (o.offset || 0), o.repeat || 1, o.mirror);
        const c = sampleRamp(stops, t);
        const i = (y * w + x) * 4;
        data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2];
        data[i + 3] = o.alphaFromLuminance ? util.clamp(util.luminance(c[0], c[1], c[2]), 0, 1) : 1;
      }
    }
    return tex;
  }

  function genSolid(tex, rgba) {
    return tex.fill(rgba[0], rgba[1], rgba[2], rgba[3] == null ? 1 : rgba[3]);
  }

  /* distance fields (isotropic space: x scaled by aspect) */
  function sdCircle(px, py, cx, cy, r) {
    const ddx = px - cx, ddy = py - cy;
    return Math.sqrt(ddx * ddx + ddy * ddy) - r;
  }
  function sdBox(px, py, cx, cy, hw, hh) {
    const qx = Math.abs(px - cx) - hw, qy = Math.abs(py - cy) - hh;
    const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
    return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0);
  }

  /** IQ equilateral-triangle SDF; screen y grows downwards so the apex points up. */
  function sdTriangle(px, py, r) {
    const k = Math.sqrt(3);
    let qx = Math.abs(px) - r;
    let qy = -py + r / k;
    if (qx + k * qy > 0) {
      const nx = (qx - k * qy) / 2, ny = (-k * qx - qy) / 2;
      qx = nx; qy = ny;
    }
    qx -= util.clamp(qx, -2 * r, 0);
    return -Math.hypot(qx, qy) * Math.sign(qy);
  }

  /**
   * Antialiased SDF shapes. Shapes: 'circle', 'ring', 'box', 'grid', 'checker',
   * 'triangle'. `feather` and `lineWidth` are in normalised units.
   */
  function genShape(tex, o) {
    o = withDefaults(o, { shape: 'circle', cx: 0.5, cy: 0.5, size: 0.3, lineWidth: 0.02, feather: 0.01, cells: 8, offsetX: 0, offsetY: 0, color: '#ffffff', invert: false, aspect: tex.w / tex.h });
    const { w, h, data } = tex;
    const aspect = o.aspect || 1;
    const col = util.hexToRgb01(o.color);
    const px = 1 / Math.max(w / aspect, h); // one device pixel in world units, for AA
    const feather = Math.max(px, o.feather);
    const half = Math.max(px, o.lineWidth * 0.5);
    const cells = Math.max(1, o.cells);
    const cx = (o.cx - 0.5) * aspect, cy = o.cy - 0.5;
    const size = o.size;
    const rgb = o.invert ? [1 - col[0], 1 - col[1], 1 - col[2]] : col;
    for (let y = 0; y < h; y++) {
      const wy = (y + 0.5) / h - 0.5;
      for (let x = 0; x < w; x++) {
        const wx = ((x + 0.5) / w - 0.5) * aspect;
        let coverage = 0;
        if (o.shape === 'circle') {
          coverage = 1 - util.smoothstep(-feather, feather, sdCircle(wx, wy, cx, cy, size));
        } else if (o.shape === 'ring') {
          const d = Math.abs(sdCircle(wx, wy, cx, cy, size)) - half;
          coverage = 1 - util.smoothstep(-feather, feather, d);
        } else if (o.shape === 'box') {
          coverage = 1 - util.smoothstep(-feather, feather, sdBox(wx, wy, cx, cy, size, size * 0.75));
        } else if (o.shape === 'triangle') {
          coverage = 1 - util.smoothstep(-feather, feather, sdTriangle(wx - cx, wy - cy, size));
        } else if (o.shape === 'grid') {
          const gx = wx * cells + o.offsetX * cells, gy = wy * cells + o.offsetY * cells;
          const qx = Math.min(util.frac(gx), 1 - util.frac(gx)) / cells;
          const qy = Math.min(util.frac(gy), 1 - util.frac(gy)) / cells;
          const d = Math.min(qx, qy) - half;
          coverage = 1 - util.smoothstep(-feather, feather, d);
        } else { // checker
          const fx = Math.floor((wx + o.offsetX) * cells), fy = Math.floor((wy + o.offsetY) * cells);
          const on = ((fx + fy) & 1) === 0 ? 1 : 0;
          coverage = o.invert ? 1 - on : on;
          if (feather > px * 1.5) {
            const ex = util.frac((wx + o.offsetX) * cells), ey = util.frac((wy + o.offsetY) * cells);
            const edge = Math.min(Math.min(ex, 1 - ex), Math.min(ey, 1 - ey)) * cells;
            coverage *= util.smoothstep(0, feather * cells, edge);
          }
        }
        const i = (y * w + x) * 4;
        data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2];
        data[i + 3] = util.clamp(coverage, 0, 1);
      }
    }
    return tex;
  }

  /* -------------------------------------------------------------- filters -- */

  /** One separable box pass. Returns the destination texture. */
  function boxPass(src, dst, r, horizontal, mode) {
    const w = src.w, h = src.h, s = src.data, d = dst.data;
    r = Math.max(0, r | 0);
    const len = horizontal ? w : h, other = horizontal ? h : w;
    const norm = 1 / (2 * r + 1);
    const at = (o, k) => horizontal
      ? (o * w + wrapIndex(k, w, mode)) * 4
      : (wrapIndex(k, h, mode) * w + o) * 4;
    for (let o = 0; o < other; o++) {
      let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
      for (let k = -r; k <= r; k++) {
        const i = at(o, k);
        s0 += s[i]; s1 += s[i + 1]; s2 += s[i + 2]; s3 += s[i + 3];
      }
      for (let k = 0; k < len; k++) {
        const di = horizontal ? (o * w + k) * 4 : (k * w + o) * 4;
        d[di] = s0 * norm; d[di + 1] = s1 * norm; d[di + 2] = s2 * norm; d[di + 3] = s3 * norm;
        const ai = at(o, k + r + 1), si = at(o, k - r);
        s0 += s[ai] - s[si]; s1 += s[ai + 1] - s[si + 1]; s2 += s[ai + 2] - s[si + 2]; s3 += s[ai + 3] - s[si + 3];
      }
    }
    return dst;
  }

  function boxBlur(src, radiusPx, mode) {
    radiusPx = num(radiusPx, 0);
    mode = str(mode, 'clamp');
    const r = Math.max(0, Math.round(radiusPx));
    if (r === 0) return src.clone();
    const a = new T(src.w, src.h), b = new T(src.w, src.h);
    boxPass(src, a, r, true, mode);
    boxPass(a, b, r, false, mode);
    return b;
  }

  /** Gaussian approximated by 3 box passes; sigma in pixels. */
  function gaussianBlur(src, sigmaPx, mode) {
    sigmaPx = num(sigmaPx, 0);
    mode = str(mode, 'clamp');
    const sigma = Math.max(0, sigmaPx);
    if (sigma < 0.5) return src.clone();
    const r = Math.max(1, Math.round((Math.sqrt((12 * sigma * sigma) / 3 + 1) - 1) / 2));
    let cur = src, scratchA = new T(src.w, src.h), scratchB = new T(src.w, src.h);
    for (let pass = 0; pass < 3; pass++) {
      boxPass(cur, scratchA, r, true, mode);
      boxPass(scratchA, scratchB, r, false, mode);
      cur = scratchB;
      scratchA = new T(src.w, src.h);
    }
    return cur.clone();
  }

  /** Unsharp mask: src + amount * (src - blur(src)). */
  function unsharp(src, sigmaPx, amount, threshold, mode) {
    sigmaPx = num(sigmaPx, 0);
    amount = num(amount, 1);
    threshold = num(threshold, 0);
    mode = str(mode, 'clamp');
    const blur = sigmaPx < 0.5 ? src : gaussianBlur(src, sigmaPx, mode);
    const out = new T(src.w, src.h);
    const a = src.data, b = blur.data, d = out.data;
    for (let i = 0; i < a.length; i += 4) {
      for (let c = 0; c < 4; c++) {
        const diff = a[i + c] - b[i + c];
        const v = Math.abs(diff) <= threshold ? a[i + c] : a[i + c] + diff * amount;
        d[i + c] = c === 3 ? util.clamp(a[i + c], 0, 1) : util.clamp(v, 0, 1);
      }
    }
    return out;
  }

  /** Discrete 3x3 sharpen kernel, blended toward identity by `amount`. */
  function kernelSharpen(src, amount) {
    amount = num(amount, 1);
    const w = src.w, h = src.h, s = src.data;
    const out = new T(w, h);
    const d = out.data;
    const k = [0, -1, 0, -1, 5, -1, 0, -1, 0];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        for (let c = 0; c < 4; c++) {
          let acc = 0;
          for (let j = -1; j <= 1; j++) {
            const yy = wrapIndex(y + j, h, 'clamp');
            for (let i = -1; i <= 1; i++) {
              const xx = wrapIndex(x + i, w, 'clamp');
              acc += s[(yy * w + xx) * 4 + c] * k[(j + 1) * 3 + (i + 1)];
            }
          }
          const base = s[(y * w + x) * 4 + c];
          const v = c === 3 ? base : util.lerp(base, util.clamp(acc, 0, 1), amount);
          d[(y * w + x) * 4 + c] = v;
        }
      }
    }
    return out;
  }

  /** Threshold + gaussian glow added back on top. */
  function bloom(src, sigmaPx, threshold, amount, mode) {
    sigmaPx = num(sigmaPx, 4);
    threshold = num(threshold, 0.6);
    amount = num(amount, 1);
    const w = src.w, h = src.h, s = src.data;
    const bright = new T(w, h);
    const b = bright.data;
    for (let i = 0; i < s.length; i += 4) {
      const l = util.luminance(s[i], s[i + 1], s[i + 2]);
      const m = util.clamp((l - threshold) / Math.max(1e-4, 1 - threshold), 0, 1);
      b[i] = s[i] * m; b[i + 1] = s[i + 1] * m; b[i + 2] = s[i + 2] * m; b[i + 3] = s[i + 3] * m;
    }
    const glow = gaussianBlur(bright, sigmaPx, mode || 'clamp');
    const g = glow.data;
    const out = new T(w, h);
    const d = out.data;
    for (let i = 0; i < s.length; i += 4) {
      for (let c = 0; c < 3; c++) d[i + c] = util.clamp(s[i + c] + g[i + c] * amount, 0, 1);
      d[i + 3] = util.clamp(Math.max(s[i + 3], g[i + 3] * amount), 0, 1);
    }
    return out;
  }

  /** Blur / sharpen family used by the Blur node. radiusN is a fraction of min(w,h). */
  function blurFamily(src, o) {
    o = withDefaults(o, { mode: 'gaussian', radius: 0.02, amount: 1, threshold: 0.02, wrap: 'clamp' });
    const base = Math.min(src.w, src.h);
    const px = o.radius * base;
    if (o.mode === 'box') return boxBlur(src, px, o.wrap);
    if (o.mode === 'gaussian') return gaussianBlur(src, px, o.wrap);
    if (o.mode === 'unsharp') return unsharp(src, px, o.amount, o.threshold, o.wrap);
    if (o.mode === 'sharpen') return kernelSharpen(src, o.amount);
    if (o.mode === 'bloom') return bloom(src, px, o.threshold, o.amount, o.wrap);
    return src.clone();
  }

  /** Input/output levels with gamma and per-channel gain. */
  function levels(src, o) {
    o = withDefaults(o, { inBlack: 0, inWhite: 1, gamma: 1, outBlack: 0, outWhite: 1, gainR: 1, gainG: 1, gainB: 1, invert: false, affectAlpha: false });
    const out = new T(src.w, src.h);
    const s = src.data, d = out.data;
    const lo = Math.min(o.inBlack, o.inWhite - 1e-4), hi = Math.max(o.inWhite, lo + 1e-4);
    const span = hi - lo;
    const gamma = Math.max(0.05, o.gamma);
    const gains = [o.gainR, o.gainG, o.gainB];
    for (let i = 0; i < s.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        let v = util.clamp((s[i + c] - lo) / span, 0, 1);
        v = Math.pow(v, 1 / gamma);
        v = v * (o.outWhite - o.outBlack) + o.outBlack;
        if (o.invert) v = 1 - v;
        d[i + c] = util.clamp(v * gains[c], 0, 1);
      }
      d[i + 3] = o.affectAlpha ? util.clamp(s[i + 3] * (o.outWhite - o.outBlack) + o.outBlack, 0, 1) : s[i + 3];
    }
    return out;
  }

  /** Colour operations: multiply/add/screen/overlay/hue/saturation/value/invert/duotone. */
  function tint(src, o) {
    o = withDefaults(o, { mode: 'multiply', color: '#ffffff', colorB: '#ffffff', opacity: 1, amount: 0 });
    const out = new T(src.w, src.h);
    const s = src.data, d = out.data;
    const col = util.hexToRgb01(o.color);
    const amount = util.clamp(o.opacity, 0, 1);
    const hsv = [0, 0, 0];
    const duo = [util.hexToRgb01(o.color), util.hexToRgb01(o.colorB || '#ffffff')];
    for (let i = 0; i < s.length; i += 4) {
      const r = s[i], g = s[i + 1], b = s[i + 2];
      let nr = r, ng = g, nb = b;
      if (o.mode === 'multiply') { nr = r * col[0]; ng = g * col[1]; nb = b * col[2]; }
      else if (o.mode === 'add') { nr = r + col[0] * amount; ng = g + col[1] * amount; nb = b + col[2] * amount; }
      else if (o.mode === 'screen') { nr = 1 - (1 - r) * (1 - col[0]); ng = 1 - (1 - g) * (1 - col[1]); nb = 1 - (1 - b) * (1 - col[2]); }
      else if (o.mode === 'overlay') {
        nr = r < 0.5 ? 2 * r * col[0] : 1 - 2 * (1 - r) * (1 - col[0]);
        ng = g < 0.5 ? 2 * g * col[1] : 1 - 2 * (1 - g) * (1 - col[1]);
        nb = b < 0.5 ? 2 * b * col[2] : 1 - 2 * (1 - b) * (1 - col[2]);
      } else if (o.mode === 'duotone') {
        const l = util.clamp(util.luminance(r, g, b), 0, 1);
        nr = util.lerp(duo[0][0], duo[1][0], l);
        ng = util.lerp(duo[0][1], duo[1][1], l);
        nb = util.lerp(duo[0][2], duo[1][2], l);
      } else if (o.mode === 'invert') { nr = 1 - r; ng = 1 - g; nb = 1 - b; }
      else if (o.mode === 'hue' || o.mode === 'saturation' || o.mode === 'value') {
        const c = util.rgb01ToHsv01(r, g, b);
        hsv[0] = c[0] + (o.mode === 'hue' ? o.amount : 0);
        hsv[1] = util.clamp(c[1] + (o.mode === 'saturation' ? o.amount : 0), 0, 1);
        hsv[2] = util.clamp(c[2] + (o.mode === 'value' ? o.amount : 0), 0, 1);
        const rgb2 = util.hsvToRgb01(hsv[0], hsv[1], hsv[2]);
        nr = rgb2[0]; ng = rgb2[1]; nb = rgb2[2];
      } else if (o.mode === 'replace') { nr = col[0]; ng = col[1]; nb = col[2]; }
      const f = o.mode === 'add' ? 1 : amount;
      d[i] = util.clamp(util.lerp(r, nr, f), 0, 1);
      d[i + 1] = util.clamp(util.lerp(g, ng, f), 0, 1);
      d[i + 2] = util.clamp(util.lerp(b, nb, f), 0, 1);
      d[i + 3] = o.mode === 'replace' ? util.clamp(s[i + 3] * amount, 0, 1) : s[i + 3];
    }
    return out;
  }

  const BLEND_OPS = ['mix', 'add', 'subtract', 'multiply', 'divide', 'screen', 'overlay', 'softLight', 'hardLight', 'difference', 'min', 'max', 'average', 'over'];
  const EPS = 1e-6;

  /** Slow-transfer term of soft light: ((16d - 12)d + 4)d below 0.25, sqrt above. */
  function softLightDest(d) {
    return d <= 0.25 ? ((16 * d - 12) * d + 4) * d : Math.sqrt(d);
  }

  function blendChannel(op, a, b, f) {
    let r;
    switch (op) {
      case 'add': r = a + b; break;
      case 'subtract': r = a - b; break;
      case 'multiply': r = a * b; break;
      case 'divide': r = b <= EPS ? a : a / b; break;
      case 'screen': r = 1 - (1 - a) * (1 - b); break;
      case 'overlay': r = a < 0.5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b); break;
      case 'softLight':
        // a is the backdrop, b the source: the standard compositing soft light.
        r = b < 0.5 ? a - (1 - 2 * b) * a * (1 - a) : a + (2 * b - 1) * (softLightDest(a) - a);
        break;
      case 'hardLight': r = b < 0.5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b); break;
      case 'difference': r = Math.abs(a - b); break;
      case 'min': r = Math.min(a, b); break;
      case 'max': r = Math.max(a, b); break;
      case 'average': r = (a + b) * 0.5; break;
      default: r = util.lerp(a, b, f); break;
    }
    return op === 'mix' ? r : util.lerp(a, r, f);
  }

  /**
   * Two-input compositor. B's alpha acts as coverage, so a shape or mask plate
   * only paints where it is actually drawn. `mask` (optional) scales the factor
   * per texel by its premultiplied luminance. 'over' is a true Porter-Duff
   * source-over; every other op applies `op(A, B)` with the effective factor.
   */
  function combine(a, b, o, mask) {
    o = withDefaults(o, { op: 'mix', factor: 1, invertFactor: false });
    const A = a || T.create(1, 1, 'transparent');
    const B = b || T.create(1, 1, 'transparent');
    const w = Math.max(A.w, B.w), h = Math.max(A.h, B.h);
    const A2 = A.w === w && A.h === h ? A : new T(w, h).blitFrom(A);
    const B2 = B.w === w && B.h === h ? B : new T(w, h).blitFrom(B);
    const M = mask && mask.w === w && mask.h === h ? mask : (mask ? new T(w, h).blitFrom(mask) : null);
    const out = new T(w, h);
    const da = A2.data, db = B2.data, dm = out.data, dk = M ? M.data : null;
    const op = o.op || 'mix';
    for (let i = 0; i < da.length; i += 4) {
      const aA = da[i + 3], bA = db[i + 3];
      let f = util.saturate(o.factor);
      if (o.invertFactor) f = 1 - f;
      if (dk) f *= driveValue(dk, i);
      if (op === 'over') {
        const srcA = bA * f;
        const outA = aA + srcA * (1 - aA);
        const inv = outA > 1e-6 ? 1 / outA : 0;
        for (let c = 0; c < 3; c++) dm[i + c] = util.clamp((db[i + c] * srcA + da[i + c] * aA * (1 - srcA)) * inv, 0, 1);
        dm[i + 3] = util.clamp(outA, 0, 1);
        continue;
      }
      const fEff = f * bA; // coverage: transparent texels of B never paint
      for (let c = 0; c < 3; c++) dm[i + c] = util.clamp(blendChannel(op, da[i + c], db[i + c], fEff), 0, 1);
      dm[i + 3] = util.clamp(op === 'mix' || op === 'average' ? util.lerp(aA, bA, f) : aA + bA * f, 0, 1);
    }
    return out;
  }

  /* --------------------------------------------------------------- warps -- */

  const _tap = [0, 0, 0, 0];

  /**
   * UV displacement. Modes: 'sin', 'triangle', 'ripple', 'noise' (uses `warp`
   * texture R/G as the displacement field). Axes: 'x', 'y', 'both', 'radial'.
   */
  function warp(src, o, warpTex) {
    o = withDefaults(o, { mode: 'sin', axis: 'y', strength: 0, frequency: 1, phase: 0, wrap: 'repeat', aspect: src.w / src.h });
    const { w, h } = src;
    const out = new T(w, h);
    const d = out.data;
    const aspect = o.aspect || 1;
    const freq = o.frequency, phase = util.deg2rad(o.phase), strength = o.strength;
    const useWarp = o.mode === 'noise' && warpTex;
    const wr = useWarp ? (warpTex.w === w && warpTex.h === h ? warpTex : new T(w, h).blitFrom(warpTex)) : null;
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h;
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w;
        let ox = 0, oy = 0;
        if (useWarp) {
          const wi = (y * w + x) * 4;
          ox = (wr.data[wi] - 0.5) * 2;
          oy = (wr.data[wi + 1] - 0.5) * 2;
        } else if (o.mode === 'ripple') {
          const px = (u - 0.5) * aspect, py = v - 0.5;
          const r = Math.hypot(px, py);
          const s = wave('sin', r * freq + phase / util.TAU) * strength;
          ox = (r > 1e-5 ? px / r : 0) * s / aspect; // displacement is isotropic, u is not
          oy = (r > 1e-5 ? py / r : 0) * s;
        } else if (o.axis === 'radial') {
          const px = (u - 0.5) * aspect, py = v - 0.5;
          const r = Math.hypot(px, py);
          const s = wave('sin', r * freq + phase / util.TAU) * strength;
          ox = (r > 1e-5 ? px / r : 0) * s / aspect;
          oy = (r > 1e-5 ? py / r : 0) * s;
        } else {
          const coord = o.axis === 'x' ? u : o.axis === 'y' ? v : (u * aspect + v) * 0.5;
          const s = wave(o.mode, coord * freq + phase / util.TAU) * strength;
          if (o.axis === 'x') ox = s;
          else if (o.axis === 'y') oy = s;
          else { ox = s / aspect; oy = s; }
        }
        sampleBilinear(src, u + ox, v + oy, o.wrap, _tap);
        const i = (y * w + x) * 4;
        d[i] = _tap[0]; d[i + 1] = _tap[1]; d[i + 2] = _tap[2]; d[i + 3] = _tap[3];
      }
    }
    return out;
  }

  /** Periodic wave in [-1,1] over t measured in cycles; every mode peaks at t=0.25. */
  function wave(mode, t) {
    if (mode === 'triangle') return 1 - 4 * Math.abs(util.frac(t) - 0.25);
    if (mode === 'square') return util.frac(t) < 0.5 ? -1 : 1;
    if (mode === 'saw') return util.frac(t) * 2 - 1;
    return Math.sin(util.TAU * t); // 'sin', 'ripple' and unknown modes
  }

  /** Affine UV transform, computed in isotropic space so rotation never shears. */
  function transform(src, o) {
    o = withDefaults(o, { tx: 0, ty: 0, rotation: 0, scale: 1, wrap: 'clamp', aspect: src.w / src.h });
    const { w, h } = src;
    const out = new T(w, h);
    const d = out.data;
    const aspect = o.aspect || 1;
    const rad = util.deg2rad(o.rotation);
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const sc = Math.max(0.01, o.scale);
    const tx = o.tx * aspect, ty = o.ty; // translation is authored in normalised units
    for (let y = 0; y < h; y++) {
      const py = (y + 0.5) / h - 0.5;
      for (let x = 0; x < w; x++) {
        const px = ((x + 0.5) / w - 0.5) * aspect;
        const qx = (px - tx) / sc;
        const qy = (py - ty) / sc;
        const rx = (qx * cos + qy * sin) / aspect + 0.5;
        const ry = (-qx * sin + qy * cos) + 0.5;
        sampleBilinear(src, rx, ry, o.wrap, _tap);
        const i = (y * w + x) * 4;
        d[i] = _tap[0]; d[i + 1] = _tap[1]; d[i + 2] = _tap[2]; d[i + 3] = _tap[3];
      }
    }
    return out;
  }

  /** Channel swizzle / grayscale / alpha manipulation. */
  function channelOps(src, o) {
    o = withDefaults(o, { mode: 'grayscale', keepColor: true, forceAlpha: 1 });
    const out = new T(src.w, src.h);
    const s = src.data, d = out.data;
    for (let i = 0; i < s.length; i += 4) {
      const r = s[i], g = s[i + 1], b = s[i + 2], a = s[i + 3];
      const lum = util.clamp(util.luminance(r, g, b), 0, 1);
      let nr = r, ng = g, nb = b, na = a;
      if (o.mode === 'grayscale') { nr = ng = nb = lum; }
      else if (o.mode === 'lumaToAlpha') { nr = ng = nb = o.keepColor ? r : 1; na = a * lum; }
      else if (o.mode === 'alphaToLuma') { nr = ng = nb = a; na = a; }
      else if (o.mode === 'premultiply') { nr = r * a; ng = g * a; nb = b * a; }
      else if (o.mode === 'unpremultiply') {
        const inv = a > 1e-4 ? 1 / a : 0;
        nr = util.clamp(r * inv, 0, 1); ng = util.clamp(g * inv, 0, 1); nb = util.clamp(b * inv, 0, 1);
      } else if (o.mode === 'rToAlpha') { nr = ng = nb = r; na = a * r; }
      else if (o.mode === 'opaque') { na = util.clamp(o.forceAlpha, 0, 1); }
      d[i] = util.clamp(nr, 0, 1); d[i + 1] = util.clamp(ng, 0, 1); d[i + 2] = util.clamp(nb, 0, 1); d[i + 3] = util.clamp(na, 0, 1);
    }
    return out;
  }

  /* ---------------------------------------------------------------- export -- */

  S.Imaging = {
    DIRS,
    buildPermutation,
    perlin2,
    simplex2,
    makeNoise2D,
    fbm,
    wrapIndex,
    sampleBilinear,
    withDefaults,
    prepareStops,
    sampleRamp,
    driveValue,
    applyRepeat,
    genNoise,
    genVoronoi,
    genGradient,
    genSolid,
    genShape,
    sdCircle,
    sdBox,
    sdTriangle,
    softLightDest,
    boxPass,
    boxBlur,
    gaussianBlur,
    unsharp,
    kernelSharpen,
    bloom,
    blurFamily,
    levels,
    tint,
    combine,
    BLEND_OPS,
    warp,
    wave,
    transform,
    channelOps,
  };
})(typeof window !== 'undefined' ? window : globalThis);
