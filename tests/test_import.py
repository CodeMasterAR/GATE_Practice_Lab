"""Bulk importer checks. Skipped when Node.js is not installed."""
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def question(number, **extra):
    return {
        "id": f"tb-ch1-q{number}", "exams": ["CS"], "subjectId": "ds", "topicId": "ds.tree",
        "type": "NAT", "marks": 1, "prompt": f"Test question {number}",
        "answer": {"min": number, "max": number}, "explanation": "",
        "source": {"type": "practice_book", "book": "Test Book"}, **extra,
    }


@unittest.skipUnless(shutil.which("node"), "Node.js is not installed")
class ImporterTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.database = Path(temp.name) / "database"
        self.patches = Path(temp.name) / "patches"
        self.inbox = self.database / "imports" / "tb"
        self.inbox.mkdir(parents=True)

    def write(self, name, *questions):
        text = json.dumps({"schemaVersion": 1, "questions": list(questions)})
        (self.inbox / name).write_text(text, encoding="utf-8")

    def run_importer(self, *extra):
        return subprocess.run(
            ["node", str(ROOT / "tools" / "import_book.mjs"), "tb",
             "--database", str(self.database), "--patches", str(self.patches), *extra],
            capture_output=True, text=True, encoding="utf-8")

    def apply(self, name):
        subprocess.run(["git", "apply", str(self.patches / name)], cwd=self.database, check=True)

    def batches(self):
        return sorted((self.database / "bank").glob("*.json"))

    def test_missing_image_blocks_the_patch(self):
        self.write("ch1.json", question(1, diagram="diagrams/tb/tb-ch1-q1.png"))
        self.write("ch2.json", question(2))
        result = self.run_importer()
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn("tb-ch1-q1  diagrams/tb/tb-ch1-q1.png", result.stdout)
        self.assertFalse(self.patches.exists())

    def test_many_files_become_one_batch_and_reruns_add_nothing(self):
        image = self.database / "diagrams" / "tb" / "tb-ch1-q1.png"
        image.parent.mkdir(parents=True)
        image.write_bytes(b"image")
        first = question(1, diagram="diagrams/tb/tb-ch1-q1.png", prompt="Δ x²   text")
        self.write("ch1.json", first)
        self.write("ch2.json", question(2), first)  # a repeat across files
        result = self.run_importer()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.apply("tb.patch")
        self.assertEqual(len(self.batches()), 1)
        stored = json.loads(self.batches()[0].read_text(encoding="utf-8"))["questions"]
        self.assertEqual(stored, [first, question(2)])
        again = self.run_importer()
        self.assertIn("Nothing new", again.stdout)
        self.write("ch3.json", question(3))
        self.assertIn("tb-2.patch", self.run_importer().stdout)

    def test_check_only_never_writes_a_patch(self):
        self.write("ch1.json", question(1), question(2))
        result = self.run_importer("--check")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Check passed: 2 new question(s)", result.stdout)
        self.assertFalse(self.patches.exists())
        self.write("ch2.json", question(3, type="BAD"))
        self.assertEqual(self.run_importer("--check").returncode, 1)
        self.assertFalse(self.patches.exists())

    def test_conflict_with_the_bank_is_reported(self):
        (self.database / "bank").mkdir()
        old = json.dumps({"schemaVersion": 1, "questions": [question(1)]})
        (self.database / "bank" / "zz-old.json").write_text(old, encoding="utf-8")
        self.write("ch1.json", question(1, prompt="A different question"))
        result = self.run_importer()
        self.assertEqual(result.returncode, 1)
        self.assertIn("zz-old.json", result.stdout)
        self.assertFalse(self.patches.exists())


if __name__ == "__main__":
    unittest.main()
