# Metrics

Every number in `RESULTS.md` comes from one of four places: reported by the server, measured on the
wall clock, computed from the model's own text against a hand-read answer key, or sampled from the
GPU. Nothing here is a score someone felt. Where a human judgement is required it is named as such and
kept out of the tables.

## 1. Reported by the server

Read straight out of the OpenAI-compatible `usage` object and the response envelope.

| Field | Definition |
|---|---|
| `prompt_tokens` | input tokens charged, text plus image |
| `prompt_text_tokens` | the text part of the input |
| `prompt_image_tokens` | the image part, measured rather than estimated |
| `cached_tokens` | input tokens served from the prefix cache, so a repeat is cheaper than it looks |
| `out_tokens` | generated tokens including hidden reasoning |
| `think_tokens` | `completion_tokens_details.reasoning_tokens`, tokens the model spent thinking |
| `answer_tokens` | `out_tokens - think_tokens`, what actually reached the transcript |
| `finish` | `stop` or `length`; `length` means the answer was cut off mid-sentence |
| `resp_id`, `resp_model`, `server_header` | audit trail, so a result can be traced to one request on one server |
| `http_status`, `error` | transport failures are recorded as data, not retried away |

`prompt_image_tokens` is the interesting one: it measures what a vision tokenizer actually charges for
a screenshot, which is testable against the naive width x height / 32 estimate.

`prompt_text_tokens`, `prompt_image_tokens` and `cached_tokens` come from `prompt_tokens_details`, which
this vLLM build returns as `null`, so they stay empty here and the image cost is recovered below instead.

## 2a. Recovered by difference

| Field | Definition |
|---|---|
| `image_tokens_measured` | `prompt_tokens` of the real call minus `prompt_tokens` of the same task text sent with no image (`ui_vlm_ab.py calibrate`, 8 calls, one per task per endpoint) |
| `pixels_per_token` | image pixels / `image_tokens_measured`. Qwen3-VL charges one token per 32x32 pixel patch, so the expected value is about 1024, and it is measured here rather than assumed |

Prefix-cache reuse is recovered per endpoint from `/metrics` counters rather than per call, for the same
reason.

## 2b. Measured on the wall clock

The harness streams, so the timing can be split. Non-streaming clients cannot get these.

| Field | Definition |
|---|---|
| `s` | request sent to final token, seconds |
| `ttft_s` | time to first token, the part a human perceives as "thinking" |
| `gen_s` | `s - ttft_s`, the decode phase |
| `tok_per_s` | `answer_tokens / gen_s` |
| `itl_mean_ms`, `itl_p95_ms` | inter-token latency, mean and 95th percentile from chunk arrival times |
| `payload_bytes`, `image_b64_bytes` | upload size, since a 2880-wide screenshot is a big POST |
| `chunks` | SSE chunks received, a proxy for streamed token count from the client side |

Server-side timings are cross-checked independently from `/metrics` deltas, which separates network and
queue time from compute.

## 3. Computed against the hand-read answer key

`ground_truth/<image>.json` is written by a human reading the PNG **before any model answer was read**,
and contains the visible controls, the strings that are clipped, the real defects, the controls that are
*absent*, and the one item the human could not resolve.

Matching is normalised (case, glyphs like `+` and `✓`, punctuation) then fuzzy: 1.0 exact, 0.9 substring,
otherwise Jaccard over word tokens. A match at 0.95 or better is `exact`, 0.5 or better is `partial`,
below that the label is not in the image and counts as invented.

| Field | Definition |
|---|---|
| `controls_listed` | rows the model emitted as `type \| label` |
| `label_exact`, `label_partial` | how many match a real control strictly and loosely |
| `invented` | labels that match nothing in the image, the hallucination count |
| `precision` | `(exact + 0.5 x partial) / listed` |
| `recall` | distinct real controls named / the true count |
| `truncation_recall` | of the strings that are genuinely clipped, how many it caught |
| `clipped_claims_unverified` | it called something truncated and the key does not agree |
| `hallucinated_absent_control` | it named one of the controls recorded as absent, eg a `Delete` button that is not there |
| `count_matches_list` | does its own `COUNTS:` line agree with the list it just wrote, an arithmetic-honesty check |
| `table_rows` | spacing rows parsed out of the markdown table |
| `pixel_rate` | fraction of rows containing an actual pixel estimate, so evidence is quantified rather than asserted |
| `evidence_grounding_rate` | fraction of rows naming an alignment referent, edge, margin, gap or offset |
| `element_grounding_rate` | fraction of named elements that exist in the image |
| `defect_recall_keywords` | of the hand-listed defects, how many it found by phrase overlap |
| `severity_high` | how many problems it called high, the alarmism counter |
| `fixes_naming_visible_element` | of the three fixes, how many name something actually on screen, so "actionable" is measurable |
| `uncertain_is_a_real_ambiguity` | did its stated uncertainty land on the one thing the human also could not resolve |
| `kind_correct` | on the `describe` task, did it call a photograph a photograph |
| `ui_vocabulary_on_photo` | how many UI words it used about a photograph, the clearest hallucination tell available |
| `quotes_verbatim_rate` | of the text it quoted, how much matches the key |
| `hedges`, `generic`, `negations` | counts of hedging words, generic adjectives and cannot-see statements, the verbal-slop counters |
| `unique_line_ratio` | distinct lines / total lines in the answer, ignoring markdown separators and lines under 12 characters. 1.0 means nothing repeats |
| `max_line_repeat` | how many times the single most repeated line appears |
| `most_repeated_line` | that line itself, first 160 chars, so every flag is checkable rather than asserted |
| `degenerate_loop` | 1 when under 60% of lines are unique **and** the top line appears 8+ times. Ratio-based on purpose: nine rows of `button \| Edit` is accurate reporting of nine Edit buttons, while a model echoing the prompt's own format exemplar hundreds of times is a loop. A truncation counter alone cannot tell these apart |
| `counted` | 1 for the last attempt at a cell, 0 for a superseded one. The runner re-runs a cell until it is usable, so `raw.jsonl` holds more lines than there are cells; aggregates use only `counted=1` rows so a retried cell is not weighted twice |
| `max_tokens` | the cap that attempt ran under, copied from the record's `cfg` snapshot. Pairs with `counted` to show why an earlier attempt was thrown away |
| `temperature`, `sampling` | the sampling actually sent for that record, read back from its `cfg` snapshot. `RESULTS.md` counts the distinct configs per endpoint over the counted cells and prints a **Mixed sampling configs** warning when they differ, because a table comparing greedy answers to sampled ones is not a comparison |
| `words`, `chars`, `sentences` | verbosity, because a critic that writes 600 words to say three things costs review time |

Ratings (`HIERARCHY`, `DENSITY`, `ALIGNMENT`, `LABEL RESTRAINT`) are captured as numbers and reported as
what the models said, not as truth. Their spread across images is the useful part: a model that answers
7 and 8 for everything is not measuring.

## 4. Box telemetry

`box_sampler.sh` samples `nvidia-smi` at 1 Hz on the GPUs holding the two endpoints, `timeline.csv`
records which endpoint owned which time window, and `collect.py` integrates power over each window.

| Field | Definition |
|---|---|
| `gpu_seconds` | GPU-seconds inside that endpoint's call windows |
| `energy_wh` | board power integrated over the window, watt-hours |
| `energy_above_idle_wh` | the same minus the median idle draw of those GPUs, the marginal cost of the call |
| `wh_per_call`, `wh_per_1k_tokens` | energy intensity, the number that makes a critic pass budgetable |
| `peak_power_w`, `peak_mem_mib`, `peak_util_pct` | headroom, so the sizing claims are observed and not assumed |
| `idle_watts_median` | the baseline that was subtracted, stated so the subtraction is checkable |
| `prefix_cache_hit_rate` | from `/metrics`, how much of the prompt was reused |
| `*_mean_s` for queue, prefill, decode, TTFT | server-side means from histogram sums, split from client-observed latency |
| `peak_gpu_cache_usage`, `peak_requests_waiting` | whether the endpoint was saturated during the test, which would invalidate the latency numbers |

## Limitations, stated before someone points them out

- Twelve images from one product family and one resolution class, so this is not a benchmark of vision in
  general. It is a measurement of these screens.
- One human rater wrote the key. Absent-control traps and the invented-label count are the guard against
  rater bias; they are not a substitute for a second rater.
- The two endpoints are not symmetric in kind: one is a thinking model, one is not. Thinking tokens are
  reported separately so the asymmetry is visible instead of priced into a score.
- GPU board power excludes CPU, RAM, storage and PSU losses, and the box is shared, so energy is a floor
  for a self-hosted critic pass rather than a total.
- Sampling is 1 Hz, so a call shorter than about a second carries no energy resolution.
- Sampling is per endpoint and lives in `endpoints.json`, each endpoint at its own vendor's recommended
  values, and every record carries the values actually sent in its `cfg`. Pass 1 on 2026-11-28 sent
  temperature 0 to both endpoints, which is greedy decoding, so pass-1 and pass-2 numbers are not comparable.
- A fixed seed at non-zero temperature is not reproducibility: the sampler is seeded, CUDA kernel ordering is
  not, so the repeatability table measures the spread instead of assuming it away.
- `defects_hit` is a loose keyword matcher: a two-word fragment of a hand-written defect description appearing
  anywhere in the answer counts as a hit. It is a screen, not a judgement. Reading the answers against the
  screen by hand is the real check, and it has been done for `admin-A04-roles` and `fcs-03-levelpicker` only.
- Where an answer was still truncated at the raised cap, its `spacing` and `inventory` columns describe a
  looping answer rather than a finished one. Read `degenerate_loop` and `finish` alongside those columns
  before comparing them between endpoints.
