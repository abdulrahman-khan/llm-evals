"""Turns box telemetry into per-endpoint energy and server-side numbers.

Reads `timeline.csv` (written by ui_vlm_ab.py), the GPU sample csv and the vLLM /metrics snapshots
copied back from the box by run.sh. Everything here is arithmetic on measurements, no estimates
except the electricity rate, which is an input.

  python3 collect.py                       # writes energy.json and server-metrics.json
  python3 collect.py --kwh 0.093           # adds a cost in the same currency as the rate
"""
import argparse
import json
import statistics
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULT_GPUS = {"flash": [2, 4], "vlm": [0]}
METRIC_KEYS = (
    "vllm:prompt_tokens_total", "vllm:generation_tokens_total",
    "vllm:prefix_cache_queries_total", "vllm:prefix_cache_hits_total",
    "vllm:request_success_total", "vllm:num_preemptions_total",
    "vllm:time_to_first_token_seconds_sum", "vllm:time_to_first_token_seconds_count",
    "vllm:request_queue_time_seconds_sum", "vllm:request_queue_time_seconds_count",
    "vllm:request_prefill_time_seconds_sum", "vllm:request_prefill_time_seconds_count",
    "vllm:request_decode_time_seconds_sum", "vllm:request_decode_time_seconds_count",
    "vllm:request_inference_time_seconds_sum", "vllm:request_inference_time_seconds_count",
    "vllm:gpu_cache_usage_perc", "vllm:num_requests_waiting",
)


def read_json(path, default):
    p = HERE / path
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default


def gpus_for():
    cfg = HERE / "endpoints.json"
    if cfg.exists():
        d = json.loads(cfg.read_text(encoding="utf-8"))
        return {k: v.get("gpus", DEFAULT_GPUS.get(k, []))
                for k, v in d.items() if isinstance(v, dict) and "url" in v}
    return DEFAULT_GPUS


def timeline():
    p = HERE / "timeline.csv"
    if not p.exists():
        return []
    out = []
    for line in p.read_text(encoding="utf-8").splitlines()[1:]:
        parts = line.split(",")
        if len(parts) >= 6:
            out.append({"target": parts[0], "image": parts[1], "task": parts[2],
                        "start": float(parts[4]), "end": float(parts[5]),
                        "out_tokens": int(parts[6] or 0) if parts[6].strip() else 0})
    return out


def gpu_samples(path):
    p = HERE / path
    if not p.exists():
        return []
    out = []
    for line in p.read_text(encoding="utf-8").splitlines():
        parts = line.strip().split(",")
        if len(parts) < 6:
            continue
        try:
            out.append({"ts": float(parts[0]), "gpu": int(parts[1]), "util": float(parts[2]),
                        "mem_mib": float(parts[3]), "watts": float(parts[4]),
                        "temp": float(parts[5])})
        except ValueError:
            continue
    return out


def energy_for(target, tl, samples, gpus, idle_watts):
    wins = [(c["start"], c["end"]) for c in tl if c["target"] == target]
    if not wins:
        return None
    tot = marg = busy = 0.0
    peak_mem = 0.0
    peak_util = 0.0
    matched = 0
    # The sampler writes one row per GPU per tick, so the rows interleave four GPUs. Integrating across
    # adjacent rows would skip almost everything; each GPU has to be walked as its own series.
    for gpu in gpus:
        series = sorted((s for s in samples if s["gpu"] == gpu), key=lambda s: s["ts"])
        for i in range(len(series) - 1):
            a, b = series[i], series[i + 1]
            dt = b["ts"] - a["ts"]
            if dt <= 0 or dt > 30:
                continue
            if not any(s <= b["ts"] <= e for s, e in wins):
                continue
            watts = (a["watts"] + b["watts"]) / 2
            tot += watts * dt
            marg += max(watts - idle_watts, 0.0) * dt
            busy += dt
            peak_mem = max(peak_mem, b["mem_mib"])
            peak_util = max(peak_util, b["util"])
            matched += 1
    calls = [c for c in tl if c["target"] == target]
    ans_tokens = sum(c["out_tokens"] for c in calls)
    return {
        "gpus": gpus,
        "calls": len(calls),
        "matched_intervals": matched,
        "gpu_seconds": round(busy, 1),
        "energy_wh": round(tot / 3600.0, 2),
        "energy_above_idle_wh": round(marg / 3600.0, 2),
        "wh_per_call": round(tot / 3600.0 / len(calls), 3) if calls else None,
        "wh_per_1k_tokens": round(tot / 3600.0 * 1000 / ans_tokens, 2) if ans_tokens else None,
        "peak_power_w": round(max((s["watts"] for s in samples if s["gpu"] in gpus), default=0), 1),
        "peak_mem_mib": round(peak_mem),
        "peak_util_pct": round(peak_util),
    }


def parse_metrics(text):
    out = {}
    for line in text.splitlines():
        if not line or line.startswith("#"):
            continue
        key = line.split(" ")[0]
        base = key.split("{")[0]
        if base not in METRIC_KEYS:
            continue
        try:
            out.setdefault(base, 0.0)
            out[base] += float(line.rsplit(" ", 1)[1])
        except (ValueError, IndexError):
            continue
    return out


def deltas(before_path, after_path):
    b = HERE / before_path
    a = HERE / after_path
    if not (b.exists() and a.exists()):
        return None
    before = parse_metrics(b.read_text(encoding="utf-8", errors="replace"))
    after = parse_metrics(a.read_text(encoding="utf-8", errors="replace"))
    d = {k: round(after.get(k, 0.0) - before.get(k, 0.0), 4) for k in before}
    for k, v in list(d.items()):
        if k.endswith("_seconds_sum") and v > 0:
            cnt = d.get(k.replace("_sum", "_count"), 0)
            if cnt:
                d[k[:-4] + "_mean_s"] = round(v / cnt, 4)
    q, h = d.get("vllm:prefix_cache_queries_total", 0), d.get("vllm:prefix_cache_hits_total", 0)
    d["prefix_cache_hit_rate"] = round(h / q, 3) if q else None
    d["peak_gpu_cache_usage"] = after.get("vllm:gpu_cache_usage_perc")
    d["peak_requests_waiting"] = after.get("vllm:num_requests_waiting")
    return {"delta": d, "after": after}


def default_kwh():
    """The electricity rate lives in config, not in a command-line flag, so the same data scored on two
    machines produces the same file."""
    f = HERE / "endpoints.json"
    if f.exists():
        return json.loads(f.read_text(encoding="utf-8")).get("_kwh")
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--samples", default="gpu-samples.csv")
    ap.add_argument("--kwh", type=float, default=None, help="price per kWh, defaults to _kwh in endpoints.json")
    args = ap.parse_args()
    if args.kwh is None:
        args.kwh = default_kwh() or 0.0

    tl = timeline()
    samples = gpu_samples(args.samples)
    gmap = gpus_for()
    out = {"samples": len(samples), "timeline_calls": len(tl),
           "window_s": round(samples[-1]["ts"] - samples[0]["ts"], 1) if samples else 0,
           "per_endpoint": {}, "notes": [
               "energy is integrated GPU board power over each call window, 1 Hz sampling",
               "energy_above_idle_wh subtracts the median idle draw of the same GPUs",
               "power is board power only, it excludes CPU, RAM, storage and PUE"]}
    if samples:
        all_wins = [(c["start"], c["end"]) for c in tl]
        idle = {}
        for g in {s["gpu"] for s in samples}:
            # Idle has to come from samples outside the call windows. The median over the whole run is a
            # busy number, not an idle one, and would make the marginal cost come out near zero.
            vals = [s["watts"] for i, s in enumerate(samples)
                    if s["gpu"] == g and not any(w[0] <= samples[i]["ts"] <= w[1] for w in all_wins)]
            if len(vals) < 20:
                vals = sorted(s["watts"] for s in samples if s["gpu"] == g)[:max(len(vals), 1)]
                idle[g] = vals[0] if vals else 0.0
                out["notes"].append("gpu %d idle taken as a floor, too few out-of-window samples" % g)
            else:
                idle[g] = statistics.median(vals)
        out["idle_watts_median"] = {str(k): round(v, 1) for k, v in idle.items()}
        out["out_of_window_samples"] = sum(1 for i, s in enumerate(samples)
                                           if not any(w[0] <= samples[i]["ts"] <= w[1] for w in all_wins))
        for target, gpus in gmap.items():
            base = statistics.mean([idle.get(g, 0.0) for g in gpus]) if gpus else 0.0
            e = energy_for(target, tl, samples, gpus, base)
            if e:
                if args.kwh:
                    e["cost"] = round(e["energy_above_idle_wh"] / 1000.0 * args.kwh, 5)
                    e["currency_per_kwh"] = args.kwh
                out["per_endpoint"][target] = e

    srv = {}
    for target in gmap:
        d = deltas("metrics-%s-before.txt" % target, "metrics-%s-after.txt" % target)
        if d:
            srv[target] = d
    (HERE / "energy.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
    (HERE / "server-metrics.json").write_text(json.dumps(srv, indent=1), encoding="utf-8")
    print(json.dumps(out, indent=1)[:1200])
    print("server endpoints with deltas:", list(srv) or "none")


if __name__ == "__main__":
    main()
