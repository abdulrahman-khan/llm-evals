# Qwen4 vs Muse

Qwen4-35B-A3B against Muse-Glimmer-1.5-30B, both uncensored builds, December 2026.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../charts/qwen4-vs-muse-dark.svg">
  <img src="../charts/qwen4-vs-muse-light.svg" alt="Scores and times for Qwen4 and Muse at low and xhigh effort">
</picture>

## What ran

- 6 Python modules, 2 tries each, 260 hidden tests per setting
- 5 React apps, 2 tries each, driven in a real browser
- 96 image questions with exact answers, 48 of them hard

## What I found

| | Qwen4 low | Qwen4 xhigh | Muse low | Muse xhigh |
|---|---|---|---|---|
| Backend tests | 197/260 | 244/260 | 249/260 | 260/260 |
| Tokens per backend task | 11,014 | 22,471 | 1,769 | 10,989 |
| React checks | 88% | 96% | 95% | 98% |
| Strict TypeScript clean | 6/10 | 9/10 | 8/10 | 10/10 |
| Vision, all 96 | 86% | 92% | 90% | 91% |

- Muse at low effort beats Qwen4 at xhigh on backend code, in about a ninth of the time.
- Qwen4 generates faster but writes far more tokens, so it finishes later at low effort.
- Two Qwen4 modules would not import. A docstring inside a docstring closed the string early.
- Muse's one crash used an attribute it never set.
- Qwen4 low added every kanban card twice.
- Every model sorted salary the wrong way on first click. That is the table library's default.
- Neither can give an exact grid position. Best score on that task was 1 in 6.
- On an open brief to redesign my site, 1 of 8 answers built as written, and that one was an empty page. Most imported two icons the library had removed.

## Watch out for

- Differences under about 5 points are noise at this sample size.
- Four Qwen4 xhigh answers hit the 32k token cap. I reran them at 131k and the table uses the reruns.
- Qwen4 ran at 8-bit and Muse at 16-bit, which may cost Qwen4 a little.

Output: [React apps](../outputs/react-apps), [backend code](../outputs/backend-code). First try of each.
