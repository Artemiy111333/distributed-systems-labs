#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p samples
# FFmpeg is installed inside the image; Ubuntu does not need host FFmpeg.
docker run --rm -v "$PWD/samples:/samples" --entrypoint ffmpeg batchprocessing-frame:local \
  -hide_banner -loglevel error -y -f lavfi -i color=c=blue:s=320x240 \
  -frames:v 1 /samples/demo.png
docker run --rm -v "$PWD/samples:/samples" --entrypoint ffmpeg batchprocessing-frame:local \
  -hide_banner -loglevel error -y -f lavfi -i testsrc2=size=320x240:rate=10 \
  -t 2 -c:v mpeg4 -q:v 5 /samples/demo.mp4
ls -lh samples/demo.png samples/demo.mp4
