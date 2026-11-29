#!/usr/bin/env bash
# Stops box telemetry, fetches the artefacts and scores everything. Run after the matrix.
set -uo pipefail
cd "$(dirname "$0")"
BOX_SSH=$(python3 -c "import json;print(json.load(open('endpoints.json')).get('_telemetry_ssh',''))")
[ -n "$BOX_SSH" ] || { echo "no _telemetry_ssh, skipping energy"; exit 0; }

ssh -o BatchMode=yes -o ConnectTimeout=10 "$BOX_SSH" 'bash /tmp/box_sampler.sh stop'
for pair in "/tmp/vlm-ab-gpu.csv:gpu-samples.csv" \
            "/tmp/vlm-ab-metrics-flash-before.txt:metrics-flash-before.txt" \
            "/tmp/vlm-ab-metrics-flash-after.txt:metrics-flash-after.txt" \
            "/tmp/vlm-ab-metrics-vlm-before.txt:metrics-vlm-before.txt" \
            "/tmp/vlm-ab-metrics-vlm-after.txt:metrics-vlm-after.txt"; do
  scp -q "$BOX_SSH:${pair%%:*}" "${pair##*:}" || echo "fetch failed: ${pair%%:*}"
done
python3 collect.py ${KWH:+--kwh "$KWH"}
python3 metrics.py
python3 ui_vlm_ab.py report --out raw.jsonl > report.txt
echo "finalised: $(wc -l < raw.jsonl) raw lines, report.txt, RESULTS.md, energy.json"
