# Лабораторная работа №5. Шардированный кэш Memcached

## Цель работы

Развернуть шардированное хранилище Memcached в Kubernetes и сравнить два способа маршрутизации запросов: отдельный контейнер Ambassador и общий реплицированный сервис Twemproxy.

## Архитектура

Три экземпляра Memcached создаются с помощью `StatefulSet`. Headless Service `memcache` предоставляет постоянные DNS-имена шардов:

- `sharded-memcache-0.memcache`
- `sharded-memcache-1.memcache`
- `sharded-memcache-2.memcache`

Twemproxy распределяет ключи между узлами с помощью `fnv1a_64` и `ketama` (consistent hashing).

**Вариант 1 — Ambassador:** клиент обращается к Twemproxy, запущенному в отдельном Pod `sharded-memcache-ambassador`. В прикладном Pod тот же контейнер можно размещать рядом с основным приложением.

**Вариант 2 — общий маршрутизатор:** три реплики Twemproxy объединяются сервисом `shard-router-service`. Для клиентов доступна единая точка входа по имени сервиса.

## Программное окружение

Ubuntu 24.04 LTS, Docker Engine, KIND, kubectl, Memcached 1.6, Twemproxy. Используется кластер `sharded-memcache`.

## 1. Развёртывание Memcached

```bash
kind create cluster --name sharded-memcache --wait 120s
kubectl config use-context kind-sharded-memcache

docker pull --platform linux/amd64 memcached:1.6
docker pull --platform linux/amd64 anchorfree/twemproxy:latest

docker image save --platform linux/amd64 \
  --output /tmp/memcache-images-amd64.tar \
  memcached:1.6 anchorfree/twemproxy:latest
kind load image-archive /tmp/memcache-images-amd64.tar --name sharded-memcache

kubectl apply -f memcached-service.yaml
kubectl apply -f memcached-shards.yaml
kubectl rollout status statefulset/sharded-memcache --timeout=180s
kubectl get pods -o wide
kubectl get svc memcache
```

`StatefulSet` поддерживает три Pod (`sharded-memcache-0`, `sharded-memcache-1`, `sharded-memcache-2`); для headless Service значение `CLUSTER-IP` равно `None`.

## 2. Вариант с Ambassador

```bash
kubectl create configmap twem-config --from-file=nutcracker.yaml \
  --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -f memcached-ambassador-pod.yaml
kubectl wait --for=condition=Ready pod/sharded-memcache-ambassador --timeout=180s
kubectl get pods
kubectl logs sharded-memcache-ambassador -c twemproxy
kubectl exec sharded-memcache-ambassador -c twemproxy -- \
  nutcracker -t -c /etc/config/nutcracker.yaml
```

Проверка записи и чтения через Twemproxy (два терминала):

```bash
kubectl port-forward pod/sharded-memcache-ambassador 11212:11211
```

```bash
printf 'set lab5:check 0 300 7\r\nsuccess\r\n' | nc -w 3 127.0.0.1 11212
printf 'get lab5:check\r\n' | nc -w 3 127.0.0.1 11212
```

Успешный ответ протокола Memcached содержит строки `STORED`, `VALUE lab5:check 0 7`, `success`, `END`. Для проверки используется `netcat-openbsd` (`sudo apt install -y netcat-openbsd`). После проверки проброс порта завершается сочетанием `Ctrl+C`.

## 3. Общий сервис маршрутизации

```bash
kubectl create configmap shared-twem-config --from-file=shared-nutcracker.yaml \
  --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -f shared-twemproxy-deploy.yaml
kubectl apply -f shard-router-service.yaml
kubectl rollout status deployment/shared-twemproxy --timeout=180s
kubectl get pods -l app=shared-twemproxy -o wide
kubectl get svc shard-router-service
kubectl exec deployment/shared-twemproxy -c twemproxy -- \
  nutcracker -t -c /etc/config/shared-nutcracker.yaml
```

Проверка записи и чтения через общий маршрутизатор:

```bash
kubectl port-forward svc/shard-router-service 11213:11211
```

```bash
printf 'set lab5:shared 0 300 6\r\nrouter\r\n' | nc -w 3 127.0.0.1 11213
printf 'get lab5:shared\r\n' | nc -w 3 127.0.0.1 11213
```

Оба маршрутизатора используют один и тот же список шардов и алгоритм хеширования. При одинаковом состоянии маршрутизации данные одного ключа доступны через любой вариант подключения.

## Сравнение подходов

| Критерий | Ambassador | Общий маршрутизатор |
|---|---|---|
| Размещение Twemproxy | Рядом с приложением | Отдельный Deployment |
| Точка подключения | Локальный порт Pod | Kubernetes Service |
| Масштабирование | Вместе с прикладными Pod | Независимо, через `replicas` |
| Особенность | Изоляция прокси для приложения | Общий сетевой узел маршрутизации |

Оба варианта используют одинаковые шарды Memcached. Отличается размещение компонента маршрутизации и способ подключения клиентского приложения.

## Результаты

Три Pod Memcached, Pod с Ambassador и три реплики общего маршрутизатора запущены в Kubernetes. Обе конфигурации Twemproxy прошли проверку синтаксиса. Через оба варианта подключения выполнены запись и чтение данных.

## Скриншоты

- [1.png](screenshots/1.png) — Memcached.
- [2.png](screenshots/2.png) — Ambassador.
- [3.png](screenshots/3.png) — Запись и чтение через Ambassador.
- [4.png](screenshots/4.png) — Общий маршрутизатор.
- [5.png](screenshots/5.png) — Запись и чтение через общий маршрутизатор.

## Источники

- Методические материалы «Практическая 5. Развёртывание паттерна Ambassador и сервиса memcache».
- [Designing Distributed Systems](https://github.com/brendandburns/designing-distributed-systems)
- [Twemproxy](https://github.com/twitter/twemproxy)
- [StatefulSet — Kubernetes](https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/)
- [KIND: Known Issues](https://kind.sigs.k8s.io/docs/user/known-issues/)
