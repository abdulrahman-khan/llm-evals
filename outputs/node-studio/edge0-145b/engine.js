// engine.js
//
// Graph model, validation, and the DAG evaluator.
//
// Evaluation is pull-based and memoized. Every node gets a signature derived
// from its type, its parameters, and the signatures of its inputs; that
// signature is the cache key. So a parameter change invalidates exactly one
// subtree, a resolution change invalidates everything, and there is no manual
// dirty flag to forget.
//
// Type coercion happens at the socket boundary: an image arriving at a float
// socket becomes its mean luminance, and a float arriving at an image socket
// becomes a solid image. That keeps every node's compute() simple.

(function (global) {
  'use strict';

const {
  clamp01,
  createImage,
  getNodeType,
  imageToFloat,
  isFloat,
  isImage,
  sanitizeParams,
} = global.NF.nodes;

const GRAPH_VERSION = 1;

class GraphError extends Error {
  constructor(message, nodeId) {
    super(message);
    this.name = 'GraphError';
    this.nodeId = nodeId;
  }
}

// ---------------------------------------------------------------------------
// Ids
// ---------------------------------------------------------------------------

let idCounter = 0;

function makeId(prefix) {
  idCounter = (idCounter + 1) % 1000000;
  return `${prefix}${Date.now().toString(36)}${idCounter.toString(36)}`;
}

function uniqueId(graph, prefix) {
  const taken = new Set();
  for (const n of graph.nodes) taken.add(n.id);
  for (const e of graph.edges) taken.add(e.id);
  let id;
  do { id = makeId(prefix); } while (taken.has(id));
  return id;
}

// ---------------------------------------------------------------------------
// Graph construction
// ---------------------------------------------------------------------------

function createGraph() {
  return { version: GRAPH_VERSION, nodes: [], edges: [] };
}

function findNode(graph, id) {
  return graph.nodes.find((n) => n.id === id) || null;
}

function createNode(graph, type, x = 0, y = 0, params = {}) {
  const def = getNodeType(type);
  if (!def) throw new GraphError(`Unknown node type '${type}'`);
  return {
    id: uniqueId(graph, 'n'),
    type,
    x: Math.round(x),
    y: Math.round(y),
    title: def.label,
    collapsed: false,
    params: sanitizeParams(def, params),
  };
}

function addNode(graph, type, x, y, params) {
  const node = createNode(graph, type, x, y, params);
  graph.nodes.push(node);
  return node;
}

function removeNode(graph, id) {
  const index = graph.nodes.findIndex((n) => n.id === id);
  if (index < 0) return [];
  const removed = graph.edges.filter(
    (e) => e.from.node === id || e.to.node === id);
  graph.edges = graph.edges.filter(
    (e) => e.from.node !== id && e.to.node !== id);
  graph.nodes.splice(index, 1);
  return removed;
}

// Would an edge from `fromId` into `toId` close a cycle? Exactly when the
// destination can already reach the source by following edges downstream -
// then fromId -> toId -> ... -> fromId is a loop.
function wouldCreateCycle(graph, fromId, toId) {
  if (fromId === toId) return true;
  const downstream = new Map();
  for (const e of graph.edges) {
    if (!downstream.has(e.from.node)) downstream.set(e.from.node, []);
    downstream.get(e.from.node).push(e.to.node);
  }
  const stack = [toId];
  const seen = new Set();
  while (stack.length) {
    const id = stack.pop();
    if (id === fromId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const next of (downstream.get(id) || [])) stack.push(next);
  }
  return false;
}

// The path that would close the loop, for a readable rejection message.
function describeCycle(graph, fromId, toId) {
  const downstream = new Map();
  for (const e of graph.edges) {
    if (!downstream.has(e.from.node)) downstream.set(e.from.node, []);
    downstream.get(e.from.node).push(e.to.node);
  }
  const previous = new Map();
  const queue = [toId];
  const seen = new Set([toId]);
  while (queue.length) {
    const id = queue.shift();
    if (id === fromId) break;
    for (const next of (downstream.get(id) || [])) {
      if (seen.has(next)) continue;
      seen.add(next);
      previous.set(next, id);
      queue.push(next);
    }
  }
  if (!previous.has(fromId)) {
    return `${nodeLabel(graph, toId)} feeding back into ${nodeLabel(graph, fromId)} would close a loop`;
  }
  const path = [fromId];
  let cursor = fromId;
  while (previous.has(cursor)) {
    cursor = previous.get(cursor);
    path.unshift(cursor);
    if (path.length > 12) break;
  }
  return `${path.map((id) => nodeLabel(graph, id)).join(' → ')} → ${nodeLabel(graph, toId)}`;
}

function nodeLabel(graph, id) {
  const node = findNode(graph, id);
  return node ? node.title || node.type : id;
}

// Input sockets hold at most one edge, so connecting replaces whatever was
// there. Returns { ok, edge, replaced } or { ok: false, reason }.
function connect(graph, fromNode, fromKey, toNode, toKey) {
  const src = findNode(graph, fromNode);
  const dst = findNode(graph, toNode);
  if (!src || !dst) return { ok: false, reason: 'Missing node' };

  const srcDef = getNodeType(src.type);
  const dstDef = getNodeType(dst.type);
  if (!srcDef || !dstDef) return { ok: false, reason: 'Unknown node type' };

  if (!(srcDef.outputs || []).some((o) => o.key === fromKey))
    return { ok: false, reason: `${srcDef.label} has no output '${fromKey}'` };
  if (!(dstDef.inputs || []).some((i) => i.key === toKey))
    return { ok: false, reason: `${dstDef.label} has no input '${toKey}'` };

  if (wouldCreateCycle(graph, fromNode, toNode))
    return { ok: false, reason: `Cycle: ${describeCycle(graph, fromNode, toNode)}` };

  const existing = graph.edges.find(
    (e) => e.to.node === toNode && e.to.key === toKey);
  let replaced = null;
  if (existing) {
    if (existing.from.node === fromNode && existing.from.key === fromKey)
      return { ok: false, reason: 'Already connected' };
    replaced = existing;
    graph.edges = graph.edges.filter((e) => e.id !== existing.id);
  }

  const edge = {
    id: uniqueId(graph, 'e'),
    from: { node: fromNode, key: fromKey },
    to: { node: toNode, key: toKey },
  };
  graph.edges.push(edge);
  return { ok: true, edge, replaced };
}

function disconnect(graph, edgeId) {
  const before = graph.edges.length;
  graph.edges = graph.edges.filter((e) => e.id !== edgeId);
  return graph.edges.length < before;
}

function edgesFrom(graph, nodeId) {
  return graph.edges.filter((e) => e.from.node === nodeId);
}

// Kahn's algorithm. The result is the order in which the DAG is evaluated;
// anything left over after the queue empties is inside a cycle.
function topologicalOrder(graph) {
  const indegree = new Map();
  const outgoing = new Map();
  for (const n of graph.nodes) { indegree.set(n.id, 0); outgoing.set(n.id, []); }
  for (const e of graph.edges) {
    if (!indegree.has(e.to.node) || !outgoing.has(e.from.node)) continue;
    indegree.set(e.to.node, (indegree.get(e.to.node) || 0) + 1);
    outgoing.get(e.from.node).push(e.to.node);
  }
  // Sorted by x then y so the order reads left-to-right like the canvas.
  const queue = graph.nodes
    .filter((n) => indegree.get(n.id) === 0)
    .sort((a, b) => (a.x - b.x) || (a.y - b.y))
    .map((n) => n.id);
  const order = [];
  while (queue.length) {
    const id = queue.shift();
    order.push(id);
    for (const next of (outgoing.get(id) || [])) {
      indegree.set(next, indegree.get(next) - 1);
      if (indegree.get(next) === 0) {
        queue.push(next);
        queue.sort((a, b) => {
          const na = findNode(graph, a), nb = findNode(graph, b);
          return (na.x - nb.x) || (na.y - nb.y);
        });
      }
    }
  }
  const cyclic = new Set(graph.nodes.map((n) => n.id).filter((id) => !order.includes(id)));
  return { order, cyclic };
}

function findOutputNodes(graph) {
  return graph.nodes.filter((n) => n.type === 'output');
}

// The node the viewport renders: an explicit output node if one exists,
// otherwise the most recently added node that produces an image.
function defaultPreviewTarget(graph) {
  const outputs = findOutputNodes(graph);
  if (outputs.length) return outputs[0].id;
  const candidates = graph.nodes.filter((n) => {
    const def = getNodeType(n.type);
    return def && (def.outputs || []).some((o) => o.type === 'image');
  });
  return candidates.length ? candidates[candidates.length - 1].id : null;
}

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

function serializeGraph(graph) {
  return JSON.stringify({
    version: GRAPH_VERSION,
    app: 'node-forge',
    nodes: graph.nodes.map((n) => ({
      id: n.id, type: n.type, x: n.x, y: n.y,
      title: n.title, collapsed: !!n.collapsed, params: n.params,
    })),
    edges: graph.edges.map((e) => ({
      id: e.id, from: { node: e.from.node, key: e.from.key },
      to: { node: e.to.node, key: e.to.key },
    })),
  }, null, 2);
}

function deserializeGraph(input) {
  const warnings = [];
  let data = input;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return { graph: createGraph(), warnings: ['Empty JSON'] };
    try { data = JSON.parse(trimmed); }
    catch (e) { return { graph: createGraph(), warnings: [`Parse error: ${e.message}`] }; }
  }
  if (!data || typeof data !== 'object')
    return { graph: createGraph(), warnings: ['JSON is not an object'] };

  const rawNodes = Array.isArray(data.nodes) ? data.nodes : [];
  const rawEdges = Array.isArray(data.edges) ? data.edges : [];
  if (!rawNodes.length && !rawEdges.length)
    return { graph: createGraph(), warnings: ['No nodes in this JSON'] };

  const graph = createGraph();
  const idMap = new Map();

  for (const raw of rawNodes) {
    if (!raw || typeof raw !== 'object' || !raw.type) {
      warnings.push('Skipped a node without a type');
      continue;
    }
    const def = getNodeType(raw.type);
    if (!def) { warnings.push(`Unknown node type '${raw.type}', skipped`); continue; }
    let id = typeof raw.id === 'string' && raw.id ? raw.id : makeId('n');
    while (idMap.has(id)) id = makeId('n');
    const node = {
      id,
      type: raw.type,
      x: Number.isFinite(raw.x) ? Math.round(raw.x) : 0,
      y: Number.isFinite(raw.y) ? Math.round(raw.y) : 0,
      title: typeof raw.title === 'string' && raw.title ? raw.title : def.label,
      collapsed: raw.collapsed === true,
      params: sanitizeParams(def, raw.params),
    };
    graph.nodes.push(node);
    idMap.set(id, node);
  }

  for (const raw of rawEdges) {
    if (!raw || !raw.from || !raw.to) { warnings.push('Skipped a malformed edge'); continue; }
    const from = idMap.get(raw.from.node), to = idMap.get(raw.to.node);
    if (!from || !to) { warnings.push('Skipped an edge to a missing node'); continue; }
    const result = connect(graph, from.id, raw.from.key, to.id, raw.to.key);
    if (!result.ok) warnings.push(`Skipped edge: ${result.reason}`);
    if (result.edge && typeof raw.id === 'string' && raw.id) {
      const taken = new Set(graph.edges.map((e) => e.id));
      if (!taken.has(raw.id)) result.edge.id = raw.id;
    }
  }

  return { graph, warnings };
}

// Presets name their nodes with local keys; this resolves them to real ids.
function graphFromPreset(preset) {
  const graph = createGraph();
  const byKey = new Map();
  for (const spec of preset.nodes) {
    const node = addNode(graph, spec.type, spec.x, spec.y, spec.params);
    if (spec.title) node.title = spec.title;
    byKey.set(spec.key, node);
  }
  for (const spec of preset.edges) {
    const from = byKey.get(spec.from), to = byKey.get(spec.to);
    if (!from || !to) continue;
    connect(graph, from.id, spec.fromKey || 'image', to.id, spec.toKey || 'image');
  }
  return graph;
}

// ---------------------------------------------------------------------------
// Type coercion
// ---------------------------------------------------------------------------

function coerce(value, targetType, w, h) {
  if (targetType === 'float') {
    if (isFloat(value)) return value;
    if (isImage(value)) return imageToFloat(value);
    return 0;
  }
  if (isImage(value)) return value;
  const v = isFloat(value) ? clamp01(value) : 0;
  return createImage(w, h, v, v, v, 1);
}

function defaultInputValue(input, w, h) {
  // A float input with no default and no connection stays null, so a node can
  // tell "not connected" apart from "connected to zero". blur and sharpen
  // rely on that to fall back to their slider.
  if (input.type === 'float') {
    if (input.default === null || input.default === undefined) return null;
    return isFloat(input.default) ? input.default : 0;
  }
  if (input.default === null || input.default === undefined)
    return createImage(w, h, 0, 0, 0, 0);
  return coerce(input.default, 'image', w, h);
}

function outputBytes(outputs) {
  let bytes = 0;
  for (const v of Object.values(outputs)) {
    if (isImage(v)) bytes += v.data.byteLength;
  }
  return bytes;
}

function pickImage(outputs) {
  for (const v of Object.values(outputs)) {
    if (isImage(v)) return v;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------

class Engine {
  constructor(options = {}) {
    this.getNodeType = options.getNodeType || getNodeType;
    this.cache = new Map();
    this.budget = options.cacheBytes ?? (96 * 1024 * 1024);
    this.used = 0;
    this.lifetime = { evaluated: 0, hits: 0, misses: 0, evictions: 0 };
  }

  clearCache() {
    this.cache.clear();
    this.used = 0;
  }

  cacheBytes() {
    return this.used;
  }

  _store(key, entry) {
    this.cache.set(key, entry);
    this.used += entry.bytes;
    while (this.used > this.budget && this.cache.size > 1) {
      const oldest = this.cache.keys().next();
      if (oldest.done) break;
      const evicted = this.cache.get(oldest.value);
      this.cache.delete(oldest.value);
      this.used -= evicted.bytes;
      this.lifetime.evictions++;
    }
  }

  _touch(key, entry) {
    this.cache.delete(key);
    this.cache.set(key, entry);
  }

  // One evaluation pass at a fixed resolution. Results are memoized per node
  // inside the pass and shared with the global cache across passes.
  createPass(graph, w, h) {
    const byId = new Map();
    for (const n of graph.nodes) byId.set(n.id, n);

    const getDef = this.getNodeType;
    const signatureCache = new Map();
    const memo = new Map();
    const stack = new Set();
    const visiting = new Set();
    const stats = { evaluated: 0, hits: 0, misses: 0 };
    const engine = this;

    // One edge per input socket, resolved once. Input sockets hold at most one
    // edge, but a hand-edited graph can smuggle in more; resolving it here keeps
    // the signature and the evaluation looking at the same edge, which is what
    // makes the cycle guard trustworthy.
    const edgeByInput = new Map();
    for (const e of graph.edges) {
      const dst = byId.get(e.to.node);
      if (!dst || !byId.get(e.from.node)) continue;
      const dstDef = getDef(dst.type);
      if (!dstDef || !(dstDef.inputs || []).some((i) => i.key === e.to.key)) continue;
      if (!edgeByInput.has(e.to.node)) edgeByInput.set(e.to.node, new Map());
      edgeByInput.get(e.to.node).set(e.to.key, e);
    }

    function cycleError(id) {
      return new GraphError(
        `Cycle detected at '${nodeLabel(graph, id)}'. A node cannot feed into itself.`, id);
    }

    function signature(id) {
      const known = signatureCache.get(id);
      if (known !== undefined) return known;
      const node = byId.get(id);
      if (!node) throw new GraphError(`Graph references an unknown node '${id}'`, id);
      if (stack.has(id)) throw cycleError(id);
      const def = getDef(node.type);
      if (!def) throw new GraphError(`Unknown node type '${node.type}'`, id);
      stack.add(id);
      try {
        let sig = `${node.type}|${JSON.stringify(node.params)}`;
        for (const input of (def.inputs || [])) {
          const edge = edgeByInput.get(id)?.get(input.key);
          if (edge) {
            sig += `|${input.key}=${signature(edge.from.node)}:${edge.from.key}`;
          } else {
            sig += `|${input.key}=@${JSON.stringify(input.default ?? null)}`;
          }
        }
        signatureCache.set(id, sig);
        return sig;
      } finally {
        stack.delete(id);
      }
    }

    function evaluateNode(id) {
      const done = memo.get(id);
      if (done) {
        if (done.error) throw done.error;
        return done;
      }
      // Signature caching can miss a malformed graph that feeds an input from
      // two edges; this guard turns that into a clear error instead of a stack
      // overflow.
      if (visiting.has(id)) {
        const result = { id, error: cycleError(id) };
        memo.set(id, result);
        throw result.error;
      }

      let node, def;
      try {
        node = byId.get(id);
        if (!node) throw new GraphError(`Unknown node '${id}'`, id);
        def = getDef(node.type);
        if (!def) throw new GraphError(`Unknown node type '${node.type}'`, id);
      } catch (e) {
        const result = { id, error: e };
        memo.set(id, result);
        throw e;
      }

      visiting.add(id);
      try {
        let sig;
        try { sig = signature(id); }
        catch (e) {
          const result = { id, error: e };
          memo.set(id, result);
          throw e;
        }

        const key = `${sig}|${w}x${h}`;
        const cached = engine.cache.get(key);
        if (cached) {
          stats.hits++;
          engine.lifetime.hits++;
          engine._touch(key, cached);
          const result = { id, outputs: cached.outputs };
          memo.set(id, result);
          return result;
        }

        stats.misses++;
        engine.lifetime.misses++;

        const values = {};
        const edges = edgeByInput.get(id) || new Map();

        for (const input of (def.inputs || [])) {
          const edge = edges.get(input.key);
          try {
            if (edge) {
              const source = evaluateNode(edge.from.node);
              const raw = source.outputs[edge.from.key];
              if (raw === undefined)
                throw new GraphError(
                  `'${nodeLabel(graph, edge.from.node)}' has no output '${edge.from.key}'`, id);
              values[input.key] = coerce(raw, input.type, w, h);
            } else {
              values[input.key] = defaultInputValue(input, w, h);
            }
          } catch (e) {
            const result = { id, error: e };
            memo.set(id, result);
            throw e;
          }
        }

        let outputs;
        try {
          outputs = def.compute(values, node.params, { w, h, engine, node });
        } catch (e) {
          const result = { id, error: new GraphError(`${def.label}: ${e.message}`, id) };
          memo.set(id, result);
          throw e;
        }

        if (!outputs || typeof outputs !== 'object') {
          const result = { id, error: new GraphError(`${def.label} returned no outputs`, id) };
          memo.set(id, result);
          throw result.error;
        }

        const bytes = outputBytes(outputs);
        engine._store(key, { outputs, bytes });
        stats.evaluated++;
        engine.lifetime.evaluated++;

        const result = { id, outputs };
        memo.set(id, result);
        return result;
      } finally {
        visiting.delete(id);
      }
    }

    return {
      evaluateNode,
      stats,
      signatureOf: (id) => { try { return signature(id); } catch { return null; } },
    };
  }

  // Evaluate one node and return the image it produces.
  evaluate(graph, targetId, w, h) {
    const started = performance.now();
    const pass = this.createPass(graph, w, h);
    try {
      const result = pass.evaluateNode(targetId);
      return {
        image: pickImage(result.outputs),
        outputs: result.outputs,
        targetId,
        error: null,
        stats: { ...pass.stats, ms: performance.now() - started, w, h },
      };
    } catch (e) {
      return {
        image: null,
        outputs: null,
        targetId,
        error: e,
        stats: { ...pass.stats, ms: performance.now() - started, w, h },
      };
    }
  }

  // Evaluate every node once. Used for the live thumbnails on the node cards.
  evaluateAll(graph, w, h) {
    const started = performance.now();
    const pass = this.createPass(graph, w, h);
    const results = new Map();
    let firstError = null;
    for (const node of graph.nodes) {
      try {
        const result = pass.evaluateNode(node.id);
        results.set(node.id, { outputs: result.outputs, error: null });
      } catch (e) {
        results.set(node.id, { outputs: null, error: e });
        if (!firstError) firstError = e;
      }
    }
    return {
      results,
      error: firstError,
      stats: { ...pass.stats, ms: performance.now() - started, w, h },
    };
  }
}

  global.NF = global.NF || {};
  global.NF.engine = {
    GRAPH_VERSION, GraphError, makeId,
    createGraph, findNode, createNode, addNode, removeNode,
    wouldCreateCycle, describeCycle, nodeLabel,
    connect, disconnect, edgesFrom, topologicalOrder,
    findOutputNodes, defaultPreviewTarget,
    serializeGraph, deserializeGraph, graphFromPreset,
    coerce, Engine,
  };
})(window);
