# Лабораторная работа №7
## Распределённая обработка задач Kubernetes Work Queue

### 1. Цель работы

Разработка распределённой системы обработки видеофайлов
с использованием Kubernetes, Docker, NFS и очереди задач.

### 2. Архитектура

Система состоит из следующих компонентов:

- Producer — создание и отправка задач.
- Work Queue Controller — управление очередью задач.
- Worker — обработка видеофайлов.
- Kubernetes — управление контейнерами и заданиями.
- NFS — общее сетевое хранилище.

### 3. Настройка NFS

Адрес NFS-сервера: 172.18.0.1

Каталоги:
- media — входные файлы.
- output — обработанные файлы.

Созданы ресурсы:
- media-pv
- output-pv
- media-pvc
- output-pvc

Ёмкость каждого PV — 1Gi.
Режим доступа — ReadWriteMany.
Политика возврата — Retain.

### 4. Kubernetes

Контекст: kind-work-queue

Версия Kubernetes: v1.37.0

Узел: work-queue-control-plane

Развёрнуты:
- Producer Deployment.
- Work Queue Controller Deployment.
- Producer Service.
- Kubernetes Jobs для обработки видео.

### 5. Проверка NFS

Создан тестовый Pod nfs-check.

Проверены каталоги media и output.
Созданы тестовые файлы nfs-check.txt.

Результат:
- media-nfs-ok
- output-nfs-ok

### 6. Результаты обработки

Входные файлы:
- demo1.mp4
- demo2.mp4

Результаты:
- demo1-processed.mp4
- demo2-processed.mp4

Обе задачи Kubernetes Job завершились успешно.
Статус каждой задачи: Complete (1/1).

### 7. Проверка работоспособности

Проверены:
- Состояние Kubernetes Node.
- Связь PersistentVolume и PersistentVolumeClaim.
- Работа Producer.
- Работа Work Queue Controller.
- Доступность NFS.
- Создание и выполнение задач.
- Сохранение обработанных файлов.

### 8. Вывод

В ходе лабораторной работы создана распределённая
система обработки видеофайлов на базе Kubernetes.

Настроено общее NFS-хранилище, созданы PV и PVC,
развёрнуты Producer и Work Queue Controller.

Проверена работа очереди задач и исполнителей Worker.
Две задачи обработки завершились успешно.
Обработанные файлы сохранены в общем хранилище.

### 9. Скриншоты выполнения

**1. Состояние Kubernetes Node и Pod**

![Kubernetes Pods](screenshots/screenshot-01.png)

**2. Проверка PV, PVC и NFS**

![PV PVC NFS](screenshots/screenshot-02.png)

**3. Проверка Deployment, Service и Jobs**

![Deployments Services Jobs](screenshots/screenshot-03.png)

**4. Результаты обработки и проверка очереди**

![Результаты обработки](screenshots/screenshot-04.png)
