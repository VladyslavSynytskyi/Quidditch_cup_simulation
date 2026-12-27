import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from tools.build_web import build


class WebPackageTests(unittest.TestCase):
    def test_static_host_entry_and_required_files(self):
        with tempfile.TemporaryDirectory() as folder:
            path = build(Path(folder) / "preview.zip")
            with ZipFile(path) as archive:
                self.assertIsNone(archive.testzip())
                names = set(archive.namelist())
                self.assertIn(b'url=./web/', archive.read("index.html"))
                self.assertIn(".nojekyll", names)
                self.assertIn("web/index.html", names)
                self.assertIn("web/js/worker.js", names)
                self.assertIn("web/js/identity.js", names)
                self.assertIn("web/css/match.css", names)
                self.assertIn("web/assets/pitch.svg", names)
                self.assertTrue(set(json.loads(archive.read("web/engine-files.json"))) <= names)
                self.assertFalse(any(name.startswith(("tests/", "cli/", "tools/", ".git/")) for name in names))
                self.assertNotIn("main.py", names)

    def test_packaged_engine_can_run_without_checkout(self):
        with tempfile.TemporaryDirectory() as folder:
            path = build(Path(folder) / "preview.zip")
            site = Path(folder) / "project"
            with ZipFile(path) as archive:
                archive.extractall(site)
            code = (
                "import sys; sys.path.insert(0, '.'); "
                "from web.python.bridge import load_teams, setup_json, simulate_match_json; "
                "teams = load_teams(); setup_json(teams); print(simulate_match_json(teams))"
            )
            result = json.loads(subprocess.check_output([sys.executable, "-I", "-B", "-c", code], cwd=site))
            self.assertEqual((result["team1"], result["team2"]), ("Denmark", "South Korea"))
            self.assertEqual(result["events"][-1]["score"], [result["team1_score"], result["team2_score"]])
