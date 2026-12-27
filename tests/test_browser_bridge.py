import json
import random
import tempfile
import unittest
from pathlib import Path

from engine.simulation import simulate_match_detailed
from web.python.bridge import MatchSetup, load_teams, simulate_match_json


class BrowserBridgeTests(unittest.TestCase):
    def test_import_uses_cli_names_and_preserves_custom_rosters(self):
        fixture = MatchSetup()
        home, away = [team.to_dict() for team in fixture.teams]
        home["name"] = "  Aurora  "
        home["players"].reverse()
        home["players"][0]["name"] = "Zoë"
        away["name"] = "ravenclaw"
        extra = dict(away, name="Falcons")
        state = random.getstate()
        result = json.loads(fixture.import_teams_json(json.dumps({"teams": [home, away, extra]})))
        first, second, third = result["entries"]
        self.assertEqual([first["kind"], second["id"], third["kind"]], ["custom", "house:ravenclaw", "custom"])
        self.assertEqual([team.name for team in fixture.teams], ["Aurora", "Ravenclaw"])
        self.assertEqual(result["teams"][0]["players"], home["players"])
        swapped = json.loads(fixture.select_json(json.dumps([third["id"], first["id"]])))
        self.assertEqual(swapped[0]["name"], "Falcons")
        self.assertEqual(swapped[1], result["teams"][0])
        self.assertEqual(random.getstate(), state)

    def test_single_import_updates_one_side_and_keeps_its_id(self):
        fixture = MatchSetup()
        home, away = fixture.teams
        data = dict(home.to_dict(), name="Aurora")
        payload = {"teams": [data], "side": "away"}
        fixture.import_teams_json(json.dumps(payload))
        key = fixture.ids[1]
        self.assertIs(fixture.teams[0], home)
        data["players"][0]["skill"] = 9
        fixture.import_teams_json(json.dumps(payload))
        self.assertEqual(fixture.ids[1], key)
        self.assertEqual(fixture.teams[1].players[0].skill, 9)
        self.assertIs(fixture.rosters["country:KOR"], away)

    def test_import_rejects_bad_files_without_partial_changes(self):
        fixture = MatchSetup()
        before = fixture.setup_json()
        cache = fixture.rosters.copy()
        home, away = [team.to_dict() for team in fixture.teams]
        custom = dict(away, name="Falcons")
        invalid = [None, {}, {"teams": []}, {"teams": [home], "side": "away"},
                   {"teams": [custom], "side": "other"}, {"teams": [custom, dict(custom, name=" FALCONS ")]},
                   {"teams": [home, dict(custom, name=" ")]}, {"teams": [home, dict(custom, players=[])]}]
        for change in ({"role": "Keeper"}, {"skill": False}, {"skill": 11}, {"name": None}):
            players = custom["players"]
            invalid.append({"teams": [home, dict(custom, players=players[:-1] + [dict(players[-1], **change)])]})
        for payload in invalid:
            with self.subTest(payload=payload), self.assertRaises(ValueError):
                fixture.import_teams_json(json.dumps(payload))
            self.assertEqual(fixture.setup_json(), before)
            self.assertEqual(fixture.rosters, cache)

    def test_house_and_country_rosters_default_to_roles(self):
        self.addCleanup(random.setstate, random.getstate())
        fixture = MatchSetup()
        teams = json.loads(fixture.select_json('["country:CAN", "house:gryffindor"]'))
        for team in teams:
            self.assertEqual([p["name"] for p in team["players"]],
                             ["Chaser 1", "Chaser 2", "Chaser 3", "Beater 1", "Beater 2", "Keeper", "Seeker"])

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

    def test_drafting_does_not_replace_a_team(self):
        self.addCleanup(random.setstate, random.getstate())
        fixture = MatchSetup()
        original = fixture.setup_json()
        draft = json.loads(fixture.draft_json("country:DNK"))
        self.assertEqual(len(draft), 7)
        self.assertTrue(all(type(skill) is int and 1 <= skill <= 10 for skill in draft))
        with self.assertRaises(ValueError):
            fixture.draft_json("country:JPN")
        self.assertEqual(fixture.setup_json(), original)

    def test_saved_players_reach_engine_and_follow_their_team(self):
        self.addCleanup(random.setstate, random.getstate())
        fixture = MatchSetup()
        home, away = fixture.teams
        players = away.to_dict()["players"]
        players[0].update(name="  Zoë O'Neil  ", skill=10)
        players[-1].update(name="Jin", skill=1)
        state = random.getstate()
        saved = json.loads(fixture.save_lineup_json(json.dumps({"id": "country:KOR", "players": players})))
        self.assertEqual(state, random.getstate())
        self.assertIs(fixture.teams[0], home)
        self.assertEqual(saved[1]["players"][0]["name"], "Zoë O'Neil")
        self.assertEqual(fixture.teams[1].players[-1].skill, 1)
        self.assertEqual([p.to_dict() for p in fixture.teams[1].players], saved[1]["players"])
        simulate_match_json(fixture.teams)
        fixture.select_json('["country:DNK", "house:gryffindor"]')
        switched = json.loads(fixture.select_json('["country:KOR", "country:DNK"]'))
        self.assertEqual(switched, saved[::-1])
        self.assertEqual(load_teams()[1].to_dict(), away.to_dict())

    def test_invalid_edits_leave_cached_and_active_rosters_intact(self):
        fixture = MatchSetup()
        before = fixture.setup_json()
        players = fixture.teams[0].to_dict()["players"]
        players[0]["name"] = "Valid first edit"
        invalid = [{"id": "country:JPN", "players": players},
                   {"id": "country:DNK", "players": players[:-1]}]
        for change in ({"role": "Keeper"}, {"name": "  "}, {"name": None}, {"name": "a" * 61},
                       {"skill": 0}, {"skill": 11}, {"skill": 1.5}, {"skill": True}, {"skill": "1"}):
            invalid.append({"id": "country:DNK", "players": players[:-1] + [dict(players[-1], **change)]})
        for payload in invalid:
            with self.subTest(payload=payload), self.assertRaises(ValueError):
                fixture.save_lineup_json(json.dumps(payload))
        self.assertEqual(fixture.setup_json(), before)
        fixture.select_json('["country:DNK", "country:KOR"]')
        self.assertEqual(fixture.setup_json(), before)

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

    def test_imported_match_and_rematch_use_edited_rosters_without_mutating_them(self):
        self.addCleanup(random.setstate, random.getstate())
        fixture = MatchSetup()
        home, away = [team.to_dict() for team in fixture.teams]
        home["name"], away["name"] = "Northern Lights", "Oslo Owls"
        away["players"].reverse()
        fixture.import_teams_json(json.dumps({"teams": [home, away]}))
        away["players"][0].update(name="Mia", skill=10)
        fixture.save_lineup_json(json.dumps({"id": fixture.ids[1], "players": away["players"]}))
        before = fixture.setup_json()

        # Compare two successive games against the native engine from the same RNG state.
        state = random.getstate()
        games = [json.loads(simulate_match_json(fixture.teams)) for _ in range(2)]
        after = random.getstate()
        self.assertEqual(fixture.setup_json(), before)
        self.assertEqual(json.loads(before)["teams"], [home, away])
        self.assertNotEqual(state, after)
        random.setstate(state)
        for game in games:
            expected = simulate_match_detailed(*fixture.teams)
            self.assertEqual(game, json.loads(json.dumps(expected.to_dict())))
            self.assertIn(game["snitch_catcher"], (home["name"], away["name"]))
            self.assertEqual(game["events"][-1]["team"], game["snitch_catcher"])
        self.assertEqual(random.getstate(), after)
