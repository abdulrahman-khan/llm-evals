#!/usr/bin/env bash
# Rescores an existing raw.jsonl without calling a model.
set -euo pipefail
cd "$(dirname "$0")"
python3 metrics.py
python3 ui_vlm_ab.py report --out raw.jsonl > report.txt
echo "scored: $(wc -l < raw.jsonl) raw lines, report.txt, RESULTS.md"
