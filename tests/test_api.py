"""Diagram serving, history and Online batch saving. Uses a throwaway database."""
import http.client
import json
import os
import sys
import tempfile
import threading
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT))
import server  # noqa: E402


class ApiTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.outside = Path(temp.name)
        self.database = self.outside / "database"
        diagrams = self.database / "diagrams" / "book one"
        diagrams.mkdir(parents=True)
        for name in ("a.png", "b.jpg", "c.jpeg", "d.webp", "e.svg", "notes.txt", "data.json", "f#1.PNG"):
            (diagrams / name).write_bytes(b"<svg/>" if name.endswith("svg") else b"img")
        (self.database / "bank").mkdir()
        (self.database / "bank" / "secret.json").write_text("{}")
        (self.outside / "outside.png").write_bytes(b"secret")
        self.server = server.make_server(0, self.database)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.port = self.server.server_address[1]

    def request(self, method, path, body=None, headers=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        self.addCleanup(connection.close)
        sent = {"Host": f"127.0.0.1:{self.port}", **(headers or {})}
        data = None if body is None else (body if isinstance(body, bytes) else json.dumps(body).encode())
        if data is not None:
            sent.setdefault("Content-Type", "application/json")
            sent["Content-Length"] = str(len(data))
        connection.putrequest(method, path, skip_host=True, skip_accept_encoding=True)
        for key, value in sent.items():
            connection.putheader(key, value)
        connection.endheaders(data)
        response = connection.getresponse()
        return response.status, dict(response.getheaders()), response.read()

    # ---------- diagrams ----------

    def test_serves_diagrams_with_their_types(self):
        types = {"a.png": "image/png", "b.jpg": "image/jpeg", "c.jpeg": "image/jpeg",
                 "d.webp": "image/webp", "e.svg": "image/svg+xml", "f%231.PNG": "image/png"}
        for name, kind in types.items():
            status, headers, body = self.request("GET", f"/diagrams/book%20one/{name}")
            self.assertEqual(status, 200, name)
            self.assertEqual(headers["Content-Type"], kind, name)
            self.assertEqual(headers["Cache-Control"], "no-store")
            self.assertEqual(headers["X-Content-Type-Options"], "nosniff")
        _, headers, _ = self.request("GET", "/diagrams/book%20one/e.svg")
        self.assertIn("sandbox", headers["Content-Security-Policy"])
        status, headers, body = self.request("HEAD", "/diagrams/book%20one/a.png")
        self.assertEqual((status, headers["Content-Length"], body), (200, "3", b""))

    def test_nothing_else_is_served_as_a_diagram(self):
        if hasattr(os, "symlink"):
            try:
                os.symlink(self.outside / "outside.png", self.database / "diagrams" / "link.png")
            except OSError:
                pass
        for path in ("/diagrams/book%20one/missing.png", "/diagrams/book%20one/notes.txt",
                     "/diagrams/book%20one/data.json", "/diagrams/../bank/secret.json",
                     "/diagrams/%2e%2e/bank/secret.json", "/diagrams/..%2fbank%2fsecret.json",
                     "/diagrams/%2e%2e/%2e%2e/outside.png", "/diagrams/..%5c..%5coutside.png",
                     "/diagrams/link.png", "/diagrams/", "/diagrams/book%20one"):
            status, _, body = self.request("GET", path)
            self.assertEqual(status, 404, path)
            self.assertNotIn(b"secret", body, path)

    def test_diagrams_need_a_local_host_name(self):
        status, _, _ = self.request("GET", "/diagrams/book%20one/a.png", headers={"Host": "evil.example"})
        self.assertEqual(status, 403)

    # ---------- history ----------

    def test_history_is_saved_once_and_listed(self):
        self.assertEqual(json.loads(self.request("GET", "/api/history")[2]), {"records": [], "errors": []})
        record = {"id": "attempt-1", "version": 1, "score": 3}
        status, _, body = self.request("POST", "/api/history", record)
        self.assertEqual((status, json.loads(body)), (200, {"saved": True, "existed": False}))
        status, _, body = self.request("POST", "/api/history", {**record, "score": 0})
        self.assertEqual(json.loads(body)["existed"], True)  # never overwritten
        (self.database / "history" / "broken.json").write_text("{", encoding="utf-8")
        listed = json.loads(self.request("GET", "/api/history")[2])
        self.assertEqual(listed, {"records": [record], "errors": ["broken.json"]})

    def test_history_rejects_bad_ids_and_foreign_writes(self):
        for record_id in ("../x", "a/b", "", ".hidden", 5):
            status, _, _ = self.request("POST", "/api/history", {"id": record_id})
            self.assertEqual(status, 400, record_id)
        status, _, _ = self.request("POST", "/api/history", {"id": "x"}, {"Origin": "http://evil.example"})
        self.assertEqual(status, 403)
        status, _, _ = self.request("POST", "/api/history", {"id": "x"}, {"Content-Type": "text/plain"})
        self.assertEqual(status, 403)
        status, _, _ = self.request("POST", "/api/history", {"id": "x"}, {"Sec-Fetch-Site": "cross-site"})
        self.assertEqual(status, 403)
        status, _, _ = self.request("POST", "/api/history", b"not json")
        self.assertEqual(status, 400)
        status, _, _ = self.request("POST", "/api/history", {"id": "x"}, {"Host": "evil.example"})
        self.assertEqual(status, 403)
        self.assertFalse((self.database / "history").exists())

    def test_reviews_are_saved_once_and_listed(self):
        self.assertEqual(json.loads(self.request("GET", "/api/reviews")[2]), {"records": [], "errors": []})
        review = {"id": "review-1-abc", "version": 1, "questionId": "q1", "status": "disputed", "note": "C", "createdAt": 1}
        status, _, body = self.request("POST", "/api/reviews", review)
        self.assertEqual((status, json.loads(body)["existed"]), (200, False))
        self.assertEqual(json.loads(self.request("POST", "/api/reviews", {**review, "status": "checked"})[2])["existed"], True)
        self.assertEqual(json.loads(self.request("GET", "/api/reviews")[2])["records"], [review])
        self.assertEqual(self.request("POST", "/api/reviews", {"id": "../x"})[0], 400)
        self.assertEqual(self.request("POST", "/api/reviews", review, {"Origin": "http://evil.example"})[0], 403)

    # ---------- Online batches ----------

    def test_files_are_written_compactly(self):
        batch = {"schemaVersion": 1, "questions": [{"id": "a", "prompt": "Δ x²"}, {"id": "b"}]}
        text = server.to_json(batch)
        self.assertEqual(text, '{"schemaVersion":1,"questions":[\n{"id":"a","prompt":"Δ x²"},\n{"id":"b"}\n]}\n')
        self.assertEqual(json.loads(text), batch)
        self.assertEqual(server.to_json({"id": "r", "n": [1, 2]}), '{"id":"r","n":[1,2]}\n')
        self.request("POST", "/api/history", {"id": "h1", "x": {"y": 1}})
        self.assertEqual((self.database / "history" / "h1.json").read_text(encoding="utf-8"), '{"id":"h1","x":{"y":1}}\n')

    def test_online_batches_become_new_bank_files(self):
        batch = {"schemaVersion": 1, "questions": [{"id": "ai-1"}]}
        names = [json.loads(self.request("POST", "/api/bank/batch", batch)[2])["name"] for _ in range(2)]
        self.assertNotEqual(names[0], names[1])
        for name in names:
            self.assertRegex(name, r"^\d{4}-\d{2}-\d{2}-\d{6}-online(-\d+)?\.json$")
            saved = json.loads((self.database / "bank" / name).read_text(encoding="utf-8"))
            self.assertEqual(saved, batch)
        for bad in ({"schemaVersion": 2, "questions": [{}]}, {"schemaVersion": 1, "questions": []}, [1]):
            self.assertEqual(self.request("POST", "/api/bank/batch", bad)[0], 400)
        self.assertEqual(self.request("POST", "/api/other", batch)[0], 404)


if __name__ == "__main__":
    unittest.main()
