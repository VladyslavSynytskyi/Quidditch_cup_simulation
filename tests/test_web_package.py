import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree

from engine.catalogue import load_catalogue
from tools.build_web import build


class WebPackageTests(unittest.TestCase):
    def test_badges_cover_the_catalogue_in_the_archive(self):
        folders = {"country": "flags", "house": "houses"}
        expected = {"field.svg", "shield.svg", "neutral.svg"}
        for entry in load_catalogue():
            filename = entry.id.split(":")[1] + ".svg"
            expected.add(folders[entry.kind] + "/" + filename)

        with tempfile.TemporaryDirectory() as folder:
            with ZipFile(build(Path(folder) / "preview.zip")) as archive:
                self.assertIn("web/css/badge.css", archive.namelist())
                self.assertIn(b"Panayiotis Lipiridis", archive.read("web/assets/flags/LICENSE.txt"))
                for name in sorted(expected):
                    with self.subTest(asset=name):
                        svg = ElementTree.fromstring(archive.read("web/assets/" + name))
                        self.assertEqual(svg.tag, "{http://www.w3.org/2000/svg}svg")
                        self.assertIn("viewBox", svg.attrib)
                for code, source in {"DNK": "dk", "KOR": "kr", "NFK": "mp", "ENG": "gb-eng", "SCT": "gb-sct",
                                     "NIR": "gb-nir", "WLS": "gb-wls", "COD": "cd", "COG": "cg"}.items():
                    svg = ElementTree.fromstring(archive.read(f"web/assets/flags/{code}.svg"))
                    self.assertEqual(svg.get("id"), "flag-icons-" + source)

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
                self.assertIn("web/js/navigation.js", names)
                self.assertIn("web/css/navigation.css", names)
                self.assertIn("web/js/picker.js", names)
                self.assertIn("web/css/picker.css", names)
                self.assertIn("web/js/lineup.js", names)
                self.assertIn("web/css/lineup.css", names)
                self.assertIn("web/js/team-files.js", names)
                self.assertIn("web/css/team-files.css", names)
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
                "from web.python.bridge import MatchSetup, simulate_match_json; "
                "fixture = MatchSetup(); fixture.setup_json(); "
                "fixture.select_json('[\"country:JPN\", \"house:ravenclaw\"]'); "
                "print(simulate_match_json(fixture.teams))"
            )
            result = json.loads(subprocess.check_output([sys.executable, "-I", "-B", "-c", code], cwd=site))
            self.assertEqual((result["team1"], result["team2"]), ("Japan", "Ravenclaw"))
            self.assertEqual(result["events"][-1]["score"], [result["team1_score"], result["team2_score"]])
