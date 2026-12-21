# Лабораторная работа №8
## Событийно-ориентированная пакетная обработка (Kubernetes Batch Processing Pipeline)

### 1. Цель

Реализовать конвейер обработки изображений и видео, построенный на принципах Copier / Filter / Splitter / Join (Merger). Система использует Kubernetes, RabbitMQ, MinIO (S3), FFmpeg и SMTP.

### 2. Архитектура

| Компонент | Назначение |
| --- | --- |
| PrepareContainer (`prepare`) | HTTP `POST /prepare` с `file` и `email`; распознаёт тип файла, сохраняет оригинал в S3, направляет задания в RabbitMQ. |
| ThumbnailContainer (`thumbnail`) | Создаёт JPEG-миниатюру для изображения. |
| FrameCaptureContainer (`frame`) | Создаёт один PNG-кадр из MP4. |
| AnimatedGIFContainer (`gif`) | Создаёт анимированный GIF из MP4. |
| JoinContainer (`join`) | Отслеживает готовность результатов одного задания; формирует финальное событие. |
| NotifyContainer (`notify`) | Отправляет уведомление через SMTP с использованием NodeMailer. |
| MinIO | Хранит оригиналы и результаты. |
| RabbitMQ | Передаёт задания и события между компонентами. |
| Mailpit | Локальный тестовый SMTP-приёмник; письма видны в веб-интерфейсе без внешней почты. |

**Маршруты:** изображение → `jobs.thumbnail` → `events.join` → `events.notify`; видео → `jobs.frame` + `jobs.gif` → `events.join` → `events.notify`.

Применены паттерны: **Filter** (проверка формата), **Splitter** (направление картинок и видео по разным веткам), **Copier** (одно видео поступает в две очереди), **Join/Merger** (ожидание двух результатов для видео).

Бакет MinIO: `pipeline-media`; объект состояния задания: `jobs/<jobId>/status.json`. Изображения: PNG/JPEG/GIF/WebP, видео: MP4. Максимальный размер HTTP-загрузки: 25 МБ.

### 3. Изоляция от предыдущих лабораторных

Не удалять кластеры `openfaas` и `work-queue`. Лабораторная №8 использует собственный kind-кластер `pipeline`, Kubernetes namespace `lab8` и отдельный каталог `lab8-event-pipeline`.

```bash
cd ~/distributed-systems-labs
kind get clusters
free -h
df -h ~
docker info --format '{{.ServerVersion}}'
```

Убедиться, что VM располагает свободной RAM и диском: три параллельных kind-кластера могут расходовать несколько гигабайт памяти. Если ресурсов мало, сначала увеличьте RAM VM, не удаляя предыдущие лабораторные.

### 4. Создание кластера

```bash
kind create cluster --name pipeline --wait 120s
kind get clusters
kubectl --context kind-pipeline get nodes -o wide
```

Если кластер уже существует, повторно создавать его не нужно. В командах далее контекст указан явно, чтобы не затронуть лабораторную №7.

### 5. Сборка Docker-образов

```bash
cd ~/distributed-systems-labs/lab8-event-pipeline
node --test tests/core.test.js
bash scripts/build-and-load.sh
docker images | grep batchprocessing
```

Сначала собирается общий образ со всеми ролями, затем он получает шесть тегов `batchprocessing-...:local`. Шесть независимых Deployment используют свои теги и выбирают роль через переменную `ROLE`. Образы загружаются в локальный kind, реестр Docker Hub для наших сборок не нужен.

### 6. Развёртывание Kubernetes

```bash
bash scripts/deploy.sh
kubectl --context kind-pipeline -n lab8 get deployments
kubectl --context kind-pipeline -n lab8 get pods -o wide
kubectl --context kind-pipeline -n lab8 get services
```

В результате должны работать 9 Deployment: `minio`, `rabbitmq`, `mailpit`, `prepare`, `thumbnail`, `frame`, `gif`, `join`, `notify`. Первые три — инфраструктура, последние шесть — компоненты задания.

Если загрузка Docker Hub / Quay.io из kind не работает, проверьте `kubectl --context kind-pipeline -n lab8 describe pod <pod-name>`; только при сетевой ошибке настройте прокси, как описано в учебном задании. Не меняйте существующие кластеры.

### 7. Проброс портов (три дополнительных терминала)

**Терминал 1 — API:**

```bash
kubectl --context kind-pipeline -n lab8 port-forward svc/prepare 8080:8080
```

**Терминал 2 — RabbitMQ:**

```bash
kubectl --context kind-pipeline -n lab8 port-forward svc/rabbitmq 15672:15672
```

**Терминал 3 — Mailpit:**

```bash
kubectl --context kind-pipeline -n lab8 port-forward svc/mailpit 8025:8025
```

Для MinIO Console можно открыть ещё один терминал:

```bash
kubectl --context kind-pipeline -n lab8 port-forward svc/minio 9090:9090
```

Веб-интерфейсы в Firefox **внутри Ubuntu**: `http://127.0.0.1:15672` (RabbitMQ, `lab8/lab8demo`), `http://127.0.0.1:8025` (Mailpit), `http://127.0.0.1:9090` (MinIO, `minioadmin/minioadmin`). Эти доступы предназначены только для локальной лаборатории.

### 8. Тестовые файлы и запуск

Создайте изображение и видео с помощью FFmpeg внутри уже собранного образа:

```bash
bash scripts/create-samples.sh
ls -lh samples/demo.png samples/demo.mp4
```

Отправка картинки:

```bash
curl -sS -X POST -F 'email=student@example.test' -F 'file=@samples/demo.png' http://127.0.0.1:8080/prepare
```

Отправка видео:

```bash
curl -sS -X POST -F 'email=student@example.test' -F 'file=@samples/demo.mp4' http://127.0.0.1:8080/prepare
```

Ответ содержит `jobId`. Посмотрите статус с фактическим идентификатором из ответа:

```bash
curl -sS http://127.0.0.1:8080/status/ВАШ_JOB_ID
```

Для изображения ожидается один артефакт `thumbnail.jpg`, для видео — два `frame.png` и `gif.gif` (в S3 имена `frame.png`, `gif.gif`). При завершении `state` станет `completed`, уведомление — `notification.status: sent`. Письмо отображается в Mailpit. Можно запустить обе загрузки подряд:

```bash
bash scripts/smoke.sh
```

### 9. Диагностика и подтверждение

Проверяйте команды отдельно и сохраняйте скриншоты реального выполнения:

```bash
kubectl --context kind-pipeline -n lab8 get pods -o wide
kubectl --context kind-pipeline -n lab8 get deployments,services
kubectl --context kind-pipeline -n lab8 logs deployment/prepare --tail=25
kubectl --context kind-pipeline -n lab8 logs deployment/frame --tail=25
kubectl --context kind-pipeline -n lab8 logs deployment/gif --tail=25
kubectl --context kind-pipeline -n lab8 logs deployment/join --tail=25
kubectl --context kind-pipeline -n lab8 logs deployment/notify --tail=25
```

Рекомендуемые снимки: `01-cluster.png`, `02-infrastructure.png`, `03-upload.png`, `04-workers.png`, `05-results.png`, `06-email.png`. Помещать в `screenshots/` после подтверждения работы через общую папку VMware.

### 10. Ограничения учебной реализации

- MinIO и RabbitMQ используют эфемерные данные: `emptyDir` подходит для учебного запуска, не для производства.
- Тестовые пароли в манифесте известны; для реальной эксплуатации заменить Kubernetes Secret и учётные данные.
- Mailpit принимает настоящие SMTP-сообщения, но **не отправляет их во внешние почтовые ящики**. Чтобы слать наружу, нужен реальный SMTP-сервис и его параметры.
- Для демонстрации один экземпляр Join и очередь с persistent-сообщениями обеспечивают последовательное объединение, но промышленная схема потребует дополнительной защиты от сбоев между отправкой событий и сохранением состояния, идемпотентности и долговременного хранилища.
- Пример намеренно ограничен небольшими изображениями и MP4, а не всеми возможными кодеками.

### 11. Методические источники

- Задание преподавателя «Лабораторная 8. Событийно-ориентированная пакетная обработка» (14 страниц).
- Оригинальные примеры: https://github.com/brendandburns/designing-distributed-systems-labs
- kind Quick Start: https://kind.sigs.k8s.io/docs/user/quick-start/
- RabbitMQ documentation: https://www.rabbitmq.com/docs/download
- MinIO community Docker instructions: https://github.com/minio/minio/blob/master/docs/docker/README.md
- Mailpit Docker instructions: https://mailpit.axllent.org/docs/install/docker/

## Локальная конфигурация Kubernetes

Файл `k8s/stack.example.yaml` содержит шаблон конфигурации.
Для локального запуска создайте `k8s/stack.yaml` на его основе,
укажите собственные значения вместо `CHANGE_ME` и выполните
скрипт развертывания. Локальный файл с настройками исключён из Git.
