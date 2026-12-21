#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if ! kind get clusters | grep -qx 'pipeline'; then
  printf 'Cluster pipeline does not exist. Create it first.\n' >&2
  exit 1
fi
# One shared codebase and identical image layers, six named images / six roles.
docker build -t batchprocessing-prepare:local .
for role in thumbnail frame gif join notify; do
  docker tag batchprocessing-prepare:local "batchprocessing-${role}:local"
done
kind load docker-image \
  batchprocessing-prepare:local \
  batchprocessing-thumbnail:local \
  batchprocessing-frame:local \
  batchprocessing-gif:local \
  batchprocessing-join:local \
  batchprocessing-notify:local \
  --name pipeline
printf 'Images loaded into kind-pipeline.\n'
