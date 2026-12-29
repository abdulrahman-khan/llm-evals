# llm-evals

Open models, tested on jobs I need done.

| Job | Best pick | Result |
|---|---|---|
| [Coding agent](findings/qwen4-vs-muse.md) | **Muse-Glimmer 30B**, low effort | 96% of hidden tests, 14 s per task |
| [Code that has to be right](findings/qwen4-vs-muse.md) | **Muse-Glimmer 30B**, xhigh effort | 260 of 260 hidden tests |
| [Reading images](findings/qwen4-vs-muse.md) | **Qwen4 35B** or **Muse** | 83% and 81% on the hard set |
| [Big solo build](findings/node-studio.md) | **Flash-Next** | Half the time of Edge0 |
| [Short prompts](findings/flash-vs-27b.md) | **Flash-Next** | Ties the 27B, 5x faster |
| [Licence plates](findings/plate-ocr.md) | **FastPlateOCR** | 88% exact, 1.6 ms |

## Qwen4 vs Muse

Hidden tests, browser clicks and image questions with exact answers.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="charts/qwen4-vs-muse-dark.svg">
  <img src="charts/qwen4-vs-muse-light.svg" width="100%" alt="Backend tests passed: Qwen4 76% low and 94% xhigh, Muse 96% low and 100% xhigh. React checks: 88, 96, 95, 98%. Hard vision: 73, 83, 79, 81%. Seconds per backend task: 60, 122, 14, 130.">
</picture>

| Qwen4 | Muse |
|---|---|
| ![Qwen4 sales dashboard](outputs/previews/qwen4-dashboard.png) | ![Muse sales dashboard](outputs/previews/muse-dashboard.png) |
| ![Qwen4 employee table](outputs/previews/qwen4-table.png) | ![Muse employee table](outputs/previews/muse-table.png) |
| ![Qwen4 sign-up form](outputs/previews/qwen4-form.png) | ![Muse sign-up form](outputs/previews/muse-form.png) |

[Findings](findings/qwen4-vs-muse.md), [React apps](outputs/react-apps) and [backend code](outputs/backend-code)

## Flash-Next vs Edge0

One big prompt, to test long solo work.

| Flash-Next, 60 min | Edge0-145B, 120 min |
|---|---|
| ![Flash-Next node editor](outputs/previews/node-flash-next.png) | ![Edge0 node editor](outputs/previews/node-edge0-145b.png) |

[Findings](findings/node-studio.md) and [both apps](outputs/node-studio)

## Flash-Next vs Qwen3-VL as a UI critic

Real screens, to see what a model invents.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="charts/ui-critic-dark.svg">
  <img src="charts/ui-critic-light.svg" width="100%" alt="Listed controls that are real: Flash-Next 94%, Qwen3-VL 88%. Real controls found: 82% and 91%. Spacing faults with a pixel estimate: 93% and 10%. Seconds per answer: 8.8 and 3.2.">
</picture>

[Findings](findings/ui-critic.md) and [test code](vision-ui-critic)

## Flash-Next vs 27B

Eight short tasks, to compare a dense model with MoE.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="charts/flash-vs-27b-dark.svg">
  <img src="charts/flash-vs-27b-light.svg" width="100%" alt="Eight tasks: Flash-Next wins 1, 27B wins 1, 6 ties. A 1,200-token answer takes 8 s on Flash-Next and 43 s on the 27B.">
</picture>

[Findings](findings/flash-vs-27b.md)

## Licence plate OCR

84 plate crops, to choose an engine.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="charts/plate-ocr-dark.svg">
  <img src="charts/plate-ocr-light.svg" width="100%" alt="Plates read exactly right out of 84: FastPlateOCR 88%, FastALPR 80%, PaddleOCR 30%, RapidOCR 21%, EasyOCR 4%. Median ms: 1.6, 14.9, 72.6, 160.9, 56.9.">
</picture>

[Findings](findings/plate-ocr.md)

## LFM3-1.7B

125 small tasks, to find a tiny model's limits.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="charts/lfm3-dark.svg">
  <img src="charts/lfm3-light.svg" width="100%" alt="LFM3-1.7B pass rate by task type, from 100% on grounded answers and long-text lookup down to 40% on standing rules.">
</picture>

[Findings](findings/lfm3.md)

## Also tested

- [To-do apps](findings/todo-apps.md). Same brief, to compare design choices.
- [Draft tokens](findings/draft-tokens.md). Speed runs, to pick the fastest setting.
