#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if ! kind get clusters | grep -qx 'pipeline'; then
  printf 'Cluster pipeline not found.\n' >&2
  exit 1
fi
kubectl --context kind-pipeline apply -f k8s/stack.yaml
for component in rabbitmq minio mailpit prepare thumbnail frame gif join notify; do
  kubectl --context kind-pipeline -n lab8 rollout status "deployment/$component" --timeout=240s
done
kubectl --context kind-pipeline -n lab8 get pods -o wide
