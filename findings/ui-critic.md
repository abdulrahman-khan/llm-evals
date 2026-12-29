# UI critic: Flash-Next vs Qwen3-VL

Can a vision model review a screen without making things up? November 2026.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../charts/ui-critic-dark.svg">
  <img src="../charts/ui-critic-light.svg" alt="Accuracy, pixel estimates and time per answer for Flash-Next and Qwen3-VL">
</picture>

## What ran

12 images, 4 questions each: list the controls, find spacing faults, rate the screen, describe it.

## What I found

| | Flash-Next | Qwen3-VL-30B |
|---|---|---|
| Median time | 8.8 s | 3.2 s |
| Real controls found | 82% | 91% |
| Labels not on the answer key | 3 | 3 |
| Known faults caught | 1 of 7 | 1 of 7 |
| Rows with a pixel estimate | 93% | 10% |
| Answers cut off | 0 | 1 |

- Neither is ready to review a screen alone. Both missed 6 of 7 known faults.
- Flash-Next says how far off something is. Qwen3-VL mostly says it looks off.
- Qwen3-VL got stuck once and repeated one line 1,638 times.
- They roughly agree on hierarchy and alignment scores, and not at all on density.

## Watch out for

- Accuracy comes from one screen, the only one with an answer key.
- Fault matching is by keyword, so treat 1 of 7 as rough.
- The two non-UI images were scored as photographs, but the models read them as game screenshots. Ignore that score.
- An earlier pass used temperature 0, which made Qwen3-VL loop. Its numbers are not used here.

The answers quote private screens, so they are not published. Full numbers: [RESULTS.md](../vision-ui-critic/RESULTS.md).
