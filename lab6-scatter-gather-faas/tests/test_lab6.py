import json
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from myfunc.handler import apply_defaults, handle
from scatter_gather import TASKS, scatter_gather, serial_process


class DecoratorTests(unittest.TestCase):
    def test_missing_fields(self):
        result = apply_defaults({"count": 2})
        self.assertTrue(result["name"])
        self.assertEqual(result["color"], "blue")
        self.assertEqual(result["count"], 2)

    def test_existing_fields_unchanged(self):
        self.assertEqual(apply_defaults({"name": "Анна", "color": "red"}),
                         {"name": "Анна", "color": "red"})

    def test_null_fields(self):
        result = apply_defaults({"name": None, "color": None})
        self.assertTrue(result["name"])
        self.assertEqual(result["color"], "blue")

    def test_http_handler(self):
        response = handle(SimpleNamespace(body=json.dumps({"color": "green"})), None)
        self.assertEqual(response["statusCode"], 200)
        self.assertEqual(response["body"]["color"], "green")
        self.assertTrue(response["body"]["name"])

    def test_invalid_json(self):
        response = handle(SimpleNamespace(body="not-json"), None)
        self.assertEqual(response["statusCode"], 400)

    def test_non_object_json(self):
        response = handle(SimpleNamespace(body="[]"), None)
        self.assertEqual(response["statusCode"], 400)


class ScatterGatherTests(unittest.TestCase):
    def test_equivalent_results(self):
        self.assertEqual(serial_process(TASKS), scatter_gather(TASKS))
        self.assertEqual(sum(item["value"] for item in scatter_gather(TASKS)), 100)


if __name__ == "__main__":
    unittest.main()
