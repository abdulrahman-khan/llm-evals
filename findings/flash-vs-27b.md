# Flash-Next vs 27B

Is the dense 27B worth the wait over the 4-bit MoE? November 2026.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../charts/flash-vs-27b-dark.svg">
  <img src="../charts/flash-vs-27b-light.svg" alt="Outcome of 8 tasks and time for a 1,200-token answer">
</picture>

## What I found

| Task | Result |
|---|---|
| Find 3 planted bugs | Flash-Next, 3 against 2 |
| Code with 4 hard limits | Tie |
| Diagnose a failed server start | Tie |
| Keep 5 rules at once | 27B, by a little |
| Call a tool | Tie |
| Follow a format | Tie |
| Spot a false premise | Tie |
| Admit it cannot know | Tie |

- No quality gain from the dense model here.
- Flash-Next ran at 145 to 174 tokens per second, the 27B at 27 to 28.
- The 27B's bug fix still crashed on a row with no comma.

## Watch out for

- Every prompt was under 600 tokens. Long agent sessions were not tested.
- A 1,200-token cap first left the 27B with empty answers, because thinking used it all. I reran the affected tasks at 4,096.
- The raw answers were not kept.
