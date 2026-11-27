# Лабораторная работа №6. Scatter/Gather и функции в OpenFaaS

## Цель работы

Рассмотреть параллельную обработку независимых частей запроса по схеме Scatter/Gather и реализовать простую HTTP-функцию по паттерну Decorator на платформе OpenFaaS в Kubernetes.

## 1. Scatter/Gather

В Scatter/Gather корневой компонент распределяет независимые части задачи между исполнителями (scatter), получает их результаты и формирует общий ответ (gather). Наиболее заметный выигрыш возможен там, где части задачи могут выполняться независимо, а основная задержка связана с ожиданием внешних операций.

В `scatter_gather.py` моделируются четыре независимые операции с различным временем ответа. Сначала они запускаются последовательно, затем — одновременно через `ThreadPoolExecutor`. Общий результат в обоих режимах одинаков: `100`. Время выполнения зависит от ресурсов и нагрузки машины; измерение приведено как иллюстрация, а не как строгий бенчмарк распределённой системы. Модель использует потоки одного процесса, тогда как в распределённой реализации исполнители размещаются на разных узлах.

Запуск:

```bash
python3 scatter_gather.py
python3 -m unittest discover -s tests -v
```

## 2. Функции как сервис (FaaS)

FaaS позволяет размещать обработчик запроса в виде отдельной функции, вызываемой по событию. Для демонстрации используется OpenFaaS Community Edition в локальном Kubernetes-кластере KIND. Входом функции `myfunc` служит JSON-объект; функция подставляет значение `blue` в отсутствующее поле `color`, а для отсутствующего `name` выбирает имя из небольшого списка. Переданные клиентом значения сохраняются.

В методических материалах функция завершается вызовом внешнего API. Адрес и реализация этого API не заданы, поэтому в лабораторном примере HTTP-функция возвращает обработанный JSON. Так можно проверить само преобразование запроса без зависимостей от стороннего сервиса.

### Подготовка кластера

Рекомендуемые компоненты: Ubuntu 24.04 LTS, Docker Engine, kubectl, KIND, Helm 3, `faas-cli` и Docker Hub. Кластер создаётся под обычным пользователем Ubuntu, который имеет доступ к Docker.

```bash
kind create cluster --name openfaas --wait 120s
kubectl config use-context kind-openfaas
kubectl get nodes
kubectl create namespace openfaas --dry-run=client -o yaml | kubectl apply -f -
kubectl create namespace openfaas-fn --dry-run=client -o yaml | kubectl apply -f -
helm repo add openfaas https://openfaas.github.io/faas-netes/
helm repo update
helm upgrade --install openfaas openfaas/openfaas \
  --namespace openfaas --set functionNamespace=openfaas-fn \
  --wait --timeout 10m
kubectl get pods -n openfaas
```

При работе на VMware с обычным NAT прокси Tinyproxy чаще всего не требуется. Сетевые настройки из методички относятся к GitHub Codespaces и не должны переноситься без проверки конкретной подсети Docker.

### Доступ к OpenFaaS

В первом терминале:

```bash
kubectl -n openfaas port-forward svc/gateway 8082:8080
```

Во втором терминале:

```bash
PASSWORD=$(kubectl -n openfaas get secret basic-auth -o jsonpath='{.data.basic-auth-password}' | base64 --decode)
printf '%s' "$PASSWORD" | faas-cli login --username admin --password-stdin --gateway http://127.0.0.1:8082
unset PASSWORD
```

Веб-интерфейс доступен по адресу `http://127.0.0.1:8082/`.

### Сборка и развёртывание функции

Шаблон `python3-http` является официальным вариантом для Python. Папка `template/` формируется при загрузке шаблона, в репозитории хранится только код функции и параметры её развёртывания.

```bash
faas-cli template store pull python3-http
```

Образ функции публикуется в Docker Hub под именем `mqopdf/myfunc:lab6`:

```bash
faas-cli build -f stack.yaml
faas-cli push -f stack.yaml
faas-cli deploy -f stack.yaml
faas-cli list --gateway http://127.0.0.1:8082
kubectl get pods -n openfaas-fn
```

### Проверка работы функции

```bash
curl -sS -X POST http://127.0.0.1:8082/function/myfunc \
  -H 'Content-Type: application/json' \
  -d '{"count":2}'
```

Ответ содержит `count: 2`, `color: "blue"` и непустое поле `name`.

Если параметры заданы, они остаются неизменными:

```bash
curl -sS -X POST http://127.0.0.1:8082/function/myfunc \
  -H 'Content-Type: application/json' \
  -d '{"name":"Анна","color":"red"}'
```

Ожидаемый JSON содержит указанные `name` и `color`. Некорректный JSON возвращает HTTP-код `400`.

## Результаты

Эксперимент Scatter/Gather показал одинаковый итог `100` при двух режимах выполнения: последовательном (1,405 с) и параллельном (0,507 с). Все семь модульных тестов завершились успешно.

Платформа OpenFaaS развернута в локальном кластере KIND. Образ `mqopdf/myfunc:lab6` опубликован в Docker Hub, функция `myfunc` запущена с одной репликой (`1/1 Running`).

При вызове `POST /function/myfunc` с JSON `{"count":2}` функция вернула HTTP `200 OK` и автоматически заполнила отсутствующие поля `name` и `color` (`blue`). Значения `name` и `color`, явно переданные клиентом, остались без изменений. Некорректный JSON вернул HTTP `400 Bad Request`.

В каталоге `screenshots/` собраны подтверждения выполнения. Числа времени выполнения и имена Pod могут отличаться при последующих запусках.

## Источники

- Методические материалы «Практическая 6» и презентация по распределённым системам, предоставленные к лабораторной работе.
- OpenFaaS Community Edition: https://docs.openfaas.com/deployment/kubernetes/
- Python-функции OpenFaaS: https://docs.openfaas.com/languages/python/
- KIND: https://kind.sigs.k8s.io/
- Helm: https://helm.sh/docs/
