import json
import random
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile
from xml.etree import ElementTree

from engine.catalogue import HOUSE_NAMES, load_catalogue
from engine.tournaments import Tournament, ranked_names
from tools import build_web
from tools.build_web import build
from web.python.bridge import random_roster


class WebPackageTests(unittest.TestCase):
    def test_release_versions_cover_the_page_worker_and_artwork(self):
        files = build_web.release_files()
        page = files["web/index.html"]
        version = re.search(rb'js/app\.js(\?v=[0-9a-f]{16})"', page).group(1)
        urls = re.findall(rb'(?:src|href)="([^"]+)"', page)
        for url in urls:
            if url.startswith(b"#"):
                continue
            with self.subTest(url=url):
                self.assertTrue(url.endswith(version))
                self.assertIn("web/" + url.split(b"?")[0].decode(), files)
        self.assertIn(b"js/worker.js" + version, files["web/js/app.js"])
        self.assertIn(b"./engine.js" + version, files["web/js/worker.js"])
        for name, body in files.items():
            if name.endswith(".css"):
                for url in re.findall(rb'url\("([^"]+)"\)', body):
                    self.assertTrue(url.endswith(version), url)
        self.assertEqual(build_web.release_files()["web/index.html"], page)

        # A Python-only release must refresh the browser's worker as well.
        original = build_web.read_source

        def changed_source(name):
            return original(name) + (b"\n# test change" if name == "engine/models.py" else b"")

        with patch.object(build_web, "read_source", changed_source):
            changed = build_web.release_files()
        self.assertNotEqual(changed["web/index.html"], page)
        self.assertNotEqual(changed["web/js/worker.js"], files["web/js/worker.js"])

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
                self.assertIn("web/js/cups.js", names)
                self.assertIn("web/css/cups.css", names)
                self.assertIn(b"../assets/laurels.svg", archive.read("web/css/cups.css"))
                laurels = ElementTree.fromstring(archive.read("web/assets/laurels.svg"))
                self.assertEqual(laurels.tag, "{http://www.w3.org/2000/svg}svg")
                self.assertIn("web/js/world-cup.js", names)
                self.assertIn("web/css/world-cup.css", names)
                self.assertIn("web/js/bracket.js", names)
                self.assertIn("web/css/bracket.css", names)
                self.assertIn("web/js/picker.js", names)
                self.assertIn("web/css/picker.css", names)
                self.assertIn("web/js/lineup.js", names)
                self.assertIn("web/css/lineup.css", names)
                self.assertIn("web/js/team-files.js", names)
                self.assertIn("web/css/team-files.css", names)
                self.assertIn("web/css/match.css", names)
                self.assertIn("web/assets/pitch.svg", names)
                self.assertIn("web/css/weather.css", names)
                self.assertIn("web/assets/stars.svg", names)
                for sky in ("clouds", "sun", "rain", "wind", "mist"):
                    svg = ElementTree.fromstring(archive.read(f"web/assets/weather/{sky}.svg"))
                    self.assertEqual(svg.tag, "{http://www.w3.org/2000/svg}svg")
                self.assertTrue(set(json.loads(archive.read("web/engine-files.json"))) <= names)
                self.assertFalse(any(name.startswith(("tests/", "cli/", "tools/", ".git/")) for name in names))
                self.assertNotIn("main.py", names)
                for module in ("models.py", "random_factors.py", "results.py"):
                    self.assertIn("engine/" + module, names)
                    self.assertNotIn(module, names)

    def test_packaged_engine_can_run_with_only_the_worker_manifest(self):
        with tempfile.TemporaryDirectory() as folder:
            path = build(Path(folder) / "preview.zip")
            site = Path(folder) / "project"
            with ZipFile(path) as archive:
                # Pyodide receives only these files, even if the ZIP contains more.
                archive.extractall(site, members=json.loads(archive.read("web/engine-files.json")))
            code = """
import sys
sys.path.insert(0, ".")
from web.python.bridge import MatchSetup, simulate_match_json
from web.python.house_cup import HouseCupSession
from web.python.world_cup import WorldCupSession

fixture = MatchSetup()
house_cup = HouseCupSession(fixture)
world_cup = WorldCupSession(fixture)
fixture.setup_json()
fixture.select_json('["country:JPN", "house:ravenclaw"]')
print(simulate_match_json(fixture.teams))
"""
            output = subprocess.check_output(
                [sys.executable, "-I", "-S", "-B", "-c", code], cwd=site, timeout=30
            )
            result = json.loads(output)
            self.assertEqual((result["team1"], result["team2"]), ("Japan", "Ravenclaw"))
            self.assertEqual(result["events"][-1]["score"], [result["team1_score"], result["team2_score"]])

    def test_packaged_world_cup_draw_and_results_match_across_processes(self):
        with tempfile.TemporaryDirectory() as folder:
            site = Path(folder) / "project"
            with ZipFile(build(Path(folder) / "preview.zip")) as archive:
                archive.extractall(site)
            code = """
import json, random, sys
sys.path.insert(0, ".")
from web.python.world_cup import WorldCupSession
from web.python.bridge import MatchSetup

def command(action, **fields):
    return session.command_json(json.dumps(dict(action=action, **fields)))

for size in (16, 32, 64):
    for rules in ("fifa", "canon"):
        session = WorldCupSession(MatchSetup())
        random.seed(49)
        key = json.loads(command("start", size=size, rules=rules))["cupId"]
        command("finish-cup", cupId=key, fixtureNumber=1, confirmed=True)
        print(command("export", cupId=key))
"""
            output = subprocess.check_output([sys.executable, "-I", "-B", "-c", code], cwd=site)

        self.addCleanup(random.setstate, random.getstate())
        formats = [(size, rules) for size in (16, 32, 64) for rules in ("fifa", "canon")]
        self.assertEqual(len(output.splitlines()), len(formats))
        for (size, rules), line in zip(formats, output.splitlines()):
            with self.subTest(size=size, rules=rules):
                cup = json.loads(line)["snapshot"]
                self.assertEqual((cup["size"], cup["rules"]), (size, rules))
                # This seed includes a tied Canon semifinal in the 16-country cup.
                random.seed(49)
                reference = Tournament.world_cup(size, fifa_style=rules == "fifa")
                self.assertEqual(cup["champion"], reference.simulate_remaining())
                self.assertEqual([slot["name"] for slot in cup["lineups"]], list(reference.teams))
                games = [game for round_ in reference.rounds for game in round_.results]
                self.assertEqual(len(cup["results"]), len(games))
                for number, (actual, game) in enumerate(zip(cup["results"], games), 1):
                    with self.subTest(fixture=number):
                        self.assertEqual(actual, json.loads(json.dumps(game.to_dict())))

    def test_packaged_house_cup_matches_native_tournament(self):
        with tempfile.TemporaryDirectory() as folder:
            site = Path(folder) / "project"
            with ZipFile(build(Path(folder) / "preview.zip")) as archive:
                archive.extractall(site)
            code = """
import json, random, sys
sys.path.insert(0, ".")
from web.python.house_cup import HouseCupSession
from web.python.bridge import MatchSetup

session = HouseCupSession(MatchSetup())
random.seed(123)
draft = json.loads(session.command_json('{"action": "setup", "mode": "temporary"}'))
cup = json.loads(session.command_json(json.dumps(dict(action="start", cupId=draft["cupId"]))))
while cup["nextFixture"]:
    request = {"cupId": cup["cupId"], "fixtureNumber": cup["nextFixture"]["fixtureNumber"]}
    cup = json.loads(session.command_json(json.dumps(dict(request, action="simulate-next"))))
    report = json.loads(session.command_json(json.dumps(dict(request, action="recording"))))
    print(json.dumps([cup, report["recording"]]))
"""
            output = subprocess.check_output([sys.executable, "-I", "-B", "-c", code], cwd=site)

        self.addCleanup(random.setstate, random.getstate())
        random.seed(123)
        reference = Tournament({name: random_roster(name) for name in HOUSE_NAMES})
        group = reference.current_round
        self.assertEqual(len(output.splitlines()), 6)
        for line in output.splitlines():
            cup, report = json.loads(line)
            expected = reference.simulate_next()
            self.assertEqual(report, json.loads(json.dumps(expected.to_dict())))
            self.assertEqual(cup["standings"], [
                dict(name=name, **group.standings[name]) for name in ranked_names(group.standings)
            ])
            self.assertEqual(cup["champion"], reference.champion)
