# Node editor: Flash-Next vs Edge0

One prompt, no help: a node-based image editor in plain JavaScript. November 2026.

| Flash-Next | Edge0-145B |
|---|---|
| ![Flash-Next app](../outputs/node-studio/flash-next/screenshots/01-app-boot-nebula.png) | ![Edge0 app](../outputs/node-studio/edge0-145b/screenshots/01-app-boot-default.png) |

## What I found

| | Flash-Next | Edge0-145B |
|---|---|---|
| Build time | 60 min | 120 min |
| Prompts needed | 1 | 2, the second was "continue" |
| Tool calls | 171 | 358 |
| Failed tool calls | 7.6% | 5.3% |
| Output tokens | 272,010 | 340,187 |
| Node types, 8 required | 14 | 10 |
| Lines of code | 5,453 | 5,793 |
| Wrote its own tests | 270 checks, all pass | none |

- Both work, with no libraries and no stubs.
- Flash-Next was twice as quick, built more nodes and tested itself.
- Flash-Next leaves "The canvas is empty" showing behind the loaded demo.
- Edge0 leaves "Waiting for an output node" over a finished render.
- Edge0 spent its second turn finding and fixing its own bugs in the browser.

## Watch out for

- One run each.
- Input token counts are not comparable. Only one server reported cached tokens.

Output: [Flash-Next](../outputs/node-studio/flash-next), [Edge0](../outputs/node-studio/edge0-145b). Open `index.html` through a local server.
