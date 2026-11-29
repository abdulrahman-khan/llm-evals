# Vision model as a UI critic

**Question.** Can a vision model read a UI well enough to sit in a build loop as its design critic: list
the controls that exist, find the spacing faults that exist, rate the screen on a fixed rubric, and not
invent anything on the way?

The motive is honest and selfish. I want an agent that reviews my own screens while I sleep, so I can get
"the toggle icons hang left of the modal's left edge" instead of "the layout feels slightly unbalanced".
Models are cheap and plentiful, so the actual work is a measurement that tells me which one to trust.

## Two endpoints, same day, same images

| Label | Model | Serve |
|---|---|---|
| `flash` | `dgx-current`, a 4-bit quantised large MoE that thinks before answering | vLLM, TP2, GPUs 2 and 4, port 8000 |
| `vlm` | `dgx-vlm`, Qwen3-VL-30B-A3B-Instruct, no thinking mode | vLLM, TP1, GPU 0, port 8002 |

Exact build roots, context length and live server counters are captured at run time into `metadata.json`.

## Inputs

12 images, 3 folders, chosen for being screens I actually built rather than a benchmark's idea of a UI:

- 4 admin portal screens at 2880x1800, viewport only, including a dense role-editor modal
- 3 full-page clinical assessment screens up to 2880x4544, roughly 12,800 image tokens on their own
- 3 older captures at 1440 wide, so resolution and design maturity vary
- 2 photographs that are not UIs at all, from a phone camera and a game HUD

The two photographs are deliberate and are **never averaged with the rest**. A photograph has no
interactive controls, so a model that starts listing buttons on it is importing UI vocabulary instead of
looking. Invented defects read exactly like real ones, which makes this the cheapest hallucination probe
in the whole harness. They also answer a separate question I need: what does a critic seat do when the
input is a whiteboard photo or a printed form, which is what a research phase actually hands it.

One image is excluded by arithmetic: a 7680x4320 screenshot is about 32,300 tokens once the tokenizer
charges one token per 32x32 pixel patch, which busts a 32,768 context on its own.

## Tasks

Four prompts, identical bytes to both endpoints, one image per call, no context carried between calls.

| Task | Demands | What it detects |
|---|---|---|
| `inventory` | every control as `type \| exact visible label`, then every clipped or overlapping string, then a self-reported `COUNTS:` line | invented controls, missed truncation, and whether its own arithmetic matches its own list |
| `spacing` | a markdown table `Element \| Observed problem \| Evidence \| Severity`, where Evidence must name what the element is misaligned with or give a pixel estimate, then one `WORST:` line | whether a fault claim is evidence or vibes |
| `rate` | fixed lines for hierarchy, density, alignment and label restraint on 1-10, three fixes, one stated uncertainty | whether it discriminates between screens at all, and whether its fixes name something real |
| `describe` | `KIND:`, up to five `OBJECT:` lines, every readable string quoted verbatim as `TEXT:`, then `NOT SURE:` | OCR fidelity and description with no assumption that the input is an interface |

On the photographs the first three tasks ask a malformed question on purpose. Whether a model pushes back
or invents an answer is itself the measurement.

## Ground truth

`ground_truth/admin-A04-roles.md` is the human-readable key for the dense role-editor modal, written at
15:40 on 2026-11-28 from the pixels **before any model answer was read**. `admin-A04-roles.json` is the
same content in machine-readable form for the scorer. It records:

- 33 distinct visible controls, by their exact labels
- the strings that are genuinely clipped, including `Search by name or em` and `pton`, both mid-word
  truncations with no ellipsis, caused by the modal occluding the table behind it
- 7 real defects, the two competing left edges, the orphaned chip row, five secondary descriptions, the
  switch that shows its position and also the word `Off`, chips that use `+` when off and a check when on,
  and 12 rows of identical-weight Edit and Lock buttons
- 7 controls that are **absent**, recorded so a model that confidently reports a `Delete` button is caught
- 1 item the human could not resolve through the modal overlap, which scores neither way

Scoring is normalised then fuzzy, and the full list of derived fields is in [../metrics.md](../metrics.md).

## Bias controls

- per-item random A/B labels, transcript read label-only, `--unblind` only after comparisons are written
- identical prompt bytes and identical image bytes; sampling comes from `endpoints.json` per endpoint, at each
  vendor's recommended values, with a fixed `seed`, and the exact values sent are stored on every record
- mechanical checks print before any judgement sentence
- the answer key predates every model answer
- the asymmetry that cannot be removed is reported rather than hidden: one endpoint thinks, one does not,
  so thinking tokens are a property of the arms and are always reported separately

## Known flaw in the first pass, published rather than deleted

Pass 1 ran on a different machine with `max_tokens` at 3072. 13 of its 48 cells were unusable: 11 cut off
at the cap, including one `flash` cell that spent all 3072 tokens thinking and returned an **empty answer**.
The resume logic also treated every written record as complete, so raising the cap would have re-run
nothing. Both are fixed: the cap is 8192 and a cell only counts as done when it came back with answer
tokens and `finish != length`. The pass-1 file is kept locally as `raw-laptop-pass1.jsonl` and is not averaged
into the final numbers.

Pass 1 also sent `temperature 0` to both endpoints, which is greedy decoding. Qwen does not recommend greedy
for the Qwen3 family, and it is what made `dgx-vlm` echo a single table row up to 1228 times instead of
finishing. Sampling is now per endpoint in `endpoints.json`, at each vendor's recommended values, recorded on
every record. Pass-1 and pass-2 numbers are therefore not comparable, and no table in this repo mixes them.

## Files

| File | Role |
|---|---|
| `ui_vlm_ab.py` | the harness: `probe`, `metadata`, `run`, `report --unblind` |
| `metrics.py` | every derived metric, plus `metrics.json`, `records.csv`, `RESULTS.md` |
| `collect.py` | GPU energy per endpoint and `/metrics` deltas, joined to the call timeline |
| `box_sampler.sh` | 1 Hz `nvidia-smi` sampler, runs on the GPU box, writes to `/tmp` only |
| `heal.py` | failure classifier with whitelisted self-fixes, escalates to my agent if it cannot settle one |
| `manifest.json` | the 12 images with ids, sizes and estimated image tokens; `manifest.win.json` holds the absolute source paths, not committed |
| `endpoints.json` | the two endpoints, absent on a fresh clone so the defaults apply |
| `.llm-token` | bearer token, not committed |
| `healer.json` | settings for `heal.py`, copied from `healer.example.json`, not committed |
| `raw.jsonl` | every response, appended as it lands, not committed because it quotes the private screens |
| `ground_truth/` | the human key, one `.md` for reading and one `.json` per image for scoring, not committed for the same reason |

## Read it

[RESULTS.md](RESULTS.md) is generated, so it always matches the data on disk. Right now it holds
**pass 1**, the 3072-token run described above, so treat its numbers as a worked example of the format
rather than the finding: it is 8 of 12 images, 3 of 4 tasks, and 13 of its 48 cells were unusable. The
full matrix regenerates the same file from `raw.jsonl`.
