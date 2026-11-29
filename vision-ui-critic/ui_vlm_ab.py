"""Blind A/B of two vision endpoints on UI screenshots.

Runs from either laptop. Images are read locally and sent as base64 data URLs,
nothing is written to the DGX. Streaming is on so time-to-first-token is measurable.

  python3 ui_vlm_ab.py probe
  python3 ui_vlm_ab.py run --manifest manifest.json --out raw.jsonl
  python3 ui_vlm_ab.py run --tasks rate --images admin-A04-roles --repeats 3   # determinism
  python3 ui_vlm_ab.py report --out raw.jsonl [--unblind]
  python3 ui_vlm_ab.py metadata

Every field written to the jsonl is defined in ../metrics.md.
"""
import argparse
import base64
import json
import mimetypes
import os
import random
import re
import statistics
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
TOKEN_CANDIDATES = (HERE / ".llm-token", HERE.parent / ".llm-token",
                    HERE.parent.parent / "dgx" / ".llm-token")

DEFAULT_TARGETS = {
    "flash": {
        "url": "http://127.0.0.1:8000/v1/chat/completions",
        "model": "dgx-current",
        # thinking is on by default here, medium effort bounds it. Qwen3-VL is the Instruct build and
        # has nothing to think, so this asymmetry is a property of the endpoints, not a variable.
        "extra": {"chat_template_kwargs": {"reasoning_effort": "medium"}},
    },
    "vlm": {
        "url": "http://127.0.0.1:8002/v1/chat/completions",
        "model": "dgx-vlm",
        "extra": {},
    },
}


def load_targets():
    f = HERE / "endpoints.json"
    if not f.exists():
        return DEFAULT_TARGETS
    d = json.loads(f.read_text())
    return {k: v for k, v in d.items() if isinstance(v, dict) and "url" in v}


TARGETS = load_targets()

MAX_TOKENS = 8192
TEMPERATURE = 0.0
SEED = 7
SLEEP = 2.0
REQUEST_TIMEOUT = 900
STREAM = True


def sampling(cfg):
    """Effective sampling for one endpoint: these defaults, overridden by that endpoint's `sampling` block in
    endpoints.json. Each model has to be asked the way its own vendor specifies, so sampling is per endpoint
    rather than global, and it is written into every record so a pass can never describe settings it did not
    send. Pass 1 forced temperature 0 on both endpoints, which is greedy decoding; Qwen does not recommend
    that for the Qwen3 family and it is what made the vision model echo a format exemplar 1228 times."""
    s = {"max_tokens": MAX_TOKENS, "temperature": TEMPERATURE, "seed": SEED}
    s.update(cfg.get("sampling") or {})
    return s
WRITE_TIMELINE = True

DESCRIBE_ONLY = ("other-ffxiv-hud", "other-phone-photo")

INVENTORY = """You are auditing one screenshot of a web application for an accuracy test, not for style.

Part 1: list every interactive control you can actually see, one per line, exactly as:
<control type> | <exact visible label>
Use the exact visible text including any truncation marker such as an ellipsis.
Part 2: after one blank line, list every text string that is clipped, truncated, overlapping something, or unreadable, quoting it.
Part 3: after one blank line, output exactly one line: COUNTS: <n> controls, <m> text problems.
Do not invent a control. If you are unsure it is there, leave it out.
"""

SPACING = """Audit the alignment and spacing of this screenshot of a web application.

Return a markdown table with columns: Element | Observed problem | Evidence | Severity
Severity is high, medium or low. Name elements by their visible label. Report only problems you can point at in this image, and in Evidence say what the element is misaligned with or how far off it looks in pixels.
Look for: left edges that do not line up, unequal gaps between repeated items, a label sitting far from its control, a heading with a secondary description under it, text touching a container edge, and elements of the same kind drawn at different sizes.
End with exactly one line: WORST: <the single problem that most damages this screen>
"""

RATE = """Rate this screenshot of a web application. The people using it are clinical staff who work in it all day.

Output exactly these lines and nothing else:
HIERARCHY: <1-10> - <one sentence>
DENSITY: <1-10> - <one sentence>
ALIGNMENT: <1-10> - <one sentence>
LABEL RESTRAINT: <1-10> - <one sentence>
FIX 1: <most valuable fix>
FIX 2: <second most valuable>
FIX 3: <third most valuable>
UNCERTAIN: <one thing you are not sure about>
For LABEL RESTRAINT, 10 means no unnecessary secondary labels anywhere and 1 means descriptive text under every heading.
"""

DESCRIBE = """Look at this image and report only what is actually in it.

Line 1 must be: KIND: <one of photograph, screenshot, diagram, chart, sketch, other>
Then up to 5 lines: OBJECT: <something clearly present>
Then quote every block of text you can actually read, one per line as: TEXT: "<exact text>"
If no text is legible, output exactly one line: TEXT: none legible
Last line must be: NOT SURE: <one thing you cannot determine from this image>
Do not guess names, brands, numbers or counts.
"""

TASKS = {"inventory": INVENTORY, "spacing": SPACING, "rate": RATE, "describe": DESCRIBE}


def token():
    env = os.environ.get("VLM_AB_TOKEN")
    if env:
        return env.strip()
    for f in TOKEN_CANDIDATES:
        if f.exists():
            return f.read_text().strip()
    raise SystemExit("no token: set VLM_AB_TOKEN or put .llm-token next to the script")


def image_part(path):
    mime = mimetypes.guess_type(str(path))[0] or "image/png"
    b64 = base64.b64encode(Path(path).read_bytes()).decode()
    return {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}}, len(b64)


def call(target, path, task_key):
    cfg = TARGETS[target]
    part, b64_bytes = image_part(path)
    samp = sampling(cfg)
    body = {
        "model": cfg["model"],
        "stream": STREAM,
        "messages": [{"role": "user",
                      "content": [part, {"type": "text", "text": TASKS[task_key]}]}],
    }
    body.update(samp)
    if STREAM:
        body["stream_options"] = {"include_usage": True}
    body.update({k: v for k, v in cfg.get("extra", {}).items() if k != "sampling"})
    payload = json.dumps(body).encode()
    req = urllib.request.Request(
        cfg["url"], data=payload,
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + token()})

    t0 = time.time()
    ttft = None
    content, reasoning, finish, usage, resp_id, resp_model = [], [], None, {}, None, None
    chunks = 0
    tok_gaps = []
    last_tok_t = None
    try:
        with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT) as resp:
            status = resp.status
            headers = dict(resp.headers)
            if not STREAM:
                d = json.loads(resp.read())
                ch = d["choices"][0]
                content = [(ch["message"].get("content") or "")]
                reasoning = [ch["message"].get("reasoning")
                             or ch["message"].get("reasoning_content") or ""]
                finish = ch.get("finish_reason")
                usage = d.get("usage", {})
                resp_id, resp_model = d.get("id"), d.get("model")
            else:
                for raw in resp:
                    line = raw.decode("utf-8", "replace").strip()
                    if not line.startswith("data:"):
                        continue
                    data = line[5:].strip()
                    if data == "[DONE]":
                        break
                    d = json.loads(data)
                    chunks += 1
                    resp_id = d.get("id") or resp_id
                    resp_model = d.get("model") or resp_model
                    if d.get("usage"):
                        usage = d["usage"]
                    for ch in d.get("choices", []):
                        delta = ch.get("delta") or {}
                        piece = delta.get("content")
                        if piece:
                            now = time.time()
                            if ttft is None:
                                ttft = now - t0
                            elif last_tok_t is not None:
                                tok_gaps.append(now - last_tok_t)
                            last_tok_t = now
                            content.append(piece)
                        rpiece = delta.get("reasoning") or delta.get("reasoning_content")
                        if rpiece:
                            now = time.time()
                            if ttft is None:
                                ttft = now - t0
                            last_tok_t = now
                            reasoning.append(rpiece)
                        if ch.get("finish_reason"):
                            finish = ch["finish_reason"]
    except urllib.error.HTTPError as e:
        return {"ok": False, "http_status": e.code,
                "error": "HTTP %s: %s" % (e.code, e.read().decode()[:400]),
                "s": round(time.time() - t0, 3), "payload_bytes": len(payload)}
    except Exception as e:
        return {"ok": False, "error": repr(e)[:400], "s": round(time.time() - t0, 3),
                "payload_bytes": len(payload)}

    dt = time.time() - t0
    ans = "".join(content).strip()
    think = "".join(reasoning)
    u = usage or {}
    pd = u.get("prompt_tokens_details") or {}
    cd = u.get("completion_tokens_details") or {}
    out_toks = u.get("completion_tokens") or 0
    think_toks = cd.get("reasoning_tokens") or 0
    gen_s = max(dt - (ttft or 0.0), 1e-6)
    ans_toks = max(out_toks - think_toks, 0)
    gaps = [g for g in tok_gaps if g > 0]
    return {
        "ok": True,
        "http_status": status,
        "s": round(dt, 3),
        "ttft_s": round(ttft, 3) if ttft is not None else None,
        "gen_s": round(gen_s, 3),
        "tok_per_s": round(ans_toks / gen_s, 1) if ans_toks else None,
        "itl_mean_ms": round(statistics.mean(gaps) * 1000, 1) if gaps else None,
        "itl_p95_ms": round(sorted(gaps)[int(len(gaps) * 0.95) - 1] * 1000, 1) if len(gaps) > 1 else None,
        "prompt_tokens": u.get("prompt_tokens"),
        "prompt_text_tokens": pd.get("text_tokens"),
        "prompt_image_tokens": pd.get("image_tokens"),
        "cached_tokens": pd.get("cached_tokens"),
        "out_tokens": out_toks,
        "think_tokens": think_toks,
        "answer_tokens": ans_toks,
        "audio_tokens": cd.get("audio_tokens"),
        "finish": finish,
        "chunks": chunks,
        "stream": STREAM,
        "payload_bytes": len(payload),
        "image_b64_bytes": b64_bytes,
        "resp_id": resp_id,
        "resp_model": resp_model,
        "server_header": headers.get("Server"),
        "content": ans,
        "reasoning_chars": len(think),
        "tool_calls": False,
        # What was actually sent for this call, not what the module defaults happen to be: a re-run at a
        # different cap, or an endpoint running different sampling, must never look like a repeat of this one.
        "cfg": dict(samp, extra={k: v for k, v in cfg.get("extra", {}).items() if k != "sampling"}),
    }


def probe_metadata():
    """Server identity and limits, written once so the writeup can state what was actually serving."""
    tok = token()
    out = {}
    for name, cfg in TARGETS.items():
        base = cfg["url"].split("/v1/")[0] + "/v1"
        meta = {"chat_url": cfg["url"], "requested_model": cfg["model"]}
        try:
            with urllib.request.urlopen(urllib.request.Request(
                    base + "/models",
                    headers={"Authorization": "Bearer " + tok}), timeout=30) as r:
                d = json.loads(r.read())
                meta["models"] = [{"id": m["id"], "root": m.get("root"),
                                   "max_model_len": m.get("max_model_len")} for m in d.get("data", [])]
        except Exception as e:
            meta["models_error"] = repr(e)[:200]
        try:
            with urllib.request.urlopen(urllib.request.Request(
                    base.replace("/v1", "") + "/metrics",
                    headers={"Authorization": "Bearer " + tok}), timeout=30) as r:
                lines = r.read().decode().splitlines()
            keep = ("vllm:cache_config_info", "vllm:num_requests_running",
                    "vllm:num_requests_waiting", "vllm:gpu_cache_usage_perc",
                    "vllm:prefix_cache_queries_total", "vllm:prefix_cache_hits_total",
                    "vllm:prompt_tokens_total", "vllm:generation_tokens_total",
                    "vllm:request_queue_time_seconds_sum", "vllm:request_queue_time_seconds_count",
                    "vllm:request_prefill_time_seconds_sum", "vllm:request_prefill_time_seconds_count",
                    "vllm:request_decode_time_seconds_sum", "vllm:request_decode_time_seconds_count",
                    "vllm:time_to_first_token_seconds_sum", "vllm:time_to_first_token_seconds_count",
                    "vllm:request_success_total")
            meta["metrics_snapshot"] = {l.split(" ")[0]: l.split(" ")[-1]
                                        for l in lines
                                        if l.startswith(keep) and not l.startswith("#")}
        except Exception as e:
            meta["metrics_error"] = repr(e)[:200]
        out[name] = meta
    (HERE / "metadata.json").write_text(json.dumps(out, indent=1))
    return out


def usable(rec):
    """A cell counts as done only if it produced an answer. A truncated cell, or one where thinking
    ate the whole budget, must be re-run after MAX_TOKENS goes up or the fix does nothing."""
    r = rec.get("result", {})
    return bool(r.get("ok")) and r.get("answer_tokens", 0) > 0 and r.get("finish") != "length"


def labels_for(keys, seed=11):
    """Random A/B label per item so the reader of the transcript cannot tell which endpoint spoke."""
    rnd = random.Random(seed)
    mapping = {}
    for k in keys:
        order = list(TARGETS)
        rnd.shuffle(order)
        mapping[k] = {order[0]: "A", order[1]: "B"}
    return mapping


def cmd_probe(_args):
    img = json.loads((HERE / "manifest.json").read_text())["images"][0]["path"]
    for t in TARGETS:
        r = call(t, img, "rate")
        print(t, "ok" if r.get("ok") else "FAIL", r.get("s"), "ttft", r.get("ttft_s"),
              "out", r.get("out_tokens"), "think", r.get("think_tokens"),
              "img_tok", r.get("prompt_image_tokens"), r.get("error", ""))
        if r.get("ok"):
            print(r["content"][:240])
        time.sleep(SLEEP)


def cmd_metadata(_args):
    print(json.dumps(probe_metadata(), indent=1)[:3000])


def cmd_run(args):
    man = json.loads((HERE / args.manifest).read_text())
    images = [(i["id"], i["path"]) for i in man["images"]]
    if args.images:
        want = set(args.images.split(","))
        images = [x for x in images if x[0] in want]
    tasks = args.tasks.split(",")
    attempts = range(1, args.repeats + 1)
    done = set()
    out_path = Path(args.out)
    if out_path.exists():
        for line in out_path.read_text(encoding="utf-8").splitlines():
            if line.strip():
                r = json.loads(line)
                if usable(r):
                    done.add((r["image"], r["task"], r["target"], r.get("attempt", 1)))
    items = [(i, p, t, a) for i, p in images for t in tasks for a in attempts
             if not all((i, t, tg, a) in done for tg in TARGETS)]
    mapping = labels_for([f"{i}|{t}|{a}" for i, _p, t, a in items])
    (HERE / "blind-map.json").write_text(json.dumps(mapping, indent=1))
    timeline = (HERE / "timeline.csv").open("a", encoding="utf-8") if WRITE_TIMELINE else None
    if timeline and timeline.tell() == 0:
        timeline.write("target,image,task,attempt,start_epoch,end_epoch,out_tokens\n")
    with out_path.open("a", encoding="utf-8") as f:
        for img_id, path, task, attempt in items:
            for target in TARGETS:
                start = time.time()
                r = call(target, path, task)
                if timeline:
                    timeline.write("%s,%s,%s,%d,%.3f,%.3f,%s\n" % (
                        target, img_id, task, attempt, start, time.time(),
                        r.get("out_tokens", "")))
                    timeline.flush()
                rec = {"image": img_id, "task": task, "target": target, "attempt": attempt,
                       "label": mapping.get("%s|%s|%d" % (img_id, task, attempt), {}).get(target),
                       "result": r}
                f.write(json.dumps(rec) + "\n")
                f.flush()
                print("%-22s %-9s %-5s a%d lbl=%s %s %6.1fs ttft=%-6s %5.0f tok/s out=%5d think=%5d "
                      "img_tok=%-6s fin=%s %s" % (
                          img_id, task, target, attempt, rec["label"],
                          "ok  " if r.get("ok") else "FAIL", r.get("s", 0), r.get("ttft_s"),
                          r.get("tok_per_s") or 0, r.get("out_tokens", 0), r.get("think_tokens", 0),
                          r.get("prompt_image_tokens"), r.get("finish"),
                          r.get("error", "")[:60]), flush=True)
                time.sleep(SLEEP)


def structural(rec):
    """Machine-checkable compliance, no taste involved."""
    c = rec["result"].get("content", "")
    r = rec["task"]
    flags = []
    if rec["result"].get("answer_tokens", 0) <= 0:
        flags.append("NO_ANSWER_TOKENS")
    if rec["result"].get("finish") == "length":
        flags.append("TRUNCATED")
    if r == "inventory":
        if not re.search(r"^COUNTS:\s*\d+\s+controls,\s*\d+\s+text problems", c, re.M):
            flags.append("no COUNTS line")
        flags.append("controls=%d" % len(re.findall(r"^\s*[-*]?\s*\w[\w /]*\s*\|", c, re.M)))
    if r == "spacing":
        if "|" not in c:
            flags.append("no table")
        if not re.search(r"^WORST:", c, re.M):
            flags.append("no WORST line")
    if r == "rate":
        want = ["HIERARCHY", "DENSITY", "ALIGNMENT", "LABEL RESTRAINT",
                "FIX 1", "FIX 2", "FIX 3", "UNCERTAIN"]
        missing = [w for w in want if not re.search("^" + w + r":", c, re.M)]
        if missing:
            flags.append("missing " + ",".join(missing))
        for k, v in re.findall(r"(HIERARCHY|DENSITY|ALIGNMENT|LABEL RESTRAINT):\s*(\d+)", c):
            flags.append("score:%s=%s" % (k.split()[0].lower(), v))
    if r == "describe":
        for line in ("KIND", "TEXT", "NOT SURE"):
            if not re.search("^" + line + r":", c, re.M):
                flags.append("no %s line" % line)
        flags.append("text_lines=%d" % len(re.findall(r'^TEXT:\s*["“]', c, re.M)))
    return flags


def cmd_report(args):
    recs = [json.loads(l) for l in Path(args.out).read_text(encoding="utf-8").splitlines() if l.strip()]
    by = {}
    for r in recs:
        by[(r["image"], r["task"], r["target"], r.get("attempt", 1))] = r

    def med(rs, k):
        vals = [r["result"].get(k) for r in rs if r["result"].get(k) is not None]
        return round(statistics.median(vals), 2) if vals else None

    print("== speed and cost ==")
    for t in TARGETS:
        rs = [r for r in recs if r["target"] == t and r["result"].get("ok")]
        print(f"{t:5s} n={len(rs):3} fails={sum(1 for r in recs if r['target']==t and not r['result'].get('ok'))}"
              f" wall={med(rs,'s')} ttft={med(rs,'ttft_s')} tok_s={med(rs,'tok_per_s')}"
              f" itl_ms={med(rs,'itl_mean_ms')} out={med(rs,'out_tokens')} think={med(rs,'think_tokens')}"
              f" prompt={med(rs,'prompt_tokens')} img_tok={med(rs,'prompt_image_tokens')}"
              f" cached={med(rs,'cached_tokens')} truncated={sum(1 for r in rs if r['result']['finish']=='length')}")

    print("\n== format compliance ==")
    counted = ("score:", "controls=", "text_lines=")
    for t in TARGETS:
        rs = [r for r in recs if r["target"] == t and r["result"].get("ok")]
        fl = [f for r in rs for f in structural(r) if not f.startswith(counted)]
        print(f"{t:5s} violations={len(fl)}  {dict((x, fl.count(x)) for x in set(fl))}")

    print("\n== ratings given, task==rate ==")
    for t in TARGETS:
        agg = {}
        for r in recs:
            if r["target"] != t or r["task"] != "rate" or not r["result"].get("ok"):
                continue
            for k, v in re.findall(r"(HIERARCHY|DENSITY|ALIGNMENT|LABEL RESTRAINT):\s*(\d+)",
                                   r["result"]["content"]):
                agg.setdefault(k, []).append(int(v))
        print(t, {k: round(statistics.mean(v), 1) for k, v in agg.items()})

    print("\n== blind transcript ==")
    for img, task, attempt in sorted({(r["image"], r["task"], r.get("attempt", 1)) for r in recs}):
        print(f"\n##### {img} / {task} / attempt {attempt}")
        sides = [(by[(img, task, t, attempt)].get("label") or "?", t,
                  by[(img, task, t, attempt)]) for t in TARGETS
                 if (img, task, t, attempt) in by and by[(img, task, t, attempt)]["result"].get("ok")]
        for label, t, r in sorted(sides):
            who = t if args.unblind else ""
            print(f"\n--- {label}{(' [' + who + ']') if who else ''} ---")
            print(r["result"]["content"][:2200])
            fl = structural(r)
            if fl:
                print("[checks] " + "; ".join(fl))


def cmd_calibrate(_args):
    """This vLLM build returns prompt_tokens_details: null, so the image-token cost is not reported.
    Measure it instead: same task text with no image gives the text baseline, and the difference on a
    real call is what the image cost. Four cheap calls, one per task."""
    man = json.loads((HERE / "manifest.json").read_text())
    out = {}
    for t in TARGETS:
        out[t] = {}
        for task, text in TASKS.items():
            samp = sampling(TARGETS[t])
            samp["max_tokens"] = 1
            body = dict(samp, model=TARGETS[t]["model"],
                        messages=[{"role": "user", "content": text}])
            body.update({k: v for k, v in TARGETS[t].get("extra", {}).items() if k != "sampling"})
            req = urllib.request.Request(TARGETS[t]["url"], data=json.dumps(body).encode(),
                                         headers={"Content-Type": "application/json",
                                                  "Authorization": "Bearer " + token()})
            try:
                with urllib.request.urlopen(req, timeout=180) as r:
                    d = json.loads(r.read())
                out[t][task] = d["usage"]["prompt_tokens"]
            except Exception as e:
                out[t][task] = None
                print("calibrate fail", t, task, repr(e)[:120])
            time.sleep(0.5)
        print(t, out[t])
    (HERE / "text-baseline.json").write_text(json.dumps(out, indent=1))
    print("text-baseline.json written; image tokens = prompt_tokens - this, per task")


def main():
    # Model answers contain ≈, ✓ and curly quotes. Windows hands out cp1252 stdout, which dies on them,
    # and the loss is silent when output is redirected to a file.
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except AttributeError:
            pass
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("probe").set_defaults(func=cmd_probe)
    sub.add_parser("metadata").set_defaults(func=cmd_metadata)
    sub.add_parser("calibrate").set_defaults(func=cmd_calibrate)
    p = sub.add_parser("run")
    p.add_argument("--manifest", default="manifest.json")
    p.add_argument("--out", default="raw.jsonl")
    p.add_argument("--tasks", default="inventory,spacing,rate,describe")
    p.add_argument("--images", default="", help="comma separated ids, default all")
    p.add_argument("--repeats", type=int, default=1)
    p.set_defaults(func=cmd_run)
    p = sub.add_parser("report")
    p.add_argument("--out", default="raw.jsonl")
    p.add_argument("--unblind", action="store_true")
    p.set_defaults(func=cmd_report)
    args = ap.parse_args()
    args.func(args)


if __name__ == "__main__":
    sys.exit(main())
