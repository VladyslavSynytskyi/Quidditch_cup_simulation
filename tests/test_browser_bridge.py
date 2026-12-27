import json
import random
import tempfile
import unittest
from pathlib import Path

from engine.simulation import simulate_match_detailed
from web.python.bridge import MatchSetup, load_teams, simulate_match_json


class BrowserBridgeTests(unittest.TestCase):
    def test_preview_uses_the_bundled_rosters(self):
        source = Path(__file__).resolve().parents[1] / "DenSKo.json"
        self.assertEqual([team.to_dict() for team in load_teams()],
                         json.loads(source.read_text(encoding="utf-8")))

    def test_incomplete_team_is_rejected_before_kickoff(self):
        rosters = [team.to_dict() for team in load_teams()]
        rosters[0]["players"].pop()
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "incomplete.json"
            path.write_text(json.dumps(rosters), encoding="utf-8")
            with self.assertRaises(ValueError):
                load_teams(path)

    def test_setup_includes_identities_without_changing_rosters_or_randomness(self):
        teams = load_teams()
        state = random.getstate()
        setup = json.loads(MatchSetup().setup_json())
        self.assertEqual(random.getstate(), state)
        self.assertEqual(setup["teams"], [team.to_dict() for team in teams])
        ids = {entry["name"]: entry["id"] for entry in setup["catalogue"]}
        self.assertEqual([ids[team.name] for team in teams], ["country:DNK", "country:KOR"])
        self.assertEqual(ids["Ravenclaw"], "house:ravenclaw")

    def test_selected_teams_play_with_stable_lineups(self):
        self.addCleanup(random.setstate, random.getstate())
        fixture = MatchSetup()
        original = fixture.teams
        ids = ["house:ravenclaw", "country:JPN"]
        selected = json.loads(fixture.select_json(json.dumps(ids)))
        self.assertEqual([team["catalogueId"] for team in selected], ids)
        self.assertTrue(all(not team.missing_roles() for team in fixture.teams))
        result = json.loads(simulate_match_json(fixture.teams))
        self.assertEqual((result["team1"], result["team2"]), ("Ravenclaw", "Japan"))
        state = random.getstate()
        fixture.select_json('["country:KOR", "country:DNK"]')
        self.assertEqual(fixture.teams, original[::-1])
        self.assertEqual(json.loads(fixture.select_json(json.dumps(ids))), selected)
        self.assertEqual(random.getstate(), state)

    def test_invalid_selection_preserves_fixture_and_randomness(self):
        fixture = MatchSetup()
        original = fixture.teams
        state = random.getstate()
        for ids in ([], ["country:DNK"], ["country:JPN", "country:JPN"],
                    ["country:JPN", "house:unknown"], [None, "country:KOR"]):
            with self.subTest(ids=ids), self.assertRaises(ValueError):
                fixture.select_json(json.dumps(ids))
        self.assertIs(fixture.teams, original)
        self.assertEqual(random.getstate(), state)

    def test_successive_requests_match_native_engine_and_random_state(self):
        self.addCleanup(random.setstate, random.getstate())
        teams = load_teams()
        random.seed(42)
        expected = [simulate_match_detailed(*teams).to_dict() for _ in range(3)]
        final_state = random.getstate()

        random.seed(42)
        actual = [json.loads(simulate_match_json(teams)) for _ in range(3)]
        self.assertEqual(actual, json.loads(json.dumps(expected)))
        self.assertEqual(random.getstate(), final_state)
