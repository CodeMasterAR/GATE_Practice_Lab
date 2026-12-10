"""Server, catalog and demo data checks. Run: python -m unittest discover -s tests"""
import json
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT))
import server  # noqa: E402


def load(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # A throwaway database, so the tests never read your private one.
        cls.temp = tempfile.TemporaryDirectory()
        cls.database = Path(cls.temp.name) / "database"
        cls.server = server.make_server(0, cls.database)  # any free port
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.server.server_address[1]}"
        cls.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.temp.cleanup()

    def get_json(self, path):
        with self.opener.open(self.base + path) as response:
            return json.load(response)

    def test_reads_bank_files(self):
        self.assertFalse(self.get_json("/api/bank")["exists"])
        (self.database / "bank").mkdir(parents=True)
        (self.database / "diagrams").mkdir()
        (self.database / "bank" / "b.json").write_text("{}", encoding="utf-8")
        (self.database / "bank" / "a.json").write_bytes(b"\xff\xfe broken")
        (self.database / "bank" / "notes.txt").write_text("x")
        (self.database / "stray.json").write_text("{}")
        (self.database / "diagrams" / "one.png").write_bytes(b"x")
        bank = self.get_json("/api/bank")
        self.assertEqual([b["name"] for b in bank["batches"]], ["a.json", "b.json"])
        self.assertIn("error", bank["batches"][0])
        self.assertEqual(bank["batches"][1]["text"], "{}")
        self.assertEqual(bank["ignored"], ["stray.json", "bank/notes.txt"])
        self.assertEqual(bank["diagrams"], ["diagrams/one.png"])

    def test_serves_catalog(self):
        self.assertEqual(len(self.get_json("/catalog/topics.json")["subjects"]), 22)

    def test_rejects_other_host_names(self):
        request = urllib.request.Request(self.base + "/api/bank", headers={"Host": "example.com"})
        with self.assertRaises(urllib.error.HTTPError) as caught:
            self.opener.open(request)
        self.assertEqual(caught.exception.code, 403)

    def test_binds_to_this_device_only(self):
        self.assertEqual(self.server.server_address[0], "127.0.0.1")

    def test_serves_app_files(self):
        for path, kind in [("/", "text/html"), ("/styles.css", "text/css"),
                           ("/js/app.js", "text/javascript"),
                           ("/data/demo-questions.json", "application/json")]:
            with self.opener.open(self.base + path) as response:
                self.assertTrue(response.headers["Content-Type"].startswith(kind), path)

    def test_nothing_outside_web_is_served(self):
        for path in ["/server.py", "/../server.py", "/%2e%2e/server.py", "/js/"]:
            with self.assertRaises(urllib.error.HTTPError, msg=path):
                self.opener.open(self.base + path)


class DataTest(unittest.TestCase):
    def setUp(self):
        self.subjects = load("catalog/topics.json")["subjects"]
        self.demo = load("web/data/demo-questions.json")["questions"]

    def test_catalog_ids_are_unique(self):
        ids = [s["id"] for s in self.subjects]
        ids += [t["id"] for s in self.subjects for t in s["topics"]]
        self.assertEqual(len(ids), len(set(ids)))

    def test_catalog_size(self):
        self.assertEqual(len(self.subjects), 22)
        self.assertEqual(sum(len(s["topics"]) for s in self.subjects), 119)
        self.assertEqual(sum(not s["topics"] for s in self.subjects), 6)

    def test_six_demo_questions_cover_both_exams_and_all_types(self):
        self.assertEqual(len(self.demo), 6)
        self.assertEqual({e for q in self.demo for e in q["exams"]}, {"CS", "DA"})
        self.assertEqual({q["type"] for q in self.demo}, {"MCQ", "MSQ", "NAT"})
        self.assertEqual({q["source"]["type"] for q in self.demo}, {"demo"})

    def test_demo_ids_match_catalog(self):
        subjects = {s["id"]: s for s in self.subjects}
        for q in self.demo:
            subject = subjects[q["subjectId"]]
            self.assertIn(q["topicId"], {t["id"] for t in subject["topics"]})
            self.assertTrue(set(q["exams"]) <= set(subject["exams"]), q["id"])


if __name__ == "__main__":
    unittest.main()
