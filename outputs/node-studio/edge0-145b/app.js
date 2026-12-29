// app.js
//
// Application layer: DOM, node cards, widgets, selection, history,
// persistence, and the preview pipeline. Wires and grid come from canvas.js,
// evaluation comes from engine.js, kernels come from nodes.js.

(function (global) {
  'use strict';

const Nodes = global.NF.nodes;
const {
  Engine,
  addNode,
  connect,
  createGraph,
  defaultPreviewTarget,
  deserializeGraph,
  disconnect,
  edgesFrom,
  findNode,
  graphFromPreset,
  makeId,
  removeNode,
  serializeGraph,
  topologicalOrder,
} = global.NF.engine;
const { Viewport, readTheme } = global.NF.canvas;

const STORAGE_GRAPH = 'node-forge:graph:v1';
const STORAGE_UI = 'node-forge:ui:v1';
const THUMB_RES = 128;
const SNAP_STEP = 20;
const HISTORY_LIMIT = 150;

// ---------------------------------------------------------------------------
// DOM handles
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);

const dom = {
  toolbar: document.querySelector('.toolbar'),
  palette: $('palette'),
  paletteList: $('paletteList'),
  paletteSearch: $('paletteSearch'),
  paletteEmpty: $('paletteEmpty'),
  btnClosePalette: $('btnClosePalette'),
  btnTogglePalette: $('btnTogglePalette'),

  viewport: $('viewport'),
  gridCanvas: $('gridCanvas'),
  nodesLayer: $('nodesLayer'),
  wireCanvas: $('wireCanvas'),
  selectionBox: $('selectionBox'),
  emptyHint: $('emptyHint'),
  hudZoom: $('hudZoom'),
  hudCursor: $('hudCursor'),

  presetSelect: $('presetSelect'),
  btnNew: $('btnNew'),
  btnDemo: $('btnDemo'),
  btnUndo: $('btnUndo'),
  btnRedo: $('btnRedo'),
  btnImportJson: $('btnImportJson'),
  btnExportJson: $('btnExportJson'),
  btnExportPng: $('btnExportPng'),
  fileInput: $('fileInput'),
  previewRes: $('previewRes'),
  exportRes: $('exportRes'),
  chkSnap: $('chkSnap'),
  chkGrid: $('chkGrid'),
  btnZoomOut: $('btnZoomOut'),
  btnZoomReset: $('btnZoomReset'),
  btnZoomIn: $('btnZoomIn'),
  btnFit: $('btnFit'),
  btnHelp: $('btnHelp'),

  outputCanvas: $('outputCanvas'),
  outputStage: $('outputStage'),
  outputInfo: $('outputInfo'),
  outputSource: $('outputSource'),
  btnOutputFit: $('btnOutputFit'),
  btnOutput1x: $('btnOutput1x'),
  btnOutputChecker: $('btnOutputChecker'),
  btnOutputCopy: $('btnOutputCopy'),
  footRes: $('footRes'),
  footTime: $('footTime'),
  footNodes: $('footNodes'),
  footCursor: $('footCursor'),

  inspector: $('inspector'),
  inspectorMeta: $('inspectorMeta'),
  inspectorParams: $('inspectorParams'),
  inspectorIO: $('inspectorIO'),
  inspectorNotes: $('inspectorNotes'),
  inspectorOrder: $('inspectorOrder'),
  btnInspectorPreview: $('btnInspectorPreview'),
  btnInspectorDuplicate: $('btnInspectorDuplicate'),
  btnInspectorDelete: $('btnInspectorDelete'),
  btnInspectorCollapse: $('btnInspectorCollapse'),

  toast: $('toast'),
  modal: $('modal'),
  modalBackdrop: $('modalBackdrop'),
  modalTitle: $('modalTitle'),
  modalClose: $('modalClose'),
  modalText: $('modalText'),
  modalNote: $('modalNote'),
  modalSecondary: $('modalSecondary'),
  modalApply: $('modalApply'),
};

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const engine = new Engine();
const theme = readTheme();

const app = {
  graph: createGraph(),
  selection: new Set(),
  previewTargetId: null,
  preview: { image: null, error: null, res: 512, ms: 0 },
  nodeViews: new Map(),
  snap: false,
  dragging: null,    // node drag state
  wireDrag: null,    // wire drag state
  hoveredSocket: null,
  lastDeleted: null,   // ids removed by the last delete, for selection on undo
};

let viewport = null;
let scratchCanvas = null;
let scratchCtx = null;
let outputCtx = null;
let history = { entries: [], index: 0 };
let historyTimer = null;
let thumbTimer = null;
let previewTimer = null;
let saveTimer = null;
let toastTimer = null;

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function clone(data) {
  if (typeof structuredClone === 'function') {
    try { return structuredClone(data); } catch { /* fall through */ }
  }
  return JSON.parse(JSON.stringify(data));
}

function roundTo(value, step) {
  return Math.round(value / step) * step;
}

function toast(message, kind = 'info', ms = 2800) {
  const el = dom.toast;
  el.textContent = message;
  el.dataset.kind = kind;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

function formatNumber(value) {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded);
}

// ---------------------------------------------------------------------------
// Node cards
// ---------------------------------------------------------------------------

function buildNodeCard(node) {
  const def = Nodes.getNodeType(node.type);
  if (!def) return null;

  const el = make('div', 'node');
  el.dataset.id = node.id;
  el.dataset.type = node.type;
  el.style.left = `${node.x}px`;
  el.style.top = `${node.y}px`;
  el.style.setProperty('--node-accent', def.categoryMeta.color);
  if (node.collapsed) el.classList.add('node--collapsed');

  const header = make('div', 'node__header');
  header.appendChild(make('span', 'node__icon', def.icon));
  const title = make('span', 'node__title', node.title || def.label);
  title.title = `${def.label}\n${def.description}`;
  header.appendChild(title);

  const previewButton = make('button', 'node__action node__action--preview', '▶');
  previewButton.title = 'Use this node as the live output source';
  previewButton.addEventListener('click', (e) => {
    e.stopPropagation();
    setPreviewTarget(node.id);
  });

  const collapseButton = make('button', 'node__action node__action--collapse', node.collapsed ? '▸' : '▾');
  collapseButton.title = 'Collapse / expand';
  collapseButton.addEventListener('click', (e) => {
    e.stopPropagation();
    node.collapsed = !node.collapsed;
    el.classList.toggle('node--collapsed', node.collapsed);
    collapseButton.textContent = node.collapsed ? '▸' : '▾';
    invalidateMeasurement(node.id);
    commitHistory('collapse');
    viewport.requestRender();
  });

  const removeButton = make('button', 'node__action node__action--remove', '✕');
  removeButton.title = 'Delete node';
  removeButton.addEventListener('click', (e) => {
    e.stopPropagation();
    app.selection.clear();
    app.selection.add(node.id);
    deleteSelection();
  });

  header.appendChild(previewButton);
  header.appendChild(collapseButton);
  header.appendChild(removeButton);

  title.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    startRename(node, title);
  });

  el.appendChild(header);

  const body = make('div', 'node__body');

  const previewArea = make('div', 'node__preview');
  const previewCanvas = make('canvas', 'node__thumbnail');
  previewCanvas.width = 220;
  previewCanvas.height = 88;
  const status = make('div', 'node__status', '…');
  const badge = make('span', 'node__badge', 'preview');
  badge.hidden = true;
  const outputTarget = make('button', 'node__output-target', '◉');
  outputTarget.title = 'Preview from this node';
  outputTarget.addEventListener('click', (e) => {
    e.stopPropagation();
    setPreviewTarget(node.id);
  });
  previewArea.appendChild(previewCanvas);
  previewArea.appendChild(badge);
  previewArea.appendChild(status);
  previewArea.appendChild(outputTarget);
  body.appendChild(previewArea);

  // Only the primary parameters live on the card; the inspector exposes the
  // full set. Keeping cards to a few rows is what makes a whole graph fit.
  const paramsWrap = make('div', 'node__params');
  for (const param of def.params || []) {
    if (param.primary) paramsWrap.appendChild(createParamWidget(def, param, node, 'node'));
  }
  const extra = (def.params || []).filter((p) => !p.primary).length;
  if (extra) {
    paramsWrap.appendChild(make('div', 'node__params-more', `${extra} more in the inspector`));
  }
  // Touching a control should also make the node the active selection, the
  // same way Blender does, without starting a drag.
  paramsWrap.addEventListener('pointerdown', (e) => {
    if (!app.selection.has(node.id)) {
      app.selection.clear();
      app.selection.add(node.id);
      refreshSelectionUI();
    }
  });
  previewArea.addEventListener('pointerdown', (e) => {
    if (!app.selection.has(node.id)) {
      app.selection.clear();
      app.selection.add(node.id);
      refreshSelectionUI();
    }
  });
  body.appendChild(paramsWrap);

  // Inputs on the left edge, outputs on the right edge, sharing the same
  // vertical band - the standard node editor arrangement.
  const sockets = make('div', 'node__sockets');
  const columnIn = make('div', 'node__sockets-col node__sockets-col--in');
  const columnOut = make('div', 'node__sockets-col node__sockets-col--out');
  const socketMap = new Map();

  function addSocketRow(dir, socket) {
    const row = make('div', `socket-row socket-row--${dir}`);
    const dot = make('span', `socket socket--${dir} socket--${socket.type}`);
    dot.dataset.node = node.id;
    dot.dataset.dir = dir;
    dot.dataset.key = socket.key;
    dot.dataset.type = socket.type;
    dot.title = `${socket.label} (${socket.type})${socket.help ? `\n${socket.help}` : ''}`;
    dot.addEventListener('pointerdown', (e) => onSocketPointerDown(e, node.id, dir, socket.key, socket.type));
    dot.addEventListener('pointerover', () => {
      app.hoveredSocket = { node: node.id, dir, key: socket.key, type: socket.type };
      if (app.wireDrag) dot.classList.add('socket--hover');
    });
    dot.addEventListener('pointerleave', () => {
      if (app.hoveredSocket && app.hoveredSocket.node === node.id && app.hoveredSocket.key === socket.key)
        app.hoveredSocket = null;
      dot.classList.remove('socket--hover');
    });
    socketMap.set(`${dir}:${socket.key}`, dot);

    const label = make('span', 'socket-row__label', socket.label);
    if (dir === 'in') { row.appendChild(dot); row.appendChild(label); }
    else { row.appendChild(label); row.appendChild(dot); }
    (dir === 'in' ? columnIn : columnOut).appendChild(row);
  }

  for (const input of def.inputs || []) addSocketRow('in', input);
  for (const output of def.outputs || []) addSocketRow('out', output);
  sockets.appendChild(columnIn);
  sockets.appendChild(columnOut);
  body.appendChild(sockets);

  el.appendChild(body);

  const view = {
    id: node.id,
    el,
    previewCanvas,
    previewCtx: previewCanvas.getContext('2d', { willReadFrequently: true }),
    badge,
    outputTarget,
    status,
    sockets: socketMap,
    widgets: new Map(),
    socketOffsets: new Map(),
    cardW: 0,
    cardH: 0,
    rectStale: true,
  };
  app.nodeViews.set(node.id, view);

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => invalidateMeasurement(node.id)).observe(el);
  }

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('.socket')) return;
    if (e.target.closest('input, select, button, .widget')) return;
    e.stopPropagation();
    startNodeDrag(e, node);
  });

  return el;
}

function invalidateMeasurement(id) {
  const view = app.nodeViews.get(id);
  if (view) view.rectStale = true;
}

function measureNode(id) {
  const view = app.nodeViews.get(id);
  if (!view || !view.el.isConnected) return;
  const zoom = viewport ? viewport.zoom : 1;
  const cardRect = view.el.getBoundingClientRect();
  view.cardW = cardRect.width / zoom;
  view.cardH = cardRect.height / zoom;
  const offsets = new Map();
  for (const [key, socketEl] of view.sockets) {
    const r = socketEl.getBoundingClientRect();
    offsets.set(key, {
      x: (r.left + r.width / 2 - cardRect.left) / zoom,
      y: (r.top + r.height / 2 - cardRect.top) / zoom,
    });
  }
  view.socketOffsets = offsets;
  view.rectStale = false;
}

function measureAll() {
  for (const id of app.nodeViews.keys()) measureNode(id);
}

function socketWorld(id, dir, key) {
  const view = app.nodeViews.get(id);
  if (!view) return null;
  const socketEl = view.sockets.get(`${dir}:${key}`);
  if (!socketEl || !socketEl.isConnected) return null;
  if (view.rectStale) measureNode(id);
  const offset = view.socketOffsets.get(`${dir}:${key}`);
  if (!offset) return null;
  const node = findNode(app.graph, id);
  if (!node) return null;
  return { x: node.x + offset.x, y: node.y + offset.y, type: socketEl.dataset.type };
}

function rebuildNodes() {
  dom.nodesLayer.innerHTML = '';
  app.nodeViews.clear();
  for (const node of app.graph.nodes) {
    const el = buildNodeCard(node);
    if (el) dom.nodesLayer.appendChild(el);
  }
  // Layout is not settled until the browser has laid out the cards, so
  // socket offsets are measured one frame later.
  requestAnimationFrame(() => {
    measureAll();
    updateSocketStates();
    viewport.requestRender();
    runThumbnails();
  });
  refreshEmptyHint();
}

function removeNodeView(id) {
  const view = app.nodeViews.get(id);
  if (!view) return;
  view.el.remove();
  app.nodeViews.delete(id);
}

// ---------------------------------------------------------------------------
// Parameter widgets (shared between node cards and the inspector)
// ---------------------------------------------------------------------------

function createParamWidget(def, param, node, variant) {
  const wrap = make('label', `widget widget--${param.type} widget--${variant}`);
  wrap.title = param.help || param.label;

  const labelEl = make('span', 'widget__label', param.label);
  const valueEl = make('span', 'widget__value');
  let input;
  let numberInput = null;
  let hexInput = null;

  if (param.type === 'toggle') {
    input = make('input');
    input.type = 'checkbox';
    input.className = 'widget__check';
    input.addEventListener('change', () => setParam(node, param.key, input.checked, { history: 'now' }));
  } else if (param.type === 'color') {
    input = make('input');
    input.type = 'color';
    input.className = 'widget__color';
    input.addEventListener('input', () => setParam(node, param.key, input.value, { history: 'debounce' }));
    if (variant === 'inspector') {
      hexInput = make('input');
      hexInput.type = 'text';
      hexInput.className = 'widget__hex';
      hexInput.spellcheck = false;
      hexInput.addEventListener('change', () => setParam(node, param.key, hexInput.value, { history: 'now' }));
    }
  } else if (param.type === 'select') {
    input = make('select');
    input.className = 'widget__select';
    for (const option of param.options) {
      const opt = make('option', null, option.label);
      opt.value = option.value;
      input.appendChild(opt);
    }
    input.addEventListener('change', () => setParam(node, param.key, input.value, { history: 'now' }));
  } else {
    input = make('input');
    input.type = 'range';
    input.className = 'widget__range';
    input.min = String(param.min);
    input.max = String(param.max);
    input.step = String(param.step);
    input.addEventListener('input', () => setParam(node, param.key, Number(input.value), { history: 'debounce' }));
    if (variant === 'inspector') {
      numberInput = make('input');
      numberInput.type = 'number';
      numberInput.className = 'widget__number';
      numberInput.min = String(param.min);
      numberInput.max = String(param.max);
      numberInput.step = String(param.step);
      numberInput.addEventListener('change', () => {
        const value = Number(numberInput.value);
        if (Number.isFinite(value)) setParam(node, param.key, value, { history: 'now' });
      });
    }
  }

  if (variant === 'node') {
    // One dense line on the card: label, control, live value.
    if (param.type === 'toggle') { wrap.appendChild(input); wrap.appendChild(labelEl); }
    else {
      wrap.appendChild(labelEl);
      wrap.appendChild(input);
      if (param.type === 'slider') wrap.appendChild(valueEl);
    }
  } else {
    // Stacked, with a help line, in the inspector.
    const head = make('div', 'widget__head');
    head.appendChild(labelEl);
    if (param.type === 'slider') head.appendChild(valueEl);
    wrap.appendChild(head);
    wrap.appendChild(input);
    if (numberInput) wrap.appendChild(numberInput);
    if (hexInput) wrap.appendChild(hexInput);
    if (param.help) wrap.appendChild(make('div', 'widget__help', param.help));
  }

  const setValue = (value) => {
    if (input.type === 'range') {
      input.value = String(value);
      valueEl.textContent = formatNumber(value);
      if (numberInput) numberInput.value = formatNumber(value);
    } else if (input.type === 'color') {
      const hex = Nodes.toHex(Nodes.parseColor(value));
      input.value = hex;
      if (hexInput) hexInput.value = hex;
    } else if (input.type === 'checkbox') {
      input.checked = value === true || value === 'true';
    } else {
      input.value = String(value);
    }
  };
  setValue(node.params[param.key]);

  const view = app.nodeViews.get(node.id);
  if (view) {
    if (!view.widgets.has(param.key)) view.widgets.set(param.key, []);
    view.widgets.get(param.key).push(setValue);
  }
  return wrap;
}

function syncWidgets(node, key) {
  const view = app.nodeViews.get(node.id);
  if (!view) return;
  for (const setValue of (view.widgets.get(key) || [])) setValue(node.params[key]);
}

function setParam(node, key, value, options = {}) {
  const def = Nodes.getNodeType(node.type);
  const param = Nodes.paramByKey(def, key);
  if (!param) return;
  let sanitized = value;
  if (param.type === 'slider') {
    const n = Number(value);
    sanitized = Number.isFinite(n) ? Math.min(param.max, Math.max(param.min, n)) : param.default;
  } else if (param.type === 'color') {
    sanitized = Nodes.toHex(Nodes.parseColor(value));
  } else if (param.type === 'toggle') {
    sanitized = value === true || value === 'true';
  } else if (param.type === 'select') {
    sanitized = param.options.some((o) => o.value === value) ? value : param.default;
  }
  if (node.params[key] === sanitized) return;
  node.params[key] = sanitized;

  syncWidgets(node, key);
  scheduleThumbnails();
  schedulePreview();
  scheduleAutoSave();

  if (options.history === 'now') commitHistory(`param ${key}`);
  else if (options.history === 'debounce') {
    clearTimeout(historyTimer);
    historyTimer = setTimeout(() => commitHistory(`param ${key}`), 500);
  }
}

// ---------------------------------------------------------------------------
// Selection
// ---------------------------------------------------------------------------

function setSelection(ids, additive = false) {
  if (!additive) app.selection.clear();
  for (const id of ids) app.selection.add(id);
  refreshSelectionUI();
  viewport.requestRender();
}

function toggleSelection(id) {
  if (app.selection.has(id)) app.selection.delete(id);
  else app.selection.add(id);
  refreshSelectionUI();
  viewport.requestRender();
}

function refreshSelectionUI() {
  for (const [id, view] of app.nodeViews) {
    view.el.classList.toggle('node--selected', app.selection.has(id));
    const isTarget = app.previewTargetId === id;
    view.el.classList.toggle('node--preview', isTarget);
    view.badge.hidden = !isTarget;
  }
  updateSocketStates();
  updateInspector();
  updateFooter();
}

// Fill in the sockets that currently carry a connection so a wired graph
// reads at a glance. Socket keys inside a card are "dir:socketKey".
function updateSocketStates() {
  const used = new Set();
  for (const edge of app.graph.edges) {
    used.add(`out:${edge.from.key}`);
    used.add(`in:${edge.to.key}`);
  }
  for (const view of app.nodeViews.values()) {
    for (const [key, socketEl] of view.sockets) {
      socketEl.classList.toggle('socket--connected', used.has(key));
    }
  }
}

function nodeBoundsAll() {
  const nodes = app.graph.nodes;
  if (!nodes.length) return null;
  let x = Infinity, y = Infinity, w = -Infinity, h = -Infinity;
  for (const node of nodes) {
    const view = app.nodeViews.get(node.id);
    if (!view) continue;
    if (view.rectStale) measureNode(node.id);
    const cw = view.cardW || 240, ch = view.cardH || 100;
    x = Math.min(x, node.x); y = Math.min(y, node.y);
    w = Math.max(w, node.x + cw); h = Math.max(h, node.y + ch);
  }
  if (!Number.isFinite(x)) return null;
  return { x, y, w: w - x, h: h - y };
}

function selectInRect(rect, additive) {
  const matches = [];
  for (const node of app.graph.nodes) {
    const view = app.nodeViews.get(node.id);
    if (!view) continue;
    if (view.rectStale) measureNode(node.id);
    const bounds = {
      x: node.x, y: node.y,
      w: view.cardW || 240, h: view.cardH || 100,
    };
    const intersects = rect.w < 2 && rect.h < 2
      ? pointInRect(bounds, rect.x, rect.y)
      : rectsIntersect(bounds, rect);
    if (intersects) matches.push(node.id);
  }
  setSelection(matches, additive);
}

function rectsIntersect(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function pointInRect(rect, x, y) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

function clearSelection() {
  app.selection.clear();
  refreshSelectionUI();
}

// ---------------------------------------------------------------------------
// Node drag
// ---------------------------------------------------------------------------

function startNodeDrag(event, node) {
  const p = viewport.localPoint(event);
  const startWorld = viewport.screenToWorld(p.x, p.y);

  if (event.shiftKey) {
    toggleSelection(node.id);
    if (!app.selection.has(node.id)) return;
  } else if (!app.selection.has(node.id)) {
    setSelection([node.id]);
  }

  const starts = new Map();
  for (const id of app.selection) {
    const n = findNode(app.graph, id);
    if (n) starts.set(id, { x: n.x, y: n.y });
  }

  app.dragging = {
    pointerId: event.pointerId,
    startWorld,
    starts,
    moved: false,
  };
  for (const id of app.selection) {
    const view = app.nodeViews.get(id);
    if (view) view.el.classList.add('node--dragging');
  }

  const onMove = (e) => {
    if (!app.dragging) return;
    const q = viewport.localPoint(e);
    const world = viewport.screenToWorld(q.x, q.y);
    let dx = world.x - app.dragging.startWorld.x;
    let dy = world.y - app.dragging.startWorld.y;
    if (app.snap) { dx = roundTo(dx, SNAP_STEP); dy = roundTo(dy, SNAP_STEP); }
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) app.dragging.moved = true;
    for (const [id, start] of app.dragging.starts) {
      const n = findNode(app.graph, id);
      const view = app.nodeViews.get(id);
      if (!n || !view) continue;
      n.x = Math.round(start.x + dx);
      n.y = Math.round(start.y + dy);
      view.el.style.left = `${n.x}px`;
      view.el.style.top = `${n.y}px`;
    }
    viewport.requestRender();
  };

  const onUp = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    for (const id of app.selection) {
      const view = app.nodeViews.get(id);
      if (view) view.el.classList.remove('node--dragging');
    }
    if (app.dragging && app.dragging.moved) commitHistory('move node');
    app.dragging = null;
    scheduleAutoSave();
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
}

// ---------------------------------------------------------------------------
// Wire drag
// ---------------------------------------------------------------------------

function onSocketPointerDown(event, nodeId, dir, key, type) {
  event.preventDefault();
  event.stopPropagation();

  // Alt-click tears the connection off the socket.
  if (event.altKey) {
    const removed = removeSocketConnections(nodeId, dir, key);
    if (removed) {
      commitHistory('disconnect');
      scheduleThumbnails();
      schedulePreview();
      updateInspector();
      viewport.requestRender();
      toast('Disconnected', 'info', 1400);
    }
    return;
  }

  app.wireDrag = {
    node: nodeId, dir, key, type,
    pointerId: event.pointerId,
    moved: false,
  };
  viewport.dragPreview = {
    from: { node: nodeId, dir, key, type },
    world: { x: 0, y: 0 },
    targetType: null,
    ok: false,
  };
  dom.viewport.classList.add('viewport--wiring');
  highlightCompatible(dir, type);

  const onMove = (e) => {
    if (!app.wireDrag) return;
    const p = viewport.localPoint(e);
    const world = viewport.screenToWorld(p.x, p.y);
    viewport.dragPreview.world = world;
    viewport.dragPreview.screen = p;
    app.wireDrag.moved = true;
    const hovered = app.hoveredSocket;
    const compatible = hovered && hovered.node !== nodeId && hovered.dir !== dir;
    viewport.dragPreview.targetType = compatible ? hovered.type : null;
    viewport.dragPreview.ok = !!compatible;
    viewport.requestRender();
  };

  const onUp = (e) => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    const drag = app.wireDrag;
    clearHighlights();
    dom.viewport.classList.remove('viewport--wiring');
    viewport.dragPreview = null;
    app.wireDrag = null;

    if (!drag) return;
    let target = app.hoveredSocket;
    if (!target) {
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const socketEl = hit && hit.closest ? hit.closest('.socket') : null;
      if (socketEl) {
        target = {
          node: socketEl.dataset.node, dir: socketEl.dataset.dir,
          key: socketEl.dataset.key, type: socketEl.dataset.type,
        };
      }
    }
    if (!target || target.node === drag.node || target.dir === drag.dir) {
      viewport.requestRender();
      return;
    }

    const from = drag.dir === 'out' ? { node: drag.node, key: drag.key } : target;
    const to = drag.dir === 'out' ? target : { node: drag.node, key: drag.key };
    const result = connect(app.graph, from.node, from.key, to.node, to.key);
    if (result.ok) {
      if (result.replaced) toast('Replaced the existing connection on that input', 'info', 1800);
      commitHistory('connect');
      scheduleThumbnails();
      schedulePreview();
      updateInspector();
      updateExecutionOrder();
    } else {
      toast(result.reason, 'error', 3600);
    }
    viewport.requestRender();
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
}

function removeSocketConnections(nodeId, dir, key) {
  let changed = false;
  if (dir === 'in') {
    const edge = app.graph.edges.find((e) => e.to.node === nodeId && e.to.key === key);
    if (edge && disconnect(app.graph, edge.id)) changed = true;
  } else {
    const before = app.graph.edges.length;
    app.graph.edges = app.graph.edges.filter(
      (e) => !(e.from.node === nodeId && e.from.key === key));
    changed = app.graph.edges.length < before;
  }
  if (changed) {
    scheduleAutoSave();
    updateExecutionOrder();
  }
  return changed;
}

function highlightCompatible(dir, sourceType) {
  for (const view of app.nodeViews.values()) {
    for (const [key, socketEl] of view.sockets) {
      if (key.startsWith(`${dir}:`)) continue;
      socketEl.classList.add('socket--compatible');
      // Different socket types still connect - the engine coerces them -
      // but it is worth showing that a conversion is happening.
      socketEl.classList.toggle('socket--coerce', socketEl.dataset.type !== sourceType);
    }
  }
}

function clearHighlights() {
  for (const view of app.nodeViews.values()) {
    for (const socketEl of view.sockets.values()) {
      socketEl.classList.remove('socket--compatible', 'socket--coerce', 'socket--hover');
    }
  }
}

// ---------------------------------------------------------------------------
// Graph mutation
// ---------------------------------------------------------------------------

function addNodeTypeAt(type, worldX, worldY, { select = true, historyLabel = 'add node', place = true } = {}) {
  const x = place ? freeSpot(worldX, worldY) : { x: worldX, y: worldY };
  const node = addNode(app.graph, type, x.x, x.y);
  const el = buildNodeCard(node);
  if (el) dom.nodesLayer.appendChild(el);
  requestAnimationFrame(() => {
    measureNode(node.id);
    viewport.requestRender();
  });
  if (select) setSelection([node.id]);
  commitHistory(historyLabel);
  scheduleThumbnails();
  schedulePreview();
  scheduleAutoSave();
  refreshEmptyHint();
  updateExecutionOrder();
  return node;
}

// Palette clicks all target the center of the view. Stepping away from an
// occupied spot keeps a second node from landing invisibly behind the first.
// Palette clicks must not land on top of an existing card. Cards are
// measured after they mount, so an unmeasured node uses a generous fallback.
function cardSize(node) {
  const view = app.nodeViews.get(node.id);
  return { w: view?.cardW || 320, h: view?.cardH || 190 };
}

function freeSpot(x, y) {
  const step = 34;
  for (let i = 0; i < 40; i++) {
    const cand = { x: Math.round(x + i * step), y: Math.round(y + i * step) };
    const overlaps = app.graph.nodes.some((n) => {
      const { w, h } = cardSize(n);
      return cand.x < n.x + w && cand.x + 320 > n.x && cand.y < n.y + h && cand.y + 190 > n.y;
    });
    if (!overlaps) return cand;
  }
  return { x: Math.round(x), y: Math.round(y) };
}

function addNodeAtViewportCenter(type) {
  const center = viewport.screenToWorld(viewport.size.w / 2, viewport.size.h / 2);
  return addNodeTypeAt(type, center.x - 110, center.y - 24);
}

function deleteSelection() {
  if (!app.selection.size) return;
  const ids = [...app.selection];
  for (const id of ids) {
    removeNodeView(id);
    removeNode(app.graph, id);
  }
  app.selection.clear();
  // Remember what was removed so undoing a delete puts the selection back on
  // the nodes that came back, even when the history entry predates Ctrl+A.
  app.lastDeleted = ids;
  if (app.previewTargetId && ids.includes(app.previewTargetId)) {
    app.previewTargetId = defaultPreviewTarget(app.graph);
  }
  commitHistory('delete nodes');
  scheduleThumbnails();
  schedulePreview();
  scheduleAutoSave();
  refreshSelectionUI();
  refreshEmptyHint();
  updateExecutionOrder();
  toast(`Deleted ${ids.length} node${ids.length > 1 ? 's' : ''}`, 'info', 1600);
}

function duplicateSelection() {
  if (!app.selection.size) return;
  const copies = [];
  const remap = new Map();
  for (const id of app.selection) {
    const source = findNode(app.graph, id);
    if (!source) continue;
    const copy = {
      id: makeId('n'),
      type: source.type,
      x: source.x + 28,
      y: source.y + 28,
      title: source.title,
      collapsed: source.collapsed,
      params: clone(source.params),
    };
    app.graph.nodes.push(copy);
    remap.set(id, copy.id);
    copies.push(copy);
  }
  // Copy the edges that arrive at a duplicated node. Sources outside the
  // selection keep feeding the copy, so a duplicated node is immediately
  // live instead of arriving disconnected.
  for (const edge of app.graph.edges) {
    if (!remap.has(edge.to.node)) continue;
    app.graph.edges.push({
      id: makeId('e'),
      from: { node: remap.get(edge.from.node) ?? edge.from.node, key: edge.from.key },
      to: { node: remap.get(edge.to.node), key: edge.to.key },
    });
  }
  for (const copy of copies) {
    const el = buildNodeCard(copy);
    if (el) dom.nodesLayer.appendChild(el);
  }
  requestAnimationFrame(() => {
    for (const copy of copies) measureNode(copy.id);
    viewport.requestRender();
  });
  setSelection(copies.map((c) => c.id));
  commitHistory('duplicate');
  scheduleThumbnails();
  schedulePreview();
  scheduleAutoSave();
  updateExecutionOrder();
}

function setPreviewTarget(id) {
  app.previewTargetId = id;
  refreshSelectionUI();
  schedulePreview(0);
  updateOutputSource();
}

function replaceGraph(graph, label, { fit = false } = {}) {
  const previousTarget = app.previewTargetId;
  app.graph = graph;
  app.selection.clear();
  // Keep an explicit preview choice across a replacement only when that node
  // still exists (a preset switch rebuilds every id, so this usually falls
  // back to the output node).
  app.previewTargetId = findNode(graph, previousTarget) || defaultPreviewTarget(graph);
  rebuildNodes();
  commitHistory(label);
  scheduleAutoSave();
  scheduleThumbnails(0);
  schedulePreview(0);
  refreshEmptyHint();
  updateExecutionOrder();
  updateFooter();
  if (fit && graph.nodes.length) {
    requestAnimationFrame(() => {
      measureAll();
      viewport.fitTo(nodeBoundsAll(), 40);
    });
  }
}

function loadPreset(presetId, { fit = true } = {}) {
  const preset = Nodes.getPreset(presetId);
  replaceGraph(graphFromPreset(preset), `preset: ${preset.label}`, { fit });
  toast(`Loaded "${preset.label}" (${preset.nodes.length} nodes)`, 'info', 2200);
}

function newGraph() {
  replaceGraph(createGraph(), 'new graph');
  viewport.centerOn(0, 0, 1);
  toast('New graph', 'info', 1400);
}

function refreshEmptyHint() {
  dom.emptyHint.hidden = app.graph.nodes.length > 0;
}

// ---------------------------------------------------------------------------
// Thumbnails
// ---------------------------------------------------------------------------

function ensureScratch() {
  if (scratchCanvas) return;
  scratchCanvas = document.createElement('canvas');
  scratchCanvas.width = THUMB_RES;
  scratchCanvas.height = THUMB_RES;
  scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
}

function scheduleThumbnails(delay = 80) {
  clearTimeout(thumbTimer);
  thumbTimer = setTimeout(runThumbnails, delay);
}

function runThumbnails() {
  ensureScratch();
  if (!app.graph.nodes.length) return;
  const { results, error } = engine.evaluateAll(app.graph, THUMB_RES, THUMB_RES);
  for (const node of app.graph.nodes) {
    const view = app.nodeViews.get(node.id);
    if (!view) continue;
    const entry = results.get(node.id);
    drawThumbnail(view, entry, error);
  }
  updateFooter();
}

function drawThumbnail(view, entry, globalError) {
  const ctx = view.previewCtx;
  const canvas = view.previewCanvas;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!entry || entry.error) {
    const message = (entry && entry.error ? entry.error.message : globalError?.message) || 'no result';
    view.el.classList.add('node--error');
    view.status.hidden = false;
    view.status.textContent = message.length > 90 ? message.slice(0, 87) + '…' : message;
    ctx.fillStyle = 'rgba(245,106,106,0.16)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = 'rgba(245,106,106,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(12, 12); ctx.lineTo(canvas.width - 12, canvas.height - 12);
    ctx.moveTo(canvas.width - 12, 12); ctx.lineTo(12, canvas.height - 12);
    ctx.stroke();
    return;
  }

  view.el.classList.remove('node--error');
  view.status.hidden = true;

  const image = pickImageFromOutputs(entry.outputs);
  if (!image) {
    drawFloatMeter(ctx, canvas, entry.outputs);
    return;
  }

  scratchCtx.putImageData(Nodes.toImageData(image), 0, 0);
  // Cover fit: draw a square whose side is the preview width and let the
  // preview area clip it, so the thumbnail fills the card instead of sitting
  // in empty bands.
  const side = canvas.width;
  ctx.drawImage(
    scratchCanvas, 0, 0, THUMB_RES, THUMB_RES,
    0, (canvas.height - side) / 2, side, side);
}

function pickImageFromOutputs(outputs) {
  if (!outputs) return null;
  for (const v of Object.values(outputs)) {
    if (Nodes.isImage(v)) return v;
  }
  return null;
}

function drawFloatMeter(ctx, canvas, outputs) {
  let value = 0;
  for (const v of Object.values(outputs)) {
    if (Nodes.isFloat(v)) { value = v; break; }
  }
  const width = canvas.width, height = canvas.height;
  const t = Math.min(1, Math.max(0, value));
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.fillRect(10, height / 2 - 6, width - 20, 12);
  ctx.fillStyle = '#f0c674';
  ctx.fillRect(10, height / 2 - 6, (width - 20) * t, 12);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.strokeRect(9.5, height / 2 - 6.5, width - 18, 13);
  ctx.fillStyle = 'rgba(230,233,239,0.85)';
  ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(formatNumber(value), width / 2, height / 2 - 12);
}

// ---------------------------------------------------------------------------
// Live preview
// ---------------------------------------------------------------------------

function schedulePreview(delay = 90) {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(runPreview, delay);
}

function runPreview() {
  const res = Number(dom.previewRes.value) || 512;
  app.preview.res = res;
  // A stale target (its node was deleted) falls back to the output node.
  if (app.previewTargetId && !findNode(app.graph, app.previewTargetId)) {
    app.previewTargetId = null;
  }
  const target = app.previewTargetId || defaultPreviewTarget(app.graph);
  app.previewTargetId = target;
  updateOutputSource();

  if (!target) {
    dom.outputInfo.hidden = false;
    dom.outputInfo.textContent = 'Add an Output node (or any node) to see the result';
    clearOutputCanvas();
    app.preview.image = null;
    updateFooter();
    return;
  }

  const result = engine.evaluate(app.graph, target, res, res);
  app.preview.error = result.error;
  app.preview.ms = result.stats.ms;

  if (result.error) {
    dom.outputInfo.hidden = false;
    dom.outputInfo.textContent = result.error.message;
    clearOutputCanvas();
    app.preview.image = null;
  } else {
    dom.outputInfo.hidden = true;
    app.preview.image = result.image;
    drawOutput(result.image);
  }
  updateFooter();
}

function clearOutputCanvas() {
  outputCtx.clearRect(0, 0, dom.outputCanvas.width, dom.outputCanvas.height);
}

function drawOutput(image) {
  const canvas = dom.outputCanvas;
  if (canvas.width !== image.w || canvas.height !== image.h) {
    canvas.width = image.w;
    canvas.height = image.h;
  }
  outputCtx.putImageData(Nodes.toImageData(image), 0, 0);
}

function updateOutputSource() {
  const node = app.previewTargetId ? findNode(app.graph, app.previewTargetId) : null;
  if (!node) {
    dom.outputSource.textContent = 'no source node';
    return;
  }
  const isTerminal = node.type === 'output';
  dom.outputSource.textContent = `${isTerminal ? 'output' : 'previewing'}: ${node.title}`;
}

function updateFooter() {
  const res = app.preview.res;
  dom.footRes.textContent = app.preview.image ? `${res} × ${res}` : '—';
  dom.footTime.textContent = `${app.preview.ms.toFixed(1)} ms`;
  dom.footNodes.textContent = `${app.graph.nodes.length} nodes · ${app.graph.edges.length} links`;
}

function outputPixelAt(event) {
  const canvas = dom.outputCanvas;
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((event.clientX - rect.left) / rect.width * canvas.width);
  const y = Math.floor((event.clientY - rect.top) / rect.height * canvas.height);
  if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return null;
  const pixel = outputCtx.getImageData(x, y, 1, 1).data;
  return { x, y, r: pixel[0], g: pixel[1], b: pixel[2], a: pixel[3] };
}

// ---------------------------------------------------------------------------
// Inspector
// ---------------------------------------------------------------------------

function updateInspector() {
  const ids = [...app.selection];
  dom.inspectorParams.innerHTML = '';
  dom.inspectorIO.innerHTML = '';
  dom.inspectorNotes.innerHTML = '';

  if (ids.length === 0) {
    dom.inspectorMeta.textContent = 'No selection';
    dom.btnInspectorPreview.disabled = true;
    dom.btnInspectorDuplicate.disabled = true;
    dom.btnInspectorDelete.disabled = true;
    dom.inspectorParams.appendChild(make('div', 'inspector__empty',
      'Select a node to edit its parameters. Drag a node by its header, wire sockets by dragging between them, and Alt-click a socket to disconnect.'));
    return;
  }

  dom.btnInspectorDuplicate.disabled = false;
  dom.btnInspectorDelete.disabled = false;

  if (ids.length > 1) {
    dom.inspectorMeta.textContent = `${ids.length} nodes selected`;
    dom.btnInspectorPreview.disabled = true;
    dom.inspectorParams.appendChild(make('div', 'inspector__empty',
      `${ids.length} nodes selected. Edit parameters by selecting a single node.`));
    return;
  }

  const node = findNode(app.graph, ids[0]);
  const def = Nodes.getNodeType(node.type);
  if (!node || !def) {
    dom.inspectorMeta.textContent = 'Unknown node';
    return;
  }

  dom.inspectorMeta.textContent = `${node.title} · ${def.label} · ${node.id}`;
  dom.btnInspectorPreview.disabled = app.previewTargetId === node.id;

  for (const param of def.params) {
    dom.inspectorParams.appendChild(createParamWidget(def, param, node, 'inspector'));
  }

  buildInspectorConnections(node, def);
  buildInspectorNotes(node, def);
}

function buildInspectorConnections(node, def) {
  const inputsWrap = make('div', 'io__group');
  inputsWrap.appendChild(make('div', 'io__title', 'Inputs'));

  for (const input of def.inputs || []) {
    const row = make('div', 'io__row');
    const dot = make('span', `socket socket--in socket--${input.type} io__dot`);
    row.appendChild(dot);
    row.appendChild(make('span', 'io__name', input.label));

    const edge = app.graph.edges.find((e) => e.to.node === node.id && e.to.key === input.key);
    if (edge) {
      const source = findNode(app.graph, edge.from.node);
      const label = source ? `${source.title} · ${edge.from.key}` : 'missing node';
      const link = make('button', 'io__link', label);
      link.title = 'Select the source node';
      link.addEventListener('click', () => {
        if (source) { setSelection([source.id]); viewport.centerOn(source.x, source.y, viewport.zoom); }
      });
      row.appendChild(link);
      const off = make('button', 'io__off', '✕');
      off.title = 'Disconnect';
      off.addEventListener('click', () => {
        disconnect(app.graph, edge.id);
        commitHistory('disconnect');
        scheduleThumbnails(); schedulePreview(); scheduleAutoSave();
        updateInspector(); updateExecutionOrder(); viewport.requestRender();
      });
      row.appendChild(off);
    } else {
      row.appendChild(make('span', 'io__none', 'unconnected'));
    }
    inputsWrap.appendChild(row);
  }
  dom.inspectorIO.appendChild(inputsWrap);

  const outputsWrap = make('div', 'io__group');
  outputsWrap.appendChild(make('div', 'io__title', 'Outputs'));
  if (!(def.outputs || []).length) {
    outputsWrap.appendChild(make('div', 'io__none', 'This node has no outputs.'));
  }
  for (const output of def.outputs || []) {
    const group = make('div', 'io__row');
    const dot = make('span', `socket socket--out socket--${output.type} io__dot`);
    group.appendChild(dot);
    group.appendChild(make('span', 'io__name', output.label));
    const consumers = edgesFrom(app.graph, node.id).filter((e) => e.from.key === output.key);
    if (!consumers.length) {
      group.appendChild(make('span', 'io__none', 'not used'));
    } else {
      for (const edge of consumers) {
        const target = findNode(app.graph, edge.to.node);
        const link = make('button', 'io__link', `${target ? target.title : '?'} · ${edge.to.key}`);
        link.addEventListener('click', () => {
          if (target) { setSelection([target.id]); viewport.centerOn(target.x, target.y, viewport.zoom); }
        });
        group.appendChild(link);
      }
    }
    outputsWrap.appendChild(group);
  }
  dom.inspectorIO.appendChild(outputsWrap);
}

function buildInspectorNotes(node, def) {
  dom.inspectorNotes.appendChild(make('div', 'notes__description', def.description));
  const stats = make('div', 'notes__stats');
  const statsFor = [
    ['Type', def.id],
    ['Category', def.categoryMeta.label],
    ['Node id', node.id],
    ['Position', `${node.x}, ${node.y}`],
    ['Params', String(def.params.length)],
  ];
  for (const [label, value] of statsFor) {
    const row = make('div', 'notes__stat');
    row.appendChild(make('span', 'notes__stat-key', label));
    row.appendChild(make('span', 'notes__stat-value', value));
    stats.appendChild(row);
  }
  const view = app.nodeViews.get(node.id);
  const state = view && view.el.classList.contains('node--error') ? 'error' : 'ok';
  const stat = make('div', 'notes__stat');
  stat.appendChild(make('span', 'notes__stat-key', 'Evaluate'));
  stat.appendChild(make('span', `notes__stat-value notes__stat-value--${state}`, state));
  stats.appendChild(stat);
  dom.inspectorNotes.appendChild(stats);
}

function updateExecutionOrder() {
  const { order, cyclic } = topologicalOrder(app.graph);
  dom.inspectorOrder.innerHTML = '';
  for (const id of order) {
    const node = findNode(app.graph, id);
    if (!node) continue;
    const item = make('li', null, `${node.title}`);
    item.dataset.id = id;
    item.addEventListener('click', () => {
      setSelection([id]);
      viewport.centerOn(node.x, node.y, viewport.zoom);
    });
    dom.inspectorOrder.appendChild(item);
  }
  for (const id of cyclic) {
    const node = findNode(app.graph, id);
    const item = make('li', 'order__item--cycle', `${node ? node.title : id} (cycle)`);
    dom.inspectorOrder.appendChild(item);
  }
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

function snapshot() {
  return {
    nodes: app.graph.nodes.map((n) => ({
      id: n.id, type: n.type, x: n.x, y: n.y, title: n.title,
      collapsed: !!n.collapsed, params: clone(n.params),
    })),
    edges: app.graph.edges.map((e) => ({
      id: e.id, from: { node: e.from.node, key: e.from.key },
      to: { node: e.to.node, key: e.to.key },
    })),
    selection: [...app.selection],
    previewTargetId: app.previewTargetId,
  };
}

function sameSnapshot(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function commitHistory(label) {
  const data = snapshot();
  const current = history.entries[history.index];
  if (current && sameSnapshot(current.data, data)) return;
  history.entries.splice(history.index + 1);
  history.entries.push({ label, data });
  if (history.entries.length > HISTORY_LIMIT) history.entries.shift();
  history.index = history.entries.length - 1;
  updateHistoryButtons();
}

function restoreEntry(index, keepSelection) {
  const entry = history.entries[index];
  if (!entry) return;
  app.graph = {
    version: 1,
    nodes: entry.data.nodes.map((n) => ({ ...n, params: clone(n.params) })),
    edges: entry.data.edges.map((e) => ({
      id: e.id, from: { ...e.from }, to: { ...e.to },
    })),
  };
  // A snapshot records the selection as it was when the entry was committed,
  // which goes stale after a selection-only change such as Ctrl+A. Re-selecting
  // the ids that survived keeps the selection where the user left it.
  const restored = new Set(entry.data.nodes.map((n) => n.id));
  const fromEntry = entry.data.selection.filter((id) => restored.has(id));
  const kept = keepSelection ? [...keepSelection].filter((id) => restored.has(id)) : [];
  const deleted = app.lastDeleted ? app.lastDeleted.filter((id) => restored.has(id)) : [];
  const pick = fromEntry.length ? fromEntry : (deleted.length ? deleted : kept);
  app.selection = new Set(pick);
  if (deleted.length && !fromEntry.length) app.lastDeleted = null;
  app.previewTargetId = entry.data.previewTargetId;
  rebuildNodes();
  refreshSelectionUI();
  refreshEmptyHint();
  updateExecutionOrder();
  scheduleThumbnails(0);
  schedulePreview(0);
  scheduleAutoSave();
  viewport.requestRender();
}

function undo() {
  if (history.index === 0) { toast('Nothing to undo', 'info', 1200); return; }
  const keep = new Set(app.selection);
  history.index--;
  restoreEntry(history.index, keep);
  updateHistoryButtons();
  toast(`Undo · ${history.entries[history.index + 1]?.label || ''}`, 'info', 1600);
}

function redo() {
  if (history.index >= history.entries.length - 1) { toast('Nothing to redo', 'info', 1200); return; }
  const keep = new Set(app.selection);
  history.index++;
  restoreEntry(history.index, keep);
  updateHistoryButtons();
  toast(`Redo · ${history.entries[history.index].label}`, 'info', 1600);
}

function updateHistoryButtons() {
  dom.btnUndo.disabled = history.index === 0;
  dom.btnRedo.disabled = history.index >= history.entries.length - 1;
  dom.btnUndo.title = history.index > 0
    ? `Undo ${history.entries[history.index].label} (Ctrl+Z)` : 'Undo (Ctrl+Z)';
  dom.btnRedo.title = history.index < history.entries.length - 1
    ? `Redo ${history.entries[history.index + 1].label} (Ctrl+Y)` : 'Redo (Ctrl+Y)';
}

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

function scheduleAutoSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveState, 900);
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_GRAPH, serializeGraph(app.graph));
    localStorage.setItem(STORAGE_UI, JSON.stringify({
      zoom: viewport.zoom,
      pan: viewport.pan,
      previewRes: dom.previewRes.value,
      exportRes: dom.exportRes.value,
      snap: app.snap,
      grid: viewport.showGrid,
      paletteOpen: !dom.palette.classList.contains('palette--collapsed'),
      inspectorOpen: !dom.inspector.classList.contains('inspector--collapsed'),
      outputChecker: !dom.outputStage.classList.contains('output__stage--nochecker'),
      outputMode: dom.outputStage.dataset.mode || 'fit',
    }));
  } catch (e) {
    // Storage can be unavailable or full; never break the app over it.
    console.warn('Could not save state:', e.message);
  }
}

function loadSavedGraph() {
  try {
    const raw = localStorage.getItem(STORAGE_GRAPH);
    if (!raw) return null;
    const { graph, warnings } = deserializeGraph(raw);
    if (warnings.length) console.warn('Graph load warnings:', warnings);
    if (graph.nodes.length) return graph;
  } catch (e) {
    console.warn('Could not read saved graph:', e.message);
  }
  return null;
}

function loadSavedUi() {
  try {
    const raw = localStorage.getItem(STORAGE_UI);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

// ---------------------------------------------------------------------------
// Import / export
// ---------------------------------------------------------------------------

function downloadFile(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = make('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function exportJson() {
  const text = serializeGraph(app.graph);
  downloadFile('node-forge-graph.json', new Blob([text], { type: 'application/json' }));
  openModal('Export graph JSON', text, {
    apply: false,
    secondary: 'Copy',
    note: `${app.graph.nodes.length} nodes, ${app.graph.edges.length} links. File downloaded.`,
  });
}

function importJsonText(text) {
  const { graph, warnings } = deserializeGraph(text);
  if (!graph.nodes.length) {
    toast(warnings[0] || 'Nothing importable in this JSON', 'error', 3200);
    return false;
  }
  replaceGraph(graph, 'import graph', { fit: true });
  closeModal();
  const message = warnings.length
    ? `Imported with ${warnings.length} warning(s): ${warnings[0]}`
    : `Imported ${graph.nodes.length} nodes`;
  toast(message, warnings.length ? 'warn' : 'info', 4000);
  return true;
}

async function exportPng() {
  const res = Number(dom.exportRes.value) || 2048;
  const target = app.previewTargetId || defaultPreviewTarget(app.graph);
  if (!target) { toast('Nothing to export - add a node', 'error', 2200); return; }

  dom.btnExportPng.textContent = 'Rendering…';
  dom.btnExportPng.disabled = true;
  // Give the browser one frame to paint the button before the heavy work.
  await new Promise((resolve) => setTimeout(resolve, 20));

  try {
    const result = engine.evaluate(app.graph, target, res, res);
    if (result.error) { toast(result.error.message, 'error', 4000); return; }

    const canvas = document.createElement('canvas');
    canvas.width = result.image.w;
    canvas.height = result.image.h;
    canvas.getContext('2d').putImageData(Nodes.toImageData(result.image), 0, 0);

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png');
    });
    const node = findNode(app.graph, target);
    const name = `node-forge-${(node ? node.title : 'output').replace(/[^a-z0-9-]+/gi, '-').toLowerCase()}-${res}.png`;
    downloadFile(name, blob);
    toast(`Exported ${res} × ${res} PNG (${(blob.size / 1024).toFixed(0)} KB)`, 'info', 3000);
  } catch (e) {
    toast(`Export failed: ${e.message}`, 'error', 4000);
  } finally {
    dom.btnExportPng.textContent = 'Export PNG';
    dom.btnExportPng.disabled = false;
  }
}

async function copyOutput() {
  if (!app.preview.image) { toast('Nothing to copy yet', 'warn', 2000); return; }
  const canvas = document.createElement('canvas');
  canvas.width = app.preview.image.w;
  canvas.height = app.preview.image.h;
  canvas.getContext('2d').putImageData(Nodes.toImageData(app.preview.image), 0, 0);
  try {
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png');
    });
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast('Output copied to the clipboard', 'info', 2000);
  } catch (e) {
    toast(`Clipboard write failed: ${e.message}. Use Export PNG instead.`, 'error', 4000);
  }
}

// ---------------------------------------------------------------------------
// Modal
// ---------------------------------------------------------------------------

function openModal(title, text, options = {}) {
  dom.modalTitle.textContent = title;
  dom.modalText.value = text;
  dom.modalNote.textContent = options.note || '';
  dom.modalApply.textContent = options.applyLabel || 'Apply';
  dom.modalApply.hidden = options.apply === false;
  dom.modalSecondary.textContent = options.secondary || 'Copy';
  dom.modalSecondary.dataset.action = options.secondaryAction || 'copy';
  dom.modal.hidden = false;
  dom.modalText.focus();
}

function closeModal() {
  dom.modal.hidden = true;
}

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------

function buildPalette() {
  const list = dom.paletteList;
  list.innerHTML = '';
  const grouped = new Map();
  for (const def of Nodes.listNodeTypes()) {
    if (!grouped.has(def.category)) grouped.set(def.category, []);
    grouped.get(def.category).push(def);
  }
  const order = Object.keys(Nodes.CATEGORY_META).sort(
    (a, b) => Nodes.CATEGORY_META[a].order - Nodes.CATEGORY_META[b].order);

  for (const category of order) {
    const defs = grouped.get(category) || [];
    if (!defs.length) continue;
    const group = make('div', 'palette__group');
    group.dataset.category = category;
    const head = make('div', 'palette__group-head');
    head.style.setProperty('--group-color', Nodes.CATEGORY_META[category].color);
    head.appendChild(make('span', 'palette__group-dot'));
    head.appendChild(make('span', 'palette__group-title', Nodes.CATEGORY_META[category].label));
    head.appendChild(make('span', 'palette__group-count', String(defs.length)));
    group.appendChild(head);

    for (const def of defs) {
      const item = make('div', 'palette__item');
      item.draggable = true;
      item.dataset.type = def.id;
      item.title = `${def.label}\n${def.description}`;
      item.style.setProperty('--item-color', def.categoryMeta.color);

      item.appendChild(make('span', 'palette__item-icon', def.icon));
      item.appendChild(make('span', 'palette__item-name', def.label));
      const meta = make('span', 'palette__item-meta',
        `${def.inputs.length} in · ${def.outputs.length} out · ${def.params.length} params`);
      item.appendChild(meta);

      item.addEventListener('click', () => addNodeAtViewportCenter(def.id));
      item.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', `node:${def.id}`);
        e.dataTransfer.effectAllowed = 'copy';
      });
      group.appendChild(item);
    }
    list.appendChild(group);
  }
  filterPalette();
}

function filterPalette() {
  const query = dom.paletteSearch.value.trim().toLowerCase();
  let total = 0;
  for (const group of dom.paletteList.querySelectorAll('.palette__group')) {
    let visible = 0;
    for (const item of group.querySelectorAll('.palette__item')) {
      const def = Nodes.getNodeType(item.dataset.type);
      const haystack = `${def.label} ${def.id} ${def.category} ${def.description}`.toLowerCase();
      const show = !query || haystack.includes(query);
      item.style.display = show ? '' : 'none';
      if (show) visible++;
    }
    group.style.display = visible ? '' : 'none';
    total += visible;
  }
  dom.paletteEmpty.hidden = total > 0;
}

// ---------------------------------------------------------------------------
// Viewport wiring
// ---------------------------------------------------------------------------

function createViewport() {
  viewport = new Viewport({
    el: dom.viewport,
    gridCanvas: dom.gridCanvas,
    wireCanvas: dom.wireCanvas,
    nodesLayer: dom.nodesLayer,
    selectionBox: dom.selectionBox,
    theme,
    host: {
      getEdges: () => app.graph.edges,
      getSelection: () => app.selection,
      socketWorld,
      nodeBoundsAll,
      selectInRect,
      clearSelection,
      onViewportChange: (state) => {
        const zoom = state && Number.isFinite(state.zoom) ? state.zoom : (viewport ? viewport.zoom : 1);
        const percent = Math.round(zoom * 100);
        dom.hudZoom.textContent = `${percent}%`;
        dom.btnZoomReset.textContent = `${percent}%`;
        // Below this zoom the parameter rows are unreadable, so drop them and
        // keep only the thumbnail and the socket rows.
        dom.nodesLayer.classList.toggle('nodes-layer--small', zoom < 0.5);
        // Sockets counter-scale so their hit target never shrinks below the
        // size they have at 100% zoom. The card still scales normally.
        const inv = Math.min(1.8, Math.max(1, 1 / Math.max(0.01, zoom)));
        dom.nodesLayer.style.setProperty('--socket-scale', inv.toFixed(3));
      },
      onPointerMove: (world) => {
        dom.hudCursor.textContent = `x ${Math.round(world.x)} · y ${Math.round(world.y)}`;
      },
    },
  });

  dom.viewport.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    dom.viewport.classList.add('viewport--dropping');
  });
  dom.viewport.addEventListener('dragleave', () => dom.viewport.classList.remove('viewport--dropping'));
  // Double-clicking empty canvas fits the graph. Clicking a node opens its
  // rename field instead, so the handler has to stay out of the cards.
  dom.viewport.addEventListener('dblclick', (e) => {
    if (e.target.closest('.node')) return;
    fitAll();
  });
  dom.viewport.addEventListener('drop', (e) => {
    e.preventDefault();
    dom.viewport.classList.remove('viewport--dropping');
    const text = e.dataTransfer.getData('text/plain') || '';
    const p = viewport.localPoint(e);
    const world = viewport.screenToWorld(p.x, p.y);

    if (text.startsWith('node:')) {
      addNodeTypeAt(text.slice(5), world.x, world.y, { place: false });
      return;
    }
    if (text.includes('"nodes"')) {
      importJsonText(text);
      return;
    }
    toast('Drag a palette item onto the canvas to add a node', 'info', 2000);
  });
}

// ---------------------------------------------------------------------------
// Renaming
// ---------------------------------------------------------------------------

function startRename(node, titleEl) {
  const def = Nodes.getNodeType(node.type);
  const fallback = def ? def.label : node.type;
  const input = make('input');
  input.className = 'node__rename';
  input.value = node.title || '';
  input.spellcheck = false;
  titleEl.replaceWith(input);
  input.focus();
  input.select();

  let finished = false;
  const finish = (commit) => {
    if (finished) return;
    finished = true;
    const value = input.value.trim();
    if (commit && value && value !== node.title) {
      node.title = value;
      commitHistory('rename');
    }
    const next = make('span', 'node__title', node.title || fallback);
    next.title = `${fallback}\n${def ? def.description : ''}`;
    next.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      startRename(node, next);
    });
    if (input.parentNode) input.replaceWith(next);
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { finish(true); }
    else if (e.key === 'Escape') { finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('pointerdown', (e) => e.stopPropagation());
}

// ---------------------------------------------------------------------------
// Keyboard
// ---------------------------------------------------------------------------

function onKeyDown(event) {
  if (event.target && event.target.closest &&
      event.target.closest('input, textarea, select, [contenteditable]')) {
    if (event.key === 'Escape') closeModal();
    return;
  }

  const key = event.key.toLowerCase();
  const ctrl = event.ctrlKey || event.metaKey;

  if (event.key === 'Escape') {
    if (!dom.modal.hidden) { closeModal(); return; }
    if (app.wireDrag) {
      app.wireDrag = null;
      viewport.dragPreview = null;
      clearHighlights();
      viewport.requestRender();
      return;
    }
    if (app.selection.size) {
      app.selection.clear();
      refreshSelectionUI();
      event.preventDefault();
    }
    return;
  }

  if (ctrl && key === 'z') { event.preventDefault(); (event.shiftKey ? redo() : undo()); return; }
  if (ctrl && key === 'y') { event.preventDefault(); redo(); return; }
  if (ctrl && key === 'n') { event.preventDefault(); newGraph(); return; }
  if (ctrl && key === 's') { event.preventDefault(); exportJson(); return; }
  if (ctrl && key === 'o') { event.preventDefault(); dom.fileInput.click(); return; }
  if (ctrl && key === 'e') { event.preventDefault(); exportPng(); return; }
  if (ctrl && key === 'a') { event.preventDefault(); setSelection(app.graph.nodes.map((n) => n.id)); return; }
  if (ctrl && key === 'd') { event.preventDefault(); duplicateSelection(); return; }
  if (ctrl && key === '0') { event.preventDefault(); fitAll(); return; }
  if (ctrl && key === 'g') { event.preventDefault(); loadPreset(dom.presetSelect.value); return; }

  if (key === 'delete' || key === 'backspace') { event.preventDefault(); deleteSelection(); return; }
  if (key === 'f') { event.preventDefault(); fitAll(); return; }

  if (key.startsWith('arrow') && app.selection.size) {
    event.preventDefault();
    const step = event.shiftKey ? 1 : SNAP_STEP;
    const dx = key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0;
    const dy = key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0;
    for (const id of app.selection) {
      const node = findNode(app.graph, id);
      const view = app.nodeViews.get(id);
      if (!node || !view) continue;
      node.x += dx; node.y += dy;
      view.el.style.left = `${node.x}px`;
      view.el.style.top = `${node.y}px`;
    }
    commitHistory('nudge');
    viewport.requestRender();
    scheduleAutoSave();
  }
}

function fitAll() {
  const bounds = nodeBoundsAll();
  if (bounds) viewport.fitTo(bounds, 40);
  else viewport.centerOn(0, 0, 1);
}

// ---------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------

function applyUiState(ui) {
  if (!ui) return;
  if (ui.previewRes) dom.previewRes.value = ui.previewRes;
  if (ui.exportRes) dom.exportRes.value = ui.exportRes;
  if (typeof ui.snap === 'boolean') { app.snap = ui.snap; dom.chkSnap.checked = ui.snap; }
  if (typeof ui.grid === 'boolean') { viewport.showGrid = ui.grid; dom.chkGrid.checked = ui.grid; }
  if (ui.paletteOpen === false) dom.palette.classList.add('palette--collapsed');
  if (ui.inspectorOpen === false) dom.inspector.classList.add('inspector--collapsed');
  if (ui.outputChecker === false) dom.outputStage.classList.add('output__stage--nochecker');
  if (ui.outputMode) dom.outputStage.dataset.mode = ui.outputMode;
}

function init() {
  buildPalette();
  buildPresetsSelect();
  createViewport();
  outputCtx = dom.outputCanvas.getContext('2d', { willReadFrequently: true });

  const savedGraph = loadSavedGraph();
  const preset = Nodes.getPreset('default');
  app.graph = savedGraph || graphFromPreset(preset);
  app.previewTargetId = defaultPreviewTarget(app.graph);

  rebuildNodes();
  applyUiState(loadSavedUi());
  viewport.requestRender();

  history = { entries: [{ label: 'initial', data: snapshot() }], index: 0 };
  updateHistoryButtons();
  updateExecutionOrder();
  updateInspector();
  refreshEmptyHint();
  updateFooter();

  // Measure after layout, then fit the view to the content.
  requestAnimationFrame(() => {
    measureAll();
    const bounds = nodeBoundsAll();
    const ui = loadSavedUi();
    if (ui && Number.isFinite(ui.zoom) && savedGraph) {
      viewport.zoom = ui.zoom;
      viewport.pan = { x: ui.pan?.x ?? 0, y: ui.pan?.y ?? 0 };
      viewport.applyTransform();
    } else if (bounds) {
      viewport.fitTo(bounds, 40);
    } else {
      viewport.centerOn(0, 0, 1);
    }
    viewport.notify();
    viewport.requestRender();
    runThumbnails();
    schedulePreview(0);
  });

  bindEvents();
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('beforeunload', saveState);
}

function buildPresetsSelect() {
  dom.presetSelect.innerHTML = '';
  for (const preset of Nodes.PRESETS) {
    const option = make('option', null, preset.label);
    option.value = preset.id;
    option.title = preset.description;
    dom.presetSelect.appendChild(option);
  }
}

function bindEvents() {
  dom.btnNew.addEventListener('click', newGraph);
  dom.btnDemo.addEventListener('click', () => loadPreset('default'));
  dom.presetSelect.addEventListener('change', () => loadPreset(dom.presetSelect.value));
  dom.btnUndo.addEventListener('click', undo);
  dom.btnRedo.addEventListener('click', redo);

  dom.btnImportJson.addEventListener('click', () =>
    openModal('Import graph JSON', '', {
      apply: true, applyLabel: 'Import', secondary: 'Choose file', secondaryAction: 'file',
      note: 'Paste graph JSON here, or choose a .json file.',
    }));
  dom.btnExportJson.addEventListener('click', exportJson);
  dom.btnExportPng.addEventListener('click', exportPng);

  dom.fileInput.addEventListener('change', () => {
    const file = dom.fileInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (dom.modal.hidden) importJsonText(String(reader.result));
      else { dom.modalText.value = String(reader.result); dom.modalNote.textContent = `Loaded ${file.name}`; }
    };
    reader.onerror = () => toast('Could not read that file', 'error', 2500);
    reader.readAsText(file);
    dom.fileInput.value = '';
  });

  dom.previewRes.addEventListener('change', () => {
    app.preview.res = Number(dom.previewRes.value);
    schedulePreview(0);
  });
  dom.exportRes.addEventListener('change', scheduleAutoSave);

  dom.chkSnap.addEventListener('change', () => { app.snap = dom.chkSnap.checked; scheduleAutoSave(); });
  dom.chkGrid.addEventListener('change', () => { viewport.showGrid = dom.chkGrid.checked; viewport.requestRender(); scheduleAutoSave(); });

  dom.btnZoomOut.addEventListener('click', () => viewport.zoomBy(1 / 1.25));
  dom.btnZoomIn.addEventListener('click', () => viewport.zoomBy(1.25));
  dom.btnZoomReset.addEventListener('click', () => viewport.zoomTo(1));
  dom.btnFit.addEventListener('click', fitAll);

  const togglePalette = () => {
    dom.palette.classList.toggle('palette--collapsed');
    scheduleAutoSave();
  };
  dom.btnTogglePalette.addEventListener('click', togglePalette);
  dom.btnClosePalette.addEventListener('click', togglePalette);
  dom.paletteSearch.addEventListener('input', filterPalette);

  dom.btnHelp.addEventListener('click', () => openModal('Controls', HELP_TEXT, {
    apply: false, secondary: 'Close', secondaryAction: 'close',
    note: 'Wheel zooms toward the cursor. Middle-drag or Space-drag pans.',
  }));

  dom.btnInspectorPreview.addEventListener('click', () => {
    const id = [...app.selection][0];
    if (id) setPreviewTarget(id);
  });
  dom.btnInspectorDuplicate.addEventListener('click', duplicateSelection);
  dom.btnInspectorDelete.addEventListener('click', deleteSelection);
  dom.btnInspectorCollapse.addEventListener('click', () => {
    dom.inspector.classList.toggle('inspector--collapsed');
    dom.btnInspectorCollapse.textContent = dom.inspector.classList.contains('inspector--collapsed') ? '▴' : '▾';
    scheduleAutoSave();
  });

  dom.btnOutputFit.addEventListener('click', () => { dom.outputStage.dataset.mode = 'fit'; scheduleAutoSave(); });
  dom.btnOutput1x.addEventListener('click', () => { dom.outputStage.dataset.mode = '1x'; scheduleAutoSave(); });
  dom.btnOutputChecker.addEventListener('click', () => {
    dom.outputStage.classList.toggle('output__stage--nochecker');
    dom.btnOutputChecker.classList.toggle('btn--active', !dom.outputStage.classList.contains('output__stage--nochecker'));
    scheduleAutoSave();
  });
  dom.btnOutputCopy.addEventListener('click', copyOutput);

  dom.outputStage.addEventListener('pointermove', (e) => {
    const pixel = outputPixelAt(e);
    dom.footCursor.textContent = pixel
      ? `x${pixel.x} y${pixel.y} · rgba(${pixel.r},${pixel.g},${pixel.b},${pixel.a})`
      : '—';
  });
  dom.outputStage.addEventListener('pointerleave', () => { dom.footCursor.textContent = '—'; });

  dom.modalClose.addEventListener('click', closeModal);
  dom.modalBackdrop.addEventListener('click', closeModal);
  dom.modalApply.addEventListener('click', () => {
    if (!importJsonText(dom.modalText.value)) {
      dom.modalNote.textContent = 'That JSON did not contain a usable graph.';
    }
  });
  dom.modalSecondary.addEventListener('click', async () => {
    const action = dom.modalSecondary.dataset.action;
    if (action === 'file') { dom.fileInput.click(); return; }
    if (action === 'close') { closeModal(); return; }
    try {
      await navigator.clipboard.writeText(dom.modalText.value);
      toast('Copied to the clipboard', 'info', 1600);
    } catch (e) {
      dom.modalText.select();
      toast(`Copy failed (${e.message}). The text is selected - press Ctrl+C.`, 'warn', 4000);
    }
  });
}

const HELP_TEXT = `NODES
  Drag a palette item onto the canvas to add a node at that point.
  Click a palette item to add it at the center of the view.
  Drag a node by its header. Shift-drag to add it to the selection first.
  Arrow keys nudge the selection (Shift = 1 unit). Ctrl+D duplicates.
  Delete or Backspace removes the selection. Double-click a title to rename.

WIRING
  Drag from an output socket to an input socket to connect.
  Input sockets hold one connection: a new one replaces the old one.
  Alt-click a socket to disconnect. Escape cancels a wire drag, then clears
  the selection.
  Sockets of different types connect too - the engine coerces an image
  into its mean luminance, or a float into a solid color. Coerced links
  are drawn dashed.
  The engine rejects connections that would create a cycle and tells you
  the path that would close it.

VIEWPORT
  Wheel: zoom toward the cursor. Middle-drag or Space-drag: pan.
  Right-drag: pan. Double-click the background: fit all nodes.
  Drag an empty area: marquee select. Shift keeps the existing selection.
  Ctrl+0 / F: fit. Grid: 40 world units per major line, subdividing by 4
  as you zoom.

GRAPH
  Ctrl+Z undo, Ctrl+Y or Ctrl+Shift+Z redo (150 steps).
  Ctrl+S export JSON, Ctrl+O import JSON, Ctrl+E export PNG, Ctrl+A select
  all, Ctrl+N new graph, Ctrl+G reload the preset in the toolbar.
  The graph autosaves to localStorage, and reloads on the next visit.

PREVIEW
  The Output node (or the node you marked with the small play button) is
  the live source. Blur radius is specified in pixels at 512 and scales
  with the render size, so thumbnails, preview and export stay consistent.`;

init();

// A small debug handle so the running graph can be inspected from the console.
global.NF = global.NF || {};
global.NF.app = {
  state: app,
  evaluator: engine,
  viewport,
  nodes: Nodes,
  graph: global.NF.engine,
};
})(window);
