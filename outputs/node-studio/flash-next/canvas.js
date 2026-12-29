/* canvas.js - infinite viewport: camera, dynamic grid, bezier links, gestures. */
(function (global) {
  'use strict';

  const S = (global.Studio = global.Studio || {});
  const util = S.util;
  const Engine = S.Engine;

  const GRID_BASE = 64;   // world units between major lines at 100% zoom
  const MIN_MAJOR_PX = 96;
  const MIN_SUB_PX = 13;  // only subdivide a level once its lines are this far apart
  const LINK_HIT_PX = 7;
  const SOCKET_SNAP_PX = 26;

  /** Offset of an element inside an ancestor, walking the offsetParent chain. */
  function offsetWithin(el, ancestor) {
    let x = 0, y = 0, n = el;
    while (n && n !== ancestor) {
      x += n.offsetLeft;
      y += n.offsetTop;
      n = n.offsetParent;
      if (!n) break;
    }
    return n === ancestor ? { x, y } : null;
  }

  function cubicAt(p0, c1, c2, p1, t) {
    const mt = 1 - t;
    return mt * mt * mt * p0 + 3 * mt * mt * t * c1 + 3 * mt * t * t * c2 + t * t * t * p1;
  }

  class Viewport {
    /**
     * @param {object} opts {container, cards, getState, callbacks}
     *   cards: Map<nodeId, cardHandle> as produced by Nodes.buildCard
     *   getState(): {graph, selection:{nodes:Set, link:null}, snap:boolean, gridSize:number, showGrid:boolean, space:boolean}
     */
    constructor(opts) {
      this.container = opts.container;
      this.cards = opts.cards;
      this.getState = opts.getState;
      this.cb = opts.callbacks || {};
      this.cam = { x: -400, y: -220, scale: 0.85 };
      this.dpr = Math.max(1, Math.min(2.5, global.devicePixelRatio || 1));
      this.w = 1;
      this.h = 1;
      this.temp = null;        // {from:{x,y}, to:{x,y}, valid:boolean} in world space
      this.marquee = null;     // {x0,y0,x1,y1} in world space
      this.hoverLink = null;   // link id
      this.hoverSocket = null; // {nodeId, io, key}
      this.drag = null;
      this._raf = 0;
      this._dirty = true;
      this._socketDirty = true;
    }

    install() {
      this.grid = util.qs('#gridCanvas', this.container);
      this.layer = util.qs('#nodeLayer', this.container);
      this.overlay = util.qs('#overlayCanvas', this.container);
      this.gctx = this.grid.getContext('2d');
      this.octx = this.overlay.getContext('2d');

      this._ro = new ResizeObserver(() => this.resize());
      this._ro.observe(this.container);
      this.resize();

      const c = this.container;
      util.on(c, 'wheel', (e) => this.onWheel(e), { passive: false });
      util.on(c, 'pointerdown', (e) => this.onPointerDown(e));
      util.on(c, 'dblclick', (e) => this.onDblClick(e));
      util.on(c, 'contextmenu', (e) => this.onContextMenu(e));
      util.on(c, 'pointermove', (e) => this.onHover(e));
      // drag gestures must survive the cursor leaving the canvas
      util.on(window, 'pointermove', (e) => this.onPointerMoveGlobal(e));
      util.on(window, 'pointerup', (e) => this.onPointerUp(e));
      util.on(window, 'pointercancel', () => this.cancelDrag());
      return this;
    }

    /* ------------------------------------------------------------- camera -- */

    screenToWorld(sx, sy) {
      const r = this.container.getBoundingClientRect();
      const px = isFinite(sx) ? sx : this.w / 2;
      const py = isFinite(sy) ? sy : this.h / 2;
      return { x: (px - r.left) / this.cam.scale + this.cam.x, y: (py - r.top) / this.cam.scale + this.cam.y };
    }
    worldToScreen(wx, wy) {
      return { x: (wx - this.cam.x) * this.cam.scale, y: (wy - this.cam.y) * this.cam.scale };
    }
    zoomAt(sx, sy, factor) {
      const r = this.container.getBoundingClientRect();
      const px = sx - r.left, py = sy - r.top;
      const before = { x: px / this.cam.scale + this.cam.x, y: py / this.cam.scale + this.cam.y };
      const next = util.clamp(this.cam.scale * factor, 0.08, 4);
      if (next === this.cam.scale) return;
      this.cam.scale = next;
      this.cam.x = before.x - px / next;
      this.cam.y = before.y - py / next;
      this.changed();
    }
    setZoom(next, anchorCentre) {
      const px = anchorCentre === false ? 0 : this.w / 2;
      const py = anchorCentre === false ? 0 : this.h / 2;
      this.zoomAt(px + this.container.getBoundingClientRect().left, py + this.container.getBoundingClientRect().top, next / this.cam.scale);
    }
    panByScreen(dx, dy) {
      this.cam.x -= dx / this.cam.scale;
      this.cam.y -= dy / this.cam.scale;
      this.changed();
    }
    /** Frame a set of nodes (or everything) with padding. */
    fitTo(rects, animate) {
      const list = (rects || []).filter((r) => r && isFinite(r.x) && isFinite(r.y) && isFinite(r.w) && isFinite(r.h));
      if (!list.length) {
        this.cam = { x: -this.w / 2, y: -this.h / 2, scale: isFinite(this.cam.scale) ? Math.max(0.25, this.cam.scale) : 0.5 };
        this.changed();
        return;
      }
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const r of list) {
        x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y);
        x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h);
      }
      const pad = 80;
      const sx = (this.w - pad * 2) / Math.max(1, x1 - x0);
      const sy = (this.h - pad * 2) / Math.max(1, y1 - y0);
      const scale = util.clamp(Math.min(sx, sy), 0.08, 1.5);
      const target = { x: (x0 + x1) / 2 - this.w / 2 / scale, y: (y0 + y1) / 2 - this.h / 2 / scale, scale };
      if (!animate) { this.cam = target; this.changed(); return; }
      const from = Object.assign({}, this.cam);
      const t0 = util.now();
      const step = () => {
        const k = util.clamp((util.now() - t0) / 220, 0, 1);
        const e = util.smoothstep(0, 1, k);
        this.cam = { x: util.lerp(from.x, target.x, e), y: util.lerp(from.y, target.y, e), scale: util.lerp(from.scale, target.scale, e) };
        this.changed();
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
    fitAll() {
      const g = this.getState().graph;
      this.fitTo(g.nodes.map((n) => this.nodeRect(n.id)), true);
    }
    focusNode(id) {
      const r = this.nodeRect(id);
      this.fitTo(r ? [r] : [], true);
    }

    /* ------------------------------------------------------------ layout --- */

    nodeRect(id) {
      const card = this.cards.get(id);
      const node = Engine.nodeById(this.getState().graph, id);
      if (!card || !node) return null;
      return {
        x: isFinite(node.x) ? node.x : 0,
        y: isFinite(node.y) ? node.y : 0,
        w: card.root.offsetWidth || 224,
        h: card.root.offsetHeight || 160,
      };
    }

    invalidateLayout() {
      this._socketDirty = true;
      this.changed();
    }

    socketPoint(nodeId, io, key) {
      const card = this.cards.get(nodeId);
      if (!card) return null;
      const el = card.sockets.get(io + ':' + key);
      const node = Engine.nodeById(this.getState().graph, nodeId);
      if (!el || !node) return null;
      if (this._socketDirty || !el.__off) {
        const off = offsetWithin(el, card.root);
        el.__off = off || { x: 0, y: 0 };
      }
      return { x: node.x + el.__off.x + el.offsetWidth / 2, y: node.y + el.__off.y + el.offsetHeight / 2 };
    }

    linkEnds(link) {
      const a = this.socketPoint(link.from, 'out', link.fromKey);
      const b = this.socketPoint(link.to, 'in', link.toKey);
      return a && b ? { a, b } : null;
    }

    /* ------------------------------------------------------------ drawing -- */

    changed() {
      this._dirty = true;
      if (!this._raf) {
        this._raf = requestAnimationFrame(() => {
          this._raf = 0;
          this.render();
        });
      }
    }

    resize() {
      const r = this.container.getBoundingClientRect();
      this.w = Math.max(1, Math.round(r.width));
      this.h = Math.max(1, Math.round(r.height));
      for (const c of [this.grid, this.overlay]) {
        const w = Math.round(this.w * this.dpr), h = Math.round(this.h * this.dpr);
        if (c.width !== w) c.width = w;
        if (c.height !== h) c.height = h;
        c.style.width = this.w + 'px';
        c.style.height = this.h + 'px';
      }
      this.applyLayerTransform();
      this.invalidateLayout();
    }

    applyLayerTransform() {
      const s = this.cam.scale;
      this.layer.style.transform = 'translate(' + (-this.cam.x * s) + 'px,' + (-this.cam.y * s) + 'px) scale(' + s + ')';
      this.layer.classList.toggle('lod-far', s < 0.42);
      this.layer.classList.toggle('lod-mid', s < 0.68);
    }

    render() {
      const state = this.getState();
      this.applyLayerTransform();
      this.drawGrid(state);
      this.drawLinks(state);
      this.drawOverlay(state);
      this._dirty = false;
      if (this.cb.onRender) this.cb.onRender();
    }

    drawGrid(state) {
      const ctx = this.gctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.w, this.h);
      if (!state.showGrid) return;
      const scale = this.cam.scale;

      let level = Math.round(Math.log(MIN_MAJOR_PX / (GRID_BASE * scale)) / Math.log(4));
      level = util.clamp(level, -6, 10);
      const major = GRID_BASE * Math.pow(4, level);

      const wx0 = this.cam.x, wy0 = this.cam.y;
      const wx1 = this.cam.x + this.w / scale, wy1 = this.cam.y + this.h / scale;

      const lines = (step, cb) => {
        const start = Math.floor(wx0 / step) * step;
        const count = Math.min(4000, Math.ceil((wx1 - wx0) / step));
        for (let i = 0; i <= count; i++) cb(start + i * step);
      };

      // subdivision levels, finest last so they sit on top of nothing important
      const subs = [];
      for (let i = 3; i >= 1; i--) {
        const step = major / Math.pow(4, i);
        if (step * scale >= MIN_SUB_PX) subs.push(step);
      }
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#171c25';
      ctx.beginPath();
      for (const step of subs) {
        lines(step, (x) => { const sx = snap((x - wx0) * scale); ctx.moveTo(sx, 0); ctx.lineTo(sx, this.h); });
        const startY = Math.floor(wy0 / step) * step;
        const cntY = Math.min(4000, Math.ceil((wy1 - wy0) / step));
        for (let i = 0; i <= cntY; i++) { const sy = snap((startY + i * step - wy0) * scale); ctx.moveTo(0, sy); ctx.lineTo(this.w, sy); }
        ctx.stroke();
        ctx.beginPath();
      }
      ctx.strokeStyle = '#232c3a';
      ctx.beginPath();
      lines(major, (x) => { const sx = snap((x - wx0) * scale); ctx.moveTo(sx, 0); ctx.lineTo(sx, this.h); });
      const startY = Math.floor(wy0 / major) * major;
      const cntY = Math.min(4000, Math.ceil((wy1 - wy0) / major));
      for (let i = 0; i <= cntY; i++) { const sy = snap((startY + i * major - wy0) * scale); ctx.moveTo(0, sy); ctx.lineTo(this.w, sy); }
      ctx.stroke();

      // world axes
      ctx.strokeStyle = 'rgba(120,150,190,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const ax = snap((0 - wx0) * scale), ay = snap((0 - wy0) * scale);
      if (ax > -2 && ax < this.w + 2) { ctx.moveTo(ax, 0); ctx.lineTo(ax, this.h); }
      if (ay > -2 && ay < this.h + 2) { ctx.moveTo(0, ay); ctx.lineTo(this.w, ay); }
      ctx.stroke();

      // spacing readout
      ctx.fillStyle = 'rgba(150,170,195,0.55)';
      ctx.font = '11px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillText('grid ' + Math.round(major) + 'px  zoom ' + Math.round(scale * 100) + '%', 10, this.h - 10);
    }

    drawLinks(state) {
      const ctx = this.gctx;
      const g = state.graph;
      for (const link of g.links) {
        const ends = this.linkEnds(link);
        if (!ends) continue;
        const a = this.worldToScreen(ends.a.x, ends.a.y);
        const b = this.worldToScreen(ends.b.x, ends.b.y);
        const src = Engine.nodeById(g, link.from);
        const def = src && S.Nodes.get(src.type);
        const color = def ? S.Nodes.catColor(def.cat) : '#8894a8';
        const selected = state.selection.link === link.id;
        const hovered = this.hoverLink === link.id;
        const dim = state.selection.nodes.size && !state.selection.nodes.has(link.from) && !state.selection.nodes.has(link.to);
        ctx.save();
        ctx.lineWidth = selected ? 3.6 : hovered ? 3.2 : 2.4;
        ctx.strokeStyle = selected ? '#ffffff' : hovered ? '#dfe8f5' : color;
        ctx.globalAlpha = dim ? 0.45 : selected || hovered ? 1 : 0.9;
        if (selected || hovered) {
          ctx.shadowColor = color;
          ctx.shadowBlur = 12;
        }
        ctx.beginPath();
        this.traceBezier(ctx, a, b);
        ctx.stroke();
        ctx.restore();
        drawTerminal(ctx, b, color);
      }
    }

    traceBezier(ctx, a, b) {
      const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
      const off = util.clamp(dx * 0.5, 42, 220) + Math.min(140, dy * 0.16) + (b.x < a.x ? 110 : 0);
      ctx.moveTo(a.x, a.y);
      ctx.bezierCurveTo(a.x + off, a.y, b.x - off, b.y, b.x, b.y);
    }

    drawOverlay(state) {
      const ctx = this.octx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.w, this.h);

      if (this.marquee) {
        const a = this.worldToScreen(this.marquee.x0, this.marquee.y0);
        const b = this.worldToScreen(this.marquee.x1, this.marquee.y1);
        const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
        ctx.fillStyle = 'rgba(90,167,240,0.12)';
        ctx.fillRect(x, y, w, h);
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = 'rgba(140,190,255,0.9)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, w, h);
        ctx.setLineDash([]);
      }

      if (this.temp) {
        const a = this.worldToScreen(this.temp.from.x, this.temp.from.y);
        const b = this.worldToScreen(this.temp.to.x, this.temp.to.y);
        ctx.save();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = this.temp.valid === false ? '#ff6b6b' : this.temp.color || '#8fb8ff';
        ctx.setLineDash(this.temp.valid === false ? [6, 4] : []);
        ctx.shadowColor = ctx.strokeStyle;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        if (this.temp.flip) this.traceBezier(ctx, b, a);
        else this.traceBezier(ctx, a, b);
        ctx.stroke();
        ctx.restore();
        drawTerminal(ctx, this.temp.flip ? a : b, ctx.strokeStyle);
      }

      if (this.hoverSocket) {
        const p = this.socketPoint(this.hoverSocket.nodeId, this.hoverSocket.io, this.hoverSocket.key);
        if (p) {
          const s = this.worldToScreen(p.x, p.y);
          ctx.save();
          ctx.strokeStyle = '#ffffff';
          ctx.fillStyle = 'rgba(255,255,255,0.25)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(s.x, s.y, 9, 0, util.TAU);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    /* --------------------------------------------------------- hit testing -- */

    /** Sample the bezier of every link in screen space; nearest within tolerance wins. */
    hitTestLink(sx, sy) {
      const state = this.getState();
      const r = this.container.getBoundingClientRect();
      const px = sx - r.left, py = sy - r.top;
      let best = null, bestD = LINK_HIT_PX;
      for (const link of state.graph.links) {
        const ends = this.linkEnds(link);
        if (!ends) continue;
        const a = this.worldToScreen(ends.a.x, ends.a.y);
        const b = this.worldToScreen(ends.b.x, ends.b.y);
        const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
        const off = util.clamp(dx * 0.5, 42, 220) + Math.min(140, dy * 0.16) + (b.x < a.x ? 110 : 0);
        const c1 = { x: a.x + off, y: a.y }, c2 = { x: b.x - off, y: b.y };
        let prevX = a.x, prevY = a.y;
        for (let i = 1; i <= 40; i++) {
          const t = i / 40;
          const cx = cubicAt(a.x, c1.x, c2.x, b.x, t), cy = cubicAt(a.y, c1.y, c2.y, b.y, t);
          const d = distToSegment(px, py, prevX, prevY, cx, cy);
          if (d < bestD) { bestD = d; best = link; }
          prevX = cx; prevY = cy;
        }
      }
      return best;
    }

    /** Nearest socket of the requested kind within snap distance. */
    hitTestSocket(sx, sy, wantIo, exclude) {
      const r = this.container.getBoundingClientRect();
      const px = sx - r.left, py = sy - r.top;
      let best = null, bestD = SOCKET_SNAP_PX;
      for (const [nodeId, card] of this.cards) {
        for (const [spec, el] of card.sockets) {
          const [io, key] = spec.split(':');
          if (wantIo && io !== wantIo) continue;
          if (exclude && exclude.nodeId === nodeId && exclude.io === io && exclude.key === key) continue;
          if (exclude && exclude.nodeId === nodeId && io === 'in') continue; // never feed a node from itself
          const p = this.socketPoint(nodeId, io, key);
          if (!p) continue;
          const s = this.worldToScreen(p.x, p.y);
          const d = Math.hypot(s.x - px, s.y - py);
          if (d < bestD) { bestD = d; best = { nodeId, io, key, point: p }; }
        }
      }
      return best;
    }

    /* ------------------------------------------------------------ gestures -- */

    onWheel(e) {
      e.preventDefault();
      if (e.shiftKey && !e.ctrlKey) { this.panByScreen(e.deltaY, 0); return; }
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.h : 1;
      const delta = e.deltaY * unit;
      const factor = Math.exp(-delta * 0.0016);
      if (e.ctrlKey) this.zoomAt(e.clientX, e.clientY, Math.exp(-delta * 0.0035));
      else this.zoomAt(e.clientX, e.clientY, factor);
      if (this.cb.onViewChange) this.cb.onViewChange();
    }

    onPointerDown(e) {
      if (e.button === 2) return; // context menu handled on contextmenu
      const state = this.getState();
      const target = e.target;
      if (target.closest && target.closest('input,select,textarea,button')) return;

      const panGesture = e.button === 1 || (e.button === 0 && (state.space || e.altKey));
      const socketEl = target.closest && target.closest('.socket');
      const cardEl = target.closest && target.closest('.node-card');

      if (panGesture) {
        this.beginDrag({ kind: 'pan', x: e.clientX, y: e.clientY }, e);
        this.container.classList.add('panning');
        return;
      }

      if (socketEl) {
        e.preventDefault();
        e.stopPropagation();
        const info = { nodeId: socketEl.dataset.id, io: socketEl.dataset.io, key: socketEl.dataset.key };
        const point = this.socketPoint(info.nodeId, info.io, info.key);
        this.beginDrag({ kind: 'socket', info, origin: point, moved: false }, e);
        if (this.cb.onSocketDown) this.cb.onSocketDown(info, e);
        return;
      }

      if (cardEl) {
        const id = cardEl.dataset.id;
        this.beginDrag({ kind: 'node', id, startWorld: this.screenToWorld(e.clientX, e.clientY), moved: false }, e);
        if (this.cb.onNodeDown) this.cb.onNodeDown(id, e);
        return;
      }

      const link = this.hitTestLink(e.clientX, e.clientY);
      if (link && !e.shiftKey) {
        this.beginDrag({ kind: 'link', link }, e);
        if (this.cb.onLinkDown) this.cb.onLinkDown(link, e);
        return;
      }

      this.beginDrag({ kind: 'marquee', start: this.screenToWorld(e.clientX, e.clientY), additive: e.shiftKey }, e);
      if (this.cb.onBackgroundDown) this.cb.onBackgroundDown(e);
    }

    beginDrag(drag, e) {
      this.drag = drag;
      drag.pointerId = e.pointerId;
      // Capture keeps the gesture alive over iframes and outside the window. Synthetic or
      // already-released pointer ids reject here, and the window listeners cover that case.
      try {
        if (drag.pointerId !== undefined && this.container.setPointerCapture) this.container.setPointerCapture(drag.pointerId);
      } catch (err) { /* not a live pointer */ }
    }

    onPointerMoveGlobal(e) {
      const d = this.drag;
      if (!d) return;
      if (d.kind === 'pan') {
        this.panByScreen(e.clientX - d.x, e.clientY - d.y);
        d.x = e.clientX; d.y = e.clientY;
        if (this.cb.onViewChange) this.cb.onViewChange();
        return;
      }
      const world = this.screenToWorld(e.clientX, e.clientY);
      if (d.kind === 'socket') {
        const state = this.getState();
        const target = this.hitTestSocket(e.clientX, e.clientY, d.info.io === 'out' ? 'in' : 'out', d.info);
        d.moved = true;
        const color = d.info.io === 'out' ? this.socketColor(d.info) : '#8fb8ff';
        this.temp = target
          ? { from: d.origin, to: target.point, color, valid: true, flip: d.info.io === 'in' }
          : { from: d.origin, to: world, color, valid: true, flip: d.info.io === 'in' };
        this.hoverSocket = target ? { nodeId: target.nodeId, io: target.io, key: target.key } : null;
        this.changed();
        if (this.cb.onSocketUpdate) this.cb.onSocketUpdate(target, world, state);
        return;
      }
      if (d.kind === 'node') {
        const dx = world.x - d.startWorld.x, dy = world.y - d.startWorld.y;
        if (Math.abs(dx) * this.cam.scale > 2 || Math.abs(dy) * this.cam.scale > 2) d.moved = true;
        if (d.moved && this.cb.onNodeDrag) this.cb.onNodeDrag(dx, dy, 'move');
        return;
      }
      if (d.kind === 'marquee') {
        this.marquee = { x0: d.start.x, y0: d.start.y, x1: world.x, y1: world.y };
        d.moved = true;
        this.changed();
        if (this.cb.onMarquee) this.cb.onMarquee(this.marquee, false);
      }
    }

    onPointerUp(e) {
      const d = this.drag;
      if (!d) return;
      this.container.classList.remove('panning');
      const world = this.screenToWorld(e.clientX, e.clientY);
      if (d.kind === 'socket') {
        const target = this.hitTestSocket(e.clientX, e.clientY, d.info.io === 'out' ? 'in' : 'out', d.info);
        this.temp = null;
        this.hoverSocket = null;
        if (this.cb.onSocketUp) this.cb.onSocketUp(d.info, target, world, e);
      } else if (d.kind === 'node') {
        if (this.cb.onNodeDrag) this.cb.onNodeDrag(0, 0, d.moved ? 'end' : 'click');
      } else if (d.kind === 'marquee') {
        this.marquee = null;
        if (this.cb.onMarquee) this.cb.onMarquee(d.moved ? { x0: d.start.x, y0: d.start.y, x1: world.x, y1: world.y } : null, true);
      }
      this.drag = null;
      this.changed();
    }

    cancelDrag() {
      if (this.drag && this.drag.kind === 'socket') { this.temp = null; this.hoverSocket = null; }
      this.marquee = null;
      this.drag = null;
      this.container.classList.remove('panning');
      this.changed();
    }

    onHover(e) {
      if (this.drag) return;
      const overSocket = e.target.closest && e.target.closest('.socket');
      const link = overSocket ? null : this.hitTestLink(e.clientX, e.clientY);
      const changedLink = link !== this.hoverLink;
      const changedSocket = (overSocket ? overSocket.dataset.id + overSocket.dataset.io : null) !== (this._hoverSocketEl ? this._hoverSocketEl.dataset.id + this._hoverSocketEl.dataset.io : null);
      this.hoverLink = link ? link.id : null;
      this._hoverSocketEl = overSocket || null;
      this.container.classList.toggle('link-cursor', !!link && !overSocket);
      if (changedLink || changedSocket) this.changed();
    }

    onDblClick(e) {
      if (e.target.closest && e.target.closest('.node-card')) return;
      const link = this.hitTestLink(e.clientX, e.clientY);
      if (link) { if (this.cb.onDeleteLink) this.cb.onDeleteLink(link); return; }
      const world = this.screenToWorld(e.clientX, e.clientY);
      if (this.cb.onBackgroundDblClick) this.cb.onBackgroundDblClick(world, { x: e.clientX, y: e.clientY });
    }

    onContextMenu(e) {
      e.preventDefault();
      const cardEl = e.target.closest && e.target.closest('.node-card');
      if (cardEl) { if (this.cb.onContextMenu) this.cb.onContextMenu(e, { kind: 'node', id: cardEl.dataset.id }); return; }
      const link = this.hitTestLink(e.clientX, e.clientY);
      if (link) { if (this.cb.onContextMenu) this.cb.onContextMenu(e, { kind: 'link', link }); return; }
      const world = this.screenToWorld(e.clientX, e.clientY);
      if (this.cb.onContextMenu) this.cb.onContextMenu(e, { kind: 'background', world });
    }

    socketColor(info) {
      const node = Engine.nodeById(this.getState().graph, info.nodeId);
      const def = node && S.Nodes.get(node.type);
      return def ? S.Nodes.catColor(def.cat) : '#8fb8ff';
    }

    /** Screen-space rect list for all cards, used by marquee selection. */
    nodeIntersecting(rect) {
      const x0 = Math.min(rect.x0, rect.x1), x1 = Math.max(rect.x0, rect.x1);
      const y0 = Math.min(rect.y0, rect.y1), y1 = Math.max(rect.y0, rect.y1);
      const hits = [];
      for (const id of Array.from(this.cards.keys())) {
        const r = this.nodeRect(id);
        if (!r) continue;
        if (r.x < x1 && r.x + r.w > x0 && r.y < y1 && r.y + r.h > y0) hits.push(id);
      }
      return hits;
    }
  }

  function snap(v) { return Math.round(v) + 0.5; }

  function distToSegment(px, py, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) return Math.hypot(px - x0, py - y0);
    let t = ((px - x0) * dx + (py - y0) * dy) / len2;
    t = util.clamp(t, 0, 1);
    return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
  }

  function drawTerminal(ctx, p, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.2, 0, util.TAU);
    ctx.fill();
    ctx.restore();
  }

  S.Viewport = Viewport;
  S.ViewportHelpers = { offsetWithin, cubicAt, distToSegment, GRID_BASE, SOCKET_SNAP_PX };
})(typeof window !== 'undefined' ? window : globalThis);
