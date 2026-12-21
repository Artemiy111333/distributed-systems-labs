#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
for media in demo.png demo.mp4; do
  file="samples/$media"
  [[ -f "$file" ]] || { printf 'Missing %s; run scripts/create-samples.sh\n' "$file" >&2; exit 1; }
  printf '\nSubmitting %s\n' "$file"
  response=$(curl --fail-with-body --silent --show-error \
    -F "file=@$file" -F 'email=student@example.test' \
    http://127.0.0.1:8080/prepare)
  printf '%s\n' "$response"
  python3 -c 'import json,sys; j=json.load(sys.stdin); print("Status: http://127.0.0.1:8080/status/" + j["jobId"])' <<< "$response"
done
