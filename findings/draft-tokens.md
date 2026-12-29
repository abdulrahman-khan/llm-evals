# Draft tokens

The model guesses a few tokens ahead and keeps the ones that hold up. How many should it guess? November and December 2026.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../charts/draft-tokens-dark.svg">
  <img src="../charts/draft-tokens-light.svg" alt="Tokens per second by number of draft tokens for three models">
</picture>

## What I found

| Model | Best for one user | Best for two users | Picked |
|---|---|---|---|
| Qwen3.8-27B | 3 drafts, +89% | 2 drafts, +73% | 2 |
| Qwen3.8-Flash-Next | 3 drafts, +46% | 3 drafts, +34% | 2 |
| Qwen4-35B-A3B | 3 drafts, +26% | 4 drafts, +25% | 3 |

- Every setting beat having it off.
- More is not always faster. Qwen4 slowed down at 4.
- For Flash-Next I kept 2, because 3 won on only half the prompts.
- Reading the prompt got a few percent slower on the two MoE models.

## Watch out for

- The models ran on different setups, so compare settings within a model.
