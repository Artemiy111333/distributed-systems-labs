"""Пример Scatter/Gather: независимые задачи выполняются параллельно."""

from concurrent.futures import ThreadPoolExecutor, as_completed
from time import monotonic, sleep


TASKS = [
    ("segment-1", 0.30, 10),
    ("segment-2", 0.50, 20),
    ("segment-3", 0.40, 30),
    ("segment-4", 0.20, 40),
]


def process_segment(item):
    name, delay, value = item
    sleep(delay)
    return {"segment": name, "value": value}


def serial_process(tasks):
    return [process_segment(item) for item in tasks]


def scatter_gather(tasks):
    with ThreadPoolExecutor(max_workers=len(tasks)) as executor:
        futures = {executor.submit(process_segment, task): task[0] for task in tasks}
        partial = [future.result() for future in as_completed(futures)]
    return sorted(partial, key=lambda part: part["segment"])


def run():
    start = monotonic()
    sequential = serial_process(TASKS)
    sequential_time = monotonic() - start

    start = monotonic()
    parallel = scatter_gather(TASKS)
    parallel_time = monotonic() - start

    assert sequential == parallel
    total = sum(item["value"] for item in parallel)
    print(f"Количество частей: {len(TASKS)}")
    print(f"Последовательно: {sequential_time:.3f} с")
    print(f"Параллельно:     {parallel_time:.3f} с")
    print(f"Собранный результат: {total}")
    print(f"Частичные результаты: {parallel}")


if __name__ == "__main__":
    run()
