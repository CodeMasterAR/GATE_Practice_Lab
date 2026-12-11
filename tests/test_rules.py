"""Runs tests/rules_check.mjs (selection, history, Online rules). Needs Node.js."""
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


@unittest.skipUnless(shutil.which("node"), "Node.js is not installed")
class RulesTest(unittest.TestCase):
    def test_rules(self):
        result = subprocess.run(["node", str(ROOT / "tests" / "rules_check.mjs")],
                                capture_output=True, text=True, encoding="utf-8")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
