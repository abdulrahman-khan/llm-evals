"""Self-healing runner for the vision A/B. Intended to run on the Linux laptop.

There is no GPU on that machine, so the "model on the machine" is the DGX endpoint called from it:
it classifies failures and proposes patches. Anything it cannot settle escalates to Hermes on the
Windows box over ssh, using `hermes --oneshot`, and Hermes replies with a JSON patch that is applied
here, on the machine that runs the test. Every packet and reply is written to disk before anything
is applied, so a bad answer is auditable instead of lost.

  python3 heal.py --dry-run     classify what is already in raw.jsonl, call nothing
  python3 heal.py               run, classify, self-fix, retry, escalate
  python3 heal.py --no-brain    only the whitelisted automatic fixes, no model, no Hermes
"""
import argparse
import base64
import json
import re
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import ui_vlm_ab as harness
from metrics import repetition

HERE = Path(__file__).resolve().parent
CFG = json.loads((HERE / "healer.json").read_text())
HARNESS = HERE / "ui_vlm_ab.py"
RAW = HERE / "raw.jsonl"
ALL_TASKS = "inventory,spacing,rate,describe"
LOGS = HERE / "logs"
ESC = HERE / CFG.get("escalate_dir", "escalations")

# One ceiling for the cap: the vision endpoint's context is 32768 and a dense screen costs about 5k prompt
# tokens, so past this a bigger number cannot be the fix, it only burns GPU time on the same loop.
CAP_CEILING = 16384

# Knobs a fix may touch without asking anybody. Everything else needs a brain or a human.
WHITELIST = {
    "MAX_TOKENS": lambda new: isinstance(new, int) and 512 <= new <= 32768,
    "SLEEP": lambda new: isinstance(new, (int, float)) and 0 <= new <= 60,
    "REQUEST_TIMEOUT": lambda new: isinstance(new, int) and 60 <= new <= 3600,
}


def records():
    if not RAW.exists():
        return []
    return [json.loads(l) for l in RAW.read_text(encoding="utf-8").splitlines() if l.strip()]


def classify(recs):
    """Deterministic buckets, cheapest explanation first."""
    kinds = set()
    for r in recs:
        res = r.get("result", {})
        err = str(res.get("error", ""))
        if not res.get("ok"):
            if "401" in err or "Unauthorized" in err:
                kinds.add("auth")
            elif re.search(r"maximum context length|context_length|reduce the", err, re.I):
                kinds.add("context")
            elif re.search(r"URLError|timed out|Connection|Remote end closed", err, re.I):
                kinds.add("net")
            else:
                kinds.add("unknown")
            continue
        if res.get("answer_tokens", 0) <= 0:
            kinds.add("no_answer")
        if res.get("finish") == "length":
            # A truncated answer and a looping answer both hit the cap, and only one of them is fixed by
            # raising it. Echoing the prompt's own format exemplar thousands of times needs the call re-run,
            # not a longer rope, so it goes in its own bucket and the cap stays put.
            if repetition(res.get("content", ""))["degenerate_loop"]:
                kinds.add("degenerate_loop")
            else:
                kinds.add("truncated")
    if not RAW.exists() or not recs:
        kinds.add("no_data")
    return kinds


def knob(name):
    m = re.search(r"^%s = (\S+)" % name, HARNESS.read_text(encoding="utf-8"), re.M)
    if not m:
        return None
    v = m.group(1)
    try:
        return int(v)
    except ValueError:
        return float(v)


def set_knob(name, new):
    src = HARNESS.read_text(encoding="utf-8")
    cur = knob(name)
    if cur is None:
        return False, "no %s in the harness" % name
    if not WHITELIST[name](new):
        return False, "%s=%r outside the whitelist" % (name, new)
    out = re.sub(r"^%s = \S+" % name, "%s = %s" % (name, new), src, count=1, flags=re.M)
    HARNESS.write_text(out, encoding="utf-8")
    return True, "%s %s -> %s" % (name, cur, new)


def autofix(kinds):
    """No model involved. These are the fixes that are obviously correct."""
    done = []
    if "net" in kinds:
        ok, msg = set_knob("SLEEP", (knob("SLEEP") or 2) + 3)
        done.append(msg)
        ok, msg = set_knob("REQUEST_TIMEOUT", (knob("REQUEST_TIMEOUT") or 900) + 300)
        done.append(msg)
    if "truncated" in kinds or "no_answer" in kinds:
        cur = knob("MAX_TOKENS") or 3072
        if cur >= CAP_CEILING:
            print("  no autofix: cap is already at %d, so an answer that still fills it is model behaviour "
                  "and not a knob to turn" % cur, flush=True)
        else:
            ok, msg = set_knob("MAX_TOKENS", min(cur + 4096, CAP_CEILING))
            done.append(msg)
    if "degenerate_loop" in kinds:
        print("  no autofix: a repetition loop does not stop by raising the cap, it just gets a longer rope",
              flush=True)
    return [d for d in done if "->" in d]


def ask_endpoint(packet):
    cfg = json.loads((HERE / "endpoints.json").read_text()) if (HERE / "endpoints.json").exists() else None
    url = (cfg or {}).get("flash", {}).get("url", "http://127.0.0.1:8000/v1/chat/completions")
    model = (cfg or {}).get("flash", {}).get("model", "dgx-current")
    body = {
        "model": model,
        "max_tokens": 900,
        "temperature": 0,
        "chat_template_kwargs": {"reasoning_effort": "low"},
        "messages": [
            {"role": "system", "content":
             "You debug test harnesses. Reply with ONLY a json object, no prose: "
             '{"diagnosis": str, "patches": [{"file": str, "old": str, "new": str}], "giveup": bool}. '
             "Patches are exact string replacements, one match each, and may only change module "
             "constants such as MAX_TOKENS, SLEEP or REQUEST_TIMEOUT."},
            {"role": "user", "content": packet},
        ],
    }
    tok = harness.token()
    req = urllib.request.Request(url, data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json", "Authorization": "Bearer " + tok})
    with urllib.request.urlopen(req, timeout=240) as r:
        d = json.loads(r.read())
    txt = d["choices"][0]["message"]["content"]
    m = re.search(r"\{.*\}", txt, re.S)
    if not m:
        return None, "endpoint replied without json: " + txt[:200]
    return json.loads(m.group(0)), "endpoint"


def ask_hermes(packet):
    h = CFG.get("hermes", {})
    if not h.get("enabled"):
        return None, "hermes disabled in healer.json"
    b64 = base64.b64encode(packet.encode()).decode()
    cmd = ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=10", h.get("host", "windows"),
           "powershell", "-NoProfile", "-File", h.get("script"), b64]
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=h.get("timeout_s", 900))
    except subprocess.TimeoutExpired:
        return None, "hermes timed out after %ss" % h.get("timeout_s", 900)
    out = (p.stdout or "").strip()
    (ESC / "last-hermes-stdout.txt").write_text(out, encoding="utf-8")
    (ESC / "last-hermes-stderr.txt").write_text(p.stderr or "", encoding="utf-8")
    m = re.search(r"\{.*\}", out, re.S)
    if not m:
        return None, "hermes replied without json (exit %s): %s" % (p.returncode, out[:300])
    return json.loads(m.group(0)), "hermes"


def apply_patches(answer):
    applied, rejected = [], []
    for p in (answer or {}).get("patches", []):
        f, old, new = HERE / str(p.get("file", "")), str(p.get("old", "")), str(p.get("new", ""))
        if not f.exists() or not old:
            rejected.append("missing file or empty old: %s" % p)
            continue
        src = f.read_text(encoding="utf-8")
        n = src.count(old)
        if n != 1:
            rejected.append("%s matches %d times, need exactly 1" % (f.name, n))
            continue
        f.write_text(src.replace(old, new), encoding="utf-8")
        applied.append("%s patched" % f.name)
    return applied, rejected


def write_packet(kinds, tail, n):
    ESC.mkdir(exist_ok=True)
    path = ESC / ("%s-%s.md" % (time.strftime("%Y%m%d-%H%M%S"), "-".join(sorted(kinds))))
    bad = [r for r in records() if not r["result"].get("ok") or r["result"].get("answer_tokens", 0) <= 0][:8]
    body = [
        "# vision A/B needs help",
        "", "problem kinds: " + ", ".join(sorted(kinds)),
        "", "harness: `%s`" % HARNESS, "max_tokens=%s sleep=%s" % (knob("MAX_TOKENS"), knob("SLEEP")),
        "", "## log tail", "```", tail[-3000:], "```",
        "", "## failing records", "```json", json.dumps(bad, indent=1)[:4000], "```",
        "", "Reply with the json patch object described in the system prompt.",
    ]
    path.write_text("\n".join(body), encoding="utf-8")
    return path, "\n".join(body)


def notify(text):
    n = CFG.get("notify", {})
    if not n.get("enabled"):
        return "notify disabled"
    cmd = ["ssh", "-o", "BatchMode=yes", n.get("host", "windows"), "hermes", "send",
           "-t", n.get("target", "telegram"), "-s", "vision A/B", text[:1500]]
    try:
        subprocess.run(cmd, capture_output=True, text=True, timeout=120)
        return "notified %s" % n.get("target")
    except Exception as e:
        return "notify failed: %r" % e


def telemetry(cmd):
    """Start or stop the box-side GPU sampler. Read-only on the box, and optional: everything else
    still works without it, energy.json just stays empty."""
    cfg = json.loads((HERE / "endpoints.json").read_text(encoding="utf-8")) if (HERE / "endpoints.json").exists() else {}
    host = cfg.get("_telemetry_ssh")
    if not host:
        print("  telemetry: no _telemetry_ssh in endpoints.json, skipping energy")
        return False
    ssh = ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=10", host]
    try:
        if cmd == "start":
            subprocess.run(["scp", "-q", str(HERE / "box_sampler.sh"), host + ":/tmp/box_sampler.sh"],
                           timeout=120)
            out = subprocess.run(ssh + ["bash /tmp/box_sampler.sh start"],
                                 capture_output=True, text=True, timeout=180)
            print("  telemetry: " + (out.stdout or out.stderr).strip()[:120])
        else:
            subprocess.run(ssh + ["bash /tmp/box_sampler.sh stop"], capture_output=True, timeout=180)
            for remote, local in (("/tmp/vlm-ab-gpu.csv", "gpu-samples.csv"),
                                  ("/tmp/vlm-ab-metrics-flash-before.txt", "metrics-flash-before.txt"),
                                  ("/tmp/vlm-ab-metrics-flash-after.txt", "metrics-flash-after.txt"),
                                  ("/tmp/vlm-ab-metrics-vlm-before.txt", "metrics-vlm-before.txt"),
                                  ("/tmp/vlm-ab-metrics-vlm-after.txt", "metrics-vlm-after.txt")):
                subprocess.run(["scp", "-q", host + ":" + remote, str(HERE / local)], timeout=180)
            print("  telemetry: artefacts fetched, collect.py turns them into energy.json")
        return True
    except Exception as e:
        print("  telemetry %s failed: %r" % (cmd, e))
        return False


def score_all():
    """Produce the published artefacts after every run, so the repo is never left with stale numbers."""
    for script in ("collect.py", "metrics.py"):
        if not (HERE / script).exists():
            continue
        argv = [sys.executable, str(HERE / script)]
        if script == "collect.py" and CFG.get("kwh"):
            argv += ["--kwh", str(CFG["kwh"])]
        if script == "collect.py" and not (HERE / "gpu-samples.csv").exists():
            print("  energy: no gpu-samples.csv, skipping collect.py")
            continue
        p = subprocess.run(argv, capture_output=True, text=True, timeout=600, cwd=HERE)
        line = ((p.stdout or "") or (p.stderr or "")).strip().splitlines()
        print("  %s: %s" % (script, line[0][:160] if line else "no output"))
    subprocess.run([sys.executable, str(HARNESS), "report", "--out", str(RAW)],
                   stdout=(HERE / "report.txt").open("w", encoding="utf-8"),
                   stderr=subprocess.STDOUT, timeout=600, cwd=HERE)
    print("  wrote report.txt")


def run_harness(tasks):
    LOGS.mkdir(exist_ok=True)
    log = LOGS / ("run-%s.log" % time.strftime("%Y%m%d-%H%M%S"))
    cmd = ["python3", str(HARNESS), "run", "--manifest", "manifest.json", "--out", str(RAW), "--tasks", tasks]
    with log.open("w", encoding="utf-8") as fh:
        p = subprocess.run(cmd, cwd=HERE, stdout=fh, stderr=subprocess.STDOUT, text=True)
    return p.returncode, log.read_text(encoding="utf-8")[-4000:]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tasks", default=ALL_TASKS)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--no-brain", action="store_true")
    ap.add_argument("--no-telemetry", action="store_true", help="skip GPU energy sampling on the box")
    ap.add_argument("--max-rounds", type=int, default=CFG.get("max_autofix_rounds", 3))
    args = ap.parse_args()

    if args.dry_run:
        kinds = classify(records())
        print("records:", len(records()), "kinds:", ",".join(sorted(kinds)) or "clean")
        return

    have_telemetry = False
    try:
        have_telemetry = not args.no_telemetry and telemetry("start")
        drive(args)
    finally:
        if have_telemetry:
            telemetry("stop")
        score_all()


def drive(args):
    for attempt in range(1, args.max_rounds + 1):
        code, tail = run_harness(args.tasks)
        recs = records()
        missing = len(json.loads((HERE / "manifest.json").read_text())["images"]) * len(args.tasks.split(",")) * 2 - len(recs)
        kinds = classify(recs) - {"no_data"} if recs else {"no_data"}
        print("round %d: exit=%s records=%d missing=%d kinds=%s"
              % (attempt, code, len(recs), missing, ",".join(sorted(kinds)) or "clean"), flush=True)
        if not kinds:
            print("clean. report: python3 ui_vlm_ab.py report --out raw.jsonl")
            return
        fixes = autofix(kinds)
        if fixes:
            print("  auto-fixed: " + "; ".join(fixes), flush=True)
            continue
        if args.no_brain:
            print("  no whitelisted fix for " + ",".join(sorted(kinds)) + ", stopping (--no-brain)")
            return
        path, packet = write_packet(kinds, tail, attempt)
        print("  packet: " + str(path), flush=True)
        answer, who = (None, "skipped")
        if CFG.get("ask_endpoint_first", True):
            answer, who = ask_endpoint(packet)
        if answer is None and CFG.get("hermes", {}).get("enabled"):
            answer, who = ask_hermes(packet)
        if answer is None:
            print("  " + who + ", leaving it for a human: " + str(path), flush=True)
            print("  " + notify("vision A/B stalled on %s, packet on omarchy" % ",".join(sorted(kinds))))
            return
        applied, rejected = apply_patches(answer)
        print("  %s says: %s" % (who, str(answer.get("diagnosis"))[:200]), flush=True)
        for a in applied:
            print("  applied: " + a, flush=True)
        for r in rejected:
            print("  rejected: " + r, flush=True)
        if not applied or answer.get("giveup"):
            print("  nothing applicable, stopping. packet kept at " + str(path), flush=True)
            print("  " + notify("vision A/B needs you: %s" % str(answer.get("diagnosis"))[:200]))
            return


if __name__ == "__main__":
    main()
