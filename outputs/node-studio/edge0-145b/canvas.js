// canvas.js
//
// The viewport engine: infinite canvas transform, the adaptive background
// grid, and the cubic Bezier wires.
//
// Coordinate model
//   screen = world * zoom + pan        (screen px are relative to the viewport
//                                        element's top-left)
//   world  = (screen - pan) / zoom
//
// The node layer is a DOM container whose CSS transform is exactly that
// mapping, so node cards and grid lines and wires all stay in lockstep. The
// grid and the wires are drawn on two canvases: one behind the nodes, one in
// front, so a wire can pass over a card without blocking pointer events.

(function (global) {
  'use strict';

const GRID_BASE = 40;          // world units between major grid lines
const MIN_MINOR_PX = 7;               // stop drawing minors below this
const ZOOM_MIN = 0.15;
const ZOOM_MAX = 4;

const SOCKET_COLORS = {
  image: '#63b3ff',
  float: '#f0c674',
};

function readTheme() {
  const root = getComputedStyle(document.documentElement);
  const read = (name, fallback) => {
    const v = root.getPropertyValue(name).trim();
    return v || fallback;
  };
  return {
    background: read('--canvas-bg', '#0b0e13'),
    gridMinor: read('--grid-minor', 'rgba(255,255,255,0.045)'),
    gridMajor: read('--grid-major', 'rgba(255,255,255,0.085)'),
    gridSuper: read('--grid-super', 'rgba(255,255,255,0.13)'),
    origin: read('--grid-origin', 'rgba(99,179,255,0.35)'),
    wireImage: SOCKET_COLORS.image,
    wireFloat: SOCKET_COLORS.float,
    wireSelected: '#ffffff',
  };
}

class Viewport {
  constructor(options) {
    this.el = options.el;
    this.gridCanvas = options.gridCanvas;
    this.wireCanvas = options.wireCanvas;
    this.nodesLayer = options.nodesLayer;
    this.selectionBox = options.selectionBox;
    this.host = options.host;
    this.theme = options.theme || readTheme();

    this.pan = { x: 0, y: 0 };
    this.zoom = 1;
    this.showGrid = true;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.size = { w: 1, h: 1 };

    this.spaceDown = false;
    this.panDrag = null;         // {startScreen, startPan, pointerId}
    this.marquee = null;         // {startWorld, currentWorld, additive}
    this.dragPreview = null;     // {from:{node,key,type}, world:{x,y}, ok}
    this.renderQueued = false;
    this.renderRequested = false;

    this._attach();
    this._resize();
    this.notify();
    this.requestRender();
  }

  // -----------------------------------------------------------------
  // Transform
  // -----------------------------------------------------------------

  screenToWorld(x, y) {
    return { x: (x - this.pan.x) / this.zoom, y: (y - this.pan.y) / this.zoom };
  }

  worldToScreen(x, y) {
    return { x: x * this.zoom + this.pan.x, y: y * this.zoom + this.pan.y };
  }

  applyTransform() {
    this.nodesLayer.style.transform =
      `translate(${this.pan.x}px, ${this.pan.y}px) scale(${this.zoom})`;
  }

  // Tell the host the viewport changed so the HUD and the level-of-detail
  // class stay in sync.
  notify() {
    this.host.onViewportChange?.({ zoom: this.zoom, pan: this.pan });
  }

  setZoom(next, anchorX, anchorY) {
    const z = clamp(next, ZOOM_MIN, ZOOM_MAX);
    if (Math.abs(z - this.zoom) < 1e-9) return;
    // Keep the world point under the anchor fixed.
    const wx = (anchorX - this.pan.x) / this.zoom;
    const wy = (anchorY - this.pan.y) / this.zoom;
    this.zoom = z;
    this.pan.x = anchorX - wx * z;
    this.pan.y = anchorY - wy * z;
    this.applyTransform();
    this.host.onViewportChange?.({ zoom: this.zoom, pan: this.pan });
    this.requestRender();
  }

  zoomBy(factor, anchorX, anchorY) {
    this.setZoom(this.zoom * factor, anchorX ?? this.size.w / 2, anchorY ?? this.size.h / 2);
  }

  zoomTo(value, anchorX, anchorY) {
    this.setZoom(value, anchorX ?? this.size.w / 2, anchorY ?? this.size.h / 2);
  }

  centerOn(worldX, worldY, zoom = this.zoom) {
    const target = clamp(zoom, ZOOM_MIN, ZOOM_MAX);
    this.zoom = target;
    this.pan.x = this.size.w / 2 - worldX * target;
    this.pan.y = this.size.h / 2 - worldY * target;
    this.applyTransform();
    this.host.onViewportChange?.({ zoom: this.zoom, pan: this.pan });
    this.requestRender();
  }

  fitTo(bounds, padding = 60) {
    if (!bounds || !Number.isFinite(bounds.w) || !Number.isFinite(bounds.h)) {
      this.centerOn(0, 0, 1);
      return;
    }
    const contentW = Math.max(1, bounds.w);
    const contentH = Math.max(1, bounds.h);
    const availableW = Math.max(1, this.size.w - padding * 2);
    const availableH = Math.max(1, this.size.h - padding * 2);
    const z = clamp(Math.min(availableW / contentW, availableH / contentH), ZOOM_MIN, 1.4);
    const cx = bounds.x + contentW / 2;
    const cy = bounds.y + contentH / 2;
    this.zoom = z;
    this.pan.x = this.size.w / 2 - cx * z;
    this.pan.y = this.size.h / 2 - cy * z;
    this.applyTransform();
    this.host.onViewportChange?.({ zoom: this.zoom, pan: this.pan });
    this.requestRender();
  }

  // -----------------------------------------------------------------
  // Canvas sizing
  // -----------------------------------------------------------------

  _resize() {
    const rect = this.el.getBoundingClientRect();
    this.size = { w: Math.max(1, Math.floor(rect.width)), h: Math.max(1, Math.floor(rect.height)) };
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const canvas of [this.gridCanvas, this.wireCanvas]) {
      canvas.width = Math.floor(this.size.w * this.dpr);
      canvas.height = Math.floor(this.size.h * this.dpr);
      canvas.style.width = `${this.size.w}px`;
      canvas.style.height = `${this.size.h}px`;
    }
    this.requestRender();
  }

  localPoint(event) {
    const rect = this.el.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  // -----------------------------------------------------------------
  // Events
  // -----------------------------------------------------------------

  _isEditableTarget(target) {
    if (!target || !target.closest) return false;
    return !!target.closest('input, textarea, select, button, [contenteditable]');
  }

  _attach() {
    const el = this.el;

    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const lines = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaMode === 2 ? e.deltaY * this.size.h : e.deltaY;
      const factor = Math.exp(-lines * 0.0018);
      const p = this.localPoint(e);
      this.zoomBy(factor, p.x, p.y);
    }, { passive: false });

    el.addEventListener('pointerdown', (e) => {
      // Node cards and sockets stop propagation, so reaching this handler
      // means the click landed on the background.
      if (e.button === 2 || e.button === 1 || (e.button === 0 && this.spaceDown)) {
        this._startPan(e);
        return;
      }
      if (e.button === 0) {
        if (this._isEditableTarget(e.target)) return;
        this._startMarquee(e);
      }
    });

    el.addEventListener('dblclick', (e) => {
      if (e.target.closest('.node')) return;
      const bounds = this.host.nodeBoundsAll();
      if (bounds) this.fitTo(bounds, 60);
      else this.centerOn(0, 0, 1);
    });

    el.addEventListener('pointermove', (e) => {
      const p = this.localPoint(e);
      this.host.onPointerMove?.(this.screenToWorld(p.x, p.y), p);
    });

    window.addEventListener('pointermove', (e) => {
      if (this.panDrag) {
        const p = this.localPoint(e);
        this.pan.x = this.panDrag.startPan.x + (p.x - this.panDrag.startScreen.x);
        this.pan.y = this.panDrag.startPan.y + (p.y - this.panDrag.startScreen.y);
        this.applyTransform();
        this.host.onViewportChange?.({ zoom: this.zoom, pan: this.pan });
        this.requestRender();
      } else if (this.marquee) {
        const p = this.localPoint(e);
        const world = this.screenToWorld(p.x, p.y);
        this.marquee.current = world;
        this._updateSelectionBox();
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (this.panDrag) {
        this.panDrag = null;
        el.classList.remove('viewport--panning');
      }
      if (this.marquee) {
        const box = this.marqueeBox();
        this.host.selectInRect(box, this.marquee.additive);
        this.marquee = null;
        this.selectionBox.hidden = true;
        this.requestRender();
      }
    });

    window.addEventListener('pointercancel', () => {
      this.panDrag = null;
      this.marquee = null;
      this.selectionBox.hidden = true;
      el.classList.remove('viewport--panning');
    });

    el.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Space') return;
      if (this._isEditableTarget(e.target)) return;
      if (e.repeat) return;
      this.spaceDown = true;
      el.classList.add('viewport--space');
      e.preventDefault();
    });

    window.addEventListener('keyup', (e) => {
      if (e.code !== 'Space') return;
      this.spaceDown = false;
      el.classList.remove('viewport--space');
    });

    window.addEventListener('blur', () => {
      this.spaceDown = false;
      el.classList.remove('viewport--space');
    });

    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => this._resize()).observe(el);
    }
    window.addEventListener('resize', () => this._resize());
  }

  _startPan(e) {
    const p = this.localPoint(e);
    this.panDrag = { pointerId: e.pointerId, startScreen: p, startPan: { ...this.pan } };
    this.el.classList.add('viewport--panning');
    try { this.el.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    e.preventDefault();
  }

  _startMarquee(e) {
    const p = this.localPoint(e);
    const world = this.screenToWorld(p.x, p.y);
    this.marquee = { start: world, current: world, additive: e.shiftKey };
    if (!e.shiftKey) this.host.clearSelection();
    this.selectionBox.hidden = false;
    this._updateSelectionBox();
  }

  marqueeBox() {
    const a = this.marquee.start, b = this.marquee.current;
    return {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      w: Math.abs(b.x - a.x),
      h: Math.abs(b.y - a.y),
    };
  }

  _updateSelectionBox() {
    const box = this.marqueeBox();
    const a = this.worldToScreen(box.x, box.y);
    const b = this.worldToScreen(box.x + box.w, box.y + box.h);
    const el = this.selectionBox;
    el.style.left = `${Math.min(a.x, b.x)}px`;
    el.style.top = `${Math.min(a.y, b.y)}px`;
    el.style.width = `${Math.abs(b.x - a.x)}px`;
    el.style.height = `${Math.abs(b.y - a.y)}px`;
  }

  // -----------------------------------------------------------------
  // Rendering
  // -----------------------------------------------------------------

  requestRender() {
    if (this.renderQueued) return;
    this.renderQueued = true;
    this.renderRequested = true;
    requestAnimationFrame(() => {
      this.renderQueued = false;
      this.render();
    });
  }

  render() {
    const { w, h } = this.size;
    const gctx = this.gridCanvas.getContext('2d');
    const wctx = this.wireCanvas.getContext('2d');
    gctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    wctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._drawGrid(gctx, w, h);
    this._drawWires(wctx, w, h);
  }

  _drawGrid(ctx, w, h) {
    ctx.fillStyle = this.theme.background;
    ctx.fillRect(0, 0, w, h);
    if (!this.showGrid) return;

    // Pick a major spacing that always lands between 28 and 112 screen px.
    // The four-times subdivisions give a visible hierarchy as you zoom.
    let majorPx = GRID_BASE * this.zoom;
    while (majorPx < 28) majorPx *= 4;
    while (majorPx > 112) majorPx /= 4;
    const minorPx = majorPx / 4;
    const superPx = majorPx * 4;

    const drawLines = (spacing, color, width) => {
      if (spacing < MIN_MINOR_PX) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      let x = this.pan.x % spacing;
      if (x < 0) x += spacing;
      for (; x <= w; x += spacing) {
        const px = Math.round(x) + 0.5;
        ctx.moveTo(px, 0);
        ctx.lineTo(px, h);
      }
      let y = this.pan.y % spacing;
      if (y < 0) y += spacing;
      for (; y <= h; y += spacing) {
        const py = Math.round(y) + 0.5;
        ctx.moveTo(0, py);
        ctx.lineTo(w, py);
      }
      ctx.stroke();
    };

    drawLines(superPx, this.theme.gridSuper, 1);
    drawLines(minorPx, this.theme.gridMinor, 1);
    drawLines(majorPx, this.theme.gridMajor, 1);

    // The world origin gets its own pair of lines so you never lose your
    // bearings while panning far from zero.
    const origin = this.worldToScreen(0, 0);
    ctx.strokeStyle = this.theme.origin;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (origin.x >= 0 && origin.x <= w) {
      const px = Math.round(origin.x) + 0.5;
      ctx.moveTo(px, 0); ctx.lineTo(px, h);
    }
    if (origin.y >= 0 && origin.y <= h) {
      const py = Math.round(origin.y) + 0.5;
      ctx.moveTo(0, py); ctx.lineTo(w, py);
    }
    ctx.stroke();
  }

  _drawWires(ctx, w, h) {
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const selected = this.host.getSelection();
    for (const edge of this.host.getEdges()) {
      const from = this.host.socketWorld(edge.from.node, 'out', edge.from.key);
      const to = this.host.socketWorld(edge.to.node, 'in', edge.to.key);
      if (!from || !to) continue;
      const a = this.worldToScreen(from.x, from.y);
      const b = this.worldToScreen(to.x, to.y);
      if (!visible(a, b, w, h)) continue;

      const selectedEdge = selected.has(edge.from.node) || selected.has(edge.to.node);
      this._drawBezier(ctx, a, b, 1, {
        colorFrom: socketColor(from.type),
        colorTo: socketColor(to.type),
        coerced: from.type !== to.type,
        selected: selectedEdge,
      });
    }

    const preview = this.dragPreview;
    if (preview && preview.world) {
      const from = this.host.socketWorld(preview.from.node, preview.from.dir, preview.from.key);
      if (from) {
        const a = this.worldToScreen(from.x, from.y);
        const b = preview.screen || this.worldToScreen(preview.world.x, preview.world.y);
        const dir = preview.from.dir === 'out' ? 1 : -1;
        ctx.save();
        ctx.setLineDash([9, 7]);
        ctx.globalAlpha = 0.85;
        this._drawBezier(ctx, a, b, dir, {
          colorFrom: socketColor(from.type),
          colorTo: socketColor(preview.targetType || from.type),
          coerced: false,
          selected: true,
        });
        ctx.restore();
      }
    }
  }

  // Cubic Bezier with control points pushed out along the socket axis.
  // dir = 1 means the curve leaves `a` going right (output socket);
  // dir = -1 mirrors it, for a wire dragged out of an input socket.
  _drawBezier(ctx, a, b, dir, style) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const offset = Math.max(56, Math.abs(dx) * 0.55 + Math.min(60, Math.abs(dy) * 0.3));

    const c1 = { x: a.x + offset * dir, y: a.y };
    const c2 = { x: b.x - offset * dir, y: b.y };

    const path = () => {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y);
    };

    const gradient = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
    gradient.addColorStop(0, style.colorFrom);
    gradient.addColorStop(1, style.colorTo);

    if (style.coerced) ctx.setLineDash([7, 6]);
    else ctx.setLineDash([]);

    // Halo pass, then the core stroke.
    path();
    ctx.strokeStyle = style.colorFrom;
    ctx.globalAlpha = style.selected ? 0.32 : 0.16;
    ctx.lineWidth = 6;
    ctx.stroke();

    path();
    ctx.strokeStyle = gradient;
    ctx.globalAlpha = style.selected ? 1 : 0.8;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.globalAlpha = 1;

    this._drawArrow(ctx, c2, b, style.colorTo);
  }

  _drawArrow(ctx, from, to, color) {
    const dx = to.x - from.x, dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len < 14) return;
    const ux = dx / len, uy = dy / len;
    const size = 6.5;
    const tip = { x: to.x - ux * 2, y: to.y - uy * 2 };
    const base = { x: to.x - ux * (size + 5), y: to.y - uy * (size + 5) };
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(base.x - uy * size * 0.75, base.y + ux * size * 0.75);
    ctx.lineTo(base.x + uy * size * 0.75, base.y - ux * size * 0.75);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.9;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function socketColor(type) {
  return type === 'float' ? SOCKET_COLORS.float : SOCKET_COLORS.image;
}

function visible(a, b, w, h) {
  const pad = 120;
  return !(Math.max(a.x, b.x) < -pad || Math.min(a.x, b.x) > w + pad ||
    Math.max(a.y, b.y) < -pad || Math.min(a.y, b.y) > h + pad);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

  global.NF = global.NF || {};
  global.NF.canvas = { Viewport, readTheme, GRID_BASE, SOCKET_COLORS };
})(window);
