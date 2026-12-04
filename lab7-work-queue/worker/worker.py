import os
import subprocess
import sys
from pathlib import Path

MEDIA_DIR = Path("/media")
OUTPUT_DIR = Path("/output")

filename = os.environ.get("INPUT_FILE")

if not filename:
    print("ERROR: INPUT_FILE is not specified")
    sys.exit(1)

if Path(filename).name != filename:
    print("ERROR: Invalid filename")
    sys.exit(1)

source = MEDIA_DIR / filename

if not source.is_file():
    print(f"ERROR: File not found: {source}")
    sys.exit(1)

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

output = OUTPUT_DIR / f"{source.stem}-processed.mp4"

print(f"Worker started: {filename}", flush=True)

command = [
    "ffmpeg",
    "-hide_banner",
    "-loglevel", "error",
    "-y",
    "-i", str(source),
    "-c:v", "libx264",
    "-preset", "ultrafast",
    "-pix_fmt", "yuv420p",
    "-an",
    str(output)
]

subprocess.run(command, check=True)

print(f"Processing completed: {output}", flush=True)
print(f"Output size: {output.stat().st_size} bytes", flush=True)
