/* engine.js - graph model, DAG evaluation with memoisation, validation, presets. */
(function (global) {
  'use strict';

  const S = (global.Studio = global.Studio || {});
  const util = S.util;
  const T = util.Texture;
  const Nodes = S.Nodes;

  const ASPECTS = [
    { key: '16:9', w: 16, h: 9, label: '16:9 landscape' },
    { key: '4:3', w: 4, h: 3, label: '4:3 landscape' },
    { key: '1:1', w: 1, h: 1, label: '1:1 square' },
    { key: '3:4', w: 3, h: 4, label: '3:4 portrait' },
    { key: '9:16', w: 9, h: 16, label: '9:16 portrait' },
    { key: '21:9', w: 21, h: 9, label: '21:9 ultrawide' },
  ];
  const aspectOf = (key) => ASPECTS.find((a) => a.key === key) || ASPECTS[0];

  /** Long-edge based sizing so previews and exports keep the same framing. */
  function aspectSize(key, longEdge) {
    const a = aspectOf(key);
    if (a.w >= a.h) return { w: Math.round(longEdge), h: Math.max(1, Math.round((longEdge * a.h) / a.w)) };
    return { w: Math.max(1, Math.round((longEdge * a.w) / a.h)), h: Math.round(longEdge) };
  }

  /* ------------------------------------------------------------ graph model -- */

  function createGraph(opts) {
    const o = opts || {};
    return {
      format: 'node-studio-graph',
      version: 1,
      name: o.name || 'Untitled graph',
      aspect: o.aspect || '16:9',
      outputId: o.outputId || null,
      nodes: [],
      links: [],
      seq: 1,
    };
  }

  const nodeById = (g, id) => g.nodes.find((n) => n.id === id) || null;
  const linkById = (g, id) => g.links.find((l) => l.id === id) || null;

  const finite = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);

  function addNode(g, type, x, y, opts) {
    const def = Nodes.get(type);
    if (!def) throw new Error('Unknown node type: ' + type);
    const o = opts || {};
    const node = {
      id: o.id || 'n' + g.seq++,
      type,
      x: Math.round(finite(x, 0)),
      y: Math.round(finite(y, 0)),
      title: o.title || def.label,
      disabled: !!o.disabled,
      params: Object.assign(Nodes.defaults(type), o.params || {}),
    };
    if (g.nodes.some((n) => n.id === node.id)) node.id = 'n' + g.seq++;
    g.nodes.push(node);
    return node;
  }

  const inputLink = (g, nodeId, key) => g.links.find((l) => l.to === nodeId && l.toKey === key) || null;
  const outputLinks = (g, nodeId, key) => g.links.filter((l) => l.from === nodeId && (key == null || l.fromKey === key));

  function addLink(g, from, fromKey, to, toKey, opts) {
    const o = opts || {};
    if (from === to) return { error: 'A node cannot feed itself.' };
    const a = nodeById(g, from), b = nodeById(g, to);
    if (!a || !b) return { error: 'Missing node.' };
    const defA = Nodes.get(a.type), defB = Nodes.get(b.type);
    if (!defA || !defB) return { error: 'Unknown node type.' };
    if (!defA.outputs.some((s) => s.key === fromKey)) return { error: 'No such output socket: ' + fromKey };
    if (!defB.inputs.some((s) => s.key === toKey)) return { error: 'No such input socket: ' + toKey };
    if (!o.force && isAncestor(g, to, from)) return { error: 'That connection would close a loop.' };
    const existing = inputLink(g, to, toKey);
    if (existing) g.links = g.links.filter((l) => l !== existing);
    const link = { id: 'l' + g.seq++, from, fromKey, to, toKey };
    g.links.push(link);
    return { link, replaced: existing };
  }

  function removeLink(g, id) {
    const before = g.links.length;
    g.links = g.links.filter((l) => l.id !== id);
    return g.links.length < before;
  }

  function removeNode(g, id) {
    const n = nodeById(g, id);
    if (!n) return false;
    g.nodes = g.nodes.filter((x) => x.id !== id);
    g.links = g.links.filter((l) => l.from !== id && l.to !== id);
    if (g.outputId === id) g.outputId = null;
    return true;
  }

  /** True when `candidate` sits upstream of `nodeId` (isAncestor(g, a, b) == a is an ancestor of b). */
  function isAncestor(g, candidate, nodeId) {
    const stack = [nodeId];
    const seen = new Set();
    while (stack.length) {
      const cur = stack.pop();
      const ins = g.links.filter((l) => l.to === cur);
      for (const l of ins) {
        if (l.from === candidate) return true;
        if (!seen.has(l.from)) { seen.add(l.from); stack.push(l.from); }
      }
    }
    return false;
  }

  /** Every node upstream of id, including id itself. */
  function ancestorsOf(g, id) {
    const set = new Set([id]);
    const stack = [id];
    while (stack.length) {
      const cur = stack.pop();
      for (const l of g.links) {
        if (l.to !== cur || set.has(l.from)) continue;
        set.add(l.from);
        stack.push(l.from);
      }
    }
    return set;
  }

  /** Kahn topological sort; leftover nodes form the cycles. */
  function topo(g) {
    const indeg = new Map(g.nodes.map((n) => [n.id, 0]));
    const adj = new Map(g.nodes.map((n) => [n.id, []]));
    for (const l of g.links) {
      if (!indeg.has(l.from) || !indeg.has(l.to)) continue;
      indeg.set(l.to, indeg.get(l.to) + 1);
      adj.get(l.from).push(l.to);
    }
    const queue = g.nodes.filter((n) => indeg.get(n.id) === 0).map((n) => n.id);
    const order = [];
    const done = new Set();
    while (queue.length) {
      const id = queue.shift();
      order.push(id);
      done.add(id);
      for (const next of adj.get(id)) {
        indeg.set(next, indeg.get(next) - 1);
        if (indeg.get(next) === 0) queue.push(next);
      }
    }
    const cyclic = new Set(g.nodes.map((n) => n.id).filter((id) => !done.has(id)));
    return { order, cyclic };
  }

  /* -------------------------------------------------------------- evaluate -- */

  const createCache = () => ({ map: new Map(), hits: 0, misses: 0 });
  const clearCache = (cache) => { if (cache) { cache.map.clear(); cache.hits = 0; cache.misses = 0; } };

  /**
   * Evaluate the graph (or only the ancestors of `only`) at w x h.
   * Results: id -> { tex, ms, cached, error }. Memoisation is keyed on a
   * structural signature of each node's parameters plus its upstream signature,
   * so dragging one slider only recomputes the affected subtree.
   */
  function evaluate(g, opts) {
    const o = opts || {};
    const w = Math.max(1, Math.round(o.w || 256)), h = Math.max(1, Math.round(o.h || 256));
    const cache = o.cache || null;
    const { order, cyclic } = topo(g);
    const scope = o.only ? ancestorsOf(g, o.only) : null;
    const index = new Map(g.nodes.map((n) => [n.id, n]));
    const results = new Map();
    const sigs = new Map();
    const ctx = { w, h, aspect: w / h };
    const t0 = util.now();
    let computed = 0, hits = 0, errors = 0;

    for (const id of order) {
      const node = index.get(id);
      const def = Nodes.get(node.type);
      const inSpec = def ? def.inputs : [];
      let sigSrc = '';
      for (const spec of inSpec) {
        const l = inputLink(g, id, spec.key);
        sigSrc += '|' + spec.key + '=' + (l ? l.from + '/' + l.fromKey + '@' + (sigs.get(l.from) || '?') : '-');
      }
      const sig = util.hashString(node.type + '#' + (node.disabled ? 1 : 0) + '#' + stableJson(node.params) + sigSrc);
      sigs.set(id, sig);

      if (scope && !scope.has(id)) {
        // Out of scope but still needed as an upstream signature; no texture work.
        continue;
      }

      const inputs = {};
      let upstreamError = null;
      for (const spec of inSpec) {
        const l = inputLink(g, id, spec.key);
        if (!l) continue;
        const up = results.get(l.from);
        if (!up) { upstreamError = 'upstream not evaluated'; continue; }
        if (up.error) upstreamError = up.error;
        inputs[spec.key] = up.tex;
      }

      const key = id + '@' + w + 'x' + h + '@' + sig;
      if (cache && cache.map.has(key) && !upstreamError && !cyclic.has(id)) {
        const hit = cache.map.get(key);
        hits++;
        cache.hits++;
        results.set(id, { tex: hit.tex, ms: 0, cached: true, error: null });
        continue;
      }
      cache && cache.misses++;

      if (!def) {
        errors++;
        results.set(id, { tex: new T(w, h), ms: 0, cached: false, error: 'unknown node type "' + node.type + '"' });
        continue;
      }
      if (cyclic.has(id)) {
        errors++;
        results.set(id, { tex: new T(w, h), ms: 0, cached: false, error: 'cycle: remove a link to break the loop' });
        continue;
      }

      const t1 = util.now();
      try {
        let tex;
        if (node.disabled) {
          const first = inSpec.map((s) => inputs[s.key]).find((t2) => t2) || null;
          tex = first ? Nodes.requireInput({ in: first }, ctx, 'in') : new T(w, h);
        } else {
          tex = def.compute(ctx, inputs, node.params);
        }
        if (!(tex instanceof T)) throw new Error('node returned no texture');
        if (tex.w !== w || tex.h !== h) {
          const fixed = new T(w, h);
          fixed.blitFrom(tex);
          tex = fixed;
        }
        const ms = util.now() - t1;
        if (upstreamError && def.inputs.length) errors++;
        results.set(id, { tex, ms, cached: false, error: upstreamError ? 'upstream: ' + upstreamError : null });
        if (cache) cache.map.set(key, { tex, sig });
        computed++;
      } catch (err) {
        errors++;
        results.set(id, { tex: new T(w, h), ms: util.now() - t1, cached: false, error: String(err && err.message ? err.message : err) });
      }
    }

    // Nodes inside a cycle never entered `order`, so report them explicitly.
    for (const n of g.nodes) {
      if (!results.has(n.id) && (!scope || scope.has(n.id))) {
        errors++;
        results.set(n.id, { tex: new T(w, h), ms: 0, cached: false, error: 'cycle: node is part of a loop' });
      }
    }

    return {
      results,
      size: { w, h },
      stats: { computed, cached: hits, errors, ms: util.now() - t0, cyclic: Array.from(cyclic), size: w * h },
    };
  }

  /** Deterministic JSON for hashing: keys sorted so key order never invalidates a cache. */
  function stableJson(obj) {
    if (obj === null || typeof obj !== 'object') return JSON.stringify(obj) ?? 'null';
    if (Array.isArray(obj)) return '[' + obj.map(stableJson).join(',') + ']';
    return '{' + Object.keys(obj).sort().map((k) => JSON.stringify(k) + ':' + stableJson(obj[k])).join(',') + '}';
  }

  /* -------------------------------------------------------- (de)serialise -- */

  function serialize(g) {
    return {
      format: 'node-studio-graph',
      version: 1,
      name: g.name,
      aspect: g.aspect,
      outputId: g.outputId,
      nodes: g.nodes.map((n) => ({ id: n.id, type: n.type, x: n.x, y: n.y, title: n.title, disabled: !!n.disabled, params: Object.assign({}, n.params) })),
      links: g.links.map((l) => ({ id: l.id, from: l.from, fromKey: l.fromKey, to: l.to, toKey: l.toKey })),
      seq: g.seq,
    };
  }

  /** Rebuild a graph from foreign JSON, dropping anything that would not run. */
  function deserialize(input) {
    const warnings = [];
    let data = input;
    if (typeof input === 'string') {
      try { data = JSON.parse(input); } catch (e) { return { graph: null, warnings: ['Not valid JSON: ' + e.message] }; }
    }
    if (!data || typeof data !== 'object' || !Array.isArray(data.nodes)) return { graph: null, warnings: ['Missing a "nodes" array.'] };

    const g = createGraph({ name: typeof data.name === 'string' ? data.name : 'Imported graph', aspect: aspectOf(data.aspect).key });
    g.outputId = null;
    const wantedSeq = Number(data.seq) || 0;

    for (const raw of data.nodes) {
      if (!raw || !Nodes.get(raw.type)) { warnings.push('Dropped unknown node type "' + (raw && raw.type) + '"'); continue; }
      const node = addNode(g, raw.type, Number(raw.x) || 0, Number(raw.y) || 0, { title: raw.title, disabled: raw.disabled });
      if (typeof raw.id === 'string' && raw.id && !g.nodes.filter((n) => n !== node).some((n) => n.id === raw.id)) node.id = raw.id;
      const def = Nodes.get(raw.type);
      const params = raw.params && typeof raw.params === 'object' ? raw.params : {};
      for (const pd of def.params) {
        if (!(pd.key in params)) continue;
        const v = params[pd.key];
        if (pd.type === 'bool') node.params[pd.key] = !!v;
        else if (pd.type === 'slider' || pd.type === 'int' || pd.type === 'seed') node.params[pd.key] = Nodes.clampParam(pd, Number(v));
        else if (pd.type === 'select') node.params[pd.key] = pd.options.some((op) => op.value === v) ? v : pd.default;
        else if (pd.type === 'color') node.params[pd.key] = /^#[0-9a-fA-F]{6}$/.test(String(v)) ? String(v) : pd.default;
      }
    }

    const seenInput = new Set();
    for (const raw of data.links || []) {
      if (!raw) continue;
      if (!nodeById(g, raw.from) || !nodeById(g, raw.to)) { warnings.push('Dropped link with a missing endpoint'); continue; }
      const key = raw.to + ':' + raw.toKey;
      if (seenInput.has(key)) { warnings.push('Input ' + key + ' already fed; kept the first link'); continue; }
      const res = addLink(g, raw.from, raw.fromKey, raw.to, raw.toKey);
      if (res.error) { warnings.push('Dropped link ' + raw.from + ' -> ' + raw.to + ': ' + res.error); continue; }
      seenInput.add(key);
    }

    g.seq = Math.max(wantedSeq, g.seq);
    g.outputId = nodeById(g, data.outputId) ? data.outputId : (g.nodes.find((n) => n.type === 'output') || {}).id || null;
    return { graph: g, warnings };
  }

  /* --------------------------------------------------------------- presets -- */

  function buildPreset(spec) {
    const g = createGraph({ name: spec.name, aspect: spec.aspect });
    const idMap = new Map();
    for (const n of spec.nodes) {
      const node = addNode(g, n.type, n.x, n.y, { id: n.id, title: n.title, params: n.params, disabled: n.disabled });
      idMap.set(n.id, node.id);
    }
    for (const l of spec.links) {
      const res = addLink(g, idMap.get(l[0]), l[2] || 'out', idMap.get(l[1]), l[3] || 'in');
      if (res.error) throw new Error('Bad preset link ' + l[0] + '->' + l[1] + ': ' + res.error);
    }
    g.outputId = idMap.get(spec.output) || (g.nodes.find((n) => n.type === 'output') || {}).id || null;
    g.presetKey = spec.key;
    return g;
  }

  const PRESET_SPECS = [
    {
      key: 'nebula',
      name: 'Nebula grid (demo)',
      aspect: '16:9',
      output: 'n9',
      nodes: [
        { id: 'n1', type: 'noisePerlin', x: -1200, y: -320, title: 'Base nebula', params: { seed: 7, scale: 2.4, octaves: 6, persistence: 0.62, lacunarity: 2.1, ridged: true } },
        { id: 'n2', type: 'warp', x: -860, y: -320, title: 'Warp noise', params: { mode: 'sin', axis: 'y', strength: 0.06, frequency: 2, phase: 20, wrap: 'repeat' } },
        { id: 'n3', type: 'gradient', x: -520, y: -320, title: 'Ramp noise', params: { mode: 'linear', colorA: '#01060d', colorB: '#12867f', colorC: '#ffc857', stopB: 0.62, angle: 40 } },
        { id: 'n4', type: 'levels', x: -180, y: -320, title: 'Contrast', params: { inBlack: 0.44, inWhite: 0.94, gamma: 1.45, gainR: 1.02, gainB: 1.08 } },
        { id: 'n5', type: 'shape', x: -860, y: 160, title: 'Grid lines', params: { shape: 'grid', cells: 12, lineWidth: 0.01, feather: 0.004, color: '#9fe9ff' } },
        { id: 'n6', type: 'tint', x: -520, y: 180, title: 'Ink the grid', params: { mode: 'screen', color: '#2f86c0', opacity: 0.85 } },
        { id: 'n7', type: 'gradient', x: -180, y: 260, title: 'Vignette mask', params: { mode: 'radial', colorA: '#ffffff', colorB: '#a3a3a3', colorC: '#000000', stopB: 0.62, alphaFromLuminance: true } },
        { id: 'n8', type: 'blend', x: 180, y: -180, title: 'Composite', params: { op: 'screen', factor: 0.5 } },
        { id: 'n9', type: 'output', x: 520, y: -140, title: 'Final Output' },
      ],
      links: [
        ['n1', 'n2'], ['n2', 'n3', 'out', 'value'], ['n3', 'n4'], ['n4', 'n8', 'out', 'a'],
        ['n5', 'n6'], ['n6', 'n8', 'out', 'b'], ['n7', 'n8', 'out', 'mask'], ['n8', 'n9'],
      ],
    },
    {
      key: 'cells',
      name: 'Organic cells',
      aspect: '1:1',
      output: 'c6',
      nodes: [
        { id: 'c1', type: 'voronoi', x: -940, y: -300, title: 'Cell bodies', params: { seed: 21, cells: 9, jitter: 1, mode: 'f2f1', smoothing: 0.65 } },
        { id: 'c2', type: 'voronoi', x: -940, y: 200, title: 'Cell edges', params: { seed: 21, cells: 9, jitter: 1, mode: 'edges', lineWidth: 0.03 } },
        { id: 'c3', type: 'blend', x: -580, y: -160, title: 'Multiply edges', params: { op: 'multiply', factor: 1 } },
        { id: 'c7', type: 'levels', x: -580, y: 120, title: 'Stretch cells', params: { inBlack: 0.04, inWhite: 0.52, gamma: 1.05 } },
        { id: 'c4', type: 'gradient', x: -220, y: -180, title: 'Cell palette', params: { mode: 'linear', colorA: '#241463', colorB: '#9a5cff', colorC: '#ffe6ad', stopB: 0.5, angle: 120 } },
        { id: 'c5', type: 'blur', x: 140, y: -160, title: 'Soft bloom', params: { mode: 'bloom', radius: 0.03, amount: 0.9, threshold: 0.6 } },
        { id: 'c6', type: 'output', x: 480, y: -140, title: 'Final Output' },
      ],
      links: [
        ['c1', 'c3', 'out', 'a'], ['c2', 'c3', 'out', 'b'], ['c3', 'c7'], ['c7', 'c4', 'out', 'value'], ['c4', 'c5'], ['c5', 'c6'],
      ],
    },
    {
      key: 'ripples',
      name: 'Duotone ripples',
      aspect: '21:9',
      output: 'r8',
      nodes: [
        { id: 'r1', type: 'shape', x: -1080, y: 220, title: 'Ring warp map', params: { shape: 'ring', size: 0.42, lineWidth: 0.34, feather: 0.06, color: '#ffffff' } },
        { id: 'r2', type: 'noiseSimplex', x: -1080, y: -300, title: 'Turbulence', params: { seed: 33, scale: 5, octaves: 5, persistence: 0.55, ridged: false } },
        { id: 'r3', type: 'warp', x: -720, y: -180, title: 'Ripple warp', params: { mode: 'noise', axis: 'both', strength: 0.16, wrap: 'repeat' } },
        { id: 'r4', type: 'transform', x: -380, y: -180, title: 'Rotate', params: { rotation: 12, scale: 1.15, wrap: 'repeat' } },
        { id: 'r5', type: 'levels', x: -40, y: -180, title: 'Stretch', params: { inBlack: 0.22, inWhite: 0.9, gamma: 1.2 } },
        { id: 'r6', type: 'gradient', x: 300, y: -180, title: 'Duotone ramp', params: { mode: 'linear', colorA: '#071a2b', colorB: '#2a9d8f', colorC: '#ffd9a0', stopB: 0.58, angle: 90 } },
        { id: 'r7', type: 'blur', x: 640, y: -180, title: 'Soft bloom', params: { mode: 'bloom', radius: 0.02, amount: 0.7, threshold: 0.62 } },
        { id: 'r8', type: 'output', x: 980, y: -160, title: 'Final Output' },
      ],
      links: [
        ['r2', 'r3', 'out', 'in'], ['r1', 'r3', 'out', 'warp'], ['r3', 'r4'], ['r4', 'r5'],
        ['r5', 'r6', 'out', 'value'], ['r6', 'r7'], ['r7', 'r8'],
      ],
    },
  ];

  const PRESETS = PRESET_SPECS.map((s) => ({ key: s.key, name: s.name, aspect: s.aspect }));

  function preset(key) {
    const spec = PRESET_SPECS.find((s) => s.key === key) || PRESET_SPECS[0];
    return buildPreset(spec);
  }

  S.Engine = {
    ASPECTS,
    aspectOf,
    aspectSize,
    createGraph,
    nodeById,
    linkById,
    addNode,
    removeNode,
    addLink,
    removeLink,
    inputLink,
    outputLinks,
    isAncestor,
    ancestorsOf,
    topo,
    createCache,
    clearCache,
    evaluate,
    stableJson,
    serialize,
    deserialize,
    preset,
    PRESETS,
  };
})(typeof window !== 'undefined' ? window : globalThis);
