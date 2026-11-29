#!/usr/bin/env bash
# Setup and preflight on the Linux laptop. Safe to re-run. Nothing is written to the GPU box.
set -uo pipefail
D="$(cd "$(dirname "$0")" && pwd)"
cd "$D"
BOX_SSH=${BOX_SSH:-user@gpu-box}

find . -type f \( -name '*.sh' -o -name '*.py' \) -exec sed -i 's/\r$//' {} +
chmod +x run.sh setup_omarchy.sh box_sampler.sh 2>/dev/null
[ -f endpoints.json ] || cp endpoints.example.json endpoints.json
[ -f healer.json ] || cp healer.example.json healer.json
echo "BOX_SSH=$BOX_SSH  (used for GPU power telemetry only)" > run.env

echo "=== kit ==="
echo "files: $(find . -type f | wc -l)  images: $(ls images 2>/dev/null | wc -l)  $(du -sh images 2>/dev/null | cut -f1)"
python3 --version
python3 -m py_compile ui_vlm_ab.py metrics.py collect.py heal.py && echo "compiles ok"
python3 -c "import json,os;m=json.load(open('manifest.json'));print('images present:',sum(1 for i in m['images'] if os.path.exists(i['path'])),'of',len(m['images']))"

echo "=== what is already measured ==="
python3 heal.py --dry-run

echo "=== endpoints ==="
TOK=$(cat .llm-token)
python3 -c "import json;e=json.load(open('endpoints.json'));print(e['flash']['url']);print(e['vlm']['url'])" > /tmp/vlm-ab-urls
while read -r u; do
  m="${u%/chat/completions}/models"
  printf "%s -> " "$m"
  curl -s -m 20 -o /tmp/vlm-ab-pf -w "http %{http_code}  " -H "Authorization: Bearer $TOK" "$m"
  head -c 120 /tmp/vlm-ab-pf; echo
done < /tmp/vlm-ab-urls

echo "=== telemetry path to the GPU box ==="
ssh -o BatchMode=yes -o ConnectTimeout=10 "$BOX_SSH" 'hostname; nvidia-smi --query-gpu=index,power.draw --format=csv,noheader -i 0,2,4' 2>&1 | head -5 \
  || echo "no ssh to $BOX_SSH, run with TELEMETRY=0 to skip energy"

echo "=== escalation path to Hermes ==="
ssh -o BatchMode=yes -o ConnectTimeout=10 windows 'echo windows-ssh-ok' 2>&1 | head -1 \
  || echo "no ssh to windows, heal.py will fall back to the endpoint brain only"

echo "=== ready ==="
echo "run it:  ./run.sh            (or: python3 heal.py)"
