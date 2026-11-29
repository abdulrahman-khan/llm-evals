#!/usr/bin/env bash
# Full run: preflight, telemetry on, matrix, telemetry off, score.
# Telemetry needs ssh to the GPU box. BOX_SSH defaults to the laptop alias; on a machine without it,
# pass BOX_SSH=user@gpu-box or set TELEMETRY=0 to skip energy and just run the matrix.
set -uo pipefail
cd "$(dirname "$0")"
BOX_SSH=${BOX_SSH:-$(python3 -c "import json;print(json.load(open('endpoints.json')).get('_telemetry_ssh','dgx'))" 2>/dev/null || echo dgx)}
TELEMETRY=${TELEMETRY:-1}
TOK=$(cat .llm-token)
TASKS=${TASKS:-inventory,spacing,rate,describe}

mapfile -t URLS < <(python3 -c "import json;e=json.load(open('endpoints.json'));print(e['flash']['url']);print(e['vlm']['url'])")
for u in "${URLS[@]}"; do
  m="${u%/chat/completions}/models"
  code=$(curl -s -m 20 -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $TOK" "$m")
  echo "preflight $m -> http $code"
  [ "$code" = "200" ] || { echo "endpoint unusable. 401 wrong token or tailscale intercepted, 000 nothing listening."; echo "for a loopback endpoint open a tunnel: ssh -N -L 8002:127.0.0.1:8002 <user>@gpu-box"; exit 3; }
done

python3 ui_vlm_ab.py metadata > /dev/null 2>&1 && echo "metadata.json written" || echo "metadata failed, continuing"
[ -f text-baseline.json ] || python3 ui_vlm_ab.py calibrate

if [ "$TELEMETRY" = "1" ]; then
  if ssh -o BatchMode=yes -o ConnectTimeout=10 "$BOX_SSH" 'command -v nvidia-smi' >/dev/null 2>&1; then
    scp -q box_sampler.sh "$BOX_SSH":/tmp/box_sampler.sh
    ssh -o BatchMode=yes "$BOX_SSH" 'bash /tmp/box_sampler.sh start'
  else
    echo "no ssh to the box ($BOX_SSH), skipping energy telemetry"
    TELEMETRY=0
  fi
fi

python3 ui_vlm_ab.py run --manifest manifest.json --out raw.jsonl --tasks "$TASKS" || exit 1
# cells that came back truncated or empty are retried once at the current cap, then reported
python3 ui_vlm_ab.py run --manifest manifest.json --out raw.jsonl --tasks "$TASKS" || exit 1

if [ "$TELEMETRY" = "1" ]; then
  ssh -o BatchMode=yes "$BOX_SSH" 'bash /tmp/box_sampler.sh stop'
  scp -q "$BOX_SSH":/tmp/vlm-ab-gpu.csv gpu-samples.csv
  for t in flash vlm; do
    scp -q "$BOX_SSH":/tmp/vlm-ab-metrics-$t-before.txt "metrics-$t-before.txt"
    scp -q "$BOX_SSH":/tmp/vlm-ab-metrics-$t-after.txt "metrics-$t-after.txt"
  done
  python3 collect.py ${KWH:+--kwh "$KWH"}
fi

python3 metrics.py || exit 1
python3 ui_vlm_ab.py report --out raw.jsonl > report.txt
echo "done: $(wc -l < raw.jsonl) records, RESULTS.md, records.csv, report.txt, energy.json"
