// nodes.js
//
// Node type registry, pure image-processing kernels, and graph presets.
// No DOM, no side effects: every kernel is a pure function of its inputs.
//
// Image representation: { w, h, data } where data is a Float32Array of
// RGBA channels in the 0..1 range, interleaved row-major, stride 4.
// Scalar values are plain JavaScript numbers (also 0..1 unless a node says
// otherwise). Values are never premultiplied, so alpha and color are
// independent channels.

// Every file in this project is a classic script wrapped in the module
// pattern, so the whole app opens straight from the file system: no build
// step, no local server, no CORS restrictions on ES module imports. Each
// file attaches exactly one namespace to window.NF: nodes, engine, canvas.
(function (global) {
  'use strict';

const REF_RESOLUTION = 512;

// ---------------------------------------------------------------------------
// Numeric helpers
// ---------------------------------------------------------------------------

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;

function smoothstep(edge0, edge1, x) {
  if (edge1 === edge0) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function wrap01(v) {
  return v - Math.floor(v);
}

// Deterministic 32-bit PRNG. Same seed always produces the same sequence.
function mulberry32(seed) {
  let a = (Math.floor(seed) >>> 0) ^ 0x9e3779b9;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = (t ^ (t >>> 15)) >>> 0;
    t = Math.imul(t, 0x254549b1) >>> 0;
    t = (t ^ (t >>> 13)) >>> 0;
    t = Math.imul(t, 0x1f83d9ab) >>> 0;
    return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
  };
}

// Fisher-Yates shuffle of 0..255 driven by a seeded PRNG, expanded to a
// 512-entry lookup table so index arithmetic never needs a second modulo.
function buildPermutation(seed) {
  const rand = mulberry32(seed);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 256; i++) {
    perm[i] = p[i];
    perm[i + 256] = p[i];
  }
  return perm;
}

// Classic 2D Perlin noise. Returns roughly [-1, 1].
const PERLIN_DIRS = [
  [1, 1], [-1, 1], [1, -1], [-1, -1],
  [1, 0], [-1, 0], [0, 1], [0, -1],
];

function perlinDot(hash, x, y) {
  const g = PERLIN_DIRS[hash & 7];
  return g[0] * x + g[1] * y;
}

function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function perlin2(perm, x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const X = xi & 255, Y = yi & 255;
  const xf = x - xi, yf = y - yi;
  const u = fade(xf), v = fade(yf);

  const aa = perm[perm[X] + Y];
  const ab = perm[perm[X] + Y + 1];
  const ba = perm[perm[X + 1] + Y];
  const bb = perm[perm[X + 1] + Y + 1];

  const x1 = lerp(perlinDot(aa, xf, yf), perlinDot(ba, xf - 1, yf), u);
  const x2 = lerp(perlinDot(aa, xf, yf - 1), perlinDot(ba, xf - 1, yf - 1), u);
  return lerp(x1, x2, v);
}

// 2D simplex noise (Gustavson). Returns roughly [-1, 1] with fewer grid
// artifacts than Perlin at high octaves.
const SIMPLEX2_K0 = 0.5 * (Math.sqrt(3) - 1);
const SIMPLEX2_K1 = (3 - Math.sqrt(3)) / 6;

function simplexGrad(hash, x, y) {
  switch (hash & 7) {
    case 0: return x + y;
    case 1: return -x + y;
    case 2: return x - y;
    case 3: return -x - y;
    case 4: return x;
    case 5: return -x;
    case 6: return y;
    default: return -y;
  }
}

function simplex2(perm, x, y) {
  const s = (x + y) * SIMPLEX2_K0;
  const i = Math.floor(x + s), j = Math.floor(y + s);
  const t0 = (i + j) * SIMPLEX2_K1;
  const x0 = x - (i - t0), y0 = y - (j - t0);

  const i1 = x0 > y0 ? 1 : 0;
  const j1 = x0 > y0 ? 0 : 1;

  const x1 = x0 - i1 + SIMPLEX2_K1;
  const y1 = y0 - j1 + SIMPLEX2_K1;
  const x2 = x0 - 1 + 2 * SIMPLEX2_K1;
  const y2 = y0 - 1 + 2 * SIMPLEX2_K1;

  const ii = i & 255, jj = j & 255;
  const gi0 = perm[ii + perm[jj]] & 7;
  const gi1 = perm[ii + i1 + perm[jj + j1]] & 7;
  const gi2 = perm[ii + 1 + perm[jj + 1]] & 7;

  let n0 = 0, n1 = 0, n2 = 0;
  let t = 0.5 - x0 * x0 - y0 * y0;
  if (t > 0) { t *= t; n0 = t * t * simplexGrad(gi0, x0, y0); }
  t = 0.5 - x1 * x1 - y1 * y1;
  if (t > 0) { t *= t; n1 = t * t * simplexGrad(gi1, x1, y1); }
  t = 0.5 - x2 * x2 - y2 * y2;
  if (t > 0) { t *= t; n2 = t * t * simplexGrad(gi2, x2, y2); }

  return 70 * (n0 + n1 + n2);
}

// Fractional Brownian Motion: sum of noise octaves with decreasing amplitude.
// The result is normalized by the total amplitude so it stays in [-1, 1].
function fbm(noiseFn, perm, x, y, octaves, persistence, lacunarity) {
  let total = 0, amplitude = 1, frequency = 1, max = 0;
  for (let o = 0; o < octaves; o++) {
    total += noiseFn(perm, x * frequency, y * frequency) * amplitude;
    max += amplitude;
    amplitude *= persistence;
    frequency *= lacunarity;
  }
  return max > 0 ? total / max : 0;
}

// ---------------------------------------------------------------------------
// Image helpers
// ---------------------------------------------------------------------------

function createImage(w, h, r = 0, g = 0, b = 0, a = 1) {
  const data = new Float32Array(w * h * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a;
  }
  return { w, h, data };
}

function cloneImage(img) {
  return { w: img.w, h: img.h, data: new Float32Array(img.data) };
}

function isImage(v) {
  return v !== null && typeof v === 'object' &&
    typeof v.w === 'number' && typeof v.h === 'number' &&
    v.data instanceof Float32Array;
}

function isFloat(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

const LUMINANCE = [0.2126, 0.7152, 0.0722];

function luminanceOf(r, g, b) {
  return LUMINANCE[0] * r + LUMINANCE[1] * g + LUMINANCE[2] * b;
}

// Mean luminance of an image, used to coerce image -> float.
function imageToFloat(img) {
  const { data } = img;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    sum += luminanceOf(data[i], data[i + 1], data[i + 2]);
  }
  return data.length ? sum / (data.length / 4) : 0;
}

// Convert a float image to a canvas ImageData (8-bit, straight alpha).
function toImageData(img) {
  const { w, h, data } = img;
  const out = new ImageData(w, h);
  const px = out.data;
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    px[i] = Number.isFinite(v) ? Math.round(clamp01(v) * 255) : 0;
  }
  return out;
}

// Bilinear sample with either toroidal wrap or edge clamp.
// u and v are normalized texture coordinates (0..1).
function sampleBilinear(img, u, v, wrap = true) {
  const { w, h, data } = img;
  const fx = u * (w - 1), fy = v * (h - 1);
  let x0 = Math.floor(fx), y0 = Math.floor(fy);
  const tx = fx - x0, ty = fy - y0;
  let x1 = x0 + 1, y1 = y0 + 1;

  if (wrap) {
    x0 = ((x0 % w) + w) % w; x1 = ((x1 % w) + w) % w;
    y0 = ((y0 % h) + h) % h; y1 = ((y1 % h) + h) % h;
  } else {
    x0 = clamp(x0, 0, w - 1); x1 = clamp(x1, 0, w - 1);
    y0 = clamp(y0, 0, h - 1); y1 = clamp(y1, 0, h - 1);
  }

  const i00 = (y0 * w + x0) * 4, i10 = (y0 * w + x1) * 4;
  const i01 = (y1 * w + x0) * 4, i11 = (y1 * w + x1) * 4;
  const out = [0, 0, 0, 0];
  for (let c = 0; c < 4; c++) {
    const a = lerp(data[i00 + c], data[i10 + c], tx);
    const b = lerp(data[i01 + c], data[i11 + c], tx);
    out[c] = lerp(a, b, ty);
  }
  return out;
}

// Gaussian weights for a separable blur. `radius` is in pixels; sigma is
// chosen so the kernel support (2*radius + 1 taps) covers ~4 sigma.
function gaussianKernel(radius) {
  const r = Math.max(0, Math.round(radius));
  const size = r * 2 + 1;
  const sigma = Math.max(0.5, r / 2);
  const kernel = new Float32Array(size);
  let sum = 0;
  const twoSigma2 = 2 * sigma * sigma;
  for (let i = 0; i < size; i++) {
    const d = i - r;
    kernel[i] = Math.exp(-(d * d) / twoSigma2);
    sum += kernel[i];
  }
  if (sum > 0) for (let i = 0; i < size; i++) kernel[i] /= sum;
  return kernel;
}

// One channel of a separable Gaussian blur, applied in place.
// Nearest-edge padding avoids ringing at the borders.
function blurChannel(data, w, h, kernel, channel = 0) {
  const size = kernel.length;
  const half = size >> 1;
  const tmp = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = 0; i < size; i++) {
        let sx = x + i - half;
        if (sx < 0) sx = 0;
        else if (sx >= w) sx = w - 1;
        acc += data[(row + sx) * 4 + channel] * kernel[i];
      }
      tmp[row + x] = acc;
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = 0; i < size; i++) {
        let sy = y + i - half;
        if (sy < 0) sy = 0;
        else if (sy >= h) sy = h - 1;
        acc += tmp[sy * w + x] * kernel[i];
      }
      data[(y * w + x) * 4 + channel] = acc;
    }
  }
}

function blurImage(img, radius, channels) {
  const out = cloneImage(img);
  const r = Math.max(0, radius);
  if (r < 0.5 || channels.length === 0) return out;
  const kernel = gaussianKernel(r);
  for (const c of channels) blurChannel(out.data, out.w, out.h, kernel, c);
  return out;
}

function parseColor(value) {
  if (Array.isArray(value)) return [value[0] || 0, value[1] || 0, value[2] || 0];
  let s = String(value ?? '').trim().replace(/^#/, '');
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  if (s.length !== 6) return [1, 1, 1];
  const n = parseInt(s, 16);
  if (Number.isNaN(n)) return [1, 1, 1];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function toHex(rgb) {
  const parts = rgb.map((c) => {
    const v = Math.round(clamp01(c) * 255);
    return v.toString(16).padStart(2, '0');
  });
  return '#' + parts.join('');
}

// ---------------------------------------------------------------------------
// Param and socket descriptors
// ---------------------------------------------------------------------------

const slider = (key, label, min, max, step, defaultValue, help) =>
  ({ key, label, type: 'slider', min, max, step, default: defaultValue, help });

const color = (key, label, defaultValue, help) =>
  ({ key, label, type: 'color', default: defaultValue, help });

const toggle = (key, label, defaultValue, help) =>
  ({ key, label, type: 'toggle', default: defaultValue, help });

const selectParam = (key, label, options, defaultValue, help) =>
  ({ key, label, type: 'select', options, default: defaultValue, help });

const imageIn = (key, label, defaultValue, help) =>
  ({ key, label, type: 'image', default: defaultValue, help });

const floatIn = (key, label, defaultValue, help) =>
  ({ key, label, type: 'float', default: defaultValue, help });

const imageOut = (key, label, help) => ({ key, label, type: 'image', help });
const floatOut = (key, label, help) => ({ key, label, type: 'float', help });

const NOISE_TYPES = [
  { value: 'perlin', label: 'Perlin' },
  { value: 'simplex', label: 'Simplex' },
];

const CHANNEL_MODES = [
  { value: 'rgb', label: 'RGB + alpha' },
  { value: 'luma', label: 'Luminance only' },
];

// ---------------------------------------------------------------------------
// Node definitions
// ---------------------------------------------------------------------------

const NODE_DEFS = [
  {
    id: 'noise',
    label: 'Noise',
    category: 'generator',
    icon: '◌',
    description:
      'Perlin or Simplex noise with fractal octaves. Coordinates are normalized, so the pattern is resolution-independent: the thumbnail and the export show the same field.',
    inputs: [],
    outputs: [imageOut('image', 'Noise')],
    params: [
      selectParam('noiseType', 'Noise type', NOISE_TYPES, 'perlin',
        'Perlin has grid-aligned structure; Simplex has fewer artifacts at high octaves.'),
      slider('scale', 'Scale', 0.5, 32, 0.1, 6, 'Noise cycles across the image. Higher = finer detail.'),
      slider('octaves', 'Octaves', 1, 8, 1, 4, 'Number of fractal layers summed together.'),
      slider('persistence', 'Persistence', 0, 1, 0.01, 0.55, 'Amplitude multiplier per octave.'),
      slider('lacunarity', 'Lacunarity', 1, 4, 0.05, 2, 'Frequency multiplier per octave.'),
      slider('contrast', 'Contrast', 0.1, 3, 0.05, 1, 'Scales the raw noise around 0.5 before clamping.'),
      slider('offsetX', 'Offset X', -4, 4, 0.01, 0, 'Pan the noise field horizontally.'),
      slider('offsetY', 'Offset Y', -4, 4, 0.01, 0, 'Pan the noise field vertically.'),
      selectParam('mode', 'Channels', [
        { value: 'grayscale', label: 'Grayscale' },
        { value: 'rgb', label: 'RGB (independent fields)' },
      ], 'grayscale', 'RGB generates three offset noise fields for colorful textures.'),
      toggle('invert', 'Invert', false, 'Flip dark and light.'),
      slider('seed', 'Seed', 0, 10000, 1, 7, 'Re-seeds the permutation table.'),
    ],
    compute(_inputs, p, ctx) {
      const { w, h } = ctx;
      const aspect = h > 0 ? w / h : 1;
      const noiseFn = p.noiseType === 'simplex' ? simplex2 : perlin2;
      const out = new Float32Array(w * h * 4);
      const permR = buildPermutation(p.seed);
      const permG = p.mode === 'rgb' ? buildPermutation(p.seed + 12345) : null;
      const permB = p.mode === 'rgb' ? buildPermutation(p.seed + 54321) : null;

      for (let y = 0; y < h; y++) {
        const v = h > 1 ? y / (h - 1) : 0.5;
        const ny = (v - p.offsetY) * p.scale;
        for (let x = 0; x < w; x++) {
          const u = w > 1 ? x / (w - 1) : 0.5;
          const nx = (u - p.offsetX) * p.scale * aspect;
          let r = fbm(noiseFn, permR, nx, ny, p.octaves, p.persistence, p.lacunarity);
          let g = r, b = r;
          if (permG) {
            g = fbm(noiseFn, permG, nx + 3.7, ny - 2.1, p.octaves, p.persistence, p.lacunarity);
            b = fbm(noiseFn, permB, nx - 1.4, ny + 5.2, p.octaves, p.persistence, p.lacunarity);
          }
          r = clamp01(0.5 + r * 0.65 * p.contrast);
          g = clamp01(0.5 + g * 0.65 * p.contrast);
          b = clamp01(0.5 + b * 0.65 * p.contrast);
          if (p.invert) { r = 1 - r; g = 1 - g; b = 1 - b; }
          const i = (y * w + x) * 4;
          out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = 1;
        }
      }
      return { image: { w, h, data: out } };
    },
  },

  {
    id: 'gradient',
    label: 'Gradient',
    category: 'generator',
    icon: '▤',
    description:
      'Linear, radial, or angular color ramp. The ease exponent bends the ramp without changing its endpoints.',
    inputs: [],
    outputs: [imageOut('image', 'Color')],
    params: [
      selectParam('type', 'Type', [
        { value: 'linear', label: 'Linear' },
        { value: 'radial', label: 'Radial' },
        { value: 'angular', label: 'Angular' },
      ], 'linear', 'Angular ramps sweep around the center point.'),
      color('colorA', 'Color A', '#2b6b9c', 'Ramp start (t = 0).'),
      color('colorB', 'Color B', '#ff7b3a', 'Ramp end (t = 1).'),
      slider('angle', 'Angle', 0, 360, 1, 45, 'Direction of the ramp in degrees.'),
      slider('cx', 'Center X', -0.5, 1.5, 0.01, 0.5, 'Center of radial/angular ramps.'),
      slider('cy', 'Center Y', -0.5, 1.5, 0.01, 0.5, 'Center of radial/angular ramps.'),
      slider('radius', 'Radius', 0.05, 2, 0.01, 0.75, 'Radial ramp extent (t = 1 at this distance).'),
      slider('ease', 'Ease', 0.25, 4, 0.05, 1, 'Exponent applied to t. > 1 delays Color B.'),
      slider('repeat', 'Repeat', 1, 8, 1, 1, 'Tiles the ramp this many times.'),
    ],
    compute(_inputs, p, ctx) {
      const { w, h } = ctx;
      const aspect = h > 0 ? w / h : 1;
      const [ra, ga, ba] = parseColor(p.colorA);
      const [rb, gb, bb] = parseColor(p.colorB);
      const rad = p.angle * Math.PI / 180;
      const dirX = Math.cos(rad), dirY = Math.sin(rad);
      const denom = Math.abs(dirX) + Math.abs(dirY) || 1;
      const out = new Float32Array(w * h * 4);

      for (let y = 0; y < h; y++) {
        const v = h > 1 ? y / (h - 1) : 0.5;
        for (let x = 0; x < w; x++) {
          const u = w > 1 ? x / (w - 1) : 0.5;
          let t;
          if (p.type === 'linear') {
            const proj = (u - 0.5) * dirX + (v - 0.5) * dirY;
            t = clamp01(0.5 + proj / denom);
          } else if (p.type === 'radial') {
            const dx = (u - p.cx) * aspect, dy = v - p.cy;
            t = clamp01(Math.hypot(dx, dy) / Math.max(1e-6, p.radius));
          } else {
            const dx = (u - p.cx) * aspect, dy = v - p.cy;
            t = wrap01((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI) - p.angle / 360);
          }
          if (p.repeat > 1) t = wrap01(t * p.repeat);
          if (p.ease !== 1) t = Math.pow(t, 1 / Math.max(1e-6, p.ease));
          const i = (y * w + x) * 4;
          out[i] = lerp(ra, rb, t);
          out[i + 1] = lerp(ga, gb, t);
          out[i + 2] = lerp(ba, bb, t);
          out[i + 3] = 1;
        }
      }
      return { image: { w, h, data: out } };
    },
  },

  {
    id: 'shapes',
    label: 'Shapes',
    category: 'generator',
    icon: '◍',
    description:
      'Parametric shapes and patterns. Distances are aspect-corrected, so circles stay round at any resolution. Softness smooths edges with a smoothstep instead of aliasing them.',
    inputs: [floatIn('mask', 'Mask', 1, 'Multiplies the result. Unconnected = fully visible.')],
    outputs: [imageOut('image', 'Shapes'), floatOut('mask', 'Coverage')],
    params: [
      selectParam('mode', 'Mode', [
        { value: 'circle', label: 'Circle' },
        { value: 'ring', label: 'Ring' },
        { value: 'dome', label: 'Dome (shaded)' },
        { value: 'grid', label: 'Grid' },
        { value: 'checker', label: 'Checker' },
        { value: 'stripes', label: 'Stripes' },
      ], 'circle', 'Dome shades like a hemisphere with a specular highlight.'),
      color('color', 'Color', '#4bd0a0', 'Shape color.'),
      slider('cx', 'Center X', -0.5, 1.5, 0.01, 0.5, 'Pattern center.'),
      slider('cy', 'Center Y', -0.5, 1.5, 0.01, 0.5, 'Pattern center.'),
      slider('size', 'Size', 0.01, 1.5, 0.01, 0.32, 'Circle/ring radius, dome radius.'),
      slider('spacing', 'Spacing', 0.01, 1, 0.005, 0.1, 'Cell width for grid, checker, stripes.'),
      slider('lineWidth', 'Line width', 0.001, 0.5, 0.001, 0.012, 'Stroke width for ring, grid, stripes.'),
      slider('rotation', 'Rotation', 0, 360, 1, 0, 'Pattern rotation in degrees.'),
      slider('softness', 'Softness', 0, 1, 0.01, 0.02, 'Edge feather width, relative to size/spacing.'),
      toggle('invert', 'Invert', false, 'Swap shape and background.'),
      toggle('useAlpha', 'Transparent background', false, 'Background becomes fully transparent instead of black.'),
    ],
    compute(inputs, p, ctx) {
      const { w, h } = ctx;
      const aspect = h > 0 ? w / h : 1;
      const [cr, cg, cb] = parseColor(p.color);
      const maskScalar = isFloat(inputs.mask) ? inputs.mask : 1;
      const maskImage = isImage(inputs.mask) ? inputs.mask : null;
      const rad = p.rotation * Math.PI / 180;
      const cos = Math.cos(rad), sin = Math.sin(rad);
      const softness = p.softness;
      const out = new Float32Array(w * h * 4);
      // Background is black either way; only the alpha channel differs.
      const br = 0, bg = 0, bb = 0;

      for (let y = 0; y < h; y++) {
        const v = h > 1 ? y / (h - 1) : 0.5;
        const du0 = (v - p.cy);
        for (let x = 0; x < w; x++) {
          const u = w > 1 ? x / (w - 1) : 0.5;
          const du = (u - p.cx) * aspect, dv = du0;
          const rx = du * cos - dv * sin;
          const ry = du * sin + dv * cos;

          let t = 0, shade = 1;
          switch (p.mode) {
            case 'circle': {
              const d = Math.hypot(rx, ry);
              const edge = Math.max(1e-6, softness * Math.max(p.size, 1e-4));
              t = 1 - smoothstep(p.size - edge / 2, p.size + edge / 2, d);
              break;
            }
            case 'ring': {
              const d = Math.hypot(rx, ry);
              const half = p.lineWidth / 2;
              const edge = Math.max(1e-6, softness * Math.max(half, 1e-4));
              t = 1 - smoothstep(half - edge / 2, half + edge / 2, Math.abs(d - p.size));
              break;
            }
            case 'dome': {
              const d = Math.hypot(rx, ry);
              const r = Math.max(1e-6, p.size);
              const q = d / r;
              if (q >= 1) { t = 0; shade = 0; }
              else {
                const z = Math.sqrt(1 - q * q);
                const lx = -0.55, ly = -0.7, lz = 0.65;
                const dot = Math.max(0, (rx / r) * lx + (ry / r) * ly + z * lz);
                shade = clamp01(0.25 + 0.75 * z) * clamp01(0.35 + 0.85 * dot);
                const spec = Math.pow(dot, 24);
                shade = clamp01(shade + spec * 0.9);
                t = 1 - smoothstep(1 - Math.max(1e-6, softness * 0.4), 1, q);
              }
              break;
            }
            case 'grid': {
              const s = Math.max(1e-6, p.spacing);
              const fx = wrap01(rx / s) * s, fy = wrap01(ry / s) * s;
              const d = Math.min(Math.min(fx, s - fx), Math.min(fy, s - fy));
              const half = p.lineWidth / 2;
              const edge = Math.max(1e-6, softness * Math.max(half, 1e-4));
              t = 1 - smoothstep(half - edge / 2, half + edge / 2, d);
              break;
            }
            case 'checker': {
              const s = Math.max(1e-6, p.spacing);
              const fx = wrap01(rx / s), fy = wrap01(ry / s);
              const parity = (Math.floor(rx / s) + Math.floor(ry / s)) & 1;
              const d = Math.min(Math.min(fx, 1 - fx), Math.min(fy, 1 - fy));
              const edge = Math.max(1e-9, softness * 0.5);
              const soft = smoothstep(0, edge, d);
              t = parity ? soft : 1 - soft;
              break;
            }
            case 'stripes': {
              const s = Math.max(1e-6, p.spacing);
              const fx = wrap01(rx / s) * s;
              const d = Math.min(fx, s - fx);
              const half = p.lineWidth / 2;
              const edge = Math.max(1e-6, softness * Math.max(half, 1e-4));
              t = 1 - smoothstep(half - edge / 2, half + edge / 2, d);
              break;
            }
            default: t = 0;
          }

          if (p.invert) t = 1 - t;
          if (t < 0) t = 0; else if (t > 1) t = 1;

          let m = maskScalar;
          if (maskImage) {
            const mi = (Math.min(h - 1, Math.max(0, Math.round(v * (maskImage.h - 1)))) *
              maskImage.w + Math.min(w - 1, Math.max(0, Math.round(u * (maskImage.w - 1)))) ) * 4;
            m *= luminanceOf(maskImage.data[mi], maskImage.data[mi + 1], maskImage.data[mi + 2]);
          }
          t *= clamp01(m);

          const i = (y * w + x) * 4;
          out[i] = lerp(br, cr * shade, t);
          out[i + 1] = lerp(bg, cg * shade, t);
          out[i + 2] = lerp(bb, cb * shade, t);
          out[i + 3] = p.useAlpha ? t : 1;
        }
      }
      return { image: { w, h, data: out }, mask: t_all_coverage(out) };
    },
  },

  {
    id: 'value',
    label: 'Value',
    category: 'generator',
    icon: '⊙',
    description:
      'A single number. Connect it to a float socket to drive a radius, amplitude, or factor - or to an image socket, where it becomes a solid color.',
    inputs: [],
    outputs: [floatOut('value', 'Value')],
    params: [slider('value', 'Value', -2, 2, 0.01, 0.5, 'Any finite number. Image inputs clamp to 0..1.')],
    compute(_inputs, p) {
      return { value: p.value };
    },
  },

  {
    id: 'levels',
    label: 'Levels / Tint',
    category: 'modifier',
    icon: '▧',
    description:
      'Color grading: invert, brightness, contrast, black/white points, gamma, saturation, and a tint multiply. Channels are processed in that order.',
    inputs: [imageIn('image', 'Image', null, 'Source image.')],
    outputs: [imageOut('image', 'Graded')],
    params: [
      toggle('invert', 'Invert', false, 'Negate RGB before grading.'),
      slider('brightness', 'Brightness', -1, 1, 0.01, 0, 'Added to each channel.'),
      slider('contrast', 'Contrast', 0, 4, 0.01, 1, 'Scaled around mid gray.'),
      slider('black', 'Black point', 0, 1, 0.01, 0, 'Values below this become 0.'),
      slider('white', 'White point', 0, 1, 0.01, 1, 'Values above this become 1.'),
      slider('gamma', 'Gamma', 0.1, 4, 0.01, 1, 'Exponent on the ramp. > 1 brightens.'),
      slider('saturation', 'Saturation', 0, 3, 0.01, 1, '0 is grayscale, 2 doubles the color.'),
      color('tint', 'Tint', '#59c8ff', 'Multiplied into the image at the given strength.'),
      slider('tintStrength', 'Tint strength', 0, 1, 0.01, 0, 'Blend between the original and the tinted result.'),
    ],
    compute(inputs, p, ctx) {
      const src = asImage(inputs.image, ctx.w, ctx.h);
      const { w, h } = ctx;
      const out = new Float32Array(w * h * 4);
      const [tr, tg, tb] = parseColor(p.tint);
      const span = Math.max(1e-6, p.white - p.black);
      const invGamma = 1 / Math.max(1e-6, p.gamma);
      const data = src.data;

      for (let i = 0; i < data.length; i += 4) {
        let r = data[i], g = data[i + 1], b = data[i + 2];
        if (p.invert) { r = 1 - r; g = 1 - g; b = 1 - b; }
        r += p.brightness; g += p.brightness; b += p.brightness;
        r = 0.5 + (r - 0.5) * p.contrast;
        g = 0.5 + (g - 0.5) * p.contrast;
        b = 0.5 + (b - 0.5) * p.contrast;
        r = clamp01((r - p.black) / span);
        g = clamp01((g - p.black) / span);
        b = clamp01((b - p.black) / span);
        r = Math.pow(r, invGamma); g = Math.pow(g, invGamma); b = Math.pow(b, invGamma);
        if (p.saturation !== 1) {
          const l = luminanceOf(r, g, b);
          r = lerp(l, r, p.saturation);
          g = lerp(l, g, p.saturation);
          b = lerp(l, b, p.saturation);
        }
        if (p.tintStrength > 0) {
          r = lerp(r, r * tr, p.tintStrength);
          g = lerp(g, g * tg, p.tintStrength);
          b = lerp(b, b * tb, p.tintStrength);
        }
        out[i] = clamp01(r); out[i + 1] = clamp01(g); out[i + 2] = clamp01(b);
        out[i + 3] = clamp01(data[i + 3]);
      }
      return { image: { w, h, data: out } };
    },
  },

  {
    id: 'math',
    label: 'Math / Blend',
    category: 'modifier',
    icon: '±',
    description:
      'Per-channel arithmetic between two images, or between an image and a float. Strength blends the raw result back into input A, which turns any operator into a controllable blend.',
    inputs: [
      imageIn('a', 'A', null, 'Left operand.'),
      imageIn('b', 'B', null, 'Right operand. A float socket also works here.'),
    ],
    outputs: [imageOut('image', 'Result')],
    params: [
      selectParam('op', 'Operator', [
        { value: 'add', label: 'Add' },
        { value: 'subtract', label: 'Subtract' },
        { value: 'multiply', label: 'Multiply' },
        { value: 'divide', label: 'Divide' },
        { value: 'min', label: 'Min' },
        { value: 'max', label: 'Max' },
        { value: 'difference', label: 'Difference' },
        { value: 'screen', label: 'Screen' },
        { value: 'power', label: 'Power' },
        { value: 'mix', label: 'Mix (lerp)' },
      ], 'multiply', 'Divide outputs 0 where B is zero. Power is A^B.'),
      slider('factor', 'Strength', 0, 1, 0.01, 1,
        'For Mix this is the lerp weight; for every other operator it blends the result back into A.'),
      toggle('clamp', 'Clamp to 0..1', true, 'Turn off to keep HDR values for later math.'),
    ],
    compute(inputs, p, ctx) {
      const a = asImage(inputs.a, ctx.w, ctx.h);
      const b = asImage(inputs.b, ctx.w, ctx.h);
      const { w, h } = ctx;
      const out = new Float32Array(w * h * 4);
      const op = MATH_OPS[p.op] || MATH_OPS.multiply;
      const f = p.factor;
      const da = a.data, db = b.data;
      const same = a.w === b.w && a.h === b.h;

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const j = same ? i : (Math.min(b.h - 1, Math.round(v_of(y, h) * (b.h - 1))) * b.w +
            Math.min(b.w - 1, Math.round(v_of(x, w) * (b.w - 1)))) * 4;
          for (let c = 0; c < 4; c++) {
            const av = da[i + c], bv = db[j + c];
            let raw = p.op === 'mix' ? lerp(av, bv, f) : op(av, bv);
            out[i + c] = p.op === 'mix' ? raw : lerp(av, raw, f);
            if (p.clamp) out[i + c] = clamp01(out[i + c]);
          }
        }
      }
      return { image: { w, h, data: out } };
    },
  },

  {
    id: 'wave',
    label: 'Wave Distort',
    category: 'modifier',
    icon: '∿',
    description:
      'Displaces source coordinates with a periodic function and resamples with bilinear interpolation. Radial mode twists the image around a center point.',
    inputs: [imageIn('image', 'Image', null, 'Source to displace.')],
    outputs: [imageOut('image', 'Distorted')],
    params: [
      selectParam('axis', 'Axis', [
        { value: 'horizontal', label: 'Horizontal' },
        { value: 'vertical', label: 'Vertical' },
        { value: 'radial', label: 'Radial (twist)' },
      ], 'vertical', 'Horizontal displaces U, vertical displaces V, radial rotates.'),
      selectParam('shape', 'Wave shape', [
        { value: 'sine', label: 'Sine' },
        { value: 'triangle', label: 'Triangle' },
        { value: 'sawtooth', label: 'Sawtooth' },
      ], 'sine', 'Sawtooth produces hard, stepped distortion.'),
      slider('amplitude', 'Amplitude', 0, 1, 0.001, 0.05, 'Maximum displacement in normalized units.'),
      slider('frequency', 'Frequency', 0.1, 40, 0.1, 4, 'Wave cycles across the image.'),
      slider('phase', 'Phase', 0, 2, 0.01, 0, 'Shifts the wave, in cycles.'),
      slider('cx', 'Center X', -0.5, 1.5, 0.01, 0.5, 'Radial mode pivot.'),
      slider('cy', 'Center Y', -0.5, 1.5, 0.01, 0.5, 'Radial mode pivot.'),
      toggle('wrap', 'Wrap sampling', false, 'Sample with toroidal wrap instead of clamping edges.'),
    ],
    compute(inputs, p, ctx) {
      const src = asImage(inputs.image, ctx.w, ctx.h);
      const { w, h } = ctx;
      const out = new Float32Array(w * h * 4);
      const aspect = h > 0 ? w / h : 1;
      const TWO_PI = 2 * Math.PI;
      const wave = p.shape === 'triangle' ? waveTriangle :
        p.shape === 'sawtooth' ? waveSawtooth : Math.sin;

      for (let y = 0; y < h; y++) {
        const v = h > 1 ? y / (h - 1) : 0.5;
        for (let x = 0; x < w; x++) {
          const u = w > 1 ? x / (w - 1) : 0.5;
          let su = u, sv = v;
          if (p.axis === 'horizontal') {
            su = u + p.amplitude * wave(TWO_PI * (v * p.frequency + p.phase));
          } else if (p.axis === 'vertical') {
            sv = v + p.amplitude * wave(TWO_PI * (u * p.frequency + p.phase));
          } else {
            const du = (u - p.cx) * aspect, dv = v - p.cy;
            const r = Math.hypot(du, dv);
            const theta = Math.atan2(dv, du) + p.amplitude * Math.sin(r * p.frequency * TWO_PI + p.phase * TWO_PI);
            su = p.cx + (r * Math.cos(theta)) / aspect;
            sv = p.cy + r * Math.sin(theta);
          }
          const s = sampleBilinear(src, su, sv, p.wrap);
          const i = (y * w + x) * 4;
          out[i] = s[0]; out[i + 1] = s[1]; out[i + 2] = s[2]; out[i + 3] = s[3];
        }
      }
      return { image: { w, h, data: out } };
    },
  },

  {
    id: 'blur',
    label: 'Blur',
    category: 'modifier',
    icon: '◉',
    description:
      'Separable Gaussian blur. Radius is specified in pixels at the 512 reference resolution and scaled with the render size, so the thumbnail and the export look the same.',
    inputs: [
      imageIn('image', 'Image', null, 'Source image.'),
      floatIn('radius', 'Radius', null, 'Overrides the radius slider when connected.'),
    ],
    outputs: [imageOut('image', 'Blurred')],
    params: [
      slider('radius', 'Radius', 0, 64, 0.1, 4, 'Gaussian radius in reference pixels.'),
      slider('iterations', 'Iterations', 1, 4, 1, 1, 'Repeated passes widen the blur cheaply.'),
      selectParam('channels', 'Channels', CHANNEL_MODES, 'rgb', 'Luminance mode blurs the gray value while keeping hue.'),
    ],
    compute(inputs, p, ctx) {
      const src = asImage(inputs.image, ctx.w, ctx.h);
      const scale = ctx.w / REF_RESOLUTION;
      let radius = isFloat(inputs.radius) ? inputs.radius : p.radius;
      radius = Math.max(0, radius) * scale;
      if (radius < 0.5) return { image: src };

      if (p.channels === 'luma') {
        const { w, h } = ctx;
        const gray = createImage(w, h);
        const data = src.data;
        for (let i = 0; i < data.length; i += 4) {
          const l = luminanceOf(data[i], data[i + 1], data[i + 2]);
          gray.data[i] = gray.data[i + 1] = gray.data[i + 2] = l;
          gray.data[i + 3] = data[i + 3];
        }
        for (let k = 0; k < Math.max(1, Math.round(p.iterations)); k++) {
          for (const c of [0, 1, 2]) blurChannel(gray.data, w, h, gaussianKernel(radius), c);
        }
        return { image: gray };
      }

      let current = src;
      for (let k = 0; k < Math.max(1, Math.round(p.iterations)); k++) {
        const next = cloneImage(current);
        for (const c of [0, 1, 2, 3]) blurChannel(next.data, next.w, next.h, gaussianKernel(radius), c);
        current = next;
      }
      return { image: current };
    },
  },

  {
    id: 'sharpen',
    label: 'Sharpen',
    category: 'modifier',
    icon: '◈',
    description:
      'Unsharp mask: original + strength * (original - blurred). Radius sets the width of the edge ring; keep strength below 1 to avoid halos.',
    inputs: [
      imageIn('image', 'Image', null, 'Source image.'),
      floatIn('strength', 'Strength', null, 'Overrides the strength slider when connected.'),
    ],
    outputs: [imageOut('image', 'Sharpened')],
    params: [
      slider('radius', 'Radius', 0.5, 32, 0.1, 2, 'Blur radius used to derive the edges.'),
      slider('strength', 'Strength', 0, 3, 0.01, 0.7, 'Amount of the edge signal added back in.'),
      slider('threshold', 'Threshold', 0, 1, 0.01, 0, 'Ignore edge deltas below this magnitude.'),
    ],
    compute(inputs, p, ctx) {
      const src = asImage(inputs.image, ctx.w, ctx.h);
      const { w, h } = ctx;
      const scale = ctx.w / REF_RESOLUTION;
      // Scale the radius with the render size, but never below one tap: a
      // sub-pixel ring is all an unsharp mask needs to still do something.
      const radius = Math.max(0.5, p.radius * scale);
      const strength = isFloat(inputs.strength) ? inputs.strength : p.strength;
      const blurred = blurImage(src, radius, [0, 1, 2, 3]);
      const out = new Float32Array(w * h * 4);
      const s = src.data, b = blurred.data, t = p.threshold;

      for (let i = 0; i < s.length; i += 4) {
        for (let c = 0; c < 4; c++) {
          const d = s[i + c] - b[i + c];
          const v = Math.abs(d) < t ? s[i + c] : s[i + c] + d * strength;
          out[i + c] = clamp01(v);
        }
      }
      return { image: { w, h, data: out } };
    },
  },

  {
    id: 'output',
    label: 'Output',
    category: 'output',
    icon: '▶',
    description:
      'Terminal node. The live viewport and Export PNG render the image arriving at this node. Only one output is used at a time - the first one in the graph, unless you set a preview node in the inspector.',
    inputs: [imageIn('image', 'Image', null, 'Image to display and export.')],
    outputs: [],
    params: [],
    compute(inputs, _p, ctx) {
      const img = isImage(inputs.image) ? inputs.image : createImage(ctx.w, ctx.h, 0, 0, 0, 0);
      return { image: img };
    },
  },
];

// ---------------------------------------------------------------------------
// Internal helpers shared by node kernels
// ---------------------------------------------------------------------------

function v_of(i, n) {
  return n > 1 ? i / (n - 1) : 0.5;
}

function asImage(value, w, h) {
  if (isImage(value)) return value;
  if (isFloat(value)) return createImage(w, h, clamp01(value), clamp01(value), clamp01(value), 1);
  return createImage(w, h, 0, 0, 0, 1);
}

const MATH_OPS = {
  add: (x, y) => x + y,
  subtract: (x, y) => x - y,
  multiply: (x, y) => x * y,
  divide: (x, y) => (Math.abs(y) < 1e-9 ? 0 : x / y),
  min: Math.min,
  max: Math.max,
  difference: (x, y) => Math.abs(x - y),
  screen: (x, y) => 1 - (1 - x) * (1 - y),
  power: (x, y) => (x <= 0 ? 0 : Math.pow(x, y)),
  mix: (x, y) => y,
};

function waveTriangle(x) {
  const t = wrap01(x / TWO_PI);
  return 1 - 4 * Math.abs(t - 0.5);
}

function waveSawtooth(x) {
  return 2 * wrap01(x / TWO_PI) - 1;
}

const TWO_PI = 2 * Math.PI;

// Coverage of the shapes node: mean alpha, which is the fraction of the
// canvas covered by the drawn shape.
function t_all_coverage(data) {
  let sum = 0;
  for (let i = 3; i < data.length; i += 4) sum += data[i];
  return data.length ? sum / (data.length / 4) : 0;
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

const CATEGORY_META = {
  generator: { label: 'Generators', color: '#3fb9a0', order: 1 },
  modifier: { label: 'Modifiers', color: '#e8a45a', order: 2 },
  output: { label: 'Output', color: '#a78bfa', order: 3 },
};

// The subset of each node's parameters shown as live controls inside the
// node card. Everything else lives in the inspector, which keeps cards small
// enough for a whole graph to fit on screen.
const PRIMARY_PARAMS = {
  noise: ['scale', 'octaves', 'seed'],
  gradient: ['type', 'colorA', 'colorB'],
  shapes: ['mode', 'color', 'size'],
  value: ['value'],
  levels: ['black', 'white', 'tint'],
  math: ['op', 'factor'],
  wave: ['axis', 'amplitude', 'frequency'],
  blur: ['radius', 'iterations'],
  sharpen: ['radius', 'strength'],
  output: [],
};

const NODE_TYPES = NODE_DEFS.map((def) => {
  const primary = new Set(PRIMARY_PARAMS[def.id] || []);
  return {
    ...def,
    categoryMeta: CATEGORY_META[def.category] || CATEGORY_META.generator,
    params: (def.params || []).map((p) => ({ ...p, primary: primary.has(p.key) })),
  };
});

const REGISTRY = new Map(NODE_TYPES.map((def) => [def.id, def]));

function getNodeType(id) {
  return REGISTRY.get(id);
}

function listNodeTypes() {
  return NODE_TYPES.slice().sort((a, b) =>
    (a.categoryMeta.order - b.categoryMeta.order) || a.label.localeCompare(b.label));
}

function paramByKey(def, key) {
  return (def.params || []).find((p) => p.key === key);
}

// Build the initial parameter object for a node type.
function defaultParams(def) {
  const out = {};
  for (const p of def.params || []) out[p.key] = p.default;
  return out;
}

// Clamp and sanitize parameters coming from JSON or UI input. Unknown keys
// are dropped, so an old file never injects junk into a node.
function sanitizeParams(def, raw) {
  const out = defaultParams(def);
  if (!raw || typeof raw !== 'object') return out;
  for (const p of def.params || []) {
    if (!(p.key in raw)) continue;
    const v = raw[p.key];
    if (p.type === 'slider') {
      const n = Number(v);
      out[p.key] = Number.isFinite(n) ? clamp(n, p.min, p.max) : p.default;
    } else if (p.type === 'toggle') {
      out[p.key] = v === true || v === 'true';
    } else if (p.type === 'color') {
      out[p.key] = toHex(parseColor(v));
    } else if (p.type === 'select') {
      const values = p.options.map((o) => o.value);
      out[p.key] = values.includes(v) ? v : p.default;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Presets
// ---------------------------------------------------------------------------
// A preset is a list of named nodes plus edges that reference those names.
// The app assigns real ids on load, so presets never collide with an
// existing graph.

const PRESETS = [
  {
    id: 'default',
    label: 'Demo - Tidal Gradient',
    description: 'Gradient textured with Perlin noise, warped by a vertical sine wave, then tinted.',
    nodes: [
      { key: 'g', type: 'gradient', x: 0, y: 0, params: { type: 'radial', colorA: '#4f9ed6', colorB: '#123053', radius: 1.15, ease: 1 } },
      { key: 'n', type: 'noise', x: 0, y: 300, params: { noiseType: 'perlin', scale: 7, octaves: 5, persistence: 0.58, contrast: 1.1, seed: 7 } },
      { key: 'm', type: 'math', x: 262, y: 150, params: { op: 'mix', factor: 0.42 } },
      { key: 'w', type: 'wave', x: 524, y: 150, params: { axis: 'vertical', shape: 'sine', amplitude: 0.055, frequency: 4.5 } },
      { key: 'l', type: 'levels', x: 786, y: 150, params: { black: 0.02, gamma: 1.1, tint: '#59c8ff', tintStrength: 0.32, saturation: 1.2 } },
      { key: 'o', type: 'output', x: 1048, y: 150 },
    ],
    edges: [
      { from: 'g', fromKey: 'image', to: 'm', toKey: 'a' },
      { from: 'n', fromKey: 'image', to: 'm', toKey: 'b' },
      { from: 'm', fromKey: 'image', to: 'w', toKey: 'image' },
      { from: 'w', fromKey: 'image', to: 'l', toKey: 'image' },
      { from: 'l', fromKey: 'image', to: 'o', toKey: 'image' },
    ],
  },
  {
    id: 'checker-warp',
    label: 'Checker Warp',
    description: 'Soft checker pattern twisted radially, blurred, then sharpened back up.',
    nodes: [
      { key: 's', type: 'shapes', x: 0, y: 0, params: { mode: 'checker', spacing: 0.06, softness: 0.4, color: '#e9eef7', useAlpha: false } },
      { key: 'w', type: 'wave', x: 262, y: 0, params: { axis: 'radial', amplitude: 0.22, frequency: 2.4, cx: 0.5, cy: 0.5 } },
      { key: 'b', type: 'blur', x: 524, y: 0, params: { radius: 3.5 } },
      { key: 'sh', type: 'sharpen', x: 786, y: 0, params: { radius: 2, strength: 0.9 } },
      { key: 'l', type: 'levels', x: 1048, y: 0, params: { tint: '#ff8c5a', tintStrength: 0.55, contrast: 1.25 } },
      { key: 'o', type: 'output', x: 1310, y: 0 },
    ],
    edges: [
      { from: 's', fromKey: 'image', to: 'w', toKey: 'image' },
      { from: 'w', fromKey: 'image', to: 'b', toKey: 'image' },
      { from: 'b', fromKey: 'image', to: 'sh', toKey: 'image' },
      { from: 'sh', fromKey: 'image', to: 'l', toKey: 'image' },
      { from: 'l', fromKey: 'image', to: 'o', toKey: 'image' },
    ],
  },
  {
    id: 'terrain',
    label: 'Terrain Bands',
    description: 'High-octave noise pushed into hard contour bands and tinted like a heightmap.',
    nodes: [
      { key: 'n', type: 'noise', x: 0, y: 0, params: { noiseType: 'simplex', scale: 4, octaves: 8, persistence: 0.62, lacunarity: 2.1, contrast: 1.8, seed: 91 } },
      { key: 'b', type: 'blur', x: 262, y: 0, params: { radius: 1.2 } },
      { key: 'l', type: 'levels', x: 524, y: 0, params: { black: 0.35, white: 0.72, contrast: 2.6, tint: '#3fb9a0', tintStrength: 0.7, saturation: 1.6 } },
      { key: 'o', type: 'output', x: 786, y: 0 },
    ],
    edges: [
      { from: 'n', fromKey: 'image', to: 'b', toKey: 'image' },
      { from: 'b', fromKey: 'image', to: 'l', toKey: 'image' },
      { from: 'l', fromKey: 'image', to: 'o', toKey: 'image' },
    ],
  },
  {
    id: 'orb',
    label: 'Dome Orb',
    description: 'A shaded dome over a radial gradient, screened with a grid, and blurred for glow.',
    nodes: [
      { key: 'g', type: 'gradient', x: 0, y: 0, params: { type: 'radial', colorA: '#1b2f4d', colorB: '#05070f', radius: 1 } },
      { key: 's', type: 'shapes', x: 0, y: 300, params: { mode: 'dome', size: 0.34, color: '#ffd28a', useAlpha: true } },
      { key: 'gr', type: 'shapes', x: 0, y: 600, params: { mode: 'grid', spacing: 0.05, lineWidth: 0.004, softness: 0.5, color: '#63b3ff' } },
      { key: 'm1', type: 'math', x: 262, y: 150, params: { op: 'screen', factor: 0.5 } },
      { key: 'm2', type: 'math', x: 524, y: 150, params: { op: 'add', factor: 0.75 } },
      { key: 'b', type: 'blur', x: 786, y: 150, params: { radius: 2.5 } },
      { key: 'o', type: 'output', x: 1048, y: 150 },
    ],
    edges: [
      { from: 'g', fromKey: 'image', to: 'm1', toKey: 'a' },
      { from: 's', fromKey: 'image', to: 'm1', toKey: 'b' },
      { from: 'm1', fromKey: 'image', to: 'm2', toKey: 'a' },
      { from: 'gr', fromKey: 'image', to: 'm2', toKey: 'b' },
      { from: 'm2', fromKey: 'image', to: 'b', toKey: 'image' },
      { from: 'b', fromKey: 'image', to: 'o', toKey: 'image' },
    ],
  },
];

function getPreset(id) {
  return PRESETS.find((p) => p.id === id) || PRESETS[0];
}

  global.NF = global.NF || {};
  global.NF.nodes = {
    REF_RESOLUTION,
    clamp, clamp01, lerp, smoothstep, wrap01,
    mulberry32, buildPermutation, perlin2, simplex2,
    createImage, cloneImage, isImage, isFloat,
    LUMINANCE, luminanceOf, imageToFloat, toImageData,
    sampleBilinear, gaussianKernel, blurChannel, blurImage,
    parseColor, toHex,
    CATEGORY_META, NODE_TYPES, getNodeType, listNodeTypes, paramByKey,
    defaultParams, sanitizeParams,
    PRESETS, getPreset,
  };
})(window);
