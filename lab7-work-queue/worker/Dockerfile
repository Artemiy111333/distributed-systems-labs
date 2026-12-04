FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1

RUN apt-get update && \
    apt-get install -y --no-install-recommends \
    ffmpeg ca-certificates && \
    rm -rf /var/lib/apt/lists/*

RUN pip install --no-cache-dir kubernetes requests

WORKDIR /app

COPY worker.py controller.py /app/

ENV MEDIA_PATH=/media
ENV OUTPUT_PATH=/output

CMD ["python", "/app/worker.py"]
