/* app.js - application shell: toolbar, palette, inspector, history, persistence, export. */
(function (global) {
  'use strict';

  const S = (global.Studio = global.Studio || {});
  const util = S.util;
  const Engine = S.Engine;
  const Nodes = S.Nodes;
  const T = util.Texture;
  const el = util.el, qs = util.qs;

  const STORE_GRAPH = 'node-studio:graph:v1';
  const STORE_SETTINGS = 'node-studio:settings:v1';
  const HISTORY_LIMIT = 80;
  const THUMB_LONG = 260;

  const DEFAULT_SETTINGS = {
    showGrid: true, snap: true, gridSize: 16, autosave: true,
    previewLong: 768, exportLong: 2048, paletteOpen: true, inspectorOpen: true, checkerPreview: true,
  };

  const state = {
    graph: null,
    cards: new Map(),
    selection: { nodes: new Set(), link: null },
    preview: { id: null },
    cache: Engine.createCache(),
    settings: Object.assign({}, DEFAULT_SETTINGS),
    results: new Map(),
    stats: { small: null, big: null },
    interactive: false,
    space: false,
    savedAt: null,
    clipboard: null,
    dragStart: null,
    evalScheduled: 0,
  };

  let viewport = null;
  const history = { stack: [], index: -1, lastKey: null, lastTime: 0 };
  const dom = {};

  /* --------------------------------------------------------------- helpers -- */

  const selectedIds = () => Array.from(state.selection.nodes).filter((id) => Engine.nodeById(state.graph, id));

  function previewTargetId() {
    if (state.preview.id && Engine.nodeById(state.graph, state.preview.id)) return state.preview.id;
    if (Engine.nodeById(state.graph, state.graph.outputId)) return state.graph.outputId;
    const first = state.graph.nodes.find((n) => n.type === 'output');
    return first ? first.id : null;
  }

  function toast(msg, kind, ms) {
    const node = el('div', { class: 'toast' + (kind ? ' ' + kind : ''), text: msg });
    dom.toasts.appendChild(node);
    requestAnimationFrame(() => node.classList.add('show'));
    setTimeout(() => {
      node.classList.remove('show');
      setTimeout(() => node.remove(), 260);
    }, ms || 2600);
  }

  /* -------------------------------------------------------------- history -- */

  function resetHistory() {
    history.stack = [{ label: 'open', snap: Engine.serialize(state.graph) }];
    history.index = 0;
    history.lastKey = null;
    updateHistoryButtons();
  }

  function commit(label, coalesceKey) {
    const now = Date.now();
    if (coalesceKey && coalesceKey === history.lastKey && now - history.lastTime < 900) {
      history.lastTime = now;
      markDirty();
      return;
    }
    history.lastKey = coalesceKey || null;
    history.lastTime = now;
    history.stack.length = history.index + 1;
    history.stack.push({ label, snap: Engine.serialize(state.graph) });
    if (history.stack.length > HISTORY_LIMIT) history.stack.shift();
    history.index = history.stack.length - 1;
    updateHistoryButtons();
    markDirty();
  }

  function undo() {
    if (history.index <= 0) { toast('Nothing to undo'); return; }
    history.index--;
    history.lastKey = null;
    restore(history.stack[history.index].snap);
    toast('Undo: ' + history.stack[history.index + 1].label);
  }

  function redo() {
    if (history.index >= history.stack.length - 1) { toast('Nothing to redo'); return; }
    history.index++;
    restore(history.stack[history.index].snap);
    toast('Redo: ' + history.stack[history.index].label);
  }

  function restore(snap) {
    const res = Engine.deserialize(snap);
    if (!res.graph) { toast('Could not restore history entry', 'error'); return; }
    const keep = new Set(selectedIds());
    setGraph(res.graph, { resetHistory: false, fit: false });
    selectOnly(keep);
    updateHistoryButtons();
    markDirty();
  }

  function updateHistoryButtons() {
    if (dom.undoBtn) dom.undoBtn.disabled = history.index <= 0;
    if (dom.redoBtn) dom.redoBtn.disabled = history.index >= history.stack.length - 1;
    if (dom.undoCount) dom.undoCount.textContent = String(history.index);
    if (dom.redoCount) dom.redoCount.textContent = String(history.stack.length - 1 - history.index);
  }

  /* ---------------------------------------------------------- graph set-up -- */

  function setGraph(graph, opts) {
    const o = opts || {};
    state.graph = graph;
    state.preview.id = null;
    state.selection.nodes.clear();
    state.selection.link = null;
    Engine.clearCache(state.cache);
    rebuildCards();
    syncAspectSelect();
    if (dom.graphName) dom.graphName.value = graph.name;
    updateEmptyHint();
    if (o.fit) requestAnimationFrame(() => viewport.fitAll());
    if (o.resetHistory !== false) resetHistory();
    scheduleEval(true);
    renderInspector();
    updateStatus();
  }

  function rebuildCards() {
    for (const [, card] of state.cards) card.root.remove();
    state.cards.clear();
    for (const node of state.graph.nodes) addCard(node);
    viewport.invalidateLayout();
  }

  function cardHandlers() {
    return {
      onParam: (id, key, value) => setParam(id, key, value),
      onPreview: (id) => setPreviewTarget(id),
      onMute: () => { commit('mute', null); scheduleEval(true); },
      onRename: () => commit('rename', null),
    };
  }

  function addCard(node) {
    const card = Nodes.buildCard(node, cardHandlers());
    card.root.style.left = node.x + 'px';
    card.root.style.top = node.y + 'px';
    dom.nodeLayer.appendChild(card.root);
    state.cards.set(node.id, card);
    return card;
  }

  function dropCard(id) {
    const card = state.cards.get(id);
    if (!card) return;
    card.root.remove();
    state.cards.delete(id);
    Nodes._drop(id);
  }

  function positionCard(node) {
    const card = state.cards.get(node.id);
    if (!card) return;
    card.root.style.left = node.x + 'px';
    card.root.style.top = node.y + 'px';
  }

  /* ------------------------------------------------------------ evaluation -- */

  function scheduleEval(immediate) {
    if (immediate) {
      cancelAnimationFrame(state.evalScheduled);
      state.evalScheduled = requestAnimationFrame(() => { state.evalScheduled = 0; runPass(); });
      return;
    }
    if (state.evalScheduled) return;
    state.evalScheduled = requestAnimationFrame(() => { state.evalScheduled = 0; runPass(); });
  }

  function runPass() {
    const g = state.graph;
    if (!g || !g.nodes.length) {
      clearPreview(null);
      updateStatus();
      return;
    }
    if (state.cache.map.size > 600) Engine.clearCache(state.cache);

    const small = Engine.aspectSize(g.aspect, THUMB_LONG);
    const smallPass = Engine.evaluate(g, { w: small.w, h: small.h, cache: state.cache });
    state.results = smallPass.results;
    state.stats.small = smallPass.stats;

    for (const [id, card] of state.cards) {
      const r = smallPass.results.get(id);
      if (!r) continue;
      util.paint(r.tex, card.thumb);
      card.setTime(r.cached ? 0 : r.ms);
      card.setStatus(r.error, null);
      const link = Engine.inputLink(g, id, 'value') || Engine.inputLink(g, id, 'in');
      card.root.classList.toggle('live-input', !!link);
    }

    const target = previewTargetId();
    const long = state.interactive ? Math.min(state.settings.previewLong, 448) : state.settings.previewLong;
    const big = Engine.aspectSize(g.aspect, long);
    let bigPass = null;
    if (target) bigPass = Engine.evaluate(g, { w: big.w, h: big.h, only: target, cache: state.cache });
    state.stats.big = bigPass ? bigPass.stats : null;
    paintPreview(target, bigPass, big);
    updateStatus();
    updateInspectorStats(bigPass);
  }

  function paintPreview(targetId, bigPass, size) {
    const label = targetId ? (Engine.nodeById(state.graph, targetId) || {}).title || targetId : 'nothing selected';
    const node = targetId ? Engine.nodeById(state.graph, targetId) : null;
    dom.previewLabel.textContent = node ? node.title : 'No output';
    dom.previewTag.textContent = node ? (node.id === state.graph.outputId ? 'FINAL OUTPUT' : 'NODE PREVIEW') : 'IDLE';
    if (!bigPass || !targetId) { clearPreview(label); return; }
    const r = bigPass.results.get(targetId);
    if (!r) { clearPreview(label); return; }
    dom.previewEmpty.hidden = true;
    dom.previewCanvas.hidden = false;
    util.paint(r.tex, dom.previewCanvas);
    const ms = r.cached ? 'cached' : util.fmtMs(r.ms);
    dom.previewMeta.textContent = size.w + '×' + size.h + ' · ' + ms + (r.error ? ' · ' + r.error : '');
    dom.previewMeta.classList.toggle('error', !!r.error);
    drawHistogram(r.tex);
  }

  function clearPreview() {
    dom.previewEmpty.hidden = false;
    dom.previewCanvas.hidden = true;
    dom.previewMeta.textContent = 'add an Output node or preview a node (P)';
    const ctx = dom.hist && dom.hist.getContext('2d');
    if (ctx) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, dom.hist.width, dom.hist.height); }
  }

  function drawHistogram(tex) {
    const c = dom.hist;
    if (!c) return;
    const dpr = Math.max(1, global.devicePixelRatio || 1);
    const w = c.clientWidth || 240, h = c.clientHeight || 60;
    if (c.width !== Math.round(w * dpr)) c.width = Math.round(w * dpr);
    if (c.height !== Math.round(h * dpr)) c.height = Math.round(h * dpr);
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const hist = tex.histogram(64);
    if (!hist.count) return;
    const bins = hist.bins, peak = hist.peak || 1;
    const bw = w / bins.length;
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#3b6ea5');
    grad.addColorStop(1, '#e0a34a');
    ctx.fillStyle = grad;
    for (let i = 0; i < bins.length; i++) {
      const bh = Math.round((bins[i] / peak) * (h - 2));
      ctx.fillRect(i * bw, h - bh, Math.max(1, bw - 0.6), bh);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(0, h - 0.5);
    ctx.lineTo(w, h - 0.5);
    ctx.stroke();
  }

  /* --------------------------------------------------------------- actions -- */

  function addNodeAt(type, world, opts) {
    const o = opts || {};
    const node = Engine.addNode(state.graph, type, o.placeAtPointer ? world.x - 112 : world.x - 112, world.y - 40, { params: o.params });
    if (state.settings.snap) {
      node.x = Math.round(node.x / state.settings.gridSize) * state.settings.gridSize;
      node.y = Math.round(node.y / state.settings.gridSize) * state.settings.gridSize;
    }
    addCard(node);
    selectOnly([node.id]);
    if (o.connect && o.connect.toKey) {
      const res = Engine.addLink(state.graph, o.connect.from, o.connect.fromKey, node.id, o.connect.toKey);
      if (res.error) toast(res.error, 'error');
    } else if (o.connect) {
      toast(Nodes.get(node.type).label + ' has no input to receive that link', 'warn');
    }
    viewport.invalidateLayout();
    commit('add ' + node.title, null);
    setPreviewTarget(node.id);
    updateEmptyHint();
    renderInspector();
    return node;
  }

  function deleteSelection() {
    const ids = selectedIds();
    let removedLinks = 0;
    if (state.selection.link) {
      Engine.removeLink(state.graph, state.selection.link);
      state.selection.link = null;
      removedLinks = 1;
    }
    for (const id of ids) {
      Engine.removeNode(state.graph, id);
      dropCard(id);
      if (state.preview.id === id) state.preview.id = null;
    }
    if (!ids.length && !removedLinks) { toast('Nothing selected'); return; }
    state.selection.nodes.clear();
    viewport.invalidateLayout();
    commit('delete', null);
    updateEmptyHint();
    renderInspector();
    scheduleEval(true);
  }

  function duplicateSelection() {
    const ids = selectedIds();
    if (!ids.length) { toast('Nothing selected'); return; }
    const set = new Set(ids);
    const copies = [];
    for (const id of ids) {
      const src = Engine.nodeById(state.graph, id);
      const copy = Engine.addNode(state.graph, src.type, src.x + 48, src.y + 48, { title: src.title, params: src.params, disabled: src.disabled });
      addCard(copy);
      copies.push([id, copy.id]);
    }
    for (const l of state.graph.links.slice()) {
      if (!set.has(l.from) || !set.has(l.to)) continue;
      const pair = copies.find((p) => p[0] === l.from);
      const pairTo = copies.find((p) => p[0] === l.to);
      if (pair && pairTo) Engine.addLink(state.graph, pair[1], l.fromKey, pairTo[1], l.toKey, { force: true });
    }
    selectOnly(copies.map((c) => c[1]));
    viewport.invalidateLayout();
    commit('duplicate', null);
    scheduleEval(true);
  }

  function copySelection() {
    const ids = selectedIds();
    if (!ids.length) return;
    const set = new Set(ids);
    state.clipboard = {
      nodes: ids.map((id) => util.clone(Engine.nodeById(state.graph, id))),
      links: state.graph.links.filter((l) => set.has(l.from) && set.has(l.to)).map((l) => util.clone(l)),
    };
    toast('Copied ' + ids.length + ' node' + (ids.length > 1 ? 's' : ''));
  }

  function pasteClipboard(world) {
    if (!state.clipboard || !state.clipboard.nodes.length) { toast('Clipboard empty'); return; }
    const idMap = new Map();
    const created = [];
    let minX = Infinity, minY = Infinity;
    for (const n of state.clipboard.nodes) { minX = Math.min(minX, n.x); minY = Math.min(minY, n.y); }
    const dx = world ? world.x - minX : 60, dy = world ? world.y - minY : 40;
    for (const n of state.clipboard.nodes) {
      const copy = Engine.addNode(state.graph, n.type, n.x + dx, n.y + dy, { title: n.title, params: n.params, disabled: n.disabled });
      idMap.set(n.id, copy.id);
      addCard(copy);
      created.push(copy.id);
    }
    for (const l of state.clipboard.links) {
      if (idMap.has(l.from) && idMap.has(l.to)) Engine.addLink(state.graph, idMap.get(l.from), l.fromKey, idMap.get(l.to), l.toKey, { force: true });
    }
    selectOnly(created);
    viewport.invalidateLayout();
    commit('paste', null);
    updateEmptyHint();
    scheduleEval(true);
  }

  function setParam(id, key, value) {
    const node = Engine.nodeById(state.graph, id);
    if (!node) return;
    node.params[key] = value;
    Nodes.syncParam(node);
    scheduleEval();
    commit('set ' + key, 'param:' + id + ':' + key);
  }

  function setPreviewTarget(id) {
    state.preview.id = id;
    for (const [nid, card] of state.cards) card.setPreview(nid === id);
    scheduleEval(true);
    renderInspector();
  }

  function setOutput(id) {
    state.graph.outputId = id;
    for (const [nid, card] of state.cards) card.badge.textContent = nid === id ? 'OUTPUT' : '';
    commit('set output', null);
    scheduleEval(true);
    renderInspector();
  }

  function setAspect(key) {
    state.graph.aspect = Engine.aspectOf(key).key;
    Engine.clearCache(state.cache);
    commit('aspect', null);
    scheduleEval(true);
  }

  function selectOnly(ids, additive) {
    if (!additive) state.selection.nodes.clear();
    for (const id of ids) if (Engine.nodeById(state.graph, id)) state.selection.nodes.add(id);
    if (!additive) state.selection.link = null;
    syncSelectionClasses();
    renderInspector();
  }

  function toggleSelect(id) {
    if (state.selection.nodes.has(id)) state.selection.nodes.delete(id);
    else state.selection.nodes.add(id);
    state.selection.link = null;
    syncSelectionClasses();
    renderInspector();
  }

  function syncSelectionClasses() {
    for (const [id, card] of state.cards) card.root.classList.toggle('selected', state.selection.nodes.has(id));
  }

  /* --------------------------------------------------------------- viewport -- */

  function viewportState() {
    return {
      graph: state.graph,
      selection: state.selection,
      snap: state.settings.snap,
      gridSize: state.settings.gridSize,
      showGrid: state.settings.showGrid,
      space: state.space,
    };
  }

  const viewportCallbacks = {
    onNodeDown(id, e) {
      if (e.shiftKey) toggleSelect(id);
      else if (!state.selection.nodes.has(id)) selectOnly([id]);
      else syncSelectionClasses();
      const ids = selectedIds();
      state.dragStart = new Map(ids.map((i) => { const n = Engine.nodeById(state.graph, i); return [i, { x: n.x, y: n.y }]; }));
      renderInspector();
    },
    onNodeDrag(dx, dy, phase) {
      if (phase === 'end') { commit('move', null); return; }
      if (phase !== 'move' || !state.dragStart) return;
      for (const [id, start] of state.dragStart) {
        const node = Engine.nodeById(state.graph, id);
        if (!node) continue;
        let x = start.x + dx, y = start.y + dy;
        if (state.settings.snap) {
          x = Math.round(x / state.settings.gridSize) * state.settings.gridSize;
          y = Math.round(y / state.settings.gridSize) * state.settings.gridSize;
        }
        node.x = Math.round(x);
        node.y = Math.round(y);
        positionCard(node);
      }
      viewport.changed();
    },
    onBackgroundDown() {
      if (!state.selection.nodes.size && !state.selection.link) return;
      selectOnly([]);
    },
    onLinkDown(link) {
      state.selection.link = link.id;
      state.selection.nodes.clear();
      syncSelectionClasses();
      renderInspector();
      viewport.changed();
    },
    onMarquee(rect, done) {
      if (!done || !rect) return;
      selectOnly(viewport.nodeIntersecting(rect), false);
    },
    onSocketDown(info) {
      state.detachedLink = null;
      if (info.io === 'in') {
        const link = Engine.inputLink(state.graph, info.nodeId, info.key);
        if (link) {
          state.detachedLink = util.clone(link);
          Engine.removeLink(state.graph, link.id);
          scheduleEval(true);
        }
      }
    },
    onSocketUp(info, target, world, e) {
      const moved = !!(viewport.drag && viewport.drag.moved);
      let detached = state.detachedLink;
      if (target) {
        state.detachedLink = null;
        const a = info.io === 'out' ? info : target;
        const b = info.io === 'in' ? info : target;
        const res = Engine.addLink(state.graph, a.nodeId, a.key, b.nodeId, b.key);
        if (res.error) { toast(res.error, 'error'); scheduleEval(true); return; }
        commit('connect', null);
        scheduleEval(true);
        renderInspector();
        return;
      }
      if (!moved) {
        // a click, not a drag: put a detached link straight back
        if (state.detachedLink) {
          const l = state.detachedLink;
          state.detachedLink = null;
          Engine.addLink(state.graph, l.from, l.fromKey, l.to, l.toKey, { force: true });
          scheduleEval(true);
        }
        selectOnly([info.nodeId]);
        return;
      }
      if (state.detachedLink) {
        detached = state.detachedLink;
        state.detachedLink = null;
        commit('unlink', null);
      }
      // a link pulled off an input carries its old source into the node picked below
      openAddMenu(e.clientX, e.clientY, world, info.io === 'out'
        ? { from: info.nodeId, fromKey: info.key }
        : (detached ? { from: detached.from, fromKey: detached.fromKey, toKey: detached.toKey } : null));
    },
    onBackgroundDblClick(world, screen) {
      openAddMenu(screen.x, screen.y, world, null);
    },
    onContextMenu(e, target) { openContextMenu(e, target); },
    onDeleteLink(link) {
      Engine.removeLink(state.graph, link.id);
      commit('delete link', null);
      scheduleEval(true);
    },
    onViewChange() { updateStatus(); },
  };

  /* ---------------------------------------------------------------- menus -- */

  const openMenus = [];

  function closeMenus() {
    while (openMenus.length) {
      const m = openMenus.pop();
      m.el.remove();
      if (m.onClose) m.onClose();
    }
  }

  function mountMenu(content, x, y, opts) {
    const menu = el('div', { class: 'menu' + (opts && opts.wide ? ' wide' : '') }, content);
    dom.menus.appendChild(menu);
    const r = menu.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(x, global.innerWidth - r.width - 10)) + 'px';
    menu.style.top = Math.max(8, Math.min(y, global.innerHeight - r.height - 10)) + 'px';
    const dismiss = (ev) => {
      if (!menu.contains(ev.target)) {
        closeMenus();
        document.removeEventListener('pointerdown', dismiss, true);
      }
    };
    setTimeout(() => document.addEventListener('pointerdown', dismiss, true), 0);
    openMenus.push({ el: menu, onClose: opts && opts.onClose });
    return menu;
  }

  function menuItem(item) {
    const row = el('button', { class: 'menu-item' + (item.danger ? ' danger' : ''), type: 'button' }, [
      el('span', { class: 'mi-label', text: item.label }),
      item.hint ? el('span', { class: 'mi-hint', text: item.hint }) : null,
    ]);
    if (item.checked) row.classList.add('checked');
    if (item.disabled) row.disabled = true;
    else row.addEventListener('click', () => { closeMenus(); if (item.action) item.action(); });
    return row;
  }

  function openContextMenu(e, target) {
    const items = [];
    if (target.kind === 'node') {
      const node = Engine.nodeById(state.graph, target.id);
      const isOutput = state.graph.outputId === node.id;
      if (!state.selection.nodes.has(node.id)) selectOnly([node.id]);
      items.push(
        { label: 'Show in viewport', hint: 'P', action: () => setPreviewTarget(node.id) },
        { label: node.disabled ? 'Unmute' : 'Mute', hint: 'M', action: () => { toggleMute([node.id]); } },
        { label: isOutput ? 'Current output' : 'Set as output', action: () => setOutput(node.id), disabled: isOutput },
        { label: 'Rename', action: () => { const t = window.prompt('Node name', node.title); if (t) { node.title = t.trim(); const c = state.cards.get(node.id); if (c) c.titleEl.textContent = node.title; commit('rename', null); renderInspector(); } } },
        { label: 'Duplicate', hint: 'Ctrl+D', action: duplicateSelection },
        { label: 'Copy', hint: 'Ctrl+C', action: copySelection },
        { label: 'Disconnect all inputs', action: () => disconnectInputs(node.id) },
        { label: 'Delete', hint: 'Del', danger: true, action: deleteSelection },
      );
    } else if (target.kind === 'link') {
      selectOnly([]);
      state.selection.link = target.link.id;
      items.push(
        { label: 'Delete link', hint: 'Del', danger: true, action: () => { Engine.removeLink(state.graph, target.link.id); state.selection.link = null; commit('delete link', null); scheduleEval(true); renderInspector(); } },
      );
    } else {
      items.push(
        { label: 'Add node…', hint: 'double-click', action: () => openAddMenu(e.clientX, e.clientY, target.world, null) },
        { label: 'Paste', hint: 'Ctrl+V', disabled: !(state.clipboard && state.clipboard.nodes.length), action: () => pasteClipboard(target.world) },
        { label: 'Select all', hint: 'Ctrl+A', action: selectAll },
        { label: 'Fit graph to view', hint: 'Home', action: () => viewport.fitAll() },
        { label: 'Show grid', checked: state.settings.showGrid, action: () => toggleSetting('showGrid') },
        { label: 'Snap to grid', checked: state.settings.snap, action: () => toggleSetting('snap') },
      );
    }
    mountMenu(items.map(menuItem), e.clientX + 2, e.clientY + 2);
  }

  function openAddMenu(x, y, world, connect) {
    const list = el('div', { class: 'add-list' });
    const search = el('input', { class: 'add-search', type: 'search', placeholder: 'Search nodes…', spellcheck: 'false' });
    const panel = el('div', { class: 'add-panel' }, [search, list]);

    const build = (filter) => {
      list.textContent = '';
      const q = (filter || '').trim().toLowerCase();
      let any = false;
      for (const cat of Nodes.CATEGORIES) {
        const defs = Nodes.byCategory(cat.key).filter((d) =>
          !q || d.label.toLowerCase().includes(q) || d.key.includes(q) || d.help.toLowerCase().includes(q));
        if (!defs.length) continue;
        any = true;
        list.appendChild(el('div', { class: 'add-cat', text: cat.label, style: { color: cat.color } }));
        for (const def of defs) {
          const row = el('button', { class: 'add-row', type: 'button' }, [
            el('span', { class: 'ar-icon', text: def.icon, style: { color: cat.color } }),
            el('span', { class: 'ar-label', text: def.label }),
            el('span', { class: 'ar-io', text: def.inputs.length + '→' + def.outputs.length }),
          ]);
          row.addEventListener('click', () => {
            closeMenus();
            addNodeAt(def.key, world, {
              connect: connect && connect.from
                ? { from: connect.from, fromKey: connect.fromKey, toKey: firstCompatibleInput(def, connect.toKey) }
                : null,
            });
          });
          list.appendChild(row);
        }
      }
      if (!any) list.appendChild(el('div', { class: 'add-empty', text: 'No node matches "' + q + '"' }));
    };
    build('');
    search.addEventListener('input', () => build(search.value));
    const menu = mountMenu(panel, x, y, { wide: true, onClose: () => { search.blur(); } });
    setTimeout(() => search.focus(), 30);
    menu.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        const first = qs('.add-row', menu);
        if (first) first.click();
      }
    });
  }

  function firstCompatibleInput(def, wanted) {
    if (wanted && def.inputs.some((i) => i.key === wanted)) return wanted;
    return def.inputs.length ? def.inputs[0].key : null;
  }

  function selectAll() { selectOnly(state.graph.nodes.map((n) => n.id)); }

  /** World point at the centre of the visible canvas - used by keyboard-only actions. */
  function viewCentreWorld() {
    const r = dom.viewport.getBoundingClientRect();
    return viewport.screenToWorld(r.left + r.width / 2, r.top + r.height / 2);
  }

  function toggleMute(ids) {
    const anyOn = ids.some((id) => !Engine.nodeById(state.graph, id).disabled);
    for (const id of ids) {
      const node = Engine.nodeById(state.graph, id);
      node.disabled = anyOn;
      const card = state.cards.get(id);
      if (card) card.setMuted(node.disabled);
    }
    commit('mute', null);
    scheduleEval(true);
  }

  function disconnectInputs(id) {
    for (const def of Nodes.get(Engine.nodeById(state.graph, id).type).inputs) {
      const link = Engine.inputLink(state.graph, id, def.key);
      if (link) Engine.removeLink(state.graph, link.id);
    }
    commit('disconnect', null);
    scheduleEval(true);
    renderInspector();
  }

  function toggleSetting(key) {
    state.settings[key] = !state.settings[key];
    applySettings();
    saveSettings();
    viewport.changed();
  }

  /* -------------------------------------------------------------- palette -- */

  function buildPalette() {
    dom.paletteList.textContent = '';
    for (const cat of Nodes.CATEGORIES) {
      const group = el('div', { class: 'pal-group', dataset: { cat: cat.key } });
      group.appendChild(el('div', { class: 'pal-cat', text: cat.label, style: { '--cat': cat.color } }));
      for (const def of Nodes.byCategory(cat.key)) {
        const row = el('button', {
          class: 'pal-row', type: 'button', draggable: 'true', dataset: { type: def.key },
          attrs: { title: def.help },
        }, [
          el('span', { class: 'pal-icon', text: def.icon, style: { color: cat.color } }),
          el('span', { class: 'pal-label', text: def.label }),
        ]);
        row.addEventListener('click', () => {
          const c = viewCentreWorld();
          addNodeAt(def.key, { x: c.x + (Math.random() * 60 - 30), y: c.y + (Math.random() * 40 - 20) });
        });
        row.addEventListener('dragstart', (e) => {
          e.dataTransfer.setData('text/plain', 'node-type:' + def.key);
          e.dataTransfer.effectAllowed = 'copy';
        });
        group.appendChild(row);
      }
      dom.paletteList.appendChild(group);
    }
    filterPalette(dom.paletteSearch.value);
  }

  function filterPalette(q) {
    const query = (q || '').trim().toLowerCase();
    for (const group of util.qsa('.pal-group', dom.paletteList)) {
      let shown = 0;
      for (const row of util.qsa('.pal-row', group)) {
        const def = Nodes.get(row.dataset.type);
        const hit = !query || def.label.toLowerCase().includes(query) || def.key.includes(query) || def.help.toLowerCase().includes(query);
        row.hidden = !hit;
        if (hit) shown++;
      }
      group.hidden = shown === 0;
    }
  }

  /* ------------------------------------------------------------ inspector -- */

  let inspRefs = null;

  function renderInspector() {
    const body = dom.inspBody;
    body.textContent = '';
    inspRefs = {};
    const ids = selectedIds();
    const g = state.graph;

    const colSel = el('div', { class: 'insp-col' });
    const colIo = el('div', { class: 'insp-col' });
    const colGraph = el('div', { class: 'insp-col' });

    if (ids.length === 1) {
      const node = Engine.nodeById(g, ids[0]);
      const def = Nodes.get(node.type);
      dom.inspTitle.textContent = node.title;
      dom.inspTitle.dataset.type = node.type;
      colSel.appendChild(el('div', { class: 'insp-nodehead' }, [
        el('span', { class: 'INH-dot', style: { background: Nodes.catColor(def.cat) } }),
        el('strong', { text: node.title }),
        el('span', { class: 'INH-type', text: def.label + ' · ' + node.id }),
      ]));
      colSel.appendChild(el('p', { class: 'insp-help', text: def.help }));
      const paramBox = el('div', { class: 'insp-params' });
      if (!def.params.length) paramBox.appendChild(el('div', { class: 'insp-none', text: 'This node has no parameters.' }));
      for (const pd of def.params) paramBox.appendChild(Nodes.paramRow(node, pd, { onChange: (id, key, value) => setParam(id, key, value) }));
      colSel.appendChild(paramBox);

      const ioBox = el('div', { class: 'insp-io' });
      ioBox.appendChild(el('h4', { text: 'Inputs' }));
      if (!def.inputs.length) ioBox.appendChild(el('div', { class: 'insp-none', text: 'Generator: no inputs.' }));
      for (const spec of def.inputs) {
        const link = Engine.inputLink(g, node.id, spec.key);
        const src = link ? Engine.nodeById(g, link.from) : null;
        ioBox.appendChild(el('div', { class: 'io-line' }, [
          el('span', { class: 'iol-name', text: spec.label }),
          src ? el('button', { class: 'iol-link', text: src.title, type: 'button', on: { click: () => selectOnly([src.id]) } }) : el('span', { class: 'iol-none', text: 'not connected' }),
          link ? el('button', { class: 'iol-x', text: '✕', type: 'button', title: 'Unlink', on: { click: () => { Engine.removeLink(g, link.id); commit('unlink', null); scheduleEval(true); renderInspector(); } } }) : null,
        ]));
      }
      ioBox.appendChild(el('h4', { text: 'Feeds' }));
      const outs = g.links.filter((l) => l.from === node.id);
      if (!outs.length) ioBox.appendChild(el('div', { class: 'insp-none', text: 'Nothing downstream.' }));
      for (const l of outs) {
        const dst = Engine.nodeById(g, l.to);
        ioBox.appendChild(el('div', { class: 'io-line' }, [
          el('span', { class: 'iol-name', text: l.fromKey + ' → ' + dst.title }),
          el('button', { class: 'iol-x', text: '✕', type: 'button', title: 'Unlink', on: { click: () => { Engine.removeLink(g, l.id); commit('unlink', null); scheduleEval(true); renderInspector(); } } }),
        ]));
      }
      ioBox.appendChild(el('h4', { text: 'Node result' }));
      inspRefs.ms = el('span', { class: 'insp-val', text: '—' });
      inspRefs.res = el('span', { class: 'insp-val', text: '—' });
      inspRefs.err = el('span', { class: 'insp-val', text: 'none' });
      ioBox.appendChild(kv('compute time', inspRefs.ms));
      ioBox.appendChild(kv('preview size', inspRefs.res));
      ioBox.appendChild(kv('status', inspRefs.err));
      const btns = el('div', { class: 'insp-btns' }, [
        el('button', { class: 'btn', text: 'Focus (F)', type: 'button', on: { click: () => viewport.focusNode(node.id) } }),
        el('button', { class: 'btn', text: 'Preview (P)', type: 'button', on: { click: () => setPreviewTarget(node.id) } }),
        el('button', { class: 'btn', text: node.type === 'output' ? 'Set as output' : 'Add output after', type: 'button', on: {
          click: () => {
            if (node.type === 'output') setOutput(node.id);
            else {
              const out = Engine.addNode(g, 'output', node.x + 320, node.y, { title: 'Final Output' });
              addCard(out);
              Engine.addLink(g, node.id, 'out', out.id, 'in');
              setOutput(out.id);
              selectOnly([out.id]);
              commit('add output', null);
              viewport.invalidateLayout();
            }
          } },
        }),
        el('button', { class: 'btn danger', text: 'Delete', type: 'button', on: { click: deleteSelection } }),
      ]);
      ioBox.appendChild(btns);
      colIo.appendChild(ioBox);
    } else if (ids.length > 1) {
      dom.inspTitle.textContent = ids.length + ' nodes selected';
      colSel.appendChild(el('p', { class: 'insp-help', text: 'Bulk actions apply to every selected node.' }));
      colSel.appendChild(el('div', { class: 'insp-btns' }, [
        el('button', { class: 'btn', text: 'Align X', type: 'button', on: { click: () => bulkMove('x') } }),
        el('button', { class: 'btn', text: 'Align Y', type: 'button', on: { click: () => bulkMove('y') } }),
        el('button', { class: 'btn', text: 'Spread row', type: 'button', on: { click: () => bulkSpread('row') } }),
        el('button', { class: 'btn', text: 'Spread column', type: 'button', on: { click: () => bulkSpread('col') } }),
        el('button', { class: 'btn', text: 'Mute / unmute', type: 'button', on: { click: () => toggleMute(ids) } }),
        el('button', { class: 'btn', text: 'Disconnect inputs', type: 'button', on: { click: () => { ids.forEach(disconnectInputs); scheduleEval(true); } } }),
        el('button', { class: 'btn danger', text: 'Delete', type: 'button', on: { click: deleteSelection } }),
      ]));
      colIo.appendChild(el('p', { class: 'insp-help', text: ids.map((i) => (Engine.nodeById(g, i) || {}).title).join(', ') }));
    } else {
      dom.inspTitle.textContent = state.selection.link ? 'Link selected' : 'Graph properties';
      colSel.appendChild(el('div', { class: 'insp-form' }, [
        kv('graph name', el('input', { class: 'insp-input', type: 'text', value: g.name, on: { input: (e) => { g.name = e.target.value; markDirty(); }, change: () => commit('rename graph', null) } })),
        kv('aspect', selectOf(Engine.ASPECTS.map((a) => ({ value: a.key, label: a.label })), g.aspect, (v) => { setAspect(v); syncAspectSelect(); })),
        kv('output node', selectOf(g.nodes.filter((n) => n.type === 'output').map((n) => ({ value: n.id, label: n.title })).concat([{ value: '', label: '— none —' }]), g.outputId || '', (v) => setOutput(v || null))),
      ]));
      colIo.appendChild(el('p', { class: 'insp-help', text: 'Select a node to edit its parameters here, or double-click the canvas to add one. Drag from a socket to wire nodes; drop a link on empty canvas to pick the next node.' }));
    }

    inspRefs.graphStats = el('div', { class: 'insp-stats' });
    inspRefs.hist = el('canvas', { class: 'insp-hist', width: 240, height: 60 });
    colGraph.appendChild(el('h4', { text: 'Graph' }));
    colGraph.appendChild(inspRefs.graphStats);
    colGraph.appendChild(el('h4', { text: 'Output luminance' }));
    colGraph.appendChild(inspRefs.hist);
    dom.hist = inspRefs.hist;
    colGraph.appendChild(el('h4', { text: 'Shortcuts' }));
    colGraph.appendChild(el('div', { class: 'insp-keys', text: 'wheel zoom · middle-drag pan · space-drag pan · double-click add · Ctrl+Z/Y undo/redo · Ctrl+D duplicate · Del delete · F frame · Home fit all' }));
    colGraph.appendChild(el('div', { class: 'insp-node-types', text: 'node types: ' + Nodes.list().length }));

    body.appendChild(colSel);
    body.appendChild(colIo);
    body.appendChild(colGraph);
    updateInspectorStats();
    updateStatus();
  }

  function kv(label, valueEl) {
    return el('div', { class: 'insp-kv' }, [el('span', { class: 'insp-k', text: label }), valueEl]);
  }

  function selectOf(options, value, onChange) {
    const sel = el('select', { class: 'insp-input' });
    for (const o of options) sel.appendChild(el('option', { value: o.value, text: o.label, selected: o.value === value ? 'selected' : null }));
    sel.addEventListener('change', () => onChange(sel.value));
    return sel;
  }

  function bulkMove(axis) {
    const ids = selectedIds();
    if (ids.length < 2) return;
    const nodes = ids.map((i) => Engine.nodeById(state.graph, i));
    const target = axis === 'x' ? median(nodes.map((n) => n.x)) : median(nodes.map((n) => n.y));
    for (const n of nodes) { n[axis] = target; positionCard(n); }
    commit('align', null);
    viewport.changed();
  }

  function bulkSpread(mode) {
    const ids = selectedIds();
    if (ids.length < 2) return;
    const nodes = ids.map((i) => Engine.nodeById(state.graph, i)).sort((a, b) => (mode === 'row' ? a.x - b.x : a.y - b.y));
    const step = mode === 'row' ? 320 : 300;
    const baseX = nodes[0].x, baseY = nodes[0].y;
    nodes.forEach((n, i) => {
      if (mode === 'row') { n.x = baseX + i * step; }
      else { n.y = baseY + i * step; }
      positionCard(n);
    });
    commit('spread', null);
    viewport.changed();
  }

  function median(list) {
    const s = list.slice().sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  }

  function updateInspectorStats(bigPass) {
    if (!inspRefs) return;
    const ids = selectedIds();
    if (ids.length === 1 && inspRefs.ms) {
      const id = ids[0];
      const r = (bigPass && bigPass.results.get(id)) || state.results.get(id);
      inspRefs.ms.textContent = r ? (r.cached ? 'cached (memo hit)' : util.fmtMs(r.ms)) : 'not evaluated';
      inspRefs.res.textContent = r ? r.tex.w + '×' + r.tex.h : '—';
      inspRefs.err.textContent = r && r.error ? r.error : 'ok';
      inspRefs.err.classList.toggle('error', !!(r && r.error));
    }
    const g = state.graph;
    const stats = state.stats;
    const total = stats.small ? stats.small.ms + (stats.big ? stats.big.ms : 0) : 0;
    const rows = [
      ['nodes / links', g.nodes.length + ' / ' + g.links.length],
      ['cycles detected', stats.small && stats.small.cyclic.length ? stats.small.cyclic.join(', ') : 'none'],
      ['errors', stats.small ? String(stats.small.errors) : '—'],
      ['memo hits', stats.small ? stats.small.cached + ' cached / ' + stats.small.computed + ' computed' : '—'],
      ['pass time', util.fmtMs(total)],
      ['preview', state.settings.previewLong + 'px long edge'],
      ['export', state.settings.exportLong + 'px long edge'],
      ['history', (history.index + 1) + ' / ' + history.stack.length + ' entries'],
      ['saved', state.savedAt ? util.fmtClock(state.savedAt) : 'not yet'],
    ];
    if (inspRefs.graphStats) {
      inspRefs.graphStats.textContent = '';
      for (const [k, v] of rows) inspRefs.graphStats.appendChild(kv(k, el('span', { class: 'insp-val', text: v })));
    }
  }

  /* --------------------------------------------------------------- status -- */

  function updateStatus() {
    if (!dom.statusBar || !state.graph) return;
    const g = state.graph;
    const zoom = Math.round(viewport.cam.scale * 100);
    const sel = state.selection.nodes.size ? ' · ' + state.selection.nodes.size + ' selected' : state.selection.link ? ' · link selected' : '';
    const ms = state.stats.big ? util.fmtMs(state.stats.big.ms) : (state.stats.small ? util.fmtMs(state.stats.small.ms) : '—');
    dom.statusBar.textContent = [
      g.nodes.length + ' nodes', g.links.length + ' links',
      'eval ' + ms, 'zoom ' + zoom + '%',
      'output ' + (Engine.nodeById(g, g.outputId) ? Engine.nodeById(g, g.outputId).title : 'none'),
      state.savedAt ? 'saved ' + util.fmtClock(state.savedAt) : 'unsaved',
    ].join('  ·  ') + sel;
  }

  function updateEmptyHint() {
    dom.emptyHint.hidden = state.graph.nodes.length > 0;
  }

  /* -------------------------------------------------------- persistence -- */

  const markDirty = util.debounce(() => {
    if (!state.settings.autosave) { updateStatus(); return; }
    try {
      global.localStorage.setItem(STORE_GRAPH, JSON.stringify(Engine.serialize(state.graph)));
      state.savedAt = new Date();
      updateStatus();
      if (inspRefs) updateInspectorStats();
    } catch (e) {
      toast('Autosave failed: ' + e.message, 'error');
    }
  }, 700);

  function saveSettings() {
    try { global.localStorage.setItem(STORE_SETTINGS, JSON.stringify(state.settings)); } catch (e) { /* private mode */ }
  }

  function loadSettings() {
    try {
      const raw = global.localStorage.getItem(STORE_SETTINGS);
      if (raw) Object.assign(state.settings, DEFAULT_SETTINGS, JSON.parse(raw));
    } catch (e) { /* ignore */ }
  }

  function loadStoredGraph() {
    let raw = null;
    try { raw = global.localStorage.getItem(STORE_GRAPH); } catch (e) { return null; }
    if (!raw) return null;
    const res = Engine.deserialize(raw);
    if (!res.graph || !res.graph.nodes.length) return null;
    return res.graph;
  }

  /* ------------------------------------------------------------------ I/O -- */

  function saveJson() {
    const name = (state.graph.name || 'graph').replace(/[^\w.-]+/g, '_');
    util.downloadText(JSON.stringify(Engine.serialize(state.graph), null, 2), name + '.json');
    toast('Graph JSON downloaded');
  }

  function importJson(file) {
    const reader = new FileReader();
    reader.onload = () => {
      const res = Engine.deserialize(String(reader.result));
      if (!res.graph) { toast(res.warnings[0] || 'Import failed', 'error'); return; }
      setGraph(res.graph, { fit: true });
      resetHistory();
      state.savedAt = new Date();
      toast('Imported ' + res.graph.nodes.length + ' nodes' + (res.warnings.length ? ' (' + res.warnings.length + ' dropped)' : ''), res.warnings.length ? 'warn' : 'ok');
      res.warnings.slice(0, 3).forEach((w) => toast(w, 'warn'));
    };
    reader.onerror = () => toast('Could not read the file', 'error');
    reader.readAsText(file);
  }

  function exportPng(longEdge) {
    const target = previewTargetId();
    if (!target) { toast('Nothing to export: preview an node or add an Output node', 'error'); return; }
    const size = Engine.aspectSize(state.graph.aspect, longEdge);
    const scope = Engine.ancestorsOf(state.graph, target);
    const estimate = (size.w * size.h * scope.size) / 1e6;
    if (estimate > 90) {
      toast('That is ~' + Math.round(estimate) + 'M float pixels; try a smaller export', 'warn', 4000);
      return;
    }
    toast('Rendering ' + size.w + '×' + size.h + ' (' + scope.size + ' nodes)…');
    setTimeout(() => {
      const t0 = util.now();
      const cache = Engine.createCache();
      let pass;
      try {
        pass = Engine.evaluate(state.graph, { w: size.w, h: size.h, only: target, cache });
      } catch (e) {
        toast('Render failed: ' + e.message, 'error', 5000);
        return;
      }
      const r = pass.results.get(target);
      if (!r || r.error) { toast('Render failed: ' + (r ? r.error : 'no result'), 'error', 5000); return; }
      const canvas = util.textureToCanvas(r.tex);
      canvas.toBlob((blob) => {
        if (!blob) { toast('PNG encoding failed', 'error'); return; }
        const name = (state.graph.name || 'render').replace(/[^\w.-]+/g, '_');
        util.downloadBlob(blob, name + '_' + size.w + 'x' + size.h + '.png');
        toast('Exported ' + size.w + '×' + size.h + ' in ' + util.fmtMs(util.now() - t0), 'ok', 3400);
      }, 'image/png');
    }, 40);
  }

  /* --------------------------------------------------------------- layout -- */

  function applySettings() {
    dom.chkGrid.checked = state.settings.showGrid;
    dom.chkSnap.checked = state.settings.snap;
    dom.chkAuto.checked = state.settings.autosave;
    dom.selPreviewRes.value = String(state.settings.previewLong);
    dom.selExportRes.value = String(state.settings.exportLong);
    dom.palette.classList.toggle('collapsed', !state.settings.paletteOpen);
    dom.inspector.classList.toggle('collapsed', !state.settings.inspectorOpen);
    dom.previewBox.classList.toggle('no-checker', !state.settings.checkerPreview);
    saveSettings();
    updateStatus();
  }

  function syncAspectSelect() {
    if (dom.selAspect) dom.selAspect.value = state.graph.aspect;
  }

  function toggleLayout(which) {
    if (which === 'palette') state.settings.paletteOpen = !state.settings.paletteOpen;
    else if (which === 'inspector') state.settings.inspectorOpen = !state.settings.inspectorOpen;
    else if (which === 'checker') state.settings.checkerPreview = !state.settings.checkerPreview;
    applySettings();
    requestAnimationFrame(() => { viewport.resize(); scheduleEval(true); });
  }

  /* -------------------------------------------------------------- modal -- */

  const SHORTCUTS = [
    ['Wheel / Ctrl+Wheel', 'Zoom at cursor'],
    ['Middle-drag, Space+drag, Alt+drag', 'Pan the canvas'],
    ['Double-click canvas', 'Add node at that point'],
    ['Drag socket → socket', 'Connect (cycle-safe)'],
    ['Drag input socket out', 'Detach the existing link'],
    ['Drop a link on empty canvas', 'Pick the next node'],
    ['Double-click a link', 'Delete the link'],
    ['Double-click a node title', 'Rename the node'],
    ['Shift+click / marquee', 'Multi-select'],
    ['Del / Backspace', 'Delete selection'],
    ['Ctrl+Z, Ctrl+Y or Ctrl+Shift+Z', 'Undo / redo'],
    ['Ctrl+D', 'Duplicate selection'],
    ['Ctrl+C, Ctrl+V', 'Copy / paste nodes'],
    ['Ctrl+A', 'Select all'],
    ['M', 'Mute / unmute selection'],
    ['P', 'Preview selected node'],
    ['F', 'Frame selection'],
    ['Home', 'Fit the whole graph'],
    ['Ctrl+S', 'Download graph JSON'],
    ['Ctrl+E', 'Export PNG'],
    ['Ctrl+O', 'Import graph JSON'],
    ['?', 'This list'],
  ];

  function openModal(title, rows) {
    const table = el('div', { class: 'modal-list' }, rows.map((r) => el('div', { class: 'modal-row' }, [
      el('span', { class: 'mr-key', text: r[0] }), el('span', { class: 'mr-text', text: r[1] }),
    ])));
    const box = el('div', { class: 'modal-box' }, [
      el('div', { class: 'modal-head' }, [el('h3', { text: title }), el('button', { class: 'btn', text: 'Close', type: 'button', on: { click: closeModal } })]),
      table,
    ]);
    dom.modal.hidden = false;
    dom.modal.textContent = '';
    dom.modal.appendChild(box);
    dom.modal.addEventListener('pointerdown', (e) => { if (e.target === dom.modal) closeModal(); });
  }
  function closeModal() { dom.modal.hidden = true; }

  /* --------------------------------------------------------------- toolbar -- */

  function loadPreset(key, label) {
    const g = Engine.preset(key);
    setGraph(g, { fit: true });
    resetHistory();
    state.savedAt = new Date();
    markDirty();
    toast('Loaded ' + (label || g.name) + ' — ' + g.nodes.length + ' nodes wired');
  }

  function wireToolbar() {
    util.qsa('[data-act]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const act = btn.dataset.act;
        const rect = btn.getBoundingClientRect();
        switch (act) {
          case 'add-node': {
            openAddMenu(rect.left, rect.bottom + 6, viewCentreWorld(), null);
            break;
          }
          case 'demo': loadPreset('nebula'); break;
          case 'presets': {
            mountMenu(Engine.PRESETS.map((p) => menuItem({ label: p.name, action: () => loadPreset(p.key, p.name) })), rect.left, rect.bottom + 6);
            break;
          }
          case 'undo': undo(); break;
          case 'redo': redo(); break;
          case 'fit': viewport.fitAll(); break;
          case 'frame': {
            const ids = selectedIds();
            viewport.fitTo(ids.length ? ids.map((id) => viewport.nodeRect(id)) : state.graph.nodes.map((n) => viewport.nodeRect(n.id)), true);
            break;
          }
          case 'export-png': exportPng(state.settings.exportLong); break;
          case 'save-json': saveJson(); break;
          case 'import-json': dom.fileInput.click(); break;
          case 'clear': {
            if (!state.graph.nodes.length) { toast('Canvas is already empty'); break; }
            if (window.confirm('Remove all ' + state.graph.nodes.length + ' nodes?')) {
              setGraph(Engine.createGraph({ name: 'Untitled graph', aspect: state.graph.aspect }), { fit: false });
              resetHistory();
            }
            break;
          }
          case 'help': openModal('Keyboard and mouse', SHORTCUTS); break;
          case 'toggle-palette': toggleLayout('palette'); break;
          case 'toggle-inspector': toggleLayout('inspector'); break;
          case 'toggle-checker': toggleLayout('checker'); break;
          default: break;
        }
        if (e) e.stopPropagation();
      });
    });

    dom.selAspect.addEventListener('change', () => setAspect(dom.selAspect.value));
    dom.selPreviewRes.addEventListener('change', () => { state.settings.previewLong = Number(dom.selPreviewRes.value); applySettings(); scheduleEval(true); });
    dom.selExportRes.addEventListener('change', () => { state.settings.exportLong = Number(dom.selExportRes.value); applySettings(); });
    dom.chkGrid.addEventListener('change', () => { state.settings.showGrid = dom.chkGrid.checked; applySettings(); viewport.changed(); });
    dom.chkSnap.addEventListener('change', () => { state.settings.snap = dom.chkSnap.checked; applySettings(); });
    dom.chkAuto.addEventListener('change', () => { state.settings.autosave = dom.chkAuto.checked; applySettings(); if (state.settings.autosave) markDirty(); });
    dom.graphName.addEventListener('input', () => { state.graph.name = dom.graphName.value; markDirty(); });
    dom.graphName.addEventListener('change', () => commit('rename graph', null));
    dom.paletteSearch.addEventListener('input', () => filterPalette(dom.paletteSearch.value));
    dom.fileInput.addEventListener('change', () => { if (dom.fileInput.files[0]) importJson(dom.fileInput.files[0]); dom.fileInput.value = ''; });

    dom.emptyDemo.addEventListener('click', () => loadPreset('nebula'));
    dom.emptyAdd.addEventListener('click', () => {
      const r = dom.viewport.getBoundingClientRect();
      openAddMenu(r.left + r.width / 2 - 140, r.top + r.height / 2 - 120, viewport.screenToWorld(r.left + r.width / 2, r.top + r.height / 2), null);
    });

    // palette drag & drop onto the canvas
    dom.viewport.addEventListener('dragover', (e) => {
      if (!Array.from(e.dataTransfer.types || []).includes('text/plain')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    });
    dom.viewport.addEventListener('drop', (e) => {
      const data = e.dataTransfer.getData('text/plain');
      if (!data || !data.startsWith('node-type:')) return;
      e.preventDefault();
      const type = data.slice('node-type:'.length);
      if (!Nodes.get(type)) return;
      addNodeAt(type, viewport.screenToWorld(e.clientX, e.clientY), { placeAtPointer: true });
    });
  }

  /* ------------------------------------------------------------- keyboard -- */

  function isTyping(t) {
    return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  }

  function wireKeys() {
    util.on(window, 'keydown', (e) => {
      if (e.key === 'Escape') { closeMenus(); closeModal(); viewport.cancelDrag(); return; }
      if (isTyping(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
      if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) { e.preventDefault(); redo(); return; }
      if (mod && key === 'd') { e.preventDefault(); duplicateSelection(); return; }
      if (mod && key === 'c') { e.preventDefault(); copySelection(); return; }
      if (mod && key === 'v') { e.preventDefault(); pasteClipboard(viewCentreWorld()); return; }
      if (mod && key === 'a') { e.preventDefault(); selectAll(); return; }
      if (mod && key === 's') { e.preventDefault(); saveJson(); return; }
      if (mod && key === 'o') { e.preventDefault(); dom.fileInput.click(); return; }
      if (mod && key === 'e') { e.preventDefault(); exportPng(state.settings.exportLong); return; }
      if (mod) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelection(); return; }
      if (key === 'm') { const ids = selectedIds(); if (ids.length) toggleMute(ids); return; }
      if (key === 'p') { const ids = selectedIds(); if (ids.length) setPreviewTarget(ids[ids.length - 1]); return; }
      if (key === 'f') { const ids = selectedIds(); viewport.fitTo(ids.length ? ids.map((i) => viewport.nodeRect(i)) : [], true); return; }
      if (e.key === 'Home') { e.preventDefault(); viewport.fitAll(); return; }
      if (e.key === '?' || (e.shiftKey && e.key === '/')) { openModal('Keyboard and mouse', SHORTCUTS); return; }
      if (e.code === 'Space') { state.space = true; dom.viewport.classList.add('space-ready'); e.preventDefault(); }
    });
    util.on(window, 'keyup', (e) => {
      if (e.code === 'Space') { state.space = false; dom.viewport.classList.remove('space-ready'); }
    });
    util.on(window, 'blur', () => { state.space = false; dom.viewport.classList.remove('space-ready'); });

    // lower the preview resolution while a slider is being dragged
    util.on(window, 'pointerdown', (e) => {
      if (e.target && e.target.type === 'range') { state.interactive = true; }
      if (!dom.menus.contains(e.target)) closeMenus();
    });
    util.on(window, 'pointerup', () => {
      if (state.interactive) { state.interactive = false; scheduleEval(true); }
    });
  }

  /* ------------------------------------------------------------------ boot -- */

  function cacheDom() {
    dom.viewport = qs('#viewport');
    dom.nodeLayer = qs('#nodeLayer');
    dom.palette = qs('#palette');
    dom.paletteList = qs('#paletteList');
    dom.paletteSearch = qs('#paletteSearch');
    dom.inspector = qs('#inspector');
    dom.inspBody = qs('#inspBody');
    dom.inspTitle = qs('#inspTitle');
    dom.statusBar = qs('#statusBar');
    dom.previewCanvas = qs('#previewCanvas');
    dom.previewBox = qs('#previewBox');
    dom.previewLabel = qs('#previewLabel');
    dom.previewTag = qs('#previewTag');
    dom.previewMeta = qs('#previewMeta');
    dom.previewEmpty = qs('#previewEmpty');
    dom.emptyHint = qs('#emptyHint');
    dom.emptyDemo = qs('#emptyDemo');
    dom.emptyAdd = qs('#emptyAdd');
    dom.menus = qs('#menus');
    dom.toasts = qs('#toasts');
    dom.modal = qs('#modal');
    dom.fileInput = qs('#fileInput');
    dom.selAspect = qs('#selAspect');
    dom.selPreviewRes = qs('#selPreviewRes');
    dom.selExportRes = qs('#selExportRes');
    dom.chkGrid = qs('#chkGrid');
    dom.chkSnap = qs('#chkSnap');
    dom.chkAuto = qs('#chkAuto');
    dom.graphName = qs('#graphName');
    dom.undoBtn = qs('#btnUndo');
    dom.redoBtn = qs('#btnRedo');
    dom.undoCount = qs('#undoCount');
    dom.redoCount = qs('#redoCount');
    dom.hist = qs('#histCanvas');
  }

  function buildSelects() {
    for (const a of Engine.ASPECTS) dom.selAspect.appendChild(el('option', { value: a.key, text: a.label }));
    for (const v of [320, 512, 768, 1024, 1440]) dom.selPreviewRes.appendChild(el('option', { value: v, text: v + ' px preview' }));
    for (const v of [512, 1024, 2048, 4096]) dom.selExportRes.appendChild(el('option', { value: v, text: v + ' px PNG' }));
  }

  function boot() {
    cacheDom();
    buildSelects();
    loadSettings();

    viewport = new S.Viewport({ container: dom.viewport, cards: state.cards, getState: viewportState, callbacks: viewportCallbacks }).install();

    buildPalette();
    wireToolbar();
    wireKeys();
    applySettings();

    const params = new URLSearchParams(global.location.search);
    const presetKey = params.get('preset');
    let graph = null;
    if (!presetKey) graph = loadStoredGraph();
    if (!graph) graph = Engine.preset(presetKey || 'nebula');
    setGraph(graph, { fit: true });
    if (presetKey) toast('Loaded preset "' + presetKey + '"');

    dom.graphName.value = state.graph.name;
    setPreviewTarget(state.graph.outputId);
    state.savedAt = new Date();
    updateStatus();

    util.on(global, 'beforeunload', () => {
      if (state.settings.autosave) {
        try { global.localStorage.setItem(STORE_GRAPH, JSON.stringify(Engine.serialize(state.graph))); } catch (e) { /* ignore */ }
      }
    });
  }

  S.App = {
    state, boot, toast, addNodeAt, deleteSelection, duplicateSelection, setParam, setPreviewTarget,
    setOutput, setAspect, selectOnly, toggleMute, undo, redo, commit, resetHistory, runPass, scheduleEval,
    exportPng, saveJson, importJson, loadPreset, openAddMenu, renderInspector, updateStatus,
    get history() { return history; },
    get viewport() { return viewport; },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
