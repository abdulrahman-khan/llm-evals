#!/usr/bin/env bash
# Full run: preflight, matrix, score.
set -uo pipefail
cd "$(dirname "$0")"
TOK=$(cat .llm-token)
TASKS=${TASKS:-inventory,spacing,rate,describe}

mapfile -t URLS < <(python3 -c "import json;e=json.load(open('endpoints.json'));print(e['flash']['url']);print(e['vlm']['url'])")
for u in "${URLS[@]}"; do
  m="${u%/chat/completions}/models"
  code=$(curl -s -m 20 -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $TOK" "$m")
  echo "preflight $m -> http $code"
  [ "$code" = "200" ] || { echo "endpoint unusable. 401 wrong token, 000 nothing listening."; exit 3; }
done

[ -f text-baseline.json ] || python3 ui_vlm_ab.py calibrate

python3 ui_vlm_ab.py run --manifest manifest.json --out raw.jsonl --tasks "$TASKS" || exit 1
# cells that came back truncated or empty are retried once at the current cap, then reported
python3 ui_vlm_ab.py run --manifest manifest.json --out raw.jsonl --tasks "$TASKS" || exit 1

python3 metrics.py || exit 1
python3 ui_vlm_ab.py report --out raw.jsonl > report.txt
echo "done: $(wc -l < raw.jsonl) records, RESULTS.md, records.csv, report.txt"
