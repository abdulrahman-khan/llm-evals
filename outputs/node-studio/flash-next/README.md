# Node Studio

A node-based procedural image and shader editor in a browser.
Vanilla HTML, CSS and ES6 with zero dependencies, no build step and no network calls.
Every pixel algorithm, bezier curve and interaction is implemented in this folder.

## Run

Double-click `index.html`, or serve the folder for a clean origin:

```powershell
python -m http.server 8731 --bind 127.0.0.1
# then open http://127.0.0.1:8731/index.html
```

Scripts are plain `<script>` tags behind a `window.Studio` namespace, so `file://` works too.
Add `?preset=nebula`, `?preset=cells` or `?preset=ripples` to force a starting graph.

## Files

| File | Role |
| --- | --- |
| `index.html` | DOM shell, panel layout, script order |
| `styles.css` | Dark pro-tool theme, node cards, palette, inspector, menus |
| `util.js` | Math, colour space helpers, DOM helpers, `Texture` (Float32 RGBA) |
| `imaging.js` | Perlin, simplex, fBm, ridged, Voronoi, ramps, SDF shapes, filters, blends, warps |
| `nodes.js` | Node registry (14 types), parameter schema, parameter widgets, node card builder |
| `engine.js` | Graph model, topological evaluation with cache, cycle detection, serialise, presets |
| `canvas.js` | Infinite viewport: camera, LOD grid, bezier links, gestures, hit testing |
| `app.js` | State, history, palette, inspector, preview pipeline, autosave, PNG and JSON export |
| `tests/smoke.mjs` | 270 numeric checks that run the browser modules in Node |

## Nodes

Generators: Perlin Noise, Simplex Noise, Voronoi Cells, Shape / Grid.
Colour: Gradient / Ramp, Solid Colour, Colour Tint, Levels.
Modify: Blur / Sharpen, Wave Distortion, Transform, Channel Ops.
Composite: Math / Blend (18 ops plus Mask input).
Output: Final Output (preview target and PNG export root).

Every card carries a live thumbnail, per-node timing, a mute button and a preview button.
B's alpha acts as coverage in the compositor, so shape and mask plates only paint where drawn.

## Controls

| Action | Input |
| --- | --- |
| Zoom | Mouse wheel at the cursor; Ctrl + wheel (trackpad pinch) uses its own curve |
| Pan | Middle drag, space drag, or Alt drag |
| Add node | Palette click, drag from palette, double-click canvas, right-click menu |
| Connect | Drag socket to socket, snap assist, cycles rejected with a toast |
| Detach | Drag a wired input off the node onto empty canvas; a plain click puts it back |
| Select | Click, Shift click, marquee on empty canvas |
| Move | Drag a card header; snap-to-grid is a toolbar toggle |
| Preview a node | `P` or the card eye button |
| Undo / redo | `Ctrl+Z` / `Ctrl+Y` |
| Duplicate / copy / paste | `Ctrl+D` / `Ctrl+C` / `Ctrl+V` |
| Mute | `M`, delete with `Delete` |
| Frame / fit | `F` for selection, `Home` for everything |
| Export PNG / JSON | `Ctrl+E`, `Ctrl+S`; import with `Ctrl+O` |
| Shortcuts panel | `?` |

## Graph format

`Ctrl+S` writes the format `node-studio-graph` version 1: name, aspect, output id, nodes with
params, and links by socket key. Import drops unknown node types and dangling links with a
warning toast instead of failing. The same payload is autosaved to `localStorage`
(`node-studio:graph:v1`) after each committed change.

## Tests

```powershell
node tests/smoke.mjs
```

Loads `util.js` through `engine.js` in Node and checks noise distributions, generator bounds,
filter kernels, blend and coverage semantics, warp and transform math, ramp interpolation,
serialisation round-trips, DAG ordering, cycle handling, cache hits, and the shipped presets
(mean luma, contrast spread and saturation bands, so a washed-out demo fails the suite).
