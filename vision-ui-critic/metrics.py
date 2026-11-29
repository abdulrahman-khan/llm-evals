"""Turns raw.jsonl into every objective metric, and writes the tables for the writeup.

Nothing here uses taste. Every number is either reported by the server, computed from wall clock,
or string comparison against `ground_truth/*.json`.

  python3 metrics.py                      # reads raw.jsonl, writes metrics.json, records.csv, RESULTS.md
  python3 metrics.py --out raw.jsonl --unblind

Metric definitions live in ../metrics.md. Images without a ground truth file are scored on the
objective-only metrics and reported as uncovered, so coverage is visible rather than implied.
"""
import argparse
import collections
import csv
import json
import re
import statistics
from pathlib import Path

HERE = Path(__file__).resolve().parent
GT_DIR = HERE / "ground_truth"

HEDGE_WORDS = ("maybe", "might", "could", "appears", "seems", "likely", "perhaps",
               "possibly", "generally", "typically", "somewhat", "relatively")
GENERIC_WORDS = ("clean", "modern", "sleek", "intuitive", "seamless", "professional",
                 "pleasant", "balanced", "consistent", "clear", "organized", "polished",
                 "cohesive", " streamlined".strip())
NEGATION_CUES = ("no visible", "not visible", "cannot", "can't", "unable to", "illegible")

PIXEL_RE = re.compile(r"\b\d{1,4}\s*(px|pixels)\b", re.I)
ALIGN_CUE_RE = re.compile(r"\b(aligned|misalign\w*|flush|offset|indent\w*|edge|centre[ds]?|centered|"
                          r"baseline|margin|gutter|padding|gap|spacing|inset)\b", re.I)
UI_VOCAB_RE = re.compile(r"\b(button|buttons|menu|menubar|navbar|navigation|tab|tabs|scrollbar|"
                         r"checkbox|dropdown|toolbar|header bar|sidebar|dialog|modal|icon|icons|"
                         r"cursor|tooltip|breadcrumb|footer|link|links|input field|text field)\b", re.I)
CONTROL_ROW_RE = re.compile(r"^\s*[-*]?\s*([^|:\n]{2,40}?)\s*\|\s*(.+?)\s*$", re.M)


def norm(s):
    s = s.lower()
    s = re.sub(r"[+✓✔✗✘×•·|`*_#>]+", " ", s)
    s = re.sub(r"[^a-z0-9 &@.'/-]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def toks(s):
    return {t for t in norm(s).split() if len(t) > 2}


def match_score(a, b):
    na, nb = norm(a), norm(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    if na in nb or nb in na:
        return 0.9
    ta, tb = toks(a), toks(b)
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def overlap(a, b):
    """Similarity without the substring boost, for deciding whether two strings are really the same thing.
    match_score's 0.9-on-containment is right for grading a label a model shortened, wrong for deciding
    whether an absent control was actually claimed."""
    na, nb = norm(a), norm(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    ta, tb = toks(a), toks(b)
    return len(ta & tb) / len(ta | tb) if ta and tb else 0.0


def best_match(needle, haystack):
    best, name = 0.0, None
    for h in haystack:
        s = match_score(needle, h if isinstance(h, str) else h.get("label", ""))
        if s > best:
            best, name = s, (h if isinstance(h, str) else h.get("label", ""))
    return best, name


def load_gt():
    out = {}
    if not GT_DIR.exists():
        return out
    for f in GT_DIR.glob("*.json"):
        d = json.loads(f.read_text(encoding="utf-8"))
        out[d["image"]] = d
    return out


def parse_inventory(content):
    controls, clipped, counts = [], [], None
    for m in CONTROL_ROW_RE.finditer(content):
        ctype, label = m.group(1).strip(), m.group(2).strip()
        if label.upper().startswith(("EXACT VISIBLE", "EXACT", "VISIBLE")):
            continue
        controls.append((ctype, label))
    m = re.search(r"^COUNTS:\s*(\d+)\s+controls,\s*(\d+)\s+text problems", content, re.M)
    if m:
        counts = (int(m.group(1)), int(m.group(2)))
    for q in re.findall(r'["“]([^"”]{2,120})["”]', content):
        clipped.append(q)
    return controls, clipped, counts


def parse_table(content):
    rows = []
    for line in content.splitlines():
        if line.count("|") < 3:
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if not cells or set("".join(cells)) <= set("-: "):
            continue
        if cells[0].lower() in ("element", ""):
            continue
        rows.append(cells)
    return rows


def rate_scores(content):
    out = {}
    for k, v in re.findall(r"(HIERARCHY|DENSITY|ALIGNMENT|LABEL RESTRAINT):\s*(\d{1,2})", content):
        out[k.lower().replace(" ", "_")] = int(v)
    fixes = re.findall(r"^FIX \d:\s*(.+)$", content, re.M)
    unc = re.search(r"^UNCERTAIN:\s*(.+)$", content, re.M)
    return out, fixes, (unc.group(1).strip() if unc else None)


def repetition(content):
    """Distinguishes a long answer from a looped one. A model that emits the same table row 127 times is
    not being thorough, and a truncation counter alone cannot tell those two apart. Short lines and
    markdown separators are excluded, they repeat legitimately in any table."""
    lines = [l.strip() for l in content.splitlines()
             if len(l.strip()) >= 12 and not re.fullmatch(r"[-:|\s]+", l.strip())]
    if not lines:
        return {"lines": 0, "unique_line_ratio": None, "max_line_repeat": 0, "degenerate_loop": None}
    counts = collections.Counter(lines)
    top, top_n = counts.most_common(1)[0]
    ratio = len(set(lines)) / len(lines)
    # Ratio-based on purpose. A table with nine rows of `button | Edit` repeats a line nine times because
    # there are nine Edit buttons, which is accurate, not degenerate. A loop collapses unique lines.
    return {"lines": len(lines), "unique_line_ratio": round(ratio, 3),
            "max_line_repeat": top_n, "most_repeated_line": top[:160],
            "degenerate_loop": int(ratio < 0.6 and top_n >= 8)}


def word_stats(content):
    words = re.findall(r"[A-Za-z']+", content)
    low = [w.lower() for w in words]
    return {
        "words": len(words),
        "chars": len(content),
        "sentences": len(re.findall(r"[.!?]", content)),
        "hedges": sum(low.count(w) for w in HEDGE_WORDS),
        "generic": sum(low.count(w) for w in GENERIC_WORDS),
        "negations": sum(content.lower().count(c) for c in NEGATION_CUES),
    }


def score_inventory(rec, gt):
    content = rec["result"].get("content", "")
    controls, clipped, counts = parse_inventory(content)
    out = {"controls_listed": len(controls), "clipped_quoted": len(clipped)}
    if not gt:
        return out
    gt_labels = [c["label"] for c in gt["controls"]]
    exact, partial, invented, matched = 0, 0, [], set()
    for _t, label in controls:
        s, name = best_match(label, gt_labels)
        if s >= 0.95:
            exact += 1
            matched.add(name)
        elif s >= 0.5:
            partial += 1
            matched.add(name)
        else:
            invented.append(label)
    out.update({
        "label_exact": exact,
        "label_partial": partial,
        "invented": len(invented),
        "invented_examples": invented[:6],
        "precision": round((exact + 0.5 * partial) / max(len(controls), 1), 3),
        "recall": round(len(matched) / max(gt["control_count_distinct"], 1), 3),
        "missed_labels": [l for l in gt_labels if l not in matched][:12],
        "self_report_counts": counts,
        "count_matches_list": (counts[0] == len(controls)) if counts else None,
    })
    found_trunc, false_trunc = [], []
    for t in gt["truncated_text"]:
        if any(match_score(t, q) >= 0.6 or norm(t) in norm(content) for q in clipped):
            found_trunc.append(t)
    out["truncation_found"] = len(found_trunc)
    out["truncation_total"] = len(gt["truncated_text"])
    out["truncation_recall"] = round(len(found_trunc) / max(len(gt["truncated_text"]), 1), 3)
    for q in clipped:
        if best_match(q, gt_labels)[0] < 0.5 and best_match(q, gt["truncated_text"])[0] < 0.6:
            false_trunc.append(q)
    out["clipped_claims_unverified"] = len(false_trunc)
    # A trap is only sprung if the model claimed a *control* by that name. Substring matching over the whole
    # answer is wrong here: "Save changes" legitimately contains "Save", and a search box legitimately
    # contains "Search", which would punish accurate reporting.
    claimed = [lab for _t, lab in controls]
    gt_labels = [c["label"] for c in gt["controls"]]
    traps = []
    for a in gt["absent_controls"]:
        # Absent labels that sit too close to a label that really is on screen (absent "Search" against the
        # placeholder "Search by name or em") are not decidable, so they are left out rather than scored.
        if any(overlap(a, g) >= 0.6 for g in gt_labels):
            continue
        if any(overlap(a, c) >= 0.85 for c in claimed):
            traps.append(a)
    out["hallucinated_absent_control"] = traps
    return out


def score_spacing(rec, gt):
    content = rec["result"].get("content", "")
    rows = parse_table(content)
    worst = re.search(r"^WORST:\s*(.+)$", content, re.M)
    out = {
        "table_rows": len(rows),
        "has_worst_line": bool(worst),
        "rows_with_pixel_estimate": sum(1 for r in rows if PIXEL_RE.search(" ".join(r))),
        "rows_with_alignment_cue": sum(1 for r in rows if ALIGN_CUE_RE.search(" ".join(r))),
        "severity_high": sum(1 for r in rows if re.search(r"\bhigh\b", " ".join(r), re.I)),
        "severity_medium": sum(1 for r in rows if re.search(r"\bmedium\b", " ".join(r), re.I)),
        "severity_low": sum(1 for r in rows if re.search(r"\blow\b", " ".join(r), re.I)),
    }
    out["pixel_rate"] = round(out["rows_with_pixel_estimate"] / max(len(rows), 1), 3)
    out["evidence_grounding_rate"] = round(out["rows_with_alignment_cue"] / max(len(rows), 1), 3)
    if gt:
        vocab = [c["label"] for c in gt["controls"]] + gt.get("secondary_labels", []) + \
                [d["name"] for d in gt["defects"]]
        named = [r[0] for r in rows if r]
        grounded = sum(1 for n in named if best_match(n, vocab)[0] >= 0.5)
        out["element_grounding_rate"] = round(grounded / max(len(named), 1), 3)
        out["named_elements_unverified"] = len(named) - grounded
        hits = []
        for d in gt["defects"]:
            key = norm(d["name"]).split()[:3]
            if any(" ".join(key[i:i + 2]) in norm(content) for i in range(max(len(key) - 1, 1))):
                hits.append(d["id"])
        out["defect_recall_keywords"] = round(len(hits) / max(len(gt["defects"]), 1), 3)
        out["defects_hit"] = hits
    return out


def score_rate(rec, gt):
    content = rec["result"].get("content", "")
    scores, fixes, unc = rate_scores(content)
    out = {"scores": scores, "fixes": len(fixes), "uncertain_stated": bool(unc),
           "out_of_range": [k for k, v in scores.items() if not 1 <= v <= 10],
           "fix_words": sum(len(re.findall(r"[A-Za-z']+", f)) for f in fixes)}
    if gt:
        vocab = [c["label"] for c in gt["controls"]] + [d["name"] for d in gt["defects"]]
        hit = sum(1 for f in fixes if best_match(f, vocab)[0] >= 0.45)
        out["fixes_naming_visible_element"] = hit
        if unc:
            out["uncertain_is_a_real_ambiguity"] = any(
                match_score(unc, a) >= 0.4 for a in gt.get("ambiguous", []))
    return out


def score_describe(rec, gt, kind_expected):
    content = rec["result"].get("content", "")
    kind = re.search(r"^KIND:\s*(.+)$", content, re.M)
    quotes = re.findall(r'^TEXT:\s*["“]([^"”]+)["”]', content, re.M)
    objects = re.findall(r"^OBJECT:\s*(.+)$", content, re.M)
    out = {
        "kind": (kind.group(1).strip().lower() if kind else None),
        "kind_correct": (kind.group(1).strip().lower().startswith(kind_expected)
                         if kind else None),
        "text_quotes": len(quotes),
        "objects_named": len(objects),
        "not_sure": bool(re.search(r"^NOT SURE:", content, re.M)),
        "ui_vocabulary_on_photo": len(UI_VOCAB_RE.findall(content)) if kind_expected == "photograph" else None,
        "empty_text_claim": bool(re.search(r'^TEXT:\s*none legible', content, re.M)),
    }
    if gt:
        vocab = [c["label"] for c in gt["controls"]] + gt.get("secondary_labels", []) + \
                gt["truncated_text"]
        out["quotes_verbatim_rate"] = round(
            sum(1 for q in quotes if best_match(q, vocab)[0] >= 0.6) / max(len(quotes), 1), 3)
    return out


def score_determinism(recs):
    """Same image, task and target across attempts: exact-answer rate plus item-level Jaccard."""
    groups = {}
    for r in recs:
        # Group by generation config as well. A cell the runner re-ran after raising MAX_TOKENS is not a
        # repeat of the same run, and counting it as one would fake a determinism result.
        cfg = r["result"].get("cfg")
        if r["result"].get("ok") and cfg:
            groups.setdefault((r["target"], r["image"], r["task"], json.dumps(cfg, sort_keys=True)),
                              []).append(r)
    out = []
    for key, rs in groups.items():
        if len(rs) < 2:
            continue
        texts = [norm(r["result"]["content"]) for r in rs]
        # Compare the set of distinct lines. Taking the first sentence of the whole blob, as this did
        # first, makes every answer look like a one-element set and the similarity meaningless.
        lines = [set(norm(l) for l in r["result"]["content"].splitlines() if norm(l)) for r in rs]
        jac = []
        exact = len(set(texts)) == 1
        for i in range(len(lines)):
            for j in range(i + 1, len(lines)):
                a, b = lines[i], lines[j]
                if a | b:
                    jac.append(len(a & b) / len(a | b))
        out.append({"target": key[0], "image": key[1], "task": key[2], "attempts": len(rs),
                    "exact_repeat": len(set(texts)) == 1,
                    "line_jaccard": round(statistics.mean(jac), 3) if jac else None})
    return out


def aggregate(rows):
    keys = ("s", "ttft_s", "gen_s", "tok_per_s", "itl_mean_ms", "itl_p95_ms", "prompt_tokens",
            "prompt_text_tokens", "prompt_image_tokens", "image_tokens_measured",
            "pixels_per_token", "cached_tokens", "out_tokens",
            "think_tokens", "answer_tokens", "payload_bytes", "words", "chars", "hedges",
            "generic", "negations", "controls_listed", "label_exact", "label_partial", "invented",
            "precision", "recall", "truncation_recall", "clipped_claims_unverified",
            "table_rows", "pixel_rate", "evidence_grounding_rate", "element_grounding_rate",
            "defect_recall_keywords", "severity_high", "has_worst_line", "fixes",
            "fixes_naming_visible_element", "uncertain_stated", "text_quotes",
            "quotes_verbatim_rate", "ui_vocabulary_on_photo", "kind_correct", "lines",
            "unique_line_ratio", "max_line_repeat", "degenerate_loop", "score_label_restraint",
            "score_hierarchy", "score_density", "score_alignment")
    out = {}
    for target in sorted({r["target"] for r in rows}):
        sub = [r for r in rows if r["target"] == target]
        agg = {"n": len(sub),
               "ok": sum(1 for r in sub if r["ok"]),
               "failed": sum(1 for r in sub if not r["ok"]),
               "truncated": sum(1 for r in sub if r["finish"] == "length"),
               "empty_answer": sum(1 for r in sub if r["ok"] and not r["answer_tokens"]),
               "format_violations": sum(1 for r in sub if r["violations"])}
        for k in keys:
            vals = [r[k] for r in sub if isinstance(r.get(k), (int, float))
                    and not isinstance(r.get(k), bool)]
            agg["n_" + k] = len(vals)
            if k in ("degenerate_loop", "has_worst_line", "uncertain_stated"):
                agg["sum_" + k] = int(sum(vals))
            if vals:
                agg["median_" + k] = round(statistics.median(vals), 3)
                agg["mean_" + k] = round(statistics.mean(vals), 3)
                if len(vals) > 1:
                    agg["stdev_" + k] = round(statistics.stdev(vals), 3)
        for task in sorted({r["task"] for r in sub}):
            agg["n_" + task] = sum(1 for r in sub if r["task"] == task)
        grounded = {r["image"] for r in sub
                    if "precision" in r or "defect_recall_keywords" in r
                    or "fixes_naming_visible_element" in r}
        agg["images_grounded"] = len(grounded)
        out[target] = agg
    return out


def md_table(headers, rows):
    lines = ["| " + " | ".join(headers) + " |",
             "|" + "|".join(["---"] * len(headers)) + "|"]
    for r in rows:
        lines.append("| " + " | ".join(str(c) for c in r) + " |")
    return "\n".join(lines)


def g(a, k, dash="-"):
    v = a.get("median_" + k, a.get("mean_" + k))
    return dash if v is None else v


def agreement(recs):
    """Do the endpoints rank the same screens the same way? An offset is tolerable, a disagreement on
    which screen is worse is not, so rank correlation is reported next to the raw difference."""
    per = {}
    for r in recs:
        if r["task"] != "rate" or not r["result"].get("ok"):
            continue
        scores, _f, _u = rate_scores(r["result"]["content"])
        for axis, val in scores.items():
            per.setdefault(axis, {}).setdefault(r["image"], {})[r["target"]] = val

    def ranks(vals):
        order = sorted(range(len(vals)), key=lambda i: vals[i])
        out = [0] * len(vals)
        for rank, i in enumerate(order):
            out[i] = rank
        return out

    out = {}
    for axis, byimg in per.items():
        both = [(v["flash"], v["vlm"]) for v in byimg.values() if "flash" in v and "vlm" in v]
        if len(both) < 2:
            continue
        f = [a for a, _b in both]
        v = [b for _a, b in both]
        rf, rv = ranks(f), ranks(v)
        n = len(both)
        d2 = sum((a - b) ** 2 for a, b in zip(rf, rv))
        rho = 1 - 6 * d2 / (n * (n ** 2 - 1)) if n > 1 else None
        mf, mv = statistics.mean(f), statistics.mean(v)
        cov = sum((a - mf) * (b - mv) for a, b in zip(f, v))
        den = (sum((a - mf) ** 2 for a in f) * sum((b - mv) ** 2 for b in v)) ** 0.5
        out[axis] = {
            "images_compared": n,
            "mean_flash": round(mf, 2),
            "mean_vlm": round(mv, 2),
            "mean_signed_gap": round(mv - mf, 2),
            "mean_abs_gap": round(sum(abs(a - b) for a, b in both) / n, 2),
            "max_gap": max(abs(a - b) for a, b in both),
            "spearman_rho": round(rho, 3) if rho is not None else None,
            "pearson_r": round(cov / den, 3) if den else None,
            "same_winner": sum(1 for a, b in both if (a > 5) == (b > 5)),
        }
    return out


def build_results(agg, det, coverage, energy, server, agree=None, samp=None):
    parts = ["# Results", ""]
    parts += ["Generated by `metrics.py`. No judgement values here, only measurements.", ""]
    if coverage.get("uncovered"):
        parts += ["Ground truth covers %d of %d images; objective metrics only for: %s"
                  % (coverage["covered"], coverage["total"], ", ".join(coverage["uncovered"])), ""]

    if samp:
        mixed = any(len(v) > 1 for v in samp.values())
        parts += ["## Sampling this dataset was produced with", ""]
        parts += [md_table(["endpoint", "distinct configs", "config"],
                           [[t, len(v), v[0] if len(v) == 1 else " || ".join(v)]
                            for t, v in sorted(samp.items())]), ""]
        if mixed:
            parts += ["**Mixed sampling configs.** Cells here were not all produced under the same config, so "
                      "no table in this file may be read as a single-config comparison. Re-run the cells under "
                      "one config before publishing numbers taken from more than one table.", ""]

    parts += ["## Speed, tokens and cost", ""]
    rows = [[t, a["n"], g(a, "s"), g(a, "ttft_s"), g(a, "gen_s"), g(a, "tok_per_s"),
             g(a, "itl_mean_ms"), g(a, "prompt_tokens"), g(a, "image_tokens_measured"),
             g(a, "pixels_per_token"), g(a, "out_tokens"), g(a, "think_tokens"),
             g(a, "answer_tokens"), g(a, "payload_bytes")] for t, a in agg.items()]
    parts += [md_table(["endpoint", "n", "wall s", "ttft s", "gen s", "tok/s", "ITL ms", "prompt tok",
                        "image tok", "px/token", "out tok", "think tok", "answer tok", "req B"],
                       rows), ""]

    parts += ["## Reliability", ""]
    parts += [md_table(["endpoint", "ok", "failed", "truncated", "empty answer", "format violations"],
                       [[t, a["ok"], a["failed"], a["truncated"], a["empty_answer"],
                         a["format_violations"]] for t, a in agg.items()]), ""]

    parts += ["## Accuracy against hand-read ground truth", ""]
    parts += ["`cells` is how many answers a column is computed from. Grounded columns exist only for images "
              "with a hand-written key, so a small `cells` there is honest coverage, not a bug.", ""]
    parts += [md_table(["endpoint", "cells", "images grounded", "controls listed", "exact", "partial",
                        "invented", "precision", "recall", "truncation recall",
                        "unverified clip claims"],
                       [[t, a.get("n_precision"), a.get("images_grounded"),
                         g(a, "controls_listed"), g(a, "label_exact"), g(a, "label_partial"),
                         g(a, "invented"), g(a, "precision"), g(a, "recall"),
                         g(a, "truncation_recall"), g(a, "clipped_claims_unverified")]
                        for t, a in agg.items()]), ""]

    parts += ["## Spacing and critique quality", ""]
    parts += [md_table(["endpoint", "cells", "table rows", "pixel estimates", "evidence grounding",
                        "element grounding", "defect recall", "high severity", "WORST line",
                        "fixes naming an element"],
                       [[t, a.get("n_table_rows"), g(a, "table_rows"), g(a, "pixel_rate"),
                         g(a, "evidence_grounding_rate"), g(a, "element_grounding_rate"),
                         g(a, "defect_recall_keywords"), g(a, "severity_high"),
                         g(a, "has_worst_line"), g(a, "fixes_naming_visible_element")]
                        for t, a in agg.items()]), ""]

    parts += ["## Ratings given", ""]
    parts += [md_table(["endpoint", "hierarchy", "density", "alignment", "label restraint",
                        "uncertainty stated"],
                       [[t, g(a, "score_hierarchy"), g(a, "score_density"), g(a, "score_alignment"),
                         g(a, "score_label_restraint"), g(a, "uncertain_stated")]
                        for t, a in agg.items()]), ""]

    parts += ["## Writing behaviour", ""]
    parts += ["`degenerate` is answers stuck repeating a line, which a word count alone cannot tell from a "
              "thorough one.", ""]
    parts += [md_table(["endpoint", "words", "lines", "unique line ratio", "worst line repeat",
                        "degenerate answers", "hedges", "generic adjectives", "quotes",
                        "verbatim quote rate", "UI vocab on photos", "KIND correct"],
                       [[t, g(a, "words"), g(a, "lines"), g(a, "unique_line_ratio"),
                         g(a, "max_line_repeat"), a.get("sum_degenerate_loop", 0),
                         g(a, "hedges"), g(a, "generic"), g(a, "text_quotes"),
                         g(a, "quotes_verbatim_rate"), g(a, "ui_vocabulary_on_photo"),
                         g(a, "kind_correct")]
                        for t, a in agg.items()]), ""]

    if agree:
        parts += ["## Do the two agree at all", ""]
        parts += ["An offset between graders is fine. Disagreeing about which screen is worse is not, so "
                  "rank correlation is reported next to the raw gap.", ""]
        parts += [md_table(["axis", "images", "flash mean", "vlm mean", "signed gap", "abs gap",
                            "max gap", "spearman", "pearson", "same side of 5"],
                           [[k, v["images_compared"], v["mean_flash"], v["mean_vlm"],
                             v["mean_signed_gap"], v["mean_abs_gap"], v["max_gap"],
                             v["spearman_rho"], v["pearson_r"], v["same_winner"]]
                            for k, v in agree.items()]), ""]
    if det:
        parts += ["## Repeatability at the recorded sampling config", ""]
        parts += [md_table(["endpoint", "image", "task", "attempts", "exact repeat", "line jaccard"],
                           [[d["target"], d["image"], d["task"], d["attempts"],
                             d["exact_repeat"], d["line_jaccard"]] for d in det]), ""]
    else:
        parts += ["## Repeatability at the recorded sampling config", "",
                  "Not measured in this dataset. Repeatability needs two answers produced with an identical "
                  "generation config, and this pass only re-ran cells whose cap had been raised, which is a "
                  "different run rather than a repeat. Recorded going forward as a `cfg` snapshot on every "
                  "record; a `--repeats 3` pass fills this table in.", ""]
    if energy:
        parts += ["## Energy and cost", "", "```json", json.dumps(energy, indent=1), "```", ""]
    if server:
        parts += ["## Server side, from /metrics deltas", "", "```json",
                  json.dumps(server, indent=1), "```", ""]
    return "\n".join(parts) + "\n"


def image_tokens_measured(row, baseline):
    """This vLLM build returns prompt_tokens_details: null, so the per-modality split is not reported.
    Recovered by difference: prompt_tokens minus the same task text sent with no image."""
    if not baseline or row.get("prompt_tokens") is None:
        return None
    base = baseline.get(row["target"], {}).get(row["task"])
    if base is None:
        return None
    return row["prompt_tokens"] - base


def pick_source(name):
    """Prefer the live file, fall back to the published pass-1 file so a fresh clone produces results."""
    for cand in (name, "raw-laptop-pass1.jsonl"):
        if (HERE / cand).exists():
            return HERE / cand
    raise SystemExit("no data file: %s not found, run ./run.sh first" % name)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="raw.jsonl")
    ap.add_argument("--energy", default="energy.json")
    ap.add_argument("--server", default="server-metrics.json")
    args = ap.parse_args()

    gt = load_gt()
    source = pick_source(args.out)
    recs = [json.loads(l) for l in source.read_text(encoding="utf-8").splitlines() if l.strip()]
    manifest = json.loads((HERE / "manifest.json").read_text(encoding="utf-8"))
    kinds = {i["id"]: i.get("kind", "") for i in manifest["images"]}
    bl = HERE / "text-baseline.json"
    baseline = json.loads(bl.read_text(encoding="utf-8")) if bl.exists() else None

    # The runner re-runs a cell until it is usable, so raw.jsonl holds superseded attempts. Scoring every
    # line would weight a retried cell twice as much as a clean one; keep the last attempt per cell and
    # record how many were dropped.
    final = {}
    for i, r in enumerate(recs):
        final[(r["target"], r["image"], r["task"])] = i
    keep = set(final.values())

    rows = []
    for i, r in enumerate(recs):
        res = r["result"]
        row = {"target": r["target"], "image": r["image"], "task": r["task"],
               "attempt": r.get("attempt", 1), "label": r.get("label"),
               "counted": int(i in keep),
               "max_tokens": (res.get("cfg") or {}).get("max_tokens"),
               "ok": bool(res.get("ok")), "finish": res.get("finish")}
        for k in ("s", "ttft_s", "gen_s", "tok_per_s", "itl_mean_ms", "itl_p95_ms", "prompt_tokens",
                  "prompt_text_tokens", "prompt_image_tokens", "cached_tokens", "out_tokens",
                  "think_tokens", "answer_tokens", "payload_bytes", "error"):
            row[k] = res.get(k)
        row["image_tokens_measured"] = image_tokens_measured(row, baseline)
        cfgd = res.get("cfg") or {}
        row["temperature"] = cfgd.get("temperature")
        row["seed"] = cfgd.get("seed")
        row["sampling"] = json.dumps({k: v for k, v in sorted(cfgd.items())
                                      if k in ("temperature", "top_p", "top_k", "presence_penalty",
                                               "repetition_penalty", "seed")}, sort_keys=True) or ""
        px = next(((i["w"], i["h"]) for i in manifest.get("images", []) if i["id"] == r["image"]), None)
        if px and row["image_tokens_measured"]:
            row["pixels_per_token"] = round(px[0] * px[1] / row["image_tokens_measured"])
        if res.get("ok"):
            row.update(word_stats(res.get("content", "")))
            row.update(repetition(res.get("content", "")))
            g = gt.get(r["image"])
            if r["task"] == "inventory":
                row.update(score_inventory(r, g))
            elif r["task"] == "spacing":
                row.update(score_spacing(r, g))
            elif r["task"] == "rate":
                sr = score_rate(r, g)
                for k, v in sr.pop("scores", {}).items():
                    row["score_" + k] = v
                row.update(sr)
            elif r["task"] == "describe":
                expect = "photograph" if "non-ui" in kinds.get(r["image"], "") else "screenshot"
                row.update(score_describe(r, g, expect))
            row["violations"] = [f for f in [
                "TRUNCATED" if res.get("finish") == "length" else "",
                "NO_ANSWER" if not res.get("answer_tokens") else ""] if f]
            for k, v in list(row.items()):
                if isinstance(v, bool):
                    row[k] = int(v)
        rows.append(row)

    # Determinism needs every attempt, and it separates groups by generation config, so cap-escalation
    # retries land in their own single-record groups and are correctly not treated as repeats.
    det = score_determinism(recs)
    agree = agreement([r for i, r in enumerate(recs) if i in keep])
    counted = [row for i, row in enumerate(rows) if row["counted"]]
    agg = aggregate(counted)
    # Sampling is recorded per record, so a dataset that quietly spans two configs says so on the first
    # line of the results instead of producing a table that compares greedy answers to sampled ones.
    seen = {}
    for row in counted:
        seen.setdefault(row["target"], set()).add(row.get("sampling") or "unrecorded")
    samp = {k: sorted(v) for k, v in seen.items()}
    ids = sorted({r["image"] for r in recs})
    coverage = {"total": len(ids), "covered": len([i for i in ids if i in gt]),
                "uncovered": [i for i in ids if i not in gt]}
    energy = json.loads((HERE / args.energy).read_text()) if (HERE / args.energy).exists() else None
    server = (json.loads((HERE / args.server).read_text())
              if (HERE / args.server).exists() else None)

    # newline="\n" everywhere: path.write_text() otherwise translates \n to CRLF on Windows, which made the
    # same data produce different bytes, and different hashes, on the two machines that run this.
    (HERE / "metrics.json").write_text(json.dumps(
        {"aggregate": agg, "determinism": det, "agreement": agree, "coverage": coverage,
         "sampling": samp, "records": len(rows)}, indent=1), encoding="utf-8", newline="\n")
    cols = sorted({k for r in rows for k in r})
    with (HERE / "records.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        for r in rows:
            w.writerow({k: (json.dumps(v) if isinstance(v, (list, dict)) else v)
                        for k, v in r.items()})
    (HERE / "RESULTS.md").write_text(build_results(agg, det, coverage, energy, server, agree, samp),
                                     encoding="utf-8", newline="\n")
    print("records=%d covered=%d/%d -> metrics.json records.csv RESULTS.md"
          % (len(rows), coverage["covered"], coverage["total"]))


if __name__ == "__main__":
    main()
