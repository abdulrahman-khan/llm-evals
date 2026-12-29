/* nodes.js - node type registry, parameter widgets and node card construction. */
(function (global) {
  'use strict';

  const S = (global.Studio = global.Studio || {});
  const util = S.util;
  const T = util.Texture;
  const I = () => S.Imaging;

  const CATEGORIES = [
    { key: 'generator', label: 'Generators', color: '#4fbf8b' },
    { key: 'color', label: 'Colour', color: '#e0a34a' },
    { key: 'modify', label: 'Modifiers', color: '#5aa7f0' },
    { key: 'composite', label: 'Compositing', color: '#b98cf0' },
    { key: 'output', label: 'Output', color: '#f0688a' },
  ];
  const catColor = (key) => (CATEGORIES.find((c) => c.key === key) || CATEGORIES[0]).color;

  const WRAP = [{ value: 'clamp', label: 'Clamp' }, { value: 'repeat', label: 'Repeat' }, { value: 'mirror', label: 'Mirror' }];

  const BLEND_LABELS = {
    mix: 'Mix', add: 'Add', subtract: 'Subtract', multiply: 'Multiply', divide: 'Divide',
    screen: 'Screen', overlay: 'Overlay', softLight: 'Soft light', hardLight: 'Hard light',
    difference: 'Difference', min: 'Minimum', max: 'Maximum', average: 'Average', over: 'Alpha over',
  };

  const slider = (key, label, min, max, step, def, unit) => ({ key, label, type: 'slider', min, max, step, default: def, unit: unit || '' });
  const intSlider = (key, label, min, max, def) => ({ key, label, type: 'int', min, max, step: 1, default: def });
  const choice = (key, label, options, def) => ({ key, label, type: 'select', options, default: def });
  const color = (key, label, def) => ({ key, label, type: 'color', default: def });
  const bool = (key, label, def) => ({ key, label, type: 'bool', default: !!def });
  const seed = (key, label, def) => ({ key, label, type: 'seed', min: 0, max: 9999, step: 1, default: def });

  const out = (label) => [{ key: 'out', label }];
  const inSingle = (label) => [{ key: 'in', label }];

  /* -------------------------------------------------------------- registry -- */

  const DEFS = [
    {
      key: 'noisePerlin', label: 'Perlin Noise', cat: 'generator', icon: '≋',
      help: 'Gradient noise summed into fractal Brownian motion. Everything downstream can drive it from a seed instead of an image.',
      inputs: [], outputs: out('Noise'),
      params: [
        seed('seed', 'Seed', 4),
        slider('scale', 'Scale', 0.25, 24, 0.05, 4, 'x'),
        intSlider('octaves', 'Octaves', 1, 8, 5),
        slider('persistence', 'Gain', 0.05, 0.95, 0.01, 0.5),
        slider('lacunarity', 'Lacuna', 1.1, 4, 0.05, 2),
        bool('ridged', 'Ridged', false),
        bool('invert', 'Invert', false),
        slider('offsetX', 'Offset X', -8, 8, 0.05, 0),
        slider('offsetY', 'Offset Y', -8, 8, 0.05, 0),
      ],
      compute(ctx, inp, p) {
        return I().genNoise(new T(ctx.w, ctx.h), {
          kind: 'perlin', seed: p.seed, scale: p.scale, octaves: p.octaves, persistence: p.persistence,
          lacunarity: p.lacunarity, ridged: p.ridged, invert: p.invert, offsetX: p.offsetX, offsetY: p.offsetY, aspect: ctx.aspect,
        });
      },
    },
    {
      key: 'noiseSimplex', label: 'Simplex Noise', cat: 'generator', icon: '≈',
      help: 'Simplex lattice noise: fewer directional artefacts than Perlin at the same octave count.',
      inputs: [], outputs: out('Noise'),
      params: [
        seed('seed', 'Seed', 11),
        slider('scale', 'Scale', 0.25, 24, 0.05, 5, 'x'),
        intSlider('octaves', 'Octaves', 1, 8, 4),
        slider('persistence', 'Gain', 0.05, 0.95, 0.01, 0.5),
        slider('lacunarity', 'Lacuna', 1.1, 4, 0.05, 2),
        bool('ridged', 'Ridged', false),
        bool('invert', 'Invert', false),
        slider('offsetX', 'Offset X', -8, 8, 0.05, 0),
        slider('offsetY', 'Offset Y', -8, 8, 0.05, 0),
      ],
      compute(ctx, inp, p) {
        return I().genNoise(new T(ctx.w, ctx.h), {
          kind: 'simplex', seed: p.seed, scale: p.scale, octaves: p.octaves, persistence: p.persistence,
          lacunarity: p.lacunarity, ridged: p.ridged, invert: p.invert, offsetX: p.offsetX, offsetY: p.offsetY, aspect: ctx.aspect,
        });
      },
    },
    {
      key: 'voronoi', label: 'Voronoi Cells', cat: 'generator', icon: '◉',
      help: 'Worley cells. F1 is cell falloff, F2-F1 gives cell bodies, edges isolates the boundaries.',
      inputs: [], outputs: out('Cells'),
      params: [
        seed('seed', 'Seed', 7),
        slider('cells', 'Cells', 1, 48, 0.5, 8, 'x'),
        slider('jitter', 'Jitter', 0, 1, 0.01, 0.9),
        choice('mode', 'Output', [{ value: 'f1', label: 'F1 falloff' }, { value: 'f2f1', label: 'F2 - F1' }, { value: 'edges', label: 'Edges' }, { value: 'color', label: 'Cell colour' }], 'f1'),
        slider('smoothing', 'Smoothing', 0, 1, 0.01, 0.4),
        slider('lineWidth', 'Edge width', 0.002, 0.4, 0.002, 0.03),
      ],
      compute(ctx, inp, p) {
        return I().genVoronoi(new T(ctx.w, ctx.h), {
          seed: p.seed, cells: p.cells, jitter: p.jitter, mode: p.mode, smoothing: p.smoothing,
          lineWidth: p.lineWidth, aspect: ctx.aspect,
        });
      },
    },
    {
      key: 'gradient', label: 'Gradient / Ramp', cat: 'color', icon: '▤',
      help: 'Three stop ramp interpolated in linear light. With a texture in Value In the ramp is driven by that texture (premultiplied luminance) instead of by position.',
      inputs: [{ key: 'value', label: 'Value in', optional: true }], outputs: out('Colour'),
      params: [
        choice('mode', 'Type', [{ value: 'linear', label: 'Linear' }, { value: 'radial', label: 'Radial' }, { value: 'angular', label: 'Angular' }], 'linear'),
        color('colorA', 'Stop A', '#0b1e2d'),
        color('colorB', 'Stop B', '#2ec4b6'),
        color('colorC', 'Stop C', '#ffb703'),
        slider('stopB', 'Stop B pos', 0.02, 0.98, 0.01, 0.55),
        slider('angle', 'Angle', -180, 180, 1, 30, '°'),
        slider('offset', 'Offset', -1, 1, 0.005, 0),
        slider('repeat', 'Repeat', 0.25, 8, 0.05, 1, 'x'),
        bool('mirror', 'Mirror', false),
        bool('alphaFromLuminance', 'Luma to alpha', false),
      ],
      compute(ctx, inp, p) {
        const src = inp.value && inp.value.w === ctx.w && inp.value.h === ctx.h
          ? inp.value
          : (inp.value ? new T(ctx.w, ctx.h).blitFrom(inp.value) : null);
        return I().genGradient(new T(ctx.w, ctx.h), {
          mode: p.mode, angle: p.angle, offset: p.offset, repeat: p.repeat, mirror: p.mirror,
          alphaFromLuminance: p.alphaFromLuminance, aspect: ctx.aspect, src,
          stops: [{ pos: 0, color: p.colorA }, { pos: p.stopB, color: p.colorB }, { pos: 1, color: p.colorC }],
        });
      },
    },
    {
      key: 'solid', label: 'Solid Colour', cat: 'color', icon: '■',
      help: 'Flat colour field. Useful as the B plate of a blend or as a tint source.',
      inputs: [], outputs: out('Colour'),
      params: [color('color', 'Colour', '#1d3557'), slider('alpha', 'Alpha', 0, 1, 0.01, 1)],
      compute(ctx, inp, p) {
        const c = util.hexToRgb01(p.color);
        return I().genSolid(new T(ctx.w, ctx.h), [c[0], c[1], c[2], p.alpha]);
      },
    },
    {
      key: 'shape', label: 'Shape / Grid', cat: 'generator', icon: '⬡',
      help: 'Signed distance shapes with analytic antialiasing, so edges stay clean at any render size.',
      inputs: [], outputs: out('Mask'),
      params: [
        choice('shape', 'Shape', [{ value: 'circle', label: 'Circle' }, { value: 'ring', label: 'Ring' }, { value: 'box', label: 'Box' }, { value: 'triangle', label: 'Triangle' }, { value: 'grid', label: 'Grid lines' }, { value: 'checker', label: 'Checker' }], 'circle'),
        slider('cx', 'Centre X', -1, 2, 0.005, 0.5),
        slider('cy', 'Centre Y', -1, 2, 0.005, 0.5),
        slider('size', 'Size', 0.005, 1.2, 0.005, 0.32),
        slider('lineWidth', 'Line width', 0.002, 0.3, 0.002, 0.02),
        slider('feather', 'Feather', 0, 0.4, 0.002, 0.01),
        slider('cells', 'Cells', 1, 64, 0.5, 8, 'x'),
        slider('offsetX', 'Offset X', -4, 4, 0.01, 0),
        slider('offsetY', 'Offset Y', -4, 4, 0.01, 0),
        color('color', 'Colour', '#ffffff'),
        bool('invert', 'Invert', false),
      ],
      compute(ctx, inp, p) {
        return I().genShape(new T(ctx.w, ctx.h), {
          shape: p.shape, cx: p.cx, cy: p.cy, size: p.size, lineWidth: p.lineWidth, feather: p.feather,
          cells: p.cells, offsetX: p.offsetX, offsetY: p.offsetY, color: p.color, invert: p.invert, aspect: ctx.aspect,
        });
      },
    },
    {
      key: 'blur', label: 'Blur / Sharpen', cat: 'modify', icon: '◎',
      help: 'Box and Gaussian blur (three box passes), unsharp mask, 3x3 kernel sharpen and threshold bloom. Radius is a fraction of the short edge so previews and exports match.',
      inputs: inSingle('In'), outputs: out('Out'),
      params: [
        choice('mode', 'Mode', [{ value: 'gaussian', label: 'Gaussian blur' }, { value: 'box', label: 'Box blur' }, { value: 'unsharp', label: 'Unsharp mask' }, { value: 'sharpen', label: 'Sharpen 3x3' }, { value: 'bloom', label: 'Bloom' }], 'gaussian'),
        slider('radius', 'Radius', 0, 0.3, 0.001, 0.02),
        slider('amount', 'Amount', 0, 4, 0.01, 1),
        slider('threshold', 'Threshold', 0, 0.95, 0.01, 0.02),
        choice('wrap', 'Edge', WRAP, 'clamp'),
      ],
      compute(ctx, inp, p) {
        return I().blurFamily(requireInput(inp, ctx), { radius: p.radius, mode: p.mode, amount: p.amount, threshold: p.threshold, wrap: p.wrap });
      },
    },
    {
      key: 'tint', label: 'Colour Tint', cat: 'color', icon: '◐',
      help: 'Colour maths over the input: multiply, add, screen, overlay, duotone ramp or an HSV nudge.',
      inputs: inSingle('In'), outputs: out('Out'),
      params: [
        choice('mode', 'Mode', [{ value: 'multiply', label: 'Multiply' }, { value: 'screen', label: 'Screen' }, { value: 'overlay', label: 'Overlay' }, { value: 'add', label: 'Add' }, { value: 'duotone', label: 'Duotone' }, { value: 'hue', label: 'Hue shift' }, { value: 'saturation', label: 'Saturation' }, { value: 'value', label: 'Value' }, { value: 'invert', label: 'Invert' }, { value: 'replace', label: 'Replace (alpha keep)' }], 'multiply'),
        color('color', 'Colour', '#2ec4b6'),
        color('colorB', 'Colour B', '#ffb703'),
        slider('opacity', 'Opacity', 0, 1, 0.01, 0.75),
        slider('amount', 'Amount', -1, 1, 0.01, 0.2),
      ],
      compute(ctx, inp, p) {
        return I().tint(requireInput(inp, ctx), { mode: p.mode, color: p.color, colorB: p.colorB, opacity: p.opacity, amount: p.amount });
      },
    },
    {
      key: 'levels', label: 'Levels', cat: 'color', icon: '▥',
      help: 'Input black/white points, gamma, output range and per-channel gain.',
      inputs: inSingle('In'), outputs: out('Out'),
      params: [
        slider('inBlack', 'In black', 0, 0.95, 0.005, 0),
        slider('inWhite', 'In white', 0.05, 1, 0.005, 1),
        slider('gamma', 'Gamma', 0.2, 4, 0.01, 1),
        slider('outBlack', 'Out black', 0, 0.5, 0.005, 0),
        slider('outWhite', 'Out white', 0.5, 1.5, 0.005, 1),
        slider('gainR', 'Gain R', 0, 2, 0.01, 1),
        slider('gainG', 'Gain G', 0, 2, 0.01, 1),
        slider('gainB', 'Gain B', 0, 2, 0.01, 1),
        bool('invert', 'Invert', false),
        bool('affectAlpha', 'Affect alpha', false),
      ],
      compute(ctx, inp, p) {
        return I().levels(requireInput(inp, ctx), {
          inBlack: p.inBlack, inWhite: p.inWhite, gamma: p.gamma, outBlack: p.outBlack, outWhite: p.outWhite,
          gainR: p.gainR, gainG: p.gainG, gainB: p.gainB, invert: p.invert, affectAlpha: p.affectAlpha,
        });
      },
    },
    {
      key: 'blend', label: 'Math / Blend', cat: 'composite', icon: '⊕',
      help: "Two-input arithmetic and Photoshop style compositing. B's alpha acts as coverage, Factor scales the result, and a texture in Mask multiplies the factor per texel by its premultiplied luminance.",
      inputs: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }, { key: 'mask', label: 'Mask', optional: true }],
      outputs: out('Out'),
      params: [
        choice('op', 'Operation', I().BLEND_OPS.map((v) => ({ value: v, label: BLEND_LABELS[v] || v })), 'mix'),
        slider('factor', 'Factor', 0, 1, 0.005, 0.5),
        bool('invertFactor', 'Invert factor', false),
      ],
      compute(ctx, inp, p) {
        return I().combine(requireInput(inp, ctx, 'a'), requireInput(inp, ctx, 'b'), { op: p.op, factor: p.factor, invertFactor: p.invertFactor }, inp.mask);
      },
    },
    {
      key: 'warp', label: 'Wave Distortion', cat: 'modify', icon: '∿',
      help: 'Displaces UV coordinates with a sine, triangle, ripple or a noise texture, then resamples bilinearly.',
      inputs: [{ key: 'in', label: 'In' }, { key: 'warp', label: 'Warp map', optional: true }],
      outputs: out('Out'),
      params: [
        choice('mode', 'Wave', [{ value: 'sin', label: 'Sine' }, { value: 'triangle', label: 'Triangle' }, { value: 'square', label: 'Square' }, { value: 'saw', label: 'Saw' }, { value: 'ripple', label: 'Ripple' }, { value: 'noise', label: 'From warp map' }], 'sin'),
        choice('axis', 'Axis', [{ value: 'x', label: 'X' }, { value: 'y', label: 'Y' }, { value: 'both', label: 'Both' }, { value: 'radial', label: 'Radial' }], 'y'),
        slider('strength', 'Strength', 0, 0.4, 0.001, 0.04),
        slider('frequency', 'Frequency', 0.1, 40, 0.1, 4, 'x'),
        slider('phase', 'Phase', 0, 360, 1, 0, '°'),
        choice('wrap', 'Edge', WRAP, 'repeat'),
      ],
      compute(ctx, inp, p) {
        return I().warp(requireInput(inp, ctx), { mode: p.mode, axis: p.axis, strength: p.strength, frequency: p.frequency, phase: p.phase, wrap: p.wrap, aspect: ctx.aspect }, inp.warp);
      },
    },
    {
      key: 'transform', label: 'Transform', cat: 'modify', icon: '⤢',
      help: 'Translate, rotate and scale the UV field with bilinear resampling and a chosen edge mode.',
      inputs: inSingle('In'), outputs: out('Out'),
      params: [
        slider('tx', 'Translate X', -1, 1, 0.002, 0),
        slider('ty', 'Translate Y', -1, 1, 0.002, 0),
        slider('rotation', 'Rotate', -180, 180, 0.5, 0, '°'),
        slider('scale', 'Scale', 0.05, 8, 0.01, 1, 'x'),
        choice('wrap', 'Edge', WRAP, 'repeat'),
      ],
      compute(ctx, inp, p) {
        return I().transform(requireInput(inp, ctx), { tx: p.tx, ty: p.ty, rotation: p.rotation, scale: p.scale, wrap: p.wrap, aspect: ctx.aspect });
      },
    },
    {
      key: 'channels', label: 'Channel Ops', cat: 'modify', icon: '⧉',
      help: 'Grayscale, luma/alpha conversions, premultiply and alpha overrides.',
      inputs: inSingle('In'), outputs: out('Out'),
      params: [
        choice('mode', 'Mode', [{ value: 'grayscale', label: 'Grayscale' }, { value: 'lumaToAlpha', label: 'Luma to alpha' }, { value: 'alphaToLuma', label: 'Alpha to luma' }, { value: 'rToAlpha', label: 'Red to alpha' }, { value: 'premultiply', label: 'Premultiply' }, { value: 'unpremultiply', label: 'Unpremultiply' }, { value: 'opaque', label: 'Force alpha' }], 'grayscale'),
        bool('keepColor', 'Keep colour (luma→alpha)', true),
        slider('forceAlpha', 'Force alpha', 0, 1, 0.01, 1),
      ],
      compute(ctx, inp, p) {
        return I().channelOps(requireInput(inp, ctx), { mode: p.mode, keepColor: p.keepColor, forceAlpha: p.forceAlpha });
      },
    },
    {
      key: 'output', label: 'Final Output', cat: 'output', icon: '▶',
      help: 'Render target. PNG export and the big viewport both evaluate through this node.',
      inputs: inSingle('In'), outputs: out('Pass'),
      params: [],
      compute(ctx, inp) {
        return requireInput(inp, ctx);
      },
    },
  ];

  /** A missing input reads as a transparent black plate of the render size. */
  function requireInput(inputs, ctx, key) {
    const k = key || 'in';
    const tex = inputs[k];
    if (!tex) return new T(ctx.w, ctx.h);
    if (tex.w === ctx.w && tex.h === ctx.h) return tex;
    return new T(ctx.w, ctx.h).blitFrom(tex);
  }

  const byKey = new Map(DEFS.map((d) => [d.key, d]));

  const Nodes = {
    CATEGORIES,
    catColor,
    DEFS,
    BLEND_LABELS,
    get(key) { return byKey.get(key); },
    list() { return DEFS; },
    byCategory(cat) { return DEFS.filter((d) => d.cat === cat); },

    defaults(typeKey) {
      const def = byKey.get(typeKey);
      const p = {};
      if (def) for (const pd of def.params) p[pd.key] = pd.default;
      return p;
    },

    /* ------------------------------------------------- parameter widgets -- */

    _paramEls: new Map(),
    _reg(nodeId, key, el) {
      const k = nodeId + ':' + key;
      if (!this._paramEls.has(k)) this._paramEls.set(k, []);
      this._paramEls.get(k).push(el);
      return el;
    },
    _drop(nodeId) {
      for (const k of Array.from(this._paramEls.keys())) if (k.startsWith(nodeId + ':')) this._paramEls.delete(k);
    },
    /** Push the model value into every widget bound to this parameter. */
    syncParam(node) {
      for (const pd of (byKey.get(node.type) || { params: [] }).params) {
        const els = this._paramEls.get(node.id + ':' + pd.key);
        if (!els) continue;
        for (const item of els) {
          const v = node.params[pd.key];
          if (item.el === document.activeElement && (pd.type === 'slider' || pd.type === 'int' || pd.type === 'seed')) continue;
          if (item.el.type === 'checkbox') item.el.checked = !!v;
          else if (item.el.value !== String(v)) item.el.value = v;
          if (item.readout) item.readout.textContent = formatValue(v, pd);
        }
      }
    },

    /**
     * Build one labelled control row bound to a node parameter.
     * Used by both the node card and the inspector.
     */
    paramRow(node, pd, opts) {
      const o = opts || {};
      const onChange = o.onChange || (() => {});
      const commit = (v) => { onChange(node.id, pd.key, v); };
      const wrap = util.el('div', { class: 'p-row p-' + pd.type, dataset: { key: pd.key } });
      const label = util.el('label', { class: 'p-label', text: pd.label, attrs: { title: pd.help || pd.label } });
      const ctl = util.el('div', { class: 'p-ctl' });
      let el, readout = null;

      if (pd.type === 'slider' || pd.type === 'int' || pd.type === 'seed') {
        const range = util.el('input', { class: 'p-range', type: 'range', min: pd.min, max: pd.max, step: pd.step, value: node.params[pd.key] });
        const num = util.el('input', { class: 'p-num', type: 'number', min: pd.min, max: pd.max, step: pd.step, value: roundTo(node.params[pd.key], pd.step) });
        readout = util.el('span', { class: 'p-value', text: formatValue(node.params[pd.key], pd) });
        range.addEventListener('input', () => { num.value = range.value; commit(clampParam(pd, parseFloat(range.value))); });
        num.addEventListener('input', () => { const v = clampParam(pd, parseFloat(num.value)); range.value = v; commit(v); });
        num.addEventListener('blur', () => { num.value = roundTo(node.params[pd.key], pd.step); Nodes.syncParam(node); });
        ctl.appendChild(range);
        if (!o.compact) ctl.appendChild(num);
        if (pd.type === 'seed') {
          const dice = util.el('button', { class: 'p-dice', text: '⚄', attrs: { title: 'Randomise seed' } });
          dice.addEventListener('click', () => commit(Math.floor(Math.random() * 10000)));
          ctl.appendChild(dice);
        }
        el = range;
        ctl.appendChild(readout);
      } else if (pd.type === 'select') {
        const sel = util.el('select', { class: 'p-select' });
        for (const op of pd.options) sel.appendChild(util.el('option', { value: op.value, text: op.label, selected: op.value === node.params[pd.key] ? 'selected' : null }));
        sel.addEventListener('change', () => commit(sel.value));
        ctl.appendChild(sel);
        el = sel;
      } else if (pd.type === 'color') {
        const pick = util.el('input', { class: 'p-color', type: 'color', value: node.params[pd.key] });
        const hex = util.el('span', { class: 'p-hex', text: node.params[pd.key] });
        pick.addEventListener('input', () => { hex.textContent = pick.value; commit(pick.value); });
        ctl.appendChild(pick); ctl.appendChild(hex);
        el = pick;
      } else if (pd.type === 'bool') {
        const chk = util.el('input', { class: 'p-check', type: 'checkbox' });
        chk.checked = !!node.params[pd.key];
        chk.addEventListener('change', () => commit(chk.checked));
        ctl.appendChild(chk);
        el = chk;
      }

      Nodes._reg(node.id, pd.key, { el, readout });
      wrap.appendChild(label);
      wrap.appendChild(ctl);
      return wrap;
    },

    /* -------------------------------------------------------- card build -- */

    /**
     * Build the DOM card for a node instance. Returns handles the app needs:
     * root element, socket elements, thumbnail canvas and status bits.
     */
    buildCard(node, handlers) {
      const def = byKey.get(node.type);
      if (!def) throw new Error('Unknown node type: ' + node.type);
      const card = util.el('div', {
        class: 'node-card cat-' + def.cat + (node.disabled ? ' muted' : ''),
        dataset: { id: node.id, cat: def.cat },
      });
      card.style.setProperty('--cat', catColor(def.cat));

      const head = util.el('div', { class: 'nc-head', dataset: { drag: '1' } });
      head.appendChild(util.el('span', { class: 'nc-icon', text: def.icon }));
      const title = util.el('span', { class: 'nc-title', text: node.title || def.label, attrs: { title: def.help } });
      head.appendChild(title);
      const timeEl = util.el('span', { class: 'nc-time', text: '' });
      const btnPreview = util.el('button', { class: 'nc-btn', text: '◉', attrs: { title: 'Show in viewport (P)' } });
      const btnMute = util.el('button', { class: 'nc-btn', text: node.disabled ? '▶' : '⏻', attrs: { title: 'Mute / unmute (M)' } });
      head.appendChild(timeEl);
      head.appendChild(btnPreview);
      head.appendChild(btnMute);
      card.appendChild(head);

      const body = util.el('div', { class: 'nc-body' });

      const rows = Math.max(def.inputs.length, def.outputs.length);
      const io = util.el('div', { class: 'nc-io' });
      const sockets = new Map();
      for (let r = 0; r < rows; r++) {
        const row = util.el('div', { class: 'io-row' });
        const ip = def.inputs[r];
        if (ip) {
          const sk = util.el('span', { class: 'socket in', dataset: { io: 'in', key: ip.key, id: node.id } });
          sk.appendChild(util.el('span', { class: 'io-label left', text: ip.label }));
          row.appendChild(sk);
          sockets.set('in:' + ip.key, sk);
        }
        const op = def.outputs[r];
        if (op) {
          const sk = util.el('span', { class: 'socket out', dataset: { io: 'out', key: op.key, id: node.id } });
          sk.appendChild(util.el('span', { class: 'io-label right', text: op.label }));
          row.appendChild(sk);
          sockets.set('out:' + op.key, sk);
        }
        if (!ip && !op) row.classList.add('io-blank');
        io.appendChild(row);
      }
      body.appendChild(io);

      const thumbWrap = util.el('div', { class: 'nc-thumbwrap' });
      const thumb = util.el('canvas', { class: 'nc-thumb' });
      const badge = util.el('span', { class: 'nc-badge', text: '' });
      thumbWrap.appendChild(thumb);
      thumbWrap.appendChild(badge);
      body.appendChild(thumbWrap);

      const params = util.el('div', { class: 'nc-params' });
      for (const pd of def.params) {
        params.appendChild(Nodes.paramRow(node, pd, { compact: true, onChange: handlers ? handlers.onParam : undefined }));
      }
      if (def.params.length === 0) params.appendChild(util.el('div', { class: 'nc-noparams', text: def.key === 'output' ? 'graph render target' : 'no parameters' }));
      body.appendChild(params);
      card.appendChild(body);

      const err = util.el('div', { class: 'nc-error', text: '', hidden: true });
      card.appendChild(err);

      btnPreview.addEventListener('click', (e) => { e.stopPropagation(); if (handlers) handlers.onPreview(node.id); });
      btnMute.addEventListener('click', (e) => {
        e.stopPropagation();
        node.disabled = !node.disabled;
        api.setMuted(node.disabled);
        if (handlers) handlers.onMute(node.id, node.disabled);
      });
      title.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        const next = window.prompt('Node name', title.textContent);
        if (next != null && next.trim()) { node.title = next.trim(); title.textContent = node.title; if (handlers) handlers.onRename(node.id); }
      });

      const api = {
        root: card,
        sockets,
        thumb,
        timeEl,
        badge,
        errorEl: err,
        titleEl: title,
        paramsEl: params,
        setPreview(active) { card.classList.toggle('previewing', !!active); },
        setMuted(v) { card.classList.toggle('muted', !!v); btnMute.textContent = v ? '▶' : '⏻'; },
        setConnected(key, on) {
          const sk = sockets.get('in:' + key);
          if (sk) sk.classList.toggle('connected', on);
        },
        setStatus(text, kind) {
          err.hidden = !text;
          err.textContent = text || '';
          card.classList.toggle('errored', !!text);
          if (kind) badge.textContent = kind;
        },
        setTime(ms) { timeEl.textContent = ms == null ? '' : util.fmtMs(ms); },
      };
      return api;
    },
  };

  function roundTo(v, step) {
    if (!isFinite(v)) return 0;
    const s = Number(step) || 0.01;
    const dec = s >= 1 ? 0 : Math.min(6, Math.max(0, Math.ceil(-Math.log10(s))));
    return Number(v.toFixed(dec));
  }
  function clampParam(pd, v) {
    if (!isFinite(v)) return pd.default;
    return util.clamp(v, pd.min, pd.max);
  }
  function formatValue(v, pd) {
    if (pd.type === 'select') {
      const op = (pd.options || []).find((x) => x.value === v);
      return op ? op.label : String(v);
    }
    if (typeof v === 'boolean') return v ? 'on' : 'off';
    return util.fmtNum(v) + (pd.unit || '');
  }

  Nodes.roundTo = roundTo;
  Nodes.clampParam = clampParam;
  Nodes.formatValue = formatValue;
  Nodes.requireInput = requireInput;
  S.Nodes = Nodes;
})(typeof window !== 'undefined' ? window : globalThis);
