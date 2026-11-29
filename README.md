# llm-evals

Self-hosted model evaluations, run on a shared GPU server, with the harness and the measurements published
next to the conclusions. Raw responses stay private because they quote the private screens they were asked about.

Every test here follows the same rules:

1. **Same bytes to both models.** Identical prompt text, identical images, and each model sampled the way its
   own vendor specifies, with the values recorded per record. Nothing is paraphrased between arms of a
   comparison.
2. **Blind before unblinded.** Answers are labelled A and B by a per-item random mapping, and the
   transcript is read label-only. The mapping is on disk and the unblind happens after the comparisons are
   written down.
3. **Ground truth is written first.** Where accuracy is scored, a human reads the input and writes an
   answer key *before any model answer is read*, including the things that are absent, so an invented
   detail is caught rather than admired. One item the human could not resolve is recorded and scores
   neither way.
4. **Measurements before opinions.** Latency, token counts, format compliance, hallucination counts and
   energy are computed and printed before any judgement sentence, and the judgement is kept out of the
   metrics tables.
5. **Failures stay in.** A truncated cell, an answer with zero tokens in it, a request that errored, they
   are all counted in the results. Nothing is quietly re-run and reported as if it had worked first time.

## Tests

| Test | Question | Status |
|---|---|---|
| [vision-ui-critic](vision-ui-critic/) | Can a vision model read a UI accurately enough to critique it: enumerate the controls, find the spacing faults, rate the screen, and not invent anything | harness built, running |
| Text: 27B dense vs a 4-bit MoE | Does a small dense BF16 model beat a large quantised MoE at short context | done, write-up in `dgx/notes/ab-qwen27b-vs-flash-next.md` |

## What gets measured

Definitions of every field, in [metrics.md](metrics.md). In short: server-reported token accounting
including the image-token cost and prefix-cache hits, streaming timing split into time-to-first-token and
decode speed with inter-token latency, control-level precision and recall against the hand-read key,
invented-label counts, evidence specificity, self-consistency between repeats, and the GPU energy the
answer actually cost.

## Reproducing

```bash
cd vision-ui-critic
python3 ui_vlm_ab.py metadata          # what is serving, its limits, live /metrics
python3 ui_vlm_ab.py run               # the full matrix, streams, resumes automatically
python3 metrics.py                     # -> metrics.json, records.csv, RESULTS.md
```

The harness is stdlib-only Python 3, no framework, no dependencies, no agent in the loop. It talks to any
OpenAI-compatible endpoint named in `endpoints.json`.

## Hardware

Two box endpoints on 8x NVIDIA GH200 120G, served by vLLM, reached over Tailscale. The exact build,
quantisation, context length and GPU allocation for each endpoint is captured in
`vision-ui-critic/metadata.json` at run time rather than typed into prose, so it cannot go stale.
