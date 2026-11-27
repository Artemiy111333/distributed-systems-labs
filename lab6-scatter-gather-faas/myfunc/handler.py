"""Decorator для REST-запроса: отсутствующие параметры получают значения по умолчанию."""

import json
import random


NAMES = ("Алексей", "Мария", "Ирина", "Дмитрий", "Ольга")


def random_name():
    return random.choice(NAMES)


def apply_defaults(payload):
    if not isinstance(payload, dict):
        raise ValueError("Ожидается JSON-объект")

    result = dict(payload)
    if result.get("name") is None:
        result["name"] = random_name()
    if result.get("color") is None:
        result["color"] = "blue"
    return result


def handle(event, context):
    try:
        data = json.loads(event.body)
        decorated = apply_defaults(data)
    except (ValueError, TypeError, UnicodeDecodeError) as error:
        return {
            "statusCode": 400,
            "body": {"error": str(error)},
            "headers": {"Content-Type": "application/json"},
        }

    return {
        "statusCode": 200,
        "body": decorated,
        "headers": {"Content-Type": "application/json"},
    }
