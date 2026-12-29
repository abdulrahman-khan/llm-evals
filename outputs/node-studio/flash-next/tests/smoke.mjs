/* smoke.mjs - runs the browser modules in Node and checks the real numbers. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['util.js', 'imaging.js', 'nodes.js', 'engine.js', 'canvas.js', 'app.js'];
const RUNNABLE = ['util.js', 'imaging.js', 'nodes.js', 'engine.js'];

let pass = 0;
const failures = [];

function ok(name, cond, detail) {
  if (cond) { pass++; }
  else { failures.push(name + (detail ? ' -> ' + detail : '')); }
}

function near(a, b, eps) { return Math.abs(a - b) <= eps; }

/* every file must at least parse */
for (const f of FILES) {
  const src = readFileSync(join(root, f), 'utf8');
  try { new vm.Script(src, { filename: f }); ok('parses ' + f, true); }
  catch (e) { ok('parses ' + f, false, e.message); }
}
for (const f of RUNNABLE) vm.runInThisContext(readFileSync(join(root, f), 'utf8'), { filename: f });

const S = globalThis.Studio;
if (!S) { console.error('Studio namespace missing'); process.exit(1); }
const { util, Imaging, Nodes, Engine } = S;
const T = util.Texture;

/* ------------------------------------------------------------- utilities -- */
ok('hexToRgb01 parses short hex', util.hexToRgb01('#0ff')[0] === 0 && util.hexToRgb01('#0ff')[1] === 1);
ok('hex round trip', util.rgb01ToHex(0.255, 0.5, 1) === '#4180ff', util.rgb01ToHex(0.255, 0.5, 1));
ok('hsv round trip', (() => { const c = util.hsvToRgb01(0.3, 0.6, 0.9); const h = util.rgb01ToHsv01(c[0], c[1], c[2]); return near(h[0], 0.3, 1e-6) && near(h[1], 0.6, 1e-6); })());
ok('srgb round trip', near(util.linearToSrgb(util.srgbToLinear(0.42)), 0.42, 1e-6));
ok('smoothstep ends', util.smoothstep(0, 1, 0) === 0 && util.smoothstep(0, 1, 1) === 1 && util.smoothstep(0, 1, 0.5) === 0.5);
ok('frac is positive for negatives', near(util.frac(-1.25), 0.75, 1e-9));
ok('stableJson ignores key order', Engine.stableJson({ a: 1, b: 2 }) === Engine.stableJson({ b: 2, a: 1 }));

/* ----------------------------------------------------------------- noise -- */
const perlin = Imaging.makeNoise2D('perlin', 5);
const simplex = Imaging.makeNoise2D('simplex', 5);
let pMin = 1e9, pMax = -1e9, sMin = 1e9, sMax = -1e9, samples = 0;
for (let y = 0; y < 120; y++) {
  for (let x = 0; x < 120; x++) {
    const px = x * 0.073, py = y * 0.073;
    const p = perlin(px, py), s = simplex(px, py);
    pMin = Math.min(pMin, p); pMax = Math.max(pMax, p);
    sMin = Math.min(sMin, s); sMax = Math.max(sMax, s);
    samples++;
  }
}
ok('perlin within [-1,1]', pMin >= -1.0001 && pMax <= 1.0001, pMin + '..' + pMax);
ok('perlin uses its range', pMin < -0.4 && pMax > 0.4, pMin + '..' + pMax);
ok('simplex within [-1,1]', sMin >= -1.0001 && sMax <= 1.0001, sMin + '..' + sMax);
ok('simplex uses its range', sMin < -0.4 && sMax > 0.4, sMin + '..' + sMax);
ok('noise is deterministic', perlin(1.234, 5.678) === Imaging.makeNoise2D('perlin', 5)(1.234, 5.678));
ok('seed changes the field', Math.abs(perlin(3.1, 7.7) - Imaging.makeNoise2D('perlin', 6)(3.1, 7.7)) > 1e-6);
ok('noise is continuous', Math.abs(perlin(2.5, 2.5) - perlin(2.51, 2.5)) < 0.05);

/* ------------------------------------------------------------ generators -- */
function gen(opts, w = 128, h = 96, extra = {}) {
  const t = new T(w, h);
  Imaging.genNoise(t, Object.assign({ kind: 'perlin', seed: 3, scale: 4, octaves: 4, persistence: 0.5, lacunarity: 2, ridged: false, invert: false, offsetX: 0, offsetY: 0, aspect: w / h }, opts));
  return Object.assign(t, extra);
}
const nrm = gen({}).stats();
ok('noise grey has contrast', nrm.max[0] - nrm.min[0] > 0.6, JSON.stringify([nrm.min[0], nrm.max[0]]));
ok('noise mean is mid-ish', nrm.mean[0] > 0.2 && nrm.mean[0] < 0.8, String(nrm.mean[0]));
ok('noise alpha is opaque', nrm.min[3] === 1 && nrm.max[3] === 1);
const inv = gen({ invert: true }).stats();
ok('invert mirrors the mean', Math.abs(nrm.mean[0] + inv.mean[0] - 1) < 0.02, nrm.mean[0] + ' + ' + inv.mean[0]);
const sameSeed = gen({ seed: 12 }).stats(), diffSeed = gen({ seed: 13 }).stats();
ok('seed changes output statistics', Math.abs(sameSeed.mean[0] - diffSeed.mean[0]) > 1e-4 || sameSeed.max[0] !== diffSeed.max[0]);
const rid = gen({ ridged: true }).stats();
ok('ridged noise is valid range', rid.min[0] >= 0 && rid.max[0] <= 1);

const simplexTex = (() => { const t = new T(96, 96); Imaging.genNoise(t, { kind: 'simplex', seed: 9, scale: 6, octaves: 5, persistence: 0.5, lacunarity: 2, aspect: 1 }); return t.stats(); })();
ok('simplex texture has contrast', simplexTex.max[0] - simplexTex.min[0] > 0.5);

for (const mode of ['f1', 'f2f1', 'edges', 'color']) {
  const t = new T(110, 110);
  Imaging.genVoronoi(t, { seed: 4, cells: 7, jitter: 1, mode, smoothing: 0.5, lineWidth: 0.05, aspect: 1 });
  const st = t.stats();
  ok('voronoi ' + mode + ' produces data', isFinite(st.mean[0]) && st.max[0] > st.min[0], JSON.stringify([st.min[0], st.max[0]]));
}
const vj0 = new T(64, 64); Imaging.genVoronoi(vj0, { seed: 2, cells: 4, jitter: 0, mode: 'f1', smoothing: 0, lineWidth: 0.05, aspect: 1 });
const vj1 = new T(64, 64); Imaging.genVoronoi(vj1, { seed: 2, cells: 4, jitter: 1, mode: 'f1', smoothing: 0, lineWidth: 0.05, aspect: 1 });
ok('voronoi jitter moves feature points', !near(vj0.stats().mean[0], vj1.stats().mean[0], 1e-4));

const stops = [{ pos: 0, color: '#ff0000' }, { pos: 0.5, color: '#00ff00' }, { pos: 1, color: '#0000ff' }];
const grad = new T(121, 21);
Imaging.genGradient(grad, { mode: 'linear', angle: 0, offset: 0, repeat: 1, mirror: false, stops, aspect: 121 / 21 });
const list = Imaging.prepareStops(stops);
const rampA = Imaging.sampleRamp(list, 0).slice();
const rampC = Imaging.sampleRamp(list, 1).slice();
ok('ramp starts at stop A', near(rampA[0], 1, 1e-6) && near(rampA[1], 0, 1e-6), JSON.stringify(rampA));
ok('ramp ends at stop C', near(rampC[2], 1, 1e-6) && near(rampC[0], 0, 1e-6), JSON.stringify(rampC));
const gLeft = [grad.data[0], grad.data[1], grad.data[2]];
const gRight = [grad.data[120 * 4], grad.data[120 * 4 + 1], grad.data[120 * 4 + 2]];
ok('gradient starts at stop A', near(gLeft[0], 1, 0.02) && near(gLeft[1], 0, 0.12), JSON.stringify(gLeft));
ok('gradient ends at stop C', near(gRight[2], 1, 0.02) && near(gRight[0], 0, 0.12), JSON.stringify(gRight));
const gQuarterR = grad.data[(30 * 4)]; // t ~ 0.25, between stop A and stop B
const gQuarterG = grad.data[(30 * 4) + 1];
ok('gradient ramps between stops', gQuarterR > 0.2 && gQuarterR < 1 && gQuarterG > 0.2 && gQuarterG < 1, gQuarterR + '/' + gQuarterG);
ok('gradient at stop B is pure green', near(grad.data[60 * 4 + 1], 1, 0.02) && near(grad.data[60 * 4], 0, 0.02));

const radial = new T(64, 64);
Imaging.genGradient(radial, { mode: 'radial', angle: 0, offset: 0, repeat: 1, mirror: false, stops: [{ pos: 0, color: '#ffffff' }, { pos: 0.5, color: '#808080' }, { pos: 1, color: '#000000' }], aspect: 1 });
const centreIdx = ((32 * 64) + 32) * 4;
const cornerIdx = 0;
ok('radial gradient is brightest at centre', radial.data[centreIdx] > radial.data[cornerIdx], radial.data[centreIdx] + ' vs ' + radial.data[cornerIdx]);

const driven = new T(64, 64);
const rampSrc = new T(64, 64); Imaging.genSolid(rampSrc, [0, 0, 0, 1]);
Imaging.genGradient(driven, { mode: 'linear', angle: 0, offset: 0, repeat: 1, mirror: false, stops, aspect: 1, src: rampSrc });
ok('ramp driven by input value', near(driven.data[0], 1, 0.02), String(driven.data[0])); // black input -> stop A (red)

const mirrored = Imaging.applyRepeat(1.25, 1, true);
ok('mirror repeat folds', near(mirrored, 0.75, 1e-9), String(mirrored));
ok('mirror repeat is continuous', near(Imaging.applyRepeat(0.99, 1, true), 0.99, 0.02) && near(Imaging.applyRepeat(1.01, 1, true), 0.99, 0.02));
ok('plain repeat wraps', near(Imaging.applyRepeat(1.25, 1, false), 0.25, 1e-9));

/* ---------------------------------------------------------------- shapes -- */
const circle = new T(100, 100);
Imaging.genShape(circle, { shape: 'circle', cx: 0.5, cy: 0.5, size: 0.3, feather: 0.01, lineWidth: 0.02, cells: 8, offsetX: 0, offsetY: 0, color: '#ffffff', invert: false, aspect: 1 });
ok('circle covers the centre', circle.data[(50 * 100 + 50) * 4 + 3] === 1);
ok('circle leaves the corner clear', circle.data[0 * 4 + 3] === 0);
ok('circle alpha is antialiased somewhere', (() => { let soft = 0; for (let i = 3; i < circle.data.length; i += 4) if (circle.data[i] > 0.01 && circle.data[i] < 0.99) soft++; return soft > 40; })());

for (const shape of ['circle', 'ring', 'box', 'triangle', 'grid', 'checker']) {
  const t = new T(80, 60);
  Imaging.genShape(t, { shape, cx: 0.5, cy: 0.5, size: 0.3, feather: 0.02, lineWidth: 0.04, cells: 6, offsetX: 0, offsetY: 0, color: '#ffffff', invert: false, aspect: 80 / 60 });
  const st = t.stats();
  ok('shape ' + shape + ' covers part of the frame', st.mean[3] > 0.01 && st.mean[3] < 0.995, String(st.mean[3]));
}
const gridTex = new T(120, 120);
Imaging.genShape(gridTex, { shape: 'grid', cx: 0.5, cy: 0.5, size: 0.3, feather: 0.002, lineWidth: 0.02, cells: 6, offsetX: 0, offsetY: 0, color: '#fff', invert: false, aspect: 1 });
ok('grid lines are sparse', gridTex.stats().mean[3] < 0.35, String(gridTex.stats().mean[3]));

/* --------------------------------------------------------------- filters -- */
const noisy = gen({ seed: 21, scale: 8, octaves: 5 });
const noStats = noisy.stats();
const blur = Imaging.gaussianBlur(noisy, 6, 'clamp');
ok('gaussian blur reduces contrast', blur.stats().max[0] - blur.stats().min[0] < noStats.max[0] - noStats.min[0]);
ok('gaussian blur roughly conserves mean', Math.abs(blur.stats().mean[0] - noStats.mean[0]) < 0.06, blur.stats().mean[0] + ' vs ' + noStats.mean[0]);
ok('blur does not mutate its input', noisy.stats().mean[0] === noStats.mean[0]);
const box = Imaging.boxBlur(noisy, 4, 'repeat');
ok('box blur works', isFinite(box.stats().mean[0]) && box.stats().max[0] - box.stats().min[0] < noStats.max[0] - noStats.min[0]);
ok('zero radius blur is identity', Imaging.boxBlur(noisy, 0, 'clamp').stats().mean[0] === noStats.mean[0]);
const sharp = Imaging.unsharp(noisy, 4, 1.5, 0, 'clamp');
ok('unsharp increases contrast', sharp.stats().max[0] - sharp.stats().min[0] >= noStats.max[0] - noStats.min[0]);
const ksharp = Imaging.kernelSharpen(noisy, 1);
ok('kernel sharpen is finite', isFinite(ksharp.stats().mean[0]));
const glow = Imaging.bloom(noisy, 8, 0.7, 1.2, 'clamp');
ok('bloom brightens highlights', glow.stats().mean[0] >= noStats.mean[0]);

const lv = Imaging.levels(noisy, { inBlack: 0.25, inWhite: 0.75, gamma: 1, outBlack: 0, outWhite: 1, gainR: 1, gainG: 1, gainB: 1, invert: false, affectAlpha: false });
ok('levels clamps below inBlack to 0', lv.stats().min[0] === 0);
ok('levels clamps above inWhite to 1', near(lv.stats().max[0], 1, 1e-6));
const lvOut = Imaging.levels(noisy, { inBlack: 0, inWhite: 1, gamma: 1, outBlack: 0.25, outWhite: 0.75, gainR: 1, gainG: 1, gainB: 1, invert: false, affectAlpha: false });
const lvOutStats = lvOut.stats();
ok('output range is respected', lvOutStats.min[0] >= 0.25 - 1e-6 && lvOutStats.max[0] <= 0.75 + 1e-6
  && near(lvOutStats.min[0], 0.25 + 0.5 * noStats.min[0], 1e-3) && near(lvOutStats.max[0], 0.25 + 0.5 * noStats.max[0], 1e-3),
  lvOutStats.min[0] + '..' + lvOutStats.max[0]);
const lvGamma = Imaging.levels(noisy, { inBlack: 0, inWhite: 1, gamma: 2, outBlack: 0, outWhite: 1, gainR: 1, gainG: 1, gainB: 1, invert: false, affectAlpha: false });
ok('gamma > 1 lifts midtones', lvGamma.stats().mean[0] > noStats.mean[0]);
const lvInv = Imaging.levels(noisy, { inBlack: 0, inWhite: 1, gamma: 1, outBlack: 0, outWhite: 1, gainR: 1, gainG: 1, gainB: 1, invert: true, affectAlpha: false });
ok('levels invert flips the mean', Math.abs(lvInv.stats().mean[0] - (1 - noStats.mean[0])) < 0.02);

const white = new T(8, 8, 'white');
const mid = new T(8, 8); Imaging.genSolid(mid, [0.4, 0.3, 0.2, 1]);
ok('tint multiply by white is identity', Imaging.tint(mid, { mode: 'multiply', color: '#ffffff', colorB: '#ffffff', opacity: 1, amount: 0 }).stats().mean[0] === mid.stats().mean[0]);
ok('partial option objects never yield NaN', (() => {
  const t = new T(16, 12);
  Imaging.genNoise(t, { kind: 'simplex', scale: 5 });            // no seed / offsets / octaves
  if (t.data.some((v) => !isFinite(v))) return false;
  if (t.stats().max[0] - t.stats().min[0] < 0.2) return false;    // must not come out flat
  const b = Imaging.blurFamily(t, {});                            // all defaults
  const w = Imaging.warp(t, {});
  const tf = Imaging.transform(t, {});
  const c = Imaging.combine(t, b, {});
  return [b, w, tf, c, Imaging.levels(t, {}), Imaging.tint(t, {}), Imaging.channelOps(t, {}),
    Imaging.boxBlur(t), Imaging.gaussianBlur(t), Imaging.unsharp(t), Imaging.kernelSharpen(t), Imaging.bloom(t)]
    .every((x) => x instanceof T && !x.data.some((v) => !isFinite(v)));
})());
const duo = Imaging.tint(mid, { mode: 'duotone', color: '#000000', colorB: '#ffffff', opacity: 1, amount: 0 });
ok('duotone is monochrome', near(duo.stats().max[0] - duo.stats().min[0] >= 0, true, '') && (() => {
  const d = duo.data; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - d[i + 1]) > 1e-6 || Math.abs(d[i + 1] - d[i + 2]) > 1e-6) return false; return true;
})());
ok('tint invert flips', Math.abs(Imaging.tint(mid, { mode: 'invert', color: '#fff', colorB: '#fff', opacity: 1, amount: 0 }).stats().mean[0] - (1 - mid.stats().mean[0])) < 1e-3);
const hueShift = Imaging.tint(mid, { mode: 'hue', color: '#fff', colorB: '#fff', opacity: 1, amount: 0.5 });
ok('hue shift changes hue', Math.abs(util.rgb01ToHsv01(hueShift.data[0], hueShift.data[1], hueShift.data[2])[0] - util.rgb01ToHsv01(mid.data[0], mid.data[1], mid.data[2])[0]) > 0.1);

/* ----------------------------------------------------------- compositing -- */
const red = new T(4, 4); Imaging.genSolid(red, [1, 0, 0, 1]);
const blue = new T(4, 4); Imaging.genSolid(blue, [0, 0, 1, 1]);
ok('mix f=0 is A', (() => { const o = Imaging.combine(red, blue, { op: 'mix', factor: 0 }); return near(o.data[0], 1, 1e-6) && near(o.data[2], 0, 1e-6); })());
ok('mix f=1 is B', (() => { const o = Imaging.combine(red, blue, { op: 'mix', factor: 1 }); return near(o.data[0], 0, 1e-6) && near(o.data[2], 1, 1e-6); })());
ok('mix f=0.5 blends both', (() => { const o = Imaging.combine(red, blue, { op: 'mix', factor: 0.5 }); return near(o.data[0], 0.5, 1e-6) && near(o.data[2], 0.5, 1e-6); })());
ok('add saturates', (() => { const o = Imaging.combine(red, blue, { op: 'add', factor: 1 }); return near(o.data[0], 1, 1e-6) && near(o.data[2], 1, 1e-6); })());
ok('multiply darkens', (() => { const o = Imaging.combine(red, blue, { op: 'multiply', factor: 1 }); return near(o.data[0], 0, 1e-6); })());
ok('difference of identical inputs is black', (() => { const o = Imaging.combine(red, red, { op: 'difference', factor: 1 }); return near(o.data[0], 0, 1e-6); })());
ok('min/max pick extremes', (() => {
  const a = Imaging.combine(red, blue, { op: 'min', factor: 1 });
  const b = Imaging.combine(red, blue, { op: 'max', factor: 1 });
  return near(a.data[0], 0, 1e-6) && near(b.data[0], 1, 1e-6);
})());
ok('divide guards zero', (() => { const o = Imaging.combine(red, blue, { op: 'divide', factor: 1 }); return isFinite(o.data[0]); })());
ok('mask scales the factor', (() => {
  const mask = new T(4, 4); Imaging.genSolid(mask, [0, 0, 0, 1]);
  const o = Imaging.combine(red, blue, { op: 'mix', factor: 1 }, mask);
  return near(o.data[0], 1, 1e-6);
})());
ok('transparent B never paints, for every op', Imaging.BLEND_OPS.every((op) => {
  const clear = new T(4, 4); // alpha 0 everywhere
  const o = Imaging.combine(mid, clear, { op, factor: 1 });
  for (let i = 0; i < mid.data.length; i += 4) if (Math.abs(o.data[i] - mid.data[i]) > 1e-6) return false;
  return true;
}));
ok('B alpha acts as coverage for add', (() => {
  const halfBlue = new T(4, 4); Imaging.genSolid(halfBlue, [0, 0, 1, 0.5]);
  const o = Imaging.combine(mid, halfBlue, { op: 'add', factor: 1 });
  return near(o.data[2], mid.data[2] + 0.5, 1e-6);
})());
ok('over is a Porter-Duff composite', (() => {
  const halfRed = new T(4, 4); Imaging.genSolid(halfRed, [1, 0, 0, 0.5]);
  const o = Imaging.combine(blue, halfRed, { op: 'over', factor: 1 });
  // src over blue: outA = 1, rgb = (1*0.5 + 0*1*0.5)/1 = 0.5 red, blue 0.5
  return near(o.data[0], 0.5, 1e-6) && near(o.data[2], 0.5, 1e-6) && near(o.data[3], 1, 1e-6);
})());
ok('over with a transparent backdrop keeps the source', (() => {
  const empty = new T(4, 4);
  const o = Imaging.combine(empty, red, { op: 'over', factor: 1 });
  return near(o.data[0], 1, 1e-6) && near(o.data[3], 1, 1e-6);
})());
ok('invert factor swaps the mix', (() => { const o = Imaging.combine(red, blue, { op: 'mix', factor: 1, invertFactor: true }); return near(o.data[0], 1, 1e-6); })());
for (const op of Imaging.BLEND_OPS) {
  const o = Imaging.combine(noisy, Imaging.gaussianBlur(noisy, 3, 'clamp'), { op, factor: 0.5 });
  const st = o.stats();
  ok('blend op ' + op + ' stays in range', st.min[0] >= -1e-6 && st.max[0] <= 1 + 1e-6 && isFinite(st.mean[0]), JSON.stringify([st.min[0], st.max[0]]));
  const shapePlate = new T(noisy.w, noisy.h);
  Imaging.genShape(shapePlate, { shape: 'circle', size: 0.25, feather: 0.02, color: '#ffffff', aspect: noisy.w / noisy.h });
  const decal = Imaging.combine(noisy, shapePlate, { op, factor: 1 });
  const corner = ((noisy.h - 1) * noisy.w + 1) * 4; // far outside the circle
  ok('blend op ' + op + ' respects plate coverage', near(decal.data[corner], noisy.data[corner], 1e-6), decal.data[corner] + ' vs ' + noisy.data[corner]);
}

/* ---------------------------------------------------------------- warps --- */
const identityWarp = Imaging.warp(noisy, { mode: 'sin', axis: 'y', strength: 0, frequency: 4, phase: 0, wrap: 'repeat', aspect: noisy.w / noisy.h });
ok('warp with zero strength is identity', (() => { for (let i = 0; i < noisy.data.length; i += 4) if (Math.abs(identityWarp.data[i] - noisy.data[i]) > 1e-6) return false; return true; })());
const moved = Imaging.warp(noisy, { mode: 'sin', axis: 'y', strength: 0.08, frequency: 4, phase: 0, wrap: 'repeat', aspect: noisy.w / noisy.h });
ok('warp changes pixels', Math.abs(moved.stats().mean[0] - noisy.stats().mean[0]) > 1e-6 || moved.stats().max[0] !== noisy.stats().max[0]);
for (const mode of ['sin', 'triangle', 'square', 'saw', 'ripple', 'noise']) {
  const wtex = Imaging.warp(noisy, { mode, axis: 'both', strength: 0.05, frequency: 3, phase: 40, wrap: 'clamp', aspect: 4 / 3 }, noisy);
  ok('warp mode ' + mode + ' is finite', isFinite(wtex.stats().mean[0]));
}
ok('wave sine peaks at quarter cycle', near(Imaging.wave('sin', 0.25), 1, 1e-9));
ok('wave triangle is triangular', near(Imaging.wave('triangle', 0.25), 1, 1e-9) && near(Imaging.wave('triangle', 0.75), -1, 1e-9));
ok('wave saw ramps', near(Imaging.wave('saw', 0.75), 0.5, 1e-9));

const identityT = Imaging.transform(noisy, { tx: 0, ty: 0, rotation: 0, scale: 1, wrap: 'clamp', aspect: noisy.w / noisy.h });
let maxDiff = 0;
for (let i = 0; i < noisy.data.length; i += 4) maxDiff = Math.max(maxDiff, Math.abs(identityT.data[i] - noisy.data[i]));
ok('identity transform is a no-op at any aspect', maxDiff < 1e-6, String(maxDiff));
const rotT = Imaging.transform(noisy, { tx: 0, ty: 0, rotation: 90, scale: 1, wrap: 'repeat', aspect: 1 });
const square = new T(64, 64); Imaging.genNoise(square, { kind: 'perlin', seed: 3, scale: 4, octaves: 4, persistence: 0.5, lacunarity: 2, aspect: 1 });
const rot90 = Imaging.transform(square, { tx: 0, ty: 0, rotation: 90, scale: 1, wrap: 'clamp', aspect: 1 });
ok('rotate 90 keeps overall energy', Math.abs(rot90.stats().mean[0] - square.stats().mean[0]) < 0.05, rot90.stats().mean[0] + ' vs ' + square.stats().mean[0]);
void rotT;
const zoomT = Imaging.transform(square, { tx: 0, ty: 0, rotation: 0, scale: 4, wrap: 'clamp', aspect: 1 });
ok('zooming in lowers detail (contrast)', zoomT.stats().max[0] - zoomT.stats().min[0] <= square.stats().max[0] - square.stats().min[0] + 1e-6);

/* ------------------------------------------------------------ channels --- */
ok('grayscale produces equal channels', (() => {
  const o = Imaging.channelOps(mid, { mode: 'grayscale', keepColor: true, forceAlpha: 1 });
  return near(o.data[0], o.data[1], 1e-6) && near(o.data[1], o.data[2], 1e-6);
})());
ok('luma to alpha lowers alpha', Imaging.channelOps(mid, { mode: 'lumaToAlpha', keepColor: true, forceAlpha: 1 }).stats().mean[3] < 1);
ok('force alpha sets alpha', near(Imaging.channelOps(mid, { mode: 'opaque', keepColor: true, forceAlpha: 0.5 }).stats().mean[3], 0.5, 1e-6));
const pre = Imaging.channelOps(mid, { mode: 'premultiply', keepColor: true, forceAlpha: 1 });
const unpre = Imaging.channelOps(pre, { mode: 'unpremultiply', keepColor: true, forceAlpha: 1 });
ok('premultiply round trips on opaque input', Math.abs(unpre.stats().mean[0] - mid.stats().mean[0]) < 1e-6);

/* ------------------------------------------------------- sampling / wrap -- */
ok('wrapIndex clamp', Imaging.wrapIndex(-3, 10, 'clamp') === 0 && Imaging.wrapIndex(14, 10, 'clamp') === 9);
ok('wrapIndex repeat', Imaging.wrapIndex(-1, 10, 'repeat') === 9 && Imaging.wrapIndex(12, 10, 'repeat') === 2);
ok('wrapIndex mirror', Imaging.wrapIndex(10, 10, 'mirror') === 8 && Imaging.wrapIndex(-1, 10, 'mirror') === 1 && Imaging.wrapIndex(9, 10, 'mirror') === 9);
ok('wrapIndex mirror survives a single texel', Imaging.wrapIndex(-3, 1, 'mirror') === 0);
const tapOut = [0, 0, 0, 0];
Imaging.sampleBilinear(mid, 0.5, 0.5, 'clamp', tapOut);
ok('bilinear on a flat texture is exact', near(tapOut[0], 0.4, 1e-6), String(tapOut[0]));

ok('drive value is premultiplied luminance', (() => {
  const t = new T(2, 2); Imaging.genSolid(t, [1, 1, 1, 0]); // white but fully transparent
  return near(Imaging.driveValue(t.data, 0), 0, 1e-6);
})());
ok('transparent shapes drive ramps to their edge colour', (() => {
  const ring = new T(32, 32);
  Imaging.genShape(ring, { shape: 'ring', size: 0.3, lineWidth: 0.1, feather: 0.01, color: '#ffffff', aspect: 1 });
  const ramped = new T(32, 32);
  Imaging.genGradient(ramped, { mode: 'linear', stops: [{ pos: 0, color: '#000000' }, { pos: 0.5, color: '#808080' }, { pos: 1, color: '#ffffff' }], src: ring, aspect: 1 });
  const s = ramped.stats();
  return s.lumMax - s.lumMin > 0.4;
})());

/* -------------------------------------------------------------- the DAG --- */
const graph = Engine.preset('nebula');
ok('demo preset has at least 6 nodes', graph.nodes.length >= 6, String(graph.nodes.length));
ok('demo preset has an output', !!Engine.nodeById(graph, graph.outputId));
const { order, cyclic } = Engine.topo(graph);
ok('demo preset is acyclic', cyclic.size === 0, Array.from(cyclic).join(','));
ok('topo order covers every node', order.length === graph.nodes.length);
const outIdx = order.indexOf(graph.outputId);
ok('output is evaluated last', outIdx === order.length - 1, outIdx + '/' + order.length);

const cache = Engine.createCache();
const t0 = util.now();
const pass1 = Engine.evaluate(graph, { w: 200, h: 112, cache });
const ms1 = util.now() - t0;
const pass2 = Engine.evaluate(graph, { w: 200, h: 112, cache });
ok('every node produced a texture', graph.nodes.every((n) => pass1.results.get(n.id).tex instanceof T));
ok('no evaluation errors', pass1.stats.errors === 0, Array.from(pass1.results).map(([k, v]) => k + ':' + v.error).filter((s) => s.endsWith('null') === false).join(' '));
ok('second pass is fully memoised', pass2.stats.computed === 0 && pass2.stats.cached === graph.nodes.length, JSON.stringify(pass2.stats));
ok('cached pixels match fresh pixels', (() => { for (let i = 0; i < 400; i += 7) if (pass1.results.get(graph.outputId).tex.data[i] !== pass2.results.get(graph.outputId).tex.data[i]) return false; return true; })());
ok('cache hit path is faster than the cold path', pass2.stats.ms <= ms1 + 1);
const outRes = pass1.results.get(graph.outputId);
ok('demo output is opaque', outRes.tex.stats().min[3] === 1, String(outRes.tex.stats().min[3]));
ok('demo output has colour range', outRes.tex.stats().max[0] - outRes.tex.stats().min[0] > 0.2);
ok('demo output is not flat', outRes.tex.stats().lumMax - outRes.tex.stats().lumMin > 0.1);

graph.nodes[0].params.seed = 999;
Engine.clearCache(cache);
const pass3 = Engine.evaluate(graph, { w: 200, h: 112, cache });
ok('changing a seed changes the render', (() => {
  let diff = 0;
  const a = outRes.tex.data, b = pass3.results.get(graph.outputId).tex.data;
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 1e-4) diff++;
  return diff > 100;
})());

/* partial evaluation must equal full evaluation */
const scoped = Engine.evaluate(graph, { w: 200, h: 112, only: graph.outputId });
ok('scoped pass only computes ancestors', scoped.stats.computed <= graph.nodes.length && scoped.stats.computed >= 1);
ok('scoped result matches full result', (() => {
  const a = scoped.results.get(graph.outputId).tex.data, b = pass3.results.get(graph.outputId).tex.data;
  for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i]) return false;
  return true;
})());

/* disabled nodes pass their input through */
const beforeMute = pass3.results.get(graph.outputId).tex.stats().mean[0];
graph.nodes.find((n) => n.type === 'levels').disabled = true;
Engine.clearCache(cache);
const muted = Engine.evaluate(graph, { w: 200, h: 112, cache });
ok('muting a node changes the render', Math.abs(muted.results.get(graph.outputId).tex.stats().mean[0] - beforeMute) > 1e-6);
graph.nodes.find((n) => n.type === 'levels').disabled = false;

/* cycle prevention */
const first = graph.nodes[0], last = graph.nodes[graph.nodes.length - 1];
ok('feeding an ancestor back is rejected', !!Engine.addLink(graph, last.id, 'out', graph.nodes[1].id, 'warp').error);
ok('self connection is rejected', !!Engine.addLink(graph, first.id, 'out', first.id, 'value').error);
ok('unknown socket is rejected', !!Engine.addLink(graph, first.id, 'out', last.id, 'nope').error);
ok('valid link is accepted', !!Engine.addLink(graph, first.id, 'out', graph.nodes[6].id, 'value').link);
ok('replacing an input link keeps one link per input', (() => {
  const target = graph.nodes[6];
  Engine.addLink(graph, graph.nodes[2].id, 'out', target.id, 'value');
  return graph.links.filter((l) => l.to === target.id && l.toKey === 'value').length === 1;
})());

ok('scoped subtree covers every upstream node', (() => {
  const g2 = Engine.preset('nebula');
  return Engine.ancestorsOf(g2, g2.outputId).size === g2.nodes.length;
})());
ok('ancestorsOf stops at a generator', (() => {
  const g2 = Engine.preset('nebula');
  const first = g2.nodes[0];
  return Engine.ancestorsOf(g2, first.id).size === 1;
})());
ok('scoped export path renders the whole chain', (() => {
  const g2 = Engine.preset('nebula');
  const only = Engine.evaluate(g2, { w: 120, h: 80, only: g2.outputId });
  const s = only.results.get(g2.outputId).tex.stats();
  return s.min[3] === 1 && s.lumMax - s.lumMin > 0.1 && only.stats.computed === g2.nodes.length;
})());

/* a real cycle is reported rather than hanging */
const cyc = Engine.createGraph({});
const a = Engine.addNode(cyc, 'gradient', 0, 0), b = Engine.addNode(cyc, 'blur', 100, 0);
Engine.addLink(cyc, a.id, 'out', b.id, 'in');
Engine.addLink(cyc, b.id, 'out', a.id, 'value', { force: true });
const cycPass = Engine.evaluate(cyc, { w: 32, h: 32 });
ok('forced cycle is detected', cycPass.stats.cyclic.length === 2, JSON.stringify(cycPass.stats.cyclic));
ok('cyclic nodes report an error', cycPass.results.get(a.id).error.includes('cycle'));

/* -------------------------------------------------------- (de)serialise --- */
const json = JSON.stringify(Engine.serialize(graph));
const reloaded = Engine.deserialize(json);
ok('round trip keeps node count', reloaded.graph.nodes.length === graph.nodes.length, String(reloaded.graph.nodes.length));
ok('round trip keeps link count', reloaded.graph.links.length === graph.links.length);
ok('round trip has no warnings', reloaded.warnings.length === 0, reloaded.warnings.join(' | '));
ok('round trip preserves parameters', JSON.stringify(reloaded.graph.nodes[0].params) === JSON.stringify(graph.nodes[0].params));
ok('round trip preserves the output node', reloaded.graph.outputId === graph.outputId);

const dirty = Engine.deserialize(JSON.stringify({
  nodes: [
    { id: 'x', type: 'noisePerlin', x: 10, y: 20, params: { seed: 3 } },
    { id: 'y', type: 'blur', x: 100, y: 20 },
    { id: 'z', type: 'timeMachine', x: 200, y: 20 },
  ],
  links: [
    { from: 'x', fromKey: 'out', to: 'y', toKey: 'in' },
    { from: 'x', fromKey: 'out', to: 'y', toKey: 'in' },
    { from: 'y', fromKey: 'out', to: 'ghost', toKey: 'in' },
    { from: 'x', fromKey: 'out', to: 'x', toKey: 'value' },
  ],
}));
ok('unknown node types are dropped', dirty.graph.nodes.length === 2);
ok('duplicate / dangling / self links are dropped', dirty.graph.links.length === 1, String(dirty.graph.links.length));
ok('import reports warnings', dirty.warnings.length >= 3, dirty.warnings.join(' | '));
ok('clamped out-of-range params', Engine.deserialize(JSON.stringify({ nodes: [{ type: 'blur', params: { radius: 99 } }], links: [] })).graph.nodes[0].params.radius === 0.3);
ok('bad json is handled', !Engine.deserialize('{oops').graph && Engine.deserialize('{oops').warnings.length > 0);
ok('garbage object is handled', !Engine.deserialize({ nothing: true }).graph);

/* ----------------------------------------------------------- node registry -- */
ok('at least 8 node types exist', Nodes.list().length >= 8, String(Nodes.list().length));
for (const def of Nodes.list()) {
  ok('node ' + def.key + ' has help text', typeof def.help === 'string' && def.help.length > 20);
  ok('node ' + def.key + ' has an output', def.outputs.length >= 1);
  const ctx = { w: 64, h: 48, aspect: 64 / 48 };
  const inputs = {};
  for (const spec of def.inputs) { const t = new T(64, 48); Imaging.genSolid(t, [0.3, 0.6, 0.2, 1]); inputs[spec.key] = t; }
  try {
    const out = def.compute(ctx, inputs, Nodes.defaults(def.key));
    ok('node ' + def.key + ' renders at its default params', out instanceof T && out.w === 64 && out.h === 48 && isFinite(out.stats().mean[0]));
    ok('node ' + def.key + ' output stays in range', out.stats().min[0] >= -1e-6 && out.stats().max[0] <= 1 + 1e-6 && out.stats().min[3] >= -1e-6 && out.stats().max[3] <= 1 + 1e-6, JSON.stringify([out.stats().min, out.stats().max]));
  } catch (e) { ok('node ' + def.key + ' renders at its default params', false, e.message); }
  ok('node ' + def.key + ' defaults are complete', Object.keys(Nodes.defaults(def.key)).length === def.params.length);
}
ok('output node is a pass-through', (() => {
  const t = new T(8, 8); Imaging.genSolid(t, [0.7, 0.2, 0.1, 1]);
  const o = Nodes.get('output').compute({ w: 8, h: 8, aspect: 1 }, { in: t }, {});
  return near(o.data[0], 0.7, 1e-6) && o.data[3] === 1;
})());

/** Luminance histogram report used to keep the shipped presets from going flat or washed out. */
function imageReport(tex) {
  const bins = new Uint32Array(256);
  const d = tex.data;
  let sat = 0;
  for (let i = 0; i < d.length; i += 4) {
    bins[Math.round(util.clamp(util.luminance(d[i], d[i + 1], d[i + 2]), 0, 1) * 255)]++;
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    sat += mx <= 0 ? 0 : (mx - mn) / mx;
  }
  const n = tex.w * tex.h;
  let acc = 0, mean = 0, p05 = 0, p95 = 1;
  for (let b = 0; b < 256; b++) {
    const c = bins[b];
    if (!c) continue;
    mean += (b + 0.5) / 255 * c;
    acc += c;
    if (acc <= n * 0.05) p05 = b / 255;
    if (acc >= n * 0.95 && p95 === 1) p95 = b / 255;
  }
  return { meanLum: mean / n, p05, p95, spread: (p95 - p05), sat: sat / n };
}

/* every preset must build, render, and hold a usable tonal range */
for (const p of Engine.PRESETS) {
  try {
    const g = Engine.preset(p.key);
    const res = Engine.evaluate(g, { w: 160, h: 120 });
    const out = res.results.get(g.outputId);
    ok('preset ' + p.key + ' evaluates cleanly', res.stats.errors === 0 && !!out, JSON.stringify(res.stats));
    const r = imageReport(out.tex);
    const detail = JSON.stringify({ meanLum: +r.meanLum.toFixed(3), p05: +r.p05.toFixed(3), p95: +r.p95.toFixed(3), spread: +r.spread.toFixed(3), sat: +r.sat.toFixed(3) });
    ok('preset ' + p.key + ' keeps mean luma in range', r.meanLum > 0.25 && r.meanLum < 0.75, detail);
    ok('preset ' + p.key + ' has real contrast', r.spread > 0.45, detail);
    ok('preset ' + p.key + ' is not grey', r.sat > 0.45, detail);
    ok('preset ' + p.key + ' has at least 6 nodes', g.nodes.length >= 6, String(g.nodes.length));
  } catch (e) { ok('preset ' + p.key + ' builds', false, e.message); }
}

/* aspect helpers */
ok('aspect size keeps the long edge', Engine.aspectSize('16:9', 1024).w === 1024 && Engine.aspectSize('9:16', 1024).h === 1024);
ok('aspect size stays square', Engine.aspectSize('1:1', 512).w === 512 && Engine.aspectSize('1:1', 512).h === 512);
ok('unknown aspect falls back', Engine.aspectOf('nope').key === '16:9');

/* texture helpers */
const tt = new T(4, 4); Imaging.genSolid(tt, [0.5, 0.25, 0.75, 1]);
const up = new T(8, 8).blitFrom(tt);
ok('blitFrom resamples', up.stats().mean[0] === 0.5 && up.w === 8);
const clone = tt.clone(); clone.data[0] = 0;
ok('clone is independent', tt.data[0] === 0.5);
const hist = tt.histogram(8);
ok('histogram sums to pixel count', hist.count === 16 && hist.bins.length === 8);
ok('writePixels quantises to bytes', (() => { const u8 = new Uint8ClampedArray(16 * 4); tt.writePixels(u8); return u8[0] === Math.round(0.5 * 255 + 0.5) - 0 || Math.abs(u8[0] - 128) <= 1; })());

console.log(pass + ' checks passed, ' + failures.length + ' failed');
if (failures.length) {
  console.log('\nFAILURES:');
  for (const f of failures) console.log('  - ' + f);
  process.exit(1);
}
