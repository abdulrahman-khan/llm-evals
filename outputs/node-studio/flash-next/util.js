/* util.js - math, colour, DOM and texture primitives. No dependencies. */
(function (global) {
  'use strict';

  const S = (global.Studio = global.Studio || {});

  /* ---------------------------------------------------------------- math -- */

  const util = {
    TAU: Math.PI * 2,

    clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; },
    saturate(v) { return v < 0 ? 0 : v > 1 ? 1 : v; },
    lerp(a, b, t) { return a + (b - a) * t; },
    mix(a, b, t) { return a + (b - a) * t; },
    inverse(v, lo, hi) { return hi === lo ? 0 : (v - lo) / (hi - lo); },

    smoothstep(e0, e1, x) {
      const d = e1 - e0;
      const t = util.clamp(d === 0 ? 0 : (x - e0) / d, 0, 1);
      return t * t * (3 - 2 * t);
    },
    smootherstep(e0, e1, x) {
      const d = e1 - e0;
      const t = util.clamp(d === 0 ? 0 : (x - e0) / d, 0, 1);
      return t * t * t * (t * (t * 6 - 15) + 10);
    },
    /** Fractional part that stays positive for negative inputs. */
    frac(v) { return v - Math.floor(v); },
    deg2rad(d) { return (d * Math.PI) / 180; },
    rad2deg(r) { return (r * 180) / Math.PI; },
    wrapAngle(a) { return ((a + Math.PI) % util.TAU + util.TAU) % util.TAU - Math.PI; },

    /** Deterministic 32 bit PRNG. */
    mulberry32(seed) {
      let a = (seed >>> 0) || 0x9e3779b9;
      return function () {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },
    /** Deterministic lattice hash in [0,1). */
    hash2(x, y, seed) {
      let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 2246822519)) >>> 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
      h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    },
    hash1(i, seed) { return util.hash2(i, i * 3 + 1, seed); },

    /* sRGB <-> linear, used for ramps so blends do not go muddy. */
    srgbToLinear(c) {
      c = c <= 0 ? 0 : c >= 1 ? 1 : c;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    },
    linearToSrgb(c) {
      c = c <= 0 ? 0 : c >= 1 ? 1 : c;
      return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    },

    luminance(r, g, b) { return 0.2126 * r + 0.7152 * g + 0.0722 * b; },

    hexToRgb01(hex) {
      if (typeof hex !== 'string') return [1, 1, 1];
      let s = hex.trim().replace(/^#/, '');
      if (s.length === 3) s = s.split('').map((c) => c + c).join('');
      if (!/^[0-9a-fA-F]{6}$/.test(s)) return [1, 1, 1];
      const n = parseInt(s, 16);
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    },
    rgb01ToHex(r, g, b) {
      const q = (v) => Math.round(util.clamp(v, 0, 1) * 255).toString(16).padStart(2, '0');
      return '#' + q(r) + q(g) + q(b);
    },
    /** h,s,v in [0,1] -> rgb in [0,1] */
    hsvToRgb01(h, s, v) {
      h = util.frac(h) * 6;
      const i = Math.floor(h);
      const f = h - i;
      const p = v * (1 - s);
      const q = v * (1 - s * f);
      const t = v * (1 - s * (1 - f));
      switch (i % 6) {
        case 0: return [v, t, p];
        case 1: return [q, v, p];
        case 2: return [p, v, t];
        case 3: return [p, q, v];
        case 4: return [t, p, v];
        default: return [v, p, q];
      }
    },
    rgb01ToHsv01(r, g, b) {
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      const d = max - min;
      let h = 0;
      if (d !== 0) {
        if (max === r) h = ((g - b) / d) % 6;
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h /= 6;
        if (h < 0) h += 1;
      }
      const s = max === 0 ? 0 : d / max;
      return [h, s, max];
    },

    fmtMs(ms) { return ms < 1 ? '<1 ms' : ms < 1000 ? ms.toFixed(ms < 10 ? 2 : 1) + ' ms' : (ms / 1000).toFixed(2) + ' s'; },
    fmtPct(v) { return Math.round(v * 100) + '%'; },
    fmtNum(v) {
      if (!isFinite(v)) return '0';
      const a = Math.abs(v);
      if (a >= 100) return v.toFixed(0);
      if (a >= 10) return v.toFixed(1);
      return v.toFixed(a >= 1 ? 2 : 3);
    },
    fmtClock(d) {
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0');
    },

    uid(prefix) {
      util._uid = (util._uid || 0) + 1;
      return (prefix || 'id') + '_' + util._uid.toString(36) + Math.floor(Math.random() * 1e6).toString(36);
    },

    clone(v) {
      if (typeof structuredClone === 'function') {
        try { return structuredClone(v); } catch (_) { /* fall through */ }
      }
      return JSON.parse(JSON.stringify(v));
    },

    hashString(str) {
      let h = 0x811c9dc5;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
      }
      return (h >>> 0).toString(36);
    },

    debounce(fn, ms) {
      let t = 0;
      const wrapped = function (...args) {
        clearTimeout(t);
        t = setTimeout(() => fn.apply(this, args), ms);
      };
      wrapped.cancel = () => clearTimeout(t);
      wrapped.flush = function (...args) { clearTimeout(t); fn.apply(this, args); };
      return wrapped;
    },

    downloadBlob(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = util.el('a', { href: url, download: filename, style: { display: 'none' } });
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
    },
    downloadText(text, filename, mime) {
      util.downloadBlob(new Blob([text], { type: mime || 'application/json' }), filename);
    },

    now() { return (typeof performance !== 'undefined' ? performance : Date).now(); },
  };

  /* ----------------------------------------------------------------- dom -- */

  function el(tag, props, children) {
    const node = document.createElement(tag);
    if (props) {
      for (const k in props) {
        const v = props[k];
        if (v == null || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k === 'style') { for (const s in v) node.style[s] = v[s]; }
        else if (k === 'dataset') { for (const s in v) node.dataset[s] = v[s]; }
        else if (k === 'on') { for (const ev in v) node.addEventListener(ev, v[ev]); }
        else if (k === 'attrs') { for (const s in v) node.setAttribute(s, v[s]); }
        else node.setAttribute(k, v);
      }
    }
    if (children != null) {
      for (const c of [].concat(children)) {
        if (c == null || c === false) continue;
        node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
      }
    }
    return node;
  }

  const qs = (sel, root) => (root || document).querySelector(sel);
  const qsa = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function on(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    return () => target.removeEventListener(type, fn, opts);
  }

  Object.assign(util, { el, qs, qsa, on });

  /* ------------------------------------------------------------- texture -- */

  /** RGBA float texture, channels stored straight (not premultiplied), sRGB-encoded. */
  class Texture {
    constructor(w, h, data) {
      this.w = w | 0;
      this.h = h | 0;
      this.data = data || new Float32Array(this.w * this.h * 4);
    }

    static create(w, h, fill) {
      const t = new Texture(w, h);
      if (fill === 'white' || fill === 1) t.fill(1, 1, 1, 1);
      else if (fill === 'black') t.fill(0, 0, 0, 1);
      else if (fill === 'opaque') t.fill(0, 0, 0, 1);
      return t;
    }

    static wrap(w, h) { return Math.max(1, Math.round(w)) + 'x' + Math.max(1, Math.round(h)); }

    get length() { return this.w * this.h; }

    fill(r, g, b, a) {
      const d = this.data;
      for (let i = 0; i < d.length; i += 4) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a; }
      return this;
    }

    clone() { return new Texture(this.w, this.h, new Float32Array(this.data)); }

    /** Copy texel-aligned into this texture (nearest resample when sizes differ). */
    blitFrom(src) {
      if (src.w === this.w && src.h === this.h) { this.data.set(src.data); return this; }
      const d = this.data;
      for (let y = 0; y < this.h; y++) {
        const sy = Math.min(src.h - 1, Math.floor(((y + 0.5) * src.h) / this.h));
        for (let x = 0; x < this.w; x++) {
          const sx = Math.min(src.w - 1, Math.floor(((x + 0.5) * src.w) / this.w));
          const si = (sy * src.w + sx) * 4, di = (y * this.w + x) * 4;
          d[di] = src.data[si]; d[di + 1] = src.data[si + 1]; d[di + 2] = src.data[si + 2]; d[di + 3] = src.data[si + 3];
        }
      }
      return this;
    }

    /** Aggregate stats, used by the inspector and by the test suite. */
    stats() {
      const d = this.data;
      const s = { min: [1, 1, 1, 1], max: [0, 0, 0, 0], mean: [0, 0, 0, 0], lumMean: 0, lumMin: 1, lumMax: 0 };
      const n = this.w * this.h;
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        for (let c = 0; c < 4; c++) {
          const v = d[o + c];
          if (v < s.min[c]) s.min[c] = v;
          if (v > s.max[c]) s.max[c] = v;
          s.mean[c] += v;
        }
        const l = util.luminance(d[o], d[o + 1], d[o + 2]);
        s.lumMean += l;
        if (l < s.lumMin) s.lumMin = l;
        if (l > s.lumMax) s.lumMax = l;
      }
      for (let c = 0; c < 4; c++) s.mean[c] /= n || 1;
      s.lumMean /= n || 1;
      return s;
    }

    histogram(bins) {
      bins = bins || 64;
      const out = new Float32Array(bins);
      const d = this.data;
      const n = this.w * this.h;
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        const a = d[o + 3];
        const l = util.clamp(util.luminance(d[o], d[o + 1], d[o + 2]) * a, 0, 1);
        out[Math.min(bins - 1, (l * bins) | 0)] += 1;
      }
      let peak = 0;
      for (let i = 0; i < bins; i++) if (out[i] > peak) peak = out[i];
      return { bins: out, peak: peak, count: n };
    }

    writePixels(u8) {
      const d = this.data;
      const n = this.w * this.h;
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        u8[o] = util.saturate(d[o]) * 255 + 0.5;
        u8[o + 1] = util.saturate(d[o + 1]) * 255 + 0.5;
        u8[o + 2] = util.saturate(d[o + 2]) * 255 + 0.5;
        u8[o + 3] = util.saturate(d[o + 3]) * 255 + 0.5;
      }
      return u8;
    }
  }

  /** Blit a texture into a canvas element, reusing the canvas ImageData scratch buffer. */
  function paint(tex, canvas) {
    if (!canvas) return;
    const w = Math.max(1, tex.w), h = Math.max(1, tex.h);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext('2d');
    let img = canvas.__imgData;
    if (!img || img.width !== w || img.height !== h) img = canvas.__imgData = ctx.createImageData(w, h);
    tex.writePixels(img.data);
    ctx.putImageData(img, 0, 0);
  }

  /** Fresh canvas holding a texture (used for PNG export). */
  function textureToCanvas(tex) {
    const c = el('canvas', { width: tex.w, height: tex.h });
    paint(tex, c);
    return c;
  }

  util.Texture = Texture;
  util.paint = paint;
  util.textureToCanvas = textureToCanvas;
  S.util = util;
})(typeof window !== 'undefined' ? window : globalThis);
