import hashlib
import os
import re
import time

from pathlib import Path
import requests

from kubernetes import client, config

NAMESPACE = os.getenv("NAMESPACE", "default")
PRODUCER_URL = os.getenv(
    "PRODUCER_URL",
    "http://producer:8080/items"
)
WORKER_IMAGE = os.getenv(
    "WORKER_IMAGE",
    "lab7-worker:1.0"
)
POLL_SECONDS = int(os.getenv("POLL_SECONDS", "10"))

config.load_incluster_config()

batch = client.BatchV1Api()


def job_name(filename):
    stem = Path(filename).stem.lower()

    slug = re.sub(
        r"[^a-z0-9-]+",
        "-",
        stem
    ).strip("-")

    digest = hashlib.sha1(
        filename.encode()
    ).hexdigest()[:6]

    return f"work-{(slug or 'item')[:45]}-{digest}"


def existing_jobs():
    result = batch.list_namespaced_job(
        namespace=NAMESPACE,
        label_selector="app=lab7-worker"
    )

    return {
        job.metadata.name
        for job in result.items
    }


def create_job(filename):
    name = job_name(filename)

    container = client.V1Container(
        name="worker",
        image=WORKER_IMAGE,
        image_pull_policy="IfNotPresent",
        command=[
            "python",
            "/app/worker.py"
        ],
        env=[
            client.V1EnvVar(
                name="INPUT_FILE",
                value=filename
            )
        ],
        volume_mounts=[
            client.V1VolumeMount(
                name="media",
                mount_path="/media",
                read_only=True
            ),
            client.V1VolumeMount(
                name="output",
                mount_path="/output"
            )
        ]
    )

    pod_spec = client.V1PodSpec(
        restart_policy="Never",
        containers=[container],
        volumes=[
            client.V1Volume(
                name="media",
                persistent_volume_claim=
                    client.V1PersistentVolumeClaimVolumeSource(
                        claim_name="media-pvc"
                    )
            ),
            client.V1Volume(
                name="output",
                persistent_volume_claim=
                    client.V1PersistentVolumeClaimVolumeSource(
                        claim_name="output-pvc"
                    )
            )
        ]
    )

    template = client.V1PodTemplateSpec(
        metadata=client.V1ObjectMeta(
            labels={"app": "lab7-worker"}
        ),
        spec=pod_spec
    )

    job = client.V1Job(
        api_version="batch/v1",
        kind="Job",
        metadata=client.V1ObjectMeta(
            name=name,
            labels={"app": "lab7-worker"}
        ),
        spec=client.V1JobSpec(
            template=template,
            backoff_limit=1,
            ttl_seconds_after_finished=3600
        )
    )

    batch.create_namespaced_job(
        namespace=NAMESPACE,
        body=job
    )

    print(
        f"Created Job: {name} for {filename}",
        flush=True
    )


print("Work Queue Controller started", flush=True)

while True:
    try:
        response = requests.get(
            PRODUCER_URL,
            timeout=5
        )

        response.raise_for_status()

        items = response.json().get("items", [])

        known = existing_jobs()

        print(
            f"Queue contains {len(items)} items",
            flush=True
        )

        for item in items:
            if not isinstance(item, str):
                continue

            name = job_name(item)

            if name not in known:
                create_job(item)
                known.add(name)

    except Exception as error:
        print(
            f"Controller error: {error}",
            flush=True
        )

    time.sleep(POLL_SECONDS)
