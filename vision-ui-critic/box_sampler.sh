#!/usr/bin/env bash
# GPU and vLLM telemetry, run ON the DGX box. Read only, nothing is written outside /tmp.
#   box_sampler.sh start        # begins sampling, returns immediately
#   box_sampler.sh stop         # stops and leaves the csv in place
#   box_sampler.sh status
GPUS=${GPUS:-0,2,4}
OUT=${OUT:-/tmp/vlm-ab-gpu.csv}
PIDF=/tmp/vlm-ab-gpu.pid

case "${1:-status}" in
  start)
    if [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF")" 2>/dev/null; then
      echo "already sampling, pid $(cat "$PIDF")"; exit 0
    fi
    : > "$OUT"
    nohup bash -c '
      while :; do
        ts=$(date +%s.%N)
        nvidia-smi --query-gpu=index,utilization.gpu,memory.used,power.draw,temperature.gpu \
          --format=csv,noheader,nounits 2>/dev/null | while IFS=, read -r idx util mem pw temp; do
          printf "%s,%s,%s,%s,%s,%s\n" "$ts" "$(echo $idx)" "$(echo $util)" "$(echo $mem)" "$(echo $pw)" "$(echo $temp)"
        done
        sleep 1
      done' >> "$OUT" 2>/dev/null &
    echo $! > "$PIDF"
    curl -s -H "Authorization: Bearer $(cat ~/serve/.llm-token)" http://127.0.0.1:8000/metrics \
      > /tmp/vlm-ab-metrics-flash-before.txt 2>/dev/null
    curl -s -H "Authorization: Bearer $(cat ~/serve/.llm-token)" http://127.0.0.1:8002/metrics \
      > /tmp/vlm-ab-metrics-vlm-before.txt 2>/dev/null
    echo "sampling gpus=$GPUS -> $OUT pid $(cat "$PIDF")"
    ;;
  stop)
    [ -f "$PIDF" ] && kill "$(cat "$PIDF")" 2>/dev/null && rm -f "$PIDF" && echo "stopped" || echo "not running"
    curl -s -H "Authorization: Bearer $(cat ~/serve/.llm-token)" http://127.0.0.1:8000/metrics \
      > /tmp/vlm-ab-metrics-flash-after.txt 2>/dev/null
    curl -s -H "Authorization: Bearer $(cat ~/serve/.llm-token)" http://127.0.0.1:8002/metrics \
      > /tmp/vlm-ab-metrics-vlm-after.txt 2>/dev/null
    echo "rows: $(wc -l < "$OUT")  window: $(head -1 "$OUT" | cut -d, -f1) .. $(tail -1 "$OUT" | cut -d, -f1)"
    ;;
  *)
    if [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF")" 2>/dev/null; then
      echo "sampling, pid $(cat "$PIDF"), rows $(wc -l < "$OUT" 2>/dev/null)"
    else
      echo "not sampling"
    fi
    ;;
esac
